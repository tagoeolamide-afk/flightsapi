import cors from 'cors'
import express, { Router } from 'express'
import { config } from './config.js'
import type { Database } from './db/database.js'
import { errorHandler, unknownPath } from './http/errors.js'
import { airlinesRouter } from './resources/airlines.js'
import { airportsRouter } from './resources/airports.js'
import { bookingsRouter } from './resources/bookings.js'
import { flightsRouter } from './resources/flights.js'
import { passengersRouter } from './resources/passengers.js'
import { routesRouter } from './resources/routes.js'

export function createApp(db: Database) {
  const app = express()
  app.disable('x-powered-by')
  // Public API: any website may call it from the browser.
  app.use(cors({ exposedHeaders: ['Location'] }))
  app.use(express.json({ limit: config.maxBodySize }))

  const v1 = Router()
  v1.use('/airlines', airlinesRouter(db))
  v1.use('/airports', airportsRouter(db))
  v1.use('/routes', routesRouter(db))
  v1.use('/flights', flightsRouter(db))
  v1.use('/passengers', passengersRouter(db))
  v1.use('/bookings', bookingsRouter(db))
  app.use('/api/v1', v1)

  app.use(unknownPath)
  app.use(errorHandler)
  return app
}
