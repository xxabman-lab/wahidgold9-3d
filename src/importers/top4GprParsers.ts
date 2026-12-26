import { GPRVolume } from '../types/geophysics';
import { backgroundRemoval, kirchhoffMigration2D } from '../engine/dsp/gprMigration';

/**
 * wahidgold9 3D V2.0 — Priority Top-4 World GPR Binary & Header Parsers:
 *  31) Sensors & Software pulseEKKO® & Noggin® (.DT1 + .HD — True Bistatic & CMP/WARR)
 *  32) GSSI SIR 4000 / UtilityScan Pro (.DZT + .DZX — Dual-Freq 300/800 DF & 3200 MLF)
 *  33) Guideline Geo MALÅ GX / ProEx + RTA (.RD7 32-bit + .RAD — Rough Terrain Antenna)
 *  34) ImpulseRadar PinPointR / CrossOver (.iprb + .iprh — Dual-Channel RTS)
 */

// ---------------------------------------------------------------------------
// 31) Sensors & Software pulseEKKO® & Noggin® (.HD + .DT1)
// ---------------------------------------------------------------------------
export interface PulseEkkoHeaderMeta {
  title: string;
  samplesPerTrace: number;
  timeWindowNs: number;
  stepSizeM: number;
  antennaFreqMhz: number;
  antennaSeparationM: number;
  stacks: number;
  surveyMode: 'REFLECTION' | 'CMP' | 'WARR';
}

export function parsePulseEkkoHD(text: string): PulseEkkoHeaderMeta {
  const get = (re: RegExp, fallback: string) => {
    const m = text.match(re);
    return m ? m[1].trim() : fallback;
  };
  const modeRaw = get(/SURVEY\s+MODE\s*=\s*([A-Z]+)/i, 'REFLECTION').toUpperCase();
  const surveyMode: PulseEkkoHeaderMeta['surveyMode'] =
    modeRaw === 'CMP' ? 'CMP' : modeRaw === 'WARR' ? 'WARR' : 'REFLECTION';

  return {
    title: get(/TITLE\s*=\s*(.+)/i, 'pulseEKKO Survey'),
    samplesPerTrace: Math.max(8, parseInt(get(/NUMBER\s+OF\s+PTS\s*=\s*(\d+)/i, '64'), 10) || 64),
    timeWindowNs: Math.max(5, parseFloat(get(/TOTAL\s+TIME\s+WINDOW\s*=\s*([\d.]+)/i, '64')) || 64),
    stepSizeM: Math.max(0.02, parseFloat(get(/STEP\s+SIZE\s+USED\s*=\s*([\d.]+)/i, '0.25')) || 0.25),
    antennaFreqMhz: Math.max(12.5, parseFloat(get(/NOMINAL\s+FREQUENCY\s*=\s*([\d.]+)/i, '250')) || 250),
    antennaSeparationM: Math.max(0.05, parseFloat(get(/ANTENNA\s+SEPARATION\s*=\s*([\d.]+)/i, '1.0')) || 1.0),
    stacks: Math.max(1, parseInt(get(/STACKS\s*=\s*(\d+)/i, '16'), 10) || 16),
    surveyMode
  };
}

export function parsePulseEkkoDT1(
  buffer: ArrayBuffer,
  hdMeta?: PulseEkkoHeaderMeta,
  velocityMPerNs = 0.1
): GPRVolume {
  const view = new DataView(buffer);
  if (buffer.byteLength < 128 + 16) throw new Error('ملف pulseEKKO .DT1 غير مكتمل.');

  const hdrSamps = Math.round(view.getFloat32(8, true));
  const samplesPerTrace = hdMeta?.samplesPerTrace ?? (hdrSamps >= 8 && hdrSamps <= 2048 ? hdrSamps : 64);
  const hdrTime = view.getFloat32(20, true);
  const timeWindowNs = hdMeta?.timeWindowNs ?? (hdrTime > 2 && hdrTime < 2000 ? hdrTime : samplesPerTrace);

  const traceBytes = 128 + samplesPerTrace * 2;
  const traceCount = Math.max(1, Math.floor(buffer.byteLength / traceBytes));
  const targetX = Math.min(80, traceCount);
  const targetZ = Math.min(96, samplesPerTrace);
  const rawXZ = new Float32Array(targetX * targetZ);

  let maxAbs = 1e-6;
  for (let gx = 0; gx < targetX; gx++) {
    const tr = Math.min(traceCount - 1, Math.round((gx / Math.max(1, targetX - 1)) * (traceCount - 1)));
    const off = tr * traceBytes + 128;
    for (let gz = 0; gz < targetZ; gz++) {
      const sz = Math.min(samplesPerTrace - 1, Math.round((gz / Math.max(1, targetZ - 1)) * (samplesPerTrace - 1)));
      const pos = off + sz * 2;
      if (pos + 2 > buffer.byteLength) continue;
      const v = view.getInt16(pos, true);
      rawXZ[gz * targetX + gx] = v;
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    }
  }
  for (let i = 0; i < rawXZ.length; i++) rawXZ[i] /= maxAbs;

  const dtNs = Math.max(0.2, timeWindowNs / samplesPerTrace);
  const sizeX = Math.max(4, traceCount * (hdMeta?.stepSizeM ?? 0.3));
  const cleanRaw = backgroundRemoval(rawXZ, targetX, targetZ);
  const migrated = kirchhoffMigration2D(cleanRaw, targetX, targetZ, sizeX, dtNs, velocityMPerNs);

  return {
    tracesX: targetX,
    tracesY: 1,
    samplesZ: targetZ,
    sizeX,
    sizeY: sizeX,
    dtNs,
    velocityMPerNs,
    rawSliceXZ: cleanRaw,
    migratedSliceXZ: migrated,
    format: 'DT1'
  };
}

