/**
 * wahidgold9 3D V2.0 — 15) 2D TM-Mode Yee-Grid FDTD Forward Maxwell Simulator.
 * Simulates real electromagnetic wave propagation (Ez, Hx, Hy) through layered soil
 * containing a user-defined buried target (air void, metallic pipe, box, or water pocket),
 * producing a realistic synthetic GPR B-Scan for side-by-side comparison with real scans!
 */

export interface FDTDSimConfig {
  soilEpsilonR: number;     // e.g., 4.5 dry sand, 9 loam, 22 wet clay
  soilSigmaMsM: number;     // conductivity in mS/m (e.g., 2..40)
  targetKind: 'void' | 'metal' | 'pipe' | 'water';
  targetDepthM: number;     // center depth in meters
  targetRadiusM: number;    // radius in meters
  sizeX: number;            // horizontal survey span (m)
  maxDepthM: number;        // vertical domain (m)
  txPositionsCount?: number;
}

export interface FDTDSimResult {
  tracesX: number;
  samplesZ: number;
  sizeX: number;
  dtNs: number;
  velocityMPerNs: number;
  bScan: Float32Array; // size samplesZ * tracesX
  courantNumber: number;
}

export function runFDTD2DSimulation(config: FDTDSimConfig): FDTDSimResult {
  const nx = 44;
  const nz = 40;
  const tracesX = Math.max(10, Math.min(32, config.txPositionsCount ?? 18));
  const samplesZ = 64;
  const timeSteps = samplesZ * 2;

  const eps0 = 8.854e-12;
  const mu0 = 4 * Math.PI * 1e-7;
  const c0 = 2.99792458e8;

  const dx = config.sizeX / nx;
  const dz = config.maxDepthM / nz;
  const d = Math.min(dx, dz);
  const epsSoil = Math.max(1.5, Math.min(40, config.soilEpsilonR));
  const sigmaSoil = Math.max(0.0001, config.soilSigmaMsM / 1000);

  // Courant-stable time step (S <= 0.5 for 2D stability)
  const dt = (0.48 * d) / (c0 * Math.SQRT2);
  const dtNs = (dt * 1e9) * 2; // downsample 2:1 into B-scan output
  const vSoilMPerNs = (c0 / Math.sqrt(epsSoil)) * 1e-9;

  // Build permittivity and conductivity grids
  const ezCoeffA = new Float32Array(nx * nz);
  const ezCoeffB = new Float32Array(nx * nz);
  const txCenterX = config.sizeX * 0.5;

  for (let z = 0; z < nz; z++) {
    const pz = z * dz;
    for (let x = 0; x < nx; x++) {
      const px = x * dx;
      let er = epsSoil;
      let sig = sigmaSoil;

      const dist = Math.hypot(px - txCenterX, pz - config.targetDepthM);
      const r = config.targetRadiusM;
      const inTarget =
        config.targetKind === 'void'
          ? Math.abs(px - txCenterX) < r * 1.4 && Math.abs(pz - config.targetDepthM) < r * 0.9
          : dist < r;

      if (inTarget) {
        if (config.targetKind === 'void') {
          er = 1.0;
          sig = 0.0;
        } else if (config.targetKind === 'metal' || config.targetKind === 'pipe') {
          er = 1.0;
          sig = 5.0; // strong conductor (clamped stable update via semi-implicit factor)
        } else if (config.targetKind === 'water') {
          er = 80.0;
          sig = 0.04;
        }
      }

      const eps = er * eps0;
      const loss = (sig * dt) / (2 * eps);
      const idx = z * nx + x;
      ezCoeffA[idx] = (1 - loss) / (1 + loss);
      ezCoeffB[idx] = (dt / eps) / (1 + loss);
    }
  }

  const bScan = new Float32Array(samplesZ * tracesX);
  const ez = new Float32Array(nx * nz);
  const hx = new Float32Array(nx * nz);
  const hy = new Float32Array(nx * nz);
  const ch = dt / mu0;

  let maxAbs = 1e-6;
  for (let ti = 0; ti < tracesX; ti++) {
    ez.fill(0); hx.fill(0); hy.fill(0);
    const srcX = Math.max(4, Math.min(nx - 5, Math.round(3 + (ti / Math.max(1, tracesX - 1)) * (nx - 6))));
    const srcZ = 2;

    for (let step = 0; step < timeSteps; step++) {
      // Update Hx, Hy (Faraday)
      for (let z = 0; z < nz - 1; z++) {
        for (let x = 0; x < nx - 1; x++) {
          const i = z * nx + x;
          hx[i] -= (ch / dz) * (ez[i + nx] - ez[i]);
          hy[i] += (ch / dx) * (ez[i + 1] - ez[i]);
        }
      }

      // Update Ez (Ampere)
      for (let z = 1; z < nz - 1; z++) {
        for (let x = 1; x < nx - 1; x++) {
          const i = z * nx + x;
          const curlH = (hy[i] - hy[i - 1]) / dx - (hx[i] - hx[i - nx]) / dz;
          ez[i] = ezCoeffA[i] * ez[i] + ezCoeffB[i] * curlH;
        }
      }

      // Simple sponge damping border to prevent boundary reflections
      for (let z = 0; z < nz; z++) {
        ez[z * nx] *= 0.6;
        ez[z * nx + (nx - 1)] *= 0.6;
      }
      for (let x = 0; x < nx; x++) {
        ez[x] *= 0.6;
        ez[(nz - 1) * nx + x] *= 0.6;
      }

      // Ricker wavelet source excitation
      const tau = (step - 14) / 5.2;
      const ricker = (1 - 2 * Math.PI * Math.PI * tau * tau) * Math.exp(-Math.PI * Math.PI * tau * tau);
      ez[srcZ * nx + srcX] += ricker * 0.85;

      // Record surface receiver (1 cell right of Tx)
      if (step % 2 === 0) {
        const oz = step >> 1;
        if (oz < samplesZ) {
          const val = ez[srcZ * nx + Math.min(nx - 2, srcX + 1)];
          bScan[oz * tracesX + ti] = Number.isFinite(val) ? val : 0;
          if (Math.abs(val) > maxAbs) maxAbs = Math.abs(val);
        }
      }
    }
  }

  // Normalize cleanly to [-1, 1]
  for (let i = 0; i < bScan.length; i++) {
    bScan[i] = Math.max(-1, Math.min(1, bScan[i] / maxAbs));
  }

  return {
    tracesX,
    samplesZ,
    sizeX: config.sizeX,
    dtNs: Number(dtNs.toFixed(3)),
    velocityMPerNs: Number(vSoilMPerNs.toFixed(3)),
    bScan,
    courantNumber: 0.48
  };
}
