import type { Express } from 'express'
import { config } from './config.js'
import { createApp } from './create-app.js'
import { db } from './db/client.js'

// The entry point, both on your machine and on Vercel.
const app: Express = createApp(db)

app.listen(config.port, (error) => {
  if (error) throw error
  console.log(`Flights API listening on http://localhost:${config.port}/api/v1`)
})

export default app
