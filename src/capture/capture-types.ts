import type {
  AssetReference,
  ComputedStyleSnapshot,
  ElementCategory,
} from "../shared/types/snapshot";

export type CaptureStage =
  | "resolving_tab"
  | "capturing_screenshot"
  | "extracting_dom"
  | "validating";

export interface CaptureProgress {
  stage: CaptureStage;
  message: string;
}

export interface RawExtractedElement {
  id: string;
  parentId: string | null;
  childIds: string[];
  tagName: string;
  role: string | null;
  category: ElementCategory;
  text: string;
  accessibleName: string | null;
  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  visible: boolean;
  styles: ComputedStyleSnapshot;
  assets: AssetReference[];
}

export interface RawPageExtractionResult {
  url: string;
  title: string;
  viewport: {
    width: number;
    height: number;
    devicePixelRatio: number;
  };
  document: {
    width: number;
    height: number;
  };
  scroll: {
    x: number;
    y: number;
  };
  elements: RawExtractedElement[];
  rootElementIds: string[];
  warnings: string[];
  truncated: boolean;
  iframeCount: number;
  crossOriginIframeCount: number;
  canvasCount: number;
  formControlsExcluded: number;
}

export interface ExtractPageLimits {
  maxElements: number;
  maxDepth: number;
  maxTextLength: number;
  maxAccessibleNameLength: number;
  maxAssetsPerElement: number;
  maxAssetUrlLength: number;
}
