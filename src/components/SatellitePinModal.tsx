import React, { useEffect, useState } from 'react';
import {
  Compass,
  Copy,
  ExternalLink,
  MapPin,
  Navigation,
  Save,
  Send,
  Trash2,
  X
} from 'lucide-react';
import { GeoCoordinate, Target3D } from '../types/geophysics';
import { GeoMarker } from '../engine/fieldQuality';
import {
  buildWhatsAppSatelliteUrl,
  computeHaversineDistanceAndBearing
} from '../engine/dsp/radarNavigation';

interface SatellitePinModalProps {
  open: boolean;
  onClose: () => void;
  originGps: GeoCoordinate;
  targets: Target3D[];
  markers: GeoMarker[];
  onSaveMarker: (m: GeoMarker) => Promise<void>;
  onDeleteMarker: (id: string) => Promise<void>;
  onToast: (msg: string) => void;
  initialLat?: number | null;
  initialLon?: number | null;
  initialTitle?: string | null;
}

export const SatellitePinModal: React.FC<SatellitePinModalProps> = ({
  open,
  onClose,
  originGps,
  targets,
  markers,
  onSaveMarker,
  onDeleteMarker,
  onToast,
  initialLat,
  initialLon,
  initialTitle
}) => {
  const [siteName, setSiteName] = useState('هدف موقع مسح #1');
  const [lat, setLat] = useState<number>(originGps.lat);
  const [lon, setLon] = useState<number>(originGps.lon);
  const [depthM, setDepthM] = useState<number>(2.5);
  const [note, setNote] = useState('فراغ / هدف مرصود ببرنامج wahidgold9 3D');
  const [liveGps, setLiveGps] = useState<{ lat: number; lon: number; accM: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('اضغط "التقاط موقعي GPS الحقيقي" أو اختر هدفاً من المسح.');
  const [watching, setWatching] = useState(false);

  useEffect(() => {
    if (!open) {
      setWatching(false);
      return;
    }
    if (typeof initialLat === 'number' && typeof initialLon === 'number') {
      setLat(initialLat);
      setLon(initialLon);
      if (initialTitle) setSiteName(initialTitle);
    } else {
      setLat(originGps.lat);
      setLon(originGps.lon);
    }
  }, [open, initialLat, initialLon, initialTitle, originGps.lat, originGps.lon]);

  useEffect(() => {
    if (!open || !watching || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setLiveGps({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lon: Number(pos.coords.longitude.toFixed(6)),
          accM: Math.round(pos.coords.accuracy || 5)
        });
        setGpsStatus(`GPS نشط (±${Math.round(pos.coords.accuracy || 5)} م)`);
      },
      () => {
        setGpsStatus('تعذر قراءة GPS المباشر (تأكد من منح الإذن وتشغيل HTTPS على الهاتف).');
        setWatching(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 2000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [open, watching]);

  if (!open) return null;

  const captureLiveGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('المتصفح لا يدعم Geolocation API.');
      return;
    }
    setGpsStatus('جاري التقاط إحداثيات القمر الاصطناعي...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const la = Number(pos.coords.latitude.toFixed(6));
        const lo = Number(pos.coords.longitude.toFixed(6));
        const acc = Math.round(pos.coords.accuracy || 5);
        setLat(la);
        setLon(lo);
        setLiveGps({ lat: la, lon: lo, accM: acc });
        setGpsStatus(`✓ تم التقاط موقعك الحقيقي بدقة ±${acc} متر!`);
      },
      () => {
        setGpsStatus('تعذر تحديد الموقع الآن (يمكنك اختيار إحداثيات الهدف أو إدخالها يدوياً، أو فتح عبر HTTPS).');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const links = buildWhatsAppSatelliteUrl({
    siteName,
    lat,
    lon,
    depthM,
    targetNote: note
  });

  const walkNav = liveGps
    ? computeHaversineDistanceAndBearing(liveGps.lat, liveGps.lon, lat, lon)
    : null;

  const handleSave = async () => {
    await onSaveMarker({
      id: `pin-${Date.now()}`,
      x: 5, y: 5, z: depthM,
      lat, lon,
      title: siteName.trim() || 'موقع محفوظ',
      note: `${note} (عمق ${depthM}م)`,
      timestamp: Date.now()
    });
    onToast(`✓ تم حفظ الموقع "${siteName}" في الذاكرة المحلية.`);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(links.messageText);
      onToast('✓ تم نسخ رابط الموقع وإحداثيات القمر الاصطناعي!');
    } catch {
      onToast('تعذر النسخ التلقائي — استخدم زر واتساب.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-3">
      <div className="panel-glass rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col border border-emerald-400/50 shadow-glow-emerald">
        <div className="p-3.5 border-b border-tac-border flex items-center justify-between bg-tac-panel">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                تحديد الموقع بالقمر الاصطناعي وحفظه وإرساله إلى واتساب
              </h2>
              <p className="text-[10px] text-slate-400">{gpsStatus}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex flex-col gap-3.5 text-xs">
          {/* Quick Pick from Live GPS or Detected 3D Targets */}
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={captureLiveGps}
              className="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-[11px] flex items-center gap-1.5 hover:bg-emerald-400"
            >
              <Navigation className="w-3.5 h-3.5" /> التقاط موقعي GPS الحقيقي
            </button>
            <button
              onClick={() => setWatching(!watching)}
              className={`px-3 py-1.5 rounded-xl font-bold text-[11px] border flex items-center gap-1.5 ${
                watching ? 'bg-amber-500/25 text-amber-200 border-amber-400' : 'bg-tac-card text-cyan-200 border-cyan-500/40'
              }`}
            >
              <Compass className="w-3.5 h-3.5" /> {watching ? 'إيقاف البوصلة الحية' : 'المشي فوق الهدف (GPS حي)'}
            </button>
            {targets.slice(0, 3).map((tg) => (
              <button
                key={tg.id}
                onClick={() => {
                  const tLat = Number((originGps.lat + tg.centroid.y * 0.000009).toFixed(6));
                  const tLon = Number((originGps.lon + tg.centroid.x * 0.0000105).toFixed(6));
                  setLat(tLat);
                  setLon(tLon);
                  setDepthM(tg.depthM);
                  setSiteName(tg.label);
                  setNote(`ثقة ${tg.confidence}% • أبعاد ${tg.dimensions.length}×${tg.dimensions.width}م`);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-tac-bg text-amber-200 border border-amber-500/35 text-[10px] font-bold hover:border-amber-300"
              >
                📍 {tg.label}
              </button>
            ))}
          </div>

          {/* Walking Compass Live Readout */}
          {walkNav && (
            <div className="bg-emerald-950/60 border border-emerald-400/50 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-extrabold text-emerald-200 text-sm">
                  {walkNav.distanceM <= 1.5
                    ? '✓ أنت الآن واقف مباشرة فوق النقطة!'
                    : `المسافة المتبقية إلى النقطة: ${walkNav.distanceM} متر`}
                </div>
                <div className="text-[11px] font-mono text-amber-300">
                  الاتجاه (Azimuth): {walkNav.bearingDeg}° • دقة GPS الحالية: ±{liveGps?.accM}م
                </div>
              </div>
              <Compass className="w-7 h-7 text-emerald-300" />
            </div>
          )}

          {/* Coordinates Form */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-tac-bg p-3 rounded-xl border border-tac-border">
            <label className="sm:col-span-2">
              <span className="text-[10px] text-slate-400 block mb-1">اسم الموقع / الهدف</span>
              <input value={siteName} onChange={(e) => setSiteName(e.target.value)} className="w-full bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 text-white" />
            </label>
            <label>
              <span className="text-[10px] text-slate-400 block mb-1">خط العرض (Latitude)</span>
              <input type="number" step="0.000001" value={lat} onChange={(e) => setLat(parseFloat(e.target.value) || 0)} className="w-full bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 font-mono text-cyan-300" />
            </label>
            <label>
              <span className="text-[10px] text-slate-400 block mb-1">خط الطول (Longitude)</span>
              <input type="number" step="0.000001" value={lon} onChange={(e) => setLon(parseFloat(e.target.value) || 0)} className="w-full bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 font-mono text-cyan-300" />
            </label>
            <label>
              <span className="text-[10px] text-slate-400 block mb-1">العمق التقديري (متر)</span>
              <input type="number" step="0.1" value={depthM} onChange={(e) => setDepthM(parseFloat(e.target.value) || 0)} className="w-full bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 font-mono text-amber-300" />
            </label>
            <label>
              <span className="text-[10px] text-slate-400 block mb-1">ملاحظات</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} className="w-full bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 text-white" />
            </label>
          </div>

          {/* Primary Actions: WhatsApp + Google Satellite + Save + Copy */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <a
              href={links.whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-3 rounded-xl bg-[#25D366] text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 hover:brightness-110 transition"
            >
              <Send className="w-4 h-4" /> إرسال إلى واتساب
            </a>
            <a
              href={links.satelliteMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-3 rounded-xl bg-sky-500/20 text-sky-200 border border-sky-400/50 font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-sky-500/30"
            >
              <ExternalLink className="w-4 h-4" /> القمر الاصطناعي
            </a>
            <button
              onClick={handleSave}
              className="py-2.5 px-3 rounded-xl bg-amber-500/20 text-amber-200 border border-amber-400/50 font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-amber-500/30"
            >
              <Save className="w-4 h-4" /> حفظ الموقع عندي
            </button>
            <button
              onClick={handleCopy}
              className="py-2.5 px-3 rounded-xl bg-tac-card text-slate-200 border border-tac-border font-bold text-xs flex items-center justify-center gap-1.5 hover:border-cyan-400"
            >
              <Copy className="w-4 h-4" /> نسخ الرابط
            </button>
          </div>

          {/* Saved Locations Vault */}
          <div className="bg-tac-bg rounded-xl p-3 border border-tac-border">
            <div className="font-bold text-white mb-2 flex items-center justify-between">
              <span>المواقع المحفوظة محلياً (IndexedDB Vault)</span>
              <span className="font-mono text-[10px] text-emerald-400">{markers.length} موقع</span>
            </div>
            {markers.length === 0 ? (
              <p className="text-[10px] text-slate-400">لم تُحفظ مواقع بعد — اضغط "حفظ الموقع عندي" لتخزين النقطة هنا.</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {markers.map((mk) => {
                  const ml = buildWhatsAppSatelliteUrl({ siteName: mk.title, lat: mk.lat, lon: mk.lon, targetNote: mk.note });
                  return (
                    <div key={mk.id} className="bg-tac-card rounded-lg p-2 border border-tac-border flex flex-wrap items-center justify-between gap-2 text-[10px]">
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{mk.title}</div>
                        <div className="font-mono text-cyan-300">{mk.lat.toFixed(6)}, {mk.lon.toFixed(6)}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <a href={ml.whatsAppUrl} target="_blank" rel="noopener noreferrer" className="px-2 py-1 rounded bg-[#25D366]/20 text-[#25D366] border border-[#25D366]/50 font-bold">واتساب</a>
                        <a href={ml.satelliteMapUrl} target="_blank" rel="noopener noreferrer" className="px-2 py-1 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40 font-bold">قمر صناعي</a>
                        <button onClick={() => onDeleteMarker(mk.id)} className="p-1 rounded bg-red-500/15 text-red-300 border border-red-400/40">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
