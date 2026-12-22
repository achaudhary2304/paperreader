import { snapOffset } from './smartSelection.js';

export function selectionGeometry(range, page) {
  const surface = page?.querySelector('.react-pdf__Page, .article-section-content');
  const box = surface?.getBoundingClientRect();
  const start = range.startContainer;
  const span = start.parentElement?.closest('.react-pdf__Page__textContent > span');
  const anchorSpanIndex = span
    ? [...page.querySelectorAll('.react-pdf__Page__textContent > span')].indexOf(span)
    : -1;
  const rects = box
    ? [...range.getClientRects()]
        .filter(
          (part) =>
            part.width > 1 &&
            part.height > 1 &&
            part.left >= box.left - 2 &&
            part.right <= box.right + 2 &&
            part.top >= box.top - 2 &&
            part.bottom <= box.bottom + 2,
        )
        .map((part) => ({
          x: (part.left - box.left) / box.width,
          y: (part.top - box.top) / box.height,
          w: part.width / box.width,
          h: part.height / box.height,
        }))
    : [];
  const data = { rects, anchorSpanIndex, anchorCharOffset: range.startOffset };
  const layer = span?.parentElement;
  if (layer && layer.contains(range.endContainer)) {
    // Character offsets survive rerendering, search markup and changes in zoom.
    const prefix = document.createRange();
    prefix.selectNodeContents(layer);
    prefix.setEnd(start, range.startOffset);
    const from = prefix.toString().length;
    data.textBounds = [from, from + range.toString().length];
  }
  if (
    surface?.classList.contains('article-section-content') &&
    surface.contains(range.startContainer)
  ) {
    const prefix = document.createRange();
    prefix.selectNodeContents(surface);
    prefix.setEnd(range.startContainer, range.startOffset);
    const suffix = document.createRange();
    suffix.selectNodeContents(surface);
    if (surface.contains(range.endContainer)) suffix.setStart(range.endContainer, range.endOffset);
    data.anchor = {
      prefix: prefix.toString().replace(/\s+/g, ' ').slice(-80),
      suffix: suffix.toString().replace(/\s+/g, ' ').slice(0, 80),
    };
  }
  return data;
}

export function existingRange(page, item) {
  const marks = [...page.querySelectorAll(`[data-annotation-id="${CSS.escape(item.id)}"]`)];
  if (!marks.length) return;
  const range = document.createRange();
  if (marks[0].tagName === 'MARK') {
    range.setStartBefore(marks[0]);
    range.setEndAfter(marks.at(-1));
    return range;
  }
  const layer = page.querySelector('.react-pdf__Page__textContent');
  if (!layer) return;
  if (item.textBounds) {
    const [from, to] = item.textBounds;
    const nodes = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    let offset = 0,
      node;
    while ((node = nodes.nextNode())) {
      const next = offset + node.length;
      if (from >= offset && from < next) range.setStart(node, from - offset);
      if (to > offset && to <= next) {
        range.setEnd(node, to - offset);
        if (!range.collapsed && layer.contains(range.startContainer)) return range;
        break;
      }
      offset = next;
    }
  }
  // For older PDF highlights only rectangle positions are available. Resolve both ends
  // in the selectable text before changing either one.
  const first = marks[0].getBoundingClientRect(),
    last = marks.at(-1).getBoundingClientRect();
  const start = document.caretPositionFromPoint(first.left + 0.5, first.top + first.height / 2);
  const end = document.caretPositionFromPoint(last.right - 0.5, last.top + last.height / 2);
  if (!layer.contains(start?.offsetNode) || !layer.contains(end?.offsetNode)) return;
  range.setStart(start.offsetNode, start.offset);
  range.setEnd(end.offsetNode, end.offset);
  if (!range.collapsed) return range;
}

export function resizeRange(original, page, first, event) {
  const point = document.caretPositionFromPoint(event.clientX, event.clientY);
  const node = point?.offsetNode;
  const content = page.querySelector('.react-pdf__Page__textContent, .article-section-content');
  if (node?.nodeType !== Node.TEXT_NODE || !content?.contains(node)) return;
  const offset = event.altKey ? point.offset : snapOffset(node.data, point.offset, first);
  const range = original.cloneRange();
  if (first) range.setStart(node, offset);
  else range.setEnd(node, offset);
  if (range.collapsed) return;
  const text = range.toString().replace(/\s+/g, ' ').trim();
  if (!text || text.length > 1800) return;
  return { range, text };
}
