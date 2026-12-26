import React, { useEffect, useRef, useState } from 'react';
import { Translations } from '../i18n/translations';
import { ColormapId, ERTReading, GPRVolume, VoxelGrid3D } from '../types/geophysics';
import { sampleColormap } from '../engine/colormaps';
import { invertERT2D } from '../engine/dsp/ertInversion';

interface Scientific2DPanelsProps {
  t: Translations;
  grid: VoxelGrid3D;
  gprVolume?: GPRVolume;
  ertReadings: ERTReading[];
  sliceZ: number;
  sliceY: number;
  enableMigration: boolean;
  ertIterations: number;
  colormap: ColormapId;
  onCanvasProbe?: (hit: { x: number; y: number; depthM: number; source: 'cscan' | 'bscan' | 'ert'; screenX: number; screenY: number } | null) => void;
}

export const Scientific2DPanels: React.FC<Scientific2DPanelsProps> = ({
  t,
  grid,
  gprVolume,
  ertReadings,
  sliceZ,
  sliceY,
  enableMigration,
  ertIterations,
  colormap,
  onCanvasProbe
}) => {
  const [rightTab, setRightTab] = useState<'bscan' | 'ert' | 'ves'>('bscan');
  const cScanRef = useRef<HTMLCanvasElement>(null);
  const bScanRef = useRef<HTMLCanvasElement>(null);
  const ertRef = useRef<HTMLCanvasElement>(null);
  const vesRef = useRef<HTMLCanvasElement>(null);

  // 2D C-Scan (Horizontal Slice XY at sliceZ)
  useEffect(() => {
    const canvas = cScanRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 280;
    const h = 180;
    canvas.width = w;
    canvas.height = h;

    const iz = Math.min(grid.nz - 1, Math.max(0, Math.round((sliceZ / grid.sizeZ) * (grid.nz - 1))));
    const img = ctx.createImageData(w, h);
    for (let py = 0; py < h; py++) {
      const fy = (py / (h - 1)) * (grid.ny - 1);
      const y0 = Math.floor(fy);
      const y1 = Math.min(grid.ny - 1, y0 + 1);
      const wy = fy - y0;
      for (let px = 0; px < w; px++) {
        const fx = (px / (w - 1)) * (grid.nx - 1);
        const x0 = Math.floor(fx);
        const x1 = Math.min(grid.nx - 1, x0 + 1);
        const wx = fx - x0;

        const base = iz * grid.nx * grid.ny;
        const v00 = grid.fusedField[base + y0 * grid.nx + x0];
        const v10 = grid.fusedField[base + y0 * grid.nx + x1];
        const v01 = grid.fusedField[base + y1 * grid.nx + x0];
        const v11 = grid.fusedField[base + y1 * grid.nx + x1];
        const val = (v00 * (1 - wx) + v10 * wx) * (1 - wy) + (v01 * (1 - wx) + v11 * wx) * wy;

        const rgb = sampleColormap(colormap, val);
        const i = (py * w + px) * 4;
        img.data[i] = rgb.r;
        img.data[i + 1] = rgb.g;
        img.data[i + 2] = rgb.b;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle grid & Y-profile line overlay
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    for (let k = 1; k < 5; k++) {
      ctx.beginPath();
      ctx.moveTo((w * k) / 5, 0);
      ctx.lineTo((w * k) / 5, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, (h * k) / 5);
      ctx.lineTo(w, (h * k) / 5);
      ctx.stroke();
    }
    const yLine = (sliceY / Math.max(0.1, grid.sizeY)) * h;
    ctx.strokeStyle = 'rgba(251,191,36,0.85)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(0, yLine);
    ctx.lineTo(w, yLine);
    ctx.stroke();
    ctx.setLineDash([]);
  }, [grid, sliceZ, sliceY, colormap]);

  // 2D B-Scan (Vertical Radargram showing raw hyperbolas vs Kirchhoff migrated focus!)
  useEffect(() => {
    if (rightTab !== 'bscan') return;
    const canvas = bScanRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 280;
    const h = 180;
    canvas.width = w;
    canvas.height = h;

    if (gprVolume) {
      const data = enableMigration ? gprVolume.migratedSliceXZ : gprVolume.rawSliceXZ;
      let maxAbs = 1e-6;
      for (let i = 0; i < data.length; i++) {
        if (Math.abs(data[i]) > maxAbs) maxAbs = Math.abs(data[i]);
      }

      const img = ctx.createImageData(w, h);
      for (let py = 0; py < h; py++) {
        const gz = Math.min(gprVolume.samplesZ - 1, Math.floor((py / h) * gprVolume.samplesZ));
        for (let px = 0; px < w; px++) {
          const gx = Math.min(gprVolume.tracesX - 1, Math.floor((px / w) * gprVolume.tracesX));
          const v = data[gz * gprVolume.tracesX + gx] / maxAbs;
          const norm = Math.min(1, Math.max(0, 0.5 + v * 0.65));
          const rgb = sampleColormap(colormap === 'mono' ? 'mono' : 'turbo', norm);
          const i = (py * w + px) * 4;
          img.data[i] = rgb.r;
          img.data[i + 1] = rgb.g;
          img.data[i + 2] = rgb.b;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    } else {
      ctx.fillStyle = '#060b14';
      ctx.fillRect(0, 0, w, h);
    }

    // Current Z-slice indicator
    const zLine = (sliceZ / Math.max(0.1, grid.sizeZ)) * h;
    ctx.strokeStyle = 'rgba(34,211,238,0.85)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(0, zLine);
    ctx.lineTo(w, zLine);
    ctx.stroke();
    ctx.setLineDash([]);
  }, [rightTab, gprVolume, enableMigration, sliceZ, grid.sizeZ, colormap]);

  // 2D ERT Inverted Resistivity Section
  const ertInv = rightTab === 'ert'
    ? invertERT2D(ertReadings, 36, 20, grid.sizeX, grid.sizeZ, ertIterations)
    : null;

  useEffect(() => {
    if (rightTab !== 'ert' || !ertInv) return;
    const canvas = ertRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 280;
    const h = 180;
    canvas.width = w;
    canvas.height = h;

    const img = ctx.createImageData(w, h);
    for (let py = 0; py < h; py++) {
      const iz = Math.min(ertInv.nz - 1, Math.floor((py / h) * ertInv.nz));
      for (let px = 0; px < w; px++) {
        const ix = Math.min(ertInv.nx - 1, Math.floor((px / w) * ertInv.nx));
        const logV = ertInv.resistivityLog10[iz * ertInv.nx + ix];
        // Map log10(10..2500 Ohm*m) -> 0..1
        const norm = Math.min(1, Math.max(0, (logV - 1.0) / 2.4));
        const rgb = sampleColormap('resistivity', norm);
        const i = (py * w + px) * 4;
        img.data[i] = rgb.r;
        img.data[i + 1] = rgb.g;
        img.data[i + 2] = rgb.b;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    ctx.fillStyle = 'rgba(6,11,20,0.72)';
    ctx.fillRect(6, 6, 128, 20);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(`RMS Misfit: ${ertInv.rmsMisfitPct}%`, 12, 20);
  }, [rightTab, ertInv]);

  // VES 1D Sounding Curve (Apparent Resistivity vs Depth)
  useEffect(() => {
    if (rightTab !== 'ves') return;
    const canvas = vesRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 280;
    const h = 180;
    canvas.width = w;
    canvas.height = h;

    ctx.fillStyle = '#060b14';
    ctx.fillRect(0, 0, w, h);

    // Group readings by spacing a
    const byA = new Map<number, number[]>();
    for (const r of ertReadings) {
      const arr = byA.get(r.a) ?? [];
      arr.push(r.rhoApparent);
      byA.set(r.a, arr);
    }
    const pts = Array.from(byA.entries())
      .map(([a, vals]) => ({
        a,
        rho: vals.reduce((s, v) => s + v, 0) / vals.length
      }))
      .sort((x, y) => x.a - y.a);

    // Axes
    const padL = 38, padB = 22, padT = 14, padR = 14;
    const gw = w - padL - padR;
    const gh = h - padT - padB;
    ctx.strokeStyle = '#1f3050';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, gw, gh);

    if (pts.length > 0) {
      const minA = pts[0].a;
      const maxA = Math.max(minA + 1, pts[pts.length - 1].a);
      const minLog = 1;
      const maxLog = 3.5;

      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const x = padL + ((p.a - minA) / (maxA - minA)) * gw;
        const lv = Math.min(maxLog, Math.max(minLog, Math.log10(Math.max(10, p.rho))));
        const y = padT + gh - ((lv - minLog) / (maxLog - minLog)) * gh;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      pts.forEach((p) => {
        const x = padL + ((p.a - minA) / (maxA - minA)) * gw;
        const lv = Math.min(maxLog, Math.max(minLog, Math.log10(Math.max(10, p.rho))));
        const y = padT + gh - ((lv - minLog) / (maxLog - minLog)) * gh;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText('Ω·m', 6, padT + 10);
    ctx.fillText('Spacing a (m)', padL + gw / 2 - 36, h - 6);
  }, [rightTab, ertReadings]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {/* Left: 2D C-Scan */}
      <div className="panel-glass rounded-2xl p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold text-white">{t.cScanTitle}</h3>
            <p className="text-[10px] text-slate-400">
              مقطع أفقي عند عمق <span className="text-cyan-400 font-mono font-bold">{sliceZ.toFixed(2)} م</span>
            </p>
          </div>
          <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-tac-bg text-cyan-300 border border-tac-border">
            X-Y PLAN
          </span>
        </div>
        <div className="w-full h-44 bg-tac-bg rounded-xl overflow-hidden border border-tac-border">
          <canvas
            ref={cScanRef}
            className="w-full h-full block cursor-crosshair touch-none"
            onPointerMove={(e) => {
              if (!onCanvasProbe) return;
              const r = e.currentTarget.getBoundingClientRect();
              const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
              const fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
              onCanvasProbe({
                x: fx * grid.sizeX,
                y: fy * grid.sizeY,
                depthM: sliceZ,
                source: 'cscan',
                screenX: e.clientX - r.left,
                screenY: e.clientY - r.top
              });
            }}
            onPointerLeave={() => onCanvasProbe?.(null)}
          />
        </div>
      </div>

      {/* Right: Tabbed B-Scan / ERT Inversion / VES Sounding */}
      <div className="panel-glass rounded-2xl p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {[
              { id: 'bscan', label: 'B-Scan GPR' },
              { id: 'ert', label: 'ERT (Ω·m)' },
              { id: 'ves', label: 'VES' }
            ].map((tb) => (
              <button
                key={tb.id}
                onClick={() => setRightTab(tb.id as 'bscan' | 'ert' | 'ves')}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition ${
                  rightTab === tb.id
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                    : 'bg-tac-bg text-slate-400 border-tac-border hover:text-white'
                }`}
              >
                {tb.label}
              </button>
            ))}
          </div>
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-tac-bg border border-tac-border text-emerald-400">
            {rightTab === 'bscan'
              ? enableMigration
                ? 'KIRCHHOFF ON'
                : 'RAW HYPERBOLA'
              : rightTab === 'ert'
              ? `ITER ${ertIterations}`
              : `${ertReadings.length} PTS`}
          </span>
        </div>

        <div className="w-full h-44 bg-tac-bg rounded-xl overflow-hidden border border-tac-border">
          {rightTab === 'bscan' && (
            <canvas
              ref={bScanRef}
              className="w-full h-full block cursor-crosshair touch-none"
              onPointerMove={(e) => {
                if (!onCanvasProbe) return;
                const r = e.currentTarget.getBoundingClientRect();
                const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
                const fz = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
                onCanvasProbe({
                  x: fx * grid.sizeX,
                  y: sliceY,
                  depthM: fz * grid.sizeZ,
                  source: 'bscan',
                  screenX: e.clientX - r.left,
                  screenY: e.clientY - r.top
                });
              }}
              onPointerLeave={() => onCanvasProbe?.(null)}
            />
          )}
          {rightTab === 'ert' && (
            <canvas
              ref={ertRef}
              className="w-full h-full block cursor-crosshair touch-none"
              onPointerMove={(e) => {
                if (!onCanvasProbe) return;
                const r = e.currentTarget.getBoundingClientRect();
                const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
                const fz = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
                onCanvasProbe({
                  x: fx * grid.sizeX,
                  y: sliceY,
                  depthM: fz * grid.sizeZ,
                  source: 'ert',
                  screenX: e.clientX - r.left,
                  screenY: e.clientY - r.top
                });
              }}
              onPointerLeave={() => onCanvasProbe?.(null)}
            />
          )}
          {rightTab === 'ves' && <canvas ref={vesRef} className="w-full h-full block" />}
        </div>
      </div>
    </div>
  );
};
