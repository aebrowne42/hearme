// The blog builder's local server. No dependencies. Only reachable from this computer.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { newHome, newSite, VERSION } from './shared/model.js';
import { buildSite, publish } from './build.js';

const APP = import.meta.dirname;
const DATA = path.resolve(process.env.BLOG_DIR || APP);
const CONTENT = path.join(DATA, 'content'), ENTRIES = path.join(CONTENT, 'pages'), IMAGES = path.join(CONTENT, 'images'), FONTS = path.join(CONTENT, 'fonts');
const TRASH = path.join(CONTENT, 'trash'), OUT = path.join(DATA, 'site');
const FIRST_PORT = Number(process.env.PORT) || 4321;
const MAX_JSON = 5e6, MAX_IMAGE = 40e6, MAX_FONT = 10e6;

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.xml': 'application/xml; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif' };
const ID = /^[a-z0-9]{1,20}$/, IMAGE = /^[a-z0-9-]{4,60}\.(webp|jpg|png|gif)$/, FONT = /^[a-z0-9-]{4,60}\.(woff2|woff|ttf|otf)$/;

class Problem extends Error { constructor(status, message) { super(message); this.status = status; } }

// ---------- storage ----------
const readJson = async f => JSON.parse(await fs.readFile(f, 'utf8'));
async function writeJson(file, data) {
  // Write beside it, then swap, so a crash can't leave half a file.
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  for (let i = 0; ; i++) {
    try { return await fs.rename(tmp, file); } catch (e) {
      if (i > 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; // antivirus or sync holding the file
      await new Promise(r => setTimeout(r, 40 * (i + 1)));
    }
  }
}
const siteFile = path.join(CONTENT, 'site.json');
const entryFile = id => { if (!ID.test(id)) throw new Problem(400, 'Bad page id'); return path.join(ENTRIES, id + '.json'); };

async function prepare() {
  for (const d of [ENTRIES, IMAGES, FONTS, TRASH, OUT]) await fs.mkdir(d, { recursive: true });
  const has = f => fs.access(f).then(() => true, () => false);
  if (!await has(siteFile)) await writeJson(siteFile, { ...newSite(), rev: 1 });
  if (!await has(entryFile('home'))) await writeJson(entryFile('home'), { ...newHome(), rev: 1 });
}
async function load() {
  const names = (await fs.readdir(ENTRIES)).filter(f => f.endsWith('.json'));
  const entries = await Promise.all(names.map(async n => {
    try { return await readJson(path.join(ENTRIES, n)); } catch { throw new Problem(500, `content/pages/${n} is damaged and can't be read.`); }
  }));
  return { site: { ...newSite(), ...await readJson(siteFile) }, entries };
}

// One write at a time, so revision checks can't race.
let queue = Promise.resolve();
const inTurn = fn => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };

async function save(file, data) {
  let current = null;
  try { current = await readJson(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (current && current.rev !== data.rev) throw new Problem(409, 'This page was changed in another window. Reload to get the latest version.');
  const rev = (current?.rev || 0) + 1;
  await writeJson(file, { ...data, rev });
  return { rev };
}

// ---------- requests ----------
async function body(req, max) {
  const parts = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > max) throw new Problem(413, 'That file is too big.'); parts.push(c); }
  return Buffer.concat(parts);
}
const json = async req => { try { return JSON.parse(await body(req, MAX_JSON)); } catch (e) { throw e instanceof Problem ? e : new Problem(400, 'Unreadable request'); } };

function looksLike(ext, b) {
  const s = b.toString('latin1', 0, 12);
  return { webp: s.startsWith('RIFF') && s.endsWith('WEBP'), png: s.startsWith('\x89PNG'), jpg: b[0] === 0xff && b[1] === 0xd8, gif: s.startsWith('GIF8'), woff2: s.startsWith('wOF2'), woff: s.startsWith('wOFF'), otf: s.startsWith('OTTO'), ttf: s.startsWith('\0\x01\0\0') || s.startsWith('true') }[ext];
}

function run(cmd, args, opts = {}) { spawn(cmd, args, { detached: true, stdio: 'ignore', ...opts }).on('error', () => {}).unref(); }
function openPage(url) {
  if (process.platform === 'win32') run('explorer.exe', [url]); else run(process.platform === 'darwin' ? 'open' : 'xdg-open', [url]);
}
/** Shows a folder selected inside its parent, ready to be dragged. */
function revealFolder(dir) {
  if (process.platform === 'win32') run('explorer.exe', [`/select,"${dir}"`], { windowsVerbatimArguments: true });
  else if (process.platform === 'darwin') run('open', ['-R', dir]); else run('xdg-open', [path.dirname(dir)]);
}

