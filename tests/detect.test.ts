import { describe, expect, it } from 'vitest';
import { detectNotes } from '../src/audio/detect';
import { pluck } from '../src/audio/pluck';
import { TUNINGS, midiToFreq } from '../src/music/notes';

const RATE = 44100;
const cfg = { window: 2048 as const, minMidi: 40, maxMidi: 86, gate: 0.005 };
const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const STD = TUNINGS[0].midi;

/** Melodie über alle Saiten; `ring` = wie lange jeder Ton in die nächsten hineinklingt. */
const melody = (gap: number) => Array.from({ length: 40 }, (_, i) => ({ midi: STD[(i * 5) % 6] + ((i * 7) % 13), start: 0.3 + i * gap }));
function render(notes: { midi: number; start: number }[], opt: { dur: number; level?: number; noise?: number; reverb?: number }): Float32Array {
  const r = rng(11);
  const { dur, level = 0.3, noise = 0, reverb = 0 } = opt;
  const out = Float32Array.from({ length: Math.ceil((notes[notes.length - 1].start + dur + 0.5) * RATE) }, () => (r() * 2 - 1) * noise);
  for (const n of notes) {
    const s = pluck(midiToFreq(n.midi), RATE, dur, r);
    const at = Math.round(n.start * RATE);
    for (let i = 0; i < s.length; i++) out[at + i] += level * s[i] * Math.min(1, (s.length - i) / (0.02 * RATE));
  }
  if (reverb) for (const [t, g] of [[0.031, 0.5], [0.047, 0.4], [0.073, 0.3], [0.113, 0.2]]) {
    const d = Math.round(t * RATE);
    for (let i = d; i < out.length; i++) out[i] += out[i - d] * g * reverb;
  }
  return out;
}
async function score(gap: number, opt: Parameters<typeof render>[1]) {
  const want = melody(gap);
  const got = await detectNotes(render(want, opt), RATE, cfg);
  return { right: want.filter((w) => got.some((g) => g.midi === w.midi && Math.abs(g.start - w.start) < 0.08)).length, count: got.length };
}

describe('Töne aus einer Audiodatei', () => {
  it.each([
    ['sauber', 0.4, { dur: 0.36 }], ['leise', 0.4, { dur: 0.36, level: 0.01 }], ['Rauschen', 0.4, { dur: 0.36, noise: 0.004 }],
    ['schnell', 0.2, { dur: 0.19 }], ['Hall', 0.4, { dur: 0.36, reverb: 1 }],
    ['Saiten klingen nach', 0.4, { dur: 1 }], ['Saiten klingen kurz nach', 0.4, { dur: 0.6 }],
  ] as const)('%s: mindestens 38 von 40 Tönen', async (_, gap, opt) => {
    const r = await score(gap, opt);
    expect(r.right).toBeGreaterThanOrEqual(38);
    expect(r.count).toBeLessThanOrEqual(42);
  }, 20000);
  it('ein weiterklingender Ton zählt nicht doppelt, wenn eine andere Saite verstummt', async () => {
    const x = new Float32Array(RATE * 9);
    for (let k = 0; k < 20; k++) {
      const f = midiToFreq([45, 52][k % 2]);
      const size = Math.round(0.64 * RATE);
      for (let i = 0; i < size; i++) {
        const t = i / RATE;
        let v = 0;
        for (let h = 1; h < 7; h++) v += (Math.sin(2 * Math.PI * f * h * t) * Math.exp(-t * (2 + h))) / h;
        x[Math.round((0.2 + k * 0.4) * RATE) + i] += 0.25 * v * Math.min(1, i / 120, (size - i) / 800);
      }
    }
    expect((await detectNotes(x, RATE, cfg)).map((n) => n.midi)).toEqual(Array.from({ length: 20 }, (_, k) => [45, 52][k % 2]));
  }, 20000);
  it.each([0.15, 0.3])('zwölfmal derselbe Ton im Abstand von %d s bleibt zwölf Töne', async (gap) => {
    for (const midi of [40, 52, 64]) {
      const notes = Array.from({ length: 12 }, (_, k) => ({ midi, start: 0.3 + k * gap }));
      expect((await detectNotes(render(notes, { dur: gap }), RATE, cfg)).map((n) => n.midi)).toEqual(notes.map((n) => n.midi));
    }
  }, 20000);
  it('stille Datei ergibt keine Töne', async () => {
    expect(await detectNotes(new Float32Array(RATE), RATE, cfg)).toEqual([]);
  });
});
