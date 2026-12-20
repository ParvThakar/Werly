import {
  AlertTriangle,
  Download,
  GitCompareArrows,
  Loader2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_COMPARISON_SETTINGS,
  type ChangeType,
  type ComparisonResult,
  type StructuralChange,
  type VisualDiffMode,
  type VisualDiffSummary,
} from "../../comparison/comparison-types";
import { compareScreenshots } from "../../comparison/image-diff";
import { compareSnapshotsStructurally } from "../../comparison/structural-diff";
import type { Snapshot } from "../../shared/types/snapshot";
import { getScreenshotBlob } from "../../storage/snapshots-repository";
import { EmptyState } from "../common/EmptyState";
import { StatusBadge } from "../common/StatusBadge";

interface CompareViewProps {
  snapshots: Snapshot[];
  initialSnapshotId?: string | null;
  onExportComparison: (input: {
    beforeSnapshot: Snapshot;
    afterSnapshot: Snapshot;
    comparison: ComparisonResult;
  }) => void;
}

const CHANGE_FILTERS: ReadonlyArray<{ id: "all" | ChangeType; label: string }> = [
  { id: "all", label: "All" },
  { id: "added", label: "Added" },
  { id: "removed", label: "Removed" },
  { id: "modified", label: "Modified" },
  { id: "moved", label: "Moved" },
  { id: "resized", label: "Resized" },
];

function useObjectUrl(storageKey: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);

  useEffect(() => {
    let active = true;
    let created: string | null = null;
    setUrl(null);
    setBlob(null);
    if (!storageKey) return;

    getScreenshotBlob(storageKey)
      .then((result) => {
        if (!active || !result) return;
        setBlob(result);
        created = URL.createObjectURL(result);
        setUrl(created);
      })
      .catch(() => {
        if (active) {
          setBlob(null);
          setUrl(null);
        }
      });

    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [storageKey]);

  return { url, blob };
}

function getHighlightStyle(
  change: StructuralChange | null,
  snapshot: Snapshot,
  side: "before" | "after",
) {
  if (!change) return null;
  const bounds = side === "before" ? change.oldBounds : change.newBounds;
  if (!bounds) return null;
  const vw = Math.max(snapshot.viewport.width, 1);
  const vh = Math.max(snapshot.viewport.height, 1);
  if (bounds.x + bounds.width < 0 || bounds.y + bounds.height < 0) return null;
  if (bounds.x > vw || bounds.y > vh) return null;

  const left = Math.max(0, (bounds.x / vw) * 100);
  const top = Math.max(0, (bounds.y / vh) * 100);
  const width = Math.min(100 - left, (bounds.width / vw) * 100);
  const height = Math.min(100 - top, (bounds.height / vh) * 100);
  return {
    left: `${left}%`,
    top: `${top}%`,
    width: `${Math.max(width, 1)}%`,
    height: `${Math.max(height, 1)}%`,
  };
}

