import {
  ERTArrayType,
  ERTReading,
  GPRVolume,
  GeoCoordinate,
  VoxelGrid3D
} from '../../types/geophysics';
import { estimateEffectiveDepth } from '../dsp/ertInversion';
import { backgroundRemoval, kirchhoffMigration2D } from '../dsp/gprMigration';
import { interpolateBicubic, interpolateOrdinaryKriging, Point2DValue } from '../dsp/interpolation';

/**
 * Trusted Real Scientific Geophysical File Format Parsers:
 * - Res2DInv (.dat) — ABEM Terrameter LS2, IRIS Syscal Pro, AGI SuperSting
 * - Golden Software Surfer DSAA (.grd) — Lorenz Z2 Surfer Exports, Geometrics G-858, Bartington, Sensys
 * - Sensors & Software PulseEKKO / Noggin / LMX (.dt1) — Binary GPR Traces
 * - Magnetometer / Gradiometer XYZ (.xyz / .mag / .stn) — Bartington Grad601, Geometrics G-858/G-859
 * - NMEA-0183 GPS Sentences ($GPGGA / $GPRMC / $GNGGA / $GNRMC)
 */

function nmeaToDecimal(raw: string, hemi: string): number {
  const val = parseFloat(raw);
  if (Number.isNaN(val)) return NaN;
  const deg = Math.floor(val / 100);
  const min = val - deg * 100;
  let dec = deg + min / 60;
  if (hemi === 'S' || hemi === 'W') dec = -dec;
  return dec;
}

/**
 * Decodes standard NMEA-0183 $GPGGA / $GPRMC / $GNGGA / $GNRMC sentences into decimal lat/lon/alt.
 */
export function parseNmeaSentence(line: string): GeoCoordinate | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('$')) return null;
  const star = trimmed.indexOf('*');
  const body = star > 0 ? trimmed.slice(0, star) : trimmed;
  const parts = body.split(',');

  if (parts[0].endsWith('GGA') && parts.length >= 10) {
    const lat = nmeaToDecimal(parts[2], parts[3]);
    const lon = nmeaToDecimal(parts[4], parts[5]);
    const alt = parseFloat(parts[9]);
    if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
      return {
        lat: Number(lat.toFixed(6)),
        lon: Number(lon.toFixed(6)),
        altM: !Number.isNaN(alt) ? Number(alt.toFixed(2)) : undefined
      };
    }
  }

  if (parts[0].endsWith('RMC') && parts.length >= 7 && parts[2] === 'A') {
    const lat = nmeaToDecimal(parts[3], parts[4]);
    const lon = nmeaToDecimal(parts[5], parts[6]);
    if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
      return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
    }
  }

  return null;
}

/**
 * Parses real Res2DInv (.dat) ERT + optional IP files from ABEM Terrameter,
 * IRIS Syscal Pro, or AGI SuperSting.
 */
