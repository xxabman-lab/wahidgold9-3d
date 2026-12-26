import { describe, expect, it } from 'vitest';
import { destripeBidirectional, hampelDespike2D, medianFilter2D } from '../src/engine/dsp/filters';
import { interpolateOrdinaryKriging } from '../src/engine/dsp/interpolation';
import { kirchhoffMigration2D } from '../src/engine/dsp/gprMigration';

describe('DSP Engine', () => {
  it('hampelDespike2D suppresses isolated nail spike while keeping background intact', () => {
    const nx = 7, ny = 7;
    const data = new Float32Array(nx * ny).fill(0.15);
    data[3 * nx + 3] = 0.99; // sharp surface nail spike
    const clean = hampelDespike2D(data, nx, ny, 1, 2.5);
    expect(clean[3 * nx + 3]).toBeLessThan(0.25);
    expect(clean[0]).toBeCloseTo(0.15, 2);
  });

  it('destripeBidirectional eliminates alternating zig-zag line offsets', () => {
    const nx = 8, ny = 6;
    const data = new Float32Array(nx * ny);
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        data[y * nx + x] = y % 2 === 0 ? 0.5 : 0.2;
      }
    }
    const fixed = destripeBidirectional(data, nx, ny);
    for (let y = 0; y < ny; y++) {
      expect(fixed[y * nx + 2]).toBeCloseTo(0.35, 3);
    }
  });

  it('medianFilter2D removes impulse noise cleanly', () => {
    const nx = 5, ny = 5;
    const data = new Float32Array(nx * ny).fill(10);
    data[12] = 999;
    const out = medianFilter2D(data, nx, ny, 1);
    expect(out[12]).toBe(10);
  });

  it('interpolateOrdinaryKriging matches exact values at control points', () => {
    const pts = [
      { x: 0, y: 0, value: 10 },
      { x: 10, y: 0, value: 20 },
      { x: 0, y: 10, value: 30 },
      { x: 10, y: 10, value: 40 }
    ];
    const grid = interpolateOrdinaryKriging(pts, 11, 11, 10, 10);
    expect(grid[0]).toBeCloseTo(10, 3);
    expect(grid[10]).toBeCloseTo(20, 3);
    expect(grid[10 * 11]).toBeCloseTo(30, 3);
    expect(grid[10 * 11 + 10]).toBeCloseTo(40, 3);
    // Center should smoothly sit near average 25
    expect(grid[5 * 11 + 5]).toBeGreaterThan(22);
    expect(grid[5 * 11 + 5]).toBeLessThan(28);
  });

  it('kirchhoffMigration2D focuses synthetic diffraction hyperbola energy toward apex', () => {
    const tracesX = 32, samplesZ = 40, sizeX = 10, dtNs = 0.8, v = 0.1;
    const raw = new Float32Array(tracesX * samplesZ);
    const x0 = 5.0;
    const t0 = 16.0; // z0 index 20
    const dx = sizeX / (tracesX - 1);

    for (let x = 0; x < tracesX; x++) {
      const distX = x * dx - x0;
      const t = Math.sqrt(t0 * t0 + ((2 * distX) / v) ** 2);
      const iz = Math.round(t / dtNs);
      if (iz >= 0 && iz < samplesZ) {
        raw[iz * tracesX + x] = 1.0;
      }
    }

    const migrated = kirchhoffMigration2D(raw, tracesX, samplesZ, sizeX, dtNs, v, 14);
    const apexX = Math.round(x0 / dx);
    const apexZ = Math.round(t0 / dtNs);
    const apexAmp = Math.abs(migrated[apexZ * tracesX + apexX]);
    const flankAmp = Math.abs(migrated[apexZ * tracesX + 2]);
    expect(apexAmp).toBeGreaterThan(flankAmp * 2.5);
  });
});
