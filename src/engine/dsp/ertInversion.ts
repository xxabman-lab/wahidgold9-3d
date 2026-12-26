import { ERTArrayType, ERTReading } from '../../types/geophysics';

/**
 * Electrical Resistivity Tomography (ERT) Physics & Inversion Engine:
 * - Geometric Factors (K) for Wenner, Schlumberger, Dipole-Dipole, Gradient
 * - Effective Depth Estimation
 * - Smoothness-Constrained Iterative Inversion (damped Gauss-Newton / Laplacian)
 * - Hydrogeological Groundwater Probability & Void Air-Cavity Mapping
 */

export function computeGeometricFactorK(arrayType: ERTArrayType, a: number, n = 1): number {
  const sp = Math.max(0.1, a);
  const mult = Math.max(1, n);
  switch (arrayType) {
    case 'wenner':
      return 2 * Math.PI * sp;
    case 'schlumberger':
      return Math.PI * mult * (mult + 1) * sp;
    case 'dipole_dipole':
      return Math.PI * mult * (mult + 1) * (mult + 2) * sp;
    case 'gradient':
      return 2.4 * Math.PI * sp * mult;
    default:
      return 2 * Math.PI * sp;
  }
}

export function computeApparentResistivity(
  voltageV: number,
  currentMa: number,
  K: number
): number {
  const currentA = Math.abs(currentMa) / 1000;
  if (currentA < 1e-5) return 99999;
  const rho = K * (Math.abs(voltageV) / currentA);
  return Math.min(99999, Math.max(0.5, rho));
}

export function estimateEffectiveDepth(arrayType: ERTArrayType, a: number, n = 1): number {
  const sp = Math.max(0.1, a);
  const mult = Math.max(1, n);
  switch (arrayType) {
    case 'wenner':
      return sp * 0.519; // Barker (1989) median depth of investigation
    case 'schlumberger':
      return sp * (0.19 * mult + 0.35);
    case 'dipole_dipole':
      return sp * (0.21 * mult + 0.25);
    case 'gradient':
      return sp * 0.48 * Math.sqrt(mult);
    default:
      return sp * 0.5;
  }
}

export interface ERTInversionResult {
  nx: number;
  nz: number;
  sizeX: number;
  maxDepth: number;
  resistivityLog10: Float32Array;
  resistivityOhmM: Float32Array;
  rmsMisfitPct: number;
  iterationsRun: number;
}

/**
 * Iterative 2D smoothness-constrained ERT inversion transforming scattered
 * apparent resistivity readings (pseudosection) into a physically smoothed
 * subsurface true resistivity model (Ohm*m).
 */
