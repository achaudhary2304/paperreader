import { requestSignal } from './completionResponse.js';

// Exa ranks the pages and returns the evidence and URLs in separate fields.
export async function searchExa(key, query, { fetchImpl = fetch, signal } = {}) {
  const response = await fetchImpl('https://api.exa.ai/search', {
    method: 'POST',
    headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query,
      type: 'auto',
      numResults: 5,
      contents: { highlights: true },
    }),
    signal: requestSignal(signal, 9000),
  });
  if (!response.ok) {
    throw new Error(`Exa search failed (${response.status}).`);
  }
  const { results } = await response.json();
  if (!Array.isArray(results)) {
    throw new Error('Exa search returned an invalid result.');
  }

  const sources = new Map();
  for (const result of results) {
    const url = URL.parse(result?.url);
    if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      continue;
    }
    url.hash = '';
    if (sources.has(url.href)) {
      continue;
    }
    const highlights = Array.isArray(result.highlights) ? result.highlights : [];
    const excerpt = highlights
      .filter((text) => typeof text === 'string')
      .join('\n')
      .trim();
    if (!excerpt) {
      continue;
    }
    sources.set(url.href, {
      title: String(result.title || url.hostname)
        .trim()
        .slice(0, 220),
      url: url.href,
      excerpt: excerpt.slice(0, 1200),
      kind: 'Web',
    });
    if (sources.size >= 5) {
      break;
    }
  }
  return [...sources.values()];
}
