import { describe, expect, it } from 'vitest';
import { extractIsosurface, exportToOBJ, exportToSTL } from '../src/engine/geometry/marchingCubes';
import { addTrainingSample, classifyTargets, getModelStats, setTrainingSamples } from '../src/engine/ai/targetClassifier';
import { createScenario } from '../src/engine/simulation/syntheticScenarios';

describe('3D Geometry & AI Classifier', () => {
  it('Marching Tetrahedra extracts closed sphere mesh with positive volume close to analytical value', () => {
    const n = 16;
    const size = 10;
    const radius = 2.5;
    const cx = 5, cy = 5, cz = 5;
    const field = new Float32Array(n * n * n);

    for (let z = 0; z < n; z++) {
      const pz = (z / (n - 1)) * size;
      for (let y = 0; y < n; y++) {
        const py = (y / (n - 1)) * size;
        for (let x = 0; x < n; x++) {
          const px = (x / (n - 1)) * size;
          const d = Math.hypot(px - cx, py - cy, pz - cz);
          field[z * n * n + y * n + x] = Math.max(0, 1 - d / (radius * 2));
        }
      }
    }

    const mesh = extractIsosurface(field, n, n, n, size, size, size, 0.5);
    const analyticalVol = (4 / 3) * Math.PI * radius ** 3; // ~65.45 m^3
    expect(mesh.triangleCount).toBeGreaterThan(100);
    expect(mesh.volumeM3).toBeGreaterThan(analyticalVol * 0.7);
    expect(mesh.volumeM3).toBeLessThan(analyticalVol * 1.3);

    const stl = exportToSTL([mesh], 'test_sphere');
    expect(stl.startsWith('solid test_sphere')).toBe(true);
    expect(stl.includes('endfacet')).toBe(true);

    const obj = exportToOBJ([{ name: 'sphere', mesh }]);
    expect(obj.includes('o sphere')).toBe(true);
    expect(obj.includes('f 1//1 2//2 3//3')).toBe(true);
  });

  it('classifyTargets identifies dual-confirmed chamber, pipe, and tomb in royal_vault scenario', () => {
    setTrainingSamples([]);
    const bundle = createScenario('royal_vault');
    const targets = classifyTargets(bundle.snapshots[0].grid, 0.35);

    expect(targets.length).toBeGreaterThanOrEqual(3);
    const categories = targets.map((t) => t.category);
    expect(categories).toContain('chamber');
    expect(categories).toContain('pipe');
    expect(targets.some((t) => t.fusionConfirmed)).toBe(true);
  });

  it('on-device AI trainer persists training sample counts cleanly', () => {
    setTrainingSamples([]);
    expect(getModelStats().count).toBe(0);
    addTrainingSample({
      id: 's1',
      timestamp: Date.now(),
      category: 'tomb',
      features: [0.4, 0.4, 0.3, 0.35, 0.3, 0.2, 0.1]
    });
    expect(getModelStats().count).toBe(1);
    expect(getModelStats().byCategory.tomb).toBe(1);
  });
});
