// Turns content into HTML. The editor canvas and the published site both use
// this file, so what you arrange is what readers get.
import { slugMap, byNewest } from './model.js';
import { siteStyle, lookCss, mergeLook, spanCss, colourCss, colours, contrast, hexOr, readableOn, SPAN_KEYS } from './look.js';

// ---------- small helpers ----------
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lines = s => esc(s).replace(/\n/g, '<br>');
const plain = html => String(html ?? '').replace(/<\/?(strong|em|u|s|span|a)\b[^>]*>/g, '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export function safeUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^(https?:|mailto:|tel:|#|\/)/i.test(u)) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return '';
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(u)) return 'mailto:' + u;
  return 'https://' + u;
}

export function formatDate(date, locale, style = 'long') {
  if (!date) return '';
  const opts = style === 'long' ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' };
  try { return new Intl.DateTimeFormat(locale || 'en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z')); } catch { return date; }
}

// ---------- context ----------
/** opts: { site, entries, root, edit } — root is the path back to the top of the site. */
export function makeContext({ site, entries, root = './', edit = false, preview = false }) {
  const visible = edit || preview ? entries : entries.filter(e => e.ready || e.kind === 'home');
  const slugs = slugMap(visible);
  const byId = new Map(visible.map(e => [e.id, e]));
  return {
    site, entries: visible, root, edit, preview, slugs,
    posts: visible.filter(e => e.kind === 'post').sort(byNewest),
    menu: visible.filter(e => e.kind === 'page' && e.inMenu).sort((a, b) => a.created.localeCompare(b.created)),
    img: src => `${root}images/${encodeURIComponent(src)}`,
    to: id => { const s = slugs.get(id); return s ? `${root}${encodeURIComponent(s)}/` : root; },
    /** A link typed or picked by the author: "entry:<id>" or a web address. */
    href(link) {
      if (String(link).startsWith('entry:')) { const id = link.slice(6); return byId.has(id) ? this.to(id) : ''; }
      return safeUrl(link);
    },
  };
}

function image(ctx, rec, { alt = '', focus, sizes = '100vw', eager = false } = {}) {
  const set = rec.small ? ` srcset="${ctx.img(rec.small)} ${rec.smallW}w, ${ctx.img(rec.src)} ${rec.w}w" sizes="${sizes}"` : '';
  const pos = focus ? ` style="object-position:${+focus[0]}% ${+focus[1]}%"` : '';
  return `<img src="${ctx.img(rec.src)}"${set} width="${+rec.w}" height="${+rec.h}" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"${pos} draggable="false">`;
}

/** The stored form keeps choices in data attributes; readers get plain styles. */
function styledSpans(ctx, html) {
  return String(html || '').replace(/<span\b([^>]*)>/g, (_, attrs) => {
    const d = {};
    for (const [, k, v] of attrs.matchAll(/data-(\w)="([^"]*)"/g)) if (SPAN_KEYS.includes(k)) d[k] = v;
    const css = spanCss(d, ctx.site), kept = ctx.edit ? Object.entries(d).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('') : '';
    return `<span${d.h ? ' class="marked"' : ''}${kept}${css ? ` style="${esc(css)}"` : ''}>`;
  });
}

export function richText(ctx, html) {
  return styledSpans(ctx, html).replace(/<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, raw, inner) => {
    const link = raw.replace(/&amp;/g, '&');
    if (ctx.edit) return `<a href="${esc(link)}">${inner}</a>`;
    const href = ctx.href(link);
    return href ? `<a href="${esc(href)}">${inner}</a>` : inner;
  });
}

/** Editable text: carries its field name in the editor, vanishes when empty on the site. */
function field(ctx, tag, cls, scope, name, value, placeholder, css = '') {
  const html = lines(value), style = css ? ` style="${esc(css)}"` : '';
  if (!ctx.edit) return value ? `<${tag} class="${cls}"${style}>${html}</${tag}>` : '';
  return `<${tag} class="${cls}"${style} contenteditable="true" data-${scope}="${name}" data-ph="${esc(placeholder)}" role="textbox" aria-label="${esc(placeholder)}">${html}</${tag}>`;
}

