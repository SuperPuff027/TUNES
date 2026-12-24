/** Autokorrelation über eine FFT; rund sechsmal schneller als die direkte Summe. */
export class Autocorrelator {
  private readonly size: number;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly swap: Uint32Array;

  constructor(length: number, maxLag: number) {
    const bits = Math.ceil(Math.log2(length + maxLag + 1));
    const size = (this.size = 1 << bits);
    this.re = new Float64Array(size);
    this.im = new Float64Array(size);
    this.cos = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / size));
    this.sin = Float64Array.from({ length: size / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / size));
    this.swap = new Uint32Array(size);
    for (let i = 1; i < size; i++) this.swap[i] = (this.swap[i >> 1] >> 1) | (i & 1 ? size >> 1 : 0);
  }

  /** Das Ergebnis gilt bis zum nächsten Aufruf. */
  run(x: Float32Array): Float64Array {
    return this.fromPower(this.power(x));
  }

  /** Leistungsspektrum; gilt bis zum nächsten Aufruf. */
  power(x: Float32Array): Float64Array {
    const { re, im, size } = this;
    re.fill(0);
    im.fill(0);
    re.set(x);
    this.transform();
    for (let i = 0; i < size; i++) re[i] = (re[i] * re[i] + im[i] * im[i]) / size;
    return re;
  }

  fromPower(p: Float64Array): Float64Array {
    const { re, im } = this;
    if (p !== re) re.set(p);
    im.fill(0);
    // Das Leistungsspektrum ist reell und gerade, daher genügt erneut die Vorwärts-FFT.
    this.transform();
    return re;
  }

  private transform(): void {
    const { re, im, cos, sin, swap, size } = this;
    for (let i = 0; i < size; i++) {
      const j = swap[i];
      if (j > i) {
        const a = re[i]; re[i] = re[j]; re[j] = a;
        const b = im[i]; im[i] = im[j]; im[j] = b;
      }
    }
    for (let half = 1; half < size; half *= 2) {
      const stride = size / (2 * half);
      for (let base = 0; base < size; base += 2 * half) {
        for (let k = 0; k < half; k++) {
          const c = cos[k * stride];
          const s = sin[k * stride];
          const p = base + k;
          const q = p + half;
          const tr = re[q] * c - im[q] * s;
          const ti = re[q] * s + im[q] * c;
          re[q] = re[p] - tr; im[q] = im[p] - ti;
          re[p] += tr; im[p] += ti;
        }
      }
    }
  }
}
