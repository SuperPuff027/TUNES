import { ALL_CHORDS, CHORD_TYPES, MOTION, inScale, type Chord } from './chords';
import { mod12 } from './notes';
import type { Scale } from './scales';

const INTERVALS = ['Prime', 'Kleine Sekunde', 'Große Sekunde', 'Kleine Terz', 'Große Terz', 'Quarte', 'Tritonus', 'Quinte', 'Kleine Sexte', 'Große Sexte', 'Kleine Septime', 'Große Septime'];

const classes = (midis: number[]): number[] => [...new Set(midis.map(mod12))];

/** Name des Zweiklangs vom tiefsten Ton aus, sonst null. */
export function intervalName(midis: number[]): string | null {
  const pcs = classes(midis);
  if (pcs.length !== 2) return null;
  const bass = mod12(Math.min(...midis));
  return INTERVALS[mod12(pcs.find((pc) => pc !== bass)! - bass)];
}

/** Wie stark ein Ton im Abstand x den Grundton stützt: Quinte und Terz mehr als Septime und None. */
const SUPPORT: Record<number, number> = { 0: 10, 7: 5, 4: 3, 3: 2, 10: 2, 2: 1 };

/** Der Ton, den das Ohr am ehesten als Grundton hört. */
export function impliedRoot(midis: number[]): number {
  const pcs = classes(midis);
  const bass = mod12(Math.min(...midis));
  const weight = (r: number): number => pcs.reduce((sum, pc) => sum + (SUPPORT[mod12(pc - r)] ?? 0), r === bass ? 2 : 0);
  return pcs.reduce((best, r) => (weight(r) > weight(best) ? r : best), bass);
}

/** Alle Dur- und harmonischen Molltonarten; Kirchentonarten haben denselben Tonvorrat wie Dur. */
const KEYS: Set<number>[] = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 11]]
  .flatMap((steps) => Array.from({ length: 12 }, (_, r) => new Set(steps.map((x) => mod12(r + x)))));

/** Kürzester Weg in Halbtönen, mit Vorzeichen. */
const step = (from: number, to: number): number => mod12(to - from + 5) - 5;
const nearest = (from: number, to: number[]): number => to.reduce((best, pc) => (Math.abs(step(from, pc)) < Math.abs(step(from, best)) ? pc : best));

export interface FittingChord {
  chord: Chord;
  inScale: boolean;
  /** Töne, die liegen bleiben. */
  stay: number[];
  /** Töne, die um höchstens einen Ganzton weiterrücken. */
  moves: { from: number; to: number }[];
  /** Ein Tritonus löst sich in Halbtonschritten auf. */
  resolves: boolean;
  score: number;
}

/**
 * Akkorde, die auf einen beliebigen Klang gut folgen, auch wenn er keinen Namen hat. Bewertet werden
 * liegende Töne, kleine Schritte der übrigen Stimmen, gemeinsame Tonarten, der Schritt des Grundtons,
 * die Auflösung eines Tritonus und eine ähnliche Dichte.
 */
export function fittingChords(midis: number[], scale: Scale, styleTypes: string[] = []): FittingChord[] {
  const from = classes(midis);
  if (from.length < 2) return [];
  const root = impliedRoot(midis);
  const shared = KEYS.map((key) => from.filter((pc) => key.has(pc)).length);
  const keys = KEYS.filter((_, i) => shared[i] === Math.max(...shared));
  const tritones = from.filter((pc) => from.includes(mod12(pc + 6)));

  return ALL_CHORDS.map((chord): FittingChord => {
    const to = chord.pcs;
    const stay = from.filter((pc) => to.includes(pc));
    const moves = from.filter((pc) => !to.includes(pc)).map((pc) => ({ from: pc, to: nearest(pc, to) }));
    const size = (m: { from: number; to: number }): number => Math.abs(step(m.from, m.to));
    const arriving = to.filter((pc) => !stay.includes(pc) && !moves.some((m) => m.to === pc));
    const way = moves.reduce((sum, m) => sum + size(m), 0) + arriving.reduce((sum, pc) => sum + Math.abs(step(pc, nearest(pc, from))) / 2, 0);
    const resolves = tritones.some((a) => to.includes(mod12(a + 1)) && to.includes(mod12(a + 5)));
    const score = 2 * (stay.length / Math.min(from.length, to.length))
      - way / Math.max(from.length, to.length)
      + 1.5 * (keys.filter((key) => to.every((pc) => key.has(pc))).length / keys.length)
      + (moves.some((m) => size(m) === 1) ? 0.4 : 0)
      + (resolves ? 1 : 0)
      + (styleTypes.includes(chord.type.id) ? 0.5 : 0)
      - 0.2 * MOTION[mod12(chord.root - root)]
      - 0.1 * CHORD_TYPES.indexOf(chord.type)
      - 0.3 * Math.abs(from.length - to.length);
    return { chord, inScale: inScale(chord, scale), stay, moves: moves.filter((m) => size(m) <= 2), resolves, score };
  })
    // Enthält ein Klang den anderen ganz, ist das kein Wechsel
    .filter((f) => f.stay.length < Math.min(from.length, f.chord.pcs.length))
    .sort((a, b) => b.score - a.score);
}

/** Die besten Vorschläge, je Grundton höchstens zwei, damit die Auswahl abwechslungsreich bleibt. */
export function pickVaried(list: FittingChord[], count: number): FittingChord[] {
  const used = new Map<number, number>();
  return list.filter((f) => {
    const n = used.get(f.chord.root) ?? 0;
    used.set(f.chord.root, n + 1);
    return n < 2;
  }).slice(0, count);
}
