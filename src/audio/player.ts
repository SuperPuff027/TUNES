import { audioContext, outputLatency } from './context';
import { playAt, type Voice } from './synth';

export interface PlayEvent { midi: number; start: number; dur: number; level?: number }
export interface PlayHandlers { onTime(t: number): void; onEnd(): void }
export interface Playback { stop(): void }

/** Tonaufnahme mit unveränderter Tonhöhe; die Anzeige folgt der Uhr des Audios. */
export async function playRecording(blob: Blob, rate: number, h: PlayHandlers): Promise<Playback> {
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.preservesPitch = true;
  audio.playbackRate = rate;
  let raf = 0;
  let done = false;
  const finish = (): void => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    audio.pause();
    URL.revokeObjectURL(url);
    h.onEnd();
  };
  audio.addEventListener('ended', finish);
  audio.addEventListener('error', finish);
  const frame = (): void => { h.onTime(audio.currentTime); raf = requestAnimationFrame(frame); };
  try {
    await audio.play();
  } catch (e) {
    finish();
    throw e;
  }
  if (!done) frame();
  return { stop: finish };
}

/** Spielt die Noten selbst, z. B. im eingerasteten Timing. */
export async function playNotes(notes: PlayEvent[], rate: number, h: PlayHandlers): Promise<Playback> {
  const ctx = await audioContext();
  const zero = ctx.currentTime + 0.1;
  const voices = new Set<Voice>();
  const end = notes.reduce((t, n) => Math.max(t, n.start + n.dur), 0) + 0.2;
  let next = 0;
  let raf = 0;
  let done = false;
  const schedule = (): void => {
    while (next < notes.length && zero + notes[next].start / rate < ctx.currentTime + 0.4) {
      const n = notes[next++];
      const v = playAt(ctx, n.midi, Math.max(zero + n.start / rate, ctx.currentTime), n.dur / rate, n.level);
      voices.add(v);
      v.done(() => voices.delete(v));
    }
  };
  const timer = window.setInterval(schedule, 60);
  const finish = (): void => {
    if (done) return;
    done = true;
    clearInterval(timer);
    cancelAnimationFrame(raf);
    voices.forEach((v) => v.stop());
    h.onEnd();
  };
  const frame = (): void => {
    const t = (ctx.currentTime - outputLatency(ctx) - zero) * rate;
    if (t > end) return finish();
    h.onTime(t);
    raf = requestAnimationFrame(frame);
  };
  schedule();
  frame();
  return { stop: finish };
}
