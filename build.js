// Builds the published website as a map of file path -> contents.
import fs from 'node:fs/promises';
import path from 'node:path';
import { makeContext, renderDocument, describe, safeUrl, esc } from './shared/render.js';
import { siteStyle, fontsUsed, fontOf, ownFace } from './shared/look.js';
import { newEntry, newBlock, newCol, newRow, imagesIn } from './shared/model.js';

const SHARED = path.join(import.meta.dirname, 'shared');

/** Values are text, or { file } for something to copy as is. */
export async function buildSite({ site, entries, imagesDir, fontsDir, preview = false }) {
  const out = new Map();
  const ctx = root => makeContext({ site, entries, root, preview });
  const top = ctx('./'), sub = ctx('../');

  for (const entry of top.entries) {
    if (entry.kind === 'home') out.set('index.html', renderDocument(entry, top));
    else out.set(`${top.slugs.get(entry.id)}/index.html`, renderDocument(entry, sub));
  }

  const page = (title, rows, slug) => ({ ...newEntry('page'), id: '_' + slug, title, header: 'plain', rows, slugOverride: slug });
  const rowOf = block => newRow([newCol(1, 12, [block])]);
  out.set('posts/index.html', renderDocument(page('All posts', [rowOf(newBlock('posts', { layout: 'list', count: 0 }))], 'posts'), sub));

  // A missing page can be requested from any depth, so its links must be absolute.
  let base = '/';
  try { if (site.url) base = new URL(safeUrl(site.url)).pathname.replace(/\/*$/, '/'); } catch { /* keep / */ }
  const lost = newBlock('text', { html: `<p>That address doesn’t lead anywhere. <a href="${base}">Go to the front page</a>.</p>` });
  out.set('404.html', renderDocument(page('Page not found', [rowOf(lost)], '404'), ctx(preview ? '/preview/' : base)));

  if (site.url) out.set('feed.xml', feed(site, top));

  // Only the fonts that pages going out actually use.
  let css = '';
  for (const font of fontsUsed(site, top.entries)) {
    const own = fontOf(font, site).file;
    if (own) { const f = path.basename(own); css += ownFace({ id: font, file: f }, 'fonts/'); out.set('assets/fonts/' + f, { file: path.join(fontsDir, f) }); continue; }
    const text = await fs.readFile(path.join(SHARED, 'fonts', font + '.css'), 'utf8');
    css += text.replace(/url\(([^)]+)\)/g, (_, f) => { out.set('assets/fonts/' + f, { file: path.join(SHARED, 'fonts', f) }); return `url(fonts/${f})`; });
  }
  out.set('assets/fonts.css', css);
  out.set('assets/site.css', { file: path.join(SHARED, 'site.css') });
  out.set('assets/site.js', { file: path.join(SHARED, 'site.js') });
  const letter = esc([...(site.name.trim() || 'B')][0].toUpperCase());
  const on = siteStyle(site).match(/--on-accent:(#\w+)/)[1];
  out.set('assets/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${esc(site.colours.accent)}"/><text x="32" y="48" font-family="Georgia,serif" font-weight="700" font-size="46" text-anchor="middle" fill="${on}">${letter}</text></svg>`);

  // Only photos used on pages that are going out. Photos in drafts stay private.
  for (const entry of top.entries) for (const im of imagesIn(entry)) for (const f of [im.src, im.small]) {
    if (f) out.set('images/' + f, { file: path.join(imagesDir, path.basename(f)) });
  }
  return out;
}

function feed(site, ctx) {
  const base = safeUrl(site.url).replace(/\/*$/, '/');
  const items = ctx.posts.slice(0, 20).map(p => {
    const url = base + encodeURIComponent(ctx.slugs.get(p.id)) + '/';
    return `<item><title>${esc(p.title || 'Untitled')}</title><link>${esc(url)}</link><guid>${esc(url)}</guid><pubDate>${new Date(p.date + 'T00:00:00Z').toUTCString()}</pubDate><description>${esc(describe(p))}</description></item>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>${esc(site.name || 'My blog')}</title><link>${esc(base)}</link><description>${esc(site.tagline || site.name || 'My blog')}</description>
${items.join('\n')}
</channel></rss>
`;
}

/** Writes the site. Removes only files that an earlier publish created. */
export async function publish({ files, outDir, listFile }) {
  let before = [];
  try { before = JSON.parse(await fs.readFile(listFile, 'utf8')); } catch { /* first time */ }
  // Check every source exists before touching the live folder.
  for (const [name, v] of files) if (v.file) await fs.access(v.file).catch(() => { throw new Error(`A photo or file is missing: ${path.basename(v.file)} (needed for ${name})`); });
  for (const [name, v] of files) {
    const to = path.join(outDir, name);
    await fs.mkdir(path.dirname(to), { recursive: true });
    if (v.file) await fs.copyFile(v.file, to); else await fs.writeFile(to, v);
  }
  const root = path.resolve(outDir) + path.sep;
  for (const name of before) {
    const old = path.resolve(outDir, name);
    if (files.has(name) || !old.startsWith(root)) continue;
    await fs.rm(old, { force: true });
    await fs.rmdir(path.dirname(old)).catch(() => {}); // only succeeds when empty
  }
  await fs.writeFile(listFile, JSON.stringify([...files.keys()], null, 1));
}
