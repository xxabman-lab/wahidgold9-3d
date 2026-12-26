/**
 * Geophysical DSP Filters:
 * - Hampel MAD Despiking (eliminates surface iron nails & hand jitter spikes)
 * - 2D & 3D Median Filtering
 * - Dewow / Zero-Mean Drift Removal
 * - Bidirectional Zig-Zag Destriping
 * - SEC / AGC Depth Gain Compensation
 */

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

/**
 * 2D Hampel filter using local Median & MAD (Median Absolute Deviation).
 * Replaces extreme spikes (> nSigma * 1.4826 * MAD) with the local median,
 * preserving genuine broader geophysical anomalies.
 */
export function hampelDespike2D(
  data: Float32Array,
  nx: number,
  ny: number,
  radius = 1,
  nSigma = 3.0
): Float32Array {
  const out = new Float32Array(data.length);
  const windowVals: number[] = [];
  const absDevs: number[] = [];

  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      windowVals.length = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= ny) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= nx) continue;
          windowVals.push(data[yy * nx + xx]);
        }
      }
      const med = median(windowVals);
      absDevs.length = 0;
      for (let i = 0; i < windowVals.length; i++) {
        absDevs.push(Math.abs(windowVals[i] - med));
      }
      const mad = median(absDevs) * 1.4826;
      const val = data[y * nx + x];
      const threshold = nSigma * Math.max(mad, 1e-4);

      out[y * nx + x] = Math.abs(val - med) > threshold ? med : val;
    }
  }
  return out;
}

/**
 * 2D Median Filter (default 3x3) for noise suppression while preserving sharp edges.
 */
export function medianFilter2D(
  data: Float32Array,
  nx: number,
  ny: number,
  radius = 1
): Float32Array {
  const out = new Float32Array(data.length);
  const buf: number[] = [];

  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      buf.length = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = Math.min(ny - 1, Math.max(0, y + dy));
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = Math.min(nx - 1, Math.max(0, x + dx));
          buf.push(data[yy * nx + xx]);
        }
      }
      out[y * nx + x] = median(buf);
    }
  }
  return out;
}

/**
 * Fast 3D Median Filter (radius=1 uses 6-connected + center cross kernel for real-time speed).
 */
export function medianFilter3D(
  data: Float32Array,
  nx: number,
  ny: number,
  nz: number
): Float32Array {
  const out = new Float32Array(data.length);
  const idx = (x: number, y: number, z: number) => z * nx * ny + y * nx + x;
  const buf = new Array<number>(7);

  for (let z = 0; z < nz; z++) {
    const zm = Math.max(0, z - 1);
    const zp = Math.min(nz - 1, z + 1);
    for (let y = 0; y < ny; y++) {
      const ym = Math.max(0, y - 1);
      const yp = Math.min(ny - 1, y + 1);
      for (let x = 0; x < nx; x++) {
        const xm = Math.max(0, x - 1);
        const xp = Math.min(nx - 1, x + 1);
        buf[0] = data[idx(x, y, z)];
        buf[1] = data[idx(xm, y, z)];
        buf[2] = data[idx(xp, y, z)];
        buf[3] = data[idx(x, ym, z)];
        buf[4] = data[idx(x, yp, z)];
        buf[5] = data[idx(x, y, zm)];
        buf[6] = data[idx(x, y, zp)];
        buf.sort((a, b) => a - b);
        out[idx(x, y, z)] = buf[3];
      }
    }
  }
  return out;
}

/**
 * Dewow & Zero-Mean Drift Removal across each horizontal trace line.
 * Removes DC offset and slow linear thermal/soil drift.
 */
export function removeDewowAndDrift(
  data: Float32Array,
  nx: number,
  ny: number,
  preserveFloorZero = true
): Float32Array {
  const out = new Float32Array(data.length);
  for (let y = 0; y < ny; y++) {
    let sumX = 0;
    let sumY = 0;
    let sumXX = 0;
    let sumXY = 0;
    for (let x = 0; x < nx; x++) {
      const v = data[y * nx + x];
      sumX += x;
      sumY += v;
      sumXX += x * x;
      sumXY += x * v;
    }
    const denom = nx * sumXX - sumX * sumX;
    const slope = denom !== 0 ? (nx * sumXY - sumX * sumY) / denom : 0;
    const intercept = (sumY - slope * sumX) / nx;

    for (let x = 0; x < nx; x++) {
      const trend = slope * x + intercept;
      const corrected = data[y * nx + x] - trend;
      out[y * nx + x] = preserveFloorZero ? Math.max(0, corrected) : corrected;
    }
  }
  return out;
}

/**
 * Bidirectional Zig-Zag Destriping.
 * Balances alternating walk-line medians (heading error) so back-and-forth
 * survey lines align seamlessly without zebra stripes.
 */
export function destripeBidirectional(
  data: Float32Array,
  nx: number,
  ny: number
): Float32Array {
  const out = new Float32Array(data.length);
  const evenVals: number[] = [];
  const oddVals: number[] = [];

  for (let y = 0; y < ny; y++) {
    const target = y % 2 === 0 ? evenVals : oddVals;
    for (let x = 0; x < nx; x++) {
      target.push(data[y * nx + x]);
    }
  }

  const medEven = median(evenVals);
  const medOdd = median(oddVals);
  const globalMed = 0.5 * (medEven + medOdd);

  const shiftEven = globalMed - medEven;
  const shiftOdd = globalMed - medOdd;

  for (let y = 0; y < ny; y++) {
    const shift = y % 2 === 0 ? shiftEven : shiftOdd;
    for (let x = 0; x < nx; x++) {
      out[y * nx + x] = data[y * nx + x] + shift;
    }
  }
  return out;
}

/**
 * Spherical & Exponential Compensation (SEC) + Depth Gain for 3D volumetric fields.
 * Amplifies attenuated deep signals smoothly while clamping safely to [0, 1].
 */
export function applySecAgcGain(
  data: Float32Array,
  nx: number,
  ny: number,
  nz: number,
  gainMultiplier = 1.4,
  attenuationAlpha = 0.65
): Float32Array {
  const out = new Float32Array(data.length);
  const sliceSize = nx * ny;
  for (let z = 0; z < nz; z++) {
    const zn = nz > 1 ? z / (nz - 1) : 0;
    // Exponential compensation scaled by user gain slider
    const depthGain = (0.65 + 0.35 * gainMultiplier) * Math.exp(attenuationAlpha * zn * (gainMultiplier - 0.5));
    const offset = z * sliceSize;
    for (let i = 0; i < sliceSize; i++) {
      const v = data[offset + i] * depthGain;
      out[offset + i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  }
  return out;
}
