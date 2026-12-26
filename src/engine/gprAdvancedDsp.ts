/**
 * wahidgold9 3D V2.0 — Advanced GPR DSP Engine (8 Research-Grade Algorithms):
 *  3) Static Terrain Tilt Correction (DEM / GPS / IMU vertical shift)
 *  4) Auto Time-Zero Snap (First-break alignment)
 *  5) Polarity Phase Analysis (Air void vs Metal/Water phase shift)
 *  6) Predictive Deconvolution (Levinson-Durbin / Wiener multiple suppression)
 *  7) F-K Dip Filtering (Radix-2 2D FFT dip-fan mask)
 *  8) Adaptive Background & Air-Wave Removal (0–50cm shallow clarity)
 *  9) Attenuation & Skin-Depth Monitor (alpha dB/m & effective penetration)
 * 10) STFT Spectrogram (Depth vs Frequency absorption map)
 */

/**
 * 3) Static Terrain Tilt Correction.
 * Shifts each vertical trace by Δt = 2 * (elev[x] - maxElev) / velocity so tilted mountain/slope
 * radargrams align to a true horizontal datum.
 */
export function applyStaticTerrainCorrection(
  bScan: Float32Array,
  tracesX: number,
  samplesZ: number,
  elevationsM: number[],
  dtNs: number,
  velocityMPerNs = 0.1
): Float32Array {
  const out = new Float32Array(bScan.length);
  if (elevationsM.length === 0) {
    out.set(bScan);
    return out;
  }
  const maxElev = Math.max(...elevationsM);
  const v = Math.max(0.03, velocityMPerNs);

  for (let x = 0; x < tracesX; x++) {
    const elev = elevationsM[Math.min(elevationsM.length - 1, x)] ?? maxElev;
    const shiftSamples = ((2 * (maxElev - elev)) / v) / Math.max(0.05, dtNs);
    for (let z = 0; z < samplesZ; z++) {
      const srcZ = z - shiftSamples;
      if (srcZ < 0 || srcZ >= samplesZ - 1) continue;
      const iz = Math.floor(srcZ);
      const frac = srcZ - iz;
      out[z * tracesX + x] =
        bScan[iz * tracesX + x] * (1 - frac) + bScan[(iz + 1) * tracesX + x] * frac;
    }
  }
  return out;
}

/**
 * 4) Auto Time-Zero Snap (First-Break Alignment).
 * Detects the direct wave first break per trace and snaps all traces to the median first-break sample.
 */
export function autoTimeZeroSnap(
  bScan: Float32Array,
  tracesX: number,
  samplesZ: number,
  thresholdRatio = 0.35
): { aligned: Float32Array; medianShiftSamples: number } {
  const firstBreaks: number[] = [];
  for (let x = 0; x < tracesX; x++) {
    let peak = 1e-6;
    const searchMax = Math.min(samplesZ, Math.max(8, Math.floor(samplesZ * 0.35)));
    for (let z = 0; z < searchMax; z++) {
      const a = Math.abs(bScan[z * tracesX + x]);
      if (a > peak) peak = a;
    }
    const thresh = peak * thresholdRatio;
    let fb = 0;
    for (let z = 0; z < searchMax; z++) {
      if (Math.abs(bScan[z * tracesX + x]) >= thresh) {
        fb = z;
        break;
      }
    }
    firstBreaks.push(fb);
  }

  const sorted = firstBreaks.slice().sort((a, b) => a - b);
  const targetFb = sorted[sorted.length >> 1] ?? 0;

  const aligned = new Float32Array(bScan.length);
  for (let x = 0; x < tracesX; x++) {
    const shift = firstBreaks[x] - targetFb;
    for (let z = 0; z < samplesZ; z++) {
      const sz = z + shift;
      if (sz >= 0 && sz < samplesZ) {
        aligned[z * tracesX + x] = bScan[sz * tracesX + x];
      }
    }
  }

  return { aligned, medianShiftSamples: targetFb };
}

export interface PolarityAnalysisResult {
  polarity: 'negative_air' | 'positive_metal_water' | 'neutral';
  peakAmplitude: number;
  phaseDegrees: number;
  ratioPosNeg: number;
  interpretationAr: string;
}

