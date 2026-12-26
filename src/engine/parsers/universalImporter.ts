import {
  ERTReading,
  GPRVolume,
  LorenzChannelSample,
  SurveyProject,
  VoxelGrid3D
} from '../../types/geophysics';
import { buildGridFromERTReadings, parseERTJsonOrCsv } from './ertJsonCsvParser';
import { buildGridFromGPRVolume, parseDZTBuffer, parseRD3Buffer, parseSEGYBuffer } from './gprBinaryParser';
import { buildGridFromLorenzSamples, parseLorenzZ2Text } from './lorenzZ2Parser';
import { buildGridFromOKM, parseOKMText } from './okmParser';
import {
  buildGridFromSurferDSAA,
  parseMagnetometerXYZ,
  parseRes2DInvDat,
  parseSensorsSoftwareDT1,
  parseSurferDSAA
} from './scientificFormats';
import {
  DualFrequencyGPRResult,
  parseGssiDZX,
  parseGssiDualFreqDZT,
  parseImpulseRadarIPRB,
  parseImpulseRadarIPRH,
  parseMalaRAD,
  parseMalaRD7,
  parsePulseEkkoDT1,
  parsePulseEkkoHD
} from '../../importers/top4GprParsers';
import {
  parseAgisSuperStingSTG,
  parseEmlidRtkNmea,
  parseFdemConductivityCSV,
  parseIdsOperaDT,
  parseIrisSyscalPro,
  parseZondPRZ,
  RtkGnssFix
} from '../../importers/worldDevicesParsers';
import {
  parseMinelabAudioCsv,
  parseMinelabFeCoCsv,
  parseMinelabXChange2GPX
} from '../../importers/minelabParsers';
import { computeSha256Seal } from '../fieldQuality';

export interface ImportedSurveyData {
  formatLabel: string;
  grid: VoxelGrid3D;
  ertReadings?: ERTReading[];
  lorenzSamples?: LorenzChannelSample[];
  gprVolume?: GPRVolume;
  dualFreqGpr?: DualFrequencyGPRResult;
  rtkFix?: RtkGnssFix | null;
  sha256Seal?: string;
  project?: SurveyProject;
}

