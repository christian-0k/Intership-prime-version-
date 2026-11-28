import React from 'react';

const SIZE = 25;

function setFinderPattern(grid: boolean[][], reserved: boolean[][], row0: number, col0: number) {
  for (let r = -1; r <= 7; r += 1) {
    for (let c = -1; c <= 7; c += 1) {
      const rr = row0 + r;
      const cc = col0 + c;
      if (rr < 0 || rr >= SIZE || cc < 0 || cc >= SIZE) continue;
      reserved[rr][cc] = true;
      const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      if (!inOuter) {
        grid[rr][cc] = false;
        continue;
      }
      const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
      const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      grid[rr][cc] = onBorder || inCenter;
    }
  }
}

function setAlignmentPattern(grid: boolean[][], reserved: boolean[][], centerR: number, centerC: number) {
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const rr = centerR + r;
      const cc = centerC + c;
      if (rr < 0 || rr >= SIZE || cc < 0 || cc >= SIZE) continue;
      reserved[rr][cc] = true;
      const onEdge = Math.abs(r) === 2 || Math.abs(c) === 2;
      const isDot = r === 0 && c === 0;
      grid[rr][cc] = onEdge || isDot;
    }
  }
}

function fnv1aHash(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Generates a deterministic 25x25 2D QR-style verification matrix
 * with finder/timing/alignment anchors and deterministic payload bits.
 * Zero external image host requests required.
 */
export function buildQrMatrix(payload: string): boolean[][] {
  const grid: boolean[][] = Array.from({ length: SIZE }, () => Array<boolean>(SIZE).fill(false));
  const reserved: boolean[][] = Array.from({ length: SIZE }, () => Array<boolean>(SIZE).fill(false));

  setFinderPattern(grid, reserved, 0, 0);
  setFinderPattern(grid, reserved, 0, SIZE - 7);
  setFinderPattern(grid, reserved, SIZE - 7, 0);
  setAlignmentPattern(grid, reserved, 18, 18);

  for (let i = 8; i < SIZE - 8; i += 1) {
    reserved[6][i] = true;
    grid[6][i] = i % 2 === 0;
    reserved[i][6] = true;
    grid[i][6] = i % 2 === 0;
  }

  reserved[SIZE - 8][8] = true;
  grid[SIZE - 8][8] = true;

  const bits: number[] = [];
  for (let i = 0; i < payload.length; i += 1) {
    const code = payload.charCodeAt(i) & 0xff;
    for (let b = 7; b >= 0; b -= 1) {
      bits.push((code >> b) & 1);
    }
  }

  const h1 = fnv1aHash(payload, 0x811c9dc5);
  const h2 = fnv1aHash(payload, 0x9e3779b1);
  let bitIdx = 0;

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (reserved[r][c]) continue;
      const sourceBit = bits.length > 0 ? bits[bitIdx % bits.length] : 0;
      const maskBit = (((r * 31 + c * 17) ^ h1 ^ (bitIdx * 13)) + (h2 >> (bitIdx % 16))) & 1;
      grid[r][c] = (sourceBit ^ maskBit) === 1;
      bitIdx += 1;
    }
  }

  return grid;
}

interface QrMatrixSvgProps {
  value: string;
  size?: number;
  label?: string;
}

export const QrMatrixSvg: React.FC<QrMatrixSvgProps> = ({
  value,
  size = 180,
  label = 'Live Attendance Check-In QR Matrix',
}) => {
  const matrix = React.useMemo(() => buildQrMatrix(value), [value]);

  return (
    <div
      className="inline-flex p-3 rounded-2xl bg-white border border-slate-200"
      role="img"
      aria-label={label}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        shapeRendering="crispEdges"
      >
        <rect width={SIZE} height={SIZE} fill="#ffffff" />
        {matrix.map((row, r) =>
          row.map((on, c) =>
            on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" /> : null
          )
        )}
      </svg>
    </div>
  );
};
