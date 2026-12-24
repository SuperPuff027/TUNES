import type { Position } from './fretboard';

export interface TakeNote extends Position { midi: number; start: number; dur: number }

export type Snap = 'off' | '8' | '16' | '8t';
export const SNAPS: { id: Snap; name: string; perBeat: number }[] = [
  { id: 'off', name: 'Aus', perBeat: 0 },
  { id: '8', name: 'Achtel', perBeat: 2 },
  { id: '16', name: 'Sechzehntel', perBeat: 4 },
  { id: '8t', name: 'Triolen', perBeat: 3 },
];

export interface Take {
  id: string;
  name: string;
  createdAt: number;
  duration: number;
  tuning: string;
  frets: number;
  style: string;
  scale: string;
  root: number;
  bpm: number;
  snap: Snap;
  /** Lage von Schlag 1 in der Aufnahme (Sekunden). */
  gridOffset: number;
  notes: TakeNote[];
}

/** Eingerastete Kopie; die gespeicherten Zeiten bleiben unverändert. */
export function quantize(notes: TakeNote[], bpm: number, snap: Snap, offset: number): TakeNote[] {
  const perBeat = SNAPS.find((s) => s.id === snap)?.perBeat ?? 0;
  if (!perBeat) return notes;
  const step = 60 / bpm / perBeat;
  let lastSlot = -Infinity;
  const slots = notes.map((n) => {
    const slot = Math.max(Math.round((n.start - offset) / step), lastSlot + 1, Math.ceil(-offset / step));
    lastSlot = slot;
    return slot;
  });
  return notes.map((n, i) => {
    let len = Math.max(1, Math.round(n.dur / step));
    if (i + 1 < slots.length) len = Math.min(len, slots[i + 1] - slots[i]);
    return { ...n, start: offset + slots[i] * step, dur: len * step };
  });
}