export function invertERT2D(
  readings: ERTReading[],
  nx: number,
  nz: number,
  sizeX: number,
  maxDepth: number,
  iterations = 6,
  dampingLambda = 0.22
): ERTInversionResult {
  const size = nx * nz;
  const logModel = new Float32Array(size);
  const resOhm = new Float32Array(size);

  if (readings.length === 0) {
    logModel.fill(Math.log10(120));
    resOhm.fill(120);
    return { nx, nz, sizeX, maxDepth, resistivityLog10: logModel, resistivityOhmM: resOhm, rmsMisfitPct: 0, iterationsRun: 0 };
  }

  // Background geometric mean resistivity
  let sumLog = 0;
  for (const r of readings) {
    sumLog += Math.log10(Math.max(1, r.rhoApparent));
  }
  const bgLog = sumLog / readings.length;
  logModel.fill(bgLog);

  const dx = nx > 1 ? sizeX / (nx - 1) : 1;
  const dz = nz > 1 ? maxDepth / (nz - 1) : 1;

  // Build Gaussian sensitivity kernel weight lookup per reading
  const safeIter = Math.max(1, Math.min(12, iterations));
  let rmsMisfitPct = 100;

  const updateAccum = new Float32Array(size);
  const weightAccum = new Float32Array(size);

  for (let iter = 0; iter < safeIter; iter++) {
    updateAccum.fill(0);
    weightAccum.fill(0);
    let sqErr = 0;

    for (const r of readings) {
      const obsLog = Math.log10(Math.max(1, r.rhoApparent));
      const sigmaX = Math.max(dx * 1.1, r.a * 0.55);
      const sigmaZ = Math.max(dz * 1.0, r.depthEst * 0.42);

      // Forward prediction: sensitivity-weighted average of current logModel
      let predNum = 0;
      let predDen = 0;
      const xStart = Math.max(0, Math.floor((r.x - sigmaX * 2.4) / dx));
      const xEnd = Math.min(nx - 1, Math.ceil((r.x + sigmaX * 2.4) / dx));
      const zStart = Math.max(0, Math.floor((r.depthEst - sigmaZ * 2.4) / dz));
      const zEnd = Math.min(nz - 1, Math.ceil((r.depthEst + sigmaZ * 2.4) / dz));

      for (let z = zStart; z <= zEnd; z++) {
        const mz = z * dz;
        const gz = ((mz - r.depthEst) / sigmaZ) ** 2;
        for (let x = xStart; x <= xEnd; x++) {
          const mx = x * dx;
          const gx = ((mx - r.x) / sigmaX) ** 2;
          const s = Math.exp(-0.5 * (gx + gz));
          if (s < 0.02) continue;
          predNum += s * logModel[z * nx + x];
          predDen += s;
        }
      }

      const predLog = predDen > 0 ? predNum / predDen : bgLog;
      const residual = obsLog - predLog;
      sqErr += residual * residual;

      // Back-project damped residual update
      const stepFactor = 0.72 / (1 + iter * 0.08);
      for (let z = zStart; z <= zEnd; z++) {
        const mz = z * dz;
        const gz = ((mz - r.depthEst) / sigmaZ) ** 2;
        for (let x = xStart; x <= xEnd; x++) {
          const mx = x * dx;
          const gx = ((mx - r.x) / sigmaX) ** 2;
          const s = Math.exp(-0.5 * (gx + gz));
          if (s < 0.02) continue;
          const cell = z * nx + x;
          updateAccum[cell] += s * residual * stepFactor;
          weightAccum[cell] += s;
        }
      }
    }

    // Apply data update + Laplacian smoothness regularization
    const nextModel = new Float32Array(size);
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const i = z * nx + x;
        const w = weightAccum[i];
        const dataStep = w > 1e-4 ? updateAccum[i] / (w + dampingLambda) : 0;

        let lap = 0;
        let count = 0;
        if (x > 0) { lap += logModel[i - 1]; count++; }
        if (x < nx - 1) { lap += logModel[i + 1]; count++; }
        if (z > 0) { lap += logModel[i - nx]; count++; }
        if (z < nz - 1) { lap += logModel[i + nx]; count++; }
        const smoothPull = count > 0 ? (lap / count - logModel[i]) * (dampingLambda * 0.45) : 0;

        nextModel[i] = Math.min(4.7, Math.max(0.1, logModel[i] + dataStep + smoothPull));
      }
    }

    logModel.set(nextModel);
    rmsMisfitPct = Math.sqrt(sqErr / readings.length) * 100;
  }

  for (let i = 0; i < size; i++) {
    resOhm[i] = Math.pow(10, logModel[i]);
  }

  return {
    nx,
    nz,
    sizeX,
    maxDepth,
    resistivityLog10: logModel,
    resistivityOhmM: resOhm,
    rmsMisfitPct: Math.min(99, Math.max(0.5, Number(rmsMisfitPct.toFixed(1)))),
    iterationsRun: safeIter
  };
}

/**
 * Maps physical resistivity (Ohm*m) to normalized void air-cavity probability (0..1).
 * Air voids/cavities typically exhibit >600-1000+ Ohm*m depending on background soil.
 */
export function resistivityToVoidProbability(rhoOhmM: number, backgroundOhmM = 120): number {
  const ratio = rhoOhmM / Math.max(10, backgroundOhmM);
  if (ratio <= 1.8) return 0;
  return Math.min(1, Math.max(0, (Math.log10(ratio) - Math.log10(1.8)) / 1.35));
}

/**
 * Maps physical resistivity (Ohm*m) to groundwater aquifer indicator (0..1).
 * Typical freshwater saturated sand/gravels range ~8–55 Ohm*m (saline <10 Ohm*m).
 */