/** CSS for a kind of text: its site-wide style, then this block's own choices. */
const look = (ctx, kind, own, opts) => lookCss(mergeLook(ctx.site, kind, own), ctx.site, opts);
const styleAttr = (...css) => { const s = css.filter(Boolean).join(';'); return s ? ` style="${esc(s)}"` : ''; };
const corner = b => b.round == null || b.round === '' ? '' : `--round:${Math.max(0, Math.min(400, +b.round || 0))}px`;

const pick = (label, icon = 'photo') => `<button type="button" class="pick" data-pick="${icon}"><span>${label}</span></button>`;

// ---------- blocks ----------
const blocks = {
  heading(b, ctx) {
    const tag = b.size === 's' ? 'h3' : 'h2';
    return field(ctx, tag, `heading size-${b.size} align-${b.align}`, 'edit', 'text', b.text, 'Heading', look(ctx, 'heading', b.look, { headline: true }));
  },
  text(b, ctx) {
    const css = styleAttr(look(ctx, 'text', b.look));
    const cls = `prose size-${b.size} cols-${+b.columns} align-${b.align || 'left'}${b.dropcap ? ' dropcap' : ''}`;
    if (!ctx.edit) return plain(b.html) ? `<div class="${cls}"${css}>${richText(ctx, b.html)}</div>` : '';
    const ph = b.size === 'intro' ? 'An opening line or two…' : b.size === 'small' ? 'A short note…' : 'Start writing…';
    return `<div class="${cls}"${css} contenteditable="true" data-edit="html" data-rich data-ph="${ph}" role="textbox" aria-multiline="true" aria-label="Text">${richText(ctx, b.html)}</div>`;
  },
  photo(b, ctx, w) {
    if (!b.image) return ctx.edit ? `<div class="photo shape-${b.shape === 'original' ? 'landscape' : b.shape} is-empty">${pick('Drop a photo here, or click to choose')}</div>` : '';
    const img = image(ctx, b.image, { alt: b.alt, focus: b.focus, sizes: `(max-width: 720px) 100vw, ${Math.round(w / 12 * 100)}vw` });
    const href = ctx.edit ? '' : ctx.href(b.link);
    const body = ctx.edit ? `<span class="photo__frame">${img}</span>`
      : href ? `<a class="photo__frame" href="${esc(href)}">${img}</a>`
        : `<a class="photo__frame" href="${ctx.img(b.image.src)}" data-zoom>${img}</a>`;
    return `<figure class="photo shape-${b.shape} frame-${b.frame || 'none'}"${styleAttr(corner(b))}>${body}${b.caption || ctx.edit ? field(ctx, 'figcaption', 'caption', 'edit', 'caption', b.caption, 'Caption', look(ctx, 'caption', b.captionLook)) : ''}</figure>`;
  },
  gallery(b, ctx, w) {
    if (!b.photos.length) return ctx.edit ? `<div class="photo shape-wide is-empty">${pick('Drop several photos here, or click to choose', 'gallery')}</div>` : '';
    const vw = Math.round(w / 12 * 100 / (b.layout === 'strip' ? 2 : b.per));
    const caption = styleAttr(look(ctx, 'caption', b.captionLook)), space = `--space:${Math.max(0, Math.min(80, +(b.gap ?? 14)))}px`;
    const item = p => {
      const img = image(ctx, p.image, { alt: p.alt, sizes: `(max-width: 720px) 50vw, ${vw}vw` });
      const inner = ctx.edit ? `<span class="photo__frame">${img}</span>` : `<a class="photo__frame" href="${ctx.img(p.image.src)}" data-zoom>${img}</a>`;
      return `<figure style="--r:${(p.image.w / p.image.h).toFixed(4)}">${inner}${p.caption ? `<figcaption class="caption"${caption}>${lines(p.caption)}</figcaption>` : ''}</figure>`;
    };
    if (b.layout !== 'rows') return `<div class="gallery gallery--${b.layout}"${styleAttr(`--per:${+b.per}`, space, corner(b))}${b.layout === 'strip' ? ' tabindex="0" role="group" aria-label="Photos, scroll sideways"' : ''}>${b.photos.map(item).join('')}</div>`;
    // Even rows: 7 photos at 3 per row become 3+2+2, never 3+3+1.
    const count = Math.ceil(b.photos.length / b.per), rows = [];
    for (let i = 0, at = 0; i < count; i++) {
      const n = Math.ceil((b.photos.length - at) / (count - i));
      rows.push(`<div class="gallery__row">${b.photos.slice(at, at + n).map(item).join('')}</div>`); at += n;
    }
    return `<div class="gallery gallery--rows"${styleAttr(space, corner(b))}>${rows.join('')}</div>`;
  },
  quote(b, ctx) {
    if (!b.text && !ctx.edit) return '';
    return `<blockquote class="quote quote--${b.style} align-${b.align || 'left'}">${field(ctx, 'p', 'quote__text', 'edit', 'text', b.text, 'A line worth pulling out', look(ctx, 'quote', b.look, { headline: b.style !== 'plain' }))}${field(ctx, 'footer', 'quote__credit', 'edit', 'credit', b.credit, 'Who said it (optional)', look(ctx, 'credit', b.creditLook))}</blockquote>`;
  },
  button(b, ctx) {
    const href = ctx.href(b.link), fill = hexOr(b.fill, '');
    const css = [corner(b), fill && (b.style === 'solid' ? `--button:${fill};--button-text:${readableOn(fill, ctx.site)}` : `--button:${fill}`), look(ctx, 'button', b.look)].filter(Boolean).join(';');
    const cls = `button button--${b.style}${b.wide ? ' is-wide' : ''}`;
    if (ctx.edit) return `<p class="align-${b.align}">${field(ctx, 'span', cls, 'edit', 'text', b.text, 'Button words', css)}</p>`;
    return b.text && href ? `<p class="align-${b.align}"><a class="${cls}"${styleAttr(css)} href="${esc(href)}">${lines(b.text)}</a></p>` : '';
  },
  divider: b => `<hr class="line line--${b.style}"${styleAttr(+b.length < 100 && `width:${Math.max(5, +b.length)}%`, colourCss(b.colour) && `--line:${colourCss(b.colour)}`)}>`,
  spacer: b => `<div class="space" style="height:${+b.height}px" aria-hidden="true"></div>`,
  posts(b, ctx) {
    const list = b.count ? ctx.posts.slice(0, b.count) : ctx.posts;
    if (!list.length) return ctx.edit ? '<div class="posts-empty">Your posts will line up here by themselves.</div>' : '<p class="posts-empty">Nothing here yet. The first post is on its way.</p>';
    const more = ctx.posts.length > list.length ? `<p class="posts__more"><a href="${ctx.root}posts/">All ${ctx.posts.length} posts</a></p>` : '';
    return postList(ctx, list, b) + more;
  },
};

