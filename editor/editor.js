import * as M from '/shared/model.js';
import { makeContext, renderBody, richText, formatDate, safeUrl } from '/shared/render.js';
import { TYPE_SETS, PALETTES, siteStyle, siteFonts, textSize, fontOf, stackOf, familyOf, lookCss, mergeLook, colours, contrast, readableOn } from '/shared/look.js';
import { FONTS } from '/shared/fonts.js';
import { clean, cleanPaste, plainOf, styleWords } from '/editor/text.js';
import { lookControls, fontMenu, sizeMenu, colourMenu, clampSize, closeMenu, menuOpen, addFont, loadOwnFonts } from '/editor/lettering.js';
import { addPhoto } from '/editor/photos.js';
import { h, seg, toggle, input, area, range, select, btn, group, focusPicker } from '/editor/controls.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), canvas = $('canvas'), over = $('over'), scroller = $('scroller'), dialog = $('dialog');

let site, entries = [], cur;
let sel = null;          // { type:'block' | 'part', id, field } — field is the piece of text being edited
let tab = 'blocks', view = 'desktop', photoAt = 0;
let past = [], future = [], lastKey = '', lastTime = 0;

// ---------- talking to the server ----------
async function call(method, url, data) {
  let r;
  try { r = await fetch('/api/' + url, { method, headers: { 'X-Builder': '1', 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) }); } catch { throw Object.assign(new Error('The builder has stopped. Open “Start blog builder” again and your changes will save.'), { offline: true }); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || 'Something went wrong.'), { status: r.status });
  return out;
}

const dirty = new Set();
let saveTimer = 0, saving = null, stuck = false;
function status(text, bad = false) { $('saved').textContent = text; $('saved').classList.toggle('bad', bad); }
function touch(thing, wait = 500) {
  dirty.add(thing);
  if (stuck) return;
  status('Saving…');
  clearTimeout(saveTimer); saveTimer = setTimeout(() => flush().catch(() => {}), wait);
}
/** Saves everything outstanding. Rejects if it could not. */
function flush() {
  clearTimeout(saveTimer);
  saving = (saving || Promise.resolve()).catch(() => {}).then(async () => {
    while (dirty.size) {
      const thing = dirty.values().next().value;
      dirty.delete(thing);
      try {
        const { rev } = await call('PUT', thing === site ? 'site' : 'pages/' + thing.id, thing);
        thing.rev = rev;
      } catch (e) {
        dirty.add(thing);
        status(`Not saved. ${e.message}`, true);
        if (e.status === 409) stuck = true; else { clearTimeout(saveTimer); saveTimer = setTimeout(() => flush().catch(() => {}), 3000); }
        throw e;
      }
    }
    status('Saved');
  });
  return saving;
}
addEventListener('beforeunload', e => { if (dirty.size && !stuck) { flush().catch(() => {}); e.preventDefault(); } });

