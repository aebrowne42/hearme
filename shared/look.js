// Lettering, colour and spacing choices, turned into CSS.
//
// A "look" is a small object in which every key is optional:
//   { font, size, weight, italic, caps, track, lead, colour }
// Anything left out follows the level above:
//   chosen words -> the block -> "use everywhere" style (site.looks) -> the design (site.type)
//
// Everything is checked here before it reaches a style attribute.
import { FONTS } from './fonts.js';

export const TYPE_SETS = {
  weekly: { label: 'Weekly', hint: 'Tall, tight headlines', head: 'league-gothic', body: 'source-serif-4', small: 'libre-franklin' },
  seventies: { label: 'Seventies', hint: 'Heavy, rounded slab', head: 'besley', body: 'literata', small: 'libre-franklin' },
  review: { label: 'Review', hint: 'Narrow, literary serif', head: 'libre-caslon-condensed', body: 'libre-caslon-text', small: 'libre-franklin' },
  gallery: { label: 'Gallery', hint: 'Plain-spoken sans', head: 'schibsted-grotesk', body: 'schibsted-grotesk', small: 'schibsted-grotesk' },
  poster: { label: 'Poster', hint: 'Loud, solid capitals', head: 'anton', body: 'work-sans', small: 'work-sans' },
  novel: { label: 'Novel', hint: 'Bookish and quiet', head: 'eb-garamond', body: 'eb-garamond', small: 'karla' },
  typewriter: { label: 'Typewriter', hint: 'Every letter the same width', head: 'courier-prime', body: 'courier-prime', small: 'ibm-plex-mono' },
  notebook: { label: 'Notebook', hint: 'Handwritten headlines', head: 'caveat', body: 'karla', small: 'karla' },
};

export const PALETTES = [
  { label: 'Rubine', paper: '#ffffff', ink: '#151517', accent: '#c4003f' },
  { label: 'Salmon', paper: '#fbe3d6', ink: '#2b1720', accent: '#0a5f69' },
  { label: 'Bottle', paper: '#eef3ec', ink: '#10261b', accent: '#0b6b45' },
  { label: 'Airmail', paper: '#edf2f8', ink: '#11234b', accent: '#c93a12' },
  { label: 'Butter', paper: '#fbeea6', ink: '#231c12', accent: '#8a2a5b' },
  { label: 'Night', paper: '#161922', ink: '#ecebe6', accent: '#f0bd3a' },
  { label: 'Newsprint', paper: '#e9e7e1', ink: '#1d1d1b', accent: '#a3241b' },
  { label: 'Blueprint', paper: '#12356b', ink: '#f2f6ff', accent: '#ffd23f' },
  { label: 'Lilac', paper: '#ece6f5', ink: '#24163d', accent: '#5b2fb0' },
  { label: 'Terminal', paper: '#0d120e', ink: '#cfe8d2', accent: '#5fe07a' },
  { label: 'Clay', paper: '#7f2f1b', ink: '#fff3e6', accent: '#ffc266' },
  { label: 'Slate', paper: '#dfe5e8', ink: '#16262e', accent: '#00607a' },
];

// ---------- colour ----------
const HEX = /^#[0-9a-f]{6}$/i;
export const hexOr = (v, d) => HEX.test(v || '') ? v : d;
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export function colours(site) {
  return { paper: hexOr(site.colours.paper, '#ffffff'), ink: hexOr(site.colours.ink, '#151517'), accent: hexOr(site.colours.accent, '#c4003f') };
}
/** Words that can be read on a background: the site's own colours if they will do. */
export function readableOn(bg, site) {
  const { paper, ink } = colours(site);
  const best = contrast(ink, bg) >= contrast(paper, bg) ? ink : paper;
  if (contrast(best, bg) >= 4.5) return best;
  return contrast('#111111', bg) >= contrast('#ffffff', bg) ? '#111111' : '#ffffff';
}
/** A colour choice is a name that follows the palette, or an exact #rrggbb. */
const NAMED = { ink: 'var(--fg)', accent: 'var(--accent)', quiet: 'var(--quiet)' };
export const colourCss = c => Object.hasOwn(NAMED, c) ? NAMED[c] : hexOr(c, '');

