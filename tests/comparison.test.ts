import { describe, expect, it } from "vitest";
import { computePixelDiff } from "../src/comparison/image-diff";
import { compareSnapshotsStructurally } from "../src/comparison/structural-diff";
import {
  SNAPSHOT_SCHEMA_VERSION,
  type CapturedElement,
  type Snapshot,
} from "../src/shared/types/snapshot";

function makeEl(overrides: Partial<CapturedElement> = {}): CapturedElement {
  return {
    id: "n1",
    parentId: null,
    childIds: [],
    tagName: "h1",
    role: null,
    category: "heading",
    text: "Welcome",
    accessibleName: null,
    bounds: { x: 20, y: 20, width: 200, height: 40, docX: 20, docY: 20 },
    visible: true,
    styles: { display: "block", fontSize: "32px", color: "rgb(255, 255, 255)" },
    assets: [],
    fingerprint: "el_fp1",
    ...overrides,
  };
}

function makeSnapshot(
  id: string,
  elements: CapturedElement[],
  viewport = { width: 1280, height: 720, devicePixelRatio: 1 },
): Snapshot {
  return {
    id,
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    url: "https://example.com/",
    normalizedUrl: "https://example.com/",
    domain: "example.com",
    title: "Example",
    capturedAt: "2026-12-20T12:00:00.000Z",
    viewport,
    document: { width: viewport.width, height: 900 },
    screenshot: {
      storageKey: `screenshot_${id}`,
      mimeType: "image/png",
      width: viewport.width,
      height: viewport.height,
      scope: "visible-viewport",
    },
    dom: {
      coordinateSystem: "viewport-and-document-css-px",
      scroll: { x: 0, y: 0 },
      elements,
      rootElementIds: elements.filter((e) => e.parentId === null).map((e) => e.id),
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
      elementCount: elements.length,
    },
  };
}

describe("structural comparison", () => {
  it("reports zero changes for identical snapshots", () => {
    const a = makeSnapshot("a", [makeEl()]);
    const b = makeSnapshot("b", [makeEl()]);
    const result = compareSnapshotsStructurally(a, b);
    expect(result.changes).toHaveLength(0);
  });

  it("detects added, removed, modified, moved, and resized elements without mutating inputs", () => {
    const beforeEl = makeEl({ id: "old_1", text: "Hello World" });
    const removedEl = makeEl({
      id: "old_2",
      tagName: "button",
      category: "interactive",
      text: "Legacy Action",
      fingerprint: "el_old_btn",
    });

    const before = makeSnapshot("before", [beforeEl, removedEl]);
    const after = makeSnapshot(
      "after",
      [
        makeEl({
          id: "new_1",
          text: "Hello Updated",
          bounds: { x: 20, y: 80, width: 260, height: 40, docX: 20, docY: 80 },
          styles: { display: "block", fontSize: "40px", color: "rgb(255, 255, 255)" },
          fingerprint: "el_fp2",
        }),
        makeEl({
          id: "new_2",
          tagName: "img",
          category: "media",
          text: "",
          fingerprint: "el_new_img",
        }),
      ],
      { width: 1440, height: 900, devicePixelRatio: 1 },
    );

    const beforeClone = JSON.stringify(before);
    const result = compareSnapshotsStructurally(before, after);

    expect(result.counts.added).toBeGreaterThanOrEqual(1);
    expect(result.counts.removed).toBeGreaterThanOrEqual(1);
    expect(result.counts.modified).toBeGreaterThanOrEqual(1);
    expect(result.counts.moved).toBeGreaterThanOrEqual(1);
    expect(result.counts.resized).toBeGreaterThanOrEqual(1);
    expect(result.compatibility.sameViewport).toBe(false);
    expect(result.warnings.some((w) => w.includes("Viewport sizes differ"))).toBe(true);
    expect(JSON.stringify(before)).toBe(beforeClone);
  });
});

describe("pixel diff", () => {
  it("reports 0% changed for identical buffers", () => {
    const data = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
    const result = computePixelDiff(
      { width: 2, height: 1, data },
      { width: 2, height: 1, data: new Uint8ClampedArray(data) },
      5,
    );
    expect(result.changedPixels).toBe(0);
    expect(result.changedPercentage).toBe(0);
  });

  it("detects changed pixels above threshold and handles dimension mismatches", () => {
    const a = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]);
    const b = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255]);
    const result = computePixelDiff(
      { width: 2, height: 1, data: a },
      { width: 3, height: 1, data: b },
      10,
    );
    // Pixel 0 changed RGB, pixel 2 out of overlap
    expect(result.changedPixels).toBe(2);
    expect(result.width).toBe(3);
  });
});
