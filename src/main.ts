import './style.css';
import { detectNotes } from './audio/detect';
import { readAudioFile } from './audio/file';
import { playNotes, playRecording, type Playback } from './audio/player';
import { playNote, strum } from './audio/synth';
import type { DetectorConfig } from './audio/tracker';
import { ALL_CHORDS, CHORD_TYPES, chordKey, inScale, chordTones, chordsContaining, chordsWithTone, nextChords, recognizeChord, type Chord } from './music/chords';
import { choosePosition, togglePosition, type BoardView, type Position } from './music/fretboard';
import { simpleGrips, withSimpleGrips, type Grip } from './music/grips';
import { fittingChords, impliedRoot, pickVaried } from './music/harmony';
import { MOODS, effect, mood } from './music/moods';
import { GENRES } from './data/genres';
import { LEARN_GROUPS } from './data/learnScales';
import { TabsMode } from './modes/tabs';
import { TUNINGS, localName, mod12, parseIntervals, tuningById } from './music/notes';
import { scaleShapes, type ScaleShape } from './music/shapes';
import { NO_STYLE, SCALES, STYLES, buildScale, isForeign, makeScale, scaleFor, styleById, suggestRoots, type Scale } from './music/scales';
import { isIOS, isInstalled } from './platform';
import { SNAPS, quantize, type Snap, type Take, type TakeNote } from './music/take';
import { voicingsByPosition, type Voicing } from './music/voicings';
import { buildBackup, parseBackup } from './storage/backup';
import { deleteTake, listTakes, loadAudio, saveTake } from './storage/db';
import { Board, legendHtml } from './ui/board';
import { $, esc, options } from './ui/dom';
import { loadSettings, storeSettings, type Settings } from './ui/settings';
import { shapeSvg } from './ui/shape';

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

type Mode = 'idle' | 'chord' | 'seq';
type Panel = 'none' | 'take' | 'chordMode' | 'seq' | 'chord' | 'scaleChords';
type AppMode = 'home' | 'jam' | 'learn' | 'tabs';

let app: AppMode = 'home';

const set: Settings = loadSettings();
const s = {
  mode: 'idle' as Mode,
  busy: false,
  view: 0 as BoardView,
  panel: 'none' as Panel,
  back: 'none' as Panel,
  selected: null as Position | null,
  take: null as Take | null,
  noteIndex: -1,
  playing: null as Playback | null,
  playIndex: -1,
  chordNotes: [] as (Position & { midi: number })[],
  seq: [] as (Position & { midi: number })[],
  step: -1,
  chord: null as Chord | null,
  groups: [] as Voicing[][],
  /** Offene und Barré-Griffe des gezeigten Akkords. */
  grips: [] as Grip[],
  group: 0,
  variant: 0,
  message: '',
  /** Learn: gewählte Position, -1 = ganzer Hals. */
  shape: -1,
  /** Learn: Töne, die „Anhören“ gerade spielt. */
  run: [] as (Position & { midi: number })[],
};
/** Tonaufnahme der offenen Aufnahme, vorab geladen: Safari erlaubt Ton nur unmittelbar nach dem Tippen. */
let audio: { id: string; blob: Blob | undefined } | null = null;
let scale: Scale = scaleFor(set.style, set.root, set.scale);

const tuning = (): number[] => (app === 'tabs' ? tabs.tuning() : tuningById(app === 'learn' ? set.learnTuning : set.tuning).midi);
const label = (pc: number): string => localName(scale.names[pc], set.naming);
const chordName = (c: Chord): string => label(c.root) + c.type.suffix;
/** Auswahlfeld mit Akkordname und Stimmung, bei Folgeakkorden auch mit der Wirkung des Wechsels. */
const chordButton = (c: Chord, attrs = '', change = ''): string =>
  `<button class="chordBtn" data-chord="${chordKey(c)}" ${attrs}><b>${chordName(c)}</b><small>${mood(c)}</small>${change ? `<small class="change">${change}</small>` : ''}</button>`;
const midiAt = (p: Position): number => tuning()[p.string] + p.fret;
const stringName = (i: number): string => {
  const n = label(mod12(tuning()[i]));
  return i === 5 ? n.toLowerCase() : n;
};

// ---------- Anzeige ----------

const tabs = new TabsMode({
  toast: (...a) => toast(...a), report: (what) => report(what), render: () => render(), rate: () => set.rate,
  show: (notes) => {
    const high = notes.filter((n) => n.fret > 12).length;
    const low = notes.filter((n) => n.fret < 12).length;
    if (high || low) s.view = high > low ? 1 : 0;
  },
});
const board = new Board($('board'), tapBoard, (v) => { s.view = v; render(); });

/** Die eingegebene Tonfolge oder ein daraus geöffneter Akkord ist zu sehen. */
const seqOpen = (): boolean => s.panel === 'seq' || (s.panel === 'chord' && s.back === 'seq');

function playedPositions(): Position[] {
  if (app === 'tabs') return tabs.played();
  if (app === 'learn') return s.playing ? s.run.slice(s.playIndex, s.playIndex + 1) : s.selected ? [s.selected] : [];
  if (seqOpen()) return s.mode === 'seq' || !s.seq[s.step] ? s.seq : [s.seq[s.step]];
  if (s.mode === 'chord' || s.panel === 'chordMode' || (s.panel === 'chord' && s.back === 'chordMode')) return s.chordNotes;
  if (s.playing) return s.take?.notes[s.playIndex] ? [s.take.notes[s.playIndex]] : [];
  if (s.selected) return [s.selected];
  return s.take?.notes ?? [];
}

function show(p: Position): void {
  if (p.fret > 12) s.view = 1;
  else if (p.fret < 12) s.view = 0;
}

