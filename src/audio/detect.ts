import { Autocorrelator } from './fft';
import { firstPeak } from './pitch';
import { StreamAnalyzer, type DetectorConfig } from './tracker';

export interface DetectedNote { midi: number; start: number; dur: number }

/**
 * Erkennt die Töne einer fertigen Aufnahme. Leise Dateien werden dafür angehoben.
 * Rechnet in kurzen Abschnitten, damit die Oberfläche bedienbar bleibt.
 */
export async function detectNotes(samples: Float32Array, rate: number, cfg: DetectorConfig, onProgress: (share: number) => void = () => undefined): Promise<DetectedNote[]> {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  if (peak < 0.001) return [];
  const gain = 0.7 / peak;
  const analyzer = new StreamAnalyzer(rate, cfg);
  const onsets: number[] = [];
  analyzer.tracker.onOnset = (t) => onsets.push(t);
  const notes = new Map<number, DetectedNote>();
  const size = Math.round(rate / 10);
  const block = new Float32Array(size);
  let pause = performance.now() + 30;
  const breathe = async (share: number): Promise<void> => {
    if (performance.now() < pause) return;
    onProgress(Math.min(1, share));
    await new Promise((r) => setTimeout(r));
    pause = performance.now() + 30;
  };

  // Etwas Stille am Ende, damit auch der letzte Ton sauber abschließt
  for (let at = 0; at < samples.length + rate / 4; at += size) {
    block.fill(0);
    block.set(samples.subarray(at, at + size));
    for (let i = 0; i < size; i++) block[i] *= gain;
    for (const e of analyzer.push(block, at / rate)) {
      if (e.type === 'on') notes.set(e.id, { midi: e.midi, start: Math.max(0, e.start), dur: 0 });
      else if (e.type === 'cancel') notes.delete(e.id);
      else {
        const n = notes.get(e.id);
        if (n && e.type === 'change') n.midi = e.midi;
        else if (n && e.type === 'off') n.dur = e.end - n.start;
      }
    }
    await breathe((0.85 * at) / samples.length);
  }
  const end = samples.length / rate;
  const found = [...notes.values()].filter((n) => n.start < end).map((n) => ({ ...n, dur: Math.max(0.05, n.dur || end - n.start) }));
  return refine(found, onsets, new AttackPitch(samples, rate, cfg), end, (share) => breathe(0.85 + 0.15 * share));
}

/**
 * Bestimmt den Ton eines Anschlags, während ältere Saiten noch klingen: Vom Spektrum nach dem
 * Anschlag wird das Spektrum davor abgezogen, übrig bleibt der neue Ton.
 */
class AttackPitch {
  private readonly size: number;
  private readonly hann: Float32Array;
  private readonly taper: Float64Array;
  private readonly corr: Autocorrelator;
  private readonly minTau: number;
  private readonly maxTau: number;

  constructor(private readonly x: Float32Array, private readonly rate: number, private readonly cfg: DetectorConfig) {
    this.size = Math.round(rate * (cfg.window === 4096 ? 0.12 : 0.093));
    this.minTau = Math.floor(rate / (440 * 2 ** ((cfg.maxMidi + 2 - 69) / 12)));
    this.maxTau = Math.ceil(rate / (440 * 2 ** ((cfg.minMidi - 1.5 - 69) / 12)));
    this.hann = Float32Array.from({ length: this.size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / this.size));
    this.corr = new Autocorrelator(this.size, this.maxTau + 2);
    this.taper = this.corr.run(this.hann).slice(0, this.maxTau + 2);
  }

  private spectrum(at: number): Float64Array {
    const start = Math.round(at * this.rate);
    return this.corr.power(this.hann.map((w, i) => w * (this.x[start + i] ?? 0))).slice();
  }

  /** `fresh` = Anteil des neuen Klangs an der Lautstärke nach dem Anschlag. */
  measure(onset: number): { midi: number; clarity: number; fresh: number } | null {
    const before = this.spectrum(onset - this.size / this.rate - 0.012);
    const after = this.spectrum(onset + 0.012);
    let total = 0;
    let rest = 0;
    for (let i = 0; i < after.length; i++) {
      total += after[i];
      after[i] = Math.max(0, after[i] - before[i]);
      rest += after[i];
    }
    if (total <= 0) return null;
    const r = this.corr.fromPower(after);
    const zero = r[0] / this.taper[0];
    const curve = this.taper.map((t, i) => r[i] / t / zero);
    const peak = firstPeak(curve, this.minTau, this.maxTau);
    if (!peak) return null;
    const midi = Math.round(69 + 12 * Math.log2(this.rate / peak.tau / 440));
    return midi < this.cfg.minMidi || midi > this.cfg.maxMidi ? null : { midi, clarity: peak.value, fresh: rest / total };
  }
}

/** Prüft jeden Anschlag nach: korrigiert Töne und ergänzt solche, die im Nachklang untergingen. */
async function refine(
  notes: DetectedNote[], onsets: number[], attack: AttackPitch, end: number, breathe: (share: number) => Promise<void>,
): Promise<DetectedNote[]> {
  const checked = notes.map((n) => ({ ...n }));
  for (const [i, t] of onsets.entries()) {
    await breathe(i / onsets.length);
    const m = attack.measure(t);
    if (!m || m.fresh < 0.3) continue;
    const n = checked.find((o) => Math.abs(o.start - t) < 0.03);
    if (n) {
      if (m.clarity > 0.8) n.midi = m.midi;
    } else if (m.clarity > 0.88) {
      checked.push({ midi: m.midi, start: t, dur: 0 });
    }
  }

  const out: DetectedNote[] = [];
  for (const n of checked.sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    // Gleicher Ton ohne neuen Anschlag: Er klingt weiter, nur eine andere Saite ist verstummt
    const same = last && last.midi === n.midi && n.start - last.start - last.dur < 0.25 && !onsets.some((t) => Math.abs(t - n.start) < 0.05);
    if (same) last.dur = n.start + n.dur - last.start;
    else out.push(n);
  }
  // Einstimmig: Jeder Ton endet spätestens, wenn der nächste beginnt
  out.forEach((n, i) => {
    const next = out[i + 1]?.start ?? end;
    n.dur = Math.max(0.05, Math.min(n.dur || 0.6, next - n.start));
  });
  return out;
}
