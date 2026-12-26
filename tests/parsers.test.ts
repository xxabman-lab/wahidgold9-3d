import { describe, expect, it } from 'vitest';
import { parseLorenzZ2Text, buildGridFromLorenzSamples } from '../src/engine/parsers/lorenzZ2Parser';
import { parseOKMText, buildGridFromOKM } from '../src/engine/parsers/okmParser';
import { parseERTJsonOrCsv, buildGridFromERTReadings } from '../src/engine/parsers/ertJsonCsvParser';
import { parseDZTBuffer, parseSEGYBuffer } from '../src/engine/parsers/gprBinaryParser';
import { serializeProjectToJSON, reviveProjectFromJSON } from '../src/engine/parsers/universalImporter';
import {
  buildGridFromSurferDSAA,
  parseMagnetometerXYZ,
  parseNmeaSentence,
  parseRes2DInvDat,
  parseSensorsSoftwareDT1,
  parseSurferDSAA
} from '../src/engine/parsers/scientificFormats';
import { createScenario } from '../src/engine/simulation/syntheticScenarios';

describe('Universal File Parsers & Archives', () => {
  it('parses Lorenz Z2 6-channel CSV and generates 3D grid', () => {
    const csv = `X,Y,CH1,CH2,CH3,CH4,CH5,CH6,FE,GB,LAT,LON
0,0,0.1,0.08,0.06,0.04,0.02,0.01,0.1,0.2,33.5,-7.5
4,4,0.9,0.78,0.65,0.52,0.38,0.25,0.08,0.2,33.5,-7.5
8,8,0.2,0.15,0.1,0.06,0.03,0.02,0.85,0.2,33.5,-7.5`;
    const samples = parseLorenzZ2Text(csv);
    expect(samples.length).toBe(3);
    expect(samples[1].ch1).toBeCloseTo(0.9, 2);
    const grid = buildGridFromLorenzSamples(samples, 12, 12, 8);
    expect(grid.metalField.length).toBe(12 * 12 * 8);
  });

  it('parses OKM CSV matrix and builds 3D grid', () => {
    const csv = '100,100,100\n100,40,100\n100,160,100';
    const parsed = parseOKMText(csv);
    expect(parsed).not.toBeNull();
    expect(parsed!.minVal).toBe(40);
    expect(parsed!.maxVal).toBe(160);
    const grid = buildGridFromOKM(parsed!, 10, 10, 8);
    expect(grid.voidField.length).toBe(800);
  });

  it('parses ESP32 ERT JSON array and builds 3D resistivity fields', () => {
    const json = JSON.stringify([
      { x: 2, y: 4, a: 2, array: 'wenner', rho: 120, V: 0.25, I: 25, ip_mvv: 4 },
      { x: 5, y: 4, a: 4, array: 'wenner', rho: 1350, V: 0.9, I: 25, ip_mvv: 15 }
    ]);
    const readings = parseERTJsonOrCsv(json);
    expect(readings.length).toBe(2);
    const grid = buildGridFromERTReadings(readings, 12, 12, 8);
    expect(Math.max(...Array.from(grid.voidField))).toBeGreaterThan(0.2);
  });

  it('parses synthetic binary SEG-Y (IEEE float format 5) and GSSI DZT files', () => {
    // Build minimal valid SEG-Y buffer (3200 + 400 + 8 * (240 + 32*4))
    const traces = 8, samps = 32;
    const segyBuf = new ArrayBuffer(3600 + traces * (240 + samps * 4));
    const dv = new DataView(segyBuf);
    dv.setUint16(3216, 1000, false); // dt=1ms -> 1ns scaled
    dv.setUint16(3220, samps, false);
    dv.setUint16(3224, 5, false); // IEEE float
    for (let t = 0; t < traces; t++) {
      const off = 3600 + t * (240 + samps * 4) + 240;
      for (let s = 0; s < samps; s++) {
        dv.setFloat32(off + s * 4, Math.sin(s * 0.4 + t * 0.3), false);
      }
    }
    const gpr = parseSEGYBuffer(segyBuf, 0.1);
    expect(gpr.format).toBe('SEG-Y');
    expect(gpr.migratedSliceXZ.length).toBe(gpr.tracesX * gpr.samplesZ);

    // Build minimal valid DZT buffer (1024 header + 6 * 32 * 2)
    const dztBuf = new ArrayBuffer(1024 + 6 * 32 * 2);
    const ddv = new DataView(dztBuf);
    ddv.setUint16(2, 1024, true);
    ddv.setUint16(4, 32, true);
    ddv.setUint16(6, 16, true);
    ddv.setInt16(1024 + 20, 1200, true);
    const dzt = parseDZTBuffer(dztBuf, 0.1);
    expect(dzt.format).toBe('DZT');
  });

  it('round-trips .wg9 project serialization cleanly', () => {
    const bundle = createScenario('timelapse_4d');
    const serialized = serializeProjectToJSON({
      id: 'p1',
      name: '4D Test',
      createdAt: 1,
      updatedAt: 2,
      deviceProfile: 'fusion',
      dsp: {
        soilType: 'loam', soilVelocity: 0.1, enableDewow: true, enableDespike: true,
        enableMedian: true, enableDestripe: true, enableMigration: true,
        interpolationMethod: 'kriging', secGain: 1.3, isoThreshold: 0.35, ertIterations: 6,
        fusionWeights: { voidWeight: 1, metalWeight: 1, ipWeight: 1, waterWeight: 1 }
      },
      snapshots: bundle.snapshots,
      ertReadings: bundle.ertReadings,
      lorenzSamples: bundle.lorenzSamples,
      gprVolume: bundle.gprVolume
    });
    const revived = reviveProjectFromJSON(JSON.parse(serialized));
    expect(revived.snapshots.length).toBe(2);
    expect(revived.snapshots[0].grid.voidField).toBeInstanceOf(Float32Array);
    expect(revived.snapshots[0].grid.voidField.length).toBe(bundle.snapshots[0].grid.voidField.length);
  });

  it('parses NMEA-0183 $GPGGA sentences into decimal coordinates', () => {
    const fix = parseNmeaSentence('$GPGGA,123519,3331.9260,N,00735.0640,W,1,08,0.9,142.0,M,46.9,M,,*47');
    expect(fix).not.toBeNull();
    expect(fix!.lat).toBeCloseTo(33.5321, 3);
    expect(fix!.lon).toBeCloseTo(-7.5844, 3);
    expect(fix!.altM).toBeCloseTo(142.0, 1);
  });

  it('parses ABEM / IRIS Syscal Res2DInv (.dat) Wenner + IP file', () => {
    const dat = `Test ERT\n2.0\n1\n3\n0\n1\nChargeability\nmV/V\n0.5,1.0\n1.0 2.0 120.5 3.1\n4.0 4.0 1420.0 24.5\n7.0 4.0 42.0 2.0\n0 0 0`;
    const readings = parseRes2DInvDat(dat);
    expect(readings.length).toBe(3);
    expect(readings[1].rhoApparent).toBeCloseTo(1420, 1);
    expect(readings[1].ipChargeability).toBeCloseTo(24.5, 1);
  });

  it('parses Golden Software Surfer DSAA (.grd) into 3D VoxelGrid3D', () => {
    const grdText = `DSAA\n3 3\n0 10\n0 10\n20 900\n100 100 100\n100 900 100\n100 20 100`;
    const grd = parseSurferDSAA(grdText);
    expect(grd.nx).toBe(3);
    expect(grd.ny).toBe(3);
    expect(grd.zMax).toBe(900);
    const grid = buildGridFromSurferDSAA(grd, 10, 10, 8);
    expect(grid.metalField.length).toBe(800);
  });

  it('parses Sensors & Software PulseEKKO/Noggin binary (.dt1) GPR file', () => {
    const traces = 10, samps = 32;
    const traceBytes = 128 + samps * 2;
    const buf = new ArrayBuffer(traces * traceBytes);
    const dv = new DataView(buf);
    for (let t = 0; t < traces; t++) {
      const off = t * traceBytes;
      dv.setFloat32(off + 0, t + 1, true);
      dv.setFloat32(off + 4, t * 0.5, true);
      dv.setFloat32(off + 8, samps, true);
      dv.setFloat32(off + 20, 40, true);
      for (let s = 0; s < samps; s++) {
        dv.setInt16(off + 128 + s * 2, Math.round(Math.sin(s * 0.5) * 1500), true);
      }
    }
    const gpr = parseSensorsSoftwareDT1(buf, 0.1);
    expect(gpr.format).toBe('DT1');
    expect(gpr.migratedSliceXZ.length).toBe(gpr.tracesX * gpr.samplesZ);
  });

  it('parses Bartington / Geometrics Magnetometer XYZ with embedded NMEA GPS', () => {
    const xyz = `$GPGGA,123519,3331.9260,N,00735.0640,W,1,08,0.9,142.0,M,46.9,M,,*47\n0 0 12\n5 0 15\n0 5 -40\n5 5 80`;
    const grid = parseMagnetometerXYZ(xyz, 10, 10, 8);
    expect(grid.originGps.lat).toBeCloseTo(33.5321, 3);
    expect(grid.metalField.length).toBe(800);
  });
});
