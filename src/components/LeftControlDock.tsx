import React, { useState } from 'react';
import {
  Clock,
  Layers,
  Sliders,
  Upload,
  Gauge,
  Compass
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  DSPSettings,
  DeviceProfileId,
  LorenzCoilType,
  SoilType,
  Survey4D,
  VoxelGrid3D
} from '../types/geophysics';
import { DEVICE_PROFILES } from '../engine/hardware/deviceProfiles';
import { estimateCoilDetectionEnvelope } from '../engine/dsp/metalDecay';

interface LeftControlDockProps {
  t: Translations;
  grid: VoxelGrid3D;
  deviceProfile: DeviceProfileId;
  onDeviceProfileChange: (p: DeviceProfileId) => void;
  onFileImport: (file: File) => void;
  dsp: DSPSettings;
  onDspChange: (next: DSPSettings) => void;
  survey4D: Survey4D;
  onSurvey4DChange: (next: Survey4D) => void;
  normalizeMoisture4D: boolean;
  onNormalizeMoisture4DChange: (v: boolean) => void;
  lastImportedLabel: string | null;
}

const SOIL_VELOCITIES: Record<SoilType, { v: number; label: string }> = {
  dry_sand: { v: 0.14, label: 'رمل جاف (0.14 م/ن.ث — εr≈4.6)' },
  limestone: { v: 0.11, label: 'صخر جيري (0.11 م/ن.ث — εr≈7.4)' },
  loam: { v: 0.1, label: 'تربة عادية متوسطة (0.10 م/ن.ث — εr≈9)' },
  wet_clay: { v: 0.06, label: 'طين رطب / موصل (0.06 م/ن.ث — εr≈25)' },
  mineralized: { v: 0.085, label: 'تربة متمعدنة (0.085 م/ن.ث)' }
};

