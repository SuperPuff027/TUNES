import { describe, expect, it } from 'vitest';
import { GENRES } from '../src/data/genres';
import { LEARN_GROUPS } from '../src/data/learnScales';
import { TUNINGS, mod12, parseIntervals } from '../src/music/notes';
import { scaleShapes } from '../src/music/shapes';

const all = LEARN_GROUPS.flatMap((g) => g.scales);
const STD = TUNINGS[0].midi;
const text = (root: number, id: string, tuning = STD) => scaleShapes(root, parseIntervals(all.find((x) => x.id === id)!.intervals).map((i) => i.semitones), tuning, 22)
  .map((s) => [0, 1, 2, 3, 4, 5].map((n) => s.notes.filter((x) => x.string === n).map((x) => x.fret).join('-')).join(' '));

describe('Tonleitern für Learn', () => {
  it('sind eindeutig, beginnen auf der 1 und steigen auf', () => {
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length);
    const seen = new Map<string, string>();
    for (const x of all) {
      const semis = parseIntervals(x.intervals).map((i) => i.semitones);
      expect(semis[0], x.id).toBe(0);
      expect(semis.map((v, i) => !i || v > semis[i - 1]).every(Boolean), x.id).toBe(true);
      expect(x.mood.length, x.id).toBeGreaterThan(3);
      const key = semis.join();
      expect(seen.get(key), x.id + ' doppelt').toBeUndefined();
      seen.set(key, x.id);
    }
  });
  it('kennt jede Tonleiter der Musikrichtungen', () => {
    const ids = new Set(all.map((x) => x.id));
    expect(new Set(GENRES.map((g) => g.id)).size).toBe(GENRES.length);
    for (const g of GENRES) {
      expect(g.scales.filter((x) => !ids.has(x)), g.name).toEqual([]);
      expect(new Set(g.scales).size, g.name).toBe(g.scales.length);
      expect(g.tip, g.name).toBeTruthy();
    }
    expect(GENRES.map((g) => g.name)).toEqual(expect.arrayContaining(['Doom Metal', 'Düster und okkult (satanisch)', 'Psychedelic Rock']));
  });
  it('zeigt die fünf bekannten Bilder der A-Moll-Pentatonik', () => {
    expect(text(9, 'minorPentatonic')).toEqual([
      '5-8 5-7 5-7 5-7 5-8 5-8', '8-10 7-10 7-10 7-9 8-10 8-10', '10-12 10-12 10-12 9-12 10-13 10-12',
      '0-3 0-3 0-2 0-2 1-3 0-3', '3-5 3-5 2-5 2-5 3-5 3-5',
    ]);
  });
  it('nutzt am Sattel die leeren Saiten', () => {
    expect(text(4, 'minor')[0]).toBe('0-2-3 0-2-3 0-2-4 0-2 0-1-3 0-2-3');
  });
  it('deckt jede Tonleiter in jeder Stimmung und jedem Hauptton ab', () => {
    for (const x of all) for (const t of TUNINGS) for (let root = 0; root < 12; root++) {
      const semis = parseIntervals(x.intervals).map((i) => i.semitones);
      const has = new Set(semis.map((v) => mod12(root + v)));
      const shapes = scaleShapes(root, semis, t.midi, 22);
      const id = [x.id, t.id, root].join(' ');
      expect(shapes.length, id).toBeLessThanOrEqual(semis.length);
      expect(shapes.length, id).toBeGreaterThanOrEqual(3);
      expect(new Set(shapes.map((s) => s.notes.map((n) => n.string * 100 + n.fret).join())).size, id).toBe(shapes.length);
      for (const s of shapes) {
        expect(s.to - s.from, id).toBeLessThanOrEqual(7);
        // Bei sehr großen Lücken (Istrisch) bleibt eine Saite leer
        expect(new Set(s.notes.map((n) => n.string)).size, id).toBeGreaterThanOrEqual(x.id === 'istrian' ? 5 : 6);
        for (const n of s.notes) {
          if (n.fret < 0 || n.fret > 22 || n.midi !== t.midi[n.string] + n.fret || !has.has(mod12(n.midi))) throw new Error(id);
        }
        expect(new Set(s.notes.map((n) => mod12(n.midi))).size, id).toBe(has.size);
        // lückenlos: zwischen tiefstem und höchstem Ton fehlt kein Tonleiterton
        const midis = new Set(s.notes.map((n) => n.midi));
        for (let m = Math.min(...midis); m <= Math.max(...midis); m++) if (has.has(mod12(m)) && !midis.has(m)) throw new Error('Lücke ' + id + ' ' + m);
      }
    }
  });
});
