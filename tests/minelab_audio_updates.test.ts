import { describe, expect, it } from 'vitest';
import {
  analyzeAudioFrame,
  buildVoxelGridFromAudioGrid,
  calibrateThresholdBaseline,
  CLIPPING_WARNING_AR,
  computeRmsAndPeak,
  estimatePitchHz,
  exportMinelabAudioCsv,
  fuseMinelabAudioWithERT,
  MinelabAudioScanPoint
} from '../src/hardware/gpx4500AudioBridge';
import { getMinelabProfile, MINELAB_PRO_SERIES } from '../src/hardware/minelabSuite';
import {
  parseMinelabAudioCsv,
  parseMinelabFeCoCsv,
  parseMinelabXChange2GPX
} from '../src/importers/minelabParsers';
import {
  mergeDeviceRegistries,
  parseDevicePack,
  serializeDevicePack,
  validateRegistryManifest
} from '../src/hardware/deviceRegistry';
import { computeSha256Seal, verifySha256Seal } from '../src/engine/fieldQuality';
import { WORLD_DEVICES_20 } from '../src/data/worldDevices20';
import { VoxelGrid3D } from '../src/types/geophysics';

function makeSineFrame(freqHz: number, amp: number, sampleRate = 48000, len = 2048): Float32Array {
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * amp;
  }
  return out;
}

