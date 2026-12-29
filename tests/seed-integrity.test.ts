import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { newId } from '../src/db/ids.js'
import { seededDatabase, TABLES } from './helpers.js'

const { client, count } = await seededDatabase()
after(() => client.close())

test('every resource has at least 200 records', async () => {
  for (const table of TABLES) assert.ok(await count(table) >= 200, table)
})

test('every airline, airport and route is used', async () => {
  assert.equal(await count('airlines a WHERE NOT EXISTS (SELECT 1 FROM flights f WHERE f.airline_id = a.id)'), 0)
  assert.equal(await count('airports a WHERE NOT EXISTS (SELECT 1 FROM routes r WHERE r.origin_airport_id = a.id)'), 0)
  assert.equal(await count('routes r WHERE NOT EXISTS (SELECT 1 FROM flights f WHERE f.route_id = r.id)'), 0)
})

test('identifiers have the documented shape', async () => {
  const prefixes = ['aln', 'apt', 'rte', 'flt', 'psg', 'bkg']
  for (const [i, t] of TABLES.entries()) {
    assert.equal(await count(`${t} WHERE id !~ '^${prefixes[i]}_[0-9a-z]{16}$'`), 0, t)
  }
  assert.match(newId('booking'), /^bkg_[0-9a-z]{16}$/)
})

test('routes are international', async () => {
  assert.equal(await count(`routes r JOIN airports o ON o.id = r.origin_airport_id
    JOIN airports d ON d.id = r.destination_airport_id WHERE o.country = d.country`), 0)
})

test('some flights are sold out and none is oversold', async () => {
  const seats = `(SELECT f.seats_total - count(b.id) AS free FROM flights f
    LEFT JOIN bookings b ON b.flight_id = f.id AND b.status = 'confirmed' GROUP BY f.id) s`
  assert.equal(await count(`${seats} WHERE free < 0`), 0)
  assert.equal(await count(`${seats} WHERE free = 0`), 8)
})

test('records make sense in time', async () => {
  assert.ok(await count('flights WHERE departure_at > now()') > 500)
  assert.ok(await count('flights WHERE departure_at < now()') > 200)
  assert.equal(await count('bookings WHERE created_at > now() OR updated_at > now() OR updated_at < created_at'), 0)
  assert.equal(await count('bookings b JOIN flights f ON f.id = b.flight_id WHERE b.created_at >= f.departure_at'), 0)
  assert.equal(await count('bookings b JOIN flights f ON f.id = b.flight_id WHERE b.created_at < f.created_at'), 0)
  assert.equal(await count('bookings b JOIN passengers p ON p.id = b.passenger_id WHERE b.created_at < p.created_at'), 0)
  assert.equal(await count(`bookings b JOIN flights f ON f.id = b.flight_id WHERE b.status = 'confirmed' AND f.status = 'cancelled'`), 0)
})
