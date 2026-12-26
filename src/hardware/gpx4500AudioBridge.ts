/**
 * wahidgold9 3D — Minelab GPX 4500 & Pro Series Live Audio-to-3D Bridge
 * Pure Web Audio API DSP engine + unit-testable signal math, Threshold calibration,
 * Clipping/Overload Guard, Coil-aware 2D/3D grid builder, Joint ERT fusion, and CSV export.
 *
 * SCIENTIFIC HONESTY:
 * Audio Bridge readings represent Audio Signal Anomaly intensity (ΔdB / ΔHz / 0..100)
 * relative to the calibrated Threshold hum — NOT direct GPR depth or 6-channel τ decay.
 */

import { VoxelGrid3D } from '../types/geophysics';
import { interpolateIDW, Point2DValue } from '../engine/dsp/interpolation';
import { JointInversionSummary, runJointInversion3D } from '../engine/jointInversion';
import { getMinelabProfile, MinelabModelId } from './minelabSuite';

export const CLIPPING_THRESHOLD = 0.98;
export const CLIPPING_WARNING_AR =
  'الإشارة مشبّعة — خفّض Volume Limit في GPX 4500 أو استخدم كابل Attenuator';

export interface AudioThresholdBaseline {
  baselineRmsDb: number;
  baselinePitchHz: number;
  noiseFloorDb: number;
  sampleCount: number;
  calibratedAt: number;
}

export interface AudioTelemetryFrame {
  currentRms: number;
  currentRmsDb: number;
  currentPitchHz: number;
  peak: number;
  isClipping: boolean;
  clippingWarningAr: string | null;
  deltaDb: number;
  deltaPitchHz: number;
  toneDirection: 'rising' | 'falling' | 'steady';
  rawAnomaly: number;       // 0..100
  emaAnomaly: number;       // 0..100 smoothed
  peakHoldAnomaly: number;  // 0..100 latched max within current square
  waveformPreview: number[]; // downsampled time-domain (-1..1) for scope
  spectrumBars: number[];   // 0..1 normalized spectrum bars
  timestamp: number;
}

export interface MinelabAudioScanPoint {
  col: number;
  row: number;
  x: number;
  y: number;
  lat: number;
  lon: number;
  deltaDb: number;
  deltaHz: number;
  anomalyScore: number; // 0..100
  peakHold: number;     // 0..100
  toneDirection: 'rising' | 'falling' | 'steady';
  coilType: string;
  modelId: MinelabModelId;
  timestamp: number;
}

export interface AudioInputDeviceInfo {
  deviceId: string;
  label: string;
}

const DEFAULT_BASELINE: AudioThresholdBaseline = {
  baselineRmsDb: -32,
  baselinePitchHz: 320,
  noiseFloorDb: -30,
  sampleCount: 0,
  calibratedAt: 0
};

/**
 * Computes RMS amplitude, RMS in dBFS, absolute peak, and clipping guard status.
 */
export function computeRmsAndPeak(samples: Float32Array): {
  rms: number;
  rmsDb: number;
  peak: number;
  isClipping: boolean;
} {
  if (samples.length === 0) {
    return { rms: 0, rmsDb: -120, peak: 0, isClipping: false };
  }
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sumSq += v * v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  const rmsDb = 20 * Math.log10(Math.max(rms, 1e-6));
  return {
    rms,
    rmsDb,
    peak,
    isClipping: peak >= CLIPPING_THRESHOLD
  };
}

/**
 * DC-removed normalized autocorrelation pitch estimator (80 Hz .. 2400 Hz)
 * with parabolic interpolation around the peak lag.
 */
