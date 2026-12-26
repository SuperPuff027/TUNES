import { mod12, nameToPc } from './notes';
import { parseTextTab, standardTuning, type Tab, type TabBeat, type TabNote, type TabTrack } from './tab';

/** Maße in Punkten, y wächst nach unten. */
export interface PdfText { str: string; x: number; /** Grundlinie */ y: number; width: number; size: number }
export interface PdfLine { x0: number; y0: number; x1: number; y1: number }
export interface PdfPage { texts: PdfText[]; lines: PdfLine[]; images: boolean }

interface Staff { lines: number[]; gap: number; x0: number; x1: number; top: number; bottom: number }
interface Mark { x: number; y: number; size: number; text: string }

/** Tabs aus einem PDF: zuerst gedruckte Tab-Linien mit Zahlen, sonst Tabs aus Textzeichen. */
export function tabFromPdf(pages: PdfPage[], fileName: string): Tab {
  const rows = pages.map((p) => textRows(p.texts));
  const all = rows.flat().map((r) => r.text).join('\n');
  const bpm = clampTempo(/(?:=|tempo:?)\s*(\d{2,3})\b/i.exec(all)?.[1] ?? /\b(\d{2,3})\s*bpm\b/i.exec(all)?.[1]);
  const name = title(rows[0] ?? []) || fileName.replace(/\.[^.]+$/, '');
  const drawn = drawnTracks(pages, all);
  if (drawn) return { id: crypto.randomUUID(), name, createdAt: Date.now(), own: false, tempo: [{ at: 0, bpm }], ...drawn };
  if (rows.flat().some((r) => (r.text.match(/[-–—]/g)?.length ?? 0) >= 6)) {
    return parseTextTab(rows.map((page) => spaced(page)).join('\n\n'), name, bpm);
  }
  throw new Error(pages.some((p) => p.images) && all.replace(/\s/g, '').length < 200
    ? 'Dieses PDF ist ein Bild, zum Beispiel ein Scan oder Foto. Daraus kann Tunes keine Tabs lesen. Es klappt mit PDFs, die direkt aus einem Notenprogramm oder von einer Webseite kommen.'
    : 'In diesem PDF sind keine Tabs zu erkennen. Es braucht Tab-Linien mit Zahlen darauf, normale Noten allein reichen nicht.');
}

const clampTempo = (text?: string): number => { const n = Number(text); return n >= 30 && n <= 300 ? n : 100; };

// ---------- Text ----------

interface Row { y: number; size: number; text: string; items: PdfText[] }

function textRows(texts: PdfText[]): Row[] {
  const rows: Row[] = [];
  for (const t of [...texts].filter((x) => x.str.trim()).sort((a, b) => a.y - b.y)) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row.y - t.y) < 0.3 * t.size) { row.items.push(t); row.size = Math.max(row.size, t.size); }
    else rows.push({ y: t.y, size: t.size, text: '', items: [t] });
  }
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    // Zeichen aus Notenschriften sind kein lesbarer Text
    r.text = r.items.map((i) => i.str).join(' ').replace(/[\uE000-\uF8FF]/g, '').replace(/\s+/g, ' ').trim();
  }
  return rows;
}

/** Setzt Zeilen mit fester Zeichenbreite wieder zusammen, Leerzeilen trennen Blöcke. */
function spaced(rows: Row[]): string {
  let last: Row | null = null;
  return rows.map((r) => {
    const chars = r.items.reduce((n, i) => n + i.str.length, 0);
    const wide = r.items.reduce((n, i) => n + i.width, 0) / Math.max(1, chars) || r.size * 0.6;
    let line = '';
    for (const i of r.items) line = line.padEnd(Math.round((i.x - r.items[0].x) / wide), ' ') + i.str;
    const gap = last && r.y - last.y > 2 * Math.max(r.size, last.size) ? '\n' : '';
    last = r;
    return gap + line;
  }).join('\n');
}

function title(rows: Row[]): string {
  const words = rows.filter((r) => /\p{L}{2}/u.test(r.text) && !/^(e?\s*tab|page|seite)\b/i.test(r.text));
  const best = words.reduce<Row | null>((a, r) => (!a || r.size > a.size * 1.05 ? r : a), null);
  const usual = words.map((r) => r.size).sort((a, b) => a - b)[Math.floor(words.length / 2)] ?? 0;
  return best && best.size > usual * 1.25 ? best.text.slice(0, 80) : '';
}

