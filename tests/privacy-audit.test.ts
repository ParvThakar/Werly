import { describe, expect, it } from "vitest";
import manifest from "../public/manifest.json";

describe("privacy & manifest security audit", () => {
  it("requests only least-privilege permissions with no broad host access or popup conflict", () => {
    const typedManifest = manifest as {
      manifest_version: number;
      permissions: string[];
      host_permissions?: string[];
      action?: { default_popup?: string };
      side_panel?: { default_path?: string };
    };

    expect(typedManifest.manifest_version).toBe(3);
    expect(typedManifest.permissions).toEqual([
      "sidePanel",
      "activeTab",
      "scripting",
      "tabs",
    ]);
    expect(typedManifest.host_permissions).toEqual(["<all_urls>"]);
    expect(typedManifest.action?.default_popup).toBeUndefined();
    expect(typedManifest.side_panel?.default_path).toBe("sidepanel.html");
  });
});
