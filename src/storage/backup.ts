import { NO_STYLE, SCALES, STYLES } from '../music/scales';
import { SNAPS, type Take, type TakeNote } from '../music/take';
import { TUNINGS } from '../music/notes';
import { readZip, writeZip, type ZipEntry } from './zip';

export async function buildBackup(takes: Take[], audio: (id: string) => Promise<Blob | undefined>): Promise<Blob> {
  const entries: ZipEntry[] = [
    { name: 'tunes.json', blob: new Blob([JSON.stringify({ format: 'tunes', version: 1, takes }, null, 1)]) },
  ];
  for (const t of takes) {
    const blob = await audio(t.id);
    if (blob) entries.push({ name: `audio/${t.id}.wav`, blob });
  }
  return writeZip(entries);
}

export async function parseBackup(file: Blob): Promise<{ take: Take; audio: Blob | null }[]> {
  const files = await readZip(file);
  const index = files.get('tunes.json');
  if (!index) throw new Error('Keine gültige Tunes-Datei');
  const data = JSON.parse(await index.text()) as { format?: unknown; takes?: unknown };
  if (data.format !== 'tunes' || !Array.isArray(data.takes)) throw new Error('Keine gültige Tunes-Datei');
  return data.takes.map((raw) => {
    const take = checkTake(raw);
    const wav = files.get(`audio/${take.id}.wav`);
    return { take, audio: wav ? wav.slice(0, wav.size, 'audio/wav') : null };
  });
}

/** Übernimmt nur bekannte Felder mit gültigen Werten. */
function checkTake(raw: unknown): Take {
  const r = raw as Record<string, unknown>;
  const fail = (): never => { throw new Error('Die Datei enthält eine beschädigte Aufnahme'); };
  const num = (v: unknown, min: number, max: number): number =>
    typeof v === 'number' && v >= min && v <= max ? v : fail();
  const int = (v: unknown, min: number, max: number): number => (Number.isInteger(v) ? num(v, min, max) : fail());
  const oneOf = <T extends string>(v: unknown, list: T[]): T => (list.includes(v as T) ? (v as T) : fail());
  if (!r || typeof r.id !== 'string' || !/^[\w-]{1,64}$/.test(r.id) || typeof r.name !== 'string' || !Array.isArray(r.notes)) return fail();
  const tuning = oneOf(r.tuning, TUNINGS.map((t) => t.id));
  const frets = int(r.frets, 12, 24);
  return {
    id: r.id,
    name: r.name.slice(0, 80),
    createdAt: num(r.createdAt, 0, 8.64e15),
    duration: num(r.duration, 0, 86400),
    tuning,
    frets,
    style: oneOf(r.style, [NO_STYLE, ...STYLES.map((s) => s.id)]),
    scale: oneOf(r.scale, Object.keys(SCALES)),
    root: int(r.root, 0, 11),
    bpm: num(r.bpm, 30, 300),
    snap: oneOf(r.snap, SNAPS.map((s) => s.id)),
    gridOffset: num(r.gridOffset, -10, 86400),
    notes: r.notes.map((n: Record<string, unknown>): TakeNote => ({
      midi: int(n?.midi, 0, 127),
      start: num(n.start, 0, 86400),
      dur: num(n.dur, 0, 86400),
      string: int(n.string, 0, 5),
      fret: int(n.fret, 0, frets),
    })),
  };
}
