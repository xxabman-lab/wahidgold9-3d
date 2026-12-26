import { TargetMorphology } from '../../types/geophysics';

/**
 * 3D Connected Component Labeling (26-connected) & 3D PCA Morphology Extraction.
 * Computes exact bounding box, centroid, voxel volume, surface area approximation,
 * principal eigenvalues via Jacobi iteration, elongation, planarity, compactness,
 * linearity, and horizontal strike azimuth.
 */

export interface RawAnomalyCluster {
  channel: 'void' | 'metal' | 'water' | 'ip';
  voxelCount: number;
  bbox: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  centroid: { x: number; y: number; z: number };
  dimensions: { length: number; width: number; height: number };
  volumeM3: number;
  surfaceAreaM2: number;
  peakValue: number;
  avgValue: number;
  morphology: TargetMorphology;
  voxelIndices: number[];
}

/**
 * Symmetric 3x3 Jacobi eigenvalue decomposition returning sorted eigenvalues (desc)
 * and the primary eigenvector (for strike azimuth).
 */
function symmetric3x3Eigen(cov: number[][]): {
  values: [number, number, number];
  primaryVec: [number, number, number];
} {
  const A = [
    [cov[0][0], cov[0][1], cov[0][2]],
    [cov[1][0], cov[1][1], cov[1][2]],
    [cov[2][0], cov[2][1], cov[2][2]]
  ];
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1]
  ];

  for (let sweep = 0; sweep < 20; sweep++) {
    let p = 0;
    let q = 1;
    let maxOff = Math.abs(A[0][1]);
    if (Math.abs(A[0][2]) > maxOff) { maxOff = Math.abs(A[0][2]); p = 0; q = 2; }
    if (Math.abs(A[1][2]) > maxOff) { maxOff = Math.abs(A[1][2]); p = 1; q = 2; }
    if (maxOff < 1e-10) break;

    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];
    const phi = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(phi);
    const s = Math.sin(phi);

    for (let i = 0; i < 3; i++) {
      if (i !== p && i !== q) {
        const aip = A[i][p];
        const aiq = A[i][q];
        A[i][p] = A[p][i] = c * aip - s * aiq;
        A[i][q] = A[q][i] = s * aip + c * aiq;
      }
    }
    A[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    A[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    A[p][q] = A[q][p] = 0;

    for (let i = 0; i < 3; i++) {
      const vip = V[i][p];
      const viq = V[i][q];
      V[i][p] = c * vip - s * viq;
      V[i][q] = s * vip + c * viq;
    }
  }

  const pairs = [
    { val: Math.max(1e-6, A[0][0]), vec: [V[0][0], V[1][0], V[2][0]] as [number, number, number] },
    { val: Math.max(1e-6, A[1][1]), vec: [V[0][1], V[1][1], V[2][1]] as [number, number, number] },
    { val: Math.max(1e-6, A[2][2]), vec: [V[0][2], V[1][2], V[2][2]] as [number, number, number] }
  ].sort((a, b) => b.val - a.val);

  return {
    values: [pairs[0].val, pairs[1].val, pairs[2].val],
    primaryVec: pairs[0].vec
  };
}

