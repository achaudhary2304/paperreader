import test from 'node:test';
import assert from 'node:assert/strict';
import { articleForAI, articleExportName } from './articleExport.js';

const article = {
  title: 'CUDA C++',
  sourceUrl: 'https://example.org/hello',
  sections: [
    {
      page: 1,
      text: 'First section\nhello<<<2, 4>>>();',
      html: '<pre>hello&lt;&lt;&lt;2, 4&gt;&gt;&gt;();</pre>',
    },
    {
      page: 2,
      text: '__global__ declares a kernel.',
      html: '<code>__global__</code> declares a kernel.',
    },
  ],
  privateData: 'do not share',
};
const annotations = [
  {
    docId: 'private-id',
    page: 2,
    text: '__global__',
    note: 'GPU only?\nCheck "void".',
    color: 'green',
    tags: ['CUDA'],
    anchor: { prefix: 'a', suffix: 'b' },
    other: 'private',
  },
  { page: 3, text: 'Only on the live page', note: '', color: 'yellow', tags: [] },
];
test('chat text includes all sections, exact quotes and unlinked notes, even for unmatched passages', () => {
  const text = articleForAI(article, annotations);
  for (const section of article.sections) assert(text.includes(section.text));
  assert(text.includes(article.sourceUrl));
  const notes = JSON.parse(text.split('READER ANNOTATIONS (2)\n\n')[1]);
  assert.equal(notes[0].note, annotations[0].note);
  assert.equal(notes[1].quote, annotations[1].text);
  assert.equal(notes[0].section, 2);
  assert(!text.includes('private'));
  assert(!text.includes('<pre>'));
});
test('JSON preserves saved markup, tags and anchors without unrelated fields', () => {
  const raw = articleForAI(article, annotations, 'json');
  const data = JSON.parse(raw);
  assert.deepEqual(data.annotations[0].anchor, annotations[0].anchor);
  assert.deepEqual(data.annotations[0].tags, ['CUDA']);
  assert.equal(data.sections[0].html, article.sections[0].html);
  assert(!raw.includes('private'));
});
test('unannotated and local articles still export cleanly', () => {
  const text = articleForAI({ ...article, sourceUrl: '' }, []);
  assert(text.includes('READER ANNOTATIONS (0)'));
  assert(!text.includes('Source:'));
  assert.equal(articleExportName('CUDA/C++', 'txt'), 'CUDA-C++-annotated.txt');
});
