import { mod12 } from './notes';
import type { Position } from './fretboard';

/** Eine Position (Griffbild) der Tonleiter; `from`/`to` ist der Bundbereich. */
export interface ScaleShape { from: number; to: number; notes: (Position & { midi: number })[] }

/**
 * Alle Positionen einer Tonleiter von tief nach hoch gelesen: je Tonleiterton eine, beginnend mit dem
 * Hauptton auf der tiefsten Saite. Ein Ton wechselt auf die nächste Saite, sobald er dort in Reichweite
 * liegt. So entstehen die bekannten Griffbilder, z. B. die fünf der Pentatonik.
 */
export function scaleShapes(root: number, intervals: number[], tuning: number[], frets: number): ScaleShape[] {
  const steps = [...new Set(intervals.map((i) => mod12(i)))].sort((a, b) => a - b);
  const has = new Set(steps.map((x) => mod12(root + x)));
  // Drop-Stimmungen: Griffbild wie bei normaler tiefer Saite bilden und diese danach neu füllen
  const base = [...tuning];
  const dropped = tuning[1] - tuning[0] > 5;
  if (dropped) base[0] = tuning[1] - 5;

  const all = steps.map((step) => {
    const notes = walk(base, has, mod12(root + step - base[0]));
    const from = Math.min(...notes.map((n) => n.fret));
    const to = Math.max(...notes.map((n) => n.fret));
    if (!dropped) return { from, to, notes: notes.filter((n) => n.fret <= frets) };
    const rest = notes.filter((n) => n.string > 0);
    const next = Math.min(...rest.map((n) => n.midi));
    const low = [];
    for (let fret = from; tuning[0] + fret < next; fret++) if (has.has(mod12(tuning[0] + fret))) low.push({ string: 0, fret, midi: tuning[0] + fret });
    return { from, to: Math.max(to, ...low.map((n) => n.fret)), notes: [...low, ...rest].filter((n) => n.fret <= frets) };
  });
  // Bei Halbtonschritten steckt manches Bild vollständig in seinem Nachbarn und wäre doppelt
  const spots = all.map((s) => new Set(s.notes.map((n) => n.string * 100 + n.fret)));
  return all.filter((_, i) => !spots.some((other, j) => (other.size > spots[i].size || (other.size === spots[i].size && j < i)) && [...spots[i]].every((x) => other.has(x))));
}

function walk(tuning: number[], has: Set<number>, start: number): (Position & { midi: number })[] {
  const out: (Position & { midi: number })[] = [];
  let midi = tuning[0] + start;
  const reach = Math.max(0, start - 1); // am Sattel mit leeren Saiten
  tuning.forEach((open, string) => {
    const next = tuning[string + 1] ?? open + 5;
    // Bei sehr dichten Tonleitern reicht die Hand sonst nicht bis zur nächsten Saite
    for (; midi - next < reach || midi - open < reach; midi++) {
      if (has.has(mod12(midi))) out.push({ string, fret: midi - open, midi });
    }
  });
  return out;
}