/**
 * 5) Polarity Phase Analysis.
 * Distinguishes air-filled voids (low εr → air polarity signature) from metallic / wet aquifers
 * (high conductivity / high εr → strong inverted phase polarity).
 */
export function analyzePolarityPhase(
  bScan: Float32Array,
  tracesX: number,
  samplesZ: number,
  targetXIdx: number,
  targetZIdx: number
): PolarityAnalysisResult {
  const cx = Math.min(tracesX - 1, Math.max(0, targetXIdx));
  const cz = Math.min(samplesZ - 1, Math.max(0, targetZIdx));

  let maxPos = 0;
  let maxNeg = 0;
  let signedSum = 0;

  const halfW = 3;
  for (let z = Math.max(0, cz - halfW); z <= Math.min(samplesZ - 1, cz + halfW); z++) {
    const v = bScan[z * tracesX + cx];
    if (v > maxPos) maxPos = v;
    if (v < maxNeg) maxNeg = v;
    signedSum += v;
  }

  // Analytic phase estimate using local quadrature derivative
  const prev = bScan[Math.max(0, cz - 1) * tracesX + cx];
  const next = bScan[Math.min(samplesZ - 1, cz + 1) * tracesX + cx];
  const curr = bScan[cz * tracesX + cx];
  const quad = 0.5 * (next - prev);
  const phaseDegrees = Number(((Math.atan2(quad, curr) * 180) / Math.PI).toFixed(1));

  const absNeg = Math.abs(maxNeg);
  const peakAmplitude = Number(Math.max(maxPos, absNeg).toFixed(3));
  const ratioPosNeg = Number((maxPos / Math.max(1e-4, absNeg)).toFixed(2));

  if (peakAmplitude < 0.05) {
    return {
      polarity: 'neutral',
      peakAmplitude,
      phaseDegrees,
      ratioPosNeg,
      interpretationAr: 'طاقة انعكاس ضعيفة — طبقة تربة متجانسة تقريباً.'
    };
  }

  if (absNeg > maxPos * 1.15 || (signedSum < -0.05 && absNeg >= maxPos * 0.9)) {
    return {
      polarity: 'negative_air',
      peakAmplitude,
      phaseDegrees,
      ratioPosNeg,
      interpretationAr: 'انعكاس طور فراغي مميز (انخفاض εr نحو 1) — متوافق مع غرفة، سرداب، قبر، أو أنبوب مفرّغ.'
    };
  }

  return {
    polarity: 'positive_metal_water',
    peakAmplitude,
    phaseDegrees,
    ratioPosNeg,
    interpretationAr: 'انعكاس قوي معكوس الطور (ارتفاع εr أو توصيلية عالية) — متوافق مع معدن، ماء جوفي، أو طبقة موصلة.'
  };
}

/**
 * Levinson-Durbin recursion solver for Toeplitz autocorrelation system R * a = g.
 */
function levinsonDurbin(r: Float64Array, g: Float64Array, m: number): Float64Array {
  const a = new Float64Array(m);
  if (r[0] < 1e-10) return a;
  let e = r[0];
  const temp = new Float64Array(m);

  // Solve symmetric Toeplitz via standard forward elimination on small order m (≤16)
  const M: number[][] = Array.from({ length: m }, (_, i) =>
    Array.from({ length: m }, (_, j) => r[Math.abs(i - j)] + (i === j ? r[0] * 0.05 : 0))
  );
  const b = Array.from(g);
  for (let i = 0; i < m; i++) {
    let piv = i;
    for (let k = i + 1; k < m; k++) if (Math.abs(M[k][i]) > Math.abs(M[piv][i])) piv = k;
    [M[i], M[piv]] = [M[piv], M[i]];
    [b[i], b[piv]] = [b[piv], b[i]];
    const d = Math.abs(M[i][i]) < 1e-12 ? 1e-9 : M[i][i];
    for (let k = i + 1; k < m; k++) {
      const f = M[k][i] / d;
      for (let j = i; j < m; j++) M[k][j] -= f * M[i][j];
      b[k] -= f * b[i];
    }
  }
  for (let i = m - 1; i >= 0; i--) {
    let s = b[i];
    for (let j = i + 1; j < m; j++) s -= M[i][j] * temp[j];
    temp[i] = Math.abs(M[i][i]) > 1e-12 ? s / M[i][i] : 0;
  }
  void e;
  a.set(temp);
  return a;
}

