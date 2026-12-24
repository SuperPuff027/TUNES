import { describe, expect, it } from 'vitest';
import { wavHeaderInfo, sampleTake } from './helpers';
import { buildBackup, parseBackup } from '../src/storage/backup';

describe('Export und Import', () => {
  it('liefert Noten und Audio unverändert zurück', async () => {
    const take = sampleTake();
    const audio = new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'audio/wav' });
    const file = await buildBackup([take, { ...take, id: 'b', name: 'Ohne Ton', style: 'none' }], async (id) => (id === take.id ? audio : undefined));
    const back = await parseBackup(file);
    expect(back.map((b) => b.take)).toEqual([take, { ...take, id: 'b', name: 'Ohne Ton', style: 'none' }]);
    expect(new Uint8Array(await back[0].audio!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 250]));
    expect(back[1].audio).toBeNull();
  });
  it('lehnt fremde und beschädigte Dateien ab', async () => {
    await expect(parseBackup(new Blob(['hallo']))).rejects.toThrow('Keine gültige');
    const broken = { ...sampleTake(), root: 99 };
    await expect(buildBackup([broken], async () => undefined).then(parseBackup)).rejects.toThrow('beschädigte');
  });
  it('schreibt einen gültigen WAV-Kopf', async () => {
    expect(await wavHeaderInfo()).toEqual({ riff: 'RIFF', rate: 48000, bytes: 8 });
  });
});
