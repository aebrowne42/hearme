// Shrinks photos in the browser before saving them. Re-encoding also strips
// hidden data such as the GPS position a phone stores in each picture.
import { uid } from '/shared/model.js';

const EXT = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' };

async function put(name, blob) {
  const r = await fetch('/api/images/' + name, { method: 'PUT', headers: { 'X-Builder': '1' }, body: blob });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The photo could not be saved.');
}

async function scaled(bitmap, max) {
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bitmap.width * k)); c.height = Math.max(1, Math.round(bitmap.height * k));
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.84));
  if (!blob) throw new Error('That photo is too large for this browser to handle.');
  return { blob, w: c.width, h: c.height };
}

/** Saves a file and returns the record stored in the page. */
export async function addPhoto(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch {
    throw new Error(`“${file.name}” can’t be opened. If it came from an iPhone it may be HEIC: save it as a JPEG and try again.`);
  }
  const id = `${Date.now().toString(36)}-${uid()}`;
  if (file.type === 'image/gif') { // keep the animation
    await put(id + '.gif', file);
    return { src: id + '.gif', w: bitmap.width, h: bitmap.height };
  }
  const big = await scaled(bitmap, 2400);
  const src = `${id}.${EXT[big.blob.type]}`;
  await put(src, big.blob);
  const rec = { src, w: big.w, h: big.h };
  if (Math.max(big.w, big.h) > 1200) {
    const s = await scaled(bitmap, 1000);
    rec.small = `${id}-s.${EXT[s.blob.type]}`; rec.smallW = s.w;
    await put(rec.small, s.blob);
  }
  bitmap.close();
  return rec;
}
