import type { Take } from '../music/take';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('tunes', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('takes', { keyPath: 'id' });
      req.result.createObjectStore('audio');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error); };
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, work: (takes: IDBObjectStore, audio: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['takes', 'audio'], mode);
    const req = work(tx.objectStore('takes'), tx.objectStore('audio'));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

export async function listTakes(): Promise<Take[]> {
  const all = (await run<Take[]>('readonly', (t) => t.getAll())) ?? [];
  return all.sort((a, b) => b.createdAt - a.createdAt);
}
export async function loadAudio(id: string): Promise<Blob | undefined> {
  const data = await run<Blob | ArrayBuffer | undefined>('readonly', (_, a) => a.get(id));
  return data instanceof ArrayBuffer ? new Blob([data], { type: 'audio/wav' }) : data;
}
/** Ohne `audio` bleibt eine vorhandene Tonaufnahme erhalten. */
export async function saveTake(take: Take, audio?: Blob | null): Promise<void> {
  // Als ArrayBuffer: Safari kann gespeicherte Blobs später mitunter nicht mehr lesen
  const data = audio ? await audio.arrayBuffer() : null;
  await run('readwrite', (t, a) => { t.put(take); if (data) a.put(data, take.id); });
}
export async function deleteTake(id: string): Promise<void> {
  await run('readwrite', (t, a) => { t.delete(id); a.delete(id); });
}
