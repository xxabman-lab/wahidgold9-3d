import { GPRVolume, VoxelGrid3D } from '../../types/geophysics';
import { backgroundRemoval, kirchhoffMigration2D } from '../dsp/gprMigration';

/**
 * Binary Ground Penetrating Radar (GPR) Parsers:
 * - SEG-Y Rev1 (3200-byte textual + 400-byte binary + 240-byte trace headers, IBM & IEEE float)
 * - GSSI DZT (1024-byte header + 16/32-bit scans)
 * - MALÅ RD3 (16-bit signed raw traces)
 */

function ibmFloatToIEEE(u32: number): number {
  if (u32 === 0) return 0;
  const sign = (u32 >>> 31) ? -1 : 1;
  const exp = ((u32 >>> 24) & 0x7f) - 64;
  const frac = (u32 & 0x00ffffff) / 0x01000000;
  return sign * frac * Math.pow(16, exp);
}

export function parseSEGYBuffer(buffer: ArrayBuffer, velocityMPerNs = 0.1): GPRVolume {
  const view = new DataView(buffer);
  if (buffer.byteLength < 3600 + 244) {
    throw new Error('ملف SEG-Y غير مكتمل أو صغير جداً.');
  }

  const dtMicroSec = view.getUint16(3216, false) || 1000; // sample interval in microseconds (or ns scaled)
  const samplesPerTrace = view.getUint16(3220, false) || 64;
  const dataFormat = view.getUint16(3224, false) || 5; // 1 = IBM float, 5 = IEEE float, 3 = Int16

  const bytesPerSample = dataFormat === 3 ? 2 : 4;
  const traceBytes = 240 + samplesPerTrace * bytesPerSample;
  const traceCount = Math.max(1, Math.floor((buffer.byteLength - 3600) / traceBytes));

  const targetZ = Math.min(96, samplesPerTrace);
  const targetX = Math.min(80, traceCount);
  const rawXZ = new Float32Array(targetX * targetZ);

  let maxAbs = 1e-6;
  for (let gx = 0; gx < targetX; gx++) {
    const trIdx = Math.min(traceCount - 1, Math.round((gx / Math.max(1, targetX - 1)) * (traceCount - 1)));
    const dataOffset = 3600 + trIdx * traceBytes + 240;

    for (let gz = 0; gz < targetZ; gz++) {
      const sz = Math.min(samplesPerTrace - 1, Math.round((gz / Math.max(1, targetZ - 1)) * (samplesPerTrace - 1)));
      const pos = dataOffset + sz * bytesPerSample;
      if (pos + bytesPerSample > buffer.byteLength) continue;

      let v = 0;
      if (dataFormat === 1) {
        v = ibmFloatToIEEE(view.getUint32(pos, false));
      } else if (dataFormat === 3) {
        v = view.getInt16(pos, false);
      } else {
        v = view.getFloat32(pos, false);
      }
      if (!Number.isFinite(v)) v = 0;
      rawXZ[gz * targetX + gx] = v;
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    }
  }

  for (let i = 0; i < rawXZ.length; i++) rawXZ[i] /= maxAbs;
  const dtNs = Math.max(0.25, Math.min(4, dtMicroSec >= 100 ? dtMicroSec / 1000 : dtMicroSec));
  const sizeX = Math.max(6, targetX * 0.2);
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
    format: 'SEG-Y'
  };
}

export function parseDZTBuffer(buffer: ArrayBuffer, velocityMPerNs = 0.1): GPRVolume {
  const view = new DataView(buffer);
  if (buffer.byteLength < 1028) {
    throw new Error('ملف GSSI DZT غير مكتمل.');
  }

  const samplesPerTrace = view.getUint16(4, true) || 64;
  const bitsPerSample = view.getUint16(6, true) || 16;
  const headerSize = view.getUint16(2, true) || 1024;
  const bytesPerSample = Math.max(2, bitsPerSample / 8);
  const traceBytes = samplesPerTrace * bytesPerSample;
  const traceCount = Math.max(1, Math.floor((buffer.byteLength - headerSize) / traceBytes));

  const targetX = Math.min(80, traceCount);
  const targetZ = Math.min(96, samplesPerTrace);
  const rawXZ = new Float32Array(targetX * targetZ);

  let maxAbs = 1e-6;
  for (let gx = 0; gx < targetX; gx++) {
    const trIdx = Math.min(traceCount - 1, Math.round((gx / Math.max(1, targetX - 1)) * (traceCount - 1)));
    const off = headerSize + trIdx * traceBytes;
    for (let gz = 0; gz < targetZ; gz++) {
      const sz = Math.min(samplesPerTrace - 1, Math.round((gz / Math.max(1, targetZ - 1)) * (samplesPerTrace - 1)));
      const pos = off + sz * bytesPerSample;
      if (pos + bytesPerSample > buffer.byteLength) continue;
      const v = bitsPerSample === 32 ? view.getInt32(pos, true) : view.getInt16(pos, true);
      rawXZ[gz * targetX + gx] = v;
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    }
  }

  for (let i = 0; i < rawXZ.length; i++) rawXZ[i] /= maxAbs;
  const cleanRaw = backgroundRemoval(rawXZ, targetX, targetZ);
  const sizeX = Math.max(6, targetX * 0.2);
  const dtNs = 0.8;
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
    format: 'DZT'
  };
}

