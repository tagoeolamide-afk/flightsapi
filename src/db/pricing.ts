export const CABIN_MULTIPLIER = { economy: 1, business: 3, first: 5 } as const

export type CabinClass = keyof typeof CABIN_MULTIPLIER

export const bookingPriceCents = (farePriceCents: number, cabin: CabinClass) =>
  farePriceCents * CABIN_MULTIPLIER[cabin]
