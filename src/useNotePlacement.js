import { useLayoutEffect, useRef } from 'react';
import { notePlacement } from '../shared/notePlacement.js';

function passageBounds(page, reader, item) {
  const marks = item.id
    ? [...page.querySelectorAll(`[data-annotation-id="${CSS.escape(item.id)}"]`)]
    : [];
  let lines = marks.flatMap((el) => [...el.getClientRects()]);
  // New notes have page-relative selection rectangles before a mark exists.
  if (!lines.length && item.rects?.length) {
    const box = page
      .querySelector('.react-pdf__Page, .article-section-content, .pdf-page-frame')
      ?.getBoundingClientRect();
    if (box)
      lines = item.rects.map(({ x, y, w, h }) => ({
        left: box.left + x * box.width,
        right: box.left + (x + w) * box.width,
        top: box.top + y * box.height,
        bottom: box.top + (y + h) * box.height,
      }));
  }
  const clip = reader.getBoundingClientRect();
  const visible = lines.filter(
    (line) =>
      line.right > clip.left &&
      line.left < clip.right &&
      line.bottom > clip.top &&
      line.top < clip.bottom,
  );
  if (!visible.length) return null;
  return {
    left: Math.max(clip.left, Math.min(...visible.map((r) => r.left))),
    right: Math.min(clip.right, Math.max(...visible.map((r) => r.right))),
    top: Math.max(clip.top, Math.min(...visible.map((r) => r.top))),
    bottom: Math.min(clip.bottom, Math.max(...visible.map((r) => r.bottom))),
  };
}
export function useNotePlacement(readerRef, item) {
  const cardRef = useRef(null);
  const focusRef = useRef(null);
  useLayoutEffect(() => {
    const reader = readerRef?.current,
      card = cardRef.current,
      focus = focusRef.current;
    if (!reader || !card || !focus) return;
    const page = reader.querySelector(`[data-pdf-page="${CSS.escape(item.page)}"]`);
    function position() {
      const passage = page && passageBounds(page, reader, item);
      const view = { width: window.innerWidth, height: window.innerHeight };
      const size = { width: card.offsetWidth, height: card.scrollHeight + 2 };
      const placement = notePlacement(view, size, passage);
      card.classList.toggle('show-full-quote', Boolean(placement.overflow || !passage));
      Object.assign(card.style, {
        left: placement.x + 'px',
        top: placement.y + 'px',
        maxHeight: (placement.overflow || !passage ? view.height - 20 : placement.height) + 'px',
      });
      focus.hidden = !passage;
      if (passage)
        Object.assign(focus.style, {
          left: passage.left - 6 + 'px',
          top: passage.top - 5 + 'px',
          width: passage.right - passage.left + 12 + 'px',
          height: passage.bottom - passage.top + 10 + 'px',
        });
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(reader);
    if (page) observer.observe(page);
    observer.observe(card);
    for (const child of card.children) observer.observe(child);
    const changes = new MutationObserver(position);
    changes.observe(card, { childList: true });
    window.addEventListener('resize', position);
    reader.addEventListener('scroll', position);
    return () => {
      changes.disconnect();
      observer.disconnect();
      reader.removeEventListener('scroll', position);
      window.removeEventListener('resize', position);
    };
  }, [readerRef, item]);
  return { cardRef, focusRef };
}
