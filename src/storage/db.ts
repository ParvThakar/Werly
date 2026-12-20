import {
  DB_MIGRATIONS,
  WERLY_DB_NAME,
  WERLY_DB_VERSION,
} from "./migrations";
import { classifyDomError, StorageError } from "./storage-errors";

export interface ScreenshotRecord {
  storageKey: string;
  snapshotId: string;
  mimeType: string;
  blob: Blob;
  byteSize: number;
  createdAt: string;
}

/**
 * Opens the local versioned IndexedDB database and runs pending migrations.
 */
export function openWerlyDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(
      new StorageError(
        "UNAVAILABLE",
        "IndexedDB is unavailable in this browser context.",
      ),
    );
  }

  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(WERLY_DB_NAME, WERLY_DB_VERSION);
    } catch (error) {
      reject(classifyDomError(error, "Could not open local database."));
      return;
    }

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const tx = request.transaction;
      if (!tx) return;
      const oldVersion = event.oldVersion || 0;
      for (const migration of DB_MIGRATIONS) {
        if (migration.version > oldVersion) {
          migration.upgrade(db, tx);
        }
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        classifyDomError(request.error, "Failed to open Werly local database."),
      );
    request.onblocked = () =>
      reject(
        new StorageError(
          "TRANSACTION_FAILED",
          "Database upgrade is blocked by another open Werly view. Close duplicate panels and retry.",
        ),
      );
  });
}

export function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(classifyDomError(req.error, "IndexedDB request failed."));
  });
}

export function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(classifyDomError(tx.error, "IndexedDB transaction failed."));
    tx.onabort = () =>
      reject(
        classifyDomError(tx.error, "IndexedDB transaction was aborted."),
      );
  });
}
