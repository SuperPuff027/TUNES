let ctx: AudioContext | null = null;

/** Ein gemeinsamer AudioContext; muss aus einer Nutzeraktion heraus gestartet werden. */
export async function audioContext(): Promise<AudioContext> {
  ctx ??= new AudioContext({ latencyHint: 'interactive' });
  if (ctx.state !== 'running') await ctx.resume();
  return ctx;
}

export const outputLatency = (c: AudioContext): number => c.outputLatency || c.baseLatency || 0;