function render(): void {
  if (app === 'home') return;
  scale = app === 'learn' ? buildScale(set.learnRoot, learnDef()) : scaleFor(app === 'tabs' ? NO_STYLE : set.style, set.root, set.scale);
  const shape = app === 'learn' ? shapes()[s.shape] : undefined;
  const played = playedPositions();
  board.render({
    tuning: tuning(), frets: app === 'tabs' ? 24 : set.frets, scale, label, mirror: set.lefty, lowOnTop: set.lowOnTop, view: s.view,
    played, echo: app !== 'tabs' && !(app === 'learn' && s.playing) && played.length === 1 && s.mode !== 'chord' && s.mode !== 'seq' && s.panel !== 'chordMode',
    voicing: s.panel === 'chord' ? s.groups[s.group]?.[s.variant] ?? null : null,
    chordRoot: s.chord?.root ?? -1,
    tonic: app === 'learn' ? set.learnRoot : undefined,
    // Zwölf Bünde höher liegt dasselbe Griffbild noch einmal
    shape: shape ? new Set(shape.notes.flatMap((n) => [`${n.string}:${n.fret}`, `${n.string}:${n.fret + 12}`])) : null,
    hints: app === 'tabs' ? tabs.upcoming() : undefined,
  });
  renderControls();
  if (app === 'tabs') { $('panel').hidden = true; tabs.render(); return; }
  if (app === 'learn') { renderLearn(); renderPanel(); return; }
  renderStrip();
  renderChords();
  renderPanel();
}

/** Erst die Wirkung, dahinter klein gehalten der Fachname für alle, die ihn kennen. */
const plain = (moodText: string, name: string): string => `${moodText[0].toUpperCase()}${moodText.slice(1)} (${name})`;

function renderControls(): void {
  const style = styleById(set.style);
  const locked = s.mode !== 'idle' || s.busy;
  options($('style'), [{ value: NO_STYLE, text: 'Kein Stil' }, ...STYLES.map((x) => ({ value: x.id, text: x.name }))], set.style);
  for (const id of ['root', 'scale', 'onlyStyle']) $(id).closest('label')!.hidden = set.style === NO_STYLE;
  options($('root'), Array.from({ length: 12 }, (_, r) => ({ value: String(r), text: localName(makeScale(r, set.scale).tones[0], set.naming) })), String(set.root));
  options($('scale'), [style.default, ...style.more].map((id) => ({ value: id, text: plain(SCALES[id].mood, SCALES[id].name) })), set.scale);
  options($('tuning'), TUNINGS.map((t) => ({ value: t.id, text: t.name })), set.tuning);
  options($('chordType'), [{ value: 'all', text: 'Alle Akkorde' }, ...CHORD_TYPES.map((t) => ({ value: t.id, text: plain(MOODS[t.id], t.label) }))], set.chordType);
  options($('snap'), SNAPS.map((x) => ({ value: x.id, text: x.name })), set.snap);
  $<HTMLSelectElement>('tuning').disabled = locked;
  $<HTMLSelectElement>('frets').disabled = locked;
  for (const id of ['rate', 'tabRate']) $<HTMLSelectElement>(id).value = String(set.rate);
  $<HTMLSelectElement>('naming').value = set.naming;
  $<HTMLSelectElement>('frets').value = String(set.frets);
  $<HTMLSelectElement>('sensitivity').value = set.sensitivity;
  $<HTMLInputElement>('bpm').value = String(set.bpm);
  for (const id of ['onlyStyle', 'lefty', 'lowOnTop'] as const) $<HTMLInputElement>(id).checked = set[id];

  $<HTMLButtonElement>('loadAudio').disabled = locked;
  const input = $<HTMLButtonElement>('input');
  input.classList.toggle('on', typing());
  input.textContent = typing() ? 'Fertig' : 'Eingeben';
  input.disabled = s.busy || (s.mode !== 'idle' && !typing());
  const play = $<HTMLButtonElement>('play');
  play.classList.toggle('on', !!s.playing);
  play.textContent = s.playing ? 'Stopp' : 'Play';
  play.disabled = locked || !s.take?.notes.length && !s.take?.duration;
  $<HTMLButtonElement>('openTakes').disabled = locked;
  $('status').textContent = s.message || statusText();
}

function statusText(): string {
  const p = playedPositions();
  if (s.mode === 'seq') return s.seq.length ? `${plural(s.seq.length, 'Ton', 'Töne')}, zuletzt ${label(mod12(s.seq[s.seq.length - 1].midi))}` : 'Töne der Reihe nach antippen';
  if (typing()) return s.chordNotes.length ? 'Weitere Akkordtöne antippen, nochmal antippen entfernt' : 'Akkordtöne antippen';
  if (s.mode === 'chord') return s.chordNotes.length ? 'Weitere Akkordtöne spielen oder antippen' : 'Akkordtöne nacheinander spielen oder antippen';
  if (p.length === 1) {
    const pc = mod12(midiAt(p[0]));
    const where = p[0].fret === 0 ? `leere ${stringName(p[0].string)}-Saite` : `${stringName(p[0].string)}-Saite, Bund ${p[0].fret}`;
    return `Gespielt: ${label(pc)}, ${where}${isForeign(scale, pc) ? ' (passt nicht zum Stil)' : ''}`;
  }
  if (s.take) return s.take.name;
  if (set.style === NO_STYLE) return '';
  return `Diese Töne passen: ${scale.tones.map((t) => localName(t, set.naming)).join(' ')}`;
}

function renderStrip(): void {
  const el = $('strip');
  const notes: { midi: number; dur: number }[] = seqOpen() ? s.seq.map((n) => ({ midi: n.midi, dur: 0 })) : s.take?.notes ?? [];
  el.hidden = !notes.length && s.mode !== 'seq'; // von Anfang an Platz halten, sonst verrutscht das Griffbrett
  if (el.hidden) { el.innerHTML = ''; return; }
  const current = seqOpen() ? s.step : s.noteIndex;
  el.innerHTML = notes.map((n, i) => {
    const pc = mod12(n.midi);
    const cls = [isForeign(scale, pc) ? 'foreign' : '', i === s.playIndex ? 'now' : ''].join(' ');
    return `<button data-i="${i}" class="${cls}" aria-pressed="${i === current}" style="width:${Math.min(110, 34 + Math.max(0, n.dur) * 40)}px">${label(pc)}</button>`;
  }).join('');
  const focus = s.playing ? s.playIndex : current;
  const chip = el.children[focus] as HTMLElement | undefined;
  if (chip) el.scrollLeft = chip.offsetLeft - el.offsetLeft - el.clientWidth / 2;
}