export const LeftControlDock: React.FC<LeftControlDockProps> = ({
  t,
  grid,
  deviceProfile,
  onDeviceProfileChange,
  onFileImport,
  dsp,
  onDspChange,
  survey4D,
  onSurvey4DChange,
  normalizeMoisture4D,
  onNormalizeMoisture4DChange,
  lastImportedLabel
}) => {
  const [coilType, setCoilType] = useState<LorenzCoilType>('1x1m');
  const [targetDiamCm, setTargetDiamCm] = useState(40);
  const [isDragOver, setIsDragOver] = useState(false);

  const coilEst = estimateCoilDetectionEnvelope(coilType, targetDiamCm, dsp.soilType);
  const profile = DEVICE_PROFILES[deviceProfile];

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onFileImport(f);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* MODULE 1: Universal Data Ingestion */}
      <section className="panel-glass rounded-2xl p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between border-b border-tac-border pb-2">
          <h2 className="text-xs sm:text-sm font-bold text-cyan-400 flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-cyan-500/20 flex items-center justify-center text-[11px]">
              1
            </span>
            {t.module1Title}
          </h2>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-tac-bg text-emerald-400 border border-tac-border font-mono">
            {lastImportedLabel ?? 'SYNC'}
          </span>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t.deviceProfile}</label>
          <select
            value={deviceProfile}
            onChange={(e) => onDeviceProfileChange(e.target.value as DeviceProfileId)}
            className="w-full bg-tac-bg border border-tac-border rounded-xl px-2.5 py-1.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
          >
            {Object.values(DEVICE_PROFILES).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">{profile.strengths}</p>
        </div>

        <label
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-xl p-2.5 text-center cursor-pointer transition bg-tac-bg/60 ${
            isDragOver
              ? 'border-cyan-400 bg-cyan-500/10'
              : 'border-tac-border hover:border-cyan-500/60'
          }`}
        >
          <input
            type="file"
            className="hidden"
            accept=".csv,.txt,.sgy,.segy,.dzt,.dzx,.rd3,.rd7,.rad,.dt1,.hd,.iprb,.iprh,.dt,.prz,.stg,.pro,.s4k,.grd,.xyz,.mag,.stn,.gpx,.dxf,.nmea,.json,.wg9,.dat"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFileImport(f);
              e.target.value = '';
            }}
          />
          <Upload className="w-5 h-5 mx-auto text-cyan-400 mb-1" />
          <p className="text-xs font-bold text-slate-200">{t.importDropTitle}</p>
          <p className="text-[9px] text-slate-400 leading-relaxed">
            pulseEKKO (.dt1/.hd) • GSSI (.dzt/.dzx) • MALÅ (.rd7/.rad) • ImpulseRadar (.iprb) • Lorenz Z2 • ESP32 • ABEM/Syscal/AGI • RTK NMEA
          </p>
        </label>

        {/* Telemetry Grid */}
        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
          <div className="bg-tac-bg rounded-xl p-2 border border-tac-border/70">
            <span className="text-slate-400 block">{t.fieldDims}</span>
            <span className="font-mono font-bold text-white">
              {grid.sizeX}×{grid.sizeY} م
            </span>
          </div>
          <div className="bg-tac-bg rounded-xl p-2 border border-tac-border/70">
            <span className="text-slate-400 block">{t.maxDepth}</span>
            <span className="font-mono font-bold text-cyan-400">{grid.sizeZ.toFixed(1)} م</span>
          </div>
          <div className="bg-tac-bg rounded-xl p-2 border border-tac-border/70">
            <span className="text-slate-400 block">{t.activeChannels}</span>
            <span className="font-mono font-bold text-emerald-400 truncate block">
              ERT+IP+PI+GPR
            </span>
          </div>
          <div className="bg-tac-bg rounded-xl p-2 border border-tac-border/70">
            <span className="text-slate-400 block flex items-center gap-1">
              <Compass className="w-2.5 h-2.5" /> {t.gpsCoords}
            </span>
            <span className="font-mono font-bold text-amber-400">
              {grid.originGps.lat.toFixed(2)}°, {grid.originGps.lon.toFixed(2)}°
            </span>
          </div>
        </div>

        {/* Lorenz Z2 Coil Depth Estimator */}
        <div className="bg-tac-bg/90 rounded-xl p-2.5 border border-amber-500/25 flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
            <Gauge className="w-3.5 h-3.5" /> {t.coilCalculator}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={coilType}
              onChange={(e) => setCoilType(e.target.value as LorenzCoilType)}
              className="bg-tac-card border border-tac-border rounded-lg px-2 py-1 text-[10px] text-white"
            >
              <option value="35cm_dd">35cm DD</option>
              <option value="1x1m">1×1m Frame</option>
              <option value="1.5x1.5m">1.5×1.5m Frame</option>
              <option value="2x2m">2×2m Frame</option>
            </select>
            <input
              type="number"
              min={5}
              max={200}
              value={targetDiamCm}
              onChange={(e) => setTargetDiamCm(Number(e.target.value) || 20)}
              className="bg-tac-card border border-tac-border rounded-lg px-2 py-1 text-[10px] text-white font-mono"
              placeholder="cm"
            />
          </div>
          <div className="flex justify-between text-[10px] text-slate-300">
            <span>العمق المثالي: <b className="text-emerald-400 font-mono">{coilEst.optimalDepthM} م</b></span>
            <span>الأقصى: <b className="text-amber-400 font-mono">{coilEst.maxDepthM} م</b></span>
          </div>
        </div>
      </section>

      {/* MODULE 2: Geophysical DSP Engine */}
      <section className="panel-glass rounded-2xl p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between border-b border-tac-border pb-2">
          <h2 className="text-xs sm:text-sm font-bold text-cyan-400 flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-cyan-500/20 flex items-center justify-center text-[11px]">
              2
            </span>
            {t.module2Title}
          </h2>
          <Sliders className="w-3.5 h-3.5 text-emerald-400" />
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t.soilCalibration}</label>
          <select
            value={dsp.soilType}
            onChange={(e) => {
              const st = e.target.value as SoilType;
              onDspChange({ ...dsp, soilType: st, soilVelocity: SOIL_VELOCITIES[st].v });
            }}
            className="w-full bg-tac-bg border border-tac-border rounded-xl px-2.5 py-1.5 text-[11px] text-white focus:border-cyan-500 focus:outline-none"
          >
            {(Object.keys(SOIL_VELOCITIES) as SoilType[]).map((k) => (
              <option key={k} value={k}>
                {SOIL_VELOCITIES[k].label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">{t.interpolation}</label>
          <div className="grid grid-cols-3 gap-1 text-[10px]">
            {(['kriging', 'bicubic', 'idw'] as const).map((m) => (
              <button
                key={m}
                onClick={() => onDspChange({ ...dsp, interpolationMethod: m })}
                className={`py-1 rounded-lg font-bold border uppercase transition ${
                  dsp.interpolationMethod === m
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                    : 'bg-tac-bg text-slate-400 border-tac-border hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 text-[11px]">
          {[
            { key: 'enableDewow', label: t.dewowDrift },
            { key: 'enableDespike', label: t.despikeHampel },
            { key: 'enableMedian', label: t.medianFilter },
            { key: 'enableDestripe', label: t.destripeZigzag },
            { key: 'enableMigration', label: t.kirchhoffMigration }
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-tac-bg border border-tac-border/70 cursor-pointer hover:border-cyan-500/40"
            >
              <span className="text-slate-200 font-semibold truncate">{item.label}</span>
              <input
                type="checkbox"
                checked={Boolean(dsp[item.key as keyof DSPSettings])}
                onChange={(e) =>
                  onDspChange({ ...dsp, [item.key]: e.target.checked })
                }
                className="w-4 h-4 accent-cyan-500 cursor-pointer shrink-0"
              />
            </label>
          ))}
        </div>

        {/* Sliders */}
        <div className="flex flex-col gap-2 pt-1 text-[11px]">
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-slate-300">{t.secGain}</span>
              <span className="font-mono font-bold text-cyan-400">{dsp.secGain.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.8}
              step={0.1}
              value={dsp.secGain}
              onChange={(e) => onDspChange({ ...dsp, secGain: parseFloat(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span className="text-slate-300">{t.isoThreshold}</span>
              <span className="font-mono font-bold text-amber-400">
                {Math.round(dsp.isoThreshold * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.15}
              max={0.8}
              step={0.05}
              value={dsp.isoThreshold}
              onChange={(e) => onDspChange({ ...dsp, isoThreshold: parseFloat(e.target.value) })}
              className="w-full amber-slider"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span className="text-slate-300">{t.ertIterations}</span>
              <span className="font-mono font-bold text-emerald-400">{dsp.ertIterations}</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={dsp.ertIterations}
              onChange={(e) => onDspChange({ ...dsp, ertIterations: parseInt(e.target.value, 10) })}
              className="w-full emerald-slider"
            />
          </div>
        </div>
      </section>

      {/* 4D Time-Lapse & Fusion Controls */}
      <section className="panel-glass rounded-2xl p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between border-b border-tac-border pb-1.5">
          <h3 className="text-xs font-bold text-violet-300 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" /> {t.timeLapse4D}
          </h3>
          <Layers className="w-3.5 h-3.5 text-slate-400" />
        </div>

        {survey4D.snapshots.length >= 2 ? (
          <div className="flex flex-col gap-2 text-[11px]">
            <div className="flex items-center justify-between text-slate-300">
              <span>{survey4D.snapshots[0].label}</span>
              <span>{survey4D.snapshots[1].label}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={survey4D.blendAlpha}
              onChange={(e) =>
                onSurvey4DChange({ ...survey4D, blendAlpha: parseFloat(e.target.value) })
              }
              className="w-full violet-slider"
            />
            <label className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-tac-bg border border-tac-border cursor-pointer">
              <span className="text-violet-300 font-bold">{t.diffMode}</span>
              <input
                type="checkbox"
                checked={survey4D.diffMode}
                onChange={(e) =>
                  onSurvey4DChange({ ...survey4D, diffMode: e.target.checked })
                }
                className="w-4 h-4 accent-violet-500"
              />
            </label>
            <label className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-tac-bg border border-emerald-500/30 cursor-pointer">
              <span className="text-emerald-300 font-bold">تطبيع رطوبة التربة (4D Moisture Norm)</span>
              <input
                type="checkbox"
                checked={normalizeMoisture4D}
                onChange={(e) => onNormalizeMoisture4DChange(e.target.checked)}
                className="w-4 h-4 accent-emerald-500"
              />
            </label>
          </div>
        ) : (
          <p className="text-[10px] text-slate-400 leading-relaxed">
            يدعم هذا المشروع لقطات زمنية متعددة (4D). اختر سيناريو "التحليل الزمني 4D" من القائمة العلوية أو التقط مسحاً ثانياً لنفس المربع للمقارنة.
          </p>
        )}
      </section>
    </div>
  );
};
