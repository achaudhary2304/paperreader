import test from 'node:test';
import assert from 'node:assert/strict';
import { createResearchGraph } from './researchGraph.js';

function harness({ concept = false, math = false, web = [], sources = [], report = '' } = {}) {
  const visited = [];
  const graph = createResearchGraph({
    route: () => ({ context: true, concept, math, literature: true, mode: 'explain' }),
    planSearch: async () => {
      visited.push('planner');
      return { paperQueries: ['ELBO'] };
    },
    conceptResearch: async () => {
      visited.push('concept');
      return [
        {
          title: 'Variational inference',
          url: 'https://example.org/concept',
          excerpt: 'Concept source',
        },
      ];
    },
    literatureResearch: async () => {
      visited.push('literature');
      return [
        { title: 'Original paper', url: 'https://example.org/paper', excerpt: 'Paper abstract' },
      ];
    },
    browserResearch: async (_key, query) => {
      web.push(query);
      return { report, sources };
    },
    infer: async (_key, messages, options) => {
      visited.push(options.maxTokens === 700 ? 'math' : 'teaching');
      options.onResult?.({ provider: 'Groq', model: 'test-model' });
      if (options.maxTokens === 1600) assert.equal(messages.at(-1).content[0].type, 'text');
      return options.maxTokens === 700
        ? 'Math checked.'
        : 'The ELBO is a lower bound. [Paper p. 1]';
    },
    validateAnswer: (answer) => {
      visited.push('validate');
      return answer;
    },
    callTool: async (server, tool, args) => {
      visited.push(`${server}:${tool}`);
      if (server === 'paper') return [{ page: args.pages[0].page, text: args.pages[0].text }];
      return { result: '5 * x' };
    },
    systemPrompt: 'Explain the paper carefully.',
  });
  return { graph, visited };
}

const input = {
  key: 'dummy',
  question: 'Explain ELBO',
  selection: '',
  title: 'Test',
  mode: 'explain',
  page: 1,
  answerModel: 'openrouter/free',
  allPages: [{ page: 1, text: 'ELBO is a lower bound.' }],
  history: [],
  images: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,YQ==' } }],
};

test('supervisor routes concept and math agents before teaching and citation validation', async () => {
  const { graph, visited } = harness({ concept: true, math: true });
  const result = await graph.invoke({
    input: { ...input, question: 'Simplify `2*x+3*x` and explain ELBO' },
  });
  assert.deepEqual(
    visited.filter((item) =>
      [
        'paper:search_paper',
        'concept',
        'math:inspect_expression',
        'math',
        'literature',
        'teaching',
        'validate',
      ].includes(item),
    ),
    [
      'literature',
      'paper:search_paper',
      'concept',
      'math:inspect_expression',
      'math',
      'teaching',
      'validate',
    ],
  );
  assert.equal(result.answer, 'The ELBO is a lower bound. [Paper p. 1]');
  assert.equal(result.inferenceResult.provider, 'Groq');
  assert.ok(result.timings['Supervisor + query planning'] >= 0);
  assert.ok(result.timings['Paper retrieval (BM25 + MCP)'] >= 0);
  assert.ok(result.timings['Teaching + final answer'] >= 0);
  assert.ok(result.timings['Citation validation'] >= 0);
  assert.deepEqual(
    result.sources.map((source) => source.title),
    ['Original paper', 'Variational inference'],
  );
});

test('supervisor skips unneeded concept and math agents', async () => {
  const { graph, visited } = harness();
  await graph.invoke({ input });
  assert.equal(visited.includes('concept'), false);
  assert.equal(visited.includes('math'), false);
  assert.equal(visited.includes('teaching'), true);
});

