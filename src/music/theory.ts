export type Direction = 'asc' | 'desc' | 'together'

export interface Interval {
  id: string
  name: string
  semis: number
  /** Letter-name distance, so C to Eb is spelled as a 3rd and not as D#. */
  steps: number
}

export const INTERVALS: Interval[] = [
  { id: 'm2', name: 'Minor 2nd', semis: 1, steps: 1 },
  { id: 'M2', name: 'Major 2nd', semis: 2, steps: 1 },
  { id: 'm3', name: 'Minor 3rd', semis: 3, steps: 2 },
  { id: 'M3', name: 'Major 3rd', semis: 4, steps: 2 },
  { id: 'P4', name: 'Perfect 4th', semis: 5, steps: 3 },
  { id: 'TT', name: 'Tritone', semis: 6, steps: 4 },
  { id: 'P5', name: 'Perfect 5th', semis: 7, steps: 4 },
  { id: 'm6', name: 'Minor 6th', semis: 8, steps: 5 },
  { id: 'M6', name: 'Major 6th', semis: 9, steps: 5 },
  { id: 'm7', name: 'Minor 7th', semis: 10, steps: 6 },
  { id: 'M7', name: 'Major 7th', semis: 11, steps: 6 },
  { id: 'P8', name: 'Octave', semis: 12, steps: 7 },
]

export const DIRECTIONS: { id: Direction; name: string }[] = [
  { id: 'asc', name: 'Ascending' },
  { id: 'desc', name: 'Descending' },
  { id: 'together', name: 'Together' },
]

const byId = new Map(INTERVALS.map((i) => [i.id, i]))
export function interval(id: string): Interval {
  const found = byId.get(id)
  if (!found) throw new Error(`Unknown interval ${id}`)
  return found
}

export const KEY_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const LETTERS = 'CDEFGAB'
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11]
const mod = (n: number, m: number) => ((n % m) + m) % m

export const pitchClass = (midi: number) => mod(midi, 12)
export const isBlack = (midi: number) => [1, 3, 6, 8, 10].includes(pitchClass(midi))
export const noteName = (midi: number) => KEY_NAMES[pitchClass(midi)]
export const noteNameOctave = (midi: number) => `${noteName(midi)}${Math.floor(midi / 12) - 1}`

/** Spell the note `semis` away from `from` using the right letter for the interval. */
export function spell(from: number, steps: number, semis: number): string {
  const plain = noteName(from + semis)
  const letter = mod(LETTERS.indexOf(noteName(from)[0]) + steps, 7)
  const shift = mod(pitchClass(from + semis) - LETTER_PC[letter] + 6, 12) - 6
  // Double flats and sharps are correct on paper but unhelpful here.
  if (Math.abs(shift) > 1) return plain
  return LETTERS[letter] + (shift === 1 ? '♯' : shift === -1 ? '♭' : '')
}

/** The two notes in the order they are heard (low note first when together). */
export function intervalNotes(start: number, id: string, dir: Direction): [number, number] {
  const s = interval(id).semis
  return [start, dir === 'desc' ? start - s : start + s]
}

export function intervalNoteNames(start: number, id: string, dir: Direction): [string, string] {
  const { steps, semis } = interval(id)
  const sign = dir === 'desc' ? -1 : 1
  return [noteName(start), spell(start, sign * steps, sign * semis)]
}
