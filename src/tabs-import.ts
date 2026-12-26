import { importer, midi, type model } from '@coderline/alphatab/core';
import type { Tab, TabBeat, TabTrack } from './music/tab';

const TICKS = 960;

/** Guitar Pro (3 bis 8) und MusicXML. Wiederholungen werden ausgeschrieben, wie sie klingen. */
export function readScore(data: Uint8Array, fileName: string): Tab {
  let score: model.Score;
  try {
    score = importer.ScoreLoader.loadScoreFromBytes(data);
  } catch {
    throw new Error('Diese Datei lässt sich nicht lesen. Geeignet sind PDF, Guitar Pro (.gp, .gpx, .gp5, .gp4, .gp3) und MusicXML.');
  }
  const generator = new midi.MidiFileGenerator(score, null, new midi.AlphaSynthMidiFileHandler(new midi.MidiFile()));
  generator.generate();
  const played = generator.tickLookup.masterBars;
  const tempo: Tab['tempo'] = [];
  for (const bar of played) for (const c of bar.tempoChanges) {
    const at = c.tick / TICKS;
    if (tempo[tempo.length - 1]?.at === at) tempo.pop();
    if (tempo[tempo.length - 1]?.bpm !== c.tempo) tempo.push({ at, bpm: c.tempo });
  }

  const tracks: TabTrack[] = [];
  for (const track of score.tracks) for (const staff of track.staves) {
    const strings = staff.tuning.length;
    if (staff.isPercussion || strings < 4 || strings > 9) continue;
    const beats = new Map<number, TabBeat>();
    for (const slot of played) for (const voice of staff.bars[slot.masterBar.index]?.voices ?? []) for (const b of voice.beats) {
      if (b.isEmpty) continue;
      const at = (slot.start + b.playbackStart) / TICKS;
      const beat = beats.get(at) ?? { at, dur: b.playbackDuration / TICKS, notes: [] };
      for (const n of b.notes) {
        if (!n.isStringed || beat.notes.some((x) => x.string === n.string - 1)) continue;
        beat.notes.push({ string: n.string - 1, fret: n.fret, ...(n.isDead ? { dead: true } : {}), ...(n.isTieDestination ? { tie: true } : {}) });
      }
      beats.set(at, beat);
    }
    const list = [...beats.values()].sort((a, b) => a.at - b.at);
    if (!list.some((b) => b.notes.length)) continue;
    list.forEach((b, i) => { if (list[i + 1]) b.dur = Math.max(0.01, list[i + 1].at - b.at); });
    tracks.push({ name: track.name.trim() || `Spur ${tracks.length + 1}`, tuning: [...staff.tuning].reverse().map((m) => m + staff.capo), beats: list });
  }
  if (!tracks.length) throw new Error('In dieser Datei ist keine Gitarren- oder Bass-Spur mit Tabs.');
  return {
    id: crypto.randomUUID(), createdAt: Date.now(), own: false,
    name: ([score.artist, score.title].filter((x) => x.trim()).join(' – ') || fileName.replace(/\.[^.]+$/, '')).slice(0, 80),
    tempo: tempo.length ? tempo : [{ at: 0, bpm: score.tempo || 120 }],
    bars: played.map((b) => b.start / TICKS), tracks,
  };
}
