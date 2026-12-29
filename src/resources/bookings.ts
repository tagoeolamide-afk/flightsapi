import { randomInt } from 'node:crypto'
import { and, count, eq } from 'drizzle-orm'
import { type Request, Router } from 'express'
import { z } from 'zod'
import type { Database } from '../db/database.js'
import { newId } from '../db/ids.js'
import { bookingPriceCents } from '../db/pricing.js'
import { bookings, bookingStatus, cabinClass, flights, passengers } from '../db/schema.js'
import { ApiError, methodNotAllowed, notFound } from '../http/errors.js'
import { paginate } from '../http/list.js'
import { id, listQuery, oneOf, parseBody, parseId, parseQuery } from '../http/validation.js'

const SORT = { createdAt: bookings.createdAt, updatedAt: bookings.updatedAt, priceCents: bookings.priceCents }
const query = listQuery(['createdAt', 'updatedAt', 'priceCents'], {
  flightId: id('flight').optional(),
  passengerId: id('passenger').optional(),
  status: oneOf(bookingStatus.enumValues).optional(),
  cabinClass: oneOf(cabinClass.enumValues).optional(),
})

const createBody = z.strictObject({
  flightId: id('flight'),
  passengerId: id('passenger'),
  cabinClass: oneOf(cabinClass.enumValues).default('economy'),
})

const updateBody = z.strictObject({
  cabinClass: oneOf(cabinClass.enumValues).optional(),
  status: oneOf(['cancelled']).optional(),
}).refine((body) => body.cabinClass || body.status, 'Send at least one of: cabinClass, status')

const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newReference = () => Array.from({ length: 6 }, () => REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)]).join('')

const hasDeparted = (flight: { departureAt: Date }) => flight.departureAt.getTime() <= Date.now()

export async function listBookings(db: Database, req: Request, parent: { flightId?: string; passengerId?: string } = {}) {
  const q = parseQuery(query, req)
  const where = and(
    parent.flightId ? eq(bookings.flightId, parent.flightId) : undefined,
    parent.passengerId ? eq(bookings.passengerId, parent.passengerId) : undefined,
    q.flightId ? eq(bookings.flightId, q.flightId) : undefined,
    q.passengerId ? eq(bookings.passengerId, q.passengerId) : undefined,
    q.status ? eq(bookings.status, q.status) : undefined,
    q.cabinClass ? eq(bookings.cabinClass, q.cabinClass) : undefined,
  )
  return paginate(
    db.select().from(bookings).where(where).$dynamic(),
    db.select({ total: count() }).from(bookings).where(where), q, SORT, bookings.id,
  )
}

function createBooking(db: Database, body: z.output<typeof createBody>) {
  return db.transaction(async (tx) => {
    // Locking the flight makes simultaneous bookings queue up, so the last seat is sold only once.
    const [flight] = await tx.select().from(flights).where(eq(flights.id, body.flightId)).for('update')
    if (!flight) throw new ApiError(422, 'VALIDATION_ERROR', 'flightId does not match any flight')
    const [passenger] = await tx.select({ id: passengers.id }).from(passengers).where(eq(passengers.id, body.passengerId))
    if (!passenger) throw new ApiError(422, 'VALIDATION_ERROR', 'passengerId does not match any passenger')

    if (flight.status === 'cancelled') throw new ApiError(409, 'FLIGHT_CANCELLED', 'This flight has been cancelled')
    if (hasDeparted(flight)) throw new ApiError(409, 'FLIGHT_DEPARTED', 'This flight has already departed')

    const confirmed = await tx.select({ passengerId: bookings.passengerId }).from(bookings)
      .where(and(eq(bookings.flightId, flight.id), eq(bookings.status, 'confirmed')))
    if (confirmed.some((b) => b.passengerId === passenger.id)) {
      throw new ApiError(409, 'DUPLICATE_BOOKING', 'This passenger already has a confirmed booking on this flight')
    }
    if (confirmed.length >= flight.seatsTotal) throw new ApiError(409, 'SOLD_OUT', 'This flight has no seats left')

    // Two bookings drawing the same reference is very unlikely, but try again if it happens.
    for (let attempt = 0; attempt < 5; attempt++) {
      const [booking] = await tx.insert(bookings).values({
        id: newId('booking'),
        flightId: flight.id,
        passengerId: passenger.id,
        cabinClass: body.cabinClass,
        reference: newReference(),
        priceCents: bookingPriceCents(flight.priceCents, body.cabinClass),
      }).onConflictDoNothing({ target: bookings.reference }).returning()
      if (booking) return booking
    }
    throw new Error('Could not generate a unique booking reference')
  })
}

/** Finds a booking and locks it, refusing the sample data that must stay as it is. */
async function lockEditable(tx: Database, bookingId: string) {
  const [booking] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for('update')
  if (!booking) throw notFound('Booking')
  if (booking.isSeed) {
    throw new ApiError(403, 'BOOKING_READ_ONLY', 'Sample bookings cannot be changed or deleted. Create your own booking with POST /api/v1/bookings')
  }
  return booking
}

function updateBooking(db: Database, bookingId: string, body: z.output<typeof updateBody>) {
  return db.transaction(async (tx) => {
    const booking = await lockEditable(tx, bookingId)
    if (booking.status === 'cancelled') throw new ApiError(409, 'BOOKING_CANCELLED', 'A cancelled booking cannot be changed')
    const [flight] = await tx.select().from(flights).where(eq(flights.id, booking.flightId))
    if (hasDeparted(flight!)) throw new ApiError(409, 'FLIGHT_DEPARTED', 'This flight has already departed')

    const cabin = body.cabinClass ?? booking.cabinClass
    const [updated] = await tx.update(bookings).set({
      cabinClass: cabin,
      status: body.status ?? booking.status,
      // The price only moves when the cabin does.
      priceCents: cabin === booking.cabinClass ? booking.priceCents : bookingPriceCents(flight!.priceCents, cabin),
      updatedAt: new Date(),
    }).where(eq(bookings.id, booking.id)).returning()
    return updated!
  })
}

export function bookingsRouter(db: Database) {
  const router = Router()

  router.route('/')
    .get(async (req, res) => {
      res.json(await listBookings(db, req))
    })
    .post(async (req, res) => {
      const booking = await createBooking(db, parseBody(createBody, req))
      res.status(201).location(`${req.baseUrl}/${booking.id}`).json({ data: booking })
    })
    .all(methodNotAllowed('GET', 'POST'))

  router.route('/:id')
    .get(async (req, res) => {
      const [booking] = await db.select().from(bookings).where(eq(bookings.id, parseId('booking', req)))
      if (!booking) throw notFound('Booking')
      res.json({ data: booking })
    })
    .patch(async (req, res) => {
      res.json({ data: await updateBooking(db, parseId('booking', req), parseBody(updateBody, req)) })
    })
    .delete(async (req, res) => {
      const bookingId = parseId('booking', req)
      await db.transaction(async (tx) => {
        await lockEditable(tx, bookingId)
        await tx.delete(bookings).where(eq(bookings.id, bookingId))
      })
      res.status(204).end()
    })
    .all(methodNotAllowed('GET', 'PATCH', 'DELETE'))

  return router
}