export function parseRD3Buffer(buffer: ArrayBuffer, samplesPerTrace = 64, velocityMPerNs = 0.1): GPRVolume {
  const view = new DataView(buffer);
  const safeSamps = Math.max(16, Math.min(1024, samplesPerTrace));
  const traceCount = Math.max(1, Math.floor(buffer.byteLength / (safeSamps * 2)));

  const targetX = Math.min(80, traceCount);
  const targetZ = Math.min(96, safeSamps);
  const rawXZ = new Float32Array(targetX * targetZ);

  let maxAbs = 1e-6;
  for (let gx = 0; gx < targetX; gx++) {
    const trIdx = Math.min(traceCount - 1, Math.round((gx / Math.max(1, targetX - 1)) * (traceCount - 1)));
    const off = trIdx * safeSamps * 2;
    for (let gz = 0; gz < targetZ; gz++) {
      const sz = Math.min(safeSamps - 1, Math.round((gz / Math.max(1, targetZ - 1)) * (safeSamps - 1)));
      const pos = off + sz * 2;
      if (pos + 2 > buffer.byteLength) continue;
      const v = view.getInt16(pos, true);
      rawXZ[gz * targetX + gx] = v;
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    }
  }

  for (let i = 0; i < rawXZ.length; i++) rawXZ[i] /= maxAbs;
  const cleanRaw = backgroundRemoval(rawXZ, targetX, targetZ);
  const sizeX = Math.max(6, targetX * 0.2);
  const dtNs = 0.9;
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
    format: 'RD3'
  };
}

export function buildGridFromGPRVolume(gpr: GPRVolume, nx = 24, ny = 24, nz = 16): VoxelGrid3D {
  const total = nx * ny * nz;
  const voidField = new Float32Array(total);
  const metalField = new Float32Array(total);
  const ferrousField = new Float32Array(total);
  const ipField = new Float32Array(total);
  const waterField = new Float32Array(total);
  const resistivityOhmM = new Float32Array(total);
  resistivityOhmM.fill(120);
  const fusedField = new Float32Array(total);

  let maxAbs = 1e-6;
  for (let i = 0; i < gpr.migratedSliceXZ.length; i++) {
    const a = Math.abs(gpr.migratedSliceXZ[i]);
    if (a > maxAbs) maxAbs = a;
  }

  for (let z = 0; z < nz; z++) {
    const gz = Math.min(gpr.samplesZ - 1, Math.round((z / (nz - 1)) * (gpr.samplesZ - 1)));
    for (let x = 0; x < nx; x++) {
      const gx = Math.min(gpr.tracesX - 1, Math.round((x / (nx - 1)) * (gpr.tracesX - 1)));
      const val = Math.abs(gpr.migratedSliceXZ[gz * gpr.tracesX + gx]) / maxAbs;
      for (let y = 0; y < ny; y++) {
        // Extrude smoothly across center of Y so 2D GPR B-scan is visible in 3D
        const dy = (y / (ny - 1) - 0.5) * 2;
        const yWeight = Math.exp(-dy * dy * 2.2);
        const idx = z * nx * ny + y * nx + x;
        const amp = Math.min(1, val * yWeight);
        voidField[idx] = amp;
        resistivityOhmM[idx] = 120 + amp * 1200;
        fusedField[idx] = amp;
      }
    }
  }

  const maxDepth = Math.max(2.5, 0.5 * gpr.samplesZ * gpr.dtNs * gpr.velocityMPerNs);
  return {
    nx, ny, nz,
    sizeX: gpr.sizeX,
    sizeY: gpr.sizeY,
    sizeZ: Number(Math.min(12, maxDepth).toFixed(2)),
    originGps: { lat: 33.53, lon: -7.58 },
    topography2D: new Float32Array(nx * ny),
    voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField
  };
}
