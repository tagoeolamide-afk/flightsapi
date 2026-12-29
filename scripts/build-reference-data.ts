/**
 * Builds data/reference.json: a compact subset of real airlines, airports and
 * routes from OpenFlights (https://openflights.org/data, ODbL licence).
 *
 * The output is committed, so this only needs re-running to change the subset:
 *   npm run data:build
 */
import { writeFileSync } from 'node:fs'

const SOURCE = 'https://raw.githubusercontent.com/jpatokal/openflights/master/data'
const AIRPORT_LIMIT = 250
const AIRLINE_LIMIT = 200
const MIN_PAIRS = 320

// The OpenFlights route data is from 2014. These airlines have since closed, or are
// placeholder entries that share a code with a different airline.
const EXCLUDED_AIRLINES = new Set(
  ('AB US AZ JJ 9W HG IG MA ZB WW BE 4U FL UN VX CO NW JP OV IT KA MI BD TF S2 VG JK NG ' +
    '3G 3K 4H 4M 4O 7I 8B 8I A5 AP BM BV DN EO F7 FS G3 GE K2 KR LT LV MJ MT NL QH RI RL RX ' +
    'SE ST SZ T7 TD TZ UJ W2 W3 WX YK Z2 ZI 2N 4T 8Q EL HK JW OX PZ S3 S9 VF Y5 YQ E2 EQ').split(' '),
)

// Airlines that were renamed, or that the source labels with the wrong name.
const AIRLINE_CORRECTIONS: Record<string, { name: string; country?: string }> = {
  '9C': { name: 'Spring Airlines' }, AI: { name: 'Air India' }, BT: { name: 'airBaltic' },
  BY: { name: 'TUI Airways' }, DE: { name: 'Condor' }, FJ: { name: 'Fiji Airways' },
  FZ: { name: 'flydubai' }, GF: { name: 'Gulf Air' }, HF: { name: "Air Côte d'Ivoire", country: 'CI' },
  HV: { name: 'Transavia' }, IB: { name: 'Iberia' }, '6E': { name: 'IndiGo' }, JT: { name: 'Lion Air' },
  K6: { name: 'Cambodia Angkor Air' }, LA: { name: 'LATAM Airlines' }, OA: { name: 'Olympic Air' },
  OD: { name: 'Batik Air Malaysia' }, OR: { name: 'TUI fly Netherlands' }, QS: { name: 'Smartwings' },
  SS: { name: 'Corsair International' }, SV: { name: 'Saudia' }, TA: { name: 'Avianca El Salvador', country: 'SV' },
  TP: { name: 'TAP Air Portugal' }, TR: { name: 'Scoot' }, VY: { name: 'Vueling', country: 'ES' },
  VJ: { name: 'VietJet Air', country: 'VN' }, WM: { name: 'Winair' }, WB: { name: 'RwandAir' }, XY: { name: 'flynas' }, AH: { name: 'Air Algérie' },
}

// Names that Intl does not use for the country.
const COUNTRY_OVERRIDES: Record<string, string> = {
  Burma: 'MM', 'Congo (Kinshasa)': 'CD', 'Congo (Brazzaville)': 'CG', "Cote d'Ivoire": 'CI',
  'Hong Kong': 'HK', 'Hong Kong SAR of China': 'HK', Macau: 'MO', Macao: 'MO', 'Czech Republic': 'CZ',
  Turkey: 'TR', Swaziland: 'SZ', Macedonia: 'MK', 'Cape Verde': 'CV', 'Trinidad and Tobago': 'TT',
  'Bosnia and Herzegovina': 'BA', 'Republic of Korea': 'KR', 'Syrian Arab Republic': 'SY',
  "Lao Peoples Democratic Republic": 'LA', 'Netherlands Antilles': 'CW', Palestine: 'PS',
  'Antigua and Barbuda': 'AG', 'Saint Lucia': 'LC', 'Turks and Caicos Islands': 'TC',
  'Virgin Islands': 'VI', 'Russian Federation': 'RU', 'Ivory Coast': 'CI', 'Saint Kitts and Nevis': 'KN',
  'Democratic Republic of the Congo': 'CD', 'Republic of the Congo': 'CG', 'Sao Tome and Principe': 'ST',
}

function buildCountryLookup() {
  const names = new Intl.DisplayNames(['en'], { type: 'region' })
  const lookup = new Map<string, string>()
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  for (const a of letters) {
    for (const b of letters) {
      const name = names.of(a + b)
      // Retired codes such as DD canonicalise to their replacement (DE), so skip them.
      const current = Intl.getCanonicalLocales(`und-${a}${b}`)[0] === `und-${a}${b}`
      if (name && current && name !== a + b) lookup.set(name, a + b)
    }
  }
  for (const [name, code] of Object.entries(COUNTRY_OVERRIDES)) lookup.set(name, code)
  return lookup
}

function parseCsv(text: string): string[][] {
  return text.trim().split(/\r?\n/).map((line) =>
    [...line.matchAll(/("(?:[^"\\]|\\.|"")*"|[^,]*)(?:,|$)/g)]
      .map((m) => m[1]!)
      .map((v) => (v.startsWith('"') ? v.slice(1, -1).replace(/""/g, '"').replaceAll('\\', '') : v)),
  )
}

async function load(name: string) {
  const res = await fetch(`${SOURCE}/${name}.dat`)
  if (!res.ok) throw new Error(`Could not download ${name}.dat: HTTP ${res.status}`)
  return parseCsv(await res.text())
}

function isTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

function distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) *
      Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)))
}

