import { AlertCircle, ArrowLeft, CheckCircle2, Download, Package } from "lucide-react";
import { useMemo, useState } from "react";
import type { ComparisonResult } from "../../comparison/comparison-types";
import { buildExportPackage } from "../../export/build-package";
import type { ExportWorkflow } from "../../export/export-types";
import { createZipBytes, triggerZipDownload } from "../../export/zip-export";
import type { Snapshot } from "../../shared/types/snapshot";
import { getScreenshotBlob } from "../../storage/snapshots-repository";
import { EmptyState } from "../common/EmptyState";
import { StatusBadge } from "../common/StatusBadge";

interface ExportViewProps {
  snapshots: Snapshot[];
  initialSnapshotId?: string | null;
  comparisonContext?: {
    beforeSnapshot: Snapshot;
    afterSnapshot: Snapshot;
    comparison: ComparisonResult;
  } | null;
  onBack: () => void;
}

const decoder = new TextDecoder();

export function ExportView({
  snapshots,
  initialSnapshotId,
  comparisonContext,
  onBack,
}: ExportViewProps) {
  const [workflow, setWorkflow] = useState<ExportWorkflow>(
    comparisonContext ? "update-existing-project" : "create-from-reference",
  );
  const [snapshotId, setSnapshotId] = useState<string>(
    comparisonContext?.afterSnapshot.id ??
      initialSnapshotId ??
      snapshots[0]?.id ??
      "",
  );
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const selectedSnapshot = useMemo(
    () =>
      (comparisonContext?.afterSnapshot.id === snapshotId
        ? comparisonContext.afterSnapshot
        : snapshots.find((s) => s.id === snapshotId)) ?? null,
    [snapshots, snapshotId, comparisonContext],
  );

  const activeComparison =
    comparisonContext &&
    selectedSnapshot?.id === comparisonContext.afterSnapshot.id
      ? comparisonContext
      : null;

  const previewPackage = useMemo(() => {
    if (!selectedSnapshot) return null;
    return buildExportPackage({
      workflow,
      snapshot: selectedSnapshot,
      beforeSnapshot: activeComparison?.beforeSnapshot,
      comparison: activeComparison?.comparison,
    });
  }, [workflow, selectedSnapshot, activeComparison]);

  const promptFile = useMemo(
    () =>
      previewPackage?.files.find((f) =>
        f.path.endsWith("implementation-prompt.md"),
      ) ?? null,
    [previewPackage],
  );

  async function handleDownloadZip() {
    if (!selectedSnapshot) return;
    setIsExporting(true);
    setExportError(null);
    setExportStatus(null);

    try {
      const refBlob = await getScreenshotBlob(
        selectedSnapshot.screenshot.storageKey,
      );
      const refBytes = refBlob
        ? new Uint8Array(await refBlob.arrayBuffer())
        : null;

      let beforeBytes: Uint8Array | null = null;
      if (activeComparison) {
        const bBlob = await getScreenshotBlob(
          activeComparison.beforeSnapshot.screenshot.storageKey,
        );
        beforeBytes = bBlob ? new Uint8Array(await bBlob.arrayBuffer()) : null;
      }

      const pkg = buildExportPackage({
        workflow,
        snapshot: selectedSnapshot,
        referenceScreenshot: refBytes,
        beforeSnapshot: activeComparison?.beforeSnapshot,
        beforeScreenshot: beforeBytes,
        comparison: activeComparison?.comparison,
      });

      const zipBytes = createZipBytes(pkg.files);
      const safeDomain = selectedSnapshot.domain.replace(/[^a-z0-9.-]/gi, "_");
      const filename = `werly-${safeDomain}-${workflow}.zip`;
      triggerZipDownload(zipBytes, filename);
      setExportStatus(
        `Exported ${filename} (${pkg.files.length} files, ${(zipBytes.length / 1024).toFixed(1)} KB).`,
      );
    } catch (error: unknown) {
      setExportError(
        error instanceof Error ? error.message : "Failed to build ZIP export.",
      );
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="werly-section-header">
        <button
          type="button"
          className="werly-button"
          style={{ padding: "5px 9px", fontSize: 11.5 }}
          onClick={onBack}
        >
          <ArrowLeft size={13} aria-hidden="true" />
          Back
        </button>
        <StatusBadge tone="ready">Local ZIP</StatusBadge>
      </div>

      {!selectedSnapshot || !previewPackage ? (
        <EmptyState
          icon={Package}
          title="No snapshot selected"
          description="Save a snapshot to the Library first, then open Export to build a coding-agent handoff package."
        />
      ) : (
        <>
          <section className="werly-card" aria-label="Export settings">
            <span className="werly-card-label">Workflow</span>
            <div className="werly-segmented" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <button
                type="button"
                className="werly-seg-btn"
                aria-pressed={workflow === "create-from-reference"}
                onClick={() => setWorkflow("create-from-reference")}
              >
                Create Reference
              </button>
              <button
                type="button"
                className="werly-seg-btn"
                aria-pressed={workflow === "update-existing-project"}
                onClick={() => setWorkflow("update-existing-project")}
              >
                Update Existing
              </button>
            </div>

            <label className="werly-field">
              <span className="werly-card-label">Source snapshot</span>
              <select
                className="werly-select werly-select-full"
                value={snapshotId}
                onChange={(e) => setSnapshotId(e.target.value)}
              >
                {snapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} · {s.domain} (
                    {new Date(s.capturedAt).toLocaleDateString()})
                  </option>
                ))}
              </select>
            </label>

            {activeComparison && (
              <div className="werly-notice">
                <span>
                  Includes comparison{" "}
                  <code>{activeComparison.comparison.changes.length}</code>{" "}
                  changes against earlier capture.
                </span>
              </div>
            )}

            <button
              type="button"
              className="werly-button werly-button-primary werly-button-full"
              disabled={isExporting}
              onClick={() => void handleDownloadZip()}
            >
              <Download size={14} aria-hidden="true" />
              {isExporting ? "Generating ZIP…" : "Download ZIP package"}
            </button>

            {exportStatus && (
              <div className="werly-notice werly-notice-ready" role="status">
                <CheckCircle2 size={14} style={{ flexShrink: 0 }} aria-hidden="true" />
                <span>{exportStatus}</span>
              </div>
            )}

            {exportError && (
              <div className="werly-notice werly-notice-error" role="alert">
                <AlertCircle size={14} style={{ flexShrink: 0 }} aria-hidden="true" />
                <span>{exportError}</span>
              </div>
            )}
          </section>

          <section className="werly-card" aria-label="Package contents">
            <span className="werly-card-label">
              Package files ({previewPackage.files.length})
            </span>
            <ul className="werly-element-list" style={{ border: "1px solid var(--border-subtle)", borderRadius: 6 }}>
              {previewPackage.files.map((file) => (
                <li key={file.path} className="werly-element-row">
                  <code className="werly-element-tag">{file.path}</code>
                  <span className="werly-element-text">{file.description}</span>
                </li>
              ))}
            </ul>
            {previewPackage.omittedFiles.length > 0 && (
              <p className="werly-helper-text">
                Omitted:{" "}
                {previewPackage.omittedFiles
                  .map((f) => `${f.path.split("/").pop()} (${f.reason})`)
                  .join(" ")}
              </p>
            )}
          </section>

          {promptFile && (
            <section className="werly-card" aria-label="Prompt preview">
              <span className="werly-card-label">
                implementation-prompt.md preview
              </span>
              <pre className="werly-prompt-preview">
                {decoder.decode(promptFile.bytes)}
              </pre>
            </section>
          )}
        </>
      )}
    </div>
  );
}
