import { describe, expect, it } from 'vitest';
import {
  parseGssiDualFreqDZT,
  parseGssiDZX,
  parseImpulseRadarIPRB,
  parseImpulseRadarIPRH,
  parseMalaRAD,
  parseMalaRD7,
  parsePulseEkkoDT1,
  parsePulseEkkoHD
} from '../src/importers/top4GprParsers';
import {
  parseAgisSuperStingSTG,
  parseEmlidRtkNmea,
  parseFdemConductivityCSV,
  parseMinelabGPX,
  parseSeismicMasw
} from '../src/importers/worldDevicesParsers';
import {
  auditRfiNoiseFloor,
  calibrateOdometer,
  checkTraceIntegrity,
  computeSha256Seal,
  fuseImuTiltAndHeading,
  gridFreePathGnssPoints,
  verifySha256Seal
} from '../src/engine/fieldQuality';
import { exportToDXF, exportToKML, exportToSurferGRD } from '../src/exporters/gisCadExporter';
import { generateHtmlFieldReport } from '../src/exporters/reportExporter';
import { createScenario } from '../src/engine/simulation/syntheticScenarios';
import { classifyTargets } from '../src/engine/ai/targetClassifier';
import { WORLD_DEVICES_20 } from '../src/data/worldDevices20';
import { FEATURES_102 } from '../src/data/features102';
import {
  buildWhatsAppSatelliteUrl,
  computeHaversineDistanceAndBearing,
  triangulateBearings2D
} from '../src/engine/dsp/radarNavigation';