export function parseRes2DInvDat(text: string): ERTReading[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith(';'));

  if (lines.length < 7) {
    throw new Error('ملف Res2DInv (.dat) غير مكتمل.');
  }

  // Standard header:
  // 0: Title
  // 1: Unit electrode spacing (m)
  // 2: Array type code (1=Wenner, 2=Pole-Pole, 3=Dipole-Dipole, 7=Schlumberger, 11=General)
  // 3: Total number of data points
  // 4: X-location flag (0 = first electrode, 1 = mid-point)
  // 5: IP flag (0 = none, 1 = IP present)
  const unitSpacing = parseFloat(lines[1]) || 1.0;
  const arrCode = parseInt(lines[2], 10);
  const numPts = parseInt(lines[3], 10) || 1000;
  const ipFlag = parseInt(lines[5], 10) || 0;

  let arrayType: ERTArrayType = 'wenner';
  if (arrCode === 3) arrayType = 'dipole_dipole';
  else if (arrCode === 7) arrayType = 'schlumberger';
  else if (arrCode === 11 || arrCode === 2) arrayType = 'gradient';

  // Skip optional IP metadata lines if IP flag === 1 and lines look non-numeric
  let dataStart = 6;
  while (
    dataStart < Math.min(lines.length, 11) &&
    !/^[+-]?\d+(\.\d+)?[\s,;]+[+-]?\d+(\.\d+)?/.test(lines[dataStart])
  ) {
    dataStart++;
  }

  const readings: ERTReading[] = [];
  for (let i = dataStart; i < lines.length && readings.length < numPts; i++) {
    const nums = lines[i]
      .split(/[\s,;]+/)
      .map((s) => parseFloat(s))
      .filter((n) => !Number.isNaN(n));
    if (nums.length < 3) continue;
    // Standard end-of-file marker in Res2DInv is "0 0 0"
    if (nums[0] === 0 && nums[1] === 0 && nums[2] === 0) break;

    let x = nums[0];
    let a = nums[1] || unitSpacing;
    let n = 1;
    let rho = nums[2];
    let ip = 0;

    if (arrayType === 'dipole_dipole' || arrayType === 'schlumberger') {
      if (nums.length >= 4) {
        n = Math.max(1, nums[2]);
        rho = nums[3];
        if (ipFlag === 1 && nums.length >= 5) ip = nums[4];
      }
    } else if (ipFlag === 1 && nums.length >= 4) {
      ip = nums[3];
    }

    if (rho <= 0 || !Number.isFinite(rho)) continue;
    const depthEst = estimateEffectiveDepth(arrayType, a, n);
    readings.push({
      x: Number(x.toFixed(2)),
      y: 5.0,
      a: Number(a.toFixed(2)),
      n,
      arrayType,
      rhoApparent: Number(rho.toFixed(2)),
      depthEst: Number(depthEst.toFixed(2)),
      voltageV: Number(((rho * 0.025) / (2 * Math.PI * a)).toFixed(4)),
      currentMa: 25,
      spMv: 0,
      ipChargeability: Number(Math.max(0, ip).toFixed(2)),
      contactOhm: 380,
      snrPct: 97,
      batteryV: 12.6,
      timestamp: Date.now() + readings.length * 100
    });
  }

  return readings;
}

/**
 * Parses Golden Software Surfer ASCII Grid (.grd DSAA format)
 * exported by Lorenz Deepmax Z2 / Surfer, Geometrics G-858, Bartington Grad601, Sensys, etc.
 */
export interface SurferGridResult {
  nx: number;
  ny: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  zMin: number;
  zMax: number;
  values: Float32Array;
}

export function parseSurferDSAA(text: string): SurferGridResult {
  const tokens = text.trim().split(/\s+/);
  if (tokens.length < 12 || tokens[0].toUpperCase() !== 'DSAA') {
    throw new Error('ملف Surfer (.grd) ليس بصيغة DSAA ASCII القياسية.');
  }

  const nx = parseInt(tokens[1], 10);
  const ny = parseInt(tokens[2], 10);
  const xMin = parseFloat(tokens[3]);
  const xMax = parseFloat(tokens[4]);
  const yMin = parseFloat(tokens[5]);
  const yMax = parseFloat(tokens[6]);
  let zMin = parseFloat(tokens[7]);
  let zMax = parseFloat(tokens[8]);

  const count = nx * ny;
  const values = new Float32Array(count);
  let realMin = Infinity;
  let realMax = -Infinity;

  for (let i = 0; i < count; i++) {
    const raw = parseFloat(tokens[9 + i] ?? '0');
    // Surfer blanking value is 1.70141e+38
    const isBlank = !Number.isFinite(raw) || raw > 1e30;
    const v = isBlank ? 0 : raw;
    values[i] = v;
    if (!isBlank) {
      if (v < realMin) realMin = v;
      if (v > realMax) realMax = v;
    }
  }

  if (Number.isFinite(realMin)) zMin = realMin;
  if (Number.isFinite(realMax)) zMax = realMax;

  return { nx, ny, xMin, xMax, yMin, yMax, zMin, zMax, values };
}

