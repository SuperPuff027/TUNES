import { toInt16, wavBlob } from './wav';

export const MAX_MINUTES = 5;
const RATE = 44100;

export interface AudioFile { samples: Float32Array; rate: number; duration: number; wav: Blob }

/** Länge laut Dateikopf, ohne die ganze Datei zu entpacken; NaN, wenn der Browser sie nicht nennt. */
function readDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (d: number): void => { clearTimeout(timer); audio.removeAttribute('src'); URL.revokeObjectURL(url); resolve(d); };
    const timer = setTimeout(() => done(NaN), 2500);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(NaN);
    audio.src = url;
  });
}

/**
 * Liest jede Audiodatei, die der Browser kennt (MP3, M4A, WAV, …), und legt sie als Mono-WAV ab.
 * So passen Ton und erkannte Zeiten exakt zusammen, und der Export lässt sich überall öffnen.
 */
export async function readAudioFile(file: File): Promise<AudioFile> {
  const tooLong = new Error(`Die Datei ist länger als ${MAX_MINUTES} Minuten. Kürze sie bitte vorher.`);
  if ((await readDuration(file)) > MAX_MINUTES * 60 + 1 || file.size > 120e6) throw tooLong;
  let buffer: AudioBuffer;
  try {
    buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error('Diese Datei lässt sich nicht lesen. Geeignet sind zum Beispiel MP3, M4A und WAV.');
  }
  if (buffer.duration > MAX_MINUTES * 60 + 1) throw tooLong;
  const samples = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < samples.length; i++) samples[i] += data[i] / buffer.numberOfChannels;
  }
  return { samples, rate: buffer.sampleRate, duration: buffer.duration, wav: wavBlob([toInt16(samples)], buffer.sampleRate) };
}
