import React, { useEffect, useRef, useState } from 'react';
import { Camera, Compass, Crosshair, X } from 'lucide-react';
import { Target3D } from '../types/geophysics';

interface ArGroundOverlayProps {
  open: boolean;
  onClose: () => void;
  targets: Target3D[];
}

export const ArGroundOverlay: React.FC<ArGroundOverlayProps> = ({ open, onClose, targets }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camActive, setCamActive] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [heading, setHeading] = useState(0);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;

    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        .then((s) => {
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = s;
            videoRef.current.play().catch(() => undefined);
          }
          setCamActive(true);
          setCamError(null);
        })
        .catch(() => {
          setCamActive(false);
          setCamError('وضع المحاكاة التكتيكي نشط (افتح التطبيق عبر HTTPS على الهاتف لتشغيل الكاميرا الحية).');
        });
    } else {
      setCamError('المتصفح الحالي لا يوفر الكاميرا الحية — تم تفعيل وضع HUD البديل.');
    }

    const onOrient = (e: DeviceOrientationEvent) => {
      if (typeof e.alpha === 'number') setHeading(Math.round(e.alpha));
    };
    window.addEventListener('deviceorientation', onOrient);

    return () => {
      window.removeEventListener('deviceorientation', onOrient);
      stream?.getTracks().forEach((tr) => tr.stop());
      setCamActive(false);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      {/* Camera Video or Fallback Tactical Ground Grid */}
      <div className="relative flex-1 overflow-hidden bg-gradient-to-b from-slate-900 via-[#0d1c2e] to-[#0a1410]">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`w-full h-full object-cover ${camActive ? 'opacity-85' : 'hidden'}`}
        />

        {!camActive && (
          <div className="absolute inset-0 grid-bg-subtle opacity-60 flex items-center justify-center">
            <div className="w-[80%] h-[70%] rounded-3xl border border-amber-500/30 bg-gradient-to-b from-transparent via-cyan-500/5 to-emerald-500/10" />
          </div>
        )}

        {/* AR Top HUD */}
        <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
          <div className="bg-slate-950/80 backdrop-blur-md border border-amber-400/50 rounded-xl px-3 py-1.5 flex items-center gap-2 text-xs text-amber-200 font-bold">
            <Camera className="w-4 h-4 text-amber-400" />
            <span>wahidgold9 AR Ground Overlay</span>
          </div>
          <div className="bg-slate-950/80 backdrop-blur-md border border-cyan-400/50 rounded-xl px-3 py-1.5 flex items-center gap-1.5 text-xs font-mono text-cyan-300">
            <Compass className="w-4 h-4" /> {heading}°
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-red-600/80 text-white border border-red-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* AR Crosshair */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Crosshair className="w-14 h-14 text-amber-300/60" strokeWidth={1.3} />
        </div>

        {/* Projected Target Pins */}
        <div className="absolute inset-x-4 bottom-20 top-20 pointer-events-none">
          {targets.slice(0, 6).map((t, i) => {
            const leftPct = 15 + ((t.centroid.x * 7 + i * 19) % 70);
            const topPct = 18 + Math.min(68, (t.depthM / 8) * 60);
            const color = t.fusionConfirmed
              ? 'border-amber-400 bg-amber-950/85 text-amber-200'
              : t.category === 'water'
              ? 'border-blue-400 bg-blue-950/85 text-blue-200'
              : t.category === 'boulder_trash'
              ? 'border-red-400 bg-red-950/85 text-red-200'
              : 'border-cyan-400 bg-cyan-950/85 text-cyan-100';
            return (
              <div
                key={t.id}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border px-2.5 py-1.5 text-[10px] backdrop-blur-md shadow-lg ${color}`}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
              >
                <div className="font-extrabold whitespace-nowrap">{t.label}</div>
                <div className="font-mono text-[9px] opacity-90">
                  العمق: {t.depthM}م • {t.dimensions.length}×{t.dimensions.width}م • {t.confidence}%
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Info Strip */}
        <div className="absolute bottom-3 inset-x-3 bg-slate-950/85 backdrop-blur-md border border-tac-border rounded-xl p-2.5 text-[11px] text-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            {camError || 'إسقاط حي للأهداف الثلاثية الأبعاد فوق أرض الواقع.'}
          </span>
          <span className="font-mono text-amber-300 font-bold">
            {targets.length} أهداف مرصودة
          </span>
        </div>
      </div>
    </div>
  );
};
