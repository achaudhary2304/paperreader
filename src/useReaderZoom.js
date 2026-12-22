import { useCallback, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { pageAt } from './readingPosition.js';

const limit = (value) => Math.max(0.5, Math.min(3, value));

// Keep the old pixels on screen until PDF.js finishes painting the new canvas.
function holdVisiblePages(root) {
  const box = root.getBoundingClientRect();
  const frames = root.querySelectorAll('.pdf-page-frame canvas.react-pdf__Page__canvas');
  for (const canvas of frames) {
    const rect = canvas.getBoundingClientRect();
    if (rect.bottom < box.top || rect.top > box.bottom || !canvas.width || !canvas.height) continue;
    const frame = canvas.closest('.pdf-page-frame');
    if (frame.querySelector('.zoom-snapshot')) continue;
    const copy = document.createElement('canvas');
    const scale = Math.min(1, 1600 / canvas.width, 2000 / canvas.height);
    copy.width = Math.ceil(canvas.width * scale);
    copy.height = Math.ceil(canvas.height * scale);
    copy.className = 'zoom-snapshot';
    copy.getContext('2d').drawImage(canvas, 0, 0, copy.width, copy.height);
    frame.appendChild(copy);
    setTimeout(() => copy.remove(), 1800);
  }
}

export function useReaderZoom(readerRef, zoom, setZoom, pageWidth, docId, enabled) {
  const anchor = useRef(null);
  const rememberReaderPosition = useCallback(
    (x, y) => {
      const root = readerRef.current;
      if (!root) return;
      const box = root.getBoundingClientRect();
      const line = y ?? box.top;
      const block = pageAt(root, line);
      if (!block) return;
      const rect = (block.querySelector('.pdf-page-frame') || block).getBoundingClientRect();
      anchor.current = {
        block,
        x,
        y: line,
        fy: (line - rect.top) / rect.height,
        fx: x == null ? null : (x - rect.left) / rect.width,
      };
    },
    [readerRef],
  );
  useLayoutEffect(() => {
    const root = readerRef.current;
    const point = anchor.current;
    anchor.current = null;
    if (!root || !point?.block.isConnected) return;
    const rect = (
      point.block.querySelector('.pdf-page-frame') || point.block
    ).getBoundingClientRect();
    root.scrollTop += rect.top + rect.height * point.fy - point.y;
    if (point.fx != null) root.scrollLeft += rect.left + rect.width * point.fx - point.x;
  }, [zoom, pageWidth]);
  const changeZoom = useCallback(
    (direction) => {
      const next = direction === 0 ? 1 : limit(+(zoom + direction * 0.1).toFixed(3));
      if (next === zoom) return;
      rememberReaderPosition();
      setZoom(next);
    },
    [zoom, setZoom, rememberReaderPosition],
  );
  useLayoutEffect(() => {
    const root = readerRef.current;
    if (!root || !enabled) return;
    let gesture, timer, frame;
    function clear() {
      cancelAnimationFrame(frame);
      frame = null;
      clearTimeout(timer);
      if (gesture) {
        const { style } = gesture.surface;
        style.transform = style.transformOrigin = style.willChange = '';
        gesture = null;
      }
    }
    function finish() {
      if (!gesture) return;
      const { x, y, value } = gesture;
      clear();
      const next = +value.toFixed(4);
      if (next === zoom) return;
      rememberReaderPosition(x, y);
      holdVisiblePages(root);
      flushSync(() => setZoom(next));
    }
    function wheel(event) {
      if (!event.ctrlKey || !event.deltaY || !event.cancelable) return;
      const surface = root.querySelector('.paper-surface');
      if (!surface) return;
      event.preventDefault();
      if (!gesture) {
        const { clientX: x, clientY: y } = event;
        const rect = surface.getBoundingClientRect();
        gesture = { surface, x, y, value: zoom };
        surface.style.transformOrigin = x - rect.left + 'px ' + (y - rect.top) + 'px';
        surface.style.willChange = 'transform';
      }
      const delta = event.deltaY * (event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 16 : 100);
      gesture.value = limit(
        gesture.value * Math.exp(-Math.max(-100, Math.min(100, delta)) * 0.003),
      );
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = null;
          surface.style.transform = 'scale(' + gesture.value / zoom + ')';
        });
      clearTimeout(timer);
      timer = setTimeout(finish, 120);
    }
    root.addEventListener('wheel', wheel, { passive: false });
    return () => {
      clear();
      root.removeEventListener('wheel', wheel);
    };
  }, [enabled, readerRef, docId, zoom, setZoom, rememberReaderPosition]);
  return { rememberReaderPosition, changeZoom };
}
