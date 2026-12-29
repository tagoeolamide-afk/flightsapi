# Flights API

A public REST API serving realistic data for the international flights market: airlines, airports, routes, flights, passengers and bookings. No account or API key is needed. All passengers are fictional.

**Base URL:** `https://flights-api-vert.vercel.app/api/v1`

**Example app:** [flights-consumer.vercel.app](https://flights-consumer.vercel.app) is a one-page site that uses this API ([source](consumer/index.html)).

- [Quick start](#quick-start)
- [How the data fits together](#how-the-data-fits-together)
- [Conventions](#conventions): [responses](#responses), [errors](#errors), [paging, filtering and sorting](#paging-filtering-and-sorting), [rate limit](#rate-limit), [formats](#formats)
- Endpoints: [airlines](#airlines), [airports](#airports), [routes](#routes), [flights](#flights), [passengers](#passengers), [bookings](#bookings)
- [Design decisions](#design-decisions)
- [Run it yourself](#run-it-yourself)
- [Sample data and licence](#sample-data-and-licence)

## Quick start

Set the base URL once. Every example below uses it.

```bash
export API="https://flights-api-vert.vercel.app/api/v1"
```

Then find flights from London Heathrow for $200 or less, cheapest first:

```bash
curl "$API/flights?origin=LHR&maxPriceCents=20000&sort=priceCents"
```

The examples are written for macOS, Linux and Git Bash. Windows PowerShell handles quotes differently, so use Git Bash there. Sample records keep the same identifiers when the data is refreshed, so the identifiers below work as written. Dates in your responses may differ. The first request after a quiet spell can take a few seconds while the database wakes up.

## How the data fits together

```mermaid
erDiagram
    AIRLINE   ||--o{ FLIGHT  : operates
    AIRPORT   ||--o{ ROUTE   : "is origin of"
    AIRPORT   ||--o{ ROUTE   : "is destination of"
    ROUTE     ||--o{ FLIGHT  : "is flown by"
    FLIGHT    ||--o{ BOOKING : has
    PASSENGER ||--o{ BOOKING : makes
```

- A **route** connects one origin **airport** to one destination airport. It is one-way, so London to Lagos and Lagos to London are two routes.
- A **flight** is one departure on one route, operated by one **airline**.
- A **booking** is one seat on one flight for one **passenger**.

| Method | Path | Purpose |
|---|---|---|
| GET | [`/airlines`](#get-airlines), [`/airlines/:id`](#get-airlinesid) | List or read airlines |
| GET | [`/airlines/:id/flights`](#get-airlinesidflights) | Flights an airline operates |
| GET | [`/airports`](#get-airports), [`/airports/:id`](#get-airportsid) | List or read airports |
| GET | [`/airports/:id/routes`](#get-airportsidroutes) | Routes leaving an airport |
| GET | [`/routes`](#get-routes), [`/routes/:id`](#get-routesid) | List or read routes |
| GET | [`/routes/:id/flights`](#get-routesidflights) | Flights on a route |
| GET | [`/flights`](#get-flights), [`/flights/:id`](#get-flightsid) | List or read flights |
| GET | [`/flights/:id/bookings`](#get-flightsidbookings) | Bookings on a flight |
| GET | [`/passengers`](#get-passengers), [`/passengers/:id`](#get-passengersid) | List or read passengers |
| GET | [`/passengers/:id/bookings`](#get-passengersidbookings) | Bookings a passenger has made |
| GET | [`/bookings`](#get-bookings), [`/bookings/:id`](#get-bookingsid) | List or read bookings |
| POST | [`/bookings`](#post-bookings) | Create a booking |
| PATCH | [`/bookings/:id`](#patch-bookingsid) | Change the cabin, or cancel |
| DELETE | [`/bookings/:id`](#delete-bookingsid) | Delete a booking |

## Conventions

### Responses

A list has the records in `data` and the paging details in `meta`:

```json
{ "data": [...], "meta": { "total": 340, "limit": 20, "offset": 0, "hasMore": true } }
```

A single record has only `data`:

```json
{ "data": { ... } }
```

### Errors

Every error has the same shape. Use `code` in your program and `message` to find out what to fix. Messages may be reworded, but codes stay the same.

```bash
curl "$API/flights?limit=0&sort=banana"
```

Response `400`:

```json
{
  "error": {
    "code": "INVALID_QUERY",
    "message": "limit must be a whole number of 1 or more; sort must be one of: departureAt, arrivalAt, priceCents, createdAt"
  }
}
```

| Status | Code | Meaning |
|---|---|---|
| 400 | `INVALID_QUERY` | A query parameter is unknown, malformed or out of range |
| 400 | `INVALID_ID` | The identifier in the path is malformed |
| 400 | `INVALID_JSON` | The body is not valid JSON |
| 400 or 415 | `BAD_REQUEST` | The request itself could not be read, for example because of a bad encoding |
| 403 | `BOOKING_READ_ONLY` | Sample bookings cannot be changed or deleted |
| 404 | `NOT_FOUND` | No such record or endpoint |
| 405 | `METHOD_NOT_ALLOWED` | The endpoint exists but does not support this method. The `Allow` header lists those it does |
| 409 | `FLIGHT_CANCELLED` | The flight has been cancelled |
| 409 | `FLIGHT_DEPARTED` | The flight has already departed |
| 409 | `SOLD_OUT` | The flight has no seats left |
| 409 | `DUPLICATE_BOOKING` | The passenger already has a confirmed booking on the flight |
| 409 | `BOOKING_CANCELLED` | A cancelled booking cannot be changed |
| 413 | `BODY_TOO_LARGE` | The body is over 10 KB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | The body was not sent as `application/json` |
| 422 | `VALIDATION_ERROR` | A body field is missing or wrong. The message names it |
| 429 | `RATE_LIMITED` | Too many requests, see [Rate limit](#rate-limit) |
| 500 | `INTERNAL_ERROR` | Something failed on the server |

### Paging, filtering and sorting

To read a whole list, add `limit` to `offset` after each page until `hasMore` is `false`.

Filters can be combined, and a record must match all of them. Codes such as `LHR` and `GB` can be upper or lower case. An unknown parameter returns 400, so a typing mistake never gives you unfiltered results.

### Rate limit

Each IP address can make 100 requests per minute. The minute starts with your first request. Every response includes:

| Header | Meaning |
|---|---|
| `RateLimit-Limit` | Requests allowed per minute |
| `RateLimit-Remaining` | Requests you have left |
| `RateLimit-Reset` | Seconds until the count starts again |

Going over the limit returns status 429 with the code `RATE_LIMITED`. The `Retry-After` header gives the number of seconds to wait. IPv6 addresses are counted per /64 block.

### Formats

- **Identifiers** are a type prefix plus 16 lowercase letters and digits, e.g. `flt_hgqj9feodbcxdwr8`.
- **Datetimes** are ISO 8601 in UTC, e.g. `2027-03-14T09:30:00.000Z`. **Dates** are `YYYY-MM-DD`.
- **Money** is a whole number of US cents. `45000` means $450.00.
- **Countries** are 2-letter ISO codes, e.g. `GB`.

## Airlines

| Field | Type | Always set | Notes |
|---|---|---|---|
| `id` | string | yes | Starts with `aln_` |
| `name` | string | yes | |
| `iataCode` | string | yes | 2 characters, unique |
| `country` | string | yes | |
| `createdAt`, `updatedAt` | datetime | yes | |

### GET /airlines

| Parameter | Type | Default | Description |
|---|---|---|---|
| `name` | string | none | Name contains this text |
| `iataCode` | string | none | Exact airline code |
| `country` | string | none | Country code |
| `limit` | integer | 20 | Records per page. Values above 100 become 100 |
| `offset` | integer | 0 | Records to skip |
| `sort` | string | `name` | One of `name`, `iataCode`, `country`, `createdAt` |
| `order` | string | `asc` | `asc` or `desc` |

```bash
curl "$API/airlines?country=GB&limit=1"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "aln_vv0939lcvcug07j7",
      "createdAt": "2025-01-28T00:00:00.000Z",
      "updatedAt": "2025-01-28T00:00:00.000Z",
      "name": "British Airways",
      "iataCode": "BA",
      "country": "GB"
    }
  ],
  "meta": { "total": 6, "limit": 1, "offset": 0, "hasMore": true }
}
```

### GET /airlines/:id

No query parameters.

```bash
curl "$API/airlines/aln_vv0939lcvcug07j7"
```

Response `200`:

```json
{
  "data": {
    "id": "aln_vv0939lcvcug07j7",
    "createdAt": "2025-01-28T00:00:00.000Z",
    "updatedAt": "2025-01-28T00:00:00.000Z",
    "name": "British Airways",
    "iataCode": "BA",
    "country": "GB"
  }
}
```

### GET /airlines/:id/flights

Takes the same query parameters as [GET /flights](#get-flights).

```bash
curl "$API/airlines/aln_vv0939lcvcug07j7/flights?sort=priceCents&limit=1"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "flt_fvamv4iattuhz8po",
      "createdAt": "2026-01-17T00:00:00.000Z",
      "updatedAt": "2026-01-17T00:00:00.000Z",
      "airlineId": "aln_vv0939lcvcug07j7",
      "routeId": "rte_itvtl2qtamzlviph",
      "flightNumber": "BA1408",
      "departureAt": "2027-01-25T20:45:00.000Z",
      "arrivalAt": "2027-01-25T21:40:00.000Z",
      "status": "scheduled",
      "delayMinutes": null,
      "priceCents": 5100,
      "seatsTotal": 180,
      "seatsAvailable": 179,
      "airline": { "id": "aln_vv0939lcvcug07j7", "iataCode": "BA", "name": "British Airways" },
      "origin": { "id": "apt_zp1c0ekf5pm2ui7l", "iataCode": "AMS", "city": "Amsterdam", "country": "NL" },
      "destination": { "id": "apt_436fwh7f0qtpg0p0", "iataCode": "LCY", "city": "London", "country": "GB" }
    }
  ],
  "meta": { "total": 83, "limit": 1, "offset": 0, "hasMore": true }
}
```

## Airports

| Field | Type | Always set | Notes |
|---|---|---|---|
| `id` | string | yes | Starts with `apt_` |
| `name` | string | yes | |
| `iataCode` | string | yes | 3 letters, unique |
| `city` | string | yes | |
| `country` | string | yes | |
| `timezone` | string | yes | IANA name |
| `latitude`, `longitude` | number | yes | |
| `createdAt`, `updatedAt` | datetime | yes | |

### GET /airports

| Parameter | Type | Default | Description |
|---|---|---|---|
| `name` | string | none | Name contains this text |
| `iataCode` | string | none | Exact airport code |
| `city` | string | none | City contains this text |
| `country` | string | none | Country code |
| `limit` | integer | 20 | Records per page. Values above 100 become 100 |
| `offset` | integer | 0 | Records to skip |
| `sort` | string | `name` | One of `name`, `iataCode`, `city`, `country`, `createdAt` |
| `order` | string | `asc` | `asc` or `desc` |

```bash
curl "$API/airports?city=london&limit=1"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "apt_436fwh7f0qtpg0p0",
      "createdAt": "2025-01-28T00:00:00.000Z",
      "updatedAt": "2025-01-28T00:00:00.000Z",
      "name": "London City Airport",
      "iataCode": "LCY",
      "city": "London",
      "country": "GB",
      "timezone": "Europe/London",
      "latitude": 51.5053,
      "longitude": 0.05528
    }
  ],
  "meta": { "total": 5, "limit": 1, "offset": 0, "hasMore": true }
}
```

### GET /airports/:id

No query parameters.

```bash
curl "$API/airports/apt_rx1t196pejz5bl96"
```

Response `200`:

```json
{
  "data": {
    "id": "apt_rx1t196pejz5bl96",
    "createdAt": "2025-01-28T00:00:00.000Z",
    "updatedAt": "2025-01-28T00:00:00.000Z",
    "name": "London Heathrow Airport",
    "iataCode": "LHR",
    "city": "London",
    "country": "GB",
    "timezone": "Europe/London",
    "latitude": 51.4706,
    "longitude": -0.46194
  }
}
```

### GET /airports/:id/routes

Routes that leave from this airport. Takes the same query parameters as [GET /routes](#get-routes).

```bash
curl "$API/airports/apt_rx1t196pejz5bl96/routes?sort=distanceKm&order=desc&limit=1"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "rte_1vcj5ltmi5nzy83v",
      "createdAt": "2025-05-08T00:00:00.000Z",
      "updatedAt": "2025-05-08T00:00:00.000Z",
      "originAirportId": "apt_rx1t196pejz5bl96",
      "destinationAirportId": "apt_l3ncvg4asuvc2owg",
      "distanceKm": 9075,
      "durationMinutes": 670,
      "origin": { "id": "apt_rx1t196pejz5bl96", "iataCode": "LHR", "city": "London", "country": "GB" },
      "destination": { "id": "apt_l3ncvg4asuvc2owg", "iataCode": "JNB", "city": "Johannesburg", "country": "ZA" }
    }
  ],
  "meta": { "total": 26, "limit": 1, "offset": 0, "hasMore": true }
}
```

## Routes

| Field | Type | Always set | Notes |
|---|---|---|---|
| `id` | string | yes | Starts with `rte_` |
| `originAirportId` | string | yes | |
| `destinationAirportId` | string | yes | Never the same as the origin. Each pair is unique |
| `distanceKm` | integer | yes | Straight-line distance over the Earth's surface |
| `durationMinutes` | integer | yes | Typical flight time |
| `origin`, `destination` | object | yes | `id`, `iataCode`, `city` and `country` of each airport |
| `createdAt`, `updatedAt` | datetime | yes | |

### GET /routes

| Parameter | Type | Default | Description |
|---|---|---|---|
| `origin` | string | none | Origin airport code, e.g. `LHR` |
| `destination` | string | none | Destination airport code |
| `originAirportId` | string | none | Origin airport identifier |
| `destinationAirportId` | string | none | Destination airport identifier |
| `originCountry` | string | none | Country code of the origin |
| `destinationCountry` | string | none | Country code of the destination |
| `minDistanceKm` | integer | none | Shortest distance |
| `maxDistanceKm` | integer | none | Longest distance |
| `limit` | integer | 20 | Records per page. Values above 100 become 100 |
| `offset` | integer | 0 | Records to skip |
| `sort` | string | `distanceKm` | One of `distanceKm`, `durationMinutes`, `createdAt` |
| `order` | string | `asc` | `asc` or `desc` |

```bash
curl "$API/routes?origin=LHR&destination=JFK"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "rte_rognxxgp2ktg6nec",
      "createdAt": "2025-05-08T00:00:00.000Z",
      "updatedAt": "2025-05-08T00:00:00.000Z",
      "originAirportId": "apt_rx1t196pejz5bl96",
      "destinationAirportId": "apt_27901ukvqepdrm8e",
      "distanceKm": 5540,
      "durationMinutes": 420,
      "origin": { "id": "apt_rx1t196pejz5bl96", "iataCode": "LHR", "city": "London", "country": "GB" },
      "destination": { "id": "apt_27901ukvqepdrm8e", "iataCode": "JFK", "city": "New York", "country": "US" }
    }
  ],
  "meta": { "total": 1, "limit": 20, "offset": 0, "hasMore": false }
}
```

### GET /routes/:id

No query parameters.

```bash
curl "$API/routes/rte_rognxxgp2ktg6nec"
```

Response `200`:

```json
{
  "data": {
    "id": "rte_rognxxgp2ktg6nec",
    "createdAt": "2025-05-08T00:00:00.000Z",
    "updatedAt": "2025-05-08T00:00:00.000Z",
    "originAirportId": "apt_rx1t196pejz5bl96",
    "destinationAirportId": "apt_27901ukvqepdrm8e",
    "distanceKm": 5540,
    "durationMinutes": 420,
    "origin": { "id": "apt_rx1t196pejz5bl96", "iataCode": "LHR", "city": "London", "country": "GB" },
    "destination": { "id": "apt_27901ukvqepdrm8e", "iataCode": "JFK", "city": "New York", "country": "US" }
  }
}
```

### GET /routes/:id/flights

Takes the same query parameters as [GET /flights](#get-flights).

```bash
curl "$API/routes/rte_rognxxgp2ktg6nec/flights?limit=1"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "flt_31z9rqjobp32gyah",
      "createdAt": "2026-01-27T00:00:00.000Z",
      "updatedAt": "2026-01-27T00:00:00.000Z",
      "airlineId": "aln_dlgu3di9yg5iv740",
      "routeId": "rte_rognxxgp2ktg6nec",
      "flightNumber": "AI2651",
      "departureAt": "2026-11-09T16:10:00.000Z",
      "arrivalAt": "2026-11-09T23:10:00.000Z",
      "status": "scheduled",
      "delayMinutes": null,
      "priceCents": 45200,
      "seatsTotal": 242,
      "seatsAvailable": 241,
      "airline": { "id": "aln_dlgu3di9yg5iv740", "iataCode": "AI", "name": "Air India" },
      "origin": { "id": "apt_rx1t196pejz5bl96", "iataCode": "LHR", "city": "London", "country": "GB" },
      "destination": { "id": "apt_27901ukvqepdrm8e", "iataCode": "JFK", "city": "New York", "country": "US" }
    }
  ],
  "meta": { "total": 10, "limit": 1, "offset": 0, "hasMore": true }
}
```

## Flights

| Field | Type | Always set | Notes |
|---|---|---|---|
| `id` | string | yes | Starts with `flt_` |
| `airlineId` | string | yes | |
| `routeId` | string | yes | |
| `flightNumber` | string | yes | Airline code plus digits. Reused on different dates, so not unique |
| `departureAt`, `arrivalAt` | datetime | yes | Scheduled times |
| `status` | string | yes | `scheduled`, `delayed` or `cancelled` |
| `delayMinutes` | integer | no | `null` unless `status` is `delayed` |
| `priceCents` | integer | yes | Economy fare |
| `seatsTotal` | integer | yes | |
| `seatsAvailable` | integer | yes | `seatsTotal` minus confirmed bookings |
| `airline` | object | yes | `id`, `iataCode` and `name` |
| `origin`, `destination` | object | yes | `id`, `iataCode`, `city` and `country` of each airport |
| `createdAt`, `updatedAt` | datetime | yes | |

### GET /flights

| Parameter | Type | Default | Description |
|---|---|---|---|
| `origin` | string | none | Origin airport code, e.g. `LHR` |
| `destination` | string | none | Destination airport code |
| `airline` | string | none | Airline code, e.g. `BA` |
| `airlineId` | string | none | Airline identifier |
| `routeId` | string | none | Route identifier |
| `status` | string | none | `scheduled`, `delayed` or `cancelled` |
| `minPriceCents` | integer | none | Lowest economy fare, in US cents |
| `maxPriceCents` | integer | none | Highest economy fare, in US cents |
| `departureFrom` | date or datetime | none | Departs at or after this. A date means the start of that day, UTC |
| `departureTo` | date or datetime | none | Departs at or before this. A date means the end of that day, UTC |
| `limit` | integer | 20 | Records per page. Values above 100 become 100 |
| `offset` | integer | 0 | Records to skip |
| `sort` | string | `departureAt` | One of `departureAt`, `arrivalAt`, `priceCents`, `createdAt` |
| `order` | string | `asc` | `asc` or `desc` |

```bash
curl "$API/flights?origin=LHR&maxPriceCents=20000&sort=priceCents&limit=1"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "flt_h6a9xd2l90e6ffwj",
      "createdAt": "2026-01-15T00:00:00.000Z",
      "updatedAt": "2026-01-15T00:00:00.000Z",
      "airlineId": "aln_b53kp3dykeb3jzhl",
      "routeId": "rte_b5vlx6gisaztwoqe",
      "flightNumber": "AA2033",
      "departureAt": "2027-05-05T14:55:00.000Z",
      "arrivalAt": "2027-05-05T15:50:00.000Z",
      "status": "scheduled",
      "delayMinutes": null,
      "priceCents": 5300,
      "seatsTotal": 189,
      "seatsAvailable": 187,
      "airline": { "id": "aln_b53kp3dykeb3jzhl", "iataCode": "AA", "name": "American Airlines" },
      "origin": { "id": "apt_rx1t196pejz5bl96", "iataCode": "LHR", "city": "London", "country": "GB" },
      "destination": { "id": "apt_zp1c0ekf5pm2ui7l", "iataCode": "AMS", "city": "Amsterdam", "country": "NL" }
    }
  ],
  "meta": { "total": 16, "limit": 1, "offset": 0, "hasMore": true }
}
```

### GET /flights/:id

No query parameters.

```bash
curl "$API/flights/flt_hgqj9feodbcxdwr8"
```

Response `200`:

```json
{
  "data": {
    "id": "flt_hgqj9feodbcxdwr8",
    "createdAt": "2026-01-09T00:00:00.000Z",
    "updatedAt": "2026-01-09T00:00:00.000Z",
    "airlineId": "aln_vv0939lcvcug07j7",
    "routeId": "rte_48i9d3sjtje498sc",
    "flightNumber": "BA2171",
    "departureAt": "2027-05-29T08:25:00.000Z",
    "arrivalAt": "2027-05-29T17:35:00.000Z",
    "status": "scheduled",
    "delayMinutes": null,
    "priceCents": 62400,
    "seatsTotal": 325,
    "seatsAvailable": 324,
    "airline": { "id": "aln_vv0939lcvcug07j7", "iataCode": "BA", "name": "British Airways" },
    "origin": { "id": "apt_e4zl9bb30i8l1izd", "iataCode": "MIA", "city": "Miami", "country": "US" },
    "destination": { "id": "apt_aez24tfsq4jpcky1", "iataCode": "CDG", "city": "Paris", "country": "FR" }
  }
}
```

### GET /flights/:id/bookings

Takes the same query parameters as [GET /bookings](#get-bookings).

```bash
curl "$API/flights/flt_hcvtswg1ck58066z/bookings?limit=1"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "bkg_5pntppevpdqwuowa",
      "createdAt": "2026-08-08T11:59:00.000Z",
      "updatedAt": "2026-08-08T11:59:00.000Z",
      "flightId": "flt_hcvtswg1ck58066z",
      "passengerId": "psg_8mwflzvrfnvdg96q",
      "cabinClass": "economy",
      "status": "confirmed",
      "reference": "DZSS5C",
      "priceCents": 33100,
      "isSeed": true
    }
  ],
  "meta": { "total": 3, "limit": 1, "offset": 0, "hasMore": true }
}
```

## Passengers

| Field | Type | Always set | Notes |
|---|---|---|---|
| `id` | string | yes | Starts with `psg_` |
| `firstName`, `lastName` | string | yes | |
| `email` | string | yes | Unique, always at `example.com` |
| `nationality` | string | yes | Country code |
| `dateOfBirth` | date | yes | |
| `phone` | string | no | From a range reserved for fiction, or `null` |
| `createdAt`, `updatedAt` | datetime | yes | |

### GET /passengers

| Parameter | Type | Default | Description |
|---|---|---|---|
| `firstName` | string | none | First name contains this text |
| `lastName` | string | none | Last name contains this text |
| `nationality` | string | none | Country code |
| `limit` | integer | 20 | Records per page. Values above 100 become 100 |
| `offset` | integer | 0 | Records to skip |
| `sort` | string | `lastName` | One of `lastName`, `firstName`, `dateOfBirth`, `createdAt` |
| `order` | string | `asc` | `asc` or `desc` |

```bash
curl "$API/passengers?nationality=NG&sort=createdAt&limit=1"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "psg_oar719d2widp6c4k",
      "createdAt": "2025-08-16T00:00:00.000Z",
      "updatedAt": "2025-08-16T00:00:00.000Z",
      "firstName": "Muyiwa",
      "lastName": "Ayobami",
      "email": "muyiwa.ayobami977@example.com",
      "nationality": "NG",
      "dateOfBirth": "1961-04-08",
      "phone": null
    }
  ],
  "meta": { "total": 68, "limit": 1, "offset": 0, "hasMore": true }
}
```

### GET /passengers/:id

No query parameters.

```bash
curl "$API/passengers/psg_oar719d2widp6c4k"
```

Response `200`:

```json
{
  "data": {
    "id": "psg_oar719d2widp6c4k",
    "createdAt": "2025-08-16T00:00:00.000Z",
    "updatedAt": "2025-08-16T00:00:00.000Z",
    "firstName": "Muyiwa",
    "lastName": "Ayobami",
    "email": "muyiwa.ayobami977@example.com",
    "nationality": "NG",
    "dateOfBirth": "1961-04-08",
    "phone": null
  }
}
```

### GET /passengers/:id/bookings

Takes the same query parameters as [GET /bookings](#get-bookings).

```bash
curl "$API/passengers/psg_8mwflzvrfnvdg96q/bookings?limit=1"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "bkg_5pntppevpdqwuowa",
      "createdAt": "2026-08-08T11:59:00.000Z",
      "updatedAt": "2026-08-08T11:59:00.000Z",
      "flightId": "flt_hcvtswg1ck58066z",
      "passengerId": "psg_8mwflzvrfnvdg96q",
      "cabinClass": "economy",
      "status": "confirmed",
      "reference": "DZSS5C",
      "priceCents": 33100,
      "isSeed": true
    }
  ],
  "meta": { "total": 5, "limit": 1, "offset": 0, "hasMore": true }
}
```

## Bookings

Bookings are the only records you can create, change or delete. There are no accounts, so **anyone can change or delete a booking made through the API**. The sample bookings are protected.

| Field | Type | Always set | Notes |
|---|---|---|---|
| `id` | string | yes | Starts with `bkg_` |
| `flightId` | string | yes | |
| `passengerId` | string | yes | |
| `cabinClass` | string | yes | `economy`, `business` or `first` |
| `status` | string | yes | `confirmed` or `cancelled` |
| `reference` | string | yes | 6 characters, unique |
| `priceCents` | integer | yes | The flight's fare × 1 for economy, 3 for business or 5 for first |
| `isSeed` | boolean | yes | `true` for sample bookings, which are read-only |
| `createdAt`, `updatedAt` | datetime | yes | |

### GET /bookings

| Parameter | Type | Default | Description |
|---|---|---|---|
| `flightId` | string | none | Flight identifier |
| `passengerId` | string | none | Passenger identifier |
| `status` | string | none | `confirmed` or `cancelled` |
| `cabinClass` | string | none | `economy`, `business` or `first` |
| `limit` | integer | 20 | Records per page. Values above 100 become 100 |
| `offset` | integer | 0 | Records to skip |
| `sort` | string | `createdAt` | One of `createdAt`, `updatedAt`, `priceCents` |
| `order` | string | `asc` | `asc` or `desc` |

```bash
curl "$API/bookings?status=cancelled&cabinClass=first&limit=1"
```

Response `200`:

```json
{
  "data": [
    {
      "id": "bkg_outrgghoxcyis7kg",
      "createdAt": "2026-09-12T05:41:00.000Z",
      "updatedAt": "2026-11-11T11:50:37.222Z",
      "flightId": "flt_ls5rv1jwwv0zzlpx",
      "passengerId": "psg_g3w9go0d2djwqxfb",
      "cabinClass": "first",
      "status": "cancelled",
      "reference": "Y2YLLY",
      "priceCents": 94500,
      "isSeed": true
    }
  ],
  "meta": { "total": 10, "limit": 1, "offset": 0, "hasMore": true }
}
```

### GET /bookings/:id

No query parameters.

```bash
curl "$API/bookings/bkg_5pntppevpdqwuowa"
```

Response `200`:

```json
{
  "data": {
    "id": "bkg_5pntppevpdqwuowa",
    "createdAt": "2026-08-08T11:59:00.000Z",
    "updatedAt": "2026-08-08T11:59:00.000Z",
    "flightId": "flt_hcvtswg1ck58066z",
    "passengerId": "psg_8mwflzvrfnvdg96q",
    "cabinClass": "economy",
    "status": "confirmed",
    "reference": "DZSS5C",
    "priceCents": 33100,
    "isSeed": true
  }
}
```

### POST /bookings

Books one seat. The flight must not be cancelled, departed or sold out, and a passenger can hold only one confirmed booking per flight. The server sets the price, reference and status.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `flightId` | string | yes | |
| `passengerId` | string | yes | Must be an existing passenger |
| `cabinClass` | string | no | `economy` (default), `business` or `first` |

```bash
curl -X POST "$API/bookings" \
  -H "Content-Type: application/json" \
  -d '{ "flightId": "flt_hgqj9feodbcxdwr8", "passengerId": "psg_oar719d2widp6c4k" }'
```

Response `201`:

```json
{
  "data": {
    "id": "bkg_vzjzfwkbghc3dml9",
    "createdAt": "2026-12-29T17:19:27.093Z",
    "updatedAt": "2026-12-29T17:19:27.093Z",
    "flightId": "flt_hgqj9feodbcxdwr8",
    "passengerId": "psg_oar719d2widp6c4k",
    "cabinClass": "economy",
    "status": "confirmed",
    "reference": "95DCFM",
    "priceCents": 62400,
    "isSeed": false
  }
}
```

The `Location` header gives the path of the new booking. If you get `DUPLICATE_BOOKING`, someone has already tried this example, so pick another passenger from [GET /passengers](#get-passengers).

### PATCH /bookings/:id

Changes one or both fields, until the flight departs. Changing the cabin recalculates the price. Cancelling frees the seat and is final.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `cabinClass` | string | at least one | `economy`, `business` or `first` |
| `status` | string | at least one | Only `cancelled` |

Use the `id` from your own booking:

```bash
curl -X PATCH "$API/bookings/bkg_vzjzfwkbghc3dml9" \
  -H "Content-Type: application/json" \
  -d '{ "cabinClass": "business" }'
```

Response `200`:

```json
{
  "data": {
    "id": "bkg_vzjzfwkbghc3dml9",
    "createdAt": "2026-12-29T17:19:27.093Z",
    "updatedAt": "2026-12-29T17:19:27.238Z",
    "flightId": "flt_hgqj9feodbcxdwr8",
    "passengerId": "psg_oar719d2widp6c4k",
    "cabinClass": "business",
    "status": "confirmed",
    "reference": "95DCFM",
    "priceCents": 187200,
    "isSeed": false
  }
}
```

### DELETE /bookings/:id

Removes the booking completely. To keep a record of it, cancel it with PATCH instead.

```bash
curl -X DELETE "$API/bookings/bkg_vzjzfwkbghc3dml9"
```

Response `204`, with no body.

## Design decisions

### Why these resources

The core of a flights market is a chain: an airline operates a flight, the flight follows a route between two airports, and a passenger books it. Each link is something a caller would look up on its own, so each is a resource.

Routes could have been two airport fields on a flight. They are separate because distance and flight time belong to the route and not to one departure, and because "where can I fly from here?" is a question worth its own endpoint.

Only bookings can be written, because they are the only thing a customer of this market creates. Free seats are counted from bookings instead of being stored, so the two can never disagree. Making a booking locks its flight for a moment, so the last seat cannot be sold twice.

### Why generated identifiers

With identifiers like 1, 2, 3, anyone can copy every record by counting, and one booking number reveals roughly how many came before it. Generated identifiers cannot be guessed from one another. The lists in this API are public anyway, but identifiers are hard to change later, so they are built to stay safe if some lists become private.

The prefix (`flt_`, `bkg_`) shows what an identifier refers to, so using the wrong kind is caught at once with a clear message. New bookings get a random identifier. Sample records get one calculated from a fixed key, such as the airline code, which is what lets the data be reloaded without creating duplicates.

### Why offset pagination

Offset pagination is simple to use, lets a client jump to any page, and works with every sort order. A cursor would be tied to one sort order at a time.

It has two costs. The database must step over every skipped record, which gets slow over very long lists, but the longest list here is about 4,000 records. And if a booking is added while you are paging, a record can move between pages. Cursors would be the better choice for a much larger or busier dataset. Every sort also uses the identifier to break ties, so records with equal values keep a fixed order.

### Why this envelope

`data` always holds the result and `error` only appears on failure, so a client can check for one key and never has to guess. Putting lists inside `data` instead of returning a bare array leaves room for `meta`, and for new details later, without breaking existing clients.

`meta.total` lets a client show "page 2 of 17", and `hasMore` tells it whether to show a "next" button without doing any arithmetic. Successful deletes are the one exception: they return 204, which by definition has no body.

### Other choices

- **400 or 422:** a problem in the URL returns 400. A body that is valid JSON but breaks a rule returns 422.
- **A limit that is too high is reduced, but a negative one is refused.** The first has an obvious meaning and the second does not.
- **Rate-limit counters are kept in Postgres.** The API may run as several copies at once, and counters in memory would give each copy its own limit.
- **The version is in the path** (`/api/v1`), so a future version can change things without breaking clients of this one.

## Run it yourself

You need Node.js 22 or later and an empty Postgres database.

```bash
npm install
cp .env.example .env    # then set DATABASE_URL
npm run db:migrate      # creates the tables
npm run db:seed         # loads the sample data
npm run dev             # starts the API at http://localhost:3000/api/v1
```

Seeding is safe to repeat. It updates the sample records instead of adding copies, moves flight dates forward to match the current date, and leaves bookings made through the API alone.

`npm test` runs the tests, including every example in this file, against a temporary in-memory database. It needs no setup.

The API prints one line per request, such as `GET /api/v1/flights 200 45ms`. Query strings and IP addresses are left out because they can identify a person. On Vercel, run `vercel logs` to see the same lines.

Page sizes, the rate limit and the maximum body size are set in [src/config.ts](src/config.ts).

### Deploy

The API runs on Vercel, with its database on Neon. To deploy your own copy, link the folder to a Vercel project, add `DATABASE_URL` as a production environment variable, run the migrate and seed commands against that database, then run:

```bash
vercel deploy --prod
```

The example app is a separate Vercel project whose root directory is set to `consumer`.

Both projects are connected to this GitHub repository, so a push to `main` updates the live API and the example app. Database changes are not automatic: run `npm run db:migrate` before pushing code that needs them.

The region in [vercel.json](vercel.json) should be the one closest to your database.

## Sample data and licence

| Resource | Records | Source |
|---|---|---|
| Airlines | 200 | OpenFlights |
| Airports | 250 | OpenFlights |
| Routes | 640 | OpenFlights, international only |
| Flights | 2,400 | Generated, using airlines that OpenFlights lists on each route |
| Passengers | 1,200 | Generated with Faker |
| Bookings | 4,000 | Generated |

Flights run from 60 days before the seed date to 180 days after it. Eight upcoming flights are sold out, which is useful for testing.

The OpenFlights route data dates from 2014. It includes codeshares, where an airline sells seats on a partner's flight, so you will see pairings such as British Airways from Miami to Paris. Known closed airlines were removed and renamed ones updated, but this is sample data and not a guide to who flies where today.

Airline, airport and route data in `data/reference.json` is adapted from [OpenFlights](https://openflights.org/data) and available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
