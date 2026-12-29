import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { startApi } from './helpers.js'

const api = await startApi()
after(api.close)
const readme = readFileSync('README.md', 'utf8')

/** The names and types of everything in a value, ignoring what changes from day to day. */
const shape = (value: any): any =>
  Array.isArray(value) ? value.slice(0, 1).map(shape)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]))
      : typeof value

test('every curl example in the README gives the documented response', async () => {
  const examples = [...readme.matchAll(/```bash\n(curl [^`]*)\n```\n\nResponse `(\d+)`(?::\n\n```json\n([^`]*)\n```)?/g)]
  assert.equal(examples.length, 21)
  let created = ''
  for (const [, command, status, expected] of examples) {
    const method = /-X (\w+)/.exec(command!)?.[1] ?? 'GET'
    const body = /-d '([^']*)'/.exec(command!)?.[1]
    let path = /"\$API([^"]*)"/.exec(command!)![1]!
    if (method === 'PATCH' || method === 'DELETE') path = `/bookings/${created}`
    const res = await api.request(method, path, body && JSON.parse(body))
    assert.equal(res.status, Number(status), command)
    if (expected) assert.deepEqual(shape(res.body), shape(JSON.parse(expected)), command)
    if (method === 'POST') created = res.body.data.id
  }
})

test('the README documents every endpoint and error code', () => {
  const list = (name: string) => [`GET /${name}`, `GET /${name}/:id`]
  const headings = [
    ...['airlines', 'airports', 'routes', 'flights', 'passengers', 'bookings'].flatMap(list),
    'GET /airlines/:id/flights', 'GET /airports/:id/routes', 'GET /routes/:id/flights', 'GET /flights/:id/bookings',
    'GET /passengers/:id/bookings', 'POST /bookings', 'PATCH /bookings/:id', 'DELETE /bookings/:id',
  ]
  for (const heading of headings) assert.ok(readme.includes(`\n### ${heading}\n`), heading)

  const sources = ['http/errors', 'http/validation', 'http/rate-limit', 'resources/bookings']
    .map((file) => readFileSync(`src/${file}.ts`, 'utf8')).join('\n')
  const codes = new Set([...sources.matchAll(/ApiError\([\w.]+, '([A-Z_]+)'/g)].map((m) => m[1]))
  assert.ok(codes.size >= 15, `found only ${codes.size} codes`)
  for (const code of codes) assert.ok(readme.includes(`\`${code}\``), code)
})
