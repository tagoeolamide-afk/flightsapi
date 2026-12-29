import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { createApp } from '../src/create-app.js'
import * as schema from '../src/db/schema.js'

// Written by build-snapshot.ts, which `npm test` runs first.
export const SNAPSHOT = 'node_modules/.cache/flights-api/test-db.tar'

export const TABLES = ['airlines', 'airports', 'routes', 'flights', 'passengers', 'bookings']

/** A private copy of the seeded database, on a real Postgres engine in memory, so tests need no server. */
export async function seededDatabase() {
  const client = new PGlite({ loadDataDir: new Blob([readFileSync(SNAPSHOT)]) })
  const db = drizzle(client, { schema })

  const rows = async (query: string) => (await client.query<Record<string, any>>(query)).rows
  const count = async (query: string) => Number((await rows(`SELECT count(*) AS n FROM ${query}`))[0]!.n)
  return { client, db, rows, count }
}

/** The API running on a free port, backed by its own seeded database. */
export async function startApi(limits = { maxRequests: 1_000_000, windowSeconds: 60, cleanupChance: 0 }, log: (line: string) => void = () => {}) {
  const database = await seededDatabase()
  const server = createApp(database.db, limits, log).listen(0)
  // Loading another test file's database can freeze the process for longer than the usual 5 second
  // idle timeout, which would close a connection just as a test reuses it.
  server.keepAliveTimeout = 0
  await once(server, 'listening')
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  const request = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + '/api/v1' + path, {
      method,
      ...(body !== undefined && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    })
    const text = await res.text()
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : undefined }
  }
  const close = async () => {
    server.closeAllConnections()
    server.close()
    await database.client.close()
  }
  return { ...database, base, request, get: (path: string) => request('GET', path), close }
}
