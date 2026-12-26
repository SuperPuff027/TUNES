import type { NoteNaming } from '../music/notes';
import type { Snap } from '../music/take';

export interface Settings {
  style: string; root: number; scale: string; tuning: string; frets: number;
  naming: NoteNaming; lefty: boolean; lowOnTop: boolean; sensitivity: 'low' | 'mid' | 'high';
  /** Musikrichtung in Learn, leer = alle */
  learnGenre: string;
  learnScale: string; learnRoot: number; learnTuning: string;
  onlyStyle: boolean; chordType: string; bpm: number; snap: Snap; rate: number;
}

const DEFAULTS: Settings = {
  style: 'none', root: 4, scale: 'phrygian', tuning: 'standard', frets: 22,
  naming: 'int', lefty: false, lowOnTop: false, sensitivity: 'mid',
  learnGenre: '', learnScale: 'minorPentatonic', learnRoot: 9, learnTuning: 'standard',
  onlyStyle: true, chordType: 'all', bpm: 100, snap: 'off', rate: 1,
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
