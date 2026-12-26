import React, { useEffect, useImperativeHandle, useRef, forwardRef, useState } from 'react';
import {
  Camera,
  Crosshair,
  Eye,
  Map as MapIcon,
  Pause,
  Play,
  Ruler,
  RotateCcw,
  Trash2
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  BackgroundSettings,
  ColormapId,
  LayerVisibility,
  LiveProbeReading,
  Measurement3D,
  Target3D,
  VoxelGrid3D
} from '../types/geophysics';
import { COLORMAP_LABELS, colormapCssGradient } from '../engine/colormaps';
import { CameraPreset, HoverProbeHit, SceneEngine } from '../engine/renderer3d/SceneEngine';
import { IsosurfaceMesh } from '../engine/geometry/marchingCubes';

export interface Viewport3DHandle {
  focusOnTarget: (target: Target3D) => void;
  capturePNG: () => string | null;
  getMeshes: () => Array<{ name: string; mesh: IsosurfaceMesh }>;
}

interface Viewport3DStageProps {
  t: Translations;
  grid: VoxelGrid3D;
  targets: Target3D[];
  isoThreshold: number;
  layers: LayerVisibility;
  onLayersChange: (next: LayerVisibility) => void;
  colormap: ColormapId;
  onColormapChange: (c: ColormapId) => void;
  selectedTargetId: string | null;
  onSelectTarget: (id: string) => void;
  sliceZ: number;
  onSliceZChange: (v: number) => void;
  sliceX: number;
  onSliceXChange: (v: number) => void;
  sliceY: number;
  onSliceYChange: (v: number) => void;
  measureMode: boolean;
  onMeasureModeChange: (active: boolean) => void;
  measurement: Measurement3D;
  onMeasurementUpdate: (m: Measurement3D) => void;
  onSnapshotToast: (msg: string) => void;
  probeTouchLock: boolean;
  onProbeTouchLockChange: (active: boolean) => void;
  onHoverProbe: (hit: HoverProbeHit | null) => void;
  liveProbe: LiveProbeReading | null;
  bgSettings: BackgroundSettings;
  terrainOverlayUrl?: string | null;
  onTerrainOverlayChange?: (url: string | null) => void;
  geoMarkers?: Array<{ x: number; y: number; z: number; title: string }>;
}