function renderChords(): void {
  const el = $('chordList');
  const single = seqOpen() ? s.seq[s.step] ?? null : s.mode !== 'chord' && s.panel !== 'chordMode' ? s.selected : null;
  if (!single) {
    el.textContent = seqOpen() ? '' : s.panel === 'chordMode' || s.back === 'chordMode' ? '' : 'Tippe einen Ton an, dann stehen hier passende Akkorde.';
    return;
  }
  const list = chordsWithTone(mod12(midiAt(single)), scale, set.onlyStyle, set.chordType);
  const active = s.panel === 'chord' && s.chord ? chordKey(s.chord) : '';
  el.innerHTML = list.length
    ? list.map((c) => chordButton(c, `aria-pressed="${chordKey(c) === active}"`)).join('')
    : set.onlyStyle && isForeign(scale, mod12(midiAt(single))) ? 'Dieser Ton passt nicht zum Stil. Schalte „Nur im Stil“ aus, um Akkorde zu sehen.'
    : set.onlyStyle ? 'Kein Akkord dieser Art passt ganz zum Stil. Schalte „Nur im Stil“ aus.' : 'Kein passender Akkord.';
}

const closeButton = '<button class="icon" data-do="close" aria-label="Schließen">×</button>';

function renderPanel(): void {
  const el = $('panel');
  el.hidden = s.panel === 'none';
  if (document.activeElement?.id === 'takeName' && s.panel === 'take') return; // beim Tippen nicht neu aufbauen
  if (s.panel === 'scaleChords') el.innerHTML = scaleChordsPanel();
  else if (s.panel === 'chord' && s.chord) el.innerHTML = chordPanel(s.chord);
  else if (s.panel === 'chordMode') el.innerHTML = chordModePanel();
  else if (s.panel === 'seq') {
    el.innerHTML = seqPanel();
    const row = el.querySelector<HTMLElement>('[aria-current]');
    if (row) el.scrollTop = row.offsetTop - el.offsetTop - el.clientHeight / 2 + 19;
  }
  else if (s.panel === 'take' && s.take) el.innerHTML = takePanel(s.take);
  else el.innerHTML = '';
}

function chordPanel(c: Chord): string {
  const group = s.groups[s.group];
  const v = group?.[s.variant];
  const tones = chordTones(c, scale).map((t) => localName(t, set.naming)).join(' ');
  return `<header>${s.back !== 'none' ? '<button class="icon" data-do="back" aria-label="Zurück"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>' : ''}
    <h2>${chordName(c)}<small>${mood(c)} · ${tones}</small></h2>
    <button class="icon" data-do="listen" aria-label="Akkord anhören"><svg viewBox="0 0 24 24"><path d="M5 9v6h4l5 4V5L9 9zM17.5 9a4 4 0 010 6"/></svg></button>${closeButton}</header>
    ${s.grips.length ? `<div class="grips">${s.grips.map((g, i) => `<button data-grip="${i}" aria-pressed="${g === v}">${g.name}</button>`).join('')}</div>` : ''}
    ${v ? shapeSvg(v, tuning(), c.root, label, set.lefty, set.lowOnTop) : '<p>Kein spielbarer Griff.</p>'}
    <nav><button data-do="prev" aria-label="Vorige Lage" ${s.group ? '' : 'disabled'}>‹</button>
    <button class="mid" data-do="variant" ${group && group.length > 1 ? '' : 'disabled'}>${v?.position ? `Ab Bund ${v.position}` : 'Leere Saiten'} · Griff ${s.variant + 1}/${group?.length ?? 0}</button>
    <button data-do="next" aria-label="Nächste Lage" ${s.group < s.groups.length - 1 ? '' : 'disabled'}>›</button></nav>`;
}

// ---------- Learn ----------

const LEARN = new Map(LEARN_GROUPS.flatMap((g) => g.scales).map((x) => [x.id, x]));
const learnDef = () => {
  const x = LEARN.get(set.learnScale)!;
  return { id: x.id, name: x.name, mood: x.mood, intervals: parseIntervals(x.intervals) };
};
const shapes = (): ScaleShape[] => scaleShapes(set.learnRoot, learnDef().intervals.map((i) => i.semitones), tuning(), set.frets);

function renderLearn(): void {
  const def = LEARN.get(set.learnScale)!;
  const genre = GENRES.find((g) => g.id === set.learnGenre);
  const groups = genre ? [{ name: `Passt zu ${genre.name}`, scales: genre.scales.map((id) => LEARN.get(id)!) }] : LEARN_GROUPS;
  options($('learnGenre'), [{ value: '', text: 'Alle Richtungen' }, ...GENRES.map((g) => ({ value: g.id, text: g.name, group: g.group }))], set.learnGenre);
  options($('learnScale'), groups.flatMap((g) => g.scales.map((x) => ({ value: x.id, text: x.name === x.english ? x.name : `${x.name} (${x.english})`, group: g.name }))), set.learnScale);
  options($('learnRoot'), Array.from({ length: 12 }, (_, r) => ({ value: String(r), text: localName(buildScale(r, learnDef()).tones[0], set.naming) })), String(set.learnRoot));
  options($('learnTuning'), TUNINGS.map((t) => ({ value: t.id, text: t.name })), set.learnTuning);
  $('learnShapes').innerHTML = [`<button data-shape="-1" aria-pressed="${s.shape < 0}">Ganzer Hals</button>`,
    ...shapes().map((x, i) => `<button data-shape="${i}" aria-pressed="${s.shape === i}">Position ${i + 1}<small>Bund ${x.from}–${x.to}${x.to + 12 <= set.frets ? `, ${x.from + 12}–${x.to + 12}` : ''}</small></button>`)].join('');
  const listen = $('learnListen');
  listen.textContent = s.playing ? 'Stopp' : 'Anhören';
  listen.classList.toggle('on', !!s.playing);
  const chords = $('learnChords');
  chords.setAttribute('aria-expanded', String(s.panel !== 'none'));
  chords.classList.toggle('on', s.panel !== 'none');
  const p = s.selected && !s.playing ? s.selected : null;
  $('learnInfo').textContent = p ? statusText().replace('zum Stil', 'zur Tonleiter')
    : `${def.mood[0].toUpperCase()}${def.mood.slice(1)}. Töne: ${scale.tones.map((t) => localName(t, set.naming)).join(' ')}. ${genre ? `Tipp: ${genre.tip}.` : suits(set.learnScale)}`;
}

/** Bis zu drei Musikrichtungen, bei denen die Tonleiter am weitesten vorn steht. */
function suits(id: string): string {
  const list = GENRES.filter((g) => g.scales.includes(id)).sort((a, b) => a.scales.indexOf(id) - b.scales.indexOf(id)).slice(0, 3);
  return list.length ? `Passt zu ${list.map((g) => g.name).join(', ')}.` : '';
}

