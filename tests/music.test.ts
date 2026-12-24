import { describe, expect, it } from 'vitest';
import { ALL_CHORDS, CHORD_TYPES, chordsContaining, chordTones, chordsWithTone, nextChords, recognizeChord, type Chord, hasPerfectFifth } from '../src/music/chords';
import { choosePosition, fretDistance, positionsOfMidi, positionsOfPc, togglePosition } from '../src/music/fretboard';
import { TUNINGS, freqToMidi, localName, mod12, nameToPc } from '../src/music/notes';
import { SCALES, STYLES, isForeign, makeScale, scaleFor, suggestRoots } from '../src/music/scales';
import { quantize } from '../src/music/take';
import { voicings, voicingsByPosition } from '../src/music/voicings';

const STD = TUNINGS[0].midi;
const E = 4, G = 7;
const names = (cs: Chord[], s = makeScale(E, 'phrygian')) => cs.map((c) => s.names[c.root] + c.type.suffix);

describe('Griffbrett', () => {
  it('G hat bei 22 Bünden genau 12 Positionen', () => {
    const p = positionsOfPc(G, STD, 22).map((x) => `${x.string}:${x.fret}`);
    expect(p).toEqual(['0:3', '0:15', '1:10', '1:22', '2:5', '2:17', '3:0', '3:12', '4:8', '4:20', '5:3', '5:15']);
  });
  it('G3 liegt an den vier genannten Stellen', () => {
    expect(positionsOfMidi(55, STD, 22)).toEqual([{ string: 0, fret: 15 }, { string: 1, fret: 10 }, { string: 2, fret: 5 }, { string: 3, fret: 0 }]);
  });
  it('wählt die Position nahe am vorherigen Ton', () => {
    expect(choosePosition(55, STD, 22, { string: 1, fret: 12 })).toEqual({ string: 1, fret: 10 });
    expect(choosePosition(55, STD, 22, null)).toEqual({ string: 3, fret: 0 });
    expect(choosePosition(30, STD, 22, null)).toBeNull();
  });
  it('Bund 12 halbiert die Mensur', () => expect(fretDistance(12)).toBeCloseTo(0.5));
  it('440 Hz ist MIDI 69', () => expect(freqToMidi(440)).toBe(69));
});

describe('Skalen', () => {
  it.each([
    ['aeolian', 'E F♯ G A B C D'], ['phrygian', 'E F G A B C D'], ['phrygianDominant', 'E F G♯ A B C D'],
    ['dorian', 'E F♯ G A B C♯ D'], ['blues', 'E G A B♭ B D'],
  ])('%s in E wie im Brief', (id, tones) => expect(makeScale(E, id).tones.join(' ')).toBe(tones));
  it('jeder Stil verweist auf vorhandene Skalen', () => {
    for (const s of STYLES) for (const id of [s.default, ...s.more]) expect(SCALES[id]).toBeDefined();
  });
  it('Notennamen treffen in jeder Tonart die richtige Tonklasse', () => {
    for (const id of Object.keys(SCALES)) for (let r = 0; r < 12; r++) {
      makeScale(r, id).names.forEach((n, pc) => expect(nameToPc(n)).toBe(pc));
    }
  });
  it('deutsche Namen', () => expect(['B', 'B♭', 'F♯'].map((n) => localName(n, 'de'))).toEqual(['H', 'B', 'F♯']));
  it('schlägt den passenden Grundton vor', () => {
    const notes = [40, 41, 43, 45, 47, 48, 50, 40].map((midi) => ({ midi, dur: 0.3 }));
    expect(suggestRoots(notes, 'phrygian')[0]).toEqual({ root: E, coverage: 1 });
  });
});