// ---------- Gedruckte Tabs ----------

function drawnTracks(pages: PdfPage[], text: string): Pick<Tab, 'bars' | 'tracks'> | null {
  const read = pages.map((p) => {
    const { across, down } = straight(p.lines);
    return { staves: findStaves(across), down, marks: numbers(p.texts) };
  });
  // Notenzeilen haben fünf Linien und keine Zahlen darauf: Die Zeilenart mit den meisten Zahlen ist der Tab
  const votes = new Map<number, number>();
  for (const p of read) for (const s of p.staves) votes.set(s.lines.length, (votes.get(s.lines.length) ?? 0) + onStaff(s, p.marks).length);
  const [strings, count] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  if (!count) return null;

  const tuning = readTuning(text, strings);
  const tracks: TabTrack[] = [];
  const bars: number[] = [];
  let at = 0;
  let length = 4;
  for (const p of read) {
    const staves = p.staves.filter((s) => s.lines.length === strings);
    const meters = timeSignatures(p.marks);
    const systems: Staff[][] = [];
    for (const s of staves) {
      const system = systems[systems.length - 1];
      // Eine Linie am Rand verbindet Instrumente, die gleichzeitig spielen
      const joined = system && p.down.some((v) => v.from <= system[0].top + s.gap && v.to >= s.bottom - s.gap);
      if (joined) system.push(s); else systems.push([s]);
    }
    let above = 0;
    for (const system of systems) {
      const cuts = barLines(system[0], p.down);
      const placed = system.map((s) => onStaff(s, p.marks));
      const spans = cuts.slice(1).map((to, i) => ({ from: cuts[i], to }))
        .filter(({ from, to }) => to - from > 3 * system[0].gap || placed.some((l) => l.some((n) => n.x > from && n.x < to)));
      const end = system[system.length - 1].bottom;
      for (const { from, to } of spans) {
        const meter = meters.find((m) => m.y > above && m.y < end && m.x > from - system[0].gap && m.x < to);
        if (meter) length = meter.length;
        bars.push(at);
        placed.forEach((list, i) => {
          tracks[i] ??= { name: i ? `Spur ${i + 1}` : strings < 6 ? 'Bass' : 'Gitarre', tuning, beats: [] };
          tracks[i].beats.push(...spread(list.filter((n) => n.x > from && n.x < to), to, system[i].gap, at, length));
        });
        for (let i = placed.length; i < tracks.length; i++) tracks[i].beats.push({ at, dur: length, notes: [] });
        at += length;
      }
      above = end;
    }
  }
  const kept = tracks.filter((t) => t.beats.some((b) => b.notes.length));
  // Eine Spur, die erst später einsetzt, beginnt mit einer Pause
  for (const t of kept) if (t.beats[0].at > 0) t.beats.unshift({ at: 0, dur: t.beats[0].at, notes: [] });
  return kept.length ? { bars, tracks: kept } : null;
}

interface Across { y: number; x0: number; x1: number }
interface Down { x: number; from: number; to: number }

/** Fasst Linienstücke zu durchgehenden waagerechten und senkrechten Linien zusammen. */
function straight(lines: PdfLine[]): { across: Across[]; down: Down[] } {
  const merge = (list: { at: number; a: number; b: number }[], bridge: number): { at: number; a: number; b: number }[] => {
    list.sort((p, q) => p.at - q.at);
    const groups: { at: number; a: number; b: number }[][] = [];
    for (const l of list) {
      const g = groups[groups.length - 1];
      if (g && l.at - g[0].at < 1.2) g.push(l); else groups.push([l]);
    }
    return groups.flatMap((g) => {
      const out: { at: number; a: number; b: number }[] = [];
      const at = (g[0].at + g[g.length - 1].at) / 2;
      for (const l of g.sort((p, q) => p.a - q.a)) {
        const last = out[out.length - 1];
        if (last && l.a - last.b <= bridge) last.b = Math.max(last.b, l.b); else out.push({ at, a: l.a, b: l.b });
      }
      return out;
    });
  };
  const h = [], v = [];
  for (const l of lines) {
    const dx = Math.abs(l.x1 - l.x0);
    const dy = Math.abs(l.y1 - l.y0);
    if (dy < 0.3 && dx > 1.5) h.push({ at: l.y0, a: Math.min(l.x0, l.x1), b: Math.max(l.x0, l.x1) });
    else if (dx < 0.3 && dy > 1.5) v.push({ at: l.x0, a: Math.min(l.y0, l.y1), b: Math.max(l.y0, l.y1) });
  }
  return {
    // Hinter den Zahlen sind die Linien oft unterbrochen
    across: merge(h, 25).filter((l) => l.b - l.a > 60).map((l) => ({ y: l.at, x0: l.a, x1: l.b })),
    down: merge(v, 1.5).map((l) => ({ x: l.at, from: l.a, to: l.b })),
  };
}

