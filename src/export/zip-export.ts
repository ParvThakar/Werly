import type { ExportFileEntry } from "./export-types";

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Validates and normalizes an archive entry path to prevent path traversal,
 * leading slashes, backslashes, or invalid control characters.
 */
export function sanitizeExportPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
  const segments = normalized
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);

  if (segments.length === 0) {
    throw new Error(`Invalid export path: "${rawPath}"`);
  }

  for (const segment of segments) {
    if (segment === "." || segment === "..") {
      throw new Error(`Path traversal is not allowed in export path: "${rawPath}"`);
    }
    if (/[\0<>:"|?*]/.test(segment)) {
      throw new Error(`Invalid characters in export path: "${rawPath}"`);
    }
  }

  return segments.join("/");
}

function writeUInt16LE(view: DataView, offset: number, value: number) {
  view.setUint16(offset, value & 0xffff, true);
}

function writeUInt32LE(view: DataView, offset: number, value: number) {
  view.setUint32(offset, value >>> 0, true);
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

/**
 * Creates a deterministic standard PKZIP archive (STORE method, UTF-8 names)
 * with zero external dependencies.
 */
export function createZipBytes(files: ExportFileEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  // Fixed DOS timestamp (2026-01-01 00:00:00) for deterministic output bytes.
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const file of files) {
    const safePath = sanitizeExportPath(file.path);
    const nameBytes = encoder.encode(safePath);
    const data = file.bytes;
    const checksum = crc32(data);

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    writeUInt32LE(lv, 0, 0x04034b50); // signature
    writeUInt16LE(lv, 4, 20); // version needed
    writeUInt16LE(lv, 6, 0x0800); // UTF-8 flag
    writeUInt16LE(lv, 8, 0); // STORE (no compression)
    writeUInt16LE(lv, 10, dosTime);
    writeUInt16LE(lv, 12, dosDate);
    writeUInt32LE(lv, 14, checksum);
    writeUInt32LE(lv, 18, data.length);
    writeUInt32LE(lv, 22, data.length);
    writeUInt16LE(lv, 26, nameBytes.length);
    writeUInt16LE(lv, 28, 0); // extra length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    writeUInt32LE(cv, 0, 0x02014b50); // signature
    writeUInt16LE(cv, 4, 20); // version made by
    writeUInt16LE(cv, 6, 20); // version needed
    writeUInt16LE(cv, 8, 0x0800); // UTF-8 flag
    writeUInt16LE(cv, 10, 0); // STORE
    writeUInt16LE(cv, 12, dosTime);
    writeUInt16LE(cv, 14, dosDate);
    writeUInt32LE(cv, 16, checksum);
    writeUInt32LE(cv, 20, data.length);
    writeUInt32LE(cv, 24, data.length);
    writeUInt16LE(cv, 28, nameBytes.length);
    writeUInt16LE(cv, 30, 0); // extra length
    writeUInt16LE(cv, 32, 0); // comment length
    writeUInt16LE(cv, 34, 0); // disk number
    writeUInt16LE(cv, 36, 0); // internal attrs
    writeUInt32LE(cv, 38, 0); // external attrs
    writeUInt32LE(cv, 42, offset);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralDirSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  writeUInt32LE(ev, 0, 0x06054b50);
  writeUInt16LE(ev, 4, 0);
  writeUInt16LE(ev, 6, 0);
  writeUInt16LE(ev, 8, files.length);
  writeUInt16LE(ev, 10, files.length);
  writeUInt32LE(ev, 12, centralDirSize);
  writeUInt32LE(ev, 16, offset);
  writeUInt16LE(ev, 20, 0);

  return concatBytes([...localParts, ...centralParts, eocd]);
}

export function triggerZipDownload(zipBytes: Uint8Array, filename: string): void {
  const safeName = sanitizeExportPath(filename).replace(/\//g, "-");
  const bufferCopy = new Uint8Array(zipBytes);
  const blob = new Blob([bufferCopy], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeName.endsWith(".zip") ? safeName : `${safeName}.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
