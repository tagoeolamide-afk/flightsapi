import 'dotenv/config'
import { attachDatabasePool } from '@vercel/functions'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from './schema.js'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.')

export const pool = new pg.Pool({
  // pg already checks the server's certificate for "require". Saying so in full avoids a warning on every start.
  connectionString: process.env.DATABASE_URL.replace('sslmode=require', 'sslmode=verify-full'),
  max: 5,
  // Leaves time for Neon to wake up after a quiet spell.
  connectionTimeoutMillis: 15_000,
})
// An idle connection can drop at any time. Without a listener that would stop the whole process.
pool.on('error', (error) => console.error('Idle database connection lost:', error.message))
// Closes idle connections before Vercel pauses the function. Does nothing elsewhere.
attachDatabasePool(pool)

export const db = drizzle(pool, { schema })
