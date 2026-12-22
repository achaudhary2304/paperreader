import test from 'node:test';
import assert from 'node:assert/strict';
import {
  annotationActions,
  annotationQuestion,
  storeDraft,
  clearDraft,
  draftsFor,
} from './annotationDrafts.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}
test('drafts recover by document and passage and clear independently', () => {
  const db = memoryStorage();
  const first = {
    docId: 'article',
    page: 1,
    text: 'GPU',
    note: 'first',
    anchor: { prefix: 'one' },
  };
  const second = { ...first, anchor: { prefix: 'two' } };
  storeDraft(first, 'a', db);
  storeDraft(second, 'b', db);
  storeDraft({ ...first, note: 'updated' }, 'a', db);
  assert.deepEqual(
    draftsFor('article', db).map(({ item, projectId }) => [item.note, projectId]),
    [
      ['updated', 'a'],
      ['first', 'b'],
    ],
  );
  assert.deepEqual(draftsFor('other', db), []);
  clearDraft(second, db);
  assert.equal(draftsFor('article', db).length, 1);
  clearDraft(first, db);
  assert.deepEqual(draftsFor('article', db), []);
});
test('edits to the same saved annotation preserve the latest draft', () => {
  const db = memoryStorage();
  const mark = { docId: 'pdf', id: 'mark', text: 'passage' };
  storeDraft({ ...mark, note: 'v1' }, '', db);
  storeDraft({ ...mark, note: 'v2' }, '', db);
  assert.equal(draftsFor('pdf', db).length, 1);
  assert.equal(draftsFor('pdf', db)[0].item.note, 'v2');
  clearDraft(mark, db);
  assert.deepEqual(draftsFor('pdf', db), []);
});
test('AI actions include the note and handle bare highlights', () => {
  for (const [id] of annotationActions)
    assert(annotationQuestion(id, 'My exact words').includes('My exact words'));
  assert.match(annotationQuestion('check', ''), /Quiz me/);
  assert.equal(annotationQuestion('follow', ''), '');
});