/**
 * 6) Predictive Deconvolution (Wiener / Levinson-Durbin).
 * Suppresses ringing multiples beneath metallic objects, rebar, or buried pipes.
 */
export function predictiveDeconvolution(
  bScan: Float32Array,
  tracesX: number,
  samplesZ: number,
  lagSamples = 4,
  filterOrder = 8
): Float32Array {
  const out = new Float32Array(bScan.length);
  const order = Math.max(2, Math.min(16, filterOrder));
  const lag = Math.max(1, Math.min(12, lagSamples));
  const r = new Float64Array(order + lag + 1);
  const g = new Float64Array(order);

  for (let x = 0; x < tracesX; x++) {
    r.fill(0);
    for (let k = 0; k < r.length; k++) {
      let acc = 0;
      for (let z = k; z < samplesZ; z++) {
        acc += bScan[z * tracesX + x] * bScan[(z - k) * tracesX + x];
      }
      r[k] = acc;
    }
    if (r[0] < 1e-9) continue;
    for (let i = 0; i < order; i++) g[i] = r[i + lag];
    const f = levinsonDurbin(r, g, order);

    for (let z = 0; z < samplesZ; z++) {
      let pred = 0;
      for (let i = 0; i < order; i++) {
        const idx = z - lag - i;
        if (idx >= 0) pred += f[i] * bScan[idx * tracesX + x];
      }
      out[z * tracesX + x] = bScan[z * tracesX + x] - 0.85 * pred;
    }
  }
  return out;
}

/**
 * In-place Radix-2 Cooley-Tukey 1D FFT (for F-K filtering & STFT).
 */
function fft1D(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  // Bit reversal
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (sign * 2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < half; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + half] * curRe - im[i + k + half] * curIm;
        const vIm = re[i + k + half] * curIm + im[i + k + half] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + half] = uRe - vRe;
        im[i + k + half] = uIm - vIm;
        const nRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nRe;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * 7) True 2D F-K (Frequency-Wavenumber) Dip Filter.
 * Transforms B-Scan via 2D FFT, attenuates steep diagonal air-wave/wall/tree dips
 * beyond `maxDipNsPerM`, and transforms back via 2D IFFT.
 */
