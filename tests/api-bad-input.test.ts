import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { startApi } from './helpers.js'

const api = await startApi()
after(api.close)

const flightId = `flt_${'0'.repeat(16)}`
const passengerId = `psg_${'0'.repeat(16)}`
const booking = `/bookings/bkg_${'0'.repeat(16)}`
const JSON_TYPE = { 'Content-Type': 'application/json' }

/** Checks the status, the error envelope, and that the message says something useful. */
function expectError(label: string, res: { status: number; body: any }, status: number, code: string, message: RegExp) {
  assert.equal(res.status, status, label)
  assert.deepEqual(Object.keys(res.body), ['error'], label)
  assert.deepEqual(Object.keys(res.body.error), ['code', 'message'], label)
  assert.equal(res.body.error.code, code, label)
  assert.match(res.body.error.message, message, label)
}

test('a limit above the maximum is clamped, not honoured', async () => {
  for (const limit of ['5000', '101', '9'.repeat(400)]) {
    const { status, body } = await api.get(`/flights?limit=${limit}`)
    assert.deepEqual([status, body.data.length, body.meta.limit], [200, 100, 100])
  }
})

test('bad query parameters return 400 and name the parameter', async () => {
  const cases: [string, RegExp][] = [
    ['/flights?offset=-1', /^offset must be a whole number of 0 or more$/],
    ['/flights?offset=99999999999', /^offset /],
    ['/flights?offset=1.5', /^offset /],
    ['/flights?sort=banana', /^sort must be one of: departureAt, /],
    ['/flights?sort=__proto__', /^sort /],
    ['/flights?sort=', /^sort /],
    ['/flights?order=up', /^order must be one of: asc, desc$/],
    ...['0', '-1', 'abc', '1.5', ''].map((v): [string, RegExp] => [`/flights?limit=${v}`, /^limit must be a whole number of 1 or more$/]),
    ['/flights?limit=1&limit=2', /^limit must be given only once$/],
    ['/flights?limit[a]=1', /limit\[a\]: not recognised/],
    ['/flights?colour=red', /^colour: not recognised$/],
    ['/flights?__proto__=1', /not recognised/],
    ['/flights?limit=-1&offset=-1', /^limit .*; offset /],
    ['/flights?origin=LONDON', /^origin must be a 3-letter airport code$/],
    ["/flights?origin=' OR 1=1", /^origin /],
    ['/flights?status=late', /^status /],
    ['/flights?airlineId=123', /^airlineId must look like aln_/],
    ['/flights?airlineId=flt_0000000000000000', /^airlineId /],
    ['/flights?minPriceCents=-5', /^minPriceCents /],
    ['/flights?minPriceCents=99999999999', /^minPriceCents /],
    ['/flights?minPriceCents=500&maxPriceCents=100', /^minPriceCents must not be greater than maxPriceCents$/],
    ['/routes?minDistanceKm=9000&maxDistanceKm=1', /^minDistanceKm must not be greater than maxDistanceKm$/],
    ['/flights?departureFrom=2099-01-01&departureTo=2027-01-01', /^departureFrom must not be greater than departureTo$/],
    ['/flights?departureFrom=yesterday', /^departureFrom must be a date like/],
    ['/flights?departureFrom=2027-02-30', /^departureFrom /],
    ['/flights?departureFrom=0000-01-01', /^departureFrom must be between the years/],
    ['/flights?departureTo=9999-12-31T23:59:59-23:00', /^departureTo must be between the years/],
    ['/airlines?name=', /^name must not be empty$/],
    ['/airlines?name=%00', /^name must not contain control characters$/],
    [`/airlines?name=${'a'.repeat(101)}`, /^name must be 100 characters or fewer$/],
  ]
  for (const [path, message] of cases) expectError(path, await api.get(path), 400, 'INVALID_QUERY', message)
})

test('SQL and wildcard characters are searched for literally', async () => {
  for (const name of ["';DROP TABLE airlines;--", '%', '_', '\\']) {
    const { status, body } = await api.get(`/airlines?name=${encodeURIComponent(name)}`)
    assert.deepEqual([status, body.meta.total], [200, 0], name)
  }
  assert.equal(await api.count('airlines'), 200)
})

