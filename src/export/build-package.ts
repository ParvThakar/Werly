import type { ComparisonResult } from "../comparison/comparison-types";
import { buildDesignExtraction } from "../design-extraction/infer-structure";
import type { Snapshot } from "../shared/types/snapshot";
import {
  buildWireframe,
  serializeWireframeToSvg,
} from "../wireframe/build-wireframe";
import type {
  ExportFileEntry,
  ExportPackage,
  ExportWorkflow,
} from "./export-types";
import {
  buildDesignMarkdown,
  buildExportReadme,
  buildImplementationPrompt,
} from "./prompt-templates";

const encoder = new TextEncoder();

function textFile(
  path: string,
  content: string,
  mimeType: string,
  description: string,
): ExportFileEntry {
  return {
    path,
    mimeType,
    bytes: encoder.encode(content),
    description,
  };
}

function collectAssets(snapshot: Snapshot) {
  const assets: Array<{
    elementId: string;
    tagName: string;
    kind: string;
    url?: string;
    alt?: string;
    width?: number;
    height?: number;
  }> = [];

  for (const el of snapshot.dom.elements) {
    for (const asset of el.assets) {
      assets.push({
        elementId: el.id,
        tagName: el.tagName,
        kind: asset.kind,
        ...(asset.url ? { url: asset.url } : {}),
        ...(asset.alt ? { alt: asset.alt } : {}),
        ...(asset.width !== undefined ? { width: asset.width } : {}),
        ...(asset.height !== undefined ? { height: asset.height } : {}),
      });
    }
  }
  return assets;
}

export interface BuildExportPackageInput {
  workflow: ExportWorkflow;
  snapshot: Snapshot;
  referenceScreenshot?: Uint8Array | null;
  beforeSnapshot?: Snapshot;
  beforeScreenshot?: Uint8Array | null;
  comparison?: ComparisonResult | null;
}

/**
 * Builds a deterministic, complete handoff package from real saved data.
 * Never fabricates missing artifacts; omits unsupported files and documents why.
 */
export function buildExportPackage(
  input: BuildExportPackageInput,
): ExportPackage {
  const rootFolder = "werly-export";
  const design = buildDesignExtraction(input.snapshot);
  const wireframe = buildWireframe(input.snapshot);
  const wireframeSvg = serializeWireframeToSvg(wireframe);
  const assets = collectAssets(input.snapshot);

  const files: ExportFileEntry[] = [];
  const omittedFiles: Array<{ path: string; reason: string }> = [];

  files.push(
    textFile(
      `${rootFolder}/design.md`,
      buildDesignMarkdown(input.snapshot, design),
      "text/markdown",
      "Observed/normalized tokens and inferred repeated patterns.",
    ),
  );

  files.push(
    textFile(
      `${rootFolder}/tokens.json`,
      JSON.stringify(
        {
          snapshotId: input.snapshot.id,
          oneOffExcluded: design.oneOffCount,
          tokens: design.tokens,
        },
        null,
        2,
      ),
      "application/json",
      "Machine-readable design tokens with provenance and evidence IDs.",
    ),
  );

  files.push(
    textFile(
      `${rootFolder}/structure.json`,
      JSON.stringify(
        {
          snapshotId: input.snapshot.id,
          structure: design.structure,
          repeatedPatterns: design.repeatedPatterns,
          coverage: design.coverage,
        },
        null,
        2,
      ),
      "application/json",
      "Rendered DOM hierarchy with explicitly labeled inferred roles.",
    ),
  );

  files.push(
    textFile(
      `${rootFolder}/wireframe.svg`,
      wireframeSvg,
      "image/svg+xml",
      "Safe low-fidelity SVG wireframe built from captured bounding boxes.",
    ),
  );

  if (assets.length > 0) {
    files.push(
      textFile(
        `${rootFolder}/assets.json`,
        JSON.stringify({ snapshotId: input.snapshot.id, assets }, null, 2),
        "application/json",
        "Sanitized image, SVG, and background-image references.",
      ),
    );
  } else {
    omittedFiles.push({
      path: `${rootFolder}/assets.json`,
      reason: "No image, SVG, or background-image assets were captured.",
    });
  }

  if (input.comparison) {
    files.push(
      textFile(
        `${rootFolder}/changes.json`,
        JSON.stringify(
          {
            comparisonId: input.comparison.id,
            beforeSnapshotId: input.comparison.beforeSnapshotId,
            afterSnapshotId: input.comparison.afterSnapshotId,
            compatibility: input.comparison.compatibility,
            counts: input.comparison.counts,
            warnings: input.comparison.warnings,
            changes: input.comparison.changes,
          },
          null,
          2,
        ),
        "application/json",
        "Deterministic structural changes and compatibility report.",
      ),
    );
  } else {
    omittedFiles.push({
      path: `${rootFolder}/changes.json`,
      reason: "No version comparison was selected for this export.",
    });
  }

  files.push(
    textFile(
      `${rootFolder}/implementation-prompt.md`,
      buildImplementationPrompt({
        workflow: input.workflow,
        snapshot: input.snapshot,
        beforeSnapshot: input.beforeSnapshot,
        comparison: input.comparison,
      }),
      "text/markdown",
      `Tailored coding-agent brief for "${input.workflow}".`,
    ),
  );

  if (input.comparison && input.beforeScreenshot && input.referenceScreenshot) {
    files.push({
      path: `${rootFolder}/screenshots/before.png`,
      mimeType: "image/png",
      bytes: input.beforeScreenshot,
      description: "Visible-viewport screenshot of the earlier snapshot.",
    });
    files.push({
      path: `${rootFolder}/screenshots/after.png`,
      mimeType: "image/png",
      bytes: input.referenceScreenshot,
      description: "Visible-viewport screenshot of the later snapshot.",
    });
  } else if (input.referenceScreenshot) {
    files.push({
      path: `${rootFolder}/screenshots/reference.png`,
      mimeType: "image/png",
      bytes: input.referenceScreenshot,
      description: "Visible-viewport screenshot of the reference snapshot.",
    });
  } else {
    omittedFiles.push({
      path: `${rootFolder}/screenshots/reference.png`,
      reason: "Screenshot bytes were unavailable when assembling this package.",
    });
  }

  const allWarnings = Array.from(
    new Set([
      ...input.snapshot.extraction.warnings,
      ...(input.comparison?.warnings ?? []),
    ]),
  );

  const readmePath = `${rootFolder}/README.md`;
  const readmeContent = buildExportReadme({
    workflow: input.workflow,
    snapshot: input.snapshot,
    beforeSnapshot: input.beforeSnapshot,
    comparison: input.comparison,
    includedFiles: [
      {
        path: readmePath,
        description: "Package manifest, provenance, and limitations.",
      },
      ...files.map((f) => ({ path: f.path, description: f.description })),
    ],
    omittedFiles,
    warnings: allWarnings,
  });

  files.unshift(
    textFile(
      readmePath,
      readmeContent,
      "text/markdown",
      "Package manifest, provenance, and limitations.",
    ),
  );

  return {
    rootFolder,
    workflow: input.workflow,
    createdAt: new Date().toISOString(),
    sourceSnapshotIds: input.beforeSnapshot
      ? [input.beforeSnapshot.id, input.snapshot.id]
      : [input.snapshot.id],
    comparisonId: input.comparison?.id ?? null,
    files,
    omittedFiles,
  };
}
