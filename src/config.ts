export const config = {
  port: Number(process.env.PORT ?? 3000),
  pagination: { defaultLimit: 20, maxLimit: 100 },
  maxBodySize: '10kb',
  rateLimit: {
    maxRequests: 100,
    windowSeconds: 60,
    // Share of requests that also clear out expired counters.
    cleanupChance: 0.01,
  },
  // Vercel puts the caller's address in X-Forwarded-For. Anywhere else, that header could be faked.
  trustProxy: process.env.VERCEL ? 1 : false,
}

export type RateLimitConfig = typeof config.rateLimit
