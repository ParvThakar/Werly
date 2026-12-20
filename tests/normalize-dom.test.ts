import { describe, expect, it } from "vitest";
import {
  computeElementFingerprint,
  isSensitiveFormElement,
  normalizeBounds,
  normalizeCapturedPage,
  normalizeSnapshotUrl,
  normalizeText,
  sanitizeAssetUrl,
} from "../src/capture/normalize-dom";
import type { RawPageExtractionResult } from "../src/capture/capture-types";

describe("normalizeText", () => {
  it("collapses whitespace and trims", () => {
    expect(normalizeText("  Hello\n\t  world   ")).toBe("Hello world");
  });

  it("truncates long strings with an ellipsis", () => {
    const text = normalizeText("a".repeat(50), 20);
    expect(text.length).toBe(20);
    expect(text.endsWith("…")).toBe(true);
  });
});

describe("isSensitiveFormElement", () => {
  it("flags form controls and contenteditable elements", () => {
    expect(isSensitiveFormElement("input")).toBe(true);
    expect(isSensitiveFormElement("TEXTAREA")).toBe(true);
    expect(isSensitiveFormElement("select")).toBe(true);
    expect(isSensitiveFormElement("div", true)).toBe(true);
    expect(isSensitiveFormElement("p", false)).toBe(false);
  });
});

describe("normalizeBounds", () => {
  it("computes document-relative coordinates from viewport rect and scroll", () => {
    expect(
      normalizeBounds({ x: 10.123, y: 20.5, width: 100, height: -5 }, 0, 200),
    ).toEqual({
      x: 10.12,
      y: 20.5,
      width: 100,
      height: 0,
      docX: 10.12,
      docY: 220.5,
    });
  });
});

describe("sanitizeAssetUrl", () => {
  it("allows http(s) and relative URLs and blocks unsafe schemes", () => {
    expect(sanitizeAssetUrl("https://example.com/logo.png")).toBe(
      "https://example.com/logo.png",
    );
    expect(sanitizeAssetUrl("/assets/hero.jpg")).toBe("/assets/hero.jpg");
    expect(sanitizeAssetUrl("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeAssetUrl("data:image/png;base64,abc")).toBeUndefined();
  });
});

describe("normalizeSnapshotUrl", () => {
  it("strips hash fragments while preserving path and query", () => {
    expect(normalizeSnapshotUrl("https://example.com/docs?v=1#intro")).toBe(
      "https://example.com/docs?v=1",
    );
  });
});

describe("normalizeCapturedPage", () => {
  it("clears form-control text and propagates partial extraction warnings", () => {
    const raw: RawPageExtractionResult = {
      url: "https://example.com/",
      title: "Example",
      viewport: { width: 1280, height: 720, devicePixelRatio: 1 },
      document: { width: 1280, height: 900 },
      scroll: { x: 0, y: 100 },
      elements: [
        {
          id: "n1",
          parentId: null,
          childIds: [],
          tagName: "input",
          role: "textbox",
          category: "form-control",
          text: "super-secret-password",
          accessibleName: "Password",
          rect: { x: 10, y: 20, width: 200, height: 32 },
          visible: true,
          styles: { display: "block" },
          assets: [{ kind: "image", url: "javascript:void(0)" }],
        },
      ],
      rootElementIds: ["n1"],
      warnings: [],
      truncated: false,
      iframeCount: 1,
      crossOriginIframeCount: 1,
      canvasCount: 1,
      formControlsExcluded: 1,
    };

    const page = normalizeCapturedPage(raw);
    expect(page.elements[0].text).toBe("");
    expect(page.elements[0].assets[0].url).toBeUndefined();
    expect(page.elements[0].bounds.docY).toBe(120);
    expect(page.warnings.some((w) => w.includes("cross-origin iframe"))).toBe(
      true,
    );
    expect(page.warnings.some((w) => w.includes("canvas element"))).toBe(true);
  });
});

describe("computeElementFingerprint", () => {
  it("is deterministic for equivalent inputs", () => {
    const base = {
      tagName: "h1",
      role: null,
      category: "heading" as const,
      text: "Hello",
      accessibleName: null,
      bounds: { x: 0, y: 0, width: 100, height: 32, docX: 0, docY: 0 },
      styles: { display: "block", fontSize: "24px" },
    };
    expect(computeElementFingerprint(base)).toBe(
      computeElementFingerprint(base),
    );
  });
});
