import './style.css';
import { detectNotes } from './audio/detect';
import { readAudioFile } from './audio/file';
import { MicSession } from './audio/mic';
import { playNotes, playRecording, type Playback } from './audio/player';
import { playNote, strum } from './audio/synth';
import type { DetectorConfig, NoteEvent } from './audio/tracker';
import { CHORD_TYPES, chordKey, chordTones, chordsContaining, chordsWithTone, nextChords, recognizeChord, type Chord } from './music/chords';
import { choosePosition, togglePosition, type BoardView, type Position } from './music/fretboard';
import { fittingChords, impliedRoot, intervalName, pickVaried, type FittingChord } from './music/harmony';
import { TUNINGS, localName, mod12, tuningById } from './music/notes';
import { NO_STYLE, SCALES, STYLES, isForeign, makeScale, scaleFor, styleById, suggestRoots, type Scale } from './music/scales';
import { isIOS, isInstalled } from './platform';
import { SNAPS, quantize, type Snap, type Take, type TakeNote } from './music/take';
import { voicingsByPosition, type Voicing } from './music/voicings';
import { buildBackup, parseBackup } from './storage/backup';
import { deleteTake, listTakes, loadAudio, saveTake } from './storage/db';
import { Board, legendHtml } from './ui/board';
import { loadSettings, storeSettings, type Settings } from './ui/settings';
import { shapeSvg } from './ui/shape';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

type Mode = 'idle' | 'chord' | 'seq';
type Panel = 'none' | 'take' | 'chordMode' | 'seq' | 'chord';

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
  chordNotes: [] as (Position & { midi: number; id: number })[],
  /** Akkordtöne werden nur angetippt, ohne Mikrofon. */
  manual: false,
  seq: [] as (Position & { midi: number })[],
  step: -1,
  chord: null as Chord | null,
  groups: [] as Voicing[][],
  group: 0,
  variant: 0,
  message: '',
};
let mic: MicSession | null = null;
let wakeLock: WakeLockSentinel | null = null;
/** Tonaufnahme der offenen Aufnahme, vorab geladen: Safari erlaubt Ton nur unmittelbar nach dem Tippen. */
let audio: { id: string; blob: Blob | undefined } | null = null;
let scale: Scale = scaleFor(set.style, set.root, set.scale);

const tuning = (): number[] => tuningById(set.tuning).midi;
const label = (pc: number): string => localName(scale.names[pc], set.naming);
const chordName = (c: Chord): string => label(c.root) + c.type.suffix;
const midiAt = (p: Position): number => tuning()[p.string] + p.fret;
const stringName = (i: number): string => {
  const n = label(mod12(tuning()[i]));
  return i === 5 ? n.toLowerCase() : n;
};

// ---------- Anzeige ----------

const board = new Board($('board'), tapBoard, (v) => { s.view = v; render(); });

/** Die eingegebene Tonfolge oder ein daraus geöffneter Akkord ist zu sehen. */
const seqOpen = (): boolean => s.panel === 'seq' || (s.panel === 'chord' && s.back === 'seq');

function playedPositions(): Position[] {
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
  scale = scaleFor(set.style, set.root, set.scale);
  const played = playedPositions();
  board.render({
    tuning: tuning(), frets: set.frets, scale, label, mirror: set.lefty, lowOnTop: set.lowOnTop, view: s.view,
    played, echo: played.length === 1 && s.mode !== 'chord' && s.mode !== 'seq' && s.panel !== 'chordMode',
    voicing: s.panel === 'chord' ? s.groups[s.group]?.[s.variant] ?? null : null,
    chordRoot: s.chord?.root ?? -1,
  });
  renderControls();
  renderStrip();
  renderChords();
  renderPanel();
}

function options(el: HTMLSelectElement, list: { value: string; text: string }[], value: string): void {
  const html = list.map((o) => `<option value="${o.value}">${esc(o.text)}</option>`).join('');
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  el.value = value;
}

