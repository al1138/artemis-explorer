/**
 * Browser storage for the library (IndexedDB for the banks, localStorage for
 * the small tab-to-bank map). Not unit-tested: verify via `npm run dev`.
 *
 * A machine's eight banks weigh about 7 MB as JSON, more than localStorage
 * accepts, hence IndexedDB.
 */
import type { LibraryBank, Workspace } from './library';

const DB_NAME = 'artemis-explorer';
const STORE = 'banks';
const WORKSPACE_KEY = 'artemis-explorer.workspace';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function loadBanks(): Promise<LibraryBank[]> {
  return run('readonly', store => store.getAll() as IDBRequest<LibraryBank[]>);
}

export async function saveBank(bank: LibraryBank): Promise<void> {
  await run('readwrite', store => store.put(bank));
}

export async function removeBank(id: string): Promise<void> {
  await run('readwrite', store => store.delete(id));
}

export function loadWorkspace(): Workspace {
  try {
    return JSON.parse(localStorage.getItem(WORKSPACE_KEY) ?? '{}') as Workspace;
  } catch {
    return {};
  }
}

export function saveWorkspace(workspace: Workspace): void {
  try { localStorage.setItem(WORKSPACE_KEY, JSON.stringify(workspace)); } catch { /* storage unavailable */ }
}

/** Ask the browser not to evict the library when disk space runs low. */
export function requestPersistence(): void {
  void navigator.storage?.persist?.().catch(() => false);
}