function findStaves(across: Across[]): Staff[] {
  const out: Staff[] = [];
  const free = new Set([...across].sort((a, b) => a.y - b.y));
  for (const first of free) {
    const same = [...free].filter((l) => l.y > first.y + 2.5 && Math.abs(l.x0 - first.x0) < 8 && Math.abs(l.x1 - first.x1) < 8);
    if (!same.length) continue;
    const gap = same[0].y - first.y;
    if (gap > 25) continue;
    const run = [first];
    for (const l of same) if (Math.abs(l.y - run[run.length - 1].y - gap) < Math.max(0.7, gap * 0.12)) run.push(l);
    if (run.length < 4 || run.length > 7) continue;
    run.forEach((l) => free.delete(l));
    out.push({ lines: run.map((l) => l.y), gap: (run[run.length - 1].y - first.y) / (run.length - 1), x0: first.x0, x1: first.x1, top: first.y, bottom: run[run.length - 1].y });
  }
  return out;
}

/** Zahlen und ×, auch wenn mehrere in einem Textstück stehen oder die 12 aus zwei Stücken besteht. */
function numbers(texts: PdfText[]): Mark[] {
  const out: (Mark & { x0: number; x1: number })[] = [];
  for (const t of [...texts].sort((a, b) => a.y - b.y || a.x - b.x)) {
    // Taktangaben in Notenschrift (SMuFL)
    const str = t.str.replace(/[\uE080-\uE089]/g, (c) => String(c.charCodeAt(0) - 0xe080));
    if (!/^[\d\sxX×()<>[\]]+$/.test(str)) continue;
    const wide = t.width / str.length;
    for (const m of str.matchAll(/\d+|[xX×]/g)) {
      const x0 = t.x + m.index * wide;
      const x1 = x0 + m[0].length * wide;
      const last = out[out.length - 1];
      if (last && /^\d$/.test(last.text) && /^\d$/.test(m[0]) && Math.abs(last.y - t.y) < 0.5 && last.size === t.size && Math.abs(x0 - last.x1) < 0.12 * t.size && Number(last.text + m[0]) <= 24) {
        last.text += m[0];
        last.x1 = x1;
        last.x = (last.x0 + x1) / 2;
      } else out.push({ text: m[0], size: t.size, y: t.y, x0, x1, x: (x0 + x1) / 2 });
    }
  }
  return out;
}

interface Placed extends TabNote { x: number }

function onStaff(s: Staff, marks: Mark[]): Placed[] {
  const out: Placed[] = [];
  for (const m of marks) {
    if (m.size > 1.9 * s.gap || m.x < s.x0 || m.x > s.x1 || m.text.length > 2 || Number(m.text) > 24) continue;
    const middle = m.y - 0.36 * m.size;
    const row = Math.round((middle - s.top) / s.gap);
    if (row < 0 || row >= s.lines.length || Math.abs(middle - s.lines[row]) > 0.42 * s.gap) continue;
    const dead = /\D/.test(m.text);
    out.push({ x: m.x, string: s.lines.length - 1 - row, fret: dead ? 0 : Number(m.text), ...(dead ? { dead } : {}) });
  }
  return out;
}

function barLines(s: Staff, down: Down[]): number[] {
  const cuts = [s.x0];
  for (const v of down) {
    if (v.x < s.x0 - 2 || v.x > s.x1 + 2 || v.from > s.top + 0.3 * s.gap || v.to < s.bottom - 0.3 * s.gap) continue;
    if (v.x - cuts[cuts.length - 1] > 0.8 * s.gap) cuts.push(v.x);
  }
  if (s.x1 - cuts[cuts.length - 1] > 0.8 * s.gap) cuts.push(s.x1);
  return cuts;
}