let toastTimer;
function toast(text, ms = 6000) { $('toast').textContent = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').textContent = ''; }, ms); }

// ---------- changing things, with undo ----------
const KEEP = ['rev', 'published'];
const snapshot = () => JSON.stringify([cur, site], (k, v) => KEEP.includes(k) ? undefined : v);
function change(fn, { key = '', what = cur } = {}) {
  const now = Date.now();
  if (!key || key !== lastKey || now - lastTime > 1500) { past.push(snapshot()); if (past.length > 200) past.shift(); }
  lastKey = key; lastTime = now; future = [];
  const out = fn();
  touch(what); buttons();
  return out;
}
function restore(json) {
  JSON.parse(json).forEach((old, i) => {
    const now = [cur, site][i];
    const same = JSON.stringify(now, (k, v) => KEEP.includes(k) ? undefined : v) === JSON.stringify(old);
    if (same) return;
    for (const k of Object.keys(now)) if (!KEEP.includes(k)) delete now[k];
    Object.assign(now, old); touch(now);
  });
  if (sel?.type === 'block' && !M.find(cur, sel.id)) sel = null;
  lastKey = ''; drawAll();
}
function undo() { if (past.length) { future.push(snapshot()); restore(past.pop()); } }
function redo() { if (future.length) { past.push(snapshot()); restore(future.pop()); } }
function buttons() { $('undo').disabled = !past.length; $('redo').disabled = !future.length; }

// ---------- drawing ----------
const nameOf = e => e.kind === 'home' ? 'Front page' : e.title.trim() || (e.kind === 'post' ? 'Untitled post' : 'Untitled page');

const context = () => makeContext({ site, entries, root: '/', edit: true });
function drawCanvas(focus) {
  loadOwnFonts(site);
  canvas.setAttribute('style', siteStyle(site));
  const ctx = context();
  canvas.innerHTML = renderBody(cur, ctx);
  canvas.querySelectorAll('[data-rich]').forEach(el => { if (!el.innerHTML) el.innerHTML = '<p><br></p>'; });
  canvas.querySelectorAll('[data-ph]').forEach(el => { el.style.setProperty('--ph', JSON.stringify(el.dataset.ph)); blank(el); });
  canvas.querySelectorAll('[data-block]').forEach(el => { if (!el.querySelector('[contenteditable], button')) { el.tabIndex = 0; el.setAttribute('aria-label', M.BLOCKS[M.find(cur, el.dataset.block).block.type].label); } });
  canvas.querySelector('[data-rows]').append(adder());
  if (focus) focusOn(focus);
  drawOver(); fitName();
}
function blank(el) {
  const empty = !el.textContent.trim() && !el.querySelector('li');
  el.classList.toggle('is-blank', empty);
  if (empty && !el.hasAttribute('data-rich') && el.innerHTML) el.innerHTML = '';
}
function adder() {
  const empty = !cur.rows.length;
  return h('div', { class: 'adder' }, h('p', {}, empty ? 'Drag a block here from the left, or start with one of these.' : 'Add to the end'),
    (cur.kind === 'home' ? ['text', 'photo', 'heading', 'posts'] : ['text', 'photo', 'heading', 'gallery', 'quote']).map(t => h('button', { type: 'button', onclick: e => { e.stopPropagation(); add(t, null, true); } }, M.BLOCKS[t].label)));
}
function focusOn({ block, field = '[contenteditable]', start = false }) {
  const el = canvas.querySelector(`[data-block="${block}"] ${field}`);
  if (!el) return;
  el.focus({ preventScroll: true });
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(start);
  const deep = el.hasAttribute('data-rich') && (start ? el.firstElementChild : el.lastElementChild);
  if (deep) { r.selectNodeContents(deep); r.collapse(start || !deep.textContent); }
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  el.scrollIntoView({ block: 'nearest' });
}

/** Measures the blog name so the masthead can fill the page exactly. */
async function fitName() {
  const all = site.looks?.head || {}, own = site.looks?.name || {}, f = fontOf(own.font, site) || siteFonts(site).head;
  const pick = k => own[k] ?? (own.font && k !== 'caps' && k !== 'italic' ? undefined : all[k]);
  const name = pick('caps') === 'upper' ? (site.name || 'Your blog name').toUpperCase() : site.name || 'Your blog name';
  const font = `${pick('italic') ? 'italic ' : ''}${pick('weight') ?? f.head} 100px "${familyOf(f)}"`;
  await document.fonts.load(font, name).catch(() => {});
  const g = document.createElement('canvas').getContext('2d');
  g.font = font; g.letterSpacing = `${(pick('track') ?? f.track) * 100}px`; g.fontVariantCaps = pick('caps') === 'small' ? 'small-caps' : 'normal';
  const m = g.measureText(name), fit = Math.round(Math.max(m.width, m.actualBoundingBoxRight) * 10) / 1000; // slanted letters can lean past their width
  canvas.querySelector('.masthead__name')?.style.setProperty('--fit', fit);
  if (site.name && fit !== site.nameFit) { site.nameFit = fit; touch(site); }
  if (sel?.field === 'name') { syncTools(); if (!$('right').contains(document.activeElement)) drawRight(); }
}

function drawAll(focus) { drawCanvas(focus); drawLeft(); drawRight(); buttons(); $('where').textContent = nameOf(cur); document.title = nameOf(cur) + ', blog builder'; }

const blockEl = id => canvas.querySelector(`[data-block="${id}"]`);
const partEl = id => canvas.querySelector(`[data-part="${id}"]`);
const selected = () => sel?.type === 'block' ? M.find(cur, sel.id) : null;
function boxOf(el) { const r = el.getBoundingClientRect(), s = stage.getBoundingClientRect(); return { left: r.left - s.left, top: r.top - s.top, width: r.width, height: r.height }; }
const px = b => `left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px`;

const ICON = {
  up: '<path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/>', down: '<path d="M8 3v10M3.5 8.5 8 13l4.5-4.5"/>',
  copy: '<path d="M5.5 5.5h8v8h-8zM10 3H3v7"/>', bin: '<path d="M2.5 4.5h11M6 4V2.5h4V4M4 4.5l.7 9h6.6l.7-9"/>',
  list: '<path d="M6 4h8M6 8h8M6 12h8M2 4h1M2 8h1M2 12h1"/>', numbers: '<path d="M7 4h7M7 8h7M7 12h7M2 3l1.200-.700V6M1.800 9.500h2.400l-2.400 3h2.400"/>', link: '<path d="M7 4.5 8.500 3a3 3 0 0 1 4.300 4.300L11 9M9 11.500 7.500 13a3 3 0 0 1-4.300-4.300L5 7M6 10l4-4"/>',
};
const icon = n => `<svg viewBox="0 0 16 16" aria-hidden="true">${ICON[n]}</svg>`;

function drawOver() {
  over.replaceChildren();
  if (!sel) return;
  if (sel.type === 'part') {
    const el = partEl(sel.id); if (!el) return;
    const s = subject(), kit = s && letterTools(s, true);
    over.append(h('div', { class: 'sel sel--part', style: px(boxOf(el)) }), ...(kit ? [h('div', { class: 'tools', role: 'toolbar', 'aria-label': 'Lettering' }, kit)] : []));
    return placeTools();
  }
  const at = selected(), el = at && blockEl(sel.id);
  if (!el) return;
  const box = h('div', { class: 'sel', style: px(boxOf(el)) });
  if (!stacked()) for (const edge of ['left', 'right']) box.append(h('button', { type: 'button', class: `edge edge--${edge}`, tabindex: '-1', 'aria-label': `Drag to resize from the ${edge}`, onpointerdown: e => startResize(e, edge) }));
  const tools = h('div', { class: 'tools', role: 'toolbar', 'aria-label': 'Block tools' },
    h('button', { type: 'button', class: 'grip', title: 'Drag to move. Alt and the arrow keys also work.', onpointerdown: e => startDrag(e, at.block) }, M.BLOCKS[at.block.type].label), h('hr'),
    letterTools(subject()),
    tool('Move up', icon('up'), () => move('up')), tool('Move down', icon('down'), () => move('down')), tool('Duplicate', icon('copy'), dup), tool('Delete', icon('bin'), del));
  over.append(box, tools);
  placeTools();
}
function placeTools() {
  const tools = over.querySelector('.tools'), el = sel?.type === 'part' ? subject()?.el : selected() && blockEl(sel.id);
  if (!tools || !el) return;
  // Beside the title there are other lines to click, so stay clear of the whole group.
  const b = boxOf(sel.id === 'opener' ? el.closest('.opener__words') : el), top = scroller.getBoundingClientRect().top - stage.getBoundingClientRect().top + 6;
  if (sel.field === 'tagline') tools.style.top = b.top + b.height + 10 + 'px'; // the blog name is above it
  else tools.style.top = Math.min(Math.max(b.top - tools.offsetHeight - 12, top), b.top + b.height + 10) + 'px';
  tools.style.left = Math.max(0, Math.min(b.left - 5, stage.clientWidth - tools.offsetWidth)) + 'px';
}
scroller.addEventListener('scroll', placeTools, { passive: true });
new ResizeObserver(() => { if (!busy) drawOver(); }).observe(canvas);

// ---------- selecting ----------
function choose(next) {
  if (sel?.type === next?.type && sel?.id === next?.id && sel?.field === next?.field) return;
  if (sel?.id !== next?.id) photoAt = 0;
  sel = next; picked = null; closeMenu(); drawOver(); drawRight();
}
canvas.addEventListener('focusin', e => pickFrom(e.target));
function pickFrom(t) {
  const b = t.closest('[data-block]'), p = t.closest('[data-part]');
  const d = t.closest('[contenteditable]')?.dataset, field = d && (d.edit || d.entry || d.site);
  choose(b ? { type: 'block', id: b.dataset.block, field } : p ? { type: 'part', id: p.dataset.part, field } : null);
}
let hovered = null;
canvas.addEventListener('pointerover', e => {
  const b = !busy && e.target.closest('[data-block]');
  hovered?.remove(); hovered = null;
  if (b && b.dataset.block !== sel?.id) { hovered = h('div', { class: 'hover', style: px(boxOf(b)) }); over.append(hovered); }
});
canvas.addEventListener('pointerdown', e => {
  if (e.button) return;
  pickFrom(e.target);
  const b = e.target.closest('[data-block]');
  if (b && !e.target.closest('[contenteditable]')) startDrag(e, M.find(cur, b.dataset.block).block);
});
scroller.addEventListener('pointerdown', e => { if (e.target === scroller || e.target === stage) choose(null); });
canvas.addEventListener('click', e => {
  const link = e.target.closest('a');
  if (link) { e.preventDefault(); if (link.dataset.open) return open(link.dataset.open); }
  const p = e.target.closest('[data-pick]');
  if (p) { const what = p.dataset.pick, id = p.closest('[data-block]')?.dataset.block; choosePhotos(what === 'gallery', files => what === 'cover' ? setCover(files[0]) : fill(id, files)); }
});

// ---------- typing ----------
canvas.addEventListener('input', e => {
  const el = e.target.closest('[contenteditable]'); if (!el) return;
  if (el.hasAttribute('data-rich') && !el.firstElementChild) { el.innerHTML = `<p>${el.textContent ? clean(el).replace(/^<p>|<\/p>$/g, '') : '<br>'}</p>`; caretEnd(el.firstElementChild); }
  blank(el);
  const d = el.dataset;
  if (d.edit) { const { block } = M.find(cur, el.closest('[data-block]').dataset.block); change(() => { block[d.edit] = d.rich !== undefined ? clean(el) : plainOf(el); }, { key: block.id + d.edit }); } else if (d.entry) { change(() => { cur[d.entry] = plainOf(el); }, { key: 'e' + d.entry }); if (d.entry === 'title') { $('where').textContent = nameOf(cur); if (tab === 'pages') drawLeft(); } } else if (d.site) { change(() => { site[d.site] = plainOf(el); }, { key: 's' + d.site, what: site }); if (d.site === 'name') fitName(); }
});
function caretEnd(el) { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }

canvas.addEventListener('paste', e => {
  const el = e.target.closest?.('[contenteditable]') || document.activeElement; if (!el?.isContentEditable) return;
  const files = [...e.clipboardData.files].filter(f => f.type.startsWith('image/'));
  const html = e.clipboardData.getData('text/html'), text = e.clipboardData.getData('text/plain');
  e.preventDefault();
  if (files.length && !text) return dropFiles(files, afterSelected());
  if (el.hasAttribute('data-rich')) {
    const safe = html ? cleanPaste(html) : clean(h('div', {}, text.split(/\r?\n\s*\r?\n|\r?\n/).map(p => h('p', {}, p))));
    const one = safe.match(/^<p>((?:(?!<p>).)*)<\/p>$/s); // a phrase, not paragraphs: keep it in the sentence
    document.execCommand('insertHTML', false, one ? one[1] : safe);
  } else document.execCommand('insertText', false, text.replace(/\s*\n\s*/g, ' '));
});
canvas.addEventListener('drop', e => { if (!e.dataTransfer.files.length) e.preventDefault(); });
canvas.addEventListener('beforeinput', e => {
  if (e.inputType.startsWith('format') && !e.target.closest('[data-rich]')) e.preventDefault();
  if (e.inputType === 'historyUndo') { e.preventDefault(); undo(); }
  if (e.inputType === 'historyRedo') { e.preventDefault(); redo(); }
});
canvas.addEventListener('keydown', e => {
  const el = e.target.closest('[contenteditable]'); if (!el || e.isComposing) return;
  const id = el.closest('[data-block]')?.dataset.block;
  if (e.key === 'Enter' && !el.hasAttribute('data-rich') && !e.shiftKey) {
    e.preventDefault();
    if (el.dataset.edit === 'text' && M.find(cur, id).block.type === 'heading') { // carry on writing under a heading
      const block = M.newBlock('text');
      change(() => { const at = M.find(cur, id); at.col.blocks.splice(at.index + 1, 0, block); });
      sel = { type: 'block', id: block.id }; return drawAll({ block: block.id });
    }
    const all = [...canvas.querySelectorAll('[contenteditable]')]; all[all.indexOf(el) + 1]?.focus();
  }
  if (e.key === 'Backspace' && el.hasAttribute('data-rich') && el.classList.contains('is-blank') && !el.querySelector('li')) {
    e.preventDefault();
    const list = M.allBlocks(cur), prev = list[list.findIndex(b => b.id === id) - 1];
    del(); if (prev) { choose({ type: 'block', id: prev.id }); focusOn({ block: prev.id }); }
  }
});

function format(cmd) {
  const el = blockEl(sel.id)?.querySelector('[data-rich]'); if (!el) return;
  if (!el.contains(getSelection().anchorNode)) focusOn({ block: sel.id });
  document.execCommand('styleWithCSS', false, false);
  if (cmd === 'h3') {
    const a = getSelection().anchorNode, inside = (a.nodeType === 1 ? a : a.parentElement).closest('h3');
    document.execCommand('formatBlock', false, inside ? 'p' : 'h3');
  } else document.execCommand(cmd);
  el.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

// ---------- lettering ----------
/** The words the toolbar and the Lettering panel are about, and where their look is kept. */
function subject(s = sel) {
  if (!s) return null;
  if (s.type === 'block') {
    const at = M.find(cur, s.id); if (!at) return null;
    const b = at.block;
    const [field, key, kind, headline] = {
      heading: ['text', 'look', 'heading', true], text: ['html', 'look', 'text'], button: ['text', 'look', 'button'],
      quote: s.field === 'credit' ? ['credit', 'creditLook', 'credit'] : ['text', 'look', 'quote', b.style !== 'plain'],
      photo: s.field === 'caption' ? ['caption', 'captionLook', 'caption'] : [], gallery: b.photos?.some(p => p.caption) ? ['', 'captionLook', 'caption'] : [],
    }[b.type] || [];
    if (!key) return null;
    const host = blockEl(b.id);
    return { id: b.id + key, kind, headline, words: b.type === 'text', size: true, what: cur, el: field ? host?.querySelector(`[data-edit="${field}"]`) : host?.querySelector('.caption'), redraw: b.type === 'button' || b.type === 'gallery',
      get: () => b[key] || {}, put: v => { if (v) b[key] = v; else delete b[key]; } };
  }
  const f = s.field;
  const keep = (owner, k) => ({ get: () => owner.looks?.[k] || {}, put: v => { owner.looks = { ...owner.looks }; if (v) owner.looks[k] = v; else delete owner.looks[k]; } });
  if (s.id === 'opener' && ['title', 'standfirst', 'kicker'].includes(f)) return { id: 'e' + f, kind: f, headline: f === 'title', size: true, what: cur, el: canvas.querySelector(`[data-entry="${f}"]`), ...keep(cur, f) };
  if (['name', 'tagline', 'nav', 'footer'].includes(f)) return { id: 's' + f, only: true, headline: f === 'name', size: f !== 'name' || cur.kind === 'home', what: site, redraw: f === 'name' || f === 'nav', el: f === 'nav' ? canvas.querySelector('.masthead .nav') : canvas.querySelector(`[data-site="${f}"]`), ...keep(site, f) };
  return null;
}
/** What the lettering adds up to on the page right now. */
function measure(el) {
  if (!el) return { size: 19, weight: 400, lead: 1.5, track: 0 };
  // Sizes are always given as on a computer, even while looking at the phone view.
  const phone = stage.classList.contains('phone');
  if (phone) stage.classList.remove('phone');
  const full = parseFloat(getComputedStyle(el).fontSize);
  if (phone) stage.classList.add('phone');
  const c = getComputedStyle(el), size = parseFloat(c.fontSize), first = c.fontFamily.split(',')[0].replace(/["']/g, '').trim();
  return {
    font: [...FONTS, ...(site.fonts || [])].find(f => familyOf(f) === first)?.id, size: Math.round(full), weight: +c.fontWeight,
    lead: parseFloat(c.lineHeight) / size || 1.2, track: parseFloat(c.letterSpacing) / size || 0, italic: c.fontStyle === 'italic',
    caps: c.textTransform === 'uppercase' ? 'upper' : c.fontVariantCaps === 'small-caps' ? 'small' : 'none', colour: c.color, mark: el.closest('.marked') && getComputedStyle(el.closest('.marked')).backgroundColor,
  };
}
/** Shows a changed look without redrawing the page, so the cursor stays where it was. */
function restyle(s) {
  if (s.redraw || !s.el) return drawCanvas();
  const ph = s.el.style.getPropertyValue('--ph');
  s.el.style.cssText = lookCss(s.only ? s.get() : mergeLook(site, s.kind, s.get()), site, { headline: s.headline });
  s.el.style.setProperty('--ph', ph); drawOver();
}
function setLook(s, k, v, sliding = false) {
  change(() => {
    const look = { ...s.get() };
    if (v === '' || v == null) delete look[k]; else look[k] = v;
    if (k === 'font') { delete look.weight; delete look.track; delete look.lead; }
    s.put(Object.keys(look).length ? look : null);
  }, { key: s.id + k, what: s.what });
  restyle(s);
  if (!sliding) keepFocus($('right'), drawRight);
}
async function askForFont(then) {
  chooseFiles('.woff2,.woff,.ttf,.otf', false, async ([file]) => {
    try {
      toast('Adding font…', 60000);
      const font = await addFont(file);
      change(() => { site.fonts = [...(site.fonts || []), font]; }, { what: site });
      loadOwnFonts(site); toast(`Added ${font.label}.`); then(font.id);
      if (tab === 'design') keepFocus($('left'), drawLeft);
    } catch (e) { toast(e.message, 9000); }
  });
}

// Words selected inside a text block. Remembered while a menu has the focus.
let picked = null;
const richEl = () => sel?.type === 'block' && blockEl(sel.id)?.querySelector('[data-rich]') || null;
const pickedWords = () => picked && !picked.collapsed && richEl()?.contains(picked.startContainer) ? picked : null;
const HELD = window.Highlight && CSS.highlights;
function hold(range) { if (HELD) { if (range) HELD.set('picked', new Highlight(range)); else HELD.delete('picked'); } }
document.addEventListener('selectionchange', () => {
  const s = getSelection(), el = richEl(); if (!el || !s.rangeCount) return;
  const r = s.getRangeAt(0);
  if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return;
  picked = r.collapsed ? null : r.cloneRange(); syncTools();
});
$('pop').addEventListener('focusin', () => hold(pickedWords()));
function selectAgain() {
  hold(null);
  const r = pickedWords(); if (!r) return;
  richEl().focus({ preventScroll: true });
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
/** Styles just the selected words. changes: { f, s, c, h }, where '' takes a style off. */
function styleChosen(changes) {
  const el = richEl(), { block } = selected(), typing = canvas.contains(document.activeElement);
  change(() => {
    for (const [k, v] of Object.entries(changes)) { const out = styleWords(el, picked, k, String(v), html => richText(context(), html)); block.html = out.html; picked = out.range; }
  }, { key: block.id + 'w' + Object.keys(changes).join('') });
  if (typing) selectAgain(); else hold(picked);
  syncTools();
}
function apply(s, k, v) {
  if (s.words && pickedWords()) return styleChosen({ [{ font: 'f', size: 's', colour: 'c', mark: 'h' }[k]]: v });
  if (k === 'mark') return toast('Select the words you want to highlight first.');
  setLook(s, k, v, k === 'colour');
}
/** The element whose style the toolbar should report: the selected words, or the whole thing. */
function probe(s) {
  if (!s.words) return s.el;
  const sl = getSelection(), r = pickedWords() || (sl.rangeCount && s.el?.contains(sl.anchorNode) ? sl.getRangeAt(0) : null);
  if (!r) return s.el;
  let n = r.startContainer;
  if (n.nodeType === 3 && !r.collapsed && r.startOffset === n.length) { const w = document.createTreeWalker(s.el, NodeFilter.SHOW_TEXT); w.currentNode = n; n = w.nextNode() || n; }
  return n.nodeType === 3 ? n.parentElement : n;
}
const tool = (label, html, fn, more = {}) => h('button', { type: 'button', title: label, 'aria-label': label, html, onpointerdown: e => e.preventDefault(), onclick: fn, ...more });
function letterTools(s, alone = false) {
  if (!s?.el) return null;
  const now = measure(probe(s)), font = fontOf(now.font, site) || siteFonts(site).body;
  const size = () => measure(probe(s)).size, step = d => { const n = size(); apply(s, 'size', clampSize(n + d * (n >= 40 ? 4 : n >= 24 ? 2 : 1))); };
  const menu = (id, open) => ({ 'data-menu': id, 'aria-haspopup': 'true', onclick: e => open(e.currentTarget) });
  const chosen = k => s.words && pickedWords() ? '' : s.get()[k];
  return [
    h('button', { type: 'button', class: 'tools__font', title: 'Font', 'aria-label': 'Font', onpointerdown: e => e.preventDefault(), style: `font-family:${stackOf(font)}`, ...menu('font', a => fontMenu(a, { site, value: chosen('font') || now.font, auto: 'Automatic', on: v => apply(s, 'font', v), onAdd: askForFont, onClose: selectAgain })) }, font.label),
    s.size && [tool('Smaller', '−', () => step(-1)), h('button', { type: 'button', class: 'tools__size', title: 'Size', 'aria-label': 'Size', onpointerdown: e => e.preventDefault(), ...menu('size', a => sizeMenu(a, { now: size(), on: v => apply(s, 'size', v), onClose: selectAgain })) }, String(now.size)), tool('Larger', '+', () => step(1))],
    h('hr'),
    s.words && [tool('Bold (Ctrl+B)', '<b>B</b>', () => format('bold')), tool('Italic (Ctrl+I)', '<i>I</i>', () => format('italic')), tool('Underline (Ctrl+U)', '<u>U</u>', () => format('underline')), tool('Cross out', '<s>S</s>', () => format('strikeThrough'))],
    !s.words && tool('Italic', '<i>I</i>', () => setLook(s, 'italic', !measure(s.el).italic)),
    tool('Colour', '<span class="ink">A</span>', null, menu('colour', a => colourMenu(a, { site, value: chosen('colour'), on: v => apply(s, 'colour', v), onClose: selectAgain }))),
    s.words && [
      tool('Highlight', '<span class="pen">A</span>', null, menu('mark', a => colourMenu(a, { site, pens: true, on: v => apply(s, 'mark', v), onClose: selectAgain }))),
      tool('Remove styling from the selected words', '<span class="none">T</span>', () => { if (!pickedWords()) return toast('Select the words you want to make plain first.'); selectAgain(); document.execCommand('removeFormat'); styleChosen({ f: '', s: '', c: '', h: '' }); }), h('hr'),
      tool('Link (Ctrl+K)', icon('link'), linkDialog), tool('Small heading', 'H', () => format('h3')), tool('Bullet list', icon('list'), () => format('insertUnorderedList')), tool('Numbered list', icon('numbers'), () => format('insertOrderedList'))],
    !alone && h('hr'),
  ];
}
/** Keeps the toolbar's font and size in step with the cursor. */
function syncTools() {
  const s = subject(), name = over.querySelector('.tools__font'), size = over.querySelector('.tools__size'); if (!s?.el || !name) return;
  const now = measure(probe(s)), font = fontOf(now.font, site);
  if (font) { name.textContent = font.label; name.style.fontFamily = stackOf(font); }
  if (size) size.textContent = now.size;
}

let copiedLook = null;
const EVERYWHERE = { heading: 'headings', text: 'text blocks', button: 'buttons', quote: 'pull quotes', credit: 'quote credits', caption: 'captions', title: 'titles', standfirst: 'opening lines', kicker: 'topics' };
/** The Lettering section of the right panel. */
function lettering(s, heading = 'Lettering') {
  if (!s) return null;
  const look = s.get(), bg = sel?.type === 'block' ? backgroundOf(selected().row) : colours(site).paper;
  return group(heading,
    s.words && h('p', { class: 'hint' }, 'For the whole block. To style a few words, select them and use the bar above the text.'),
    lookControls({ look, now: measure(s.el), site, size: s.size, auto: 'Automatic', warnOn: bg, note: view === 'phone' ? 'The size on a computer. Large sizes shrink on phones.' : '', set: (k, v) => setLook(s, k, v), slide: (k, v) => setLook(s, k, v, true), addTo: askForFont }),
    h('div', { class: 'pair' },
      btn('Copy style', () => { copiedLook = s.only ? look : mergeLook(site, s.kind, look); toast('Copied. Select something else and choose Paste style.'); keepFocus($('right'), drawRight); }),
      copiedLook && btn('Paste style', () => { change(() => s.put({ ...copiedLook }), { what: s.what }); restyle(s); keepFocus($('right'), drawRight); })),
    Object.keys(look).length > 0 && [
      !s.only && btn(`Use for all ${EVERYWHERE[s.kind]}`, () => {
        change(() => { site.looks = { ...site.looks, [s.kind]: mergeLook(site, s.kind, look) }; s.put(null); }, { what: site }); touch(cur);
        drawCanvas(); keepFocus($('right'), drawRight); if (tab === 'design') drawLeft();
        toast(`Your ${EVERYWHERE[s.kind]} now match, except any you styled one by one. Design has a list to undo this.`);
      }, 'wide'),
      btn('Back to automatic', () => { change(() => s.put(null), { what: s.what }); restyle(s); keepFocus($('right'), drawRight); }, 'wide')]);
}
function backgroundOf(row) {
  const { paper, ink, accent } = colours(site);
  return { ink, accent, custom: row.bg || paper }[row.tone] || paper;
}

// ---------- adding, moving, deleting ----------
function afterSelected() {
  const at = selected();
  if (!at) return { kind: 'row', before: null };
  return { kind: 'row', before: cur.rows[cur.rows.indexOf(at.row) + 1]?.id ?? null };
}
function add(type, target, toEnd) {
  const { x, w } = M.BLOCKS[type], block = M.newBlock(type);
  target ||= toEnd ? { kind: 'row', before: null } : afterSelected();
  if (target.kind === 'row') target = { x, w, ...target };
  change(() => M.place(cur, block, target));
  sel = { type: 'block', id: block.id };
  drawAll({ block: block.id });
  blockEl(block.id).scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function move(dir) {
  if (!selected()) return;
  const before = snapshot();
  if (!M.nudge(cur, sel.id, dir)) return;
  past.push(before); future = []; lastKey = ''; touch(cur);
  const typing = document.activeElement?.isContentEditable;
  drawAll(typing ? { block: sel.id } : null);
  if (!typing) blockEl(sel.id)?.focus();
  blockEl(sel.id)?.scrollIntoView({ block: 'nearest' });
}
function dup() { if (!selected()) return; const copy = change(() => M.duplicate(cur, sel.id)); sel = { type: 'block', id: copy.id }; drawAll(); }
function del() { if (!selected()) return; change(() => M.remove(cur, sel.id)); sel = null; drawAll(); }

// ---------- the grid, on screen ----------
let busy = false;
const stacked = () => stage.clientWidth <= 720;
function metrics(grid) {
  const el = grid || canvas.querySelector('.masthead .wrap'), r = el.getBoundingClientRect(), cs = getComputedStyle(el);
  const left = r.left + parseFloat(cs.paddingLeft), width = r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const gap = stacked() ? 0 : 32, unit = (width - gap * 11) / 12 + gap;
  return { left, unit, gap, width, colAt: x => Math.max(1, Math.min(12, Math.floor((x - left + gap / 2) / unit) + 1)), at: (x, w) => ({ left: left + (x - 1) * unit, width: w * unit - gap }) };
}
function gridlines(grid) {
  const s = stage.getBoundingClientRect(), m = metrics(grid);
  return h('div', { class: 'gridlines', style: `left:${m.left - s.left}px;width:${m.width}px` }, Array.from({ length: 12 }, (_, i) => h('i', { style: `left:${i * m.unit}px;width:${m.unit - m.gap}px` })));
}

// ---------- working out where a drop goes ----------
function dropTarget(x, y, moving) {
  const rows = [...canvas.querySelectorAll('[data-row]')];
  const w = moving.w, wantX = m => moving.off == null ? moving.x : m.colAt(x) - moving.off;
  const newRowAt = (before, edgeY) => {
    const m = metrics();
    const fit = M.fitInSpan({ start: 1, end: 12, w: 12 }, stacked() ? moving.x : wantX(m), w);
    const at = m.at(fit.x, fit.w);
    return { target: { kind: 'row', before, ...fit }, mark: { ...at, top: edgeY - 3, height: 6 } };
  };
  if (!rows.length) { const r = canvas.querySelector('[data-rows]').getBoundingClientRect(); return newRowAt(null, r.top + 12); }

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i].getBoundingClientRect(), id = rows[i].dataset.row;
    if (stacked()) { if (y < r.top + r.height / 2) return newRowAt(id, r.top); continue; }
    const rim = Math.min(18, r.height * 0.22);
    if (y < r.top + rim) return newRowAt(id, r.top);
    if (y > r.bottom - rim) continue;

    const row = M.findRow(cur, id), m = metrics(rows[i].querySelector('.grid')), c = m.colAt(x);
    const own = row.cols.find(k => k.blocks.length === 1 && k.blocks[0].id === moving.id);
    const hit = row.cols.find(k => c >= k.x && c < k.x + k.w && k !== own);
    const inner = rows[i].querySelector('.grid').getBoundingClientRect();
    if (!hit) {
      const span = M.freeSpan(row, c, own?.id);
      const fit = M.fitInSpan(span, moving.off == null ? c - Math.floor(Math.min(w, span.w) / 2) : c - moving.off, w);
      if (!own && row.cols.length >= M.MAX_COLS_PER_ROW) return newRowAt(rows[i + 1]?.dataset.row ?? null, r.bottom);
      return { target: { kind: 'gap', rowId: id, ...fit }, mark: { ...m.at(fit.x, fit.w), top: inner.top, height: inner.height, box: true } };
    }
    const cr = m.at(hit.x, hit.w), rimX = Math.min(70, cr.width * 0.22);
    const side = x < cr.left + rimX ? 'left' : x > cr.left + cr.width - rimX ? 'right' : null;
    if (side && M.canSplit(row, hit, own ? 1 : 0)) {
      return { target: { kind: 'beside', colId: hit.id, side }, mark: { ...m.at(...M.splitSpan(hit, side)), top: inner.top, height: inner.height, box: true } };
    }
    const inCol = hit.blocks.filter(b => b.id !== moving.id).map(b => [b.id, blockEl(b.id).getBoundingClientRect()]);
    const next = inCol.find(([, q]) => y < q.top + q.height / 2);
    const lineY = next ? next[1].top - (next === inCol[0] ? 8 : 13) : inCol.at(-1)[1].bottom + 10;
    return { target: { kind: 'stack', colId: hit.id, before: next?.[0] ?? null }, mark: { ...cr, top: lineY - 3, height: 6 } };
  }
  return newRowAt(null, rows.at(-1).getBoundingClientRect().bottom);
}
function showMark(drop) {
  over.querySelectorAll('.mark').forEach(m => m.remove());
  if (!drop) return;
  const s = stage.getBoundingClientRect(), { left, top, width, height, box } = drop.mark;
  over.append(h('div', { class: 'mark' + (box ? ' mark--box' : ''), style: px({ left: left - s.left, top: top - s.top, width, height }) }));
}
const inStage = (x, y) => { const r = scroller.getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; };

// ---------- dragging ----------
/** what: a block already on the page, or a block type from the palette. */
function startDrag(e, what) {
  if (e.button) return;
  const isNew = typeof what === 'string', type = isNew ? what : what.type;
  const from = isNew ? null : M.find(cur, what.id);
  const moving = isNew ? { ...M.BLOCKS[type], id: null, off: null } : { id: what.id, x: from.col.x, w: from.col.w, off: null };
  if (from && !stacked()) moving.off = metrics(blockEl(what.id).closest('.grid')).colAt(e.clientX) - from.col.x;
  if (e.currentTarget !== canvas) e.preventDefault();
  const x0 = e.clientX, y0 = e.clientY, pid = e.pointerId;
  let label = null, drop = null, x = x0, y = y0, timer = 0;

  const begin = () => {
    busy = true; document.body.classList.add('dragging'); getSelection().removeAllRanges();
    label = h('div', { class: 'carried' }, M.BLOCKS[type].label); document.body.append(label);
    over.replaceChildren(...(stacked() ? [] : [gridlines()]));
    if (!isNew) blockEl(what.id).classList.add('is-moving');
    timer = setInterval(() => { // scroll when held near the top or bottom
      const r = scroller.getBoundingClientRect(), up = r.top + 60 - y, down = y - r.bottom + 60;
      if (x > r.left && x < r.right && (up > 0 || down > 0)) { scroller.scrollTop += up > 0 ? -up / 3 : down / 3; update(); }
    }, 16);
  };
  const update = () => {
    label.style.left = x + 14 + 'px'; label.style.top = y + 14 + 'px';
    drop = inStage(x, y) ? dropTarget(x, y, moving) : null; showMark(drop);
  };
  const onMove = ev => {
    if (ev.pointerId !== pid) return;
    x = ev.clientX; y = ev.clientY;
    if (!label) { if (Math.hypot(x - x0, y - y0) < 6) return; begin(); }
    update();
  };
  const end = (ev, cancel) => {
    if (ev?.pointerId !== undefined && ev.pointerId !== pid) return;
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', end); removeEventListener('pointercancel', onCancel); removeEventListener('keydown', onKey, true);
    clearInterval(timer);
    if (!label) { if (isNew && !cancel) add(type); return; }
    busy = false; document.body.classList.remove('dragging'); label.remove();
    addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, true), 0);
    if (cancel || !drop) return drawCanvas();
    if (isNew) return add(type, drop.target);
    change(() => M.place(cur, what, drop.target));
    sel = { type: 'block', id: what.id }; drawAll();
  };
  const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
  const onCancel = ev => end(ev, true);
  const onKey = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); end(undefined, true); } };
  addEventListener('pointermove', onMove); addEventListener('pointerup', end); addEventListener('pointercancel', onCancel); addEventListener('keydown', onKey, true);
}

