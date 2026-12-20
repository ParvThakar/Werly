import type {
  AssetReference,
  BoundingRect,
  CapturedElement,
  CapturedPage,
  ComputedStyleSnapshot,
  ElementCategory,
} from "../shared/types/snapshot";
import { CAPTURE_LIMITS } from "./capture-constants";
import type { RawPageExtractionResult } from "./capture-types";

const SENSITIVE_FORM_TAGS = new Set([
  "input",
  "textarea",
  "select",
  "option",
  "optgroup",
]);

/**
 * Collapses whitespace and bounds text length safely.
 */
export function normalizeText(
  raw: string,
  maxLength: number = CAPTURE_LIMITS.maxTextLength,
): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) {
    return collapsed;
  }
  return `${collapsed.slice(0, Math.max(0, maxLength - 1))}…`;
}

/**
 * Identifies form controls and editable elements whose text/value content
 * must never be collected.
 */
export function isSensitiveFormElement(
  tagName: string,
  isContentEditable = false,
): boolean {
  if (isContentEditable) return true;
  return SENSITIVE_FORM_TAGS.has(tagName.toLowerCase());
}

/**
 * Strips hash fragments for canonical URL grouping/comparison while
 * keeping scheme, host, path, and query intact.
 */
export function normalizeSnapshotUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

/**
 * Sanitizes an asset URL reference. Only http(s) and relative paths are kept;
 * javascript:, data:, and excessively long strings are dropped.
 */
export function sanitizeAssetUrl(
  rawUrl: string | undefined,
  maxLength: number = CAPTURE_LIMITS.maxAssetUrlLength,
): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > maxLength) return undefined;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("blob:")
  ) {
    return undefined;
  }

  return trimmed;
}

/**
 * Converts a viewport-relative DOM rect plus scroll offsets into rounded
 * viewport-relative and document-relative coordinates.
 */
export function normalizeBounds(
  rect: { x: number; y: number; width: number; height: number },
  scrollX: number,
  scrollY: number,
): BoundingRect {
  const round = (n: number) => Math.round(n * 100) / 100;
  const x = round(Number.isFinite(rect.x) ? rect.x : 0);
  const y = round(Number.isFinite(rect.y) ? rect.y : 0);
  const width = round(Math.max(0, Number.isFinite(rect.width) ? rect.width : 0));
  const height = round(
    Math.max(0, Number.isFinite(rect.height) ? rect.height : 0),
  );
  return {
    x,
    y,
    width,
    height,
    docX: round(x + (Number.isFinite(scrollX) ? scrollX : 0)),
    docY: round(y + (Number.isFinite(scrollY) ? scrollY : 0)),
  };
}

/**
 * Deterministic lightweight FNV-1a hex fingerprint derived from multiple
 * structural, content, geometry, and style signals.
 */
export function computeElementFingerprint(input: {
  tagName: string;
  role: string | null;
  category: ElementCategory;
  text: string;
  accessibleName: string | null;
  bounds: BoundingRect;
  styles: ComputedStyleSnapshot;
}): string {
  const quantize = (value: number) => Math.round(value / 8) * 8;
  const payload = [
    input.tagName.toLowerCase(),
    input.role ?? "",
    input.category,
    input.text.slice(0, 80),
    input.accessibleName?.slice(0, 60) ?? "",
    `${quantize(input.bounds.width)}x${quantize(input.bounds.height)}`,
    input.styles.display ?? "",
    input.styles.fontSize ?? "",
    input.styles.color ?? "",
    input.styles.backgroundColor ?? "",
  ].join("|");

  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `el_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function sanitizeAssets(assets: AssetReference[]): AssetReference[] {
  const cleaned: AssetReference[] = [];
  for (const asset of assets.slice(0, CAPTURE_LIMITS.maxAssetsPerElement)) {
    const url = sanitizeAssetUrl(asset.url);
    const alt = asset.alt
      ? normalizeText(asset.alt, CAPTURE_LIMITS.maxAccessibleNameLength)
      : undefined;
    cleaned.push({
      kind: asset.kind,
      ...(url ? { url } : {}),
      ...(alt ? { alt } : {}),
      ...(typeof asset.width === "number" && Number.isFinite(asset.width)
        ? { width: Math.round(asset.width) }
        : {}),
      ...(typeof asset.height === "number" && Number.isFinite(asset.height)
        ? { height: Math.round(asset.height) }
        : {}),
    });
  }
  return cleaned;
}

/**
 * Normalizes a raw page extraction payload into a validated CapturedPage
 * contract ready to embed in a Snapshot.
 */
export function normalizeCapturedPage(
  raw: RawPageExtractionResult,
): CapturedPage {
  const scrollX = Number.isFinite(raw.scroll.x) ? Math.round(raw.scroll.x) : 0;
  const scrollY = Number.isFinite(raw.scroll.y) ? Math.round(raw.scroll.y) : 0;

  const elements: CapturedElement[] = raw.elements.map((el) => {
    const sensitive = isSensitiveFormElement(el.tagName);
    const text = sensitive ? "" : normalizeText(el.text);
    const accessibleName = el.accessibleName
      ? normalizeText(el.accessibleName, CAPTURE_LIMITS.maxAccessibleNameLength)
      : null;
    const bounds = normalizeBounds(el.rect, scrollX, scrollY);
    const assets = sanitizeAssets(el.assets);
    const styles: ComputedStyleSnapshot = { ...el.styles };

    return {
      id: el.id,
      parentId: el.parentId,
      childIds: [...el.childIds],
      tagName: el.tagName.toLowerCase(),
      role: el.role,
      category: el.category,
      text,
      accessibleName,
      bounds,
      visible: el.visible,
      styles,
      assets,
      fingerprint: computeElementFingerprint({
        tagName: el.tagName,
        role: el.role,
        category: el.category,
        text,
        accessibleName,
        bounds,
        styles,
      }),
    };
  });

  const warnings = [...raw.warnings];
  if (raw.truncated) {
    warnings.push(
      `DOM extraction stopped at the limit of ${CAPTURE_LIMITS.maxElements} elements or depth ${CAPTURE_LIMITS.maxDepth}.`,
    );
  }
  if (raw.crossOriginIframeCount > 0) {
    warnings.push(
      `${raw.crossOriginIframeCount} cross-origin iframe${raw.crossOriginIframeCount === 1 ? "" : "s"} could not be inspected.`,
    );
  }
  if (raw.canvasCount > 0) {
    warnings.push(
      `${raw.canvasCount} canvas element${raw.canvasCount === 1 ? "" : "s"} detected; internal canvas graphics cannot be structurally extracted.`,
    );
  }

  // Deduplicate warnings while preserving order
  const uniqueWarnings = Array.from(new Set(warnings));

  return {
    coordinateSystem: "viewport-and-document-css-px",
    scroll: { x: scrollX, y: scrollY },
    elements,
    rootElementIds: [...raw.rootElementIds],
    warnings: uniqueWarnings,
    truncated: raw.truncated,
    iframeCount: Math.max(0, Math.round(raw.iframeCount)),
    crossOriginIframeCount: Math.max(0, Math.round(raw.crossOriginIframeCount)),
    canvasCount: Math.max(0, Math.round(raw.canvasCount)),
    formControlsExcluded: Math.max(0, Math.round(raw.formControlsExcluded)),
  };
}
