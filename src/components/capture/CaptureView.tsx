import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Globe,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useState } from "react";
import { captureActiveTab } from "../../capture/capture-active-tab";
import type { CaptureProgress } from "../../capture/capture-types";
import type {
  CaptureScope,
  CapturedSnapshotPreview,
} from "../../shared/types/snapshot";
import type { ActiveTabState } from "../../shared/types/tab";
import { formatDisplayUrl } from "../../shared/utils/url";
import { StatusBadge } from "../common/StatusBadge";
import { CapturePreview } from "./CapturePreview";

interface CaptureViewProps {
  tabState: ActiveTabState;
  isRefreshing: boolean;
  onRefresh: () => void;
  preview: CapturedSnapshotPreview | null;
  onPreviewChange: (preview: CapturedSnapshotPreview | null) => void;
  onSaveSnapshot: (preview: CapturedSnapshotPreview) => Promise<void>;
  savedSnapshotIds: Set<string>;
  onOpenLibrary: () => void;
}

export function CaptureView({
  tabState,
  isRefreshing,
  onRefresh,
  preview,
  onPreviewChange,
  onSaveSnapshot,
  savedSnapshotIds,
  onOpenLibrary,
}: CaptureViewProps) {
  const [captureMode, setCaptureMode] =
    useState<CaptureScope>("visible-viewport");
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [progress, setProgress] = useState<CaptureProgress | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const canCapture =
    tabState.status === "available" && !tabState.isRestricted && !isCapturing;

  async function handleCapture() {
    setCaptureError(null);
    setSaveError(null);
    setIsCapturing(true);
    setProgress({ stage: "resolving_tab", message: "Resolving active tab…" });

    try {
      const result = await captureActiveTab({
        mode: captureMode,
        onProgress: (next) => setProgress(next),
      });
      onPreviewChange(result);
    } catch (error: unknown) {
      setCaptureError(
        error instanceof Error
          ? error.message
          : "Capture failed for an unexpected reason.",
      );
    } finally {
      setIsCapturing(false);
      setProgress(null);
    }
  }

  async function handleSave() {
    if (!preview) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await onSaveSnapshot(preview);
    } catch (error: unknown) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Could not save snapshot locally.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="werly-section-header">
        <h1 className="werly-section-title">Active tab</h1>
        <button
          type="button"
          className="werly-icon-button"
          onClick={onRefresh}
          disabled={isRefreshing || isCapturing}
          aria-label="Refresh active tab details"
          title="Refresh active tab details"
        >
          <RefreshCw
            size={14}
            strokeWidth={1.8}
            className={isRefreshing ? "werly-spin" : undefined}
            aria-hidden="true"
          />
        </button>
      </div>

      <section className="werly-card" aria-label="Active tab details">
        {tabState.status === "loading" && (
          <>
            <div className="werly-card-top">
              <span className="werly-card-label">Checking tab…</span>
              <StatusBadge tone="neutral">Loading</StatusBadge>
            </div>
            <div className="werly-skeleton werly-skeleton-lg" />
            <div className="werly-skeleton werly-skeleton-md" />
          </>
        )}

        {tabState.status === "available" && (
          <>
            <div className="werly-card-top">
              <span className="werly-card-label">
                <Globe
                  size={11}
                  style={{ verticalAlign: "-1px", marginRight: 4 }}
                  aria-hidden="true"
                />
                {tabState.domain ?? "Browser page"}
              </span>
              {tabState.isRestricted ? (
                <StatusBadge tone="warning">Restricted</StatusBadge>
              ) : (
                <StatusBadge tone="ready">Ready</StatusBadge>
              )}
            </div>
            <p className="werly-tab-title">{tabState.title}</p>
            <p className="werly-tab-url" title={tabState.url}>
              {formatDisplayUrl(tabState.url)}
            </p>
            {tabState.isRestricted && (
              <div className="werly-notice werly-notice-warning" role="note">
                <AlertTriangle
                  size={14}
                  style={{ flexShrink: 0, marginTop: 1 }}
                  aria-hidden="true"
                />
                <span>
                  This page is a restricted browser surface. The browser blocks
                  screenshot and script extraction on this URL.
                </span>
              </div>
            )}
          </>
        )}

        {tabState.status === "unavailable" && (
          <>
            <div className="werly-card-top">
              <span className="werly-card-label">Current page</span>
              <StatusBadge tone="neutral">Unavailable</StatusBadge>
            </div>
            <p className="werly-helper-text">{tabState.reason}</p>
          </>
        )}
      </section>

      <section className="werly-card" aria-label="Capture action">
        <div className="werly-card-top">
          <span className="werly-card-label">Page capture</span>
          <StatusBadge tone={isCapturing ? "planned" : "neutral"}>
            {isCapturing
              ? "Capturing"
              : captureMode === "full-page"
                ? "Full page"
                : "Visible viewport"}
          </StatusBadge>
        </div>

        <div
          className="werly-segmented"
          style={{ gridTemplateColumns: "1fr 1fr" }}
          role="group"
          aria-label="Capture scope"
        >
          <button
            type="button"
            className="werly-seg-btn"
            aria-pressed={captureMode === "visible-viewport"}
            disabled={isCapturing}
            onClick={() => setCaptureMode("visible-viewport")}
          >
            Visible viewport
          </button>
          <button
            type="button"
            className="werly-seg-btn"
            aria-pressed={captureMode === "full-page"}
            disabled={isCapturing}
            onClick={() => setCaptureMode("full-page")}
          >
            Full page
          </button>
        </div>

        <p className="werly-helper-text">
          {captureMode === "full-page"
            ? "Scrolls through the page, stitches segments into one PNG (up to 12 viewports), and restores your scroll position."
            : "Captures the currently visible viewport screenshot and a bounded, normalized DOM snapshot."}
        </p>

        <button
          type="button"
          className="werly-button werly-button-primary werly-button-full"
          disabled={!canCapture}
          onClick={() => void handleCapture()}
          title={
            canCapture
              ? captureMode === "full-page"
                ? "Capture stitched full-page screenshot and DOM"
                : "Capture visible viewport and page structure"
              : tabState.status === "available" && tabState.isRestricted
                ? "Restricted browser pages cannot be captured"
                : "Open a supported website inside your browser to capture"
          }
        >
          {isCapturing ? (
            <>
              <Loader2
                size={14}
                strokeWidth={1.8}
                className="werly-spin"
                aria-hidden="true"
              />
              {progress?.message ?? "Capturing…"}
            </>
          ) : (
            <>
              <Camera size={14} strokeWidth={1.8} aria-hidden="true" />
              {captureMode === "full-page"
                ? "Capture full page"
                : "Capture viewport"}
            </>
          )}
        </button>

        {captureError && (
          <div className="werly-notice werly-notice-error" role="alert">
            <AlertCircle
              size={14}
              style={{ flexShrink: 0, marginTop: 1 }}
              aria-hidden="true"
            />
            <span>{captureError}</span>
          </div>
        )}
      </section>

      {preview && (
        <CapturePreview
          preview={preview}
          isCapturing={isCapturing}
          isSaving={isSaving}
          isSaved={savedSnapshotIds.has(preview.snapshot.id)}
          saveError={saveError}
          onSave={() => void handleSave()}
          onOpenLibrary={onOpenLibrary}
          onRecapture={() => void handleCapture()}
          onDiscard={() => {
            onPreviewChange(null);
            setCaptureError(null);
            setSaveError(null);
          }}
        />
      )}
    </div>
  );
}