function startResize(e, edge) {
  e.preventDefault(); e.stopPropagation();
  const { row, col } = selected(), grid = blockEl(sel.id).closest('.grid'), m = metrics(grid);
  const before = snapshot(), original = row.cols.map(c => [c, c.x, c.w]);
  busy = true; document.body.classList.add('sizing');
  const lines = gridlines(grid), tag = h('div', { class: 'tag' }); over.prepend(lines); over.append(tag);
  over.querySelector('.tools')?.remove();
  const onMove = ev => {
    original.forEach(([c, x, w]) => { c.x = x; c.w = w; });
    const line = edge === 'right' ? Math.round((ev.clientX - m.left + m.gap) / m.unit) : Math.round((ev.clientX - m.left) / m.unit) + 1;
    M.resize(row, col.id, edge, line);
    for (const c of row.cols) { const el = grid.querySelector(`[data-col="${c.id}"]`); el.style.setProperty('--x', c.x); el.style.setProperty('--w', c.w); }
    const b = boxOf(blockEl(sel.id)); over.querySelector('.sel').style.cssText = px(b);
    tag.textContent = `${col.w} of 12 columns`; tag.style.cssText = `left:${b.left}px;top:${b.top - 34}px`;
  };
  const end = () => {
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    busy = false; document.body.classList.remove('sizing');
    if (original.some(([c, x, w]) => c.x !== x || c.w !== w)) { past.push(before); future = []; lastKey = ''; touch(cur); buttons(); }
    drawCanvas();
  };
  addEventListener('pointermove', onMove); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}