export function estimatePitchHz(samples: Float32Array, sampleRate: number): number {
  const n = samples.length;
  if (n < 64 || sampleRate <= 0) return 0;

  let mean = 0;
  for (let i = 0; i < n; i++) mean += samples[i];
  mean /= n;

  let energy = 0;
  for (let i = 0; i < n; i++) {
    const d = samples[i] - mean;
    energy += d * d;
  }
  const rms = Math.sqrt(energy / n);
  if (rms < 0.002) return 0; // silence / flat signal

  const minLag = Math.max(2, Math.floor(sampleRate / 2400));
  const maxLag = Math.min(Math.floor(n / 2) - 1, Math.floor(sampleRate / 80));
  if (maxLag <= minLag + 2) return 0;

  const corr = new Float32Array(maxLag + 2);
  let maxVal = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let normA = 0;
    let normB = 0;
    const limit = n - lag;
    for (let i = 0; i < limit; i++) {
      const a = samples[i] - mean;
      const b = samples[i + lag] - mean;
      sum += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    const val = denom > 1e-12 ? sum / denom : 0;
    corr[lag] = val;
    if (val > maxVal) maxVal = val;
  }

  if (maxVal < 0.25) return 0;

  // Choose the FIRST significant local peak (>= 0.85 * maxVal) to avoid octave-halving errors
  const peakGate = Math.max(0.25, maxVal * 0.85);
  let bestLag = -1;
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (corr[lag] >= peakGate && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
      bestLag = lag;
      break;
    }
  }
  if (bestLag < 0) return 0;

  // Parabolic interpolation around bestLag
  const c0 = bestLag > minLag ? corr[bestLag - 1] : corr[bestLag];
  const c1 = corr[bestLag];
  const c2 = bestLag < maxLag ? corr[bestLag + 1] : corr[bestLag];
  const denom = 2 * (c0 - 2 * c1 + c2);
  const shift = Math.abs(denom) > 1e-9 ? (c0 - c2) / denom : 0;
  const refinedLag = Math.max(minLag, Math.min(maxLag, bestLag + shift));

  return Number((sampleRate / refinedLag).toFixed(1));
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const s = vals.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) * 0.5 : s[mid];
}

/**
 * Calibrates clean-ground Threshold hum baseline over collected frames (typically 3 seconds).
 */
export function calibrateThresholdBaseline(
  frames: Float32Array[],
  sampleRate: number
): AudioThresholdBaseline {
  if (frames.length === 0) return { ...DEFAULT_BASELINE, calibratedAt: Date.now() };
  const dbs: number[] = [];
  const pitches: number[] = [];

  for (const frame of frames) {
    const { rmsDb } = computeRmsAndPeak(frame);
    if (Number.isFinite(rmsDb) && rmsDb > -110) dbs.push(rmsDb);
    const p = estimatePitchHz(frame, sampleRate);
    if (p >= 60 && p <= 2500) pitches.push(p);
  }

  const baseDb = dbs.length > 0 ? median(dbs) : DEFAULT_BASELINE.baselineRmsDb;
  const basePitch = pitches.length > 0 ? median(pitches) : 0;
  const p75 = dbs.length > 0
    ? dbs.slice().sort((a, b) => a - b)[Math.floor((dbs.length - 1) * 0.75)]
    : baseDb + 1.5;

  return {
    baselineRmsDb: Number(baseDb.toFixed(2)),
    baselinePitchHz: Number(basePitch.toFixed(1)),
    noiseFloorDb: Number(Math.max(baseDb + 0.8, p75).toFixed(2)),
    sampleCount: frames.length,
    calibratedAt: Date.now()
  };
}

/**
 * Analyzes one time-domain audio frame against the calibrated Threshold baseline.
 */
