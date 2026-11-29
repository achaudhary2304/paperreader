import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Globe, Plus, Search, Settings2, X } from 'lucide-react';
import { filterLibrary } from './articleFormat.js';
import { findLibraryPassages } from './librarySearch.js';

const readingStatuses = { unread: 'Unread', reading: 'Reading', finished: 'Finished' };

export default function LibraryView({
  documents,
  projects,
  loadPages,
  onOpen,
  onPassage,
  onAdd,
  onClose,
}) {
  const [projectId, setProjectId] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [sort, setSort] = useState('recent');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState(null);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  const project = projects.find((item) => item.id === projectId);
  const scopedDocs = useMemo(
    () => filterLibrary(documents, projects, { projectId, kind, sort, status }),
    [documents, projects, projectId, kind, sort, status],
  );
  const visibleDocs = filterLibrary(scopedDocs, [], { query, sort });
  const projectByDoc = useMemo(() => {
    const names = new Map();
    for (const item of projects) {
      for (const id of item.paperIds || []) {
        if (!names.has(id)) names.set(id, item.name);
      }
    }
    return names;
  }, [projects]);

  function resetSearch() {
    request.current?.abort();
    setSearch(null);
  }

  async function searchContents(event) {
    event.preventDefault();
    resetSearch();
    const term = query.trim();
    if (!term || !scopedDocs.length) return;
    const controller = new AbortController();
    request.current = controller;
    const result = { matches: [], scanned: 0, failed: 0, total: scopedDocs.length, running: true };
    setSearch({ ...result });
    for (const doc of scopedDocs) {
      if (controller.signal.aborted) return;
      try {
        const pages = await loadPages(doc.id);
        for (const match of findLibraryPassages(pages, term)) {
          result.matches.push({ doc, ...match });
        }
      } catch {
        result.failed++;
      }
      if (controller.signal.aborted) return;
      result.scanned++;
      result.running = result.scanned < result.total;
      setSearch({ ...result, matches: [...result.matches] });
    }
  }

  function changeFilter(setValue) {
    return (event) => {
      resetSearch();
      setValue(event.target.value);
    };
  }

  let emptyMessage = 'No documents match your search or filters.';
  if (!documents.length) emptyMessage = 'Add a PDF, arXiv paper, or webpage to start your library.';

  return (
    <section className="library-workspace" aria-labelledby="library-view-title">
      <div className="library-workspace-content">
        <header className="library-workspace-header">
          <h1 id="library-view-title">Library</h1>
          <div className="library-workspace-actions">
            <button className="primary-action" onClick={onAdd}>
              <Plus size={17} /> Add reading
            </button>
            <button
              className="icon-button"
              aria-label="Close library"
              title="Close library"
              onClick={onClose}
            >
              <X size={17} />
            </button>
          </div>
        </header>
        <form className="library-workspace-filters" onSubmit={searchContents}>
          <label className="library-search">
            <Search size={17} />
            <input
              type="search"
              aria-label="Search documents"
              placeholder="Search your library"
              value={query}
              onChange={changeFilter(setQuery)}
            />
          </label>
          <select
            aria-label="Library project"
            value={projectId}
            onChange={changeFilter(setProjectId)}
          >
            <option value="">All projects</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <details className="library-workspace-options">
            <summary>
              <Settings2 size={16} /> Filters
            </summary>
            <div>
              <select aria-label="Document type" value={kind} onChange={changeFilter(setKind)}>
                <option value="all">All types</option>
                <option value="paper">Papers</option>
                <option value="article">Articles</option>
              </select>
              <select aria-label="Reading status" value={status} onChange={changeFilter(setStatus)}>
                <option value="all">Any status</option>
                {Object.entries(readingStatuses).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <select aria-label="Sort documents" value={sort} onChange={changeFilter(setSort)}>
                <option value="recent">Recently added</option>
                <option value="title">Title A–Z</option>
                <option value="source">Author / website</option>
              </select>
            </div>
          </details>
          {Boolean(query.trim()) && !search?.running && (
            <button type="submit" className="library-content-search" disabled={!scopedDocs.length}>
              Search inside documents
            </button>
          )}
          {search && (
            <button type="button" className="library-content-search" onClick={resetSearch}>
              {search.running ? 'Cancel' : 'Clear content results'}
            </button>
          )}
        </form>
        {search ? (
          <>
            <h2 className="library-results-title">
              Matching passages <span>{search.matches.length}</span>
            </h2>
            <p role="status" className="library-workspace-empty">
              {search.running
                ? `Searching ${search.scanned} of ${search.total} documents…`
                : `Searched ${search.scanned - search.failed} of ${search.total} documents.`}
              {!search.running && !search.matches.length && ' No matching passages found.'}
              {Boolean(search.failed) && ` ${search.failed} could not be read.`}
            </p>
            <ul className="library-document-list">
              {search.matches.map(({ doc, page, before, match, after }) => (
                <li key={`${doc.id}:${page}`}>
                  <button
                    className="library-document-row library-passage-row"
                    onClick={() =>
                      onPassage({
                        docId: doc.id,
                        title: doc.name,
                        page,
                        quote: before + match + after,
                        anchor: match,
                      })
                    }
                  >
                    <strong>
                      {doc.name} · {doc.kind === 'article' ? 'Section' : 'Page'} {page}
                    </strong>
                    <small>
                      {before}
                      <mark>{match}</mark>
                      {after}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <h2 className="library-results-title">
              {project?.name || 'Documents'} <span>{visibleDocs.length}</span>
            </h2>
            {!visibleDocs.length && <p className="library-workspace-empty">{emptyMessage}</p>}
            <ul className="library-document-list">
              {visibleDocs.map((doc) => {
                const Icon = doc.kind === 'article' ? Globe : FileText;
                return (
                  <li key={doc.id}>
                    <button onClick={() => onOpen(doc.id)} className="library-document-row">
                      <span className="library-document-icon">
                        <Icon size={19} />
                      </span>
                      <span className="library-document-title">
                        <strong>{doc.name}</strong>
                        {doc.subtitle && <small>{doc.subtitle}</small>}
                      </span>
                      <small className="library-document-project">
                        {projectByDoc.get(doc.id) || 'General'}
                      </small>
                      <small className="library-document-status">
                        {readingStatuses[doc.status] || 'Unread'}
                      </small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
