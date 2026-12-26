import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  FlaskConical,
  MapPin,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  Zap
} from 'lucide-react';
import { ERTReading, GPRVolume, Target3D, VoxelGrid3D } from '../types/geophysics';
import { sampleColormap } from '../engine/colormaps';
import { autoFitHyperbolaVelocity, computeCMPWARRSemblance } from '../engine/velocityAnalysis';
import {
  adaptiveBackgroundAirWaveRemoval,
  analyzePolarityPhase,
  autoTimeZeroSnap,
  computeSTFTSpectrogram,
  estimateAttenuationAndSkinDepth,
  fkDipFilter2D,
  predictiveDeconvolution
} from '../engine/gprAdvancedDsp';
import { runJointInversion3D } from '../engine/jointInversion';
import { computeContactResistanceMap } from '../engine/dsp/ertInversion';
import { runFDTD2DSimulation } from '../engine/fdtdSimulator';
import {
  auditRfiNoiseFloor,
  calibrateOdometer,
  checkTraceIntegrity,
  DEFAULT_SOIL_PROFILES,
  fuseImuTiltAndHeading,
  GeoMarker,
  SoilProfile
} from '../engine/fieldQuality';
import { DualFrequencyGPRResult } from '../importers/top4GprParsers';
import { RtkGnssFix } from '../importers/worldDevicesParsers';

interface ProToolsHubModalProps {
  open: boolean;
  onClose: () => void;
  grid: VoxelGrid3D;
  targets: Target3D[];
  gprVolume?: GPRVolume;
  dualFreqGpr?: DualFrequencyGPRResult;
  ertReadings: ERTReading[];
  rtkFix?: RtkGnssFix | null;
  sha256Seal?: string | null;
  geoMarkers: GeoMarker[];
  onAddMarker: (m: GeoMarker) => void;
  onDeleteMarker: (id: string) => void;
  onApplySoilProfile: (p: SoilProfile) => void;
}

