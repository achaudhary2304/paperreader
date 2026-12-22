import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Grip } from 'lucide-react';

const margin = 8;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function fit(bounds, keepPosition = false) {
  const width = Math.max(1, window.innerWidth - margin * 2);
  const height = Math.max(1, window.innerHeight - margin * 2);
  const minWidth = Math.min(320, width);
  const minHeight = Math.min(250, height);
  const fittingWidth = clamp(bounds.width, minWidth, width);
  const fittingHeight = clamp(bounds.height, minHeight, height);
  const left = clamp(
    bounds.left,
    margin,
    margin + width - (keepPosition ? minWidth : fittingWidth),
  );
  const top = clamp(
    bounds.top,
    margin,
    margin + height - (keepPosition ? minHeight : fittingHeight),
  );
  return {
    left,
    top,
    width: Math.min(fittingWidth, margin + width - left),
    height: Math.min(fittingHeight, margin + height - top),
  };
}

function move(bounds, dx, dy) {
  return {
    ...bounds,
    left: clamp(bounds.left + dx, margin, window.innerWidth - margin - bounds.width),
    top: clamp(bounds.top + dy, margin, window.innerHeight - margin - bounds.height),
  };
}

export default function FloatingPreview({
  className,
  role = 'dialog',
  label,
  initialWidth,
  initialHeight,
  anchorBounds,
  savedBounds,
  onInteract,
  children,
}) {
  const [bounds, setBounds] = useState(() => {
    if (savedBounds.current) return fit(savedBounds.current);
    const width = Math.min(initialWidth, window.innerWidth - margin * 2);
    const height = Math.min(initialHeight, window.innerHeight - margin * 2);
    return fit({
      width,
      height,
      left: Math.round((window.innerWidth - width) / 2),
      top: Math.round((window.innerHeight - height) / 2),
    });
  });
  const panel = useRef(null);
  const drag = useRef(null);

  useLayoutEffect(() => {
    const previousFocus = document.activeElement;
    const element = panel.current;
    if (!anchorBounds && role === 'dialog') element.focus();
    const resize = () => setBounds(fit);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (element.contains(document.activeElement) && previousFocus?.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (!anchorBounds) savedBounds.current = bounds;
  }, [anchorBounds, bounds, savedBounds]);

  function start(event) {
    if (event.button !== 0 || drag.current) return;
    const resizing = Boolean(event.target.closest('.floating-preview-resize'));
    const dragging = event.target.closest('header') && !event.target.closest('button');
    if (!resizing && !dragging) return;

    const startBounds = anchorBounds || bounds;
    drag.current = {
      bounds: startBounds,
      x: event.clientX,
      y: event.clientY,
      resizing,
      pointerId: event.pointerId,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setBounds(startBounds);
    onInteract?.();
    event.preventDefault();
  }

  function adjust(startBounds, dx, dy, resizing) {
    if (resizing) {
      return fit(
        { ...startBounds, width: startBounds.width + dx, height: startBounds.height + dy },
        true,
      );
    }
    return move(startBounds, dx, dy);
  }

  function onPointerMove(event) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    setBounds(
      adjust(active.bounds, event.clientX - active.x, event.clientY - active.y, active.resizing),
    );
  }

  function onKeyDown(event) {
    const resizing = event.target.matches('.floating-preview-resize');
    if (!resizing && event.target !== panel.current) return;
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ];
    if (!arrow) return;
    event.preventDefault();
    const step = event.shiftKey ? 40 : 16;
    onInteract?.();
    setBounds((value) => adjust(anchorBounds || value, arrow[0] * step, arrow[1] * step, resizing));
  }

  return createPortal(
    <section
      className={`${className} floating-preview`}
      style={anchorBounds || bounds}
      ref={panel}
      role={role}
      aria-label={label}
      aria-description="Use the arrow keys to move the preview."
      tabIndex={0}
      onPointerDown={start}
      onPointerMove={onPointerMove}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={onKeyDown}
    >
      {children}
      <button
        type="button"
        className="floating-preview-resize"
        aria-label="Resize preview with arrow keys"
        title="Drag to resize"
      >
        <Grip size={15} aria-hidden="true" />
      </button>
    </section>,
    document.body,
  );
}
