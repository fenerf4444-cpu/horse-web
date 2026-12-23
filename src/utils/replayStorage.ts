import { SavedRaceReplay } from '../types/game';

const DB_NAME = 'hipodrom_legends_replays_v1';
const DB_VERSION = 1;
const STORE_NAME = 'replays';
const MAX_SAVED_REPLAYS = 20;

function openReplayDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveRaceReplay10s(replay: SavedRaceReplay): Promise<boolean> {
  const db = await openReplayDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(replay);

      // Prune oldest replays cleanly if exceeding quota count
      const idx = store.index('createdAt');
      const allKeysReq = idx.getAllKeys();
      allKeysReq.onsuccess = () => {
        const keys = allKeysReq.result;
        if (keys.length > MAX_SAVED_REPLAYS) {
          const excess = keys.length - MAX_SAVED_REPLAYS;
          for (let i = 0; i < excess; i++) {
            store.delete(keys[i]);
          }
        }
      };

      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadRaceReplay10s(id: string): Promise<SavedRaceReplay | null> {
  const db = await openReplayDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as SavedRaceReplay | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteRaceReplay10s(id: string): Promise<void> {
  const db = await openReplayDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