// ---------- fonts ----------
const STACK = { serif: 'Georgia,serif', sans: 'system-ui,sans-serif', display: 'Georgia,serif', hand: 'cursive', mono: 'ui-monospace,monospace' };
const byId = new Map(FONTS.map(f => [f.id, f]));

/** A font by id: one of ours, or one the author added. Null if it no longer exists. */
export function fontOf(id, site) {
  if (byId.has(id)) return byId.get(id);
  const own = site.fonts?.find(f => f.id === id);
  return own ? { kind: 'sans', w: [400], only: true, head: 400, k: 1, lead: 1.05, track: 0, cap: 0.7, x: 0.5, mid: 0.35, drop: 0.2, ...own } : null;
}
/** Added fonts go by their id in CSS, so a clash with an installed font can't happen. */
export const familyOf = f => byId.has(f.id) ? f.label : f.id;
export const stackOf = f => `'${familyOf(f)}',${STACK[f.kind] || STACK.sans}`;

/** The three fonts in force across the site. */
export function siteFonts(site) {
  const t = TYPE_SETS[site.type] || TYPE_SETS.weekly, looks = site.looks || {};
  const get = part => fontOf(looks[part]?.font, site) || fontOf(t[part], site);
  return { head: get('head'), body: get('body'), small: get('small') };
}
/** Weights worth offering for a font. */
export const weightsOf = f => f.only ? f.w : [300, 400, 500, 600, 700, 800, 900].filter(w => w >= f.w[0] && w <= f.w[1]);

