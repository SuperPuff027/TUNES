import data from '../data/styles.json';
import { mod12, parseIntervals, pcNames, spell, type Interval } from './notes';

export interface ScaleDef { id: string; name: string; /** Wirkung in Alltagsworten */ mood: string; intervals: Interval[] }
export interface StyleDef { id: string; name: string; default: string; more: string[]; /** typische Akkordarten, stehen bei Vorschlägen weiter vorn */ chords: string[] }

export const SCALES: Record<string, ScaleDef> = Object.fromEntries(
  Object.entries(data.scales).map(([id, s]) => [id, { id, name: s.name, mood: s.mood, intervals: parseIntervals(s.intervals) }]),
);
export const STYLES: StyleDef[] = data.styles;
export const styleById = (id: string): StyleDef => STYLES.find((s) => s.id === id) ?? STYLES[0];

export interface Scale { root: number; def: ScaleDef; pcs: Set<number>; tones: string[]; names: string[] }

export const makeScale = (root: number, scaleId: string): Scale => buildScale(root, SCALES[scaleId]);
export function buildScale(root: number, def: ScaleDef): Scale {
  const tones = spell(root, def.intervals);
  return { root, def, tones, names: pcNames(tones), pcs: new Set(def.intervals.map((i) => mod12(root + i.semitones))) };
}

/** Auswahl „Kein Stil“: keine Skala, alle Akkorde passen. */
export const NO_STYLE = 'none';
const FREE: Scale = {
  root: -1, def: { id: NO_STYLE, name: 'Kein Stil', mood: '', intervals: [] }, pcs: new Set(), tones: [],
  names: ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'],
};
export const scaleFor = (style: string, root: number, scaleId: string): Scale => (style === NO_STYLE ? FREE : makeScale(root, scaleId));
/** Ohne Stil gibt es keine skalenfremden Töne. */
export const isForeign = (scale: Scale, pc: number): boolean => scale.pcs.size > 0 && !scale.pcs.has(pc);

export interface RootSuggestion { root: number; coverage: number }

/**
 * Grundtöne, deren Skala die gespielten Töne am besten abdeckt (nach Dauer gewichtet).
 * Bei Gleichstand gewinnt der Ton, der als erster, letzter oder besonders lange erklingt.
 */
export function suggestRoots(notes: { midi: number; dur: number }[], scaleId: string, count = 3): RootSuggestion[] {
  if (!notes.length) return [];
  const weight = new Array<number>(12).fill(0);
  for (const n of notes) weight[mod12(n.midi)] += Math.max(n.dur, 0.1);
  const total = weight.reduce((a, b) => a + b, 0);
  const first = mod12(notes[0].midi);
  const last = mod12(notes[notes.length - 1].midi);
  return Array.from({ length: 12 }, (_, root) => {
    const pcs = SCALES[scaleId].intervals.map((i) => mod12(root + i.semitones));
    const coverage = pcs.reduce((sum, pc) => sum + weight[pc], 0) / total;
    const centre = weight[root] / total + (root === first ? 0.3 : 0) + (root === last ? 0.3 : 0);
    return { root, coverage, centre };
  })
    .sort((a, b) => (Math.abs(b.coverage - a.coverage) > 1e-9 ? b.coverage - a.coverage : b.centre - a.centre))
    .slice(0, count)
    .map(({ root, coverage }) => ({ root, coverage }));
}
