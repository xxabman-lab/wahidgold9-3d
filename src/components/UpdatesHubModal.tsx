import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  Code2,
  Copy,
  Download,
  Globe,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X
} from 'lucide-react';
import {
  APP_VERSION,
  CachedRegistryRecord,
  CodePackItem,
  CustomDeviceSpec,
  DEFAULT_REGISTRY_URL,
  fetchOnlineRegistry,
  parseDevicePack,
  serializeDevicePack
} from '../hardware/deviceRegistry';

interface UpdatesHubModalProps {
  open: boolean;
  onClose: () => void;
  isOnline: boolean;
  cachedRegistry: CachedRegistryRecord | null;
  onRegistryUpdated: (rec: CachedRegistryRecord) => void;
  customDevices: CustomDeviceSpec[];
  onAddCustomDevice: (d: CustomDeviceSpec) => void;
  onDeleteCustomDevice: (id: string) => void;
  onToast: (msg: string) => void;
}

const BUILTIN_CODE_PACKS: CodePackItem[] = [
  {
    id: 'builtin_gpx4500_dsp',
    titleAr: 'إعدادات معايرة Minelab GPX 4500 (Audio Bridge Preset)',
    version: '2.1.0',
    language: 'json',
    filename: 'minelab_gpx4500_preset.json',
    descriptionAr: 'يعطّل فلاتر المتصفح التلقائية ويضبط سقف التشبع 0.98 ومعايرة Threshold 3 ثوانٍ.',
    code: JSON.stringify(
      {
        model: 'Minelab GPX 4500',
        audioConstraints: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        clippingThreshold: 0.98,
        calibrationDurationMs: 3000,
        coils: ['11" DD', '15x12" Mono', '18" Mono', 'Custom'],
        recommendedSettings: {
          'Ground Balance': 'Fixed',
          'Audio Type': 'Deep',
          Motion: 'Slow',
          'Volume Limit': 12,
          'Iron Reject': 'OFF'
        }
      },
      null,
      2
    )
  },
  {
    id: 'builtin_esp32_minelab',
    titleAr: 'كود جسر ESP32 اللاسلكي لأجهزة Minelab (BLE + Wi-Fi للآيفون)',
    version: '6.2.0',
    language: 'cpp',
    filename: 'minelab_wireless_audio_bridge.ino',
    descriptionAr: 'التوصيل الآمن لمخرج سماعة 6.35mm على GPIO34 لبث ΔdB و ΔHz و Anomaly لاسلكياً.',
    code: `// الملف الكامل محفوظ في:\n// F:\\wahidgold9 3D\\firmware\\minelab_wireless_audio_bridge\\minelab_wireless_audio_bridge.ino\n// دائرة الحماية الآمنة:\n// Audio Tip -> [10uF Cap] -> [10k Attenuator] -> GPIO34 + (3.3V/100k + 100k/GND Bias)\n// الأوامر عبر BLE / Serial:\n// CAL   -> معايرة طنين الخلفية (3 ثوانٍ)\n// RESET -> تصفير Peak Hold`
  },
  {
    id: 'builtin_esp32_ert',
    titleAr: 'كود وحدة الفراغات ESP32 ERT Pro (BLE / Serial / Wi-Fi)',
    version: '5.0.0',
    language: 'cpp',
    filename: 'wahidgold9_ert_pro.ino',
    descriptionAr: 'كشف الكهوف والغرف والمياه بعكس القطبية وSP وIP ودمجه فوق GPX 4500.',
    code: `// الملف الكامل محفوظ في:\n// F:\\wahidgold9 3D\\firmware\\wahidgold9_ert_pro\\wahidgold9_ert_pro.ino\n// أمر المسح: SCAN,X,Y,A,wenner,4\n// فحص الأوتاد: CHECK_CONTACT`
  }
];

