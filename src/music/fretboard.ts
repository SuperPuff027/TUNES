import { mod12 } from './notes';

/** string 0 = tiefste Saite. */
export interface Position { string: number; fret: number }

/** Abstand vom Sattel zum Bund n als Anteil der Mensur. */
export const fretDistance = (n: number): number => 1 - 2 ** (-n / 12);

export function positionsOfPc(pc: number, tuning: number[], frets: number): Position[] {
  const out: Position[] = [];
  tuning.forEach((open, string) => {
    for (let fret = 0; fret <= frets; fret++) if (mod12(open + fret) === pc) out.push({ string, fret });
  });
  return out;
}

export function positionsOfMidi(midi: number, tuning: number[], frets: number): Position[] {
  return tuning
    .map((open, string) => ({ string, fret: midi - open }))
    .filter((p) => p.fret >= 0 && p.fret <= frets);
}

/** Nächste Position zum vorherigen Ton; ohne Vorgänger die mit dem kleinsten Bund. */
export function choosePosition(midi: number, tuning: number[], frets: number, prev: Position | null): Position | null {
  const cost = (p: Position): number =>
    prev ? Math.abs(p.fret - prev.fret) + 0.6 * Math.abs(p.string - prev.string) : p.fret;
  return positionsOfMidi(midi, tuning, frets).sort((a, b) => cost(a) - cost(b))[0] ?? null;
}

/**
 * Stelle hinzufügen oder, wenn genau sie schon gewählt ist, entfernen. Gleich klingende Stellen
 * auf anderen Saiten (G-Saite Bund 4 und leere B-Saite) bleiben eigene Töne des Griffs.
 */
export function togglePosition<T extends Position>(list: T[], p: T): T[] {
  const rest = list.filter((n) => n.string !== p.string || n.fret !== p.fret);
  return rest.length < list.length ? rest : [...list, p];
}

export type BoardView = 0 | 1;
/** Drahtbereich einer Ansicht: Bund 0–12 oder 12–letzter Bund (Feld 12 beginnt am Draht 11). */
export const viewRange = (view: BoardView, frets: number): [number, number] => (view === 0 ? [0, 12] : [11, frets]);
