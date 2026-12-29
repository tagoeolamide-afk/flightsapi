import { and, count, eq } from 'drizzle-orm'
import { Router } from 'express'
import type { Database } from '../db/database.js'
import { passengers } from '../db/schema.js'
import { methodNotAllowed, notFound } from '../http/errors.js'
import { contains, paginate } from '../http/list.js'
import { countryCode, listQuery, parseId, parseQuery, searchText } from '../http/validation.js'
import { listBookings } from './bookings.js'

const SORT = {
  lastName: passengers.lastName, firstName: passengers.firstName, dateOfBirth: passengers.dateOfBirth, createdAt: passengers.createdAt,
}
const query = listQuery(['lastName', 'firstName', 'dateOfBirth', 'createdAt'], {
  firstName: searchText.optional(),
  lastName: searchText.optional(),
  nationality: countryCode.optional(),
})

export function passengersRouter(db: Database) {
  const router = Router()

  router.route('/').get(async (req, res) => {
    const q = parseQuery(query, req)
    const where = and(
      q.firstName ? contains(passengers.firstName, q.firstName) : undefined,
      q.lastName ? contains(passengers.lastName, q.lastName) : undefined,
      q.nationality ? eq(passengers.nationality, q.nationality) : undefined,
    )
    res.json(await paginate(
      db.select().from(passengers).where(where).$dynamic(),
      db.select({ total: count() }).from(passengers).where(where), q, SORT, passengers.id,
    ))
  }).all(methodNotAllowed('GET'))

  const find = async (id: string) => {
    const [passenger] = await db.select().from(passengers).where(eq(passengers.id, id))
    if (!passenger) throw notFound('Passenger')
    return passenger
  }

  router.route('/:id').get(async (req, res) => {
    res.json({ data: await find(parseId('passenger', req)) })
  }).all(methodNotAllowed('GET'))

  router.route('/:id/bookings').get(async (req, res) => {
    const passenger = await find(parseId('passenger', req))
    res.json(await listBookings(db, req, { passengerId: passenger.id }))
  }).all(methodNotAllowed('GET'))

  return router
}
