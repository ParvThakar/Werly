import {
  cpSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";

const srcDir = resolve("dist");
const outDir = resolve("dist-firefox");

if (!existsSync(srcDir)) {
  throw new Error(
    "Missing dist/ folder. Run `npm run build` before `npm run build:firefox`.",
  );
}

rmSync(outDir, { recursive: true, force: true });
cpSync(srcDir, outDir, { recursive: true });

const manifestPath = resolve(outDir, "manifest.json");
const base = JSON.parse(readFileSync(manifestPath, "utf8"));

const firefoxManifest = {
  manifest_version: 3,
  name: base.name,
  version: base.version,
  description: base.description,
  browser_specific_settings: {
    gecko: {
      id: "werly@local.extension",
      strict_min_version: "128.0",
    },
  },
  permissions: (base.permissions ?? []).filter((p) => p !== "sidePanel"),
  host_permissions: base.host_permissions ?? ["<all_urls>"],
  action: base.action,
  icons: base.icons,
  sidebar_action: {
    default_title: "Werly",
    default_panel: base.side_panel?.default_path ?? "sidepanel.html",
    default_icon: base.icons,
  },
  background: {
    scripts: [base.background?.service_worker ?? "background/service-worker.js"],
    type: "module",
  },
};

writeFileSync(
  manifestPath,
  `${JSON.stringify(firefoxManifest, null, 2)}\n`,
  "utf8",
);

console.log("Built Firefox MV3 bundle at dist-firefox/");
