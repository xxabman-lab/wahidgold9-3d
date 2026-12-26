import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Box,
  FileSpreadsheet,
  Footprints,
  Layers,
  Pause,
  Play,
  RotateCcw,
  ScanLine,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import {
  ERTArrayType,
  ERTReading,
  HardwareConnectionMode,
  LanguageCode,
  SurveyPlan
} from '../types/geophysics';
import { speakGuidance } from '../engine/ai/fieldCopilot';
import {
  buildDemoStepCells,
  classifyStepCell,
  STEP_CLASS_META,
  StepScanCell
} from '../engine/dsp/stepGridBuilder';
import {
  AudioTelemetryFrame,
  MinelabAudioScanPoint
} from '../hardware/gpx4500AudioBridge';
import { getMinelabProfile, MinelabModelId } from '../hardware/minelabSuite';

interface GuidedScanOverlayProps {
  open: boolean;
  onClose: () => void;
  lang: LanguageCode;
  plan: SurveyPlan | null;
  hwMode: HardwareConnectionMode;
  onTriggerScan: (x: number, y: number, a: number, arr: ERTArrayType) => Promise<void>;
  onFinishBuild3D: (readings: ERTReading[]) => void;
  onFinishBuild3DCells?: (cells: StepScanCell[], cols: number, rows: number, stepM: number, spacingA: number) => void;
  onFinishBuildMinelab3D?: (points: MinelabAudioScanPoint[], cols: number, rows: number, stepM: number, coilType: string, modelId: MinelabModelId) => void;
  latestReading: ERTReading | null;
  autoPopulateDemo?: boolean;
  // Minelab GPX 4500 & Series Live Audio Bridge integration
  audioFrame?: AudioTelemetryFrame | null;
  audioActive?: boolean;
  audioModelId?: MinelabModelId;
  audioCoil?: string;
  initialSensorMode?: 'fusion' | 'ert' | 'lorenz' | 'minelab_audio';
  onResetAudioPeak?: () => void;
  onOpenMinelabBridge?: () => void;
  onFuseMinelabWithErt?: (pts: MinelabAudioScanPoint[]) => void;
  onExportMinelabCsv?: (pts: MinelabAudioScanPoint[]) => void;
  onAudioPointsChange?: (pts: MinelabAudioScanPoint[]) => void;
}

function playBeep(freq = 880, durationMs = 110) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => {
      osc.stop();
      ctx.close();
    }, durationMs);
  } catch {
    // ignore audio block
  }
}

