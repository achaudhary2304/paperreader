import React, { useEffect, useRef, useState } from 'react';
import FloatingPreview from './FloatingPreview.jsx';

// Render only the selected rectangle. The source page may be evicted while reading.
export default function PinnedRegion({ pdf, pin, onClose }) {
  const canvas = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let task,
      closed = false;
    setFailed(false);
    async function paint() {
      const page = await pdf.getPage(pin.page);
      if (closed) return;
      const { x, y, w, h } = pin.rect;
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(5, 2048 / (w * base.width), 1536 / (h * base.height));
      const viewport = page.getViewport({ scale });
      const target = canvas.current;
      target.width = Math.ceil(viewport.width * w);
      target.height = Math.ceil(viewport.height * h);
      task = page.render({
        canvas: target,
        canvasContext: target.getContext('2d'),
        viewport,
        transform: [1, 0, 0, 1, -x * viewport.width, -y * viewport.height],
      });
      await task.promise;
    }
    paint().catch(() => {
      if (!closed) setFailed(true);
    });
    return () => {
      closed = true;
      task?.cancel();
    };
  }, [pdf, pin]);
  return (
    <FloatingPreview
      className="citation-preview pinned-region"
      label={'Pinned region on page ' + pin.page}
      savedBounds={pin.bounds}
      role="region"
    >
      <header>
        <strong>Pinned · Page {pin.page}</strong>
        <button className="icon-button" aria-label="Unpin region" onClick={onClose}>
          Close
        </button>
      </header>
      {failed ? (
        <p role="alert">Could not render this region.</p>
      ) : (
        <canvas ref={canvas} aria-label="Pinned PDF region" />
      )}
    </FloatingPreview>
  );
}