// ---------- photos ----------
const choosePhotos = (many, then) => chooseFiles('image/*', many, then);
function chooseFiles(accept, many, then) {
  const f = $('file'); f.accept = accept; f.multiple = many; f.value = '';
  f.onchange = () => { if (f.files.length) then([...f.files]); }; f.click();
}
/** Saves files one by one and skips any that fail, saying why. */
async function upload(files) {
  const page = cur, done = [];
  for (const [i, f] of files.entries()) {
    toast(files.length > 1 ? `Adding photo ${i + 1} of ${files.length}…` : 'Adding photo…', 60000);
    try { done.push(await addPhoto(f)); } catch (e) { toast(e.message, 9000); await new Promise(r => setTimeout(r, files.length > 1 ? 1800 : 0)); if (i === files.length - 1) return page === cur ? done : []; }
  }
  toast('', 0);
  return page === cur ? done : [];
}
/** Faces sit high in upright photos, so crop those from nearer the top. */
const firstFocus = im => im.h > im.w ? [50, 25] : [50, 50];
async function setCover(file) {
  const [im] = await upload([file]); if (!im) return;
  change(() => { cur.cover = im; cur.coverFocus = firstFocus(im); if (cur.header === 'plain') cur.header = 'classic'; }); drawAll();
}
async function fill(id, files) {
  const images = await upload(files), at = M.find(cur, id); if (!images.length || !at) return;
  change(() => {
    if (at.block.type === 'gallery') at.block.photos.push(...images.map(image => ({ image, alt: '', caption: '' })));
    else Object.assign(at.block, { image: images[0], focus: firstFocus(images[0]) });
  });
  drawAll();
}
async function dropFiles(files, target) {
  const images = await upload(files); if (!images.length) return;
  if (target.kind === 'row' && target.x == null) Object.assign(target, { x: 1, w: 12 });
  const block = images.length > 1 ? M.newBlock('gallery', { photos: images.map(image => ({ image, alt: '', caption: '' })) }) : M.newBlock('photo', { image: images[0], focus: firstFocus(images[0]) });
  change(() => M.place(cur, block, target)); sel = { type: 'block', id: block.id }; drawAll();
}
// Photos dragged in from a folder
const hasFiles = e => [...e.dataTransfer.types].includes('Files');
function fileTarget(e) {
  const b = e.target.closest?.('[data-block]'), block = b && M.find(cur, b.dataset.block)?.block;
  if (e.target.closest?.('[data-cover]')) return { into: 'cover', el: e.target.closest('[data-cover]') };
  if (block && (block.type === 'gallery' || (block.type === 'photo' && !block.image))) return { into: block.id, el: b };
  return dropTarget(e.clientX, e.clientY, { id: null, x: 1, w: 12, off: null });
}
addEventListener('dragover', e => {
  if (!hasFiles(e)) return; e.preventDefault();
  if (dialog.open || !inStage(e.clientX, e.clientY)) return showMark(null);
  const t = fileTarget(e);
  if (t.into) { const r = t.el.getBoundingClientRect(); showMark({ mark: { left: r.left, top: r.top, width: r.width, height: r.height, box: true } }); } else showMark(t);
});
addEventListener('dragleave', e => { if (!e.relatedTarget) showMark(null); });
addEventListener('drop', e => {
  if (!hasFiles(e)) return; e.preventDefault(); showMark(null);
  if (dialog.open || !inStage(e.clientX, e.clientY)) return;
  const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
  if (!files.length) return toast('Only photos can be dropped here.');
  const t = fileTarget(e);
  if (t.into === 'cover') setCover(files[0]); else if (t.into) fill(t.into, files); else dropFiles(files, t.target);
});