export const GuidedScanOverlay: React.FC<GuidedScanOverlayProps> = ({
  open,
  onClose,
  lang,
  plan,
  hwMode,
  onTriggerScan,
  onFinishBuild3D,
  onFinishBuild3DCells,
  onFinishBuildMinelab3D,
  latestReading,
  autoPopulateDemo = false,
  audioFrame = null,
  audioActive = false,
  audioModelId = 'gpx4500',
  audioCoil = '11" DD',
  initialSensorMode,
  onResetAudioPeak,
  onOpenMinelabBridge,
  onFuseMinelabWithErt,
  onExportMinelabCsv,
  onAudioPointsChange
}) => {
  const [cols, setCols] = useState(6);
  const [rows, setRows] = useState(5);
  const [stepM, setStepM] = useState(plan ? Math.max(0.5, plan.stationSpacingM) : 1.0);
  const [walkPattern, setWalkPattern] = useState<'zigzag' | 'parallel'>('zigzag');
  const [sensorMode, setSensorMode] = useState<'fusion' | 'ert' | 'lorenz' | 'minelab_audio'>(
    initialSensorMode ?? 'fusion'
  );
  const [audioPoints, setAudioPoints] = useState<MinelabAudioScanPoint[]>([]);

  useEffect(() => {
    if (open && initialSensorMode) setSensorMode(initialSensorMode);
  }, [open, initialSensorMode]);

  useEffect(() => {
    onAudioPointsChange?.(audioPoints);
  }, [audioPoints, onAudioPointsChange]);

  const spacings = plan?.ertSpacingsA?.length ? plan.ertSpacingsA : [2, 4, 6, 10];
  const [spacingIdx, setSpacingIdx] = useState(1);

  const [cursorX, setCursorX] = useState(0);
  const [cursorY, setCursorY] = useState(0);
  const [voiceOn, setVoiceOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [autoWalk, setAutoWalk] = useState(false);
  const [cells, setCells] = useState<StepScanCell[]>([]);
  const [captured, setCaptured] = useState<ERTReading[]>([]);
  const demoLoadedRef = useRef(false);

  const activeA = spacings[spacingIdx] ?? 4;

  // Populate demo cells when requested (for instant demo / manual screenshots)
  useEffect(() => {
    if (open && autoPopulateDemo && !demoLoadedRef.current) {
      demoLoadedRef.current = true;
      const demo = buildDemoStepCells(cols, rows, stepM, activeA);
      setCells(demo);
      setCursorX(cols - 1);
      setCursorY(rows - 1);
    }
    if (!open) {
      demoLoadedRef.current = false;
      setAutoWalk(false);
    }
  }, [open, autoPopulateDemo, cols, rows, stepM, activeA]);

  const cellLookup = useMemo(() => {
    const map = new Map<string, StepScanCell>();
    for (const c of cells) map.set(`${c.col},${c.row}`, c);
    return map;
  }, [cells]);

  const stats = useMemo(() => {
    let soil = 0, voidC = 0, goldC = 0, ironC = 0, waterC = 0;
    for (const c of cells) {
      if (c.classification === 'soil') soil++;
      else if (c.classification === 'void') voidC++;
      else if (c.classification === 'metal_nonferrous') goldC++;
      else if (c.classification === 'metal_ferrous') ironC++;
      else if (c.classification === 'water') waterC++;
    }
    return { soil, voidC, goldC, ironC, waterC };
  }, [cells]);

  const advanceCursor = (cx: number, cy: number) => {
    let nx = cx;
    let ny = cy;
    if (walkPattern === 'zigzag') {
      const isEven = cy % 2 === 0;
      nx = cx + (isEven ? 1 : -1);
      if (nx >= cols) { nx = cols - 1; ny = cy + 1; }
      else if (nx < 0) { nx = 0; ny = cy + 1; }
    } else {
      nx = cx + 1;
      if (nx >= cols) { nx = 0; ny = cy + 1; }
    }
    if (ny >= rows) {
      setAutoWalk(false);
      if (voiceOn) speakGuidance('اكتمل مسح جميع المربعات! اضغط تحويل إلى مجسم ثلاثي الأبعاد.', lang);
      return { nx: cx, ny: cy, done: true };
    }
    setCursorX(nx);
    setCursorY(ny);
    return { nx, ny, done: false };
  };

  const recordCellAt = (
    cx: number,
    cy: number,
    rhoOhmM: number,
    metalSignal: number,
    ferrousRatio: number,
    ipMvv: number,
    ert?: ERTReading
  ) => {
    const classification = classifyStepCell(rhoOhmM, metalSignal, ferrousRatio);
    const cell: StepScanCell = {
      col: cx,
      row: cy,
      x: Number((cx * stepM + stepM * 0.5).toFixed(2)),
      y: Number((cy * stepM + stepM * 0.5).toFixed(2)),
      stepNum: cells.length + 1,
      rhoOhmM: Math.round(rhoOhmM),
      metalSignal: Number(metalSignal.toFixed(2)),
      ferrousRatio: Number(ferrousRatio.toFixed(2)),
      ipMvv: Number(ipMvv.toFixed(1)),
      depthEstM: Number((activeA * 0.52).toFixed(2)),
      classification,
      timestamp: Date.now()
    };

    setCells((prev) => [...prev.filter((p) => !(p.col === cx && p.row === cy)), cell]);
    if (ert) setCaptured((prev) => [...prev, ert]);
    playBeep(
      classification === 'metal_nonferrous' ? 1320 : classification === 'void' ? 1020 : classification === 'metal_ferrous' ? 520 : 740,
      110
    );
    const next = advanceCursor(cx, cy);
    if (voiceOn && !next.done) {
      speakGuidance(`${STEP_CLASS_META[classification].shortAr}. انتقل إلى المربع X ${next.nx + 1}، Y ${next.ny + 1}`, lang);
    }
  };

  // Capture incoming live hardware packet
  useEffect(() => {
    if (!open || !latestReading || !busy) return;
    setBusy(false);
    const estMetal = latestReading.ipChargeability > 12 ? 0.72 : latestReading.rhoApparent > 900 ? 0.15 : 0.06;
    recordCellAt(
      cursorX,
      cursorY,
      latestReading.rhoApparent,
      sensorMode === 'ert' ? 0.05 : estMetal,
      0.12,
      latestReading.ipChargeability,
      latestReading
    );
  }, [latestReading]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCaptureStep = async () => {
    if (busy) return;
    const realX = cursorX * stepM + stepM * 0.5;
    const realY = cursorY * stepM + stepM * 0.5;
    setBusy(true);

    if (sensorMode === 'minelab_audio') {
      const realX = cursorX * stepM + stepM * 0.5;
      const realY = cursorY * stepM + stepM * 0.5;
      const dTarget = Math.hypot(cursorX - cols * 0.45, cursorY - rows * 0.45);
      const dIron = Math.hypot(cursorX - cols * 0.82, cursorY - rows * 0.25);

      const useLive = audioActive && audioFrame;
      const anomaly = useLive
        ? Math.max(audioFrame.peakHoldAnomaly, audioFrame.emaAnomaly)
        : dTarget < 1.3
        ? 68 + Math.random() * 28
        : dIron < 0.85
        ? 58 + Math.random() * 22
        : 4 + Math.random() * 14;
      const deltaDb = useLive
        ? audioFrame.deltaDb
        : Number(((anomaly / 100) * 16.5).toFixed(2));
      const deltaHz = useLive
        ? audioFrame.deltaPitchHz
        : dIron < 0.85
        ? -95
        : dTarget < 1.3
        ? 130
        : 6;
      const toneDirection: MinelabAudioScanPoint['toneDirection'] = useLive
        ? audioFrame.toneDirection
        : deltaHz > 18
        ? 'rising'
        : deltaHz < -18
        ? 'falling'
        : 'steady';

      const pt: MinelabAudioScanPoint = {
        col: cursorX,
        row: cursorY,
        x: Number(realX.toFixed(2)),
        y: Number(realY.toFixed(2)),
        lat: Number((33.5321 + realY * 0.000009).toFixed(6)),
        lon: Number((-7.5844 + realX * 0.000011).toFixed(6)),
        deltaDb: Number(deltaDb.toFixed(2)),
        deltaHz: Number(deltaHz.toFixed(1)),
        anomalyScore: Number(anomaly.toFixed(1)),
        peakHold: Number(anomaly.toFixed(1)),
        toneDirection,
        coilType: audioCoil,
        modelId: audioModelId,
        timestamp: Date.now()
      };

      setAudioPoints((prev) => [...prev.filter((p) => !(p.col === cursorX && p.row === cursorY)), pt]);
      const feRatio = toneDirection === 'falling' ? 0.72 : 0.1;
      const metalNorm = Math.min(1, anomaly / 100);
      setTimeout(() => {
        setBusy(false);
        recordCellAt(cursorX, cursorY, 120, metalNorm, feRatio, anomaly * 0.2);
        onResetAudioPeak?.();
      }, 90);
      return;
    }

    try {
      if (hwMode === 'disconnected' || hwMode === 'audio_bridge') throw new Error('offline');
      await onTriggerScan(realX, realY, activeA, plan?.ertArray ?? 'wenner');
    } catch {
      // Realistic instant simulation fallback when no physical hardware is plugged in
      const dVoid = Math.hypot(cursorX - cols * 0.45, cursorY - rows * 0.45);
      const dWater = Math.hypot(cursorX - cols * 0.16, cursorY - rows * 0.78);
      const dIron = Math.hypot(cursorX - cols * 0.82, cursorY - rows * 0.25);

      let rho = 115 + (Math.random() - 0.5) * 28;
      let metal = 0.05 + Math.random() * 0.05;
      let fe = 0.12;
      let ip = 3 + Math.random() * 2;

      if (dVoid < 1.35) {
        rho = 1150 + Math.random() * 380;
        ip = 14 + Math.random() * 6;
        if (dVoid < 0.75) {
          metal = 0.86;
          fe = 0.08;
        }
      } else if (dWater < 1.1) {
        rho = 32 + Math.random() * 18;
      } else if (dIron < 0.85) {
        metal = 0.74;
        fe = 0.85;
        ip = 12;
      }

      if (sensorMode === 'ert') metal = 0.04;
      if (sensorMode === 'lorenz') rho = 120;

      const fakeErt: ERTReading = {
        x: realX, y: realY, a: activeA,
        arrayType: plan?.ertArray ?? 'wenner',
        rhoApparent: Number(rho.toFixed(1)),
        depthEst: Number((activeA * 0.52).toFixed(2)),
        voltageV: 0.3, currentMa: 25, spMv: 1.2,
        ipChargeability: Number(ip.toFixed(1)),
        contactOhm: 410, snrPct: 96, batteryV: 12.6,
        timestamp: Date.now()
      };

      setTimeout(() => {
        setBusy(false);
        recordCellAt(cursorX, cursorY, rho, metal, fe, ip, fakeErt);
      }, 150);
    }
  };

  // Auto-Walk interval timer
  useEffect(() => {
    if (!open || !autoWalk) return;
    const t = window.setInterval(() => {
      handleCaptureStep();
    }, 950);
    return () => window.clearInterval(t);
  }, [open, autoWalk, cursorX, cursorY, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Spacebar shortcut for fast one-hand field stepping
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        handleCaptureStep();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;

  const isEvenRow = cursorY % 2 === 0;
  const totalCells = cols * rows;
  const progressPct = Math.round((cells.length / Math.max(1, totalCells)) * 100);
  const recentRows = cells.slice().sort((a, b) => b.stepNum - a.stepNum).slice(0, 14);

  const handleConvert3D = () => {
    if (cells.length < 3) return;
    if (sensorMode === 'minelab_audio' && audioPoints.length >= 3 && onFinishBuildMinelab3D) {
      onFinishBuildMinelab3D(audioPoints, cols, rows, stepM, audioCoil, audioModelId);
    } else if (onFinishBuild3DCells) {
      onFinishBuild3DCells(cells, cols, rows, stepM, activeA);
    } else {
      onFinishBuild3D(captured);
    }
    onClose();
  };
  const activeMinelabProfile = getMinelabProfile(audioModelId);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-3">
      <div className="panel-glass rounded-2xl w-full max-w-6xl max-h-[94vh] overflow-hidden flex flex-col border border-amber-400/50 shadow-glow-amber">
        {/* Top Bar */}
        <div className="px-3.5 py-2.5 border-b border-tac-border flex flex-wrap items-center justify-between gap-2 bg-tac-panel">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-amber-500 flex items-center justify-center text-slate-950 shrink-0">
              <ScanLine className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                فحص / سكان / مسح ميداني مباشر بالخطوات (جدول ومربعات ← 3D)
              </h2>
              <p className="text-[10px] text-slate-400">
                {hwMode === 'disconnected'
                  ? 'وضع المحاكاة الميداني الذكي (اربط ESP32 ERT أو Lorenz Z2 من زر الأجهزة للقراءة الحقيقية)'
                  : `بث مباشر متصل عبر ${hwMode.toUpperCase()} — جاهز لاستقبال القراءات الحية`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setVoiceOn(!voiceOn)}
              title="التوجيه الصوتي"
              className={`p-2 rounded-xl border ${
                voiceOn ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60' : 'bg-tac-card text-slate-400 border-tac-border'
              }`}
            >
              {voiceOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-tac-card text-slate-300 border border-tac-border hover:border-red-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Configuration Strip */}
        <div className="px-3.5 py-2 border-b border-tac-border bg-tac-bg/70 flex flex-wrap items-center gap-2 text-[10px]">
          <select
            value={`${cols}x${rows}`}
            onChange={(e) => {
              const [c, r] = e.target.value.split('x').map(Number);
              setCols(c); setRows(r); setCursorX(0); setCursorY(0); setCells([]);
            }}
            className="bg-tac-card border border-tac-border rounded-lg px-2 py-1 text-white font-bold"
          >
            <option value="6x5">شبكة 6×5 (30 مربع)</option>
            <option value="8x6">شبكة 8×6 (48 مربع)</option>
            <option value="10x8">شبكة 10×8 (80 مربع)</option>
          </select>

          <select
            value={stepM}
            onChange={(e) => setStepM(Number(e.target.value))}
            className="bg-tac-card border border-tac-border rounded-lg px-2 py-1 text-white font-bold"
          >
            <option value={0.5}>طول الخطوة: 0.5 م</option>
            <option value={1}>طول الخطوة: 1.0 م</option>
            <option value={2}>طول الخطوة: 2.0 م</option>
          </select>

          <select
            value={walkPattern}
            onChange={(e) => setWalkPattern(e.target.value as 'zigzag' | 'parallel')}
            className="bg-tac-card border border-tac-border rounded-lg px-2 py-1 text-white font-bold"
          >
            <option value="zigzag">المشي: Zig-Zag (ذهاب وإياب)</option>
            <option value="parallel">المشي: متوازي (Parallel)</option>
          </select>

          <select
            value={sensorMode}
            onChange={(e) => setSensorMode(e.target.value as typeof sensorMode)}
            className="bg-tac-card border border-tac-border rounded-lg px-2 py-1 text-amber-300 font-bold"
          >
            <option value="fusion">مدمج (ERT + Lorenz Z2)</option>
            <option value="ert">ERT فقط (فراغات ومياه)</option>
            <option value="lorenz">Lorenz Z2 فقط (معادن)</option>
            <option value="minelab_audio">Minelab {activeMinelabProfile.shortName} (Live Audio Bridge)</option>
          </select>

          <div className="flex items-center gap-1 ms-auto">
            {spacings.map((sp, i) => (
              <button
                key={sp}
                onClick={() => setSpacingIdx(i)}
                className={`px-2 py-1 rounded-lg font-mono font-bold border ${
                  spacingIdx === i ? 'bg-amber-500/25 text-amber-200 border-amber-400' : 'bg-tac-card text-slate-400 border-tac-border'
                }`}
              >
                a={sp}m
              </button>
            ))}
          </div>
        </div>

        {/* Minelab GPX 4500 Live Audio Bridge Strip */}
        {sensorMode === 'minelab_audio' && (
          <div className="px-3.5 py-2 border-b border-amber-500/40 bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-[10px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-amber-300 flex items-center gap-1">
                <Activity className="w-3.5 h-3.5" />
                {activeMinelabProfile.name} • {audioCoil}
              </span>
              <span className="text-slate-300">
                (خريطة شذوذ صوتية 2D/3D — ليست عمق رادار مباشر)
              </span>
              {audioActive && audioFrame && (
                <>
                  <span className="px-1.5 py-0.5 rounded bg-tac-card border border-cyan-500/40 font-mono text-cyan-200">
                    Δ {audioFrame.deltaDb >= 0 ? '+' : ''}{audioFrame.deltaDb.toFixed(1)} dB
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-tac-card border border-emerald-500/40 font-mono text-emerald-200">
                    {audioFrame.deltaPitchHz >= 0 ? '+' : ''}{audioFrame.deltaPitchHz.toFixed(0)} Hz
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-tac-card border border-amber-500/50 font-mono text-amber-300 font-bold">
                    Peak: {audioFrame.peakHoldAnomaly.toFixed(0)}/100
                  </span>
                </>
              )}
              {audioFrame?.isClipping && (
                <span className="px-2 py-0.5 rounded bg-red-600 text-white font-bold flex items-center gap-1 animate-pulse">
                  <AlertTriangle className="w-3 h-3" /> تشبع صوتي!
                </span>
              )}
            </div>
            {onOpenMinelabBridge && (
              <button
                onClick={onOpenMinelabBridge}
                className="px-2.5 py-1 rounded-lg bg-amber-500/25 text-amber-200 border border-amber-400 font-bold"
              >
                {audioActive ? 'فتح راسم الصوت' : 'ربط صوت / محاكي GPX 4500'}
              </button>
            )}
          </div>
        )}

        {/* Main Split Body: Left = Visual Step Squares Grid, Right = Live Step Log Table */}
        <div className="flex-1 overflow-y-auto p-3 grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* SQUARES GRID */}
          <div className="lg:col-span-7 flex flex-col gap-2.5">
            {/* Color Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-tac-bg rounded-xl p-2 border border-tac-border text-[10px]">
              <div className="flex flex-wrap items-center gap-2.5 font-bold">
                <span className="flex items-center gap-1 text-emerald-300"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/60 border border-emerald-400" /> تربة ({stats.soil})</span>
                <span className="flex items-center gap-1 text-cyan-300"><span className="w-2.5 h-2.5 rounded-sm bg-cyan-500/70 border border-cyan-300" /> فراغ ({stats.voidC})</span>
                <span className="flex items-center gap-1 text-amber-300"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500/80 border border-amber-300" /> معدن ثمين ({stats.goldC})</span>
                <span className="flex items-center gap-1 text-red-300"><span className="w-2.5 h-2.5 rounded-sm bg-red-500/80 border border-red-400" /> حديد ({stats.ironC})</span>
                <span className="flex items-center gap-1 text-blue-300"><span className="w-2.5 h-2.5 rounded-sm bg-blue-500/80 border border-blue-400" /> ماء ({stats.waterC})</span>
              </div>
              <span className="font-mono text-amber-300 font-bold">{cells.length}/{totalCells} ({progressPct}%)</span>
            </div>

            {/* Active Walking Direction Indicator */}
            <div className="bg-gradient-to-l from-emerald-950/70 to-slate-900 rounded-xl px-3 py-2 border border-emerald-500/40 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <Footprints className="w-5 h-5 text-amber-300 animate-bounce" />
                <span className="font-bold text-white">
                  موقعك الحالي: المربع <b className="font-mono text-amber-300">X={cursorX + 1}, Y={cursorY + 1}</b>
                </span>
                <span className="text-[10px] text-emerald-300 flex items-center gap-1">
                  {walkPattern === 'zigzag' ? (
                    isEvenRow ? <><ArrowRight className="w-3.5 h-3.5" /> الخطوة القادمة يميناً</> : <><ArrowLeft className="w-3.5 h-3.5" /> الخطوة القادمة يساراً</>
                  ) : (
                    <><ArrowRight className="w-3.5 h-3.5" /> مسار متوازي</>
                  )}
                </span>
              </div>
              <span className="font-mono text-[10px] text-cyan-300">العمق الفعّال: ~{(activeA * 0.52).toFixed(1)} م</span>
            </div>

            {/* Interactive Squares Matrix */}
            <div
              className="grid gap-1.5 bg-tac-bg p-2.5 rounded-2xl border border-tac-border"
              style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: rows }).map((_, ry) =>
                Array.from({ length: cols }).map((__, rx) => {
                  const cell = cellLookup.get(`${rx},${ry}`);
                  const isCur = rx === cursorX && ry === cursorY;
                  const meta = cell ? STEP_CLASS_META[cell.classification] : null;
                  const isEndOfRow = walkPattern === 'zigzag' && ((ry % 2 === 0 && rx === cols - 1) || (ry % 2 === 1 && rx === 0));

                  return (
                    <button
                      key={`${rx},${ry}`}
                      onClick={() => { setCursorX(rx); setCursorY(ry); }}
                      className={`h-14 sm:h-16 rounded-xl border flex flex-col items-center justify-center p-1 transition relative ${
                        isCur
                          ? 'ring-2 ring-amber-300 border-amber-300 scale-[1.03] shadow-glow-amber z-10'
                          : 'border-tac-border/80 hover:border-cyan-400/70'
                      }`}
                      style={{
                        backgroundColor: meta ? meta.bg : isCur ? 'rgba(245,158,11,0.16)' : '#0d1526',
                        borderColor: isCur ? '#fde047' : meta?.border
                      }}
                    >
                      {isCur && (
                        <span className="absolute -top-1.5 -end-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center">
                          <Footprints className="w-2.5 h-2.5" />
                        </span>
                      )}
                      <span className="text-[9px] font-mono text-white/70">
                        {rx + 1},{ry + 1}
                        {cell ? ` #${cell.stepNum}` : ''}
                      </span>
                      {cell && meta ? (
                        <>
                          <span className="text-[10px] font-extrabold leading-tight" style={{ color: meta.text }}>
                            {meta.shortAr}
                          </span>
                          <span className="text-[9px] font-mono text-white/90">
                            {cell.classification.startsWith('metal')
                              ? `PI ${Math.round(cell.metalSignal * 100)}%`
                              : `${cell.rhoOhmM}Ω`}
                          </span>
                        </>
                      ) : (
                        <span className="text-[9px] text-slate-500">
                          {isEndOfRow && ry < rows - 1 ? <ArrowDown className="w-3 h-3 opacity-60" /> : '—'}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* LIVE STEP LOG TABLE */}
          <div className="lg:col-span-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-bold text-white">
              <span>جدول الخطوات المباشر (Live Step Table)</span>
              <span className="text-[10px] text-slate-400 font-mono">آخر {recentRows.length} خطوة</span>
            </div>

            <div className="bg-tac-bg rounded-2xl border border-tac-border overflow-hidden flex-1 min-h-[240px]">
              <table className="w-full text-[10px] text-start">
                <thead className="bg-tac-panel text-amber-300 border-b border-tac-border">
                  <tr>
                    <th className="p-2 text-start">#</th>
                    <th className="p-2 text-start">الموقع</th>
                    <th className="p-2 text-start">Ω·m</th>
                    <th className="p-2 text-start">معدن</th>
                    <th className="p-2 text-start">العمق</th>
                    <th className="p-2 text-start">التصنيف</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-400">
                        اضغط زر <b className="text-emerald-300">"فحص / SCAN خطوة"</b> (أو مسافة Space) أو <b className="text-amber-300">"مثال تجريبي"</b> لبدء تسجيل خطواتك هنا.
                      </td>
                    </tr>
                  ) : (
                    recentRows.map((c) => {
                      const meta = STEP_CLASS_META[c.classification];
                      return (
                        <tr key={`${c.col}-${c.row}-${c.stepNum}`} className="border-b border-tac-border/50 hover:bg-tac-card/60">
                          <td className="p-1.5 font-mono text-slate-300">{c.stepNum}</td>
                          <td className="p-1.5 font-mono text-white">{c.x},{c.y}م</td>
                          <td className="p-1.5 font-mono text-cyan-300">{c.rhoOhmM}</td>
                          <td className="p-1.5 font-mono text-amber-300">{Math.round(c.metalSignal * 100)}%</td>
                          <td className="p-1.5 font-mono text-slate-200">{c.depthEstM}م</td>
                          <td className="p-1.5">
                            <span
                              className="px-1.5 py-0.5 rounded font-bold whitespace-nowrap border"
                              style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
                            >
                              {meta.shortAr}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="px-3.5 py-3 border-t border-tac-border bg-tac-panel flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={handleCaptureStep}
              disabled={busy}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-l from-emerald-500 to-teal-400 text-slate-950 font-extrabold text-sm hover:brightness-110 transition active:scale-95 disabled:opacity-50"
            >
              <ScanLine className="w-4 h-4" />
              {busy ? 'جاري الفحص...' : 'فحص / SCAN خطوة (Space)'}
            </button>

            <button
              onClick={() => setAutoWalk(!autoWalk)}
              className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl font-bold text-xs border transition ${
                autoWalk ? 'bg-amber-500 text-slate-950 border-amber-300' : 'bg-tac-card text-amber-200 border-amber-500/40'
              }`}
            >
              {autoWalk ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {autoWalk ? 'إيقاف المشي التلقائي' : 'مشي تلقائي'}
            </button>

            <button
              onClick={() => {
                const demo = buildDemoStepCells(cols, rows, stepM, activeA);
                setCells(demo);
                playBeep(1100, 120);
              }}
              className="flex items-center gap-1 px-3 py-2.5 rounded-xl bg-tac-card text-cyan-200 border border-cyan-500/40 font-bold text-xs hover:bg-cyan-500/20"
            >
              <Sparkles className="w-3.5 h-3.5" /> مثال تجريبي
            </button>

            <button
              disabled={cells.length === 0}
              onClick={() => setCells((prev) => prev.slice(0, -1))}
              className="p-2.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border disabled:opacity-40"
              title="تراجع خطوة"
            >
              <Undo2 className="w-4 h-4" />
            </button>

            <button
              onClick={() => { setAutoWalk(false); setCells([]); setAudioPoints([]); setCaptured([]); setCursorX(0); setCursorY(0); }}
              className="p-2.5 rounded-xl bg-tac-card text-red-300 border border-red-500/35"
              title="مسح جديد"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            {sensorMode === 'minelab_audio' && audioPoints.length >= 2 && (
              <>
                {onFuseMinelabWithErt && (
                  <button
                    onClick={() => { onFuseMinelabWithErt(audioPoints); onClose(); }}
                    className="flex items-center gap-1 px-3 py-2.5 rounded-xl bg-violet-500/20 text-violet-200 border border-violet-400/50 font-bold text-xs"
                  >
                    <Layers className="w-3.5 h-3.5" /> دمج فوق ERT
                  </button>
                )}
                {onExportMinelabCsv && (
                  <button
                    onClick={() => onExportMinelabCsv(audioPoints)}
                    className="flex items-center gap-1 px-3 py-2.5 rounded-xl bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 font-bold text-xs"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
                  </button>
                )}
              </>
            )}
          </div>

          <button
            disabled={cells.length < 3}
            onClick={handleConvert3D}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-l from-amber-500 via-yellow-400 to-amber-500 text-slate-950 font-extrabold text-sm shadow-glow-amber hover:brightness-110 transition active:scale-95 disabled:opacity-40"
          >
            <Box className="w-4 h-4" />
            تحويل المربعات إلى مجسم 3D الآن ({cells.length})
          </button>
        </div>
      </div>
    </div>
  );
};
