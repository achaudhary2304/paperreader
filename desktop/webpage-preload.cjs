const { ipcRenderer } = require('electron');
// This isolated preload exposes no API to the website and never receives note text.
let annotations = [],
  locations = [],
  previousSelection = '',
  hovered = '';
let cachedIndex, refresh, hoverFrame;
const normalize = (value) => value.replace(/\s+/g, ' ').toLowerCase();
function textIndex() {
  if (cachedIndex) {
    return cachedIndex;
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => {
      if (
        node.parentElement?.closest('script,style,noscript,input,textarea,[contenteditable=true]')
      ) {
        return NodeFilter.FILTER_REJECT;
      } else {
        return NodeFilter.FILTER_ACCEPT;
      }
    },
  });
  let node, previousBlock, lastChar;
  const points = [],
    characters = [];
  while ((node = walker.nextNode())) {
    const block = node.parentElement?.closest('p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th,pre');
    if (characters.length && block !== previousBlock && lastChar !== ' ') {
      characters.push(' ');
      lastChar = ' ';
      points.push({ node, offset: 0 });
    }
    previousBlock = block;
    const content = node.textContent;
    for (let i = 0; i < content.length; i++) {
      let char;
      if (/\s/.test(content[i])) {
        char = ' ';
      } else {
        char = content[i].toLowerCase();
      }
      if (char === ' ' && lastChar === ' ') {
        continue;
      }
      characters.push(char);
      lastChar = char;
      points.push({ node, offset: i });
    }
  }
  return (cachedIndex = { text: characters.join(''), points });
}
function applyAnnotations() {
  if (!document.body || !globalThis.CSS?.highlights || !globalThis.Highlight) {
    return;
  }
  const previous = new Map(locations.map((item) => [item.id, item]));
  locations = [];
  const colors = { yellow: [], green: [], blue: [] };
  for (const item of annotations) {
    const quote = normalize(item.text).trim();
    if (!quote) {
      continue;
    }
    const existing = previous.get(item.id);
    if (
      existing?.quote === quote &&
      existing.range.startContainer.isConnected &&
      existing.range.endContainer.isConnected &&
      normalize(existing.range.toString()).trim() === quote
    ) {
      colors[item.color || 'yellow'].push(existing.range);
      locations.push(existing);
      continue;
    }
    const index = textIndex();
    const starts = [];
    for (
      let at = index.text.indexOf(quote);
      at !== -1;
      at = index.text.indexOf(quote, at + quote.length)
    ) {
      starts.push(at);
    }
    const prefix = normalize(item.anchor?.prefix || ''),
      suffix = normalize(item.anchor?.suffix || '');
    const score = (at) => {
      const getPrefixIndexTextSlice = () => {
        if (prefix && index.text.slice(Math.max(0, at - prefix.length), at).endsWith(prefix)) {
          return 2;
        }
        return 0;
      };

      const getSuffixIndexTextSlice = () => {
        if (
          suffix &&
          index.text.slice(at + quote.length, at + quote.length + suffix.length).startsWith(suffix)
        ) {
          return 2;
        }
        return 0;
      };
      return getPrefixIndexTextSlice() + getSuffixIndexTextSlice();
    };
    starts.sort((a, b) => score(b) - score(a));
    const at = starts[0];
    if (at === undefined) {
      continue;
    }
    const first = index.points[at],
      last = index.points[at + quote.length - 1];
    const range = document.createRange();
    range.setStart(first.node, first.offset);
    range.setEnd(last.node, last.offset + 1);
    colors[item.color || 'yellow'].push(range);
    locations.push({ id: item.id, range, quote });
  }
  for (const [color, ranges] of Object.entries(colors)) {
    CSS.highlights.set(`paperlens-${color}`, new Highlight(...ranges));
  }
  resetDots();
  refreshControls();
}
ipcRenderer.on('webpage:annotations', (_event, items) => {
  annotations = items;
  applyAnnotations();
});
// The guest is above the React window. Keep controls in a closed shadow tree
// so page styles, text indexing and annotation offsets stay independent.
let menu, host, pending;
let toolbarSize;
ipcRenderer.on('webpage:toolbar-size', (_event, size) => {
  toolbarSize = size;
  if (menu) {
    menu.style.fontSize = size + 'px';
    positionMenu();
  }
});
function dismiss() {
  pending = null;
  if (menu) {
    menu.lastElementChild.hidden = true;
    menu.querySelector('[aria-expanded]').setAttribute('aria-expanded', 'false');
  }
  previousSelection = '';
  host?.remove();
}
ipcRenderer.on('webpage:dismiss', () => {
  closeControls();
  dismiss();
  clearHover(true);
});

