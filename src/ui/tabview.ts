import type { Tab, TabTrack } from '../music/tab';

const TOP = 18;
const PAD = 26;
const LENGTHS: Record<number, string> = { 4: '1/1', 3: '1/2.', 2: '1/2', 1.5: '1/4.', 1: '1/4', 0.75: '1/8.', 0.5: '1/8', 0.25: '1/16' };
export const lengthName = (dur: number): string => LENGTHS[dur] ?? '';

/** Tab-Zeilen zum seitlichen Rollen. Gezeichnet wird nur der sichtbare Ausschnitt, damit auch lange Lieder flüssig laufen. */
export class TabView {
  private readonly space = document.createElement('div');
  private readonly svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private x: number[] = [];
  private track: TabTrack | null = null;
  private bars = new Map<number, number>();
  private cursor = 0;
  private editing = false;
  private size = 0;

  constructor(private readonly root: HTMLElement, onPick: (beat: number) => void) {
    root.append(this.space);
    this.space.append(this.svg);
    root.addEventListener('scroll', () => this.draw());
    new ResizeObserver(() => { this.follow(); this.draw(); }).observe(root);
    root.addEventListener('click', (e) => {
      if (!this.track) return;
      const x = e.clientX - this.space.getBoundingClientRect().left;
      onPick(this.at(x));
    });
  }

  private at(x: number): number {
    let i = 0;
    while (i + 1 < this.size && this.x[i + 1] <= x) i++;
    return i;
  }

  show(tab: Tab, track: TabTrack, cursor: number, editing: boolean): void {
    this.track = track;
    this.editing = editing;
    this.size = track.beats.length;
    this.x = [PAD];
    track.beats.forEach((b, i) => { this.x.push(this.x[i] + 24 + 20 * Math.min(4, b.dur) ** 0.7); });
    // Taktstrich vor dem ersten Schlag, der im Takt beginnt
    this.bars.clear();
    let i = 0;
    tab.bars.forEach((at, n) => {
      while (i < this.size && track.beats[i].at < at - 1e-6) i++;
      if (i < this.size) this.bars.set(i, n + 1);
    });
    const height = this.height();
    this.space.style.cssText = `width:${this.x[this.size] + PAD}px;height:${height}px`;
    this.root.style.height = `${height + 2}px`;
    this.move(cursor, true);
  }

  move(cursor: number, force = false): void {
    if (!force && cursor === this.cursor) return;
    this.cursor = cursor;
    this.follow();
    this.draw();
  }

  private gap(): number { return innerHeight < 440 ? 11 : 14; }
  private height(): number { return TOP + this.gap() * ((this.track?.tuning.length ?? 6) - 1) + (this.editing ? 24 : 12); }

  private follow(): void {
    if (this.track) this.root.scrollLeft = this.x[this.cursor] - this.root.clientWidth * 0.35;
  }

  private draw(): void {
    const track = this.track;
    const width = this.root.clientWidth;
    if (!track || !width) return;
    const left = Math.max(0, this.root.scrollLeft - 100);
    const right = Math.min(this.root.scrollLeft + width + 100, this.x[this.size] + PAD);
    const gap = this.gap();
    const n = track.tuning.length;
    const y = (string: number): number => TOP + gap * (n - 1 - string);
    const bottom = y(0);
    this.svg.style.cssText = `position:absolute;left:${left}px;top:0;width:${right - left}px;height:${this.height()}px`;
    this.svg.setAttribute('viewBox', `${left} 0 ${right - left} ${this.height()}`);
    const from = this.at(left);
    let s = `<rect class="cursor" x="${this.x[this.cursor]}" y="3" width="${this.x[this.cursor + 1] - this.x[this.cursor]}" height="${bottom + 4}" rx="4"/>`;
    for (let i = 0; i < n; i++) s += `<line class="line" x1="${left}" x2="${right}" y1="${y(i)}" y2="${y(i)}"/>`;
    for (let i = from; i < this.size && this.x[i] < right; i++) {
      const bar = this.bars.get(i);
      if (bar) s += `<line class="bar" x1="${this.x[i]}" x2="${this.x[i]}" y1="${TOP}" y2="${bottom}"/><text class="num" x="${this.x[i] + 3}" y="9">${bar}</text>`;
      const mid = this.x[i] + 14;
      for (const note of track.beats[i].notes) {
        const text = note.dead ? '×' : note.tie ? `(${note.fret})` : String(note.fret);
        const w = 5 + text.length * 7;
        s += `<rect class="${i === this.cursor ? 'under on' : 'under'}" x="${mid - w / 2}" y="${y(note.string) - 6}" width="${w}" height="12"/><text class="${i === this.cursor ? 'on' : ''}" x="${mid}" y="${y(note.string)}">${text}</text>`;
      }
      if (this.editing) s += `<text class="num mid" x="${mid}" y="${bottom + 15}">${lengthName(track.beats[i].dur)}</text>`;
    }
    this.svg.innerHTML = s;
  }
}
