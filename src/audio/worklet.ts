import { StreamAnalyzer, type DetectorConfig, type NoteEvent } from './tracker';

/** Globale Namen des AudioWorklets; in der DOM-Bibliothek fehlen sie. */
declare const currentTime: number;
declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort }

export type ToWorklet = { type: 'record'; at: number } | { type: 'stop' };
export type FromWorklet =
  | { type: 'note'; event: NoteEvent }
  | { type: 'level'; rms: number }
  | { type: 'started'; at: number }
  | { type: 'pcm'; data: Float32Array }
  | { type: 'stopped' };

const CHUNK = 8192;

class PitchProcessor extends AudioWorkletProcessor {
  private analyzer: StreamAnalyzer;
  private recordAt = -1;
  private recording = false;
  private running = true;
  private chunk = new Float32Array(CHUNK);
  private fill = 0;
  private blocks = 0;
  private mono = new Float32Array(128);

  constructor(options: { processorOptions: DetectorConfig }) {
    super();
    this.analyzer = new StreamAnalyzer(sampleRate, options.processorOptions);
    this.port.onmessage = (e: MessageEvent<ToWorklet>) => {
      if (e.data.type === 'record') this.recordAt = e.data.at;
      else this.finish();
    };
  }

  private send(msg: FromWorklet, transfer: Transferable[] = []): void { this.port.postMessage(msg, transfer); }

  private finish(): void {
    for (const event of this.analyzer.tracker.flush(currentTime)) this.send({ type: 'note', event });
    if (this.recording && this.fill) {
      const data = this.chunk.slice(0, this.fill);
      this.send({ type: 'pcm', data }, [data.buffer]);
    }
    this.running = false;
    this.send({ type: 'stopped' });
  }

  process(inputs: Float32Array[][]): boolean {
    if (!this.running) return false;
    const channels = inputs[0] ?? [];
    const size = channels[0]?.length ?? 128;
    if (this.mono.length !== size) this.mono = new Float32Array(size);
    const mono = this.mono;
    mono.fill(0);
    for (const ch of channels) for (let i = 0; i < size; i++) mono[i] += ch[i] / channels.length;

    if (this.recordAt >= 0 && !this.recording && currentTime >= this.recordAt) {
      this.recording = true;
      this.send({ type: 'started', at: currentTime });
    }
    if (this.recording) {
      for (let i = 0; i < size; i++) {
        this.chunk[this.fill++] = mono[i];
        if (this.fill === CHUNK) {
          const data = this.chunk;
          this.send({ type: 'pcm', data }, [data.buffer]);
          this.chunk = new Float32Array(CHUNK);
          this.fill = 0;
        }
      }
    }
    for (const event of this.analyzer.push(mono, currentTime)) this.send({ type: 'note', event });
    if (++this.blocks % 24 === 0) this.send({ type: 'level', rms: this.analyzer.rms });
    return true;
  }
}

registerProcessor('tunes-pitch', PitchProcessor);
