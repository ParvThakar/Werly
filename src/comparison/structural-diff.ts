import type {
  CapturedElement,
  ComputedStyleSnapshot,
  Snapshot,
} from "../shared/types/snapshot";
import {
  DEFAULT_COMPARISON_SETTINGS,
  type ChangeType,
  type ComparisonResult,
  type ComparisonSettings,
  type CompatibilityReport,
  type StructuralChange,
  type StyleChangeDetail,
  type VisualDiffSummary,
} from "./comparison-types";
import { matchElements } from "./element-matching";

const TRACKED_STYLE_KEYS: readonly (keyof ComputedStyleSnapshot)[] = [
  "color",
  "backgroundColor",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "lineHeight",
  "borderRadius",
  "borderColor",
  "borderWidth",
  "padding",
  "margin",
  "gap",
  "display",
  "flexDirection",
  "boxShadow",
  "opacity",
];

function formatElementLabel(el: CapturedElement): string {
  const snippet = el.text.trim().slice(0, 42);
  if (snippet) {
    return `<${el.tagName}> "${snippet}${el.text.trim().length > 42 ? "…" : ""}"`;
  }
  if (el.accessibleName) {
    return `<${el.tagName}> (${el.accessibleName.slice(0, 36)})`;
  }
  return `<${el.tagName}>`;
}

export function buildCompatibilityReport(
  before: Snapshot,
  after: Snapshot,
): CompatibilityReport {
  const sameUrl = before.normalizedUrl === after.normalizedUrl;
  const sameDomain = before.domain === after.domain;
  const sameViewport =
    before.viewport.width === after.viewport.width &&
    before.viewport.height === after.viewport.height;
  const sameDpr =
    before.viewport.devicePixelRatio === after.viewport.devicePixelRatio;

  const warnings: string[] = [];
  if (!sameDomain) {
    warnings.push(
      `Snapshots are from different domains (${before.domain} vs ${after.domain}).`,
    );
  } else if (!sameUrl) {
    warnings.push(
      "Snapshots have different URLs; structural matches may be less reliable.",
    );
  }
  if (!sameViewport) {
    warnings.push(
      `Viewport sizes differ (${before.viewport.width}×${before.viewport.height} vs ${after.viewport.width}×${after.viewport.height}). Layout shifts and pixel diffs may reflect responsive breakpoints.`,
    );
  }
  if (!sameDpr) {
    warnings.push(
      `Device pixel ratios differ (${before.viewport.devicePixelRatio}x vs ${after.viewport.devicePixelRatio}x).`,
    );
  }
  if (
    before.extraction.status === "partial" ||
    after.extraction.status === "partial"
  ) {
    warnings.push(
      "One or both snapshots have partial DOM extraction; some changes may be missing.",
    );
  }

  return {
    sameUrl,
    sameDomain,
    sameViewport,
    sameDpr,
    beforeViewport: { ...before.viewport },
    afterViewport: { ...after.viewport },
    warnings,
  };
}

function diffStyles(
  before: ComputedStyleSnapshot,
  after: ComputedStyleSnapshot,
): StyleChangeDetail[] {
  const diffs: StyleChangeDetail[] = [];
  for (const key of TRACKED_STYLE_KEYS) {
    const oldVal = before[key] ?? null;
    const newVal = after[key] ?? null;
    if (oldVal !== newVal) {
      diffs.push({ property: key, before: oldVal, after: newVal });
    }
  }
  return diffs;
}

/**
 * Computes deterministic structural changes between two immutable snapshots.
 * Never mutates either source snapshot.
 */
