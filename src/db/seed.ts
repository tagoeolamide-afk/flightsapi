import { db, pool } from './client.js'
import { loadSeed } from './load-seed.js'

try {
  console.table(await loadSeed(db))
} finally {
  await pool.end()
}
