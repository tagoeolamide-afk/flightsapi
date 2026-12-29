import { and, count, eq, getTableColumns, gte, lte } from 'drizzle-orm'
import { type Request, Router } from 'express'
import type { Database } from '../db/database.js'
import { routes } from '../db/schema.js'
import { methodNotAllowed, notFound } from '../http/errors.js'
import { paginate } from '../http/list.js'
import { airportCode, countryCode, id, inOrder, listQuery, parseId, parseQuery, wholeNumber } from '../http/validation.js'
import { destination, destinationSummary, origin, originSummary } from './airport-joins.js'
import { listFlights } from './flights.js'

const SORT = { distanceKm: routes.distanceKm, durationMinutes: routes.durationMinutes, createdAt: routes.createdAt }
const query = listQuery(['distanceKm', 'durationMinutes', 'createdAt'], {
  originAirportId: id('airport').optional(),
  destinationAirportId: id('airport').optional(),
  origin: airportCode.optional(),
  destination: airportCode.optional(),
  originCountry: countryCode.optional(),
  destinationCountry: countryCode.optional(),
  minDistanceKm: wholeNumber().optional(),
  maxDistanceKm: wholeNumber().optional(),
}).refine(...inOrder('minDistanceKm', 'maxDistanceKm'))

const selectRoutes = (db: Database) =>
  db.select({ ...getTableColumns(routes), origin: originSummary, destination: destinationSummary })
    .from(routes)
    .innerJoin(origin, eq(origin.id, routes.originAirportId))
    .innerJoin(destination, eq(destination.id, routes.destinationAirportId))

export async function listRoutes(db: Database, req: Request, parent: { originAirportId?: string } = {}) {
  const q = parseQuery(query, req)
  const where = and(
    parent.originAirportId ? eq(routes.originAirportId, parent.originAirportId) : undefined,
    q.originAirportId ? eq(routes.originAirportId, q.originAirportId) : undefined,
    q.destinationAirportId ? eq(routes.destinationAirportId, q.destinationAirportId) : undefined,
    q.origin ? eq(origin.iataCode, q.origin) : undefined,
    q.destination ? eq(destination.iataCode, q.destination) : undefined,
    q.originCountry ? eq(origin.country, q.originCountry) : undefined,
    q.destinationCountry ? eq(destination.country, q.destinationCountry) : undefined,
    q.minDistanceKm !== undefined ? gte(routes.distanceKm, q.minDistanceKm) : undefined,
    q.maxDistanceKm !== undefined ? lte(routes.distanceKm, q.maxDistanceKm) : undefined,
  )
  const total = db.select({ total: count() }).from(routes)
    .innerJoin(origin, eq(origin.id, routes.originAirportId))
    .innerJoin(destination, eq(destination.id, routes.destinationAirportId))
    .where(where)
  return paginate(selectRoutes(db).where(where).$dynamic(), total, q, SORT, routes.id)
}

export function routesRouter(db: Database) {
  const router = Router()

  router.route('/').get(async (req, res) => {
    res.json(await listRoutes(db, req))
  }).all(methodNotAllowed('GET'))

  const find = async (routeId: string) => {
    const [route] = await selectRoutes(db).where(eq(routes.id, routeId))
    if (!route) throw notFound('Route')
    return route
  }

  router.route('/:id').get(async (req, res) => {
    res.json({ data: await find(parseId('route', req)) })
  }).all(methodNotAllowed('GET'))

  router.route('/:id/flights').get(async (req, res) => {
    const route = await find(parseId('route', req))
    res.json(await listFlights(db, req, { routeId: route.id }))
  }).all(methodNotAllowed('GET'))

  return router
}
