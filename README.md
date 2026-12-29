# Flights API

A public REST API serving realistic data for the international flights market: airlines, airports, routes, flights, passengers and bookings. All passengers are fictional.

> **Status:** the endpoints work locally. They are not deployed yet.

## Resources and relationships

```mermaid
erDiagram
    AIRLINE   ||--o{ FLIGHT  : operates
    AIRPORT   ||--o{ ROUTE   : "is origin of"
    AIRPORT   ||--o{ ROUTE   : "is destination of"
    ROUTE     ||--o{ FLIGHT  : "is flown by"
    FLIGHT    ||--o{ BOOKING : has
    PASSENGER ||--o{ BOOKING : makes
```

- An **airline** operates many flights. Each flight belongs to one airline.
- An **airport** is the origin of many routes and the destination of many others.
- A **route** connects one origin airport to one different destination airport. It is one-way, so London to Lagos and Lagos to London are two routes. Many flights fly the same route.
- A **flight** is one departure on one route. It has many bookings. Each booking is for one flight.
- A **passenger** makes many bookings. Each booking is one seat for one passenger.

## Fields

"Required" means the field is never null in a stored record. Every resource also has these three fields, all set by the server:

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | yes | Generated identifier, see [Identifiers](#identifiers) |
| `createdAt` | datetime | yes | |
| `updatedAt` | datetime | yes | |

### Airline

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | yes | |
| `iataCode` | string | yes | 2 characters, unique, e.g. `BA` |
| `country` | string | yes | 2-letter ISO country code |

### Airport

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | yes | |
| `iataCode` | string | yes | 3 letters, unique, e.g. `LHR` |
| `city` | string | yes | |
| `country` | string | yes | 2-letter ISO country code |
| `timezone` | string | yes | IANA name, e.g. `Europe/London` |
| `latitude` | number | yes | |
| `longitude` | number | yes | |

### Route

| Field | Type | Required | Notes |
|---|---|---|---|
| `originAirportId` | string | yes | References an airport |
| `destinationAirportId` | string | yes | References an airport, must differ from the origin. Each origin and destination pair is unique |
| `distanceKm` | integer | yes | Straight-line distance over the Earth's surface |
| `durationMinutes` | integer | yes | Typical flight time |
| `origin`, `destination` | object | yes | Summary of each airport: `id`, `iataCode`, `city`, `country` |

### Flight

| Field | Type | Required | Notes |
|---|---|---|---|
| `airlineId` | string | yes | References an airline |
| `routeId` | string | yes | References a route |
| `flightNumber` | string | yes | Airline code plus digits, e.g. `BA117`. Reused on different dates, so not unique |
| `departureAt` | datetime | yes | |
| `arrivalAt` | datetime | yes | Must be after `departureAt` |
| `status` | enum | yes | `scheduled`, `delayed` or `cancelled` |
| `delayMinutes` | integer | no | Set only when `status` is `delayed` |
| `priceCents` | integer | yes | Economy fare in US cents |
| `seatsTotal` | integer | yes | |
| `seatsAvailable` | integer | yes | Calculated as `seatsTotal` minus confirmed bookings, not stored |
| `airline` | object | yes | Summary of the airline: `id`, `iataCode`, `name` |
| `origin`, `destination` | object | yes | Summary of each airport on the route: `id`, `iataCode`, `city`, `country` |

### Passenger

| Field | Type | Required | Notes |
|---|---|---|---|
| `firstName` | string | yes | |
| `lastName` | string | yes | |
| `email` | string | yes | Unique, always on a reserved example domain |
| `nationality` | string | yes | 2-letter ISO country code |
| `dateOfBirth` | date | yes | |
| `phone` | string | no | |

### Booking

| Field | Type | Required | Set by | Notes |
|---|---|---|---|---|
| `flightId` | string | yes | client | References a flight |
| `passengerId` | string | yes | client | References an existing passenger |
| `cabinClass` | enum | yes | client | `economy` (default), `business` or `first` |
| `status` | enum | yes | server, then client | Starts as `confirmed`, can be changed to `cancelled` |
| `reference` | string | yes | server | 6 characters, unique, e.g. `K7QX2M` |
| `priceCents` | integer | yes | server | Flight fare × cabin multiplier (economy 1, business 3, first 5), kept even if the fare later changes |
| `isSeed` | boolean | yes | server | `true` for original sample data, which cannot be changed or deleted |

## Rules

### Identifiers

Identifiers are a short type prefix plus 16 random lowercase letters and digits, such as `flt_8x2kq9v4m7c1p0za`.

| Resource | Prefix |
|---|---|
| Airline | `aln_` |
| Airport | `apt_` |
| Route | `rte_` |
| Flight | `flt_` |
| Passenger | `psg_` |
| Booking | `bkg_` |

They do not follow a sequence, so nobody can walk through the dataset by counting. Records created through the API get a random identifier. Sample records get one derived from a hash, so it stays the same each time the data is seeded. The prefix makes it obvious when the wrong kind of identifier has been used.

### Formats

- Datetimes are ISO 8601 in UTC, e.g. `2027-03-14T09:30:00.000Z`. Dates are `YYYY-MM-DD`.
- Money is a whole number of US cents, which avoids decimal rounding errors. `45000` means $450.00.

### Bookings

- Only bookings can be created, changed or deleted through the API. Everything else is read-only.
- A booking can only be made on a flight that has not departed, is not cancelled and has a free seat.
- A passenger can hold only one confirmed booking per flight.
- Only `cabinClass` and `status` can be changed, and only before the flight departs. Changing the cabin recalculates the price.
- Cancelling a booking frees its seat and is final. Deleting a booking removes the record entirely.

## Endpoints

All paths start with `/api/v1`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/airlines`, `/airlines/:id` | List or read airlines |
| GET | `/airlines/:id/flights` | Flights operated by an airline |
| GET | `/airports`, `/airports/:id` | List or read airports |
| GET | `/airports/:id/routes` | Routes leaving an airport |
| GET | `/routes`, `/routes/:id` | List or read routes |
| GET | `/routes/:id/flights` | Flights on a route |
| GET | `/flights`, `/flights/:id` | List or read flights |
| GET | `/flights/:id/bookings` | Bookings on a flight |
| GET | `/passengers`, `/passengers/:id` | List or read passengers |
| GET | `/passengers/:id/bookings` | Bookings made by a passenger |
| GET | `/bookings`, `/bookings/:id` | List or read bookings |
| POST | `/bookings` | Create a booking |
| PATCH | `/bookings/:id` | Change the cabin, or cancel |
| DELETE | `/bookings/:id` | Delete a booking |

Every list accepts `limit` (default 20, maximum 100), `offset` (default 0), `sort` and `order` (`asc` or `desc`), plus these:

| List | Filters | Sort fields (first is the default) |
|---|---|---|
| Airlines | `name`, `iataCode`, `country` | `name`, `iataCode`, `country`, `createdAt` |
| Airports | `name`, `iataCode`, `city`, `country` | `name`, `iataCode`, `city`, `country`, `createdAt` |
| Routes | `origin`, `destination`, `originAirportId`, `destinationAirportId`, `originCountry`, `destinationCountry`, `minDistanceKm`, `maxDistanceKm` | `distanceKm`, `durationMinutes`, `createdAt` |
| Flights | `origin`, `destination`, `airline`, `airlineId`, `routeId`, `status`, `minPriceCents`, `maxPriceCents`, `departureFrom`, `departureTo` | `departureAt`, `arrivalAt`, `priceCents`, `createdAt` |
| Passengers | `firstName`, `lastName`, `nationality` | `lastName`, `firstName`, `dateOfBirth`, `createdAt` |
| Bookings | `flightId`, `passengerId`, `status`, `cabinClass` | `createdAt`, `updatedAt`, `priceCents` |

`origin` and `destination` take airport codes such as `LHR`, and `airline` takes an airline code such as `BA`. `departureFrom` and `departureTo` take a date or a UTC time, and a date on its own covers that whole day.

A list returns `{ "data": [...], "meta": { "total", "limit", "offset", "hasMore" } }`, a single record returns `{ "data": {...} }`, and an error returns `{ "error": { "code", "message" } }`. A successful DELETE returns status 204 with no body.

### Rate limit

Each IP address can make 100 requests per minute. The minute starts with your first request. Every response includes:

| Header | Meaning |
|---|---|
| `RateLimit-Limit` | Requests allowed per minute |
| `RateLimit-Remaining` | Requests you have left |
| `RateLimit-Reset` | Seconds until the count starts again |

Going over the limit returns status 429 with the code `RATE_LIMITED`. The `Retry-After` header gives the number of seconds to wait.

The numbers are set in [src/config.ts](src/config.ts). IPv6 addresses are counted per /64 block.

## Sample data

| Resource | Records | Source |
|---|---|---|
| Airlines | 200 | OpenFlights |
| Airports | 250 | OpenFlights |
| Routes | 640 | OpenFlights, international only |
| Flights | 2,400 | Generated, using airlines that OpenFlights lists on each route |
| Passengers | 1,200 | Generated with Faker |
| Bookings | 4,000 | Generated |

Flights run from 60 days before the seed date to 180 days after it. Eight upcoming flights are sold out, which is useful for testing.

The OpenFlights route data dates from 2014. Known closed airlines were removed and renamed ones updated, but this is sample data and not a guide to who flies where today.

### Set up the database

You need Node.js 22 or later and an empty Postgres database.

```bash
npm install
cp .env.example .env    # then set DATABASE_URL
npm run db:migrate      # creates the tables
npm run db:seed         # loads the sample data
npm run dev             # starts the API at http://localhost:3000/api/v1
```

Seeding is safe to repeat. It updates the sample records instead of adding copies, moves flight dates forward to match the current date, and leaves bookings made through the API alone.

`npm test` checks the sample data and the endpoints against a temporary in-memory database, so it needs no setup.

### Data licence

Airline, airport and route data in `data/reference.json` is adapted from [OpenFlights](https://openflights.org/data) and available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
