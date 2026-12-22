import test from 'node:test';
import assert from 'node:assert/strict';
import { pageWindow, renderScale } from './pageWindow.js';
import { pageAt } from './readingPosition.js';

test('page lookup measures logarithmically many blocks and respects page boundaries', () => {
  let reads = 0;
  const pages = Array.from({ length: 5000 }, (_, index) => ({
    index,
    getBoundingClientRect() {
      reads++;
      return { bottom: (index + 1) * 100 };
    },
  }));
  assert.equal(pageAt({ getElementsByClassName: () => pages }, 467100).index, 4671);
  assert.ok(reads < 15);
});
test('PDF window leads the scroll direction and holds recently used pages', () => {
  const cost = () => 1024 * 1024;
  const next = pageWindow(6, 7, 40, 1, [5, 4, 3, 2, 1], cost);
  assert.deepEqual([...next], [6, 7, 8, 5, 9, 4, 3, 2]);
  assert.deepEqual([...pageWindow(5, 6, 40, -1, next, cost)].slice(0, 5), [5, 6, 4, 7, 3]);
});
test('PDF budget limits prefetch, never drops a visible page, and caps huge canvases', () => {
  const cost = () => 45 * 1024 * 1024;
  assert.deepEqual([...pageWindow(1, 1, 9, 1, [], cost)], [1, 2]);
  assert.deepEqual([...pageWindow(2, 5, 5, -1, [], cost)], [2, 3, 4, 5]);
  const scale = renderScale(4000, 1.5, 2);
  assert.ok(4000 * 6000 * scale * scale <= 10 * 1024 * 1024 + 1);
  assert.equal(renderScale(700, 1.5, 2), 2);
});
