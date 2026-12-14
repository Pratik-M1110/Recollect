// Cover images. Instagram's image links expire, so each cover is saved once on the phone
// (app storage, a few tens of KB each). Covers on screen are fetched first.
import { Directory, File, Paths } from 'expo-file-system';

const wanted: number[] = [];
let listener: (() => void) | null = null;

/** A cover is on screen and missing: fetch it soon. */
export function wantThumb(id: number): void {
  const i = wanted.indexOf(id);
  if (i === 0) return;
  if (i > 0) wanted.splice(i, 1);
  wanted.unshift(id); // latest on screen first
  if (wanted.length > 200) wanted.length = 200;
  listener?.();
}

export function wantedIds(): readonly number[] {
  return wanted;
}

export function dropWanted(id: number): void {
  const i = wanted.indexOf(id);
  if (i >= 0) wanted.splice(i, 1);
}

export function onWanted(fn: () => void): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

let dir: Directory | null = null;
function thumbsDir(): Directory {
  if (!dir) {
    dir = new Directory(Paths.document, 'thumbs');
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

/** Downloads the cover and returns its local uri. */
export async function saveThumb(url: string, name: string): Promise<string> {
  const dest = new File(thumbsDir(), `${name.replace(/[^A-Za-z0-9_-]/g, '_')}.jpg`);
  const f = await File.downloadFileAsync(url, dest, { idempotent: true });
  return f.uri;
}
