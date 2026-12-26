import { describe, expect, it } from 'vitest';
import {
  analyzeMercuryVarieties,
  analyzeRocksAndStones,
  inspectVoxelPoint
} from '../src/engine/dsp/geologyMercury';
import { createScenario } from '../src/engine/simulation/syntheticScenarios';
import { classifyTargets } from '../src/engine/ai/targetClassifier';

describe('Geology, Gemstone Hosts, Mercury Varieties & Live Probe', () => {
  it('scores Cinnabar (α-HgS) highest on hydrothermal high-IP rock and flags mythical Red Mercury as 0%', () => {
    const res = analyzeMercuryVarieties({
      resistivityOhmM: 360,
      ipMvv: 32,
      metalVal: 0.2,
      ferrousFrac: 0.15,
      voidVal: 0.05,
      waterVal: 0.05
    });

    expect(res[0].id).toBe('cinnabar');
    expect(res[0].verifiable).toBe(true);
    expect(res[0].matchPct).toBeGreaterThan(45);

    const myth = res.find((x) => x.id === 'mythical_red_mercury');
    expect(myth).toBeDefined();
    expect(myth!.verifiable).toBe(false);
    expect(myth!.matchPct).toBe(0);
  });

  it('scores Native Liquid Hg0 & Amalgam strongly on high non-ferrous metallic conductivity', () => {
    const res = analyzeMercuryVarieties({
      resistivityOhmM: 120,
      ipMvv: 26,
      metalVal: 0.92,
      ferrousFrac: 0.08,
      voidVal: 0,
      waterVal: 0
    });
    const native = res.find((x) => x.id === 'native_hg')!;
    const amalgam = res.find((x) => x.id === 'amalgam')!;
    expect(native.matchPct).toBeGreaterThan(55);
    expect(amalgam.matchPct).toBeGreaterThan(50);
  });

  it('classifies wet clay vs quartz vein vs iron meteorite accurately by physics', () => {
    const clay = analyzeRocksAndStones({
      resistivityOhmM: 22, ipMvv: 4, metalVal: 0, ferrousFrac: 0.1, voidVal: 0, waterVal: 0.85
    });
    expect(clay[0].id).toBe('clay_shale');

    const vein = analyzeRocksAndStones({
      resistivityOhmM: 1200, ipMvv: 24, metalVal: 0.45, ferrousFrac: 0.18, voidVal: 0, waterVal: 0
    });
    expect(vein[0].id).toBe('quartz_vein');

    const meteorite = analyzeRocksAndStones({
      resistivityOhmM: 60, ipMvv: 28, metalVal: 0.95, ferrousFrac: 0.9, voidVal: 0, waterVal: 0
    });
    expect(meteorite[0].id).toBe('iron_meteorite');
  });

  it('inspectVoxelPoint returns valid depth, metal, rock, and mercury readings inside royal_vault', () => {
    const bundle = createScenario('royal_vault');
    const grid = bundle.snapshots[0].grid;
    const targets = classifyTargets(grid, 0.35);

    const probe = inspectVoxelPoint(grid, targets, 4.6, 4.5, 2.95, '3d', 150, 180);
    expect(probe.active).toBe(true);
    expect(probe.depthM).toBeCloseTo(2.95, 1);
    expect(probe.metalPct).toBeGreaterThan(50);
    expect(probe.topRock.nameAr.length).toBeGreaterThan(4);
    expect(probe.topMercury.verifiable).toBe(true);
    expect(probe.allMercury.some((m) => m.id === 'mythical_red_mercury' && m.matchPct === 0)).toBe(true);
  });
});
