// Menus and controls for fonts, sizes and colours. Used by the toolbar above
// a block and by the side panels.
import { FONTS, KINDS } from '/shared/fonts.js';
import { fontOf, stackOf, weightsOf, siteFonts, ownFace, colours, contrast, LIMITS } from '/shared/look.js';
import { uid } from '/shared/model.js';
import { h, seg, range } from '/editor/controls.js';

// ---------- loading ----------
// Font files are only fetched once something on screen uses them.
for (const f of FONTS) if (f.id !== 'libre-franklin') document.head.append(h('link', { rel: 'stylesheet', href: `/shared/fonts/${f.id}.css` }));
const own = document.head.appendChild(h('style'));
export const loadOwnFonts = site => { const css = (site.fonts || []).map(f => ownFace(f, '/fonts/')).join(''); if (own.textContent !== css) own.textContent = css; };

/** Saves a font file and works out the measurements headlines and drop caps rely on. */
export async function addFont(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (!['woff2', 'woff', 'ttf', 'otf'].includes(ext)) throw new Error(`“${file.name}” isn’t a font. Look for a file ending in .woff2, .woff, .ttf or .otf.`);
  const id = 'my' + uid(), data = await file.arrayBuffer();
  let face;
  try { face = await new FontFace(id, data).load(); } catch { throw new Error(`“${file.name}” can’t be read as a font.`); }
  document.fonts.add(face);
  const g = document.createElement('canvas').getContext('2d'); g.font = `1000px '${id}'`;
  const cap = g.measureText('H'), low = g.measureText('gpqyj'), wide = g.measureText('The harbour office closes at four in winter').width / 43000;
  document.fonts.delete(face);
  const mid = (cap.fontBoundingBoxAscent - cap.fontBoundingBoxDescent) / 2000, desc = low.actualBoundingBoxDescent / 1000;
  const n = v => +v.toFixed(2);
  const name = `${id}.${ext}`;
  const r = await fetch('/api/fonts/' + name, { method: 'PUT', headers: { 'X-Builder': '1' }, body: data });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The font could not be saved.');
  return {
    id, file: name, label: file.name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').trim() || 'My font',
    k: n(Math.min(1.5, Math.max(0.8, (0.451 / (wide || 0.451)) ** 0.7))), cap: n(cap.actualBoundingBoxAscent / 1000) || 0.7,
    x: n(g.measureText('x').actualBoundingBoxAscent / 1000) || 0.5, mid: n(mid), drop: n(Math.max(0.04, desc - (0.46 - mid) + 0.03)),
  };
}

// ---------- one menu at a time ----------
const pop = document.body.appendChild(h('div', { class: 'pop', id: 'pop', hidden: true }));
let after = null, opener = null;
export function closeMenu() { if (pop.hidden) return; pop.hidden = true; pop.replaceChildren(); opener?.setAttribute?.('aria-expanded', 'false'); const f = after; after = opener = null; f?.(); }
export const menuOpen = () => !pop.hidden;
function openMenu(anchor, kids, onClose) {
  const same = opener && opener.dataset.menu === anchor.dataset.menu && opener.dataset.menu; closeMenu(); if (same) return;
  const r = anchor.getBoundingClientRect();
  pop.replaceChildren(...kids.flat(9).filter(Boolean)); pop.hidden = false; opener = anchor; after = onClose; anchor.setAttribute('aria-expanded', 'true');
  const below = innerHeight - r.bottom - 12, above = r.top - 12, high = Math.min(pop.scrollHeight + 2, 420);
  const under = below >= high || below >= above;
  pop.style.maxHeight = Math.min(420, under ? below : above) + 'px';
  pop.style.top = (under ? r.bottom + 6 : r.top - 6 - Math.min(high, above)) + 'px';
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' });
}
addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('[data-menu]')) closeMenu(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) { e.stopPropagation(); const back = opener; closeMenu(); if (back?.isConnected) back.focus(); } }, true);
addEventListener('resize', closeMenu);
// Clicking in a menu must not lose the words that are selected on the page.
pop.addEventListener('pointerdown', e => { if (!e.target.closest('input')) e.preventDefault(); });
pop.addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const all = [...pop.querySelectorAll('button')], i = all.indexOf(document.activeElement);
  e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
});

