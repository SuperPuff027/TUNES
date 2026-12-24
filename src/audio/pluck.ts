/** Gezupfte Saite nach Karplus-Strong. */
export function pluck(freq: number, sampleRate: number, seconds: number, random: () => number = Math.random): Float32Array<ArrayBuffer> {
  const period = sampleRate / freq - 0.5; // das Mittelwertfilter verzögert um einen halben Wert
  const size = Math.floor(period);
  const frac = period - size;
  const line = new Float32Array(size + 1);
  let prev = 0;
  for (let i = 0; i <= size; i++) { // weicherer Anschlag durch geglättetes Rauschen
    prev = 0.5 * prev + 0.5 * (random() * 2 - 1);
    line[i] = prev;
  }
  const mean = line.reduce((a, b) => a + b, 0) / line.length;
  const out = new Float32Array(Math.floor(sampleRate * seconds));
  const decay = 0.001 ** (1 / (freq * (freq < 200 ? 5 : 3)));
  let last = 0;
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const at = i % (size + 1);
    const next = (at + 1) % (size + 1);
    const y = i <= size ? line[at] - mean : line[at] + (line[next] - line[at]) * (1 - frac);
    out[i] = y;
    line[at] = decay * 0.5 * (y + last);
    last = y;
    peak = Math.max(peak, Math.abs(y));
  }
  for (let i = 0; i < out.length; i++) out[i] /= peak || 1;
  return out;
}
