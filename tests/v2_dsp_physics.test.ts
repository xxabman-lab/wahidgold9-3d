import { describe, expect, it } from 'vitest';
import { autoFitHyperbolaVelocity, computeCMPWARRSemblance } from '../src/engine/velocityAnalysis';
import {
  adaptiveBackgroundAirWaveRemoval,
  analyzePolarityPhase,
  applyStaticTerrainCorrection,
  autoTimeZeroSnap,
  computeSTFTSpectrogram,
  estimateAttenuationAndSkinDepth,
  fkDipFilter2D,
  predictiveDeconvolution
} from '../src/engine/gprAdvancedDsp';
import { runJointInversion3D } from '../src/engine/jointInversion';
import { computeContactResistanceMap } from '../src/engine/dsp/ertInversion';
import { analyzeIsoVolumes } from '../src/engine/isoVolumeAnalyzer';
import { runFDTD2DSimulation } from '../src/engine/fdtdSimulator';
import { compute4DSnapshotGrid } from '../src/engine/dsp/sensorFusion';
import { buildDemoStepCells, buildVoxelGridFromStepCells, classifyStepCell } from '../src/engine/dsp/stepGridBuilder';
import { createScenario } from '../src/engine/simulation/syntheticScenarios';
import { classifyTargets } from '../src/engine/ai/targetClassifier';