/** Alle Akkorde, die nur aus Tönen der Tonleiter bestehen, nach Tonleiterton geordnet. */
function scaleChordsPanel(): string {
  const fitting = ALL_CHORDS.filter((c) => inScale(c, scale));
  const rows = scale.def.intervals.map((i) => mod12(set.learnRoot + i.semitones))
    .map((pc) => chordRow(`Auf ${label(pc)}:`, fitting.filter((c) => c.root === pc).map((c) => chordButton(c)))).join('');
  return `<header><h2>Passende Akkorde<small>${plural(fitting.length, 'Akkord', 'Akkorde')} aus den Tönen dieser Tonleiter</small></h2>${closeButton}</header>${rows || '<p>Aus diesen Tönen lässt sich keiner der bekannten Akkorde bauen.</p>'}`;
}

/** Spielt die Position (oder die erste) einmal hinauf und wieder hinunter. */
async function listenScale(): Promise<void> {
  const up = [...(shapes()[Math.max(0, s.shape)]?.notes ?? [])].sort((a, b) => a.midi - b.midi);
  s.run = [...up, ...up.slice(0, -1).reverse()];
  s.selected = null;
  s.playIndex = -1;
  s.busy = true;
  try {
    s.playing = await playNotes(s.run.map((n, i) => ({ midi: n.midi, start: i * 0.3, dur: 0.3 })), 1, {
      onTime: (t) => {
        const i = Math.min(s.run.length - 1, Math.floor(t / 0.3));
        if (i === s.playIndex || i < 0) return;
        s.playIndex = i;
        show(s.run[i]);
        render();
      },
      onEnd: () => { s.playing = null; s.playIndex = -1; render(); },
    });
  } catch (e) {
    report('Die Tonleiter lässt sich nicht abspielen.')(e);
  }
  s.busy = false;
  render();
}

function pickShape(i: number): void {
  stopPlayback();
  s.shape = i;
  s.selected = null;
  const x = shapes()[i];
  if (x) s.view = (x.from + x.to) / 2 > 12 ? 1 : 0;
  render();
}

const chordRow = (title: string, buttons: string[]): string => (buttons.length ? `<p>${title}</p><div class="chordGrid">${buttons.join('')}</div>` : '');

/** Folgeakkorde in Alltagsworten; die Musiktheorie dahinter bleibt unsichtbar. */
function followRows(fromRoot: number, list: { chord: Chord; inScale: boolean; resolves?: boolean }[]): string {
  const buttons = (inside: boolean): string[] => list.filter((n) => n.inScale === inside).map((n) => chordButton(n.chord, '', effect(fromRoot, n.chord, n.resolves)));
  return chordRow('Das klingt danach gut:', buttons(true)) + chordRow('Mutiger, bricht aus dem Stil aus:', buttons(false));
}

function chordModePanel(): string {
  const midis = s.chordNotes.map((n) => n.midi);
  const tones = [...new Set([...midis].sort((a, b) => a - b).map(mod12))].map(label).join(' ');
  const matches = recognizeChord(midis);
  const unnamed = !matches.length && new Set(midis.map(mod12)).size > 1;
  const title = matches.length ? chordName(matches[0].chord) : unnamed ? 'Dein Akkord' : 'Akkord';
  let html = `<header><h2>${title}<small>${tones || 'Noch keine Töne'}</small></h2>${s.mode === 'chord' ? '' : closeButton}</header>`;
  if (matches.length) {
    html += `<div class="chordGrid">${matches.map((m) => chordButton(m.chord)).join('')}</div>`;
  } else if (s.mode !== 'chord' && !midis.length) {
    html += '<p>Du hast keine Töne eingegeben.</p>';
  }
  const styleTypes = set.style === NO_STYLE ? [] : styleById(set.style).chords;
  if (unnamed) {
    const all = fittingChords(midis, scale, styleTypes);
    html += followRows(impliedRoot(midis), [...pickVaried(all.filter((f) => f.inScale), 12), ...pickVaried(all.filter((f) => !f.inScale), 8)]);
    const inside = chordsContaining(midis, scale, set.onlyStyle);
    html += chordRow('So klingt dein Akkord voller:', inside.slice(0, 16).map((c) => chordButton(c)));
  }
  if (matches.length) {
    const from = matches[0].chord;
    html += followRows(from.root, nextChords(from, scale, styleTypes));
  }
  return html;
}

function seqPanel(): string {
  const done = s.mode !== 'seq';
  const head = `<header><h2>Tonfolge<small>${s.seq.length ? 'Passende Akkorde zu jedem Ton' : 'Noch keine Töne'}</small></h2>${done ? closeButton : ''}</header>`;
  const rows = s.seq.map((n, i) => {
    const pc = mod12(n.midi);
    const foreign = isForeign(scale, pc);
    // Zu skalenfremden Tönen gibt es im Stil keinen Akkord, daher dort alle zeigen
    const list = chordsWithTone(pc, scale, set.onlyStyle && !foreign, set.chordType);
    return `<div class="step${foreign ? ' foreign' : ''}"${i === s.step ? ' aria-current="true"' : ''}><button data-step="${i}" aria-label="Ton ${i + 1}: ${label(pc)}${foreign ? ', passt nicht zum Stil' : ''}">${label(pc)}</button><div>${
      list.map((c) => chordButton(c, `data-at="${i}"`)).join('') || '<p>Kein Akkord dieser Art</p>'}</div></div>`;
  }).join('');
  const tools = done ? '<button data-do="more">Weiter eingeben</button>' : `<button data-do="undoStep" ${s.seq.length ? '' : 'disabled'}>Letzten Ton entfernen</button>`;
  return `${head}${rows}<div class="wrap">${tools}</div>`;
}

