import { interpolateIDW, interpolateOrdinaryKriging } from './dsp/interpolation';
import { SoilType } from '../types/geophysics';

/**
 * wahidgold9 3D V2.0 — Field Quality, Positioning & Data Integrity Suite (Features #23–#30):
 *  23) RFI Noise Floor Audit
 *  24) Odometer Wheel Auto-Calibration
 *  25) 9-Axis IMU Tilt & Heading Fusion
 *  26) Free-Path GNSS Track Gridding
 *  27) Data Integrity & Dropped-Trace Checker
 *  28) Geo-Tagged Photo & Voice Markers type
 *  29) SHA-256 Raw Data Integrity Seal (Web Crypto + deterministic pure-JS fallback)
 *  30) Local Soil Signature Profiles
 */

export interface GeoMarker {
  id: string;
  x: number;
  y: number;
  z: number;
  lat: number;
  lon: number;
  title: string;
  note: string;
  photoDataUrl?: string;
  audioDataUrl?: string;
  timestamp: number;
}

export interface SoilProfile {
  id: string;
  nameAr: string;
  nameEn: string;
  soilType: SoilType;
  epsilonR: number;
  velocityMPerNs: number;
  preferredGain: number;
  preferredMigration: boolean;
  preferredDeconv: boolean;
  notesAr: string;
}

export const DEFAULT_SOIL_PROFILES: SoilProfile[] = [
  {
    id: 'soil-dry-sand',
    nameAr: 'رمل صحراوي جاف',
    nameEn: 'Dry Desert Sand',
    soilType: 'dry_sand',
    epsilonR: 4.5,
    velocityMPerNs: 0.141,
    preferredGain: 1.1,
    preferredMigration: true,
    preferredDeconv: false,
    notesAr: 'توهين منخفض جداً — عمق اختراق ممتاز للرادار والحث النبضي.'
  },
  {
    id: 'soil-limestone',
    nameAr: 'صخر جيري / كلسي متكهف',
    nameEn: 'Karst Limestone',
    soilType: 'limestone',
    epsilonR: 7.4,
    velocityMPerNs: 0.11,
    preferredGain: 1.3,
    preferredMigration: true,
    preferredDeconv: true,
    notesAr: 'بيئة ممتازة للكهوف والمغارات والغرف الأثرية.'
  },
  {
    id: 'soil-moroccan-mixed',
    nameAr: 'تربة مغربية حمراء مختلطة (حصى وطين)',
    nameEn: 'Mixed Moroccan Red Loam',
    soilType: 'loam',
    epsilonR: 10.2,
    velocityMPerNs: 0.094,
    preferredGain: 1.5,
    preferredMigration: true,
    preferredDeconv: true,
    notesAr: 'ملف متوازن للأراضي الجبلية والسهول المختلطة مع تصحيح ميلان السطح.'
  },
  {
    id: 'soil-wet-clay',
    nameAr: 'طين رطب / تربة مالحة',
    nameEn: 'Wet Clay / Saline Soil',
    soilType: 'wet_clay',
    epsilonR: 25.0,
    velocityMPerNs: 0.06,
    preferredGain: 2.1,
    preferredMigration: true,
    preferredDeconv: true,
    notesAr: 'يمتص إشارة GPR بسرعة — يُنصح بدمج ERT وزيادة التباعد a.'
  },
  {
    id: 'soil-volcanic',
    nameAr: 'صخور بركانية / بازلت متمعدن',
    nameEn: 'Volcanic Basalt',
    soilType: 'mineralized',
    epsilonR: 11.0,
    velocityMPerNs: 0.09,
    preferredGain: 1.7,
    preferredMigration: true,
    preferredDeconv: true,
    notesAr: 'فعّل Hampel Despike وراقب الموازنة الأرضية (Ground Balance) باستمرار.'
  }
];

export interface RfiAuditResult {
  noiseFloorDb: number;
  peakFreqHz: number | null;
  status: 'clean' | 'moderate_rfi' | 'high_rfi';
  recommendationAr: string;
}

/**
 * 23) RFI Noise Floor Audit before/during survey.
 */
