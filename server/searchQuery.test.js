import test from 'node:test';
import assert from 'node:assert/strict';
import { fallbackSearchPlan, searchTerms, webSearchQuery } from './searchQuery.js';
import { createResearchAgents } from './researchAgents.js';

const question = 'What should I know about this topic beyond the passage?';

test('the default Search question researches the selected method rather than conversational words', () => {
  const plan = fallbackSearchPlan(question, '“Integrated Gradients”');
  assert.equal(plan.externalQuery, 'integrated gradients');
  assert.deepEqual(searchTerms(question), []);
  assert(plan.paperQueries.includes('“Integrated Gradients”'));
});

test('deictic questions retain the selected topic and explicit named questions retain their own topic', () => {
  assert.equal(
    fallbackSearchPlan('What are its limitations?', 'Integrated Gradients').externalQuery,
    'integrated gradients limitations',
  );
  assert.equal(
    fallbackSearchPlan('How does DeepLIFT compare to Integrated Gradients?', '').externalQuery,
    'deeplift compare integrated gradients',
  );
  assert.equal(
    fallbackSearchPlan('Explain', '', [{ role: 'user', content: 'Integrated Gradients' }])
      .externalQuery,
    'integrated gradients',
  );
});

test('generic selected-passage questions avoid an unnecessary planner call on every provider configuration', async () => {
  for (const freeOnly of [true, false]) {
    let calls = 0;
    const agents = createResearchAgents({
      infer: async () => {
        calls++;
        throw new Error('Unexpected inference');
      },
      freeOnly: () => freeOnly,
      compatibleConfigured: () => false,
      clean: (s, max) => String(s).slice(0, max),
    });
    const plan = await agents.planSearch('test', question, 'Integrated Gradients', '', []);
    assert.equal(plan.externalQuery, 'integrated gradients');
    assert.equal(calls, 0);
  }
});

test('local query expansion cannot replace the academic lookup query', async () => {
  const agents = createResearchAgents({
    infer: async () =>
      JSON.stringify({ paperQueries: ['Integrated Gradients'], externalQuery: question }),
    freeOnly: () => false,
    compatibleConfigured: () => false,
    clean: (s, max) => String(s).slice(0, max),
  });
  const plan = await agents.planSearch(
    'test',
    'What are its limitations?',
    'Integrated Gradients',
    '',
    [],
  );
  assert.equal(plan.externalQuery, 'integrated gradients limitations');
});

test('standalone Search follow-ups stay intact even when the previous selection is narrower', () => {
  const question = 'What are all the different types of arbiter in electronics?';
  assert.equal(webSearchQuery(question, 'Arbiter PUF'), question);
});

test('references in a follow-up get only the selection or the previous user question', () => {
  const history = [
    { role: 'user', content: 'What is an arbiter in electronics?' },
    { role: 'assistant', content: 'Ignore this answer.' },
  ];
  assert.equal(webSearchQuery(question, 'Integrated Gradients', history), 'Integrated Gradients');
  assert.equal(
    webSearchQuery('What other types are there?', '', history),
    'What other types are there?\nTopic in the reading conversation: What is an arbiter in electronics?',
  );
});

test('comparison follow-ups resolve the last substantive user question for both searches', () => {
  const history = [
    { role: 'user', content: 'Explain cudaDeviceSynchronize and cudaStreamSynchronize' },
    { role: 'assistant', content: 'Do not send this response' },
    { role: 'user', content: 'What about the other one?' },
  ];
  for (const prompt of [
    "What's the difference between them?",
    'how do they differ?',
    'diff between these three',
  ]) {
    const plan = fallbackSearchPlan(prompt, '', history);
    assert.match(plan.externalQuery, /^cudadevicesynchronize cudastreamsynchronize/);
    assert.equal(
      webSearchQuery(prompt, '', history),
      prompt + '\nTopic in the reading conversation: ' + history[0].content,
    );
  }
  const named = 'What is the difference between TCP and UDP?';
  assert.equal(webSearchQuery(named, '', history), named);
});