/** Ids of every font the given pages need. */
export function fontsUsed(site, entries) {
  const { head, body, small } = siteFonts(site), ids = new Set([head.id, body.id, small.id]);
  const text = JSON.stringify([site.looks || {}, entries]);
  for (const [, a, b] of text.matchAll(/"font":"([\w-]+)"|data-f=\\"([\w-]+)/g)) if (fontOf(a || b, site)) ids.add(a || b);
  return [...ids];
}
const FORMAT = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };
/** @font-face for a font the author added. */
export const ownFace = (f, folder) => `@font-face{font-family:'${f.id}';src:url(${folder}${f.file}) format('${FORMAT[f.file.split('.').pop()]}');font-display:swap}\n`;

// ---------- looks ----------
const num = (v, lo, hi) => Number.isFinite(+v) && v !== '' && v != null ? Math.max(lo, Math.min(hi, +v)) : null;
const round = (n, d = 3) => +n.toFixed(d);

export const LIMITS = { size: [10, 240], track: [-0.1, 0.5], lead: [0.7, 3], weight: [100, 900] };

/** Exact on a computer; large sizes shrink in proportion on narrow screens. */
export function fluid(px) {
  const rem = round(px / 16, 4);
  return px <= 24 ? `${rem}rem` : `max(1.5rem,min(${rem}rem,${round(px / 7.2, 2)}cqi))`;
}

/** The "use everywhere" style for this kind of text, with the block's own choices on top. */
export const mergeLook = (site, kind, own) => ({ ...site.looks?.[kind], ...own });

/** headline: text that uses the headline font unless told otherwise. */
export function lookCss(look, site, { headline = false, size = true } = {}) {
  if (!look) return '';
  const out = [], font = look.font && fontOf(look.font, site);
  if (font) {
    out.push(`font-family:${stackOf(font)}`);
    if (headline) out.push(`--k:${round(font.k * headScale(site))}`, `--lead:${font.lead}`, `--track:${font.track}em`, `--drop:${font.drop}em`, `font-weight:${font.head}`);
  }
  const px = size && num(look.size, ...LIMITS.size), weight = num(look.weight, ...LIMITS.weight), track = num(look.track, ...LIMITS.track), lead = num(look.lead, ...LIMITS.lead);
  if (px) out.push(`font-size:${fluid(px)}`);
  if (weight) out.push(`font-weight:${weight}`);
  if (look.italic != null) out.push(`font-style:${look.italic ? 'italic' : 'normal'}`);
  if (look.caps) out.push(`text-transform:${look.caps === 'upper' ? 'uppercase' : 'none'}`, `font-variant-caps:${look.caps === 'small' ? 'small-caps' : 'normal'}`);
  if (track != null) out.push(`letter-spacing:${round(track)}em`);
  if (lead) out.push(`line-height:${round(lead)}`, ...(headline ? [] : [`--text-lead:${round(lead)}`]));
  const colour = look.colour && colourCss(look.colour);
  if (colour) out.push(`color:${colour}`);
  return out.join(';');
}

/** Styled words inside a text block are <span data-f data-s data-c data-h>: font, size, colour, highlight. */
export const SPAN_KEYS = ['f', 's', 'c', 'h'];
export function spanCss(d, site) {
  const out = [], font = d.f && fontOf(d.f, site), px = num(d.s, ...LIMITS.size), mark = hexOr(d.h, '');
  if (font) out.push(`font-family:${stackOf(font)}`);
  if (px) out.push(`font-size:${fluid(px)}`);
  if (mark) out.push(`background-color:${mark}`);
  const colour = d.c ? colourCss(d.c) : mark && readableOn(mark, site);
  if (colour) out.push(`color:${colour}`);
  return out.join(';');
}

const headScale = site => (num(site.looks?.head?.scale, 50, 200) ?? 100) / 100;

/** Reading size: fonts with small letters start a little larger, so they look the same size. */
export function textSize(site) {
  return num(site.looks?.body?.size, 12, 30) ?? Math.round(19 * Math.min(1.2, Math.max(1, 0.49 / siteFonts(site).body.x)));
}

/** The whole design as CSS variables. The accent is only used for words where it can be read. */
export function siteStyle(site) {
  const { paper, ink, accent } = colours(site), { head, body, small } = siteFonts(site);
  const h = site.looks?.head || {}, b = site.looks?.body || {};
  const onAccent = contrast(paper, accent) >= contrast(ink, accent) ? paper : ink;
  const px = textSize(site);
  return [
    `--paper:${paper}`, `--ink:${ink}`, `--accent:${accent}`, `--on-accent:${onAccent}`,
    `--accent-text:${contrast(accent, paper) >= 4.5 ? accent : ink}`,
    `--accent-on-ink:${contrast(accent, ink) >= 4.5 ? accent : paper}`,
    `--display:${stackOf(head)}`, `--display-weight:${num(h.weight, ...LIMITS.weight) ?? head.head}`,
    `--display-style:${h.italic ? 'italic' : 'normal'}`, `--display-case:${h.caps === 'upper' ? 'uppercase' : 'none'}`, `--display-caps:${h.caps === 'small' ? 'small-caps' : 'normal'}`,
    `--k:${round(head.k * headScale(site))}`, `--lead:${num(h.lead, ...LIMITS.lead) ?? head.lead}`, `--track:${num(h.track, ...LIMITS.track) ?? head.track}em`,
    `--drop:${head.drop}em`, `--cap:${head.cap}`, `--mid:${head.mid}`, `--cap-gap:${head.kind === 'hand' ? 0.22 : 0.09}em`,
    ...(colourCss(h.colour) ? [`--head-colour:${colourCss(h.colour)}`] : []),
    `--body:${stackOf(body)}`, `--label:${stackOf(small)}`, `--text-size:${px}px`, `--t:${round(px / 19)}`,
    `--text-lead:${num(b.lead, ...LIMITS.lead) ?? 1.58}`, `--text-weight:${num(b.weight, ...LIMITS.weight) ?? 400}`,
    `--page:${num(site.width, 600, 2000) ?? 1240}px`, `--air:${num(site.air, 0, 4) ?? 1}`, `--round:${num(site.round, 0, 60) ?? 0}px`,
  ].join(';');
}