test('project questions retrieve evidence from every paper with distinct labels', async () => {
  const { graph, visited } = harness();
  const papers = [
    {
      label: 'P1',
      docId: 'one',
      title: 'First paper',
      pages: [{ page: 2, text: 'First result.' }],
    },
    {
      label: 'P2',
      docId: 'two',
      title: 'Second paper',
      pages: [{ page: 4, text: 'Second result.' }],
    },
  ];
  const result = await graph.invoke({
    input: {
      ...input,
      docId: 'one',
      page: 2,
      papers,
      allPages: papers.flatMap((paper) =>
        paper.pages.map((page) => ({ ...page, docId: paper.docId })),
      ),
    },
  });
  assert.equal(visited.filter((item) => item === 'paper:search_paper').length, 2);
  assert.deepEqual(
    result.pages.map((page) => [page.label, page.docId, page.page]),
    [
      ['P1', 'one', 2],
      ['P2', 'two', 4],
    ],
  );
});

test('quick math questions use paper retrieval and one answer call, without external research', async () => {
  const { graph, visited } = harness({ concept: true, math: true });
  const result = await graph.invoke({
    input: { ...input, quick: true, mode: 'math', question: 'Derive the ELBO equation' },
  });
  assert.deepEqual(visited, ['paper:search_paper', 'teaching', 'validate']);
  assert.deepEqual(result.sources, []);
  assert.equal(result.plan.math, false);
});

test('a project question retrieves and labels evidence separately for both documents', async () => {
  const { graph } = harness();
  const papers = [
    {
      docId: 'one',
      title: 'First',
      label: 'P1',
      pages: [{ page: 1, text: 'ELBO for the first model.' }],
    },
    {
      docId: 'two',
      title: 'Second',
      label: 'P2',
      pages: [{ page: 2, text: 'ELBO for the second model.' }],
    },
  ];
  const result = await graph.invoke({
    input: {
      ...input,
      quick: true,
      docId: 'one',
      papers,
      allPages: papers.flatMap((p) => p.pages),
    },
  });
  assert.deepEqual(
    result.pages.map((p) => [p.docId, p.label, p.page]),
    [
      ['one', 'P1', 1],
      ['two', 'P2', 2],
    ],
  );
});

test('Search mode passes the original question to web retrieval and skips model query planning', async () => {
  const web = [];
  const { graph, visited } = harness({ web });
  const question = 'What are the different types of arbiter in electronics?';
  await graph.invoke({ input: { ...input, question, selection: 'Arbiter PUF', mode: 'search' } });
  assert.deepEqual(web, [question]);
  assert.equal(visited.includes('planner'), false);
  assert.equal(visited.includes('paper:search_paper'), true);
});

test('a comparison without a topic skips external providers and still answers locally', async () => {
  const web = [];
  const { graph, visited } = harness({ concept: true, web });
  const result = await graph.invoke({
    input: { ...input, question: 'What is the difference between them?' },
  });
  assert.deepEqual(web, []);
  assert.deepEqual(result.sources, []);
  assert(!visited.includes('literature') && !visited.includes('concept'));
  assert(visited.includes('teaching'));
});

test('a contextual comparison drops off-topic dictionary and academic results', async () => {
  const cuda = {
    title: 'CUDA reference',
    excerpt: 'cudaDeviceSynchronize',
    url: 'https://example.org/cuda',
  };
  const { graph } = harness({
    sources: [
      cuda,
      {
        title: 'Difference between',
        excerpt: 'English dictionary',
        url: 'https://example.org/dictionary',
      },
    ],
  });
  const result = await graph.invoke({
    input: {
      ...input,
      question: 'How are they different?',
      selection: 'cudaDeviceSynchronize and cudaStreamSynchronize',
    },
  });
  assert.deepEqual(result.sources, [cuda]);
});

test('browser research can ground a hostname-only link in its report', async () => {
  const source = {
    title: 'docs.nvidia.com',
    url: 'https://docs.nvidia.com/cuda',
    excerpt: 'Web result',
  };
  const { graph } = harness({
    sources: [source],
    report: 'See cudaDeviceSynchronize at https://docs.nvidia.com/cuda',
  });
  const result = await graph.invoke({
    input: { ...input, question: 'What is the difference?', selection: 'cudaDeviceSynchronize' },
  });
  assert.deepEqual(result.sources, [source]);
});