export const Viewport3DStage = forwardRef<Viewport3DHandle, Viewport3DStageProps>(
  (
    {
      t,
      grid,
      targets,
      isoThreshold,
      layers,
      onLayersChange,
      colormap,
      onColormapChange,
      selectedTargetId,
      onSelectTarget,
      sliceZ,
      onSliceZChange,
      sliceX,
      onSliceXChange,
      sliceY,
      onSliceYChange,
      measureMode,
      onMeasureModeChange,
      measurement,
      onMeasurementUpdate,
      onSnapshotToast,
      probeTouchLock,
      onProbeTouchLockChange,
      onHoverProbe,
      liveProbe,
      bgSettings,
      terrainOverlayUrl,
      onTerrainOverlayChange,
      geoMarkers
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const engineRef = useRef<SceneEngine | null>(null);
    const [autoPlaySlices, setAutoPlaySlices] = useState(false);

    const onSelectRef = useRef(onSelectTarget);
    const onMeasureRef = useRef(onMeasurementUpdate);
    const onHoverRef = useRef(onHoverProbe);
    onSelectRef.current = onSelectTarget;
    onMeasureRef.current = onMeasurementUpdate;
    onHoverRef.current = onHoverProbe;

    useEffect(() => {
      if (!containerRef.current) return;
      const engine = new SceneEngine(containerRef.current, {
        onSelectTarget: (id) => onSelectRef.current(id),
        onMeasureUpdate: (m) => onMeasureRef.current(m),
        onHoverProbe: (hit) => onHoverRef.current(hit)
      });
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    }, []);

    // Rebuild 3D geometry when volumetric data, layers, or threshold change
    useEffect(() => {
      engineRef.current?.updateData(
        grid,
        targets,
        isoThreshold,
        layers,
        colormap,
        selectedTargetId,
        sliceZ,
        sliceX,
        sliceY
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [grid, targets, isoThreshold, layers, selectedTargetId]);

    // Ultra-fast slice-only texture update on slider drags
    useEffect(() => {
      engineRef.current?.updateSlicesOnly(sliceZ, sliceX, sliceY, layers, colormap);
    }, [sliceZ, sliceX, sliceY, colormap, layers]);

    useEffect(() => {
      engineRef.current?.setMeasureMode(measureMode);
    }, [measureMode]);

    useEffect(() => {
      engineRef.current?.setProbeTouchLock(probeTouchLock);
    }, [probeTouchLock]);

    useEffect(() => {
      engineRef.current?.setTransparentBackground(bgSettings.applyTo3D);
    }, [bgSettings.applyTo3D]);

    useEffect(() => {
      engineRef.current?.setGeoTerrainOverlay(terrainOverlayUrl ?? null);
    }, [terrainOverlayUrl]);

    useEffect(() => {
      engineRef.current?.setGeoMarkers(geoMarkers ?? []);
    }, [geoMarkers, grid]);

    // 16) Auto C-Scan Depth Slicer animated flythrough (0.10m steps)
    useEffect(() => {
      if (!autoPlaySlices) return;
      const timer = window.setInterval(() => {
        const next = sliceZ + 0.1;
        onSliceZChange(next > grid.sizeZ ? 0.1 : Number(next.toFixed(2)));
      }, 140);
      return () => window.clearInterval(timer);
    }, [autoPlaySlices, sliceZ, grid.sizeZ, onSliceZChange]);

    useImperativeHandle(ref, () => ({
      focusOnTarget: (target) => engineRef.current?.focusOnTarget(target),
      capturePNG: () => engineRef.current?.captureSnapshotPNG() ?? null,
      getMeshes: () => engineRef.current?.getExportableMeshes() ?? []
    }));

    const handleCamera = (p: CameraPreset) => engineRef.current?.setCameraPreset(p);

    const handleSnapshot = () => {
      const dataUrl = engineRef.current?.captureSnapshotPNG();
      if (!dataUrl) return;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `wahidgold9_3d_snapshot_${Date.now()}.png`;
      a.click();
      onSnapshotToast('تم حفظ لقطة 3D عالية الدقة بنجاح.');
    };

    const toggleLayer = (key: keyof LayerVisibility) =>
      onLayersChange({ ...layers, [key]: !layers[key] });

    return (
      <div className="panel-glass rounded-2xl overflow-hidden flex flex-col shadow-glow-cyan">
        {/* Top Bar */}
        <div className="px-3 py-2 border-b border-tac-border flex flex-wrap items-center justify-between gap-2 bg-tac-panel">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-cyan-500/20 text-cyan-400 flex items-center justify-center text-[11px] font-bold">
              3
            </span>
            <h2 className="text-xs sm:text-sm font-bold text-white">{t.module3Title}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <select
              aria-label="Colormap selector"
              value={colormap}
              onChange={(e) => onColormapChange(e.target.value as ColormapId)}
              className="bg-tac-bg border border-tac-border rounded-lg px-2 py-1 text-[10px] text-slate-200 focus:border-cyan-500 outline-none"
            >
              {(Object.keys(COLORMAP_LABELS) as ColormapId[]).map((c) => (
                <option key={c} value={c}>
                  {COLORMAP_LABELS[c]}
                </option>
              ))}
            </select>

            <button
              onClick={() => onProbeTouchLockChange(!probeTouchLock)}
              title={t.probeToggle}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border font-bold text-[10px] transition ${
                probeTouchLock
                  ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400 shadow-glow-emerald'
                  : 'bg-tac-card text-slate-300 border-tac-border hover:border-emerald-400/50'
              }`}
            >
              <Crosshair className="w-3 h-3" />
              <span className="hidden sm:inline">{t.probeToggle}</span>
            </button>

            <button
              onClick={() => onMeasureModeChange(!measureMode)}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border font-bold text-[10px] transition ${
                measureMode
                  ? 'bg-amber-500/25 text-amber-200 border-amber-400'
                  : 'bg-tac-card text-slate-300 border-tac-border hover:border-amber-400/50'
              }`}
            >
              <Ruler className="w-3 h-3" />
              <span className="hidden sm:inline">{t.measure3D}</span>
            </button>

            <button
              onClick={handleSnapshot}
              title="PNG Snapshot"
              className="p-1.5 rounded-lg bg-tac-card text-slate-300 border border-tac-border hover:border-cyan-500/50 transition"
            >
              <Camera className="w-3.5 h-3.5 text-cyan-400" />
            </button>

            <div className="flex items-center gap-1">
              {([
                ['iso', t.camIso],
                ['top', t.camTop],
                ['front', t.camFront],
                ['side', t.camSide]
              ] as Array<[CameraPreset, string]>).map(([preset, label]) => (
                <button
                  key={preset}
                  onClick={() => handleCamera(preset)}
                  className="px-2 py-1 rounded-lg bg-tac-card text-[10px] font-bold text-slate-300 border border-tac-border hover:border-cyan-500/50 hover:text-cyan-300 transition"
                >
                  {label}
                </button>
              ))}
              <button
                onClick={() => handleCamera('reset')}
                title={t.camReset}
                className="p-1.5 rounded-lg bg-tac-card text-slate-300 border border-tac-border hover:border-cyan-500/50"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* WebGL Canvas */}
        <div className={`relative w-full h-[360px] sm:h-[430px] lg:h-[460px] ${bgSettings.applyTo3D ? 'bg-transparent' : 'bg-tac-bg'}`}>
          <div ref={containerRef} className="w-full h-full" />

          {/* Floating Live Probe Tooltip on 3D Hover/Touch */}
          {liveProbe && liveProbe.active && liveProbe.source === '3d' && (
            <div
              className="pointer-events-none absolute z-20 max-w-[235px] rounded-xl bg-slate-950/92 border border-amber-400/70 backdrop-blur-md p-2 text-[10px] shadow-glow-amber"
              style={{
                left: Math.min(Math.max(12, liveProbe.screenX + 14), 360),
                top: Math.min(Math.max(12, liveProbe.screenY + 14), 260)
              }}
            >
              <div className="flex items-center justify-between gap-2 font-mono font-extrabold text-amber-300 border-b border-tac-border/80 pb-1 mb-1">
                <span>عمق: {liveProbe.depthM} م</span>
                <span className="text-cyan-300">{liveProbe.resistivityOhmM} Ω·m</span>
              </div>
              <div className="text-white font-bold truncate">{liveProbe.metalSummaryAr}</div>
              <div className="text-violet-300 truncate">حجر/صخر: {liveProbe.topRock.nameAr}</div>
              <div className="text-rose-300 truncate">
                زئبق: {liveProbe.topMercury.nameAr} ({liveProbe.topMercury.matchPct}%)
              </div>
              <div className="text-[9px] font-mono text-slate-400 mt-0.5">
                X:{liveProbe.x}م • Y:{liveProbe.y}م • IP:{liveProbe.ipMvv}mV/V
              </div>
            </div>
          )}

          {/* Floating Legend */}
          <div className="absolute top-2.5 right-2.5 pointer-events-none bg-tac-bg/85 backdrop-blur-md p-2 rounded-xl border border-tac-border/80 flex flex-col gap-1 text-[10px]">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-cyan-400" /> فراغ / غرفة / قبر
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> غير حديدي (ذهب/نحاس/فضة)
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> مياه جوفية / طبقة موصلة
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-violet-400" /> عرق تمعدن / كوارتز (IP)
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-red-500" /> حديد / شظايا (Ferrous)
            </div>
          </div>

          {/* 3D Measurement Readout Banner */}
          {measureMode && (
            <div className="absolute top-2.5 left-2.5 bg-amber-950/90 border border-amber-400/60 backdrop-blur-md px-3 py-2 rounded-xl text-[11px] flex items-center gap-2.5">
              <div>
                <div className="font-bold text-amber-300">
                  {measurement.p2
                    ? `المسافة: ${measurement.distanceM} م`
                    : measurement.p1
                    ? 'انقر النقطة الثانية في 3D...'
                    : 'انقر نقطتين على أي مقطع أو مجسم'}
                </div>
                {measurement.p2 && (
                  <div className="text-[10px] font-mono text-amber-100/90">
                    ΔX:{measurement.dx}م • ΔY:{measurement.dy}م • ΔZ:{measurement.dz}م
                  </div>
                )}
              </div>
              {measurement.p1 && (
                <button
                  onClick={() => engineRef.current?.clearMeasurement()}
                  className="p-1 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-200"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Layer Visibility Pills (Bottom) */}
          <div className="absolute bottom-2.5 right-2.5 left-2.5 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="flex flex-wrap gap-1 pointer-events-auto">
              {[
                { key: 'soilCutaway', label: 'عزل التربة' },
                { key: 'voids', label: 'فراغات' },
                { key: 'nonFerrous', label: 'ثمين (PI)' },
                { key: 'ferrous', label: 'حديد' },
                { key: 'water', label: 'مياه' },
                { key: 'mineralVeins', label: 'عروق IP' },
                { key: 'wireframeOverlay', label: 'شبكة' },
                { key: 'topography', label: 'تضاريس' },
                { key: 'boundingBoxes', label: 'إطارات' },
                { key: 'sliceZ', label: 'Z' },
                { key: 'sliceX', label: 'X' },
                { key: 'sliceY', label: 'Y' },
                { key: 'piHeatmap', label: 'حرارة مدمجة' }
              ].map((btn) => {
                const active = layers[btn.key as keyof LayerVisibility];
                return (
                  <button
                    key={btn.key}
                    onClick={() => toggleLayer(btn.key as keyof LayerVisibility)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border backdrop-blur-md transition flex items-center gap-1 ${
                      active
                        ? 'bg-cyan-500/25 text-cyan-100 border-cyan-400/60'
                        : 'bg-tac-bg/80 text-slate-400 border-tac-border hover:text-white'
                    }`}
                  >
                    <Eye className="w-2.5 h-2.5 opacity-70" />
                    {btn.label}
                  </button>
                );
              })}
            </div>

            {/* Colormap Bar */}
            <div className="hidden xl:flex items-center gap-1.5 bg-tac-bg/85 backdrop-blur-md px-2 py-1 rounded-lg border border-tac-border text-[9px] text-slate-300 pointer-events-auto">
              <span>Low</span>
              <span
                className="w-20 h-2 rounded-full"
                style={{ background: colormapCssGradient(colormap) }}
              />
              <span>High</span>
            </div>
          </div>
        </div>

        {/* Live Subsurface Probe Docked Strip */}
        <div className="px-3 py-1.5 bg-slate-950/90 border-t border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-[10px]">
          {liveProbe && liveProbe.active ? (
            <>
              <span className="font-mono font-bold text-amber-300">
                ● العمق: <b className="text-white">{liveProbe.depthM} م</b> ({liveProbe.resistivityOhmM} Ω·m)
              </span>
              <span className="text-cyan-200 font-bold truncate max-w-[200px]">
                المعدن: {liveProbe.metalSummaryAr}
              </span>
              <span className="text-violet-300 truncate max-w-[180px]">
                الصخر: {liveProbe.topRock.nameAr}
              </span>
              <span className="text-rose-300 truncate max-w-[180px]">
                الزئبق: {liveProbe.topMercury.formula} ({liveProbe.topMercury.matchPct}%)
              </span>
            </>
          ) : (
            <span className="text-slate-400">
              مرّر الماوس أو فعّل "مجس الفحص (لمس/ماوس)" وضع إصبعك فوق أي هدف أو مقطع 3D/2D لقراءة العمق ونوع المعدن والحجر والزئبق فوراً.
            </span>
          )}
        </div>

        {/* Synchronized Z / X / Y Slicers */}
        <div className="px-3.5 py-2.5 bg-tac-panel border-t border-tac-border grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
          <div className="flex flex-col gap-1">
            <div className="flex justify-between items-center gap-1">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-cyan-300">{t.depthSlice}</span>
                <button
                  onClick={() => setAutoPlaySlices(!autoPlaySlices)}
                  title="Auto C-Scan Video Slicer (10cm)"
                  className={`p-1 rounded border text-[9px] ${
                    autoPlaySlices ? 'bg-cyan-500 text-slate-950 border-cyan-300' : 'bg-tac-card text-cyan-300 border-tac-border'
                  }`}
                >
                  {autoPlaySlices ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                </button>
                {onTerrainOverlayChange && (
                  <label title="تحميل خريطة جوية/قمر صناعي فوق التضاريس 3D" className="p-1 rounded border bg-tac-card text-emerald-300 border-tac-border cursor-pointer">
                    <MapIcon className="w-2.5 h-2.5" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const r = new FileReader();
                        r.onload = () => typeof r.result === 'string' && onTerrainOverlayChange(r.result);
                        r.readAsDataURL(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
              <span className="font-mono font-bold text-white">{sliceZ.toFixed(2)} م</span>
            </div>
            <input
              type="range"
              min={0}
              max={grid.sizeZ}
              step={0.1}
              value={sliceZ}
              onChange={(e) => onSliceZChange(parseFloat(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="font-bold text-amber-300">{t.sliceX}</span>
              <span className="font-mono font-bold text-white">{sliceX.toFixed(1)} م</span>
            </div>
            <input
              type="range"
              min={0}
              max={grid.sizeX}
              step={0.2}
              value={sliceX}
              onChange={(e) => onSliceXChange(parseFloat(e.target.value))}
              className="w-full amber-slider"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="font-bold text-emerald-300">{t.sliceY}</span>
              <span className="font-mono font-bold text-white">{sliceY.toFixed(1)} م</span>
            </div>
            <input
              type="range"
              min={0}
              max={grid.sizeY}
              step={0.2}
              value={sliceY}
              onChange={(e) => onSliceYChange(parseFloat(e.target.value))}
              className="w-full emerald-slider"
            />
          </div>
        </div>
      </div>
    );
  }
);

Viewport3DStage.displayName = 'Viewport3DStage';