function takePanel(t: Take): string {
  const n = t.notes[s.noteIndex];
  if (n) {
    return `<header><h2>${label(mod12(n.midi))}<small>Ton ${s.noteIndex + 1} von ${t.notes.length}, ${stringName(n.string)}-Saite, Bund ${n.fret}</small></h2>${closeButton}</header>
      <p>Falsch erkannt? Tippe die richtige Stelle auf dem Griffbrett an.</p>
      <div class="wrap"><button data-shift="-1">− ½ Ton</button><button data-shift="1">+ ½ Ton</button><button data-shift="-12">− Oktave</button><button data-shift="12">+ Oktave</button><button data-do="removeNote">Ton löschen</button></div>`;
  }
  const free = set.style === NO_STYLE;
  const roots = free ? [] : suggestRoots(t.notes, set.scale);
  return `<header><h2>Aufnahme<small>${plural(t.notes.length, 'Ton', 'Töne')}, ${clock(t.duration)}</small></h2>${closeButton}</header>
    <input id="takeName" aria-label="Name der Aufnahme" maxlength="80" value="${esc(t.name)}">
    ${roots.length ? `<p>Haupttöne, die am besten zu deiner Aufnahme passen:</p><div class="wrap">${roots.map((r) => `<button data-root="${r.root}" class="${r.root === set.root ? 'best' : ''}">${localName(makeScale(r.root, set.scale).tones[0], set.naming)}<small>${Math.round(r.coverage * 100)} %</small></button>`).join('')}</div>` : free && t.notes.length ? '<p>Wähle oben einen Stil, dann schlägt Tunes passende Haupttöne vor.</p>' : '<p>Kein einzelner Ton erkannt. Am besten klappt eine Gitarre allein, Ton für Ton gespielt. Leise Töne findet die App eher, wenn du in den Einstellungen die Empfindlichkeit erhöhst und die Datei neu lädst.</p>'}`;
}

let toastTimer = 0;
function toast(text: string, action?: { text: string; run: () => void }): void {
  const el = $('toast');
  el.querySelector('span')!.textContent = text;
  const b = el.querySelector('button')!;
  b.hidden = !action;
  b.textContent = action?.text ?? '';
  b.onclick = () => { el.hidden = true; action?.run(); };
  el.hidden = false;
  // Offene Dialoge liegen über allem, daher zieht die Meldung dorthin um.
  (document.querySelector('dialog[open]') ?? document.body).append(el);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { el.hidden = true; }, action ? 8000 : 5000);
}
const report = (what: string) => (e: unknown): void => { console.error(e); toast(what); };

// ---------- Töne eingeben ----------

/** Eine Eingabe per Antippen läuft. */
function typing(): boolean { return s.mode !== 'idle'; }

function startInput(kind: 'seq' | 'chord'): void {
  if (s.mode !== 'idle' || s.busy) return;
  closeTake();
  s.mode = kind;
  if (kind === 'chord') {
    s.chordNotes = [];
    s.panel = 'chordMode';
  } else {
    s.seq = [];
    s.step = -1;
    s.panel = 'seq';
  }
  render();
}
function finishInput(): void {
  if (!typing()) return;
  s.mode = 'idle';
  render();
}
$('input').addEventListener('click', () => { if (typing()) finishInput(); else $<HTMLDialogElement>('inputDialog').showModal(); });
$('inputDialog').addEventListener('click', (e) => {
  const kind = (e.target as HTMLElement).closest<HTMLElement>('[data-input]')?.dataset.input;
  if (!kind) return;
  $<HTMLDialogElement>('inputDialog').close();
  startInput(kind as 'seq' | 'chord');
});

// ---------- Auswahl und Akkorde ----------

function tapBoard(p: Position): void {
  if (s.busy) return;
  const midi = midiAt(p);
  if (app === 'tabs' && !tabs.tap(p)) return;
  playNote(midi).catch(report('Der Ton lässt sich nicht abspielen.'));
  if (app === 'tabs') return;
  if (app === 'learn') {
    stopPlayback();
    if (s.panel === 'chord') { s.panel = s.back; s.back = 'none'; }
    s.selected = p;
    render();
    return;
  }

  if (s.mode === 'seq') {
    s.seq.push({ ...p, midi });
    s.step = s.seq.length - 1;
    render();
    return;
  }
  if (s.mode === 'chord') {
    s.chordNotes = togglePosition(s.chordNotes, { ...p, midi });
    render();
    return;
  }
  stopPlayback();
  const note = s.take?.notes[s.noteIndex];
  if (note && (s.panel === 'take' || note.midi === midi)) {
    Object.assign(note, p, { midi });
    persist();
  } else {
    s.noteIndex = -1;
  }
  if (seqOpen() && s.seq.length > 1) toast('Tonfolge geschlossen.', { text: 'Rückgängig', run: () => {
    if (s.mode !== 'idle' || s.busy) return;
    closeTake();
    s.panel = 'seq';
    render();
  } });
  if (s.panel === 'chordMode' || s.panel === 'seq' || s.back !== 'none') { s.panel = 'none'; s.back = 'none'; }
  if (s.panel === 'chord') s.panel = 'none';
  s.selected = p;
  render();
}

function openChord(key: string): void {
  const [root, typeId] = key.split(':');
  const type = CHORD_TYPES.find((t) => t.id === typeId)!;
  const chord: Chord = { root: Number(root), type, pcs: type.intervals.map((i) => mod12(Number(root) + i.semitones)) };
  finishInput();
  if (s.panel !== 'chord') s.back = ['chordMode', 'seq', 'scaleChords'].includes(s.panel) ? s.panel : 'none';
  s.chord = chord;
  s.grips = simpleGrips(chord, tuning(), set.frets);
  s.groups = withSimpleGrips(voicingsByPosition(chord, tuning(), set.frets), s.grips);
  s.variant = 0;
  // Mit einem einfachen Griff beginnen: offen, sonst Barré nahe der Hand
  const position = app === 'learn' ? shapes()[s.shape] : undefined;
  const near = position ? position.from : s.back === 'chordMode' ? Math.min(...s.chordNotes.map((n) => n.fret).filter((f) => f > 0), 99) % 99 : s.back === 'seq' ? s.seq[s.step]?.fret ?? 0 : s.selected?.fret ?? 0;
  s.group = s.groups.reduce((best, g, i) => (Math.abs(g[0].position - near) < Math.abs(s.groups[best][0].position - near) ? i : best), 0);
  const easy = (position ? undefined : s.grips.find((g) => g.name === 'Offen')) ?? [...s.grips].sort((a, b) => Math.abs(a.position - near) - Math.abs(b.position - near))[0];
  if (easy) selectGrip(easy);
  s.panel = 'chord';
  showVoicing();
  $('panel').scrollTop = 0;
}

function selectGrip(g: Grip): void {
  s.group = s.groups.findIndex((x) => x.includes(g));
  s.variant = s.groups[s.group].indexOf(g);
}