export function analyzeAudioFrame(
  samples: Float32Array,
  sampleRate: number,
  baseline: AudioThresholdBaseline,
  prevEma: number,
  emaAlpha = 0.28,
  prevPeakHold = 0,
  spectrumBins: number[] = []
): AudioTelemetryFrame {
  const { rms, rmsDb, peak, isClipping } = computeRmsAndPeak(samples);
  const currentPitchHz = estimatePitchHz(samples, sampleRate);
  const deltaDb = rmsDb - baseline.baselineRmsDb;
  const deltaPitchHz =
    baseline.baselinePitchHz > 0 && currentPitchHz > 0
      ? currentPitchHz - baseline.baselinePitchHz
      : 0;

  const toneDirection: AudioTelemetryFrame['toneDirection'] =
    deltaPitchHz > 18 ? 'rising' : deltaPitchHz < -18 ? 'falling' : 'steady';

  // Anomaly Index (0..100): positive loudness rise above threshold + pitch shift contribution
  const dbAboveGate = Math.max(0, deltaDb - 1.0);
  const dbScore = Math.min(82, (dbAboveGate / 18.0) * 80.0);
  const pitchAboveGate = Math.max(0, Math.abs(deltaPitchHz) - 15);
  const pitchScore = Math.min(35, (pitchAboveGate / 160.0) * 35.0);
  const rawAnomaly = Number(Math.max(0, Math.min(100, dbScore + pitchScore)).toFixed(1));

  const alpha = Math.max(0.05, Math.min(1, emaAlpha));
  const emaAnomaly = Number((prevEma * (1 - alpha) + rawAnomaly * alpha).toFixed(1));
  const peakHoldAnomaly = Number(Math.max(prevPeakHold, rawAnomaly).toFixed(1));

  // Downsample 96 waveform samples for crisp Oscilloscope rendering
  const previewLen = 96;
  const waveformPreview: number[] = [];
  if (samples.length > 0) {
    const step = Math.max(1, samples.length / previewLen);
    for (let i = 0; i < previewLen; i++) {
      const idx = Math.min(samples.length - 1, Math.floor(i * step));
      waveformPreview.push(samples[idx]);
    }
  }

  return {
    currentRms: Number(rms.toFixed(5)),
    currentRmsDb: Number(rmsDb.toFixed(2)),
    currentPitchHz: Number(currentPitchHz.toFixed(1)),
    peak: Number(peak.toFixed(3)),
    isClipping,
    clippingWarningAr: isClipping ? CLIPPING_WARNING_AR : null,
    deltaDb: Number(deltaDb.toFixed(2)),
    deltaPitchHz: Number(deltaPitchHz.toFixed(1)),
    toneDirection,
    rawAnomaly,
    emaAnomaly,
    peakHoldAnomaly,
    waveformPreview,
    spectrumBars: spectrumBins,
    timestamp: Date.now()
  };
}

/**
 * Builds a 2D/3D Audio Anomaly Heatmap VoxelGrid3D from walked Minelab points.
 * Coil geometry adjusts relative lateral footprint and visualization depth envelope.
 * Resistivity remains neutral (120 Ohm*m) so audio data never fakes GPR/ERT cavities.
 */
