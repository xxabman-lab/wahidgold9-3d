import { describe, expect, it } from 'vitest';
import {
  computeApparentResistivity,
  computeGeometricFactorK,
  estimateEffectiveDepth,
  invertERT2D,
  resistivityToVoidProbability,
  resistivityToWaterProbability
} from '../src/engine/dsp/ertInversion';
import { analyzeLorenzDecay, estimateCoilDetectionEnvelope, synthesizeLorenzChannels } from '../src/engine/dsp/metalDecay';

describe('ERT & Metal Decay Physics', () => {
  it('computes accurate Wenner, Schlumberger, and Dipole-Dipole geometric factors K', () => {
    expect(computeGeometricFactorK('wenner', 4)).toBeCloseTo(2 * Math.PI * 4, 4);
    expect(computeGeometricFactorK('schlumberger', 2, 3)).toBeCloseTo(Math.PI * 3 * 4 * 2, 4);
    expect(computeGeometricFactorK('dipole_dipole', 2, 2)).toBeCloseTo(Math.PI * 2 * 3 * 4 * 2, 4);
    expect(estimateEffectiveDepth('wenner', 10)).toBeCloseTo(5.19, 2);
  });

  it('computes apparent resistivity cleanly and guards zero current', () => {
    const K = computeGeometricFactorK('wenner', 2);
    expect(computeApparentResistivity(0.5, 25, K)).toBeCloseTo(K * 20, 2);
    expect(computeApparentResistivity(0.5, 0, K)).toBe(99999);
  });

  it('invertERT2D recovers embedded high-resistivity cavity & low-resistivity water zone', () => {
    const readings = [
      { x: 2, y: 5, a: 4, arrayType: 'wenner' as const, rhoApparent: 120, depthEst: 2.1, voltageV: 0.2, currentMa: 25, spMv: 0, ipChargeability: 2, contactOhm: 400, snrPct: 96, batteryV: 12.5, timestamp: 1 },
      { x: 6, y: 5, a: 4, arrayType: 'wenner' as const, rhoApparent: 1650, depthEst: 2.1, voltageV: 1.1, currentMa: 25, spMv: 0, ipChargeability: 14, contactOhm: 400, snrPct: 96, batteryV: 12.5, timestamp: 2 },
      { x: 10, y: 5, a: 4, arrayType: 'wenner' as const, rhoApparent: 32, depthEst: 2.1, voltageV: 0.05, currentMa: 25, spMv: 0, ipChargeability: 1, contactOhm: 300, snrPct: 97, batteryV: 12.5, timestamp: 3 }
    ];
    const inv = invertERT2D(readings, 24, 16, 12, 6, 6);
    const iz = Math.round((2.1 / 6) * 15);
    const cavityRho = inv.resistivityOhmM[iz * 24 + 12];
    const waterRho = inv.resistivityOhmM[iz * 24 + 20];
    expect(cavityRho).toBeGreaterThan(waterRho * 8);
    expect(resistivityToVoidProbability(cavityRho, 120)).toBeGreaterThan(0.5);
    expect(resistivityToWaterProbability(waterRho, 120)).toBeGreaterThan(0.2);
  });

  it('analyzeLorenzDecay separates ferrous fast decay from non-ferrous slow decay honestly', () => {
    const goldSim = synthesizeLorenzChannels('gold_cache', 0.95);
    const ironSim = synthesizeLorenzChannels('iron_trash', 0.95);

    const goldSig = analyzeLorenzDecay(goldSim.channels, goldSim.feRatio, 0.2, 2.2);
    const ironSig = analyzeLorenzDecay(ironSim.channels, ironSim.feRatio, 0.2, 0.6);

    expect(goldSig.tauSlowUs).toBeGreaterThan(ironSig.tauSlowUs * 2);
    expect(ironSig.ferrousIndex).toBeGreaterThan(60);
    expect(goldSig.ferrousIndex).toBeLessThan(35);

    // Honest normalized probabilities summing to 100 and never claiming fake 100% Gold
    const gSum = Object.values(goldSig.probabilities).reduce((a, b) => a + b, 0);
    expect(gSum).toBe(100);
    expect(goldSig.probabilities.gold).toBeLessThan(65);
    expect(ironSig.probabilities.iron).toBeGreaterThan(60);
  });

  it('estimateCoilDetectionEnvelope scales depth realistically with coil size', () => {
    const small = estimateCoilDetectionEnvelope('35cm_dd', 30, 'loam');
    const frame = estimateCoilDetectionEnvelope('1x1m', 30, 'loam');
    expect(frame.maxDepthM).toBeGreaterThan(small.maxDepthM);
  });
});
