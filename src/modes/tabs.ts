import { playNotes, type Playback } from '../audio/player';
import type { Position } from '../music/fretboard';
import { TUNINGS } from '../music/notes';
import { DURATIONS, beatAt, newTab, parseSongsterr, parseTextTab, reflow, secondsAt, tabEvents, toggleNote, type Tab, type TabBeat, type TabTrack } from '../music/tab';
import { deleteTab, listTabs, saveTab } from '../storage/tabs';
import { $, esc, options } from '../ui/dom';
import { TabView, lengthName } from '../ui/tabview';

export interface TabsHost {
  toast(text: string, action?: { text: string; run: () => void }): void;
  report(what: string): (e: unknown) => void;
  render(): void;
  /** Blättert das Griffbrett zu den Tönen. */
  show(notes: Position[]): void;
  rate(): number;
}

/** Modus „Tabs“: laden, selbst schreiben, abspielen. */
export class TabsMode {
  private tab: Tab | null = null;
  private track = 0;
  private cursor = 0;
  private playing: Playback | null = null;
  private starting = false;
  private editing = false;
  private tapped: Position | null = null;
  private link: { url: string; name: string } | null = null;
  private wake: WakeLockSentinel | null = null;
  private readonly view: TabView;

  constructor(private readonly host: TabsHost) {
    this.view = new TabView($('tabView'), (i) => this.goTo(i));
    $('tabPlay').addEventListener('click', () => { if (this.playing) this.stop(); else void this.play(); });
    $('tabPrev').addEventListener('click', () => this.goTo(this.cursor - 1));
    $('tabNext').addEventListener('click', () => this.next());
    $('tabStart').addEventListener('click', () => this.goTo(0));
    $('tabEdit').addEventListener('click', () => { this.stop(); this.editing = !this.editing; this.refresh(); });
    $('tabRemove').addEventListener('click', () => this.removeBeat());
    $('tabLength').addEventListener('change', (e) => { this.beat().dur = Number((e.target as HTMLSelectElement).value); this.changed(); });
    $('tabTrack').addEventListener('change', (e) => this.pickTrack(Number((e.target as HTMLSelectElement).value)));
    $('tabName').addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      if (!this.tab) return;
      this.tab.name = input.value.trim() || this.tab.name;
      this.changed();
    });
    $('tabBpm').addEventListener('change', (e) => {
      if (!this.tab) return;
      this.stop();
      this.tab.tempo = [{ at: 0, bpm: Math.max(30, Math.min(300, Math.round(Number((e.target as HTMLInputElement).value)) || 100)) }];
      this.changed();
    });
    $('tabTuning').addEventListener('change', (e) => {
      const t = TUNINGS.find((x) => x.id === (e.target as HTMLSelectElement).value);
      if (!this.tab || !t) return;
      this.tab.tracks[0].tuning = [...t.midi];
      this.changed();
    });
    for (const id of ['openTabs', 'tabLoad']) $(id).addEventListener('click', () => void this.openLibrary());
    $('tabFile').addEventListener('change', () => {
      const input = $<HTMLInputElement>('tabFile');
      const file = input.files?.[0];
      input.value = '';
      if (file) void this.load(file);
    });
    $('tabsDialog').addEventListener('click', (e) => this.dialogClick(e.target as HTMLElement));
    $('tabLink').addEventListener('input', () => this.checkLink());
    $('tabsDialog').addEventListener('close', () => { this.link = null; });
    document.addEventListener('keydown', (e) => {
      if ($('app').dataset.mode !== 'tabs' || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input, select, textarea')) return;
      if (e.key === 'ArrowLeft') this.goTo(this.cursor - 1);
      else if (e.key === 'ArrowRight') this.next();
      else return;
      e.preventDefault();
    });
  }

  private current(): TabTrack | null { return this.tab?.tracks[this.track] ?? null; }
  private beat(): TabBeat { return this.current()!.beats[this.cursor]; }

  tuning(): number[] { return this.current()?.tuning ?? TUNINGS[0].midi; }
  played(): Position[] { return this.tapped && !this.editing ? [this.tapped] : this.sounding(this.cursor); }
  /** Beim Abspielen schon die nächsten Töne andeuten. */
  upcoming(): Position[] {
    if (!this.playing) return [];
    const beats = this.current()?.beats ?? [];
    for (let i = this.cursor + 1; i < Math.min(beats.length, this.cursor + 4); i++) if (beats[i].notes.length) return this.sounding(i);
    return [];
  }
  private sounding(i: number): Position[] { return this.current()?.beats[i]?.notes.filter((n) => !n.dead) ?? []; }

  /** Liefert, ob der Ton angetippt gespielt werden soll. */
  tap(p: Position): boolean {
    if (this.playing || this.starting) return false;
    if (this.editing) {
      toggleNote(this.beat(), p);
      this.changed();
    } else {
      this.tapped = p;
      this.host.render();
    }
    return true;
  }

  leave(): void { this.stop(); this.editing = false; this.tapped = null; }

  render(): void {
    const tab = this.tab;
    const track = this.current();
    const beats = track?.beats ?? [];
    const own = !!tab?.own;
    $('tabView').hidden = !tab;
    $('tabEmpty').hidden = !!tab;
    $('tabTitle').hidden = this.editing;
    $('tabTitle').textContent = tab?.name ?? '';
    $('tabTrack').closest('label')!.hidden = !tab || tab.tracks.length < 2 || this.editing;
    options($('tabTrack'), (tab?.tracks ?? []).map((t, i) => ({ value: String(i), text: t.name })), String(this.track));
    for (const el of document.querySelectorAll<HTMLElement>('.edit')) el.hidden = !this.editing;
    const play = $<HTMLButtonElement>('tabPlay');
    play.textContent = this.playing ? 'Stopp' : 'Play';
    play.disabled = this.starting || !beats.some((b) => b.notes.length);
    for (const id of ['tabStart', 'tabPrev']) $<HTMLButtonElement>(id).disabled = !tab || !this.cursor;
    $<HTMLButtonElement>('tabNext').disabled = !tab || (!this.editing && this.cursor + 1 >= beats.length);
    $('tabNext').textContent = this.editing && this.cursor + 1 >= beats.length ? '+ Weiter' : '›';
    $('tabLoad').hidden = this.editing;
    $('tabRate').closest('label')!.hidden = this.editing;
    const edit = $('tabEdit');
    edit.hidden = !own;
    edit.textContent = this.editing ? 'Fertig' : 'Bearbeiten';
    edit.classList.toggle('on', this.editing);
    if (this.editing && tab && track) {
      if (document.activeElement?.id !== 'tabName') $<HTMLInputElement>('tabName').value = tab.name;
      $<HTMLInputElement>('tabBpm').value = String(tab.tempo[0].bpm);
      options($('tabLength'), DURATIONS.map((d) => ({ value: String(d), text: `Länge ${lengthName(d)}` })), String(this.beat().dur));
      options($('tabTuning'), TUNINGS.map((t) => ({ value: t.id, text: t.name })), TUNINGS.find((t) => t.midi.join() === track.tuning.join())?.id ?? TUNINGS[0].id);
    }
    $('tabHint').textContent = !tab ? '' : this.editing
      ? this.beat().notes.length ? 'Weitere Saiten antippen oder „Weiter“' : 'Tippe die Töne für diese Stelle auf dem Hals an. Leer lassen ergibt eine Pause.'
      : '';
  }

  /** Zeichnet die Tab-Zeilen neu, nötig nach jeder Änderung am Inhalt. */
  private refresh(): void {
    const track = this.current();
    this.host.show(this.sounding(this.cursor));
    this.host.render();
    if (this.tab && track) this.view.show(this.tab, track, this.cursor, this.editing);
  }

  enter(): void { this.refresh(); }

  private changed(): void {
    if (!this.tab) return;
    if (this.tab.own) reflow(this.tab);
    saveTab(this.tab).catch(this.host.report('Der Tab konnte nicht gespeichert werden.'));
    this.refresh();
  }

  private goTo(i: number): void {
    const beats = this.current()?.beats;
    if (!beats) return;
    const wasPlaying = !!this.playing;
    this.stop();
    this.tapped = null;
    this.cursor = Math.max(0, Math.min(beats.length - 1, i));
    this.view.move(this.cursor);
    this.host.show(this.sounding(this.cursor));
    this.host.render();
    if (wasPlaying) void this.play();
  }

  private next(): void {
    const beats = this.current()?.beats;
    if (!beats) return;
    if (this.editing && this.cursor + 1 >= beats.length) {
      beats.push({ at: 0, dur: this.beat().dur, notes: [] });
      this.cursor++;
      this.changed();
    } else this.goTo(this.cursor + 1);
  }

  private removeBeat(): void {
    const beats = this.current()?.beats;
    if (!beats) return;
    if (beats.length === 1) beats[0].notes = [];
    else beats.splice(this.cursor, 1);
    this.cursor = Math.min(this.cursor, beats.length - 1);
    this.changed();
  }

  private pickTrack(i: number): void {
    const at = this.current()?.beats[this.cursor]?.at ?? 0;
    this.stop();
    this.track = i;
    this.tapped = null;
    this.cursor = beatAt(this.current()!.beats, at);
    this.refresh();
  }

  stop(): void {
    this.playing?.stop();
    void this.wake?.release();
    this.wake = null;
  }

  private async play(): Promise<void> {
    const tab = this.tab;
    const track = this.current();
    if (!tab || !track || this.starting) return;
    this.tapped = null;
    // Vom Ende geht es wieder von vorn los
    if (!track.beats.slice(this.cursor).some((b) => b.notes.length) || this.cursor === track.beats.length - 1) this.cursor = 0;
    const from = this.cursor;
    const starts = track.beats.map((b) => secondsAt(tab.tempo, b.at));
    const zero = starts[from];
    this.starting = true;
    this.host.render();
    let now = from;
    try {
      this.playing = await playNotes(tabEvents(tab, track, from), this.host.rate(), {
        onTime: (t) => {
          while (now + 1 < starts.length && starts[now + 1] - zero <= t) now++;
          if (now === this.cursor) return;
          this.cursor = now;
          this.view.move(now);
          this.host.show(this.sounding(now));
          this.host.render();
        },
        onEnd: () => { this.playing = null; void this.wake?.release(); this.wake = null; this.host.render(); },
      });
      navigator.wakeLock?.request('screen').then((w) => { if (this.playing) this.wake = w; else void w.release(); }).catch(() => undefined);
    } catch (e) {
      this.host.report('Der Tab lässt sich nicht abspielen.')(e);
    }
    this.starting = false;
    this.view.move(this.cursor, true);
    this.host.render();
  }

  // ---------- Bibliothek ----------

  private open(tab: Tab, editing = false): void {
    this.stop();
    this.tab = tab;
    this.track = 0;
    this.cursor = 0;
    this.tapped = null;
    this.editing = editing;
    $<HTMLDialogElement>('tabsDialog').close();
    this.refresh();
  }

  private async openLibrary(): Promise<void> {
    this.stop();
    $<HTMLInputElement>('tabLink').value = '';
    $<HTMLTextAreaElement>('tabText').value = '';
    this.checkLink();
    const dialog = $<HTMLDialogElement>('tabsDialog');
    if (!dialog.open) dialog.showModal();
    try {
      const list = await listTabs();
      $('tabsList').innerHTML = list.length
        ? `<h3>Deine Tabs</h3>${list.map((t) => `<div class="take"><button class="open" data-tab="${esc(t.id)}">${esc(t.name)}<small>${t.own ? 'Selbst geschrieben' : t.tracks.length > 1 ? `${t.tracks.length} Spuren` : esc(t.tracks[0].name)}</small></button><button data-drop="${esc(t.id)}">Löschen</button></div>`).join('')}`
        : '';
    } catch (e) {
      this.host.report('Der Speicher ist nicht erreichbar.')(e);
    }
  }

  private checkLink(): void {
    const text = $<HTMLInputElement>('tabLink').value;
    this.link = parseSongsterr(text);
    const box = $('tabLinkInfo');
    box.hidden = !text.trim();
    box.innerHTML = this.link
      ? `<p><b>${esc(this.link.name)}</b> erkannt. Songsterr gibt die Noten nur über seinen eigenen Export heraus (Songsterr Plus):</p>
        <ol><li>Lied bei Songsterr öffnen</li><li>Dort als Guitar Pro oder MusicXML exportieren</li><li>Die Datei hier laden</li></ol>
        <div class="wrap"><a class="button" href="${esc(this.link.url)}" target="_blank" rel="noopener">Bei Songsterr öffnen</a><button data-tabs="file">Exportierte Datei laden</button></div>`
      : '<p>Das ist kein Songsterr-Link zu einem Lied. Er sieht so aus: songsterr.com/a/wsa/…-tab-s123</p>';
  }

  private dialogClick(el: HTMLElement): void {
    const b = el.closest<HTMLElement>('button');
    if (b?.dataset.tab) void this.openSaved(b.dataset.tab).catch(this.host.report('Der Tab lässt sich nicht öffnen.'));
    else if (b?.dataset.drop) void this.drop(b.dataset.drop).catch(this.host.report('Der Tab lässt sich nicht löschen.'));
    else switch (b?.dataset.tabs) {
      case 'file': $('tabFile').click(); break;
      case 'text': this.loadText(); break;
      case 'new': {
        const tab = newTab('Mein Tab', [...TUNINGS[0].midi], 100);
        this.store(tab);
        this.open(tab, true);
        break;
      }
    }
  }

  private async openSaved(id: string): Promise<void> {
    const tab = (await listTabs()).find((t) => t.id === id);
    if (tab) this.open(tab);
  }

  private async drop(id: string): Promise<void> {
    const tab = (await listTabs()).find((t) => t.id === id);
    if (!tab || !confirm(`„${tab.name}“ endgültig löschen?`)) return;
    await deleteTab(id);
    if (this.tab?.id === id) { this.stop(); this.tab = null; this.editing = false; this.host.render(); }
    await this.openLibrary();
  }

  private store(tab: Tab): void {
    saveTab(tab).then(() => navigator.storage?.persist?.()).catch(this.host.report('Der Tab konnte nicht gespeichert werden.'));
  }

  private loadText(): void {
    try {
      const tab = parseTextTab($<HTMLTextAreaElement>('tabText').value, 'Eingefügter Tab', 100);
      this.store(tab);
      this.open(tab);
    } catch (e) {
      this.host.toast(e instanceof Error ? e.message : 'Dieser Text lässt sich nicht lesen.');
    }
  }

  private async load(file: File): Promise<void> {
    const link = this.link;
    this.host.toast('Datei wird gelesen …');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let tab: Tab;
      if (/\.(txt|tab)$/i.test(file.name)) tab = parseTextTab(new TextDecoder().decode(bytes), file.name.replace(/\.[^.]+$/, ''), 100);
      // PDF am Inhalt erkennen, denn manche Handys geben die Endung nicht mit
      else if (new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) tab = await (await import('../pdf-import')).readPdf(bytes, file.name);
      else tab = (await import('../tabs-import')).readScore(bytes, file.name);
      if (link) Object.assign(tab, { link: link.url });
      this.store(tab);
      this.open(tab);
      this.host.toast(`„${tab.name}“ ist geladen.`);
    } catch (e) {
      console.error(e);
      this.host.toast(e instanceof Error ? e.message : 'Diese Datei lässt sich nicht lesen.');
    }
  }
}
