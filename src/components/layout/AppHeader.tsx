import { Download } from "lucide-react";

interface AppHeaderProps {
  onOpenExport?: () => void;
}

export function AppHeader({ onOpenExport }: AppHeaderProps) {
  return (
    <header className="werly-header">
      <div className="werly-brand">
        <span className="werly-brand-mark" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <path
              d="M4 6.5L8 17.5L12 9.5L16 17.5L20 6.5"
              stroke="#e8ecf2"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span className="werly-brand-name">Werly</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {onOpenExport && (
          <button
            type="button"
            className="werly-button"
            style={{ padding: "3px 8px", fontSize: 11 }}
            onClick={onOpenExport}
            title="Export coding-agent handoff package"
          >
            <Download size={12} strokeWidth={1.8} aria-hidden="true" />
            Export
          </button>
        )}
        <span className="werly-header-meta">v1.0.0</span>
      </div>
    </header>
  );
}
