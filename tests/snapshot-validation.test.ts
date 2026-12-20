import { describe, expect, it } from "vitest";
import {
  SNAPSHOT_SCHEMA_VERSION,
  type Snapshot,
} from "../src/shared/types/snapshot";
import { validateSnapshot } from "../src/shared/validation/snapshot";

function makeValidSnapshot(): Snapshot {
  return {
    id: "snap_123",
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    url: "https://example.com/",
    normalizedUrl: "https://example.com/",
    domain: "example.com",
    title: "Example Domain",
    capturedAt: "2026-12-20T14:00:00.000Z",
    viewport: { width: 1280, height: 720, devicePixelRatio: 2 },
    document: { width: 1280, height: 1400 },
    screenshot: {
      storageKey: "screenshot_snap_123",
      mimeType: "image/png",
      width: 2560,
      height: 1440,
      scope: "visible-viewport",
    },
    dom: {
      coordinateSystem: "viewport-and-document-css-px",
      scroll: { x: 0, y: 0 },
      elements: [
        {
          id: "n1",
          parentId: null,
          childIds: [],
          tagName: "h1",
          role: null,
          category: "heading",
          text: "Example Domain",
          accessibleName: null,
          bounds: { x: 0, y: 0, width: 320, height: 48, docX: 0, docY: 0 },
          visible: true,
          styles: { fontSize: "32px" },
          assets: [],
          fingerprint: "el_12345678",
        },
      ],
      rootElementIds: ["n1"],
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
      elementCount: 1,
    },
  };
}

describe("validateSnapshot", () => {
  it("accepts a valid snapshot matching the schema", () => {
    const result = validateSnapshot(makeValidSnapshot());
    expect(result.valid).toBe(true);
  });

  it("rejects non-object inputs", () => {
    const result = validateSnapshot(null);
    expect(result.valid).toBe(false);
  });

  it("rejects unsupported schemaVersion", () => {
    const snapshot = makeValidSnapshot();
    const result = validateSnapshot({ ...snapshot, schemaVersion: 99 });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => e.includes("schemaVersion"))).toBe(true);
    }
  });

  it("rejects mismatched extraction.elementCount and duplicate element IDs", () => {
    const snapshot = makeValidSnapshot();
    snapshot.dom.elements.push({ ...snapshot.dom.elements[0] });
    snapshot.extraction.elementCount = 1;
    const result = validateSnapshot(snapshot);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => e.includes("duplicated"))).toBe(true);
      expect(result.errors.some((e) => e.includes("elementCount"))).toBe(true);
    }
  });
});
