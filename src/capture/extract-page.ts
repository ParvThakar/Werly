import type {
  ExtractPageLimits,
  RawExtractedElement,
  RawPageExtractionResult,
} from "./capture-types";

/**
 * Self-contained DOM & computed style extractor executed inside the target
 * browser tab via `chrome.scripting.executeScript`.
 *
 * IMPORTANT: Because Chrome serializes this function with `.toString()`,
 * do not reference any module-level imports or external variables inside it.
 *
 * Privacy guarantees:
 * - Never reads `.value`, `.checked`, `.selectedOptions`, `document.cookie`,
 *   `localStorage`, `sessionStorage`, or scripts.
 * - Never collects text inside form controls or `[contenteditable]` regions.
 */
export function extractPageInTab(
  limits: ExtractPageLimits,
): RawPageExtractionResult {
  const SKIP_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "TEMPLATE",
    "META",
    "LINK",
    "HEAD",
    "BR",
    "HR",
  ]);
  const FORM_TAGS = new Set([
    "INPUT",
    "TEXTAREA",
    "SELECT",
    "OPTION",
    "OPTGROUP",
  ]);
  const LANDMARK_TAGS = new Set([
    "HEADER",
    "NAV",
    "MAIN",
    "FOOTER",
    "ASIDE",
    "SECTION",
    "ARTICLE",
  ]);
  const HEADING_TAGS = new Set(["H1", "H2", "H3", "H4", "H5", "H6"]);
  const TEXT_TAGS = new Set([
    "P",
    "SPAN",
    "LABEL",
    "LI",
    "BLOCKQUOTE",
    "FIGCAPTION",
    "CODE",
    "PRE",
    "STRONG",
    "EM",
    "SMALL",
    "TD",
    "TH",
  ]);
  const INTERACTIVE_TAGS = new Set(["A", "BUTTON", "SUMMARY"]);
  const MEDIA_TAGS = new Set(["IMG", "SVG", "PICTURE", "VIDEO", "CANVAS"]);

  const elements: RawExtractedElement[] = [];
  const rootElementIds: string[] = [];
  const warnings: string[] = [];
  let truncated = false;
  let iframeCount = 0;
  let crossOriginIframeCount = 0;
  let canvasCount = 0;
  let formControlsExcluded = 0;
  let nextId = 1;

  function normalizeText(raw: string, maxLen: number): string {
    const cleaned = raw.replace(/\s+/g, " ").trim();
    if (cleaned.length <= maxLen) return cleaned;
    return `${cleaned.slice(0, Math.max(0, maxLen - 1))}…`;
  }

  function isContentEditableEl(el: Element): boolean {
    if (el instanceof HTMLElement && el.isContentEditable) return true;
    const attr = el.getAttribute("contenteditable");
    return attr !== null && attr.toLowerCase() !== "false";
  }

  function isVisible(style: CSSStyleDeclaration, rect: DOMRect): boolean {
    if (style.display === "none") return false;
    if (style.visibility === "hidden" || style.visibility === "collapse") {
      return false;
    }
    const opacity = Number.parseFloat(style.opacity || "1");
    if (Number.isFinite(opacity) && opacity <= 0) return false;
    return rect.width > 0 && rect.height > 0;
  }

  function classifyTag(
    tag: string,
    role: string | null,
  ): RawExtractedElement["category"] {
    if (FORM_TAGS.has(tag)) return "form-control";
    if (LANDMARK_TAGS.has(tag)) return "landmark";
    if (HEADING_TAGS.has(tag)) return "heading";
    if (INTERACTIVE_TAGS.has(tag) || role === "button" || role === "link") {
      return "interactive";
    }
    if (MEDIA_TAGS.has(tag)) return "media";
    if (TEXT_TAGS.has(tag)) return "text";
    if (tag === "DIV" || tag === "UL" || tag === "OL" || tag === "TABLE") {
      return "container";
    }
    return "other";
  }

  function readDirectText(el: Element): string {
    if (FORM_TAGS.has(el.tagName) || isContentEditableEl(el)) {
      return "";
    }
    const parts: string[] = [];
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.textContent) {
        const chunk = node.textContent.trim();
        if (chunk) parts.push(chunk);
      }
    }
    return normalizeText(parts.join(" "), limits.maxTextLength);
  }

  function safeUrl(raw: string | null | undefined): string | undefined {
    if (!raw) return undefined;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > limits.maxAssetUrlLength) return undefined;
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

  function pickStyles(
    style: CSSStyleDeclaration,
  ): RawExtractedElement["styles"] {
    const out: RawExtractedElement["styles"] = {};
    const assign = (
      key: keyof RawExtractedElement["styles"],
      value: string,
      ignore: string[] = [],
    ) => {
      const trimmed = value.trim();
      if (!trimmed) return;
      if (ignore.includes(trimmed)) return;
      out[key] = trimmed;
    };

    assign("display", style.display);
    assign("position", style.position, ["static"]);
    assign("color", style.color);
    assign("backgroundColor", style.backgroundColor, [
      "rgba(0, 0, 0, 0)",
      "transparent",
    ]);
    assign("fontFamily", style.fontFamily);
    assign("fontSize", style.fontSize);
    assign("fontWeight", style.fontWeight);
    assign("lineHeight", style.lineHeight, ["normal"]);
    assign("letterSpacing", style.letterSpacing, ["normal"]);
    assign("textAlign", style.textAlign, ["start"]);
    assign("textTransform", style.textTransform, ["none"]);
    assign("borderRadius", style.borderRadius, ["0px"]);
    assign("borderWidth", style.borderWidth, ["0px"]);
    if (style.borderStyle && style.borderStyle !== "none") {
      assign("borderStyle", style.borderStyle);
      assign("borderColor", style.borderColor);
    }
    assign("padding", style.padding, ["0px"]);
    assign("margin", style.margin, ["0px"]);
    assign("gap", style.gap, ["normal", "0px"]);
    assign("boxShadow", style.boxShadow, ["none"]);
    assign("opacity", style.opacity, ["1"]);
    if (style.display.includes("flex")) {
      assign("flexDirection", style.flexDirection);
      assign("justifyContent", style.justifyContent);
      assign("alignItems", style.alignItems);
    }
    if (style.display.includes("grid")) {
      assign("gridTemplateColumns", style.gridTemplateColumns, ["none"]);
    }
    assign("zIndex", style.zIndex, ["auto"]);
    return out;
  }

  function extractAssets(
    el: Element,
    style: CSSStyleDeclaration,
    rect: DOMRect,
  ): RawExtractedElement["assets"] {
    const assets: RawExtractedElement["assets"] = [];
    if (el.tagName === "IMG") {
      const img = el as HTMLImageElement;
      const url = safeUrl(img.currentSrc || img.getAttribute("src"));
      const alt = img.alt
        ? normalizeText(img.alt, limits.maxAccessibleNameLength)
        : undefined;
      assets.push({
        kind: "image",
        ...(url ? { url } : {}),
        ...(alt ? { alt } : {}),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    } else if (el.tagName === "SVG") {
      assets.push({
        kind: "svg",
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    }

    const bg = style.backgroundImage;
    if (bg && bg.startsWith("url(") && assets.length < limits.maxAssetsPerElement) {
      const match = /url\(["']?([^"')]+)["']?\)/.exec(bg);
      const url = safeUrl(match?.[1]);
      if (url) {
        assets.push({ kind: "background-image", url });
      }
    }
    return assets.slice(0, limits.maxAssetsPerElement);
  }

  function walk(el: Element, parentId: string | null, depth: number): void {
    if (elements.length >= limits.maxElements) {
      truncated = true;
      return;
    }
    if (depth > limits.maxDepth) {
      truncated = true;
      return;
    }
    if (SKIP_TAGS.has(el.tagName)) {
      return;
    }

    if (el.tagName === "IFRAME") {
      iframeCount += 1;
      try {
        // Accessing contentDocument throws on cross-origin iframes.
        const doc = (el as HTMLIFrameElement).contentDocument;
        if (!doc) crossOriginIframeCount += 1;
      } catch {
        crossOriginIframeCount += 1;
      }
    }

    if (el.tagName === "CANVAS") {
      canvasCount += 1;
    }

    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const visible = isVisible(style, rect);

    if (!visible && el.tagName !== "BODY") {
      return;
    }

    const isFormOrEditable =
      FORM_TAGS.has(el.tagName) || isContentEditableEl(el);
    if (isFormOrEditable) {
      formControlsExcluded += 1;
    }

    const id = `n${nextId++}`;
    const role = el.getAttribute("role");
    const rawAriaLabel = isFormOrEditable
      ? el.getAttribute("aria-label")
      : el.getAttribute("aria-label") || el.getAttribute("title");
    const accessibleName = rawAriaLabel
      ? normalizeText(rawAriaLabel, limits.maxAccessibleNameLength)
      : null;

    const record: RawExtractedElement = {
      id,
      parentId,
      childIds: [],
      tagName: el.tagName.toLowerCase(),
      role,
      category: classifyTag(el.tagName, role),
      text: isFormOrEditable ? "" : readDirectText(el),
      accessibleName,
      rect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      },
      visible,
      styles: pickStyles(style),
      assets: extractAssets(el, style, rect),
    };

    elements.push(record);
    if (parentId === null) {
      rootElementIds.push(id);
    } else {
      const parent = elements.find((item) => item.id === parentId);
      if (parent) parent.childIds.push(id);
    }

    // Do not recurse into form controls, contenteditable regions, or inline SVG internals
    if (isFormOrEditable || el.tagName === "SVG") {
      return;
    }

    for (const child of el.children) {
      if (elements.length >= limits.maxElements) {
        truncated = true;
        break;
      }
      walk(child, id, depth + 1);
    }
  }

  if (document.body) {
    walk(document.body, null, 0);
  } else {
    warnings.push("Document body was not available during capture.");
  }

  const docEl = document.documentElement;
  return {
    url: window.location.href,
    title: document.title || "",
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1,
    },
    document: {
      width: Math.max(
        docEl?.scrollWidth ?? 0,
        document.body?.scrollWidth ?? 0,
        window.innerWidth,
      ),
      height: Math.max(
        docEl?.scrollHeight ?? 0,
        document.body?.scrollHeight ?? 0,
        window.innerHeight,
      ),
    },
    scroll: {
      x: window.scrollX || 0,
      y: window.scrollY || 0,
    },
    elements,
    rootElementIds,
    warnings,
    truncated,
    iframeCount,
    crossOriginIframeCount,
    canvasCount,
    formControlsExcluded,
  };
}
