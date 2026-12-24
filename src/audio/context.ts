let ctx: AudioContext | null = null;

/**
 * Nur Safari: „playback“ spielt auch bei stummgeschaltetem iPhone und über den lauten Lautsprecher,
 * fürs Mikrofon ist „play-and-record“ nötig.
 */
export function setAudioSession(type: 'playback' | 'play-and-record'): void {
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) try { session.type = type; } catch { /* ältere Versionen kennen nicht jeden Typ */ }
}
setAudioSession('playback');

/** Ein gemeinsamer AudioContext; muss aus einer Nutzeraktion heraus gestartet werden. */
export async function audioContext(): Promise<AudioContext> {
  ctx ??= new AudioContext({ latencyHint: 'interactive' });
  if (ctx.state !== 'running') await ctx.resume();
  return ctx;
}

export const outputLatency = (c: AudioContext): number => c.outputLatency || c.baseLatency || 0;
