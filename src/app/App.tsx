import { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { ComparisonResult } from "../comparison/comparison-types";
import { CaptureView } from "../components/capture/CaptureView";
import { CompareView } from "../components/compare/CompareView";
import { DesignView } from "../components/design/DesignView";
import { ExportView } from "../components/export/ExportView";
import { AppHeader } from "../components/layout/AppHeader";
import { SideNav } from "../components/layout/SideNav";
import { LibraryView } from "../components/library/LibraryView";
import type { NavDestination } from "../shared/types/navigation";
import type {
  CapturedSnapshotPreview,
  Snapshot,
} from "../shared/types/snapshot";
import {
  deleteSnapshot,
  listSnapshots,
  saveSnapshot,
} from "../storage/snapshots-repository";
import { useActiveTab } from "./hooks/useActiveTab";

export function App() {
  const [activeNav, setActiveNav] = useState<NavDestination>("capture");
  const [exportOpen, setExportOpen] = useState(false);
  const [capturePreview, setCapturePreview] =
    useState<CapturedSnapshotPreview | null>(null);

  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);

  const [compareSeedId, setCompareSeedId] = useState<string | null>(null);
  const [designSeedId, setDesignSeedId] = useState<string | null>(null);
  const [exportSeedId, setExportSeedId] = useState<string | null>(null);
  const [exportComparison, setExportComparison] = useState<{
    beforeSnapshot: Snapshot;
    afterSnapshot: Snapshot;
    comparison: ComparisonResult;
  } | null>(null);

  const { tabState, isRefreshing, refresh } = useActiveTab();

  const reloadLibrary = useCallback(async () => {
    setIsLoadingLibrary(true);
    setStorageError(null);
    try {
      const items = await listSnapshots({ sort: "newest" });
      setSnapshots(items);
    } catch (error: unknown) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "Local IndexedDB storage is unavailable.",
      );
    } finally {
      setIsLoadingLibrary(false);
    }
  }, []);

  useEffect(() => {
    void reloadLibrary();
  }, [reloadLibrary]);

  const savedSnapshotIds = useMemo(
    () => new Set(snapshots.map((s) => s.id)),
    [snapshots],
  );

  const handleSaveSnapshot = useCallback(
    async (preview: CapturedSnapshotPreview) => {
      await saveSnapshot(preview);
      await reloadLibrary();
    },
    [reloadLibrary],
  );

  const handleDeleteSnapshot = useCallback(
    async (id: string) => {
      await deleteSnapshot(id);
      await reloadLibrary();
    },
    [reloadLibrary],
  );

  return (
    <div className="werly-shell">
      <AppHeader
        onOpenExport={() => {
          setExportComparison(null);
          setExportSeedId(snapshots[0]?.id ?? null);
          setExportOpen(true);
        }}
      />
      <SideNav
        active={activeNav}
        onSelect={(dest) => {
          setExportOpen(false);
          setActiveNav(dest);
        }}
      />

      <main className="werly-main">
        {exportOpen ? (
          <ExportView
            snapshots={snapshots}
            initialSnapshotId={exportSeedId}
            comparisonContext={exportComparison}
            onBack={() => setExportOpen(false)}
          />
        ) : (
          <>
            {activeNav === "capture" && (
              <CaptureView
                tabState={tabState}
                isRefreshing={isRefreshing}
                onRefresh={refresh}
                preview={capturePreview}
                onPreviewChange={setCapturePreview}
                onSaveSnapshot={handleSaveSnapshot}
                savedSnapshotIds={savedSnapshotIds}
                onOpenLibrary={() => setActiveNav("library")}
              />
            )}
            {activeNav === "library" && (
              <LibraryView
                snapshots={snapshots}
                isLoading={isLoadingLibrary}
                storageError={storageError}
                onDelete={handleDeleteSnapshot}
                onOpenCompare={(id) => {
                  setCompareSeedId(id);
                  setActiveNav("compare");
                }}
                onOpenDesign={(id) => {
                  setDesignSeedId(id);
                  setActiveNav("design");
                }}
                onOpenExport={(id) => {
                  setExportComparison(null);
                  setExportSeedId(id);
                  setExportOpen(true);
                }}
              />
            )}
            {activeNav === "compare" && (
              <CompareView
                snapshots={snapshots}
                initialSnapshotId={compareSeedId}
                onExportComparison={(ctx) => {
                  setExportComparison(ctx);
                  setExportSeedId(ctx.afterSnapshot.id);
                  setExportOpen(true);
                }}
              />
            )}
            {activeNav === "design" && (
              <DesignView
                snapshots={snapshots}
                initialSnapshotId={designSeedId}
                onExportSnapshot={(snap) => {
                  setExportComparison(null);
                  setExportSeedId(snap.id);
                  setExportOpen(true);
                }}
              />
            )}
          </>
        )}
      </main>

      <footer className="werly-footer">
        <span className="werly-footer-item">
          <ShieldCheck size={12} strokeWidth={1.8} aria-hidden="true" />
          Local-first
        </span>
        <span>Understand · Track · Build</span>
      </footer>
    </div>
  );
}