function postMeta(ctx, p, css = '') {
  const author = p.author || ctx.site.author;
  return `<p class="meta"${styleAttr(css)}>${author ? `<span>${esc(author)}</span>` : ''}<time datetime="${esc(p.date)}">${formatDate(p.date, ctx.site.locale)}</time></p>`;
}
const draftTag = (ctx, p) => ctx.edit && !p.ready ? '<span class="draft-tag">Draft, only you see this</span>' : '';

function postList(ctx, list, { layout, images = true, intro = true, meta = true, per = 3 }) {
  const title = p => esc(p.title) || (ctx.edit ? 'Untitled post' : 'Untitled');
  const link = (p, inner) => `<a href="${ctx.to(p.id)}" data-open="${p.id}">${inner}</a>`;
  const card = (p, lead) => {
    const pic = images && p.cover;
    return `<article class="card${lead ? ' card--lead' : ''}${pic ? '' : ' card--words'}">
${pic ? `<div class="card__pic">${image(ctx, p.cover, { focus: p.coverFocus, sizes: lead ? '(max-width: 720px) 100vw, 66vw' : '(max-width: 720px) 100vw, 33vw', eager: lead })}</div>` : ''}
<div class="card__body">${draftTag(ctx, p)}${p.kicker ? `<p class="kicker">${esc(p.kicker)}</p>` : ''}<h2 class="card__title">${link(p, title(p))}</h2>${intro && p.standfirst ? `<p class="card__intro">${esc(p.standfirst)}</p>` : ''}${meta ? postMeta(ctx, p) : ''}</div></article>`;
  };
  if (layout === 'list') {
    return `<ul class="contents${meta ? '' : ' contents--plain'}">${list.map(p => `<li>${draftTag(ctx, p)}${meta ? `<time datetime="${esc(p.date)}">${formatDate(p.date, ctx.site.locale, 'short')}</time>` : ''}<div><h2 class="contents__title">${link(p, title(p))}</h2>${intro && p.standfirst ? `<p>${esc(p.standfirst)}</p>` : ''}</div></li>`).join('')}</ul>`;
  }
  const lead = layout === 'lead' ? list[0] : null;
  const rest = lead ? list.slice(1) : list;
  return `<div class="posts">${lead ? card(lead, true) : ''}${rest.length ? `<div class="posts__grid" data-n="${Math.min(rest.length, +per || 3)}">${rest.map(p => card(p)).join('')}</div>` : ''}</div>`;
}

