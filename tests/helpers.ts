import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { loadSeed } from '../src/db/load-seed.js'
import * as schema from '../src/db/schema.js'

export const TABLES = ['airlines', 'airports', 'routes', 'flights', 'passengers', 'bookings']

/** A seeded database on a real Postgres engine running in memory, so tests need no server. */
export async function seededDatabase() {
  const client = new PGlite()
  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder: 'drizzle' })
  await loadSeed(db)

  const rows = async (query: string) => (await client.query<Record<string, any>>(query)).rows
  const count = async (query: string) => Number((await rows(`SELECT count(*) AS n FROM ${query}`))[0]!.n)
  return { client, db, rows, count }
}
