// The page model and every layout rule. No DOM in here, so it runs in the
// editor, in the publisher and in the tests.
//
// entry.rows[] -> row.cols[] -> col.blocks[]
// A column sits on a 12-column grid: x is the first grid column (1-12), w the span.

/** Bumped when the editor and the server must be updated together. */
export const VERSION = 2;

export const COLS = 12;
export const MIN_W = 2;
export const MAX_COLS_PER_ROW = 4;

export const uid = () => Math.random().toString(36).slice(2, 10);

export const BLOCKS = {
  heading: { label: 'Heading', x: 3, w: 8, make: () => ({ text: '', size: 'l', align: 'left' }) },
  text: { label: 'Text', x: 4, w: 6, make: () => ({ html: '', size: 'normal', align: 'left', columns: 1, dropcap: false }) },
  photo: { label: 'Photo', x: 1, w: 12, make: () => ({ image: null, alt: '', caption: '', shape: 'original', focus: [50, 50], link: '', frame: 'none' }) },
  gallery: { label: 'Gallery', x: 1, w: 12, make: () => ({ photos: [], layout: 'rows', per: 3, gap: 14 }) },
  quote: { label: 'Pull quote', x: 2, w: 9, make: () => ({ text: '', credit: '', style: 'large', align: 'left' }) },
  button: { label: 'Button', x: 4, w: 6, make: () => ({ text: '', link: '', style: 'solid', align: 'left' }) },
  divider: { label: 'Line', x: 1, w: 12, make: () => ({ style: 'thin', length: 100 }) },
  spacer: { label: 'Space', x: 1, w: 12, make: () => ({ height: 64 }) },
  posts: { label: 'Post list', x: 1, w: 12, make: () => ({ layout: 'lead', count: 7, per: 3, images: true, intro: true, meta: true }) },
};

export const newBlock = (type, props = {}) => ({ id: uid(), type, ...BLOCKS[type].make(), ...props });
export const newCol = (x, w, blocks = []) => ({ id: uid(), x, w, blocks });
export const newRow = (cols = [], props = {}) => ({ id: uid(), tone: 'paper', full: false, rules: false, align: 'top', cols, ...props });
export const rowWith = (type, props, x = BLOCKS[type].x, w = BLOCKS[type].w) => newRow([newCol(x, w, [newBlock(type, props)])]);

// ---------- starting layouts ----------

export const LAYOUTS = {
  story: {
    label: 'Story', hint: 'Title, one photo, then your writing',
    make: () => ({ header: 'classic', rows: [rowWith('text', { dropcap: true })] }),
  },
  feature: {
    label: 'Feature', hint: 'Writing beside photos, with a big quote',
    make: () => ({
      header: 'split',
      rows: [
        rowWith('text', { size: 'intro' }, 3, 8),
        newRow([newCol(1, 7, [newBlock('text', { dropcap: true, columns: 2 })]), newCol(9, 4, [newBlock('photo', { shape: 'portrait' })])], { rules: true }),
        rowWith('quote'),
        newRow([newCol(1, 4, [newBlock('photo', { shape: 'square' })]), newCol(6, 6, [newBlock('text')])]),
      ],
    }),
  },
  photos: {
    label: 'Photo essay', hint: 'Mostly pictures, with short notes',
    make: () => ({
      header: 'cover',
      rows: [
        rowWith('text', { size: 'intro' }, 1, 7),
        rowWith('gallery', { layout: 'rows', per: 2 }),
        newRow([newCol(1, 8, [newBlock('photo')]), newCol(9, 4, [newBlock('text', { size: 'small' })])], { align: 'bottom' }),
        rowWith('gallery', { layout: 'rows', per: 3 }),
      ],
    }),
  },
  blank: { label: 'Blank', hint: 'An empty page', make: () => ({ header: 'plain', rows: [] }) },
};

export function newEntry(kind, layout = 'blank', today = new Date()) {
  const made = LAYOUTS[layout].make();
  const local = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return {
    id: uid(), kind, title: '', slug: '', kicker: '', standfirst: '', author: '',
    date: local, created: today.toISOString(), ready: false, published: false,
    cover: null, coverAlt: '', coverCaption: '', coverFocus: [50, 50],
    header: made.header, titleAlign: 'left', looks: {}, comments: kind === 'post', inMenu: kind === 'page', rows: made.rows,
  };
}

