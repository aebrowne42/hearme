import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../shared/model.js';

const spans = row => row.cols.map(c => [c.x, c.w]);
const entryWith = (...rows) => ({ ...m.newEntry('post'), rows });
const col = (x, w, n = 1) => m.newCol(x, w, Array.from({ length: n }, () => m.newBlock('text')));
const noOverlap = row => {
  let end = 0;
  for (const c of row.cols) {
    assert.ok(c.x > end, 'columns overlap'); assert.ok(c.w >= 1);
    end = c.x + c.w - 1; assert.ok(end <= 12, 'past the grid');
  }
};

test('dropping beside a block shares its space', () => {
  const e = entryWith(m.newRow([col(1, 12)]));
  m.place(e, m.newBlock('photo'), { kind: 'beside', colId: e.rows[0].cols[0].id, side: 'right' });
  assert.deepEqual(spans(e.rows[0]), [[1, 6], [7, 6]]);
  assert.equal(e.rows[0].cols[1].blocks[0].type, 'photo');
});

test('a lone block slides sideways without leaving an empty column', () => {
  const e = entryWith(m.newRow([col(1, 6)], { tone: 'ink' }));
  const b = e.rows[0].cols[0].blocks[0];
  m.place(e, b, { kind: 'gap', rowId: e.rows[0].id, x: 5, w: 6 });
  assert.deepEqual(spans(e.rows[0]), [[5, 6]]);
  assert.equal(e.rows[0].tone, 'ink');
});

test('moving a lone block to a new row removes the old row and keeps its background', () => {
  const e = entryWith(m.newRow([col(1, 12)], { tone: 'accent' }), m.newRow([col(1, 12)]));
  const b = e.rows[0].cols[0].blocks[0];
  m.place(e, b, { kind: 'row', before: null, x: 1, w: 12 });
  assert.equal(e.rows.length, 2);
  assert.equal(e.rows[1].tone, 'accent');
  assert.equal(e.rows[1].cols[0].blocks[0].id, b.id);
});

test('stacking reorders inside a column', () => {
  const e = entryWith(m.newRow([col(1, 12, 3)]));
  const c = e.rows[0].cols[0], ids = c.blocks.map(b => b.id);
  m.place(e, c.blocks[2], { kind: 'stack', colId: c.id, before: ids[0] });
  assert.deepEqual(e.rows[0].cols[0].blocks.map(b => b.id), [ids[2], ids[0], ids[1]]);
});

test('resize snaps, pushes the neighbour, and never overlaps', () => {
  for (let line = -3; line < 16; line++) for (const edge of ['left', 'right']) for (const i of [0, 1, 2]) {
    const row = m.newRow([col(1, 4), col(5, 3), col(9, 4)]);
    m.resize(row, row.cols[i].id, edge, line);
    noOverlap(row);
    row.cols.forEach(c => assert.ok(c.w >= m.MIN_W));
  }
});

test('arrow moves keep the grid valid and never lose a block', () => {
  const e = entryWith(m.newRow([col(1, 4), col(6, 3, 2), col(9, 4)]), m.newRow([col(3, 6)]));
  const ids = m.allBlocks(e).map(b => b.id).sort();
  let seed = 7; const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
  for (let k = 0; k < 3000; k++) {
    m.nudge(e, ids[rnd(ids.length)], ['up', 'down', 'left', 'right'][rnd(4)]);
    e.rows.forEach(noOverlap);
    assert.deepEqual(m.allBlocks(e).map(b => b.id).sort(), ids);
  }
});

test('free space and fitting', () => {
  const row = m.newRow([col(1, 3), col(9, 4)]);
  assert.deepEqual(m.freeSpan(row, 5), { start: 4, end: 8, w: 5 });
  assert.equal(m.freeSpan(row, 2), null);
  assert.deepEqual(m.fitInSpan({ start: 4, end: 8, w: 5 }, 8, 3), { x: 6, w: 3 });
});

test('addresses are unique, safe, and published ones do not move', () => {
  const a = { ...m.newEntry('post'), id: 'a', title: 'Hello!', created: '1' };
  const b = { ...m.newEntry('post'), id: 'b', title: 'Hello', created: '2', published: true };
  const c = { ...m.newEntry('page'), id: 'c', title: 'Posts', created: '3' };
  const d = { ...m.newEntry('page'), id: 'd', title: '../../etc', created: '4' };
  const s = m.slugMap([a, b, c, d]);
  assert.equal(s.get('b'), 'hello'); assert.equal(s.get('a'), 'hello-2');
  assert.equal(s.get('c'), 'posts-2'); assert.equal(s.get('d'), 'etc');
  assert.equal(m.slugify('CON'), 'con-page');
});
