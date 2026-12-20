export const WERLY_DB_NAME = "werly_local_db";
export const WERLY_DB_VERSION = 1;

export const STORE_SNAPSHOTS = "snapshots";
export const STORE_SCREENSHOTS = "screenshots";
export const STORE_COMPARISONS = "comparisons";

export interface Migration {
  version: number;
  upgrade: (db: IDBDatabase, tx: IDBTransaction) => void;
}

/**
 * Versioned IndexedDB schema migrations. Add new entries with strictly
 * increasing version numbers rather than mutating existing migrations.
 */
export const DB_MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        const snapshots = db.createObjectStore(STORE_SNAPSHOTS, {
          keyPath: "id",
        });
        snapshots.createIndex("by_domain", "domain", { unique: false });
        snapshots.createIndex("by_capturedAt", "capturedAt", { unique: false });
        snapshots.createIndex("by_normalizedUrl", "normalizedUrl", {
          unique: false,
        });
      }

      if (!db.objectStoreNames.contains(STORE_SCREENSHOTS)) {
        db.createObjectStore(STORE_SCREENSHOTS, { keyPath: "storageKey" });
      }

      if (!db.objectStoreNames.contains(STORE_COMPARISONS)) {
        const comparisons = db.createObjectStore(STORE_COMPARISONS, {
          keyPath: "id",
        });
        comparisons.createIndex("by_createdAt", "createdAt", { unique: false });
      }
    },
  },
];
