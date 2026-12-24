import { mod12 } from '../music/notes';
import type { Voicing } from '../music/voicings';

/** Griffbild, quer wie das Griffbrett der Hauptansicht. */
export function shapeSvg(v: Voicing, tuning: number[], root: number, label: (pc: number) => string, mirror: boolean, lowOnTop: boolean): string {
  const highest = Math.max(...v.frets);
  const start = highest <= 4 ? 1 : v.position;
  const W = 220, x0 = 38, cell = 42, dy = 17, y0 = 10;
  const fx = (x: number): number => (mirror ? W - x : x);
  const y = (s: number): number => y0 + dy * (lowOnTop ? s : 5 - s);
  let s = '';
  for (let i = 0; i <= 4; i++) s += `<line x1="${fx(x0 + i * cell)}" x2="${fx(x0 + i * cell)}" y1="${y0}" y2="${y0 + 5 * dy}" stroke-width="${i === 0 && start === 1 ? 5 : 1.5}"/>`;
  for (let i = 0; i < 6; i++) s += `<line x1="${fx(x0)}" x2="${fx(x0 + 4 * cell)}" y1="${y(i)}" y2="${y(i)}"/>`;
  for (let i = 0; i < 4; i++) s += `<text x="${fx(x0 + (i + 0.5) * cell)}" y="${y0 + 5 * dy + 14}">${start + i}</text>`;
  if (v.barre) {
    const x = fx(x0 + (v.barre.fret - start + 0.5) * cell);
    s += `<line class="barre" x1="${x}" x2="${x}" y1="${y(v.barre.from)}" y2="${y(v.barre.to)}"/>`;
  }
  v.frets.forEach((f, i) => {
    if (f < 0) { s += `<text x="${fx(20)}" y="${y(i)}">×</text>`; return; }
    const pc = mod12(tuning[i] + f);
    const x = fx(f === 0 ? 20 : x0 + (f - start + 0.5) * cell);
    s += `<circle class="${pc === root ? 'toneRoot' : 'tone'}" cx="${x}" cy="${y(i)}" r="8"/><text class="in" x="${x}" y="${y(i)}">${label(pc)}</text>`;
  });
  const text = v.frets.map((f) => (f < 0 ? '×' : f)).join(' ');
  return `<svg class="shape" viewBox="0 0 ${W} 116" role="img" aria-label="Griff von tiefer zu hoher Saite: ${text}">${s}</svg>`;
}
