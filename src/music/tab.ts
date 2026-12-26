import { mod12, nameToPc } from './notes';

export interface TabNote { string: number; fret: number; dead?: boolean; /** klingt vom vorigen Schlag weiter */ tie?: boolean }
/** Zeiten in Viertelnoten. */
export interface TabBeat { at: number; dur: number; notes: TabNote[] }
export interface TabTrack { name: string; /** leere Saiten von tief nach hoch, inklusive Kapodaster */ tuning: number[]; beats: TabBeat[] }
export interface Tab {
  id: string; name: string; createdAt: number;
  /** Selbst geschrieben: lässt sich bearbeiten. */
  own: boolean;
  tempo: { at: number; bpm: number }[];
  bars: number[];
  tracks: TabTrack[];
  link?: string;
}

/** Sekunden bei vollem Tempo. */
export function secondsAt(tempo: Tab['tempo'], at: number): number {
  let sum = 0;
  for (let i = 0; i < tempo.length; i++) {
    const from = i ? tempo[i].at : 0;
    const to = Math.min(at, tempo[i + 1]?.at ?? Infinity);
    if (to <= from) break;
    sum += ((to - from) * 60) / tempo[i].bpm;
  }
  return sum;
}

export interface TabEvent { midi: number; start: number; dur: number; level: number }

/** Klingende Töne einer Spur ab einem Schlag, die Zeit zählt ab dort. */
export function tabEvents(tab: Tab, track: TabTrack, from: number): TabEvent[] {
  const time = (at: number): number => secondsAt(tab.tempo, at);
  const zero = time(track.beats[from]?.at ?? 0);
  const out: TabEvent[] = [];
  const ringing = new Map<number, TabEvent>();
  for (const b of track.beats.slice(from)) {
    const start = time(b.at) - zero;
    const end = time(b.at + b.dur) - zero;
    // Viele Saiten gleichzeitig sollen nicht übersteuern
    const level = 0.5 / Math.sqrt(Math.max(1, b.notes.length));
    for (const n of b.notes) {
      const held = ringing.get(n.string);
      if (n.tie && held) { held.dur = end - held.start; continue; }
      const e = { midi: track.tuning[n.string] + n.fret, start, dur: n.dead ? 0.04 : end - start, level };
      ringing.set(n.string, e);
      out.push(e);
    }
  }
  return out;
}

/** Schlag, der zur Zeit (in Vierteln) läuft. */
export function beatAt(beats: TabBeat[], at: number): number {
  let lo = 0;
  let hi = beats.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (beats[mid].at <= at) lo = mid; else hi = mid - 1;
  }
  return lo;
}

// ---------- Selbst schreiben ----------

export const DURATIONS = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];

/** Rückt alle Schläge lückenlos aneinander und setzt die Taktstriche im Viervierteltakt. */
export function reflow(tab: Tab): void {
  const { beats } = tab.tracks[0];
  let at = 0;
  for (const b of beats) { b.at = at; at += b.dur; }
  tab.bars = Array.from({ length: Math.max(1, Math.ceil(at / 4)) }, (_, i) => i * 4);
}

export function newTab(name: string, tuning: number[], bpm: number): Tab {
  const tab: Tab = { id: crypto.randomUUID(), name, createdAt: Date.now(), own: true, tempo: [{ at: 0, bpm }], bars: [0], tracks: [{ name: 'Gitarre', tuning, beats: [{ at: 0, dur: 1, notes: [] }] }] };
  return tab;
}

/** Je Saite klingt höchstens ein Ton; dieselbe Stelle nochmal entfernt ihn. */
export function toggleNote(beat: TabBeat, p: { string: number; fret: number }): void {
  const same = beat.notes.some((n) => n.string === p.string && n.fret === p.fret);
  beat.notes = beat.notes.filter((n) => n.string !== p.string);
  if (!same) beat.notes.push({ string: p.string, fret: p.fret });
  beat.notes.sort((a, b) => a.string - b.string);
}

// ---------- Text-Tabs ----------

