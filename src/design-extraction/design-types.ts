import type { BoundingRect } from "../shared/types/snapshot";

export type DataProvenance = "observed" | "normalized" | "inferred";

export type DesignTokenCategory =
  | "color"
  | "typography"
  | "spacing"
  | "shape"
  | "elevation"
  | "layout";

export interface DesignToken {
  id: string;
  name: string;
  category: DesignTokenCategory;
  role: string;
  value: string;
  originalValues: string[];
  occurrences: number;
  evidenceElementIds: string[];
  provenance: DataProvenance;
  confidence?: "high" | "medium" | "low";
  explanation?: string;
}

export type InferredSectionKind =
  | "header"
  | "navigation"
  | "hero"
  | "main"
  | "section"
  | "card-group"
  | "card"
  | "sidebar"
  | "footer"
  | "form"
  | "list"
  | "media"
  | "control";

export interface StructureNode {
  elementId: string;
  tagName: string;
  observedRole: string | null;
  inferredKind: InferredSectionKind | null;
  inferredReason: string | null;
  provenance: DataProvenance;
  textPreview: string;
  bounds: BoundingRect;
  children: StructureNode[];
}

export interface RepeatedPattern {
  id: string;
  label: string;
  provenance: "inferred";
  parentElementId: string;
  elementIds: string[];
  count: number;
  signature: string;
}

export interface DesignExtractionResult {
  snapshotId: string;
  extractedAt: string;
  tokens: DesignToken[];
  oneOffCount: number;
  structure: StructureNode[];
  repeatedPatterns: RepeatedPattern[];
  coverage: {
    elementsAnalyzed: number;
    elementsWithStyles: number;
    warnings: string[];
  };
}