async function api(req, url) {
  const [, , what, id] = url.pathname.split('/');
  const route = `${req.method} ${what}`;
  if (route === 'GET hello') return { app: 'blog-builder', data: DATA };
  if (route === 'GET state') return { ...await load(), version: VERSION };
  if (route === 'PUT site') { const d = await json(req); return inTurn(() => save(siteFile, d)); }
  if (route === 'PUT pages') {
    const d = await json(req);
    if (d.id !== id || !Array.isArray(d.rows)) throw new Problem(400, 'Bad page');
    return inTurn(() => save(entryFile(id), d));
  }
  if (route === 'DELETE pages') {
    if (id === 'home') throw new Problem(400, 'The front page can’t be deleted.');
    return inTurn(async () => { await fs.rename(entryFile(id), path.join(TRASH, `${id}-${Date.now()}.json`)); return {}; });
  }
  if (route === 'PUT images') {
    if (!IMAGE.test(id)) throw new Problem(400, 'Bad photo name');
    const data = await body(req, MAX_IMAGE);
    if (!looksLike(id.split('.').pop(), data)) throw new Problem(415, 'That file isn’t a photo this app can use.');
    await fs.writeFile(path.join(IMAGES, id), data, { flag: 'wx' });
    return {};
  }
  if (route === 'PUT fonts') {
    if (!FONT.test(id)) throw new Problem(400, 'Bad font name');
    const data = await body(req, MAX_FONT);
    if (!looksLike(id.split('.').pop(), data)) throw new Problem(415, 'That file isn’t a font this app can use.');
    await fs.writeFile(path.join(FONTS, id), data, { flag: 'wx' });
    return {};
  }
  if (route === 'POST publish') return inTurn(async () => {
    const { site, entries } = await load();
    const files = await buildSite({ site, entries, imagesDir: IMAGES, fontsDir: FONTS });
    await publish({ files, outDir: OUT, listFile: path.join(CONTENT, 'last-publish.json') });
    const revs = {};
    for (const e of entries) if (e.ready && !e.published) revs[e.id] = (await save(entryFile(e.id), { ...e, published: true })).rev;
    return { folder: OUT, pages: entries.filter(e => e.ready).length, revs };
  });
  if (route === 'POST open-folder') { revealFolder(OUT); return {}; }
  throw new Problem(404, 'Not found');
}

async function sendFile(res, root, name) {
  const file = path.resolve(root, name);
  if (!file.startsWith(path.resolve(root) + path.sep)) throw new Problem(404, 'Not found');
  const data = await fs.readFile(file).catch(() => { throw new Problem(404, 'Not found'); });
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  res.end(data);
}

async function preview(res, name) {
  if (name.startsWith('images/')) return sendFile(res, IMAGES, name.slice(7));
  const { site, entries } = await load();
  const files = await buildSite({ site, entries, imagesDir: IMAGES, fontsDir: FONTS, preview: true });
  const key = name === '' || name.endsWith('/') ? name + 'index.html' : name;
  if (!files.has(key) && files.has(key + '/index.html')) { res.writeHead(302, { Location: '/preview/' + key.split('/').map(encodeURIComponent).join('/') + '/' }); return res.end(); }
  const hit = files.get(key);
  if (hit?.file) return sendFile(res, path.dirname(hit.file), path.basename(hit.file));
  res.writeHead(hit ? 200 : 404, { 'Content-Type': TYPES[path.extname(hit ? key : '404.html')], 'Cache-Control': 'no-store' });
  res.end(hit ?? files.get('404.html'));
}

async function handle(req, res) {
  const { port } = server.address();
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  // Other websites open in the same browser must not be able to reach this server.
  if (!hosts.includes(req.headers.host)) throw new Problem(403, 'Not allowed');
  const url = new URL(req.url, 'http://localhost');
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { throw new Problem(400, 'Bad address'); }

  if (p.startsWith('/api/')) {
    const origin = req.headers.origin;
    if (req.method !== 'GET' && (req.headers['x-builder'] !== '1' || (origin && !hosts.includes(origin.replace('http://', ''))))) throw new Problem(403, 'Not allowed');
    const data = JSON.stringify(await api(req, url));
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(data);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new Problem(405, 'Not allowed');
  if (p === '/') return sendFile(res, path.join(APP, 'editor'), 'index.html');
  if (p === '/preview') { res.writeHead(302, { Location: '/preview/' }); return res.end(); }
  if (p.startsWith('/preview/')) return preview(res, p.slice(9));
  if (p.startsWith('/editor/')) return sendFile(res, path.join(APP, 'editor'), p.slice(8));
  if (p.startsWith('/shared/')) return sendFile(res, path.join(APP, 'shared'), p.slice(8));
  if (p.startsWith('/images/')) return sendFile(res, IMAGES, p.slice(8));
  if (p.startsWith('/fonts/')) return sendFile(res, FONTS, p.slice(7));
  throw new Problem(404, 'Not found');
}

const server = http.createServer((req, res) => handle(req, res).catch(e => {
  if (!e.status) console.error(e);
  if (res.headersSent) return res.end();
  res.writeHead(e.status || 500, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: e.status ? e.message : `Something went wrong: ${e.message}` }));
}));

const wantsOpen = process.argv.includes('--open');
function listen(port) {
  server.once('error', async e => {
    if (e.code !== 'EADDRINUSE' || port > FIRST_PORT + 20) throw e;
    // Already running? Just bring it up again rather than starting a second copy.
    const twin = await fetch(`http://127.0.0.1:${port}/api/hello`, { signal: AbortSignal.timeout(1500) }).then(r => r.json()).catch(() => null);
    if (twin?.app === 'blog-builder' && twin.data === DATA) {
      console.log('Your blog builder is already running. Opening it.');
      if (wantsOpen) openPage(`http://localhost:${port}/`);
      return;
    }
    listen(port + 1);
  });
  server.listen(port, '127.0.0.1');
}
server.on('listening', () => {
  const at = `http://localhost:${server.address().port}/`;
  console.log(`\n  Your blog builder is open at ${at}\n\n  Keep this window open while you work. Close it when you are done.\n`);
  if (wantsOpen) openPage(at);
});
await prepare();
listen(FIRST_PORT);
