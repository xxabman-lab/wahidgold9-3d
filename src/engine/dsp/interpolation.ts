/**
 * Spatial Interpolation Suite for Geophysical Grids:
 * - Inverse Distance Weighting (IDW)
 * - Catmull-Rom Bicubic Resampling
 * - Ordinary Kriging with Spherical Variogram & Pivoted Gaussian Elimination
 */

export interface Point2DValue {
  x: number;
  y: number;
  value: number;
}

function solveLinearSystem(A: Float64Array, b: Float64Array, n: number): Float64Array {
  const M = new Float64Array(A);
  const rhs = new Float64Array(b);

  for (let i = 0; i < n; i++) {
    // Partial pivoting
    let maxRow = i;
    let maxAbs = Math.abs(M[i * n + i]);
    for (let r = i + 1; r < n; r++) {
      const v = Math.abs(M[r * n + i]);
      if (v > maxAbs) {
        maxAbs = v;
        maxRow = r;
      }
    }
    if (maxRow !== i) {
      for (let c = i; c < n; c++) {
        const tmp = M[i * n + c];
        M[i * n + c] = M[maxRow * n + c];
        M[maxRow * n + c] = tmp;
      }
      const tr = rhs[i];
      rhs[i] = rhs[maxRow];
      rhs[maxRow] = tr;
    }

    const pivot = M[i * n + i];
    if (Math.abs(pivot) < 1e-12) {
      M[i * n + i] = 1e-9;
      continue;
    }

    for (let r = i + 1; r < n; r++) {
      const factor = M[r * n + i] / pivot;
      M[r * n + i] = 0;
      for (let c = i + 1; c < n; c++) {
        M[r * n + c] -= factor * M[i * n + c];
      }
      rhs[r] -= factor * rhs[i];
    }
  }

  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sum = rhs[i];
    for (let c = i + 1; c < n; c++) {
      sum -= M[i * n + c] * x[c];
    }
    const diag = M[i * n + i];
    x[i] = Math.abs(diag) > 1e-12 ? sum / diag : 0;
  }
  return x;
}

/**
 * Spherical Variogram semivariance gamma(h).
 */
function sphericalSemivariance(h: number, nugget: number, sill: number, range: number): number {
  if (h <= 1e-9) return 0;
  const c = Math.max(1e-6, sill - nugget);
  if (h >= range) return sill;
  const r = h / range;
  return nugget + c * (1.5 * r - 0.5 * r * r * r);
}

/**
 * Ordinary Kriging interpolation from scattered points to a regular grid.
 * Uses spherical variogram with empirical variance estimation and nugget regularization.
 * For large datasets (>80 points), automatically selects the nearest 40 neighbors per target cell.
 */
