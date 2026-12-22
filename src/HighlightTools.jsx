import React, { useLayoutEffect, useRef, useState } from 'react';
import { existingRange, resizeRange, selectionGeometry } from './highlightRange.js';

export default function HighlightTools({ readerRef, item, onChange, onClose }) {
  const drag = useRef(null);
  const [lines, setLines] = useState([]);
  const controls = useRef(null);
  const page = readerRef.current?.querySelector(`[data-pdf-page="${item.page}"]`);
  const cancel = () => {
    CSS.highlights.delete('resize-preview');
    controls.current?.classList.remove('dragging');
    drag.current = null;
  };
  useLayoutEffect(() => {
    if (!page) return;
    const marks = [...page.querySelectorAll(`[data-annotation-id="${CSS.escape(item.id)}"]`)];
    setLines(marks.flatMap((mark) => [...mark.getClientRects()]));
    const outside = (event) => {
      if (!controls.current?.contains(event.target)) onClose();
    };
    const escape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', onClose);
    return () => {
      cancel();
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', onClose);
    };
  }, [item, page, onClose]);
  if (!lines.length) return null;
  const first = lines[0],
    last = lines.at(-1);
  function start(event, left) {
    event.preventDefault();
    controls.current.classList.add('dragging');
    const range = existingRange(page, item);
    if (!range) {
      cancel();
      return;
    }
    drag.current = { range, left };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) {
    const active = drag.current;
    if (!active) return;
    const next = resizeRange(active.range, page, active.left, event);
    if (!next) return;
    active.next = next;
    CSS.highlights.set('resize-preview', new Highlight(next.range));
    const bounds = [...next.range.getClientRects()].filter((r) => r.width > 1);
    if (bounds.length) setLines(bounds);
  }
  function end() {
    const next = drag.current?.next;
    cancel();
    if (!next) return;
    const geometry = selectionGeometry(next.range, page);
    if (geometry.rects.length) onChange({ ...item, ...geometry, text: next.text, edited: true });
    else onClose();
  }
  return (
    <div ref={controls} className="highlight-tools">
      {item.kind !== 'Region' &&
        !item.embedded &&
        [true, false].map((left) => (
          <button
            key={String(left)}
            className="highlight-edge"
            aria-label={left ? 'Resize highlight start' : 'Resize highlight end'}
            style={{ left: left ? first.left : last.right, top: left ? first.top : last.bottom }}
            onPointerDown={(event) => start(event, left)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={onClose}
          />
        ))}
      <div
        className="highlight-colors"
        style={{
          top:
            first.top > 58 ? first.top - 54 : Math.min(window.innerHeight - 46, last.bottom + 16),
          left: Math.max(6, Math.min(first.left, window.innerWidth - 116)),
        }}
      >
        {['yellow', 'green', 'blue'].map((color) => (
          <button
            key={color}
            aria-label={'Change highlight to ' + color}
            aria-pressed={item.color === color}
            className={color}
            onClick={() =>
              color === item.color ? onClose() : onChange({ ...item, color, edited: true })
            }
          />
        ))}
      </div>
    </div>
  );
}