export function fkDipFilter2D(
  bScan: Float32Array,
  tracesX: number,
  samplesZ: number,
  dxM: number,
  dtNs: number,
  maxDipNsPerM = 14.0
): Float32Array {
  const nX = nextPow2(tracesX);
  const nZ = nextPow2(samplesZ);
  const re = new Float64Array(nX * nZ);
  const im = new Float64Array(nX * nZ);

  for (let z = 0; z < samplesZ; z++) {
    for (let x = 0; x < tracesX; x++) {
      re[z * nX + x] = bScan[z * tracesX + x];
    }
  }

  // Forward FFT along Z (time -> frequency)
  const colRe = new Float64Array(nZ);
  const colIm = new Float64Array(nZ);
  for (let x = 0; x < nX; x++) {
    for (let z = 0; z < nZ; z++) { colRe[z] = re[z * nX + x]; colIm[z] = im[z * nX + x]; }
    fft1D(colRe, colIm, false);
    for (let z = 0; z < nZ; z++) { re[z * nX + x] = colRe[z]; im[z * nX + x] = colIm[z]; }
  }

  // Forward FFT along X (space -> wavenumber)
  const rowRe = new Float64Array(nX);
  const rowIm = new Float64Array(nX);
  for (let z = 0; z < nZ; z++) {
    const off = z * nX;
    for (let x = 0; x < nX; x++) { rowRe[x] = re[off + x]; rowIm[x] = im[off + x]; }
    fft1D(rowRe, rowIm, false);
    for (let x = 0; x < nX; x++) { re[off + x] = rowRe[x]; im[off + x] = rowIm[x]; }
  }

  // Cosine-tapered F-K dip fan mask
  const df = 1 / (nZ * Math.max(0.05, dtNs)); // GHz (cycles/ns)
  const dk = 1 / (nX * Math.max(0.05, dxM));  // cycles/m
  for (let z = 0; z < nZ; z++) {
    const freqIdx = z <= nZ / 2 ? z : z - nZ;
    const f = Math.abs(freqIdx * df);
    for (let x = 0; x < nX; x++) {
      const kIdx = x <= nX / 2 ? x : x - nX;
      const k = Math.abs(kIdx * dk);
      if (f < 1e-6) continue;
      const dip = k / f; // ns/m
      if (dip > maxDipNsPerM) {
        const excess = Math.min(1, (dip - maxDipNsPerM) / (maxDipNsPerM * 0.45));
        const gain = 0.08 + 0.92 * 0.5 * (1 + Math.cos(Math.PI * excess));
        re[z * nX + x] *= gain;
        im[z * nX + x] *= gain;
      }
    }
  }

  // Inverse FFT along X
  for (let z = 0; z < nZ; z++) {
    const off = z * nX;
    for (let x = 0; x < nX; x++) { rowRe[x] = re[off + x]; rowIm[x] = im[off + x]; }
    fft1D(rowRe, rowIm, true);
    for (let x = 0; x < nX; x++) { re[off + x] = rowRe[x]; im[off + x] = rowIm[x]; }
  }

  // Inverse FFT along Z
  for (let x = 0; x < nX; x++) {
    for (let z = 0; z < nZ; z++) { colRe[z] = re[z * nX + x]; colIm[z] = im[z * nX + x]; }
    fft1D(colRe, colIm, true);
    for (let z = 0; z < nZ; z++) { re[z * nX + x] = colRe[z]; im[z * nX + x] = colIm[z]; }
  }

  const out = new Float32Array(bScan.length);
  for (let z = 0; z < samplesZ; z++) {
    for (let x = 0; x < tracesX; x++) {
      out[z * tracesX + x] = re[z * nX + x];
    }
  }
  return out;
}

/**
 * 8) Adaptive Background & Air-Wave Removal.
 * Uses sliding window horizontal background subtraction weighted stronger in the shallow 0–50cm zone.
 */
export function adaptiveBackgroundAirWaveRemoval(
  bScan: Float32Array,
  tracesX: number,
  samplesZ: number,
  airWaveSamples = 8
): Float32Array {
  const out = new Float32Array(bScan.length);
  const halfWin = Math.max(4, Math.min(18, Math.floor(tracesX / 3)));

  for (let z = 0; z < samplesZ; z++) {
    // Stronger removal in direct air-wave zone
    const alpha = z < airWaveSamples ? 0.98 : 0.72;
    for (let x = 0; x < tracesX; x++) {
      let sum = 0;
      let cnt = 0;
      for (let k = Math.max(0, x - halfWin); k <= Math.min(tracesX - 1, x + halfWin); k++) {
        sum += bScan[z * tracesX + k];
        cnt++;
      }
      const bg = cnt > 0 ? sum / cnt : 0;
      out[z * tracesX + x] = bScan[z * tracesX + x] - alpha * bg;
    }
  }
  return out;
}

export interface AttenuationReport {
  alphaDbPerM: number;
  skinDepthM: number;
  effectivePenetrationM: number;
  conductivityEstimateMsM: number;
  severity: 'excellent' | 'moderate' | 'high_loss';
  warningAr: string;
}

/**
 * 9) Attenuation & Skin-Depth Monitor.
 * Estimates α (dB/m) from depth amplitude decay slope and warns if clay/saline soil limits GPR depth.
 */