// ---------------------------------------------------------------------------
// 32) GSSI SIR 4000 / UtilityScan Pro (.DZX XML + Dual-Freq 300/800 .DZT)
// ---------------------------------------------------------------------------
export interface GssiDzxMeta {
  scansPerMeter: number;
  channels: number;
  markers: Array<{ scan: number; label: string }>;
  gpsOrigin?: { lat: number; lon: number };
}

export function parseGssiDZX(xmlText: string): GssiDzxMeta {
  const getTag = (tag: string, fallback: string) => {
    const m = xmlText.match(new RegExp(`<${tag}[^>]*>([^<]+)</${tag}>`, 'i'));
    return m ? m[1].trim() : fallback;
  };
  const markers: GssiDzxMeta['markers'] = [];
  const mkRe = /<Mark[^>]*scan="(\d+)"[^>]*>([^<]*)<\/Mark>/gi;
  let m: RegExpExecArray | null;
  while ((m = mkRe.exec(xmlText)) !== null) {
    markers.push({ scan: parseInt(m[1], 10), label: m[2] || 'Mark' });
  }
  const lat = parseFloat(getTag('Lat', 'NaN'));
  const lon = parseFloat(getTag('Lon', 'NaN'));

  return {
    scansPerMeter: Math.max(1, parseFloat(getTag('ScansPerMeter', '50')) || 50),
    channels: Math.max(1, parseInt(getTag('Channels', '2'), 10) || 2),
    markers,
    gpsOrigin: !Number.isNaN(lat) && !Number.isNaN(lon) ? { lat, lon } : undefined
  };
}

export interface DualFrequencyGPRResult {
  lowFreq: GPRVolume;  // e.g., 300 MHz (deep penetration)
  highFreq: GPRVolume; // e.g., 800 MHz (shallow resolution)
  lowFreqMhz: number;
  highFreqMhz: number;
}

/**
 * Decodes GSSI SIR 4000 dual-channel 300/800 DF .DZT files (interleaved even/odd traces)
 * into synchronized Low-Frequency and High-Frequency GPRVolumes.
 */
