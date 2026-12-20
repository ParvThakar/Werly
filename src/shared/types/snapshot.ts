export const SNAPSHOT_SCHEMA_VERSION = 1;

export type ElementCategory =
  | "landmark"
  | "heading"
  | "text"
  | "interactive"
  | "media"
  | "container"
  | "form-control"
  | "other";

export type ExtractionStatus = "complete" | "partial";

export type CaptureScope = "visible-viewport" | "full-page";

export interface BoundingRect {
  /** Left edge relative to the viewport (CSS px). */
  x: number;
  /** Top edge relative to the viewport (CSS px). */
  y: number;
  /** Rendered width (CSS px). */
  width: number;
  /** Rendered height (CSS px). */
  height: number;
  /** Left edge relative to the document (CSS px). */
  docX: number;
  /** Top edge relative to the document (CSS px). */
  docY: number;
}

export interface ComputedStyleSnapshot {
  display?: string;
  position?: string;
  color?: string;
  backgroundColor?: string;
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  lineHeight?: string;
  letterSpacing?: string;
  textAlign?: string;
  textTransform?: string;
  borderRadius?: string;
  borderWidth?: string;
  borderColor?: string;
  borderStyle?: string;
  padding?: string;
  margin?: string;
  gap?: string;
  boxShadow?: string;
  opacity?: string;
  flexDirection?: string;
  justifyContent?: string;
  alignItems?: string;
  gridTemplateColumns?: string;
  zIndex?: string;
}

export interface AssetReference {
  kind: "image" | "svg" | "background-image";
  url?: string;
  alt?: string;
  width?: number;
  height?: number;
}

export interface CapturedElement {
  id: string;
  parentId: string | null;
  childIds: string[];
  tagName: string;
  role: string | null;
  category: ElementCategory;
  /** Normalized visible text excluding form control values. */
  text: string;
  accessibleName: string | null;
  bounds: BoundingRect;
  visible: boolean;
  styles: ComputedStyleSnapshot;
  assets: AssetReference[];
  fingerprint: string;
}

export interface CapturedPage {
  coordinateSystem: "viewport-and-document-css-px";
  scroll: {
    x: number;
    y: number;
  };
  elements: CapturedElement[];
  rootElementIds: string[];
  warnings: string[];
  truncated: boolean;
  iframeCount: number;
  crossOriginIframeCount: number;
  canvasCount: number;
  formControlsExcluded: number;
}

export interface Snapshot {
  id: string;
  schemaVersion: number;
  url: string;
  normalizedUrl: string;
  domain: string;
  title: string;
  capturedAt: string;
  viewport: {
    width: number;
    height: number;
    devicePixelRatio: number;
  };
  document: {
    width: number;
    height: number;
  };
  screenshot: {
    storageKey: string;
    mimeType: string;
    width: number;
    height: number;
    scope: CaptureScope;
  };
  dom: CapturedPage;
  extraction: {
    status: ExtractionStatus;
    warnings: string[];
    elementCount: number;
  };
}

/**
 * Phase 2 in-memory capture result for previewing before Phase 3 introduces
 * durable IndexedDB Blob storage.
 */
export interface CapturedSnapshotPreview {
  snapshot: Snapshot;
  screenshotDataUrl: string;
}
