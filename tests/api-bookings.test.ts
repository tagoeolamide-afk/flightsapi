import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { startApi } from './helpers.js'

const api = await startApi()
after(api.close)

const unknownFlight = `flt_${'0'.repeat(16)}`
const unknownPassenger = `psg_${'0'.repeat(16)}`
const passengers = (await api.get('/passengers?limit=10')).body.data.map((p: any) => p.id)
const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString()
const open = (await api.get(`/flights?status=scheduled&departureFrom=${tomorrow}&limit=100`)).body.data
  .filter((f: any) => f.seatsAvailable > 20)

const book = (flightId: string, passengerId: string, extra = {}) =>
  api.request('POST', '/bookings', { flightId, passengerId, ...extra })
const expectError = (res: any, status: number, code: string) => {
  assert.deepEqual([res.status, res.body.error.code], [status, code])
  assert.deepEqual(Object.keys(res.body), ['error'])
}

test('a booking can be created, read, changed, cancelled and deleted', async () => {
  const flight = open[0]
  const created = await book(flight.id, passengers[0])
  assert.equal(created.status, 201)
  const booking = created.body.data
  assert.equal(created.headers.get('location'), `/api/v1/bookings/${booking.id}`)
  assert.match(booking.reference, /^[A-Z2-9]{6}$/)
  assert.deepEqual(
    [booking.cabinClass, booking.status, booking.priceCents, booking.isSeed],
    ['economy', 'confirmed', flight.priceCents, false],
  )
  assert.deepEqual((await api.get(`/bookings/${booking.id}`)).body.data, booking)
  const seats = async () => (await api.get(`/flights/${flight.id}`)).body.data.seatsAvailable
  assert.equal(await seats(), flight.seatsAvailable - 1)

  expectError(await book(flight.id, passengers[0]), 409, 'DUPLICATE_BOOKING')

  const upgraded = await api.request('PATCH', `/bookings/${booking.id}`, { cabinClass: 'business' })
  assert.deepEqual([upgraded.status, upgraded.body.data.priceCents], [200, flight.priceCents * 3])

  const cancelled = await api.request('PATCH', `/bookings/${booking.id}`, { status: 'cancelled' })
  assert.equal(cancelled.body.data.status, 'cancelled')
  assert.equal(await seats(), flight.seatsAvailable, 'cancelling frees the seat')
  expectError(await api.request('PATCH', `/bookings/${booking.id}`, { cabinClass: 'first' }), 409, 'BOOKING_CANCELLED')

  const deleted = await api.request('DELETE', `/bookings/${booking.id}`)
  assert.deepEqual([deleted.status, deleted.body], [204, undefined])
  expectError(await api.get(`/bookings/${booking.id}`), 404, 'NOT_FOUND')
  expectError(await api.request('DELETE', `/bookings/${booking.id}`), 404, 'NOT_FOUND')
})

test('flights that cannot be booked are refused', async () => {
  const cancelled = (await api.get(`/flights?status=cancelled&departureFrom=${tomorrow}`)).body.data[0]
  const departed = (await api.get('/flights?status=scheduled')).body.data[0]
  const [full] = await api.rows(`SELECT f.id FROM flights f JOIN bookings b ON b.flight_id = f.id AND b.status = 'confirmed'
    WHERE f.departure_at > now() GROUP BY f.id HAVING count(*) = f.seats_total LIMIT 1`)
  const [outsider] = await api.rows(`SELECT id FROM passengers p WHERE NOT EXISTS
    (SELECT 1 FROM bookings b WHERE b.passenger_id = p.id AND b.flight_id = '${full!.id}') LIMIT 1`)
  expectError(await book(cancelled.id, passengers[1]), 409, 'FLIGHT_CANCELLED')
  expectError(await book(departed.id, passengers[1]), 409, 'FLIGHT_DEPARTED')
  expectError(await book(full!.id, outsider!.id), 409, 'SOLD_OUT')
  expectError(await book(unknownFlight, passengers[1]), 422, 'VALIDATION_ERROR')
  expectError(await book(open[0].id, unknownPassenger), 422, 'VALIDATION_ERROR')
})

test('callers cannot set the price or other server fields', async () => {
  for (const extra of [{ priceCents: 1 }, { isSeed: true }, { reference: 'AAAAAA' }]) {
    expectError(await book(open[1].id, passengers[2], extra), 422, 'VALIDATION_ERROR')
  }
})

test('sample bookings cannot be changed or deleted', async () => {
  const sample = (await api.get('/bookings?status=confirmed')).body.data[0]
  expectError(await api.request('PATCH', `/bookings/${sample.id}`, { status: 'cancelled' }), 403, 'BOOKING_READ_ONLY')
  expectError(await api.request('DELETE', `/bookings/${sample.id}`), 403, 'BOOKING_READ_ONLY')
  assert.deepEqual((await api.get(`/bookings/${sample.id}`)).body.data, sample)
})