describe('V2.0 Top-4 GPR Importers, 20 Devices, Field Quality & Exporters', () => {
  it('contains exact 102 registered features and 20 world devices', () => {
    expect(FEATURES_102.length).toBe(102);
    expect(WORLD_DEVICES_20.length).toBe(20);
    expect(WORLD_DEVICES_20.filter((d) => d.isTop4Gpr).length).toBe(4);
  });

  it('parses pulseEKKO .HD + .DT1 True Bistatic files', () => {
    const hd = parsePulseEkkoHD('TITLE = Test\nNUMBER OF PTS = 32\nTOTAL TIME WINDOW = 40\nSTEP SIZE USED = 0.2\nNOMINAL FREQUENCY = 250\nSURVEY MODE = CMP\nSTACKS = 32');
    expect(hd.surveyMode).toBe('CMP');
    expect(hd.samplesPerTrace).toBe(32);

    const traces = 8, traceBytes = 128 + 32 * 2;
    const buf = new ArrayBuffer(traces * traceBytes);
    const dv = new DataView(buf);
    for (let t = 0; t < traces; t++) {
      dv.setFloat32(t * traceBytes + 8, 32, true);
      dv.setInt16(t * traceBytes + 128 + 20, 1200, true);
    }
    const gpr = parsePulseEkkoDT1(buf, hd, 0.1);
    expect(gpr.format).toBe('DT1');
    expect(gpr.migratedSliceXZ.length).toBe(gpr.tracesX * gpr.samplesZ);
  });

  it('parses GSSI SIR 4000 .DZX XML + dual-frequency 300/800 .DZT', () => {
    const dzx = parseGssiDZX('<DZX><ScansPerMeter>40</ScansPerMeter><Channels>2</Channels><Lat>33.5</Lat><Lon>-7.5</Lon><Mark scan="10">Pipe</Mark></DZX>');
    expect(dzx.channels).toBe(2);
    expect(dzx.markers.length).toBe(1);

    const totalTraces = 12, samps = 32;
    const buf = new ArrayBuffer(1024 + totalTraces * samps * 2);
    const dv = new DataView(buf);
    dv.setUint16(2, 1024, true);
    dv.setUint16(4, samps, true);
    dv.setUint16(6, 16, true);
    dv.setInt16(1024 + 16, 1800, true);
    const df = parseGssiDualFreqDZT(buf, 0.1);
    expect(df.lowFreqMhz).toBe(300);
    expect(df.highFreqMhz).toBe(800);
    expect(df.lowFreq.tracesX).toBeGreaterThan(0);
    expect(df.highFreq.tracesX).toBeGreaterThan(0);
  });

  it('parses MALÅ RTA .RAD + 32-bit .RD7', () => {
    const rad = parseMalaRAD('SAMPLES: 32\nFREQUENCY: 50\nTIMEWINDOW: 120\nDISTANCE INTERVAL: 0.25\nELEVATIONS: 100 100.5 101');
    expect(rad.elevationsM.length).toBe(3);

    const buf = new ArrayBuffer(6 * 32 * 4);
    new DataView(buf).setInt32(40, 45000, true);
    const gpr = parseMalaRD7(buf, rad, 0.1);
    expect(gpr.migratedSliceXZ.length).toBe(gpr.tracesX * gpr.samplesZ);
  });

  it('parses ImpulseRadar .IPRH + .IPRB binary traces', () => {
    const hdr = parseImpulseRadarIPRH('SAMPLES: 32\nCHANNELS: 2\nDATA TYPE: 16\nTIMEWINDOW: 60\nDISTANCE INTERVAL: 0.1');
    expect(hdr.samples).toBe(32);

    const buf = new ArrayBuffer(8 * 32 * 2);
    new DataView(buf).setInt16(24, -1400, true);
    const gpr = parseImpulseRadarIPRB(buf, hdr, 0.1);
    expect(gpr.migratedSliceXZ.length).toBe(gpr.tracesX * gpr.samplesZ);
  });

  it('parses Emlid RTK NMEA ($GNGGA + $GNGST) with RTK_FIX status and cm accuracy', () => {
    const nmea = '$GNGGA,123519,3331.9260,N,00735.0640,W,4,16,0.6,142.3,M,46.9,M,,*47\n$GNGST,123519,0.01,0.01,0.01,0.0,0.012,0.011,0.018*52';
    const res = parseEmlidRtkNmea(nmea);
    expect(res.latest?.fixQuality).toBe('RTK_FIX');
    expect(res.latest?.accuracyCm).toBeLessThanOrEqual(4);
  });

  it('parses AGI SuperSting .stg, FDEM mS/m CSV, Minelab GPX, and MASW seismic CSV', () => {
    const stg = '1,0,0,0,0.25,0,0.025,1420.5,18.2,2.0,0,0,8.0';
    expect(parseAgisSuperStingSTG(stg).length).toBe(1);

    const fdem = parseFdemConductivityCSV('X,Y,mS/m\n0,0,10\n5,0,40\n0,5,2\n5,5,15', 10, 10, 6);
    expect(fdem.voidField.length).toBe(600);

    const gpx = '<gpx><wpt lat="33.5" lon="-7.5"><name>Nugget1</name><ele>140</ele></wpt></gpx>';
    expect(parseMinelabGPX(gpx)[0].name).toBe('Nugget1');

    const masw = 'depth,vs\n1,280\n3,420\n6,780';
    expect(parseSeismicMasw(masw).length).toBe(3);
  });

  it('runs RFI audit, odometer calibration, IMU fusion, free-path GNSS gridding, and trace integrity check', () => {
    const rfi = auditRfiNoiseFloor([0.01, -0.02, 0.01, 0.02, -0.01, 0.01, 0.02, -0.01, 0.01, -0.01], 1000);
    expect(rfi.status).toBe('clean');

    const odo = calibrateOdometer(1000, 5);
    expect(odo.ticksPerMeter).toBe(200);
    expect(odo.mmPerTick).toBe(5);

    const imu = fuseImuTiltAndHeading(30, 0, -45, 4.0);
    expect(imu.trueVerticalDepthM).toBeLessThan(4.0);
    expect(imu.headingDeg).toBe(315);

    const grid = gridFreePathGnssPoints([
      { lat: 33.5300, lon: -7.5800, value: 10 },
      { lat: 33.5301, lon: -7.5800, value: 20 },
      { lat: 33.5300, lon: -7.5799, value: 30 },
      { lat: 33.5301, lon: -7.5799, value: 40 }
    ], 8, 8);
    expect(grid.grid2D.length).toBe(64);

    const integ = checkTraceIntegrity([0, 250, 500, 1250, 1500], 250);
    expect(integ.droppedCount).toBeGreaterThanOrEqual(2);
    expect(integ.integrityPct).toBeLessThan(100);
  });

  it('computes and verifies SHA-256 raw data integrity seal', async () => {
    const seal = await computeSha256Seal('wahidgold9-raw-survey');
    expect(seal.length).toBe(64);
    expect(await verifySha256Seal('wahidgold9-raw-survey', seal)).toBe(true);
    expect(await verifySha256Seal('tampered-survey', seal)).toBe(false);
  });

  it('exports valid DXF, KML, Surfer GRD, and HTML field reports', () => {
    const bundle = createScenario('royal_vault');
    const g = bundle.snapshots[0].grid;
    const targets = classifyTargets(g, 0.35);

    expect(exportToDXF(targets, g)).toContain('ENTITIES');
    expect(exportToKML(targets, g, 'Test')).toContain('<kml');
    expect(exportToSurferGRD(g, 2.5)).toContain('DSAA');

    const html = generateHtmlFieldReport({
      project: {
        id: 'p1', name: 'Test Report', createdAt: 1, updatedAt: 1,
        deviceProfile: 'fusion',
        dsp: {
          soilType: 'loam', soilVelocity: 0.1, enableDewow: true, enableDespike: true,
          enableMedian: true, enableDestripe: true, enableMigration: true,
          interpolationMethod: 'kriging', secGain: 1.3, isoThreshold: 0.35, ertIterations: 6,
          fusionWeights: { voidWeight: 1, metalWeight: 1, ipWeight: 1, waterWeight: 1 }
        },
        snapshots: bundle.snapshots, ertReadings: bundle.ertReadings, lorenzSamples: bundle.lorenzSamples
      },
      targets,
      dsp: {
        soilType: 'loam', soilVelocity: 0.1, enableDewow: true, enableDespike: true,
        enableMedian: true, enableDestripe: true, enableMigration: true,
        interpolationMethod: 'kriging', secGain: 1.3, isoThreshold: 0.35, ertIterations: 6,
        fusionWeights: { voidWeight: 1, metalWeight: 1, ipWeight: 1, waterWeight: 1 }
      },
      sha256Seal: 'abc123'
    });
    expect(html).toContain('abc123');
    expect(html).toContain('3D Iso-Volume Analysis');
  });

  it('computes Haversine GPS distance/bearing, 2-point azimuth triangulation, and WhatsApp satellite link', () => {
    const nav = computeHaversineDistanceAndBearing(33.5321, -7.5844, 33.5330, -7.5844);
    expect(nav.distanceM).toBeGreaterThan(95);
    expect(nav.distanceM).toBeLessThan(105);
    expect(nav.bearingDeg).toBeCloseTo(0, 1);

    const tri = triangulateBearings2D(
      { x: 0, y: 0, bearingDeg: 45 },
      { x: 10, y: 0, bearingDeg: 315 }
    );
    expect(tri).not.toBeNull();
    expect(tri!.x).toBeCloseTo(5, 1);
    expect(tri!.y).toBeCloseTo(5, 1);

    const parallel = triangulateBearings2D(
      { x: 0, y: 0, bearingDeg: 0 },
      { x: 10, y: 0, bearingDeg: 0 }
    );
    expect(parallel).toBeNull();

    const wa = buildWhatsAppSatelliteUrl({ siteName: 'Chamber A', lat: 33.5321, lon: -7.5844, depthM: 2.5 });
    expect(wa.whatsAppUrl.startsWith('https://wa.me/?text=')).toBe(true);
    expect(wa.satelliteMapUrl).toContain('t=k');
    expect(wa.satelliteMapUrl).toContain('33.532100,-7.584400');
  });
});