export function extractAnomalyClusters(
  field: Float32Array,
  nx: number,
  ny: number,
  nz: number,
  sizeX: number,
  sizeY: number,
  sizeZ: number,
  threshold: number,
  channel: 'void' | 'metal' | 'water' | 'ip',
  minVoxels = 4
): RawAnomalyCluster[] {
  const total = nx * ny * nz;
  const visited = new Uint8Array(total);
  const dx = nx > 1 ? sizeX / (nx - 1) : sizeX;
  const dy = ny > 1 ? sizeY / (ny - 1) : sizeY;
  const dz = nz > 1 ? sizeZ / (nz - 1) : sizeZ;
  const voxelVol = dx * dy * dz;

  const clusters: RawAnomalyCluster[] = [];
  const queue = new Int32Array(total);

  for (let start = 0; start < total; start++) {
    if (visited[start] || field[start] < threshold) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;

    const indices: number[] = [];
    let minIX = nx, maxIX = 0, minIY = ny, maxIY = 0, minIZ = nz, maxIZ = 0;
    let sumX = 0, sumY = 0, sumZ = 0, sumVal = 0, peak = 0;

    while (head < tail) {
      const idx = queue[head++];
      indices.push(idx);

      const iz = Math.floor(idx / (nx * ny));
      const rem = idx - iz * nx * ny;
      const iy = Math.floor(rem / nx);
      const ix = rem - iy * nx;

      const val = field[idx];
      sumVal += val;
      if (val > peak) peak = val;

      sumX += ix * dx;
      sumY += iy * dy;
      sumZ += iz * dz;

      if (ix < minIX) minIX = ix;
      if (ix > maxIX) maxIX = ix;
      if (iy < minIY) minIY = iy;
      if (iy > maxIY) maxIY = iy;
      if (iz < minIZ) minIZ = iz;
      if (iz > maxIZ) maxIZ = iz;

      // 26-connectivity neighbor expansion
      for (let oz = -1; oz <= 1; oz++) {
        const nzIdx = iz + oz;
        if (nzIdx < 0 || nzIdx >= nz) continue;
        for (let oy = -1; oy <= 1; oy++) {
          const nyIdx = iy + oy;
          if (nyIdx < 0 || nyIdx >= ny) continue;
          for (let ox = -1; ox <= 1; ox++) {
            if (ox === 0 && oy === 0 && oz === 0) continue;
            const nxIdx = ix + ox;
            if (nxIdx < 0 || nxIdx >= nx) continue;
            const nIndex = nzIdx * nx * ny + nyIdx * nx + nxIdx;
            if (!visited[nIndex] && field[nIndex] >= threshold) {
              visited[nIndex] = 1;
              queue[tail++] = nIndex;
            }
          }
        }
      }
    }

    if (indices.length < minVoxels) continue;

    const count = indices.length;
    const cx = sumX / count;
    const cy = sumY / count;
    const cz = sumZ / count;

    // 3x3 Covariance Matrix for PCA shape morphology
    const cov = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ];
    for (let i = 0; i < count; i++) {
      const idx = indices[i];
      const iz = Math.floor(idx / (nx * ny));
      const rem = idx - iz * nx * ny;
      const iy = Math.floor(rem / nx);
      const ix = rem - iy * nx;
      const rx = ix * dx - cx;
      const ry = iy * dy - cy;
      const rz = iz * dz - cz;
      cov[0][0] += rx * rx;
      cov[0][1] += rx * ry;
      cov[0][2] += rx * rz;
      cov[1][1] += ry * ry;
      cov[1][2] += ry * rz;
      cov[2][2] += rz * rz;
    }
    cov[1][0] = cov[0][1];
    cov[2][0] = cov[0][2];
    cov[2][1] = cov[1][2];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) cov[r][c] /= Math.max(1, count);
    }

    const { values: ev, primaryVec } = symmetric3x3Eigen(cov);
    const l1 = Math.sqrt(ev[0]);
    const l2 = Math.sqrt(ev[1]);
    const l3 = Math.sqrt(ev[2]);

    const elongation = l2 > 1e-4 ? Math.min(20, l1 / l2) : 10;
    const linearity = l1 > 1e-4 ? (l1 - l2) / l1 : 0;
    const planarity = l1 > 1e-4 ? (l2 - l3) / l1 : 0;
    const compactness = l1 > 1e-4 ? l3 / l1 : 1;

    let strikeDeg = (Math.atan2(primaryVec[1], primaryVec[0]) * 180) / Math.PI;
    if (strikeDeg < 0) strikeDeg += 180;

    const lengthX = (maxIX - minIX + 1) * dx;
    const widthY = (maxIY - minIY + 1) * dy;
    const heightZ = (maxIZ - minIZ + 1) * dz;

    const L = Math.max(lengthX, widthY);
    const W = Math.min(lengthX, widthY);
    const surfaceAreaM2 = Number((2 * (L * W + L * heightZ + W * heightZ) * 0.85).toFixed(2));

    clusters.push({
      channel,
      voxelCount: count,
      bbox: {
        minX: Number((minIX * dx).toFixed(2)),
        maxX: Number(((maxIX + 1) * dx).toFixed(2)),
        minY: Number((minIY * dy).toFixed(2)),
        maxY: Number(((maxIY + 1) * dy).toFixed(2)),
        minZ: Number((minIZ * dz).toFixed(2)),
        maxZ: Number(((maxIZ + 1) * dz).toFixed(2))
      },
      centroid: {
        x: Number(cx.toFixed(2)),
        y: Number(cy.toFixed(2)),
        z: Number(cz.toFixed(2))
      },
      dimensions: {
        length: Number(L.toFixed(2)),
        width: Number(W.toFixed(2)),
        height: Number(heightZ.toFixed(2))
      },
      volumeM3: Number((count * voxelVol).toFixed(2)),
      surfaceAreaM2,
      peakValue: Number(peak.toFixed(3)),
      avgValue: Number((sumVal / count).toFixed(3)),
      morphology: {
        elongation: Number(elongation.toFixed(2)),
        planarity: Number(planarity.toFixed(2)),
        compactness: Number(compactness.toFixed(2)),
        linearity: Number(linearity.toFixed(2)),
        strikeDeg: Number(strikeDeg.toFixed(1))
      },
      voxelIndices: indices
    });
  }

  // Sort strongest & largest first
  clusters.sort((a, b) => b.volumeM3 * b.peakValue - a.volumeM3 * a.peakValue);
  return clusters;
}
