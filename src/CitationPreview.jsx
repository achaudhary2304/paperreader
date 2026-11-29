import React, { useEffect, useRef, useState } from 'react';
import { Document, Page } from 'react-pdf';
import { ArrowRight, X } from 'lucide-react';
import { highlightText } from './pdfTextHighlights.js';

export default function CitationPreview({
  source,
  title,
  isArticle,
  pdf,
  loadFile,
  loadPages,
  onClose,
  onOpen,
}) {
  const dialog = useRef(null);
  const viewport = useRef(null);
  const [file, setFile] = useState(null);
  const [sectionText, setSectionText] = useState('');
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        if (isArticle) {
          const sections = await loadPages();
          const text = sections.find((item) => item.page === source.page)?.text;
          if (!text) throw new Error('Missing section');
          if (!cancelled) setSectionText(text);
        } else if (!pdf) {
          const stored = await loadFile();
          if (!stored) throw new Error('Missing PDF');
          if (!cancelled) setFile(stored);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isArticle) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.min(940, Math.floor(entry.contentRect.width)));
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [isArticle]);

  function revealPassage() {
    const root = viewport.current;
    if (!root || !source.quote) return;
    highlightText(root, source.anchor || source.quote, []);
    const hit = root.querySelector('.search-hit');
    if (hit)
      root.scrollTop += hit.getBoundingClientRect().top - root.getBoundingClientRect().top - 55;
  }

  const page = width > 0 && (
    <Page
      pdf={pdf || undefined}
      pageNumber={source.page}
      width={width}
      renderAnnotationLayer={false}
      onRenderTextLayerSuccess={revealPassage}
      onLoadError={() => setFailed(true)}
      onRenderError={() => setFailed(true)}
      loading={<p role="status">Rendering page…</p>}
    />
  );
  let body = <p role="status">Loading source…</p>;
  if (failed) {
    body = <p role="status">The source couldn’t be loaded for preview.</p>;
  } else if (isArticle && sectionText) {
    body = <p className="citation-section-text">{sectionText}</p>;
  } else if (pdf) {
    body = page;
  } else if (file) {
    body = (
      <Document
        file={file}
        onLoadError={() => setFailed(true)}
        loading={<p role="status">Loading PDF…</p>}
      >
        {page}
      </Document>
    );
  }

  return (
    <dialog
      ref={dialog}
      className="citation-preview"
      aria-label="Citation source preview"
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <header>
        <div>
          <span>
            {isArticle ? 'Section' : 'Page'} {source.page}
          </span>
          <strong>{title}</strong>
        </div>
        <button className="icon-button" aria-label="Close source preview" onClick={onClose}>
          <X size={17} />
        </button>
      </header>
      {source.quote && <blockquote className="citation-excerpt">{source.quote}</blockquote>}
      <div className="citation-source-view" ref={viewport}>
        {body}
      </div>
      <footer>
        <button onClick={() => onOpen(source)}>
          Open in reader <ArrowRight size={15} />
        </button>
      </footer>
    </dialog>
  );
}