/** Taktangaben: zwei große Zahlen übereinander. */
function timeSignatures(marks: Mark[]): { x: number; y: number; length: number }[] {
  const out = [];
  for (const a of marks) for (const b of marks) {
    const apart = b.y - a.y;
    if (a.size < 11 || Math.abs(a.x - b.x) > 0.3 * a.size || apart < 0.35 * a.size || apart > 1.1 * a.size || Math.abs(a.size - b.size) > 0.5) continue;
    const top = Number(a.text);
    if (top >= 1 && top <= 16 && [2, 4, 8, 16].includes(Number(b.text))) out.push({ x: a.x, y: b.y, length: (top * 4) / Number(b.text) });
  }
  return out;
}

/** Schätzt den Rhythmus aus den Abständen: Längere Töne bekommen im Druck mehr Platz, aber nicht im gleichen Maß. */
function spread(notes: Placed[], end: number, gap: number, at: number, length: number): TabBeat[] {
  const columns: { x: number; notes: TabNote[] }[] = [];
  for (const { x, ...note } of [...notes].sort((a, b) => a.x - b.x)) {
    const last = columns[columns.length - 1];
    if (last && x - last.x < 0.6 * gap && !last.notes.some((n) => n.string === note.string)) last.notes.push(note);
    else columns.push({ x, notes: [note] });
  }
  if (!columns.length) return [{ at, dur: length, notes: [] }];
  const weights = columns.map((c, i) => Math.max(1, (columns[i + 1]?.x ?? end) - c.x) ** 1.6);
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (w / sum) * length);
  const durs = fitLengths(raw, length) ?? raw;
  let start = at;
  return columns.map((c, i) => {
    const beat = { at: start, dur: durs[i], notes: c.notes.sort((p, q) => p.string - q.string) };
    start += durs[i];
    return beat;
  });
}

const VALUES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

/** Sucht übliche Notenlängen, die den Abständen am nächsten kommen und den Takt genau füllen. */
function fitLengths(raw: number[], length: number): number[] | null {
  let best: number[] | null = null;
  let least = Infinity;
  for (let k = -0.7; k <= 0.7; k += 0.02) {
    let cost = k * k;
    const durs = raw.map((r) => {
      let pick = 1;
      let off = Infinity;
      for (const v of VALUES) {
        // Punktierte Längen sind seltener
        const d = (Math.log(v / r) - k) ** 2 + (Number.isInteger(Math.log2(v)) ? 0 : 0.06);
        if (d < off) { off = d; pick = v; }
      }
      cost += off;
      return pick;
    });
    if (cost < least && Math.abs(durs.reduce((x, y) => x + y, 0) - length) < 1e-6) { least = cost; best = durs; }
  }
  return best;
}

function readTuning(text: string, strings: number): number[] {
  let tuning = standardTuning(strings);
  const letters = new RegExp(`(?:tuning|stimmung)[^\\n]{0,20}?((?:[A-H][#b♯♭]?[\\s,-]*){${strings}})(?![a-z])`, 'i').exec(text)?.[1].match(/[A-H][#b♯♭]?/gi);
  if (letters?.length === strings) tuning = tuneTo(tuning, letters);
  else if (/half[\s-]?step down|halbton tiefer|\bE(?:b|♭)\s+(?:standard|tuning)/i.test(text)) tuning = tuning.map((m) => m - 1);
  else if (/(?:whole|full)[\s-]?step down|ganzton tiefer|\bD\s+standard/i.test(text)) tuning = tuning.map((m) => m - 2);
  else if (/\bC\s+standard/i.test(text)) tuning = tuning.map((m) => m - 4);
  else if (/\bdrop(?:ped)?[\s-]?D\b/i.test(text)) tuning[0] -= 2;
  else if (/\bdrop(?:ped)?[\s-]?C\b/i.test(text)) tuning = tuning.map((m, i) => m - (i ? 2 : 4));
  const capo = Number(/\b(?:capo|kapodaster)\D{0,12}(\d{1,2})/i.exec(text)?.[1] ?? 0);
  return capo <= 12 ? tuning.map((m) => m + capo) : tuning;
}

/** Stimmt jede Saite auf den nächstgelegenen Ton mit diesem Namen, von tief nach hoch. */
export function tuneTo(tuning: number[], letters: string[]): number[] {
  return tuning.map((midi, i) => {
    const l = letters[i];
    if (!l) return midi;
    const up = mod12(nameToPc(l[0].toUpperCase().replace('H', 'B') + l.slice(1).replace('#', '♯').replace('b', '♭')) - midi);
    return midi + (up > 6 ? up - 12 : up);
  });
}
