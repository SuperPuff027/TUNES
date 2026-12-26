import { fretDistance, viewRange, type BoardView, type Position } from '../music/fretboard';
import { mod12 } from '../music/notes';
import { isForeign, type Scale } from '../music/scales';
import type { Voicing } from '../music/voicings';

export interface BoardModel {
  tuning: number[];
  frets: number;
  scale: Scale;
  label: (pc: number) => string;
  mirror: boolean;
  lowOnTop: boolean;
  view: BoardView;
  /** Gespielte oder ausgewählte Stellen. */
  played: Position[];
  /** Bei genau einem Ton: alle übrigen Stellen desselben Tons zeigen. */
  echo: boolean;
  voicing: Voicing | null;
  chordRoot: number;
  /** Hauptton der Tonleiter hervorheben (Learn). */
  tonic?: number;
  /** Nur diese Stellen ("Saite:Bund") kräftig zeigen, den Rest der Tonleiter blass. */
  shape?: Set<string> | null;
  /** Gleich folgende Töne (Tabs). */
  hints?: Position[];
}

interface Layout { x: (wire: number) => number; mid: (fret: number) => number; y: (s: number) => number; dy: number; lo: number; hi: number; w: number }

const INLAYS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];

/** Computer-Ansicht: der ganze Hals auf einmal. Dieselbe Bedingung steht in style.css; Handys sind quer nie so hoch. */
const WIDE = matchMedia('(min-width: 900px) and (min-height: 540px) and (orientation: landscape)');

export class Board {
  private readonly track: HTMLElement;
  private readonly views: SVGSVGElement[];
  private readonly flip: HTMLButtonElement;
  private model: BoardModel | null = null;
  private w = 0;
  private h = 0;

