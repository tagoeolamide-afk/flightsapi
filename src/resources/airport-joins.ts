import { alias } from 'drizzle-orm/pg-core'
import { airports } from '../db/schema.js'

// The airports table is joined twice, once for each end of a route.
export const origin = alias(airports, 'origin')
export const destination = alias(airports, 'destination')

const summary = (t: typeof origin | typeof destination) =>
  ({ id: t.id, iataCode: t.iataCode, city: t.city, country: t.country })

export const originSummary = summary(origin)
export const destinationSummary = summary(destination)
