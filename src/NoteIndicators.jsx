import React, { useLayoutEffect, useState } from 'react';

export default function NoteIndicators({ annotations, container }) {
  const [positions, setPositions] = useState({});
  useLayoutEffect(() => {
    const root = container?.current;
    if (!root || !annotations.some((item) => item.note?.trim())) return;
    function update() {
      const bounds = root.parentElement.getBoundingClientRect();
      const next = {};
      for (const item of annotations) {
        if (!item.note?.trim()) continue;
        const mark = root.querySelector(`mark[data-annotation-id="${CSS.escape(item.id)}"]`);
        if (mark) next[item.id] = mark.getBoundingClientRect().top - bounds.top;
      }
      setPositions(next);
    }
    const observer = new ResizeObserver(update);
    observer.observe(root);
    return () => observer.disconnect();
  }, [annotations, container]);
  return annotations.map((item) => {
    if (!item.note?.trim()) return null;
    const top = container
      ? positions[item.id]
      : item.rects?.length
        ? item.rects[0].y * 100 + '%'
        : null;
    if (top == null) return null;
    return (
      <button
        key={item.id}
        type="button"
        className="note-indicator"
        style={{ top }}
        data-note-id={item.id}
        aria-label="Open margin note"
        title={item.note}
      />
    );
  });
}