describe('Akkorde', () => {
  const phr = makeScale(E, 'phrygian');
  it('G in E Phrygisch, nur im Stil', () => {
    const list = names(chordsWithTone(G, phr, true));
    for (const n of ['G', 'C', 'Em', 'Em7', 'Am7', 'Cmaj7']) expect(list).toContain(n);
    expect(list).not.toContain('Gdim');
    expect(names(chordsWithTone(G, phr, false))).toContain('Gdim');
  });
  it('E–G–B ist Em in jeder Reihenfolge', () => {
    for (const m of [[40, 43, 47], [47, 40, 43], [43, 47, 52]]) expect(names(recognizeChord(m).map((x) => x.chord))).toContain('Em');
  });
  it('C–E–G–A ist C6 und Am7, der tiefste Ton entscheidet die Reihenfolge', () => {
    expect(names(recognizeChord([48, 52, 55, 57]).map((x) => x.chord))).toEqual(['C6', 'Am7']);
    expect(names(recognizeChord([45, 48, 52, 55]).map((x) => x.chord))).toEqual(['Am7', 'C6']);
  });
  it('Folgeakkorde: erst Skala, dann gemeinsame Töne', () => {
    const next = nextChords(recognizeChord([40, 43, 47])[0].chord, phr, [], 200);
    const lastIn = next.map((n) => n.inScale).lastIndexOf(true);
    expect(next.slice(0, lastIn + 1).every((n) => n.inScale)).toBe(true);
    const common = next.filter((n) => n.inScale).map((n) => n.common);
    expect(common).toEqual([...common].sort((a, b) => b - a));
    expect(names(next.map((n) => n.chord))).not.toContain('Em');
  });
  it('ohne Stil: alle Akkorde mit dem Ton, nichts gilt als skalenfremd', () => {
    const free = scaleFor('none', E, 'phrygian');
    const list = chordsWithTone(G, free, true);
    expect(list).toHaveLength(ALL_CHORDS.filter((c) => c.pcs.includes(G)).length);
    expect(names(list, free)).toEqual(expect.arrayContaining(['G', 'Gdim', 'E♭', 'Cm']));
    expect(free.names.every((n, pc) => nameToPc(n) === pc && !isForeign(free, pc))).toBe(true);
    expect(nextChords(list[0], free).every((n) => n.inScale)).toBe(true);
  });
  it('Folgeakkorde: bei Gleichstand zählen Stil und Grundtonschritt', () => {
    const em = recognizeChord([40, 43, 47])[0].chord;
    const at = (types: string[]) => nextChords(em, phr, types, 200).filter((n) => n.inScale && n.common === 2).map((n) => n.chord.type.id);
    const power = at(['5']);
    expect(power.lastIndexOf('5')).toBe(power.filter((t) => t === '5').length - 1);
    const all = names(nextChords(em, phr, [], 200).map((n) => n.chord));
    for (const n of ['Em7', 'Cmaj7', 'E5']) expect(all).not.toContain(n);
    expect(all.slice(0, 8)).toEqual(expect.arrayContaining(['C', 'G', 'Am7']));
    for (const s of STYLES) for (const id of s.chords) expect(CHORD_TYPES.map((t) => t.id)).toContain(id);
  });
  it('findet Akkorde zu unvollständigen Eingaben', () => {
    expect(names(chordsContaining([40, 43], phr, true))).toEqual(expect.arrayContaining(['Em', 'C', 'Em7', 'Am7']));
    expect(names(chordsContaining([40, 43], phr, true))).not.toContain('G');
  });
  it('Akkordtöne richtig geschrieben', () => {
    expect(chordTones(recognizeChord([40, 44, 47])[0].chord, phr)).toEqual(['E', 'G♯', 'B']);
  });
});