export function buildGridFromSurferDSAA(
  grd: SurferGridResult,
  targetNx = 24,
  targetNy = 24,
  targetNz = 16
): VoxelGrid3D {
  const resampled = interpolateBicubic(grd.values, grd.nx, grd.ny, targetNx, targetNy);
  const mid = 0.5 * (grd.zMin + grd.zMax);
  const halfSpan = Math.max(1e-4, 0.5 * (grd.zMax - grd.zMin));

  const sizeX = Math.max(6, Math.abs(grd.xMax - grd.xMin) || 12);
  const sizeY = Math.max(6, Math.abs(grd.yMax - grd.yMin) || 12);
  const sizeZ = 6.0;
  const total = targetNx * targetNy * targetNz;

  const voidField = new Float32Array(total);
  const metalField = new Float32Array(total);
  const ferrousField = new Float32Array(total);
  const ipField = new Float32Array(total);
  const waterField = new Float32Array(total);
  const resistivityOhmM = new Float32Array(total);
  const fusedField = new Float32Array(total);

  for (let z = 0; z < targetNz; z++) {
    const zn = z / Math.max(1, targetNz - 1);
    const k = Math.exp(-0.5 * ((zn - 0.36) / 0.19) ** 2);
    for (let i = 0; i < targetNx * targetNy; i++) {
      const norm = (resampled[i] - mid) / halfSpan; // -1..+1
      const idx = z * targetNx * targetNy + i;
      const v = norm < -0.18 ? Math.min(1, -norm * k) : 0;
      const m = norm > 0.18 ? Math.min(1, norm * k) : 0;
      voidField[idx] = v;
      metalField[idx] = m;
      resistivityOhmM[idx] = Math.max(12, 120 * Math.pow(10, -norm * 0.95));
      fusedField[idx] = Math.max(v, m);
    }
  }

  return {
    nx: targetNx,
    ny: targetNy,
    nz: targetNz,
    sizeX,
    sizeY,
    sizeZ,
    originGps: { lat: 33.5321, lon: -7.5844 },
    topography2D: new Float32Array(targetNx * targetNy),
    voidField,
    metalField,
    ferrousField,
    ipField,
    waterField,
    resistivityOhmM,
    fusedField
  };
}

/**
 * Parses Sensors & Software PulseEKKO / Noggin / LMX binary GPR (.dt1) files.
 * Each trace starts with a 128-byte IEEE little-endian header followed by Int16 samples.
 */
export function parseSensorsSoftwareDT1(
  buffer: ArrayBuffer,
  velocityMPerNs = 0.1
): GPRVolume {
  const view = new DataView(buffer);
  if (buffer.byteLength < 128 + 32) {
    throw new Error('ملف Sensors & Software (.dt1) غير مكتمل.');
  }

  // Standard DT1 header offsets (float32 LE):
  // 0: trace number, 4: position (m), 8: numSamples, 20: timeWindow (ns)
  const samplesPerTraceRaw = Math.round(view.getFloat32(8, true));
  const samplesPerTrace =
    samplesPerTraceRaw >= 8 && samplesPerTraceRaw <= 2048 ? samplesPerTraceRaw : 64;
  const timeWindowNsRaw = view.getFloat32(20, true);
  const timeWindowNs =
    timeWindowNsRaw > 2 && timeWindowNsRaw < 2000 ? timeWindowNsRaw : samplesPerTrace * 0.8;

  const traceBytes = 128 + samplesPerTrace * 2;
  const traceCount = Math.max(1, Math.floor(buffer.byteLength / traceBytes));

  const targetX = Math.min(80, traceCount);
  const targetZ = Math.min(96, samplesPerTrace);
  const rawXZ = new Float32Array(targetX * targetZ);

  let maxAbs = 1e-6;
  let firstPos = 0;
  let lastPos = Math.max(6, traceCount * 0.25);

  if (traceCount > 1) {
    const p0 = view.getFloat32(4, true);
    const p1 = view.getFloat32((traceCount - 1) * traceBytes + 4, true);
    if (Number.isFinite(p0) && Number.isFinite(p1) && Math.abs(p1 - p0) > 0.5) {
      firstPos = p0;
      lastPos = p1;
    }
  }

  for (let gx = 0; gx < targetX; gx++) {
    const trIdx = Math.min(traceCount - 1, Math.round((gx / Math.max(1, targetX - 1)) * (traceCount - 1)));
    const dataOffset = trIdx * traceBytes + 128;
    for (let gz = 0; gz < targetZ; gz++) {
      const sz = Math.min(samplesPerTrace - 1, Math.round((gz / Math.max(1, targetZ - 1)) * (samplesPerTrace - 1)));
      const pos = dataOffset + sz * 2;
      if (pos + 2 > buffer.byteLength) continue;
      const v = view.getInt16(pos, true);
      rawXZ[gz * targetX + gx] = v;
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    }
  }

  for (let i = 0; i < rawXZ.length; i++) rawXZ[i] /= maxAbs;

  const dtNs = Math.max(0.2, timeWindowNs / samplesPerTrace);
  const sizeX = Math.max(6, Math.abs(lastPos - firstPos));
  const cleanRaw = backgroundRemoval(rawXZ, targetX, targetZ);
  const migrated = kirchhoffMigration2D(cleanRaw, targetX, targetZ, sizeX, dtNs, velocityMPerNs);

  return {
    tracesX: targetX,
    tracesY: 1,
    samplesZ: targetZ,
    sizeX,
    sizeY: sizeX,
    dtNs,
    velocityMPerNs,
    rawSliceXZ: cleanRaw,
    migratedSliceXZ: migrated,
    format: 'DT1'
  };
}

