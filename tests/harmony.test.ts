import { describe, expect, it } from 'vitest';
import { recognizeChord } from '../src/music/chords';
import { fittingChords, impliedRoot, intervalName, pickVaried } from '../src/music/harmony';
import { NO_STYLE, scaleFor } from '../src/music/scales';

const free = scaleFor(NO_STYLE, 0, '');
const phr = scaleFor('metal', 4, 'phrygian');
const key = (f: { chord: { root: number; type: { id: string } } }) => `${f.chord.root}:${f.chord.type.id}`;

describe('passende Akkorde zu Klängen ohne Namen', () => {
  const shape = [55, 59, 59]; // G (D-Saite), B (G-Saite), B leer
  it('G B B: B5 steht weit vorn, B bleibt liegen, G rückt zum F♯', () => {
    expect(recognizeChord(shape)).toEqual([]);
    expect(intervalName(shape)).toBe('Große Terz');
    expect(impliedRoot(shape)).toBe(7);
    const list = pickVaried(fittingChords(shape, free), 12);
    expect(list.slice(0, 3).map(key)).toContain('11:5');
    expect(list.find((f) => key(f) === '11:5')).toMatchObject({ stay: [11], moves: [{ from: 7, to: 6 }] });
  });
  it('B5 erscheint auch, wenn F♯ nicht in der Skala liegt', () => {
    const outside = fittingChords(shape, phr, ['5']).filter((f) => !f.inScale);
    expect(pickVaried(outside, 8).map(key)).toContain('11:5');
  });
  it('ein Tritonus löst sich auf: B F führt zu C und F♯', () => {
    const list = fittingChords([47, 53], free);
    const get = (k: string) => list.find((f) => key(f) === k)!;
    expect(get('0:maj').resolves).toBe(true);
    expect(get('6:maj').resolves).toBe(true);
    expect(get('4:min').resolves).toBe(false);
  });
  it('jeder Klang aus zwei bis vier Tönen bekommt Vorschläge, nie nur eine Erweiterung', () => {
    for (let mask = 1; mask < 4096; mask++) {
      const midis = Array.from({ length: 12 }, (_, i) => i).filter((i) => mask & (1 << i)).map((i) => 48 + i);
      if (midis.length < 2 || midis.length > 4) continue;
      const list = pickVaried(fittingChords(midis, free), 12);
      expect(list.length).toBe(12);
      for (const f of list) expect(f.stay.length).toBeLessThan(Math.min(midis.length, f.chord.pcs.length));
    }
  });
});