// ---------- left panel ----------
const PICTO = {
  text: '<path d="M4 5h32M4 11h32M4 17h32M4 23h20"/>', heading: '<path d="M11 4v20M29 4v20M11 14h18"/>', photo: '<path d="M4 3h32v22H4zM4 20l9-8 8 8 5-5 10 8"/><circle cx="27" cy="9" r="2"/>',
  gallery: '<path d="M3 3h15v10H3zM22 3h15v22H22zM3 17h15v8H3z"/>', quote: '<path d="M8 20c5-1 7-5 7-13H7v7h7M24 20c5-1 7-5 7-13h-8v7h7"/>', button: '<rect x="4" y="7" width="32" height="14" rx="1"/><path d="M12 14h16"/>',
  divider: '<path d="M3 14h34"/>', spacer: '<path d="M4 3h32M4 25h32M20 8v12M16.500 11 20 7.500l3.500 3.500M16.500 17l3.500 3.500 3.500-3.500"/>', posts: '<path d="M3 3h15v13H3zM22 4h15M22 9h15M22 14h9M3 21h34M3 25h22"/>',
};
const START = {
  story: '<path d="M20 14h60M20 22h36" stroke-width="5"/><path d="M20 32h120v24H20z"/><path d="M50 65h60M50 71h60M50 77h40"/>',
  feature: '<path d="M20 34h48M20 43h36" stroke-width="5"/><path d="M84 10h56v44H84z"/><path d="M20 64h34M20 70h34M20 76h34M60 64h34M60 70h34M60 76h34M106 62h34v18h-34z"/>',
  photos: '<path d="M10 8h140v32H10z"/><path d="M20 44h44" stroke-width="5"/><path d="M20 54h56v26H20zM82 54h58v26H82z"/>',
  blank: '<path d="M20 20h60" stroke-width="5"/><path d="M20 34h120v46H20z" stroke-dasharray="4 4"/>',
};
function drawLeft() {
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  $('left').replaceChildren(...{ blocks: blocksPanel, pages: pagesPanel, design: designPanel }[tab]().flat(9).filter(Boolean));
}
const blocksPanel = () => [
  h('p', { class: 'hint' }, 'Drag a block onto the page, or click to add it. You can also drop photos straight in from a folder.'),
  h('div', { class: 'palette' }, ['text', 'photo', 'heading', 'gallery', 'quote', 'posts', 'button', 'divider', 'spacer'].map(t => {
    const b = h('button', { type: 'button', html: `<svg viewBox="0 0 40 28" aria-hidden="true">${PICTO[t]}</svg>${M.BLOCKS[t].label}`, onpointerdown: e => { b.focus(); startDrag(e, t); }, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(t); } } });
    return b;
  })),
];
function pagesPanel() {
  const item = e => h('li', {}, h('button', { type: 'button', 'aria-current': e === cur ? 'page' : null, onclick: () => open(e.id) }, h('span', {}, nameOf(e)), e.kind !== 'home' && h('small', {}, (e.kind === 'post' ? formatDate(e.date, site.locale, 'short') + ', ' : '') + (e.ready ? 'ready' : 'draft'))));
  const of = k => entries.filter(e => e.kind === k).sort(M.byNewest);
  return [
    h('ul', { class: 'list' }, item(entries.find(e => e.kind === 'home'))),
    group('Posts', h('ul', { class: 'list' }, of('post').map(item)), btn('New post', () => newDialog('post'), 'wide')),
    group('Pages', of('page').length ? h('ul', { class: 'list' }, of('page').map(item)) : h('p', { class: 'hint' }, 'For things that aren’t posts, such as an About page.'), btn('New page', () => newDialog('page'), 'wide')),
  ];
}
const BASE = ['head', 'body', 'small'], folds = new Set();
function designPanel() {
  const set = (fn, key) => { change(fn, { key, what: site }); drawCanvas(); };
  const redo = (fn, key) => { set(fn, key); keepFocus($('left'), drawLeft); };
  const c = site.colours, looks = site.looks || {}, saved = Object.keys(EVERYWHERE).filter(k => looks[k]), px1 = v => `${v}px`;
  const fold = (name, ...kids) => h('details', { class: 'fold', open: folds.has(name), ontoggle: e => { if (e.currentTarget.open) folds.add(name); else folds.delete(name); } }, h('summary', {}, name), kids);
  const tag = (label, remove, fn, style) => h('div', { class: 'tagrow' }, h('span', { style }, label), h('button', { type: 'button', class: 'btn', 'aria-label': remove, title: remove, onclick: fn }, '×'));
  /** Fonts and sizes for the whole blog: head, body or small. */
  const baseLook = part => {
    const look = looks[part] || {}, f = siteFonts(site)[part], put = (k, v) => { site.looks = { ...site.looks, [part]: { ...site.looks?.[part] } }; const l = site.looks[part]; if (v === '' || v == null) delete l[k]; else l[k] = v; if (k === 'font') { delete l.weight; delete l.track; delete l.lead; } if (!Object.keys(l).length) delete site.looks[part]; };
    const pickIt = (k, v) => redo(() => put(k, v), part + k), slide = (k, v) => set(() => put(k, v), part + k);
    const auto = `As in ${(TYPE_SETS[site.type] || TYPE_SETS.weekly).label}`, now = { font: f.id, weight: look.weight || (part === 'head' ? f.head : 400), lead: part === 'head' ? f.lead : 1.58, track: part === 'head' ? f.track : 0 };
    const all = lookControls({ look, now, site, auto, size: false, colour: part === 'head', set: pickIt, slide, addTo: askForFont, warnOn: c.paper });
    if (part === 'head') return [range('Size', look.scale ?? 100, 60, 160, 5, v => slide('scale', v), v => `${v}%`), all];
    if (part === 'small') return [h('p', { class: 'hint' }, 'Menus, dates, captions and buttons.'), all[0]];
    return [range('Size', textSize(site), 14, 26, 1, v => slide('size', v), px1), range('Line spacing', now.lead && (look.lead ?? now.lead), 1.2, 2.2, 0.02, v => slide('lead', v), v => v.toFixed(2)), all.slice(0, -1)];
  };
  const colour = (k, label) => h('label', {}, label, h('input', { type: 'color', value: c[k], 'data-k': 'col' + k, oninput: e => { set(() => { c[k] = e.target.value; }, 'col' + k); warn(); } }));
  const note = h('small', { class: 'warn' });
  const warn = () => { const bad = contrast(c.paper, c.ink) < 7; note.textContent = bad ? 'The words may be hard to read on this paper colour. Try a darker or lighter ink.' : ''; };
  warn();
  return [
    group('Lettering', h('div', { class: 'types' }, Object.entries(TYPE_SETS).map(([k, t]) => { const head = fontOf(t.head, site); return h('button', { type: 'button', 'aria-pressed': String(site.type === k && !BASE.some(p => looks[p]?.font)), 'data-k': 't' + k, onclick: () => redo(() => { site.type = k; site.looks = { ...site.looks }; for (const p of BASE) delete site.looks[p]; }) }, h('b', { style: `font-family:${stackOf(head)};font-weight:${head.head}` }, site.name || 'Your blog name'), h('small', { style: `font-family:${stackOf(fontOf(t.body, site))}` }, `${t.label}. ${t.hint}`)); }))),
    fold('Headlines', baseLook('head')), fold('Reading text', baseLook('body')), fold('Small print', baseLook('small')),
    fold('Page shape',
      range('Page width', site.width, 800, 1700, 20, v => set(() => { site.width = v; }, 'width'), px1), range('Space between things', site.air, 0.4, 2.2, 0.1, v => set(() => { site.air = v; }, 'air'), v => `${Math.round(v * 100)}%`),
      range('Rounded corners', site.round, 0, 40, 1, v => set(() => { site.round = v; }, 'round'), px1)),
    (site.fonts?.length || saved.length) ? group('Your styles',
      saved.length ? [h('p', { class: 'hint' }, 'Used across the whole blog.'), saved.map(k => tag(EVERYWHERE[k][0].toUpperCase() + EVERYWHERE[k].slice(1), `Stop using this style for all ${EVERYWHERE[k]}`, () => redo(() => { site.looks = { ...site.looks }; delete site.looks[k]; })))] : null,
      (site.fonts || []).map(f => tag(f.label, `Remove the font ${f.label}`, () => redo(() => { site.fonts = site.fonts.filter(x => x !== f); }), `font-family:${stackOf(fontOf(f.id, site))}`))) : null,
    btn('Add your own font', () => askForFont(() => {}), 'wide'),
    group('Colours', h('div', { class: 'pals' }, PALETTES.map(p => h('button', { type: 'button', 'data-k': 'p' + p.label, 'aria-pressed': String(['paper', 'ink', 'accent'].every(k => p[k] === c[k])), onclick: () => redo(() => { site.colours = { paper: p.paper, ink: p.ink, accent: p.accent }; }) }, h('i', { style: `background:${p.paper};color:${p.ink};--dot:${p.accent}` }, 'Aa'), p.label))),
      h('div', { class: 'colours' }, colour('paper', 'Paper'), colour('ink', 'Ink'), colour('accent', 'Accent')), h('div', { class: 'ctl', style: 'margin-top:8px' }, note)),
    
    group('Details',
      input('Your name', site.author, v => set(() => { site.author = v; }, 'author'), { hint: 'Shown on posts, unless a post names someone else.' }),
      input('Web address', site.url, v => set(() => { site.url = v; }, 'url'), { type: 'url', placeholder: 'https://', hint: 'Fill this in once your blog is online. It turns on the RSS feed and share previews.' }),
      select('Date style', [['en-GB', formatDate('2026-03-09', 'en-GB')], ['en-US', formatDate('2026-03-09', 'en-US')], ['fr-FR', formatDate('2026-03-09', 'fr-FR')], ['de-DE', formatDate('2026-03-09', 'de-DE')], ['es-ES', formatDate('2026-03-09', 'es-ES')], ...(['en-GB', 'en-US', 'fr-FR', 'de-DE', 'es-ES'].includes(site.locale) ? [] : [[site.locale, formatDate('2026-03-09', site.locale)]])], site.locale, v => set(() => { site.locale = v; }))),
    group('Comments', area('Code from your comment service', site.commentsCode, v => set(() => { site.commentsCode = v; }, 'cc'), { class: 'code', spellcheck: 'false', hint: 'Services such as Disqus, Hyvor Talk or giscus give you a snippet to paste here. It appears under every page with comments turned on. Only paste code from a service you trust.' })),
  ];
}
function keepFocus(root, draw) {
  const k = root.contains(document.activeElement) && document.activeElement.dataset.k, top = root.scrollTop;
  draw(); root.scrollTop = top;
  if (k) root.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
}