function renderControls(): void {
  const style = styleById(set.style);
  const locked = s.mode !== 'idle' || s.busy;
  options($('style'), [{ value: NO_STYLE, text: 'Kein Stil' }, ...STYLES.map((x) => ({ value: x.id, text: x.name }))], set.style);
  for (const id of ['root', 'scale', 'onlyStyle']) $(id).closest('label')!.hidden = set.style === NO_STYLE;
  options($('root'), Array.from({ length: 12 }, (_, r) => ({ value: String(r), text: localName(makeScale(r, set.scale).tones[0], set.naming) })), String(set.root));
  options($('scale'), [style.default, ...style.more].map((id) => ({ value: id, text: SCALES[id].name })), set.scale);
  options($('tuning'), TUNINGS.map((t) => ({ value: t.id, text: t.name })), set.tuning);
  options($('chordType'), [{ value: 'all', text: 'Alle Akkorde' }, ...CHORD_TYPES.map((t) => ({ value: t.id, text: t.label }))], set.chordType);
  options($('snap'), SNAPS.map((x) => ({ value: x.id, text: x.name })), set.snap);
  $<HTMLSelectElement>('tuning').disabled = locked;
  $<HTMLSelectElement>('frets').disabled = locked;
  $<HTMLSelectElement>('rate').value = String(set.rate);
  $<HTMLSelectElement>('naming').value = set.naming;
  $<HTMLSelectElement>('frets').value = String(set.frets);
  $<HTMLSelectElement>('sensitivity').value = set.sensitivity;
  $<HTMLInputElement>('bpm').value = String(set.bpm);
  for (const id of ['onlyStyle', 'lefty', 'lowOnTop'] as const) $<HTMLInputElement>(id).checked = set[id];

  $<HTMLButtonElement>('loadAudio').disabled = locked;
  const chord = $<HTMLButtonElement>('chordMode');
  const listening = s.mode === 'chord' && !s.manual;
  chord.classList.toggle('on', listening);
  chord.textContent = listening ? 'Akkord fertig' : 'Akkord einspielen';
  chord.disabled = s.busy || (s.mode !== 'idle' && !listening);
  const input = $<HTMLButtonElement>('input');
  input.classList.toggle('on', typing());
  input.textContent = typing() ? 'Fertig' : 'Eingeben';
  input.disabled = s.busy || (s.mode !== 'idle' && !typing());
  const play = $<HTMLButtonElement>('play');
  play.classList.toggle('on', !!s.playing);
  play.textContent = s.playing ? 'Stopp' : 'Play';
  play.disabled = locked || !s.take?.notes.length && !s.take?.duration;
  $<HTMLButtonElement>('openTakes').disabled = locked;
  $('level').classList.toggle('on', !!mic);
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
    return `Gespielt: ${label(pc)}, ${where}${isForeign(scale, pc) ? ' (nicht in der Skala)' : ''}`;
  }
  if (s.take) return s.take.name;
  if (set.style === NO_STYLE) return '';
  return `${label(set.root)} ${scale.def.name}: ${scale.tones.map((t) => localName(t, set.naming)).join(' ')}`;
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
    ? list.map((c) => `<button data-chord="${chordKey(c)}" aria-pressed="${chordKey(c) === active}">${chordName(c)}</button>`).join('')
    : set.onlyStyle && isForeign(scale, mod12(midiAt(single))) ? 'Dieser Ton liegt nicht in der Skala. Schalte „Nur im Stil“ aus, um Akkorde zu sehen.'
    : set.onlyStyle ? 'Kein Akkord dieser Art liegt ganz in der Skala. Schalte „Nur im Stil“ aus.' : 'Kein passender Akkord.';
}

const closeButton = '<button class="icon" data-do="close" aria-label="Schließen">×</button>';