  constructor(private readonly root: HTMLElement, onTap: (p: Position) => void, onView: (v: BoardView) => void) {
    this.track = root.querySelector('#track')!;
    this.views = [...root.querySelectorAll<SVGSVGElement>('.view')];
    this.flip = root.querySelector('#flip')!;
    this.flip.addEventListener('click', () => this.model && onView(this.model.view ? 0 : 1));
    new ResizeObserver(() => {
      this.w = root.clientWidth;
      this.h = root.clientHeight;
      if (this.model) this.render(this.model);
    }).observe(root);

    let from: { x: number; y: number; id: number } | null = null;
    let dragging = false;
    root.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || this.flip.contains(e.target as Node)) return;
      from = { x: e.clientX, y: e.clientY, id: e.pointerId };
      dragging = false;
    });
    root.addEventListener('pointermove', (e) => {
      if (!from || e.pointerId !== from.id || WIDE.matches) return;
      const dx = e.clientX - from.x;
      if (!dragging && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(e.clientY - from.y)) {
        dragging = true;
        root.setPointerCapture(e.pointerId);
        this.track.classList.add('drag');
      }
      if (dragging) this.place(dx);
    });
    const finish = (e: PointerEvent, cancelled: boolean): void => {
      if (!from || !this.model || e.pointerId !== from.id) return;
      const dx = e.clientX - from.x;
      const moved = Math.hypot(dx, e.clientY - from.y);
      from = null;
      this.track.classList.remove('drag');
      if (dragging) {
        const slot = this.slot() - Math.sign(dx);
        if (!cancelled && Math.abs(dx) > 40 && (slot === 0 || slot === 1)) onView((this.model.mirror ? 1 - slot : slot) as BoardView);
        else this.place(0);
      } else if (!cancelled && moved < 14) {
        const p = this.hit(e.clientX, e.clientY);
        if (p) onTap(p);
      }
    };
    root.addEventListener('pointerup', (e) => finish(e, false));
    root.addEventListener('pointercancel', (e) => finish(e, true));
  }

  /** Platz der aktuellen Ansicht im Streifen; gespiegelt liegt die hohe Lage links. */
  private slot(): number { return WIDE.matches ? 0 : this.model!.mirror ? 1 - this.model!.view : this.model!.view; }
  private place(dx: number): void {
    const x = Math.max(-this.w, Math.min(0, -this.slot() * this.w + dx));
    this.track.style.transform = `translateX(${x}px)`;
  }

  private layout(view: BoardView): Layout {
    const m = this.model!;
    const wide = WIDE.matches;
    const [lo, hi] = wide ? [0, m.frets] : viewRange(view, m.frets);
    const left = view === 0 ? 56 : 68;
    const right = wide ? 16 : view === 0 ? 50 : 8;
    const length = this.w - left - right;
    const flipX = (v: number): number => (m.mirror ? this.w - v : v);
    const raw = (n: number): number => left + (length * (fretDistance(n) - fretDistance(lo))) / (fretDistance(hi) - fretDistance(lo));
    const top = 17;
    const dy = (this.h - top - 34) / (m.tuning.length - 1);
    return {
      lo, hi, dy, w: this.w,
      x: (n) => flipX(raw(n)),
      mid: (n) => flipX(n === 0 ? 34 : (raw(n - 1) + raw(n)) / 2),
      y: (s) => top + dy * (m.lowOnTop ? s : m.tuning.length - 1 - s),
    };
  }

  private hit(clientX: number, clientY: number): Position | null {
    const m = this.model!;
    const box = this.root.getBoundingClientRect();
    const view = WIDE.matches ? 0 : m.view;
    const l = this.layout(view);
    const last = m.tuning.length - 1;
    const row = Math.max(0, Math.min(last, Math.round((clientY - box.top - 17) / l.dy)));
    const string = m.lowOnTop ? row : last - row;
    const x = clientX - box.left;
    let best: Position | null = null;
    let dist = Infinity;
    for (let fret = view === 0 ? 0 : 12; fret <= l.hi; fret++) {
      const d = Math.abs(l.mid(fret) - x);
      if (d < dist) { dist = d; best = { string, fret }; }
    }
    return best;
  }

  render(model: BoardModel): void {
    this.model = model;
    this.w ||= this.root.clientWidth;
    this.h ||= this.root.clientHeight;
    if (!this.w || !this.h) return;
    this.root.classList.toggle('mirror', model.mirror);
    this.root.classList.toggle('withChord', !!model.voicing);
    this.flip.classList.toggle('left', (model.view === 1) !== model.mirror);
    this.flip.setAttribute('aria-label', model.view ? 'Bund 0 bis 12 zeigen' : `Bund 12 bis ${model.frets} zeigen`);
    this.views.forEach((svg, v) => {
      if (v && WIDE.matches) return;
      svg.setAttribute('viewBox', `0 0 ${this.w} ${this.h}`);
      svg.setAttribute('aria-hidden', String(!WIDE.matches && v !== model.view));
      svg.innerHTML = this.neck(this.layout(v as BoardView), v as BoardView) + this.dots(this.layout(v as BoardView), v as BoardView);
    });
    this.place(0);
  }

  private neck(l: Layout, view: BoardView): string {
    const m = this.model!;
    const last = m.tuning.length - 1;
    const top = Math.min(l.y(0), l.y(last));
    const bottom = Math.max(l.y(0), l.y(last));
    const centre = (top + bottom) / 2;
    let s = '';
    for (const n of INLAYS) {
      if (n > l.hi || (view === 1 && n < 12)) continue;
      const x = l.mid(n);
      s += n % 12 === 0
        ? `<circle class="inlay" cx="${x}" cy="${centre - l.dy}" r="6"/><circle class="inlay" cx="${x}" cy="${centre + l.dy}" r="6"/>`
        : `<circle class="inlay" cx="${x}" cy="${centre}" r="6"/>`;
    }
    for (let n = l.lo; n <= l.hi; n++) s += `<line class="${n === 0 ? 'nut' : 'fret'}" x1="${l.x(n)}" x2="${l.x(n)}" y1="${top - 4}" y2="${bottom + 4}"/>`;
    for (let i = 0; i <= last; i++) {
      s += `<line class="str" x1="${l.x(l.lo)}" x2="${l.x(l.hi)}" y1="${l.y(i)}" y2="${l.y(i)}" stroke-width="${2.6 - (i * 1.65) / last}"/>`;
      const name = m.label(mod12(m.tuning[i]));
      const at = view === 0 ? 10 : 57;
      s += `<text x="${m.mirror ? l.w - at : at}" y="${l.y(i)}">${i === last && last > 3 ? name.toLowerCase() : name}</text>`;
    }
    for (let n = view === 0 ? 1 : 12; n <= l.hi; n++) if (INLAYS.includes(n)) s += `<text x="${l.mid(n)}" y="${this.h - 9}">${n}</text>`;
    return s;
  }

  private dots(l: Layout, view: BoardView): string {
    const m = this.model!;
    // Am ganzen Hals liegen die hohen Bünde eng beieinander
    const r = Math.min(12, l.dy * 0.43, WIDE.matches ? Math.abs(l.x(l.hi) - l.x(l.hi - 1)) * 0.47 : 12);
    const played = new Set(m.played.map((p) => `${p.string}:${p.fret}`));
    const focus = m.echo && m.played.length === 1 ? m.tuning[m.played[0].string] + m.played[0].fret : null;
    const hints = new Set((m.hints ?? []).map((p) => `${p.string}:${p.fret}`));
    let s = '';
    for (let string = 0; string < m.tuning.length; string++) {
      for (let fret = view === 0 ? 0 : 12; fret <= l.hi; fret++) {
        const midi = m.tuning[string] + fret;
        const pc = mod12(midi);
        const inScale = m.scale.pcs.has(pc);
        let kind = '';
        if (m.voicing && m.voicing.frets[string] === fret) kind = pc === m.chordRoot ? 'root' : 'chord';
        else if (played.has(`${string}:${fret}`)) kind = 'played';
        else if (focus !== null && midi === focus) kind = 'same';
        else if (focus !== null && pc === mod12(focus)) kind = 'octave';
        else if (hints.has(`${string}:${fret}`)) kind = 'same';
        else if (inScale) kind = pc === m.tonic ? 'tonic' : 'scale';
        if (m.voicing && fret === 0 && m.voicing.frets[string] < 0 && !kind) kind = 'mute';
        if (!kind) continue;
        const x = l.mid(fret);
        const y = l.y(string);
        if (kind === 'mute') { s += `<text x="${x}" y="${y}">×</text>`; continue; }
        const foreign = isForeign(m.scale, pc) && ['played', 'same', 'octave'].includes(kind);
        const size = kind === 'scale' ? r * 0.82 : r;
        const dim = m.shape && !m.shape.has(`${string}:${fret}`) && (kind === 'scale' || kind === 'tonic');
        s += `<g class="dot ${kind}${foreign ? ' foreign' : ''}${dim ? ' dim' : ''}">${mark(x, y, size, foreign)}<text x="${x}" y="${y}">${m.label(pc)}</text></g>`;
      }
    }
    return s;
  }
}

/** Skalenfremde Töne sind eckig, damit sie nicht nur an der Farbe erkennbar sind. */
const mark = (x: number, y: number, r: number, foreign: boolean): string =>
  foreign ? `<rect x="${x - r * 0.95}" y="${y - r * 0.95}" width="${r * 1.9}" height="${r * 1.9}" rx="3"/>` : `<circle cx="${x}" cy="${y}" r="${r}"/>`;

export function legendHtml(): string {
  const item = (cls: string, text: string, foreign = false): string =>
    `<span><svg viewBox="0 0 20 20" aria-hidden="true"><g class="dot ${cls}">${mark(10, 10, 8, foreign)}</g></svg>${text}</span>`;
  return item('played', 'gespielter Ton') + item('same', 'gleiche Tonhöhe') + item('octave', 'gleicher Ton, andere Oktave') +
    item('scale', 'passt zum Stil') + item('played foreign', 'passt nicht zum Stil', true) + item('root', 'Hauptton im Akkord') + item('chord', 'Akkordton');
}
