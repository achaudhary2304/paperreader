import React, { useMemo } from 'react';
import { Streamdown } from 'streamdown';
import { createMathPlugin } from '@streamdown/math';
import 'streamdown/styles.css';
import 'katex/dist/katex.min.css';

const EMPTY = [];
const plugins = { math: createMathPlugin({ singleDollarTextMath: true }) };
const animation = { sep: 'word', duration: 100, stagger: 8, maxBacklogMs: 80 };

// Preserve code examples while converting PaperReader references and TeX delimiters.
function prepare(text, evidence, documents) {
  let sequence = 0;
  const code = /(`+|~{3,})[\s\S]*?(?:\1|$)/;
  const display = /\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$/;
  const inlineMath = /\\\(([\s\S]*?)\\\)/;
  const citation = /\[(Paper|P\d+) p\.\s*(\d+)\]/;
  const tokens = new RegExp(
    [code, display, inlineMath, citation].map((re) => re.source).join('|'),
    'gi',
  );
  return text.replace(tokens, (token, fence, bracket, dollars, inline, label, number) => {
    if (fence) return token;
    if (inline !== undefined) return `$${inline.trim()}$`;
    // Streamdown needs display delimiters on separate lines.
    if (!label) return `\n\n$$\n${(bracket ?? dollars).trim()}\n$$\n\n`;
    const matches = (source) => source?.label === label && source.page === Number(number);
    const index = sequence++;
    const id = matches(evidence[index]) ? index : evidence.findIndex(matches);
    const article = documents.some(
      (doc) => doc.id === evidence[id]?.docId && doc.kind === 'article',
    );
    const title = article && label === 'Paper' ? 'Article' : label;
    return `[${title} ${article ? '§' : 'p.'} ${number}](#paper-page-${number}-${id})`;
  });
}

export default function RichText({
  text = '',
  evidence = EMPTY,
  documents = EMPTY,
  docId,
  onCitation,
  streaming = false,
  className = 'answer-content',
  ...props
}) {
  const markdown = useMemo(() => prepare(text, evidence, documents), [text, evidence, documents]);
  const components = useMemo(
    () => ({
      pre: ({ children }) => <pre>{children}</pre>,
      code: ({ children, className }) => <code className={className}>{children}</code>,
      // Streamdown caps tables at 300px and relies on Tailwind classes to scroll them.
      table: ({ children }) => (
        <div className="rich-table">
          <table>{children}</table>
        </div>
      ),
      a(link) {
        const match = /^#paper-page-(\d+)-(-?\d+)$/.exec(link.href);
        if (!match)
          return (
            <a href={link.href} target="_blank" rel="noopener noreferrer">
              {link.children}
            </a>
          );
        const [, page, index] = match;
        const source = evidence[index];
        return (
          <a
            href={`#paper-page-${page}`}
            data-paper-page={page}
            data-citation-index={index}
            title={source?.quote}
          >
            {link.children}
          </a>
        );
      },
    }),
    [evidence],
  );

  // Keep link callbacks out of the memoized block renderers.
  function handleClick(event) {
    const anchor = event.target.closest('[data-paper-page]');
    if (!anchor) return;
    event.preventDefault();
    onCitation?.(
      evidence[anchor.dataset.citationIndex] ?? { page: Number(anchor.dataset.paperPage), docId },
    );
  }

  return (
    <div {...props} className={className} onClick={handleClick}>
      <Streamdown
        mode={streaming ? 'streaming' : 'static'}
        isAnimating={streaming}
        animated={streaming && animation}
        plugins={plugins}
        components={components}
        controls={false}
        skipHtml
      >
        {markdown}
      </Streamdown>
    </div>
  );
}
