import { createHash, randomInt } from 'node:crypto'

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'
const LENGTH = 16

export const ID_PREFIX = {
  airline: 'aln',
  airport: 'apt',
  route: 'rte',
  flight: 'flt',
  passenger: 'psg',
  booking: 'bkg',
} as const

export type IdType = keyof typeof ID_PREFIX

/** A random identifier, for records created through the API. */
export function newId(type: IdType): string {
  let suffix = ''
  for (let i = 0; i < LENGTH; i++) suffix += ALPHABET[randomInt(ALPHABET.length)]
  return `${ID_PREFIX[type]}_${suffix}`
}

/** The same key always gives the same identifier, so seeding twice updates rows instead of adding them. */
export function seedId(type: IdType, key: string): string {
  const hash = BigInt('0x' + createHash('sha256').update(`${type}:${key}`).digest('hex'))
  return `${ID_PREFIX[type]}_${hash.toString(36).padStart(LENGTH, '0').slice(-LENGTH)}`
}