export function resistivityToWaterProbability(rhoOhmM: number, backgroundOhmM = 120): number {
  if (rhoOhmM > Math.min(85, backgroundOhmM * 0.65)) return 0;
  const norm = 1 - Math.max(0, rhoOhmM - 6) / Math.max(15, Math.min(80, backgroundOhmM * 0.6));
  return Math.min(1, Math.max(0, norm));
}

/**
 * Builds an interpolated 3D resistivity volume from scattered ERT readings.
 */
export function buildERT3DFields(
  readings: ERTReading[],
  nx: number,
  ny: number,
  nz: number,
  sizeX: number,
  sizeY: number,
  sizeZ: number,
  iterations = 5
): {
  resistivityOhmM: Float32Array;
  voidField: Float32Array;
  waterField: Float32Array;
  ipField: Float32Array;
  rmsMisfitPct: number;
} {
  const total = nx * ny * nz;
  const res = new Float32Array(total);
  const voidF = new Float32Array(total);
  const waterF = new Float32Array(total);
  const ipF = new Float32Array(total);

  if (readings.length === 0) {
    res.fill(120);
    return { resistivityOhmM: res, voidField: voidF, waterField: waterF, ipField: ipF, rmsMisfitPct: 0 };
  }

  // Robust host-soil baseline using 40th percentile (lower median) so huge air cavities
  // do not artificially inflate the background resistivity estimate.
  const sortedLogs = readings.map((r) => Math.log10(Math.max(1, r.rhoApparent))).sort((a, b) => a - b);
  const bgIdx = Math.max(0, Math.min(sortedLogs.length - 1, Math.floor((sortedLogs.length - 1) * 0.4)));
  const bgLog = sortedLogs[bgIdx];
  const bgOhm = Math.pow(10, bgLog);

  const dx = nx > 1 ? sizeX / (nx - 1) : 1;
  const dy = ny > 1 ? sizeY / (ny - 1) : 1;
  const dz = nz > 1 ? sizeZ / (nz - 1) : 1;

  const logRes = new Float32Array(total);
  logRes.fill(bgLog);
  const ipRaw = new Float32Array(total);

  for (let z = 0; z < nz; z++) {
    const pz = z * dz;
    for (let y = 0; y < ny; y++) {
      const py = y * dy;
      for (let x = 0; x < nx; x++) {
        const px = x * dx;
        let num = 0;
        let ipNum = 0;
        let den = 0;
        for (const r of readings) {
          const sx = Math.max(dx * 1.4, r.a * 0.65);
          const sz = Math.max(dz * 1.2, r.depthEst * 0.55);
          const d2 = ((px - r.x) / sx) ** 2 + ((py - r.y) / sx) ** 2 + ((pz - r.depthEst) / sz) ** 2;
          if (d2 > 9) continue;
          const w = Math.exp(-0.5 * d2);
          num += w * Math.log10(Math.max(1, r.rhoApparent));
          ipNum += w * Math.max(0, r.ipChargeability);
          den += w;
        }
        const idx = z * nx * ny + y * nx + x;
        if (den > 0.05) {
          const blend = Math.min(1, den / 0.85);
          logRes[idx] = bgLog * (1 - blend) + (num / den) * blend;
          ipRaw[idx] = Math.min(1, ipNum / den / 45);
        }
      }
    }
  }

  // Light 3D Laplacian smoothing controlled by iteration count
  const smoothPasses = Math.min(3, Math.max(1, Math.round(iterations / 3)));
  const buf = new Float32Array(total);
  for (let pass = 0; pass < smoothPasses; pass++) {
    buf.set(logRes);
    for (let z = 1; z < nz - 1; z++) {
      for (let y = 1; y < ny - 1; y++) {
        for (let x = 1; x < nx - 1; x++) {
          const i = z * nx * ny + y * nx + x;
          const avg =
            (buf[i - 1] + buf[i + 1] + buf[i - nx] + buf[i + nx] + buf[i - nx * ny] + buf[i + nx * ny]) / 6;
          logRes[i] = buf[i] * 0.62 + avg * 0.38;
        }
      }
    }
  }

  for (let i = 0; i < total; i++) {
    const ohm = Math.pow(10, logRes[i]);
    res[i] = ohm;
    voidF[i] = resistivityToVoidProbability(ohm, bgOhm);
    waterF[i] = resistivityToWaterProbability(ohm, bgOhm);
    ipF[i] = ipRaw[i];
  }

  // Compute approximate RMS misfit
  let sqErr = 0;
  for (const r of readings) {
    const ix = Math.min(nx - 1, Math.max(0, Math.round(r.x / dx)));
    const iy = Math.min(ny - 1, Math.max(0, Math.round(r.y / dy)));
    const iz = Math.min(nz - 1, Math.max(0, Math.round(r.depthEst / dz)));
    const pred = logRes[iz * nx * ny + iy * nx + ix];
    const diff = Math.log10(Math.max(1, r.rhoApparent)) - pred;
    sqErr += diff * diff;
  }
  const rmsMisfitPct = Math.min(99, Math.max(1.2, Number((Math.sqrt(sqErr / readings.length) * 100).toFixed(1))));

  return { resistivityOhmM: res, voidField: voidF, waterField: waterF, ipField: ipF, rmsMisfitPct };
}

