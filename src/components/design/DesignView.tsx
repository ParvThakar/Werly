import { Download, Layers } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type {
  DesignTokenCategory,
  StructureNode,
} from "../../design-extraction/design-types";
import { buildDesignExtraction } from "../../design-extraction/infer-structure";
import type { Snapshot } from "../../shared/types/snapshot";
import { buildWireframe } from "../../wireframe/build-wireframe";
import { WireframeRenderer } from "../../wireframe/render-wireframe";
import { EmptyState } from "../common/EmptyState";
import { StatusBadge } from "../common/StatusBadge";

type DesignSubTab = "tokens" | "structure" | "wireframe";

interface DesignViewProps {
  snapshots: Snapshot[];
  initialSnapshotId?: string | null;
  onExportSnapshot: (snapshot: Snapshot) => void;
}

const TOKEN_CATEGORIES: readonly DesignTokenCategory[] = [
  "color",
  "typography",
  "spacing",
  "shape",
  "elevation",
  "layout",
];

function StructureTreeItem({
  node,
  depth,
  selectedId,
  onSelect,
}: {
  node: StructureNode;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const isSelected = selectedId === node.elementId;
  return (
    <li>
      <button
        type="button"
        className="werly-tree-row"
        aria-pressed={isSelected}
        style={{ paddingLeft: 8 + Math.min(depth, 6) * 10 }}
        onClick={() => onSelect(node.elementId)}
      >
        <code className="werly-element-tag">&lt;{node.tagName}&gt;</code>
        {node.inferredKind && (
          <StatusBadge
            tone={node.provenance === "inferred" ? "planned" : "neutral"}
          >
            {node.inferredKind}
            {node.provenance === "inferred" ? "*" : ""}
          </StatusBadge>
        )}
        {node.textPreview && (
          <span className="werly-element-text">{node.textPreview}</span>
        )}
      </button>
      {node.children.length > 0 && depth < 5 && (
        <ul className="werly-tree-list">
          {node.children.slice(0, 20).map((child) => (
            <StructureTreeItem
              key={child.elementId}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function DesignView({
  snapshots,
  initialSnapshotId,
  onExportSnapshot,
}: DesignViewProps) {
  const [snapshotId, setSnapshotId] = useState<string>("");
  const [subTab, setSubTab] = useState<DesignSubTab>("tokens");
  const [selectedElementId, setSelectedElementId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (snapshots.length === 0) return;
    if (
      initialSnapshotId &&
      snapshots.some((s) => s.id === initialSnapshotId)
    ) {
      setSnapshotId(initialSnapshotId);
      return;
    }
    if (!snapshotId || !snapshots.some((s) => s.id === snapshotId)) {
      setSnapshotId(snapshots[0].id);
    }
  }, [snapshots, initialSnapshotId, snapshotId]);

  const snapshot = useMemo(
    () => snapshots.find((s) => s.id === snapshotId) ?? null,
    [snapshots, snapshotId],
  );

  const extraction = useMemo(
    () => (snapshot ? buildDesignExtraction(snapshot) : null),
    [snapshot],
  );
  const wireframe = useMemo(
    () => (snapshot ? buildWireframe(snapshot) : null),
    [snapshot],
  );

  const selectedElement = useMemo(
    () =>
      snapshot?.dom.elements.find((el) => el.id === selectedElementId) ?? null,
    [snapshot, selectedElementId],
  );

  if (snapshots.length === 0 || !snapshot || !extraction || !wireframe) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="werly-section-header">
          <h1 className="werly-section-title">Design</h1>
        </div>
        <EmptyState
          icon={Layers}
          title="No snapshots available"
          description="Save a snapshot to the Library first to extract observed design tokens, inferred structure, and an interactive wireframe."
          note="Observed styles and inferred roles are always clearly distinguished."
        />
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="werly-section-header">
        <h1 className="werly-section-title">Design</h1>
        <button
          type="button"
          className="werly-button"
          style={{ padding: "5px 9px", fontSize: 11 }}
          onClick={() => onExportSnapshot(snapshot)}
        >
          <Download size={12} aria-hidden="true" />
          Export
        </button>
      </div>

      <section className="werly-card">
        <label className="werly-field">
          <span className="werly-card-label">Snapshot</span>
          <select
            className="werly-select werly-select-full"
            value={snapshotId}
            onChange={(e) => {
              setSnapshotId(e.target.value);
              setSelectedElementId(null);
            }}
          >
            {snapshots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} · {s.viewport.width}×{s.viewport.height} (
                {new Date(s.capturedAt).toLocaleDateString()})
              </option>
            ))}
          </select>
        </label>

        <div className="werly-tab-meta">
          <span>{extraction.coverage.elementsAnalyzed} elements</span>
          <span>{extraction.tokens.length} repeated tokens</span>
          <span>{extraction.oneOffCount} one-offs excluded</span>
        </div>

        <div className="werly-segmented">
          {(["tokens", "structure", "wireframe"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              className="werly-seg-btn"
              aria-pressed={subTab === tab}
              onClick={() => setSubTab(tab)}
            >
              {tab === "tokens"
                ? "Tokens"
                : tab === "structure"
                  ? "Structure"
                  : "Wireframe"}
            </button>
          ))}
        </div>
      </section>

      {subTab === "tokens" && (
        <section className="werly-card" aria-label="Design tokens">
          {extraction.tokens.length === 0 ? (
            <p className="werly-helper-text">
              No repeated style tokens (≥ 2 occurrences) were found in this
              snapshot.
            </p>
          ) : (
            TOKEN_CATEGORIES.map((category) => {
              const items = extraction.tokens.filter(
                (t) => t.category === category,
              );
              if (items.length === 0) return null;
              return (
                <div key={category} className="werly-token-group">
                  <span className="werly-card-label">
                    {category} ({items.length})
                  </span>
                  <ul className="werly-token-list">
                    {items.slice(0, 14).map((token) => (
                      <li key={token.id} className="werly-token-row">
                        <div className="werly-token-main">
                          {category === "color" && (
                            <span
                              className="werly-color-swatch"
                              style={{ background: token.value }}
                              aria-hidden="true"
                            />
                          )}
                          <code className="werly-token-value">
                            {token.value}
                          </code>
                        </div>
                        <div className="werly-token-meta">
                          <span>{token.occurrences}×</span>
                          <StatusBadge
                            tone={
                              token.provenance === "normalized"
                                ? "planned"
                                : "neutral"
                            }
                          >
                            {token.provenance}
                          </StatusBadge>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
        </section>
      )}

      {subTab === "structure" && (
        <section className="werly-card" aria-label="Page structure">
          <p className="werly-helper-text">
            Items marked <code>*</code> are inferred hypotheses from layout and
            sibling patterns, not original source component names.
          </p>

          {extraction.repeatedPatterns.length > 0 && (
            <div className="werly-notice">
              <span>
                <strong>Inferred patterns:</strong>{" "}
                {extraction.repeatedPatterns.map((p) => p.label).join(" · ")}
              </span>
            </div>
          )}

          <ul className="werly-tree-list werly-tree-root">
            {extraction.structure.map((node) => (
              <StructureTreeItem
                key={node.elementId}
                node={node}
                depth={0}
                selectedId={selectedElementId}
                onSelect={setSelectedElementId}
              />
            ))}
          </ul>
        </section>
      )}

      {subTab === "wireframe" && (
        <section className="werly-card" aria-label="Wireframe view">
          <WireframeRenderer
            model={wireframe}
            selectedElementId={selectedElementId}
            onSelectElement={setSelectedElementId}
          />
        </section>
      )}

      {selectedElement && (
        <section className="werly-card" aria-label="Selected element inspector">
          <div className="werly-card-top">
            <span className="werly-card-label">
              Inspector · &lt;{selectedElement.tagName}&gt;
            </span>
            <button
              type="button"
              className="werly-button"
              style={{ padding: "2px 7px", fontSize: 10.5 }}
              onClick={() => setSelectedElementId(null)}
            >
              Close
            </button>
          </div>
          {selectedElement.text && (
            <p className="werly-helper-text">{selectedElement.text}</p>
          )}
          <dl className="werly-meta-grid">
            <div>
              <dt>Position (doc)</dt>
              <dd>
                {Math.round(selectedElement.bounds.docX)},{" "}
                {Math.round(selectedElement.bounds.docY)}px
              </dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>
                {Math.round(selectedElement.bounds.width)}×
                {Math.round(selectedElement.bounds.height)}px
              </dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{selectedElement.category}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>{selectedElement.role ?? "none"}</dd>
            </div>
          </dl>
          <ul className="werly-style-diff-list">
            {Object.entries(selectedElement.styles)
              .slice(0, 12)
              .map(([prop, val]) => (
                <li key={prop}>
                  <code>{prop}</code>: {val}
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}