function showVoicing(): void {
  const v = s.groups[s.group]?.[s.variant];
  if (v) s.view = v.position >= 12 || (v.position > 9 && Math.max(...v.frets) > 12 && v.frets.every((f) => f < 0 || f >= 12)) ? 1 : 0;
  render();
}

$('chordList').addEventListener('click', (e) => {
  const key = (e.target as HTMLElement).closest<HTMLElement>('[data-chord]')?.dataset.chord;
  if (!key || (s.mode !== 'idle' && !typing())) return;
  stopPlayback();
  openChord(key);
});

$('panel').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (!b) return;
  if (b.dataset.chord && (s.mode === 'idle' || typing())) {
    if (b.dataset.at) s.step = Number(b.dataset.at);
    openChord(b.dataset.chord);
  } else if (b.dataset.grip) {
    selectGrip(s.grips[Number(b.dataset.grip)]);
    showVoicing();
  } else if (b.dataset.step) selectStep(Number(b.dataset.step));
  else if (b.dataset.root) { set.root = Number(b.dataset.root); storeStyle(); }
  else if (b.dataset.shift) shiftNote(Number(b.dataset.shift));
  else switch (b.dataset.do) {
    case 'close': s.panel = 'none'; s.back = 'none'; render(); break;
    case 'more': s.mode = 'seq'; s.step = s.seq.length - 1; render(); break;
    case 'undoStep': s.seq.pop(); s.step = s.seq.length - 1; render(); break;
    case 'back': s.panel = s.back; s.back = 'none'; render(); break;
    case 'prev': s.group--; s.variant = 0; showVoicing(); break;
    case 'next': s.group++; s.variant = 0; showVoicing(); break;
    case 'variant': s.variant = (s.variant + 1) % s.groups[s.group].length; showVoicing(); break;
    case 'listen': {
      const v = s.groups[s.group]?.[s.variant];
      if (v) strum(v.frets.flatMap((f, i) => (f < 0 ? [] : [tuning()[i] + f]))).catch(report('Der Akkord lässt sich nicht abspielen.'));
      break;
    }
    case 'removeNote': removeNote(); break;
  }
});
$('panel').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  if (input.id !== 'takeName' || !s.take) return;
  s.take.name = input.value.trim() || s.take.name;
  input.value = s.take.name;
  persist();
  $('status').textContent = statusText();
});
$('panel').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.target as HTMLElement).id === 'takeName') (e.target as HTMLElement).blur();
});

// ---------- Audiodatei ----------

/** Passt Tonumfang und Fenster an Stimmung und Bünde an. */
function detectorConfig(): DetectorConfig {
  const t = tuning();
  return {
    window: t[0] < 40 ? 4096 : 2048, minMidi: t[0], maxMidi: t[5] + set.frets,
    gate: { low: 0.012, mid: 0.005, high: 0.002 }[set.sensitivity],
  };
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopPlayback(); tabs.stop(); }
});

$('loadAudio').addEventListener('click', () => $('audioFile').click());
$('audioFile').addEventListener('change', () => {
  const input = $<HTMLInputElement>('audioFile');
  const file = input.files?.[0];
  input.value = ''; // dieselbe Datei soll sich erneut wählen lassen
  if (file && s.mode === 'idle' && !s.busy) void importAudio(file);
});

async function importAudio(file: File): Promise<void> {
  closeTake();
  s.busy = true;
  s.message = 'Datei wird gelesen';
  render();
  try {
    const sound = await readAudioFile(file);
    const found = await detectNotes(sound.samples, sound.rate, detectorConfig(), (share) => {
      s.message = `Töne werden erkannt: ${Math.round(share * 100)} %`;
      $('status').textContent = s.message;
    });
    const notes: TakeNote[] = [];
    for (const n of found) {
      const p = choosePosition(n.midi, tuning(), set.frets, notes[notes.length - 1] ?? null);
      if (p) notes.push({ ...p, ...n });
    }
    const take: Take = {
      id: crypto.randomUUID(), createdAt: Date.now(), duration: sound.duration, notes,
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Audiodatei',
      tuning: set.tuning, frets: set.frets, style: set.style, scale: set.scale, root: set.root, bpm: set.bpm, snap: set.snap,
      gridOffset: notes[0]?.start ?? 0,
    };
    s.take = take;
    audio = { id: take.id, blob: sound.wav };
    s.panel = 'take';
    if (notes[0]) show(notes[0]);
    saveTake(take, sound.wav)
      .then(() => navigator.storage?.persist?.())
      .catch(report('Die Datei konnte nicht gespeichert werden. Vielleicht ist der Speicher voll.'));
  } catch (e) {
    console.error(e);
    toast(e instanceof Error ? e.message : 'Diese Datei lässt sich nicht lesen.');
  }
  s.busy = false;
  s.message = '';
  render();
}

// ---------- Wiedergabe ----------

function stopPlayback(): void { s.playing?.stop(); }

async function startPlayback(): Promise<void> {
  const take = s.take;
  if (!take || s.busy) return;
  s.busy = true;
  s.panel = s.panel === 'chord' || s.panel === 'chordMode' ? 'none' : s.panel;
  s.back = 'none';
  s.selected = null;
  s.noteIndex = -1;
  try {
    const notes = quantize(take.notes, take.bpm, take.snap, take.gridOffset);
    if (take.snap === 'off' && audio?.id !== take.id) audio = { id: take.id, blob: await loadAudio(take.id) };
    const blob = take.snap === 'off' ? audio?.blob : undefined;
    const handlers = {
      onTime: (t: number): void => {
        let i = -1;
        for (let k = 0; k < notes.length && notes[k].start <= t; k++) if (t < notes[k].start + notes[k].dur) i = k;
        if (i === s.playIndex) return;
        s.playIndex = i;
        if (i >= 0) show(take.notes[i]);
        if (s.playing) render();
      },
      onEnd: (): void => { s.playing = null; s.playIndex = -1; render(); },
    };
    s.playing = blob ? await playRecording(blob, set.rate, handlers) : await playNotes(notes, set.rate, handlers);
  } catch (e) {
    report(e instanceof DOMException && e.name === 'NotAllowedError' ? 'Tippe bitte noch einmal auf Play.' : 'Die Aufnahme lässt sich nicht abspielen.')(e);
  }
  s.busy = false;
  render();
}
$('play').addEventListener('click', () => { if (s.playing) stopPlayback(); else void startPlayback(); });

