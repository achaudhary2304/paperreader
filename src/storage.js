import { openDB } from 'idb';

async function withDb(operation) {
  const db = await openDB('paperlens-files', 3, {
    upgrade(db) {
      for (const name of ['pdfs', 'images', 'paperText']) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    },
  });
  try {
    return await operation(db);
  } finally {
    db.close();
  }
}

export const savePdf = (id, blob) => withDb((db) => db.put('pdfs', blob, id));
export const getPdf = (id) => withDb((db) => db.get('pdfs', id));
export const deletePdf = (id) =>
  withDb(async (db) => {
    // A document and its extracted text must disappear together.
    const tx = db.transaction(['pdfs', 'paperText'], 'readwrite');
    await Promise.all([
      tx.objectStore('pdfs').delete(id),
      tx.objectStore('paperText').delete(id),
      tx.done,
    ]);
  });

export const saveImage = (id, blob) => withDb((db) => db.put('images', blob, id));
export const getImage = (id) => withDb((db) => db.get('images', id));
export const deleteImage = (id) => withDb((db) => db.delete('images', id));
export const savePaperText = (id, value) => withDb((db) => db.put('paperText', value, id));
export const getPaperText = (id) => withDb((db) => db.get('paperText', id));
