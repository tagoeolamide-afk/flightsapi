import { and, count, eq, type SQL } from 'drizzle-orm'
import { Router } from 'express'
import type { Database } from '../db/database.js'
import { airlines } from '../db/schema.js'
import { methodNotAllowed, notFound } from '../http/errors.js'
import { contains, paginate } from '../http/list.js'
import { airlineCode, countryCode, listQuery, parseId, parseQuery, searchText } from '../http/validation.js'
import { listFlights } from './flights.js'

const SORT = { name: airlines.name, iataCode: airlines.iataCode, country: airlines.country, createdAt: airlines.createdAt }
const query = listQuery(['name', 'iataCode', 'country', 'createdAt'], {
  name: searchText.optional(),
  iataCode: airlineCode.optional(),
  country: countryCode.optional(),
})

export function airlinesRouter(db: Database) {
  const router = Router()

  router.route('/').get(async (req, res) => {
    const q = parseQuery(query, req)
    const where: SQL | undefined = and(
      q.name ? contains(airlines.name, q.name) : undefined,
      q.iataCode ? eq(airlines.iataCode, q.iataCode) : undefined,
      q.country ? eq(airlines.country, q.country) : undefined,
    )
    res.json(await paginate(
      db.select().from(airlines).where(where).$dynamic(),
      db.select({ total: count() }).from(airlines).where(where), q, SORT, airlines.id,
    ))
  }).all(methodNotAllowed('GET'))

  const find = async (id: string) => {
    const [airline] = await db.select().from(airlines).where(eq(airlines.id, id))
    if (!airline) throw notFound('Airline')
    return airline
  }

  router.route('/:id').get(async (req, res) => {
    res.json({ data: await find(parseId('airline', req)) })
  }).all(methodNotAllowed('GET'))

  router.route('/:id/flights').get(async (req, res) => {
    const airline = await find(parseId('airline', req))
    res.json(await listFlights(db, req, { airlineId: airline.id }))
  }).all(methodNotAllowed('GET'))

  return router
}
