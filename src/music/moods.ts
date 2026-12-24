import type { Chord } from './chords';
import { mod12 } from './notes';

/** Typische Wirkung jeder Akkordart in Alltagsworten. */
export const MOODS: Record<string, string> = {
  maj: 'hell, fröhlich', min: 'traurig, ernst', 5: 'hart, kraftvoll', m7: 'weich, nachdenklich',
  maj7: 'verträumt, warm', 7: 'bluesig, frech', sus2: 'offen, schwebend', sus4: 'gespannt, wartet',
  6: 'freundlich, nostalgisch', m6: 'geheimnisvoll', dim: 'gruselig, nervös', m7b5: 'unruhig, bedrückt',
  dim7: 'dramatisch, wie im Krimi', aug: 'seltsam, traumhaft',
};
export const mood = (c: Chord): string => MOODS[c.type.id];

/** Wirkung des Wechsels, nach dem Schritt des Grundtons in Halbtönen aufwärts. */
const EFFECTS = [
  'bleibt, neue Farbe', 'bedrohliche Wendung', 'geht voran', 'überrascht', 'klingt nach Film', 'fühlt sich nach Ankommen an',
  'unheimlicher Sprung', 'macht auf, will weiter', 'wird dramatisch', 'sanfter Wechsel', 'lässig, rockig', 'gleitet abwärts',
];
export const effect = (fromRoot: number, to: Chord, resolves = false): string => (resolves ? 'Spannung löst sich' : EFFECTS[mod12(to.root - fromRoot)]);