export function newHome() {
  return { ...newEntry('home'), id: 'home', title: 'Home', ready: true, comments: false, rows: [rowWith('posts')] };
}

export function newSite() {
  return {
    name: '', tagline: '', author: '', footer: '', url: '', locale: 'en-GB',
    type: 'weekly', colours: { paper: '#ffffff', ink: '#151517', accent: '#c4003f' },
    looks: {}, fonts: [], width: 1240, air: 1, round: 0,
    masthead: 'left', bars: 'thick', allPosts: true, links: [], commentsCode: '', nameFit: 0,
  };
}

// ---------- finding things ----------

export function find(entry, blockId) {
  for (const row of entry.rows) for (const col of row.cols) {
    const index = col.blocks.findIndex(b => b.id === blockId);
    if (index >= 0) return { row, col, block: col.blocks[index], index };
  }
  return null;
}
export const findRow = (entry, id) => entry.rows.find(r => r.id === id) || null;
export const allBlocks = entry => entry.rows.flatMap(r => r.cols.flatMap(c => c.blocks));

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const sortCols = row => row.cols.sort((a, b) => a.x - b.x);

/** Free stretch of grid around column `at`, ignoring the column `ignoreId`. Null if taken. */
export function freeSpan(row, at, ignoreId = null) {
  let start = 1, end = COLS;
  for (const c of row.cols) {
    if (c.id === ignoreId) continue;
    const last = c.x + c.w - 1;
    if (at >= c.x && at <= last) return null;
    if (last < at) start = Math.max(start, last + 1);
    if (c.x > at) end = Math.min(end, c.x - 1);
  }
  return { start, end, w: end - start + 1 };
}

/** Where a block of width w lands if its left edge is wanted at x inside a free span. */
export function fitInSpan(span, x, w) {
  const width = Math.min(w, span.w);
  return { x: clamp(x, span.start, span.end - width + 1), w: width };
}

export function tidy(entry) {
  for (const row of entry.rows) row.cols = row.cols.filter(c => c.blocks.length);
  entry.rows = entry.rows.filter(r => r.cols.length);
  return entry;
}

// ---------- dropping ----------
// target is one of:
//   { kind:'row',    before: rowId|null, x, w }     a new row
//   { kind:'gap',    rowId, x, w }                  empty grid space in a row
//   { kind:'stack',  colId, before: blockId|null }  above or below something
//   { kind:'beside', colId, side:'left'|'right' }   share the space of a column

export function place(entry, block, target) {
  const from = find(entry, block.id);
  let carry = {};
  if (from) {
    if (from.row.cols.length === 1 && from.col.blocks.length === 1) {
      const { id, cols, ...style } = from.row;
      carry = style;
    }
    from.col.blocks.splice(from.index, 1);
  }

  if (target.kind === 'row') {
    const row = newRow([newCol(target.x, target.w, [block])], carry);
    const at = target.before ? entry.rows.findIndex(r => r.id === target.before) : -1;
    entry.rows.splice(at < 0 ? entry.rows.length : at, 0, row);
  } else if (target.kind === 'gap') {
    const row = findRow(entry, target.rowId);
    // Moving a lone block sideways: its own column is empty now, so drop it first.
    row.cols = row.cols.filter(c => c.blocks.length);
    row.cols.push(newCol(target.x, target.w, [block]));
    sortCols(row);
  } else if (target.kind === 'stack') {
    const col = entry.rows.flatMap(r => r.cols).find(c => c.id === target.colId);
    const at = target.before ? col.blocks.findIndex(b => b.id === target.before) : -1;
    col.blocks.splice(at < 0 ? col.blocks.length : at, 0, block);
  } else if (target.kind === 'beside') {
    const row = entry.rows.find(r => r.cols.some(c => c.id === target.colId));
    const col = row.cols.find(c => c.id === target.colId);
    row.cols.push(newCol(...splitSpan(col, target.side, true), [block]));
    sortCols(row);
  }
  return tidy(entry);
}

/** The half a newcomer gets when it shares `col`. With apply, shrinks col too. */
export function splitSpan(col, side, apply = false) {
  const w = Math.floor(col.w / 2);
  const x = side === 'left' ? col.x : col.x + col.w - w;
  if (apply) { if (side === 'left') col.x += w; col.w -= w; }
  return [x, w];
}