// ---------- right panel ----------
function drawRight() {
  const at = selected();
  const part = sel?.type === 'part' ? sel.id : null;
  const panel = at ? blockPanel(at) : part === 'masthead' ? mastheadPanel() : part === 'footer' ? footerPanel() : cur.kind === 'home' ? homePanel() : pagePanel();
  $('right').replaceChildren(...panel.flat(9).filter(Boolean));
}
/** Setters: `live` while typing keeps the panel as is, `pick` also redraws it. */
const live = (fn, key, what) => { change(fn, { key, what }); drawCanvas(); };
const pickOne = (fn, what) => { change(fn, { what }); drawCanvas(); keepFocus($('right'), drawRight); };
const title = t => h('h2', { class: 'panel-title' }, t);

function linkFields(value, on) {
  const inside = String(value).startsWith('entry:');
  const pages = entries.filter(e => e !== cur).map(e => ['entry:' + e.id, nameOf(e)]);
  const known = !inside || pages.some(([v]) => v === value);
  return [
    select('Goes to', [['', 'A web address'], ...pages], inside && known ? value : '', v => on(v, true)),
    !(inside && known) && input('Web address', inside ? '' : value, v => on(v, false), { placeholder: 'https://' }),
  ];
}

function blockPanel({ block: b, row }) {
  const set = k => v => pickOne(() => { b[k] = v; });
  const type = k => v => live(() => { b[k] = v; }, b.id + k);
  const sides = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], px1 = v => `${v}px`;
  const preset = v => pickOne(() => { b.size = v; if (b.look?.size) { const { size, ...rest } = b.look; b.look = rest; } }); // S, M, L replaces an exact size
  const corners = () => auto('Rounded corners', b, 'round', site.round || 0, 0, 200, 1, px1);
  const parts = {
    heading: () => [seg('Size', [['s', 'S'], ['m', 'M'], ['l', 'L'], ['xl', 'XL']], b.look?.size ? '' : b.size, preset), seg('Line up', sides, b.align, set('align'))],
    text: () => [seg('Size', [['small', 'Small'], ['normal', 'Normal'], ['intro', 'Intro']], b.look?.size ? '' : b.size, preset), seg('Line up', [...sides, ['justify', 'Both edges']], b.align || 'left', set('align')), seg('Columns of text', [[1, 'One'], [2, 'Two'], [3, 'Three']], b.columns, set('columns')), toggle('Large first letter', b.dropcap, set('dropcap'))],
    photo: () => [
      seg('Shape', [['original', 'Original'], ['landscape', 'Landscape'], ['square', 'Square'], ['portrait', 'Portrait'], ['wide', 'Wide']], b.shape, set('shape')),
      seg('Frame', [['none', 'None'], ['line', 'Line'], ['shadow', 'Shadow'], ['print', 'Print']], b.frame || 'none', set('frame')), corners(),
      b.image && b.shape !== 'original' && focusPicker('/images/' + (b.image.small || b.image.src), b.focus, set('focus')),
      b.image && area('Describe this photo', b.alt, type('alt'), { hint: 'Read aloud to people who can’t see it.' }),
      btn(b.image ? 'Replace photo' : 'Choose photo', () => choosePhotos(false, f => fill(b.id, f))),
      b.image && h('div', { style: 'margin-top:16px' }, linkFields(b.link, (v, redraw) => redraw ? pickOne(() => { b.link = v; }) : type('link')(v)), h('p', { class: 'hint' }, 'With no link, the photo opens full screen.')),
    ],
    gallery: () => galleryPanel(b, set, type),
    quote: () => [seg('Style', [['large', 'Large'], ['ruled', 'Between lines'], ['plain', 'Quiet']], b.style, set('style')), seg('Line up', sides, b.align || 'left', set('align'))],
    button: () => [linkFields(b.link, (v, redraw) => redraw ? pickOne(() => { b.link = v; }) : type('link')(v)), !b.link && h('p', { class: 'hint' }, 'A button needs somewhere to go before it appears on your site.'), seg('Style', [['solid', 'Solid'], ['outline', 'Outline']], b.style, set('style')), !b.wide && seg('Line up', sides, b.align, set('align')), toggle('As wide as its space', !!b.wide, set('wide')), colourPick('Button colour', b.fill, v => live(() => { b.fill = v; }, b.id + 'fill'), () => pickOne(() => { delete b.fill; }), colours(site).ink), corners()],
    divider: () => [seg('Style', [['thin', 'Thin'], ['thick', 'Thick'], ['double', 'Double'], ['dashed', 'Dashed'], ['dotted', 'Dotted']], b.style, set('style')), range('Length', b.length ?? 100, 5, 100, 5, type('length'), v => `${v}%`), colourPick('Colour', b.colour, v => live(() => { b.colour = v; }, b.id + 'col'), () => pickOne(() => { delete b.colour; }), colours(site).ink)],
    spacer: () => [range('Height', b.height, 8, 400, 8, type('height'), px1)],
    posts: () => [seg('Layout', [['lead', 'Big first post'], ['grid', 'Grid'], ['list', 'Contents list']], b.layout, set('layout')), seg('How many', [[4, '4'], [7, '7'], [13, '13'], [0, 'All']], b.count, set('count')), b.layout !== 'list' && seg('Across', [[2, '2'], [3, '3'], [4, '4']], b.per ?? 3, set('per')), b.layout !== 'list' && toggle('Show photos', b.images !== false, set('images')), toggle('Show opening lines', b.intro !== false, set('intro')), toggle('Show dates and names', b.meta !== false, set('meta'))],
  };
  const setRow = k => v => pickOne(() => { row[k] = v; });
  return [title(M.BLOCKS[b.type].label), ...parts[b.type]().flat(9).filter(Boolean), lettering(subject(), b.type === 'photo' || b.type === 'gallery' ? 'Caption lettering' : sel.field === 'credit' ? 'Credit lettering' : 'Lettering'), group('This row',
    seg('Background', [['paper', 'Paper'], ['tint', 'Tint'], ['ink', 'Ink'], ['accent', 'Accent'], ['custom', 'Any colour']], row.tone, v => pickOne(() => { row.tone = v; if (v === 'custom') row.bg ||= '#dfe5e8'; })),
    row.tone === 'custom' && h('div', { class: 'colours' }, h('label', {}, 'Background', h('input', { type: 'color', value: row.bg, 'data-k': 'rowbg', oninput: e => live(() => { row.bg = e.target.value; }, row.id + 'bg') })), h('label', {}, 'Words', h('input', { type: 'color', value: row.fg || readableOn(row.bg, site), 'data-k': 'rowfg', oninput: e => live(() => { row.fg = e.target.value; }, row.id + 'fg') }))),
    row.tone === 'custom' && contrast(row.bg, row.fg || readableOn(row.bg, site)) < 4.5 && h('small', { class: 'warn block' }, 'These words may be hard to read on this background.'),
    auto('Space above and below', row, 'pad', Math.round((row.tone === 'paper' ? 20 : 60) * (site.air || 1)), 0, 240, 4, px1),
    row.cols.length > 1 && seg('Line up columns', [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], row.align, setRow('align')),
    row.cols.length > 1 && toggle('Lines between columns', row.rules, setRow('rules')),
    toggle('Stretch to the edges of the screen', row.full, setRow('full')))];
}

