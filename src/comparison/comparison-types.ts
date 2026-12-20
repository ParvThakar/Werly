import type { BoundingRect } from "../shared/types/snapshot";

export type ChangeType =
  | "added"
  | "removed"
  | "modified"
  | "moved"
  | "resized";

export type MatchConfidence = "high" | "medium" | "low" | "ambiguous";

export type VisualDiffMode = "side-by-side" | "overlay" | "diff";

export interface StyleChangeDetail {
  property: string;
  before: string | null;
  after: string | null;
}

export interface StructuralChange {
  id: string;
  type: ChangeType;
  tagName: string;
  role: string | null;
  oldElementId: string | null;
  newElementId: string | null;
  oldBounds: BoundingRect | null;
  newBounds: BoundingRect | null;
  summary: string;
  changedFields: string[];
  textChange?: {
    before: string;
    after: string;
  };
  styleChanges?: StyleChangeDetail[];
  confidence: MatchConfidence;
  matchScore?: number;
}

export interface CompatibilityReport {
  sameUrl: boolean;
  sameDomain: boolean;
  sameViewport: boolean;
  sameDpr: boolean;
  beforeViewport: { width: number; height: number; devicePixelRatio: number };
  afterViewport: { width: number; height: number; devicePixelRatio: number };
  warnings: string[];
}

export interface VisualDiffSummary {
  width: number;
  height: number;
  originalBeforeSize: { width: number; height: number };
  originalAfterSize: { width: number; height: number };
  downscaled: boolean;
  dimensionsMismatch: boolean;
  totalPixels: number;
  changedPixels: number;
  changedPercentage: number;
  threshold: number;
  diffDataUrl: string | null;
}

export interface ComparisonSettings {
  /** Per-channel RGB delta (0..255) ignored to reduce antialiasing noise. */
  pixelThreshold: number;
  /** Minimum move distance (CSS px) to classify as moved. */
  moveTolerancePx: number;
  /** Minimum resize delta (CSS px) to classify as resized. */
  resizeTolerancePx: number;
  /** Maximum dimension used for pixel diff computation to keep UI responsive. */
  maxDiffDimension: number;
}

export const DEFAULT_COMPARISON_SETTINGS: ComparisonSettings = {
  pixelThreshold: 18,
  moveTolerancePx: 4,
  resizeTolerancePx: 4,
  maxDiffDimension: 1200,
};

export interface ComparisonResult {
  id: string;
  createdAt: string;
  beforeSnapshotId: string;
  afterSnapshotId: string;
  beforeUrl: string;
  afterUrl: string;
  compatibility: CompatibilityReport;
  changes: StructuralChange[];
  counts: Record<ChangeType, number>;
  visualDiff: VisualDiffSummary | null;
  settings: ComparisonSettings;
  warnings: string[];
}
