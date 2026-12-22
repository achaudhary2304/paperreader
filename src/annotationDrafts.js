// The desktop note panel and the reader share the same local app origin.
const storageKey = (docId) => 'paperlens:annotationDrafts:' + docId;
export function draftKey(item) {
  if (item.id) return 'edit:' + item.id;
  const location =
    item.anchor ||
    (item.kind === 'Region' ? item.rects : [item.anchorSpanIndex, item.anchorCharOffset]);
  return JSON.stringify([item.page, item.text, location]);
}
export function draftsFor(docId, storage = localStorage) {
  try {
    const drafts = JSON.parse(storage.getItem(storageKey(docId)) || '[]');
    return Array.isArray(drafts) ? drafts.filter((d) => d?.item?.docId === docId) : [];
  } catch {
    return [];
  }
}
export function storeDraft(item, projectId, storage = localStorage) {
  const rest = draftsFor(item.docId, storage).filter((d) => draftKey(d.item) !== draftKey(item));
  storage.setItem(storageKey(item.docId), JSON.stringify([{ item, projectId }, ...rest]));
}
export function clearDraft(item, storage = localStorage) {
  const rest = draftsFor(item.docId, storage).filter((d) => draftKey(d.item) !== draftKey(item));
  if (rest.length) storage.setItem(storageKey(item.docId), JSON.stringify(rest));
  else storage.removeItem(storageKey(item.docId));
}
export function clearDocumentDrafts(docId) {
  localStorage.removeItem(storageKey(docId));
}
export function highlightColor() {
  const saved = localStorage.getItem('paperlens:highlightColor');
  return ['yellow', 'green', 'blue'].includes(saved) ? saved : 'yellow';
}
export const annotationActions = [
  [
    'explain',
    'Explain my annotation',
    'Explain my note in the context of the selected passage. Clarify the technical terms.',
  ],
  [
    'check',
    'Check my understanding',
    'Compare my note with the selected passage. Identify what I got right, correct any misconceptions, and explain any gaps.',
  ],
  [
    'expand',
    'Expand my note',
    'Expand my note into a clearer study note using the selected passage. Preserve my meaning and flag any corrections.',
  ],
  ['follow', 'Ask a follow-up', ''],
];
export function annotationQuestion(action, note) {
  const prompt = annotationActions.find(([id]) => id === action)?.[2] || '';
  if (!note?.trim())
    return {
      explain: 'Explain this highlighted passage.',
      check: 'Quiz me on this passage. Ask one question at a time and check my understanding.',
      expand: 'Turn this highlighted passage into a clear study note with an example.',
      follow: '',
    }[action];
  return 'My note:\n' + note.trim() + '\n\n' + prompt;
}