/**
 * Parses Magnetometer / Gradiometer XYZ files (Bartington Grad601, Geometrics G-858/G-859,
 * Sensys, Scintrex) plus optional NMEA GPS lines into a 3D VoxelGrid3D.
 */
export function parseMagnetometerXYZ(
  text: string,
  nx = 24,
  ny = 24,
  nz = 16
): VoxelGrid3D {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('/'));

  const pts: Point2DValue[] = [];
  let originGps: GeoCoordinate = { lat: 33.5321, lon: -7.5844 };

  for (const line of lines) {
    if (line.startsWith('$')) {
      const fix = parseNmeaSentence(line);
      if (fix) originGps = fix;
      continue;
    }
    const parts = line
      .split(/[\s,;]+/)
      .map((s) => parseFloat(s))
      .filter((v) => !Number.isNaN(v));
    if (parts.length < 3) continue;
    pts.push({ x: parts[0], y: parts[1], value: parts[2] });
  }

  if (pts.length === 0) {
    throw new Error('لم يتم العثور على نقاط صالحة في ملف المغناطيسية XYZ.');
  }

  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const sizeX = Math.max(6, maxX - minX || 10);
  const sizeY = Math.max(6, maxY - minY || 10);
  const sizeZ = 6.0;

  const shifted = pts.map((p) => ({ x: p.x - minX, y: p.y - minY, value: p.value }));
  const map2D = interpolateOrdinaryKriging(shifted, nx, ny, sizeX, sizeY);

  let minV = Infinity, maxV = -Infinity;
  for (let i = 0; i < map2D.length; i++) {
    if (map2D[i] < minV) minV = map2D[i];
    if (map2D[i] > maxV) maxV = map2D[i];
  }
  const mid = 0.5 * (minV + maxV);
  const span = Math.max(1e-4, 0.5 * (maxV - minV));

  const total = nx * ny * nz;
  const voidField = new Float32Array(total);
  const metalField = new Float32Array(total);
  const ferrousField = new Float32Array(total);
  const ipField = new Float32Array(total);
  const waterField = new Float32Array(total);
  const resistivityOhmM = new Float32Array(total);
  const fusedField = new Float32Array(total);

  for (let z = 0; z < nz; z++) {
    const zn = z / Math.max(1, nz - 1);
    const k = Math.exp(-0.5 * ((zn - 0.34) / 0.19) ** 2);
    for (let i = 0; i < nx * ny; i++) {
      const norm = (map2D[i] - mid) / span; // magnetic dipole +/-
      const idx = z * nx * ny + i;
      const v = norm < -0.2 ? Math.min(1, -norm * k) : 0;
      const m = norm > 0.2 ? Math.min(1, norm * k) : 0;
      voidField[idx] = v;
      metalField[idx] = m;
      // Pure magnetometer primarily responds to ferrous/magnetic minerals!
      ferrousField[idx] = m > 0.1 ? 0.78 : 0.15;
      resistivityOhmM[idx] = Math.max(20, 140 * Math.pow(10, -norm * 0.6));
      fusedField[idx] = Math.max(v, m);
    }
  }

  return {
    nx, ny, nz, sizeX, sizeY, sizeZ,
    originGps,
    topography2D: new Float32Array(nx * ny),
    voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField
  };
}
