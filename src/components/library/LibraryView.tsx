import {
  AlertCircle,
  ArrowLeft,
  Download,
  GitCompareArrows,
  Layers,
  Library,
  Search,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Snapshot } from "../../shared/types/snapshot";
import { formatDisplayUrl } from "../../shared/utils/url";
import {
  filterAndSortSnapshots,
  getScreenshotBlob,
  getStorageUsage,
  groupSnapshotsByDomain,
  type SnapshotSortOption,
  type StorageUsageEstimate,
} from "../../storage/snapshots-repository";
import { EmptyState } from "../common/EmptyState";
import { StatusBadge } from "../common/StatusBadge";

interface LibraryViewProps {
  snapshots: Snapshot[];
  isLoading: boolean;
  storageError: string | null;
  onDelete: (id: string) => Promise<void>;
  onOpenCompare: (snapshotId: string) => void;
  onOpenDesign: (snapshotId: string) => void;
  onOpenExport: (snapshotId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function SnapshotScreenshot({ storageKey, title }: { storageKey: string; title: string }) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setObjectUrl(null);
    setMissing(false);

    getScreenshotBlob(storageKey)
      .then((blob) => {
        if (!active) return;
        if (!blob) {
          setMissing(true);
          return;
        }
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch(() => {
        if (active) setMissing(true);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [storageKey]);

  if (missing) {
    return (
      <div className="werly-notice werly-notice-warning">
        <span>Screenshot bytes could not be loaded from IndexedDB.</span>
      </div>
    );
  }
  if (!objectUrl) {
    return <div className="werly-skeleton" style={{ height: 120 }} />;
  }
  return (
    <div className="werly-preview-frame">
      <img
        src={objectUrl}
        alt={`Saved viewport capture of ${title}`}
        className="werly-preview-image"
      />
      <span className="werly-preview-caption">Saved viewport</span>
    </div>
  );
}

export function LibraryView({
  snapshots,
  isLoading,
  storageError,
  onDelete,
  onOpenCompare,
  onOpenDesign,
  onOpenExport,
}: LibraryViewProps) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SnapshotSortOption>("newest");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [usage, setUsage] = useState<StorageUsageEstimate | null>(null);

  useEffect(() => {
    void getStorageUsage().then(setUsage);
  }, [snapshots.length]);

  const filtered = useMemo(
    () => filterAndSortSnapshots(snapshots, { query, sort }),
    [snapshots, query, sort],
  );
  const groups = useMemo(() => groupSnapshotsByDomain(filtered), [filtered]);
  const selected = useMemo(
    () => snapshots.find((s) => s.id === selectedId) ?? null,
    [snapshots, selectedId],
  );

  async function handleConfirmDelete(id: string) {
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete(id);
      setConfirmDeleteId(null);
      if (selectedId === id) {
        setSelectedId(null);
      }
    } catch (error: unknown) {
      setDeleteError(
        error instanceof Error ? error.message : "Could not delete snapshot.",
      );
    } finally {
      setDeleting(false);
    }
  }

  if (selected) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="werly-section-header">
          <button
            type="button"
            className="werly-button"
            style={{ padding: "5px 9px", fontSize: 11.5 }}
            onClick={() => {
              setSelectedId(null);
              setConfirmDeleteId(null);
              setDeleteError(null);
            }}
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Back
          </button>
          <StatusBadge
            tone={selected.extraction.status === "partial" ? "warning" : "ready"}
          >
            {selected.extraction.status === "partial" ? "Partial" : "Complete"}
          </StatusBadge>
        </div>

        <section className="werly-card">
          <SnapshotScreenshot
            storageKey={selected.screenshot.storageKey}
            title={selected.title}
          />
          <div>
            <p className="werly-tab-title">{selected.title}</p>
            <p className="werly-tab-url" title={selected.url}>
              {formatDisplayUrl(selected.url)}
            </p>
          </div>
          <dl className="werly-meta-grid">
            <div>
              <dt>Captured</dt>
              <dd>{formatDate(selected.capturedAt)}</dd>
            </div>
            <div>
              <dt>Viewport</dt>
              <dd>
                {selected.viewport.width}×{selected.viewport.height} @
                {selected.viewport.devicePixelRatio}x
              </dd>
            </div>
            <div>
              <dt>Elements</dt>
              <dd>{selected.extraction.elementCount}</dd>
            </div>
            <div>
              <dt>Form values</dt>
              <dd>{selected.dom.formControlsExcluded} excluded</dd>
            </div>
          </dl>

          <div className="werly-action-row">
            <button
              type="button"
              className="werly-button"
              onClick={() => onOpenCompare(selected.id)}
            >
              <GitCompareArrows size={13} aria-hidden="true" />
              Compare
            </button>
            <button
              type="button"
              className="werly-button"
              onClick={() => onOpenDesign(selected.id)}
            >
              <Layers size={13} aria-hidden="true" />
              Design
            </button>
          </div>
          <button
            type="button"
            className="werly-button werly-button-primary werly-button-full"
            onClick={() => onOpenExport(selected.id)}
          >
            <Download size={13} aria-hidden="true" />
            Export handoff package
          </button>

          {confirmDeleteId === selected.id ? (
            <div className="werly-notice werly-notice-error" style={{ flexDirection: "column" }}>
              <span>
                Delete this snapshot and its saved screenshot permanently?
              </span>
              <div className="werly-action-row" style={{ width: "100%", marginTop: 6 }}>
                <button
                  type="button"
                  className="werly-button werly-button-danger"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete(selected.id)}
                >
                  {deleting ? "Deleting…" : "Confirm delete"}
                </button>
                <button
                  type="button"
                  className="werly-button"
                  disabled={deleting}
                  onClick={() => setConfirmDeleteId(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="werly-button werly-button-full"
              onClick={() => setConfirmDeleteId(selected.id)}
            >
              <Trash2 size={13} aria-hidden="true" />
              Delete snapshot
            </button>
          )}

          {deleteError && (
            <div className="werly-notice werly-notice-error" role="alert">
              <AlertCircle size={13} aria-hidden="true" />
              <span>{deleteError}</span>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="werly-section-header">
        <h1 className="werly-section-title">
          Library ({snapshots.length})
        </h1>
        {usage && usage.usageBytes > 0 && (
          <span className="werly-header-meta">
            {formatBytes(usage.usageBytes)} used
          </span>
        )}
      </div>

      {storageError && (
        <div className="werly-notice werly-notice-error" role="alert">
          <AlertCircle size={14} style={{ flexShrink: 0 }} aria-hidden="true" />
          <span>{storageError}</span>
        </div>
      )}

      {isLoading ? (
        <div className="werly-card">
          <div className="werly-skeleton werly-skeleton-lg" />
          <div className="werly-skeleton werly-skeleton-md" />
        </div>
      ) : snapshots.length === 0 ? (
        <EmptyState
          icon={Library}
          title="No snapshots saved yet"
          description="Capture a website from the Capture tab and click Save to Library to keep it stored locally in IndexedDB."
          note="Saved snapshots remain available after browser restarts."
        />
      ) : (
        <>
          <div className="werly-toolbar-row">
            <label className="werly-search-wrap">
              <Search size={13} className="werly-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="werly-input werly-search-input"
                placeholder="Search title, URL, or domain…"
                aria-label="Search saved snapshots"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select
              className="werly-select"
              aria-label="Sort snapshots"
              value={sort}
              onChange={(e) => setSort(e.target.value as SnapshotSortOption)}
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="title">Title</option>
              <option value="domain">Domain</option>
            </select>
          </div>

          {groups.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No matching snapshots"
              description={`No saved captures matched "${query}".`}
            />
          ) : (
            groups.map((group) => (
              <section key={group.domain} className="werly-card">
                <div className="werly-card-top">
                  <span className="werly-card-label">{group.domain}</span>
                  <StatusBadge tone="neutral">{group.snapshots.length}</StatusBadge>
                </div>
                <ul className="werly-snapshot-list">
                  {group.snapshots.map((snap) => (
                    <li key={snap.id} className="werly-snapshot-item">
                      <button
                        type="button"
                        className="werly-snapshot-row"
                        onClick={() => setSelectedId(snap.id)}
                      >
                        <div className="werly-snapshot-info">
                          <span className="werly-snapshot-title">
                            {snap.title}
                          </span>
                          <span className="werly-snapshot-meta">
                            {formatDate(snap.capturedAt)} ·{" "}
                            {snap.viewport.width}×{snap.viewport.height} ·{" "}
                            {snap.extraction.elementCount} el
                          </span>
                        </div>
                        <StatusBadge
                          tone={
                            snap.extraction.status === "partial"
                              ? "warning"
                              : "ready"
                          }
                        >
                          {snap.extraction.status === "partial"
                            ? "Partial"
                            : "OK"}
                        </StatusBadge>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}