// ---------- Aufnahme bearbeiten ----------

function persist(): void {
  if (s.take) saveTake(s.take).catch(report('Die Änderung konnte nicht gespeichert werden.'));
}

$('strip').addEventListener('click', (e) => {
  const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i;
  if (i !== undefined && seqOpen()) { selectStep(Number(i)); return; }
  if (i === undefined || !s.take || s.mode !== 'idle') return;
  stopPlayback();
  const n = s.take.notes[Number(i)];
  s.noteIndex = Number(i);
  s.selected = { string: n.string, fret: n.fret };
  s.panel = 'take';
  s.back = 'none';
  show(n);
  playNote(n.midi).catch(() => undefined);
  render();
});

/** Ton der Folge ansehen: hören, Stelle und passende Akkorde zeigen. */
function selectStep(i: number): void {
  const n = s.seq[i];
  if (!n) return;
  s.step = i;
  s.panel = 'seq';
  s.back = 'none';
  show(n);
  playNote(n.midi).catch(() => undefined);
  render();
}

function shiftNote(by: number): void {
  const n = s.take?.notes[s.noteIndex];
  if (!n) return;
  const p = choosePosition(n.midi + by, tuning(), set.frets, n);
  if (!p) { toast('Dieser Ton liegt außerhalb des Griffbretts.'); return; }
  Object.assign(n, p, { midi: n.midi + by });
  s.selected = p;
  show(p);
  playNote(n.midi).catch(() => undefined);
  persist();
  render();
}

function removeNote(): void {
  const take = s.take;
  if (!take?.notes[s.noteIndex]) return;
  const at = s.noteIndex;
  const [gone] = take.notes.splice(at, 1);
  s.noteIndex = -1;
  s.selected = null;
  persist();
  render();
  toast('Ton gelöscht.', { text: 'Rückgängig', run: () => {
    take.notes.splice(at, 0, gone);
    saveTake(take).catch(report('Die Änderung konnte nicht gespeichert werden.'));
    render();
  } });
}

function closeTake(): void {
  stopPlayback();
  s.take = null; s.noteIndex = -1; s.selected = null; s.panel = 'none'; s.back = 'none'; s.chord = null; s.chordNotes = [];
  audio = null;
}

async function showTakes(): Promise<void> {
  const list = await listTakes();
  $('takesList').innerHTML = list.length
    ? list.map((t) => `<div class="take"><button class="open" data-open="${t.id}">${esc(t.name)}<small>${plural(t.notes.length, 'Ton', 'Töne')}, ${clock(t.duration)}, ${esc(tuningById(t.tuning).name)}, ${new Date(t.createdAt).toLocaleDateString('de-DE')}</small></button><button data-delete="${t.id}">Löschen</button></div>`).join('')
    : '<p>Noch keine Aufnahmen. Lade eine Audiodatei, dann erscheint sie hier.</p>';
  $<HTMLButtonElement>('export').disabled = !list.length;
}

$('takesList').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (b?.dataset.open) void openTake(b.dataset.open).catch(report('Die Aufnahme lässt sich nicht öffnen.'));
  else if (b?.dataset.delete) void removeTake(b.dataset.delete).catch(report('Die Aufnahme lässt sich nicht löschen.'));
});

async function openTake(id: string): Promise<void> {
  const take = (await listTakes()).find((t) => t.id === id);
  if (!take) return;
  closeTake();
  Object.assign(set, { tuning: take.tuning, frets: take.frets, style: take.style, scale: take.scale, root: take.root, bpm: take.bpm, snap: take.snap });
  storeSettings(set);
  s.take = take;
  loadAudio(id).then((blob) => { if (s.take?.id === id) audio = { id, blob }; }).catch(console.error);
  s.panel = 'take';
  if (take.notes[0]) show(take.notes[0]);
  $<HTMLDialogElement>('takesDialog').close();
  render();
}

async function removeTake(id: string): Promise<void> {
  const take = (await listTakes()).find((t) => t.id === id);
  if (!take || !confirm(`„${take.name}“ endgültig löschen?`)) return;
  await deleteTake(id);
  if (s.take?.id === id) closeTake();
  await showTakes();
  render();
}

/** iPhone: Downloads aus installierten Web-Apps sind unzuverlässig, das Teilen-Menü bietet „In Dateien sichern“. */
async function shareFile(file: File): Promise<boolean> {
  if (!navigator.canShare?.({ files: [file] })) return false;
  try {
    await navigator.share({ files: [file] });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
    // Das Packen kann länger dauern, als Safari das Tippen gelten lässt
    if (name === 'NotAllowedError') toast('Die Sicherung ist fertig.', { text: 'Teilen', run: () => void shareFile(file) });
    else if (name !== 'AbortError') throw e;
  }
  return true;
}

$('export').addEventListener('click', () => void (async () => {
  const file = await buildBackup(await listTakes(), loadAudio);
  const name = `tunes-${new Date().toLocaleDateString('sv-SE')}.zip`;
  if (isIOS && await shareFile(new File([file], name, { type: 'application/zip' }))) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
})().catch(report('Der Export ist fehlgeschlagen.')));

$('import').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', () => void (async () => {
  const input = $<HTMLInputElement>('importFile');
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const incoming = await parseBackup(file);
    const known = new Set((await listTakes()).map((t) => t.id));
    const fresh = incoming.filter((x) => !known.has(x.take.id));
    for (const { take, audio } of fresh) await saveTake(take, audio);
    const skipped = incoming.length - fresh.length;
    toast(`${plural(fresh.length, 'Aufnahme', 'Aufnahmen')} importiert${skipped ? `, ${skipped} schon vorhanden` : ''}.`);
    await showTakes();
  } catch (e) {
    console.error(e);
    toast(e instanceof SyntaxError || !(e instanceof Error) ? 'Keine gültige Tunes-Datei' : e.message);
  }
})());

// ---------- Einstellungen ----------

/** Stil, Grundton oder Skala geändert: auch in der offenen Aufnahme merken. */
function storeStyle(): void {
  storeSettings(set);
  if (s.take) { Object.assign(s.take, { style: set.style, scale: set.scale, root: set.root }); persist(); }
  render();
}
const onChange = (id: string, run: (value: string, el: HTMLInputElement) => void): void =>
  $(id).addEventListener('change', (e) => { const el = e.target as HTMLInputElement; run(el.value, el); });

