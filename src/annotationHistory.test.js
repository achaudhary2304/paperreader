import test from 'node:test';
import assert from 'node:assert/strict';
import {
  annotationChange,
  applyItem,
  applyLinks,
  createAnnotationHistory,
} from './annotationHistory.js';
import { snapOffset } from './smartSelection.js';

test('word selection trims spaces and completes partial words without eating punctuation', () => {
  const text = '   naïve café,  ';
  const snap = (a, b) => text.slice(snapOffset(text, a, true), snapOffset(text, b, false));
  assert.equal(snap(0, 11), 'naïve café');
  assert.equal(snap(5, text.length), 'naïve café,');
  assert.equal(snap(3, 9), 'naïve');
  assert.equal(snapOffset('1.234', 3, false), 3);
  assert.equal(snapOffset('αβγ + x', 1, false), 3);
});

test('history is bounded, isolated per document, and discards redo on a new edit', () => {
  const history = createAnnotationHistory();
  for (let i = 1; i <= 101; i++) history.record('a', i);
  history.record('b', 'other');
  assert.equal(history.step('a', 'undo'), 101);
  assert.equal(history.step('a', 'redo'), 101);
  for (let i = 101; i >= 2; i--) assert.equal(history.step('a', 'undo'), i);
  assert.equal(history.can('a', 'undo'), false);
  history.record('a', 'new');
  assert.equal(history.can('a', 'redo'), false);
  assert.equal(history.step('b', 'undo'), 'other');
  history.clear('b');
  assert.equal(history.can('b', 'redo'), false);
});

test('undo edits and deletes restores annotation and linked note without rolling back other work', () => {
  const item = { id: 'x', docId: 'a', note: 'before' };
  const other = { id: 'y', docId: 'b' };
  const entry = { id: 'e', annotationId: 'x', summary: 'before' };
  const projects = [{ id: 'p', entries: [entry, { id: 'answer' }] }];
  for (const next of [null, { ...item, note: 'after' }]) {
    const change = annotationChange([item, other], projects, 'x', next, { summary: 'after' });
    const items = applyItem([item, other], change, change.after);
    const edited = applyLinks(projects, change, change.after);
    assert.equal(edited[0].entries[0].summary, next?.note);
    const extra = { id: 'later' };
    assert.deepEqual(applyItem([...items, extra], change, change.before), [item, other, extra]);
    assert.deepEqual(applyLinks(edited, change, change.before), projects);
  }
});

test('redo creates exactly one linked entry with the original ID', () => {
  const projects = [{ id: 'p', entries: [] }];
  const item = { id: 'x', docId: 'a', page: 2 };
  const change = annotationChange([], projects, 'x', item, { summary: 'text' }, 'p', 'e');
  const saved = applyLinks(projects, change, change.after);
  const undone = applyLinks(saved, change, change.before);
  assert.deepEqual(undone, projects);
  assert.deepEqual(applyLinks(undone, change, change.after), saved);
  assert.equal(saved[0].entries[0].id, 'e');
});