// ---------- rows ----------
function renderRow(row, ctx) {
  let filled = 0;
  const cols = [...row.cols].sort((a, b) => a.x - b.x).map(col => {
    const inner = col.blocks.map(b => {
      const html = blocks[b.type]?.(b, ctx, row.full ? 12 : col.w) ?? '';
      if (!html && !ctx.edit) return '';
      filled++;
      return `<div class="block block--${b.type}"${ctx.edit ? ` data-block="${b.id}"` : ''}>${html}</div>`;
    }).join('');
    return inner || ctx.edit ? `<div class="col" style="--x:${+col.x};--w:${+col.w}"${ctx.edit ? ` data-col="${col.id}"` : ''}>${inner}</div>` : '';
  }).join('');
  if (!filled) return '';
  const css = [];
  if (row.tone === 'custom') {
    const bg = hexOr(row.bg, colours(ctx.site).paper), fg = hexOr(row.fg, '') || readableOn(bg, ctx.site), { accent } = colours(ctx.site);
    css.push(`--bg:${bg}`, `--fg:${fg}`, `--hot:${contrast(accent, bg) >= 4.5 ? accent : fg}`);
  }
  if (row.pad != null && row.pad !== '') css.push(`--pad-y:${Math.max(0, Math.min(300, +row.pad || 0))}px`);
  const cls = ['row', `tone-${row.tone}`, `valign-${row.align}`, row.full && 'is-full', row.rules && 'has-rules', css.some(c => c.startsWith('--pad-y')) && 'has-pad'].filter(Boolean).join(' ');
  return `<section class="${cls}"${ctx.edit ? ` data-row="${row.id}"` : ''}${styleAttr(...css)}><div class="grid">${cols}</div></section>`;
}

