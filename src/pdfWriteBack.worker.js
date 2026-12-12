import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { createAnnotatedPdf } from './annotatedPdf.js';

GlobalWorkerOptions.workerSrc = workerUrl;

self.onmessage = async ({ data: { blob, changes, removed } }) => {
  let loading;
  try {
    const bytes = await blob.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const expectedHash = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const source = {
      async getPage(number) {
        loading ||= getDocument({ data: bytes.slice(0) });
        return (await loading.promise).getPage(number);
      },
    };
    const updated = await createAnnotatedPdf(bytes, source, changes, { writeBack: true, removed });
    await loading?.destroy();
    loading = undefined;
    self.postMessage({ type: 'pdf-write-result', expectedHash, updated }, [updated.buffer]);
  } catch (error) {
    await loading?.destroy().catch(() => {});
    self.postMessage({
      type: 'pdf-write-result',
      error: error.message || 'Could not prepare the PDF.',
    });
  }
};