const countries = buildCountryLookup()
const unmapped = new Set<string>()
const countryCode = (name: string) => {
  const code = countries.get(name)
  if (!code) unmapped.add(name)
  return code
}

const [airportRows, airlineRows, routeRows] = await Promise.all([load('airports'), load('airlines'), load('routes')])

const airports = new Map(
  airportRows.flatMap((r) => {
    const [, name, city, country, iataCode, , lat, lon, , , , timezone] = r as [string, ...string[]]
    if (!/^[A-Z]{3}$/.test(iataCode!) || !city || !isTimezone(timezone!)) return []
    const code = countryCode(country!)
    if (!code) return []
    return [[iataCode!, {
      iataCode: iataCode!, name: name!, city, country: code, timezone: timezone!,
      latitude: Number(Number(lat).toFixed(5)), longitude: Number(Number(lon).toFixed(5)),
    }] as const]
  }),
)

const airlinesById = new Map(
  airlineRows.flatMap((r) => {
    const [id, name, , iataCode, , , country, active] = r as [string, ...string[]]
    if (active !== 'Y' || !/^[A-Z0-9]{2}$/.test(iataCode!) || EXCLUDED_AIRLINES.has(iataCode!)) return []
    const code = countryCode(country!)
    const fix = AIRLINE_CORRECTIONS[iataCode!]
    return code
      ? [[id, { iataCode: iataCode!, name: fix?.name ?? name!.trim(), country: fix?.country ?? code }] as const]
      : []
  }),
)

// Direct, international services only.
const services = routeRows
  .filter((r) => r[7] === '0')
  .map((r) => ({ airlineId: r[1]!, from: r[2]!, to: r[4]! }))
  .filter(({ airlineId, from, to }) => {
    const a = airports.get(from)
    const b = airports.get(to)
    return airlinesById.has(airlineId) && a && b && a.country !== b.country && distanceKm(a, b) > 150
  })

const tally = <T>(items: T[]) => {
  const counts = new Map<T, number>()
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1)
  return [...counts].sort((x, y) => y[1] - x[1] || String(x[0]).localeCompare(String(y[0]))).map(([key]) => key)
}

const topAirports = new Set(tally(services.flatMap((s) => [s.from, s.to])).slice(0, AIRPORT_LIMIT))
const inScope = services.filter((s) => topAirports.has(s.from) && topAirports.has(s.to))

// Two airlines can share a code in the source, so keep the busier one.
const usedCodes = new Set<string>()
const topAirlines = new Set(
  tally(inScope.map((s) => s.airlineId)).filter((id) => {
    const code = airlinesById.get(id)!.iataCode
    return usedCodes.has(code) ? false : usedCodes.add(code)
  }).slice(0, AIRLINE_LIMIT),
)

const pairKey = (s: { from: string; to: string }) => [s.from, s.to].sort().join('-')
const eligible = inScope.filter((s) => topAirlines.has(s.airlineId))
const pairsByPopularity = tally(eligible.map(pairKey))
const rank = new Map(pairsByPopularity.map((pair, i) => [pair, i]))
const busiest = (matches: typeof eligible) => matches.map(pairKey).sort((a, b) => rank.get(a)! - rank.get(b)!)[0]

// Every airport and airline appears at least once; then fill up with the busiest pairs.
const pairs = new Set<string>()
for (const code of topAirports) {
  const pair = busiest(eligible.filter((s) => s.from === code || s.to === code))
  if (pair) pairs.add(pair)
}
for (const id of topAirlines) pairs.add(busiest(eligible.filter((s) => s.airlineId === id))!)
for (const pair of pairsByPopularity) {
  if (pairs.size >= MIN_PAIRS) break
  pairs.add(pair)
}

// Store each pair in both directions, with the airlines that fly it.
const routes = [...pairs].sort().flatMap((pair) => {
  const [a, b] = pair.split('-') as [string, string]
  const airlines = [...new Set(
    eligible.filter((s) => pairKey(s) === pair).map((s) => airlinesById.get(s.airlineId)!.iataCode),
  )].sort()
  const km = distanceKm(airports.get(a)!, airports.get(b)!)
  return [
    { origin: a, destination: b, distanceKm: km, airlines },
    { origin: b, destination: a, distanceKm: km, airlines },
  ]
})

const usedAirports = new Set(routes.map((r) => r.origin))
const byCode = (x: { iataCode: string }, y: { iataCode: string }) => (x.iataCode < y.iataCode ? -1 : 1)
const output = {
  source: 'OpenFlights (https://openflights.org/data), Open Database License',
  airlines: [...topAirlines].map((id) => airlinesById.get(id)!).sort(byCode),
  airports: [...usedAirports].map((code) => airports.get(code)!).sort(byCode),
  routes,
}

const lines = (items: unknown[]) => items.map((i) => '    ' + JSON.stringify(i)).join(',\n')
writeFileSync(
  new URL('../data/reference.json', import.meta.url),
  `{\n  "source": ${JSON.stringify(output.source)},\n  "airlines": [\n${lines(output.airlines)}\n  ],\n` +
    `  "airports": [\n${lines(output.airports)}\n  ],\n  "routes": [\n${lines(output.routes)}\n  ]\n}\n`,
)
console.log(`airlines ${output.airlines.length}, airports ${output.airports.length}, routes ${routes.length}`)
if (unmapped.size) console.log('Skipped, no country code:', [...unmapped].join(' | '))
