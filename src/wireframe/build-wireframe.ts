import type { Snapshot } from "../shared/types/snapshot";

export interface WireframeBlock {
  elementId: string;
  tagName: string;
  label: string;
  category: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
}

export interface WireframeModel {
  coordinateUnit: "document-css-px";
  canvasWidth: number;
  canvasHeight: number;
  blocks: WireframeBlock[];
}

export function escapeSvgText(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Converts captured element bounding rectangles into a deterministic
 * low-fidelity wireframe model in document CSS pixel coordinates.
 */
export function buildWireframe(snapshot: Snapshot): WireframeModel {
  const byId = new Map(snapshot.dom.elements.map((el) => [el.id, el]));
  const depths = new Map<string, number>();

  function getDepth(id: string): number {
    if (depths.has(id)) return depths.get(id)!;
    const el = byId.get(id);
    if (!el || !el.parentId || !byId.has(el.parentId)) {
      depths.set(id, 0);
      return 0;
    }
    const d = getDepth(el.parentId) + 1;
    depths.set(id, d);
    return d;
  }

  let maxRight = Math.max(snapshot.viewport.width, 320);
  let maxBottom = Math.max(snapshot.viewport.height, 240);
  const blocks: WireframeBlock[] = [];

  for (const el of snapshot.dom.elements) {
    if (!el.visible) continue;
    if (el.bounds.width < 8 || el.bounds.height < 8) continue;

    const x = Math.max(0, Math.round(el.bounds.docX));
    const y = Math.max(0, Math.round(el.bounds.docY));
    const width = Math.round(el.bounds.width);
    const height = Math.round(el.bounds.height);

    maxRight = Math.max(maxRight, x + width);
    maxBottom = Math.max(maxBottom, y + height);

    const label = el.text.trim()
      ? `${el.tagName}: ${el.text.trim().slice(0, 24)}`
      : el.role
        ? `${el.tagName}[${el.role}]`
        : el.tagName;

    blocks.push({
      elementId: el.id,
      tagName: el.tagName,
      label,
      category: el.category,
      x,
      y,
      width,
      height,
      depth: getDepth(el.id),
    });
  }

  // Sort shallowest first so nested blocks paint on top of containers.
  blocks.sort((a, b) => a.depth - b.depth);

  return {
    coordinateUnit: "document-css-px",
    canvasWidth: maxRight,
    canvasHeight: Math.min(maxBottom, 8000),
    blocks,
  };
}

/**
 * Generates a standalone safe SVG string using only <svg>, <rect>, and <text>
 * primitives with strict XML/SVG escaping.
 */
export function serializeWireframeToSvg(model: WireframeModel): string {
  const header = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${model.canvasWidth} ${model.canvasHeight}" width="${model.canvasWidth}" height="${model.canvasHeight}" role="img" aria-label="Werly low-fidelity wireframe">`;
  const bg = `<rect x="0" y="0" width="${model.canvasWidth}" height="${model.canvasHeight}" fill="#0d0f13" />`;

  const body = model.blocks
    .map((b) => {
      const fill =
        b.category === "media"
          ? "#1a202c"
          : b.category === "interactive"
            ? "#1e2738"
            : b.category === "landmark"
              ? "#151922"
              : "none";
      const stroke =
        b.category === "heading"
          ? "#7aa2f7"
          : b.category === "interactive"
            ? "#5b79b8"
            : "#353c4c";
      const rect = `<rect data-element-id="${escapeSvgText(b.elementId)}" x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="${fill}" stroke="${stroke}" stroke-width="1" />`;
      if (b.height >= 22 && b.width >= 60 && b.category !== "container") {
        const text = `<text x="${b.x + 6}" y="${b.y + 15}" fill="#b7c0d0" font-family="ui-monospace, monospace" font-size="11">${escapeSvgText(b.label)}</text>`;
        return `${rect}${text}`;
      }
      return rect;
    })
    .join("");

  return `${header}${bg}${body}</svg>`;
}
