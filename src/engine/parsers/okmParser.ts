import { VoxelGrid3D } from '../../types/geophysics';
import { interpolateBicubic } from '../dsp/interpolation';

/**
 * OKM Visualizer 3D CSV / Matrix Grid Parser.
 * Supports either:
 * - X, Y, VALUE triplet rows
 * - Pure rectangular 2D numeric matrix (rows = Y lines, cols = X stations)
 */
export interface OKMParseResult {
  srcW: number;
  srcH: number;
  matrix: Float32Array;
  minVal: number;
  maxVal: number;
}

export function parseOKMText(text: string): OKMParseResult | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith(';'));

  if (lines.length === 0) return null;

  const delim = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const rows: number[][] = [];

  for (const line of lines) {
    const nums = line
      .split(delim)
      .map((s) => parseFloat(s.trim()))
      .filter((v) => !Number.isNaN(v));
    if (nums.length > 0) rows.push(nums);
  }

  if (rows.length === 0) return null;

  // Detect X, Y, Value triplet format
  if (rows[0].length === 3 && rows.length >= 6) {
    const xs = Array.from(new Set(rows.map((r) => r[0]))).sort((a, b) => a - b);
    const ys = Array.from(new Set(rows.map((r) => r[1]))).sort((a, b) => a - b);
    if (xs.length >= 2 && ys.length >= 2) {
      const mat = new Float32Array(xs.length * ys.length);
      let minVal = Infinity;
      let maxVal = -Infinity;
      for (const [x, y, val] of rows) {
        const ix = xs.indexOf(x);
        const iy = ys.indexOf(y);
        if (ix >= 0 && iy >= 0) {
          mat[iy * xs.length + ix] = val;
          if (val < minVal) minVal = val;
          if (val > maxVal) maxVal = val;
        }
      }
      return { srcW: xs.length, srcH: ys.length, matrix: mat, minVal, maxVal };
    }
  }

  // Matrix format
  const srcW = Math.min(...rows.map((r) => r.length));
  const srcH = rows.length;
  const mat = new Float32Array(srcW * srcH);
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const v = rows[y][x];
      mat[y * srcW + x] = v;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
  }
  return { srcW, srcH, matrix: mat, minVal, maxVal };
}

export function buildGridFromOKM(
  parsed: OKMParseResult,
  nx = 24,
  ny = 24,
  nz = 16
): VoxelGrid3D {
  const resampled = interpolateBicubic(parsed.matrix, parsed.srcW, parsed.srcH, nx, ny);
  const mid = 0.5 * (parsed.minVal + parsed.maxVal);
  const halfSpan = Math.max(1e-4, 0.5 * (parsed.maxVal - parsed.minVal));

  const total = nx * ny * nz;
  const voidField = new Float32Array(total);
  const metalField = new Float32Array(total);
  const ferrousField = new Float32Array(total);
  const ipField = new Float32Array(total);
  const waterField = new Float32Array(total);
  const resistivityOhmM = new Float32Array(total);
  const fusedField = new Float32Array(total);

  for (let z = 0; z < nz; z++) {
    const zn = z / (nz - 1);
    const k = Math.exp(-0.5 * ((zn - 0.38) / 0.2) ** 2);
    for (let i = 0; i < nx * ny; i++) {
      const norm = (resampled[i] - mid) / halfSpan; // -1..+1
      const idx = z * nx * ny + i;
      const v = norm < -0.15 ? Math.min(1, -norm * k) : 0;
      const m = norm > 0.15 ? Math.min(1, norm * k) : 0;
      voidField[idx] = v;
      metalField[idx] = m;
      resistivityOhmM[idx] = 120 * Math.pow(10, -norm * 0.9);
      fusedField[idx] = Math.max(v, m);
    }
  }

  return {
    nx, ny, nz,
    sizeX: Math.max(6, parsed.srcW),
    sizeY: Math.max(6, parsed.srcH),
    sizeZ: 5.0,
    originGps: { lat: 33.53, lon: -7.58 },
    topography2D: new Float32Array(nx * ny),
    voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField
  };
}