export function buildVoxelGridFromAudioGrid(
  points: MinelabAudioScanPoint[],
  cols: number,
  rows: number,
  stepM: number,
  coilType: string,
  modelId: MinelabModelId = 'gpx4500',
  nx = 24,
  ny = 24,
  nz = 16
): VoxelGrid3D {
  const profile = getMinelabProfile(modelId);
  const coil = profile.coils.find((c) => c.id === coilType) ?? profile.coils[0];
  const sizeX = Math.max(4, cols * stepM);
  const sizeY = Math.max(4, rows * stepM);
  const sizeZ = Math.max(2.0, Number((2.0 * coil.depthFactor).toFixed(2)));
  const total = nx * ny * nz;

  const voidField = new Float32Array(total);
  const metalField = new Float32Array(total);
  const ferrousField = new Float32Array(total);
  const ipField = new Float32Array(total);
  const waterField = new Float32Array(total);
  const resistivityOhmM = new Float32Array(total);
  const fusedField = new Float32Array(total);
  resistivityOhmM.fill(120);

  if (points.length === 0) {
    return {
      nx, ny, nz, sizeX, sizeY, sizeZ,
      originGps: { lat: 33.5321, lon: -7.5844 },
      topography2D: new Float32Array(nx * ny),
      voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField
    };
  }

  const originLat = points.find((p) => p.lat !== 0)?.lat ?? 33.5321;
  const originLon = points.find((p) => p.lon !== 0)?.lon ?? -7.5844;

  const power = Math.max(1.6, 2.8 - coil.footprintM * 2.0); // larger coils spread smoothly wider
  const anomPts: Point2DValue[] = points.map((p) => ({
    x: p.x,
    y: p.y,
    value: Math.max(0, Math.min(1, p.anomalyScore / 100))
  }));
  const fePts: Point2DValue[] = points.map((p) => ({
    x: p.x,
    y: p.y,
    // Audio pitch falling gives only a weak ferrous hint — never a definitive ID!
    value: p.toneDirection === 'falling' ? 0.65 : p.toneDirection === 'rising' ? 0.12 : 0.25
  }));

  const anom2D = interpolateIDW(anomPts, nx, ny, sizeX, sizeY, power);
  const fe2D = interpolateIDW(fePts, nx, ny, sizeX, sizeY, 2.0);
  const dz = sizeZ / Math.max(1, nz - 1);

  for (let z = 0; z < nz; z++) {
    const pz = z * dz;
    for (let i = 0; i < nx * ny; i++) {
      const a = Math.max(0, Math.min(1, anom2D[i]));
      // Larger coil + stronger anomaly maps slightly deeper relatively (heuristic display only)
      const relCenterZ = sizeZ * (0.28 + a * 0.34);
      const sigmaZ = Math.max(0.28, sizeZ * (0.14 + coil.footprintM * 0.18));
      const kz = Math.exp(-0.5 * ((pz - relCenterZ) / sigmaZ) ** 2);
      const mVal = Math.min(1, a * kz * 1.12);
      const idx = z * nx * ny + i;
      metalField[idx] = mVal;
      ferrousField[idx] = fe2D[i];
      fusedField[idx] = mVal;
    }
  }

  return {
    nx, ny, nz, sizeX, sizeY, sizeZ,
    originGps: { lat: originLat, lon: originLon },
    topography2D: new Float32Array(nx * ny),
    voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField
  };
}

/**
 * Fuses Minelab GPX 4500 / Pro Series audio anomaly points as a confirmation layer
 * on top of an existing ESP32 ERT Pro 3D grid inside the Joint Inversion engine.
 */
export function fuseMinelabAudioWithERT(
  ertGrid: VoxelGrid3D,
  audioPoints: MinelabAudioScanPoint[]
): {
  fusedGrid: VoxelGrid3D;
  jointSummary: JointInversionSummary;
  overlapCount: number;
} {
  const { nx, ny, nz, sizeX, sizeY, sizeZ } = ertGrid;
  const total = nx * ny * nz;
  const metalField = new Float32Array(ertGrid.metalField);
  const ferrousField = new Float32Array(ertGrid.ferrousField);
  const fusedField = new Float32Array(ertGrid.fusedField);

  let overlapCount = 0;
  if (audioPoints.length > 0) {
    const dx = sizeX / Math.max(1, nx - 1);
    const dy = sizeY / Math.max(1, ny - 1);
    const dz = sizeZ / Math.max(1, nz - 1);

    for (const pt of audioPoints) {
      const aNorm = Math.max(0, Math.min(1, pt.anomalyScore / 100));
      if (aNorm < 0.12) continue;

      const cx = Math.max(0, Math.min(sizeX, pt.x));
      const cy = Math.max(0, Math.min(sizeY, pt.y));
      const feHint = pt.toneDirection === 'falling' ? 0.65 : 0.1;

      let touchedVoid = false;
      for (let z = 0; z < nz; z++) {
        const pz = z * dz;
        const kz = Math.exp(-0.5 * ((pz - sizeZ * 0.42) / Math.max(0.6, sizeZ * 0.28)) ** 2);
        for (let y = 0; y < ny; y++) {
          const py = y * dy;
          for (let x = 0; x < nx; x++) {
            const px = x * dx;
            const d = Math.hypot(px - cx, py - cy);
            if (d > 1.8) continue;
            const kxy = Math.exp(-0.5 * (d / 0.85) ** 2);
            const boost = aNorm * kxy * kz;
            const idx = z * nx * ny + y * nx + x;
            if (boost > 0.18 && ertGrid.voidField[idx] >= 0.3) touchedVoid = true;
            if (boost > metalField[idx]) {
              metalField[idx] = Math.min(1, boost);
              ferrousField[idx] = feHint;
            }
            const synergy = ertGrid.voidField[idx] >= 0.3 && metalField[idx] >= 0.3 && ferrousField[idx] < 0.45 ? 0.2 : 0;
            fusedField[idx] = Math.min(
              1,
              Math.max(ertGrid.voidField[idx], metalField[idx], ertGrid.waterField[idx] * 0.85, ertGrid.ipField[idx] * 0.85) + synergy
            );
          }
        }
      }
      if (touchedVoid) overlapCount++;
    }
  }

  const fusedGrid: VoxelGrid3D = {
    ...ertGrid,
    metalField,
    ferrousField,
    fusedField
  };
  const jointSummary = runJointInversion3D(fusedGrid, 'negative_air');
  return { fusedGrid, jointSummary, overlapCount };
}

