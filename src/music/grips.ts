import type { Chord } from './chords';
import { mod12 } from './notes';
import { fingering, type Voicing } from './voicings';

export interface Grip extends Voicing { name: string }

const parse = (shape: string): number[] => [...shape].map((c) => (c === 'x' ? -1 : Number(c)));

/** Die offenen Griffe, die jedes Anfängerbuch zeigt. Zu welchem Akkord sie gehören, ergibt sich aus der Stimmung. */
const OPEN: Record<string, string[]> = {
  maj: ['x32010', 'xx0232', '022100', '320003', 'x02220'],
  min: ['x02210', '022000', 'xx0231'],
  5: ['022xxx', 'x022xx', 'xx023x', '000xxx'],
  7: ['x21202', '020100', 'x02020', 'xx0212', '320001', 'x32310'],
  maj7: ['x32000', 'x02120', 'xx0222', '021100', '320002', 'xx3210'],
  m7: ['x02010', '020000', 'xx0211'],
  sus2: ['xx0230', 'x02200'],
  sus4: ['xx0233', 'x02230', '022200'],
  6: ['x02222', '022120', 'xx0202'],
  m6: ['x02212', '022020', 'xx0201'],
};
/** Verschiebbare Griffe; Bund 0 steht für den Zeigefinger. */
const MOVABLE: Record<string, string[]> = {
  maj: ['022100', 'x02220'],
  min: ['022000', 'x02210'],
  5: ['000xxx', '022xxx', 'x022xx'],
  7: ['020100', 'x02020'],
  maj7: ['x02120'],
  m7: ['020000', 'x02010'],
  sus2: ['x02200'],
  sus4: ['022200', 'x02230'],
};

/** Klingt der Griff in dieser Stimmung genau nach dem Akkord, mit dem Grundton unten? */
function fits(frets: number[], chord: Chord, tuning: number[]): boolean {
  const pcs = frets.flatMap((f, s) => (f < 0 ? [] : [mod12(tuning[s] + f)]));
  const needed = chord.pcs.filter((pc) => chord.pcs.length < 4 || pc !== mod12(chord.root + 7));
  return pcs[0] === chord.root && pcs.every((pc) => chord.pcs.includes(pc)) && needed.every((pc) => pcs.includes(pc));
}

function grip(name: string, frets: number[]): Grip {
  const fretted = frets.filter((f) => f > 0);
  return { name, frets, position: fretted.length ? Math.min(...fretted) : 0, ...fingering(frets) };
}

/** Einfache Griffe zuerst: offene, dann Barré- oder Powerchord-Griffe von tief nach hoch. */
export function simpleGrips(chord: Chord, tuning: number[], frets: number): Grip[] {
  const open = (OPEN[chord.type.id] ?? []).map(parse).filter((f) => fits(f, chord, tuning)).map((f) => grip('Offen', f));
  const moved = (MOVABLE[chord.type.id] ?? []).map(parse).flatMap((shape) => {
    for (let at = 1; at <= Math.min(12, frets - 3); at++) {
      const f = shape.map((x) => (x < 0 ? x : x + at));
      if (fits(f, chord, tuning)) return [grip(`${chord.type.id === '5' ? 'Bund' : 'Barré Bund'} ${at}`, f)];
    }
    return [];
  });
  return [...open, ...moved.sort((a, b) => a.position - b.position)];
}

/** Stellt die einfachen Griffe in ihrer Lage nach vorn und ergänzt fehlende. */
export function withSimpleGrips(groups: Voicing[][], grips: Grip[]): Voicing[][] {
  const out = groups.map((g) => [...g]);
  for (const g of [...grips].reverse()) {
    let group = out.find((x) => x[0].position === g.position);
    if (!group) out.push(group = []);
    const i = group.findIndex((v) => v.frets.join() === g.frets.join());
    if (i >= 0) group.splice(i, 1);
    group.unshift(g);
  }
  return out.sort((a, b) => a[0].position - b[0].position);
}
