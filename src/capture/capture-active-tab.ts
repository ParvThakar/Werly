import {
  SNAPSHOT_SCHEMA_VERSION,
  type CaptureScope,
  type CapturedSnapshotPreview,
  type Snapshot,
} from "../shared/types/snapshot";
import { getExtensionApi, type ExtensionApi } from "../shared/utils/extension-api";
import { isRestrictedUrl, parseDomain } from "../shared/utils/url";
import { validateSnapshot } from "../shared/validation/snapshot";
import { CAPTURE_LIMITS } from "./capture-constants";
import type { CaptureProgress, RawPageExtractionResult } from "./capture-types";
import { extractPageInTab } from "./extract-page";
import { normalizeCapturedPage, normalizeSnapshotUrl } from "./normalize-dom";

function generateSnapshotId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `snap_${crypto.randomUUID()}`;
  }
  return `snap_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function measureImageDimensions(
  dataUrl: string,
  fallback: { width: number; height: number },
): Promise<{ width: number; height: number }> {
  if (typeof Image === "undefined") {
    return fallback;
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (dims: { width: number; height: number }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(dims);
    };
    const timer = window.setTimeout(() => finish(fallback), 1500);
    const img = new Image();
    img.onload = () => {
      finish({
        width: img.naturalWidth || fallback.width,
        height: img.naturalHeight || fallback.height,
      });
    };
    img.onerror = () => finish(fallback);
    img.src = dataUrl;
  });
}

function getCaptureErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  return fallback;
}

export interface CaptureOptions {
  mode?: CaptureScope;
  onProgress?: (progress: CaptureProgress) => void;
}

const MAX_SCROLL_SEGMENTS = 12;
const MAX_STITCHED_HEIGHT = 12000;
const CAPTURE_RATE_LIMIT_MS = 550;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error("Failed to decode captured viewport segment."));
    img.src = dataUrl;
  });
}

async function captureFullPageStitched(
  api: ExtensionApi,
  tabId: number,
  windowId: number,
  report: (stage: CaptureProgress["stage"], message: string) => void,
): Promise<{ dataUrl: string; warnings: string[] }> {
  const [metricsResult] = await api.scripting.executeScript({
    target: { tabId },
    func: () => ({
      origX: window.scrollX || 0,
      origY: window.scrollY || 0,
      viewportWidth: window.innerWidth || 1,
      viewportHeight: window.innerHeight || 1,
      scrollHeight: Math.max(
        document.documentElement?.scrollHeight ?? 0,
        document.body?.scrollHeight ?? 0,
        window.innerHeight || 1,
      ),
      dpr: window.devicePixelRatio || 1,
    }),
  });

  const metrics = metricsResult?.result as
    | {
        origX: number;
        origY: number;
        viewportWidth: number;
        viewportHeight: number;
        scrollHeight: number;
        dpr: number;
      }
    | undefined;

  if (!metrics) {
    throw new Error("Could not read page scroll dimensions for full-page capture.");
  }

  const warnings: string[] = [];
  const step = Math.max(1, Math.round(metrics.viewportHeight));
  const rawTotalHeight = Math.max(step, Math.round(metrics.scrollHeight));
  const maxY = Math.max(0, rawTotalHeight - step);

  const stops: number[] = [];
  for (let y = 0; y < maxY && stops.length < MAX_SCROLL_SEGMENTS - 1; y += step) {
    stops.push(y);
  }
  stops.push(maxY);

  if (maxY > (MAX_SCROLL_SEGMENTS - 1) * step) {
    warnings.push(
      `Full-page capture stopped after ${MAX_SCROLL_SEGMENTS} viewport segments; very long pages are bounded to stay responsive.`,
    );
  }

  const segments: Array<{ y: number; dataUrl: string }> = [];

  try {
    for (let i = 0; i < stops.length; i++) {
      const targetY = stops[i];
      report(
        "capturing_screenshot",
        `Capturing segment ${i + 1} of ${stops.length}…`,
      );

      await api.scripting.executeScript({
        target: { tabId },
        func: (scrollY: number) => {
          window.scrollTo({ top: scrollY, left: 0, behavior: "instant" });
        },
        args: [targetY],
      });

      // Allow paint to settle and respect browser captureVisibleTab rate limit.
      await sleep(i === 0 ? 220 : CAPTURE_RATE_LIMIT_MS);
      const dataUrl = await api.tabs.captureVisibleTab(windowId, {
        format: "png",
      });
      segments.push({ y: targetY, dataUrl });
    }
  } finally {
    await api.scripting
      .executeScript({
        target: { tabId },
        func: (x: number, y: number) => {
          window.scrollTo({ top: y, left: x, behavior: "instant" });
        },
        args: [metrics.origX, metrics.origY],
      })
      .catch(() => {});
  }

  if (segments.length === 1) {
    return { dataUrl: segments[0].dataUrl, warnings };
  }

  report("capturing_screenshot", "Stitching full-page screenshot…");
  const images = await Promise.all(segments.map((s) => loadImage(s.dataUrl)));
  const first = images[0];
  const segPixelWidth = first.naturalWidth || metrics.viewportWidth;
  const segPixelHeight = first.naturalHeight || metrics.viewportHeight;
  const cssToPx = segPixelHeight / step;

  const stitchedLogicalHeight = Math.round(
    (stops[stops.length - 1] + step) * cssToPx,
  );
  const scale =
    stitchedLogicalHeight > MAX_STITCHED_HEIGHT
      ? MAX_STITCHED_HEIGHT / stitchedLogicalHeight
      : 1;

  if (scale < 1) {
    warnings.push(
      `Stitched full-page screenshot was scaled down to fit within ${MAX_STITCHED_HEIGHT}px height.`,
    );
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(segPixelWidth * scale));
  canvas.height = Math.max(1, Math.round(stitchedLogicalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable for full-page stitching.");
  }

  for (let i = 0; i < images.length; i++) {
    const destY = Math.round(segments[i].y * cssToPx * scale);
    const destW = canvas.width;
    const destH = Math.round(segPixelHeight * scale);
    ctx.drawImage(images[i], 0, destY, destW, destH);
  }

  return { dataUrl: canvas.toDataURL("image/png"), warnings };
}

/**
 * Resolves the active tab at capture time, takes a visible-viewport PNG
 * screenshot, extracts a bounded normalized DOM snapshot, validates it
 * against the shared Snapshot schema, and returns a previewable result.
 */
export async function captureActiveTab(
  options: CaptureOptions = {},
): Promise<CapturedSnapshotPreview> {
  const report = (stage: CaptureProgress["stage"], message: string) => {
    options.onProgress?.({ stage, message });
  };

  const api = getExtensionApi();
  if (!api || typeof api.tabs?.query !== "function") {
    throw new Error(
      "Browser extension APIs are unavailable. Open Werly in the browser side panel to capture a website.",
    );
  }

  report("resolving_tab", "Resolving active tab…");

  let tabs = await api.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  if (!tabs[0]) {
    tabs = await api.tabs.query({
      active: true,
      currentWindow: true,
    });
  }
  const tab = tabs[0];

  if (!tab || typeof tab.id !== "number" || typeof tab.windowId !== "number") {
    throw new Error(
      "No capturable active tab was found. Focus a browser tab and try again.",
    );
  }

  const tabUrl = typeof tab.url === "string" ? tab.url.trim() : "";
  if (!tabUrl) {
    throw new Error(
      "Cannot access the active tab URL. Click the Werly toolbar icon on the page to grant activeTab access.",
    );
  }

  if (isRestrictedUrl(tabUrl)) {
    throw new Error(
      "This page is restricted by the browser and cannot be captured. Open a standard http:// or https:// website and try again.",
    );
  }

  if (typeof api.tabs.captureVisibleTab !== "function") {
    throw new Error(
      "Screenshot capture API is unavailable in this browser version.",
    );
  }

  const mode: CaptureScope = options.mode ?? "visible-viewport";

  report(
    "capturing_screenshot",
    mode === "full-page"
      ? "Preparing full-page capture…"
      : "Capturing visible viewport…",
  );

  let screenshotDataUrl: string;
  const stitchWarnings: string[] = [];
  try {
    if (mode === "full-page") {
      const stitched = await captureFullPageStitched(
        api,
        tab.id,
        tab.windowId,
        report,
      );
      screenshotDataUrl = stitched.dataUrl;
      stitchWarnings.push(...stitched.warnings);
    } else {
      screenshotDataUrl = await api.tabs.captureVisibleTab(tab.windowId, {
        format: "png",
      });
    }
  } catch (error: unknown) {
    throw new Error(
      `Failed to capture screenshot: ${getCaptureErrorMessage(error, "Browser denied screenshot access.")}`,
    );
  }

  if (!screenshotDataUrl || !screenshotDataUrl.startsWith("data:image/")) {
    throw new Error("Browser returned an invalid screenshot payload.");
  }

  if (typeof api.scripting?.executeScript !== "function") {
    throw new Error(
      "DOM extraction requires the scripting permission. Reload the extension and try again.",
    );
  }

  report("extracting_dom", "Extracting page structure & styles…");

  let rawResult: RawPageExtractionResult | undefined;
  try {
    const injectionResults = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractPageInTab,
      args: [CAPTURE_LIMITS],
    });
    rawResult = injectionResults[0]?.result as
      | RawPageExtractionResult
      | undefined;
  } catch (error: unknown) {
    throw new Error(
      `Failed to extract page structure: ${getCaptureErrorMessage(error, "Script injection was blocked on this page.")}`,
    );
  }

  if (!rawResult || !Array.isArray(rawResult.elements)) {
    throw new Error(
      "Page extraction returned empty or invalid data. Try refreshing the page and capturing again.",
    );
  }

  report("validating", "Validating snapshot data…");

  const dom = normalizeCapturedPage(rawResult);
  const screenshotDims = await measureImageDimensions(screenshotDataUrl, {
    width: Math.round(
      rawResult.viewport.width * (rawResult.viewport.devicePixelRatio || 1),
    ),
    height: Math.round(
      rawResult.viewport.height * (rawResult.viewport.devicePixelRatio || 1),
    ),
  });

  const id = generateSnapshotId();
  const capturedAt = new Date().toISOString();
  const url = rawResult.url || tabUrl;
  const warnings = [...dom.warnings, ...stitchWarnings];
  const isPartial =
    dom.truncated ||
    dom.crossOriginIframeCount > 0 ||
    dom.canvasCount > 0 ||
    warnings.length > 0;

  const snapshot: Snapshot = {
    id,
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    url,
    normalizedUrl: normalizeSnapshotUrl(url),
    domain: parseDomain(url) ?? "unknown",
    title: rawResult.title || tab.title || parseDomain(url) || "Untitled page",
    capturedAt,
    viewport: {
      width: Math.max(0, Math.round(rawResult.viewport.width)),
      height: Math.max(0, Math.round(rawResult.viewport.height)),
      devicePixelRatio:
        rawResult.viewport.devicePixelRatio > 0
          ? rawResult.viewport.devicePixelRatio
          : 1,
    },
    document: {
      width: Math.max(0, Math.round(rawResult.document.width)),
      height: Math.max(0, Math.round(rawResult.document.height)),
    },
    screenshot: {
      storageKey: `screenshot_${id}`,
      mimeType: "image/png",
      width: screenshotDims.width,
      height: screenshotDims.height,
      scope: mode,
    },
    dom,
    extraction: {
      status: isPartial ? "partial" : "complete",
      warnings,
      elementCount: dom.elements.length,
    },
  };

  const validation = validateSnapshot(snapshot);
  if (!validation.valid) {
    throw new Error(
      `Captured snapshot failed schema validation: ${validation.errors.slice(0, 3).join(" ")}`,
    );
  }

  return {
    snapshot: validation.snapshot,
    screenshotDataUrl,
  };
}