/**
 * Exports Minelab Audio Bridge scan points as CSV with optional SHA-256 integrity header.
 */
export function exportMinelabAudioCsv(
  points: MinelabAudioScanPoint[],
  sha256Seal?: string
): string {
  const lines: string[] = [
    '# wahidgold9 3D — Minelab Live Audio-to-3D Anomaly Export (Audio Signal Heatmap — Not Direct GPR Depth)'
  ];
  if (sha256Seal) lines.push(`# SHA-256: ${sha256Seal}`);
  lines.push('X,Y,Lat,Lon,Delta_dB,Delta_Hz,Anomaly_Score,Coil_Type,Model,Tone_Direction,Timestamp');
  for (const p of points) {
    const safeCoil = `"${p.coilType.replace(/"/g, '""')}"`;
    lines.push(
      `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.lat.toFixed(6)},${p.lon.toFixed(6)},${p.deltaDb.toFixed(2)},${p.deltaHz.toFixed(1)},${p.anomalyScore.toFixed(1)},${safeCoil},${p.modelId},${p.toneDirection},${p.timestamp}`
    );
  }
  return lines.join('\n') + '\n';
}

/**
 * Browser Web Audio API Live Bridge + Internal OscillatorNode Simulator
 * for Minelab GPX 4500 and the complete Minelab Pro Series.
 */
export class Gpx4500AudioBridge {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;

  // Internal Simulator nodes
  private simOsc: OscillatorNode | null = null;
  private simGain: GainNode | null = null;
  private simMonitorGain: GainNode | null = null;
  private simBaseHz = 320;
  private simSweepTimer: number | null = null;
  private simTargetResetTimer: number | null = null;
  private simOverloadActive = false;

  private baseline: AudioThresholdBaseline = { ...DEFAULT_BASELINE };
  private emaAnomaly = 0;
  private peakHoldAnomaly = 0;
  private latestFrame: AudioTelemetryFrame | null = null;
  private rafId: number | null = null;
  private running = false;
  private isSim = false;
  private calibrating = false;
  private calFrames: Float32Array[] = [];
  private onFrame?: (frame: AudioTelemetryFrame) => void;

