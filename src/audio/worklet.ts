import { StreamAnalyzer, type DetectorConfig, type NoteEvent } from './tracker';

/** Globale Namen des AudioWorklets; in der DOM-Bibliothek fehlen sie. */
declare const currentTime: number;
declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort }

/** Jede Nachricht an den Prozessor beendet ihn. */
export type FromWorklet = { type: 'note'; event: NoteEvent } | { type: 'level'; rms: number } | { type: 'stopped' };

class PitchProcessor extends AudioWorkletProcessor {
  private analyzer: StreamAnalyzer;
  private running = true;
  private blocks = 0;
  private mono = new Float32Array(128);

  constructor(options: { processorOptions: DetectorConfig }) {
    super();
    this.analyzer = new StreamAnalyzer(sampleRate, options.processorOptions);
    this.port.onmessage = () => {
      for (const event of this.analyzer.tracker.flush(currentTime)) this.send({ type: 'note', event });
      this.running = false;
      this.send({ type: 'stopped' });
    };
  }

  private send(msg: FromWorklet): void { this.port.postMessage(msg); }

  process(inputs: Float32Array[][]): boolean {
    if (!this.running) return false;
    const channels = inputs[0] ?? [];
    const size = channels[0]?.length ?? 128;
    if (this.mono.length !== size) this.mono = new Float32Array(size);
    const mono = this.mono;
    mono.fill(0);
    for (const ch of channels) for (let i = 0; i < size; i++) mono[i] += ch[i] / channels.length;
    for (const event of this.analyzer.push(mono, currentTime)) this.send({ type: 'note', event });
    if (++this.blocks % 24 === 0) this.send({ type: 'level', rms: this.analyzer.rms });
    return true;
  }
}

registerProcessor('tunes-pitch', PitchProcessor);
