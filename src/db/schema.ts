import { sql } from 'drizzle-orm'
import {
  boolean, check, date, doublePrecision, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex,
} from 'drizzle-orm/pg-core'

export const flightStatus = pgEnum('flight_status', ['scheduled', 'delayed', 'cancelled'])
export const cabinClass = pgEnum('cabin_class', ['economy', 'business', 'first'])
export const bookingStatus = pgEnum('booking_status', ['confirmed', 'cancelled'])

const datetime = (name: string) => timestamp(name, { withTimezone: true, precision: 3 })

const base = {
  id: text('id').primaryKey(),
  createdAt: datetime('created_at').notNull().defaultNow(),
  updatedAt: datetime('updated_at').notNull().defaultNow(),
}

export const airlines = pgTable('airlines', {
  ...base,
  name: text('name').notNull(),
  iataCode: text('iata_code').notNull().unique(),
  country: text('country').notNull(),
})

export const airports = pgTable('airports', {
  ...base,
  name: text('name').notNull(),
  iataCode: text('iata_code').notNull().unique(),
  city: text('city').notNull(),
  country: text('country').notNull(),
  timezone: text('timezone').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
})

export const routes = pgTable('routes', {
  ...base,
  originAirportId: text('origin_airport_id').notNull().references(() => airports.id),
  destinationAirportId: text('destination_airport_id').notNull().references(() => airports.id),
  distanceKm: integer('distance_km').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
}, (t) => [
  uniqueIndex('routes_origin_destination_unique').on(t.originAirportId, t.destinationAirportId),
  index('routes_destination_idx').on(t.destinationAirportId),
  check('routes_airports_differ', sql`${t.originAirportId} <> ${t.destinationAirportId}`),
])

export const flights = pgTable('flights', {
  ...base,
  airlineId: text('airline_id').notNull().references(() => airlines.id),
  routeId: text('route_id').notNull().references(() => routes.id),
  flightNumber: text('flight_number').notNull(),
  departureAt: datetime('departure_at').notNull(),
  arrivalAt: datetime('arrival_at').notNull(),
  status: flightStatus('status').notNull().default('scheduled'),
  delayMinutes: integer('delay_minutes'),
  priceCents: integer('price_cents').notNull(),
  seatsTotal: integer('seats_total').notNull(),
}, (t) => [
  index('flights_airline_idx').on(t.airlineId),
  index('flights_route_idx').on(t.routeId),
  index('flights_departure_idx').on(t.departureAt),
  index('flights_price_idx').on(t.priceCents),
  check('flights_arrive_after_departure', sql`${t.arrivalAt} > ${t.departureAt}`),
  check('flights_delay_matches_status', sql`(${t.status} = 'delayed') = (${t.delayMinutes} IS NOT NULL)`),
  check('flights_positive_numbers', sql`${t.priceCents} > 0 AND ${t.seatsTotal} > 0`),
])

export const passengers = pgTable('passengers', {
  ...base,
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  email: text('email').notNull().unique(),
  nationality: text('nationality').notNull(),
  dateOfBirth: date('date_of_birth', { mode: 'string' }).notNull(),
  phone: text('phone'),
})

export const bookings = pgTable('bookings', {
  ...base,
  flightId: text('flight_id').notNull().references(() => flights.id),
  passengerId: text('passenger_id').notNull().references(() => passengers.id),
  cabinClass: cabinClass('cabin_class').notNull().default('economy'),
  status: bookingStatus('status').notNull().default('confirmed'),
  reference: text('reference').notNull().unique(),
  priceCents: integer('price_cents').notNull(),
  isSeed: boolean('is_seed').notNull().default(false),
}, (t) => [
  index('bookings_flight_idx').on(t.flightId),
  index('bookings_passenger_idx').on(t.passengerId),
  // A passenger can hold only one confirmed booking per flight.
  uniqueIndex('bookings_one_confirmed_per_flight').on(t.passengerId, t.flightId).where(sql`${t.status} = 'confirmed'`),
])

// Not an API resource: counts recent requests from each caller. Rows are short-lived.
export const rateLimits = pgTable('rate_limits', {
  caller: text('caller').primaryKey(),
  windowStart: datetime('window_start').notNull(),
  requests: integer('requests').notNull(),
})
