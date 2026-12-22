import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
import { newEntry, rowWith } from '../shared/model.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-test-')), PORT = 4760;
const base = `http://localhost:${PORT}`;
let server;
const send = (method, url, body, headers = {}) => fetch(base + url, { method, body: body && !Buffer.isBuffer(body) ? JSON.stringify(body) : body, headers: { 'X-Builder': '1', ...headers } });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const site = f => path.join(dir, 'site', f);
const rec = src => ({ src, w: 1, h: 1 });

before(async () => {
  server = spawn(process.execPath, [path.join(import.meta.dirname, '../server.js')], { env: { ...process.env, BLOG_DIR: dir, PORT: String(PORT) } });
  await new Promise(r => server.stdout.once('data', r));
});
after(() => { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test('other websites cannot reach the server', async () => {
  assert.equal((await fetch(base + '/api/publish', { method: 'POST' })).status, 403);
  assert.equal((await send('POST', '/api/publish', null, { Origin: 'https://evil.example' })).status, 403);
  const status = await new Promise(r => http.get({ port: PORT, host: '127.0.0.1', path: '/api/state', headers: { Host: 'evil.example' } }, x => { x.resume(); r(x.statusCode); }));
  assert.equal(status, 403);
});

test('files outside the app are out of reach', async () => {
  for (const p of ['/shared/..%2fserver.js', '/images/..%2f..%2fcontent%2fsite.json', '/editor/%2e%2e%2f%2e%2e%2fpackage.json', '/images/..%5csite.json']) assert.equal((await fetch(base + p)).status, 404, p);
  assert.equal((await send('PUT', '/api/images/..%2fx.png', png)).status, 400);
  assert.equal((await send('PUT', '/api/images/abcd.png', Buffer.from('<script>'))).status, 415);
  assert.equal((await send('PUT', '/api/fonts/..%2fx.ttf', Buffer.from('wOF2'))).status, 400);
  assert.equal((await send('PUT', '/api/fonts/mine.woff2', Buffer.from('<script>'))).status, 415);
});

test('drafts and their photos stay private, and taking a post down removes it', async () => {
  for (const n of ['shown1.png', 'secret1.png']) assert.equal((await send('PUT', '/api/images/' + n, png)).status, 200);
  const live = { ...newEntry('post'), title: 'Out <now>', ready: true, comments: true, rows: [rowWith('photo', { image: rec('shown1.png') }), rowWith('text', { html: '' })] };
  const draft = { ...newEntry('post'), title: 'My secret', cover: rec('secret1.png') };
  live.rows.push(rowWith('text', { html: `<p>See <a href="entry:${draft.id}">this</a> and <a href="entry:home">home</a></p>` }));
  for (const e of [live, draft]) e.rev = (await (await send('PUT', '/api/pages/' + e.id, e)).json()).rev;
  const r = await (await send('POST', '/api/publish')).json();
  assert.ok(fs.existsSync(site('out-now/index.html')) && fs.existsSync(site('images/shown1.png')));
  assert.ok(!fs.existsSync(site('images/secret1.png')) && !fs.existsSync(site('my-secret/index.html')));
  const page = fs.readFileSync(site('out-now/index.html'), 'utf8');
  assert.match(page, /Out &lt;now&gt;/); assert.doesNotMatch(page, /contenteditable|data-block|entry:|<now>/);
  assert.match(page, /See this and <a href="\.\.\/">home<\/a>/);
  for (const f of ['index.html', 'posts/index.html', '404.html']) assert.doesNotMatch(fs.readFileSync(site(f), 'utf8'), /secret/i);

  fs.writeFileSync(site('CNAME'), 'mine'); // a file the author put there
  live.rev = r.revs[live.id]; live.ready = false;
  assert.equal((await send('PUT', '/api/pages/' + live.id, live)).status, 200);
  await send('POST', '/api/publish');
  assert.ok(!fs.existsSync(site('out-now')) && !fs.existsSync(site('images/shown1.png')));
  assert.ok(fs.existsSync(site('CNAME')) && fs.existsSync(site('index.html')));
});

test('an out of date window cannot overwrite newer work', async () => {
  const e = newEntry('page');
  assert.equal((await send('PUT', '/api/pages/' + e.id, e)).status, 200);
  assert.equal((await send('PUT', '/api/pages/' + e.id, { ...e, rev: 1, title: 'A' })).status, 200);
  assert.equal((await send('PUT', '/api/pages/' + e.id, { ...e, rev: 1, title: 'B' })).status, 409);
});

test('with an address set, the feed and comments appear', async () => {
  const { site: s } = await (await fetch(base + '/api/state')).json();
  await send('PUT', '/api/site', { ...s, name: 'N', url: 'example.org/blog', commentsCode: '<div data-id="{{page_id}}" data-url="{{page_url}}"></div>' });
  const e = { ...newEntry('post'), title: 'Hi', ready: true };
  await send('PUT', '/api/pages/' + e.id, e); await send('POST', '/api/publish');
  assert.match(fs.readFileSync(site('feed.xml'), 'utf8'), /<link>https:\/\/example\.org\/blog\/hi\/<\/link>/);
  assert.match(fs.readFileSync(site('hi/index.html'), 'utf8'), new RegExp(`data-id="${e.id}" data-url="https://example.org/blog/hi/"`));
  assert.match(fs.readFileSync(site('404.html'), 'utf8'), /href="\/blog\/assets\/site\.css"/);
});

test('a font the author added is published only while it is used', async () => {
  assert.equal((await send('PUT', '/api/fonts/mytest1.woff2', Buffer.from('wOF2 pretend'))).status, 200);
  const put = async looks => {
    const { site: s } = await (await fetch(base + '/api/state')).json();
    await send('PUT', '/api/site', { ...s, fonts: [{ id: 'mytest1', file: 'mytest1.woff2', label: 'Mine' }], looks });
    await send('POST', '/api/publish');
  };
  await put({ name: { font: 'mytest1' } });
  assert.ok(fs.existsSync(site('assets/fonts/mytest1.woff2')));
  assert.match(fs.readFileSync(site('assets/fonts.css'), 'utf8'), /font-family:'mytest1';src:url\(fonts\/mytest1\.woff2\)/);
  await put({});
  assert.ok(!fs.existsSync(site('assets/fonts/mytest1.woff2')));
});
