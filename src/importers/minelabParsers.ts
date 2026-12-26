/**
 * wahidgold9 3D — Minelab Pro Series Dedicated File Importers
 * - GPX 4500 / 5000 / 6000 / Series Audio Anomaly CSV (X,Y,Lat,Lon,Delta_dB,Delta_Hz,Anomaly_Score,Coil_Type,Model)
 * - Minelab XChange 2 GPX Waypoints/Tracks (GPZ 7000 / CTX 3030 / GPX 6000)
 * - Minelab MANTICORE / CTX 3030 / EQUINOX 2D Target ID (FE/CO) CSV
 */

import { VoxelGrid3D } from '../types/geophysics';
import { interpolateIDW, Point2DValue } from '../engine/dsp/interpolation';
import {
  buildVoxelGridFromAudioGrid,
  MinelabAudioScanPoint
} from '../hardware/gpx4500AudioBridge';
import { MinelabModelId } from '../hardware/minelabSuite';

export interface MinelabWaypoint {
  lat: number;
  lon: number;
  name: string;
  ele?: number;
  comment?: string;
  fe?: number;
  co?: number;
  depthCm?: number;
  coil?: string;
}

export interface MinelabFeCoPoint {
  x: number;
  y: number;
  fe: number;       // ferrous index (0..35 CTX or 0..99 Manticore)
  co: number;       // conductive index (0..50 CTX or 0..99 Manticore)
  targetId: number;
  signal: number;   // 0..100
  isFerrous: boolean;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/**
 * Parses wahidgold9 3D Minelab Live Audio Bridge CSV exports back into points + 3D Anomaly Grid.
 */
export function parseMinelabAudioCsv(text: string): {
  points: MinelabAudioScanPoint[];
  grid: VoxelGrid3D;
} {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (lines.length < 2) {
    throw new Error('ملف CSV للصوت فارغ أو لا يحتوي على صفوف بيانات.');
  }

  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idxX = header.findIndex((h) => h === 'x');
  const idxY = header.findIndex((h) => h === 'y');
  const idxLat = header.findIndex((h) => h === 'lat');
  const idxLon = header.findIndex((h) => h === 'lon');
  const idxDb = header.findIndex((h) => h.includes('delta_db') || h === 'deltadb');
  const idxHz = header.findIndex((h) => h.includes('delta_hz') || h === 'deltadz' || h === 'deltahz');
  const idxScore = header.findIndex((h) => h.includes('anomaly'));
  const idxCoil = header.findIndex((h) => h.includes('coil'));
  const idxModel = header.findIndex((h) => h.includes('model'));
  const idxTone = header.findIndex((h) => h.includes('tone'));
  const idxTs = header.findIndex((h) => h.includes('time'));

  const points: MinelabAudioScanPoint[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 5) continue;
    const x = parseFloat(cols[idxX >= 0 ? idxX : 0]);
    const y = parseFloat(cols[idxY >= 0 ? idxY : 1]);
    const lat = idxLat >= 0 ? parseFloat(cols[idxLat]) || 0 : 0;
    const lon = idxLon >= 0 ? parseFloat(cols[idxLon]) || 0 : 0;
    const deltaDb = idxDb >= 0 ? parseFloat(cols[idxDb]) || 0 : 0;
    const deltaHz = idxHz >= 0 ? parseFloat(cols[idxHz]) || 0 : 0;
    const score = idxScore >= 0 ? parseFloat(cols[idxScore]) || 0 : Math.min(100, Math.max(0, deltaDb * 4));
    const coilType = idxCoil >= 0 && cols[idxCoil] ? cols[idxCoil] : '11" DD';
    const rawModel = (idxModel >= 0 && cols[idxModel] ? cols[idxModel] : 'gpx4500') as MinelabModelId;
    const toneRaw = idxTone >= 0 && cols[idxTone] ? cols[idxTone] : '';
    const toneDirection: MinelabAudioScanPoint['toneDirection'] =
      toneRaw === 'rising' || toneRaw === 'falling' || toneRaw === 'steady'
        ? toneRaw
        : deltaHz > 18
        ? 'rising'
        : deltaHz < -18
        ? 'falling'
        : 'steady';
    const timestamp = idxTs >= 0 ? parseInt(cols[idxTs], 10) || Date.now() : Date.now();

    if (Number.isNaN(x) || Number.isNaN(y)) continue;
    points.push({
      col: Math.max(0, Math.round(x)),
      row: Math.max(0, Math.round(y)),
      x,
      y,
      lat,
      lon,
      deltaDb,
      deltaHz,
      anomalyScore: Math.max(0, Math.min(100, score)),
      peakHold: Math.max(0, Math.min(100, score)),
      toneDirection,
      coilType,
      modelId: rawModel,
      timestamp
    });
  }

