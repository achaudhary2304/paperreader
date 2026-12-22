import React, { useState } from 'react';
import { MODES } from './readerModes.js';
import { selectionFontSize } from '../shared/selectionFontSize.js';

export default function SelectionToolbar({ menuRef, pageWidth, zoom, onMode, onAnnotate }) {
  const [more, setMore] = useState(false);
  return (
    <div
      className="selection-popover"
      style={{ fontSize: selectionFontSize(pageWidth, zoom) }}
      role="group"
      aria-label="Selected passage"
      ref={menuRef}
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="selection-actions">
        <button
          title="Press Enter to explain or type your own question"
          onClick={() => onMode('ask')}
        >
          Ask AI
        </button>
        <button title="Highlight (H)" onClick={() => onAnnotate('Highlight')}>
          Highlight
        </button>
        <button title="Annotate (N)" onClick={() => onAnnotate('Comment')}>
          Annotate
        </button>
        <button aria-expanded={more} onClick={() => setMore(!more)}>
          More
        </button>
      </div>
      {more && (
        <div className="selection-actions">
          {Object.entries(MODES)
            .filter(([key]) => key !== 'explain')
            .map(([key, { short, hint }]) => (
              <button key={key} title={hint} onClick={() => onMode(key)}>
                {short}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