test('malformed identifiers return 400, never 500', async () => {
  for (const id of ['1', '-1', '%00', 'null', 'FLT_0000000000000000', "flt_1'--", `apt_${'0'.repeat(16)}`, 'x'.repeat(2000)]) {
    for (const path of [`/flights/${id}`, `/flights/${id}/bookings`]) {
      expectError(path, await api.get(path), 400, 'INVALID_ID', /flight identifier must look like flt_/)
    }
  }
  expectError('bad encoding', await api.get('/flights/%ZZ'), 400, 'BAD_REQUEST', /could not be read/)
  expectError('PATCH', await api.request('PATCH', '/bookings/1', {}), 400, 'INVALID_ID', /bkg_/)
  expectError('DELETE', await api.request('DELETE', '/bookings/1'), 400, 'INVALID_ID', /bkg_/)
})

test('invalid bodies return 422 and name the field', async () => {
  const cases: [string, unknown, RegExp][] = [
    ['missing passengerId', { flightId }, /^passengerId is required$/],
    ['missing flightId', { passengerId }, /^flightId is required$/],
    ['missing both', {}, /^flightId is required; passengerId is required$/],
    ['no body', undefined, /^flightId is required; passengerId is required$/],
    ['number', { flightId: 5, passengerId }, /^flightId must be a string$/],
    ['null', { flightId: null, passengerId }, /^flightId must be a string$/],
    ['malformed', { flightId: 'x', passengerId }, /^flightId must look like flt_/],
    ['cabin', { flightId, passengerId, cabinClass: 'luxury' }, /^cabinClass must be one of: economy, business, first$/],
    ['extra', { flightId, passengerId, priceCents: 1 }, /^priceCents: not recognised$/],
    ['array', [], /^body must be an object$/],
  ]
  for (const [label, body, message] of cases) {
    expectError(label, await api.request('POST', '/bookings', body), 422, 'VALIDATION_ERROR', message)
  }
  expectError('empty patch', await api.request('PATCH', booking, {}), 422, 'VALIDATION_ERROR', /at least one of/)
  expectError('un-cancel', await api.request('PATCH', booking, { status: 'confirmed' }), 422, 'VALIDATION_ERROR', /^status must be cancelled$/)
  expectError('unknown booking', await api.request('PATCH', booking, { status: 'cancelled' }), 404, 'NOT_FOUND', /Booking/)
})

test('unreadable bodies are refused with the right status', async () => {
  const post = async (headers: Record<string, string>, body: BodyInit) => {
    const res = await fetch(`${api.base}/api/v1/bookings`, { method: 'POST', headers, body, duplex: 'half' } as RequestInit)
    return { status: res.status, body: await res.json() }
  }
  const text = { 'Content-Type': 'text/plain' }
  expectError('broken', await post(JSON_TYPE, '{"flightId":'), 400, 'INVALID_JSON', /not valid JSON/)
  expectError('null', await post(JSON_TYPE, 'null'), 400, 'INVALID_JSON', /not valid JSON/)
  expectError('text', await post(text, '{}'), 415, 'UNSUPPORTED_MEDIA_TYPE', /application\/json/)
  expectError('streamed text', await post(text, new Blob(['hello']).stream()), 415, 'UNSUPPORTED_MEDIA_TYPE', /application\/json/)
  expectError('too large', await post(JSON_TYPE, JSON.stringify({ a: 'x'.repeat(20_000) })), 413, 'BODY_TOO_LARGE', /too large/)
  expectError('fake gzip', await post({ ...JSON_TYPE, 'Content-Encoding': 'gzip' }, '{}'), 400, 'BAD_REQUEST', /could not be read/)
})

test('unsupported methods return 405 and list what is allowed', async () => {
  const cases = [['POST', '/flights', 'GET'], ['DELETE', '/bookings', 'GET, POST'], ['PUT', booking, 'GET, PATCH, DELETE']] as const
  for (const [method, path, allowed] of cases) {
    const res = await api.request(method, path)
    expectError(`${method} ${path}`, res, 405, 'METHOD_NOT_ALLOWED', /is not supported here/)
    assert.equal(res.headers.get('allow'), allowed)
  }
})

test('a date on its own covers the whole day', async () => {
  const day = (await api.get('/flights?limit=1')).body.data[0].departureAt.slice(0, 10)
  const { body } = await api.get(`/flights?departureFrom=${day}&departureTo=${day}&limit=100`)
  const expected = await api.count(`flights WHERE departure_at >= '${day}T00:00:00Z' AND departure_at < '${day}T00:00:00Z'::timestamptz + interval '1 day'`)
  assert.ok(expected > 0)
  assert.equal(body.meta.total, expected)
})