function passagePoint(range) {
  const { left, top, right, bottom } = range.getBoundingClientRect();
  return { x: left, left, top, right, bottom };
}
function choose(action) {
  const passage = pending;
  dismiss();
  if (passage && action !== 'close') {
    ipcRenderer.send('webpage:interaction', {
      type: 'selection',
      action,
      text: passage.text,
      anchor: passageAnchor(passage),
      point: passagePoint(passage.range),
    });
  }
  window.getSelection()?.removeAllRanges();
}

function positionMenu() {
  if (!pending) return;
  const selected = window.getSelection();
  if (!selected?.rangeCount || selected.isCollapsed) return dismiss();
  const rect = selected.getRangeAt(0).getBoundingClientRect();
  const { width, height } = menu.getBoundingClientRect();
  const gap = 10;
  const right = window.innerWidth - gap - width;
  const bottom = window.innerHeight - gap - height;
  const backward = selected.direction === 'backward';
  const endpoint = selected.getRangeAt(0).cloneRange();
  endpoint.collapse(backward);
  const focus = endpoint.getClientRects()[0];
  let x = (focus?.left ?? (backward ? rect.left : rect.right)) - width / 2;
  let y = backward && rect.top >= height + 2 * gap ? rect.top - gap - height : rect.bottom + gap;
  if (y > bottom) {
    const above = rect.top - gap - height;
    if (above >= gap) y = above;
    else if (rect.right + gap <= right || rect.left >= width + 2 * gap) {
      x = rect.right + gap <= right ? rect.right + gap : rect.left - width - gap;
      y = rect.top;
    } else if (rect.top > window.innerHeight - rect.bottom) y = above;
  }
  menu.style.visibility = rect.bottom < 0 || rect.top > window.innerHeight ? 'hidden' : 'visible';
  menu.style.left = Math.max(gap, Math.min(x, right)) + 'px';
  menu.style.top = Math.max(gap, Math.min(y, bottom)) + 'px';
}

