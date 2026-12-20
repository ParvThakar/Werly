import { ZoomIn, ZoomOut } from "lucide-react";
import { useState } from "react";
import type { WireframeModel } from "./build-wireframe";

interface WireframeRendererProps {
  model: WireframeModel;
  selectedElementId: string | null;
  onSelectElement: (elementId: string) => void;
}

export function WireframeRenderer({
  model,
  selectedElementId,
  onSelectElement,
}: WireframeRendererProps) {
  const [zoom, setZoom] = useState(1);

  return (
    <div className="werly-wireframe-wrap">
      <div className="werly-wireframe-toolbar">
        <span className="werly-card-label">
          {model.canvasWidth}×{model.canvasHeight}px · {model.blocks.length}{" "}
          blocks
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            className="werly-icon-button"
            aria-label="Zoom out wireframe"
            title="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
          >
            <ZoomOut size={13} aria-hidden="true" />
          </button>
          <span style={{ fontSize: 10.5, color: "var(--text-muted)", minWidth: 34, textAlign: "center" }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="werly-icon-button"
            aria-label="Zoom in wireframe"
            title="Zoom in"
            onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
          >
            <ZoomIn size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="werly-wireframe-viewport">
        <svg
          viewBox={`0 0 ${model.canvasWidth} ${model.canvasHeight}`}
          style={{ width: `${zoom * 100}%`, height: "auto", display: "block" }}
          role="img"
          aria-label="Interactive low-fidelity wireframe"
        >
          <rect
            x={0}
            y={0}
            width={model.canvasWidth}
            height={model.canvasHeight}
            fill="#0d0f13"
          />
          {model.blocks.map((block) => {
            const isSelected = selectedElementId === block.elementId;
            const fill = isSelected
              ? "rgba(122, 162, 247, 0.24)"
              : block.category === "media"
                ? "rgba(38, 46, 62, 0.7)"
                : block.category === "interactive"
                  ? "rgba(42, 56, 84, 0.55)"
                  : block.category === "landmark"
                    ? "rgba(24, 29, 38, 0.6)"
                    : "transparent";
            const stroke = isSelected
              ? "#7aa2f7"
              : block.category === "heading"
                ? "#6c8fd8"
                : "#353c4c";

            return (
              <g
                key={block.elementId}
                style={{ cursor: "pointer" }}
                onClick={() => onSelectElement(block.elementId)}
              >
                <rect
                  x={block.x}
                  y={block.y}
                  width={block.width}
                  height={block.height}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isSelected ? 3 : 1}
                />
                {block.height >= 24 &&
                  block.width >= 72 &&
                  block.category !== "container" && (
                    <text
                      x={block.x + 6}
                      y={block.y + 16}
                      fill={isSelected ? "#eef3fc" : "#9aa4b6"}
                      fontFamily="ui-monospace, monospace"
                      fontSize={12}
                    >
                      {block.label}
                    </text>
                  )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
