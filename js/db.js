/**
 * IndexedDB ラッパー
 * - words: スプレッドシートのローカルキャッシュ
 * - meta: last_sync_at, gas_url, api_token などの設定・状態
 * - dirty: GASへ未送信の更新単語ID
 */

const DB_NAME = 'VocabFlowDB';
const DB_VERSION = 1;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('words')) {
        db.createObjectStore('words', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('dirty')) {
        db.createObjectStore('dirty', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(storeNames, mode = 'readonly') {
  return openDB().then((db) => db.transaction(storeNames, mode));
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllWords() {
  const t = await tx('words', 'readonly');
  const all = await reqToPromise(t.objectStore('words').getAll());
  return all.filter((w) => !w.is_deleted);
}

export async function clearAllWords() {
  const t = await tx('words', 'readwrite');
  t.objectStore('words').clear();
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export async function putWords(items) {
  if (!items || items.length === 0) return;
  const t = await tx('words', 'readwrite');
  const store = t.objectStore('words');
  for (const item of items) {
    store.put(item);
  }
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export async function updateWordLocal(wordObj) {
  const t = await tx(['words', 'dirty'], 'readwrite');
  t.objectStore('words').put(wordObj);
  t.objectStore('dirty').put({ id: wordObj.id });
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export async function getDirtyWords() {
  const t = await tx(['words', 'dirty'], 'readonly');
  const dirtyKeys = await reqToPromise(t.objectStore('dirty').getAll());
  if (dirtyKeys.length === 0) return [];
  const wordsStore = t.objectStore('words');
  const results = [];
  for (const { id } of dirtyKeys) {
    const item = await reqToPromise(wordsStore.get(id));
    if (item) results.push(item);
  }
  return results;
}

export async function clearDirtyIds(ids) {
  if (!ids || ids.length === 0) return;
  const t = await tx('dirty', 'readwrite');
  const store = t.objectStore('dirty');
  for (const id of ids) {
    store.delete(id);
  }
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export async function getMeta(key) {
  const t = await tx('meta', 'readonly');
  const res = await reqToPromise(t.objectStore('meta').get(key));
  return res ? res.value : null;
}

export async function setMeta(key, value) {
  const t = await tx('meta', 'readwrite');
  t.objectStore('meta').put({ key, value });
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}
