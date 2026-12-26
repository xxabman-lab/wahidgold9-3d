/**
 * Ground Penetrating Radar (GPR) Processing Engine:
 * - Mean Trace Background Removal
 * - True 2D Kirchhoff Hyperbolic Diffraction Migration
 * - Discrete Hilbert Transform Analytic Envelope
 * - Soil Dielectric Permittivity -> Velocity & Depth Calibration
 */

const SPEED_OF_LIGHT_M_PER_NS = 0.299792458;

export function velocityFromPermittivity(epsilonR: number): number {
  const eps = Math.max(1.0, epsilonR);
  return SPEED_OF_LIGHT_M_PER_NS / Math.sqrt(eps);
}

export function permittivityFromVelocity(vMPerNs: number): number {
  const v = Math.max(0.03, Math.min(SPEED_OF_LIGHT_M_PER_NS, vMPerNs));
  return Math.pow(SPEED_OF_LIGHT_M_PER_NS / v, 2);
}

export function calibrateDepthFromVelocity(twoWayTimeNs: number, velocityMPerNs: number): number {
  return 0.5 * twoWayTimeNs * velocityMPerNs;
}

/**
 * Subtract mean horizontal trace to remove direct ground wave banding.
 */
export function backgroundRemoval(
  sliceXZ: Float32Array,
  tracesX: number,
  samplesZ: number
): Float32Array {
  const out = new Float32Array(sliceXZ.length);
  for (let z = 0; z < samplesZ; z++) {
    let mean = 0;
    for (let x = 0; x < tracesX; x++) {
      mean += sliceXZ[z * tracesX + x];
    }
    mean /= Math.max(1, tracesX);
    for (let x = 0; x < tracesX; x++) {
      out[z * tracesX + x] = sliceXZ[z * tracesX + x] - mean;
    }
  }
  return out;
}

/**
 * True 2D Kirchhoff Diffraction Summation Migration.
 * Collapses diffraction hyperbolas t(x) = sqrt(t0^2 + (2*(x - x0)/v)^2)
 * back to their focused subsurface target apex (x0, t0) using cosine obliquity
 * weighting and linear sample interpolation.
 */
export function kirchhoffMigration2D(
  rawXZ: Float32Array,
  tracesX: number,
  samplesZ: number,
  sizeX: number,
  dtNs: number,
  velocityMPerNs: number,
  apertureTraces = 18
): Float32Array {
  const out = new Float32Array(rawXZ.length);
  const dx = tracesX > 1 ? sizeX / (tracesX - 1) : 1;
  const v = Math.max(0.04, velocityMPerNs);
  const halfAperture = Math.min(tracesX - 1, Math.max(4, apertureTraces));

  for (let z0 = 0; z0 < samplesZ; z0++) {
    const t0 = z0 * dtNs;
    const t0Sq = t0 * t0;

    for (let x0 = 0; x0 < tracesX; x0++) {
      let sum = 0;
      let wSum = 0;
      const xMin = Math.max(0, x0 - halfAperture);
      const xMax = Math.min(tracesX - 1, x0 + halfAperture);

      for (let x = xMin; x <= xMax; x++) {
        const distX = (x - x0) * dx;
        const twoWayOffset = (2 * distX) / v;
        const t = Math.sqrt(t0Sq + twoWayOffset * twoWayOffset);
        const fz = t / dtNs;
        const iz = Math.floor(fz);
        if (iz < 0 || iz >= samplesZ - 1) continue;

        const frac = fz - iz;
        const sample =
          rawXZ[iz * tracesX + x] * (1 - frac) + rawXZ[(iz + 1) * tracesX + x] * frac;

        // Cosine obliquity factor (t0 / t) + Hanning-like aperture taper
        const obliquity = t > 1e-6 ? t0 / t : 1;
        const normOffset = Math.abs(x - x0) / Math.max(1, halfAperture);
        const taper = 0.5 * (1 + Math.cos(Math.PI * normOffset));
        const weight = (0.25 + 0.75 * obliquity) * taper;

        sum += sample * weight;
        wSum += weight;
      }

      // Normalize softly so focused apex amplitude constructively stacks higher than clutter
      out[z0 * tracesX + x0] = wSum > 0 ? (sum / Math.sqrt(wSum)) * 0.85 : rawXZ[z0 * tracesX + x0];
    }
  }

  return out;
}

/**
 * Analytic signal envelope via discrete Hilbert transform kernel per vertical trace.
 */
export function hilbertEnvelope(
  sliceXZ: Float32Array,
  tracesX: number,
  samplesZ: number,
  halfKernel = 11
): Float32Array {
  const out = new Float32Array(sliceXZ.length);
  for (let x = 0; x < tracesX; x++) {
    for (let z = 0; z < samplesZ; z++) {
      let imag = 0;
      for (let k = -halfKernel; k <= halfKernel; k++) {
        if (k === 0 || k % 2 === 0) continue; // ideal Hilbert is zero for even k
        const zz = z - k;
        if (zz < 0 || zz >= samplesZ) continue;
        // Windowed Hilbert kernel h[k] = 2/(pi*k) * Hamming taper
        const taper = 0.54 + 0.46 * Math.cos((Math.PI * k) / halfKernel);
        imag += sliceXZ[zz * tracesX + x] * (2 / (Math.PI * k)) * taper;
      }
      const real = sliceXZ[z * tracesX + x];
      out[z * tracesX + x] = Math.hypot(real, imag);
    }
  }
  return out;
}
