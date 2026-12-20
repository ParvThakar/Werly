import { afterEach, describe, expect, it, vi } from "vitest";
import { captureActiveTab } from "../src/capture/capture-active-tab";
import type { RawPageExtractionResult } from "../src/capture/capture-types";

function makeRawExtraction(
  overrides: Partial<RawPageExtractionResult> = {},
): RawPageExtractionResult {
  return {
    url: "https://example.com/",
    title: "Example Domain",
    viewport: { width: 1280, height: 720, devicePixelRatio: 2 },
    document: { width: 1280, height: 1024 },
    scroll: { x: 0, y: 0 },
    elements: [
      {
        id: "n1",
        parentId: null,
        childIds: ["n2"],
        tagName: "body",
        role: null,
        category: "other",
        text: "",
        accessibleName: null,
        rect: { x: 0, y: 0, width: 1280, height: 720 },
        visible: true,
        styles: { display: "block" },
        assets: [],
      },
      {
        id: "n2",
        parentId: "n1",
        childIds: [],
        tagName: "h1",
        role: null,
        category: "heading",
        text: "Example Domain",
        accessibleName: null,
        rect: { x: 40, y: 40, width: 400, height: 48 },
        visible: true,
        styles: { display: "block", fontSize: "32px" },
        assets: [],
      },
    ],
    rootElementIds: ["n1"],
    warnings: [],
    truncated: false,
    iframeCount: 0,
    crossOriginIframeCount: 0,
    canvasCount: 0,
    formControlsExcluded: 0,
    ...overrides,
  };
}

function stubMockImage() {
  vi.stubGlobal(
    "Image",
    class MockImage {
      naturalWidth = 2560;
      naturalHeight = 1440;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("captureActiveTab", () => {
  it("captures, normalizes, validates, and reports progress on a normal page", async () => {
    stubMockImage();
    const stages: string[] = [];
    vi.stubGlobal("chrome", {
      tabs: {
        query: vi.fn().mockResolvedValue([
          {
            id: 10,
            windowId: 1,
            title: "Example Domain",
            url: "https://example.com/",
          },
        ]),
        captureVisibleTab: vi
          .fn()
          .mockResolvedValue("data:image/png;base64,ZmFrZQ=="),
      },
      scripting: {
        executeScript: vi
          .fn()
          .mockResolvedValue([{ result: makeRawExtraction() }]),
      },
    });

    const result = await captureActiveTab({
      onProgress: (p) => stages.push(p.stage),
    });

    expect(stages).toEqual([
      "resolving_tab",
      "capturing_screenshot",
      "extracting_dom",
      "validating",
    ]);
    expect(result.snapshot.domain).toBe("example.com");
    expect(result.snapshot.extraction.status).toBe("complete");
    expect(result.snapshot.extraction.elementCount).toBe(2);
    expect(result.snapshot.screenshot.scope).toBe("visible-viewport");
    expect(result.screenshotDataUrl).toBe("data:image/png;base64,ZmFrZQ==");
  });

  it("rejects restricted chrome:// pages with a clear error", async () => {
    vi.stubGlobal("chrome", {
      tabs: {
        query: vi.fn().mockResolvedValue([
          {
            id: 10,
            windowId: 1,
            title: "Extensions",
            url: "chrome://extensions",
          },
        ]),
        captureVisibleTab: vi.fn(),
      },
      scripting: { executeScript: vi.fn() },
    });

    await expect(captureActiveTab()).rejects.toThrow(/restricted/i);
  });

  it("marks snapshot as partial when cross-origin iframes or canvases exist", async () => {
    stubMockImage();
    vi.stubGlobal("chrome", {
      tabs: {
        query: vi.fn().mockResolvedValue([
          {
            id: 10,
            windowId: 1,
            title: "Canvas Page",
            url: "https://example.com/canvas",
          },
        ]),
        captureVisibleTab: vi
          .fn()
          .mockResolvedValue("data:image/png;base64,ZmFrZQ=="),
      },
      scripting: {
        executeScript: vi.fn().mockResolvedValue([
          {
            result: makeRawExtraction({
              url: "https://example.com/canvas",
              canvasCount: 2,
              crossOriginIframeCount: 1,
              iframeCount: 1,
            }),
          },
        ]),
      },
    });

    const result = await captureActiveTab();
    expect(result.snapshot.extraction.status).toBe("partial");
    expect(result.snapshot.extraction.warnings.length).toBeGreaterThanOrEqual(
      2,
    );
  });
});
