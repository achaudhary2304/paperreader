import test from 'node:test';
import assert from 'node:assert/strict';
import { createResearchAgents } from './researchAgents.js';

function agents(browserInfer, directSearch) {
  return createResearchAgents({
    infer: async () => {
      throw new Error('The final-answer provider must not handle browser tools');
    },
    browserInfer,
    directSearch,
    freeOnly: () => true,
    compatibleConfigured: () => true,
    clean: (value, max) => String(value).slice(0, max),
  });
}

test('broad browser search still runs when OpenRouter or a custom endpoint writes the answer', async () => {
  const calls = [];
  const service = agents(async (key, messages, options) => {
    calls.push({ key, messages, options });
    return 'An external explanation: https://example.org/research';
  });
  const result = await service.browserResearch('groq-test-key', 'Explain a related method');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.extra.tools[0].type, 'browser_search');
  assert.equal(result.sources[0].url, 'https://example.org/research');
});

test('missing search credentials and search failures are explicit rather than pretending to browse', async () => {
  let calls = 0;
  const service = agents(async () => {
    calls++;
    throw new Error('Tool unavailable');
  });
  const unavailable = await service.browserResearch('', 'Question');
  assert.equal(calls, 0);
  assert.match(unavailable.report, /no SearXNG URL, Exa key, or Groq key/);
  const failed = await service.browserResearch('test-key', 'Question');
  assert.equal(calls, 1);
  assert.deepEqual(failed.sources, []);
  assert.match(failed.report, /web search failed/);
});

test('direct Exa supplies sources without a Groq key or a browser model call', async () => {
  const result = {
    title: 'Transaction Arbitration',
    url: 'https://example.com/axi',
    excerpt: 'Static priority and round-robin.',
  };
  const service = agents(
    async () => assert.fail('Groq should not run when direct Exa returns evidence'),
    async (query) => {
      assert.equal(query, 'What types of arbiters are used in electronics?');
      return [result];
    },
  );
  const response = await service.browserResearch(
    '',
    'What types of arbiters are used in electronics?',
  );
  assert.deepEqual(response.sources, [result]);
});

test('empty and failed direct lookups use the existing Groq route once', async () => {
  for (const directSearch of [
    async () => [],
    async () => {
      throw new Error('Unavailable');
    },
  ]) {
    let calls = 0;
    const service = agents(async (_key, messages) => {
      calls++;
      assert.equal(messages.at(-1).content, 'What is a round-robin arbiter?');
      return 'Reference: https://example.org/arbiter';
    }, directSearch);
    const response = await service.browserResearch('test-key', 'What is a round-robin arbiter?');
    assert.equal(calls, 1);
    assert.equal(response.sources[0].url, 'https://example.org/arbiter');
  }
});

test('direct search cancellation does not start the Groq fallback', async () => {
  const controller = new AbortController();
  const service = agents(
    async () => assert.fail('Cancelled requests should not call Groq'),
    async () => {
      controller.abort();
      controller.signal.throwIfAborted();
    },
  );
  await assert.rejects(
    service.browserResearch('test-key', 'Question', undefined, controller.signal),
    { name: 'AbortError' },
  );
});