export function interpolateOrdinaryKriging(
  points: Point2DValue[],
  nx: number,
  ny: number,
  sizeX: number,
  sizeY: number,
  customRange?: number
): Float32Array {
  const grid = new Float32Array(nx * ny);
  if (points.length === 0) return grid;
  if (points.length === 1) {
    grid.fill(points[0].value);
    return grid;
  }

  // Empirical variance estimate for sill
  let mean = 0;
  for (const p of points) mean += p.value;
  mean /= points.length;
  let variance = 0;
  for (const p of points) {
    const d = p.value - mean;
    variance += d * d;
  }
  variance = Math.max(1e-4, variance / points.length);

  const range = customRange ?? Math.max(sizeX, sizeY) * 0.65;
  const nugget = variance * 0.02; // light nugget for numerical stability
  const sill = variance * 1.05;

  const maxK = Math.min(points.length, 40);

  // Global pre-solve when point count is compact (<=40) for exact speed
  if (points.length <= 40) {
    const m = points.length;
    const dim = m + 1;
    const K = new Float64Array(dim * dim);
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        if (i === j) {
          K[i * dim + j] = 0;
        } else {
          const dist = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y);
          K[i * dim + j] = sphericalSemivariance(dist, nugget, sill, range);
        }
      }
      K[i * dim + m] = 1;
      K[m * dim + i] = 1;
    }
    K[m * dim + m] = 0;

    // Pre-invert by solving once per basis or solving RHS per grid cell
    const rhs = new Float64Array(dim);
    for (let gy = 0; gy < ny; gy++) {
      const y = ny > 1 ? (gy / (ny - 1)) * sizeY : 0;
      for (let gx = 0; gx < nx; gx++) {
        const x = nx > 1 ? (gx / (nx - 1)) * sizeX : 0;
        // Exact hit check (prevents any rounding drift at control points)
        let exact = -1;
        for (let i = 0; i < m; i++) {
          const dist = Math.hypot(x - points[i].x, y - points[i].y);
          if (dist < 1e-6) {
            exact = i;
            break;
          }
          rhs[i] = sphericalSemivariance(dist, nugget, sill, range);
        }
        if (exact >= 0) {
          grid[gy * nx + gx] = points[exact].value;
          continue;
        }
        rhs[m] = 1;
        const w = solveLinearSystem(K, rhs, dim);
        let est = 0;
        for (let i = 0; i < m; i++) {
          est += w[i] * points[i].value;
        }
        grid[gy * nx + gx] = Number.isFinite(est) ? est : mean;
      }
    }
    return grid;
  }

  // Local Ordinary Kriging using nearest maxK points
  for (let gy = 0; gy < ny; gy++) {
    const y = ny > 1 ? (gy / (ny - 1)) * sizeY : 0;
    for (let gx = 0; gx < nx; gx++) {
      const x = nx > 1 ? (gx / (nx - 1)) * sizeX : 0;
      const dists = points.map((p, idx) => ({ idx, d: Math.hypot(x - p.x, y - p.y) }));
      dists.sort((a, b) => a.d - b.d);
      if (dists[0].d < 1e-6) {
        grid[gy * nx + gx] = points[dists[0].idx].value;
        continue;
      }
      const neighbors = dists.slice(0, maxK);
      const dim = maxK + 1;
      const K = new Float64Array(dim * dim);
      const rhs = new Float64Array(dim);
      for (let i = 0; i < maxK; i++) {
        const pi = points[neighbors[i].idx];
        for (let j = 0; j < maxK; j++) {
          if (i !== j) {
            const pj = points[neighbors[j].idx];
            K[i * dim + j] = sphericalSemivariance(Math.hypot(pi.x - pj.x, pi.y - pj.y), nugget, sill, range);
          }
        }
        K[i * dim + maxK] = 1;
        K[maxK * dim + i] = 1;
        rhs[i] = sphericalSemivariance(neighbors[i].d, nugget, sill, range);
      }
      rhs[maxK] = 1;
      const w = solveLinearSystem(K, rhs, dim);
      let est = 0;
      for (let i = 0; i < maxK; i++) {
        est += w[i] * points[neighbors[i].idx].value;
      }
      grid[gy * nx + gx] = Number.isFinite(est) ? est : mean;
    }
  }
  return grid;
}

/**
 * Inverse Distance Weighting (IDW) interpolation.
 */
export function interpolateIDW(
  points: Point2DValue[],
  nx: number,
  ny: number,
  sizeX: number,
  sizeY: number,
  power = 2.0
): Float32Array {
  const grid = new Float32Array(nx * ny);
  if (points.length === 0) return grid;

  for (let gy = 0; gy < ny; gy++) {
    const y = ny > 1 ? (gy / (ny - 1)) * sizeY : 0;
    for (let gx = 0; gx < nx; gx++) {
      const x = nx > 1 ? (gx / (nx - 1)) * sizeX : 0;
      let num = 0;
      let den = 0;
      let exact: number | null = null;
      for (let i = 0; i < points.length; i++) {
        const d = Math.hypot(x - points[i].x, y - points[i].y);
        if (d < 1e-6) {
          exact = points[i].value;
          break;
        }
        const w = 1 / Math.pow(d, power);
        num += w * points[i].value;
        den += w;
      }
      grid[gy * nx + gx] = exact !== null ? exact : den > 0 ? num / den : 0;
    }
  }
  return grid;
}

function cubicCatmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Smooth Catmull-Rom Bicubic Resampling of a 2D regular grid.
 */
export function interpolateBicubic(
  src: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Float32Array {
  const out = new Float32Array(dstW * dstH);
  const sample = (x: number, y: number) => {
    const cx = Math.min(srcW - 1, Math.max(0, x));
    const cy = Math.min(srcH - 1, Math.max(0, y));
    return src[cy * srcW + cx];
  };

  for (let y = 0; y < dstH; y++) {
    const gy = dstH > 1 ? (y / (dstH - 1)) * (srcH - 1) : 0;
    const iy = Math.floor(gy);
    const fy = gy - iy;
    for (let x = 0; x < dstW; x++) {
      const gx = dstW > 1 ? (x / (dstW - 1)) * (srcW - 1) : 0;
      const ix = Math.floor(gx);
      const fx = gx - ix;

      const rowVals = [0, 0, 0, 0];
      for (let m = -1; m <= 2; m++) {
        rowVals[m + 1] = cubicCatmullRom(
          sample(ix - 1, iy + m),
          sample(ix, iy + m),
          sample(ix + 1, iy + m),
          sample(ix + 2, iy + m),
          fx
        );
      }
      out[y * dstW + x] = cubicCatmullRom(rowVals[0], rowVals[1], rowVals[2], rowVals[3], fy);
    }
  }
  return out;
}
