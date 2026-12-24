import { vi } from 'vitest';
import type { Take } from '../src/music/take';

vi.mock('../src/audio/worklet.ts?worker&url', () => ({ default: '' }));

export const sampleTake = (): Take => ({
  id: 'a-1', name: 'Riff „Ä“', createdAt: 1, duration: 2, tuning: 'standard', frets: 22, style: 'metal', scale: 'phrygian',
  root: 4, bpm: 90, snap: '8', gridOffset: 0.1, notes: [{ midi: 43, start: 0.1, dur: 0.4, string: 0, fret: 3 }],
});

export async function wavHeaderInfo(): Promise<{ riff: string; rate: number; bytes: number }> {
  const { wavBlob } = await import('../src/audio/mic');
  const v = new DataView(await wavBlob([new Int16Array([1, 2]), new Int16Array([3, 4])], 48000).arrayBuffer());
  return { riff: String.fromCharCode(...new Uint8Array(v.buffer, 0, 4)), rate: v.getUint32(24, true), bytes: v.getUint32(40, true) };
}
