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
  z.enum(values, `must be one of: ${values.join(', ')}`)

const dateMessage = 'must be a date like 2027-03-14 or a time like 2027-03-14T09:30:00Z'
export const dateTime = z.union([z.iso.date(), z.iso.datetime({ offset: true })], dateMessage)
  .transform((value) => new Date(value))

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
function describe(error: z.ZodError) {
  return error.issues.map((issue) => {
    if (issue.code === 'unrecognized_keys') return `${issue.keys.join(', ')}: not recognised`
    const field = issue.path.join('.') || 'body'
    if (issue.code === 'invalid_type') {
      return issue.message.endsWith('received undefined') ? `${field} is required` : `${field} must be a single ${issue.expected}`
    }
    return issue.path.length ? `${field} ${issue.message}` : issue.message
  }).join('; ')
}

export function parseQuery<T extends z.ZodType>(schema: T, req: Request): z.output<T> {
  const result = schema.safeParse(req.query)
  if (!result.success) throw new ApiError(400, 'INVALID_QUERY', describe(result.error))
  return result.data
}

export function parseId(type: IdType, req: Request): string {
  const result = id(type).safeParse(req.params.id)
  if (!result.success) throw new ApiError(400, 'INVALID_ID', `The ${type} identifier ${result.error.issues[0]!.message}`)
  return result.data
}

export function parseBody<T extends z.ZodType>(schema: T, req: Request): z.output<T> {
  if (req.body === undefined && Number(req.get('content-length') ?? 0) > 0) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the body as JSON with Content-Type: application/json')
  }
  const result = schema.safeParse(req.body ?? {})
  if (!result.success) throw new ApiError(422, 'VALIDATION_ERROR', describe(result.error))
  return result.data
}
