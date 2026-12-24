import { mod12, parseIntervals, spell, type Interval } from './notes';
import type { Scale } from './scales';

export interface ChordType { id: string; label: string; suffix: string; intervals: Interval[] }

const type = (id: string, label: string, suffix: string, intervals: string): ChordType => ({
  id, label, suffix, intervals: parseIntervals(intervals),
});

/** Reihenfolge = Einfachheit, dient auch als Sortierung. */
export const CHORD_TYPES: ChordType[] = [
  type('maj', 'Dur', '', '1 3 5'),
  type('min', 'Moll', 'm', '1 ♭3 5'),
  type('5', 'Powerchord', '5', '1 5'),
  type('m7', 'm7', 'm7', '1 ♭3 5 ♭7'),
  type('maj7', 'maj7', 'maj7', '1 3 5 7'),
  type('7', '7', '7', '1 3 5 ♭7'),
  type('sus2', 'sus2', 'sus2', '1 2 5'),
  type('sus4', 'sus4', 'sus4', '1 4 5'),
  type('6', '6', '6', '1 3 5 6'),
  type('m6', 'm6', 'm6', '1 ♭3 5 6'),
  type('dim', 'dim', 'dim', '1 ♭3 ♭5'),
  type('m7b5', 'm7♭5', 'm7♭5', '1 ♭3 ♭5 ♭7'),
  type('dim7', 'dim7', 'dim7', '1 ♭3 ♭5 ♭♭7'),
  type('aug', 'aug', 'aug', '1 3 ♯5'),
];

export interface Chord { root: number; type: ChordType; pcs: number[] }

export const makeChord = (root: number, t: ChordType): Chord => ({
  root, type: t, pcs: t.intervals.map((i) => mod12(root + i.semitones)),
});
export const ALL_CHORDS: Chord[] = CHORD_TYPES.flatMap((t) => Array.from({ length: 12 }, (_, r) => makeChord(r, t)));

export const chordKey = (c: Chord): string => `${c.root}:${c.type.id}`;
/** Ohne Stil (leere Skala) passt jeder Akkord. */
export const inScale = (c: Chord, scale: Scale): boolean => !scale.pcs.size || c.pcs.every((pc) => scale.pcs.has(pc));

/** Akkord- und Tonnamen; der Grundton heißt wie in der Skala. */
export function chordTones(c: Chord, scale: Scale): string[] {
  return spell(c.root, c.type.intervals, scale.names[c.root]);
}

const typeRank = (c: Chord): number => CHORD_TYPES.indexOf(c.type);

export function chordsWithTone(pc: number, scale: Scale, onlyInScale: boolean, typeId = 'all'): Chord[] {
  return ALL_CHORDS.filter(
    (c) => c.pcs.includes(pc) && (typeId === 'all' || c.type.id === typeId) && (!onlyInScale || inScale(c, scale)),
  ).sort((a, b) => typeRank(a) - typeRank(b) || c0(a, pc) - c0(b, pc));
}
/** Akkorde, in denen der Ton Grundton ist, zuerst. */
const c0 = (c: Chord, pc: number): number => mod12(pc - c.root);

export interface ChordMatch { chord: Chord; withoutFifth: boolean }

/** Alle Namen für die gespielten Töne; der tiefste Ton als Grundton steht oben. */
export function recognizeChord(midis: number[]): ChordMatch[] {
  if (!midis.length) return [];
  const played = new Set(midis.map(mod12));
  const bass = mod12(Math.min(...midis));
  const same = (pcs: number[]): boolean => pcs.length === played.size && pcs.every((pc) => played.has(pc));
  const order = (a: ChordMatch, b: ChordMatch): number =>
    Number(b.chord.root === bass) - Number(a.chord.root === bass) || typeRank(a.chord) - typeRank(b.chord);
  const exact = ALL_CHORDS.filter((c) => same(c.pcs)).map((chord) => ({ chord, withoutFifth: false }));
  if (exact.length) return exact.sort(order);
  return ALL_CHORDS.filter((c) => c.pcs.length === 4 && hasPerfectFifth(c) && same(c.pcs.filter((pc) => pc !== mod12(c.root + 7))))
    .map((chord) => ({ chord, withoutFifth: true }))
    .sort(order);
}

/** Akkorde, die alle gespielten Töne enthalten, für unvollständig eingegebene Akkorde. */
export function chordsContaining(midis: number[], scale: Scale, onlyInScale: boolean): Chord[] {
  const played = [...new Set(midis.map(mod12))];
  return ALL_CHORDS.filter((c) => played.every((pc) => c.pcs.includes(pc)) && (!onlyInScale || inScale(c, scale)))
    .sort((a, b) => typeRank(a) - typeRank(b));
}

export const hasPerfectFifth = (c: Chord): boolean => c.type.intervals.some((i) => i.semitones === 7);

export interface NextChord { chord: Chord; common: number; inScale: boolean }

/** Wie üblich ein Grundtonschritt klingt (Halbtöne aufwärts): Quarte und Quinte zuerst, Tritonus zuletzt. */
export const MOTION = [5, 3, 2, 3, 3, 0, 6, 1, 3, 3, 2, 4];

/**
 * Folgeakkorde: erst Akkorde der Skala, dann nach Zahl gemeinsamer Töne.
 * Bei Gleichstand zählen die typischen Akkordarten des Stils und der Schritt des Grundtons.
 */
export function nextChords(from: Chord, scale: Scale, styleTypes: string[] = [], count = 24): NextChord[] {
  const source = new Set(from.pcs);
  return ALL_CHORDS.map((chord) => ({
    chord,
    common: chord.pcs.filter((pc) => source.has(pc)).length,
    inScale: inScale(chord, scale),
  }))
    // Enthält ein Akkord den anderen ganz (Em und Em7), ist das kein Wechsel, nur eine Erweiterung
    .filter((n) => n.common < Math.min(source.size, n.chord.pcs.length))
    .sort((a, b) => Number(b.inScale) - Number(a.inScale) || b.common - a.common
      || Number(styleTypes.includes(b.chord.type.id)) - Number(styleTypes.includes(a.chord.type.id))
      || MOTION[mod12(a.chord.root - from.root)] - MOTION[mod12(b.chord.root - from.root)]
      || typeRank(a.chord) - typeRank(b.chord))
    .slice(0, count);
}
