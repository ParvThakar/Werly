import { describe, expect, it } from "vitest";
import {
  extractDesignTokens,
  normalizeColorValue,
} from "../src/design-extraction/extract-tokens";
import { buildDesignExtraction } from "../src/design-extraction/infer-structure";
import {
  SNAPSHOT_SCHEMA_VERSION,
  type CapturedElement,
  type Snapshot,
} from "../src/shared/types/snapshot";
import {
  buildWireframe,
  escapeSvgText,
  serializeWireframeToSvg,
} from "../src/wireframe/build-wireframe";

function el(overrides: Partial<CapturedElement>): CapturedElement {
  return {
    id: "n1",
    parentId: null,
    childIds: [],
    tagName: "div",
    role: null,
    category: "container",
    text: "",
    accessibleName: null,
    bounds: { x: 0, y: 0, width: 120, height: 80, docX: 0, docY: 0 },
    visible: true,
    styles: { color: "rgb(255, 255, 255)", fontSize: "16px" },
    assets: [],
    fingerprint: "el_x",
    ...overrides,
  };
}

function makeSnapshot(elements: CapturedElement[]): Snapshot {
  return {
    id: "snap_design",
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    url: "https://example.com/",
    normalizedUrl: "https://example.com/",
    domain: "example.com",
    title: "Design Test",
    capturedAt: "2026-12-20T12:00:00.000Z",
    viewport: { width: 1280, height: 720, devicePixelRatio: 1 },
    document: { width: 1280, height: 900 },
    screenshot: {
      storageKey: "screenshot_snap_design",
      mimeType: "image/png",
      width: 1280,
      height: 720,
      scope: "visible-viewport",
    },
    dom: {
      coordinateSystem: "viewport-and-document-css-px",
      scroll: { x: 0, y: 0 },
      elements,
      rootElementIds: elements.filter((x) => x.parentId === null).map((x) => x.id),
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

describe("design extraction", () => {
  it("normalizes opaque rgb/rgba colors to hex", () => {
    expect(normalizeColorValue("rgb(255, 0, 128)")).toBe("#ff0080");
    expect(normalizeColorValue("rgba(16, 32, 48, 1)")).toBe("#102030");
    expect(normalizeColorValue("rgba(16, 32, 48, 0.5)")).toBe(
      "rgba(16, 32, 48, 0.5)",
    );
  });

  it("excludes one-off style values from promoted tokens", () => {
    const snap = makeSnapshot([
      el({ id: "a", styles: { color: "rgb(255, 255, 255)", fontSize: "14px" } }),
      el({ id: "b", styles: { color: "rgb(255, 255, 255)", fontSize: "14px" } }),
      el({ id: "c", styles: { color: "rgb(1, 2, 3)" } }),
    ]);

    const { tokens, oneOffCount } = extractDesignTokens(snap, 2);
    expect(tokens.some((t) => t.value === "#ffffff" && t.provenance === "normalized")).toBe(true);
    expect(tokens.some((t) => t.value === "14px" && t.provenance === "observed")).toBe(true);
    expect(tokens.some((t) => t.value === "#010203")).toBe(false);
    expect(oneOffCount).toBe(1);
  });

  it("infers repeated card groups and marks them as inferred", () => {
    const snap = makeSnapshot([
      el({ id: "grid", tagName: "div", childIds: ["c1", "c2", "c3"], bounds: { x: 0, y: 0, width: 1000, height: 300, docX: 0, docY: 0 } }),
      el({ id: "c1", parentId: "grid", tagName: "article", bounds: { x: 0, y: 0, width: 200, height: 150, docX: 0, docY: 0 } }),
      el({ id: "c2", parentId: "grid", tagName: "article", bounds: { x: 220, y: 0, width: 200, height: 150, docX: 220, docY: 0 } }),
      el({ id: "c3", parentId: "grid", tagName: "article", bounds: { x: 440, y: 0, width: 200, height: 150, docX: 440, docY: 0 } }),
    ]);

    const extraction = buildDesignExtraction(snap);
    expect(extraction.repeatedPatterns.length).toBe(1);
    expect(extraction.repeatedPatterns[0].provenance).toBe("inferred");
    expect(extraction.structure[0].inferredKind).toBe("card-group");
  });
});

describe("wireframe builder and SVG escaping", () => {
  it("escapes untrusted HTML/script strings in serialized SVG", () => {
    expect(escapeSvgText(`<script>alert("x")</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;",
    );

    const snap = makeSnapshot([
      el({
        id: "h1",
        tagName: "h1",
        category: "heading",
        text: `<img src=x onerror=alert(1)>`,
        bounds: { x: 10, y: 10, width: 300, height: 48, docX: 10, docY: 10 },
      }),
    ]);

    const svg = serializeWireframeToSvg(buildWireframe(snap));
    expect(svg).toContain("&lt;img");
    expect(svg).not.toContain("<img src=x");
  });
});
