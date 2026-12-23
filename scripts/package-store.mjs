import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { posix, relative, resolve } from "node:path";
import { deflateRawSync } from "node:zlib";

const DIST_DIR = resolve("dist");
const RELEASE_DIR = resolve("release");
const PKG_PATH = resolve("package.json");

const FORBIDDEN_PATTERNS = [
  /\.map$/i,
  /\.tsx?$/i,
  /\.test\./i,
  /\.spec\./i,
  /\.log$/i,
  /(^|\/)\.DS_Store$/,
  /(^|\/)Thumbs\.db$/i,
  /(^|\/)\.env/i,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.git(\/|$)/,
];

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(dir, rootDir = dir) {
  const entries = [];
  for (const name of readdirSync(dir).sort()) {
    const fullPath = resolve(dir, name);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      entries.push(...collectFiles(fullPath, rootDir));
    } else if (stats.isFile()) {
      const relPosix = relative(rootDir, fullPath).split("\\").join("/");
      entries.push({ fullPath, name: relPosix, size: stats.size });
    }
  }
  return entries;
}

function assertExists(relPath, label) {
  const target = resolve(DIST_DIR, relPath);
  if (!existsSync(target) || !statSync(target).isFile()) {
    throw new Error(`Missing ${label}: dist/${relPath}`);
  }
}

function validateHtmlAssetRefs(htmlRelPath) {
  const html = readFileSync(resolve(DIST_DIR, htmlRelPath), "utf8");
  const attrRegex = /\b(?:src|href)=["']([^"']+)["']/gi;
  let match;
  while ((match = attrRegex.exec(html)) !== null) {
    const rawRef = match[1].trim();
    if (
      !rawRef ||
      rawRef.startsWith("http://") ||
      rawRef.startsWith("https://") ||
      rawRef.startsWith("data:") ||
      rawRef.startsWith("#")
    ) {
      continue;
    }
    const cleanRef = rawRef.replace(/^\//, "").split(/[?#]/)[0];
    if (cleanRef) {
      assertExists(cleanRef, `asset referenced by ${htmlRelPath}`);
    }
  }
}

function validateDist(pkgVersion) {
  if (!existsSync(DIST_DIR) || !statSync(DIST_DIR).isDirectory()) {
    throw new Error("Missing dist/ directory. Run `npm run build` first.");
  }

  const manifestPath = resolve(DIST_DIR, "manifest.json");
  if (!existsSync(manifestPath)) {
    throw new Error("Missing dist/manifest.json at bundle root.");
  }

  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

  if (manifest.manifest_version !== 3) {
    throw new Error(
      `Expected manifest_version 3, got ${String(manifest.manifest_version)}.`,
    );
  }
  if (!manifest.name || typeof manifest.name !== "string") {
    throw new Error("manifest.json is missing a valid `name`.");
  }
  if (manifest.name.length > 75) {
    throw new Error(
      `manifest.json name exceeds 75 chars (${manifest.name.length}).`,
    );
  }
  if (!manifest.description || typeof manifest.description !== "string") {
    throw new Error("manifest.json is missing a valid `description`.");
  }
  if (manifest.description.length > 132) {
    throw new Error(
      `manifest.json description exceeds 132 chars (${manifest.description.length}).`,
    );
  }
  if (manifest.version !== pkgVersion) {
    throw new Error(
      `Version mismatch: manifest.json is ${manifest.version}, package.json is ${pkgVersion}.`,
    );
  }
  if (manifest.action?.default_popup) {
    throw new Error(
      "manifest.json defines action.default_popup, which conflicts with opening the side panel on toolbar click.",
    );
  }

  // Verify icons (extension-level and action-level).
  const iconMaps = [manifest.icons, manifest.action?.default_icon].filter(
    Boolean,
  );
  for (const map of iconMaps) {
    for (const [size, iconPath] of Object.entries(map)) {
      assertExists(iconPath, `icon (${size}px)`);
    }
  }
  for (const requiredSize of ["16", "48", "128"]) {
    if (!manifest.icons?.[requiredSize]) {
      throw new Error(
        `manifest.json is missing required store icon size: ${requiredSize}px.`,
      );
    }
  }

  // Verify side panel and service worker entry points.
  if (manifest.side_panel?.default_path) {
    assertExists(manifest.side_panel.default_path, "side_panel.default_path");
    validateHtmlAssetRefs(manifest.side_panel.default_path);
  } else {
    throw new Error("manifest.json is missing side_panel.default_path.");
  }

  if (manifest.background?.service_worker) {
    assertExists(
      manifest.background.service_worker,
      "background.service_worker",
    );
  } else {
    throw new Error("manifest.json is missing background.service_worker.");
  }

  // Collect and inspect every file in dist/.
  const files = collectFiles(DIST_DIR);
  for (const file of files) {
    if (file.name.includes("\\")) {
      throw new Error(`Invalid backslash in path: ${file.name}`);
    }
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.test(file.name)) {
        throw new Error(
          `Forbidden development file found in dist/: ${file.name}`,
        );
      }
    }
  }

  // Ensure service worker relative JS imports resolve inside dist/.
  const swRel = manifest.background.service_worker;
  const swSource = readFileSync(resolve(DIST_DIR, swRel), "utf8");
  const importRegex = /\bfrom\s*["'](\.[^"']+)["']/g;
  let importMatch;
  while ((importMatch = importRegex.exec(swSource)) !== null) {
    const resolvedImport = posix.normalize(
      posix.join(posix.dirname(swRel), importMatch[1]),
    );
    assertExists(resolvedImport, `module imported by ${swRel}`);
  }

  return { manifest, files };
}

function createZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  // Fixed DOS timestamp for deterministic builds (2025-01-01 00:00:00).
  const dosTime = 0x0000;
  const dosDate = 0x5a21;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const rawData = readFileSync(file.fullPath);
    const compressedData = deflateRawSync(rawData, { level: 9 });
    const useDeflate = compressedData.length < rawData.length;
    const payload = useDeflate ? compressedData : rawData;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(rawData);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file header signature
    localHeader.writeUInt16LE(20, 4); // version needed to extract
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra field length

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // central dir header signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk number start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // central dir start disk
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

function main() {
  const pkg = JSON.parse(readFileSync(PKG_PATH, "utf8"));
  const { manifest, files } = validateDist(pkg.version);

  mkdirSync(RELEASE_DIR, { recursive: true });
  const zipFileName = `werly-v${manifest.version}-store.zip`;
  const zipPath = resolve(RELEASE_DIR, zipFileName);

  const zipBuffer = createZipBuffer(files);
  writeFileSync(zipPath, zipBuffer);

  console.log(`Validated ${files.length} production files in dist/`);
  console.log(`Manifest: ${manifest.name} v${manifest.version} (MV${manifest.manifest_version})`);
  console.log(`Created store ZIP: release/${zipFileName} (${zipBuffer.length} bytes)`);
  console.log("Entries:");
  for (const f of files) {
    console.log(`  - ${f.name} (${f.size} bytes)`);
  }
}

main();
