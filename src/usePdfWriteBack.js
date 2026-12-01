import { useRef, useState } from 'react';
import { getPdf, savePdf } from './storage.js';

const preferenceKey = 'paperlens:pdfWriteBack';

function loadPreferences() {
  try {
    return JSON.parse(localStorage.getItem(preferenceKey)) || {};
  } catch {
    return {};
  }
}

export function usePdfWriteBack(pdfjs) {
  const [enabled, setEnabled] = useState(loadPreferences);
  const [errors, setErrors] = useState({});
  const pending = useRef(new Map());
  const writes = useRef(new Map());

  function setPreference(docId, value) {
    const preferences = { ...enabled, [docId]: value };
    localStorage.setItem(preferenceKey, JSON.stringify(preferences));
    setEnabled(preferences);
  }

  function save(docId, changes = [], removed = []) {
    if (!pending.current.has(docId)) pending.current.set(docId, new Map());
    const operations = pending.current.get(docId);
    for (const item of changes) operations.set(item.id, { item, deleted: false });
    for (const item of removed) operations.set(item.id, { item, deleted: true });
    const previous = writes.current.get(docId) || Promise.resolve();
    const write = previous.then(async () => {
      if (!operations.size) return;
      const snapshot = new Map(operations);
      let loading;
      try {
        const blob = await getPdf(docId);
        if (!blob) throw new Error('Refresh the computer folder to load this PDF.');
        const bytes = await blob.arrayBuffer();
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const expectedHash = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join(
          '',
        );
        const { createAnnotatedPdf } = await import('./annotatedPdf.js');
        const additions = [];
        const deletions = [];
        for (const { item, deleted } of snapshot.values()) {
          if (deleted) deletions.push(item);
          else additions.push(item);
        }
        const source = {
          async getPage(number) {
            loading ||= pdfjs.getDocument({ data: bytes.slice(0) });
            return (await loading.promise).getPage(number);
          },
        };
        const updated = await createAnnotatedPdf(bytes, source, additions, {
          writeBack: true,
          removed: deletions,
        });
        await window.paperlensDesktop.writeLibraryPdf(docId, expectedHash, updated);
        for (const [id, operation] of snapshot) {
          if (operations.get(id) === operation) operations.delete(id);
        }
        await savePdf(docId, new Blob([updated], { type: 'application/pdf' }));
        setErrors((current) => ({ ...current, [docId]: '' }));
      } catch (error) {
        setErrors((current) => ({
          ...current,
          [docId]: error.message || 'Could not save the PDF.',
        }));
      } finally {
        await loading?.destroy().catch(() => {});
      }
    });
    writes.current.set(docId, write);
    void write.finally(() => {
      if (writes.current.get(docId) === write) writes.current.delete(docId);
    });
  }

  return { enabled, errors, save, setPreference };
}
