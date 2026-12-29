import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { loadSeed } from '../src/db/load-seed.js'
import * as schema from '../src/db/schema.js'
import { SNAPSHOT } from './helpers.js'

// Migrates and seeds one database, so each test file can start from a copy instead of repeating it.
const client = new PGlite()
const db = drizzle(client, { schema })
await migrate(db, { migrationsFolder: 'drizzle' })
await loadSeed(db)
mkdirSync(dirname(SNAPSHOT), { recursive: true })
writeFileSync(SNAPSHOT, Buffer.from(await (await client.dumpDataDir('none')).arrayBuffer()))
await client.close()