  if (points.length === 0) {
    throw new Error('لم يتم العثور على قراءات صالحة في ملف GPX 4500 Audio CSV.');
  }

  const maxX = Math.max(...points.map((p) => p.x));
  const maxY = Math.max(...points.map((p) => p.y));
  const cols = Math.max(4, Math.ceil(maxX) + 1);
  const rows = Math.max(4, Math.ceil(maxY) + 1);
  const first = points[0];
  const grid = buildVoxelGridFromAudioGrid(points, cols, rows, 1.0, first.coilType, first.modelId);
  return { points, grid };
}

/**
 * Parses rich Minelab XChange 2 GPX XML files (GPZ 7000 / CTX 3030 / GPX 6000)
 * extracting waypoints, trackpoints, elevation, comments, and optional FE/CO/depth tags.
 */
export function parseMinelabXChange2GPX(xmlText: string): {
  waypoints: MinelabWaypoint[];
  grid: VoxelGrid3D;
} {
  const waypoints: MinelabWaypoint[] = [];
  const wptRe = /<(wpt|trkpt)[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = wptRe.exec(xmlText)) !== null) {
    const tag = m[1].toLowerCase();
    const lat = parseFloat(m[2]);
    const lon = parseFloat(m[3]);
    const body = m[4];
    if (Number.isNaN(lat) || Number.isNaN(lon)) continue;

    const getTag = (t: string) => {
      const mm = body.match(new RegExp(`<${t}[^>]*>([^<]+)</${t}>`, 'i'));
      return mm ? mm[1].trim() : undefined;
    };

    const name = getTag('name') ?? (tag === 'wpt' ? `WPT-${waypoints.length + 1}` : `TRK-${waypoints.length + 1}`);
    const eleStr = getTag('ele');
    const cmt = getTag('cmt') ?? getTag('desc');
    const feStr = getTag('fe') ?? cmt?.match(/fe[:=\s]+(\d+(?:\.\d+)?)/i)?.[1];
    const coStr = getTag('co') ?? cmt?.match(/co[:=\s]+(\d+(?:\.\d+)?)/i)?.[1];
    const dStr = getTag('depth') ?? cmt?.match(/depth[:=\s]+(\d+(?:\.\d+)?)/i)?.[1];
    const coil = getTag('coil');

    waypoints.push({
      lat,
      lon,
      name,
      ele: eleStr ? parseFloat(eleStr) : undefined,
      comment: cmt,
      fe: feStr ? parseFloat(feStr) : undefined,
      co: coStr ? parseFloat(coStr) : undefined,
      depthCm: dStr ? parseFloat(dStr) : undefined,
      coil
    });
  }

  const nx = 24, ny = 24, nz = 16;
  const total = nx * ny * nz;
  const voidField = new Float32Array(total);
  const metalField = new Float32Array(total);
  const ferrousField = new Float32Array(total);
  const ipField = new Float32Array(total);
  const waterField = new Float32Array(total);
  const resistivityOhmM = new Float32Array(total);
  const fusedField = new Float32Array(total);
  resistivityOhmM.fill(120);

  if (waypoints.length === 0) {
    return {
      waypoints,
      grid: {
        nx, ny, nz, sizeX: 10, sizeY: 10, sizeZ: 2.5,
        originGps: { lat: 33.5321, lon: -7.5844 },
        topography2D: new Float32Array(nx * ny),
        voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField
      }
    };
  }

  const minLat = Math.min(...waypoints.map((w) => w.lat));
  const maxLat = Math.max(...waypoints.map((w) => w.lat));
  const minLon = Math.min(...waypoints.map((w) => w.lon));
  const maxLon = Math.max(...waypoints.map((w) => w.lon));
  const latToM = 111320;
  const lonToM = 111320 * Math.cos((((minLat + maxLat) * 0.5) * Math.PI) / 180);

  const spanX = Math.max(8, (maxLon - minLon) * lonToM + 4);
  const spanY = Math.max(8, (maxLat - minLat) * latToM + 4);
  const sizeZ = 2.5;

  const dx = spanX / Math.max(1, nx - 1);
  const dy = spanY / Math.max(1, ny - 1);
  const dz = sizeZ / Math.max(1, nz - 1);

  for (const w of waypoints) {
    const px = 2 + (w.lon - minLon) * lonToM;
    const py = 2 + (w.lat - minLat) * latToM;
    const pz = Math.max(0.25, Math.min(sizeZ - 0.25, (w.depthCm ?? 45) / 100));
    const isIron = w.fe !== undefined && w.fe >= 20 && (w.co ?? 0) < 25;

    for (let z = 0; z < nz; z++) {
      const kz = Math.exp(-0.5 * ((z * dz - pz) / 0.4) ** 2);
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          const d = Math.hypot(x * dx - px, y * dy - py);
          if (d > 2.2) continue;
          const kxy = Math.exp(-0.5 * (d / 0.85) ** 2);
          const amp = 0.85 * kxy * kz;
          const idx = z * nx * ny + y * nx + x;
          if (amp > metalField[idx]) {
            metalField[idx] = amp;
            ferrousField[idx] = isIron ? 0.82 : 0.12;
          }
          fusedField[idx] = Math.max(fusedField[idx], metalField[idx]);
        }
      }
    }
  }

  return {
    waypoints,
    grid: {
      nx, ny, nz,
      sizeX: Number(spanX.toFixed(1)),
      sizeY: Number(spanY.toFixed(1)),
      sizeZ,
      originGps: { lat: waypoints[0].lat, lon: waypoints[0].lon, altM: waypoints[0].ele },
      topography2D: new Float32Array(nx * ny),
      voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField
    }
  };
}