export function auditRfiNoiseFloor(samples: number[] | Float32Array, sampleRateHz = 1000): RfiAuditResult {
  if (samples.length < 8) {
    return {
      noiseFloorDb: -48,
      peakFreqHz: null,
      status: 'clean',
      recommendationAr: 'الضوضاء الخلفية منخفضة — الموقع جاهز للمسح.'
    };
  }
  let sumSq = 0;
  let mean = 0;
  for (let i = 0; i < samples.length; i++) mean += samples[i];
  mean /= samples.length;
  for (let i = 0; i < samples.length; i++) {
    const d = samples[i] - mean;
    sumSq += d * d;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  const noiseFloorDb = Number(Math.max(-90, Math.min(0, 20 * Math.log10(Math.max(1e-5, rms)))).toFixed(1));

  // Simple DFT scan for narrowband 50/60 Hz or telecom RFI peak
  const n = Math.min(256, samples.length);
  let maxMag = 0;
  let avgMag = 0;
  let peakBin = 0;
  const bins = n >> 1;
  for (let k = 1; k < bins; k++) {
    let re = 0, im = 0;
    for (let t = 0; t < n; t++) {
      const ang = (2 * Math.PI * k * t) / n;
      re += (samples[t] - mean) * Math.cos(ang);
      im -= (samples[t] - mean) * Math.sin(ang);
    }
    const mag = Math.hypot(re, im);
    avgMag += mag;
    if (mag > maxMag) { maxMag = mag; peakBin = k; }
  }
  avgMag /= Math.max(1, bins - 1);
  const isPeak = maxMag > avgMag * 3.8;
  const peakFreqHz = isPeak ? Number(((peakBin * sampleRateHz) / n).toFixed(1)) : null;

  const status =
    noiseFloorDb > -18 || (isPeak && maxMag > avgMag * 6)
      ? 'high_rfi'
      : noiseFloorDb > -30 || isPeak
      ? 'moderate_rfi'
      : 'clean';

  const recommendationAr =
    status === 'high_rfi'
      ? `تداخل لاسلكي/كهربائي مرتفع (${noiseFloorDb} dB${peakFreqHz ? ` حول ${peakFreqHz} Hz` : ''})! فعّل F-K Filter وMedian 3D وابتعد عن خطوط الضغط/الأبراج.`
      : status === 'moderate_rfi'
      ? `تداخل متوسط (${noiseFloorDb} dB) — يُنصح بتفعيل Adaptive Background & Hampel Despike.`
      : `خلفية نظيفة ممتازة (${noiseFloorDb} dB) — مناسبة لأعلى دقة مسح.`;

  return { noiseFloorDb, peakFreqHz, status, recommendationAr };
}

/**
 * 24) Odometer Wheel Auto-Calibration.
 */
export function calibrateOdometer(rawTicks: number, knownDistanceM: number): {
  ticksPerMeter: number;
  mmPerTick: number;
  noteAr: string;
} {
  const safeDist = Math.max(0.5, knownDistanceM);
  const safeTicks = Math.max(1, Math.abs(rawTicks));
  const ticksPerMeter = Number((safeTicks / safeDist).toFixed(2));
  const mmPerTick = Number(((safeDist * 1000) / safeTicks).toFixed(2));
  return {
    ticksPerMeter,
    mmPerTick,
    noteAr: `تمت معايرة العجلة: ${ticksPerMeter} نبضة/متر (${mmPerTick} ملم لكل نبضة).`
  };
}

/**
 * 25) 9-Axis IMU Tilt & Heading Fusion correction.
 */
export function fuseImuTiltAndHeading(
  pitchDeg: number,
  rollDeg: number,
  yawDeg: number,
  slantDepthM: number
): { trueVerticalDepthM: number; lateralOffsetM: number; headingDeg: number } {
  const pRad = (pitchDeg * Math.PI) / 180;
  const rRad = (rollDeg * Math.PI) / 180;
  const cosTilt = Math.max(0.25, Math.cos(pRad) * Math.cos(rRad));
  const trueVerticalDepthM = Number((slantDepthM * cosTilt).toFixed(3));
  const lateralOffsetM = Number((slantDepthM * Math.sqrt(Math.max(0, 1 - cosTilt * cosTilt))).toFixed(3));
  const headingDeg = Number((((yawDeg % 360) + 360) % 360).toFixed(1));
  return { trueVerticalDepthM, lateralOffsetM, headingDeg };
}

/**
 * 26) Free-Path GNSS Track Gridding (converts irregular lat/lon tracks into regular metric grid).
 */
export function gridFreePathGnssPoints(
  points: Array<{ lat: number; lon: number; value: number }>,
  nx = 20,
  ny = 20,
  method: 'kriging' | 'idw' = 'kriging'
): { sizeX: number; sizeY: number; grid2D: Float32Array; originLat: number; originLon: number } {
  if (points.length === 0) {
    return { sizeX: 10, sizeY: 10, grid2D: new Float32Array(nx * ny), originLat: 33.5321, originLon: -7.5844 };
  }
  const minLat = Math.min(...points.map((p) => p.lat));
  const minLon = Math.min(...points.map((p) => p.lon));
  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos((minLat * Math.PI) / 180);

  const metricPts = points.map((p) => ({
    x: (p.lon - minLon) * metersPerDegLon,
    y: (p.lat - minLat) * metersPerDegLat,
    value: p.value
  }));
  const sizeX = Math.max(4, Math.max(...metricPts.map((p) => p.x)));
  const sizeY = Math.max(4, Math.max(...metricPts.map((p) => p.y)));
  const grid2D =
    method === 'kriging'
      ? interpolateOrdinaryKriging(metricPts, nx, ny, sizeX, sizeY)
      : interpolateIDW(metricPts, nx, ny, sizeX, sizeY);

  return {
    sizeX: Number(sizeX.toFixed(2)),
    sizeY: Number(sizeY.toFixed(2)),
    grid2D,
    originLat: minLat,
    originLon: minLon
  };
}

/**
 * 27) Data Integrity & Dropped-Trace Checker.
 */
export function checkTraceIntegrity(
  timestampsMs: number[],
  expectedIntervalMs = 250
): { totalTraces: number; droppedCount: number; gapIndices: number[]; integrityPct: number } {
  if (timestampsMs.length < 2) {
    return { totalTraces: timestampsMs.length, droppedCount: 0, gapIndices: [], integrityPct: 100 };
  }
  const gapIndices: number[] = [];
  let droppedCount = 0;
  const threshold = expectedIntervalMs * 2.1;

  for (let i = 1; i < timestampsMs.length; i++) {
    const dt = timestampsMs[i] - timestampsMs[i - 1];
    if (dt > threshold) {
      gapIndices.push(i);
      droppedCount += Math.max(1, Math.round(dt / expectedIntervalMs) - 1);
    }
  }
  const totalExpected = timestampsMs.length + droppedCount;
  const integrityPct = Number(Math.max(0, Math.min(100, (timestampsMs.length / Math.max(1, totalExpected)) * 100)).toFixed(1));
  return { totalTraces: timestampsMs.length, droppedCount, gapIndices, integrityPct };
}

/**
 * 29) SHA-256 Raw Data Integrity Seal.
 * Uses native Web Crypto API (`crypto.subtle.digest`) when available, with a deterministic
 * pure-JS SHA-256 fallback for plain HTTP LAN / Node environments.
 */
function sha256PureJs(bytes: Uint8Array): string {
  const K = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ]);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));
  const msgLen = bytes.length;
  const bitLen = msgLen * 8;
  const padLen = ((msgLen + 9 + 63) & ~63);
  const padded = new Uint8Array(padLen);
  padded.set(bytes);
  padded[msgLen] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let i = 0; i < padLen; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(7, w[j - 15]) ^ rotr(18, w[j - 15]) ^ (w[j - 15] >>> 3);
      const s1 = rotr(17, w[j - 2]) ^ rotr(19, w[j - 2]) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let j = 0; j < 64; j++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, '0')).join('');
}

export async function computeSha256Seal(data: ArrayBuffer | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    try {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes.slice());
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return sha256PureJs(bytes);
    }
  }
  return sha256PureJs(bytes);
}

export async function verifySha256Seal(data: ArrayBuffer | string, expectedHex: string): Promise<boolean> {
  const actual = await computeSha256Seal(data);
  return actual.toLowerCase() === expectedHex.trim().toLowerCase();
}
