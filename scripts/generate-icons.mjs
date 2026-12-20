import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";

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

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createPng(size, renderPixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = renderPixel(x, y, size);
      const offset = rowStart + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = a;
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function roundedRectSignedDist(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

function segmentDist(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - x1, py - y1);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - x2, py - y2);
  const t = c1 / c2;
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function clamp(v, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v));
}

function renderWerlyIcon(x, y, size) {
  // Normalized coordinates [0, 1]
  const u = (x + 0.5) / size;
  const v = (y + 0.5) / size;

  // Rounded dark charcoal badge background
  const bgDist = roundedRectSignedDist(u, v, 0.5, 0.5, 0.46, 0.46, 0.22);
  const bgAlpha = clamp(0.5 - bgDist * size);
  if (bgAlpha <= 0) return [0, 0, 0, 0];

  // Subtle inner border
  const borderWidth = Math.max(1 / size, 0.032);
  const borderMask = clamp(1 - Math.abs(bgDist + borderWidth * 0.5) * size);

  // Geometric "W" mark built from 4 crisp strokes
  const stroke = Math.max(0.05, 1.35 / size);
  const d1 = segmentDist(u, v, 0.22, 0.30, 0.35, 0.71);
  const d2 = segmentDist(u, v, 0.35, 0.71, 0.50, 0.42);
  const d3 = segmentDist(u, v, 0.50, 0.42, 0.65, 0.71);
  const d4 = segmentDist(u, v, 0.65, 0.71, 0.78, 0.30);
  const minD = Math.min(d1, d2, d3, d4);
  const markAlpha = clamp(0.5 - (minD - stroke) * size);

  // Background RGB: #111318
  let r = 17;
  let g = 19;
  let b = 24;

  // Border RGB: #2b303b
  r = r * (1 - borderMask * 0.75) + 43 * (borderMask * 0.75);
  g = g * (1 - borderMask * 0.75) + 48 * (borderMask * 0.75);
  b = b * (1 - borderMask * 0.75) + 59 * (borderMask * 0.75);

  // Foreground mark RGB: #eef1f6
  r = r * (1 - markAlpha) + 238 * markAlpha;
  g = g * (1 - markAlpha) + 241 * markAlpha;
  b = b * (1 - markAlpha) + 246 * markAlpha;

  return [
    Math.round(r),
    Math.round(g),
    Math.round(b),
    Math.round(bgAlpha * 255),
  ];
}

const outDir = resolve("public/icons");
mkdirSync(outDir, { recursive: true });

for (const size of [16, 32, 48, 128]) {
  const png = createPng(size, renderWerlyIcon);
  writeFileSync(resolve(outDir, `icon-${size}.png`), png);
  console.log(`Generated public/icons/icon-${size}.png (${png.length} bytes)`);
}
