import { getTableColumns, sql } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT, PgTable } from 'drizzle-orm/pg-core'
import * as schema from './schema.js'
import { buildSeedData } from './seed-data.js'

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>

const BATCH_SIZE = 500

/** Inserts the dataset, updating any row that already exists. All or nothing. */
export async function loadSeed(db: Database, anchor = new Date()) {
  const data = buildSeedData(anchor)
  await db.transaction(async (tx) => {
    // Parents before children, so every foreign key already exists.
    for (const name of ['airlines', 'airports', 'routes', 'flights', 'passengers', 'bookings'] as const) {
      const table = schema[name] as PgTable & { id: typeof schema.airlines.id }
      const updates = Object.fromEntries(
        Object.entries(getTableColumns(table))
          .filter(([key]) => key !== 'id')
          .map(([key, column]) => [key, sql`excluded.${sql.identifier(column.name)}`]),
      )
      const rows = data[name]
      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        await tx.insert(table).values(rows.slice(i, i + BATCH_SIZE)).onConflictDoUpdate({ target: table.id, set: updates })
      }
    }
  })
  return Object.fromEntries(Object.entries(data).map(([name, rows]) => [name, rows.length]))
}