describe('Griffe', () => {
  it.each(TUNINGS)('alle Akkorde in $name: mehrere Lagen, alle Regeln erfüllt', ({ midi: tuning }) => {
    for (const c of ALL_CHORDS) {
      const label = `${c.root} ${c.type.id}`;
      const list = voicings(c, tuning, 22);
      expect(new Set(list.map((v) => v.position)).size, label).toBeGreaterThan(2);
      const seen = new Set(list.map((v) => v.frets.join()));
      if (seen.size !== list.length) throw new Error(`${label}: doppelte Griffe`);
      for (const v of list) {
        const fretted = v.frets.filter((f) => f > 0);
        const pcs = new Set(v.frets.flatMap((f, s) => (f < 0 ? [] : [mod12(tuning[s] + f)])));
        const missing = c.pcs.filter((pc) => !pcs.has(pc));
        const ok =
          v.frets.filter((f) => f >= 0).length >= 3 && v.fingers <= 4 &&
          (!fretted.length || Math.max(...fretted) - Math.min(...fretted) <= 3) &&
          [...pcs].every((pc) => c.pcs.includes(pc)) &&
          (!missing.length || (c.pcs.length === 4 && hasPerfectFifth(c) && missing.length === 1 && missing[0] === mod12(c.root + 7)));
        if (!ok) throw new Error(`${label}: ${v.frets}`);
      }
    }
  });
  it('kennt die üblichen Griffe und stellt sie nach vorn', () => {
    const find = (root: number, id: string) => voicingsByPosition(ALL_CHORDS.find((c) => c.root === root && c.type.id === id)!, STD, 22);
    const all = (root: number, id: string) => find(root, id).map((g) => g[0].frets.join());
    expect(all(4, 'min')).toContain('0,2,2,0,0,0');
    expect(all(7, 'maj')).toContain('3,5,5,4,3,3');
    expect(all(0, 'maj')).toContain('-1,3,2,0,1,0');
    expect(find(5, 'maj')[0][0].barre).toEqual({ fret: 1, from: 0, to: 5 });
  });
});

describe('Akkord antippen', () => {
  const tap = (frets: number[], tuning: number[]) => frets.reduce<{ string: number; fret: number; midi: number }[]>(
    (list, fret, string) => (fret < 0 ? list : togglePosition(list, { string, fret, midi: tuning[string] + fret })), []);
  it('G-Saite Bund 4 und leere B-Saite bleiben beide erhalten', () => {
    const both = tap([-1, -1, -1, 4, 0, -1], STD);
    expect(both.map((n) => n.midi)).toEqual([59, 59]);
    expect(togglePosition(both, both[0])).toEqual([both[1]]);
  });
  it.each(TUNINGS)('jeder Griff in $name lässt sich vollständig antippen und wird erkannt', ({ midi: tuning }) => {
    let unison = 0;
    for (const c of ALL_CHORDS) for (const v of voicings(c, tuning, 22)) {
      const notes = tap(v.frets, tuning);
      const midis = notes.map((n) => n.midi);
      if (new Set(midis).size < midis.length) unison++;
      if (notes.length !== v.frets.filter((f) => f >= 0).length) throw new Error(`Ton fehlt: ${v.frets}`);
      const full = c.pcs.every((pc) => midis.some((m) => mod12(m) === pc));
      if (full && !recognizeChord(midis).some((m) => m.chord.root === c.root && m.chord.type === c.type)) throw new Error(`nicht erkannt: ${v.frets}`);
    }
    expect(unison).toBeGreaterThan(100);
  }, 30000);
});

describe('Einrasten', () => {
  const n = (start: number, dur = 0.2) => ({ midi: 60, string: 1, fret: 1, start, dur });
  it('rastet auf Achtel ein und lässt das Original unverändert', () => {
    const src = [n(0.03), n(0.27), n(0.49)];
    expect(quantize(src, 120, '8', 0).map((x) => x.start)).toEqual([0, 0.25, 0.5]);
    expect(src[0].start).toBe(0.03);
  });
  it('Triolen, und keine zwei Noten auf demselben Platz', () => {
    expect(quantize([n(0.17)], 120, '8t', 0)[0].start).toBeCloseTo(1 / 6);
    const q = quantize([n(0.0), n(0.05)], 120, '8', 0);
    expect(q[1].start).toBeGreaterThan(q[0].start);
  });
});