export function estimateAttenuationAndSkinDepth(
  bScan: Float32Array,
  tracesX: number,
  samplesZ: number,
  dtNs: number,
  velocityMPerNs = 0.1,
  centerFreqMhz = 400
): AttenuationReport {
  const depths: number[] = [];
  const logDb: number[] = [];

  for (let z = Math.max(2, Math.floor(samplesZ * 0.12)); z < Math.floor(samplesZ * 0.9); z++) {
    let rms = 0;
    for (let x = 0; x < tracesX; x++) {
      const v = bScan[z * tracesX + x];
      rms += v * v;
    }
    rms = Math.sqrt(rms / Math.max(1, tracesX));
    if (rms < 1e-6) continue;
    const dM = 0.5 * z * dtNs * velocityMPerNs;
    depths.push(dM);
    logDb.push(20 * Math.log10(rms));
  }

  let alpha = 3.2;
  if (depths.length >= 4) {
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < depths.length; i++) {
      sx += depths[i]; sy += logDb[i]; sxx += depths[i] * depths[i]; sxy += depths[i] * logDb[i];
    }
    const n = depths.length;
    const den = n * sxx - sx * sx;
    const slope = den !== 0 ? (n * sxy - sx * sy) / den : -3.2;
    alpha = Math.min(28, Math.max(0.6, -slope));
  }

  // Skin depth δ ≈ 8.686 / α (one-way)
  const skinDepthM = Number((8.686 / alpha).toFixed(2));
  const freqFactor = 400 / Math.max(50, centerFreqMhz);
  const effectivePenetrationM = Number(Math.min(22, Math.max(0.6, (22 / alpha) * Math.sqrt(freqFactor))).toFixed(2));
  const conductivityEstimateMsM = Number(Math.max(1, alpha * 3.8).toFixed(1));

  const severity = alpha < 4.5 ? 'excellent' : alpha < 9.5 ? 'moderate' : 'high_loss';
  const warningAr =
    severity === 'excellent'
      ? 'توهين منخفض — التربة ممتازة لاختراق الرادار الأرضي (GPR).'
      : severity === 'moderate'
      ? 'توهين متوسط — يُوصى بتفعيل SEC Gain أو هوائي بتردد أقل للوصول لأعماق أكبر.'
      : 'تنبيه: توهين مرتفع جداً (تربة طينية/مالحة)! اعتمد على ERT لأن الرادار يفقد الطاقة بسرعة.';

  return {
    alphaDbPerM: Number(alpha.toFixed(2)),
    skinDepthM,
    effectivePenetrationM,
    conductivityEstimateMsM,
    severity,
    warningAr
  };
}

export interface STFTSpectrogramResult {
  frames: number;
  freqBins: number;
  maxFreqMhz: number;
  maxTimeNs: number;
  power: Float32Array; // normalized 0..1 [frame * freqBins + bin]
}

/**
 * 10) STFT Spectrogram (Depth vs Frequency Time-Frequency Analysis).
 * Highlights zones absorbing high frequencies (wet clay, water pockets, damp cavities).
 */
export function computeSTFTSpectrogram(
  trace: Float32Array,
  dtNs: number,
  windowSize = 16,
  hopSize = 4
): STFTSpectrogramResult {
  const win = nextPow2(Math.max(8, Math.min(64, windowSize)));
  const hop = Math.max(1, hopSize);
  const freqBins = win >> 1;
  const frames = Math.max(1, Math.floor((trace.length - win) / hop) + 1);
  const power = new Float32Array(frames * freqBins);
  const re = new Float64Array(win);
  const im = new Float64Array(win);

  let maxP = 1e-6;
  for (let f = 0; f < frames; f++) {
    const start = f * hop;
    for (let i = 0; i < win; i++) {
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (win - 1)));
      re[i] = (trace[start + i] ?? 0) * hann;
      im[i] = 0;
    }
    fft1D(re, im, false);
    for (let b = 0; b < freqBins; b++) {
      const mag = Math.hypot(re[b], im[b]);
      power[f * freqBins + b] = mag;
      if (mag > maxP) maxP = mag;
    }
  }
  for (let i = 0; i < power.length; i++) power[i] /= maxP;

  const fsMhz = 1000 / Math.max(0.05, dtNs);
  return {
    frames,
    freqBins,
    maxFreqMhz: Number((fsMhz * 0.5).toFixed(0)),
    maxTimeNs: Number((trace.length * dtNs).toFixed(1)),
    power
  };
}
