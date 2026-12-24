import type { NoteNaming } from '../music/notes';
import type { Snap } from '../music/take';

export interface Settings {
  style: string; root: number; scale: string; tuning: string; frets: number;
  naming: NoteNaming; lefty: boolean; lowOnTop: boolean; sensitivity: 'low' | 'mid' | 'high';
  onlyStyle: boolean; chordType: string; bpm: number; snap: Snap; metro: boolean; rate: number;
}

const DEFAULTS: Settings = {
  style: 'metal', root: 4, scale: 'phrygian', tuning: 'standard', frets: 22,
  naming: 'int', lefty: false, lowOnTop: false, sensitivity: 'mid',
  onlyStyle: true, chordType: 'all', bpm: 100, snap: 'off', metro: false, rate: 1,
};
const KEY = 'tunes.settings';

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return { ...DEFAULTS };
  }
}
export function storeSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ohne Speicher gelten die Werte bis zum Schließen */ }
}
