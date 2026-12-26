import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  MapPin,
  Radio,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { GeoCoordinate, Target3D } from '../types/geophysics';
import {
  offsetGpsByMeters,
  triangulateBearings2D
} from '../engine/dsp/radarNavigation';

interface RadarSweepModalProps {
  open: boolean;
  onClose: () => void;
  targets: Target3D[];
  originGps: GeoCoordinate;
  onSendPointToSatellite: (lat: number, lon: number, title: string) => void;
}

function playSonarPing(freq = 1100, gainVal = 0.06) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gainVal, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
    setTimeout(() => ctx.close(), 240);
  } catch {
    // ignore audio block
  }
}

export const RadarSweepModal: React.FC<RadarSweepModalProps> = ({
  open,
  onClose,
  targets,
  originGps,
  onSendPointToSatellite
}) => {
  const [mode, setMode] = useState<'targets' | 'triangulation'>('targets');
  const [rangeM, setRangeM] = useState<number>(25);
  const [headingDeg, setHeadingDeg] = useState<number>(42);
  const [soundOn, setSoundOn] = useState<boolean>(false);

  // 2-Point Azimuth Triangulation for field L-Rod / Compass observations
  const [ptA, setPtA] = useState({ x: 0, y: 0, deg: 52 });
  const [ptB, setPtB] = useState({ x: 10, y: 0, deg: 325 });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const angleRef = useRef<number>(40);
  const lastPingRef = useRef<number>(0);

  const intersection = useMemo(
    () =>
      triangulateBearings2D(
        { x: ptA.x, y: ptA.y, bearingDeg: ptA.deg },
        { x: ptB.x, y: ptB.y, bearingDeg: ptB.deg }
      ),
    [ptA, ptB]
  );

  // Convert real 3D targets to polar blips around (6,6) survey center
  const blips = useMemo(() => {
    if (mode === 'triangulation' && intersection) {
      const dist = Math.hypot(intersection.x - 5, intersection.y - 5);
      const az = ((Math.atan2(intersection.x - 5, intersection.y - 5) * 180) / Math.PI + 360) % 360;
      return [{ id: 'tri-hit', label: 'تقاطع التثليث', distM: Number(dist.toFixed(1)), azimuthDeg: Number(az.toFixed(1)), depthM: 0, color: '#fbbf24' }];
    }
    return targets.slice(0, 8).map((t) => {
      const dx = t.centroid.x - 6;
      const dy = t.centroid.y - 6;
      const distM = Math.max(2, Math.hypot(dx, dy) * 2.4);
      const az = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
      const color = t.fusionConfirmed
        ? '#fbbf24'
        : t.category === 'water'
        ? '#3b82f6'
        : t.category === 'boulder_trash'
        ? '#ef4444'
        : '#22d3ee';
      return { id: t.id, label: t.label, distM: Number(distM.toFixed(1)), azimuthDeg: Number(az.toFixed(1)), depthM: t.depthM, color };
    });
  }, [mode, targets, intersection]);

  // Listen to real device compass heading when available
  useEffect(() => {
    if (!open) return;
    const onOrient = (e: DeviceOrientationEvent) => {
      if (typeof e.alpha === 'number') setHeadingDeg(Math.round((360 - e.alpha) % 360));
    };
    window.addEventListener('deviceorientation', onOrient);
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, [open]);

  // 60 FPS animated Polar Radar Sweep Canvas
  useEffect(() => {
    if (!open) return;
    let raf = 0;

    const render = () => {
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          const size = 400;
          if (c.width !== size) { c.width = size; c.height = size; }
          const cx = size / 2;
          const cy = size / 2;
          const R = size * 0.44;

          ctx.fillStyle = '#030c0a';
          ctx.fillRect(0, 0, size, size);

          // Range Rings
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.28)';
          ctx.lineWidth = 1;
          for (let k = 1; k <= 4; k++) {
            const rk = (R * k) / 4;
            ctx.beginPath();
            ctx.arc(cx, cy, rk, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = 'rgba(110, 231, 183, 0.72)';
            ctx.font = '10px monospace';
            ctx.fillText(`${Math.round((rangeM * k) / 4)}m`, cx + 4, cy - rk + 11);
          }

          // Crosshair axes & Compass Rose
          ctx.beginPath();
          ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy);
          ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R);
          ctx.stroke();

          ctx.fillStyle = '#fef08a';
          ctx.font = 'bold 12px monospace';
          ctx.fillText('N 0°', cx - 14, cy - R - 8);
          ctx.fillText('S', cx - 4, cy + R + 15);
          ctx.fillText('E', cx + R + 7, cy + 4);
          ctx.fillText('W', cx - R - 16, cy + 4);

          // Current user heading beam (amber dashed)
          const hRad = ((headingDeg - 90) * Math.PI) / 180;
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(hRad) * R, cy + Math.sin(hRad) * R);
          ctx.stroke();
          ctx.setLineDash([]);

          // Rotating Radar Sweep Beam (emerald wedge)
          angleRef.current = (angleRef.current + 1.8) % 360;
          const swRad = ((angleRef.current - 90) * Math.PI) / 180;
          for (let trail = 0; trail < 32; trail++) {
            const a0 = swRad - (trail * Math.PI) / 180 * 1.4;
            const alpha = (1 - trail / 32) * 0.28;
            ctx.strokeStyle = `rgba(16, 185, 129, ${alpha})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
            ctx.stroke();
          }

          // Plot Triangulation Rays in triangulation mode
          if (mode === 'triangulation') {
            const drawRay = (pt: { x: number; y: number; deg: number }, col: string, lbl: string) => {
              const px = cx + ((pt.x - 5) / rangeM) * R;
              const py = cy - ((pt.y - 5) / rangeM) * R;
              const rad = ((pt.deg - 90) * Math.PI) / 180;
              ctx.strokeStyle = col;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(px + Math.cos(rad) * R * 1.4, py + Math.sin(rad) * R * 1.4);
              ctx.stroke();
              ctx.fillStyle = col;
              ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill();
              ctx.font = 'bold 11px monospace';
              ctx.fillText(lbl, px + 7, py - 5);
            };
            drawRay(ptA, '#22d3ee', 'A');
            drawRay(ptB, '#a855f7', 'B');
          }

          // Plot Target Blips
          for (const b of blips) {
            const nr = Math.min(0.95, b.distM / Math.max(1, rangeM));
            const bRad = ((b.azimuthDeg - 90) * Math.PI) / 180;
            const bx = cx + Math.cos(bRad) * nr * R;
            const by = cy + Math.sin(bRad) * nr * R;

            const sweepDiff = Math.abs(((angleRef.current - b.azimuthDeg + 540) % 360) - 180);
            const pulse = sweepDiff < 14 ? 1.55 : 1.0;

            if (soundOn && sweepDiff < 4 && performance.now() - lastPingRef.current > 450) {
              lastPingRef.current = performance.now();
              playSonarPing(b.color === '#fbbf24' ? 1320 : 920, 0.055);
            }

            ctx.fillStyle = b.color;
            ctx.beginPath();
            ctx.arc(bx, by, 5.5 * pulse, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = b.color;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(bx, by, 9.5 * pulse, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 10px monospace';
            ctx.fillText(`${b.distM}m`, bx + 11, by + 3);
          }

          // Center operator dot
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [open, blips, rangeM, headingDeg, soundOn, mode, ptA, ptB]);

  if (!open) return null;

  const nearest = blips[0];
  const alignDiff = nearest ? Math.abs(((headingDeg - nearest.azimuthDeg + 540) % 360) - 180) : 999;
  const locked = alignDiff <= 14;

  const handleSendIntersection = () => {
    if (!intersection) return;
    const gps = offsetGpsByMeters(originGps.lat, originGps.lon, intersection.x, intersection.y);
    onSendPointToSatellite(gps.lat, gps.lon, `نقطة تقاطع الرادار/الأسياخ (${intersection.angleDiffDeg}°)`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-3">
      <div className="panel-glass rounded-2xl w-full max-w-5xl max-h-[93vh] overflow-hidden flex flex-col border border-emerald-400/50 shadow-glow-emerald">
        <div className="p-3.5 border-b border-tac-border flex flex-wrap items-center justify-between gap-2 bg-tac-panel">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center text-emerald-300">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                شاشة رادار التوجيه الشعاعي والرنات + تثليث الأسياخ (2-Point Triangulation)
              </h2>
              <p className="text-[10px] text-slate-400">
                شعاع مسح دوري + رنات سونار صوتية + حساب تقاطع زوايا البوصلة هندسياً بدقة.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSoundOn(!soundOn)}
              className={`p-2 rounded-xl border ${
                soundOn ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400' : 'bg-tac-card text-slate-400 border-tac-border'
              }`}
              title="تشغيل/إيقاف الرنات الصوتية"
            >
              {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button onClick={onClose} className="p-2 rounded-xl bg-tac-card text-slate-300 border border-tac-border">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-3.5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Polar Radar Canvas */}
          <div className="lg:col-span-6 flex flex-col items-center gap-2.5">
            <div className="rounded-2xl overflow-hidden border-2 border-emerald-500/50 bg-[#030c0a] shadow-glow-emerald p-1">
              <canvas ref={canvasRef} className="w-[320px] h-[320px] sm:w-[390px] sm:h-[390px] block rounded-xl" />
            </div>

            <div className="w-full max-w-[390px] flex items-center justify-between gap-2 text-[10px]">
              <span className="text-slate-300">المدى:</span>
              {[10, 25, 50, 100].map((r) => (
                <button
                  key={r}
                  onClick={() => setRangeM(r)}
                  className={`flex-1 py-1 rounded-lg font-mono font-bold border ${
                    rangeM === r ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400' : 'bg-tac-card text-slate-400 border-tac-border'
                  }`}
                >
                  {r}م
                </button>
              ))}
            </div>

            <div className="w-full max-w-[390px] bg-tac-bg p-2.5 rounded-xl border border-tac-border text-[11px]">
              <div className="flex justify-between mb-1">
                <span className="flex items-center gap-1 text-amber-300 font-bold">
                  <Compass className="w-3.5 h-3.5" /> اتجاه الجهاز (Heading)
                </span>
                <span className="font-mono font-bold text-white">{headingDeg}°</span>
              </div>
              <input type="range" min={0} max={359} value={headingDeg} onChange={(e) => setHeadingDeg(Number(e.target.value))} className="w-full amber-slider" />
            </div>
          </div>

          {/* Right Controls & Scientific Honesty */}
          <div className="lg:col-span-6 flex flex-col gap-3 text-xs">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setMode('targets')}
                className={`py-2 rounded-xl font-bold border ${
                  mode === 'targets' ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400' : 'bg-tac-bg text-slate-400 border-tac-border'
                }`}
              >
                رادار الأهداف الحقيقية
              </button>
              <button
                onClick={() => setMode('triangulation')}
                className={`py-2 rounded-xl font-bold border ${
                  mode === 'triangulation' ? 'bg-amber-500/20 text-amber-200 border-amber-400' : 'bg-tac-bg text-slate-400 border-tac-border'
                }`}
              >
                تثليث الأسياخ / البوصلة
              </button>
            </div>

            {/* Alignment Status */}
            <div
              className={`rounded-xl p-3 border font-bold text-center ${
                locked
                  ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                  : 'bg-tac-bg border-tac-border text-slate-300'
              }`}
            >
              {locked && nearest
                ? `🎯 اتجاه مطابق للهدف (${nearest.label}) — المسافة ${nearest.distM} م | زاوية ${nearest.azimuthDeg}°`
                : nearest
                ? `أدِر الجهاز نحو الزاوية ${nearest.azimuthDeg}° لتطابق الهدف (${nearest.distM} م)`
                : 'لا توجد أهداف على النطاق'}
            </div>

            {mode === 'targets' ? (
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {blips.map((b) => (
                  <div key={b.id} className="bg-tac-bg rounded-xl p-2.5 border border-tac-border flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{b.label}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          زاوية: {b.azimuthDeg}° • عمق: {b.depthM} م
                        </div>
                      </div>
                    </div>
                    <span className="font-mono font-extrabold text-emerald-300 shrink-0">{b.distM} م</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <div className="bg-amber-950/45 border border-amber-500/40 rounded-xl p-2.5 text-[10px] text-amber-100 flex items-start gap-2 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <b>تنبيه علمي صادق:</b> الهواتف لا تبث أشعة لكشف الذهب عن بُعد، وأسياخ النحاس غير مُثبتة فيزيائياً وحدها. هذا القسم يوثّق فقط **زوايا البوصلة** التي ترصدها ميدانياً ويحسب نقطة تقاطعها رياضياً لتأكيدها لاحقاً بـ **ERT أو GPR أو Lorenz Z2**.
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 bg-tac-bg p-2.5 rounded-xl border border-cyan-500/35 text-[10px]">
                  <div className="col-span-3 font-bold text-cyan-300">النقطة A (موقفك الأول)</div>
                  <label>X(م)<input type="number" value={ptA.x} onChange={(e) => setPtA({ ...ptA, x: Number(e.target.value) })} className="w-full bg-tac-card border border-tac-border rounded px-1.5 py-1 font-mono text-white" /></label>
                  <label>Y(م)<input type="number" value={ptA.y} onChange={(e) => setPtA({ ...ptA, y: Number(e.target.value) })} className="w-full bg-tac-card border border-tac-border rounded px-1.5 py-1 font-mono text-white" /></label>
                  <label>زاوية°<input type="number" value={ptA.deg} onChange={(e) => setPtA({ ...ptA, deg: Number(e.target.value) })} className="w-full bg-tac-card border border-tac-border rounded px-1.5 py-1 font-mono text-cyan-300" /></label>
                </div>

                <div className="grid grid-cols-3 gap-1.5 bg-tac-bg p-2.5 rounded-xl border border-violet-500/35 text-[10px]">
                  <div className="col-span-3 font-bold text-violet-300">النقطة B (موقفك الثاني بعد المشي)</div>
                  <label>X(م)<input type="number" value={ptB.x} onChange={(e) => setPtB({ ...ptB, x: Number(e.target.value) })} className="w-full bg-tac-card border border-tac-border rounded px-1.5 py-1 font-mono text-white" /></label>
                  <label>Y(م)<input type="number" value={ptB.y} onChange={(e) => setPtB({ ...ptB, y: Number(e.target.value) })} className="w-full bg-tac-card border border-tac-border rounded px-1.5 py-1 font-mono text-white" /></label>
                  <label>زاوية°<input type="number" value={ptB.deg} onChange={(e) => setPtB({ ...ptB, deg: Number(e.target.value) })} className="w-full bg-tac-card border border-tac-border rounded px-1.5 py-1 font-mono text-violet-300" /></label>
                </div>

                {intersection ? (
                  <div className="bg-emerald-950/60 border border-emerald-400/50 rounded-xl p-2.5 flex flex-col gap-2">
                    <div className="font-mono text-emerald-200 font-bold">
                      ✓ التقاطع الهندسي: X={intersection.x}م • Y={intersection.y}م (على بُعد {intersection.distFromA}م من A و {intersection.distFromB}م من B)
                    </div>
                    <button
                      onClick={handleSendIntersection}
                      className="py-2 rounded-xl bg-amber-500 text-slate-950 font-extrabold flex items-center justify-center gap-1.5 hover:bg-amber-400"
                    >
                      <MapPin className="w-4 h-4" /> حفظ نقطة التقاطع وفتحها في القمر الاصطناعي / واتساب
                    </button>
                  </div>
                ) : (
                  <div className="text-[11px] text-red-300 bg-red-950/40 p-2 rounded-xl border border-red-500/40">
                    الشعاعان متوازيان أو يتقاطعان خلف أحد الموقفين — غيّر الزوايا للحصول على نقطة تقاطع صحيحة.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
