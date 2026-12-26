import { DSPSettings, VoxelGrid3D } from '../../types/geophysics';
import { applySecAgcGain, destripeBidirectional, hampelDespike2D, medianFilter2D, medianFilter3D, removeDewowAndDrift } from './filters';

/**
 * Sensor Fusion & 4D Time-Lapse Engine.
 * - Runs configured DSP pipeline across 3D volumetric channels
 * - Computes weighted fusion volume & dual-confirmation mask (Void + Non-Ferrous Metal)
 * - Computes 4D temporal difference volume (Snapshot B - Snapshot A)
 */

export function applyDSPPipelineToGrid(source: VoxelGrid3D, dsp: DSPSettings): VoxelGrid3D {
  const { nx, ny, nz } = source;
  const sliceSize = nx * ny;
  const total = sliceSize * nz;

  const voidField = new Float32Array(source.voidField);
  const metalField = new Float32Array(source.metalField);
  const ferrousField = new Float32Array(source.ferrousField);
  const ipField = new Float32Array(source.ipField);
  const waterField = new Float32Array(source.waterField);
  const resistivityOhmM = new Float32Array(source.resistivityOhmM);

  // Per-depth-slice 2D filtering on void & metal channels
  for (let z = 0; z < nz; z++) {
    const off = z * sliceSize;
    let mSlice: Float32Array = metalField.slice(off, off + sliceSize);
    let vSlice: Float32Array = voidField.slice(off, off + sliceSize);

    if (dsp.enableDespike) {
      mSlice = hampelDespike2D(mSlice, nx, ny, 1, 2.8);
    }
    if (dsp.enableDestripe) {
      mSlice = destripeBidirectional(mSlice, nx, ny);
      vSlice = destripeBidirectional(vSlice, nx, ny);
    }
    if (dsp.enableDewow) {
      // Gentle zero-baseline leveling while preserving genuine anomalies
      mSlice = removeDewowAndDrift(mSlice, nx, ny, true);
    }
    if (dsp.enableMedian) {
      mSlice = medianFilter2D(mSlice, nx, ny, 1);
      vSlice = medianFilter2D(vSlice, nx, ny, 1);
    }

    for (let i = 0; i < sliceSize; i++) {
      metalField[off + i] = Math.min(1, Math.max(0, mSlice[i]));
      voidField[off + i] = Math.min(1, Math.max(0, vSlice[i]));
    }
  }

  // Optional 3D median polish when enabled
  const finalVoid = dsp.enableMedian ? medianFilter3D(voidField, nx, ny, nz) : voidField;
  const finalMetal = applySecAgcGain(metalField, nx, ny, nz, dsp.secGain, 0.35);
  const gainedVoid = applySecAgcGain(finalVoid, nx, ny, nz, Math.min(2.2, 0.55 + dsp.secGain * 0.45), 0.2);

  // Compute weighted fusion volume
  const { voidWeight, metalWeight, ipWeight, waterWeight } = dsp.fusionWeights;
  const wSum = Math.max(0.01, voidWeight + metalWeight + ipWeight + waterWeight);
  const fusedField = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const raw =
      (gainedVoid[i] * voidWeight +
        finalMetal[i] * metalWeight +
        ipField[i] * ipWeight +
        waterField[i] * waterWeight) /
      wSum;
    // Slight synergy boost when non-ferrous metal coincides with a cavity
    const synergy = gainedVoid[i] > 0.32 && finalMetal[i] > 0.32 && ferrousField[i] < 0.45 ? 0.18 : 0;
    fusedField[i] = Math.min(1, Math.max(0, raw + synergy));
  }

  return {
    ...source,
    topography2D: new Float32Array(source.topography2D),
    voidField: gainedVoid,
    metalField: finalMetal,
    ferrousField,
    ipField,
    waterField,
    resistivityOhmM,
    fusedField
  };
}

/**
 * Checks whether a target volume has dual sensor confirmation
 * (non-ferrous PI/metal signal spatially co-located inside/adjacent to an ERT/GPR void).
 */
