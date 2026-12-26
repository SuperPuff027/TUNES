import { describe, expect, it } from 'vitest';
import { exporter, importer } from '@coderline/alphatab/core';
import { beatAt, newTab, parseSongsterr, parseTextTab, reflow, secondsAt, tabEvents, toggleNote } from '../src/music/tab';
import { readScore } from '../src/tabs-import';

const STD = [40, 45, 50, 55, 59, 64];
describe('Tabs', () => {
  it('rechnet Tempowechsel', () => {
    const tempo = [{ at: 0, bpm: 60 }, { at: 4, bpm: 120 }];
    expect([0, 2, 4, 6].map((x) => secondsAt(tempo, x))).toEqual([0, 2, 4, 5]);
  });
  it('schreibt eigene Tabs', () => {
    const tab = newTab('x', STD, 120);
    const b = tab.tracks[0].beats;
    toggleNote(b[0], { string: 1, fret: 3 });
    toggleNote(b[0], { string: 1, fret: 5 });
    toggleNote(b[0], { string: 0, fret: 0 });
    expect(b[0].notes).toEqual([{ string: 0, fret: 0 }, { string: 1, fret: 5 }]);
    toggleNote(b[0], { string: 1, fret: 5 });
    b.push({ at: 0, dur: 4, notes: [{ string: 5, fret: 1 }] });
    reflow(tab);
    expect(b.map((x) => x.at)).toEqual([0, 1]);
    expect(tab.bars).toEqual([0, 4]);
    expect(beatAt(b, 0.9)).toBe(0);
    expect(tabEvents(tab, tab.tracks[0], 0).map((e) => [e.midi, e.start, e.dur])).toEqual([[40, 0, 0.5], [65, 0.5, 2]]);
  });
  it('liest Text-Tabs', () => {
    const tab = parseTextTab(['Intro', 'e|-0---3---|-----|', 'B|---------|-1---|', 'G|---------|-0---|', 'D|---------|-2---|', 'A|-----10--|-3---|', 'D|-0-------|-----|'].join('\n'), 'x', 100);
    expect(tab.tracks[0].tuning).toEqual([38, 45, 50, 55, 59, 64]);
    expect(tab.bars).toEqual([0, 4]);
    expect(tab.tracks[0].beats.map((b) => [b.at, b.notes.map((n) => n.string + ':' + n.fret).join(' ')])).toEqual([[0, '0:0 5:0'], [2, '1:10 5:3'], [4, '1:3 2:2 3:0 4:1']]);
    expect(() => parseTextTab('Hallo Welt', 'x', 100)).toThrow(/kein Tab/);
  });
  it('liest zwei Blöcke ohne Leerzeile', () => {
    const block = ['e|-0--|', 'B|----|', 'G|----|', 'D|----|', 'A|----|', 'E|----|'];
    expect(parseTextTab([...block, ...block].join('\n'), 'x', 100).bars).toEqual([0, 4]);
  });
  it('erkennt Songsterr-Links', () => {
    expect(parseSongsterr('https://www.songsterr.com/a/wsa/beispiel-band-mein-lied-tab-s123t2')).toEqual({ url: 'https://www.songsterr.com/a/wsa/beispiel-band-mein-lied-tab-s123t2', name: 'Beispiel Band Mein Lied' });
    expect(parseSongsterr('https://example.com/a/wsa/x-tab-s1')).toBeNull();
    expect(parseSongsterr('javascript:alert(1)')).toBeNull();
  });
  it('liest eine Guitar-Pro-Datei samt Wiederholung, Bindung und Bass', () => {
    const tex = '\\title "Probe" \\artist "Test" \\tempo 120\n\\track "Gitarre" \\staff {tabs} \\tuning (E4 B3 G3 D3 A2 E2)\n\\ro 3.6.4 0.5.4 (1.2 0.1).4 r.4 | \\rc 2 5.6.2 -.6.2 | 7.6.1 \n\\track "Bass" \\staff {tabs} \\tuning (G2 D2 A1 E1)\n\\ro 3.4.1 | \\rc 2 5.4.1 | 7.4.1';
    const score = importer.ScoreLoader.loadAlphaTex(tex);
    const tab = readScore(new exporter.Gp7Exporter().export(score), 'x.gp');
    expect(tab.name).toBe('Test – Probe');
    expect(tab.tracks.map((t) => [t.name, t.tuning])).toEqual([['Gitarre', STD], ['Bass', [28, 33, 38, 43]]]);
    expect(tab.bars).toEqual([0, 4, 8, 12, 16]);
    expect(tab.tempo).toEqual([{ at: 0, bpm: 120 }]);
    const [g, bass] = tab.tracks;
    expect(g.beats.slice(0, 4).map((b) => [b.at, b.notes.map((n) => n.string + ':' + n.fret).join(' ')])).toEqual([[0, '0:3'], [1, '1:0'], [2, '4:1 5:0'], [3, '']]);
    expect(g.beats[g.beats.length - 1]).toMatchObject({ at: 16, notes: [{ string: 0, fret: 7 }] });
    const held = tabEvents(tab, g, 0).filter((e) => e.midi === 45 && e.start === 2);
    expect(held.map((e) => e.dur)).toEqual([2]);
    expect(bass.beats.map((b) => b.notes[0].fret)).toEqual([3, 5, 3, 5, 7]);
    expect(() => readScore(new Uint8Array([1, 2, 3]), 'x.gp')).toThrow(/nicht lesen/);
  });
});
