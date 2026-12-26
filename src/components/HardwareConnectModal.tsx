import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  Cpu,
  Download,
  FileSpreadsheet,
  Layers,
  Mic,
  MicOff,
  RefreshCw,
  Save,
  ScanLine,
  ShieldAlert,
  Terminal,
  Usb,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap
} from 'lucide-react';
import { HardwareConnectionMode } from '../types/geophysics';
import { HardwareBridge } from '../engine/hardware/hardwareBridge';
import {
  getMinelabProfile,
  MINELAB_AUDIO_HONEST_NOTE_AR,
  MINELAB_PRO_SERIES,
  MinelabModelId
} from '../hardware/minelabSuite';
import {
  AudioInputDeviceInfo,
  AudioTelemetryFrame,
  AudioThresholdBaseline
} from '../hardware/gpx4500AudioBridge';

interface HardwareConnectModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: 'connect' | 'minelab' | 'wiring';
  hwMode: HardwareConnectionMode;
  hwName: string;
  logs: string[];
  onConnectBle: () => Promise<void>;
  onConnectSerial: () => Promise<void>;
  onConnectWs: (url: string) => Promise<void>;
  onConnectSim: () => void;
  onStartLorenzSim: () => void;
  onDisconnect: () => void;
  onCheckContact: () => Promise<void>;
  onTestScan: () => Promise<void>;
  liveAuto3D: boolean;
  onLiveAuto3DChange: (val: boolean) => void;
  // Minelab GPX 4500 & Complete Minelab Suite Live Audio Bridge props
  audioRunning: boolean;
  audioSimMode: boolean;
  audioModelId: MinelabModelId;
  onAudioModelChange: (id: MinelabModelId) => void;
  audioCoil: string;
  onAudioCoilChange: (coil: string) => void;
  audioInputs: AudioInputDeviceInfo[];
  onRefreshAudioInputs: () => void;
  audioFrame: AudioTelemetryFrame | null;
  audioBaseline: AudioThresholdBaseline;
  onStartAudioLive: (deviceId?: string) => Promise<void>;
  onStartAudioSim: () => Promise<void>;
  onStopAudio: () => void;
  onCalibrateAudio: (onProgress: (pct: number) => void) => Promise<void>;
  onResetAudioPeak: () => void;
  onTriggerSimTarget: (kind: 'deep' | 'shallow' | 'ferrous' | 'overload') => void;
  onToggleSimSpeaker: (on: boolean) => void;
  onOpenMinelabStepScan: () => void;
  onFuseMinelabWithErt: () => void;
  onExportMinelabCsv: () => void;
  onExportMinelabWg9: () => void;
  minelabPointCount: number;
}

const FIRMWARE_ERT_PREVIEW = `// 1) ESP32 ERT Pro Firmware (الكهوف، الفراغات، المياه، IP)
// المسار الكامل: F:\\wahidgold9 3D\\firmware\\wahidgold9_ert_pro\\wahidgold9_ert_pro.ino
// اتصال ثلاثي: BLE GATT + USB Serial (115200) + Wi-Fi AP WebSocket (192.168.4.1/ws)
// الأوامر: SCAN,X,Y,A,ARRAY,CYCLES  |  CHECK_CONTACT`;

const FIRMWARE_MINELAB_PREVIEW = `// 2) ESP32 Wireless Minelab Audio Bridge (للآيفون وأندرويد دون أسلاك!)
// المسار الكامل: F:\\wahidgold9 3D\\firmware\\minelab_wireless_audio_bridge\\minelab_wireless_audio_bridge.ino
// توصيل آمن من مخرج 6.35mm سماعة GPX 4500/5000/GPZ 7000 إلى GPIO34:
//   Tip -> [10uF Cap] -> [10k Pot/Attenuator] -> GPIO34 + (3.3V-100k / 100k-GND Bias)
// الأوامر: CAL (معايرة 3 ثوانٍ)  |  RESET (تصفير Peak Hold)
// حزمة JSON المرسلة: {"type":"minelab_audio","rms_db":-19.2,"delta_db":12.8,"pitch_hz":448,"delta_hz":128,"anomaly":76.5,"clip":false}`;

