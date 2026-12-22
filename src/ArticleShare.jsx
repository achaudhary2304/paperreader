import React, { useState } from 'react';
import { Copy, Download, Share2, X } from 'lucide-react';
import { articleForAI, articleExportName } from './articleExport.js';

export default function ArticleShare({ article, annotations, download }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('');
  function save(format) {
    const content = articleForAI(article, annotations, format);
    download(
      new Blob([content], {
        type: format === 'json' ? 'application/json' : 'text/plain;charset=utf-8',
      }),
      articleExportName(article.title, format),
    );
    setStatus('');
  }
  async function copy() {
    try {
      const text = articleForAI(article, annotations);
      if (window.paperlensDesktop?.copyArticle) await window.paperlensDesktop.copyArticle(text);
      else await navigator.clipboard.writeText(text);
      setStatus('Copied');
    } catch {
      setStatus('Copy failed. Use .txt instead.');
    }
  }
  function toggle() {
    setOpen(!open);
    setStatus('');
  }
  return (
    <>
      <button
        className="tool-icon toolbar-settings"
        aria-expanded={open}
        aria-label="Share with AI"
        title="Share article and annotations with AI"
        onClick={toggle}
      >
        <Share2 size={16} />
        <span>Share with AI</span>
      </button>
      {open && (
        <div
          className="article-share"
          role="group"
          aria-label="Share article and annotations"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              toggle();
            }
          }}
        >
          <span>
            Saved article + {annotations.length}{' '}
            {annotations.length === 1 ? 'annotation' : 'annotations'}
          </span>
          <button
            onClick={copy}
            title="Copy the saved article text and annotation metadata for pasting into a chat"
          >
            <Copy size={15} />
            Copy for AI
          </button>
          <button onClick={() => save('txt')} title="Full article text and annotation metadata">
            <Download size={15} />
            Download .txt
          </button>
          <button
            onClick={() => save('json')}
            title="Includes saved HTML, text, annotations and text anchors"
          >
            <Download size={15} />
            Download .json
          </button>
          <span role="status">{status}</span>
          <button aria-label="Close sharing options" onClick={toggle}>
            <X size={15} />
          </button>
        </div>
      )}
    </>
  );
}