describe('Minelab GPX 4500 Live Audio Bridge, Full Minelab Suite & Updates Registry', () => {
  it('contains all 10 flagship Minelab devices with exact GPX 4500 recommended settings', () => {
    expect(MINELAB_PRO_SERIES.length).toBe(10);
    const gpx4500 = getMinelabProfile('gpx4500');
    expect(gpx4500.coils.map((c) => c.id)).toEqual(['11" DD', '15x12" Mono', '18" Mono', 'Custom']);

    const kv = Object.fromEntries(gpx4500.recommendedSettings.map((s) => [s.key, s.value]));
    expect(kv['Ground Balance']).toBe('Fixed');
    expect(kv['Audio Type']).toBe('Deep');
    expect(kv['Motion']).toBe('Slow');
    expect(kv['Volume Limit']).toBe('12');
    expect(kv['Iron Reject']).toBe('OFF');
  });

  it('calibrates Threshold hum baseline accurately (RMS dB + Pitch Hz)', () => {
    const sr = 48000;
    const frames = [
      makeSineFrame(320, 0.035, sr),
      makeSineFrame(321, 0.036, sr),
      makeSineFrame(319, 0.034, sr)
    ];
    const base = calibrateThresholdBaseline(frames, sr);
    expect(base.sampleCount).toBe(3);
    expect(base.baselineRmsDb).toBeCloseTo(-32.1, 0);
    expect(base.baselinePitchHz).toBeGreaterThan(310);
    expect(base.baselinePitchHz).toBeLessThan(330);
  });

  it('computes Delta dB, Delta Hz, tone direction, EMA anomaly index, and Peak Hold', () => {
    const sr = 48000;
    const base = calibrateThresholdBaseline([makeSineFrame(320, 0.035, sr)], sr);

    const risingTarget = makeSineFrame(460, 0.25, sr);
    const f1 = analyzeAudioFrame(risingTarget, sr, base, 0, 0.3, 0);
    expect(f1.deltaDb).toBeGreaterThan(14);
    expect(f1.deltaPitchHz).toBeGreaterThan(120);
    expect(f1.toneDirection).toBe('rising');
    expect(f1.rawAnomaly).toBeGreaterThan(70);
    expect(f1.emaAnomaly).toBeGreaterThan(20);
    expect(f1.peakHoldAnomaly).toBe(f1.rawAnomaly);

    const fallingTarget = makeSineFrame(190, 0.2, sr);
    const f2 = analyzeAudioFrame(fallingTarget, sr, base, f1.emaAnomaly, 0.3, f1.peakHoldAnomaly);
    expect(f2.toneDirection).toBe('falling');
    expect(f2.peakHoldAnomaly).toBeGreaterThanOrEqual(f1.peakHoldAnomaly);

    const quiet = makeSineFrame(320, 0.035, sr);
    const f3 = analyzeAudioFrame(quiet, sr, base, f2.emaAnomaly, 0.3, f2.peakHoldAnomaly);
    expect(f3.toneDirection).toBe('steady');
    expect(f3.rawAnomaly).toBeLessThan(5);
    expect(f3.peakHoldAnomaly).toBe(f2.peakHoldAnomaly);
  });

  it('detects audio clipping/overload when peak >= 0.98', () => {
    const clipped = makeSineFrame(440, 0.99, 48000);
    const stats = computeRmsAndPeak(clipped);
    expect(stats.isClipping).toBe(true);

    const base = calibrateThresholdBaseline([makeSineFrame(320, 0.035, 48000)], 48000);
    const frame = analyzeAudioFrame(clipped, 48000, base, 0);
    expect(frame.isClipping).toBe(true);
    expect(frame.clippingWarningAr).toBe(CLIPPING_WARNING_AR);
    expect(estimatePitchHz(new Float32Array(1024), 48000)).toBe(0);
  });

  it('builds 2D/3D audio anomaly grid with coil footprint scaling and neutral resistivity', () => {
    const pts: MinelabAudioScanPoint[] = [
      { col: 1, row: 1, x: 1.5, y: 1.5, lat: 33.53, lon: -7.58, deltaDb: 1, deltaHz: 3, anomalyScore: 4, peakHold: 4, toneDirection: 'steady', coilType: '11" DD', modelId: 'gpx4500', timestamp: 1 },
      { col: 2, row: 2, x: 2.5, y: 2.5, lat: 33.53, lon: -7.58, deltaDb: 15, deltaHz: 140, anomalyScore: 92, peakHold: 92, toneDirection: 'rising', coilType: '11" DD', modelId: 'gpx4500', timestamp: 2 },
      { col: 3, row: 3, x: 3.5, y: 3.5, lat: 33.53, lon: -7.58, deltaDb: 2, deltaHz: 5, anomalyScore: 8, peakHold: 8, toneDirection: 'steady', coilType: '11" DD', modelId: 'gpx4500', timestamp: 3 }
    ];
    const g11 = buildVoxelGridFromAudioGrid(pts, 6, 5, 1.0, '11" DD', 'gpx4500', 12, 12, 8);
    const g18 = buildVoxelGridFromAudioGrid(pts, 6, 5, 1.0, '18" Mono', 'gpx4500', 12, 12, 8);
    expect(g18.sizeZ).toBeGreaterThan(g11.sizeZ);
    // Audio data must never fabricate high-resistivity GPR/ERT voids
    expect(Math.max(...g11.voidField)).toBe(0);
    expect(Math.max(...g11.metalField)).toBeGreaterThan(0.5);
  });

  it('fuses Minelab GPX 4500 audio anomalies over an ERT void inside Joint Inversion', () => {
    const nx = 10, ny = 10, nz = 8, total = nx * ny * nz;
    const voidField = new Float32Array(total);
    // Put a clear ERT void around the center
    for (let z = 2; z <= 5; z++) {
      for (let y = 3; y <= 6; y++) {
        for (let x = 3; x <= 6; x++) {
          voidField[z * nx * ny + y * nx + x] = 0.85;
        }
      }
    }
    const ertGrid: VoxelGrid3D = {
      nx, ny, nz, sizeX: 10, sizeY: 10, sizeZ: 6,
      originGps: { lat: 33.53, lon: -7.58 },
      topography2D: new Float32Array(nx * ny),
      voidField,
      metalField: new Float32Array(total),
      ferrousField: new Float32Array(total),
      ipField: new Float32Array(total),
      waterField: new Float32Array(total),
      resistivityOhmM: new Float32Array(total).fill(120),
      fusedField: new Float32Array(voidField)
    };
    const pts: MinelabAudioScanPoint[] = [
      { col: 5, row: 5, x: 5.0, y: 5.0, lat: 33.53, lon: -7.58, deltaDb: 16, deltaHz: 150, anomalyScore: 95, peakHold: 95, toneDirection: 'rising', coilType: '15x12" Mono', modelId: 'gpx4500', timestamp: 1 }
    ];
    const res = fuseMinelabAudioWithERT(ertGrid, pts);
    expect(res.overlapCount).toBe(1);
    expect(res.jointSummary.confirmedMetalInVoidVoxels).toBeGreaterThan(0);
    expect(res.jointSummary.maxConfidencePct).toBeGreaterThan(80);
  });

  it('round-trips Minelab Audio CSV with SHA-256 integrity seal', async () => {
    const pts: MinelabAudioScanPoint[] = [
      { col: 0, row: 0, x: 0.5, y: 0.5, lat: 33.5321, lon: -7.5844, deltaDb: 12.4, deltaHz: 115.2, anomalyScore: 76.5, peakHold: 76.5, toneDirection: 'rising', coilType: '11" DD', modelId: 'gpx4500', timestamp: 1000 },
      { col: 1, row: 0, x: 1.5, y: 0.5, lat: 33.5321, lon: -7.5843, deltaDb: 8.1, deltaHz: -85.0, anomalyScore: 52.0, peakHold: 52.0, toneDirection: 'falling', coilType: '15x12" Mono', modelId: 'gpx5000', timestamp: 2000 }
    ];
    const body = exportMinelabAudioCsv(pts);
    const seal = await computeSha256Seal(body);
    const csvWithSeal = exportMinelabAudioCsv(pts, seal);
    expect(csvWithSeal).toContain('X,Y,Lat,Lon,Delta_dB,Delta_Hz,Anomaly_Score,Coil_Type');
    expect(csvWithSeal).toContain(seal);
    expect(await verifySha256Seal(body, seal)).toBe(true);

    const parsed = parseMinelabAudioCsv(csvWithSeal);
    expect(parsed.points.length).toBe(2);
    expect(parsed.points[0].coilType).toBe('11" DD');
    expect(parsed.points[1].toneDirection).toBe('falling');
  });

  it('parses rich Minelab XChange 2 GPX and Manticore/CTX 3030 FE/CO CSV', () => {
    const gpx = `<gpx><wpt lat="33.5321" lon="-7.5844"><ele>142</ele><name>GPZ1</name><cmt>fe=10 co=42 depth=60</cmt></wpt><wpt lat="33.5322" lon="-7.5843"><ele>142</ele><name>IRON1</name><cmt>fe=28 co=10 depth=20</cmt></wpt></gpx>`;
    const gpxRes = parseMinelabXChange2GPX(gpx);
    expect(gpxRes.waypoints.length).toBe(2);
    expect(gpxRes.waypoints[0].co).toBe(42);
    expect(gpxRes.waypoints[1].fe).toBe(28);
    expect(Math.max(...gpxRes.grid.metalField)).toBeGreaterThan(0.5);

    const feco = 'X,Y,FE,CO,TargetID,Signal\n1,1,12,78,78,90\n3,3,30,12,12,65';
    const fecoRes = parseMinelabFeCoCsv(feco);
    expect(fecoRes.points.length).toBe(2);
    expect(fecoRes.points[0].isFerrous).toBe(false);
    expect(fecoRes.points[1].isFerrous).toBe(true);
  });

  it('validates online registry manifest, merges devices, and round-trips .wg9dev.json packs', () => {
    const manifest = validateRegistryManifest({
      schemaVersion: 1,
      appVersion: '6.2.0',
      minelabSuiteVersion: '2.1.0',
      updatedAt: '2026-12-25',
      releaseNotesAr: 'تحديث تجريبي',
      devices: [
        { id: 'new_online_dev', name: 'Future Detector X', brand: 'Minelab', category: 'PI/VLF', connectionMode: 'BLE', freqOrRange: 'Multi-IQ++', coils: '12"', formats: 'CSV', honestNoteAr: 'تجريبي' }
      ],
      codePacks: []
    });
    expect(manifest.devices.length).toBe(1);

    const custom = [
      { id: 'user_dev_1', name: 'My Custom PI', brand: 'DIY', category: 'CUSTOM' as const, connectionMode: 'Serial', freqOrRange: 'PI', coils: '1x1m', formats: 'CSV', honestNoteAr: 'مخصّص' }
    ];
    const merged = mergeDeviceRegistries(WORLD_DEVICES_20, MINELAB_PRO_SERIES, manifest.devices, custom);
    // 20 built-in + 10 Minelab (minelab_gpz7000 cleanly deduplicated) + 1 online + 1 custom = 31
    expect(merged.length).toBe(31);
    expect(merged.find((d) => d.id === 'new_online_dev')?.source).toBe('online_update');
    expect(merged.find((d) => d.id === 'user_dev_1')?.source).toBe('custom');

    const pack = serializeDevicePack(custom);
    const decoded = parseDevicePack(pack);
    expect(decoded.length).toBe(1);
    expect(decoded[0].name).toBe('My Custom PI');
  });
});
