import { describe, expect, it } from 'vitest';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { tabFromPdf, type PdfPage } from '../src/music/pdftab';
import type { Tab } from '../src/music/tab';
import { readPages } from '../src/pdf-import';

const files = import.meta.glob<string>('./fixtures/*.pdf', { query: '?inline', import: 'default', eager: true });
const bytes = (name: string): Uint8Array => Uint8Array.from(atob(files[`./fixtures/${name}.pdf`].split(',')[1]), (c) => c.charCodeAt(0));

const load = async (name: string): Promise<Tab> => {
  const doc = await getDocument({ data: bytes(name) }).promise;
  return tabFromPdf(await readPages(doc), `${name}.pdf`);
};
/** Takte mit „Saite:Bund“ je Schlag. */
const bars = (tab: Tab, track = 0): string[] => tab.bars.map((from, i) => tab.tracks[track].beats
  .filter((b) => b.at >= from && b.at < (tab.bars[i + 1] ?? Infinity)).map((b) => b.notes.map((n) => `${n.string}:${n.dead ? 'x' : n.fret}`).join('+')).join(' '));

const EXPECTED = ['0:3 0:5 1:0 1:2 4:1+5:0', '0:3+1:2+2:0+3:0+4:0+5:3 5:14 4:15', '0:7 1:x 3:5 3:7', '5:12 5:10 4:12 4:10 3:12 0:0', '0:1', '0:2 0:2 0:2 0:2', '1:3', '1:5 1:7', '2:10 2:11 2:12 2:13', '0:0'];

describe('Tabs aus PDF', () => {
  it.each(['noten', 'nurtab'])('liest gedruckte Tabs (%s)', async (name) => {
    const tab = await load(name);
    expect(tab.name).toBe('Probe');
    expect(tab.tempo).toEqual([{ at: 0, bpm: 120 }]);
    expect(tab.tracks.map((t) => t.tuning)).toEqual([[40, 45, 50, 55, 59, 64]]);
    expect(bars(tab)).toEqual(EXPECTED);
    expect(tab.bars).toEqual(EXPECTED.map((_, i) => i * 4));
    const { beats } = tab.tracks[0];
    beats.forEach((b, i) => { expect(b.dur).toBeGreaterThan(0); if (i) expect(b.at).toBeCloseTo(beats[i - 1].at + beats[i - 1].dur); });
    // Rhythmus aus den Abständen: Achtel, Viertel, Halbe und Sechzehntel
    expect(tab.bars.slice(0, 4).map((from) => beats.filter((b) => b.at >= from && b.at < from + 4).map((b) => b.dur).join(' ')))
      .toEqual(['0.5 0.5 0.5 0.5 2', '2 1 1', '2 1 0.5 0.5', '0.25 0.25 0.25 0.25 1 2']);
  });
  it('liest Bass', async () => {
    const tab = await load('bass');
    expect(tab.tracks.map((t) => [t.name, t.tuning])).toEqual([['Bass', [28, 33, 38, 43]]]);
    expect(tab.tempo[0].bpm).toBe(90);
    expect(bars(tab)).toEqual(['0:3 0:5 1:3 1:5', '0:7', '3:12 3:10']);
  });
  it('liest Tabs aus Textzeichen', async () => {
    const tab = await load('text');
    expect(tab.name).toBe('Mein Lied');
    expect(tab.tempo[0].bpm).toBe(80);
    expect(tab.tracks[0].tuning).toEqual([38, 45, 50, 55, 59, 64]);
    expect(bars(tab)).toEqual(['0:0+5:0 1:10+5:3', '1:3+2:2+3:0+4:1']);
  });
  it('erklärt, warum es nicht geht', async () => {
    await expect(load('scan')).rejects.toThrow(/Bild/);
    await expect(load('ohne')).rejects.toThrow(/keine Tabs/);
  });

  // Zwei Gitarren gleichzeitig, Linien hinter den Zahlen unterbrochen, Dreivierteltakt, Stimmung im Text
  it('trennt Spuren und liest Taktart, Stimmung und Kapodaster', () => {
    const page: PdfPage = { images: false, lines: [], texts: [
      { str: 'Tuning: D A D G B E', x: 40, y: 20, width: 90, size: 9 }, { str: 'Capo 2', x: 40, y: 32, width: 30, size: 9 },
      { str: '3', x: 60, y: 115, width: 8, size: 16 }, { str: '4', x: 60, y: 129, width: 8, size: 16 },
    ] };
    const staff = (top: number, frets: [number, number, string][]): void => {
      for (let i = 0; i < 6; i++) for (const [x0, x1] of [[40, 145], [160, 400]]) page.lines.push({ x0, x1, y0: top + i * 7, y1: top + i * 7 });
      for (const x of [220, 400]) page.lines.push({ x0: x, x1: x, y0: top, y1: top + 35 });
      for (const [x, row, str] of frets) page.texts.push({ str, x, y: top + row * 7 + 2.9, width: 4 * str.length, size: 8 });
    };
    staff(100, [[100, 5, '0'], [140, 5, '1'], [144, 5, '2'], [180, 0, '(5)'], [300, 1, '3']]);
    staff(160, [[250, 2, '7']]);
    page.lines.push({ x0: 40, x1: 40, y0: 100, y1: 195 });
    const tab = tabFromPdf([page], 'lied.pdf');
    expect(tab.name).toBe('lied');
    expect(tab.bars).toEqual([0, 3]);
    expect(tab.tracks.map((t) => t.tuning)).toEqual([[40, 47, 52, 57, 61, 66], [40, 47, 52, 57, 61, 66]]);
    expect(bars(tab)).toEqual(['0:0 0:12 5:5', '4:3']);
    expect(bars(tab, 1)).toEqual(['', '3:7']);
  });
});
