import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import type * as schema from './schema.js'

/** Any Postgres connection: Neon in production, in-memory Postgres in tests. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>
