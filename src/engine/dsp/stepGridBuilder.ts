import { VoxelGrid3D } from '../../types/geophysics';
import { interpolateIDW, Point2DValue } from './interpolation';

export type StepCellClass =
  | 'soil'
  | 'void'
  | 'metal_nonferrous'
  | 'metal_ferrous'
  | 'water';

export interface StepScanCell {
  col: number;
  row: number;
  x: number;
  y: number;
  stepNum: number;
  rhoOhmM: number;       // apparent resistivity (Ohm*m)
  metalSignal: number;   // 0..1 normalized PI/VLF signal strength
  ferrousRatio: number;  // 0..1 (0 = pure non-ferrous, 1 = pure ferrous)
  ipMvv: number;         // induced polarization mV/V
  depthEstM: number;     // estimated effective depth (m)
  classification: StepCellClass;
  timestamp: number;
}

export const STEP_CLASS_META: Record<
  StepCellClass,
  { labelAr: string; shortAr: string; bg: string; border: string; text: string }
> = {
  soil: {
    labelAr: 'تربة طبيعية',
    shortAr: 'تربة',
    bg: 'rgba(16, 185, 129, 0.22)',
    border: '#10b981',
    text: '#a7f3d0'
  },
  void: {
    labelAr: 'فراغ / غرفة',
    shortAr: 'فراغ',
    bg: 'rgba(6, 182, 212, 0.42)',
    border: '#22d3ee',
    text: '#cffafe'
  },
  metal_nonferrous: {
    labelAr: 'معدن ثمين (غير حديدي)',
    shortAr: 'معدن ثمين',
    bg: 'rgba(245, 158, 11, 0.52)',
    border: '#fbbf24',
    text: '#fef08a'
  },
  metal_ferrous: {
    labelAr: 'حديد (Ferrous)',
    shortAr: 'حديد',
    bg: 'rgba(239, 68, 68, 0.48)',
    border: '#f87171',
    text: '#fecaca'
  },
  water: {
    labelAr: 'ماء / رطوبة عالية',
    shortAr: 'ماء',
    bg: 'rgba(37, 99, 235, 0.48)',
    border: '#60a5fa',
    text: '#bfdbfe'
  }
};

/**
 * Classifies a single walked field step cell based on real geophysical thresholds.
 */
export function classifyStepCell(
  rhoOhmM: number,
  metalSignal: number,
  ferrousRatio: number
): StepCellClass {
  if (metalSignal >= 0.38) {
    return ferrousRatio >= 0.5 ? 'metal_ferrous' : 'metal_nonferrous';
  }
  if (rhoOhmM >= 450) return 'void';
  if (rhoOhmM <= 60) return 'water';
  return 'soil';
}

/**
 * Converts walked Step-Scan grid cells into a full multi-channel 3D VoxelGrid3D
 * ready for watertight Marching Tetrahedra reconstruction and AI target classification.
 */
