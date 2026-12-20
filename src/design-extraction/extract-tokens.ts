import type {
  CapturedElement,
  ComputedStyleSnapshot,
  Snapshot,
} from "../shared/types/snapshot";
import type {
  DesignToken,
  DesignTokenCategory,
} from "./design-types";

interface RawTokenEntry {
  category: DesignTokenCategory;
  role: string;
  normalizedValue: string;
  originalValues: Set<string>;
  elementIds: Set<string>;
}

/**
 * Normalizes RGB/RGBA strings into hex when opaque so visually identical
 * values group together while preserving original values for inspection.
 */
export function normalizeColorValue(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const rgbMatch = /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/.exec(trimmed);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]).toString(16).padStart(2, "0");
    const g = Number(rgbMatch[2]).toString(16).padStart(2, "0");
    const b = Number(rgbMatch[3]).toString(16).padStart(2, "0");
    return `#${r}${g}${b}`;
  }
  const rgbaMatch =
    /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([0-9.]+)\s*\)$/.exec(trimmed);
  if (rgbaMatch && Number(rgbaMatch[4]) === 1) {
    const r = Number(rgbaMatch[1]).toString(16).padStart(2, "0");
    const g = Number(rgbaMatch[2]).toString(16).padStart(2, "0");
    const b = Number(rgbaMatch[3]).toString(16).padStart(2, "0");
    return `#${r}${g}${b}`;
  }
  return trimmed;
}

function record(
  buckets: Map<string, RawTokenEntry>,
  category: DesignTokenCategory,
  role: string,
  rawValue: string | undefined,
  elementId: string,
  normalize: (v: string) => string = (v) => v.trim(),
) {
  if (!rawValue || !rawValue.trim()) return;
  const orig = rawValue.trim();
  const norm = normalize(orig);
  if (!norm) return;
  const key = `${category}|${role}|${norm}`;
  let entry = buckets.get(key);
  if (!entry) {
    entry = {
      category,
      role,
      normalizedValue: norm,
      originalValues: new Set(),
      elementIds: new Set(),
    };
    buckets.set(key, entry);
  }
  entry.originalValues.add(orig);
  entry.elementIds.add(elementId);
}

function extractElementStyles(
  buckets: Map<string, RawTokenEntry>,
  el: CapturedElement,
) {
  const s: ComputedStyleSnapshot = el.styles;

  // Color
  record(buckets, "color", "text", s.color, el.id, normalizeColorValue);
  record(
    buckets,
    "color",
    "background",
    s.backgroundColor,
    el.id,
    normalizeColorValue,
  );
  record(buckets, "color", "border", s.borderColor, el.id, normalizeColorValue);

  // Typography
  record(buckets, "typography", "font-family", s.fontFamily, el.id);
  record(buckets, "typography", "font-size", s.fontSize, el.id);
  record(buckets, "typography", "font-weight", s.fontWeight, el.id);
  record(buckets, "typography", "line-height", s.lineHeight, el.id);
  record(buckets, "typography", "letter-spacing", s.letterSpacing, el.id);

  // Spacing
  record(buckets, "spacing", "padding", s.padding, el.id);
  record(buckets, "spacing", "margin", s.margin, el.id);
  record(buckets, "spacing", "gap", s.gap, el.id);

  // Shape
  record(buckets, "shape", "border-radius", s.borderRadius, el.id);
  record(buckets, "shape", "border-width", s.borderWidth, el.id);
  record(buckets, "shape", "border-style", s.borderStyle, el.id);

  // Elevation
  record(buckets, "elevation", "box-shadow", s.boxShadow, el.id);

  // Layout
  record(buckets, "layout", "display", s.display, el.id);
  record(buckets, "layout", "flex-direction", s.flexDirection, el.id);
  record(buckets, "layout", "grid-columns", s.gridTemplateColumns, el.id);
}

/**
 * Extracts and groups repeated design values from a saved snapshot.
 * Only values observed >= minOccurrences (default 2) are promoted to
 * confirmed design tokens; one-off values are counted separately rather
 * than presented as site-wide tokens.
 */
export function extractDesignTokens(
  snapshot: Snapshot,
  minOccurrences = 2,
): { tokens: DesignToken[]; oneOffCount: number } {
  const buckets = new Map<string, RawTokenEntry>();

  for (const el of snapshot.dom.elements) {
    if (!el.visible) continue;
    extractElementStyles(buckets, el);
  }

  const tokens: DesignToken[] = [];
  let oneOffCount = 0;
  const counters = new Map<string, number>();

  const sortedEntries = Array.from(buckets.values()).sort(
    (a, b) => b.elementIds.size - a.elementIds.size,
  );

  for (const entry of sortedEntries) {
    const count = entry.elementIds.size;
    if (count < minOccurrences) {
      oneOffCount += 1;
      continue;
    }

    const prefix = `${entry.category}-${entry.role}`;
    const nextNum = (counters.get(prefix) ?? 0) + 1;
    counters.set(prefix, nextNum);

    const originals = Array.from(entry.originalValues);
    const isNormalized =
      originals.length > 1 ||
      originals[0]?.toLowerCase() !== entry.normalizedValue.toLowerCase();

    tokens.push({
      id: `tok_${prefix}_${nextNum}`,
      name: `${entry.role}-${nextNum}`,
      category: entry.category,
      role: entry.role,
      value: entry.normalizedValue,
      originalValues: originals,
      occurrences: count,
      evidenceElementIds: Array.from(entry.elementIds).slice(0, 20),
      provenance: isNormalized ? "normalized" : "observed",
      explanation: `Observed on ${count} visible element${count === 1 ? "" : "s"}.`,
    });
  }

  return { tokens, oneOffCount };
}
