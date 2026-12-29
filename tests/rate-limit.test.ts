import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { after, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createApp } from '../src/create-app.js'
import { config } from '../src/config.js'
import { callerKey } from '../src/http/rate-limit.js'
import { startApi } from './helpers.js'

const limits = { maxRequests: 5, windowSeconds: 2, cleanupChance: 0 }
const api = await startApi(limits)
after(api.close)
const reset = () => api.client.query('DELETE FROM rate_limits')

test('the configured limit is 100 requests per minute', () => {
  assert.deepEqual([config.rateLimit.maxRequests, config.rateLimit.windowSeconds], [100, 60])
})

test('requests over the limit get 429 with Retry-After, then work again', async () => {
  await reset()
  for (const remaining of ['4', '3', '2', '1', '0']) {
    const res = await api.get('/airlines?limit=1')
    assert.deepEqual([res.status, res.headers.get('ratelimit-remaining')], [200, remaining])
    assert.equal(res.headers.get('retry-after'), null)
  }
  const blocked = await api.get('/airlines?limit=1')
  assert.equal(blocked.status, 429)
  assert.deepEqual(Object.keys(blocked.body), ['error'])
  assert.equal(blocked.body.error.code, 'RATE_LIMITED')
  const wait = Number(blocked.headers.get('retry-after'))
  assert.ok(wait >= 1 && wait <= 2, `Retry-After was ${wait}`)
  await sleep(wait * 1000)
  assert.equal((await api.get('/airlines?limit=1')).status, 200)
})

test('failed requests count, and a faked address does not help', async () => {
  await reset()
  for (let i = 0; i < 5; i++) assert.equal((await api.get('/nowhere')).status, 404)
  const res = await fetch(`${api.base}/api/v1/airlines`, { headers: { 'X-Forwarded-For': '203.0.113.9' } })
  assert.equal(res.status, 429)
})

test('two copies of the API share the same count', async () => {
  await reset()
  const second = createApp(api.db, limits, () => {}).listen(0)
  await once(second, 'listening')
  const other = `http://127.0.0.1:${(second.address() as AddressInfo).port}/api/v1/airlines?limit=1`
  for (let i = 0; i < 3; i++) await api.get('/airlines?limit=1')
  const statuses = []
  for (let i = 0; i < 3; i++) statuses.push((await fetch(other)).status)
  second.closeAllConnections()
  second.close()
  assert.deepEqual(statuses, [200, 200, 429])
})

test('expired counters are cleared out, and current ones kept', async () => {
  await reset()
  await api.client.query(`INSERT INTO rate_limits VALUES ('198.51.100.1', now() - interval '1 hour', 3), ('198.51.100.2', now(), 3)`)
  const tidy = createApp(api.db, { ...limits, cleanupChance: 1 }, () => {}).listen(0)
  await once(tidy, 'listening')
  await fetch(`http://127.0.0.1:${(tidy.address() as AddressInfo).port}/api/v1/airlines?limit=1`)
  tidy.closeAllConnections()
  tidy.close()
  assert.deepEqual((await api.rows(`SELECT caller FROM rate_limits WHERE caller LIKE '198%'`)).map((r) => r.caller), ['198.51.100.2'])
})

test('IPv6 callers are grouped by /64 block', () => {
  assert.equal(callerKey('203.0.113.7'), '203.0.113.7')
  assert.equal(callerKey('::ffff:203.0.113.7'), '203.0.113.7')
  assert.equal(callerKey('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::/64')
  assert.equal(callerKey('2001:0db8:0001:0002:0:0:0:9'), '2001:db8:1:2::/64')
  assert.equal(callerKey('2001:db8::1'), '2001:db8:0:0::/64')
  assert.equal(callerKey('::1'), '0:0:0:0::/64')
})