export interface ElectrodeContactEntry {
  electrodeIndex: number;
  label: string;
  positionM: number;
  resistanceOhm: number;
  status: 'good' | 'moderate' | 'poor'; // green <2k, yellow 2k-5k, red >5k
}

export interface ContactResistanceHeatmap {
  electrodes: ElectrodeContactEntry[];
  poorElectrodes: string[];
  avgOhm: number;
  recommendationAr: string;
}

/**
 * 12) ERT Contact Resistance Heatmap.
 * Color-codes each electrode (green <2kΩ, yellow 2–5kΩ, red >5kΩ) and tells
 * the field operator exactly which stakes need saltwater wetting.
 */
export function computeContactResistanceMap(readings: ERTReading[]): ContactResistanceHeatmap {
  if (readings.length === 0) {
    return {
      electrodes: [],
      poorElectrodes: [],
      avgOhm: 0,
      recommendationAr: 'لا توجد قراءات أوتاد بعد — اضغط CHECK_CONTACT.'
    };
  }

  const byPos = new Map<number, number[]>();
  for (const r of readings) {
    const key = Math.round(r.x);
    const list = byPos.get(key) ?? [];
    list.push(Math.max(50, r.contactOhm || 450));
    byPos.set(key, list);
  }

  const positions = Array.from(byPos.keys()).sort((a, b) => a - b);
  const electrodes: ElectrodeContactEntry[] = positions.map((pos, i) => {
    const vals = byPos.get(pos)!;
    const avg = Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
    const status = avg < 2000 ? 'good' : avg <= 5000 ? 'moderate' : 'poor';
    return {
      electrodeIndex: i + 1,
      label: `E${i + 1}`,
      positionM: pos,
      resistanceOhm: avg,
      status
    };
  });

  const poorElectrodes = electrodes.filter((e) => e.status === 'poor').map((e) => `${e.label} (${e.positionM}m)`);
  const modElectrodes = electrodes.filter((e) => e.status === 'moderate').map((e) => e.label);
  const avgOhm = Math.round(electrodes.reduce((s, e) => s + e.resistanceOhm, 0) / electrodes.length);

  const recommendationAr =
    poorElectrodes.length > 0
      ? `تحذير تلامس ضعيف (>5kΩ) عند الأوتاد: ${poorElectrodes.join('، ')} — اسكب قليلاً من الماء المالح حولها فوراً قبل إعادة القياس.`
      : modElectrodes.length > 0
      ? `تلامس مقبول مع مقاومة متوسطة (2–5kΩ) عند: ${modElectrodes.join('، ')} — الترطيب الخفيف يرفع دقة SNR.`
      : 'جميع الأوتاد بحالة تلامس ممتازة (<2kΩ) وجاهزة للقياس الدقيق.';

  return { electrodes, poorElectrodes, avgOhm, recommendationAr };
}
