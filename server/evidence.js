import { topicTerms } from './searchQuery.js';

function words(value) {
  return new Set([
    ...topicTerms(value).filter((word) => word !== 'page'),
    ...(value.match(/\b\d+(?:\.\d+)?\b/g) || []),
  ]);
}

function bestQuote(text, claim) {
  const getMatch = () => {
    if (match) {
      return best.toLowerCase().indexOf(match);
    }
    return 0;
  };

  const query = words(claim);
  const lines = String(text)
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 12);
  const best = lines.reduce(
    (chosen, line) => {
      const score = [...words(line)].filter((word) => query.has(word)).length;
      if (score > chosen.score) {
        return { line, score };
      } else {
        return chosen;
      }
    },
    { line: '', score: 0 },
  ).line;
  if (best.length <= 300) {
    return best;
  }
  const match = [...query].find((word) => best.toLowerCase().includes(word));
  const start = Math.max(0, getMatch() - 70);
  return best.slice(start, start + 300).trim();
}

export function answerEvidence(answer, pages) {
  const found = [];
  const citation = /\[(Paper|P\d+) p\. (\d+)\]/g;
  let match;
  while ((match = citation.exec(answer))) {
    const label = match[1],
      page = Number(match[2]);
    const source = pages.find((item) => (item.label || 'Paper') === label && item.page === page);
    if (!source) {
      continue;
    }
    // Keep the same claim for adjacent citations and ignore citation page numbers.
    const claim = answer
      .slice(0, match.index)
      .replace(/\[(?:Paper|P\d+) p\. \d+\]/g, '')
      .trim()
      .replace(/[.!?]+$/, '')
      .split(/[.!?]\s+|\n/)
      .at(-1);
    const quote = bestQuote(source.text, claim);
    if (!quote) continue;
    found.push({
      label,
      page,
      docId: source.docId || '',
      title: source.title || '',
      quote,
    });
  }
  return found;
}
