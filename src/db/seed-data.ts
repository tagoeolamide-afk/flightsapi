import { readFileSync } from 'node:fs'
import {
  type Faker, fakerDE, fakerEN_GB, fakerEN_GH, fakerEN_IN, fakerEN_NG, fakerEN_US, fakerEN_ZA, fakerES,
  fakerES_MX, fakerFR, fakerIT, fakerNL, fakerPL, fakerPT_BR, fakerSV, fakerTR, faker,
} from '@faker-js/faker'
import { seedId } from './ids.js'
import { bookingPriceCents, type CabinClass } from './pricing.js'
import type { airlines, airports, bookings, flights, passengers, routes } from './schema.js'

const COUNTS = { flights: 2400, passengers: 1200, bookings: 4000, soldOutFlights: 8 }
const RANDOM_SEED = 20270101
const DAY = 86_400_000
const MINUTE = 60_000

type Reference = {
  airlines: { iataCode: string; name: string; country: string }[]
  airports: {
    iataCode: string; name: string; city: string; country: string; timezone: string
    latitude: number; longitude: number
  }[]
  routes: { origin: string; destination: string; distanceKm: number; airlines: string[] }[]
}

// Names match nationality where Faker has a Latin-script locale for it.
const NATIONALITIES: [string, Faker][] = [
  ['GB', fakerEN_GB], ['US', fakerEN_US], ['NG', fakerEN_NG], ['GH', fakerEN_GH], ['ZA', fakerEN_ZA],
  ['IN', fakerEN_IN], ['DE', fakerDE], ['FR', fakerFR], ['ES', fakerES], ['MX', fakerES_MX],
  ['IT', fakerIT], ['NL', fakerNL], ['PL', fakerPL], ['BR', fakerPT_BR], ['SE', fakerSV], ['TR', fakerTR],
]

const ascii = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replaceAll('ł', 'l').replaceAll('ı', 'i').replaceAll('ß', 'ss').replaceAll('ø', 'o').replaceAll('æ', 'ae')
    .replace(/[^a-z]/g, '')

/**
 * Builds the whole dataset. Everything is fixed except dates, which are placed
 * relative to `anchor` so there are always past and upcoming flights.
 */
