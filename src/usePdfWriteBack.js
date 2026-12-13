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

function preparePdfWrite(blob, changes, removed) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./pdfWriteBack.worker.js', import.meta.url), {
      type: 'module',
    });
    const dispose = () => {
      clearTimeout(timeout);
      worker.terminate();
    };
    const timeout = setTimeout(() => {
      dispose();
      reject(new Error('Preparing the PDF took too long.'));
    }, 30000);
    worker.onmessage = ({ data }) => {
      if (data?.type !== 'pdf-write-result') return;
      dispose();
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = (event) => {
      dispose();
      reject(new Error(event.message || 'Could not start the PDF save worker.'));
    };
    worker.onmessageerror = () => {
      dispose();
      reject(new Error('Could not read the PDF save result.'));
    };
    worker.postMessage({ blob, changes, removed });
  });
}

export function usePdfWriteBack() {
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
      try {
        const blob = await getPdf(docId);
        if (!blob) throw new Error('Refresh the computer folder to load this PDF.');
        const additions = [];
        const deletions = [];
        for (const { item, deleted } of snapshot.values()) {
          if (deleted) deletions.push(item);
          else additions.push(item);
        }
        const { expectedHash, updated } = await preparePdfWrite(blob, additions, deletions);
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
      }
    });
    writes.current.set(docId, write);
    void write.finally(() => {
      if (writes.current.get(docId) === write) writes.current.delete(docId);
    });
  }

  return { enabled, errors, save, setPreference };
}
