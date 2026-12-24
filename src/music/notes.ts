/** Tonhöhen, Stimmungen und Notennamen. MIDI 69 = A4 = 440 Hz. */

export const mod12 = (n: number): number => ((n % 12) + 12) % 12;
export const freqToMidi = (f: number): number => 69 + 12 * Math.log2(f / 440);
export const midiToFreq = (m: number): number => 440 * 2 ** ((m - 69) / 12);

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

export interface Interval {
  /** Stufe 1–7, bestimmt den Buchstaben des Notennamens. */
  degree: number;
  semitones: number;
}

/** Liest z. B. "1 ♭2 ♯4 ♭♭7". */
export function parseIntervals(text: string): Interval[] {
  return text.trim().split(/\s+/).map((token) => {
    const match = /^([♭♯]*)([1-7])$/.exec(token);
    if (!match) throw new Error(`Unbekanntes Intervall: ${token}`);
    const degree = Number(match[2]);
    let semitones = LETTER_PC[degree - 1];
    for (const sign of match[1]) semitones += sign === '♯' ? 1 : -1;
    return { degree, semitones: mod12(semitones) };
  });
}

function spellFrom(rootName: string, intervals: Interval[]): { names: string[]; cost: number } {
  const letter = LETTERS.indexOf(rootName[0] as (typeof LETTERS)[number]);
  const rootPc = nameToPc(rootName);
  let cost = 0;
  const names = intervals.map(({ degree, semitones }) => {
    const l = (letter + degree - 1) % 7;
    const pc = mod12(rootPc + semitones);
    let accidental = mod12(pc - LETTER_PC[l]);
    if (accidental > 6) accidental -= 12;
    cost += Math.abs(accidental);
    if (Math.abs(accidental) > 1) {
      cost += 2; // Doppelvorzeichen vermeiden: einfacher enharmonischer Name
      return (accidental > 0 ? SHARP : FLAT)[pc];
    }
    return LETTERS[l] + (accidental === 1 ? '♯' : accidental === -1 ? '♭' : '');
  });
  return { names, cost };
}

export function nameToPc(name: string): number {
  let pc = LETTER_PC[LETTERS.indexOf(name[0] as (typeof LETTERS)[number])];
  for (const sign of name.slice(1)) pc += sign === '♯' ? 1 : -1;
  return mod12(pc);
}

/** Schreibt Töne über einem Grundton richtig, z. B. E Phrygisch = E F G A B C D. */
export function spell(rootPc: number, intervals: Interval[], rootName?: string): string[] {
  if (rootName) return spellFrom(rootName, intervals).names;
  const a = spellFrom(FLAT[rootPc], intervals);
  const b = spellFrom(SHARP[rootPc], intervals);
  return (b.cost < a.cost ? b : a).names;
}

/** Zwölf Notennamen; Skalentöne wie in der Skala, der Rest mit passenden Vorzeichen. */
export function pcNames(scaleNames: string[]): string[] {
  const flats = scaleNames.filter((n) => n.includes('♭')).length;
  const sharps = scaleNames.filter((n) => n.includes('♯')).length;
  const names = [...(sharps > flats ? SHARP : FLAT)];
  for (const n of scaleNames) names[nameToPc(n)] = n;
  return names;
}

export type NoteNaming = 'int' | 'de';

/** Deutsch: B wird H, B♭ wird B. */
export function localName(name: string, naming: NoteNaming): string {
  if (naming === 'int') return name;
  if (name.startsWith('B♭')) return 'B' + name.slice(2);
  if (name.startsWith('B')) return 'H' + name.slice(1);
  return name;
}

export interface Tuning { id: string; name: string; midi: number[] }

/** Saiten von tief nach hoch. */
export const TUNINGS: Tuning[] = [
  { id: 'standard', name: 'Standard', midi: [40, 45, 50, 55, 59, 64] },
  { id: 'dropD', name: 'Drop D', midi: [38, 45, 50, 55, 59, 64] },
  { id: 'dStandard', name: 'D-Standard', midi: [38, 43, 48, 53, 57, 62] },
  { id: 'dropC', name: 'Drop C', midi: [36, 43, 48, 53, 57, 62] },
  { id: 'cStandard', name: 'C-Standard', midi: [36, 41, 46, 51, 55, 60] },
];
export const tuningById = (id: string): Tuning => TUNINGS.find((t) => t.id === id) ?? TUNINGS[0];