/** A slider that follows the design until it is moved. */
function auto(label, owner, key, fallback, min, max, step, show) {
  const own = owner[key] != null;
  const el = range(label, own ? owner[key] : fallback, min, max, step, v => { live(() => { owner[key] = v; }, owner.id + key); if (!own && !el.querySelector('.plain')) el.append(back()); }, show);
  const back = () => h('button', { type: 'button', class: 'plain', 'data-k': key + 'auto', onclick: () => pickOne(() => { delete owner[key]; }) }, 'Automatic');
  if (own) el.append(back());
  return el;
}
const colourPick = (label, value, on, off, fallback) => h('div', { class: 'ctl' }, h('span', { class: 'lab' }, label), h('div', { class: 'stepper' }, h('input', { type: 'color', value: /^#/.test(value || '') ? value : fallback, 'aria-label': label, 'data-k': label, oninput: e => on(e.target.value) }), value && h('button', { type: 'button', class: 'plain', onclick: off }, 'Automatic')));

function galleryPanel(b, set, type) {
  photoAt = Math.min(photoAt, Math.max(0, b.photos.length - 1));
  const p = b.photos[photoAt];
  const shift = (from, to) => { if (to < 0 || to >= b.photos.length || from === to) return; pickOne(() => { b.photos.splice(to, 0, ...b.photos.splice(from, 1)); photoAt = to; }); };
  let from = -1;
  return [
    seg('Layout', [['rows', 'Uncropped rows'], ['grid', 'Squares'], ['strip', 'Sideways strip']], b.layout, set('layout')),
    b.layout !== 'strip' && seg('Photos per row', [[2, '2'], [3, '3'], [4, '4'], [5, '5']], b.per, set('per')),
    range('Space between photos', b.gap ?? 14, 0, 60, 2, type('gap'), v => `${v}px`), auto('Rounded corners', b, 'round', site.round || 0, 0, 200, 1, v => `${v}px`),
    btn('Add photos', () => choosePhotos(true, f => fill(b.id, f))),
    p && h('div', { style: 'margin-top:16px' }, h('p', { class: 'hint', style: 'margin-bottom:8px' }, 'Drag to change the order. Click one to edit it.'),
      h('div', { class: 'thumbs' }, b.photos.map((q, i) => h('button', {
        type: 'button', draggable: 'true', 'aria-pressed': String(i === photoAt), 'aria-label': `Photo ${i + 1}${q.alt ? ', ' + q.alt : ''}`, 'data-k': 'ph' + i,
        onclick: () => { photoAt = i; keepFocus($('right'), drawRight); }, ondragstart: e => { from = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); },
        ondragover: e => { if (from < 0) return; e.preventDefault(); e.currentTarget.classList.add('over-me'); }, ondragleave: e => e.currentTarget.classList.remove('over-me'), ondrop: e => { if (from < 0) return; e.preventDefault(); shift(from, i); }, ondragend: () => { from = -1; },
      }, h('img', { src: '/images/' + (q.image.small || q.image.src), alt: '', draggable: 'false' })))),
      input('Caption', p.caption, v => live(() => { p.caption = v; }, b.id + 'cap' + photoAt)),
      area('Describe this photo', p.alt, v => live(() => { p.alt = v; }, b.id + 'alt' + photoAt), { hint: 'Read aloud to people who can’t see it.' }),
      h('div', { class: 'pair' }, btn('Earlier', () => shift(photoAt, photoAt - 1)), btn('Later', () => shift(photoAt, photoAt + 1)), btn('Remove', () => pickOne(() => { b.photos.splice(photoAt, 1); }), 'danger'))),
  ];
}

const homePanel = () => [title('Front page'), h('p', { class: 'hint' }, 'Click anything on the page to change it. The post list fills itself in as you write.'), h('p', { class: 'hint' }, 'Fonts and colours for the whole blog are under Design.')];
const mastheadPanel = () => [title('Top of the page'), seg('Blog name position', [['left', 'Left'], ['center', 'Centre']], site.masthead, v => pickOne(() => { site.masthead = v; }, site)),
  seg('Lines', [['thick', 'Thick'], ['thin', 'Thin'], ['none', 'None']], site.bars || 'thick', v => pickOne(() => { site.bars = v; }, site)), toggle('Show “All posts” in the menu', site.allPosts !== false, v => pickOne(() => { site.allPosts = v; }, site)),
  lettering(subject(), sel.field === 'tagline' ? 'Tagline lettering' : 'Blog name lettering'), lettering(subject({ type: 'part', id: 'masthead', field: 'nav' }), 'Menu lettering'), group('Menu links', h('p', { class: 'hint' }, 'The menu builds itself from your pages. To add or remove one, open that page and look for “Show in the menu”.'))];
function footerPanel() {
  return [title('Bottom of the page'), h('p', { class: 'hint' }, 'Links to you elsewhere, such as Instagram or email.'),
    h('div', { class: 'fields' }, site.links.map((l, i) => h('div', { class: 'linkrow' }, h('input', { value: l.label, placeholder: 'Name', 'aria-label': 'Link name', oninput: e => live(() => { l.label = e.target.value; }, 'll' + i, site) }), h('input', { value: l.url, placeholder: 'Address', 'aria-label': 'Link address', oninput: e => live(() => { l.url = e.target.value; }, 'lu' + i, site) }), h('button', { type: 'button', class: 'btn', 'aria-label': 'Remove link', onclick: () => pickOne(() => { site.links.splice(i, 1); }, site) }, '×')))),
    btn('Add link', () => pickOne(() => { site.links.push({ label: '', url: '' }); }, site)), lettering(subject())];
}

function pagePanel() {
  const post = cur.kind === 'post', slugs = M.slugMap(entries);
  const refresh = fn => { pickOne(fn); drawLeft(); };
  return [
    lettering(subject(), { title: 'Title lettering', standfirst: 'Opening line lettering', kicker: 'Topic lettering' }[sel?.field]),
    title(post ? 'This post' : 'This page'),
    toggle('Ready to publish', cur.ready, v => refresh(() => { cur.ready = v; }), cur.ready ? 'Goes online the next time you publish.' : 'A draft. Only you can see it.'),
    !post && toggle('Show in the menu', cur.inMenu, v => refresh(() => { cur.inMenu = v; })),
    toggle('Comments', cur.comments, v => refresh(() => { cur.comments = v; }), cur.comments && !site.commentsCode.trim() ? 'Connect a comment service under Design.' : ''),
    group('Opening', seg('Layout', [['classic', 'Title above'], ['split', 'Side by side'], ['cover', 'Photo first'], ['plain', 'No photo']], cur.header, v => pickOne(() => { cur.header = v; })),
      seg('Line up words', [['left', 'Left'], ['center', 'Centre']], cur.titleAlign || 'left', v => pickOne(() => { cur.titleAlign = v; })),
      cur.cover && cur.header !== 'plain' && [
        focusPicker('/images/' + (cur.cover.small || cur.cover.src), cur.coverFocus, v => pickOne(() => { cur.coverFocus = v; })),
        input('Caption', cur.coverCaption, v => live(() => { cur.coverCaption = v; }, 'cc')),
        area('Describe this photo', cur.coverAlt, v => live(() => { cur.coverAlt = v; }, 'ca'), { hint: 'Read aloud to people who can’t see it.' })],
      cur.header !== 'plain' && h('div', { class: 'pair' }, btn(cur.cover ? 'Replace photo' : 'Choose photo', () => choosePhotos(false, f => setCover(f[0]))), cur.cover && btn('Remove photo', () => pickOne(() => { cur.cover = null; })))),
    group('Details',
      post && input('Date', cur.date, v => { if (v) { live(() => { cur.date = v; }, 'date'); drawLeft(); } }, { type: 'date' }),
      post && input('Written by', cur.author, v => live(() => { cur.author = v; }, 'by'), { placeholder: site.author || 'Your name' }),
      input('Address ending', cur.slug, v => { change(() => { cur.slug = v; }, { key: 'slug' }); }, { placeholder: slugs.get(cur.id), hint: cur.published ? 'This is already online. Changing it breaks links people have saved.' : 'Leave empty to use the title.' })),
    group('Remove', btn(post ? 'Delete post' : 'Delete page', deleteDialog, 'danger')),
  ];
}

// ---------- dialogs ----------
function show(...kids) { dialog.replaceChildren(...kids.flat(9).filter(Boolean)); if (!dialog.open) dialog.showModal(); }
const acts = (...b) => h('div', { class: 'acts' }, b);
const cancel = (text = 'Cancel') => btn(text, () => dialog.close());

function newDialog(kind) {
  show(h('h2', {}, kind === 'post' ? 'How should this post start?' : 'How should this page start?'), h('p', {}, 'You can move, change or delete everything afterwards.'),
    h('div', { class: 'starts' }, Object.entries(M.LAYOUTS).map(([k, l]) => h('button', { type: 'button', onclick: async () => {
      dialog.close();
      const e = M.newEntry(kind, k); entries.push(e); touch(e); open(e.id);
      canvas.querySelector('[data-entry="title"]')?.focus();
    } }, h('div', { html: `<svg viewBox="0 0 160 88" fill="none" stroke="#5a6270" stroke-width="2" aria-hidden="true">${START[k]}</svg>` }), h('b', {}, l.label), h('small', {}, l.hint)))), acts(cancel()));
}
function deleteDialog() {
  const gone = cur;
  show(h('h2', {}, `Delete “${nameOf(gone)}”?`), h('p', {}, gone.published ? 'It leaves your site the next time you publish. A copy stays in the content/trash folder.' : 'A copy stays in the content/trash folder.'),
    acts(cancel('Keep it'), btn('Delete', async () => {
      dialog.close();
      try { await flush(); await call('DELETE', 'pages/' + gone.id); } catch (e) { return toast(e.message); }
      entries = entries.filter(e => e !== gone); open('home');
    }, 'danger')));
}
let savedRange = null;
function linkDialog() {
  const s = getSelection(), el = blockEl(sel.id)?.querySelector('[data-rich]'), id = sel.id;
  if (!el || !s.rangeCount || !el.contains(s.anchorNode)) return toast('Select the words you want to turn into a link first.');
  const node = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement, a = node.closest('a');
  if (s.isCollapsed && !a) return toast('Select the words you want to turn into a link first.');
  savedRange = s.getRangeAt(0).cloneRange(); if (a) savedRange.selectNodeContents(a);
  let value = a?.getAttribute('href') || '';
  const apply = href => {
    dialog.close(); el.focus({ preventScroll: true }); s.removeAllRanges(); s.addRange(savedRange);
    if (href) document.execCommand('createLink', false, href); else document.execCommand('unlink');
    el.dispatchEvent(new InputEvent('input', { bubbles: true })); sel = { type: 'block', id };
  };
  const box = h('div', { class: 'fields' });
  const draw = () => box.replaceChildren(...linkFields(value, (v, redraw) => { value = v; if (redraw) draw(); }).filter(Boolean));
  draw();
  const ok = () => { const v = value.startsWith('entry:') ? value : safeUrl(value); if (v) apply(v); else toast('Choose a page or type a web address.'); };
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); ok(); } });
  show(h('h2', {}, a ? 'Change link' : 'Add a link'), box, acts(a && btn('Remove link', () => apply('')), cancel(), btn('Save link', ok, 'primary')));
  box.querySelector('input')?.focus();
}
function publishDialog() {
  const list = entries.filter(e => e.kind !== 'home').sort(M.byNewest), ready = new Map(list.map(e => [e, e.ready]));
  const row = e => toggle(nameOf(e), e.ready, v => ready.set(e, v), e.published ? (e.ready ? 'Already published' : 'Was published, will be taken down') : 'New');
  show(h('h2', {}, 'Publish your blog'), h('p', {}, list.length ? 'Ticked pages go into your site. The rest stay private.' : 'Only your front page exists so far. You can still publish it.'),
    list.length ? h('div', { class: 'going' }, list.map(row)) : null,
    acts(cancel(), btn('Publish', async ev => {
      ev.target.disabled = true; ev.target.textContent = 'Publishing…';
      try {
        for (const [e, v] of ready) if (e.ready !== v) { e.ready = v; touch(e); }
        past = []; future = [];
        await flush();
        const r = await call('POST', 'publish');
        for (const e of entries) if (r.revs[e.id]) { e.rev = r.revs[e.id]; e.published = true; }
        drawAll(); doneDialog(r);
      } catch (e) { dialog.close(); toast(e.message, 10000); }
    }, 'primary')));
}
function doneDialog(r) {
  show(h('h2', {}, 'Your site is ready to go online'), h('p', {}, 'The finished website is in this folder: ', h('code', {}, r.folder)),
    h('ol', {}, h('li', {}, 'Click Open folder below. The one named ', h('b', {}, 'site'), ' is your blog.'),
      h('li', {}, 'The first time, drag that folder onto ', h('a', { href: 'https://app.netlify.com/drop', target: '_blank', rel: 'noopener' }, 'Netlify Drop'), '. It gives you a web address. Make a free account there to keep it.'),
      h('li', {}, 'For later changes, publish here again, then drag the folder onto the Deploys page of your site on Netlify.')),
    h('p', {}, 'Any other web host works too: upload everything inside the folder.'),
    acts(cancel('Done'), btn('Open folder', () => call('POST', 'open-folder').catch(e => toast(e.message)), 'primary')));
}
function welcomeDialog() {
  let name = '', author = '';
  const go = () => {
    if (!name.trim()) return dialog.querySelector('input').focus();
    site.name = name.trim(); site.author = author.trim(); if (/^[a-z]{2}(-[A-Z]{2})?$/.test(navigator.language)) site.locale = navigator.language;
    touch(site); dialog.close(); drawAll(); newDialog('post');
  };
  const form = h('div', { class: 'fields', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); go(); } } }, input('What is your blog called?', '', v => { name = v; }, { hint: 'A working title is fine.' }), input('Your name, as readers should see it', '', v => { author = v; }));
  show(h('h2', {}, 'Let’s set up your blog'), h('p', {}, 'Two questions, then you can start your first post.'), form, acts(btn('Start', go, 'primary')));
}

