import workletUrl from './worklet.ts?worker&url';
import { audioContext, setAudioSession } from './context';
import type { DetectorConfig, NoteEvent } from './tracker';
import type { FromWorklet, ToWorklet } from './worklet';

export interface MicHandlers {
  onNote(event: NoteEvent): void;
  onLevel(rms: number): void;
  onLost(): void;
}

export interface Capture { startedAt: number; duration: number; wav: Blob | null }

let modulesLoaded: Promise<void> | null = null;

/** Eine Mikrofonsitzung: Erkennung und, wenn gewünscht, die Tonaufnahme. */
export class MicSession {
  private pcm: Int16Array<ArrayBuffer>[] = [];
  private startedAt = -1;
  private resolveStop: (() => void) | null = null;

  private constructor(
    readonly ctx: AudioContext,
    private readonly stream: MediaStream,
    private readonly source: MediaStreamAudioSourceNode,
    private readonly node: AudioWorkletNode,
    private readonly sink: GainNode,
  ) {}

  static async open(cfg: DetectorConfig, handlers: MicHandlers): Promise<MicSession> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure');
    setAudioSession('play-and-record');
    // Safari startet Audio nur direkt aus dem Tippen heraus, also noch vor der Mikrofonfrage
    audioContext().catch(() => undefined);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      setAudioSession('playback');
      throw e;
    }
    try {
      const ctx = await audioContext();
      modulesLoaded ??= ctx.audioWorklet.addModule(workletUrl).catch((e: unknown) => { modulesLoaded = null; throw e; });
      await modulesLoaded;
      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'tunes-pitch', { processorOptions: cfg });
      const sink = new GainNode(ctx, { gain: 0 }); // hält den Knoten aktiv, ohne das Mikrofon hörbar zu machen
      source.connect(node).connect(sink).connect(ctx.destination);
      const session = new MicSession(ctx, stream, source, node, sink);
      node.port.onmessage = (e: MessageEvent<FromWorklet>) => session.receive(e.data, handlers);
      stream.getAudioTracks()[0].addEventListener('ended', () => handlers.onLost());
      return session;
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      setAudioSession('playback');
      throw e;
    }
  }

  private receive(msg: FromWorklet, handlers: MicHandlers): void {
    if (msg.type === 'note') handlers.onNote(msg.event);
    else if (msg.type === 'level') handlers.onLevel(msg.rms);
    else if (msg.type === 'started') this.startedAt = msg.at;
    else if (msg.type === 'pcm') this.pcm.push(toInt16(msg.data));
    else this.resolveStop?.();
  }

  private post(msg: ToWorklet): void { this.node.port.postMessage(msg); }

  /** Beginnt die Tonaufnahme zum angegebenen Zeitpunkt des AudioContext. */
  record(at: number): void { this.post({ type: 'record', at }); }

  async stop(): Promise<Capture> {
    // Zeitgrenze, falls das System den AudioContext bereits angehalten hat
    await new Promise<void>((resolve) => {
      this.resolveStop = resolve;
      this.post({ type: 'stop' });
      setTimeout(resolve, 1000);
    });
    this.source.disconnect();
    this.node.disconnect();
    this.sink.disconnect();
    this.stream.getTracks().forEach((t) => t.stop());
    setAudioSession('playback');
    const samples = this.pcm.reduce((n, c) => n + c.length, 0);
    return {
      startedAt: this.startedAt,
      duration: samples / this.ctx.sampleRate,
      wav: samples ? wavBlob(this.pcm, this.ctx.sampleRate) : null,
    };
  }
}

function toInt16(data: Float32Array): Int16Array<ArrayBuffer> {
  const out = new Int16Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = Math.max(-1, Math.min(1, data[i])) * 32767;
  return out;
}

export function wavBlob(chunks: Int16Array<ArrayBuffer>[], sampleRate: number): Blob {
  const bytes = chunks.reduce((n, c) => n + c.byteLength, 0);
  const h = new DataView(new ArrayBuffer(44));
  const text = (at: number, s: string): void => { for (let i = 0; i < s.length; i++) h.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); h.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt ');
  h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, sampleRate, true); h.setUint32(28, sampleRate * 2, true);
  h.setUint16(32, 2, true); h.setUint16(34, 16, true);
  text(36, 'data'); h.setUint32(40, bytes, true);
  return new Blob([h.buffer as ArrayBuffer, ...chunks], { type: 'audio/wav' });
}
