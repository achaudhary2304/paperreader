import { useLayoutEffect, useRef, useState } from 'react';
import { pageWindow, renderScale } from './pageWindow.js';
import { pageAt } from './readingPosition.js';

export function usePageWindow(scrollRoot, total, width, ratio) {
  const recent = useRef(new Set());
  const [mounted, setMounted] = useState(recent.current);
  useLayoutEffect(() => {
    const root = scrollRoot.current;
    if (!root) return;
    const pages = root.getElementsByClassName('pdf-page-block');
    let lastTop = root.scrollTop;
    let direction = 1;
    let frame;
    function update() {
      frame = null;
      if (!pages.length) return;
      const box = root.getBoundingClientRect();
      const first = Number(pageAt(root, box.top)?.dataset.pdfPage || total);
      const last = Number(pageAt(root, box.bottom)?.dataset.pdfPage || total);
      if (root.scrollTop !== lastTop) direction = Math.sign(root.scrollTop - lastTop);
      lastTop = root.scrollTop;
      const current = recent.current;
      const next = pageWindow(first, last, total, direction, current, (page) => {
        const height = pages[page - 1]?.firstElementChild?.offsetHeight || width * ratio;
        const scale = renderScale(width, height / width, window.devicePixelRatio);
        return 4 * width * height * scale * scale;
      });
      recent.current = next;
      if (current.size !== next.size || [...next].some((page) => !current.has(page)))
        setMounted(next);
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    const observer = new ResizeObserver(schedule);
    observer.observe(root);
    if (pages[0]) observer.observe(pages[0].parentElement);
    root.addEventListener('scroll', schedule, { passive: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      root.removeEventListener('scroll', schedule);
    };
  }, [scrollRoot, total, width, ratio]);
  return mounted;
}
