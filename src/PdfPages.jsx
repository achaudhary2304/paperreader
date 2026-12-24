import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { renderHighlightSvg } from 'textglide';
import { attachGlide } from './pdfGlide.js';
import NoteIndicators from './NoteIndicators.jsx';
import { Page } from 'react-pdf';
import { highlightText } from './pdfTextHighlights.js';
import { memoAnnotationPage, usesAnnotationRects } from './pdfAnnotationRects.js';
import { usePageWindow } from './usePageWindow.js';
import { renderScale } from './pageWindow.js';
const EMPTY_ANNOTATIONS = [];

const SavedHighlight = React.memo(function SavedHighlight({ item, width, height }) {
  const { path, viewBox } = renderHighlightSvg(
    item.rects.map(({ x, y, w, h }) => ({ x, y, width: w, height: h })),
    { width, height },
  );
  return (
    <svg
      className={`pdf-highlight annotation-${item.color || 'yellow'}`}
      viewBox={viewBox}
      preserveAspectRatio="none"
    >
      <path d={path} />
    </svg>
  );
});

const PdfPage = memoAnnotationPage(function PdfPage({
  number,
  glide,
  total,
  width,
  ratio,
  visible,
  searchQuery,
  matching,
  focusQuote,
  annotations,
  onTextReady,
  onReference,
  managedPdfIds,
}) {
  const renderVisible = () => {
    if (visible) {
      return (
        <Page
          pageNumber={number}
          devicePixelRatio={renderScale(width, pageRatio, window.devicePixelRatio)}
          width={width}
          renderTextLayer
          renderAnnotationLayer
          onLoadSuccess={(page) => {
            loadedPage.current = page;
            const viewport = page.getViewport({ scale: 1 });
            setPageRatio(viewport.height / viewport.width);
          }}
          onRenderSuccess={clearSnapshot}
          onGetTextSuccess={rememberText}
          onRenderTextLayerSuccess={onTextLayerRendered}
          onRenderAnnotationLayerSuccess={hideManagedPdfOverlays}
          loading={
            <div className="page-placeholder" style={{ height: Math.ceil(width * pageRatio) }}>
              <span className="spinner" />
              Rendering page {number}…
            </div>
          }
        />
      );
    }
    return (
      <div className="page-placeholder" style={{ height: Math.ceil(width * pageRatio) }}>
        Page {number}
      </div>
    );
  };

  const element = useRef(null);
  const content = useRef(null);
  const rememberText = useCallback(({ items, styles }) => {
    // PDF.js skips empty strings when appending spans.
    content.current = { items: items.filter((item) => item.str), styles };
  }, []);
  const loadedPage = useRef(null);
  const referenceTimer = useRef(null);
  const clearSnapshot = useCallback(
    () => element.current?.querySelector('.zoom-snapshot')?.remove(),
    [],
  );

  const [pageRatio, setPageRatio] = useState(ratio);
  useEffect(() => {
    if (!visible) loadedPage.current = null;
  }, [visible]);
  const hideManagedPdfOverlays = useCallback(() => {
    if (!element.current || !managedPdfIds?.size) return;
    for (const section of element.current.querySelectorAll(
      '.annotationLayer section[data-annotation-id]',
    )) {
      const popupTargets = (section.getAttribute('aria-controls') || '').split(',');
      const managed =
        managedPdfIds.has(section.dataset.annotationId) ||
        popupTargets.some((target) => managedPdfIds.has(target.replace(/^pdfjs_internal_id_/, '')));
      section.toggleAttribute('data-paperreader-managed', managed);
    }
  }, [managedPdfIds]);
  useEffect(() => {
    if (visible) hideManagedPdfOverlays();
  }, [hideManagedPdfOverlays, visible]);
  const lastTextMarkup = useRef(null);
  const unregister = useRef(null);
  useLayoutEffect(
    () => () => {
      unregister.current?.();
      unregister.current = null;
      content.current = null;
    },
    [glide, visible, width],
  );
  const textReady = useCallback(
    (rendered = false) => {
      if (!element.current) return;
      const query = matching ? searchQuery : focusQuote;
      const legacy = annotations.filter(
        (item) =>
          !usesAnnotationRects(item) &&
          !item.embedded &&
          ['Highlight', 'Comment'].includes(item.kind),
      );
      const previous = lastTextMarkup.current;
      if (
        rendered ||
        previous?.query !== query ||
        previous.legacy.length !== legacy.length ||
        legacy.some((item, index) => item !== previous.legacy[index])
      ) {
        highlightText(element.current, query, legacy);
        lastTextMarkup.current = { query, legacy };
      }
      if (glide && (rendered || !unregister.current || previous !== lastTextMarkup.current)) {
        const pageElement = element.current.querySelector('.react-pdf__Page');
        const textLayer = pageElement?.querySelector('.react-pdf__Page__textContent');
        if (textLayer?.querySelector('span')) {
          unregister.current?.();
          unregister.current = glide.registerPage({
            ...content.current,
            page: number,
            pageElement,
            textLayer,
            canvas: pageElement.querySelector('canvas'),
          });
        }
      }
      onTextReady(number);
    },
    [glide, matching, searchQuery, focusQuote, annotations, number, onTextReady],
  );
  // React-PDF rebuilds its text layer when this render callback changes identity.
  const textReadyRef = useRef(textReady);
  useLayoutEffect(() => {
    textReadyRef.current = textReady;
  }, [textReady]);
  const onTextLayerRendered = useCallback(() => textReadyRef.current(true), []);
  useEffect(() => {
    if (visible) textReady();
  }, [textReady, visible]);
  useEffect(() => () => clearTimeout(referenceTimer.current), []);
  const previewReference = (event) => {
    const anchor = event.target.closest?.('.linkAnnotation a');
    if (!anchor || anchor.contains(event.relatedTarget)) {
      return;
    }
    clearTimeout(referenceTimer.current);
    referenceTimer.current = setTimeout(async () => {
      const links = await loadedPage.current?.getAnnotations().catch(() => []);
      const id = anchor.closest('[data-annotation-id]')?.dataset.annotationId;
      const link = links?.find((item) => item.id === id);
      if (link?.dest && anchor.matches(':hover')) {
        onReference?.({ dest: link.dest, anchor });
      }
    }, 500);
  };
  return (
    <section
      ref={element}
      className="pdf-page-block"
      data-pdf-page={number}
      style={{ width }}
      aria-label={`PDF page ${number}`}
      onMouseOver={previewReference}
      onMouseOut={(event) => {
        if (event.target.closest?.('.linkAnnotation a')) {
          clearTimeout(referenceTimer.current);
        }
      }}
    >
      <div className="pdf-page-frame" style={{ minHeight: Math.ceil(width * pageRatio) }}>
        {renderVisible()}
        {visible && <NoteIndicators annotations={annotations} />}
        {visible && annotations.some(usesAnnotationRects) && (
          <div className="pdf-markup-layer" aria-hidden="true">
            {annotations.filter(usesAnnotationRects).map((item) => (
              <SavedHighlight key={item.id} item={item} width={width} height={width * pageRatio} />
            ))}
            {/* Keep per-line anchors for note placement and resizing. */}
            {annotations.filter(usesAnnotationRects).flatMap((item) =>
              item.rects.map((rect, index) => (
                <span
                  key={`${item.id}:${index}`}
                  className={`pdf-markup-rect annotation-${item.color || 'yellow'}`}
                  data-annotation-id={item.id}
                  style={{
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.w * 100}%`,
                    height: `${rect.h * 100}%`,
                  }}
                />
              )),
            )}
          </div>
        )}
        {visible &&
          annotations
            .filter((item) => (item.embedded || item.pdfName) && item.kind !== 'Region')
            .flatMap((item) =>
              item.rects.map((rect, index) => (
                <span
                  key={`${item.id}:${index}`}
                  className="embedded-annotation-hit"
                  data-annotation-id={item.id}
                  style={{
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.w * 100}%`,
                    height: `${rect.h * 100}%`,
                  }}
                />
              )),
            )}
        {visible &&
          annotations
            .filter((item) => item.kind === 'Region')
            .flatMap((item) =>
              item.rects.map((rect, index) => {
                const getItemEmbeddedClassName = () => {
                  if (item.embedded) {
                    return ' embedded-annotation-hit';
                  }
                  return '';
                };
                return (
                  <span
                    key={`${item.id}:${index}`}
                    className={`figure-region${getItemEmbeddedClassName()}`}
                    data-annotation-id={item.id}
                    style={{
                      left: `${rect.x * 100}%`,
                      top: `${rect.y * 100}%`,
                      width: `${rect.w * 100}%`,
                      height: `${rect.h * 100}%`,
                    }}
                  />
                );
              }),
            )}
      </div>
      <div className="pdf-page-label">
        {number} / {total}
      </div>
    </section>
  );
});

function PdfPages({
  total,
  width,
  ratio,
  scrollRoot,
  onSelect,
  hasSelection,
  searchQuery,
  matchingPages,
  evidenceFocus,
  annotationsByPage,
  onTextReady,
  onReference,
  managedPdfIds,
}) {
  const [glide, setGlide] = useState(null);
  useEffect(() => {
    const { controller, dispose } = attachGlide(scrollRoot.current, onSelect);
    setGlide(controller);
    return dispose;
  }, [scrollRoot, onSelect]);
  useEffect(() => {
    if (!hasSelection && glide?.getSelection() && !glide.getSelection().isDragging) glide.clear();
  }, [hasSelection, glide]);
  const mounted = usePageWindow(scrollRoot, total, width, ratio);
  return (
    <>
      {Array.from({ length: total }, (_, index) => {
        const getEvidenceFocusPageIndexFocusQuote = () => {
          if (evidenceFocus?.page === index + 1) {
            return evidenceFocus.quote;
          }
          return '';
        };
        return (
          <PdfPage
            key={index + 1}
            glide={glide}
            number={index + 1}
            total={total}
            width={width}
            ratio={ratio}
            visible={mounted.has(index + 1)}
            searchQuery={searchQuery}
            matching={matchingPages.has(index + 1)}
            focusQuote={getEvidenceFocusPageIndexFocusQuote()}
            annotations={annotationsByPage[index + 1] || EMPTY_ANNOTATIONS}
            onTextReady={onTextReady}
            onReference={onReference}
            managedPdfIds={managedPdfIds}
          />
        );
      })}
    </>
  );
}

export default React.memo(PdfPages);