function downloadText(content: string, filename: string, mime = 'application/json;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const UpdatesHubModal: React.FC<UpdatesHubModalProps> = ({
  open,
  onClose,
  isOnline,
  cachedRegistry,
  onRegistryUpdated,
  customDevices,
  onAddCustomDevice,
  onDeleteCustomDevice,
  onToast
}) => {
  const [tab, setTab] = useState<'updates' | 'devices' | 'codes' | 'links'>('updates');
  const [registryUrl, setRegistryUrl] = useState(cachedRegistry?.url || DEFAULT_REGISTRY_URL);
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [swWaiting, setSwWaiting] = useState(false);
  const packInputRef = useRef<HTMLInputElement>(null);

  // Add Custom Device Form
  const [devName, setDevName] = useState('');
  const [devBrand, setDevBrand] = useState('Minelab');
  const [devCategory, setDevCategory] = useState<CustomDeviceSpec['category']>('PI/VLF');
  const [devConn, setDevConn] = useState('Live Audio Bridge / CSV');
  const [devFreq, setDevFreq] = useState('');
  const [devCoils, setDevCoils] = useState('11" DD, Custom');
  const [devFormats, setDevFormats] = useState('Live Audio, CSV');
  const [devNote, setDevNote] = useState('');

  if (!open) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.origin : 'https://localhost:8443';
  const allCodePacks =
    cachedRegistry?.manifest.codePacks && cachedRegistry.manifest.codePacks.length > 0
      ? cachedRegistry.manifest.codePacks
      : BUILTIN_CODE_PACKS;

  const handleCheckUpdates = async () => {
    setErr(null);
    setChecking(true);
    try {
      const { manifest, sha256 } = await fetchOnlineRegistry(registryUrl.trim() || DEFAULT_REGISTRY_URL);
      const record: CachedRegistryRecord = {
        key: 'latest_registry',
        url: registryUrl.trim() || DEFAULT_REGISTRY_URL,
        sha256,
        fetchedAt: Date.now(),
        manifest
      };
      onRegistryUpdated(record);
      onToast(`✓ تم التحديث وحفظ ${manifest.devices.length} جهازاً و${manifest.codePacks.length} حزمة أكواد للاستخدام دون إنترنت.`);

      // Also check Service Worker update if registered
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update().catch(() => undefined);
          if (reg.waiting) setSwWaiting(true);
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  };

  const handleApplySwUpdate = async () => {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      reg?.waiting?.postMessage('SKIP_WAITING');
      window.location.reload();
    }
  };

  const handleCreateDevice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!devName.trim()) {
      setErr('أدخل اسم الجهاز الجديد أولاً.');
      return;
    }
    setErr(null);
    const created: CustomDeviceSpec = {
      id: `custom_${Date.now()}`,
      name: devName.trim(),
      brand: devBrand.trim() || 'Custom',
      category: devCategory,
      connectionMode: devConn.trim() || 'Live Audio / CSV',
      freqOrRange: devFreq.trim() || '—',
      coils: devCoils.trim() || 'Standard',
      formats: devFormats.trim() || 'CSV',
      honestNoteAr: devNote.trim() || 'جهاز مخصّص مضاف من المستخدم ويعمل دون إنترنت داخل التطبيق.',
      addedAt: Date.now()
    };
    onAddCustomDevice(created);
    setDevName('');
    setDevFreq('');
    setDevNote('');
    onToast(`✓ تمت إضافة الجهاز "${created.name}" وحفظه في قاعدة الأجهزة.`);
  };

  const handleImportPack = async (file: File) => {
    try {
      const text = await file.text();
      const imported = parseDevicePack(text);
      for (const d of imported) onAddCustomDevice(d);
      onToast(`✓ تم استيراد ${imported.length} جهازاً من حزمة .wg9dev.json.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(() => onToast(`✓ تم نسخ ${label}`)).catch(() => onToast(text));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-3">
      <div className="panel-glass rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-hidden flex flex-col border border-emerald-500/45 shadow-glow-emerald">
        {/* Header */}
        <div className="p-3.5 border-b border-tac-border flex flex-wrap items-center justify-between gap-2 bg-tac-panel">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 flex items-center justify-center text-slate-950 shrink-0">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-white">
                  مركز التحديثات والأجهزة أونلاين / أوفلاين (Mise à Jour)
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 border ${
                    isOnline
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60'
                      : 'bg-amber-500/20 text-amber-300 border-amber-400/60'
                  }`}
                >
                  {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                  {isOnline ? 'أونلاين متصل' : 'أوفلاين (يعمل محلياً)'}
                </span>
              </div>
              <p className="text-[10px] text-slate-400">
                الإصدار الحالي: <span className="font-mono text-amber-300">v{APP_VERSION} PRO</span> • يخدم بدون إنترنت تلقائياً ويجلب آخر الأكواد والأجهزة فور توفر الإنترنت.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-3.5 py-2 border-b border-tac-border bg-tac-bg/70 flex flex-wrap gap-1.5 text-[11px] font-bold">
          {[
            { id: 'updates', label: 'التحديثات (Mise à Jour)', icon: CloudDownload },
            { id: 'devices', label: `إضافة جهاز جديد (${customDevices.length})`, icon: Plus },
            { id: 'codes', label: `خزنة أحدث الأكواد (${allCodePacks.length})`, icon: Code2 },
            { id: 'links', label: 'روابط الآيفون والأونلاين', icon: Smartphone }
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => { setTab(item.id as typeof tab); setErr(null); }}
                className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 transition ${
                  tab === item.id
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400'
                    : 'bg-tac-card text-slate-400 border-tac-border hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-3 text-xs">
          {err && (
            <div className="p-2.5 rounded-xl bg-red-950/70 border border-red-500/50 text-red-200 text-[11px]">
              ⚠ {err}
            </div>
          )}

          {tab === 'updates' && (
            <>
              <div className="bg-tac-bg rounded-xl p-3 border border-emerald-500/35 flex flex-col gap-2.5">
                <div className="text-emerald-300 font-bold flex items-center gap-1.5">
                  <Globe className="w-4 h-4" /> رابط مستودع الأجهزة والأكواد (Online Registry Manifest URL)
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={registryUrl}
                    onChange={(e) => setRegistryUrl(e.target.value)}
                    dir="ltr"
                    className="flex-1 bg-tac-card border border-tac-border rounded-xl px-3 py-2 text-[11px] font-mono text-white"
                    placeholder="./updates/registry.json أو رابط https://..."
                  />
                  <button
                    disabled={checking}
                    onClick={handleCheckUpdates}
                    className="px-4 py-2 rounded-xl bg-gradient-to-l from-emerald-500 to-cyan-400 text-slate-950 font-extrabold flex items-center justify-center gap-1.5 hover:brightness-110 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                    {checking ? 'جاري الفحص...' : 'فحص وجلب التحديثات الآن'}
                  </button>
                </div>
                <p className="text-[10px] text-slate-400 leading-relaxed">
                  عند توفر الإنترنت، يتحقق التطبيق من <code className="text-amber-300" dir="ltr">registry.json</code> مع ختم SHA-256، ويحفظ الأجهزة والأكواد الجديدة في <b>IndexedDB</b> لتبقى متاحة معك في الصحراء والجبال دون إنترنت.
                </p>
              </div>

              {swWaiting && (
                <div className="bg-amber-950/60 border border-amber-400/60 rounded-xl p-3 flex items-center justify-between gap-2">
                  <span className="text-amber-200 font-bold">يتوفر إصدار جديد من ملفات التطبيق (Service Worker)!</span>
                  <button
                    onClick={handleApplySwUpdate}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-extrabold"
                  >
                    تطبيق التحديث وإعادة التحميل
                  </button>
                </div>
              )}

              <div className="bg-tac-bg rounded-xl p-3 border border-tac-border flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    آخر حزمة تحديث محفوظة محلياً
                  </span>
                  <span className="font-mono text-[10px] text-cyan-300">
                    {cachedRegistry ? `v${cachedRegistry.manifest.appVersion} • Minelab v${cachedRegistry.manifest.minelabSuiteVersion}` : `مدمج v${APP_VERSION}`}
                  </span>
                </div>
                {cachedRegistry ? (
                  <div className="space-y-1.5 text-[11px]">
                    <p className="text-slate-300">{cachedRegistry.manifest.releaseNotesAr}</p>
                    <div className="flex flex-wrap gap-2 text-[10px] font-mono text-slate-400">
                      <span>الأجهزة المحدّثة: <b className="text-amber-300">{cachedRegistry.manifest.devices.length}</b></span>
                      <span>حزم الأكواد: <b className="text-cyan-300">{cachedRegistry.manifest.codePacks.length}</b></span>
                      <span>آخر مزامنة: <b className="text-emerald-300">{new Date(cachedRegistry.fetchedAt).toLocaleString()}</b></span>
                    </div>
                    <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-lg p-1.5 font-mono text-[9px] text-emerald-200 flex items-center gap-1.5 break-all">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      SHA-256: {cachedRegistry.sha256}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    تعمل حالياً بالحزمة المدمجة الكاملة (20 جهازاً عالمياً + 10 أجهزة Minelab القوية + GPX 4500 Live Audio Bridge). اضغط <b>"فحص وجلب التحديثات الآن"</b> لمزامنة آخر سجل.
                  </p>
                )}
              </div>
            </>
          )}

          {tab === 'devices' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <form onSubmit={handleCreateDevice} className="lg:col-span-6 bg-tac-bg rounded-xl p-3 border border-tac-border flex flex-col gap-2">
                <h3 className="font-bold text-amber-300 text-xs flex items-center gap-1.5">
                  <Plus className="w-4 h-4" /> إضافة أي جهاز جديد إلى البرنامج
                </h3>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <input value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="اسم الجهاز (مثال: Nokta Legend)" className="bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 text-white" />
                  <input value={devBrand} onChange={(e) => setDevBrand(e.target.value)} placeholder="الشركة (مثال: Minelab)" className="bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 text-white" />
                  <select value={devCategory} onChange={(e) => setDevCategory(e.target.value as CustomDeviceSpec['category'])} className="bg-tac-card border border-tac-border rounded-lg px-2 py-1.5 text-white">
                    <option value="PI/VLF">PI / VLF</option>
                    <option value="GPR">GPR رادار</option>
                    <option value="ERT/IP">ERT / IP</option>
                    <option value="MAG">ماغنيتوميتر</option>
                    <option value="FDEM">FDEM</option>
                    <option value="GNSS/RTK">GPS / RTK</option>
                    <option value="CUSTOM">مخصّص</option>
                  </select>
                  <input value={devFreq} onChange={(e) => setDevFreq(e.target.value)} placeholder="التردد / المدى" className="bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 text-white" />
                  <input value={devConn} onChange={(e) => setDevConn(e.target.value)} placeholder="طريقة الربط (Audio/BLE/CSV)" className="bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 text-white" />
                  <input value={devCoils} onChange={(e) => setDevCoils(e.target.value)} placeholder="الأقراص / الهوائيات" className="bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 text-white" />
                </div>
                <input value={devFormats} onChange={(e) => setDevFormats(e.target.value)} placeholder="الصيغ المدعومة (CSV, GPX, Audio)" className="bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 text-[11px] text-white" />
                <textarea value={devNote} onChange={(e) => setDevNote(e.target.value)} rows={2} placeholder="ملاحظات علمية وإعدادات موصى بها..." className="bg-tac-card border border-tac-border rounded-lg px-2.5 py-1.5 text-[11px] text-white" />
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className="flex-1 py-2 rounded-xl bg-amber-400 text-slate-950 font-extrabold hover:brightness-110">
                    إضافة وحفظ في البرنامج
                  </button>
                  <button type="button" onClick={() => downloadText(serializeDevicePack(customDevices), 'wahidgold9_devices.wg9dev.json')} className="px-3 py-2 rounded-xl bg-tac-card text-cyan-200 border border-cyan-500/40 font-bold flex items-center gap-1">
                    <Download className="w-3.5 h-3.5" /> تصدير
                  </button>
                  <button type="button" onClick={() => packInputRef.current?.click()} className="px-3 py-2 rounded-xl bg-tac-card text-emerald-200 border border-emerald-500/40 font-bold flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5" /> استيراد
                  </button>
                  <input ref={packInputRef} type="file" accept=".json,.wg9dev.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImportPack(f); e.target.value = ''; }} />
                </div>
              </form>

              <div className="lg:col-span-6 bg-tac-bg rounded-xl p-3 border border-tac-border flex flex-col gap-2">
                <h3 className="font-bold text-white text-xs">الأجهزة المضافة من طرفك ({customDevices.length})</h3>
                {customDevices.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-8 text-center">لم تضف أجهزة مخصّصة بعد. أي جهاز تضيفه يظهر فوراً في دليل الأجهزة ويعمل دون إنترنت.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {customDevices.map((d) => (
                      <div key={d.id} className="p-2.5 rounded-xl bg-tac-card border border-tac-border flex items-start justify-between gap-2 text-[10px]">
                        <div>
                          <div className="font-bold text-white text-[11px]">{d.name} <span className="text-amber-300">({d.brand})</span></div>
                          <div className="text-cyan-300 font-mono">{d.category} • {d.connectionMode} • {d.formats}</div>
                          <div className="text-slate-400 mt-0.5">{d.honestNoteAr}</div>
                        </div>
                        <button onClick={() => onDeleteCustomDevice(d.id)} className="p-1.5 rounded-lg bg-red-950/60 text-red-300 border border-red-500/35">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'codes' && (
            <div className="flex flex-col gap-2.5">
              {allCodePacks.map((pack) => (
                <div key={pack.id} className="bg-tac-bg rounded-xl p-3 border border-cyan-500/30 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <b className="text-white block">{pack.titleAr}</b>
                      <span className="text-[10px] text-slate-400">{pack.descriptionAr}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-tac-card text-amber-300 font-mono text-[10px] border border-tac-border">v{pack.version}</span>
                      <button onClick={() => copyText(pack.code, pack.titleAr)} className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 font-bold text-[10px] flex items-center gap-1">
                        <Copy className="w-3 h-3" /> نسخ
                      </button>
                      <button onClick={() => downloadText(pack.code, pack.filename, 'text/plain;charset=utf-8')} className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 font-bold text-[10px] flex items-center gap-1">
                        <Download className="w-3 h-3" /> تنزيل
                      </button>
                    </div>
                  </div>
                  <pre dir="ltr" className="bg-slate-950 p-2.5 rounded-lg border border-tac-border text-[10px] font-mono text-emerald-300 overflow-x-auto max-h-40">{pack.code}</pre>
                </div>
              ))}
            </div>
          )}

          {tab === 'links' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
              <div className="bg-tac-bg rounded-xl p-3 border border-amber-500/35 flex flex-col gap-2">
                <h3 className="font-bold text-amber-300">روابط التشغيل على الحاسوب والآيفون والآيباد (iOS Safari)</h3>
                <p className="text-slate-300 leading-relaxed">
                  1. شغّل <code className="text-emerald-300" dir="ltr">setup_local_https.bat</code> على الحاسوب.<br />
                  2. افتح رابط <code className="text-cyan-300" dir="ltr">https://&lt;IP-الحاسوب&gt;:8443</code> في <b>Safari</b> على iPhone/iPad.<br />
                  3. اضغط زر المشاركة ← <b>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</b> لتثبيته كتطبيق يعمل دون إنترنت مع الشعار الجديد.<br />
                  4. لربط <b>Minelab GPX 4500</b> بالآيفون: استخدم محوّل <b>Lightning/USB-C Audio + Attenuator</b> أو جسر <b>ESP32 اللاسلكي</b>.
                </p>
                <div className="flex items-center gap-1.5 bg-slate-950 rounded-lg p-2 border border-tac-border font-mono text-[10px]" dir="ltr">
                  <span className="truncate flex-1 text-cyan-300">{currentUrl}</span>
                  <button onClick={() => copyText(currentUrl, 'الرابط')} className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/40">نسخ</button>
                </div>
              </div>

              <div className="bg-tac-bg rounded-xl p-3 border border-emerald-500/35 flex flex-col gap-2">
                <h3 className="font-bold text-emerald-300">النشر أونلاين على الإنترنت (Vercel / Netlify / Cloudflare)</h3>
                <p className="text-slate-300 leading-relaxed">
                  أضفنا جاهزَين داخل مجلد المشروع: <code className="text-amber-300" dir="ltr">vercel.json</code> و <code className="text-amber-300" dir="ltr">netlify.toml</code>.<br />
                  • ارفع مجلد <code className="text-cyan-300" dir="ltr">dist/</code> على <b>Netlify Drop</b> أو <b>Vercel</b> أو <b>Cloudflare Pages</b> لتحصل على رابط <b>HTTPS عالمي دائم</b> يفتح في الآيفون وأندرويد والحاسوب من أي مكان، ويعمل أوفلاين بمجرد فتحه مرة واحدة!
                </p>
                <div className="text-[10px] text-emerald-200 bg-emerald-950/40 border border-emerald-500/30 rounded-lg p-2">
                  كل تحديث ترفعه في <code>/updates/registry.json</code> سيصل تلقائياً لهاتفك عند فتح التطبيق بوجود الإنترنت!
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