/**
 * Parses Minelab MANTICORE / CTX 3030 / EQUINOX 2D FE/CO CSV logs into a VoxelGrid3D.
 */
export function parseMinelabFeCoCsv(text: string): {
  points: MinelabFeCoPoint[];
  grid: VoxelGrid3D;
} {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (lines.length < 2) throw new Error('ملف FE/CO فارغ.');
  const hdr = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idxX = hdr.findIndex((h) => h === 'x');
  const idxY = hdr.findIndex((h) => h === 'y');
  const idxFe = hdr.findIndex((h) => h === 'fe' || h.includes('ferrous'));
  const idxCo = hdr.findIndex((h) => h === 'co' || h.includes('cond'));
  const idxTid = hdr.findIndex((h) => h.includes('target') || h.includes('vdi') || h === 'id');
  const idxSig = hdr.findIndex((h) => h.includes('signal') || h.includes('strength') || h.includes('amp'));

  const points: MinelabFeCoPoint[] = [];
  for (let i = 1; i < lines.length; i++) {
    const c = splitCsvLine(lines[i]);
    const x = parseFloat(c[idxX >= 0 ? idxX : 0]);
    const y = parseFloat(c[idxY >= 0 ? idxY : 1]);
    const fe = idxFe >= 0 ? parseFloat(c[idxFe]) || 0 : 12;
    const co = idxCo >= 0 ? parseFloat(c[idxCo]) || 0 : 30;
    const targetId = idxTid >= 0 ? parseFloat(c[idxTid]) || co : co;
    const signal = idxSig >= 0 ? parseFloat(c[idxSig]) || 60 : Math.min(100, Math.max(15, co * 1.4));
    if (Number.isNaN(x) || Number.isNaN(y)) continue;
    const isFerrous = fe >= 22 || targetId < 0;
    points.push({ x, y, fe, co, targetId, signal: Math.min(100, Math.max(0, signal)), isFerrous });
  }

  if (points.length === 0) throw new Error('لم يتم العثور على قراءات FE/CO صالحة.');

  const nx = 24, ny = 24, nz = 16;
  const sizeX = Math.max(6, Math.ceil(Math.max(...points.map((p) => p.x))) + 1);
  const sizeY = Math.max(6, Math.ceil(Math.max(...points.map((p) => p.y))) + 1);
  const sizeZ = 1.6;
  const total = nx * ny * nz;

  const sigPts: Point2DValue[] = points.map((p) => ({ x: p.x, y: p.y, value: p.signal / 100 }));
  const fePts: Point2DValue[] = points.map((p) => ({ x: p.x, y: p.y, value: p.isFerrous ? 0.85 : 0.1 }));

  const sig2D = interpolateIDW(sigPts, nx, ny, sizeX, sizeY, 2.2);
  const fe2D = interpolateIDW(fePts, nx, ny, sizeX, sizeY, 2.0);

  const voidField = new Float32Array(total);
  const metalField = new Float32Array(total);
  const ferrousField = new Float32Array(total);
  const ipField = new Float32Array(total);
  const waterField = new Float32Array(total);
  const resistivityOhmM = new Float32Array(total);
  const fusedField = new Float32Array(total);
  resistivityOhmM.fill(120);

  const dz = sizeZ / Math.max(1, nz - 1);
  for (let z = 0; z < nz; z++) {
    const kz = Math.exp(-0.5 * ((z * dz - 0.55) / 0.34) ** 2);
    for (let i = 0; i < nx * ny; i++) {
      const idx = z * nx * ny + i;
      metalField[idx] = Math.min(1, sig2D[i] * kz * 1.1);
      ferrousField[idx] = fe2D[i];
      fusedField[idx] = metalField[idx];
    }
  }

  return {
    points,
    grid: {
      nx, ny, nz, sizeX, sizeY, sizeZ,
      originGps: { lat: 33.5321, lon: -7.5844 },
      topography2D: new Float32Array(nx * ny),
      voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField
    }
  };
}
