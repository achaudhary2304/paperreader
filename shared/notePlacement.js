// All coordinates are relative to the viewport containing the editor.
export function notePlacement(view, card, passage) {
  const edge = 10,
    gap = 16;
  const width = Math.max(1, Math.min(card.width, view.width - 2 * edge));
  const height = Math.max(1, Math.min(card.height, view.height - 2 * edge));
  function place(x, y, limit = height) {
    const clamp = (value, max) => Math.max(edge, Math.min(max - edge, Math.round(value)));
    return {
      x: clamp(x, view.width - width),
      y: clamp(y, view.height - limit),
      width,
      height: limit,
    };
  }
  if (!passage) return place((view.width - width) / 2, (view.height - height) / 2);
  const { left, top, right, bottom } = passage;
  const sideY = (top + bottom - height) / 2;
  const centeredX = (left + right - width) / 2;
  if (right + gap + width <= view.width - edge) return place(right + gap, sideY);
  if (left - gap - width >= edge) return place(left - gap - width, sideY);
  const below = Math.floor(view.height - bottom - gap - edge);
  const above = Math.floor(top - gap - edge);
  if (below >= height) return place(centeredX, bottom + gap);
  if (above >= height) return place(centeredX, top - gap - height);
  // Keep a short editor scrollable rather than expanding over the selection.
  if (Math.max(above, below) >= 140) {
    return below >= above ? place(centeredX, bottom + gap, below) : place(centeredX, edge, above);
  }
  // On a screen-filling passage, keep the complete quotation accessible in the card.
  return {
    ...place(centeredX, above > below ? edge : view.height - height - edge),
    overflow: true,
  };
}