export function parseGssiDualFreqDZT(
  buffer: ArrayBuffer,
  velocityMPerNs = 0.1
): DualFrequencyGPRResult {
  const view = new DataView(buffer);
  if (buffer.byteLength < 1028) throw new Error('ملف GSSI .DZT غير مكتمل.');

  const headerSize = view.getUint16(2, true) || 1024;
  const samplesPerTrace = view.getUint16(4, true) || 64;
  const bitsPerSample = view.getUint16(6, true) || 16;
  const bytesPerSample = Math.max(2, bitsPerSample / 8);
  const traceBytes = samplesPerTrace * bytesPerSample;
  const totalTraces = Math.max(2, Math.floor((buffer.byteLength - headerSize) / traceBytes));

  const chTraces = Math.max(1, Math.floor(totalTraces / 2));
  const targetX = Math.min(64, chTraces);
  const targetZ = Math.min(80, samplesPerTrace);

  const buildChannel = (parity: 0 | 1): GPRVolume => {
    const rawXZ = new Float32Array(targetX * targetZ);
    let maxAbs = 1e-6;
    for (let gx = 0; gx < targetX; gx++) {
      const pairIdx = Math.min(chTraces - 1, Math.round((gx / Math.max(1, targetX - 1)) * (chTraces - 1)));
      const trIdx = pairIdx * 2 + parity;
      const off = headerSize + trIdx * traceBytes;
      for (let gz = 0; gz < targetZ; gz++) {
        const sz = Math.min(samplesPerTrace - 1, Math.round((gz / Math.max(1, targetZ - 1)) * (samplesPerTrace - 1)));
        const pos = off + sz * bytesPerSample;
        if (pos + bytesPerSample > buffer.byteLength) continue;
        const v = bitsPerSample === 32 ? view.getInt32(pos, true) : view.getInt16(pos, true);
        rawXZ[gz * targetX + gx] = v;
        if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
      }
    }
    for (let i = 0; i < rawXZ.length; i++) rawXZ[i] /= maxAbs;
    const dtNs = parity === 0 ? 1.1 : 0.45;
    const sizeX = Math.max(6, chTraces * 0.25);
    const cleanRaw = backgroundRemoval(rawXZ, targetX, targetZ);
    const migrated = kirchhoffMigration2D(cleanRaw, targetX, targetZ, sizeX, dtNs, velocityMPerNs);
    return {
      tracesX: targetX,
      tracesY: 1,
      samplesZ: targetZ,
      sizeX,
      sizeY: sizeX,
      dtNs,
      velocityMPerNs,
      rawSliceXZ: cleanRaw,
      migratedSliceXZ: migrated,
      format: 'DZT'
    };
  };

  return {
    lowFreq: buildChannel(0),
    highFreq: buildChannel(1),
    lowFreqMhz: 300,
    highFreqMhz: 800
  };
}

// ---------------------------------------------------------------------------
// 33) Guideline Geo MALÅ GX / ProEx + RTA (.RAD + .RD7 32-bit)
// ---------------------------------------------------------------------------
export interface MalaRadMeta {
  samples: number;
  frequencyMhz: number;
  timeWindowNs: number;
  distanceIntervalM: number;
  elevationsM: number[];
}

export function parseMalaRAD(text: string): MalaRadMeta {
  const get = (key: string, fallback: string) => {
    const m = text.match(new RegExp(`^${key}\\s*:\\s*(.+)$`, 'im'));
    return m ? m[1].trim() : fallback;
  };
  const elevRaw = get('ELEVATIONS', '');
  const elevationsM = elevRaw
    ? elevRaw.split(/[\s,;]+/).map(parseFloat).filter((n) => !Number.isNaN(n))
    : [];
  return {
    samples: Math.max(8, parseInt(get('SAMPLES', '64'), 10) || 64),
    frequencyMhz: Math.max(15, parseFloat(get('FREQUENCY', '50')) || 50),
    timeWindowNs: Math.max(10, parseFloat(get('TIMEWINDOW', '160')) || 160),
    distanceIntervalM: Math.max(0.02, parseFloat(get('DISTANCE INTERVAL', '0.25')) || 0.25),
    elevationsM
  };
}

export function parseMalaRD7(
  buffer: ArrayBuffer,
  radMeta?: MalaRadMeta,
  velocityMPerNs = 0.1
): GPRVolume {
  const view = new DataView(buffer);
  const samplesPerTrace = radMeta?.samples ?? 64;
  const traceBytes = samplesPerTrace * 4; // true 32-bit Int32 per sample in RD7
  const traceCount = Math.max(1, Math.floor(buffer.byteLength / traceBytes));

  const targetX = Math.min(80, traceCount);
  const targetZ = Math.min(96, samplesPerTrace);
  const rawXZ = new Float32Array(targetX * targetZ);
  let maxAbs = 1e-6;

  for (let gx = 0; gx < targetX; gx++) {
    const tr = Math.min(traceCount - 1, Math.round((gx / Math.max(1, targetX - 1)) * (traceCount - 1)));
    const off = tr * traceBytes;
    for (let gz = 0; gz < targetZ; gz++) {
      const sz = Math.min(samplesPerTrace - 1, Math.round((gz / Math.max(1, targetZ - 1)) * (samplesPerTrace - 1)));
      const pos = off + sz * 4;
      if (pos + 4 > buffer.byteLength) continue;
      const v = view.getInt32(pos, true);
      rawXZ[gz * targetX + gx] = v;
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    }
  }
  for (let i = 0; i < rawXZ.length; i++) rawXZ[i] /= maxAbs;

  const timeWindowNs = radMeta?.timeWindowNs ?? samplesPerTrace * 1.4;
  const dtNs = Math.max(0.25, timeWindowNs / samplesPerTrace);
  const sizeX = Math.max(6, traceCount * (radMeta?.distanceIntervalM ?? 0.3));
  const cleanRaw = backgroundRemoval(rawXZ, targetX, targetZ);
  const migrated = kirchhoffMigration2D(cleanRaw, targetX, targetZ, sizeX, dtNs, velocityMPerNs);

  return {
    tracesX: targetX,
    tracesY: 1,
    samplesZ: targetZ,
    sizeX,
    sizeY: sizeX,
    dtNs,
    velocityMPerNs,
    rawSliceXZ: cleanRaw,
    migratedSliceXZ: migrated,
    format: 'RD3'
  };
}