function createMenu() {
  host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host {all:initial!important;display:contents!important}
    section {position:fixed;inset:auto;margin:0;box-sizing:border-box;width:max-content;max-width:calc(100vw - 20px);
      max-height:calc(100vh - 20px);overflow:auto;background:#fff;color:#505058;
      border:1px solid #e8e4ef;border-radius:8px;box-shadow:0 6px 24px #20143c22;
      font:600 medium/1.2 system-ui,sans-serif;padding:.08em .1em;user-select:none}
    div {display:flex;flex-wrap:wrap;align-items:center;justify-content:center}
    div[hidden]{display:none}
    div + div {border-top:1px solid #8883}
    button {position:relative;background:transparent;border:0;color:inherit;cursor:pointer;font:inherit;
      padding:.3em .5em;white-space:nowrap}
    button + button::before {content:'';position:absolute;left:0;top:calc(50% - .45em);height:.9em;width:1px;
      background:currentColor;opacity:.24}
    button:hover,button:focus-visible,button[aria-expanded=true] {color:var(--accent,#385969)}
    @media(prefers-color-scheme:dark) {
      section {background:#23242a;color:#eee;border-color:#494951;--accent:#a4d4eb}
    }
  `);
  shadow.adoptedStyleSheets = [sheet];
  menu = document.createElement('section');
  if (toolbarSize) menu.style.fontSize = toolbarSize + 'px';
  menu.popover = 'manual';
  menu.setAttribute('aria-label', 'Selected passage');
  shadow.append(menu);
  const primary = document.createElement('div');
  const extra = document.createElement('div');
  extra.hidden = true;
  menu.append(primary, extra);
  for (const [action, label] of [
    ['ask', 'Ask AI'],
    ['highlight', 'Highlight'],
    ['annotate', 'Annotate'],
    ['more', 'More'],
    ['concept', 'Concept'],
    ['math', 'Math'],
    ['literature', 'Literature'],
    ['search', 'Search'],
  ]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (action === 'more') button.setAttribute('aria-expanded', 'false');
    if (action === 'ask') button.title = 'Press Enter to explain or type your own question';
    if (action === 'highlight') button.title = 'Highlight (H)';
    if (action === 'annotate') button.title = 'Annotate (N)';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!event.isTrusted) return;
      if (action === 'more') {
        extra.hidden = !extra.hidden;
        button.setAttribute('aria-expanded', String(!extra.hidden));
        positionMenu();
      } else choose(action);
    });
    (['concept', 'math', 'literature', 'search'].includes(action) ? extra : primary).append(button);
  }
  menu.addEventListener('mousedown', (event) => event.preventDefault());
  menu.addEventListener('mouseup', (event) => event.stopPropagation());
}

window.addEventListener(
  'pointerdown',
  (event) => {
    if (pending && event.target !== host) dismiss();
  },
  true,
);
window.addEventListener(
  'keydown',
  (event) => {
    if (!pending || !event.isTrusted || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target?.closest?.('input,textarea,select') || event.target?.isContentEditable) return;
    const key = event.key.toLowerCase();
    if (key === 'escape' || key === 'h' || key === 'n') {
      event.preventDefault();
      event.stopPropagation();
      choose(key === 'h' ? 'highlight' : key === 'n' ? 'annotate' : 'close');
    }
  },
  true,
);
window.addEventListener('resize', positionMenu);
window.addEventListener('scroll', positionMenu, { passive: true, capture: true });
window.addEventListener('pagehide', dismiss);
document.addEventListener('selectionchange', () => {
  if (pending && window.getSelection()?.isCollapsed) dismiss();
});

// Defer the full-page index until the user actually chooses an action.
function passageAnchor({ text, range }) {
  const index = textIndex();
  const start = index.points.findIndex(
    (point) => point.node === range.startContainer && point.offset >= range.startOffset,
  );
  const quote = normalize(text);
  const at = index.text.indexOf(quote, Math.max(0, start));
  if (at < 0) return {};
  return {
    prefix: index.text.slice(Math.max(0, at - 80), at),
    suffix: index.text.slice(at + quote.length, at + quote.length + 80),
  };
}

// Mirror Reader's word snapping in the sandboxed preload. Alt preserves exact offsets.
const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
function snapWords(selected) {
  const {
    startContainer: first,
    endContainer: last,
    startOffset,
    endOffset,
  } = selected.getRangeAt(0);
  if (first.nodeType !== Node.TEXT_NODE || last.nodeType !== Node.TEXT_NODE) return;
  const startPart = segmenter.segment(first.data).containing(startOffset);
  const endPart = segmenter.segment(last.data).containing(endOffset);
  const start =
    startPart?.isWordLike && /\p{L}/u.test(startPart.segment) ? startPart.index : startOffset;
  const end =
    endPart?.isWordLike && endPart.index !== endOffset && /\p{L}/u.test(endPart.segment)
      ? endPart.index + endPart.segment.length
      : endOffset;
  if (start === startOffset && end === endOffset) return;
  if (selected.anchorNode === last && selected.anchorOffset === endOffset)
    selected.setBaseAndExtent(last, end, first, start);
  else selected.setBaseAndExtent(first, start, last, end);
}

function selection(snap = false) {
  const selected = window.getSelection();
  if (
    !selected?.rangeCount ||
    selected.isCollapsed ||
    !selected.toString().trim() ||
    document.activeElement?.matches('input,textarea') ||
    selected.anchorNode?.parentElement?.isContentEditable
  ) {
    dismiss();
    return;
  }
  if (snap) snapWords(selected);
  const text = selected.toString().replace(/\s+/g, ' ').trim().slice(0, 1800);
  if (!text || text === previousSelection) return;
  previousSelection = text;
  const range = selected.getRangeAt(0);
  if (!menu) createMenu();
  pending = { text, range: range.cloneRange() };
  if (!host.isConnected) document.documentElement.append(host);
  if (!menu.matches(':popover-open')) menu.showPopover();
  positionMenu();
}
function hitAt(event) {
  if (!locations.length) {
    return;
  }
  // Ask the browser for the text under the pointer, rather than measuring every mark.
  const point = document.caretPositionFromPoint(event.clientX, event.clientY);
  if (!point) {
    return;
  }
  return locations.find(
    (item) =>
      item.range.isPointInRange(point.offsetNode, point.offset) &&
      Array.from(item.range.getClientRects()).some(
        (rect) =>
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom,
      ),
  );
}
// The guest never sees the note contents. A single click exposes controls
// inside a closed shadow root, separate from the page's text and styling.
let markHost, controls, dots, activeHit, dotFrame;
function ensureControls() {
  if (markHost?.isConnected) return;
  markHost = document.createElement('div');
  const shadow = markHost.attachShadow({ mode: 'closed' });
  const styles = new CSSStyleSheet();
  styles.replaceSync(`
    :host{all:initial!important;display:contents!important}
    button,aside{position:fixed;z-index:2147483647;border:0;padding:0;cursor:pointer;box-sizing:border-box}
    button{border-radius:50%;height:18px;width:18px}
    .edge{background:#385969;border:2px solid white;cursor:ew-resize;touch-action:none;transform:translate(-50%,-50%);box-shadow:0 1px 5px #15253166}
    .dot{background:#52758a;border:1px solid white;height:10px;width:10px;right:5px}
    aside{display:flex;gap:10px;padding:8px 10px;border-radius:10px;box-shadow:0 2px 12px #15253142;background:white}
    aside button{position:static}
    button[aria-pressed=true]{outline:1px solid #26343b;outline-offset:2px}
  `);
  shadow.adoptedStyleSheets = [styles];
  controls = document.createElement('div');
  dots = document.createElement('div');
  shadow.append(controls, dots);
  document.documentElement.append(markHost);
}
function closeControls() {
  activeHit = null;
  controls?.replaceChildren();
  CSS.highlights?.delete('paperlens-resize');
}
// Only measure visible note anchors while scrolling. Keep the buttons stable
// so a scroll or a layout change doesn't discard keyboard focus.
const visibleDots = new Set();
let dotObserver;
function resetDots() {
  dotObserver?.disconnect();
  visibleDots.clear();
  dots?.replaceChildren();
  const ids = new Set(annotations.filter((item) => item.hasNote).map((item) => item.id));
  if (!ids.size) return;
  ensureControls();
  const groups = new Map();
  dotObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      for (const marker of groups.get(entry.target) || []) {
        if (entry.isIntersecting) visibleDots.add(marker);
        else {
          visibleDots.delete(marker);
          marker.button.hidden = true;
        }
      }
    }
    refreshDots();
  });
  for (const { id, range } of locations) {
    if (!ids.has(id)) continue;
    const target = range.startContainer.parentElement;
    if (!target) continue;
    const button = document.createElement('button');
    button.hidden = true;
    button.className = 'dot';
    button.title = 'Open margin note';
    button.onclick = (e) => {
      if (e.isTrusted)
        ipcRenderer.send('webpage:interaction', {
          type: 'annotation',
          id,
          point: passagePoint(range),
        });
    };
    dots.append(button);
    if (!groups.has(target)) {
      groups.set(target, []);
      dotObserver.observe(target);
    }
    groups.get(target).push({ range, button });
  }
}
function refreshDots() {
  if (dotFrame || !visibleDots.size) return;
  dotFrame = requestAnimationFrame(() => {
    dotFrame = null;
    const positions = Array.from(visibleDots, ({ range, button }) => ({
      button,
      top: range.getBoundingClientRect().top,
    }));
    for (const { button, top } of positions) {
      button.hidden = top < 0 || top >= innerHeight;
      button.style.top = top + 'px';
    }
  });
}
function showControls(hit) {
  clearHover(true);
  ensureControls();
  closeControls();
  activeHit = hit;
  const { range, id } = hit;
  const rect = range.getBoundingClientRect();
  const palette = document.createElement('aside');
  palette.style.left = Math.max(6, Math.min(rect.left, innerWidth - 108)) + 'px';
  palette.style.top =
    (rect.top > 54 ? rect.top - 52 : Math.min(innerHeight - 44, rect.bottom + 14)) + 'px';
  const color = annotations.find((a) => a.id === id)?.color;
  for (const [name, hex] of Object.entries({
    yellow: '#f2cc55',
    green: '#66cd97',
    blue: '#70b2ee',
  })) {
    const swatch = document.createElement('button');
    swatch.title = 'Change highlight to ' + name;
    swatch.setAttribute('aria-pressed', String(color === name));
    swatch.style.background = hex;
    swatch.onclick = (e) => {
      if (!e.isTrusted) return;
      if (color !== name)
        ipcRenderer.send('webpage:interaction', { type: 'mark-change', id, color: name });
      closeControls();
    };
    palette.append(swatch);
  }
  controls.append(palette);
  const edges = [true, false].map((start) => {
    const edge = document.createElement('button');
    edge.title = start ? 'Resize highlight start' : 'Resize highlight end';
    edge.className = 'edge';
    let next;
    edge.onpointerdown = (e) => {
      if (!e.isTrusted || e.button !== 0) return;
      e.preventDefault();
      edge.setPointerCapture(e.pointerId);
      for (const handle of edges) handle.style.pointerEvents = 'none';
      palette.style.display = 'none';
    };
    edge.onpointermove = (e) => {
      if (!e.isTrusted || !edge.hasPointerCapture(e.pointerId)) return;
      const point = document.caretPositionFromPoint(e.clientX, e.clientY);
      const node = point?.offsetNode;
      if (node?.nodeType !== Node.TEXT_NODE || !document.body.contains(node)) return;
      let offset = point.offset;
      const part = segmenter.segment(node.data).containing(offset);
      if (!e.altKey && part?.isWordLike && offset !== part.index)
        offset = start ? part.index : part.index + part.segment.length;
      const candidate = range.cloneRange();
      if (start) candidate.setStart(node, offset);
      else candidate.setEnd(node, offset);
      if (candidate.collapsed) return;
      const text = candidate.toString().replace(/\s+/g, ' ').trim();
      if (!text || text.length > 1800) return;
      next = { range: candidate, text };
      CSS.highlights.set('paperlens-resize', new Highlight(candidate));
      place(candidate);
    };
    edge.onpointercancel = closeControls;
    edge.onpointerup = (e) => {
      if (!e.isTrusted || !edge.hasPointerCapture(e.pointerId)) return;
      if (next)
        ipcRenderer.send('webpage:interaction', {
          type: 'mark-change',
          id,
          text: next.text,
          anchor: passageAnchor(next),
        });
      closeControls();
    };
    controls.append(edge);
    return edge;
  });
  function place(current) {
    const lines = [...current.getClientRects()].filter((line) => line.width > 0);
    if (!lines.length) return;
    edges[0].style.left = lines[0].left + 'px';
    edges[0].style.top = lines[0].top + 'px';
    edges[1].style.left = lines.at(-1).right + 'px';
    edges[1].style.top = lines.at(-1).bottom + 'px';
  }
  place(range);
}
window.addEventListener('click', (event) => {
  if (
    !event.isTrusted ||
    event.detail !== 1 ||
    event.target === markHost ||
    event.target.closest?.('a,button,input,textarea') ||
    !getSelection()?.isCollapsed
  )
    return;
  const hit = hitAt(event);
  if (hit) showControls(hit);
});
window.addEventListener(
  'pointerdown',
  (event) => {
    if (activeHit && event.target !== markHost) closeControls();
  },
  true,
);
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeControls();
});
function refreshControls() {
  if (activeHit) closeControls();
  refreshDots();
}
window.addEventListener('resize', refreshControls);
window.addEventListener('scroll', refreshControls, { capture: true, passive: true });

document.addEventListener('selectstart', () => {
  previousSelection = '';
});
window.addEventListener('mouseup', (event) => {
  if (event.isTrusted && event.button === 0 && event.target !== host && event.target !== markHost)
    setTimeout(() => selection(!event.altKey), 0);
});
window.addEventListener('keyup', (event) => {
  if (!event.isTrusted) return;
  if (
    event.key.startsWith('Arrow') ||
    event.key === 'Shift' ||
    ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a')
  ) {
    selection();
  }
});
window.addEventListener(
  'mousemove',
  (event) => {
    if (hoverFrame) {
      cancelAnimationFrame(hoverFrame);
    }
    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = undefined;
      if (pending || activeHit || event.buttons) return;
      const hit = hitAt(event);
      const id = hit?.id || '';
      if (id !== hovered) {
        hovered = id;
        const rect = hit?.range.getBoundingClientRect();
        ipcRenderer.send('webpage:interaction', {
          type: 'hover',
          id,
          x: event.clientX,
          left: rect?.left,
          right: rect?.right,
          top: rect?.top,
          bottom: rect?.bottom,
        });
      }
    });
  },
  { passive: true },
);
function clearHover(immediate = false) {
  if (hoverFrame) {
    cancelAnimationFrame(hoverFrame);
    hoverFrame = undefined;
  }
  if (hovered) {
    hovered = '';
    ipcRenderer.send('webpage:interaction', { type: 'hover', id: '', immediate });
  }
}
window.addEventListener('mouseout', (event) => {
  if (!event.relatedTarget) {
    clearHover();
  }
});
window.addEventListener('pointerdown', () => clearHover(true), true);
window.addEventListener('scroll', () => clearHover(true), { passive: true, capture: true });
function editAtPointer(event) {
  if (!event.isTrusted || event.target === host || event.target === markHost) return;
  closeControls();
  const hit = hitAt(event);
  if (!hit) return;
  event.preventDefault();
  event.stopPropagation();
  dismiss();
  clearHover(true);
  window.getSelection()?.removeAllRanges();
  ipcRenderer.send('webpage:interaction', {
    type: 'annotation',
    id: hit.id,
    ai: event.type === 'contextmenu',
    point: passagePoint(hit.range),
  });
}
window.addEventListener('dblclick', editAtPointer, true);
window.addEventListener('contextmenu', editAtPointer, true);
window.addEventListener('DOMContentLoaded', applyAnnotations);
const watchPage = () => {
  if (!document.body) {
    return;
  }
  new MutationObserver((records) => {
    cachedIndex = undefined;
    if (!annotations.length) {
      return;
    }
    // Native Ranges move with the DOM. Only repair a mark if its own text changed
    // or was removed; animated widgets elsewhere must not trigger a full scan.
    const damaged = locations.some(
      ({ range, quote }) =>
        !range.startContainer.isConnected ||
        !range.endContainer.isConnected ||
        (records.some((record) => range.intersectsNode(record.target)) &&
          normalize(range.toString()).trim() !== quote),
    );
    let missingQuotes;
    if (locations.length < annotations.length) {
      missingQuotes = annotations
        .filter((item) => !locations.some((location) => location.id === item.id))
        .map((item) => normalize(item.text).trim().slice(0, 40));
    } else {
      missingQuotes = [];
    }
    const missing =
      missingQuotes.length &&
      records.some((record) => {
        const getRecordTypeCharacterData = () => {
          if (record.type === 'characterData') {
            return [record.target];
          }
          return Array.from(record.addedNodes);
        };
        return getRecordTypeCharacterData().some((node) => {
          const text = normalize(node.textContent || '');
          return missingQuotes.some((quote) => quote && text.includes(quote));
        });
      });
    if (!damaged && !missing) {
      return;
    }
    clearTimeout(refresh);
    refresh = setTimeout(applyAnnotations, 500);
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
};
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', watchPage);
} else {
  watchPage();
}
