import { describe, expect, it } from 'vitest';
import { ALL_CHORDS, CHORD_TYPES, makeChord } from '../src/music/chords';
import { simpleGrips, withSimpleGrips } from '../src/music/grips';
import { MOODS } from '../src/music/moods';
import { TUNINGS, mod12 } from '../src/music/notes';
import { voicingsByPosition } from '../src/music/voicings';

const STD = TUNINGS[0].midi;
const grips = (root: number, type: string, tuning = STD) => simpleGrips(makeChord(root, CHORD_TYPES.find((t) => t.id === type)!), tuning, 22)
  .map((g) => `${g.name}: ${g.frets.map((f) => (f < 0 ? 'x' : f)).join(' ')}`);

describe('einfache Griffe', () => {
  it.each([
    [0, 'maj', 'Offen: x 3 2 0 1 0'], [2, 'maj', 'Offen: x x 0 2 3 2'], [4, 'maj', 'Offen: 0 2 2 1 0 0'], [7, 'maj', 'Offen: 3 2 0 0 0 3'],
    [9, 'maj', 'Offen: x 0 2 2 2 0'], [9, 'min', 'Offen: x 0 2 2 1 0'], [4, 'min', 'Offen: 0 2 2 0 0 0'], [2, 'min', 'Offen: x x 0 2 3 1'],
    [11, '7', 'Offen: x 2 1 2 0 2'], [5, 'maj', 'Barré Bund 1: 1 3 3 2 1 1'], [11, 'min', 'Barré Bund 2: x 2 4 4 3 2'], [6, 'min', 'Barré Bund 2: 2 4 4 2 2 2'],
  ])('%i %s beginnt mit %s', (root, type, first) => expect(grips(root, type)[0]).toBe(first));
  it('jeder Dur-, Moll- und Powerchord hat in jeder Stimmung einen einfachen Griff', () => {
    for (const t of TUNINGS) for (let r = 0; r < 12; r++) for (const type of ['maj', 'min', '5']) expect(grips(r, type, t.midi).length, `${t.name} ${r} ${type}`).toBeGreaterThan(0);
  });
  it('alle einfachen Griffe enthalten nur Akkordtöne und stehen genau einmal in der Griffliste', () => {
    for (const t of TUNINGS) for (const c of ALL_CHORDS) {
      const list = simpleGrips(c, t.midi, 22);
      const all = withSimpleGrips(voicingsByPosition(c, t.midi, 22), list).flat();
      for (const g of list) {
        expect(g.frets.every((f, s) => f < 0 || c.pcs.includes(mod12(t.midi[s] + f)))).toBe(true);
        expect(all.filter((v) => v.frets.join() === g.frets.join())).toEqual([g]);
      }
    }
  }, 20000);
  it('jede Akkordart hat eine Stimmung', () => {
    for (const t of CHORD_TYPES) expect(MOODS[t.id]).toBeTruthy();
  });
});
