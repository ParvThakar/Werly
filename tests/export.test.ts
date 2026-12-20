import { describe, expect, it } from "vitest";
import { compareSnapshotsStructurally } from "../src/comparison/structural-diff";
import { buildExportPackage } from "../src/export/build-package";
import {
  createZipBytes,
  sanitizeExportPath,
} from "../src/export/zip-export";
import {
  SNAPSHOT_SCHEMA_VERSION,
  type Snapshot,
} from "../src/shared/types/snapshot";

function makeSnapshot(id: string): Snapshot {
  return {
    id,
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    url: "https://example.com/",
    normalizedUrl: "https://example.com/",
    domain: "example.com",
    title: "Example",
    capturedAt: "2026-12-20T12:00:00.000Z",
    viewport: { width: 1280, height: 720, devicePixelRatio: 1 },
    document: { width: 1280, height: 900 },
    screenshot: {
      storageKey: `screenshot_${id}`,
      mimeType: "image/png",
      width: 1280,
      height: 720,
      scope: "visible-viewport",
    },
    dom: {
      coordinateSystem: "viewport-and-document-css-px",
      scroll: { x: 0, y: 0 },
      elements: [
        {
          id: "n1",
          parentId: null,
          childIds: [],
          tagName: "h1",
          role: null,
          category: "heading",
          text: "Hello",
          accessibleName: null,
          bounds: { x: 10, y: 10, width: 200, height: 40, docX: 10, docY: 10 },
          visible: true,
          styles: { display: "block", fontSize: "32px" },
          assets: [],
          fingerprint: "el_1",
        },
      ],
      rootElementIds: ["n1"],
      warnings: [],
      truncated: false,
      iframeCount: 0,
      crossOriginIframeCount: 0,
      canvasCount: 0,
      formControlsExcluded: 0,
    },
    extraction: {
      status: "complete",
      warnings: [],
      elementCount: 1,
    },
  };
}

describe("ZIP export & path safety", () => {
  it("blocks path traversal and invalid characters", () => {
    expect(() => sanitizeExportPath("../secret.txt")).toThrow(/traversal/i);
    expect(() => sanitizeExportPath("werly/../../etc/passwd")).toThrow(
      /traversal/i,
    );
    expect(sanitizeExportPath("/werly-export/README.md")).toBe(
      "werly-export/README.md",
    );
  });

  it("builds valid deterministic ZIP archives with PKZIP signatures", () => {
    const pkg = buildExportPackage({
      workflow: "create-from-reference",
      snapshot: makeSnapshot("s1"),
      referenceScreenshot: new Uint8Array([137, 80, 78, 71]),
    });

    const paths = pkg.files.map((f) => f.path);
    expect(paths).toContain("werly-export/README.md");
    expect(paths).toContain("werly-export/tokens.json");
    expect(paths).toContain("werly-export/wireframe.svg");
    expect(paths).toContain("werly-export/implementation-prompt.md");
    expect(paths).toContain("werly-export/screenshots/reference.png");
    expect(paths).not.toContain("werly-export/changes.json");
    expect(pkg.omittedFiles.some((o) => o.path.endsWith("changes.json"))).toBe(
      true,
    );

    const zip1 = createZipBytes(pkg.files);
    const zip2 = createZipBytes(pkg.files);
    expect(zip1).toEqual(zip2);
    // Local file header signature PK\x03\x04
    expect(zip1[0]).toBe(0x50);
    expect(zip1[1]).toBe(0x4b);
    expect(zip1[2]).toBe(0x03);
    expect(zip1[3]).toBe(0x04);
  });

  it("includes changes.json and preservation rules for update-existing-project workflow", () => {
    const before = makeSnapshot("s1");
    const after = makeSnapshot("s2");
    const comparison = compareSnapshotsStructurally(before, after);
    const pkg = buildExportPackage({
      workflow: "update-existing-project",
      snapshot: after,
      beforeSnapshot: before,
      comparison,
    });

    const changesFile = pkg.files.find((f) => f.path.endsWith("changes.json"));
    const promptFile = pkg.files.find((f) =>
      f.path.endsWith("implementation-prompt.md"),
    );
    expect(changesFile).toBeDefined();
    expect(
      JSON.parse(new TextDecoder().decode(changesFile!.bytes)),
    ).toHaveProperty("comparisonId");
    const promptText = new TextDecoder().decode(promptFile!.bytes);
    expect(promptText).toContain("Preserve existing business logic");
  });
});
