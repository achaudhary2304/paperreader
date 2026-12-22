// Width is the reading area at 100%. Scale more gently than the document
// so the actions stay readable at low zoom and compact at high zoom.
export function selectionFontSize(width, zoom) {
  const size = 16.5 * (width / 800) ** 0.2 * zoom ** 0.3;
  return Math.min(21, Math.max(14, size));
}
