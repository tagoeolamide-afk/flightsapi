import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { startApi } from './helpers.js'

const lines: string[] = []
let api: Awaited<ReturnType<typeof startApi>>
before(async () => { api = await startApi(undefined, (line) => lines.push(line)) })
after(() => api.close())

test('each request is logged on one line, without its query string', async () => {
  await api.get('/passengers?lastName=smith')
  await api.get('/flights/nope')
  await api.request('POST', '/bookings', {})
  await api.get('/nowhere')

  const withoutTimes = lines.map((line) => line.replace(/ \d+ms$/, ''))
  assert.deepEqual(withoutTimes, [
    'GET /api/v1/passengers 200',
    'GET /api/v1/flights/nope 400',
    'POST /api/v1/bookings 422',
    'GET /api/v1/nowhere 404',
  ])
  assert.ok(lines.every((line) => / \d+ms$/.test(line)))
})
