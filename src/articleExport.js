// Only the current saved article and its annotations belong in the handoff.
export function articleForAI(article, annotations, format = 'txt') {
  const source = { title: article.title, url: article.sourceUrl || null };
  const notes = annotations.map(({ page, text, note, tags, color, kind, anchor, createdAt }) => ({
    section: page,
    quote: text,
    note: note || '',
    tags: tags || [],
    color,
    kind,
    createdAt,
    ...(format === 'json' &&
      anchor && {
        anchor: { prefix: anchor.prefix, suffix: anchor.suffix },
      }),
  }));
  if (format === 'json') {
    return JSON.stringify(
      {
        format: 'paperreader-annotated-article',
        version: 1,
        source,
        sections: article.sections.map(({ page, text, html }) => ({ section: page, text, html })),
        annotations: notes,
      },
      null,
      2,
    );
  }
  return [
    source.title,
    source.url && 'Source: ' + source.url,
    'ARTICLE TEXT',
    ...article.sections.map(({ page, text }) => '[Section ' + page + ']\n' + text),
    'READER ANNOTATIONS (' + notes.length + ')',
    JSON.stringify(notes, null, 2),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function articleExportName(title, format) {
  const name =
    title
      .replace(/[<>:"/\\|?*]/g, '-')
      .trim()
      .slice(0, 65) || 'Article';
  return name + '-annotated.' + format;
}
