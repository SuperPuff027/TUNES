// Zeichnet die App-Icons als PNG ohne weitere Pakete: npm run icons
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const BG = [36, 29, 27], STRING = [195, 192, 182], FRET = [92, 88, 86], DOT = [255, 190, 59];
function colour(x, y) {
  if (Math.hypot(x - 0.56, y - 0.5) < 0.15) return DOT;
  for (const [i, sy] of [0.24, 0.37, 0.5, 0.63, 0.76].entries()) if (Math.abs(y - sy) < 0.006 + i * 0.002) return STRING;
  for (const fx of [0.3, 0.82]) if (Math.abs(x - fx) < 0.012) return FRET;
  return BG;
}
function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sum = [0, 0, 0];
    for (let k = 0; k < 16; k++) colour((x + ((k % 4) + 0.5) / 4) / size, (y + ((k >> 2) + 0.5) / 4) / size).forEach((c, i) => { sum[i] += c / 16; });
    sum.forEach((c, i) => { raw[y * (size * 3 + 1) + 1 + x * 3 + i] = Math.round(c); });
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
for (const size of [180, 192, 512]) writeFileSync(new URL(`../public/icon-${size}.png`, import.meta.url), png(size));
