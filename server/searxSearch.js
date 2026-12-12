import { requestSignal } from './completionResponse.js';

export async function searchSearx(baseUrl, query, { fetchImpl = fetch, signal } = {}) {
  const endpoint = URL.parse(baseUrl);
  if (
    !endpoint ||
    !['https:', 'http:'].includes(endpoint.protocol) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  ) {
    throw new Error('Configure a valid SearXNG base URL.');
  }
  endpoint.pathname = endpoint.pathname.replace(/\/$/, '') + '/search';
  endpoint.searchParams.set('q', query);
  endpoint.searchParams.set('format', 'json');
  const response = await fetchImpl(endpoint, {
    headers: { Accept: 'application/json' },
    signal: requestSignal(signal, 9000),
  });
  if (!response.ok) throw new Error(`SearXNG search failed (${response.status}).`);
  const { results } = await response.json();
  if (!Array.isArray(results)) throw new Error('SearXNG returned an invalid result.');

  const sources = new Map();
  for (const result of results) {
    const url = URL.parse(result?.url);
    const excerpt = typeof result?.content === 'string' ? result.content.trim() : '';
    if (
      !url ||
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      !excerpt
    )
      continue;
    url.hash = '';
    if (sources.has(url.href)) continue;
    sources.set(url.href, {
      title: String(result.title || url.hostname)
        .trim()
        .slice(0, 220),
      url: url.href,
      excerpt: excerpt.slice(0, 1200),
      kind: 'Web',
    });
    if (sources.size >= 5) break;
  }
  return [...sources.values()];
}
