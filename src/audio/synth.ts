import { midiToFreq } from '../music/notes';
import { audioContext } from './context';
import { pluck } from './pluck';

const buffers = new Map<number, AudioBuffer>();

function bufferFor(ctx: AudioContext, midi: number): AudioBuffer {
  let b = buffers.get(midi);
  if (!b) {
    const data = pluck(midiToFreq(midi), ctx.sampleRate, 2.5);
    b = ctx.createBuffer(1, data.length, ctx.sampleRate);
    b.copyToChannel(data, 0);
    buffers.set(midi, b);
  }
  return b;
}

export interface Voice { stop(): void }

export function playAt(ctx: AudioContext, midi: number, when: number, dur: number, level = 0.5): Voice {
  const src = new AudioBufferSourceNode(ctx, { buffer: bufferFor(ctx, midi) });
  const gain = new GainNode(ctx, { gain: level });
  const end = when + Math.min(dur, 2.4);
  gain.gain.setValueAtTime(level, end);
  gain.gain.exponentialRampToValueAtTime(0.001, end + 0.08);
  src.connect(gain).connect(ctx.destination);
  src.start(when);
  src.stop(end + 0.1);
  return { stop: () => src.stop() };
}

let current: Voice | null = null;
export async function playNote(midi: number): Promise<void> {
  const ctx = await audioContext();
  current?.stop();
  current = playAt(ctx, midi, ctx.currentTime + 0.005, 1.6);
}

/** Akkord von tief nach hoch angestrichen. */
export async function strum(midis: number[]): Promise<void> {
  const ctx = await audioContext();
  current?.stop();
  const voices = midis.map((m, i) => playAt(ctx, m, ctx.currentTime + 0.01 + i * 0.03, 2, 0.28));
  current = { stop: () => voices.forEach((v) => v.stop()) };
}

/** Spielt Klicks im Tempo und meldet jeden Schlag für die Anzeige. */
export class Metronome {
  private timer = 0;
  private beat = 0;
  constructor(private readonly ctx: AudioContext, readonly start: number, private readonly bpm: number, private readonly onBeat: (n: number) => void) {
    const tick = (): void => {
      for (;;) {
        const at = this.start + (this.beat * 60) / this.bpm;
        if (at > ctx.currentTime + 0.12) return;
        this.click(at, this.beat % 4 === 0);
        const n = this.beat++;
        setTimeout(() => { if (this.timer) this.onBeat(n); }, Math.max(0, (at - ctx.currentTime) * 1000));
      }
    };
    this.timer = window.setInterval(tick, 25);
    tick();
  }

  private click(at: number, accent: boolean): void {
    const osc = new OscillatorNode(this.ctx, { frequency: accent ? 2400 : 1800, type: 'triangle' });
    const gain = new GainNode(this.ctx, { gain: 0 });
    gain.gain.setValueAtTime(accent ? 0.5 : 0.3, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.03);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(at);
    osc.stop(at + 0.04);
  }

  stop(): void { clearInterval(this.timer); this.timer = 0; }
}