export const ProToolsHubModal: React.FC<ProToolsHubModalProps> = ({
  open,
  onClose,
  grid,
  gprVolume,
  dualFreqGpr,
  ertReadings,
  rtkFix,
  sha256Seal,
  geoMarkers,
  onAddMarker,
  onDeleteMarker,
  onApplySoilProfile
}) => {
  const [tab, setTab] = useState<'dsp' | 'fdtd' | 'dualfreq' | 'joint' | 'field'>('dsp');
  const [dspMode, setDspMode] = useState<'raw' | 'timezero' | 'deconv' | 'fk' | 'airwave'>('raw');
  const [syncX, setSyncX] = useState(0.5);

  // FDTD state
  const [fdtdTarget, setFdtdTarget] = useState<'void' | 'metal' | 'pipe' | 'water'>('void');
  const [fdtdEps, setFdtdEps] = useState(9);
  const [fdtdDepth, setFdtdDepth] = useState(2.2);

  // Field quality inputs
  const [odoTicks, setOdoTicks] = useState(1250);
  const [odoDist, setOdoDist] = useState(5.0);
  const [imuPitch, setImuPitch] = useState(6);
  const [imuRoll, setImuRoll] = useState(2);
  const [markerTitle, setMarkerTitle] = useState('');
  const [markerNote, setMarkerNote] = useState('');

  const gprCanvasRef = useRef<HTMLCanvasElement>(null);
  const stftCanvasRef = useRef<HTMLCanvasElement>(null);
  const fdtdCanvasRef = useRef<HTMLCanvasElement>(null);
  const dfLowRef = useRef<HTMLCanvasElement>(null);
  const dfHighRef = useRef<HTMLCanvasElement>(null);

  const activeGpr = gprVolume;

  const dspProcessed = useMemo(() => {
    if (!activeGpr) return null;
    const { rawSliceXZ, tracesX, samplesZ, sizeX, dtNs } = activeGpr;
    if (dspMode === 'timezero') return autoTimeZeroSnap(rawSliceXZ, tracesX, samplesZ).aligned;
    if (dspMode === 'deconv') return predictiveDeconvolution(rawSliceXZ, tracesX, samplesZ, 4, 8);
    if (dspMode === 'fk') return fkDipFilter2D(rawSliceXZ, tracesX, samplesZ, sizeX / Math.max(1, tracesX - 1), dtNs, 14);
    if (dspMode === 'airwave') return adaptiveBackgroundAirWaveRemoval(rawSliceXZ, tracesX, samplesZ, 8);
    return rawSliceXZ;
  }, [activeGpr, dspMode]);

  const velFit = useMemo(() => {
    if (!activeGpr) return null;
    return autoFitHyperbolaVelocity(activeGpr.rawSliceXZ, activeGpr.tracesX, activeGpr.samplesZ, activeGpr.sizeX, activeGpr.dtNs);
  }, [activeGpr]);

  const polarity = useMemo(() => {
    if (!activeGpr) return null;
    return analyzePolarityPhase(activeGpr.rawSliceXZ, activeGpr.tracesX, activeGpr.samplesZ, Math.floor(activeGpr.tracesX / 2), Math.floor(activeGpr.samplesZ * 0.42));
  }, [activeGpr]);

  const atten = useMemo(() => {
    if (!activeGpr) return null;
    return estimateAttenuationAndSkinDepth(activeGpr.rawSliceXZ, activeGpr.tracesX, activeGpr.samplesZ, activeGpr.dtNs, activeGpr.velocityMPerNs, 400);
  }, [activeGpr]);

  const joint = useMemo(() => runJointInversion3D(grid, polarity?.polarity ?? 'neutral'), [grid, polarity]);
  const contactMap = useMemo(() => computeContactResistanceMap(ertReadings), [ertReadings]);

  const fdtdResult = useMemo(() => {
    if (!open || tab !== 'fdtd') return null;
    return runFDTD2DSimulation({
      soilEpsilonR: fdtdEps,
      soilSigmaMsM: fdtdEps > 15 ? 25 : 4,
      targetKind: fdtdTarget,
      targetDepthM: fdtdDepth,
      targetRadiusM: 0.55,
      sizeX: 10,
      maxDepthM: 5,
      txPositionsCount: 18
    });
  }, [open, tab, fdtdEps, fdtdTarget, fdtdDepth]);

  const cmpDemo = useMemo(() => {
    if (!activeGpr) return null;
    const offsets = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
    const sz = 40;
    const tr = new Float32Array(offsets.length * sz);
    offsets.forEach((off, i) => {
      const t = Math.sqrt(18 * 18 + (off / 0.1) ** 2);
      const iz = Math.round(t / 1.0);
      if (iz < sz) tr[i * sz + iz] = 1.0;
    });
    return computeCMPWARRSemblance(tr, offsets, sz, 1.0, 0.06, 0.16, 20);
  }, [activeGpr]);

  // Draw GPR DSP Canvas
  useEffect(() => {
    if (!open || tab !== 'dsp' || !activeGpr || !dspProcessed || !gprCanvasRef.current) return;
    const c = gprCanvasRef.current;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    c.width = 320; c.height = 170;
    let maxA = 1e-6;
    for (let i = 0; i < dspProcessed.length; i++) if (Math.abs(dspProcessed[i]) > maxA) maxA = Math.abs(dspProcessed[i]);
    const img = ctx.createImageData(c.width, c.height);
    for (let py = 0; py < c.height; py++) {
      const gz = Math.min(activeGpr.samplesZ - 1, Math.floor((py / c.height) * activeGpr.samplesZ));
      for (let px = 0; px < c.width; px++) {
        const gx = Math.min(activeGpr.tracesX - 1, Math.floor((px / c.width) * activeGpr.tracesX));
        const norm = Math.min(1, Math.max(0, 0.5 + (dspProcessed[gz * activeGpr.tracesX + gx] / maxA) * 0.65));
        const rgb = sampleColormap('turbo', norm);
        const i = (py * c.width + px) * 4;
        img.data[i] = rgb.r; img.data[i + 1] = rgb.g; img.data[i + 2] = rgb.b; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw Auto-Fitted Hyperbola overlay
    if (velFit && velFit.curvePoints.length > 1) {
      ctx.strokeStyle = 'rgba(253,224,71,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      velFit.curvePoints.forEach((pt, i) => {
        const px = (pt.xM / Math.max(0.1, activeGpr.sizeX)) * c.width;
        const py = (pt.sampleZ / Math.max(1, activeGpr.samplesZ)) * c.height;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
  }, [open, tab, activeGpr, dspProcessed, velFit]);

  // Draw STFT Spectrogram
  useEffect(() => {
    if (!open || tab !== 'dsp' || !activeGpr || !stftCanvasRef.current) return;
    const midX = Math.floor(activeGpr.tracesX / 2);
    const trace = new Float32Array(activeGpr.samplesZ);
    for (let z = 0; z < activeGpr.samplesZ; z++) trace[z] = activeGpr.rawSliceXZ[z * activeGpr.tracesX + midX];
    const stft = computeSTFTSpectrogram(trace, activeGpr.dtNs, 16, 2);
    const c = stftCanvasRef.current;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    c.width = 240; c.height = 170;
    const img = ctx.createImageData(c.width, c.height);
    for (let py = 0; py < c.height; py++) {
      const fr = Math.min(stft.frames - 1, Math.floor((py / c.height) * stft.frames));
      for (let px = 0; px < c.width; px++) {
        const fb = Math.min(stft.freqBins - 1, Math.floor((px / c.width) * stft.freqBins));
        const rgb = sampleColormap('plasma', stft.power[fr * stft.freqBins + fb]);
        const i = (py * c.width + px) * 4;
        img.data[i] = rgb.r; img.data[i + 1] = rgb.g; img.data[i + 2] = rgb.b; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [open, tab, activeGpr]);

  // Draw FDTD Simulation
  useEffect(() => {
    if (!open || tab !== 'fdtd' || !fdtdResult || !fdtdCanvasRef.current) return;
    const c = fdtdCanvasRef.current;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    c.width = 460; c.height = 220;
    const img = ctx.createImageData(c.width, c.height);
    for (let py = 0; py < c.height; py++) {
      const gz = Math.min(fdtdResult.samplesZ - 1, Math.floor((py / c.height) * fdtdResult.samplesZ));
      for (let px = 0; px < c.width; px++) {
        const gx = Math.min(fdtdResult.tracesX - 1, Math.floor((px / c.width) * fdtdResult.tracesX));
        const norm = Math.min(1, Math.max(0, 0.5 + fdtdResult.bScan[gz * fdtdResult.tracesX + gx] * 0.72));
        const rgb = sampleColormap('turbo', norm);
        const i = (py * c.width + px) * 4;
        img.data[i] = rgb.r; img.data[i + 1] = rgb.g; img.data[i + 2] = rgb.b; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [open, tab, fdtdResult]);

  // Draw Dual-Frequency Split View
  useEffect(() => {
    if (!open || tab !== 'dualfreq') return;
    const drawVol = (canvas: HTMLCanvasElement | null, vol: GPRVolume | undefined, cmap: 'turbo' | 'viridis') => {
      if (!canvas || !vol) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      canvas.width = 280; canvas.height = 190;
      const d = vol.migratedSliceXZ;
      let maxA = 1e-6;
      for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > maxA) maxA = Math.abs(d[i]);
      const img = ctx.createImageData(canvas.width, canvas.height);
      for (let py = 0; py < canvas.height; py++) {
        const gz = Math.min(vol.samplesZ - 1, Math.floor((py / canvas.height) * vol.samplesZ));
        for (let px = 0; px < canvas.width; px++) {
          const gx = Math.min(vol.tracesX - 1, Math.floor((px / canvas.width) * vol.tracesX));
          const norm = Math.min(1, Math.max(0, 0.5 + (d[gz * vol.tracesX + gx] / maxA) * 0.65));
          const rgb = sampleColormap(cmap, norm);
          const i = (py * canvas.width + px) * 4;
          img.data[i] = rgb.r; img.data[i + 1] = rgb.g; img.data[i + 2] = rgb.b; img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      ctx.strokeStyle = 'rgba(253,224,71,0.9)';
      ctx.beginPath();
      ctx.moveTo(syncX * canvas.width, 0);
      ctx.lineTo(syncX * canvas.width, canvas.height);
      ctx.stroke();
    };
    drawVol(dfLowRef.current, dualFreqGpr?.lowFreq ?? activeGpr, 'turbo');
    drawVol(dfHighRef.current, dualFreqGpr?.highFreq ?? activeGpr, 'viridis');
  }, [open, tab, dualFreqGpr, activeGpr, syncX]);

  if (!open) return null;

  const rfi = auditRfiNoiseFloor(activeGpr ? Array.from(activeGpr.rawSliceXZ.slice(0, 128)) : [0.02, -0.01, 0.03, 0.01, -0.02, 0.01, 0.02, -0.01]);
  const odo = calibrateOdometer(odoTicks, odoDist);
  const imu = fuseImuTiltAndHeading(imuPitch, imuRoll, 45, 3.0);
  const integrity = checkTraceIntegrity([0, 250, 500, 750, 1000, 1750, 2000], 250);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3">
      <div className="panel-glass rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col border border-cyan-500/45 shadow-glow-cyan">
        <div className="p-3.5 border-b border-tac-border flex items-center justify-between bg-tac-panel">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">مختبر الجيوفيزياء المتقدم (Pro Lab V2.0 — 102 Feature Suite)</h2>
              <p className="text-[10px] text-slate-400">معالجة GPR المتقدمة • FDTD Maxwell • Dual-Freq Split • Joint Inversion • جودة الميدان وRTK</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border"><X className="w-4 h-4" /></button>
        </div>

        {/* Tab Strip */}
        <div className="p-2.5 border-b border-tac-border flex flex-wrap gap-1.5 text-[11px] bg-tac-bg/60">
          {[
            { id: 'dsp', label: 'DSP والسرعة و STFT', icon: Activity },
            { id: 'fdtd', label: 'محاكي FDTD Maxwell', icon: Zap },
            { id: 'dualfreq', label: 'مزدوج التردد 300/800', icon: Sparkles },
            { id: 'joint', label: 'العكس المشترك وتلامس ERT', icon: ShieldCheck },
            { id: 'field', label: 'جودة الميدان، التربة والدبابيس', icon: MapPin }
          ].map((tb) => {
            const Icon = tb.icon;
            return (
              <button
                key={tb.id}
                onClick={() => setTab(tb.id as typeof tab)}
                className={`px-3 py-1.5 rounded-xl font-bold border flex items-center gap-1.5 transition ${
                  tab === tb.id ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400' : 'bg-tac-card text-slate-400 border-tac-border hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {tb.label}
              </button>
            );
          })}
        </div>

        <div className="p-3.5 overflow-y-auto flex-1 text-xs">
          {/* TAB 1: GPR DSP & VELOCITY LAB */}
          {tab === 'dsp' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                {[
                  { id: 'raw', label: 'الخام + قوس السرعة' },
                  { id: 'timezero', label: 'Auto Time-Zero Snap' },
                  { id: 'deconv', label: 'Deconvolution (Wiener)' },
                  { id: 'fk', label: 'F-K 2D Dip Filter' },
                  { id: 'airwave', label: 'Air-Wave Removal' }
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setDspMode(m.id as typeof dspMode)}
                    className={`px-2.5 py-1 rounded-lg font-bold border ${
                      dspMode === m.id ? 'bg-amber-500/20 text-amber-200 border-amber-400' : 'bg-tac-bg text-slate-400 border-tac-border'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-7 bg-tac-bg rounded-xl p-2 border border-tac-border">
                  <div className="text-[10px] text-slate-400 mb-1">B-Scan + Auto-Fitted Hyperbola ({dspMode.toUpperCase()})</div>
                  <canvas ref={gprCanvasRef} className="w-full h-[170px] rounded-lg block" />
                </div>
                <div className="md:col-span-5 bg-tac-bg rounded-xl p-2 border border-tac-border">
                  <div className="text-[10px] text-slate-400 mb-1">STFT Spectrogram (Depth × Frequency)</div>
                  <canvas ref={stftCanvasRef} className="w-full h-[170px] rounded-lg block" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                <div className="bg-tac-bg rounded-xl p-2.5 border border-amber-500/30">
                  <b className="text-amber-300 block">Auto-Hyperbola Velocity Fit</b>
                  <div className="font-mono text-white mt-1">v = {velFit?.velocityMPerNs ?? '—'} m/ns | εr = {velFit?.permittivityEr ?? '—'}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Apex: X={velFit?.bestApexX}m, Z={velFit?.bestApexDepthM}m • CMP picks: {cmpDemo?.picks.length ?? 0}</div>
                </div>
                <div className="bg-tac-bg rounded-xl p-2.5 border border-cyan-500/30">
                  <b className="text-cyan-300 block">Polarity Phase Analysis</b>
                  <div className="font-mono text-white mt-1">{polarity?.polarity} ({polarity?.phaseDegrees}°)</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{polarity?.interpretationAr}</div>
                </div>
                <div className="bg-tac-bg rounded-xl p-2.5 border border-emerald-500/30">
                  <b className="text-emerald-300 block">Skin-Depth & Attenuation</b>
                  <div className="font-mono text-white mt-1">α = {atten?.alphaDbPerM} dB/m | δ = {atten?.skinDepthM} m</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">عمق فعلي ≈ {atten?.effectivePenetrationM} م • {atten?.warningAr}</div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: 2D FDTD MAXWELL SIMULATOR */}
          {tab === 'fdtd' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-tac-bg p-3 rounded-xl border border-tac-border">
                <label className="text-[11px]">
                  <span className="text-slate-400 block mb-1">نوع الهدف الافتراضي</span>
                  <select value={fdtdTarget} onChange={(e) => setFdtdTarget(e.target.value as typeof fdtdTarget)} className="w-full bg-tac-card border border-tac-border rounded-lg px-2 py-1 text-white">
                    <option value="void">فراغ / غرفة هوائية (εr=1)</option>
                    <option value="metal">كتلة معدنية موصلة</option>
                    <option value="pipe">أنبوب مدفون</option>
                    <option value="water">جيب مياه جوفية (εr=80)</option>
                  </select>
                </label>
                <label className="text-[11px]">
                  <span className="text-slate-400 block mb-1">عزل التربة εr ({fdtdEps})</span>
                  <input type="range" min={3} max={28} step={1} value={fdtdEps} onChange={(e) => setFdtdEps(parseInt(e.target.value, 10))} className="w-full" />
                </label>
                <label className="text-[11px]">
                  <span className="text-slate-400 block mb-1">عمق الهدف ({fdtdDepth} م)</span>
                  <input type="range" min={1.0} max={4.0} step={0.2} value={fdtdDepth} onChange={(e) => setFdtdDepth(parseFloat(e.target.value))} className="w-full amber-slider" />
                </label>
              </div>
              <div className="bg-tac-bg p-2.5 rounded-xl border border-tac-border">
                <div className="flex justify-between text-[10px] text-slate-400 mb-1 font-mono">
                  <span>Yee-Grid 2D TM-mode Maxwell FDTD B-Scan</span>
                  <span>v={fdtdResult?.velocityMPerNs} m/ns • Courant S={fdtdResult?.courantNumber}</span>
                </div>
                <canvas ref={fdtdCanvasRef} className="w-full h-[220px] rounded-lg block" />
              </div>
            </div>
          )}

          {/* TAB 3: DUAL-FREQUENCY SPLIT VIEW */}
          {tab === 'dualfreq' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-tac-bg rounded-xl p-2.5 border border-cyan-500/35">
                  <div className="text-[11px] font-bold text-cyan-300 mb-1">
                    قناة العمق ({dualFreqGpr?.lowFreqMhz ?? 300} MHz Low-Frequency)
                  </div>
                  <canvas
                    ref={dfLowRef}
                    className="w-full h-[190px] rounded-lg cursor-crosshair"
                    onPointerMove={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setSyncX(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
                    }}
                  />
                </div>
                <div className="bg-tac-bg rounded-xl p-2.5 border border-amber-500/35">
                  <div className="text-[11px] font-bold text-amber-300 mb-1">
                    قناة الدقة السطحية ({dualFreqGpr?.highFreqMhz ?? 800} MHz High-Frequency)
                  </div>
                  <canvas
                    ref={dfHighRef}
                    className="w-full h-[190px] rounded-lg cursor-crosshair"
                    onPointerMove={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setSyncX(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
                    }}
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-400">
                حرّك الماوس أو إصبعك فوق أي قناة لمزامنة خط التقاطع الذهبي بين قناة العمق وقناة الدقة السطحية (GSSI 300/800 DF و ImpulseRadar).
              </p>
            </div>
          )}

          {/* TAB 4: JOINT INVERSION & ERT CONTACT RESISTANCE HEATMAP */}
          {tab === 'joint' && (
            <div className="flex flex-col gap-3">
              <div className="bg-tac-bg rounded-xl p-3 border border-emerald-500/35 space-y-2">
                <div className="flex justify-between items-center">
                  <b className="text-emerald-300">Joint ERT + GPR + Mag/PI 3D Inversion</b>
                  <span className="font-mono font-bold text-amber-300">ثقة قصوى: {joint.maxConfidencePct}%</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono text-[11px]">
                  <div className="bg-tac-card rounded-lg p-2 border border-tac-border"><span className="block text-[9px] text-slate-400">معدن داخل فراغ</span><b className="text-amber-300">{joint.confirmedMetalInVoidVoxels}</b></div>
                  <div className="bg-tac-card rounded-lg p-2 border border-tac-border"><span className="block text-[9px] text-slate-400">خلايا فراغ مؤكدة</span><b className="text-cyan-300">{joint.confirmedVoidVoxels}</b></div>
                  <div className="bg-tac-card rounded-lg p-2 border border-tac-border"><span className="block text-[9px] text-slate-400">مياه جوفية</span><b className="text-blue-400">{joint.waterVoxels}</b></div>
                  <div className="bg-tac-card rounded-lg p-2 border border-tac-border"><span className="block text-[9px] text-slate-400">عروق IP</span><b className="text-violet-300">{joint.mineralizedVoxels}</b></div>
                </div>
                <p className="text-[11px] text-slate-200">{joint.interpretationAr}</p>
              </div>

              <div className="bg-tac-bg rounded-xl p-3 border border-tac-border space-y-2">
                <div className="flex justify-between items-center">
                  <b className="text-white">خريطة تلامس أوتاد ERT الحرارية (Contact Resistance Heatmap)</b>
                  <span className="font-mono text-[10px] text-slate-400">متوسط: {contactMap.avgOhm} Ω</span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                  {contactMap.electrodes.map((el) => (
                    <div
                      key={el.label}
                      className={`rounded-lg p-2 text-center font-mono text-[10px] border ${
                        el.status === 'good'
                          ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                          : el.status === 'moderate'
                          ? 'bg-amber-950/70 border-amber-400 text-amber-200'
                          : 'bg-red-950/80 border-red-400 text-red-200'
                      }`}
                    >
                      <div className="font-bold">{el.label}</div>
                      <div>{el.resistanceOhm}Ω</div>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-amber-200">{contactMap.recommendationAr}</p>
              </div>
            </div>
          )}

          {/* TAB 5: FIELD QUALITY, RTK, ODOMETER, IMU, SHA-256, SOIL PROFILES, MARKERS */}
          {tab === 'field' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
              <div className="bg-tac-bg rounded-xl p-3 border border-tac-border space-y-2">
                <b className="text-cyan-300 block">RFI / RTK-GNSS / Trace Integrity / SHA-256</b>
                <div className="text-[10px] text-slate-300">RFI Floor: <b className="font-mono text-white">{rfi.noiseFloorDb} dB</b> — {rfi.recommendationAr}</div>
                <div className="text-[10px] text-slate-300">
                  RTK Status: <b className="font-mono text-emerald-300">{rtkFix ? `${rtkFix.fixQuality} (±${rtkFix.accuracyCm}cm, ${rtkFix.satellites} sats)` : 'جاهز لملفات/بث Emlid Reach NMEA'}</b>
                </div>
                <div className="text-[10px] text-slate-300">Trace Integrity: <b className="font-mono text-cyan-300">{integrity.integrityPct}%</b> ({integrity.droppedCount} dropped simulated check)</div>
                <div className="text-[9px] font-mono text-amber-200 break-all bg-tac-card p-1.5 rounded border border-tac-border">
                  SHA-256: {sha256Seal || 'استورد ملف مسح خام لإنشاء الختم الرقمي المشفّر تلقائياً.'}
                </div>
              </div>

              <div className="bg-tac-bg rounded-xl p-3 border border-tac-border space-y-2">
                <b className="text-amber-300 block">معايرة العجلة (Odometer) و IMU الميلان</b>
                <div className="grid grid-cols-2 gap-1.5">
                  <input type="number" value={odoTicks} onChange={(e) => setOdoTicks(Number(e.target.value) || 100)} className="bg-tac-card border border-tac-border rounded px-2 py-1 font-mono text-white" title="Ticks" />
                  <input type="number" value={odoDist} onChange={(e) => setOdoDist(Number(e.target.value) || 5)} className="bg-tac-card border border-tac-border rounded px-2 py-1 font-mono text-white" title="Meters" />
                </div>
                <div className="text-[10px] text-emerald-300">{odo.noteAr}</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input type="number" value={imuPitch} onChange={(e) => setImuPitch(Number(e.target.value) || 0)} className="bg-tac-card border border-tac-border rounded px-2 py-1 font-mono text-white" placeholder="Pitch°" />
                  <input type="number" value={imuRoll} onChange={(e) => setImuRoll(Number(e.target.value) || 0)} className="bg-tac-card border border-tac-border rounded px-2 py-1 font-mono text-white" placeholder="Roll°" />
                </div>
                <div className="text-[10px] text-slate-300 font-mono">True Vertical Depth (3m slant): {imu.trueVerticalDepthM}m • Offset: {imu.lateralOffsetM}m</div>
              </div>

              <div className="bg-tac-bg rounded-xl p-3 border border-tac-border space-y-2">
                <b className="text-violet-300 block">مكتبة بصمات التربة المحلية</b>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {DEFAULT_SOIL_PROFILES.map((sp) => (
                    <button
                      key={sp.id}
                      onClick={() => onApplySoilProfile(sp)}
                      className="w-full text-start p-1.5 rounded-lg bg-tac-card border border-tac-border hover:border-violet-400 flex justify-between items-center text-[10px]"
                    >
                      <span className="font-bold text-white">{sp.nameAr}</span>
                      <span className="font-mono text-violet-300">εr={sp.epsilonR} • v={sp.velocityMPerNs}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-tac-bg rounded-xl p-3 border border-tac-border space-y-2">
                <b className="text-rose-300 block">دبابيس صور وملاحظات ميدانية 3D</b>
                <div className="flex gap-1.5">
                  <input value={markerTitle} onChange={(e) => setMarkerTitle(e.target.value)} placeholder="عنوان الدبوس" className="w-1/3 bg-tac-card border border-tac-border rounded px-2 py-1 text-[10px] text-white" />
                  <input value={markerNote} onChange={(e) => setMarkerNote(e.target.value)} placeholder="ملاحظة ميدانية..." className="flex-1 bg-tac-card border border-tac-border rounded px-2 py-1 text-[10px] text-white" />
                  <button
                    onClick={() => {
                      if (!markerTitle.trim()) return;
                      onAddMarker({
                        id: `mk-${Date.now()}`,
                        x: grid.sizeX * 0.5,
                        y: grid.sizeY * 0.5,
                        z: 0.4,
                        lat: grid.originGps.lat,
                        lon: grid.originGps.lon,
                        title: markerTitle.trim(),
                        note: markerNote.trim(),
                        timestamp: Date.now()
                      });
                      setMarkerTitle('');
                      setMarkerNote('');
                    }}
                    className="px-2.5 rounded bg-rose-500 text-white font-bold text-[10px]"
                  >
                    +
                  </button>
                </div>
                <div className="space-y-1 max-h-24 overflow-y-auto">
                  {geoMarkers.map((mk) => (
                    <div key={mk.id} className="flex items-center justify-between bg-tac-card px-2 py-1 rounded border border-tac-border text-[10px]">
                      <span className="truncate text-white"><b>{mk.title}</b> — {mk.note}</span>
                      <button onClick={() => onDeleteMarker(mk.id)} className="text-red-400 shrink-0"><Trash2 className="w-3 h-3" /></button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