export function buildSeedData(anchor: Date) {
  const reference: Reference = JSON.parse(
    readFileSync(new URL('../../data/reference.json', import.meta.url), 'utf8'),
  )
  faker.seed(RANDOM_SEED)
  NATIONALITIES.forEach(([, locale], i) => locale.seed(RANDOM_SEED + i))

  const day0 = Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate())
  const at = (days: number, minutes = 0) => new Date(day0 + days * DAY + minutes * MINUTE)
  const stamps = (created: Date, updated = created) => ({ createdAt: created, updatedAt: updated })

  const airlineRows: (typeof airlines.$inferInsert)[] = reference.airlines.map((a) => ({
    id: seedId('airline', a.iataCode), ...a, ...stamps(at(-700)),
  }))
  const airportRows: (typeof airports.$inferInsert)[] = reference.airports.map((a) => ({
    id: seedId('airport', a.iataCode), ...a, ...stamps(at(-700)),
  }))

  const routeRows = reference.routes.map((r) => ({
    id: seedId('route', `${r.origin}-${r.destination}`),
    originAirportId: seedId('airport', r.origin),
    destinationAirportId: seedId('airport', r.destination),
    distanceKm: r.distanceKm,
    // Cruise at 850 km/h plus 30 minutes for take-off and landing, to the nearest 5 minutes.
    durationMinutes: Math.round((30 + (r.distanceKm / 850) * 60) / 5) * 5,
    ...stamps(at(-600)),
  })) satisfies (typeof routes.$inferInsert)[]

  // One entry per airline per route. Cover every route and every airline first, then fill at random.
  const services = reference.routes.flatMap((r, i) => r.airlines.map((airline) => ({ airline, route: routeRows[i]! })))
  const shuffled = faker.helpers.shuffle(services)
  const seen = new Set<string>()
  const covering = shuffled.filter(({ airline, route }) => {
    const isNew = !seen.has(airline) || !seen.has(route.id)
    seen.add(airline).add(route.id)
    return isNew
  })
  const schedule = [
    ...covering,
    ...Array.from({ length: COUNTS.flights - covering.length }, () => faker.helpers.arrayElement(services)),
  ]

  // An airline keeps one flight number per route, and never reuses it on another route.
  const flightNumbers = new Map<string, string>()
  const takenNumbers = new Set<string>()
  const flightNumberFor = (airline: string, routeId: string) => {
    const key = `${airline}:${routeId}`
    let number = flightNumbers.get(key)
    while (!number) {
      const candidate = `${airline}${faker.number.int({ min: 100, max: 2999 })}`
      if (!takenNumbers.has(candidate)) number = candidate
    }
    takenNumbers.add(number)
    flightNumbers.set(key, number)
    return number
  }

  const flightRows = schedule.map(({ airline, route }, i) => {
    const soldOut = i < COUNTS.soldOutFlights
    const dayOffset = soldOut ? faker.number.int({ min: 5, max: 60 }) : faker.number.int({ min: -60, max: 180 })
    const departureAt = at(dayOffset, faker.number.int({ min: 60, max: 287 }) * 5)
    const roll = faker.number.float()
    // Delays are only announced close to departure, so future flights are never delayed.
    const status = soldOut ? 'scheduled' : roll < 0.04 ? 'cancelled' : roll < 0.22 && dayOffset < 0 ? 'delayed' : 'scheduled'
    const fare = (40 + route.distanceKm * 0.07) * faker.number.float({ min: 0.8, max: 1.4 })
    const longHaul = route.distanceKm > 4500
    return {
      id: seedId('flight', String(i)),
      airlineId: seedId('airline', airline),
      routeId: route.id,
      flightNumber: flightNumberFor(airline, route.id),
      departureAt,
      arrivalAt: new Date(departureAt.getTime() + route.durationMinutes * MINUTE),
      status: status as 'scheduled' | 'delayed' | 'cancelled',
      delayMinutes: status === 'delayed' ? faker.number.int({ min: 3, max: 48 }) * 5 : null,
      priceCents: Math.round(fare) * 100,
      seatsTotal: soldOut ? 50 : faker.helpers.arrayElement(longHaul ? [242, 290, 325, 396] : [76, 120, 150, 180, 189]),
      ...stamps(at(-faker.number.int({ min: 300, max: 360 }))),
    }
  }) satisfies (typeof flights.$inferInsert)[]

  const passengerRows: (typeof passengers.$inferInsert)[] = Array.from({ length: COUNTS.passengers }, (_, i) => {
    const [nationality, locale] = faker.helpers.arrayElement(NATIONALITIES)
    const firstName = locale.person.firstName()
    const lastName = locale.person.lastName()
    return {
      id: seedId('passenger', String(i)),
      firstName,
      lastName,
      email: `${ascii(firstName)}.${ascii(lastName)}${i + 1}@example.com`,
      nationality,
      dateOfBirth: faker.date.between({ from: '1945-01-01', to: '2006-12-31' }).toISOString().slice(0, 10),
      // 555-01xx numbers are reserved for fiction, so these can never reach a real person.
      phone: faker.helpers.maybe(
        () => `+1${faker.helpers.arrayElement(['202', '212', '312', '415', '617'])}55501${faker.string.numeric(2)}`,
        { probability: 0.8 },
      ) ?? null,
      ...stamps(at(-faker.number.int({ min: 370, max: 500 }))),
    }
  })

  const references = new Set<string>()
  const newReference = () => {
    let reference: string
    do reference = faker.string.fromCharacters('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6)
    while (references.has(reference))
    references.add(reference)
    return reference
  }

  const pairs = new Set<string>()
  const bookingRows: (typeof bookings.$inferInsert)[] = []
  const addBooking = (flight: (typeof flightRows)[number], passengerId: string, forceConfirmed = false) => {
    const pair = `${passengerId}:${flight.id}`
    if (pairs.has(pair)) return
    pairs.add(pair)
    const cabinClass: CabinClass = faker.helpers.weightedArrayElement([
      { value: 'economy', weight: 84 }, { value: 'business', weight: 13 }, { value: 'first', weight: 3 },
    ])
    const cancelled = !forceConfirmed && (flight.status === 'cancelled' || faker.number.float() < 0.08)
    // Booked up to 90 days before departure, and never in the future.
    const latest = Math.min(flight.departureAt.getTime(), day0)
    const createdAt = new Date(latest - faker.number.int({ min: 24 * 60, max: 90 * 24 * 60 }) * MINUTE)
    const cancelledAt = new Date(createdAt.getTime() + faker.number.float({ min: 0.1, max: 0.9 }) * (latest - createdAt.getTime()))
    bookingRows.push({
      id: seedId('booking', pair),
      flightId: flight.id,
      passengerId,
      cabinClass,
      status: cancelled ? 'cancelled' : 'confirmed',
      reference: newReference(),
      priceCents: bookingPriceCents(flight.priceCents, cabinClass),
      isSeed: true,
      ...stamps(createdAt, cancelled ? cancelledAt : createdAt),
    })
  }

  for (const flight of flightRows.slice(0, COUNTS.soldOutFlights)) {
    for (const passenger of faker.helpers.arrayElements(passengerRows, flight.seatsTotal)) {
      addBooking(flight, passenger.id, true)
    }
  }
  const openFlights = flightRows.slice(COUNTS.soldOutFlights)
  while (bookingRows.length < COUNTS.bookings) {
    addBooking(faker.helpers.arrayElement(openFlights), faker.helpers.arrayElement(passengerRows).id)
  }

  return {
    airlines: airlineRows, airports: airportRows, routes: routeRows,
    flights: flightRows, passengers: passengerRows, bookings: bookingRows,
  }
}
