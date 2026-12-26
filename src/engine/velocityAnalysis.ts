/**
 * wahidgold9 3D V2.0 — Radar Velocity Analysis Engine
 * 1) Auto-Hyperbola Velocity Fitting (semblance search over x0, t0, v)
 * 2) CMP / WARR Multi-Offset Semblance Spectrum Processor (pulseEKKO / GSSI 3200 MLF)
 */

const C_M_PER_NS = 0.299792458;

export interface HyperbolaFitResult {
  velocityMPerNs: number;
  permittivityEr: number;
  bestApexX: number;
  bestApexTimeNs: number;
  bestApexDepthM: number;
  fitScore: number; // 0..1 semblance coherence
  curvePoints: Array<{ xM: number; timeNs: number; sampleZ: number }>;
  soilHintAr: string;
}

/**
 * Automatic Hyperbola Velocity Fitting using normalized hyperbolic semblance
 * over candidate velocities v ∈ [0.055 .. 0.165] m/ns.
 */
export function autoFitHyperbolaVelocity(
  bScan: Float32Array,
  tracesX: number,
  samplesZ: number,
  sizeX: number,
  dtNs: number
): HyperbolaFitResult {
  const dx = tracesX > 1 ? sizeX / (tracesX - 1) : 0.25;
  const velocities: number[] = [];
  for (let v = 0.055; v <= 0.166; v += 0.005) {
    velocities.push(Number(v.toFixed(3)));
  }

  let bestScore = -1;
  let bestV = 0.1;
  let bestX0 = Math.floor(tracesX / 2);
  let bestZ0 = Math.floor(samplesZ * 0.45);

  const halfAp = Math.min(Math.floor(tracesX / 2), 14);
  const zMin = Math.max(4, Math.floor(samplesZ * 0.12));
  const zMax = Math.min(samplesZ - 4, Math.floor(samplesZ * 0.85));

  for (let x0 = 2; x0 < tracesX - 2; x0 += 2) {
    for (let z0 = zMin; z0 < zMax; z0 += 2) {
      const t0 = z0 * dtNs;
      const t0Sq = t0 * t0;

      // Quick apex energy gate to skip empty background regions
      const apexE = Math.abs(bScan[z0 * tracesX + x0]);
      if (apexE < 0.08) continue;

      for (const v of velocities) {
        let sumAmp = 0;
        let sumSq = 0;
        let count = 0;

        for (let k = -halfAp; k <= halfAp; k++) {
          const ix = x0 + k;
          if (ix < 0 || ix >= tracesX) continue;
          const distX = k * dx;
          const twoWayOff = (2 * distX) / v;
          const t = Math.sqrt(t0Sq + twoWayOff * twoWayOff);
          const fz = t / dtNs;
          const iz = Math.floor(fz);
          if (iz < 0 || iz >= samplesZ - 1) continue;
          const frac = fz - iz;
          const val = bScan[iz * tracesX + ix] * (1 - frac) + bScan[(iz + 1) * tracesX + ix] * frac;
          sumAmp += Math.abs(val);
          sumSq += val * val;
          count++;
        }

        if (count < 5 || sumSq < 1e-6) continue;
        // Semblance S = (sum |a|)^2 / (N * sum a^2) boosted mildly by apex amplitude
        const semblance = ((sumAmp * sumAmp) / (count * sumSq)) * (0.4 + 0.6 * Math.min(1, apexE));
        if (semblance > bestScore) {
          bestScore = semblance;
          bestV = v;
          bestX0 = x0;
          bestZ0 = z0;
        }
      }
    }
  }

  const bestApexX = bestX0 * dx;
  const bestApexTimeNs = bestZ0 * dtNs;
  const bestApexDepthM = 0.5 * bestApexTimeNs * bestV;
  const permittivityEr = Number(Math.pow(C_M_PER_NS / bestV, 2).toFixed(2));

  const curvePoints: HyperbolaFitResult['curvePoints'] = [];
  for (let ix = 0; ix < tracesX; ix++) {
    const xM = ix * dx;
    const t = Math.sqrt(bestApexTimeNs * bestApexTimeNs + ((2 * (xM - bestApexX)) / bestV) ** 2);
    const sz = t / dtNs;
    if (sz < samplesZ) {
      curvePoints.push({ xM: Number(xM.toFixed(2)), timeNs: Number(t.toFixed(2)), sampleZ: Number(sz.toFixed(2)) });
    }
  }

  const soilHintAr =
    bestV >= 0.13
      ? 'تربة رملية جافة جداً / صخر نقي (سرعة عالية، عمق اختراق ممتاز).'
      : bestV >= 0.105
      ? 'تربة جيرية أو حصوية معتدلة (بيئة مناسبة جداً لـ GPR).'
      : bestV >= 0.08
      ? 'تربة طميية/زراعية متوسطة الرطوبة.'
      : 'تربة طينية رطبة أو مشبعة بالمياه (εr مرتفع — توهين أكبر).';

  return {
    velocityMPerNs: bestV,
    permittivityEr,
    bestApexX: Number(bestApexX.toFixed(2)),
    bestApexTimeNs: Number(bestApexTimeNs.toFixed(2)),
    bestApexDepthM: Number(bestApexDepthM.toFixed(2)),
    fitScore: Number(Math.min(1, Math.max(0, bestScore)).toFixed(3)),
    curvePoints,
    soilHintAr
  };
}

