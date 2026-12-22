import test from 'node:test';
import assert from 'node:assert/strict';
import { notePlacement } from '../shared/notePlacement.js';

const card = { width: 354, height: 226 };
const selection = { left: 49, right: 750, top: 198, bottom: 378 };

test('a multiline selection stays clear when the editor expands beside it', () => {
  const viewport = { width: 1502, height: 800 };
  for (const height of [226, 320, 480]) {
    const p = notePlacement(viewport, { ...card, height }, selection);
    assert.ok(p.x >= selection.right + 16);
    assert.ok(p.y >= 10 && p.y + p.height <= viewport.height - 10);
  }
});
test('uses the left margin when the highlight reaches the right edge', () => {
  const p = notePlacement({ width: 900, height: 550 }, card, {
    ...selection,
    left: 462,
    right: 899,
  });
  assert.ok(p.x + p.width <= 462 - 16);
});
test('wide highlights leave room below or above for the editor', () => {
  const below = notePlacement({ width: 800, height: 700 }, card, selection);
  assert.ok(below.y >= selection.bottom + 16);
  const above = notePlacement({ width: 800, height: 700 }, card, {
    ...selection,
    top: 400,
    bottom: 640,
  });
  assert.ok(above.y + above.height <= 400 - 16);
});
test('expanded controls stay scrollable when height is limited', () => {
  const p = notePlacement({ width: 800, height: 560 }, { ...card, height: 440 }, selection);
  assert.ok(p.height >= 140 && p.height < 440);
  assert.ok(p.y + p.height <= selection.top - 16 || p.y >= selection.bottom + 16);
});
test('a screen-filling passage falls back to a readable quote within the viewport', () => {
  const p = notePlacement({ width: 320, height: 380 }, card, {
    left: 10,
    right: 310,
    top: 5,
    bottom: 370,
  });
  assert.ok(p.overflow);
  assert.ok(p.x >= 10 && p.x + p.width <= 310 && p.y >= 10 && p.y + p.height <= 370);
});
