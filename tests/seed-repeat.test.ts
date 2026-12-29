import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { newId } from '../src/db/ids.js'
import { loadSeed } from '../src/db/load-seed.js'
import * as schema from '../src/db/schema.js'
import { seededDatabase, TABLES } from './helpers.js'

const { client, db, rows, count } = await seededDatabase()
after(() => client.close())

const counts = () => Promise.all(TABLES.map(count))
const ids = () => Promise.all(TABLES.map((t) => rows(`SELECT id FROM ${t} ORDER BY id`)))

test('seeding again, even weeks later, adds nothing and keeps bookings made by visitors', async () => {
  const [flight] = await rows(`SELECT id FROM flights WHERE seats_total > 100 LIMIT 1`)
  const [passenger] = await rows(`SELECT id FROM passengers p WHERE NOT EXISTS
    (SELECT 1 FROM bookings b WHERE b.passenger_id = p.id AND b.flight_id = '${flight!.id}') LIMIT 1`)
  const visitor = newId('booking')
  await db.insert(schema.bookings).values({
    id: visitor, flightId: flight!.id, passengerId: passenger!.id, reference: 'VISIT0', priceCents: 100,
  })
  const [countsBefore, idsBefore, [dateBefore]] = [await counts(), await ids(), await rows('SELECT max(departure_at) AS d FROM flights')]

  await loadSeed(db)
  assert.deepEqual(await counts(), countsBefore)
  await loadSeed(db, new Date(Date.now() + 30 * 86_400_000))

  assert.deepEqual(await counts(), countsBefore)
  assert.deepEqual(await ids(), idsBefore)
  assert.equal(await count(`bookings WHERE id = '${visitor}' AND NOT is_seed`), 1)
  const [dateAfter] = await rows('SELECT max(departure_at) AS d FROM flights')
  assert.equal(dateAfter!.d - dateBefore!.d, 30 * 86_400_000)
})
