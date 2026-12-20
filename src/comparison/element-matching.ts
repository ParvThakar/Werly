import type { CapturedElement } from "../shared/types/snapshot";
import type { MatchConfidence } from "./comparison-types";

export interface ElementMatch {
  oldElement: CapturedElement;
  newElement: CapturedElement;
  score: number;
  confidence: MatchConfidence;
  ambiguous: boolean;
}

export interface MatchingResult {
  matches: ElementMatch[];
  unmatchedOld: CapturedElement[];
  unmatchedNew: CapturedElement[];
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length > 0),
  );
}

export function computeTextSimilarity(a: string, b: string): number {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (!normA && !normB) return 0;
  if (normA === normB) return 1;
  if (!normA || !normB) return 0;

  const setA = tokenize(normA);
  const setB = tokenize(normB);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function computeAssetOverlap(a: CapturedElement, b: CapturedElement): number {
  const urlsA = new Set(a.assets.map((item) => item.url).filter(Boolean));
  const urlsB = new Set(b.assets.map((item) => item.url).filter(Boolean));
  if (urlsA.size === 0 || urlsB.size === 0) return 0;

  let shared = 0;
  for (const url of urlsA) {
    if (urlsB.has(url)) shared += 1;
  }
  return shared / Math.max(urlsA.size, urlsB.size);
}

function proximityScore(delta: number, scale: number): number {
  return Math.max(0, 1 - Math.abs(delta) / scale);
}

/**
 * Computes a multi-signal similarity score in [0, 1] between two elements
 * from earlier and later snapshots.
 */
export function scoreElementPair(
  oldEl: CapturedElement,
  newEl: CapturedElement,
  oldParentTag?: string,
  newParentTag?: string,
): number {
  // Incompatible tag & category rarely represent the same element.
  if (oldEl.tagName !== newEl.tagName && oldEl.category !== newEl.category) {
    return 0;
  }

  let score = 0;
  let weightSum = 0;

  // Fingerprint exact match is a strong hint (not sole identity)
  weightSum += 0.22;
  if (oldEl.fingerprint === newEl.fingerprint) {
    score += 0.22;
  }

  // Tag & role alignment
  weightSum += 0.16;
  if (oldEl.tagName === newEl.tagName) {
    score += 0.12;
  }
  if ((oldEl.role ?? "") === (newEl.role ?? "")) {
    score += 0.04;
  }

  // Text similarity
  const hasText = Boolean(oldEl.text.trim() || newEl.text.trim());
  if (hasText) {
    weightSum += 0.26;
    score += 0.26 * computeTextSimilarity(oldEl.text, newEl.text);
  }

  // Accessible name
  const hasAria = Boolean(
    oldEl.accessibleName?.trim() || newEl.accessibleName?.trim(),
  );
  if (hasAria) {
    weightSum += 0.1;
    score +=
      0.1 *
      computeTextSimilarity(
        oldEl.accessibleName ?? "",
        newEl.accessibleName ?? "",
      );
  }

  // Asset URL overlap
  if (oldEl.assets.length > 0 && newEl.assets.length > 0) {
    weightSum += 0.12;
    score += 0.12 * computeAssetOverlap(oldEl, newEl);
  }

  // Geometry similarity (position + size in document CSS px)
  weightSum += 0.16;
  const posScore =
    (proximityScore(oldEl.bounds.docX - newEl.bounds.docX, 400) +
      proximityScore(oldEl.bounds.docY - newEl.bounds.docY, 600)) /
    2;
  const sizeScore =
    (proximityScore(oldEl.bounds.width - newEl.bounds.width, 300) +
      proximityScore(oldEl.bounds.height - newEl.bounds.height, 240)) /
    2;
  score += 0.16 * (0.55 * posScore + 0.45 * sizeScore);

  // Parent context
  if (oldParentTag || newParentTag) {
    weightSum += 0.06;
    if (oldParentTag && newParentTag && oldParentTag === newParentTag) {
      score += 0.06;
    }
  }

  return weightSum === 0 ? 0 : Math.min(1, score / weightSum);
}

function classifyConfidence(score: number, ambiguous: boolean): MatchConfidence {
  if (ambiguous) return "ambiguous";
  if (score >= 0.78) return "high";
  if (score >= 0.56) return "medium";
  return "low";
}

/**
 * Matches elements across two snapshots greedily by highest multi-signal
 * similarity score while marking close runner-up pairs as ambiguous.
 */
export function matchElements(
  oldElements: CapturedElement[],
  newElements: CapturedElement[],
  minScore = 0.45,
): MatchingResult {
  const oldById = new Map(oldElements.map((el) => [el.id, el]));
  const newById = new Map(newElements.map((el) => [el.id, el]));

  const candidates: Array<{
    oldEl: CapturedElement;
    newEl: CapturedElement;
    score: number;
  }> = [];

  for (const oldEl of oldElements) {
    const oldParentTag = oldEl.parentId
      ? oldById.get(oldEl.parentId)?.tagName
      : undefined;
    for (const newEl of newElements) {
      const newParentTag = newEl.parentId
        ? newById.get(newEl.parentId)?.tagName
        : undefined;
      const score = scoreElementPair(oldEl, newEl, oldParentTag, newParentTag);
      if (score >= minScore) {
        candidates.push({ oldEl, newEl, score });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const usedOld = new Set<string>();
  const usedNew = new Set<string>();
  const matches: ElementMatch[] = [];

  // Track best runner-up score per old element to surface ambiguous matches.
  const scoresByOld = new Map<string, number[]>();
  for (const c of candidates) {
    const list = scoresByOld.get(c.oldEl.id) ?? [];
    list.push(c.score);
    scoresByOld.set(c.oldEl.id, list);
  }

  for (const candidate of candidates) {
    if (usedOld.has(candidate.oldEl.id) || usedNew.has(candidate.newEl.id)) {
      continue;
    }
    usedOld.add(candidate.oldEl.id);
    usedNew.add(candidate.newEl.id);

    const oldScores = scoresByOld.get(candidate.oldEl.id) ?? [];
    const runnerUp = oldScores[1] ?? 0;
    const ambiguous =
      runnerUp >= minScore && candidate.score - runnerUp < 0.06;

    matches.push({
      oldElement: candidate.oldEl,
      newElement: candidate.newEl,
      score: Math.round(candidate.score * 100) / 100,
      confidence: classifyConfidence(candidate.score, ambiguous),
      ambiguous,
    });
  }

  const unmatchedOld = oldElements.filter((el) => !usedOld.has(el.id));
  const unmatchedNew = newElements.filter((el) => !usedNew.has(el.id));

  return { matches, unmatchedOld, unmatchedNew };
}
