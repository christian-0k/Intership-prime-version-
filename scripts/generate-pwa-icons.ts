import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter none
    const rowStart = y * width * 4;
    raw.set(rgba.subarray(rowStart, rowStart + width * 4), y * stride + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderIcon(size: number, safePaddingRatio: number, roundedCorners: boolean): Buffer {
  const rgba = new Uint8Array(size * size * 4);
  const scale = 1 - safePaddingRatio * 2;
  const offset = size * safePaddingRatio;

  const mapX = (u: number) => offset + u * size * scale;
  const mapY = (v: number) => offset + v * size * scale;

  const p1 = [mapX(0.24), mapY(0.32)];
  const p2 = [mapX(0.42), mapY(0.49)];
  const p3 = [mapX(0.24), mapY(0.66)];
  const u1 = [mapX(0.46), mapY(0.66)];
  const u2 = [mapX(0.75), mapY(0.66)];
  const dotCenter = [mapX(0.70), mapY(0.36)];
  const dotRadius = size * scale * 0.058;
  const strokeHalf = size * scale * 0.036;
  const cornerRadius = roundedCorners ? size * 0.2 : 0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;

      // Rounded rect alpha check if non-maskable
      let alpha = 255;
      if (cornerRadius > 0) {
        const cx = Math.max(cornerRadius, Math.min(size - cornerRadius, x));
        const cy = Math.max(cornerRadius, Math.min(size - cornerRadius, y));
        const dCorner = Math.hypot(x - cx, y - cy);
        if (
          (x < cornerRadius || x > size - cornerRadius) &&
          (y < cornerRadius || y > size - cornerRadius) &&
          dCorner > cornerRadius
        ) {
          alpha = 0;
        }
      }

      if (alpha === 0) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        continue;
      }

      // Background dark slate gradient (#020617 -> #0f172a)
      const grad = (x + y) / (2 * size);
      let r = Math.round(2 + grad * 13);
      let g = Math.round(6 + grad * 17);
      let b = Math.round(23 + grad * 19);

      // Subtle inner border
      const borderInset = size * 0.045;
      const onBorder =
        !roundedCorners
          ? false
          : (x >= borderInset && x <= borderInset + 3 || x <= size - borderInset && x >= size - borderInset - 3 ||
             y >= borderInset && y <= borderInset + 3 || y <= size - borderInset && y >= size - borderInset - 3);
      if (onBorder && x > borderInset && x < size - borderInset && y > borderInset && y < size - borderInset) {
        r = 30;
        g = 41;
        b = 59;
      }

      // Prompt chevron '>' in Emerald-Cyan gradient
      const dChev = Math.min(
        distToSegment(x, y, p1[0], p1[1], p2[0], p2[1]),
        distToSegment(x, y, p2[0], p2[1], p3[0], p3[1])
      );
      if (dChev <= strokeHalf) {
        r = 16;
        g = 185;
        b = 129;
      }

      // Prompt underscore '_' in Cyan
      const dUnder = distToSegment(x, y, u1[0], u1[1], u2[0], u2[1]);
      if (dUnder <= strokeHalf) {
        r = 56;
        g = 189;
        b = 248;
      }

      // Status node dot in Emerald
      const dDot = Math.hypot(x - dotCenter[0], y - dotCenter[1]);
      if (dDot <= dotRadius) {
        r = 16;
        g = 185;
        b = 129;
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = alpha;
    }
  }

  return encodePng(size, size, rgba);
}

if (!fs.existsSync(PUBLIC_DIR)) {
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
}

fs.writeFileSync(path.join(PUBLIC_DIR, 'pwa-192x192.png'), renderIcon(192, 0.08, true));
fs.writeFileSync(path.join(PUBLIC_DIR, 'pwa-512x512.png'), renderIcon(512, 0.08, true));
// Maskable icon: full-bleed square canvas with 15% safe-zone padding around center
fs.writeFileSync(path.join(PUBLIC_DIR, 'pwa-maskable-512x512.png'), renderIcon(512, 0.16, false));
fs.writeFileSync(path.join(PUBLIC_DIR, 'apple-touch-icon.png'), renderIcon(180, 0.08, false));

console.log('Generated PWA PNG icons in /public');
