import { Autocorrelator } from './fft';

/**
 * Tonhöhenerkennung nach dem McLeod-Verfahren (normierte Differenzfunktion).
 * Rein rechnerisch, ohne Web-Audio, damit sie im AudioWorklet und in Tests gleich läuft.
 */
export interface Pitch { freq: number; clarity: number }

const PEAK_THRESHOLD = 0.93;

export class PitchDetector {
  private readonly nsdf: Float32Array;
  private readonly maxTau: number;
  private readonly minTau: number;
  private readonly correlator: Autocorrelator;

  constructor(private readonly sampleRate: number, size: number, minFreq: number, maxFreq: number) {
    this.maxTau = Math.min(Math.ceil(sampleRate / minFreq) + 2, Math.floor(size * 0.6));
    this.minTau = Math.max(2, Math.floor(sampleRate / maxFreq) - 1);
    this.correlator = new Autocorrelator(size, this.maxTau);
    this.nsdf = new Float32Array(this.maxTau + 1);
  }

  detect(x: Float32Array): Pitch {
    const { nsdf, maxTau, minTau } = this;
    const n = x.length;
    let energy = 0;
    for (let i = 0; i < n; i++) energy += x[i] * x[i];
    if (energy < 1e-9) return { freq: 0, clarity: 0 };

    const r = this.correlator.run(x);
    let m = 2 * energy;
    for (let tau = 0; tau <= maxTau; tau++) {
      if (tau > 0) m -= x[tau - 1] * x[tau - 1] + x[n - tau] * x[n - tau];
      nsdf[tau] = m > 1e-12 ? (2 * r[tau]) / m : 0;
    }

    const peak = firstPeak(nsdf, minTau, maxTau);
    return peak ? { freq: this.sampleRate / peak.tau, clarity: Math.min(1, peak.value) } : { freq: 0, clarity: 0 };
  }
}

/** Grundperiode einer normierten Autokorrelation, zwischen den Werten interpoliert. */
export function firstPeak(curve: ArrayLike<number>, minTau: number, maxTau: number): { tau: number; value: number } | null {
  // Höchster Punkt jedes positiven Abschnitts nach dem ersten Nulldurchgang
  const peaks: number[] = [];
  let tau = 1;
  while (tau < maxTau && curve[tau] > 0) tau++;
  let best = -1;
  for (; tau < maxTau; tau++) {
    if (curve[tau] > 0) {
      if (curve[tau] > curve[tau - 1] && curve[tau] >= curve[tau + 1] && (best < 0 || curve[tau] > curve[best])) best = tau;
    } else if (best >= 0) {
      peaks.push(best);
      best = -1;
    }
  }
  if (best >= 0) peaks.push(best);

  let top = 0;
  for (const p of peaks) top = Math.max(top, curve[p]);
  // Der erste fast gleich hohe Gipfel ist die Grundperiode, spätere sind Vielfache davon.
  const pick = peaks.find((p) => curve[p] >= PEAK_THRESHOLD * top);
  if (pick === undefined || pick < minTau) return null;

  const a = curve[pick - 1];
  const b = curve[pick];
  const c = curve[pick + 1];
  const bend = a - 2 * b + c;
  const shift = bend < 0 ? (0.5 * (a - c)) / bend : 0;
  return { tau: pick + shift, value: b - 0.25 * (a - c) * shift };
}