export const canSplit = (row, col, movingOut = 0) => row.cols.length - movingOut < MAX_COLS_PER_ROW && col.w >= MIN_W * 2;

// ---------- resizing ----------
/** Drag one edge of a column to a grid line. Pushes the neighbour until it is MIN_W wide. */
export function resize(row, colId, edge, line) {
  sortCols(row);
  const i = row.cols.findIndex(c => c.id === colId);
  const col = row.cols[i];
  if (edge === 'right') {
    const next = row.cols[i + 1];
    const limit = next ? next.x + next.w - 1 - MIN_W : COLS;
    const end = clamp(line, Math.min(col.x + MIN_W - 1, limit), limit);
    if (next && end >= next.x) { const nEnd = next.x + next.w - 1; next.x = end + 1; next.w = nEnd - end; }
    col.w = end - col.x + 1;
  } else {
    const prev = row.cols[i - 1];
    const end = col.x + col.w - 1;
    const limit = prev ? prev.x + MIN_W : 1;
    const start = clamp(line, limit, Math.max(end - MIN_W + 1, limit));
    if (prev && start <= prev.x + prev.w - 1) prev.w = start - prev.x;
    col.x = start; col.w = end - start + 1;
  }
}

// ---------- moving with the keyboard or arrow buttons ----------
export function nudge(entry, blockId, dir) {
  const at = find(entry, blockId);
  if (!at) return false;
  const { row, col, index, block } = at;
  const rowIndex = entry.rows.indexOf(row);
  if (dir === 'up' || dir === 'down') {
    const step = dir === 'up' ? -1 : 1;
    if (col.blocks[index + step]) {
      col.blocks.splice(index, 1); col.blocks.splice(index + step, 0, block);
      return true;
    }
    if (row.cols.length === 1 && col.blocks.length === 1) {
      const other = entry.rows[rowIndex + step];
      if (!other) return false;
      entry.rows.splice(rowIndex, 1); entry.rows.splice(rowIndex + step, 0, row);
      return true;
    }
    // Leaves a shared row and gets a row of its own.
    const before = dir === 'up' ? row.id : entry.rows[rowIndex + 1]?.id ?? null;
    place(entry, block, { kind: 'row', before, x: col.x, w: col.w });
    return true;
  }
  const step = dir === 'left' ? -1 : 1;
  const edge = dir === 'left' ? col.x - 1 : col.x + col.w;
  if (edge < 1 || edge > COLS) return false;
  const neighbour = row.cols.find(c => c !== col && edge >= c.x && edge < c.x + c.w);
  if (!neighbour) { col.x += step; return true; }
  // Swap places, keeping both widths and the space they covered.
  const [a, b] = dir === 'left' ? [neighbour, col] : [col, neighbour];
  const start = a.x, gap = b.x - (a.x + a.w);
  b.x = start; a.x = start + b.w + gap;
  sortCols(row);
  return true;
}

export function duplicate(entry, blockId) {
  const { col, index, block } = find(entry, blockId);
  const copy = { ...structuredClone(block), id: uid() };
  col.blocks.splice(index + 1, 0, copy);
  return copy;
}

export function remove(entry, blockId) {
  const at = find(entry, blockId);
  if (at) at.col.blocks.splice(at.index, 1);
  return tidy(entry);
}

// ---------- addresses ----------
const RESERVED = new Set(['posts', 'images', 'assets', 'index', 'home', '404']);

export function slugify(text) {
  const s = text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)$/.test(s) ? s + '-page' : s;
}

/** Unique address for each entry. Already-published entries get first claim on theirs. */
export function slugMap(entries) {
  const map = new Map(), used = new Set(RESERVED);
  const order = [...entries].filter(e => e.kind !== 'home')
    .sort((a, b) => (b.published - a.published) || a.created.localeCompare(b.created));
  for (const e of order) {
    const base = slugify(e.slug || e.title) || 'untitled';
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug); map.set(e.id, slug);
  }
  map.set('home', '');
  return map;
}

export const byNewest = (a, b) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created);

/** Every image record an entry shows. */
export function imagesIn(entry) {
  const list = entry.cover ? [entry.cover] : [];
  for (const b of allBlocks(entry)) {
    if (b.type === 'photo' && b.image) list.push(b.image);
    if (b.type === 'gallery') list.push(...b.photos.map(p => p.image));
  }
  return list;
}
