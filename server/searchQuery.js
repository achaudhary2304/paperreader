// Remove conversational scaffolding while retaining scientific terms and names.
const GENERIC_WORDS = new Set(
  `a an the and or but of for to in on at by from with without into as is are was were be been being do does did can could would should will may might must i me my we us our you your they them their it its this that these those what which why how when where who whom about give tell explain explanation paper papers passage passages text texts selected selection topic topics know understand need beyond here there more please walk through reasoning equation equations concepts concept related help helps mean means meaning`.split(
    /\s+/,
  ),
);
const INTENT_WORDS = new Set([
  'limitations',
  'advantages',
  'disadvantages',
  'applications',
  'alternatives',
  'compare',
  'comparison',
  'example',
  'examples',
  'types',
  'kinds',
  'different',
  'diff',
  'difference',
  'differences',
  'differ',
  'differs',
  'between',
  'among',
  'vs',
  'versus',
  'both',
  'two',
  'three',
  'each',
  'one',
  'ones',
  'same',
  'exactly',
  'exact',
  'main',
  'other',
  'all',
]);

export function searchTerms(value) {
  const words =
    String(value || '')
      .toLowerCase()
      .match(/[\p{L}][\p{L}\p{N}-]*/gu) || [];
  return [...new Set(words.filter((word) => word.length > 1 && !GENERIC_WORDS.has(word)))];
}

// A comparison needs a subject. Never send assistant prose to a search provider.
export function topicTerms(value) {
  return searchTerms(value).filter((term) => !INTENT_WORDS.has(term));
}

function followUpContext(selection, history) {
  if (topicTerms(selection).length) return selection;
  return (
    history.findLast((message) => message.role === 'user' && topicTerms(message.content).length)
      ?.content || ''
  );
}

export function fallbackSearchPlan(question, selection = '', history = []) {
  const previous = history
    .filter((message) => message.role === 'user')
    .slice(-2)
    .map((message) => message.content);
  const questionTerms = searchTerms(question);
  const selectionTerms = searchTerms(selection);
  let externalTerms = questionTerms;
  const pointsToSelection = /\b(this|that|it|its|these|those)\b/i.test(question);
  if (!topicTerms(question).length) {
    const context = followUpContext(selection, history);
    externalTerms = context ? [...searchTerms(context).slice(0, 10), ...questionTerms] : [];
  } else if (selectionTerms.length && pointsToSelection) {
    externalTerms = [...selectionTerms.slice(0, 10), ...questionTerms];
  }
  return {
    paperQueries: [question, selection, ...previous].filter(Boolean),
    externalQuery: [...new Set(externalTerms)].slice(0, 12).join(' ').slice(0, 180),
  };
}

// Keep standalone questions intact. Add only enough context to resolve a reference.
export function webSearchQuery(question, selection = '', history = []) {
  const query = String(question || '')
    .trim()
    .slice(0, 1000);
  const context = followUpContext(selection, history).trim().slice(0, 220);
  if (!searchTerms(query).length) return context;
  if (!topicTerms(query).length && !context) return '';
  const refersBack = /\b(this|that|it|its|these|those|other|previous)\b/i.test(query);
  if (!context || (!refersBack && topicTerms(query).length)) return query;
  return `${query}\nTopic in the reading conversation: ${context}`;
}