// ---------- page furniture ----------
function masthead(entry, ctx) {
  const { site, edit } = ctx;
  const home = entry.kind === 'home';
  const tag = home ? 'h1' : 'p';
  const fit = site.nameFit || Math.max(1, (site.name || 'Your blog name').length * 0.45);
  const nameCss = lookCss(site.looks?.name, site, { headline: true, size: home });
  const name = edit
    ? field(ctx, 'span', 'masthead__link', 'site', 'name', site.name, 'Your blog name', nameCss)
    : `<a class="masthead__link"${styleAttr(nameCss)} href="${ctx.root}">${esc(site.name || 'My blog')}</a>`;
  const links = [
    ...(home ? [] : [['home', ctx.root, 'Home']]),
    ...(ctx.posts.length && site.allPosts !== false ? [['', `${ctx.root}posts/`, 'All posts']] : []),
    ...ctx.menu.map(p => [p.id, ctx.to(p.id), p.title || 'Untitled page']),
  ];
  const nav = links.length ? `<nav class="nav" aria-label="Main"${styleAttr(lookCss(site.looks?.nav, site))}>${links.map(([id, href, label]) => `<a href="${href}"${id ? ` data-open="${id}"` : ''}${id === entry.id ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>` : '';
  const tagline = home ? field(ctx, 'p', 'masthead__tagline', 'site', 'tagline', site.tagline, 'What it’s about, in a few words', lookCss(site.looks?.tagline, site)) : '';
  return `<header class="masthead masthead--${home ? 'home' : 'inner'} masthead--${site.masthead} bars-${site.bars || 'thick'}"${edit ? ' data-part="masthead"' : ''}>
<div class="wrap"><${tag} class="masthead__name" style="--fit:${(+fit).toFixed(3)}">${name}</${tag}><div class="masthead__bar">${tagline}${nav}</div></div></header>`;
}

function entryHeader(entry, ctx) {
  if (entry.kind === 'home') return '';
  const post = entry.kind === 'post', looks = entry.looks || {};
  let layout = entry.header;
  if (!entry.cover && !ctx.edit) layout = 'plain';
  const len = entry.title.length;
  const title = field(ctx, 'h1', `title title--${len <= 28 ? 'xl' : len <= 64 ? 'l' : 'm'}`, 'entry', 'title', entry.title, post ? 'Post title' : 'Page title', look(ctx, 'title', looks.title, { headline: true })) || '<h1 class="title title--l">Untitled</h1>';
  const words = `<div class="opener__words">${post ? field(ctx, 'p', 'kicker', 'entry', 'kicker', entry.kicker, 'Topic (optional)', look(ctx, 'kicker', looks.kicker)) : ''}${title}${field(ctx, 'p', 'standfirst', 'entry', 'standfirst', entry.standfirst, 'A sentence that makes people want to read on', look(ctx, 'standfirst', looks.standfirst))}${post ? postMeta(ctx, entry) : ''}</div>`;
  let pic = '';
  if (layout !== 'plain') {
    pic = entry.cover
      ? `<figure class="opener__pic"${ctx.edit ? ' data-cover' : ''}>${image(ctx, entry.cover, { alt: entry.coverAlt, focus: entry.coverFocus, eager: true, sizes: layout === 'split' ? '(max-width: 720px) 100vw, 50vw' : '100vw' })}${entry.coverCaption ? `<figcaption class="caption">${lines(entry.coverCaption)}</figcaption>` : ''}</figure>`
      : `<div class="opener__pic photo is-empty" data-cover>${pick('Drop the main photo here, or click to choose', 'cover')}</div>`;
  }
  return `<header class="opener opener--${layout}${entry.titleAlign === 'center' ? ' is-centred' : ''}"${ctx.edit ? ' data-part="opener"' : ''}><div class="wrap">${layout === 'cover' ? pic + words : words + pic}</div></header>`;
}

function comments(entry, ctx) {
  if (entry.kind === 'home' || !entry.comments) return '';
  const code = ctx.site.commentsCode.trim();
  if (ctx.edit) return `<section class="comments" data-part="comments"><div class="wrap"><h2 class="heading size-m">Comments</h2><p class="comments__note">${code ? 'Readers’ comments appear here once the site is online.' : 'Comments are on for this page, but no comment service is connected yet. Set one up under Design.'}</p></div></section>`;
  if (!code) return '';
  const url = ctx.site.url ? safeUrl(ctx.site.url).replace(/\/*$/, '/') + encodeURIComponent(ctx.slugs.get(entry.id)) + '/' : '';
  const filled = code.replaceAll('{{page_id}}', esc(entry.id)).replaceAll('{{page_title}}', esc(entry.title)).replaceAll('{{page_url}}', esc(url));
  return `<section class="comments"><div class="wrap"><h2 class="heading size-m">Comments</h2><div class="comments__box">${ctx.preview ? '<p class="comments__note">Readers’ comments appear here once the site is online.</p>' : filled}</div></div></section>`;
}

function footer(ctx) {
  const { site } = ctx;
  const links = site.links.filter(l => l.label && safeUrl(l.url)).map(l => `<a href="${esc(safeUrl(l.url))}" rel="me">${esc(l.label)}</a>`);
  if (site.url) links.push(`<a href="${ctx.root}feed.xml">RSS</a>`);
  return `<footer class="footer"${ctx.edit ? ' data-part="footer"' : ''}><div class="wrap"><p class="footer__name">${esc(site.name || 'Your blog name')}</p>${field(ctx, 'p', 'footer__text', 'site', 'footer', site.footer, 'A line for the bottom of every page (optional)', lookCss(site.looks?.footer, site))}${links.length ? `<nav class="nav" aria-label="Elsewhere">${links.join('')}</nav>` : ''}</div></footer>`;
}

/** Everything inside <div class="site">. */
export function renderBody(entry, ctx) {
  const rows = entry.rows.map(r => renderRow(r, ctx)).join('\n');
  return `${masthead(entry, ctx)}<main id="main">${entryHeader(entry, ctx)}<div class="rows"${ctx.edit ? ' data-rows' : ''}>${rows}</div>${comments(entry, ctx)}</main>${footer(ctx)}`;
}

export function describe(entry) {
  if (entry.standfirst) return entry.standfirst;
  for (const r of entry.rows) for (const c of r.cols) for (const b of c.blocks) {
    const t = b.type === 'text' && unescapeEntities(plain(b.html));
    if (t) return t.length > 160 ? t.slice(0, 157).replace(/\s\S*$/, '') + '…' : t;
  }
  return '';
}

/** A complete page for the published site. */
export function renderDocument(entry, ctx) {
  const { site, root } = ctx;
  const home = entry.kind === 'home';
  const name = site.name || 'My blog';
  const title = home ? name : `${entry.title || 'Untitled'} | ${name}`;
  const about = home ? site.tagline : describe(entry);
  const base = site.url ? safeUrl(site.url).replace(/\/*$/, '/') : '';
  const slug = entry.slugOverride ?? ctx.slugs.get(entry.id);
  const meta = (p, v) => v ? `<meta property="${p}" content="${esc(v)}">\n` : '';
  return `<!DOCTYPE html>
<html lang="${esc((site.locale || 'en').slice(0, 5))}" style="${esc(siteStyle(site))}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${about ? `<meta name="description" content="${esc(about)}">\n` : ''}${meta('og:title', home ? name : entry.title)}${meta('og:description', about)}${meta('og:type', entry.kind === 'post' ? 'article' : 'website')}${base ? meta('og:url', base + (slug ? encodeURIComponent(slug) + '/' : '')) : ''}${base && entry.cover ? meta('og:image', `${base}images/${encodeURIComponent(entry.cover.src)}`) : ''}<link rel="icon" href="${root}assets/icon.svg" type="image/svg+xml">
${base ? `<link rel="alternate" type="application/rss+xml" title="${esc(name)}" href="${root}feed.xml">\n` : ''}<link rel="stylesheet" href="${root}assets/fonts.css">
<link rel="stylesheet" href="${root}assets/site.css">
<script src="${root}assets/site.js" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="site">
${renderBody(entry, ctx)}
</div>
</body>
</html>
`;
}
const unescapeEntities = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
