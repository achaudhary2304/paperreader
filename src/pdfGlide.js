import { selectionGeometry } from './highlightRange.js';
import { createPdfSelection, expandCaretToWord, caretEquals } from 'textglide';
import 'textglide/styles.css';

export function attachGlide(scroller, onSelect) {
  let snap = false;
  const start = (event) => {
    snap = event.pointerType === 'mouse' && !event.altKey && !event.shiftKey;
  };
  scroller.addEventListener('pointerdown', start, true);
  const controller = createPdfSelection({
    scroller,
    shouldIgnoreTarget: (target) =>
      scroller.classList.contains('region-mode') ||
      !!target.closest?.('button, a, [data-note-id], .highlight-tools'),
    onComplete(value) {
      const expand = snap && value?.granularity === 'char';
      snap = false;
      if (!value) return;
      const first = value.pages[0];
      if (!first || !value.text.trim()) return;
      const layout = controller.getPageLayout(first.page);
      if (expand && value.pages.length === 1 && layout) {
        const from = expandCaretToWord(layout, value.start).start;
        const to = expandCaretToWord(layout, value.end).end;
        if (!caretEquals(from, value.start) || !caretEquals(to, value.end)) {
          if (caretEquals(value.anchor, value.start)) controller.setSelection(from, to);
          else controller.setSelection(to, from);
          return;
        }
      }
      // Resizing uses DOM text offsets, which can differ from PDF stream offsets.
      const native = window.getSelection();
      const page = scroller.querySelector(`[data-pdf-page="${first.page}"]`);
      const geometry =
        native?.rangeCount && page?.contains(native.getRangeAt(0).startContainer)
          ? selectionGeometry(native.getRangeAt(0), page)
          : {};
      onSelect({
        text: value.text.trim().slice(0, 1800),
        page: first.page,
        ...geometry,
        rects: first.rects.map(({ x, y, width: w, height: h }) => ({ x, y, w, h })),
      });
    },
    onClear: () => onSelect(null),
  });
  return {
    controller,
    dispose() {
      scroller.removeEventListener('pointerdown', start, true);
      controller.destroy();
    },
  };
}