export function computeDualConfirmationMask(
  voidField: Float32Array,
  metalField: Float32Array,
  ferrousField: Float32Array,
  threshold = 0.3
): Uint8Array {
  const mask = new Uint8Array(voidField.length);
  for (let i = 0; i < voidField.length; i++) {
    if (voidField[i] >= threshold && metalField[i] >= threshold && ferrousField[i] < 0.5) {
      mask[i] = 1;
    }
  }
  return mask;
}

/**
 * Computes a blended or differential 4D volume between two timestamped snapshots.
 * When `normalizeMoisture` is true, removes the global median/spread background shift
 * between T1 and T2 so seasonal rain does not masquerade as a false new target!
 */
export function compute4DSnapshotGrid(
  a: VoxelGrid3D,
  b: VoxelGrid3D,
  alpha: number,
  diffMode: boolean,
  normalizeMoisture = false
): VoxelGrid3D {
  const n = Math.min(a.fusedField.length, b.fusedField.length);
  const t = Math.min(1, Math.max(0, alpha));

  let voidShift = 0;
  let waterShift = 0;
  let resScale = 1;
  if (normalizeMoisture && diffMode && n > 0) {
    const sampleStep = Math.max(1, Math.floor(n / 400));
    const aVoid: number[] = [];
    const bVoid: number[] = [];
    const aWater: number[] = [];
    const bWater: number[] = [];
    const aRes: number[] = [];
    const bRes: number[] = [];
    for (let i = 0; i < n; i += sampleStep) {
      aVoid.push(a.voidField[i]); bVoid.push(b.voidField[i]);
      aWater.push(a.waterField[i]); bWater.push(b.waterField[i]);
      aRes.push(a.resistivityOhmM[i]); bRes.push(b.resistivityOhmM[i]);
    }
    const med = (arr: number[]) => {
      const s = arr.sort((x, y) => x - y);
      return s[s.length >> 1] ?? 0;
    };
    voidShift = med(bVoid) - med(aVoid);
    waterShift = med(bWater) - med(aWater);
    const ma = Math.max(1, med(aRes));
    const mb = Math.max(1, med(bRes));
    resScale = Math.min(4, Math.max(0.25, ma / mb));
  }

  const voidField = new Float32Array(n);
  const metalField = new Float32Array(n);
  const ferrousField = new Float32Array(n);
  const ipField = new Float32Array(n);
  const waterField = new Float32Array(n);
  const resistivityOhmM = new Float32Array(n);
  const fusedField = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    if (diffMode) {
      const bVoidAdj = Math.max(0, b.voidField[i] - voidShift);
      const bWaterAdj = Math.max(0, b.waterField[i] - waterShift);
      voidField[i] = Math.min(1, Math.abs(bVoidAdj - a.voidField[i]) * 2.2);
      metalField[i] = Math.min(1, Math.abs(b.metalField[i] - a.metalField[i]) * 2.2);
      ferrousField[i] = b.ferrousField[i];
      ipField[i] = Math.min(1, Math.abs(b.ipField[i] - a.ipField[i]) * 2.2);
      waterField[i] = Math.min(1, Math.abs(bWaterAdj - a.waterField[i]) * 2.6);
      resistivityOhmM[i] = Math.abs(b.resistivityOhmM[i] * resScale - a.resistivityOhmM[i]);
      fusedField[i] = Math.min(
        1,
        Math.max(voidField[i], metalField[i], waterField[i], ipField[i])
      );
    } else {
      voidField[i] = a.voidField[i] * (1 - t) + b.voidField[i] * t;
      metalField[i] = a.metalField[i] * (1 - t) + b.metalField[i] * t;
      ferrousField[i] = a.ferrousField[i] * (1 - t) + b.ferrousField[i] * t;
      ipField[i] = a.ipField[i] * (1 - t) + b.ipField[i] * t;
      waterField[i] = a.waterField[i] * (1 - t) + b.waterField[i] * t;
      resistivityOhmM[i] = a.resistivityOhmM[i] * (1 - t) + b.resistivityOhmM[i] * t;
      fusedField[i] = a.fusedField[i] * (1 - t) + b.fusedField[i] * t;
    }
  }

  return {
    ...a,
    voidField,
    metalField,
    ferrousField,
    ipField,
    waterField,
    resistivityOhmM,
    fusedField
  };
}
