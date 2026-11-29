export function validateArticle(value) {
  if (
    value?.version !== 1 ||
    typeof value.title !== 'string' ||
    !Array.isArray(value.sections) ||
    !value.sections.length ||
    value.sections.length > 1000
  ) {
    throw new Error('Invalid saved article.');
  }
  let url;
  if (value.localFile && !value.sourceUrl) {
    url = null;
  } else {
    url = new URL(value.sourceUrl);
  }
  if (url && (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)) {
    throw new Error('Invalid article source URL.');
  }
  let size = 0;
  for (const [index, section] of value.sections.entries()) {
    if (
      section.page !== index + 1 ||
      typeof section.html !== 'string' ||
      typeof section.text !== 'string'
    ) {
      throw new Error('Invalid article section.');
    }
    size += section.html.length + section.text.length;
  }
  if (size > 20_000_000) {
    throw new Error('This saved article is too large.');
  }
  return value;
}
export const articleBlob = (value) =>
  new Blob([JSON.stringify(validateArticle(value))], { type: 'application/json' });
export const readArticle = async (blob) => validateArticle(JSON.parse(await blob.text()));

export function filterLibrary(
  docs,
  projects,
  { projectId = '', query = '', kind = 'all', status = 'all', sort = 'recent' } = {},
) {
  const project = projects.find((item) => item.id === projectId);
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return docs
    .filter((doc) => {
      const getDocKindArticle = () => {
        if (doc.kind === 'article') {
          return 'article';
        }
        return 'paper';
      };
      return (
        (!project || project.paperIds?.includes(doc.id)) &&
        (kind === 'all' || getDocKindArticle() === kind) &&
        (status === 'all' || (doc.status || 'unread') === status) &&
        terms.every((term) =>
          [doc.name, doc.subtitle, doc.sourceUrl].some((value) =>
            String(value || '')
              .toLowerCase()
              .includes(term),
          ),
        )
      );
    })
    .sort((a, b) => {
      if (sort === 'title') {
        return a.name.localeCompare(b.name);
      } else if (sort === 'source') {
        return (a.subtitle || '').localeCompare(b.subtitle || '');
      } else {
        return (b.addedAt || 0) - (a.addedAt || 0);
      }
    });
}
