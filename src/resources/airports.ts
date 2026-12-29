import { and, count, eq } from 'drizzle-orm'
import { Router } from 'express'
import type { Database } from '../db/database.js'
import { airports } from '../db/schema.js'
import { methodNotAllowed, notFound } from '../http/errors.js'
import { contains, paginate } from '../http/list.js'
import { airportCode, countryCode, listQuery, parseId, parseQuery, searchText } from '../http/validation.js'
import { listRoutes } from './routes.js'

const SORT = {
  name: airports.name, iataCode: airports.iataCode, city: airports.city, country: airports.country, createdAt: airports.createdAt,
}
const query = listQuery(['name', 'iataCode', 'city', 'country', 'createdAt'], {
  name: searchText.optional(),
  iataCode: airportCode.optional(),
  city: searchText.optional(),
  country: countryCode.optional(),
})

export function airportsRouter(db: Database) {
  const router = Router()

  router.route('/').get(async (req, res) => {
    const q = parseQuery(query, req)
    const where = and(
      q.name ? contains(airports.name, q.name) : undefined,
      q.iataCode ? eq(airports.iataCode, q.iataCode) : undefined,
      q.city ? contains(airports.city, q.city) : undefined,
      q.country ? eq(airports.country, q.country) : undefined,
    )
    res.json(await paginate(
      db.select().from(airports).where(where).$dynamic(),
      db.select({ total: count() }).from(airports).where(where), q, SORT, airports.id,
    ))
  }).all(methodNotAllowed('GET'))

  const find = async (id: string) => {
    const [airport] = await db.select().from(airports).where(eq(airports.id, id))
    if (!airport) throw notFound('Airport')
    return airport
  }

  router.route('/:id').get(async (req, res) => {
    res.json({ data: await find(parseId('airport', req)) })
  }).all(methodNotAllowed('GET'))

  // Routes that leave from this airport.
  router.route('/:id/routes').get(async (req, res) => {
    const airport = await find(parseId('airport', req))
    res.json(await listRoutes(db, req, { originAirportId: airport.id }))
  }).all(methodNotAllowed('GET'))

  return router
}
