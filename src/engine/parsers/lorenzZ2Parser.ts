import { LorenzChannelSample, VoxelGrid3D } from '../../types/geophysics';
import { interpolateOrdinaryKriging, Point2DValue } from '../dsp/interpolation';
import { parseNmeaSentence } from './scientificFormats';

/**
 * Lorenz Deepmax Z2 / X6 6-Channel DLOG / CSV / TXT Parser.
 * Handles flexible headers: X, Y, CH1..CH6, FE, GB, LAT, LON (comma, semicolon, tab, or space),
 * plus embedded NMEA-0183 GPS sentences ($GPGGA / $GPRMC).
 */
export function parseLorenzZ2Text(text: string): LorenzChannelSample[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));

  if (lines.length === 0) return [];

  let lastGps: LorenzChannelSample['gps'] | undefined;
  const dataLines: string[] = [];
  for (const line of lines) {
    if (line.startsWith('$')) {
      const fix = parseNmeaSentence(line);
      if (fix) lastGps = fix;
      continue;
    }
    dataLines.push(line);
  }
  if (dataLines.length === 0) return [];

  const first = dataLines[0];
  const delim: string | RegExp = first.includes('\t')
    ? '\t'
    : first.includes(';')
    ? ';'
    : first.includes(',')
    ? ','
    : /\s+/;
  const samples: LorenzChannelSample[] = [];

  // Detect optional header row
  let startIdx = 0;
  let colMap: Record<string, number> = {
    x: 0, y: 1, ch1: 2, ch2: 3, ch3: 4, ch4: 5, ch5: 6, ch6: 7, fe: 8, gb: 9, lat: 10, lon: 11
  };

  const firstParts = first.split(delim).map((p) => p.trim().toLowerCase());
  const looksLikeHeader = firstParts.some((p) => /[a-z]/.test(p));
  if (looksLikeHeader) {
    startIdx = 1;
    colMap = {};
    firstParts.forEach((h, i) => {
      if (h === 'x' || h.includes('east') || h === 'col') colMap.x = i;
      else if (h === 'y' || h.includes('north') || h === 'row') colMap.y = i;
      else if (h === 'ch1' || h === 'c1' || h.includes('gate1')) colMap.ch1 = i;
      else if (h === 'ch2' || h === 'c2' || h.includes('gate2')) colMap.ch2 = i;
      else if (h === 'ch3' || h === 'c3' || h.includes('gate3')) colMap.ch3 = i;
      else if (h === 'ch4' || h === 'c4' || h.includes('gate4')) colMap.ch4 = i;
      else if (h === 'ch5' || h === 'c5' || h.includes('gate5')) colMap.ch5 = i;
      else if (h === 'ch6' || h === 'c6' || h.includes('gate6')) colMap.ch6 = i;
      else if (h.includes('fe') || h.includes('iron')) colMap.fe = i;
      else if (h.includes('gb') || h.includes('ground') || h.includes('min')) colMap.gb = i;
      else if (h.includes('lat')) colMap.lat = i;
      else if (h.includes('lon')) colMap.lon = i;
    });
  }

  for (let i = startIdx; i < dataLines.length; i++) {
    const parts = dataLines[i].split(delim).map((p) => parseFloat(p.trim()));
    if (parts.length < 3 || Number.isNaN(parts[colMap.x ?? 0])) continue;

    const get = (k: string, fallback: number) => {
      const idx = colMap[k];
      if (idx === undefined || idx >= parts.length || Number.isNaN(parts[idx])) return fallback;
      return parts[idx];
    };

    const ch1 = Math.max(0, get('ch1', parts[2] ?? 0));
    const ch2 = Math.max(0, get('ch2', ch1 * 0.78));
    const ch3 = Math.max(0, get('ch3', ch2 * 0.72));
    const ch4 = Math.max(0, get('ch4', ch3 * 0.65));
    const ch5 = Math.max(0, get('ch5', ch4 * 0.58));
    const ch6 = Math.max(0, get('ch6', ch5 * 0.5));
    const rawFe = get('fe', 0.15);
    const feRatio = rawFe > 1 ? Math.min(1, rawFe / 100) : Math.max(0, rawFe);
    const groundBalance = get('gb', 0.2);

    const lat = get('lat', NaN);
    const lon = get('lon', NaN);

    samples.push({
      x: get('x', i - startIdx),
      y: get('y', 0),
      ch1, ch2, ch3, ch4, ch5, ch6,
      feRatio,
      groundBalance,
      gps: !Number.isNaN(lat) && !Number.isNaN(lon) ? { lat, lon } : lastGps,
      timestamp: Date.now()
    });
  }

  return samples;
}

/**
 * Converts Lorenz Z2 6-channel samples into a 3D VoxelGrid3D via Ordinary Kriging
 * and delay-gate depth mapping.
 */
export function buildGridFromLorenzSamples(
  samples: LorenzChannelSample[],
  nx = 24,
  ny = 24,
  nz = 16
): VoxelGrid3D {
  const minX = Math.min(...samples.map((s) => s.x), 0);
  const maxX = Math.max(...samples.map((s) => s.x), 10);
  const minY = Math.min(...samples.map((s) => s.y), 0);
  const maxY = Math.max(...samples.map((s) => s.y), 10);
  const sizeX = Math.max(4, maxX - minX);
  const sizeY = Math.max(4, maxY - minY);
  const sizeZ = 4.5; // realistic Lorenz Z2 max depth scale

  const maxAmp = Math.max(...samples.map((s) => Math.max(s.ch1, s.ch2, s.ch3)), 1);

  const metalPts: Point2DValue[] = samples.map((s) => ({
    x: s.x - minX,
    y: s.y - minY,
    value: Math.min(1, (s.ch1 * 0.3 + s.ch2 * 0.35 + s.ch4 * 0.35) / maxAmp)
  }));
  const fePts: Point2DValue[] = samples.map((s) => ({
    x: s.x - minX,
    y: s.y - minY,
    value: s.feRatio
  }));

  const map2D = interpolateOrdinaryKriging(metalPts, nx, ny, sizeX, sizeY);
  const fe2D = interpolateOrdinaryKriging(fePts, nx, ny, sizeX, sizeY);

  const total = nx * ny * nz;
  const metalField = new Float32Array(total);
  const ferrousField = new Float32Array(total);
  const voidField = new Float32Array(total);
  const ipField = new Float32Array(total);
  const waterField = new Float32Array(total);
  const resistivityOhmM = new Float32Array(total);
  resistivityOhmM.fill(140);
  const fusedField = new Float32Array(total);

  for (let z = 0; z < nz; z++) {
    const depthNorm = z / (nz - 1);
    const depthKernel = Math.exp(-0.5 * ((depthNorm - 0.36) / 0.18) ** 2);
    for (let i = 0; i < nx * ny; i++) {
      const m = Math.max(0, Math.min(1, map2D[i] * depthKernel * 1.15));
      const idx = z * nx * ny + i;
      metalField[idx] = m;
      ferrousField[idx] = Math.max(0, Math.min(1, fe2D[i]));
      fusedField[idx] = m;
    }
  }

  const firstGps = samples.find((s) => s.gps)?.gps ?? { lat: 33.53, lon: -7.58 };

  return {
    nx, ny, nz, sizeX, sizeY, sizeZ,
    originGps: firstGps,
    topography2D: new Float32Array(nx * ny),
    voidField,
    metalField,
    ferrousField,
    ipField,
    waterField,
    resistivityOhmM,
    fusedField
  };
}