  // Explicit ArrayBuffer-backed typed arrays for TS 5.7 DOM strictness
  private timeBuf: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(2048 * 4));
  private freqBuf: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(1024));

  constructor(onFrame?: (frame: AudioTelemetryFrame) => void) {
    this.onFrame = onFrame;
  }

  static isSupported(): boolean {
    return typeof window !== 'undefined' && Boolean(
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    );
  }

  static async listAudioInputs(): Promise<AudioInputDeviceInfo[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `مدخل صوت / ميكروفون ${idx + 1}`
        }));
    } catch {
      return [];
    }
  }

  private ensureContext(): AudioContext {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('متصفحك لا يدعم Web Audio API.');
    }
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  async startLiveInput(deviceId?: string): Promise<void> {
    this.stop();
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'الميكروفون غير متاح على هذا الرابط. على الهاتف/iPhone افتح التطبيق عبر HTTPS المحلي (setup_local_https.bat) أو أونلاين.'
      );
    }

    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') await ctx.resume();

    const constraints: MediaStreamConstraints = {
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.2;
    source.connect(analyser);

    this.stream = stream;
    this.sourceNode = source;
    this.analyser = analyser;
    this.timeBuf = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    this.freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.running = true;
    this.isSim = false;
    this.emaAnomaly = 0;
    this.peakHoldAnomaly = 0;
    this.startLoop();
  }

  async startSimulator(baseFreqHz = 320, monitorSpeaker = false): Promise<void> {
    this.stop();
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') await ctx.resume();

    this.simBaseHz = baseFreqHz;
    this.simOverloadActive = false;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = baseFreqHz;

    const gain = ctx.createGain();
    gain.gain.value = 0.035; // steady clean-ground GPX 4500 threshold hum

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.18;

    const monitor = ctx.createGain();
    monitor.gain.value = monitorSpeaker ? 0.12 : 0.0;

    osc.connect(gain);
    gain.connect(analyser);
    gain.connect(monitor);
    monitor.connect(ctx.destination);
    osc.start();

    this.simOsc = osc;
    this.simGain = gain;
    this.simMonitorGain = monitor;
    this.analyser = analyser;
    this.timeBuf = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    this.freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    // Pre-calibrate baseline matching the oscillator threshold hum immediately
    this.baseline = {
      baselineRmsDb: -32.1,
      baselinePitchHz: baseFreqHz,
      noiseFloorDb: -30.5,
      sampleCount: 30,
      calibratedAt: Date.now()
    };

    this.running = true;
    this.isSim = true;
    this.emaAnomaly = 0;
    this.peakHoldAnomaly = 0;
    this.startLoop();
  }

  setMonitorSpeaker(on: boolean): void {
    if (this.simMonitorGain && this.ctx) {
      this.simMonitorGain.gain.setTargetAtTime(on ? 0.12 : 0.0, this.ctx.currentTime, 0.05);
    }
  }

  triggerSimTarget(kind: 'deep' | 'shallow' | 'ferrous' | 'overload'): void {
    if (!this.isSim || !this.simOsc || !this.simGain || !this.ctx) return;
    if (this.simTargetResetTimer !== null) {
      window.clearTimeout(this.simTargetResetTimer);
      this.simTargetResetTimer = null;
    }

    const now = this.ctx.currentTime;
    this.simOverloadActive = kind === 'overload';

    if (kind === 'deep') {
      // Soft rising deep non-ferrous tone (classic GPX 4500 Audio Type: Deep)
      this.simOsc.frequency.setTargetAtTime(this.simBaseHz + 95, now, 0.18);
      this.simGain.gain.setTargetAtTime(0.16, now, 0.18);
    } else if (kind === 'shallow') {
      // Strong sharp high-rising response
      this.simOsc.frequency.setTargetAtTime(this.simBaseHz + 260, now, 0.04);
      this.simGain.gain.setTargetAtTime(0.45, now, 0.04);
    } else if (kind === 'ferrous') {
      // Falling pitch drop characteristic
      this.simOsc.frequency.setTargetAtTime(Math.max(110, this.simBaseHz - 135), now, 0.06);
      this.simGain.gain.setTargetAtTime(0.32, now, 0.06);
    } else {
      // Overload / Clipping Guard test
      this.simOsc.frequency.setTargetAtTime(this.simBaseHz + 340, now, 0.02);
      this.simGain.gain.setTargetAtTime(1.0, now, 0.02);
    }

    this.simTargetResetTimer = window.setTimeout(() => {
      if (!this.simOsc || !this.simGain || !this.ctx) return;
      const t = this.ctx.currentTime;
      this.simOverloadActive = false;
      this.simOsc.frequency.setTargetAtTime(this.simBaseHz, t, 0.15);
      this.simGain.gain.setTargetAtTime(0.035, t, 0.15);
    }, kind === 'deep' ? 1600 : 1100);
  }

  setSimAutoSweep(enabled: boolean): void {
    if (this.simSweepTimer !== null) {
      window.clearInterval(this.simSweepTimer);
      this.simSweepTimer = null;
    }
    if (!enabled || !this.isSim) return;
    const seq: Array<'deep' | 'shallow' | 'ferrous'> = ['deep', 'shallow', 'ferrous', 'deep'];
    let i = 0;
    this.simSweepTimer = window.setInterval(() => {
      this.triggerSimTarget(seq[i % seq.length]);
      i++;
    }, 2400);
  }

  async startCalibration(
    durationMs = 3000,
    onProgress?: (pct: number) => void
  ): Promise<AudioThresholdBaseline> {
    if (!this.running || !this.ctx) {
      throw new Error('شغّل الإدخال الصوتي الحي أو المحاكي أولاً قبل المعايرة.');
    }
    this.calFrames = [];
    this.calibrating = true;
    const start = Date.now();

    return new Promise((resolve) => {
      const iv = window.setInterval(() => {
        const elapsed = Date.now() - start;
        const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
        onProgress?.(pct);
        if (elapsed >= durationMs) {
          window.clearInterval(iv);
          this.calibrating = false;
          const calibrated = calibrateThresholdBaseline(
            this.calFrames,
            this.ctx?.sampleRate ?? 48000
          );
          this.baseline = calibrated;
          this.emaAnomaly = 0;
          this.peakHoldAnomaly = 0;
          resolve(calibrated);
        }
      }, 100);
    });
  }

  resetPeakHold(): void {
    this.peakHoldAnomaly = 0;
    if (this.latestFrame) {
      this.latestFrame = { ...this.latestFrame, peakHoldAnomaly: 0 };
      this.onFrame?.(this.latestFrame);
    }
  }

  getLatestFrame(): AudioTelemetryFrame | null {
    return this.latestFrame;
  }

  getBaseline(): AudioThresholdBaseline {
    return this.baseline;
  }

  isRunning(): boolean {
    return this.running;
  }

  isSimulatorMode(): boolean {
    return this.isSim;
  }

  stop(): void {
    this.running = false;
    this.calibrating = false;
    this.calFrames = [];

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.simSweepTimer !== null) {
      window.clearInterval(this.simSweepTimer);
      this.simSweepTimer = null;
    }
    if (this.simTargetResetTimer !== null) {
      window.clearTimeout(this.simTargetResetTimer);
      this.simTargetResetTimer = null;
    }
    try {
      this.simOsc?.stop();
    } catch {
      // already stopped
    }
    this.simOsc = null;
    this.simGain = null;
    this.simMonitorGain = null;
    this.sourceNode?.disconnect();
    this.sourceNode = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    this.analyser = null;
  }

  private startLoop(): void {
    let lastEmit = 0;
    const tick = (ts: number) => {
      if (!this.running || !this.analyser || !this.ctx) return;

      this.analyser.getFloatTimeDomainData(this.timeBuf);
      this.analyser.getByteFrequencyData(this.freqBuf);

      if (this.calibrating) {
        // Clone sample frame for 3-second median calibration
        this.calFrames.push(new Float32Array(this.timeBuf));
      }

      if (ts - lastEmit >= 55) {
        lastEmit = ts;
        // Inject exact clipped waveform peak during simulator overload test
        const activeSamples = this.simOverloadActive
          ? this.timeBuf.map((v) => Math.max(-1, Math.min(1, v * 1.45 || 0.99)))
          : this.timeBuf;

        // 24 normalized spectrum bars spanning low-to-mid detector frequencies
        const bars: number[] = [];
        const binStep = Math.max(1, Math.floor(140 / 24));
        for (let b = 0; b < 24; b++) {
          let sum = 0;
          const start = b * binStep;
          for (let k = 0; k < binStep && start + k < this.freqBuf.length; k++) {
            sum += this.freqBuf[start + k];
          }
          bars.push(Number(((sum / binStep) / 255).toFixed(3)));
        }

        const frame = analyzeAudioFrame(
          activeSamples,
          this.ctx.sampleRate,
          this.baseline,
          this.emaAnomaly,
          0.28,
          this.peakHoldAnomaly,
          bars
        );
        this.emaAnomaly = frame.emaAnomaly;
        this.peakHoldAnomaly = frame.peakHoldAnomaly;
        this.latestFrame = frame;
        this.onFrame?.(frame);
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
