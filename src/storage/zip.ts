/** Kleines ZIP ohne Kompression: WAV-Dateien lassen sich so auch am PC öffnen. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntry { name: string; blob: Blob }

export async function writeZip(entries: ZipEntry[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  const central: BlobPart[] = [];
  let offset = 0;
  let centralSize = 0;
  for (const { name, blob } of entries) {
    const bytes = new TextEncoder().encode(name);
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const common = (v: DataView, at: number): void => {
      v.setUint16(at, 20, true); v.setUint16(at + 2, 0x0800, true);
      v.setUint16(at + 8, 0x21, true); // 1.1.1980, das Feld verlangt ein gültiges Datum
      v.setUint32(at + 10, crc, true); v.setUint32(at + 14, blob.size, true); v.setUint32(at + 18, blob.size, true);
      v.setUint16(at + 22, bytes.length, true);
    };
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); common(local, 4);
    parts.push(local.buffer as ArrayBuffer, bytes, blob);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true); dir.setUint16(4, 20, true); common(dir, 6);
    dir.setUint32(42, offset, true);
    central.push(dir.buffer as ArrayBuffer, bytes);
    offset += 30 + bytes.length + blob.size;
    centralSize += 46 + bytes.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer as ArrayBuffer], { type: 'application/zip' });
}

export async function readZip(file: Blob): Promise<Map<string, Blob>> {
  const bad = new Error('Keine gültige Tunes-Datei');
  const tailStart = Math.max(0, file.size - 65557);
  const tail = new DataView(await file.slice(tailStart).arrayBuffer());
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--;
  if (at < 0) throw bad;
  const count = tail.getUint16(at + 10, true);
  const dirStart = tail.getUint32(at + 16, true);
  const dir = new DataView(await file.slice(dirStart, dirStart + tail.getUint32(at + 12, true)).arrayBuffer());
  const out = new Map<string, Blob>();
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw bad;
    if (dir.getUint16(p + 10, true) !== 0) throw new Error('Die ZIP-Datei ist komprimiert. Bitte die Originaldatei aus dem Export verwenden.');
    const size = dir.getUint32(p + 24, true);
    const nameLen = dir.getUint16(p + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLen));
    const localAt = dir.getUint32(p + 42, true);
    const local = new DataView(await file.slice(localAt, localAt + 30).arrayBuffer());
    if (local.byteLength < 30 || local.getUint32(0, true) !== 0x04034b50) throw bad;
    const start = localAt + 30 + local.getUint16(26, true) + local.getUint16(28, true);
    if (start + size > file.size) throw bad;
    out.set(name, file.slice(start, start + size));
    p += 46 + nameLen + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  return out;
}