export const HardwareConnectModal: React.FC<HardwareConnectModalProps> = ({
  open,
  onClose,
  initialTab = 'connect',
  hwMode,
  hwName,
  logs,
  onConnectBle,
  onConnectSerial,
  onConnectWs,
  onConnectSim,
  onStartLorenzSim,
  onDisconnect,
  onCheckContact,
  onTestScan,
  liveAuto3D,
  onLiveAuto3DChange,
  audioRunning,
  audioSimMode,
  audioModelId,
  onAudioModelChange,
  audioCoil,
  onAudioCoilChange,
  audioInputs,
  onRefreshAudioInputs,
  audioFrame,
  audioBaseline,
  onStartAudioLive,
  onStartAudioSim,
  onStopAudio,
  onCalibrateAudio,
  onResetAudioPeak,
  onTriggerSimTarget,
  onToggleSimSpeaker,
  onOpenMinelabStepScan,
  onFuseMinelabWithErt,
  onExportMinelabCsv,
  onExportMinelabWg9,
  minelabPointCount
}) => {
  const [wsUrl, setWsUrl] = useState('ws://192.168.4.1/ws');
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'connect' | 'minelab' | 'wiring'>(initialTab);
  const [selectedInputId, setSelectedInputId] = useState<string>('');
  const [calProgress, setCalProgress] = useState<number | null>(null);
  const [speakerOn, setSpeakerOn] = useState(false);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  // Draw live Oscilloscope + FFT Spectrum Bars canvas
  useEffect(() => {
    if (!open || tab !== 'minelab' || !scopeCanvasRef.current) return;
    const canvas = scopeCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#040914';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (h * i) / 4);
      ctx.lineTo(w, (h * i) / 4);
      ctx.stroke();
    }

    const wave = audioFrame?.waveformPreview ?? [];
    const bars = audioFrame?.spectrumBars ?? [];

    // Spectrum bars in bottom half
    if (bars.length > 0) {
      const bw = w / bars.length;
      for (let i = 0; i < bars.length; i++) {
        const val = Math.max(0.02, Math.min(1, bars[i]));
        const bh = val * (h * 0.42);
        ctx.fillStyle = audioFrame?.isClipping
          ? 'rgba(239, 68, 68, 0.65)'
          : val > 0.65
          ? 'rgba(251, 191, 36, 0.62)'
          : 'rgba(16, 185, 129, 0.48)';
        ctx.fillRect(i * bw + 1, h - bh, Math.max(2, bw - 2), bh);
      }
    }

    // Center line + Oscilloscope waveform
    const midY = h * 0.4;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    if (wave.length > 1) {
      ctx.strokeStyle = audioFrame?.isClipping ? '#f87171' : '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < wave.length; i++) {
        const px = (i / (wave.length - 1)) * w;
        const py = midY - Math.max(-1, Math.min(1, wave[i])) * (h * 0.34);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('اضغط "تشغيل الإدخال الحي" أو "محاكي GPX 4500 الصوتي"', w / 2, midY + 4);
    }
  }, [open, tab, audioFrame]);

  if (!open) return null;

  const profile = getMinelabProfile(audioModelId);

  const runAction = async (fn: () => Promise<void>) => {
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-3">
      <div className="panel-glass rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto border border-cyan-500/40 shadow-glow-cyan">
        {/* Header */}
        <div className="p-3.5 border-b border-tac-border flex items-center justify-between bg-tac-panel sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-sm font-extrabold text-white">
                ربط الأجهزة الحية (ESP32 ERT Pro • Lorenz Z2 • Minelab GPX 4500)
              </h2>
              <p className="text-[10px] text-slate-400">
                الحالة: {hwMode === 'disconnected' ? 'غير متصل' : `${hwMode.toUpperCase()} — ${hwName}`}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 flex flex-col gap-3">
          {/* Tabs */}
          <div className="flex flex-wrap gap-1.5 text-xs">
            <button
              onClick={() => { setTab('connect'); setErr(null); }}
              className={`px-3 py-1.5 rounded-xl font-bold border ${
                tab === 'connect' ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/60' : 'bg-tac-bg text-slate-400 border-tac-border'
              }`}
            >
              الاتصال المباشر (ERT & Z2)
            </button>
            <button
              onClick={() => { setTab('minelab'); setErr(null); onRefreshAudioInputs(); }}
              className={`px-3 py-1.5 rounded-xl font-bold border flex items-center gap-1.5 ${
                tab === 'minelab' ? 'bg-amber-500/25 text-amber-200 border-amber-400' : 'bg-tac-bg text-amber-300/80 border-amber-500/35'
              }`}
            >
              <Activity className="w-3.5 h-3.5" /> Minelab GPX 4500 & السلسلة (Audio Bridge)
            </button>
            <button
              onClick={() => { setTab('wiring'); setErr(null); }}
              className={`px-3 py-1.5 rounded-xl font-bold border ${
                tab === 'wiring' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60' : 'bg-tac-bg text-slate-400 border-tac-border'
              }`}
            >
              مخطط التوصيل وأكواد ESP32
            </button>
          </div>

          {err && (
            <div className="p-2.5 rounded-xl bg-red-950/70 border border-red-500/50 text-xs text-red-200">
              ⚠ {err}
            </div>
          )}

          {tab === 'connect' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  onClick={() => runAction(onConnectBle)}
                  className="p-3 rounded-xl bg-tac-bg border border-cyan-500/35 hover:border-cyan-400 text-start transition"
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-cyan-300">
                    <Bluetooth className="w-4 h-4" /> Web Bluetooth (BLE)
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    {HardwareBridge.isBleSupported()
                      ? 'مدعوم — للربط المباشر بـ ESP32 ERT Pro أو جسر Minelab اللاسلكي.'
                      : 'غير مدعوم بهذا المتصفح (استخدم Chrome أو Wi-Fi).'}
                  </p>
                </button>

                <button
                  onClick={() => runAction(onConnectSerial)}
                  className="p-3 rounded-xl bg-tac-bg border border-amber-500/35 hover:border-amber-400 text-start transition"
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-amber-300">
                    <Usb className="w-4 h-4" /> Web Serial (USB / COM)
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    {HardwareBridge.isSerialSupported()
                      ? 'مدعوم — للربط بكابل USB لـ ESP32 أو مسجل Lorenz Z2.'
                      : 'غير مدعوم بهذا المتصفح (استخدم Chrome/Edge أو Wi-Fi).'}
                  </p>
                </button>

                <div className="p-3 rounded-xl bg-tac-bg border border-violet-500/35 flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 font-bold text-xs text-violet-300">
                    <Wifi className="w-4 h-4" /> Wi-Fi WebSocket (iPad/iPhone)
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={wsUrl}
                      onChange={(e) => setWsUrl(e.target.value)}
                      className="flex-1 bg-tac-card border border-tac-border rounded-lg px-2 py-1 text-[10px] font-mono text-white"
                    />
                    <button
                      onClick={() => runAction(() => onConnectWs(wsUrl))}
                      className="px-2.5 py-1 rounded-lg bg-violet-500/25 text-violet-200 text-[10px] font-bold border border-violet-400/40"
                    >
                      ربط
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-tac-bg border border-emerald-500/35 flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 font-bold text-xs text-emerald-300">
                    <Zap className="w-4 h-4" /> محاكي البث الحي (ERT & Lorenz Z2)
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={onConnectSim}
                      className="flex-1 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 text-[10px] font-bold hover:bg-emerald-500/30"
                    >
                      ESP32 ERT Sim
                    </button>
                    <button
                      onClick={onStartLorenzSim}
                      className="flex-1 py-1.5 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-400/40 text-[10px] font-bold hover:bg-amber-500/30"
                    >
                      Lorenz Z2 Stream
                    </button>
                  </div>
                </div>
              </div>

              <label className="flex items-center justify-between px-3 py-2 rounded-xl bg-tac-bg border border-cyan-500/30 text-xs cursor-pointer">
                <span className="font-bold text-cyan-200">تحديث المجسم 3D لحظياً مع كل قراءة جديدة (Live 3D Auto-Update)</span>
                <input
                  type="checkbox"
                  checked={liveAuto3D}
                  onChange={(e) => onLiveAuto3DChange(e.target.checked)}
                  className="w-4 h-4 accent-cyan-500"
                />
              </label>

              {hwMode !== 'disconnected' && hwMode !== 'audio_bridge' && (
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => runAction(onCheckContact)}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 text-xs font-bold"
                  >
                    فحص تلامس الأوتاد (CHECK_CONTACT)
                  </button>
                  <button
                    onClick={() => runAction(onTestScan)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 text-xs font-bold"
                  >
                    أمر مسح تجريبي (SCAN)
                  </button>
                  <button
                    onClick={onDisconnect}
                    className="ms-auto px-3 py-1.5 rounded-xl bg-red-500/20 text-red-200 border border-red-400/40 text-xs font-bold"
                  >
                    قطع الاتصال
                  </button>
                </div>
              )}

              <div className="bg-slate-950 rounded-xl border border-tac-border p-2.5">
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1.5 font-mono">
                  <Terminal className="w-3 h-3" /> LIVE TELEMETRY CONSOLE
                </div>
                <div className="h-28 overflow-y-auto font-mono text-[10px] text-emerald-300 space-y-0.5" dir="ltr">
                  {logs.length === 0 ? (
                    <span className="text-slate-500">Waiting for hardware connection...</span>
                  ) : (
                    logs.map((l, i) => <div key={i}>{l}</div>)
                  )}
                </div>
              </div>
            </>
          )}

          {tab === 'minelab' && (
            <div className="flex flex-col gap-2.5 text-xs">
              {/* Scientific Honesty Banner */}
              <div className="bg-amber-950/45 border border-amber-500/50 rounded-xl p-2.5 flex items-start gap-2 text-[11px] text-amber-100 leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span><b>تنويه علمي صادق:</b> {MINELAB_AUDIO_HONEST_NOTE_AR}</span>
              </div>

              {/* Model & Coil Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="bg-tac-bg rounded-xl p-2.5 border border-tac-border">
                  <label className="block text-[10px] text-slate-400 mb-1">جهاز Minelab (10 أجهزة قوية مدعومة)</label>
                  <select
                    value={audioModelId}
                    onChange={(e) => {
                      const nextId = e.target.value as MinelabModelId;
                      onAudioModelChange(nextId);
                      const nextProf = getMinelabProfile(nextId);
                      onAudioCoilChange(nextProf.defaultCoilId);
                    }}
                    className="w-full bg-tac-card border border-tac-border rounded-lg px-2 py-1.5 text-xs font-bold text-amber-200"
                  >
                    {MINELAB_PRO_SERIES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.category})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="bg-tac-bg rounded-xl p-2.5 border border-tac-border">
                  <label className="block text-[10px] text-slate-400 mb-1">نوع الصحن المركّب (Coil Type)</label>
                  <select
                    value={audioCoil}
                    onChange={(e) => onAudioCoilChange(e.target.value)}
                    className="w-full bg-tac-card border border-tac-border rounded-lg px-2 py-1.5 text-xs font-bold text-cyan-200"
                  >
                    {profile.coils.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Recommended Settings Quick Card */}
              <div className="bg-tac-bg rounded-xl p-2.5 border border-emerald-500/35">
                <div className="text-[11px] font-bold text-emerald-300 mb-1.5">
                  الإعدادات الموصى بها لـ {profile.name} قبل بدء المسح:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {profile.recommendedSettings.map((s) => (
                    <span
                      key={s.key}
                      className="px-2 py-1 rounded-lg bg-tac-card border border-tac-border text-[10px] text-slate-200"
                    >
                      <b className="text-amber-300">{s.key}:</b> {s.value}
                    </span>
                  ))}
                </div>
              </div>

              {/* Input Controls & Simulator */}
              <div className="bg-tac-bg rounded-xl p-2.5 border border-cyan-500/35 flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={selectedInputId}
                    onChange={(e) => setSelectedInputId(e.target.value)}
                    className="flex-1 min-w-[180px] bg-tac-card border border-tac-border rounded-lg px-2 py-1.5 text-[11px] text-white"
                  >
                    <option value="">المدخل الافتراضي (كابل 6.35→3.5mm / USB-C / ميكروفون)</option>
                    {audioInputs.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>{d.label}</option>
                    ))}
                  </select>
                  <button
                    onClick={onRefreshAudioInputs}
                    className="p-2 rounded-lg bg-tac-card border border-tac-border text-slate-300 hover:border-cyan-400"
                    title="تحديث قائمة المداخل"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {!audioRunning ? (
                    <>
                      <button
                        onClick={() => runAction(() => onStartAudioLive(selectedInputId || undefined))}
                        className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-l from-emerald-500 to-cyan-400 text-slate-950 font-extrabold flex items-center justify-center gap-1.5"
                      >
                        <Mic className="w-4 h-4" /> تشغيل الإدخال الصوتي الحي
                      </button>
                      <button
                        onClick={() => runAction(onStartAudioSim)}
                        className="flex-1 py-2 px-3 rounded-xl bg-amber-500/20 text-amber-200 border border-amber-400/60 font-bold flex items-center justify-center gap-1.5 hover:bg-amber-500/30"
                      >
                        <Zap className="w-4 h-4" /> تشغيل محاكي GPX 4500 الصوتي (بدون جهاز)
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        disabled={calProgress !== null}
                        onClick={() =>
                          runAction(async () => {
                            setCalProgress(0);
                            await onCalibrateAudio((pct) => setCalProgress(pct));
                            setCalProgress(null);
                          })
                        }
                        className="flex-1 py-2 px-3 rounded-xl bg-cyan-500/25 text-cyan-100 border border-cyan-400 font-bold disabled:opacity-60"
                      >
                        {calProgress !== null ? `جاري المعايرة... ${calProgress}%` : 'معايرة طنين الخلفية (3 ثوانٍ)'}
                      </button>
                      <button
                        onClick={onResetAudioPeak}
                        className="px-3 py-2 rounded-xl bg-tac-card text-amber-200 border border-amber-500/40 font-bold"
                      >
                        تصفير Peak Hold
                      </button>
                      {audioSimMode && (
                        <button
                          onClick={() => {
                            const next = !speakerOn;
                            setSpeakerOn(next);
                            onToggleSimSpeaker(next);
                          }}
                          className="p-2 rounded-xl bg-tac-card text-slate-200 border border-tac-border"
                          title="تشغيل/كتم صوت المحاكي"
                        >
                          {speakerOn ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                        </button>
                      )}
                      <button
                        onClick={onStopAudio}
                        className="px-3 py-2 rounded-xl bg-red-500/25 text-red-200 border border-red-400/50 font-bold flex items-center gap-1"
                      >
                        <MicOff className="w-4 h-4" /> إيقاف
                      </button>
                    </>
                  )}
                </div>

                {audioRunning && audioSimMode && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="text-slate-400 font-bold">اختبار المحاكي:</span>
                    <button onClick={() => onTriggerSimTarget('deep')} className="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 font-bold">هدف عميق</button>
                    <button onClick={() => onTriggerSimTarget('shallow')} className="px-2 py-1 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-400/40 font-bold">هدف سطحي</button>
                    <button onClick={() => onTriggerSimTarget('ferrous')} className="px-2 py-1 rounded-lg bg-sky-500/20 text-sky-200 border border-sky-400/40 font-bold">إشارة حديد</button>
                    <button onClick={() => onTriggerSimTarget('overload')} className="px-2 py-1 rounded-lg bg-red-500/20 text-red-200 border border-red-400/40 font-bold">اختبار التشبع</button>
                  </div>
                )}
              </div>

              {/* Clipping Warning */}
              {audioFrame?.isClipping && (
                <div className="p-2.5 rounded-xl bg-red-950/85 border border-red-400 text-red-100 font-bold text-xs flex items-center gap-2 animate-pulse">
                  <AlertTriangle className="w-5 h-5 text-red-300 shrink-0" />
                  <span>{audioFrame.clippingWarningAr}</span>
                </div>
              )}

              {/* Live Oscilloscope + Spectrum Bar */}
              <div className="bg-slate-950 rounded-xl p-2 border border-tac-border">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
                  <span>LIVE SCOPE + FFT SPECTRUM</span>
                  <span>
                    Baseline: {audioBaseline.baselineRmsDb.toFixed(1)} dB / {audioBaseline.baselinePitchHz.toFixed(0)} Hz
                  </span>
                </div>
                <canvas
                  ref={scopeCanvasRef}
                  width={680}
                  height={118}
                  className="w-full h-28 rounded-lg border border-tac-border/60"
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 text-center">
                  <div className="bg-tac-card rounded-lg p-1.5 border border-tac-border">
                    <span className="text-[9px] text-slate-400 block">Delta dB</span>
                    <span className={`font-mono font-extrabold text-sm ${(audioFrame?.deltaDb ?? 0) > 4 ? 'text-amber-300' : 'text-cyan-300'}`}>
                      {audioFrame ? `${audioFrame.deltaDb >= 0 ? '+' : ''}${audioFrame.deltaDb.toFixed(1)}` : '0.0'} dB
                    </span>
                  </div>
                  <div className="bg-tac-card rounded-lg p-1.5 border border-tac-border">
                    <span className="text-[9px] text-slate-400 block">Delta Hz</span>
                    <span className="font-mono font-extrabold text-sm text-emerald-300">
                      {audioFrame ? `${audioFrame.deltaPitchHz >= 0 ? '+' : ''}${audioFrame.deltaPitchHz.toFixed(0)}` : '0'} Hz
                    </span>
                  </div>
                  <div className="bg-tac-card rounded-lg p-1.5 border border-tac-border">
                    <span className="text-[9px] text-slate-400 block">مؤشر الشذوذ (0–100)</span>
                    <span className="font-mono font-extrabold text-sm text-amber-300">
                      {audioFrame ? audioFrame.emaAnomaly.toFixed(1) : '0.0'}
                    </span>
                  </div>
                  <div className="bg-tac-card rounded-lg p-1.5 border border-tac-border">
                    <span className="text-[9px] text-slate-400 block">Peak Hold</span>
                    <span className="font-mono font-extrabold text-sm text-rose-300">
                      {audioFrame ? audioFrame.peakHoldAnomaly.toFixed(1) : '0.0'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bridge Workflow Actions */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={onOpenMinelabStepScan}
                  className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-l from-amber-500 to-yellow-400 text-slate-950 font-extrabold flex items-center justify-center gap-1.5"
                >
                  <ScanLine className="w-4 h-4" /> بدء المسح بالمربعات (GPX 4500 Grid)
                </button>
                <button
                  disabled={minelabPointCount === 0}
                  onClick={onFuseMinelabWithErt}
                  className="px-3 py-2 rounded-xl bg-violet-500/20 text-violet-200 border border-violet-400/50 font-bold flex items-center gap-1 disabled:opacity-40"
                >
                  <Layers className="w-3.5 h-3.5" /> دمج فوق ERT
                </button>
                <button
                  disabled={minelabPointCount === 0}
                  onClick={onExportMinelabCsv}
                  className="px-3 py-2 rounded-xl bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 font-bold flex items-center gap-1 disabled:opacity-40"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> CSV + SHA-256
                </button>
                <button
                  disabled={minelabPointCount === 0}
                  onClick={onExportMinelabWg9}
                  className="px-3 py-2 rounded-xl bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 font-bold flex items-center gap-1 disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" /> حفظ .wg9
                </button>
              </div>
            </div>
          )}

          {tab === 'wiring' && (
            <div className="flex flex-col gap-3 text-xs text-slate-200">
              <div className="bg-tac-bg rounded-xl p-3 border border-amber-500/30 space-y-1.5">
                <div className="font-bold text-amber-300">تنبيه السلامة الكهربائية الإلزامي:</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  لوحدة ERT التزم ببطارية 12V ومنظّم تيار ثابت 10–50 mA فقط. ولمخرج سماعة Minelab استخدم مقسم جهد / Attenuator ومكثف فصل (10µF) لحماية مدخل الميكروفون أو رجل ESP32 GPIO34.
                </p>
              </div>
              <pre dir="ltr" className="bg-slate-950 p-3 rounded-xl border border-tac-border text-[10px] font-mono text-cyan-200 overflow-x-auto leading-relaxed">
                {FIRMWARE_ERT_PREVIEW}
              </pre>
              <pre dir="ltr" className="bg-slate-950 p-3 rounded-xl border border-amber-500/35 text-[10px] font-mono text-amber-200 overflow-x-auto leading-relaxed">
                {FIRMWARE_MINELAB_PREVIEW}
              </pre>
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <Download className="w-4 h-4 text-cyan-400" />
                الأكواد الكاملة جاهزة للرفع عبر Arduino IDE داخل مجلد: <code className="text-amber-300 font-mono" dir="ltr">F:\wahidgold9 3D\firmware\</code>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
