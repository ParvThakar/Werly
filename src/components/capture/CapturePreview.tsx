import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Loader2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import type { CapturedSnapshotPreview } from "../../shared/types/snapshot";
import { formatDisplayUrl } from "../../shared/utils/url";
import { StatusBadge } from "../common/StatusBadge";

interface CapturePreviewProps {
  preview: CapturedSnapshotPreview;
  isCapturing: boolean;
  isSaving: boolean;
  isSaved: boolean;
  saveError: string | null;
  onSave: () => void;
  onOpenLibrary: () => void;
  onRecapture: () => void;
  onDiscard: () => void;
}

const PREVIEW_ELEMENT_LIMIT = 12;

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function CapturePreview({
  preview,
  isCapturing,
  isSaving,
  isSaved,
  saveError,
  onSave,
  onOpenLibrary,
  onRecapture,
  onDiscard,
}: CapturePreviewProps) {
  const [showElements, setShowElements] = useState(false);
  const { snapshot, screenshotDataUrl } = preview;
  const isPartial = snapshot.extraction.status === "partial";
  const sampleElements = snapshot.dom.elements
    .filter(
      (el) =>
        el.text ||
        el.category === "heading" ||
        el.category === "landmark" ||
        el.category === "interactive" ||
        el.category === "media",
    )
    .slice(0, PREVIEW_ELEMENT_LIMIT);

  return (
    <section className="werly-card" aria-label="Capture preview">
      <div className="werly-card-top">
        <span className="werly-card-label">Snapshot preview</span>
        {isPartial ? (
          <StatusBadge tone="warning">
            <AlertTriangle size={10} aria-hidden="true" />
            Partial
          </StatusBadge>
        ) : (
          <StatusBadge tone="ready">
            <CheckCircle2 size={10} aria-hidden="true" />
            Complete
          </StatusBadge>
        )}
      </div>

      <div className="werly-preview-frame">
        <img
          src={screenshotDataUrl}
          alt={`Visible viewport capture of ${snapshot.title}`}
          className="werly-preview-image"
        />
        <span className="werly-preview-caption">
          {snapshot.screenshot.scope === "full-page"
            ? "Full page"
            : "Visible viewport"}
        </span>
      </div>

      <div>
        <p className="werly-tab-title">{snapshot.title}</p>
        <p className="werly-tab-url" title={snapshot.url}>
          {formatDisplayUrl(snapshot.url)}
        </p>
      </div>

      <dl className="werly-meta-grid">
        <div>
          <dt>Captured</dt>
          <dd>{formatTimestamp(snapshot.capturedAt)}</dd>
        </div>
        <div>
          <dt>Viewport</dt>
          <dd>
            {snapshot.viewport.width}×{snapshot.viewport.height} @
            {snapshot.viewport.devicePixelRatio}x
          </dd>
        </div>
        <div>
          <dt>Document</dt>
          <dd>
            {snapshot.document.width}×{snapshot.document.height}px
          </dd>
        </div>
        <div>
          <dt>Elements</dt>
          <dd>{snapshot.extraction.elementCount}</dd>
        </div>
        <div>
          <dt>Screenshot</dt>
          <dd>
            {snapshot.screenshot.width}×{snapshot.screenshot.height}px
          </dd>
        </div>
        <div>
          <dt>Form values</dt>
          <dd>{snapshot.dom.formControlsExcluded} excluded</dd>
        </div>
      </dl>

      {snapshot.extraction.warnings.length > 0 && (
        <div className="werly-notice werly-notice-warning" role="note">
          <AlertTriangle
            size={14}
            style={{ flexShrink: 0, marginTop: 1 }}
            aria-hidden="true"
          />
          <ul className="werly-warning-list">
            {snapshot.extraction.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {sampleElements.length > 0 && (
        <div className="werly-elements-block">
          <button
            type="button"
            className="werly-disclosure-button"
            aria-expanded={showElements}
            onClick={() => setShowElements((prev) => !prev)}
          >
            <span>
              Extracted sample ({sampleElements.length} of{" "}
              {snapshot.extraction.elementCount})
            </span>
            {showElements ? (
              <ChevronUp size={13} aria-hidden="true" />
            ) : (
              <ChevronDown size={13} aria-hidden="true" />
            )}
          </button>

          {showElements && (
            <ul className="werly-element-list">
              {sampleElements.map((el) => (
                <li key={el.id} className="werly-element-row">
                  <div className="werly-element-top">
                    <code className="werly-element-tag">
                      &lt;{el.tagName}&gt;
                      {el.role ? `[${el.role}]` : ""}
                    </code>
                    <span className="werly-element-dims">
                      {Math.round(el.bounds.width)}×
                      {Math.round(el.bounds.height)}
                    </span>
                  </div>
                  {el.text && (
                    <span className="werly-element-text">{el.text}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {saveError && (
        <div className="werly-notice werly-notice-error" role="alert">
          <AlertCircle
            size={14}
            style={{ flexShrink: 0, marginTop: 1 }}
            aria-hidden="true"
          />
          <span>{saveError}</span>
        </div>
      )}

      {isSaved ? (
        <div className="werly-action-row">
          <button
            type="button"
            className="werly-button werly-button-primary"
            disabled
          >
            <Check size={13} strokeWidth={2} aria-hidden="true" />
            Saved locally
          </button>
          <button
            type="button"
            className="werly-button"
            onClick={onOpenLibrary}
          >
            Open Library
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="werly-button werly-button-primary werly-button-full"
          disabled={isSaving || isCapturing}
          onClick={onSave}
        >
          {isSaving ? (
            <>
              <Loader2
                size={13}
                strokeWidth={1.8}
                className="werly-spin"
                aria-hidden="true"
              />
              Saving to Library…
            </>
          ) : (
            <>
              <Database size={13} strokeWidth={1.8} aria-hidden="true" />
              Save to Library
            </>
          )}
        </button>
      )}

      <div className="werly-action-row">
        <button
          type="button"
          className="werly-button"
          onClick={onRecapture}
          disabled={isCapturing || isSaving}
        >
          <RotateCcw size={13} strokeWidth={1.8} aria-hidden="true" />
          Recapture
        </button>
        <button
          type="button"
          className="werly-button"
          onClick={onDiscard}
          disabled={isCapturing || isSaving}
        >
          <Trash2 size={13} strokeWidth={1.8} aria-hidden="true" />
          Discard
        </button>
      </div>
    </section>
  );
}
