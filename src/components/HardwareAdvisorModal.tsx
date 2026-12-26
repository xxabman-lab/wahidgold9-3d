import React, { useMemo, useState } from 'react';
import { Activity, Award, CheckCircle2, Plus, Radar, ShieldAlert, X } from 'lucide-react';
import { WORLD_DEVICES_20, WorldDeviceSpec } from '../data/worldDevices20';
import { MINELAB_PRO_SERIES, MinelabModelId } from '../hardware/minelabSuite';
import { CustomDeviceSpec } from '../hardware/deviceRegistry';

interface HardwareAdvisorModalProps {
  open: boolean;
  onClose: () => void;
  onSimulateTop4: (model: 'pulseEKKO' | 'GSSI_DF' | 'MALA_RTA' | 'ImpulseRadar') => void;
  onOpenMinelabModel?: (id: MinelabModelId) => void;
  customDevices?: CustomDeviceSpec[];
  remoteDevices?: CustomDeviceSpec[];
  onOpenUpdatesHub?: () => void;
}

export const HardwareAdvisorModal: React.FC<HardwareAdvisorModalProps> = ({
  open,
  onClose,
  onSimulateTop4,
  onOpenMinelabModel,
  customDevices = [],
  remoteDevices = [],
  onOpenUpdatesHub
}) => {
  const [filterCat, setFilterCat] = useState<'ALL' | WorldDeviceSpec['category']>('ALL');
  const [terrainChoice, setTerrainChoice] = useState<'mountain' | 'deep_cmp' | 'fast_df' | 'value'>('mountain');

  const top4AndRef = useMemo(
    () => WORLD_DEVICES_20.filter((d) => d.isTop4Gpr || d.isComparisonRef),
    []
  );

  const filteredAll = useMemo(
    () => WORLD_DEVICES_20.filter((d) => filterCat === 'ALL' || d.category === filterCat),
    [filterCat]
  );

  if (!open) return null;

  const recommendation: Record<typeof terrainChoice, { title: string; detail: string }> = {
    mountain: {
      title: 'Guideline Geo MALÅ GX / ProEx + RTA',
      detail: 'هوائي الثعبان المرن (RTA 30/50/100 MHz) ينثني فوق الصخور والمنحدرات دون فقد التلامس مع دعم التصحيح التوبوغرافي التلقائي (.RD7/.RAD).'
    },
    deep_cmp: {
      title: 'Sensors & Software pulseEKKO® (True Bistatic)',
      detail: 'أقوى نظام أكاديمي لقياس السرعة الحقيقية وعمق الكهوف والمياه عبر مسوحات CMP/WARR بالقطبين المنفصلين (.DT1/.HD).'
    },
    fast_df: {
      title: 'GSSI SIR 4000 / UtilityScan Pro (300/800 DF)',
      detail: 'سرعة مسح هائلة تصل إلى 4,000 مسحة/ثانية مع عرض مزدوج التردد (عمق + دقة سطحية معاً) وحماية ميدانية IP65.'
    },
    value: {
      title: 'ImpulseRadar PinPointR / CrossOver (RTS)',
      detail: 'أفضل قيمة مقابل سعر مع خفة وزن وربط لاسلكي Wi-Fi وتزامن RTK-GPS ودقة عالية بفضل تقنية Real-Time Sampling.'
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3">
      <div className="panel-glass rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col border border-amber-500/45 shadow-glow-amber">
        <div className="p-3.5 border-b border-tac-border flex items-center justify-between bg-tac-panel">
          <div className="flex items-center gap-2">
            <Radar className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                دليل التوافق العالمي واختيار الرادار (20 جهازاً)
              </h2>
              <p className="text-[10px] text-slate-400">
                مقارنة فنية صادقة دون إنترنت لأقوى 4 رادارات GPR مقابل OKM Gepard + جميع الأجهزة الـ 20 المدعومة.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 overflow-y-auto flex flex-col gap-4">
          {/* Interactive Buying Advisor */}
          <div className="bg-tac-bg rounded-xl p-3 border border-emerald-500/35 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <Award className="w-4 h-4" /> مستشار اختيار الرادار حسب طبيعة أرضك:
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                {[
                  { id: 'mountain', label: 'جبال صخرية' },
                  { id: 'deep_cmp', label: 'أعماق و CMP' },
                  { id: 'fast_df', label: 'مسح سريع DF' },
                  { id: 'value', label: 'قيمة مقابل سعر' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setTerrainChoice(opt.id as typeof terrainChoice)}
                    className={`px-2.5 py-1 rounded-lg font-bold border ${
                      terrainChoice === opt.id
                        ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400'
                        : 'bg-tac-card text-slate-400 border-tac-border'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="text-xs text-white font-extrabold">{recommendation[terrainChoice].title}</div>
            <p className="text-[11px] text-slate-300">{recommendation[terrainChoice].detail}</p>
          </div>

          {/* Top-4 GPR vs OKM Gepard Comparison Table */}
          <div>
            <h3 className="text-xs font-bold text-amber-300 mb-2">
              المقارنة التقنية المباشرة: أقوى 4 رادارات GPR مقابل OKM Gepard GPR 3D
            </h3>
            <div className="overflow-x-auto rounded-xl border border-tac-border">
              <table className="w-full text-[11px] text-start">
                <thead className="bg-tac-panel text-amber-300 border-b border-tac-border">
                  <tr>
                    <th className="p-2 text-start">الجهاز</th>
                    <th className="p-2 text-start">نوع الهوائي</th>
                    <th className="p-2 text-start">معدل المسح/ث</th>
                    <th className="p-2 text-start">الحماية</th>
                    <th className="p-2 text-start">الصيغ</th>
                    <th className="p-2 text-start">اختبار البث الحي</th>
                  </tr>
                </thead>
                <tbody>
                  {top4AndRef.map((d) => (
                    <tr
                      key={d.id}
                      className={`border-b border-tac-border/60 ${
                        d.isComparisonRef ? 'bg-red-950/25' : 'bg-tac-bg'
                      }`}
                    >
                      <td className="p-2 font-bold text-white whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {d.isComparisonRef ? (
                            <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                          <span>{d.name}</span>
                        </div>
                        <span className="text-[9px] text-slate-400 block">{d.manufacturer}</span>
                      </td>
                      <td className="p-2 text-slate-300">{d.antennaType}</td>
                      <td className="p-2 font-mono text-cyan-300">{d.scanRatePerSec}</td>
                      <td className="p-2 font-mono">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            d.ipRating.includes('IP20')
                              ? 'bg-red-500/20 text-red-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {d.ipRating}
                        </span>
                      </td>
                      <td className="p-2 font-mono text-[10px] text-amber-200">{d.formats.join(', ')}</td>
                      <td className="p-2">
                        {d.isTop4Gpr ? (
                          <button
                            onClick={() => {
                              const map: Record<string, 'pulseEKKO' | 'GSSI_DF' | 'MALA_RTA' | 'ImpulseRadar'> = {
                                pulseekko_noggin: 'pulseEKKO',
                                gssi_sir4000: 'GSSI_DF',
                                mala_gx_rta: 'MALA_RTA',
                                impulseradar_crossover: 'ImpulseRadar'
                              };
                              onSimulateTop4(map[d.id]);
                              onClose();
                            }}
                            className="px-2 py-1 rounded-lg bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 text-[10px] font-bold hover:bg-cyan-500/30 whitespace-nowrap"
                          >
                            محاكاة حية
                          </button>
                        ) : (
                          <span className="text-[9px] text-red-300">مرجع مقارنة</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Complete Minelab Pro Series (10 Flagship Detectors) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Activity className="w-4 h-4" /> سلسلة أجهزة Minelab القوية الكاملة (10 أجهزة — جسر الصوت + الأكواد)
              </h3>
              {onOpenUpdatesHub && (
                <button
                  onClick={() => { onClose(); onOpenUpdatesHub(); }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 text-[10px] font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> تحديث / إضافة جهاز جديد
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {MINELAB_PRO_SERIES.map((m) => (
                <div key={m.id} className="bg-amber-950/20 rounded-xl p-2.5 border border-amber-500/35 text-[10px] flex flex-col gap-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-amber-200 block">{m.name}</span>
                      <span className="text-[9px] text-slate-400">{m.technology}</span>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40 font-mono text-[9px] shrink-0">
                      {m.category}
                    </span>
                  </div>
                  <div className="text-cyan-300 font-mono text-[9px]">{m.coils.length} أقراص • {m.formats.join(' / ')}</div>
                  <div className="text-slate-300 leading-relaxed">{m.honestNoteAr}</div>
                  {onOpenMinelabModel && (
                    <button
                      onClick={() => { onOpenMinelabModel(m.id); onClose(); }}
                      className="mt-1 py-1 px-2 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-400/50 font-bold text-[10px] hover:bg-amber-500/30"
                    >
                      فتح الجسر الصوتي والأكواد
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Online-Updated & User Custom Devices */}
          {(remoteDevices.length > 0 || customDevices.length > 0) && (
            <div>
              <h3 className="text-xs font-bold text-emerald-300 mb-2">
                الأجهزة المحدّثة أونلاين والمضافة من طرفك ({remoteDevices.length + customDevices.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {[...remoteDevices, ...customDevices].map((d) => (
                  <div key={d.id} className="bg-emerald-950/20 rounded-xl p-2.5 border border-emerald-500/35 text-[10px] flex flex-col gap-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-white">{d.name}</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px]">{d.brand}</span>
                    </div>
                    <div className="text-cyan-300 font-mono text-[9px]">{d.category} • {d.connectionMode} • {d.formats}</div>
                    <div className="text-slate-400">{d.honestNoteAr}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* All 20 Devices Filterable List */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-bold text-white">كامل الأجهزة الـ 20 المدعومة في wahidgold9 3D</h3>
              <div className="flex flex-wrap gap-1 text-[10px]">
                {(['ALL', 'GPR', 'ERT/IP', 'PI/VLF', 'MAG', 'FDEM', 'GNSS/RTK', 'SEISMIC'] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setFilterCat(c)}
                    className={`px-2 py-0.5 rounded-lg border font-bold ${
                      filterCat === c
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                        : 'bg-tac-bg text-slate-400 border-tac-border'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {filteredAll.map((d) => (
                <div key={d.id} className="bg-tac-bg rounded-xl p-2.5 border border-tac-border text-[10px] flex flex-col gap-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-white block">{d.rank}. {d.name}</span>
                      <span className="text-[9px] text-slate-400">{d.manufacturer} • {d.freqOrRange}</span>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-tac-card text-cyan-300 border border-tac-border font-mono text-[9px] shrink-0">
                      {d.category}
                    </span>
                  </div>
                  <div className="text-amber-200/90 font-mono text-[9px]">{d.formats.join(' / ')} • {d.maxDepthM}</div>
                  <div className="text-slate-400 leading-relaxed">{d.honestNoteAr}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
