import { isIPv6 } from 'node:net'
import { lt, sql } from 'drizzle-orm'
import type { RequestHandler } from 'express'
import type { RateLimitConfig } from '../config.js'
import type { Database } from '../db/database.js'
import { rateLimits } from '../db/schema.js'
import { ApiError } from './errors.js'

/**
 * One counter per caller. An IPv6 user normally controls a whole /64 block,
 * so the block shares a counter; otherwise they could switch address to reset it.
 */
export function callerKey(ip: string): string {
  const address = ip.replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, '')
  if (!isIPv6(address)) return address
  const [head = '', tail] = address.toLowerCase().split('::')
  const start = head ? head.split(':') : []
  const end = tail ? tail.split(':') : []
  const groups = tail === undefined ? start : [...start, ...Array(8 - start.length - end.length).fill('0'), ...end]
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`
}

/** Counters live in the database because each copy of the API on Vercel has its own memory. */
export function rateLimit(db: Database, { maxRequests, windowSeconds, cleanupChance }: RateLimitConfig): RequestHandler {
  const window = sql`make_interval(secs => ${windowSeconds})`
  const expired = sql`${rateLimits.windowStart} <= now() - ${window}`

  return async (req, res, next) => {
    // A single statement, so simultaneous requests are each counted. The database clock is the only clock.
    const [counter] = await db.insert(rateLimits)
      .values({ caller: callerKey(req.ip ?? 'unknown'), windowStart: sql`now()`, requests: 1 })
      .onConflictDoUpdate({
        target: rateLimits.caller,
        set: {
          windowStart: sql`CASE WHEN ${expired} THEN now() ELSE ${rateLimits.windowStart} END`,
          requests: sql`CASE WHEN ${expired} THEN 1 ELSE LEAST(${rateLimits.requests} + 1, ${maxRequests + 1}::int) END`,
        },
      })
      .returning({
        requests: rateLimits.requests,
        secondsLeft: sql<number>`ceil(extract(epoch FROM ${rateLimits.windowStart} + ${window} - now()))::int`,
      })
    if (Math.random() < cleanupChance) await db.delete(rateLimits).where(lt(rateLimits.windowStart, sql`now() - ${window}`))

    const { requests, secondsLeft } = counter!
    const reset = Math.min(Math.max(secondsLeft, 1), windowSeconds)
    res.set({
      'RateLimit-Limit': String(maxRequests),
      'RateLimit-Remaining': String(Math.max(maxRequests - requests, 0)),
      'RateLimit-Reset': String(reset),
    })
    if (requests > maxRequests) {
      res.set('Retry-After', String(reset))
      throw new ApiError(429, 'RATE_LIMITED', `Too many requests. The limit is ${maxRequests} every ${windowSeconds} seconds. Try again in ${reset} seconds`)
    }
    next()
  }
}