const STANDARD: Record<number, number[]> = { 4: [28, 33, 38, 43], 5: [23, 28, 33, 38, 43], 6: [40, 45, 50, 55, 59, 64], 7: [35, 40, 45, 50, 55, 59, 64] };
export const standardTuning = (strings: number): number[] => [...STANDARD[strings]];
const LINE = /^\s*(?:([A-Ga-gHh][#b♯♭]?)\s*)?[|:\]]?([-–—0-9hpbrstvxXoO~/\\|()<>^*=.\s]+)$/;

/** Liest Tabs in Textform. Länge und Rhythmus ergeben sich aus den Abständen im Text. */
export function parseTextTab(text: string, name: string, bpm: number): Tab {
  const blocks: { label: string; body: string }[][] = [];
  let block: { label: string; body: string }[] = [];
  const close = (): void => {
    // Mehrere Zeilenblöcke ohne Leerzeile dazwischen
    if (block.length > 7 && block.length % 6 === 0) for (let i = 0; i < block.length; i += 6) blocks.push(block.slice(i, i + 6));
    else if (STANDARD[block.length]) blocks.push(block);
    block = [];
  };
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const m = LINE.exec(raw);
    if (m && (m[2].match(/[-–—]/g)?.length ?? 0) >= 3) block.push({ label: m[1] ?? '', body: m[2].replace(/[–—]/g, '-').trimEnd() });
    else close();
  }
  close();
  if (!blocks.length) throw new Error('Darin ist kein Tab zu erkennen. Es braucht 4 bis 7 Zeilen untereinander, eine je Saite.');
  const strings = blocks[0].length;
  const tuning = STANDARD[strings].map((midi, i) => {
    const label = blocks[0][strings - 1 - i].label;
    if (!label) return midi;
    const pc = nameToPc(label[0].toUpperCase().replace('H', 'B') + label.slice(1).replace('#', '♯').replace('b', '♭'));
    const up = mod12(pc - midi);
    return midi + (up > 6 ? up - 12 : up);
  });

  const beats: TabBeat[] = [];
  const bars: number[] = [];
  let at = 0;
  for (const b of blocks.filter((x) => x.length === strings)) {
    const width = Math.max(...b.map((l) => l.body.length));
    const lines = b.map((l) => l.body.padEnd(width, '-'));
    // Taktstrich, wo er in fast allen Zeilen steht
    const cuts = [-1];
    for (let x = 0; x < width; x++) if (lines.filter((l) => l[x] === '|').length >= strings - 1) cuts.push(x);
    cuts.push(width);
    const drawn = cuts.length > 2;
    for (let c = 0; c + 1 < cuts.length; c++) {
      const from = cuts[c] + 1;
      const to = cuts[c + 1];
      if (to - from < 2) continue;
      const found = new Map<number, TabNote[]>();
      lines.forEach((line, row) => {
        for (const m of line.slice(from, to).matchAll(/\d{1,2}|[xX]/g)) {
          const dead = /x/i.test(m[0]);
          const list = found.get(m.index) ?? [];
          list.push({ string: strings - 1 - row, fret: dead ? 0 : Math.min(24, Number(m[0])), ...(dead ? { dead } : {}) });
          found.set(m.index, list);
        }
      });
      const columns = [...found.keys()].sort((x, y) => x - y);
      if (!columns.length && !drawn) continue;
      const lead = Math.min(1, columns[0] ?? 0); // der übliche Strich vor dem ersten Ton
      const unit = drawn ? 4 / Math.max(1, to - from - lead) : 0.25;
      const length = drawn ? 4 : (to - from) * unit;
      bars.push(at);
      if (!columns.length || columns[0] > lead) beats.push({ at, dur: columns.length ? (columns[0] - lead) * unit : length, notes: [] });
      columns.forEach((x, i) => {
        const start = (x - lead) * unit;
        const end = i + 1 < columns.length ? (columns[i + 1] - lead) * unit : length;
        beats.push({ at: at + start, dur: Math.max(0.05, end - start), notes: found.get(x)!.sort((p, q) => p.string - q.string) });
      });
      at += length;
    }
  }
  if (!beats.some((b) => b.notes.length)) throw new Error('In diesem Tab stehen keine Töne.');
  return { id: crypto.randomUUID(), name, createdAt: Date.now(), own: false, tempo: [{ at: 0, bpm }], bars, tracks: [{ name: 'Gitarre', tuning, beats }] };
}

// ---------- Songsterr ----------

/** Liest Lied und Adresse aus einem Songsterr-Link. */
export function parseSongsterr(text: string): { url: string; name: string } | null {
  const m = /https?:\/\/(?:www\.)?songsterr\.com\/a\/wsa?\/([\w%.-]*?)-(?:tab|chords|bass-tab|drum-tab)[\w-]*?-s(\d+)(?:t\d+)?/i.exec(text.trim());
  if (!m) return null;
  let slug = m[1];
  try { slug = decodeURIComponent(slug); } catch { /* bleibt, wie er ist */ }
  const name = slug.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  return { url: m[0], name: name || `Songsterr ${m[2]}` };
}