export async function importSurveyFile(
  file: File,
  soilVelocity = 0.1
): Promise<ImportedSurveyData> {
  const name = file.name.toLowerCase();

  // Binary GPR formats
  if (name.endsWith('.sgy') || name.endsWith('.segy')) {
    const buf = await file.arrayBuffer();
    const gpr = parseSEGYBuffer(buf, soilVelocity);
    return { formatLabel: 'SEG-Y GPR', grid: buildGridFromGPRVolume(gpr), gprVolume: gpr };
  }
  if (name.endsWith('.dzt')) {
    const buf = await file.arrayBuffer();
    const seal = await computeSha256Seal(buf);
    const gpr = parseDZTBuffer(buf, soilVelocity);
    const dualFreqGpr = parseGssiDualFreqDZT(buf, soilVelocity);
    return { formatLabel: 'GSSI SIR 4000 (.DZT DF)', grid: buildGridFromGPRVolume(gpr), gprVolume: gpr, dualFreqGpr, sha256Seal: seal };
  }
  if (name.endsWith('.rd7')) {
    const buf = await file.arrayBuffer();
    const seal = await computeSha256Seal(buf);
    const gpr = parseMalaRD7(buf, undefined, soilVelocity);
    return { formatLabel: 'MALÅ ProEx/GX RTA (.RD7 32-bit)', grid: buildGridFromGPRVolume(gpr), gprVolume: gpr, sha256Seal: seal };
  }
  if (name.endsWith('.rd3')) {
    const buf = await file.arrayBuffer();
    const seal = await computeSha256Seal(buf);
    const gpr = parseRD3Buffer(buf, 64, soilVelocity);
    return { formatLabel: 'MALÅ RD3 GPR', grid: buildGridFromGPRVolume(gpr), gprVolume: gpr, sha256Seal: seal };
  }
  if (name.endsWith('.dt1')) {
    const buf = await file.arrayBuffer();
    const seal = await computeSha256Seal(buf);
    const gpr = parsePulseEkkoDT1(buf, undefined, soilVelocity);
    return { formatLabel: 'pulseEKKO / Noggin (.DT1 Bistatic)', grid: buildGridFromGPRVolume(gpr), gprVolume: gpr, sha256Seal: seal };
  }
  if (name.endsWith('.iprb')) {
    const buf = await file.arrayBuffer();
    const seal = await computeSha256Seal(buf);
    const gpr = parseImpulseRadarIPRB(buf, undefined, soilVelocity);
    return { formatLabel: 'ImpulseRadar RTS (.iprb)', grid: buildGridFromGPRVolume(gpr), gprVolume: gpr, sha256Seal: seal };
  }
  if (name.endsWith('.dt')) {
    const buf = await file.arrayBuffer();
    const seal = await computeSha256Seal(buf);
    const gpr = parseIdsOperaDT(buf, 64, soilVelocity);
    return { formatLabel: 'IDS Opera Duo (.dt)', grid: buildGridFromGPRVolume(gpr), gprVolume: gpr, sha256Seal: seal };
  }
  if (name.endsWith('.prz')) {
    const buf = await file.arrayBuffer();
    const seal = await computeSha256Seal(buf);
    const gpr = parseZondPRZ(buf, 64, soilVelocity);
    return { formatLabel: 'Zond-12e / Python-3 (.prz)', grid: buildGridFromGPRVolume(gpr), gprVolume: gpr, sha256Seal: seal };
  }

  const text = await file.text();
  const textSeal = await computeSha256Seal(text);

  // Companion header previews (.hd / .dzx / .rad / .iprh)
  if (name.endsWith('.hd')) {
    const meta = parsePulseEkkoHD(text);
    const dummy = buildGridFromGPRVolume({ tracesX: 20, tracesY: 1, samplesZ: meta.samplesPerTrace, sizeX: 10, sizeY: 10, dtNs: meta.timeWindowNs / meta.samplesPerTrace, velocityMPerNs: soilVelocity, rawSliceXZ: new Float32Array(20 * meta.samplesPerTrace), migratedSliceXZ: new Float32Array(20 * meta.samplesPerTrace), format: 'DT1' });
    return { formatLabel: `pulseEKKO Header (${meta.antennaFreqMhz}MHz ${meta.surveyMode})`, grid: dummy, sha256Seal: textSeal };
  }
  if (name.endsWith('.dzx')) {
    const meta = parseGssiDZX(text);
    const dummy = buildGridFromOKM({ srcW: 4, srcH: 4, matrix: new Float32Array(16).fill(100), minVal: 90, maxVal: 110 });
    if (meta.gpsOrigin) dummy.originGps = meta.gpsOrigin;
    return { formatLabel: `GSSI DZX (${meta.channels}ch, ${meta.markers.length} marks)`, grid: dummy, sha256Seal: textSeal };
  }
  if (name.endsWith('.rad') || name.endsWith('.iprh')) {
    if (name.endsWith('.rad')) parseMalaRAD(text);
    else parseImpulseRadarIPRH(text);
    const dummy = buildGridFromOKM({ srcW: 4, srcH: 4, matrix: new Float32Array(16).fill(100), minVal: 90, maxVal: 110 });
    return { formatLabel: name.endsWith('.rad') ? 'MALÅ RAD Header' : 'ImpulseRadar IPRH Header', grid: dummy, sha256Seal: textSeal };
  }

  // AGI SuperSting R8 (.stg)
  if (name.endsWith('.stg')) {
    const ert = parseAgisSuperStingSTG(text);
    if (ert.length > 0) return { formatLabel: 'AGI SuperSting R8 (.stg)', grid: buildGridFromERTReadings(ert), ertReadings: ert, sha256Seal: textSeal };
  }

  // IRIS Syscal Pro (.pro)
  if (name.endsWith('.pro')) {
    const ert = parseIrisSyscalPro(text);
    if (ert.length > 0) return { formatLabel: 'IRIS Syscal Pro (.pro)', grid: buildGridFromERTReadings(ert), ertReadings: ert, sha256Seal: textSeal };
  }

  // Emlid Reach RS2+ / RS3 NMEA RTK-GNSS
  if (name.endsWith('.nmea') && /\$G[NP]GGA/i.test(text)) {
    const { latest } = parseEmlidRtkNmea(text);
    const dummy = buildGridFromOKM({ srcW: 4, srcH: 4, matrix: new Float32Array(16).fill(100), minVal: 90, maxVal: 110 });
    if (latest) dummy.originGps = { lat: latest.lat, lon: latest.lon, altM: latest.altM, accuracyM: latest.accuracyCm / 100 };
    return { formatLabel: `Emlid RTK (${latest?.fixQuality ?? 'NMEA'})`, grid: dummy, rtkFix: latest, sha256Seal: textSeal };
  }

  // Minelab GPZ 7000 / CTX 3030 / GPX 6000 (XChange 2 .gpx waypoints + tracks)
  if (name.endsWith('.gpx')) {
    const res = parseMinelabXChange2GPX(text);
    return {
      formatLabel: `Minelab XChange 2 GPX (${res.waypoints.length} نقاط)`,
      grid: res.grid,
      sha256Seal: textSeal
    };
  }

  // Minelab GPX 4500 / Pro Series Live Audio Bridge CSV
  if (text.toLowerCase().includes('delta_db') && text.toLowerCase().includes('anomaly_score')) {
    const res = parseMinelabAudioCsv(text);
    return {
      formatLabel: `Minelab Audio Bridge (${res.points.length} قراءة)`,
      grid: res.grid,
      sha256Seal: textSeal
    };
  }

  // Minelab MANTICORE / CTX 3030 / EQUINOX 2D FE/CO CSV
  if (/\bfe\b/i.test(text.split(/\r?\n/)[0] ?? '') && /\bco\b/i.test(text.split(/\r?\n/)[0] ?? '')) {
    const res = parseMinelabFeCoCsv(text);
    return {
      formatLabel: `Minelab FE/CO 2D Map (${res.points.length} نقطة)`,
      grid: res.grid,
      sha256Seal: textSeal
    };
  }

  // GF CMD-Explorer / Geonics EM31 FDEM Conductivity
  if (name.includes('fdem') || name.includes('em31') || text.toLowerCase().includes('ms/m')) {
    return { formatLabel: 'FDEM Conductivity (mS/m)', grid: parseFdemConductivityCSV(text), sha256Seal: textSeal };
  }

  // Golden Software Surfer ASCII Grid (.grd DSAA — Lorenz Z2 / Geometrics / Bartington / Sensys)
  if (name.endsWith('.grd') || text.trimStart().toUpperCase().startsWith('DSAA')) {
    const grd = parseSurferDSAA(text);
    return { formatLabel: 'Surfer DSAA Grid (.grd)', grid: buildGridFromSurferDSAA(grd), sha256Seal: textSeal };
  }

  // ABEM Terrameter / IRIS Syscal / AGI SuperSting Res2DInv (.dat)
  if (name.endsWith('.dat') && !text.includes('"rho"')) {
    const ert = parseRes2DInvDat(text);
    if (ert.length > 0) {
      return { formatLabel: 'Res2DInv ERT/IP (.dat)', grid: buildGridFromERTReadings(ert), ertReadings: ert };
    }
  }

  // Magnetometer / Gradiometer XYZ / MAG / STN / NMEA GPS tracks
  if (name.endsWith('.xyz') || name.endsWith('.mag') || name.endsWith('.stn') || name.endsWith('.nmea')) {
    const grid = parseMagnetometerXYZ(text);
    return { formatLabel: 'Magnetometer / GPS XYZ', grid };
  }

  // Native .wg9 JSON project archive
  if (name.endsWith('.wg9') || (name.endsWith('.json') && text.includes('"snapshots"'))) {
    const project = reviveProjectFromJSON(JSON.parse(text));
    return {
      formatLabel: 'wahidgold9 Project (.wg9)',
      grid: project.snapshots[0].grid,
      ertReadings: project.ertReadings,
      lorenzSamples: project.lorenzSamples,
      gprVolume: project.gprVolume,
      project
    };
  }

  // ESP32 ERT JSON or ERT CSV
  if (
    name.endsWith('.json') ||
    name.endsWith('.dat') ||
    text.includes('"rho"') ||
    text.toLowerCase().includes('rhoapparent') ||
    text.toLowerCase().includes('wenner')
  ) {
    const ert = parseERTJsonOrCsv(text);
    if (ert.length > 0) {
      return { formatLabel: 'ESP32 ERT Pro', grid: buildGridFromERTReadings(ert), ertReadings: ert };
    }
  }

  // Lorenz Deepmax Z2 multi-channel CSV/DLOG
  if (
    name.includes('lorenz') ||
    name.includes('dlog') ||
    /ch1.*ch2/i.test(text) ||
    text.toLowerCase().includes('fe_ratio')
  ) {
    const samples = parseLorenzZ2Text(text);
    if (samples.length > 0) {
      return {
        formatLabel: 'Lorenz Deepmax Z2 (6-Ch PI)',
        grid: buildGridFromLorenzSamples(samples),
        lorenzSamples: samples
      };
    }
  }

  // Generic OKM Visualizer CSV/TXT matrix
  const okm = parseOKMText(text);
  if (okm) {
    return { formatLabel: 'OKM Visualizer 3D (CSV)', grid: buildGridFromOKM(okm) };
  }

  throw new Error(`تعذّر التعرف على صيغة الملف: ${file.name}`);
}

