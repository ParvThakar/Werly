import { describe, expect, it } from "vitest";
import { SNAPSHOT_SCHEMA_VERSION, type Snapshot } from "../src/shared/types/snapshot";
import {
  dataUrlToBlob,
  filterAndSortSnapshots,
  groupSnapshotsByDomain,
  listSnapshots,
} from "../src/storage/snapshots-repository";
import { classifyDomError } from "../src/storage/storage-errors";

function makeSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    id: "snap_1",
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    url: "https://example.com/",
    normalizedUrl: "https://example.com/",
    domain: "example.com",
    title: "Example Home",
    capturedAt: "2026-12-20T10:00:00.000Z",
    viewport: { width: 1280, height: 720, devicePixelRatio: 1 },
    document: { width: 1280, height: 800 },
    screenshot: {
      storageKey: "screenshot_snap_1",
      mimeType: "image/png",
      width: 1280,
      height: 720,
      scope: "visible-viewport",
    },
    dom: {
      coordinateSystem: "viewport-and-document-css-px",
      scroll: { x: 0, y: 0 },
      elements: [],
      rootElementIds: [],
      warnings: [],
      truncated: false,
      iframeCount: 0,
      crossOriginIframeCount: 0,
      canvasCount: 0,
      formControlsExcluded: 0,
    },
    extraction: {
      status: "complete",
      warnings: [],
      elementCount: 0,
    },
    ...overrides,
  };
}

describe("storage utilities", () => {
  it("converts base64 data URLs to binary Blobs", () => {
    const blob = dataUrlToBlob("data:image/png;base64,aGVsbG8=");
    expect(blob.type).toBe("image/png");
    expect(blob.size).toBe(5);
  });

  it("rejects malformed data URLs", () => {
    expect(() => dataUrlToBlob("https://example.com/img.png")).toThrow(
      /malformed/i,
    );
  });

  it("classifies QuotaExceededError clearly", () => {
    const err = classifyDomError(
      { name: "QuotaExceededError", message: "Quota exceeded" },
      "fallback",
    );
    expect(err.code).toBe("QUOTA_EXCEEDED");
    expect(err.message).toContain("quota");
  });

  it("filters, sorts, and groups snapshots by domain", () => {
    const list = [
      makeSnapshot({
        id: "s1",
        domain: "alpha.dev",
        title: "Alpha Docs",
        capturedAt: "2026-12-20T09:00:00.000Z",
      }),
      makeSnapshot({
        id: "s2",
        domain: "beta.dev",
        title: "Beta Landing",
        capturedAt: "2026-12-20T11:00:00.000Z",
      }),
      makeSnapshot({
        id: "s3",
        domain: "alpha.dev",
        title: "Alpha Home",
        capturedAt: "2026-12-20T12:00:00.000Z",
      }),
    ];

    const newest = filterAndSortSnapshots(list, { sort: "newest" });
    expect(newest.map((s) => s.id)).toEqual(["s3", "s2", "s1"]);

    const searched = filterAndSortSnapshots(list, { query: "beta" });
    expect(searched.map((s) => s.id)).toEqual(["s2"]);

    const groups = groupSnapshotsByDomain(newest);
    expect(groups.length).toBe(2);
    expect(groups[0].domain).toBe("alpha.dev");
    expect(groups[0].snapshots.length).toBe(2);
  });

  it("fails clearly when IndexedDB is unavailable", async () => {
    await expect(listSnapshots()).rejects.toThrow(/IndexedDB is unavailable/i);
  });
});
