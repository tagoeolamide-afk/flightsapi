import type { RequestHandler } from 'express'

/** Prints one line per request. Leaves out the query string and IP address, which can identify a person. */
export function requestLog(write: (line: string) => void): RequestHandler {
  return (req, res, next) => {
    const started = performance.now()
    const path = req.path
    res.once('finish', () => {
      write(`${req.method} ${path} ${res.statusCode} ${Math.round(performance.now() - started)}ms`)
    })
    next()
  }
}
