// Page blocks are in document order. Binary search the live collection so each
// scroll frame only measures a few pages, even in a long textbook.
export function pageAt(root, y) {
  if (!root) return null;
  const pages = root.getElementsByClassName('pdf-page-block');
  const blocks = pages.length ? pages : root.getElementsByClassName('article-section');
  let low = 0;
  let high = blocks.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (blocks[mid].getBoundingClientRect().bottom <= y) low = mid + 1;
    else high = mid;
  }
  return blocks[low] || null;
}

export function captureReadingPosition(root) {
  if (!root) return null;
  const top = root.getBoundingClientRect().top;
  const block = pageAt(root, top);
  if (!block) return null;
  const bounds = (block.querySelector('.pdf-page-frame') || block).getBoundingClientRect();
  return {
    page: Number(block.dataset.pdfPage),
    yRatio: Math.max(0, (top - bounds.top) / Math.max(1, bounds.height)),
  };
}
