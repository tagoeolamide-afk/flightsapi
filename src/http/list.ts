import { asc, desc, type SQL, sql } from 'drizzle-orm'
import type { PgColumn, PgSelect } from 'drizzle-orm/pg-core'

type Paging = { limit: number; offset: number; sort: string; order: 'asc' | 'desc' }

/** Case-insensitive search that treats % and _ as ordinary characters. */
export const contains = (column: PgColumn, text: string) =>
  sql`${column} ILIKE ${`%${text.replace(/[\\%_]/g, '\\$&')}%`}`

/** Runs a list query and its count, and wraps the result in the list envelope. */
export async function paginate<Q extends PgSelect>(
  query: Q,
  count: PromiseLike<{ total: number }[]>,
  { limit, offset, sort, order }: Paging,
  sortColumns: Record<string, PgColumn>,
  idColumn: PgColumn,
) {
  const direction = order === 'desc' ? desc : asc
  // The identifier breaks ties, so a record never repeats or goes missing between pages.
  const orderBy: SQL[] = [direction(sortColumns[sort]!), asc(idColumn)]
  const [data, [counted]] = await Promise.all([query.orderBy(...orderBy).limit(limit).offset(offset), count])
  const total = counted!.total
  return { data: data as Awaited<Q>, meta: { total, limit, offset, hasMore: offset + data.length < total } }
}