function renderPanel(): void {
  const el = $('panel');
  el.hidden = s.panel === 'none';
  if (document.activeElement?.id === 'takeName' && s.panel === 'take') return; // beim Tippen nicht neu aufbauen
  if (s.panel === 'chord' && s.chord) el.innerHTML = chordPanel(s.chord);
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
    <h2>${chordName(c)}<small>${tones}</small></h2>
    <button class="icon" data-do="listen" aria-label="Akkord anhören"><svg viewBox="0 0 24 24"><path d="M5 9v6h4l5 4V5L9 9zM17.5 9a4 4 0 010 6"/></svg></button>${closeButton}</header>
    ${v ? shapeSvg(v, tuning(), c.root, label, set.lefty, set.lowOnTop) : '<p>Kein spielbarer Griff.</p>'}
    <nav><button data-do="prev" aria-label="Vorige Lage" ${s.group ? '' : 'disabled'}>‹</button>
    <button class="mid" data-do="variant" ${group && group.length > 1 ? '' : 'disabled'}>${v?.position ? `Lage ${v.position}` : 'Leersaiten'} · Griff ${s.variant + 1}/${group?.length ?? 0}</button>
    <button data-do="next" aria-label="Nächste Lage" ${s.group < s.groups.length - 1 ? '' : 'disabled'}>›</button></nav>`;
}

/** Folgeakkorde für einen Klang ohne Namen, mit kurzer Begründung aus der Stimmführung. */
function fittingRows(midis: number[]): string {
  const all = fittingChords(midis, scale, set.style === NO_STYLE ? [] : styleById(set.style).chords);
  const row = (title: string, list: FittingChord[]): string => list.length ? `<p>${title}</p><div class="wrap">${list.map((f) => {
    const names = chordTones(f.chord, scale);
    const tone = (pc: number): string => localName(names[f.chord.pcs.indexOf(pc)], set.naming);
    const why = [
      f.stay.length ? `${f.stay.map(label).join(' ')} ${f.stay.length > 1 ? 'bleiben' : 'bleibt'}` : '',
      ...f.moves.map((m) => `${label(m.from)}→${tone(m.to)}`),
    ].filter(Boolean).join(', ');
    return `<button data-chord="${chordKey(f.chord)}">${chordName(f.chord)}<small>${f.resolves ? 'löst auf: ' : ''}${why}</small></button>`;
  }).join('')}</div>` : '';
  return row(`Passt danach (Grundton wirkt wie ${label(impliedRoot(midis))}):`, pickVaried(all.filter((f) => f.inScale), 12))
    + row('Passt auch, mit Tönen außerhalb der Skala:', pickVaried(all.filter((f) => !f.inScale), 8));
}

function chordModePanel(): string {
  const midis = s.chordNotes.map((n) => n.midi);
  const tones = [...new Set([...midis].sort((a, b) => a - b).map(mod12))].map(label).join(' ');
  const matches = recognizeChord(midis);
  const unnamed = !matches.length && new Set(midis.map(mod12)).size > 1;
  const title = matches.length ? chordName(matches[0].chord) : unnamed ? intervalName(midis) ?? 'Eigener Klang' : 'Akkord';
  let html = `<header><h2>${title}<small>${tones || 'Noch keine Töne'}</small></h2>${s.mode === 'chord' ? '' : closeButton}</header>`;
  if (matches.length) {
    html += `<div class="wrap">${matches.map((m, i) => `<button class="${i ? '' : 'best'}" data-chord="${chordKey(m.chord)}">${chordName(m.chord)}${m.withoutFifth ? '<small>ohne Quinte</small>' : ''}</button>`).join('')}</div>`;
  } else if (s.mode !== 'chord' && !midis.length) {
    html += '<p>Es wurde kein Ton erkannt.</p>';
  }
  if (unnamed) {
    if (s.mode !== 'chord' || s.manual) html += fittingRows(midis);
    const inside = chordsContaining(midis, scale, set.onlyStyle);
    if (inside.length) html += `<p>Akkorde, in denen alle deine Töne stecken:</p><div class="wrap">${inside.slice(0, 16).map((c) => `<button data-chord="${chordKey(c)}">${chordName(c)}</button>`).join('')}</div>`;
  }
  if ((s.mode !== 'chord' || s.manual) && matches.length) {
    const next = nextChords(matches[0].chord, scale, set.style === NO_STYLE ? [] : styleById(set.style).chords);
    html += `<p>Passt danach, mit Zahl der gemeinsamen Töne:</p><div class="wrap">${next.map((n) => `<button data-chord="${chordKey(n.chord)}"${n.inScale ? '' : ' title="nicht in der Skala"'}>${chordName(n.chord)}<small>${n.common}${n.inScale ? '' : ' · außerhalb'}</small></button>`).join('')}</div>`;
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
    return `<div class="step${foreign ? ' foreign' : ''}"${i === s.step ? ' aria-current="true"' : ''}><button data-step="${i}" aria-label="Ton ${i + 1}: ${label(pc)}${foreign ? ', nicht in der Skala' : ''}">${label(pc)}</button><div>${
      list.map((c) => `<button data-chord="${chordKey(c)}" data-at="${i}">${chordName(c)}</button>`).join('') || '<p>Kein Akkord dieser Art</p>'}</div></div>`;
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
    ${roots.length ? `<p>Grundtöne, deren Skala (${scale.def.name}) am besten passt:</p><div class="wrap">${roots.map((r) => `<button data-root="${r.root}" class="${r.root === set.root ? 'best' : ''}">${localName(makeScale(r.root, set.scale).tones[0], set.naming)}<small>${Math.round(r.coverage * 100)} %</small></button>`).join('')}</div>` : free && t.notes.length ? '<p>Wähle oben einen Stil, dann schlägt Tunes passende Grundtöne vor.</p>' : '<p>Kein einzelner Ton erkannt. Am besten klappt eine Gitarre allein, Ton für Ton gespielt. Leise Töne findet die App eher, wenn du in den Einstellungen die Empfindlichkeit erhöhst und die Datei neu lädst.</p>'}`;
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
function typing(): boolean { return s.mode === 'seq' || (s.mode === 'chord' && s.manual); }

function startInput(kind: 'seq' | 'chord'): void {
  if (s.mode !== 'idle' || s.busy) return;
  if (kind === 'chord') { void startChordMode(true); return; }
  closeTake();
  s.seq = [];
  s.step = -1;
  s.mode = 'seq';
  s.panel = 'seq';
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
  if (!mic) playNote(midi).catch(report('Der Ton lässt sich nicht abspielen.'));

  if (s.mode === 'seq') {
    s.seq.push({ ...p, midi });
    s.step = s.seq.length - 1;
    render();
    return;
  }
  if (s.mode === 'chord') {
    s.chordNotes = togglePosition(s.chordNotes, { ...p, midi, id: -1 });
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
  if (s.panel !== 'chord') s.back = s.panel === 'chordMode' || s.panel === 'seq' ? s.panel : 'none';
  s.chord = chord;
  s.groups = voicingsByPosition(chord, tuning(), set.frets);
  s.variant = 0;
  // Nahe beim gewählten Ton beginnen
  const near = s.back === 'chordMode' ? Math.min(...s.chordNotes.map((n) => n.fret).filter((f) => f > 0), 99) % 99 : s.back === 'seq' ? s.seq[s.step]?.fret ?? 0 : s.selected?.fret ?? 0;
  s.group = s.groups.reduce((best, g, i) => (Math.abs(g[0].position - near) < Math.abs(s.groups[best][0].position - near) ? i : best), 0);
  s.panel = 'chord';
  showVoicing();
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

// ---------- Mikrofon ----------

function micError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return 'Das Mikrofon ist nicht freigegeben. ' + (isIOS ? 'Erlaube es in den iPhone-Einstellungen unter Apps, Safari, Mikrofon, und lade die Seite neu.' : 'Erlaube es in Chrome in den Website-Einstellungen.');
  if (name === 'NotFoundError') return 'Kein Mikrofon gefunden.';
  if (e instanceof Error && e.message === 'insecure') return 'Das Mikrofon funktioniert nur über HTTPS.';
  return 'Das Mikrofon lässt sich nicht starten. Vielleicht nutzt es gerade eine andere App.';
}

/** Passt Tonumfang und Fenster an Stimmung und Bünde an. */
function detectorConfig(): DetectorConfig {
  const t = tuning();
  return {
    window: t[0] < 40 ? 4096 : 2048, minMidi: t[0], maxMidi: t[5] + set.frets,
    gate: { low: 0.012, mid: 0.005, high: 0.002 }[set.sensitivity],
  };
}

async function openMic(onNote: (e: NoteEvent) => void, onLost: () => void): Promise<MicSession> {
  const session = await MicSession.open(
    detectorConfig(),
    {
      onNote,
      onLevel: (rms) => { ($('level').firstElementChild as HTMLElement).style.transform = `scaleX(${Math.min(1, Math.max(0, 1 + Math.log10(rms + 1e-6) / 3))})`; },
      onLost,
    },
  );
  navigator.wakeLock?.request('screen').then((w) => { if (mic === session) wakeLock = w; else void w.release(); }).catch(() => undefined);
  return session;
}

async function closeMic(): Promise<void> {
  await mic?.stop();
  mic = null;
  void wakeLock?.release();
  wakeLock = null;
}

async function startChordMode(manual = false): Promise<void> {
  stopPlayback();
  s.busy = true;
  s.chordNotes = []; s.selected = null; s.noteIndex = -1; s.take = null;
  s.panel = 'chordMode'; s.back = 'none';
  s.manual = manual;
  if (manual) { s.mode = 'chord'; s.busy = false; render(); return; }
  s.message = 'Mikrofon startet';
  render();
  try {
    mic = await openMic((e) => {
      const i = 'id' in e ? s.chordNotes.findIndex((n) => n.id === e.id) : -1;
      if (e.type === 'off') return;
      if (e.type !== 'on' && i >= 0) s.chordNotes.splice(i, 1);
      if (e.type !== 'cancel' && !s.chordNotes.some((n) => n.midi === e.midi)) {
        const p = choosePosition(e.midi, tuning(), set.frets, s.chordNotes[s.chordNotes.length - 1] ?? null);
        if (p) { s.chordNotes.push({ ...p, midi: e.midi, id: e.id }); show(p); }
      }
      if (s.mode === 'chord' && !s.busy) render();
    }, () => { void closeMic().then(render); });
  } catch (e) {
    console.error(e);
    toast(`${micError(e)} Du kannst die Töne auch antippen.`);
  }
  s.mode = 'chord';
  s.busy = false;
  s.message = '';
  render();
}

async function finishChordMode(): Promise<void> {
  if (s.mode !== 'chord' || s.busy) return;
  s.busy = true;
  render();
  await closeMic();
  s.mode = 'idle';
  s.busy = false;
  render();
}

$('chordMode').addEventListener('click', () => void (s.mode === 'chord' ? finishChordMode() : startChordMode()));
document.addEventListener('visibilitychange', () => {
  // Im Hintergrund hält das Handy das Mikrofon an
  if (!document.hidden) return;
  if (!typing()) void finishChordMode();
  stopPlayback();
});

// ---------- Audiodatei ----------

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
onChange('rate', (v) => { set.rate = Number(v); storeSettings(set); stopPlayback(); });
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

for (const [button, dialog] of [['', 'inputDialog'], ['openTakes', 'takesDialog'], ['openTempo', 'tempoDialog'], ['openSettings', 'settingsDialog']]) {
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

$('legend').innerHTML = $('legend2').innerHTML = legendHtml();
if (!SCALES[set.scale]) Object.assign(set, { style: STYLES[0].id, scale: STYLES[0].default });
render();
setupOffline().catch(console.error);
