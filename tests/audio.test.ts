import { describe, expect, it } from 'vitest';
import { pluck } from '../src/audio/pluck';
import { StreamAnalyzer, type DetectorConfig, type NoteEvent } from '../src/audio/tracker';
import { TUNINGS, midiToFreq } from '../src/music/notes';

function rng(seed: number): () => number {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const cfg = (tuning = TUNINGS[0].midi): DetectorConfig => ({
  window: tuning[0] < 40 ? 4096 : 2048, minMidi: tuning[0], maxMidi: tuning[5] + 22, gate: 0.005,
});

interface Note { midi: number; start: number; dur: number }
/** Ein Ton mit leisem Grundton und lautem 2./3. Oberton, wie tiefe Saiten am Handymikrofon. */
function weakFundamental(midi: number, rate: number, sec: number): Float32Array {
  const f = midiToFreq(midi);
  const amp = [0.25, 1, 0.7, 0.4, 0.25, 0.15];
  return Float32Array.from({ length: Math.floor(sec * rate) }, (_, i) => {
    const t = i / rate;
    return amp.reduce((s, a, k) => s + a * Math.exp(-t * (1 + k * 0.8)) * Math.sin(2 * Math.PI * f * (k + 1) * Math.sqrt(1 + 1e-4 * (k + 1) ** 2) * t + k), 0) / 2 * Math.min(1, t * 400);
  });
}
function render(notes: Note[], rate: number, voice: 'pluck' | 'weak' = 'pluck', noise = 0.0008): Float32Array {
  const r = rng(7);
  const end = Math.max(...notes.map((n) => n.start + n.dur)) + 0.4;
  const out = Float32Array.from({ length: Math.ceil(end * rate) }, () => (r() * 2 - 1) * noise);
  for (const n of notes) {
    const s = voice === 'pluck' ? pluck(midiToFreq(n.midi), rate, n.dur, r) : weakFundamental(n.midi, rate, n.dur);
    const at = Math.round(n.start * rate);
    for (let i = 0; i < s.length; i++) out[at + i] += 0.2 * s[i] * Math.min(1, (s.length - i) / (0.01 * rate));
  }
  return out;
}
function detect(signal: Float32Array, rate: number, c = cfg()): Note[] {
  const a = new StreamAnalyzer(rate, c);
  const events: NoteEvent[] = [];
  for (let i = 0; i < signal.length; i += 128) events.push(...a.push(signal.subarray(i, i + 128), i / rate));
  events.push(...a.tracker.flush(signal.length / rate));
  const notes = new Map<number, Note>();
  for (const e of events) {
    if (e.type === 'on') notes.set(e.id, { midi: e.midi, start: e.start, dur: 0 });
    else if (e.type === 'change') notes.get(e.id)!.midi = e.midi;
    else if (e.type === 'cancel') notes.delete(e.id);
    else { const n = notes.get(e.id)!; n.dur = e.end - n.start; }
  }
  return [...notes.values()];
}
const fifty = (tuning: number[]): Note[] => Array.from({ length: 50 }, (_, i) => ({
  midi: tuning[i % 6] + ((i * 7) % 23), start: 0.3 + i * 0.5, dur: 0.42,
}));
const correct = (want: Note[], got: Note[]): number =>
  want.filter((w) => got.some((g) => g.midi === w.midi && Math.abs(g.start - w.start) < 0.06)).length;

describe('Tonerkennung (synthetische Signale)', () => {
  for (const rate of [44100, 48000]) for (const voice of ['pluck', 'weak'] as const) {
    it(`mindestens 48 von 50 Tönen, ${voice}, ${rate} Hz`, { timeout: 30000 }, () => {
      const want = fifty(TUNINGS[0].midi);
      const got = detect(render(want, rate, voice), rate);
      expect(correct(want, got)).toBeGreaterThanOrEqual(48);
      expect(got.length).toBeLessThanOrEqual(52);
    });
  }
  it('mindestens 48 von 50 in C-Standard mit großem Fenster', { timeout: 30000 }, () => {
    const t = TUNINGS[4].midi;
    const want = fifty(t);
    const got = detect(render(want, 48000, 'weak'), 48000, cfg(t));
    expect(correct(want, got)).toBeGreaterThanOrEqual(48);
    expect(got.length).toBeLessThanOrEqual(52);
  });
  for (const midi of [40, 55, 76]) it(`viermal derselbe Ton (${midi}) ergibt vier Noten, auch ohne Pause`, () => {
    for (const gap of [0.5, 0.25]) {
      const want = [0, 1, 2, 3].map((i) => ({ midi, start: 0.2 + i * gap, dur: gap }));
      expect(detect(render(want, 48000), 48000).map((n) => n.midi)).toEqual([midi, midi, midi, midi]);
    }
  });
  it('ein lang ausklingender Ton bleibt eine Note', () => {
    for (const midi of [40, 52, 64]) expect(detect(render([{ midi, start: 0.2, dur: 3 }], 48000, 'weak'), 48000)).toHaveLength(1);
  });
  it('Stille und Rauschen ergeben keine Note', () => {
    for (const level of [0, 0.001, 0.01, 0.05]) {
      const r = rng(3);
      expect(detect(Float32Array.from({ length: 48000 * 5 }, () => (r() * 2 - 1) * level), 48000)).toHaveLength(0);
    }
  });
  it('gleitende Sprachmelodie erzeugt keine dauerhaften Noten', () => {
    let phase = 0;
    const x = Float32Array.from({ length: 48000 * 6 }, (_, i) => {
      const t = i / 48000;
      phase += (125 + 30 * Math.sin(t * 7) + 14 * Math.sin(t * 17)) / 48000;
      let s = 0;
      for (let k = 1; k < 12; k++) s += Math.sin(2 * Math.PI * k * phase) / k;
      return 0.1 * s * Math.max(0, Math.sin(t * 12));
    });
    const notes = detect(x, 48000);
    expect(notes.reduce((s, n) => s + n.dur, 0)).toBeLessThan(0.6);
    expect(Math.max(0, ...notes.map((n) => n.dur))).toBeLessThan(0.25);
  });
});
