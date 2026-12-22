// Estimate RGBA canvas memory. Visible pages always take precedence over prefetch.
const budget = 128 * 1024 * 1024;
export function renderScale(width, ratio, density) {
  return Math.min(density, Math.sqrt((10 * 1024 * 1024) / (width * width * ratio)));
}
export function pageWindow(first, last, total, direction, recent, cost) {
  let remaining = budget;
  const pages = new Set();
  const add = (page, visible = false) => {
    if (page < 1 || page > total || pages.has(page)) return;
    const bytes = cost(page);
    if (!visible && (remaining < bytes || pages.size >= 8)) return;
    remaining -= bytes;
    pages.add(page);
  };
  for (let page = first; page <= last; page++) add(page, true);
  const ahead = direction > 0 ? last : first;
  const behind = direction > 0 ? first : last;
  add(ahead + direction);
  add(behind - direction);
  add(ahead + direction * 2);
  for (const page of recent) add(page);
  return pages;
}