// ---------- moving between pages ----------
function open(id) {
  const next = entries.find(e => e.id === id); if (!next) return;
  if (dirty.size) flush().catch(() => {});
  if (next !== cur) { past = []; future = []; lastKey = ''; }
  cur = next; sel = null; tab = tab === 'design' ? 'blocks' : tab; history.replaceState(null, '', '#' + id);
  drawAll(); scroller.scrollTop = 0;
}

// ---------- top bar and keys ----------
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; drawLeft(); }));
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
  view = b.dataset.view; document.querySelectorAll('[data-view]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  stage.classList.toggle('phone', view === 'phone'); drawCanvas();
}));
$('undo').onclick = undo; $('redo').onclick = redo; $('publish').onclick = publishDialog;
$('preview').onclick = async () => {
  const w = window.open('', '_blank');
  try { await flush(); const slug = M.slugMap(entries).get(cur.id); w.location = '/preview/' + (slug ? encodeURIComponent(slug) + '/' : ''); } catch (e) { w?.close(); toast(e.message); }
};
addEventListener('keydown', e => {
  if (dialog.open || busy || menuOpen()) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, inField = e.target.matches?.('input, textarea, select'), typing = inField || e.target.isContentEditable;
  if (mod && k === 's') { e.preventDefault(); flush().catch(() => {}); }
  if (mod && k === 'z' && !inField) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if (mod && k === 'y' && !inField) { e.preventDefault(); redo(); }
  if (mod && k === 'u' && e.target.closest?.('[data-rich]')) { e.preventDefault(); format('underline'); }
  if (mod && k === 'k' && e.target.closest?.('[data-rich]')) { e.preventDefault(); linkDialog(); }
  if (e.altKey && k.startsWith('arrow') && !inField && selected()) { e.preventDefault(); move(k.slice(5)); }
  if (k === 'escape') { document.activeElement?.blur?.(); choose(null); }
  if ((k === 'delete' || k === 'backspace') && !typing && e.target.closest?.('#canvas, body') && selected() && !e.target.closest('.left, .right, .bar')) { e.preventDefault(); del(); }
});
dialog.addEventListener('cancel', e => { if (!site.name) e.preventDefault(); });

// ---------- start ----------
try {
  const state = await call('GET', 'state');
  site = state.site; entries = state.entries;
  const id = location.hash.slice(1);
  tab = 'blocks'; open(entries.some(e => e.id === id) ? id : 'home');
  status('Saved');
  if (state.version !== M.VERSION) show(h('h2', {}, 'One restart needed'), h('p', {}, 'The blog builder was updated, but the old version is still running. Close its small black window, open Start blog builder again, then reload this page.'));
  else if (!site.name) welcomeDialog();
} catch (e) { status(e.message, true); }
