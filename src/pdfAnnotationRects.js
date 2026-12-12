import { memo } from 'react';

export function usesAnnotationRects(item) {
  return (
    !item.embedded &&
    !item.pdfName &&
    (item.kind === 'Highlight' || item.kind === 'Comment') &&
    item.rects?.length > 0
  );
}

export function annotationRectAt(items, x, y) {
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index];
    if (!usesAnnotationRects(item)) continue;
    const rect = item.rects.find(
      ({ x: left, y: top, w, h }) => x >= left && x <= left + w && y >= top && y <= top + h,
    );
    if (rect) return { item, rect };
  }
  return null;
}

// Annotation mutations regroup pages, but only pages whose records changed need to render.
export function memoAnnotationPage(Component) {
  return memo(Component, (before, after) =>
    Object.keys(before).every((key) => {
      if (before[key] === after[key]) return true;
      if (key !== 'annotations' || before.annotations.length !== after.annotations.length)
        return false;
      return before.annotations.every((item, index) => item === after.annotations[index]);
    }),
  );
}
