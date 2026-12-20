import type {
  CapturedSnapshotPreview,
  Snapshot,
} from "../shared/types/snapshot";
import { validateSnapshot } from "../shared/validation/snapshot";
import {
  openWerlyDb,
  requestToPromise,
  transactionDone,
  type ScreenshotRecord,
} from "./db";
import { STORE_SCREENSHOTS, STORE_SNAPSHOTS } from "./migrations";
import { classifyDomError, StorageError } from "./storage-errors";

export type SnapshotSortOption = "newest" | "oldest" | "title" | "domain";

export interface SnapshotFilterOptions {
  query?: string;
  domain?: string;
  sort?: SnapshotSortOption;
}

export interface SnapshotDomainGroup {
  domain: string;
  snapshots: Snapshot[];
}

export interface StorageUsageEstimate {
  usageBytes: number;
  quotaBytes: number;
}

/**
 * Converts a data URL (e.g. PNG screenshot from chrome.tabs.captureVisibleTab)
 * into a binary Blob for efficient IndexedDB storage.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(dataUrl);
  if (!match) {
    throw new StorageError(
      "INVALID_IMAGE",
      "Screenshot data URL is malformed and cannot be stored.",
    );
  }
  const mimeType = match[1] || "image/png";
  const isBase64 = Boolean(match[2]);
  const payload = match[3] || "";

  try {
    if (isBase64) {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mimeType });
    }
    return new Blob([decodeURIComponent(payload)], { type: mimeType });
  } catch (error) {
    throw new StorageError(
      "INVALID_IMAGE",
      "Failed to decode screenshot image bytes.",
      error,
    );
  }
}

export async function saveSnapshot(
  preview: CapturedSnapshotPreview,
): Promise<Snapshot> {
  const validation = validateSnapshot(preview.snapshot);
  if (!validation.valid) {
    throw new StorageError(
      "VALIDATION_ERROR",
      `Snapshot is invalid: ${validation.errors.slice(0, 2).join(" ")}`,
    );
  }

  const snapshot = validation.snapshot;
  const blob = dataUrlToBlob(preview.screenshotDataUrl);
  const screenshotRecord: ScreenshotRecord = {
    storageKey: snapshot.screenshot.storageKey,
    snapshotId: snapshot.id,
    mimeType: snapshot.screenshot.mimeType || blob.type || "image/png",
    blob,
    byteSize: blob.size,
    createdAt: snapshot.capturedAt,
  };

  const db = await openWerlyDb();
  try {
    const tx = db.transaction([STORE_SNAPSHOTS, STORE_SCREENSHOTS], "readwrite");
    const done = transactionDone(tx);
    tx.objectStore(STORE_SNAPSHOTS).put(snapshot);
    tx.objectStore(STORE_SCREENSHOTS).put(screenshotRecord);
    await done;
    return snapshot;
  } catch (error) {
    throw classifyDomError(error, "Failed to save snapshot locally.");
  } finally {
    db.close();
  }
}

export async function getSnapshot(id: string): Promise<Snapshot | null> {
  const db = await openWerlyDb();
  try {
    const tx = db.transaction(STORE_SNAPSHOTS, "readonly");
    const record = await requestToPromise<unknown>(
      tx.objectStore(STORE_SNAPSHOTS).get(id),
    );
    if (!record) return null;
    const validation = validateSnapshot(record);
    if (!validation.valid) {
      throw new StorageError(
        "VALIDATION_ERROR",
        `Stored snapshot "${id}" failed validation: ${validation.errors.slice(0, 2).join(" ")}`,
      );
    }
    return validation.snapshot;
  } finally {
    db.close();
  }
}

export async function getScreenshotBlob(
  storageKey: string,
): Promise<Blob | null> {
  const db = await openWerlyDb();
  try {
    const tx = db.transaction(STORE_SCREENSHOTS, "readonly");
    const record = await requestToPromise<ScreenshotRecord | undefined>(
      tx.objectStore(STORE_SCREENSHOTS).get(storageKey),
    );
    return record?.blob ?? null;
  } finally {
    db.close();
  }
}

export function filterAndSortSnapshots(
  snapshots: Snapshot[],
  options: SnapshotFilterOptions = {},
): Snapshot[] {
  const query = options.query?.trim().toLowerCase() ?? "";
  const domain = options.domain?.trim().toLowerCase() ?? "";
  const sort = options.sort ?? "newest";

  const filtered = snapshots.filter((snap) => {
    if (domain && snap.domain.toLowerCase() !== domain) {
      return false;
    }
    if (!query) return true;
    return (
      snap.title.toLowerCase().includes(query) ||
      snap.url.toLowerCase().includes(query) ||
      snap.domain.toLowerCase().includes(query)
    );
  });

  return [...filtered].sort((a, b) => {
    switch (sort) {
      case "oldest":
        return Date.parse(a.capturedAt) - Date.parse(b.capturedAt);
      case "title":
        return a.title.localeCompare(b.title);
      case "domain":
        return (
          a.domain.localeCompare(b.domain) ||
          Date.parse(b.capturedAt) - Date.parse(a.capturedAt)
        );
      case "newest":
      default:
        return Date.parse(b.capturedAt) - Date.parse(a.capturedAt);
    }
  });
}

export function groupSnapshotsByDomain(
  snapshots: Snapshot[],
): SnapshotDomainGroup[] {
  const map = new Map<string, Snapshot[]>();
  for (const snap of snapshots) {
    const key = snap.domain || "unknown";
    const list = map.get(key) ?? [];
    list.push(snap);
    map.set(key, list);
  }
  return Array.from(map.entries()).map(([domain, list]) => ({
    domain,
    snapshots: list,
  }));
}

export async function listSnapshots(
  options: SnapshotFilterOptions = {},
): Promise<Snapshot[]> {
  const db = await openWerlyDb();
  try {
    const tx = db.transaction(STORE_SNAPSHOTS, "readonly");
    const records = await requestToPromise<unknown[]>(
      tx.objectStore(STORE_SNAPSHOTS).getAll(),
    );
    const valid: Snapshot[] = [];
    for (const record of records) {
      const validation = validateSnapshot(record);
      if (validation.valid) {
        valid.push(validation.snapshot);
      }
    }
    return filterAndSortSnapshots(valid, options);
  } finally {
    db.close();
  }
}

/**
 * Deletes both the snapshot record and its associated screenshot Blob in a
 * single readwrite transaction so no orphan blobs remain.
 */