export function compareSnapshotsStructurally(
  before: Snapshot,
  after: Snapshot,
  settingsOverrides: Partial<ComparisonSettings> = {},
  visualDiff: VisualDiffSummary | null = null,
): ComparisonResult {
  const settings: ComparisonSettings = {
    ...DEFAULT_COMPARISON_SETTINGS,
    ...settingsOverrides,
  };
  const compatibility = buildCompatibilityReport(before, after);
  const matching = matchElements(before.dom.elements, after.dom.elements);
  const changes: StructuralChange[] = [];
  let seq = 1;

  for (const el of matching.unmatchedOld) {
    changes.push({
      id: `chg_${seq++}`,
      type: "removed",
      tagName: el.tagName,
      role: el.role,
      oldElementId: el.id,
      newElementId: null,
      oldBounds: { ...el.bounds },
      newBounds: null,
      summary: `Removed ${formatElementLabel(el)}`,
      changedFields: ["element"],
      confidence: "high",
    });
  }

  for (const el of matching.unmatchedNew) {
    changes.push({
      id: `chg_${seq++}`,
      type: "added",
      tagName: el.tagName,
      role: el.role,
      oldElementId: null,
      newElementId: el.id,
      oldBounds: null,
      newBounds: { ...el.bounds },
      summary: `Added ${formatElementLabel(el)}`,
      changedFields: ["element"],
      confidence: "high",
    });
  }

  let ambiguousCount = 0;

  for (const match of matching.matches) {
    if (match.ambiguous) {
      ambiguousCount += 1;
    }
    const { oldElement: oldEl, newElement: newEl } = match;
    const textChanged = oldEl.text.trim() !== newEl.text.trim();
    const styleChanges = diffStyles(oldEl.styles, newEl.styles);
    const assetChanged =
      JSON.stringify(oldEl.assets) !== JSON.stringify(newEl.assets);

    const dx = Math.round(newEl.bounds.docX - oldEl.bounds.docX);
    const dy = Math.round(newEl.bounds.docY - oldEl.bounds.docY);
    const dw = Math.round(newEl.bounds.width - oldEl.bounds.width);
    const dh = Math.round(newEl.bounds.height - oldEl.bounds.height);

    const moved =
      Math.abs(dx) >= settings.moveTolerancePx ||
      Math.abs(dy) >= settings.moveTolerancePx;
    const resized =
      Math.abs(dw) >= settings.resizeTolerancePx ||
      Math.abs(dh) >= settings.resizeTolerancePx;

    if (textChanged || styleChanges.length > 0 || assetChanged) {
      const changedFields: string[] = [];
      if (textChanged) changedFields.push("text");
      if (assetChanged) changedFields.push("assets");
      for (const sc of styleChanges) {
        changedFields.push(`style.${sc.property}`);
      }

      const parts: string[] = [];
      if (textChanged) parts.push("text");
      if (styleChanges.length > 0) {
        parts.push(
          `${styleChanges.length} style prop${styleChanges.length === 1 ? "" : "s"}`,
        );
      }
      if (assetChanged) parts.push("asset");

      changes.push({
        id: `chg_${seq++}`,
        type: "modified",
        tagName: newEl.tagName,
        role: newEl.role,
        oldElementId: oldEl.id,
        newElementId: newEl.id,
        oldBounds: { ...oldEl.bounds },
        newBounds: { ...newEl.bounds },
        summary: `Modified ${parts.join(", ")} on ${formatElementLabel(newEl)}`,
        changedFields,
        ...(textChanged
          ? { textChange: { before: oldEl.text, after: newEl.text } }
          : {}),
        ...(styleChanges.length > 0 ? { styleChanges } : {}),
        confidence: match.confidence,
        matchScore: match.score,
      });
    }

    if (moved) {
      changes.push({
        id: `chg_${seq++}`,
        type: "moved",
        tagName: newEl.tagName,
        role: newEl.role,
        oldElementId: oldEl.id,
        newElementId: newEl.id,
        oldBounds: { ...oldEl.bounds },
        newBounds: { ...newEl.bounds },
        summary: `Moved ${formatElementLabel(newEl)} by (${dx >= 0 ? "+" : ""}${dx}, ${dy >= 0 ? "+" : ""}${dy})px`,
        changedFields: ["bounds.docX", "bounds.docY"],
        confidence: match.confidence,
        matchScore: match.score,
      });
    }

    if (resized) {
      changes.push({
        id: `chg_${seq++}`,
        type: "resized",
        tagName: newEl.tagName,
        role: newEl.role,
        oldElementId: oldEl.id,
        newElementId: newEl.id,
        oldBounds: { ...oldEl.bounds },
        newBounds: { ...newEl.bounds },
        summary: `Resized ${formatElementLabel(newEl)} (${dw >= 0 ? "+" : ""}${dw}×${dh >= 0 ? "+" : ""}${dh}px)`,
        changedFields: ["bounds.width", "bounds.height"],
        confidence: match.confidence,
        matchScore: match.score,
      });
    }
  }

  const counts: Record<ChangeType, number> = {
    added: 0,
    removed: 0,
    modified: 0,
    moved: 0,
    resized: 0,
  };
  for (const chg of changes) {
    counts[chg.type] += 1;
  }

  const warnings = [...compatibility.warnings];
  if (ambiguousCount > 0) {
    warnings.push(
      `${ambiguousCount} element match${ambiguousCount === 1 ? "" : "es"} had close runner-up scores and are marked ambiguous.`,
    );
  }
  if (visualDiff?.downscaled) {
    warnings.push(
      `Visual pixel diff was downscaled to ${visualDiff.width}×${visualDiff.height}px for responsiveness.`,
    );
  }

  return {
    id: `cmp_${before.id}_${after.id}_${Date.now()}`,
    createdAt: new Date().toISOString(),
    beforeSnapshotId: before.id,
    afterSnapshotId: after.id,
    beforeUrl: before.url,
    afterUrl: after.url,
    compatibility,
    changes,
    counts,
    visualDiff,
    settings,
    warnings,
  };
}
