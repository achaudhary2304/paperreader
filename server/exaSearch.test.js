import test from 'node:test';
import assert from 'node:assert/strict';
import { searchExa } from './exaSearch.js';

test('Exa receives natural language and retains valid ranked source highlights', async () => {
  const question = 'What are the different types of arbiter in electronics?';
  const url = 'https://docs.amd.com/r/en-US/pg059-axi-interconnect/Transaction-Arbitration';
  const sources = await searchExa('test-key', question, {
    fetchImpl: async (endpoint, options) => {
      assert.equal(endpoint, 'https://api.exa.ai/search');
      assert.equal(options.headers['x-api-key'], 'test-key');
      const body = JSON.parse(options.body);
      assert.equal(body.query, question);
      assert.equal(body.contents.highlights, true);
      return Response.json({
        results: [
          {
            title: 'Transaction Arbitration',
            url,
            highlights: [
              'The interconnect applies static priorities and uses round-robin in one case.',
            ],
          },
          { title: 'Duplicate', url: url + '#examples', highlights: ['Duplicate evidence'] },
          { title: 'Unsupported link', url: 'file:///a', highlights: ['Not a web source'] },
          { title: 'Source without evidence', url: 'https://example.org/' },
          {
            title: 'Arbitration design',
            url: 'https://example.org/design',
            highlights: ['Valid second result'],
          },
        ],
      });
    },
  });
  assert.deepEqual(
    sources.map((source) => source.title),
    ['Transaction Arbitration', 'Arbitration design'],
  );
  assert.equal(sources[0].url, url);
  assert.match(sources[0].excerpt, /round-robin/);
});

test('Exa rate limits and invalid responses remain distinguishable from empty results', async () => {
  await assert.rejects(
    searchExa('test-key', 'Arbitration', {
      fetchImpl: async () => new Response('', { status: 429 }),
    }),
    /429/,
  );
  await assert.rejects(
    searchExa('test-key', 'Arbitration', { fetchImpl: async () => Response.json({}) }),
    /invalid result/,
  );
  assert.deepEqual(
    await searchExa('test-key', 'Arbitration', {
      fetchImpl: async () => Response.json({ results: [] }),
    }),
    [],
  );
});