onChange('style', (v) => { set.style = v; if (v !== NO_STYLE) set.scale = styleById(v).default; storeStyle(); });
onChange('root', (v) => { set.root = Number(v); storeStyle(); });
onChange('scale', (v) => { set.scale = v; storeStyle(); });
onChange('chordType', (v) => { set.chordType = v; storeSettings(set); render(); });
onChange('naming', (v) => { set.naming = v as Settings['naming']; storeSettings(set); render(); });
onChange('sensitivity', (v) => { set.sensitivity = v as Settings['sensitivity']; storeSettings(set); });
for (const id of ['rate', 'tabRate']) onChange(id, (v) => { set.rate = Number(v); storeSettings(set); stopPlayback(); tabs.stop(); });

function changeLearn(patch: Partial<Settings>): void {
  stopPlayback();
  Object.assign(set, patch);
  storeSettings(set);
  Object.assign(s, { selected: null, panel: s.panel === 'none' ? 'none' : 'scaleChords', back: 'none' });
  if (s.shape >= shapes().length) s.shape = -1;
  if (s.shape >= 0) pickShape(s.shape); else render();
}
onChange('learnScale', (v) => changeLearn({ learnScale: v }));
onChange('learnGenre', (v) => {
  const first = GENRES.find((g) => g.id === v)?.scales[0];
  if (first) s.shape = -1;
  changeLearn({ learnGenre: v, ...(first ? { learnScale: first } : {}) });
});
onChange('learnRoot', (v) => changeLearn({ learnRoot: Number(v) }));
onChange('learnTuning', (v) => changeLearn({ learnTuning: v }));
$('learnShapes').addEventListener('click', (e) => {
  const i = (e.target as HTMLElement).closest<HTMLElement>('[data-shape]')?.dataset.shape;
  if (i !== undefined && !s.busy) pickShape(Number(i));
});
$('learnListen').addEventListener('click', () => { if (s.playing) stopPlayback(); else if (!s.busy) void listenScale(); });
$('learnChords').addEventListener('click', () => { s.panel = s.panel === 'none' ? 'scaleChords' : 'none'; s.back = 'none'; render(); $('panel').scrollTop = 0; });

// ---------- Modi ----------

/** Was Jam gerade zeigt, bleibt beim Wechsel erhalten. */
let jam: Partial<typeof s> = {};

function setApp(next: AppMode): void {
  stopPlayback();
  tabs.leave();
  if (app === 'jam') {
    finishInput();
    const { panel, back, selected, chord, groups, grips, group, variant, view, noteIndex } = s;
    jam = { panel, back, selected, chord, groups, grips, group, variant, view, noteIndex };
  }
  app = next;
  $('home').hidden = next !== 'home';
  $('app').hidden = next === 'home';
  $('app').dataset.mode = next;
  Object.assign(s, { panel: 'none', back: 'none', selected: null, chord: null, view: 0 }, next === 'jam' ? jam : {});
  if (s.panel === 'take' && !s.take) s.panel = 'none';
  if (next === 'tabs') tabs.enter(); else render();
}
$('home').addEventListener('click', (e) => {
  const go = (e.target as HTMLElement).closest<HTMLElement>('[data-go]')?.dataset.go;
  if (go) setApp(go as AppMode);
});
$('goHome').addEventListener('click', () => { if (!s.busy) setApp('home'); });
for (const id of ['onlyStyle', 'lefty', 'lowOnTop'] as const) onChange(id, (_, el) => { set[id] = el.checked; storeSettings(set); render(); });

function changeInstrument(patch: Partial<Settings>): void {
  if (s.take) toast('Die Aufnahme wurde geschlossen, weil sie zu einer anderen Einstellung gehört. Du findest sie unter Aufnahmen.');
  closeTake();
  Object.assign(set, patch);
  storeSettings(set);
  render();
}
onChange('tuning', (v) => changeInstrument({ tuning: v }));
onChange('frets', (v) => changeInstrument({ frets: Number(v) }));

function changeTempo(patch: { bpm?: number; snap?: Snap }): void {
  stopPlayback();
  Object.assign(set, patch);
  storeSettings(set);
  if (s.take) { Object.assign(s.take, patch); persist(); }
  render();
}
onChange('bpm', (v) => changeTempo({ bpm: Math.max(30, Math.min(300, Math.round(Number(v)) || 100)) }));
onChange('snap', (v) => changeTempo({ snap: v as Snap }));

for (const [button, dialog] of [['', 'inputDialog'], ['openTakes', 'takesDialog'], ['openTempo', 'tempoDialog'], ['', 'tabsDialog'], ['openSettings', 'settingsDialog']]) {
  if (button) $(button).addEventListener('click', () => {
    if (dialog === 'takesDialog') showTakes().catch(report('Der Speicher ist nicht erreichbar.'));
    $<HTMLDialogElement>(dialog).showModal();
  });
  $(dialog).addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.id === dialog || t.closest('[data-close]')) $<HTMLDialogElement>(dialog).close();
  });
  $(dialog).addEventListener('close', () => document.body.append($('toast')));
}

// ---------- Installation und Offline-Betrieb ----------

interface InstallEvent extends Event { prompt(): Promise<void> }
let installEvent: InstallEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => { installEvent = e as InstallEvent; $('install').hidden = false; });
$('install').addEventListener('click', () => { void installEvent?.prompt(); $('install').hidden = true; });

$('iosInstall').hidden = !isIOS || isInstalled();

async function setupOffline(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.register('./sw.js');
  const offer = (w: ServiceWorker | null): void => {
    if (!w || !navigator.serviceWorker.controller) return;
    toast('Eine neue Version ist da.', { text: 'Neu laden', run: () => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      w.postMessage('activate');
    } });
  };
  offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  });
}

if (!GENRES.some((g) => g.id === set.learnGenre && g.scales.includes(set.learnScale))) set.learnGenre = '';
if (!LEARN.has(set.learnScale)) set.learnScale = 'minorPentatonic';
$('legend').innerHTML = $('legend2').innerHTML = legendHtml();
if (!SCALES[set.scale]) Object.assign(set, { style: STYLES[0].id, scale: STYLES[0].default });
render();
setupOffline().catch(console.error);