export async function deleteSnapshot(id: string): Promise<void> {
  const db = await openWerlyDb();
  try {
    const tx = db.transaction([STORE_SNAPSHOTS, STORE_SCREENSHOTS], "readwrite");
    const done = transactionDone(tx);
    const snapshotStore = tx.objectStore(STORE_SNAPSHOTS);
    const screenshotStore = tx.objectStore(STORE_SCREENSHOTS);
    const existing = await requestToPromise<Snapshot | undefined>(
      snapshotStore.get(id),
    );
    if (!existing) {
      tx.abort();
      throw new StorageError("NOT_FOUND", `Snapshot "${id}" was not found.`);
    }
    snapshotStore.delete(id);
    screenshotStore.delete(existing.screenshot.storageKey);
    await done;
  } catch (error) {
    throw classifyDomError(error, "Failed to delete snapshot.");
  } finally {
    db.close();
  }
}

export async function getStorageUsage(): Promise<StorageUsageEstimate | null> {
  if (
    typeof navigator === "undefined" ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== "function"
  ) {
    return null;
  }
  try {
    const estimate = await navigator.storage.estimate();
    return {
      usageBytes: estimate.usage ?? 0,
      quotaBytes: estimate.quota ?? 0,
    };
  } catch {
    return null;
  }
}