export function fontMenu(anchor, { site, value, auto, on, onAdd, onClose }) {
  const item = f => h('button', { type: 'button', class: 'pop__font', 'aria-pressed': String(f.id === value), style: `font-family:${stackOf(f)}`, onclick: () => { closeMenu(); on(f.id); } }, f.label);
  const mine = site.fonts || [];
  openMenu(anchor, [
    h('button', { type: 'button', 'aria-pressed': String(!value), onclick: () => { closeMenu(); on(''); } }, auto),
    mine.length && [h('h4', {}, 'Yours'), mine.map(f => item(fontOf(f.id, site)))],
    h('button', { type: 'button', class: 'pop__add', onclick: () => { closeMenu(); onAdd(on); } }, 'Add your own font…'),
    Object.entries(KINDS).map(([k, label]) => [h('h4', {}, label), FONTS.filter(f => f.kind === k).map(item)]),
  ], onClose);
  if (anchor.matches(':focus-visible')) (pop.querySelector('[aria-pressed=true]') || pop.querySelector('button')).focus();
}

const SIZES = [12, 14, 16, 18, 19, 21, 24, 28, 32, 40, 48, 60, 72, 96, 120, 160];
export function sizeMenu(anchor, { now, on, onClose }) {
  openMenu(anchor, [
    h('div', { class: 'pop__row' }, h('input', { type: 'number', min: LIMITS.size[0], max: LIMITS.size[1], value: now, 'aria-label': 'Exact size', onchange: e => { if (+e.target.value) on(clampSize(+e.target.value)); }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); if (+e.target.value) on(clampSize(+e.target.value)); closeMenu(); } } })),
    h('button', { type: 'button', onclick: () => { closeMenu(); on(''); } }, 'Automatic'),
    SIZES.map(n => h('button', { type: 'button', 'aria-pressed': String(n === now), onclick: () => { closeMenu(); on(n); } }, String(n))),
  ], onClose);
  pop.classList.add('pop--narrow');
  const done = after; after = () => { pop.classList.remove('pop--narrow'); done?.(); };
}
export const clampSize = n => Math.max(LIMITS.size[0], Math.min(LIMITS.size[1], Math.round(n)));

const PENS = ['#fff2a8', '#ffd3b0', '#ffc9d6', '#c9ecc4', '#c4e4fb', '#ddd0f7'];
const PLAIN = ['#ffffff', '#111111', '#6b7280', '#b3261e', '#c2570c', '#8a6d00', '#2f7d32', '#0b6e75', '#1f5fbf', '#6a3fb5', '#a8327e'];
/** Colour choices as a row of swatches. Named ones keep following the site's palette. */
export function swatches({ site, value, on, pens = false, auto = 'Automatic', named = true }) {
  const c = colours(site);
  const one = (v, css, label) => h('button', { type: 'button', class: 'dot' + (v ? '' : ' dot--none'), title: label, 'aria-label': label, 'aria-pressed': String((value || '') === v), 'data-k': `dot${v}`, style: css && `background:${css}`, onclick: () => on(v) });
  const list = pens ? PENS.map(p => one(p, p, `Highlight ${p}`)) : [...(named ? [one('ink', c.ink, 'Ink'), one('accent', c.accent, 'Accent')] : []), ...PLAIN.map(p => one(p, p, p))];
  const exact = /^#/.test(value || '') ? value : pens ? PENS[0] : c.accent;
  return h('div', { class: 'dots' }, one('', '', pens ? 'No highlight' : auto), list,
    h('label', { class: 'dot dot--any', title: 'Any colour' }, h('input', { type: 'color', value: exact, 'aria-label': 'Any colour', 'data-k': 'dotany', oninput: e => on(e.target.value, true) })));
}
export function colourMenu(anchor, { onClose, on, ...opts }) {
  const draw = value => { pop.querySelector('.dots')?.replaceWith(swatches({ ...opts, value, on: pick })); };
  const pick = (v, live) => { on(v); if (!live) closeMenu(); };
  openMenu(anchor, [h('h4', {}, opts.pens ? 'Highlight' : 'Colour'), swatches({ ...opts, on: pick })], onClose);
  return draw;
}

