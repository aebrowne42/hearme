import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { newSite, newEntry, rowWith, newHome } from '../shared/model.js';
import { FONTS } from '../shared/fonts.js';
import { TYPE_SETS, PALETTES, lookCss, spanCss, siteStyle, siteFonts, fontOf, fontsUsed, contrast, readableOn, mergeLook } from '../shared/look.js';
import { makeContext, renderDocument, describe } from '../shared/render.js';

const site = (more = {}) => ({ ...newSite(), name: 'N', ...more });
const page = (type, props) => ({ ...newEntry('post'), title: 'T', ready: true, rows: [rowWith(type, props)] });
const html = (entry, s = site()) => renderDocument(entry, makeContext({ site: s, entries: [newHome(), entry] }));

test('every font has its files and its licence', () => {
  const dir = path.join(import.meta.dirname, '../shared/fonts');
  for (const f of FONTS) {
    const css = fs.readFileSync(path.join(dir, f.id + '.css'), 'utf8');
    assert.ok(css.includes(`'${f.label}'`), f.id);
    for (const [, file] of css.matchAll(/url\(([^)]+)\)/g)) assert.ok(fs.existsSync(path.join(dir, file)), file);
    assert.match(fs.readFileSync(path.join(dir, 'licences', f.id + '.txt'), 'utf8'), /SIL OPEN FONT LICENSE/i, f.id);
  }
  for (const t of Object.values(TYPE_SETS)) for (const k of ['head', 'body', 'small']) assert.ok(fontOf(t[k], site()), t[k]);
});

test('every palette can be read', () => {
  for (const p of PALETTES) assert.ok(contrast(p.paper, p.ink) >= 7, p.label);
});

test('words chosen for a background can always be read', () => {
  for (const p of PALETTES) for (const bg of ['#000000', '#ffffff', '#808080', '#f0bd3a', '#12356b', '#c4003f']) assert.ok(contrast(readableOn(bg, site({ colours: p })), bg) >= 4.5, `${p.label} ${bg}`);
});

test('nothing stored in a look can break out into other CSS', () => {
  const bad = { font: "x';}body{", size: '20px;color:red', weight: 'bold;', track: 'a', lead: '1}', colour: 'red;background:url(//evil)' };
  assert.equal(lookCss(bad, site()), '');
  assert.equal(spanCss({ f: bad.font, s: bad.size, c: bad.colour, h: 'url(//evil)' }, site()), '');
  assert.doesNotMatch(siteStyle(site({ looks: { head: bad, body: bad, small: bad }, width: 'evil;', colours: { paper: 'red;', ink: '', accent: null } })), /evil|red|undefined|NaN/);
  assert.match(lookCss({ size: 99999 }, site()), /15rem/); // held to the largest size allowed
});

test('a block follows the design, then the shared style, then its own', () => {
  const s = site({ looks: { heading: { font: 'lora', size: 40 } } });
  assert.deepEqual(mergeLook(s, 'heading', { size: 60 }), { font: 'lora', size: 60 });
  const out = html(page('heading', { text: 'Hi', look: { size: 60 } }), s);
  assert.match(out, /<h2[^>]*style="font-family:&#39;Lora&#39;[^"]*font-size:max\(1\.5rem,min\(3\.75rem/);
  assert.doesNotMatch(html(page('heading', { text: 'Hi' })), /<h2[^>]*style=/);
});

test('styled words reach readers as plain styles, and never split a word in summaries', () => {
  const entry = page('text', { html: '<p>W<span data-f="lora" data-s="30" data-c="accent" data-h="#fff2a8">or</span>d <span data-c="x&quot; onload=&quot;y">two</span></p>' });
  const out = html(entry);
  assert.match(out, /W<span class="marked" style="font-family:[^"]*font-size:[^"]*background-color:#fff2a8;color:var\(--accent\)">or<\/span>d <span>two<\/span>/);
  assert.doesNotMatch(out, /data-[fsch]=|onload/);
  assert.equal(describe(entry), 'Word two');
});

test('only fonts in use are published', () => {
  const s = site({ fonts: [{ id: 'my1', file: 'my1.woff2', label: 'Mine' }], looks: { head: { font: 'my1' } } });
  const entry = page('text', { html: '<p><span data-f="caveat">a</span></p>', look: { font: 'lora' } });
  assert.deepEqual(fontsUsed(s, [entry]).sort(), ['caveat', 'libre-franklin', 'lora', 'my1', 'source-serif-4']);
  assert.equal(siteFonts({ ...s, fonts: [] }).head.id, 'league-gothic'); // a removed font falls back to the design
});

test('blogs made before looks existed still work', () => {
  const { looks, fonts, width, air, round, bars, allPosts, ...old } = site();
  const { looks: a, titleAlign, ...entry } = page('text', { html: '<p>Hi</p>' });
  assert.doesNotMatch(html(entry, old), /undefined|NaN/);
});
