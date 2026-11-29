// Find a compact, verbatim excerpt on each matching page. Search stays local.
export function findLibraryPassages(pages, query, limit = 3) {
  const phrase = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!phrase) return [];
  const terms = [...new Set(phrase.split(' '))];
  const matches = [];

  for (const { page, text } of pages) {
    const excerpt = text.trim().replace(/\s+/g, ' ');
    const haystack = excerpt.toLowerCase();
    const exact = haystack.indexOf(phrase);
    const offsets = terms.map((term) => haystack.indexOf(term));
    if (exact < 0 && offsets.includes(-1)) continue;

    let start = exact;
    let matchLength = phrase.length;
    if (exact < 0) {
      const longest = terms.reduce((best, term) => {
        if (term.length > best.length) return term;
        return best;
      });
      start = haystack.indexOf(longest);
      matchLength = longest.length;
    }
    const left = Math.max(0, start - 75);
    const right = Math.min(excerpt.length, start + matchLength + 130);
    matches.push({
      page,
      exact: exact >= 0,
      before: excerpt.slice(left, start),
      match: excerpt.slice(start, start + matchLength),
      after: excerpt.slice(start + matchLength, right),
    });
  }
  return matches.sort((a, b) => Number(b.exact) - Number(a.exact)).slice(0, limit);
}