export interface CMPWARRResult {
  nVelocities: number;
  nTimes: number;
  vMin: number;
  vMax: number;
  dtNs: number;
  semblance: Float32Array; // size nTimes * nVelocities (0..1)
  picks: Array<{ timeNs: number; velocityMPerNs: number; depthM: number; coherence: number }>;
}

/**
 * Common Midpoint (CMP) & Wide-Angle Reflection/Refraction (WARR) Processor.
 * Evaluates Normal Moveout (NMO) hyperbolic coherence S(t0, v) across variable antenna offsets
 * (for True Bistatic pulseEKKO® and GSSI 3200 MLF surveys).
 */
export function computeCMPWARRSemblance(
  traces: Float32Array, // size offsetsCount * samplesZ (row-major: offset i, sample z)
  offsetsM: number[],
  samplesZ: number,
  dtNs: number,
  vMin = 0.05,
  vMax = 0.18,
  vSteps = 28
): CMPWARRResult {
  const nOff = offsetsM.length;
  const semblance = new Float32Array(samplesZ * vSteps);
  const picks: CMPWARRResult['picks'] = [];

  for (let iz = 0; iz < samplesZ; iz++) {
    const t0 = iz * dtNs;
    const t0Sq = t0 * t0;
    let rowBestCoh = 0;
    let rowBestV = vMin;

    for (let iv = 0; iv < vSteps; iv++) {
      const v = vMin + ((vMax - vMin) * iv) / Math.max(1, vSteps - 1);
      let sum = 0;
      let sumSq = 0;
      let valid = 0;

      for (let io = 0; io < nOff; io++) {
        const x = offsetsM[io];
        const t = Math.sqrt(t0Sq + (x / v) ** 2);
        const fz = t / dtNs;
        const jz = Math.floor(fz);
        if (jz < 0 || jz >= samplesZ - 1) continue;
        const frac = fz - jz;
        const base = io * samplesZ;
        const val = traces[base + jz] * (1 - frac) + traces[base + jz + 1] * frac;
        sum += val;
        sumSq += val * val;
        valid++;
      }

      const coh = valid > 1 && sumSq > 1e-8 ? Math.min(1, (sum * sum) / (valid * sumSq)) : 0;
      semblance[iz * vSteps + iv] = coh;
      if (coh > rowBestCoh) {
        rowBestCoh = coh;
        rowBestV = v;
      }
    }

    if (rowBestCoh > 0.58 && iz > 3 && iz % 4 === 0) {
      picks.push({
        timeNs: Number(t0.toFixed(1)),
        velocityMPerNs: Number(rowBestV.toFixed(3)),
        depthM: Number((0.5 * t0 * rowBestV).toFixed(2)),
        coherence: Number(rowBestCoh.toFixed(2))
      });
    }
  }

  return { nVelocities: vSteps, nTimes: samplesZ, vMin, vMax, dtNs, semblance, picks };
}
