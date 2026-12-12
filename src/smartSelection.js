// Use browser UTF-16 offsets, including for words with combining marks.
const words = new Intl.Segmenter(undefined, { granularity: 'word' });

export function snapOffset(text, offset, start) {
  if (start) offset += text.slice(offset).match(/^\s*/u)[0].length;
  else offset -= text.slice(0, offset).match(/\s*$/u)[0].length;
  const part = words.segment(text).containing(offset);
  if (!part?.isWordLike || offset === part.index || !/\p{L}/u.test(part.segment)) return offset;
  return start ? part.index : part.index + part.segment.length;
}

export function snapSelection(selection) {
  const range = selection.getRangeAt(0);
  const { startContainer: first, endContainer: last, startOffset, endOffset } = range;
  if (first.nodeType !== Node.TEXT_NODE || last.nodeType !== Node.TEXT_NODE) return;
  const start = snapOffset(first.data, startOffset, true);
  const end = snapOffset(last.data, endOffset, false);
  if (first === last && start >= end) return;
  if (start === startOffset && end === endOffset) return;
  const backwards = selection.anchorNode === last && selection.anchorOffset === endOffset;
  if (backwards) selection.setBaseAndExtent(last, end, first, start);
  else selection.setBaseAndExtent(first, start, last, end);
}