describe('V2.0 Advanced DSP, Physics & Joint Inversion', () => {
  it('autoFitHyperbolaVelocity recovers realistic velocity and permittivity from synthetic hyperbola', () => {
    const tracesX = 28, samplesZ = 64, sizeX = 10, dtNs = 0.8, trueV = 0.1;
    const bScan = new Float32Array(tracesX * samplesZ);
    const dx = sizeX / (tracesX - 1);
    for (let x = 0; x < tracesX; x++) {
      const dist = x * dx - 5.0;
      const t = Math.sqrt(16 * 16 + ((2 * dist) / trueV) ** 2);
      const iz = Math.round(t / dtNs);
      if (iz < samplesZ) bScan[iz * tracesX + x] = 0.9;
    }
    const fit = autoFitHyperbolaVelocity(bScan, tracesX, samplesZ, sizeX, dtNs);
    expect(fit.velocityMPerNs).toBeGreaterThanOrEqual(0.075);
    expect(fit.velocityMPerNs).toBeLessThanOrEqual(0.13);
    expect(fit.permittivityEr).toBeGreaterThan(4);
    expect(fit.curvePoints.length).toBeGreaterThanOrEqual(7);
  });

  it('computeCMPWARRSemblance finds velocity coherence peak in CMP gather', () => {
    const offsets = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
    const sz = 40;
    const tr = new Float32Array(offsets.length * sz);
    offsets.forEach((off, i) => {
      const t = Math.sqrt(18 * 18 + (off / 0.1) ** 2);
      const iz = Math.round(t);
      if (iz < sz) tr[i * sz + iz] = 1.0;
    });
    const res = computeCMPWARRSemblance(tr, offsets, sz, 1.0, 0.06, 0.16, 21);
    expect(res.semblance.length).toBe(sz * 21);
    expect(res.picks.length).toBeGreaterThan(0);
  });

  it('applyStaticTerrainCorrection shifts traces according to DEM elevation', () => {
    const tracesX = 8, samplesZ = 32;
    const bScan = new Float32Array(tracesX * samplesZ);
    for (let x = 0; x < tracesX; x++) bScan[10 * tracesX + x] = 1.0;
    const elevs = [10, 10, 10, 10, 9.5, 9.5, 9.5, 9.5];
    const corrected = applyStaticTerrainCorrection(bScan, tracesX, samplesZ, elevs, 1.0, 0.1);
    // Trace 4 is 0.5m lower -> shifted down by 10 samples
    expect(corrected[10 * tracesX + 0]).toBeCloseTo(1.0, 2);
    expect(corrected[20 * tracesX + 4]).toBeCloseTo(1.0, 2);
  });

  it('autoTimeZeroSnap aligns shifted first-break arrivals across traces', () => {
    const tracesX = 5, samplesZ = 24;
    const bScan = new Float32Array(tracesX * samplesZ);
    const breaks = [4, 6, 4, 2, 4];
    breaks.forEach((b, x) => { bScan[b * tracesX + x] = 1.0; });
    const res = autoTimeZeroSnap(bScan, tracesX, samplesZ, 0.5);
    expect(res.medianShiftSamples).toBe(4);
    expect(res.aligned[4 * tracesX + 1]).toBeCloseTo(1.0, 2);
    expect(res.aligned[4 * tracesX + 3]).toBeCloseTo(1.0, 2);
  });

  it('analyzePolarityPhase differentiates negative air void vs positive metal/water', () => {
    const nx = 5, nz = 20;
    const voidScan = new Float32Array(nx * nz);
    voidScan[10 * nx + 2] = -0.95;
    expect(analyzePolarityPhase(voidScan, nx, nz, 2, 10).polarity).toBe('negative_air');

    const metalScan = new Float32Array(nx * nz);
    metalScan[10 * nx + 2] = 0.95;
    expect(analyzePolarityPhase(metalScan, nx, nz, 2, 10).polarity).toBe('positive_metal_water');
  });

  it('predictiveDeconvolution reduces synthetic ringing energy', () => {
    const nx = 4, nz = 48;
    const bScan = new Float32Array(nx * nz);
    for (let x = 0; x < nx; x++) {
      bScan[8 * nx + x] = 1.0;
      bScan[12 * nx + x] = 0.65;
      bScan[16 * nx + x] = 0.42;
      bScan[20 * nx + x] = 0.27;
    }
    const clean = predictiveDeconvolution(bScan, nx, nz, 4, 6);
    expect(Math.abs(clean[12 * nx])).toBeLessThan(Math.abs(bScan[12 * nx]));
  });

  it('fkDipFilter2D preserves flat horizontal layer while running 2D FFT cleanly without NaNs', () => {
    const nx = 16, nz = 16;
    const bScan = new Float32Array(nx * nz);
    for (let x = 0; x < nx; x++) bScan[8 * nx + x] = 1.0;
    const out = fkDipFilter2D(bScan, nx, nz, 0.25, 0.8, 12);
    expect(out.every((v) => Number.isFinite(v))).toBe(true);
    expect(Math.abs(out[8 * nx + 8])).toBeGreaterThan(0.5);
  });

  it('adaptiveBackgroundAirWaveRemoval attenuates shallow horizontal air-wave banding', () => {
    const nx = 16, nz = 24;
    const bScan = new Float32Array(nx * nz);
    for (let x = 0; x < nx; x++) { bScan[2 * nx + x] = 1.0; bScan[12 * nx + x] = 0.0; }
    bScan[12 * nx + 8] = 0.9; // localized target
    const clean = adaptiveBackgroundAirWaveRemoval(bScan, nx, nz, 6);
    expect(Math.abs(clean[2 * nx + 8])).toBeLessThan(0.2);
    expect(Math.abs(clean[12 * nx + 8])).toBeGreaterThan(0.7);
  });

  it('estimateAttenuationAndSkinDepth computes positive attenuation and skin depth', () => {
    const nx = 8, nz = 32;
    const bScan = new Float32Array(nx * nz);
    for (let z = 0; z < nz; z++) {
      const a = Math.exp(-z * 0.14);
      for (let x = 0; x < nx; x++) bScan[z * nx + x] = a;
    }
    const rpt = estimateAttenuationAndSkinDepth(bScan, nx, nz, 1.0, 0.1, 400);
    expect(rpt.alphaDbPerM).toBeGreaterThan(0.5);
    expect(rpt.skinDepthM).toBeGreaterThan(0.2);
    expect(rpt.effectivePenetrationM).toBeGreaterThan(0.5);
  });

  it('computeSTFTSpectrogram outputs normalized [0,1] power matrix', () => {
    const tr = new Float32Array(64);
    for (let i = 0; i < 64; i++) tr[i] = Math.sin(i * 0.6);
    const stft = computeSTFTSpectrogram(tr, 0.8, 16, 4);
    expect(stft.frames).toBeGreaterThan(5);
    expect(stft.freqBins).toBe(8);
    expect(Math.max(...Array.from(stft.power))).toBeCloseTo(1.0, 3);
  });

  it('runJointInversion3D detects dual-confirmed metal-in-void voxels in royal_vault', () => {
    const bundle = createScenario('royal_vault');
    const joint = runJointInversion3D(bundle.snapshots[0].grid, 'negative_air');
    expect(joint.confirmedMetalInVoidVoxels).toBeGreaterThan(0);
    expect(joint.maxConfidencePct).toBeGreaterThan(75);
  });

  it('computeContactResistanceMap color-codes green/yellow/red electrodes accurately', () => {
    const readings = [
      { x: 1, y: 0, a: 2, arrayType: 'wenner' as const, rhoApparent: 120, depthEst: 1, voltageV: 0.2, currentMa: 25, spMv: 0, ipChargeability: 2, contactOhm: 450, snrPct: 97, batteryV: 12.6, timestamp: 1 },
      { x: 3, y: 0, a: 2, arrayType: 'wenner' as const, rhoApparent: 120, depthEst: 1, voltageV: 0.2, currentMa: 25, spMv: 0, ipChargeability: 2, contactOhm: 3200, snrPct: 90, batteryV: 12.6, timestamp: 2 },
      { x: 5, y: 0, a: 2, arrayType: 'wenner' as const, rhoApparent: 120, depthEst: 1, voltageV: 0.2, currentMa: 25, spMv: 0, ipChargeability: 2, contactOhm: 6800, snrPct: 72, batteryV: 12.6, timestamp: 3 }
    ];
    const map = computeContactResistanceMap(readings);
    expect(map.electrodes[0].status).toBe('good');
    expect(map.electrodes[1].status).toBe('moderate');
    expect(map.electrodes[2].status).toBe('poor');
    expect(map.poorElectrodes.length).toBe(1);
  });

  it('analyzeIsoVolumes reports top and bottom depths cleanly', () => {
    const bundle = createScenario('royal_vault');
    const g = bundle.snapshots[0].grid;
    const targets = classifyTargets(g, 0.35);
    const items = analyzeIsoVolumes(g, targets);
    expect(items.length).toBeGreaterThan(0);
    expect(items[0].bottomDepthM).toBeGreaterThanOrEqual(items[0].topDepthM);
  });

  it('runFDTD2DSimulation executes Yee-grid Maxwell update stably without NaNs', () => {
    const sim = runFDTD2DSimulation({
      soilEpsilonR: 9, soilSigmaMsM: 4, targetKind: 'void',
      targetDepthM: 2.0, targetRadiusM: 0.5, sizeX: 10, maxDepthM: 5, txPositionsCount: 12
    });
    expect(sim.bScan.length).toBe(sim.samplesZ * sim.tracesX);
    expect(sim.bScan.every((v) => Number.isFinite(v))).toBe(true);
    expect(Math.max(...Array.from(sim.bScan).map(Math.abs))).toBeCloseTo(1.0, 3);
  });

  it('moisture-normalized 4D diff cancels uniform background wetness shift', () => {
    const bundle = createScenario('timelapse_4d');
    const a = bundle.snapshots[0].grid;
    const shiftedB = {
      ...a,
      voidField: new Float32Array(a.voidField.map((v) => v + 0.25)),
      waterField: new Float32Array(a.waterField.map((v) => v + 0.2))
    };
    const rawDiff = compute4DSnapshotGrid(a, shiftedB, 1, true, false);
    const normDiff = compute4DSnapshotGrid(a, shiftedB, 1, true, true);
    const avg = (arr: Float32Array) => arr.reduce((s, v) => s + v, 0) / arr.length;
    expect(avg(normDiff.waterField)).toBeLessThan(avg(rawDiff.waterField));
  });

  it('classifies step-scan cells and converts walked grid squares into 3D voxel fields', () => {
    expect(classifyStepCell(120, 0.05, 0.1)).toBe('soil');
    expect(classifyStepCell(1200, 0.05, 0.1)).toBe('void');
    expect(classifyStepCell(35, 0.05, 0.1)).toBe('water');
    expect(classifyStepCell(150, 0.85, 0.08)).toBe('metal_nonferrous');
    expect(classifyStepCell(150, 0.85, 0.88)).toBe('metal_ferrous');

    const cells = buildDemoStepCells(6, 5, 1.0, 4);
    expect(cells.length).toBe(30);
    const grid = buildVoxelGridFromStepCells(cells, 6, 5, 1.0, 5.0, 16, 16, 10);
    expect(Math.max(...Array.from(grid.voidField))).toBeGreaterThan(0.5);
    expect(Math.max(...Array.from(grid.metalField))).toBeGreaterThan(0.5);
  });
});
