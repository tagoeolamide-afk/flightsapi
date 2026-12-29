import type { Request } from 'express'
import { z } from 'zod'
import { config } from '../config.js'
import { ID_PREFIX, type IdType } from '../db/ids.js'
import { ApiError } from './errors.js'

const MAX_INTEGER = 2_147_483_647

// Building blocks for query parameters, which always arrive as text.

export const id = (type: IdType) =>
  z.string().regex(new RegExp(`^${ID_PREFIX[type]}_[0-9a-z]{16}$`), `must look like ${ID_PREFIX[type]}_ followed by 16 lowercase letters or digits`)

export const wholeNumber = (min = 0) => {
  const message = `must be a whole number of ${min} or more`
  return z.string().regex(/^\d+$/, message).transform(Number)
    .pipe(z.number().min(min, message).max(MAX_INTEGER, `must be ${MAX_INTEGER} or less`))
}

export const searchText = z.string().trim().min(1, 'must not be empty').max(100, 'must be 100 characters or fewer')
  .regex(/^\P{Cc}*$/u, 'must not contain control characters')

const code = (pattern: RegExp, message: string) => z.string().toUpperCase().regex(pattern, message)
export const countryCode = code(/^[A-Z]{2}$/, 'must be a 2-letter country code')
export const airlineCode = code(/^[A-Z0-9]{2}$/, 'must be a 2-character airline code')
export const airportCode = code(/^[A-Z]{3}$/, 'must be a 3-letter airport code')

export const oneOf = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values, values.length > 1 ? `must be one of: ${values.join(', ')}` : `must be ${values[0]}`)

const dateMessage = 'must be a date like 2027-03-14 or a time like 2027-03-14T09:30:00Z'
const DAY_MS = 86_400_000

/** A date or time. A date on its own means the start of that day, or the end of it for an upper limit. */
export const dateTime = (bound: 'from' | 'to') =>
  z.union([z.iso.date(), z.iso.datetime({ offset: true })], dateMessage)
    .transform((value) => new Date(Date.parse(value) + (bound === 'to' && value.length === 10 ? DAY_MS - 1 : 0)))
    // Postgres cannot read some extreme years, so refuse them here.
    .refine((date) => date.getUTCFullYear() >= 1900 && date.getUTCFullYear() <= 2100, 'must be between the years 1900 and 2100')

/** Refuses a range that could never match anything, such as a minimum above the maximum. */
export const inOrder = <T extends Record<string, unknown>>(low: keyof T & string, high: keyof T & string) =>
  [(query: T) => query[low] === undefined || query[high] === undefined || (query[low] as number) <= (query[high] as number),
    { path: [low] as PropertyKey[], message: `must not be greater than ${high}` }] as const

/** Query parameters for a list: paging and sorting, plus the filters given. */
export function listQuery<const S extends readonly [string, ...string[]], F extends z.ZodRawShape>(sortFields: S, filters: F) {
  return z.strictObject({
    // Too large is clamped to the maximum rather than refused.
    limit: z.string().regex(/^0*[1-9]\d*$/, 'must be a whole number of 1 or more')
      .transform((v) => Math.min(Number(v), config.pagination.maxLimit)).default(config.pagination.defaultLimit),
    offset: wholeNumber().default(0),
    sort: oneOf(sortFields).default(sortFields[0] as never),
    order: oneOf(['asc', 'desc']).default('asc'),
    ...filters,
  })
}

/** Every problem in one sentence, each starting with the field's name. */
function describe(error: z.ZodError, source: 'query' | 'body') {
  return error.issues.map((issue) => {
    if (issue.code === 'unrecognized_keys') return `${issue.keys.join(', ')}: not recognised`
    const field = issue.path.join('.') || 'body'
    if (issue.code === 'invalid_type') {
      if (issue.message.endsWith('received undefined')) return `${field} is required`
      if (source === 'query') return `${field} must be given only once`
      return `${field} must be ${issue.expected === 'object' ? 'an object' : `a ${issue.expected}`}`
    }
    return issue.path.length ? `${field} ${issue.message}` : issue.message
  }).join('; ')
}

export function parseQuery<T extends z.ZodType>(schema: T, req: Request): z.output<T> {
  const result = schema.safeParse(req.query)
  if (!result.success) throw new ApiError(400, 'INVALID_QUERY', describe(result.error, 'query'))
  return result.data
}

export function parseId(type: IdType, req: Request): string {
  const result = id(type).safeParse(req.params.id)
  if (!result.success) throw new ApiError(400, 'INVALID_ID', `The ${type} identifier ${result.error.issues[0]!.message}`)
  return result.data
}

export function parseBody<T extends z.ZodType>(schema: T, req: Request): z.output<T> {
  // A streamed body has no content-length, only a transfer-encoding.
  const hasBody = Number(req.get('content-length') ?? 0) > 0 || req.get('transfer-encoding') !== undefined
  if (req.body === undefined && hasBody) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the body as JSON with Content-Type: application/json')
  }
  const result = schema.safeParse(req.body ?? {})
  if (!result.success) throw new ApiError(422, 'VALIDATION_ERROR', describe(result.error, 'body'))
  return result.data
}
