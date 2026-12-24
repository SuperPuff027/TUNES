import { PitchDetector } from './pitch';

export interface DetectorConfig {
  /** Fenster in Werten bei 48 kHz: 2048, für tiefe Stimmungen 4096. */
  window: 2048 | 4096;
  minMidi: number;
  maxMidi: number;
  /** Lautstärkeschwelle (RMS). */
  gate: number;
}

export type NoteEvent =
  | { type: 'on'; id: number; midi: number; start: number }
  /** Kurz nach dem Anschlag korrigierte Tonhöhe. */
  | { type: 'change'; id: number; midi: number }
  | { type: 'off'; id: number; end: number }
  /** Kurzer, gleitender Klang: war keine Note, z. B. Sprache. */
  | { type: 'cancel'; id: number };

export interface Frame { t: number; rms: number; hf: number; freq: number; clarity: number }

const MIN_CLARITY = 0.9;
const STABLE = 0.3; // Halbtöne
/** Größte Schwankung über vier Messungen beim Notenbeginn; Sprache gleitet stärker. */
const START_SPREAD = 0.2;
const YOUNG = 0.15;
const isOvertoneJump = (d: number): boolean => [12, 19, 24, 28, -12, -19, -24].includes(d);

/** Macht aus einzelnen Messungen Noten: Anschlag, stabile Tonhöhe, Ende. */
export class NoteTracker {
  private history: { rms: number; hf: number }[] = [];
  private pending = -1;
  private ignoreUntil = 0;
  private lastOnset = -1;
  private cand: { mean: number; count: number; start: number; misses: number; recent: number[] } | null = null;
  private active: { id: number; midi: number; start: number; lastGood: number; lo: number; hi: number } | null = null;
  private nextId = 1;
  private floor = 0;
  /** Meldet jeden Anschlag, auch wenn daraus keine Note wird. */
  onOnset: ((t: number) => void) | null = null;

  constructor(private readonly cfg: DetectorConfig, private readonly hop: number, private readonly windowDur: number) {}

  get level(): number { return this.floor; }

  push(f: Frame): NoteEvent[] {
    const out: NoteEvent[] = [];
    const gate = Math.max(this.cfg.gate, this.floor * 2.5);
    const loud = f.rms > gate;

    if (loud && this.isOnset(f)) {
      this.pending = f.t - this.hop;
      this.onOnset?.(this.pending);
      this.lastOnset = f.t;
      this.ignoreUntil = f.t + this.windowDur * 0.55;
      this.cand = null;
    }
    this.history.push({ rms: f.rms, hf: f.hf });
    if (this.history.length > 5) this.history.shift();

    const good = loud && f.clarity >= MIN_CLARITY && f.freq > 0;
    const p = good ? 69 + 12 * Math.log2(f.freq / 440) : NaN;
    const inRange = good && p > this.cfg.minMidi - 0.6 && p < this.cfg.maxMidi + 0.6;

    if (inRange && f.t >= this.ignoreUntil) {
      if (this.cand && Math.abs(p - this.cand.mean) < STABLE) {
        this.cand.count++;
        this.cand.mean += (p - this.cand.mean) / Math.min(this.cand.count, 6);
        this.cand.misses = 0;
        this.cand.recent = [...this.cand.recent.slice(-3), p];
      } else {
        this.cand = { mean: p, count: 1, start: f.t - this.hop, misses: 0, recent: [p] };
      }
    } else if (this.cand && ++this.cand.misses > 1) {
      this.cand = null;
    }

    if (this.active && inRange) {
      const d = Math.round(p - this.active.midi);
      if (Math.abs(p - this.active.midi) < 1 || isOvertoneJump(d)) this.active.lastGood = f.t;
      if (this.pending < 0 && Math.abs(p - this.active.midi) < 1) {
        this.active.lo = Math.min(this.active.lo, p);
        this.active.hi = Math.max(this.active.hi, p);
      }
    }

    const c = this.cand;
    if (c) {
      const midi = Math.round(c.mean);
      const steady = Math.max(...c.recent) - Math.min(...c.recent) < START_SPREAD;
      if (this.pending >= 0) {
        if (c.count >= 4 && steady) {
          this.end(out, this.pending);
          this.begin(out, midi, this.pending, f.t);
        }
      } else if (this.active) {
        if (c.count >= 5 && steady && Math.abs(c.mean - this.active.midi) > 0.65) {
          const young = f.t - this.active.start < YOUNG + this.windowDur;
          if (young) {
            this.active.midi = midi;
            this.active.lastGood = f.t;
            out.push({ type: 'change', id: this.active.id, midi });
          } else if (!isOvertoneJump(midi - this.active.midi)) {
            this.end(out, c.start, true);
            this.begin(out, midi, c.start, f.t);
          }
        }
      } else if (c.count >= 8 && steady) {
        this.begin(out, midi, c.start, f.t);
      }
    }

    if (this.pending >= 0 && f.t - this.pending > 0.3) this.pending = -1;
    if (this.active && f.t - this.active.lastGood > 0.12) this.end(out, this.active.lastGood);

    // Raumgeräusch mitführen, solange nichts klingt
    if (!this.active && f.clarity < 0.8) this.floor = Math.min(0.02, this.floor + (f.rms - this.floor) * 0.02);
    return out;
  }

