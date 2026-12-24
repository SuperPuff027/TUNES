import { mod12 } from './notes';
import { hasPerfectFifth, type Chord } from './chords';

/** Bund pro Saite (tief nach hoch), -1 = gedämpft. */
export interface Voicing { frets: number[]; position: number; fingers: number; barre: { fret: number; from: number; to: number } | null }

export const MAX_SPAN = 4;
export const MAX_FINGERS = 4;
export const MIN_STRINGS = 3;

/** Zählt Finger; ein Barré am tiefsten gegriffenen Bund zählt als einer. */
export function fingering(frets: number[]): Pick<Voicing, 'fingers' | 'barre'> {
  const fretted = frets.filter((f) => f > 0);
  if (!fretted.length) return { fingers: 0, barre: null };
  const low = Math.min(...fretted);
  const from = frets.indexOf(low);
  const to = frets.lastIndexOf(low);
  const count = fretted.filter((f) => f === low).length;
  const plain = fretted.length;
  // Unter dem Barré darf keine Saite leer klingen oder gedämpft sein.
  const possible = count > 1 && frets.slice(from, to + 1).every((f) => f >= low);
  if (possible && plain > 3) return { fingers: plain - count + 1, barre: { fret: low, from, to } };
  return { fingers: plain, barre: null };
}

function rate(v: Voicing, chord: Chord, tuning: number[]): number {
  const sounding = v.frets.map((f, s) => ({ f, s })).filter((x) => x.f >= 0);
  const first = sounding[0].s;
  const last = sounding[sounding.length - 1].s;
  const innerMutes = last - first + 1 - sounding.length;
  const bass = Math.min(...sounding.map((x) => tuning[x.s] + x.f));
  const pcs = new Set(sounding.map((x) => mod12(tuning[x.s] + x.f)));
  let score = sounding.length * 2 - innerMutes * 6 - v.fingers;
  if (mod12(bass) === chord.root) score += 8;
  if (pcs.size === chord.pcs.length) score += 3;
  if (v.position > 2) score -= sounding.filter((x) => x.f === 0).length * 2;
  return score;
}

const cache = new Map<string, Voicing[]>();

/** Alle Griffe nach den Griffregeln, sortiert nach Lage und darin nach Spielbarkeit. */
export function voicings(chord: Chord, tuning: number[], frets: number): Voicing[] {
  const key = `${chord.root}:${chord.type.id}:${tuning.join()}:${frets}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const required = chord.pcs.filter((pc) => !(chord.pcs.length === 4 && hasPerfectFifth(chord) && pc === mod12(chord.root + 7)));
  const bit = (pc: number): number => { const i = required.indexOf(pc); return i < 0 ? 0 : 1 << i; };
  const all = (1 << required.length) - 1;
  const found: { v: Voicing; score: number }[] = [];

  for (let low = 0; low <= frets; low++) {
    // low = tiefster gegriffener Bund; 0 steht für reine Leersaiten-Griffe
    const options = tuning.map((open) => {
      const list = [-1];
      if (chord.pcs.includes(mod12(open))) list.push(0);
      if (low > 0) for (let f = low; f < Math.min(low + MAX_SPAN, frets + 1); f++) if (chord.pcs.includes(mod12(open + f))) list.push(f);
      return list;
    });
    const current = new Array<number>(tuning.length).fill(-1);
    const walk = (s: number, mask: number, sounding: number, hasLow: boolean): void => {
      if (sounding + tuning.length - s < MIN_STRINGS) return;
      if (s === tuning.length) {
        if (mask !== all || !hasLow) return;
        const f = fingering(current);
        if (f.fingers > MAX_FINGERS) return;
        const v: Voicing = { frets: [...current], position: low, ...f };
        found.push({ v, score: rate(v, chord, tuning) });
        return;
      }
      for (const f of options[s]) {
        current[s] = f;
        walk(s + 1, f < 0 ? mask : mask | bit(mod12(tuning[s] + f)), sounding + (f < 0 ? 0 : 1), hasLow || f === low);
      }
      current[s] = -1;
    };
    walk(0, 0, 0, low === 0);
  }
  const result = found.sort((a, b) => a.v.position - b.v.position || b.score - a.score).map((x) => x.v);
  if (cache.size > 40) cache.clear();
  cache.set(key, result);
  return result;
}

/** Griffe nach Lage gruppiert. */
export function voicingsByPosition(chord: Chord, tuning: number[], frets: number): Voicing[][] {
  const groups = new Map<number, Voicing[]>();
  for (const v of voicings(chord, tuning, frets)) {
    const g = groups.get(v.position);
    if (g) g.push(v); else groups.set(v.position, [v]);
  }
  return [...groups.values()];
}