// ---------------------------------------------------------------------------
// 34) ImpulseRadar PinPointR / CrossOver (.IPRH + .IPRB)
// ---------------------------------------------------------------------------
export interface ImpulseRadarHeader {
  samples: number;
  channels: number;
  dataType: 'int16' | 'int32' | 'float32';
  timeWindowNs: number;
  distanceIntervalM: number;
}

export function parseImpulseRadarIPRH(text: string): ImpulseRadarHeader {
  const get = (k: string, fallback: string) => {
    const m = text.match(new RegExp(`^${k}\\s*:\\s*(.+)$`, 'im'));
    return m ? m[1].trim() : fallback;
  };
  const dtypeRaw = get('DATA TYPE', '16').toLowerCase();
  const dataType: ImpulseRadarHeader['dataType'] =
    dtypeRaw.includes('32') && dtypeRaw.includes('f')
      ? 'float32'
      : dtypeRaw.includes('32')
      ? 'int32'
      : 'int16';
  return {
    samples: Math.max(8, parseInt(get('SAMPLES', '64'), 10) || 64),
    channels: Math.max(1, parseInt(get('CHANNELS', '2'), 10) || 2),
    dataType,
    timeWindowNs: Math.max(10, parseFloat(get('TIMEWINDOW', '80')) || 80),
    distanceIntervalM: Math.max(0.02, parseFloat(get('DISTANCE INTERVAL', '0.1')) || 0.1)
  };
}

export function parseImpulseRadarIPRB(
  buffer: ArrayBuffer,
  hdr?: ImpulseRadarHeader,
  velocityMPerNs = 0.1
): GPRVolume {
  const view = new DataView(buffer);
  const samples = hdr?.samples ?? 64;
  const dtype = hdr?.dataType ?? 'int16';
  const bps = dtype === 'int16' ? 2 : 4;
  const traceBytes = samples * bps;
  const traceCount = Math.max(1, Math.floor(buffer.byteLength / traceBytes));

  const targetX = Math.min(80, traceCount);
  const targetZ = Math.min(96, samples);
  const rawXZ = new Float32Array(targetX * targetZ);
  let maxAbs = 1e-6;

  for (let gx = 0; gx < targetX; gx++) {
    const tr = Math.min(traceCount - 1, Math.round((gx / Math.max(1, targetX - 1)) * (traceCount - 1)));
    const off = tr * traceBytes;
    for (let gz = 0; gz < targetZ; gz++) {
      const sz = Math.min(samples - 1, Math.round((gz / Math.max(1, targetZ - 1)) * (samples - 1)));
      const pos = off + sz * bps;
      if (pos + bps > buffer.byteLength) continue;
      const v =
        dtype === 'float32'
          ? view.getFloat32(pos, true)
          : dtype === 'int32'
          ? view.getInt32(pos, true)
          : view.getInt16(pos, true);
      rawXZ[gz * targetX + gx] = Number.isFinite(v) ? v : 0;
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    }
  }
  for (let i = 0; i < rawXZ.length; i++) rawXZ[i] /= maxAbs;

  const dtNs = Math.max(0.2, (hdr?.timeWindowNs ?? 80) / samples);
  const sizeX = Math.max(6, traceCount * (hdr?.distanceIntervalM ?? 0.25));
  const cleanRaw = backgroundRemoval(rawXZ, targetX, targetZ);
  const migrated = kirchhoffMigration2D(cleanRaw, targetX, targetZ, sizeX, dtNs, velocityMPerNs);

  return {
    tracesX: targetX,
    tracesY: 1,
    samplesZ: targetZ,
    sizeX,
    sizeY: sizeX,
    dtNs,
    velocityMPerNs,
    rawSliceXZ: cleanRaw,
    migratedSliceXZ: migrated,
    format: 'SEG-Y'
  };
}