// ---------- the Lettering controls in the side panels ----------
let more = false;
/**
 * look: what is set now. now: what it adds up to on the page ({ font, size, weight, lead, track }).
 * set(key, value): a choice. slide(key, value): the same, while dragging.
 */
export function lookControls({ look, now, site, set, slide, addTo, auto, note, size = true, colour = true, warnOn }) {
  const font = fontOf(look.font || now.font, site) || siteFonts(site).body, weights = weightsOf(font);
  const names = { 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semi-bold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };
  const step = d => set('size', clampSize((look.size || now.size) + d * (now.size >= 40 ? 4 : now.size >= 24 ? 2 : 1)));
  const low = warnOn && /^#/.test(look.colour || '') && contrast(look.colour, warnOn) < 3;
  return [
    h('div', { class: 'ctl' }, h('span', { class: 'lab' }, 'Font'), h('button', {
      type: 'button', class: 'fontbtn', 'data-menu': 'panel-font', 'data-k': 'font', 'aria-haspopup': 'true', style: `font-family:${stackOf(font)}`,
      onclick: e => fontMenu(e.currentTarget, { site, value: look.font, auto, on: v => set('font', v), onAdd: addTo }),
    }, font.label)),
    size && h('div', { class: 'ctl', role: 'group', 'aria-label': 'Size' }, h('span', { class: 'lab' }, 'Exact size'), h('div', { class: 'stepper' },
      h('button', { type: 'button', 'aria-label': 'Smaller', 'data-k': 'size-', onclick: () => step(-1) }, '−'),
      h('input', { type: 'number', min: LIMITS.size[0], max: LIMITS.size[1], value: look.size || now.size, 'aria-label': 'Size', 'data-k': 'size', onchange: e => { if (+e.target.value) set('size', clampSize(+e.target.value)); } }),
      h('button', { type: 'button', 'aria-label': 'Larger', 'data-k': 'size+', onclick: () => step(1) }, '+'),
      look.size && h('button', { type: 'button', class: 'plain', 'data-k': 'size0', onclick: () => set('size', '') }, 'Automatic')), note && h('small', {}, note)),
    weights.length > 1 && h('div', { class: 'ctl' }, h('span', { class: 'lab' }, 'Weight'), h('div', { class: 'weights', role: 'group', 'aria-label': 'Weight' },
      weights.map(w => h('button', { type: 'button', title: names[w], 'aria-label': names[w], 'aria-pressed': String(w === +(look.weight || now.weight)), 'data-k': 'w' + w, style: `font-family:${stackOf(font)};font-weight:${w}`, onclick: () => set('weight', w) }, 'Aa')))),
    colour && h('div', { class: 'ctl' }, h('span', { class: 'lab' }, 'Colour'), swatches({ site, value: look.colour, on: (v, live) => (live ? slide : set)('colour', v) }), low && h('small', { class: 'warn' }, 'This colour may be hard to read here.')),
    h('details', { class: 'more', open: more, ontoggle: e => { more = e.currentTarget.open; } }, h('summary', {}, 'Italics, capitals and spacing'),
      seg('Slant', [[false, 'Upright'], [true, 'Italic']], !!(look.italic ?? now.italic), v => set('italic', v)),
      seg('Capitals', [['none', 'As typed'], ['upper', 'ALL'], ['small', 'Small caps']], look.caps || now.caps || 'none', v => set('caps', v)),
      range('Letter spacing', Math.round((look.track ?? now.track ?? 0) * 100), -8, 40, 1, v => slide('track', v / 100), v => `${v}%`),
      range('Line spacing', Math.round((look.lead ?? now.lead ?? 1.2) * 100) / 100, 0.8, 2.4, 0.05, v => slide('lead', v), v => v.toFixed(2))),
  ];
}
