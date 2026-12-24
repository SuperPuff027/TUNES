import workletUrl from './worklet.ts?worker&url';
import { audioContext, setAudioSession } from './context';
import type { DetectorConfig, NoteEvent } from './tracker';
import type { FromWorklet } from './worklet';

export interface MicHandlers {
  onNote(event: NoteEvent): void;
  onLevel(rms: number): void;
  onLost(): void;
}

let modulesLoaded: Promise<void> | null = null;

/** Eine Mikrofonsitzung mit laufender Tonerkennung. */
export class MicSession {
  private resolveStop: (() => void) | null = null;

  private constructor(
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
      const session = new MicSession(stream, source, node, sink);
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
    else this.resolveStop?.();
  }

  async stop(): Promise<void> {
    // Zeitgrenze, falls das System den AudioContext bereits angehalten hat
    await new Promise<void>((resolve) => {
      this.resolveStop = resolve;
      this.node.port.postMessage('stop');
      setTimeout(resolve, 1000);
    });
    this.source.disconnect();
    this.node.disconnect();
    this.sink.disconnect();
    this.stream.getTracks().forEach((t) => t.stop());
    setAudioSession('playback');
  }
}
