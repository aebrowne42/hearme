// Cleaning up text: what people type, and what they paste from Word, Docs or the web.
// Also styles chosen words inside a text block.
import { safeUrl, esc } from '/shared/render.js';
import { SPAN_KEYS, colourCss } from '/shared/look.js';

const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|SECTION|ARTICLE|HEADER|FOOTER|MAIN|ASIDE|TABLE|THEAD|TBODY|TR|TD|TH|FIGURE|FIGCAPTION|PRE|DL|DT|DD)$/;
const SKIP = /^(SCRIPT|STYLE|META|LINK|TITLE|HEAD|NOSCRIPT|TEMPLATE|IFRAME|OBJECT|SVG|IMG|VIDEO|AUDIO|BUTTON|INPUT|SELECT|TEXTAREA)$/i;

const VALID = { f: v => /^[\w-]{1,40}$/.test(v), s: v => +v >= 10 && +v <= 240, c: v => !!colourCss(v), h: v => /^#[0-9a-f]{6}$/i.test(v) };

/** What one element adds to the style of the words inside it. */
function marks(el, outer) {
  const s = el.style || {}, w = s.fontWeight, tag = el.tagName, m = { ...outer };
  // Google Docs wraps everything in a <b> that isn't bold.
  if (/^(B|STRONG)$/.test(tag) ? w !== 'normal' && w !== '400' : w === 'bold' || +w >= 600) m.strong = true;
  if (/^(I|EM)$/.test(tag) || s.fontStyle === 'italic') m.em = true;
  if (tag === 'U') m.u = true;
  if (/^(S|STRIKE|DEL)$/.test(tag)) m.s = true;
  if (tag === 'SPAN') for (const k of SPAN_KEYS) {
    const v = el.dataset[k];
    if (v === '') delete m['data-' + k]; else if (v && VALID[k](v)) m['data-' + k] = v;
  }
  return m;
}
function tagsFor(m, inHeading) {
  const data = SPAN_KEYS.filter(k => m['data-' + k]).map(k => ` data-${k}="${esc(m['data-' + k])}"`).join('');
  const names = ['strong', 'em', 'u', 's'].filter(t => m[t] && !(t === 'strong' && inHeading));
  return [names.map(t => `<${t}>`).join('') + (data && `<span${data}>`), (data && '</span>') + names.reverse().map(t => `</${t}>`).join('')];
}

/** Reduces any DOM to p, h3, ul, ol, li, strong, em, u, s, a, br and styled spans. */
export function clean(root) {
  const out = []; let buf = '', opened = '';
  const words = s => s.replace(/<br>/g, '').trim();
  const flush = tag => { if (words(buf)) out.push([tag, buf.replace(/^(\s|<br>)+|(\s|<br>)+$/g, '')]); buf = ''; opened = ''; };
  const add = (text, m, tag) => {
    const [open, close] = tagsFor(m, tag === 'h3');
    if (open && open === opened && buf.endsWith(close)) buf = buf.slice(0, -close.length) + text + close;
    else if (!text.trim() && !m.u && !m.s && !m['data-h']) { buf += text; return; }
    else buf += open + text + close;
    opened = open;
  };

  const walk = (node, tag, m) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) {
        const t = esc(n.data.replace(/[\t\r\n ]+/g, ' '));
        if (t) add(t, m, tag);
      } else if (n.nodeType === 1 && !SKIP.test(n.tagName)) {
        if (n.tagName === 'BR') { buf += '<br>'; opened = ''; continue; }
        if (n.tagName === 'UL' || n.tagName === 'OL') { flush(tag); walk(n, n.tagName === 'UL' ? 'ul' : 'ol', m); flush(n.tagName.toLowerCase()); continue; }
        if (BLOCK.test(n.tagName)) {
          flush(tag);
          const inner = /^H[1-6]$/.test(n.tagName) ? 'h3' : tag === 'ul' || tag === 'ol' ? tag : 'p';
          const blank = inner === 'p' && n.tagName === 'P' && !n.textContent.trim();
          if (blank) { out.push(['p', '<br>']); continue; }
          walk(n, inner, m); flush(inner); continue;
        }
        const mine = marks(n, m);
        if (n.tagName === 'A') {
          const raw = n.getAttribute('href') || '';
          const href = raw.startsWith('entry:') ? raw : safeUrl(raw);
          if (href) {
            delete mine.u; // links have their own underline
            const before = buf; buf = ''; opened = '';
            walk(n, tag, mine);
            const inside = buf; buf = before + (words(inside) ? `<a href="${esc(href)}">${inside}</a>` : inside); opened = '';
            continue;
          }
        }
        walk(n, tag, mine);
      }
    }
  };
  walk(root, 'p', {}); flush('p');

  while (out.length && out.at(-1)[1] === '<br>') out.pop();
  while (out.length && out[0][1] === '<br>') out.shift();
  let html = '', list = '';
  for (const [tag, inner] of out) {
    const isList = tag === 'ul' || tag === 'ol';
    if (list && list !== tag) { html += `</${list}>`; list = ''; }
    if (isList && !list) { html += `<${tag}>`; list = tag; }
    html += isList ? `<li>${inner}</li>` : `<${tag}>${inner}</${tag}>`;
  }
  if (list) html += `</${list}>`;
  return html;
}

export const cleanPaste = html => clean(new DOMParser().parseFromString(html, 'text/html').body);

/** Plain text of a one-style field, keeping line breaks. */
export const plainOf = el => el.innerText.replace(/\u00a0/g, ' ').replace(/\n+$/, '').replace(/^\s+$/, '');

// ---------- styling chosen words ----------
const START = '\ue000', END = '\ue001'; // private characters that mark the selection while the text is rebuilt
const textIn = root => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = []; while (w.nextNode()) list.push(w.currentNode); return list; };

/**
 * Gives the words in `range` a font (f), size (s), colour (c) or highlight (h); '' takes it off.
 * `draw` turns stored text into page HTML. Returns the new stored text and the range, rebuilt.
 */
export function styleWords(root, range, key, value, draw) {
  const r = range.cloneRange();
  // Whole-block selections can start and end between paragraphs. Pull them onto the text.
  const all = textIn(root);
  if (r.startContainer === root) r.setStart(all.find(t => r.intersectsNode(t)) || root, 0);
  if (r.endContainer === root) { const last = all.findLast(t => r.intersectsNode(t)); if (last) r.setEnd(last, last.length); }

  const a = document.createTextNode(START), b = document.createTextNode(END);
  const tail = r.cloneRange(); tail.collapse(false); tail.insertNode(b);
  r.collapse(true); r.insertNode(a);
  const nodes = textIn(root);
  for (const t of nodes.slice(nodes.indexOf(a) + 1, nodes.indexOf(b))) {
    if (!t.data) continue;
    const span = document.createElement('span');
    span.dataset[key] = value; t.replaceWith(span); span.append(t);
  }
  const marked = clean(root);
  root.innerHTML = draw(marked);

  const next = document.createRange();
  for (const [ch, put] of [[START, 'setStart'], [END, 'setEnd']]) {
    const node = textIn(root).find(t => t.data.includes(ch)); if (!node) continue;
    const at = node.data.indexOf(ch);
    node.deleteData(at, 1); next[put](node, at);
  }
  return { html: clean(root), range: next };
}
