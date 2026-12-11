import { openPdf, searchablePageText } from '../viewer/document-pdf-tools.js';

function openIndex() {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open('docly-offline-library', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files', { keyPath: ['root', 'relative'] }).createIndex('root', 'root');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function records(mode, action) {
  const db = await openIndex();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('files', mode);
      const request = action(transaction.objectStore('files'));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error('The search index could not be updated.'));
    });
  } finally { db.close(); }
}

async function visitFolder(root, visit) {
  await records('readonly', (store) => {
    const cursor = store.index('root').openCursor(root);
    cursor.onsuccess = () => {
      const entry = cursor.result;
      if (entry && visit(entry.value) !== false) entry.continue();
    };
  });
}

export async function cachedFolder(root) {
  const files = [];
  await visitFolder(root, ({ relative, size, modified }) => files.push({ relative, size, modified }));
  return files;
}

export async function forgetFolder(root) {
  await window.electronAPI.removeLibraryFolder(root);
  const old = await cachedFolder(root);
  await records('readwrite', (store) => {
    for (const item of old) store.delete([root, item.relative]);
  });
}

export async function refreshFolder(root, { signal, getWorker, onProgress } = {}) {
  const { files, truncated } = await window.electronAPI.scanLibraryFolder(root);
  const previous = new Map((await cachedFolder(root)).map((item) => [item.relative, item]));
  const seen = new Set();
  const summary = { updated: 0, reused: 0, skipped: 0, partial: 0, truncated };
  for (const [index, file] of files.entries()) {
    signal?.throwIfAborted();
    seen.add(file.relative);
    onProgress?.(file, index, files.length);
    const old = previous.get(file.relative);
    if (old && old.size === file.size && old.modified === file.modified) {
      summary.reused++;
      continue;
    }
    let task;
    try {
      const source = await window.electronAPI.readLibraryPdf(root, file.relative);
      task = openPdf(new Uint8Array(source.bytes));
      const pdf = await task.promise;
      const pages = [];
      let characters = 0;
      let partial = false;
      for (let page = 1; page <= pdf.numPages; page++) {
        signal?.throwIfAborted();
        const text = await searchablePageText(await pdf.getPage(page), getWorker);
        characters += text.length;
        if (characters > 4_000_000) {
          partial = true;
          break;
        }
        if (text) pages.push([page, text]);
      }
      signal?.throwIfAborted();
      await records('readwrite', (store) => store.put({ ...file, root, pages, partial }));
      summary.updated++;
      if (partial) summary.partial++;
    } catch {
      signal?.throwIfAborted();
      summary.skipped++;
      if (old) await records('readwrite', (store) => store.delete([root, file.relative]));
    } finally { if (task) await task.destroy().catch(() => {}); }
  }
  if (!truncated) {
    await records('readwrite', (store) => {
      for (const name of previous.keys()) if (!seen.has(name)) store.delete([root, name]);
    });
  }
  return summary;
}

export async function searchLibrary(roots, query) {
  const needle = query.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!needle) return [];
  const matches = [];
  for (const root of roots) {
    await visitFolder(root, (file) => {
      for (const [pageNum, text] of file.pages) {
        const position = text.toLowerCase().indexOf(needle);
        if (position < 0) continue;
        matches.push({ root, relative: file.relative, pageNum,
          excerpt: text.slice(Math.max(0, position - 55), position + needle.length + 90) });
        if (matches.length === 250) return false;
      }
      return true;
    });
    if (matches.length === 250) break;
  }
  return matches;
}