export function buildVoxelGridFromStepCells(
  cells: StepScanCell[],
  cols: number,
  rows: number,
  stepM: number,
  maxDepthM = 6.0,
  nx = 24,
  ny = 24,
  nz = 16
): VoxelGrid3D {
  const sizeX = Math.max(4, cols * stepM);
  const sizeY = Math.max(4, rows * stepM);
  const sizeZ = Math.max(3, maxDepthM);
  const total = nx * ny * nz;

  const voidField = new Float32Array(total);
  const metalField = new Float32Array(total);
  const ferrousField = new Float32Array(total);
  const ipField = new Float32Array(total);
  const waterField = new Float32Array(total);
  const resistivityOhmM = new Float32Array(total);
  const fusedField = new Float32Array(total);
  resistivityOhmM.fill(120);

  if (cells.length === 0) {
    return {
      nx, ny, nz, sizeX, sizeY, sizeZ,
      originGps: { lat: 33.5321, lon: -7.5844 },
      topography2D: new Float32Array(nx * ny),
      voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField
    };
  }

  const rhoPts: Point2DValue[] = cells.map((c) => ({ x: c.x, y: c.y, value: Math.log10(Math.max(1, c.rhoOhmM)) }));
  const metalPts: Point2DValue[] = cells.map((c) => ({ x: c.x, y: c.y, value: Math.max(0, Math.min(1, c.metalSignal)) }));
  const fePts: Point2DValue[] = cells.map((c) => ({ x: c.x, y: c.y, value: Math.max(0, Math.min(1, c.ferrousRatio)) }));
  const ipPts: Point2DValue[] = cells.map((c) => ({ x: c.x, y: c.y, value: Math.max(0, Math.min(1, c.ipMvv / 45)) }));
  const depthPts: Point2DValue[] = cells.map((c) => ({ x: c.x, y: c.y, value: Math.max(0.4, Math.min(sizeZ - 0.3, c.depthEstM)) }));

  const logRho2D = interpolateIDW(rhoPts, nx, ny, sizeX, sizeY, 2.2);
  const metal2D = interpolateIDW(metalPts, nx, ny, sizeX, sizeY, 2.4);
  const fe2D = interpolateIDW(fePts, nx, ny, sizeX, sizeY, 2.2);
  const ip2D = interpolateIDW(ipPts, nx, ny, sizeX, sizeY, 2.2);
  const depth2D = interpolateIDW(depthPts, nx, ny, sizeX, sizeY, 2.0);

  // Baseline background log resistivity (lower median)
  const sortedLogs = rhoPts.map((p) => p.value).sort((a, b) => a - b);
  const bgLog = sortedLogs[Math.floor((sortedLogs.length - 1) * 0.4)] ?? Math.log10(120);
  const bgOhm = Math.pow(10, bgLog);

  const dz = sizeZ / Math.max(1, nz - 1);

  for (let z = 0; z < nz; z++) {
    const pz = z * dz;
    for (let i = 0; i < nx * ny; i++) {
      const ohm = Math.pow(10, logRho2D[i]);
      const targetD = depth2D[i];
      const kzVoid = Math.exp(-0.5 * ((pz - targetD) / Math.max(0.55, sizeZ * 0.16)) ** 2);
      const kzMetal = Math.exp(-0.5 * ((pz - Math.min(targetD, sizeZ * 0.52)) / Math.max(0.45, sizeZ * 0.12)) ** 2);

      const vProb = ohm > Math.max(260, bgOhm * 2.0)
        ? Math.min(1, ((Math.log10(ohm) - Math.log10(Math.max(200, bgOhm * 1.8))) / 1.1) * kzVoid)
        : 0;
      const wProb = ohm < Math.min(80, bgOhm * 0.65)
        ? Math.min(1, ((Math.min(80, bgOhm * 0.65) - ohm) / 60) * kzVoid)
        : 0;
      const mVal = Math.min(1, Math.max(0, metal2D[i] * kzMetal * 1.15));
      const ipVal = Math.min(1, Math.max(0, ip2D[i] * kzVoid));

      const idx = z * nx * ny + i;
      resistivityOhmM[idx] = ohm;
      voidField[idx] = vProb;
      waterField[idx] = wProb;
      metalField[idx] = mVal;
      ferrousField[idx] = fe2D[i];
      ipField[idx] = ipVal;
      const synergy = vProb > 0.3 && mVal > 0.3 && fe2D[i] < 0.45 ? 0.2 : 0;
      fusedField[idx] = Math.min(1, Math.max(vProb, mVal, wProb * 0.85, ipVal * 0.85) + synergy);
    }
  }

  return {
    nx, ny, nz, sizeX, sizeY, sizeZ,
    originGps: { lat: 33.5321, lon: -7.5844 },
    topography2D: new Float32Array(nx * ny),
    voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField
  };
}

/**
 * Generates realistic demonstration step-scan cells showing soil, chamber void,
 * non-ferrous metal cache, ferrous nail/iron, and wet water zone for instant testing.
 */
export function buildDemoStepCells(cols: number, rows: number, stepM: number, spacingA: number): StepScanCell[] {
  const cells: StepScanCell[] = [];
  let stepNum = 1;
  const cxVoid = cols * 0.45;
  const cyVoid = rows * 0.45;
  const cxWater = cols * 0.16;
  const cyWater = rows * 0.78;
  const cxIron = cols * 0.82;
  const cyIron = rows * 0.25;

  for (let r = 0; r < rows; r++) {
    const even = r % 2 === 0;
    for (let k = 0; k < cols; k++) {
      const c = even ? k : cols - 1 - k;
      const dVoid = Math.hypot(c - cxVoid, r - cyVoid);
      const dWater = Math.hypot(c - cxWater, r - cyWater);
      const dIron = Math.hypot(c - cxIron, r - cyIron);

      let rho = 115 + Math.sin(c * 1.4 + r * 0.9) * 18;
      let metal = 0.05;
      let fe = 0.12;
      let ip = 3.2;

      if (dVoid < 1.35) {
        rho = 1180 + Math.max(0, (1.35 - dVoid) * 480);
        ip = 14.5;
        if (dVoid < 0.75) {
          metal = 0.88;
          fe = 0.08;
        }
      } else if (dWater < 1.1) {
        rho = 34 + dWater * 14;
        ip = 2.0;
      } else if (dIron < 0.85) {
        rho = 145;
        metal = 0.76;
        fe = 0.86;
        ip = 12;
      }

      const depthEstM = Number((spacingA * 0.52).toFixed(2));
      cells.push({
        col: c,
        row: r,
        x: Number((c * stepM + stepM * 0.5).toFixed(2)),
        y: Number((r * stepM + stepM * 0.5).toFixed(2)),
        stepNum: stepNum++,
        rhoOhmM: Math.round(rho),
        metalSignal: Number(metal.toFixed(2)),
        ferrousRatio: Number(fe.toFixed(2)),
        ipMvv: Number(ip.toFixed(1)),
        depthEstM,
        classification: classifyStepCell(rho, metal, fe),
        timestamp: Date.now()
      });
    }
  }
  return cells;
}
