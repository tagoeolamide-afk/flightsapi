import type { ErrorRequestHandler, RequestHandler } from 'express'

/** An error the caller should see. Anything else becomes a generic 500. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message)
  }
}

export const notFound = (resource: string) => new ApiError(404, 'NOT_FOUND', `${resource} not found`)

export const unknownPath: RequestHandler = (req) => {
  throw new ApiError(404, 'NOT_FOUND', `No endpoint at ${req.method} ${req.path}`)
}

export const methodNotAllowed = (...allowed: string[]): RequestHandler => (req, res) => {
  res.set('Allow', allowed.join(', '))
  throw new ApiError(405, 'METHOD_NOT_ALLOWED', `${req.method} is not supported here. Use ${allowed.join(', ')}`)
}

function toApiError(err: any): ApiError {
  if (err instanceof ApiError) return err
  if (err?.type === 'entity.parse.failed') return new ApiError(400, 'INVALID_JSON', 'The request body is not valid JSON')
  if (err?.type === 'entity.too.large') return new ApiError(413, 'BODY_TOO_LARGE', 'The request body is too large')
  // Other problems Express finds with the request itself, such as a badly encoded URL.
  if (err?.status >= 400 && err?.status < 500) return new ApiError(err.status, 'BAD_REQUEST', 'The request could not be read')
  console.error(err)
  return new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong on our side')
}

// Express recognises error handlers by their four parameters.
export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err)
  const { status, code, message } = toApiError(err)
  res.status(status).json({ error: { code, message } })
}
