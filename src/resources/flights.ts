import { and, count, eq, getTableColumns, gte, lte, sql } from 'drizzle-orm'
import { type Request, Router } from 'express'
import type { Database } from '../db/database.js'
import { airlines, bookings, flights, flightStatus, routes } from '../db/schema.js'
import { methodNotAllowed, notFound } from '../http/errors.js'
import { paginate } from '../http/list.js'
import { airlineCode, airportCode, dateTime, id, inOrder, listQuery, oneOf, parseId, parseQuery, wholeNumber } from '../http/validation.js'
import { destination, destinationSummary, origin, originSummary } from './airport-joins.js'
import { listBookings } from './bookings.js'

const SORT = { departureAt: flights.departureAt, arrivalAt: flights.arrivalAt, priceCents: flights.priceCents, createdAt: flights.createdAt }
const query = listQuery(['departureAt', 'arrivalAt', 'priceCents', 'createdAt'], {
  airlineId: id('airline').optional(),
  routeId: id('route').optional(),
  airline: airlineCode.optional(),
  origin: airportCode.optional(),
  destination: airportCode.optional(),
  status: oneOf(flightStatus.enumValues).optional(),
  minPriceCents: wholeNumber().optional(),
  maxPriceCents: wholeNumber().optional(),
  departureFrom: dateTime('from').optional(),
  departureTo: dateTime('to').optional(),
}).refine(...inOrder('minPriceCents', 'maxPriceCents')).refine(...inOrder('departureFrom', 'departureTo'))

const seatsAvailable = sql<number>`(${flights.seatsTotal} - (
  SELECT count(*) FROM ${bookings} WHERE ${bookings.flightId} = ${flights.id} AND ${bookings.status} = 'confirmed'
))::int`

const selectFlights = (db: Database) =>
  db.select({
    ...getTableColumns(flights),
    seatsAvailable,
    airline: { id: airlines.id, iataCode: airlines.iataCode, name: airlines.name },
    origin: originSummary,
    destination: destinationSummary,
  })
    .from(flights)
    .innerJoin(airlines, eq(airlines.id, flights.airlineId))
    .innerJoin(routes, eq(routes.id, flights.routeId))
    .innerJoin(origin, eq(origin.id, routes.originAirportId))
    .innerJoin(destination, eq(destination.id, routes.destinationAirportId))

export async function listFlights(db: Database, req: Request, parent: { airlineId?: string; routeId?: string } = {}) {
  const q = parseQuery(query, req)
  const where = and(
    parent.airlineId ? eq(flights.airlineId, parent.airlineId) : undefined,
    parent.routeId ? eq(flights.routeId, parent.routeId) : undefined,
    q.airlineId ? eq(flights.airlineId, q.airlineId) : undefined,
    q.routeId ? eq(flights.routeId, q.routeId) : undefined,
    q.airline ? eq(airlines.iataCode, q.airline) : undefined,
    q.origin ? eq(origin.iataCode, q.origin) : undefined,
    q.destination ? eq(destination.iataCode, q.destination) : undefined,
    q.status ? eq(flights.status, q.status) : undefined,
    q.minPriceCents !== undefined ? gte(flights.priceCents, q.minPriceCents) : undefined,
    q.maxPriceCents !== undefined ? lte(flights.priceCents, q.maxPriceCents) : undefined,
    q.departureFrom ? gte(flights.departureAt, q.departureFrom) : undefined,
    q.departureTo ? lte(flights.departureAt, q.departureTo) : undefined,
  )
  const total = db.select({ total: count() }).from(flights)
    .innerJoin(airlines, eq(airlines.id, flights.airlineId))
    .innerJoin(routes, eq(routes.id, flights.routeId))
    .innerJoin(origin, eq(origin.id, routes.originAirportId))
    .innerJoin(destination, eq(destination.id, routes.destinationAirportId))
    .where(where)
  return paginate(selectFlights(db).where(where).$dynamic(), total, q, SORT, flights.id)
}

export function flightsRouter(db: Database) {
  const router = Router()

  router.route('/').get(async (req, res) => {
    res.json(await listFlights(db, req))
  }).all(methodNotAllowed('GET'))

  const find = async (flightId: string) => {
    const [flight] = await selectFlights(db).where(eq(flights.id, flightId))
    if (!flight) throw notFound('Flight')
    return flight
  }

  router.route('/:id').get(async (req, res) => {
    res.json({ data: await find(parseId('flight', req)) })
  }).all(methodNotAllowed('GET'))

  router.route('/:id/bookings').get(async (req, res) => {
    const flight = await find(parseId('flight', req))
    res.json(await listBookings(db, req, { flightId: flight.id }))
  }).all(methodNotAllowed('GET'))

  return router
}
