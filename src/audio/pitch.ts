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

    // Höchster Punkt jedes positiven Abschnitts nach dem ersten Nulldurchgang
    const peaks: number[] = [];
    let tau = 1;
    while (tau < maxTau && nsdf[tau] > 0) tau++;
    let best = -1;
    for (; tau < maxTau; tau++) {
      if (nsdf[tau] > 0) {
        if (nsdf[tau] > nsdf[tau - 1] && nsdf[tau] >= nsdf[tau + 1] && (best < 0 || nsdf[tau] > nsdf[best])) best = tau;
      } else if (best >= 0) {
        peaks.push(best);
        best = -1;
      }
    }
    if (best >= 0) peaks.push(best);

    let top = 0;
    for (const p of peaks) top = Math.max(top, nsdf[p]);
    // Der erste fast gleich hohe Gipfel ist die Grundperiode, spätere sind Vielfache davon.
    const pick = peaks.find((p) => nsdf[p] >= PEAK_THRESHOLD * top);
    if (pick === undefined || pick < minTau) return { freq: 0, clarity: 0 };

    const a = nsdf[pick - 1];
    const b = nsdf[pick];
    const c = nsdf[pick + 1];
    const curve = a - 2 * b + c;
    const shift = curve < 0 ? (0.5 * (a - c)) / curve : 0;
    return { freq: this.sampleRate / (pick + shift), clarity: Math.min(1, b - 0.25 * (a - c) * shift) };
  }
}