export function CompareView({
  snapshots,
  initialSnapshotId,
  onExportComparison,
}: CompareViewProps) {
  const [beforeId, setBeforeId] = useState<string>("");
  const [afterId, setAfterId] = useState<string>("");
  const [mode, setMode] = useState<VisualDiffMode>("side-by-side");
  const [overlayOpacity, setOverlayOpacity] = useState(50);
  const [pixelThreshold, setPixelThreshold] = useState(
    DEFAULT_COMPARISON_SETTINGS.pixelThreshold,
  );
  const [filterType, setFilterType] = useState<"all" | ChangeType>("all");
  const [selectedChangeId, setSelectedChangeId] = useState<string | null>(null);
  const [visualDiff, setVisualDiff] = useState<VisualDiffSummary | null>(null);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [computingDiff, setComputingDiff] = useState(false);

  useEffect(() => {
    if (snapshots.length < 2) return;
    if (initialSnapshotId) {
      const target = snapshots.find((s) => s.id === initialSnapshotId);
      const other = snapshots.find((s) => s.id !== initialSnapshotId);
      if (target && other) {
        setBeforeId(other.id);
        setAfterId(target.id);
        return;
      }
    }
    if (!beforeId || !snapshots.some((s) => s.id === beforeId)) {
      setBeforeId(snapshots[1].id);
    }
    if (!afterId || !snapshots.some((s) => s.id === afterId)) {
      setAfterId(snapshots[0].id);
    }
  }, [snapshots, initialSnapshotId, beforeId, afterId]);

  const beforeSnap = useMemo(
    () => snapshots.find((s) => s.id === beforeId) ?? null,
    [snapshots, beforeId],
  );
  const afterSnap = useMemo(
    () => snapshots.find((s) => s.id === afterId) ?? null,
    [snapshots, afterId],
  );

  const beforeImg = useObjectUrl(beforeSnap?.screenshot.storageKey ?? null);
  const afterImg = useObjectUrl(afterSnap?.screenshot.storageKey ?? null);

  useEffect(() => {
    let active = true;
    setVisualDiff(null);
    setDiffError(null);
    if (!beforeImg.blob || !afterImg.blob || beforeId === afterId) return;

    setComputingDiff(true);
    compareScreenshots(beforeImg.blob, afterImg.blob, {
      threshold: pixelThreshold,
    })
      .then((summary) => {
        if (active) setVisualDiff(summary);
      })
      .catch((error: unknown) => {
        if (active) {
          setDiffError(
            error instanceof Error
              ? error.message
              : "Could not compute visual pixel diff.",
          );
        }
      })
      .finally(() => {
        if (active) setComputingDiff(false);
      });

    return () => {
      active = false;
    };
  }, [beforeImg.blob, afterImg.blob, beforeId, afterId, pixelThreshold]);

  const comparison = useMemo(() => {
    if (!beforeSnap || !afterSnap || beforeSnap.id === afterSnap.id) {
      return null;
    }
    return compareSnapshotsStructurally(
      beforeSnap,
      afterSnap,
      { pixelThreshold },
      visualDiff,
    );
  }, [beforeSnap, afterSnap, pixelThreshold, visualDiff]);

  const filteredChanges = useMemo(() => {
    if (!comparison) return [];
    if (filterType === "all") return comparison.changes;
    return comparison.changes.filter((c) => c.type === filterType);
  }, [comparison, filterType]);

  const selectedChange = useMemo(
    () =>
      comparison?.changes.find((c) => c.id === selectedChangeId) ?? null,
    [comparison, selectedChangeId],
  );

  if (snapshots.length < 2) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="werly-section-header">
          <h1 className="werly-section-title">Compare</h1>
        </div>
        <EmptyState
          icon={GitCompareArrows}
          title="Save at least two snapshots"
          description="Capture and save two snapshots to the Library to compare their visual appearance and structural DOM changes."
          note="Original snapshots remain immutable during comparison."
        />
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="werly-section-header">
        <h1 className="werly-section-title">Compare</h1>
        {comparison && beforeSnap && afterSnap && (
          <button
            type="button"
            className="werly-button"
            style={{ padding: "5px 9px", fontSize: 11 }}
            onClick={() =>
              onExportComparison({
                beforeSnapshot: beforeSnap,
                afterSnapshot: afterSnap,
                comparison,
              })
            }
          >
            <Download size={12} aria-hidden="true" />
            Export
          </button>
        )}
      </div>

      <section className="werly-card" aria-label="Snapshot selectors">
        <label className="werly-field">
          <span className="werly-card-label">Earlier (Before)</span>
          <select
            className="werly-select werly-select-full"
            value={beforeId}
            onChange={(e) => {
              setBeforeId(e.target.value);
              setSelectedChangeId(null);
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

        <label className="werly-field">
          <span className="werly-card-label">Later (After)</span>
          <select
            className="werly-select werly-select-full"
            value={afterId}
            onChange={(e) => {
              setAfterId(e.target.value);
              setSelectedChangeId(null);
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

        {beforeId === afterId && (
          <div className="werly-notice werly-notice-warning">
            <span>Select two different snapshots to compare.</span>
          </div>
        )}
      </section>

      {comparison && beforeSnap && afterSnap && (
        <>
          {comparison.warnings.length > 0 && (
            <div className="werly-notice werly-notice-warning" role="note">
              <AlertTriangle
                size={14}
                style={{ flexShrink: 0, marginTop: 1 }}
                aria-hidden="true"
              />
              <ul className="werly-warning-list">
                {comparison.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <section className="werly-card" aria-label="Visual comparison">
            <div className="werly-segmented">
              {(["side-by-side", "overlay", "diff"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className="werly-seg-btn"
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                >
                  {m === "side-by-side"
                    ? "Side-by-side"
                    : m === "overlay"
                      ? "Overlay"
                      : "Visual diff"}
                </button>
              ))}
            </div>

            {mode === "side-by-side" && (
              <div className="werly-compare-grid">
                <div className="werly-compare-pane">
                  <span className="werly-pane-label">Before</span>
                  <div className="werly-highlight-container">
                    {beforeImg.url ? (
                      <img
                        src={beforeImg.url}
                        alt={`Before: ${beforeSnap.title}`}
                        className="werly-compare-img"
                      />
                    ) : (
                      <div className="werly-skeleton" style={{ height: 80 }} />
                    )}
                    {getHighlightStyle(selectedChange, beforeSnap, "before") && (
                      <span
                        className="werly-highlight-box"
                        style={
                          getHighlightStyle(
                            selectedChange,
                            beforeSnap,
                            "before",
                          )!
                        }
                      />
                    )}
                  </div>
                </div>
                <div className="werly-compare-pane">
                  <span className="werly-pane-label">After</span>
                  <div className="werly-highlight-container">
                    {afterImg.url ? (
                      <img
                        src={afterImg.url}
                        alt={`After: ${afterSnap.title}`}
                        className="werly-compare-img"
                      />
                    ) : (
                      <div className="werly-skeleton" style={{ height: 80 }} />
                    )}
                    {getHighlightStyle(selectedChange, afterSnap, "after") && (
                      <span
                        className="werly-highlight-box werly-highlight-after"
                        style={
                          getHighlightStyle(
                            selectedChange,
                            afterSnap,
                            "after",
                          )!
                        }
                      />
                    )}
                  </div>
                </div>
              </div>
            )}

            {mode === "overlay" && (
              <>
                <div className="werly-overlay-frame">
                  {beforeImg.url && (
                    <img
                      src={beforeImg.url}
                      alt={`Before: ${beforeSnap.title}`}
                      className="werly-compare-img"
                    />
                  )}
                  {afterImg.url && (
                    <img
                      src={afterImg.url}
                      alt={`After: ${afterSnap.title}`}
                      className="werly-compare-img werly-overlay-top"
                      style={{ opacity: overlayOpacity / 100 }}
                    />
                  )}
                </div>
                <label className="werly-range-row">
                  <span>After opacity</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={overlayOpacity}
                    onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                  />
                  <span>{overlayOpacity}%</span>
                </label>
              </>
            )}

            {mode === "diff" && (
              <>
                {computingDiff ? (
                  <div className="werly-notice">
                    <Loader2 size={13} className="werly-spin" aria-hidden="true" />
                    <span>Computing pixel diff…</span>
                  </div>
                ) : diffError ? (
                  <div className="werly-notice werly-notice-warning">
                    <span>{diffError}</span>
                  </div>
                ) : visualDiff?.diffDataUrl ? (
                  <>
                    <div className="werly-preview-frame">
                      <img
                        src={visualDiff.diffDataUrl}
                        alt="Pixel difference visualization"
                        className="werly-preview-image"
                      />
                      <span className="werly-preview-caption">
                        {visualDiff.changedPercentage}% changed
                      </span>
                    </div>
                    <p className="werly-helper-text">
                      {visualDiff.changedPixels.toLocaleString()} of{" "}
                      {visualDiff.totalPixels.toLocaleString()} pixels differ
                      above threshold {visualDiff.threshold}.
                    </p>
                  </>
                ) : (
                  <p className="werly-helper-text">
                    Pixel diff unavailable in this environment.
                  </p>
                )}

                <label className="werly-range-row">
                  <span>Noise threshold</span>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={pixelThreshold}
                    onChange={(e) => setPixelThreshold(Number(e.target.value))}
                  />
                  <span>{pixelThreshold}</span>
                </label>
              </>
            )}
          </section>

          <section className="werly-card" aria-label="Structural changes">
            <div className="werly-card-top">
              <span className="werly-card-label">
                Structural changes ({comparison.changes.length})
              </span>
              {visualDiff && (
                <StatusBadge tone="neutral">
                  {visualDiff.changedPercentage}% px
                </StatusBadge>
              )}
            </div>

            <div className="werly-pill-row">
              {CHANGE_FILTERS.map((f) => {
                const count =
                  f.id === "all"
                    ? comparison.changes.length
                    : comparison.counts[f.id];
                return (
                  <button
                    key={f.id}
                    type="button"
                    className="werly-pill"
                    aria-pressed={filterType === f.id}
                    onClick={() => setFilterType(f.id)}
                  >
                    {f.label} ({count})
                  </button>
                );
              })}
            </div>

            {filteredChanges.length === 0 ? (
              <p className="werly-helper-text">
                No {filterType === "all" ? "" : `${filterType} `}structural
                changes detected.
              </p>
            ) : (
              <ul className="werly-change-list">
                {filteredChanges.slice(0, 80).map((chg) => (
                  <li key={chg.id}>
                    <button
                      type="button"
                      className="werly-change-row"
                      aria-pressed={selectedChangeId === chg.id}
                      onClick={() =>
                        setSelectedChangeId((prev) =>
                          prev === chg.id ? null : chg.id,
                        )
                      }
                    >
                      <div className="werly-element-top">
                        <StatusBadge
                          tone={
                            chg.type === "added"
                              ? "ready"
                              : chg.type === "removed"
                                ? "warning"
                                : "planned"
                          }
                        >
                          {chg.type}
                        </StatusBadge>
                        <span className="werly-element-dims">
                          {chg.confidence}
                        </span>
                      </div>
                      <span className="werly-change-summary">{chg.summary}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {selectedChange && (
              <div className="werly-inspector">
                <span className="werly-card-label">Selected evidence</span>
                <p className="werly-helper-text">{selectedChange.summary}</p>
                <div className="werly-tab-meta">
                  <span>Confidence: {selectedChange.confidence}</span>
                  {selectedChange.matchScore !== undefined && (
                    <span>Score: {selectedChange.matchScore}</span>
                  )}
                </div>
                {selectedChange.textChange && (
                  <div className="werly-diff-kv">
                    <div>
                      <strong>Before:</strong>{" "}
                      {selectedChange.textChange.before || "(empty)"}
                    </div>
                    <div>
                      <strong>After:</strong>{" "}
                      {selectedChange.textChange.after || "(empty)"}
                    </div>
                  </div>
                )}
                {selectedChange.styleChanges &&
                  selectedChange.styleChanges.length > 0 && (
                    <ul className="werly-style-diff-list">
                      {selectedChange.styleChanges.map((sc) => (
                        <li key={sc.property}>
                          <code>{sc.property}</code>: {sc.before ?? "none"} →{" "}
                          {sc.after ?? "none"}
                        </li>
                      ))}
                    </ul>
                  )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