export function serializeProjectToJSON(project: SurveyProject): string {
  const serializeGrid = (g: VoxelGrid3D) => ({
    ...g,
    topography2D: Array.from(g.topography2D),
    voidField: Array.from(g.voidField),
    metalField: Array.from(g.metalField),
    ferrousField: Array.from(g.ferrousField),
    ipField: Array.from(g.ipField),
    waterField: Array.from(g.waterField),
    resistivityOhmM: Array.from(g.resistivityOhmM),
    fusedField: Array.from(g.fusedField)
  });

  return JSON.stringify(
    {
      ...project,
      snapshots: project.snapshots.map((s) => ({ ...s, grid: serializeGrid(s.grid) })),
      gprVolume: project.gprVolume
        ? {
            ...project.gprVolume,
            rawSliceXZ: Array.from(project.gprVolume.rawSliceXZ),
            migratedSliceXZ: Array.from(project.gprVolume.migratedSliceXZ)
          }
        : undefined
    },
    null,
    2
  );
}

export function reviveProjectFromJSON(raw: Record<string, unknown>): SurveyProject {
  const reviveGrid = (g: Record<string, unknown>): VoxelGrid3D => ({
    nx: Number(g.nx),
    ny: Number(g.ny),
    nz: Number(g.nz),
    sizeX: Number(g.sizeX),
    sizeY: Number(g.sizeY),
    sizeZ: Number(g.sizeZ),
    originGps: (g.originGps as VoxelGrid3D['originGps']) ?? { lat: 33.53, lon: -7.58 },
    topography2D: new Float32Array((g.topography2D as number[]) ?? []),
    voidField: new Float32Array((g.voidField as number[]) ?? []),
    metalField: new Float32Array((g.metalField as number[]) ?? []),
    ferrousField: new Float32Array((g.ferrousField as number[]) ?? []),
    ipField: new Float32Array((g.ipField as number[]) ?? []),
    waterField: new Float32Array((g.waterField as number[]) ?? []),
    resistivityOhmM: new Float32Array((g.resistivityOhmM as number[]) ?? []),
    fusedField: new Float32Array((g.fusedField as number[]) ?? [])
  });

  const rawSnaps = (raw.snapshots as Array<Record<string, unknown>>) ?? [];
  const rawGpr = raw.gprVolume as Record<string, unknown> | undefined;

  return {
    id: String(raw.id ?? `proj-${Date.now()}`),
    name: String(raw.name ?? 'Imported Survey'),
    createdAt: Number(raw.createdAt ?? Date.now()),
    updatedAt: Number(raw.updatedAt ?? Date.now()),
    scenarioId: raw.scenarioId ? String(raw.scenarioId) : undefined,
    deviceProfile: (raw.deviceProfile as SurveyProject['deviceProfile']) ?? 'fusion',
    dsp: raw.dsp as SurveyProject['dsp'],
    snapshots: rawSnaps.map((s) => ({
      id: String(s.id ?? 'snap-1'),
      label: String(s.label ?? 'Scan T1'),
      timestamp: Number(s.timestamp ?? Date.now()),
      soilMoistureNote: s.soilMoistureNote ? String(s.soilMoistureNote) : undefined,
      grid: reviveGrid(s.grid as Record<string, unknown>)
    })),
    ertReadings: (raw.ertReadings as ERTReading[]) ?? [],
    lorenzSamples: (raw.lorenzSamples as LorenzChannelSample[]) ?? [],
    gprVolume: rawGpr
      ? {
          tracesX: Number(rawGpr.tracesX),
          tracesY: Number(rawGpr.tracesY),
          samplesZ: Number(rawGpr.samplesZ),
          sizeX: Number(rawGpr.sizeX),
          sizeY: Number(rawGpr.sizeY),
          dtNs: Number(rawGpr.dtNs),
          velocityMPerNs: Number(rawGpr.velocityMPerNs),
          rawSliceXZ: new Float32Array((rawGpr.rawSliceXZ as number[]) ?? []),
          migratedSliceXZ: new Float32Array((rawGpr.migratedSliceXZ as number[]) ?? []),
          format: (rawGpr.format as GPRVolume['format']) ?? 'SYNTHETIC'
        }
      : undefined,
    notes: raw.notes ? String(raw.notes) : undefined
  };
}
