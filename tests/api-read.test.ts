import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { startApi, TABLES } from './helpers.js'

const api = await startApi()
after(api.close)
const PREFIX: Record<string, string> = { airlines: 'aln', airports: 'apt', routes: 'rte', flights: 'flt', passengers: 'psg', bookings: 'bkg' }

for (const name of TABLES) {
  test(`${name}: list envelope and item`, async () => {
    const { status, body } = await api.get(`/${name}`)
    assert.equal(status, 200)
    assert.equal(body.data.length, 20)
    assert.deepEqual(body.meta, { total: await api.count(name), limit: 20, offset: 0, hasMore: true })

    const item = await api.get(`/${name}/${body.data[0].id}`)
    assert.equal(item.status, 200)
    assert.deepEqual(item.body, { data: body.data[0] })

    const missing = await api.get(`/${name}/${PREFIX[name]}_${'0'.repeat(16)}`)
    assert.equal(missing.status, 404)
    assert.equal(missing.body.error.code, 'NOT_FOUND')
    assert.equal((await api.get(`/${name}/123`)).status, 400)
  })
}

test('paging through a list returns every record exactly once', async () => {
  const seen: string[] = []
  // Many routes share a duration, so this also proves ties are broken consistently.
  for (let offset = 0, more = true; more; offset += 100) {
    const { body } = await api.get(`/routes?sort=durationMinutes&limit=100&offset=${offset}`)
    seen.push(...body.data.map((r: any) => r.id))
    more = body.meta.hasMore
  }
  assert.equal(seen.length, 640)
  assert.equal(new Set(seen).size, 640)
  const past = await api.get('/routes?offset=5000')
  assert.deepEqual([past.status, past.body.data, past.body.meta.hasMore], [200, [], false])
})

test('every advertised sort field works in both directions', async () => {
  const fields: Record<string, string[]> = {
    airlines: ['name', 'iataCode', 'country', 'createdAt'],
    airports: ['name', 'iataCode', 'city', 'country', 'createdAt'],
    routes: ['distanceKm', 'durationMinutes', 'createdAt'],
    flights: ['departureAt', 'arrivalAt', 'priceCents', 'createdAt'],
    passengers: ['lastName', 'firstName', 'dateOfBirth', 'createdAt'],
    bookings: ['createdAt', 'updatedAt', 'priceCents'],
  }
  for (const [name, sorts] of Object.entries(fields)) {
    for (const sort of sorts) for (const order of ['asc', 'desc']) {
      assert.equal((await api.get(`/${name}?sort=${sort}&order=${order}&limit=1`)).status, 200, `${name} ${sort}`)
    }
  }
  const prices = (await api.get('/flights?sort=priceCents&order=desc&limit=100')).body.data.map((f: any) => f.priceCents)
  assert.deepEqual(prices, [...prices].sort((a, b) => b - a))
})

test('filters narrow the results and combine', async () => {
  const check = async (path: string, matches: (row: any) => boolean) => {
    const { status, body } = await api.get(path)
    assert.equal(status, 200, path)
    assert.ok(body.meta.total > 0, `${path} found nothing`)
    assert.ok(body.data.every(matches), path)
    return body
  }
  const route = (await api.get('/routes')).body.data[0]
  const flight = (await api.get('/flights')).body.data[0]
  const booking = (await api.get('/bookings')).body.data[0]

  await check('/airlines?country=gb&name=air', (a) => a.country === 'GB' && /air/i.test(a.name))
  await check('/airlines?iataCode=BA', (a) => a.iataCode === 'BA')
  await check('/airports?city=london&country=GB&name=a', (a) => /london/i.test(a.city))
  await check('/airports?iataCode=lhr', (a) => a.iataCode === 'LHR')
  await check(`/routes?origin=${route.origin.iataCode}&destination=${route.destination.iataCode}`, (r) => r.id === route.id)
  await check(`/routes?originAirportId=${route.originAirportId}&destinationAirportId=${route.destinationAirportId}`, (r) => r.id === route.id)
  await check('/routes?originCountry=GB&destinationCountry=US&minDistanceKm=5000&maxDistanceKm=9000',
    (r) => r.origin.country === 'GB' && r.destination.country === 'US' && r.distanceKm >= 5000 && r.distanceKm <= 9000)
  await check('/flights?status=scheduled&minPriceCents=20000&maxPriceCents=40000',
    (f) => f.status === 'scheduled' && f.priceCents >= 20000 && f.priceCents <= 40000)
  await check(`/flights?origin=${flight.origin.iataCode}&destination=${flight.destination.iataCode}&airline=${flight.airline.iataCode}`,
    (f) => f.routeId === flight.routeId && f.airlineId === flight.airlineId)
  await check(`/flights?airlineId=${flight.airlineId}&routeId=${flight.routeId}`, (f) => f.routeId === flight.routeId)
  const from = new Date().toISOString()
  await check(`/flights?departureFrom=${from}&departureTo=2100-01-01`, (f) => f.departureAt >= from)
  await check('/passengers?nationality=NG', (p) => p.nationality === 'NG')
  await check('/passengers?lastName=a&firstName=e', (p) => /a/i.test(p.lastName) && /e/i.test(p.firstName))
  await check(`/bookings?flightId=${booking.flightId}&passengerId=${booking.passengerId}`, (b) => b.id === booking.id)
  await check('/bookings?status=cancelled&cabinClass=business', (b) => b.status === 'cancelled' && b.cabinClass === 'business')
  assert.equal((await api.get('/airlines?name=%25')).body.meta.total, 0, '% is not a wildcard')
})

test('nested lists contain only the parent\'s records', async () => {
  const flight = (await api.get('/flights?status=scheduled')).body.data[0]
  const booking = (await api.get('/bookings')).body.data[0]
  const cases: [string, string, string, string][] = [
    ['airlines', flight.airlineId, 'flights', 'airlineId'],
    ['airports', flight.origin.id, 'routes', 'originAirportId'],
    ['routes', flight.routeId, 'flights', 'routeId'],
    ['flights', booking.flightId, 'bookings', 'flightId'],
    ['passengers', booking.passengerId, 'bookings', 'passengerId'],
  ]
  for (const [parent, id, child, key] of cases) {
    const { status, body } = await api.get(`/${parent}/${id}/${child}?limit=5`)
    assert.equal(status, 200)
    assert.ok(body.meta.total > 0 && body.data.every((row: any) => row[key] === id), `${parent}/${child}`)
    assert.equal((await api.get(`/${parent}/${PREFIX[parent]}_${'0'.repeat(16)}/${child}`)).status, 404)
  }
})

test('unknown paths and unsupported methods use the error envelope', async () => {
  const missing = await api.get('/hotels')
  assert.equal(missing.status, 404)
  assert.deepEqual(Object.keys(missing.body.error), ['code', 'message'])
  const post = await api.request('POST', '/airlines', {})
  assert.deepEqual([post.status, post.headers.get('allow')], [405, 'GET'])
})
