import type { CapturedElement, Snapshot } from "../shared/types/snapshot";
import type {
  DesignExtractionResult,
  InferredSectionKind,
  RepeatedPattern,
  StructureNode,
} from "./design-types";
import { extractDesignTokens } from "./extract-tokens";

function inferKind(
  el: CapturedElement,
  viewportWidth: number,
  viewportHeight: number,
  cardIds: Set<string>,
  cardGroupIds: Set<string>,
): { kind: InferredSectionKind | null; reason: string | null } {
  const tag = el.tagName.toLowerCase();
  const role = el.role?.toLowerCase() ?? "";

  if (cardGroupIds.has(el.id)) {
    return {
      kind: "card-group",
      reason: "Parent contains repeated similar sibling boxes.",
    };
  }
  if (cardIds.has(el.id)) {
    return {
      kind: "card",
      reason: "Matches sibling geometry and structure pattern.",
    };
  }

  if (tag === "header" || role === "banner") {
    return {
      kind: "header",
      reason: tag === "header" ? "Semantic <header> tag." : 'ARIA role="banner".',
    };
  }
  if (tag === "nav" || role === "navigation") {
    return {
      kind: "navigation",
      reason: tag === "nav" ? "Semantic <nav> tag." : 'ARIA role="navigation".',
    };
  }
  if (tag === "main" || role === "main") {
    return {
      kind: "main",
      reason: tag === "main" ? "Semantic <main> tag." : 'ARIA role="main".',
    };
  }
  if (tag === "footer" || role === "contentinfo") {
    return {
      kind: "footer",
      reason:
        tag === "footer" ? "Semantic <footer> tag." : 'ARIA role="contentinfo".',
    };
  }
  if (tag === "aside" || role === "complementary") {
    return {
      kind: "sidebar",
      reason: "Semantic <aside> or complementary role.",
    };
  }
  if (tag === "form") {
    return { kind: "form", reason: "Semantic <form> container." };
  }
  if (tag === "ul" || tag === "ol") {
    return { kind: "list", reason: `Semantic <${tag}> list container.` };
  }
  if (el.category === "media") {
    return { kind: "media", reason: `Media element <${tag}>.` };
  }
  if (el.category === "interactive") {
    return { kind: "control", reason: `Interactive element <${tag}>.` };
  }

  // Heuristic hero detection: wide, near top of document, substantial height
  if (
    (tag === "section" || tag === "div") &&
    el.bounds.docY < viewportHeight * 0.5 &&
    el.bounds.width >= viewportWidth * 0.65 &&
    el.bounds.height >= 200 &&
    el.bounds.height <= viewportHeight * 1.15 &&
    el.childIds.length > 0
  ) {
    return {
      kind: "hero",
      reason: "Wide upper-viewport container with substantial height.",
    };
  }

  if (tag === "section" || tag === "article") {
    return { kind: "section", reason: `Semantic <${tag}> container.` };
  }

  return { kind: null, reason: null };
}

function detectRepeatedPatterns(
  elements: CapturedElement[],
  byId: Map<string, CapturedElement>,
): {
  patterns: RepeatedPattern[];
  cardIds: Set<string>;
  cardGroupIds: Set<string>;
} {
  const patterns: RepeatedPattern[] = [];
  const cardIds = new Set<string>();
  const cardGroupIds = new Set<string>();
  let seq = 1;

  for (const parent of elements) {
    if (parent.childIds.length < 3) continue;

    const groups = new Map<string, CapturedElement[]>();
    for (const childId of parent.childIds) {
      const child = byId.get(childId);
      if (!child || !child.visible) continue;
      if (child.bounds.width < 60 || child.bounds.height < 40) continue;

      const wBucket = Math.round(child.bounds.width / 32) * 32;
      const hBucket = Math.round(child.bounds.height / 32) * 32;
      const sig = `${child.tagName}|${child.childIds.length}|${wBucket}x${hBucket}`;
      const list = groups.get(sig) ?? [];
      list.push(child);
      groups.set(sig, list);
    }

    for (const [sig, items] of groups.entries()) {
      if (items.length < 3) continue;
      const ids = items.map((item) => item.id);
      for (const id of ids) cardIds.add(id);
      cardGroupIds.add(parent.id);

      patterns.push({
        id: `pat_${seq++}`,
        label: `Repeated <${items[0].tagName}> group (${items.length}×)`,
        provenance: "inferred",
        parentElementId: parent.id,
        elementIds: ids,
        count: items.length,
        signature: sig,
      });
    }
  }

  return { patterns, cardIds, cardGroupIds };
}

/**
 * Produces the complete deterministic Phase 5 design extraction for a snapshot,
 * clearly labeling observed, normalized, and inferred outputs.
 */
export function buildDesignExtraction(
  snapshot: Snapshot,
): DesignExtractionResult {
  const byId = new Map(snapshot.dom.elements.map((el) => [el.id, el]));
  const { tokens, oneOffCount } = extractDesignTokens(snapshot, 2);
  const { patterns, cardIds, cardGroupIds } = detectRepeatedPatterns(
    snapshot.dom.elements,
    byId,
  );

  const visited = new Set<string>();

  function buildNode(el: CapturedElement): StructureNode {
    visited.add(el.id);
    const inferred = inferKind(
      el,
      snapshot.viewport.width,
      snapshot.viewport.height,
      cardIds,
      cardGroupIds,
    );
    const isDirectSemantic =
      el.role !== null ||
      ["header", "nav", "main", "footer", "aside", "form", "ul", "ol"].includes(
        el.tagName.toLowerCase(),
      );

    const children: StructureNode[] = [];
    for (const childId of el.childIds) {
      if (visited.has(childId)) continue;
      const child = byId.get(childId);
      if (child) {
        children.push(buildNode(child));
      }
    }

    return {
      elementId: el.id,
      tagName: el.tagName,
      observedRole: el.role,
      inferredKind: inferred.kind,
      inferredReason: inferred.reason,
      provenance: inferred.kind && !isDirectSemantic ? "inferred" : "observed",
      textPreview: el.text.slice(0, 64),
      bounds: { ...el.bounds },
      children,
    };
  }

  const structure: StructureNode[] = [];
  for (const rootId of snapshot.dom.rootElementIds) {
    const rootEl = byId.get(rootId);
    if (rootEl && !visited.has(rootEl.id)) {
      structure.push(buildNode(rootEl));
    }
  }

  const elementsWithStyles = snapshot.dom.elements.filter(
    (el) => Object.keys(el.styles).length > 0,
  ).length;

  const warnings: string[] = [...snapshot.extraction.warnings];
  if (oneOffCount > 0) {
    warnings.push(
      `${oneOffCount} one-off style value${oneOffCount === 1 ? "" : "s"} were excluded from confirmed tokens.`,
    );
  }

  return {
    snapshotId: snapshot.id,
    extractedAt: new Date().toISOString(),
    tokens,
    oneOffCount,
    structure,
    repeatedPatterns: patterns,
    coverage: {
      elementsAnalyzed: snapshot.dom.elements.length,
      elementsWithStyles,
      warnings,
    },
  };
}