  flush(t: number): NoteEvent[] {
    const out: NoteEvent[] = [];
    this.end(out, t);
    this.pending = -1;
    this.cand = null;
    return out;
  }

  private isOnset(f: Frame): boolean {
    if (this.lastOnset >= 0 && f.t - this.lastOnset < 0.07) return false;
    if (!this.history.length) return true;
    const rms = Math.min(...this.history.map((h) => h.rms));
    const hf = Math.min(...this.history.map((h) => h.hf));
    return f.rms > 1.5 * rms + 0.001 || (f.hf > 2.2 * hf && f.hf > 0.05 * f.rms);
  }

  private begin(out: NoteEvent[], midi: number, start: number, now: number): void {
    const id = this.nextId++;
    this.active = { id, midi, start, lastGood: now, lo: Infinity, hi: -Infinity };
    this.pending = -1;
    out.push({ type: 'on', id, midi, start });
  }

  private end(out: NoteEvent[], t: number, legato = false): void {
    if (!this.active) return;
    const { id, start, lo, hi } = this.active;
    const gliding = !legato && t - start < 0.25 && hi - lo > 0.6;
    out.push(gliding ? { type: 'cancel', id } : { type: 'off', id, end: Math.max(t, start + 0.05) });
    this.active = null;
  }
}

/** Nimmt einen Tonstrom in beliebigen Blöcken an und liefert Notenereignisse. */
export class StreamAnalyzer {
  private readonly factor: number;
  private readonly rate: number;
  private readonly ring: Float32Array;
  private readonly ordered: Float32Array;
  private readonly hopSize: number;
  private readonly rmsSize: number;
  private readonly detector: PitchDetector;
  private readonly fir: Float32Array;
  private readonly firState: Float32Array;
  private firPos = 0;
  private phase = 0;
  private write = 0;
  private sinceHop = 0;
  readonly tracker: NoteTracker;
  rms = 0;

  constructor(private readonly sampleRate: number, cfg: DetectorConfig) {
    // Auf rund 24 kHz reduzieren: ein Viertel der Rechenzeit, Grundtöne bleiben genau genug
    this.factor = Math.max(1, Math.round(sampleRate / 24000));
    this.rate = sampleRate / this.factor;
    const size = Math.round(((cfg.window / 48000) * this.rate) / 2) * 2;
    this.ring = new Float32Array(size);
    this.ordered = new Float32Array(size);
    this.hopSize = Math.round(this.rate * 0.0107);
    this.rmsSize = this.hopSize * 2;
    const lo = 440 * 2 ** ((cfg.minMidi - 1.5 - 69) / 12);
    const hi = 440 * 2 ** ((cfg.maxMidi + 2 - 69) / 12);
    this.detector = new PitchDetector(this.rate, size, lo, hi);
    this.tracker = new NoteTracker(cfg, this.hopSize / this.rate, size / this.rate);
    this.fir = lowpass(this.factor);
    this.firState = new Float32Array(this.fir.length);
  }

  /** `start` = Zeit des ersten Werts in Sekunden. */
  push(block: Float32Array, start: number): NoteEvent[] {
    const events: NoteEvent[] = [];
    const { fir, firState } = this;
    const taps = fir.length;
    for (let i = 0; i < block.length; i++) {
      firState[this.firPos] = block[i];
      this.firPos = (this.firPos + 1) % taps;
      if (++this.phase < this.factor) continue;
      this.phase = 0;
      let y = 0;
      for (let k = 0, j = this.firPos; k < taps; k++) {
        y += fir[k] * firState[j];
        if (++j === taps) j = 0;
      }
      this.ring[this.write] = y;
      this.write = (this.write + 1) % this.ring.length;
      if (++this.sinceHop >= this.hopSize) {
        this.sinceHop = 0;
        events.push(...this.analyse(start + (i + 1) / this.sampleRate));
      }
    }
    return events;
  }

  private analyse(t: number): NoteEvent[] {
    const { ring, ordered, write } = this;
    ordered.set(ring.subarray(write), 0);
    ordered.set(ring.subarray(0, write), ring.length - write);
    let mean = 0;
    for (const v of ordered) mean += v;
    mean /= ordered.length;
    for (let i = 0; i < ordered.length; i++) ordered[i] -= mean;
    let e = 0;
    let h = 0;
    for (let i = ordered.length - this.rmsSize; i < ordered.length; i++) {
      e += ordered[i] * ordered[i];
      const d = ordered[i] - ordered[i - 1];
      h += d * d;
    }
    this.rms = Math.sqrt(e / this.rmsSize);
    const { freq, clarity } = this.rms > 0.0005 ? this.detector.detect(ordered) : { freq: 0, clarity: 0 };
    return this.tracker.push({ t, rms: this.rms, hf: Math.sqrt(h / this.rmsSize), freq, clarity });
  }
}

/** Kurzes Tiefpassfilter gegen Aliasing beim Reduzieren der Abtastrate. */
function lowpass(factor: number): Float32Array {
  if (factor === 1) return new Float32Array([1]);
  const taps = 8 * factor + 1;
  const mid = (taps - 1) / 2;
  const cut = 0.42 / factor;
  const h = new Float32Array(taps);
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const x = i - mid;
    const sinc = x === 0 ? 2 * cut : Math.sin(2 * Math.PI * cut * x) / (Math.PI * x);
    h[i] = sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (taps - 1)));
    sum += h[i];
  }
  return h.map((v) => v / sum);
}
