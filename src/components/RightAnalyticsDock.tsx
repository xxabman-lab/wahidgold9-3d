import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  BookOpen,
  CheckCircle2,
  Compass,
  Crosshair,
  Droplets,
  Gem,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  ChatMessage,
  LanguageCode,
  LiveProbeReading,
  ScanQualityAudit,
  SoilType,
  SurveyPlan,
  Target3D,
  TargetCategory,
  VoxelGrid3D
} from '../types/geophysics';
import { LORENZ_DELAY_GATES_US } from '../engine/dsp/metalDecay';
import {
  analyzeMercuryVarieties,
  analyzeRocksAndStones
} from '../engine/dsp/geologyMercury';
import {
  askExternalLLM,
  askOfflineCopilot,
  generateSurveyPlan,
  PlannerGoal,
  speakGuidance
} from '../engine/ai/fieldCopilot';

interface RightAnalyticsDockProps {
  t: Translations;
  lang: LanguageCode;
  grid: VoxelGrid3D;
  targets: Target3D[];
  selectedTarget: Target3D | null;
  liveProbe: LiveProbeReading | null;
  onSelectTarget: (target: Target3D) => void;
  onConfirmExcavation: (target: Target3D, confirmedCategory: TargetCategory) => void;
  modelSampleCount: number;
  audit: ScanQualityAudit;
  soilType: SoilType;
  onApplyPlanToGuided: (plan: SurveyPlan) => void;
  initialCopilotTab?: 'planner' | 'chat' | 'physics';
}

export const RightAnalyticsDock: React.FC<RightAnalyticsDockProps> = ({
  t,
  lang,
  grid,
  targets,
  selectedTarget,
  liveProbe,
  onSelectTarget,
  onConfirmExcavation,
  modelSampleCount,
  audit,
  soilType,
  onApplyPlanToGuided,
  initialCopilotTab
}) => {
  const [copilotTab, setCopilotTab] = useState<'planner' | 'chat' | 'physics'>(
    initialCopilotTab ?? 'planner'
  );
  const [confirmCat, setConfirmCat] = useState<TargetCategory>('chamber');
  const [showTrainer, setShowTrainer] = useState(false);
  const [materialTab, setMaterialTab] = useState<'metal' | 'mercury' | 'rocks'>('metal');
  const [rockFilter, setRockFilter] = useState('');

  // Planner state
  const [goal, setGoal] = useState<PlannerGoal>('chamber');
  const [planDepth, setPlanDepth] = useState(4);
  const [useLorenz, setUseLorenz] = useState(true);
  const [useErt, setUseErt] = useState(true);
  const [useGpr, setUseGpr] = useState(false);
  const [activePlan, setActivePlan] = useState<SurveyPlan>(() =>
    generateSurveyPlan('chamber', 4, soilType, true, true, false)
  );

  // AI Chat state
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'مرحباً! أنا المساعد الذكي للمسح الميداني. اسألني عن أي هدف مكتشف، أو أفضل طريقة لمسح هدفك بجهاز Lorenz Z2 وESP32 ERT، أو عن تفسير المقاومية ومنحنى التلاشي τ.',
      timestamp: Date.now()
    }
  ]);
  const [llmEnabled, setLlmEnabled] = useState(false);
  const [llmEndpoint, setLlmEndpoint] = useState('http://localhost:11434/v1/chat/completions');
  const [llmModel, setLlmModel] = useState('llama3.2');
  const [llmKey, setLlmKey] = useState('');
  const [isThinking, setIsThinking] = useState(false);

  const decayRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (initialCopilotTab) setCopilotTab(initialCopilotTab);
  }, [initialCopilotTab]);

  useEffect(() => {
    if (selectedTarget) setConfirmCat(selectedTarget.category);
  }, [selectedTarget]);

  // Draw 6-Channel Lorenz Z2 Decay Curve
  useEffect(() => {
    const canvas = decayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 280;
    const h = 128;
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#060b14';
    ctx.fillRect(0, 0, w, h);

    const padL = 28, padR = 14, padT = 12, padB = 22;
    const gw = w - padL - padR;
    const gh = h - padT - padB;

    // Grid
    ctx.strokeStyle = '#182742';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (gh * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
    }

    const sig = selectedTarget?.metalSignature;

  // Compute live Mercury & Rocks/Gemstones compatibility from active hover/touch probe OR selected target
  const activeMetrics = liveProbe?.active
    ? {
        resistivityOhmM: liveProbe.resistivityOhmM,
        ipMvv: liveProbe.ipMvv,
        metalVal: liveProbe.metalPct / 100,
        ferrousFrac: liveProbe.ferrousPct / 100,
        voidVal: liveProbe.voidPct / 100,
        waterVal: liveProbe.waterPct / 100
      }
    : selectedTarget
    ? {
        resistivityOhmM: selectedTarget.avgResistivityOhmM,
        ipMvv: selectedTarget.avgIpChargeability,
        metalVal: selectedTarget.peakMetalValue,
        ferrousFrac: selectedTarget.metalSignature ? selectedTarget.metalSignature.ferrousIndex / 100 : 0.15,
        voidVal: selectedTarget.category === 'chamber' || selectedTarget.category === 'tomb' || selectedTarget.category === 'pipe' ? 0.78 : 0.1,
        waterVal: selectedTarget.category === 'water' ? 0.85 : 0.05
      }
    : {
        resistivityOhmM: 120,
        ipMvv: 4,
        metalVal: 0.1,
        ferrousFrac: 0.15,
        voidVal: 0,
        waterVal: 0
      };

  const mercuryList = analyzeMercuryVarieties(activeMetrics);
  const rocksList = analyzeRocksAndStones(activeMetrics).filter((r) => {
    const q = rockFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      r.nameAr.toLowerCase().includes(q) ||
      r.nameEn.toLowerCase().includes(q) ||
      r.gemstoneHostsAr.toLowerCase().includes(q)
    );
  });
    const vals = sig ? sig.channels6 : [0.92, 0.72, 0.56, 0.39, 0.25, 0.14];
    const maxV = Math.max(...vals, 0.2);

    // Draw reference ferrous (fast drop) dashed curve
    ctx.strokeStyle = 'rgba(239,68,68,0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    LORENZ_DELAY_GATES_US.forEach((us, i) => {
      const x = padL + (i / 5) * gw;
      const y = padT + gh - Math.exp(-us / 42) * gh * 0.92;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Active target curve
    const lineColor = sig && sig.ferrousIndex >= 58 ? '#ef4444' : '#fbbf24';
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    vals.forEach((v, i) => {
      const x = padL + (i / 5) * gw;
      const y = padT + gh - (v / maxV) * gh * 0.92;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    vals.forEach((v, i) => {
      const x = padL + (i / 5) * gw;
      const y = padT + gh - (v / maxV) * gh * 0.92;
      ctx.fillStyle = '#06b6d4';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '9px monospace';
      ctx.fillText(`CH${i + 1}`, x - 9, h - 7);
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '9px monospace';
    ctx.fillText(sig ? `τ=${sig.tauSlowUs}µs` : 'τ Ref', padL + 4, padT + 11);
  }, [selectedTarget]);

  const handleSendChat = async () => {
    const q = chatInput.trim();
    if (!q || isThinking) return;
    setChatInput('');
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: q, timestamp: Date.now() };
    setMessages((prev) => [...prev, userMsg]);
    setIsThinking(true);

    try {
      let answer: string;
      if (llmEnabled && llmEndpoint.trim()) {
        const ctxSum = `Grid ${grid.sizeX}x${grid.sizeY}x${grid.sizeZ}m, ${targets.length} targets, top: ${
          selectedTarget ? `${selectedTarget.label} at ${selectedTarget.depthM}m` : 'none'
        }`;
        answer = await askExternalLLM(llmEndpoint, llmKey, llmModel, q, ctxSum);
      } else {
        answer = askOfflineCopilot(q, targets, grid, lang);
      }
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: answer, timestamp: Date.now() }
      ]);
    } catch (err) {
      const fallback = askOfflineCopilot(q, targets, grid, lang);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: `(تعذر الاتصال بالخادم الخارجي — إجابة محلية)\n${fallback}`,
          timestamp: Date.now()
        }
      ]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleBuildPlan = () => {
    const p = generateSurveyPlan(goal, planDepth, soilType, useLorenz, useErt, useGpr);
    setActivePlan(p);
  };

  const sig = selectedTarget?.metalSignature;

  // Compute live Mercury & Rocks/Gemstones compatibility from active hover/touch probe OR selected target
  const activeMetrics = liveProbe?.active
    ? {
        resistivityOhmM: liveProbe.resistivityOhmM,
        ipMvv: liveProbe.ipMvv,
        metalVal: liveProbe.metalPct / 100,
        ferrousFrac: liveProbe.ferrousPct / 100,
        voidVal: liveProbe.voidPct / 100,
        waterVal: liveProbe.waterPct / 100
      }
    : selectedTarget
    ? {
        resistivityOhmM: selectedTarget.avgResistivityOhmM,
        ipMvv: selectedTarget.avgIpChargeability,
        metalVal: selectedTarget.peakMetalValue,
        ferrousFrac: selectedTarget.metalSignature ? selectedTarget.metalSignature.ferrousIndex / 100 : 0.15,
        voidVal: selectedTarget.category === 'chamber' || selectedTarget.category === 'tomb' || selectedTarget.category === 'pipe' ? 0.78 : 0.1,
        waterVal: selectedTarget.category === 'water' ? 0.85 : 0.05
      }
    : {
        resistivityOhmM: 120,
        ipMvv: 4,
        metalVal: 0.1,
        ferrousFrac: 0.15,
        voidVal: 0,
        waterVal: 0
      };

  const mercuryList = analyzeMercuryVarieties(activeMetrics);
  const rocksList = analyzeRocksAndStones(activeMetrics).filter((r) => {
    const q = rockFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      r.nameAr.toLowerCase().includes(q) ||
      r.nameEn.toLowerCase().includes(q) ||
      r.gemstoneHostsAr.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex flex-col gap-3">
      {/* MODULE 4: AI 3D Target Classifier */}
      <section className="panel-glass rounded-2xl p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between border-b border-tac-border pb-2">
          <h2 className="text-xs sm:text-sm font-bold text-cyan-400 flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-cyan-500/20 flex items-center justify-center text-[11px]">
              4
            </span>
            {t.module4Title}
          </h2>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            {targets.length}
          </span>
        </div>

        {/* Target List */}
        <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto pr-0.5">
          {targets.map((tg) => {
            const isSel = selectedTarget?.id === tg.id;
            return (
              <button
                key={tg.id}
                onClick={() => onSelectTarget(tg)}
                className={`w-full text-start px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 ${
                  isSel
                    ? 'bg-cyan-500/15 border-cyan-400/70'
                    : 'bg-tac-bg border-tac-border hover:border-cyan-500/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        tg.fusionConfirmed
                          ? 'bg-amber-400'
                          : tg.category === 'water'
                          ? 'bg-blue-400'
                          : tg.category === 'mineral_vein'
                          ? 'bg-violet-400'
                          : tg.category === 'pipe'
                          ? 'bg-emerald-400'
                          : tg.category === 'boulder_trash'
                          ? 'bg-red-500'
                          : 'bg-cyan-400'
                      }`}
                    />
                    <span className="text-[11px] font-bold text-slate-100 truncate">
                      {t.categories[tg.category]}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {tg.depthM}م • {tg.dimensions.length}×{tg.dimensions.width}م • P:{tg.excavationPriority}
                  </div>
                </div>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-tac-card text-emerald-300 border border-tac-border shrink-0">
                  {tg.confidence}%
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Target Forensic Card */}
        {selectedTarget && (
          <div className="bg-tac-bg rounded-xl p-2.5 border border-cyan-500/30 flex flex-col gap-2 text-[11px]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-white text-xs">{selectedTarget.label}</h3>
                {selectedTarget.fusionConfirmed && (
                  <span className="inline-flex items-center gap-1 mt-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">
                    <ShieldCheck className="w-3 h-3" /> {t.fusionConfirmedBadge}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                {selectedTarget.confidence}%
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[10px]">
              <div className="bg-tac-card p-1.5 rounded-lg border border-tac-border/70">
                <span className="text-slate-400 block">{t.depth}</span>
                <span className="font-mono font-bold text-cyan-300">{selectedTarget.depthM} م</span>
              </div>
              <div className="bg-tac-card p-1.5 rounded-lg border border-tac-border/70">
                <span className="text-slate-400 block">{t.volume}</span>
                <span className="font-mono font-bold text-white">{selectedTarget.volumeM3} m³</span>
              </div>
              <div className="bg-tac-card p-1.5 rounded-lg border border-tac-border/70">
                <span className="text-slate-400 block">{t.priority}</span>
                <span className="font-mono font-bold text-amber-300">{selectedTarget.excavationPriority}/100</span>
              </div>
            </div>

            <div className="text-[10px] text-slate-300 flex flex-wrap gap-x-3 gap-y-0.5 font-mono">
              <span>{selectedTarget.dimensions.length}×{selectedTarget.dimensions.width}×{selectedTarget.dimensions.height} م</span>
              <span>{selectedTarget.avgResistivityOhmM} Ω·m</span>
              <span>Az: {selectedTarget.morphology.strikeDeg}°</span>
            </div>

            <ul className="space-y-1 text-[10px] text-slate-300 leading-relaxed">
              {selectedTarget.explainReasons.map((r, i) => (
                <li key={i} className="flex items-start gap-1">
                  <Crosshair className="w-3 h-3 text-cyan-400 shrink-0 mt-0.5" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>

            {/* On-Device Ground-Truth Trainer */}
            <div className="pt-1 border-t border-tac-border/70">
              {!showTrainer ? (
                <button
                  onClick={() => setShowTrainer(true)}
                  className="w-full py-1.5 rounded-lg text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 transition flex items-center justify-center gap-1"
                >
                  <CheckCircle2 className="w-3 h-3" /> {t.confirmExcavation} ({modelSampleCount})
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <select
                    value={confirmCat}
                    onChange={(e) => setConfirmCat(e.target.value as TargetCategory)}
                    className="flex-1 bg-tac-card border border-tac-border rounded-lg px-2 py-1 text-[10px] text-white"
                  >
                    {(Object.keys(t.categories) as TargetCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {t.categories[cat]}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => {
                      onConfirmExcavation(selectedTarget, confirmCat);
                      setShowTrainer(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold text-[10px]"
                  >
                    حفظ
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* MODULE 5: Metals, Mercury Varieties & Rocks/Gemstones Analyzer */}
      <section className="panel-glass rounded-2xl p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between border-b border-tac-border pb-1.5">
          <h2 className="text-xs font-bold text-amber-400 flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-amber-500/20 flex items-center justify-center text-[11px]">
              5
            </span>
            تحليل المعادن والزئبق والحجارة
          </h2>
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-tac-bg text-cyan-300 border border-tac-border">
            {liveProbe?.active ? `PROBE ${liveProbe.depthM}م` : selectedTarget ? `${selectedTarget.depthM}م` : 'REF'}
          </span>
        </div>

        {/* 3 Material Sub-Tabs */}
        <div className="grid grid-cols-3 gap-1 text-[10px]">
          <button
            onClick={() => setMaterialTab('metal')}
            className={`py-1.5 px-1 rounded-lg font-bold border flex items-center justify-center gap-1 transition ${
              materialTab === 'metal'
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/60'
                : 'bg-tac-bg text-slate-400 border-tac-border hover:text-white'
            }`}
          >
            <Activity className="w-3 h-3" /> المعادن (PI)
          </button>
          <button
            onClick={() => setMaterialTab('mercury')}
            className={`py-1.5 px-1 rounded-lg font-bold border flex items-center justify-center gap-1 transition ${
              materialTab === 'mercury'
                ? 'bg-rose-500/20 text-rose-200 border-rose-400/60'
                : 'bg-tac-bg text-slate-400 border-tac-border hover:text-white'
            }`}
          >
            <Droplets className="w-3 h-3" /> {t.mercuryTab}
          </button>
          <button
            onClick={() => setMaterialTab('rocks')}
            className={`py-1.5 px-1 rounded-lg font-bold border flex items-center justify-center gap-1 transition ${
              materialTab === 'rocks'
                ? 'bg-violet-500/20 text-violet-200 border-violet-400/60'
                : 'bg-tac-bg text-slate-400 border-tac-border hover:text-white'
            }`}
          >
            <Gem className="w-3 h-3" /> {t.rocksTab}
          </button>
        </div>

        {/* METALS SUB-TAB */}
        <div className={materialTab === 'metal' ? 'flex flex-col gap-2' : 'hidden'}>
          <div className="w-full h-[120px] bg-tac-bg rounded-xl overflow-hidden border border-tac-border">
            <canvas ref={decayRef} className="w-full h-full block" />
          </div>

          {sig ? (
            <div className="flex flex-col gap-1.5 text-[10px]">
              <div className="grid grid-cols-3 gap-1.5 font-mono">
                <div className="bg-tac-bg rounded-lg p-1.5 border border-tac-border text-center">
                  <span className="text-slate-400 block text-[9px]">{t.conductivityIdx}</span>
                  <span className="font-bold text-amber-300">{sig.conductivityIndex}/100</span>
                </div>
                <div className="bg-tac-bg rounded-lg p-1.5 border border-tac-border text-center">
                  <span className="text-slate-400 block text-[9px]">{t.ferrousIdx}</span>
                  <span className={`font-bold ${sig.ferrousIndex >= 58 ? 'text-red-400' : 'text-emerald-400'}`}>
                    {sig.ferrousIndex}%
                  </span>
                </div>
                <div className="bg-tac-bg rounded-lg p-1.5 border border-tac-border text-center">
                  <span className="text-slate-400 block text-[9px]">τ Slow</span>
                  <span className="font-bold text-cyan-300">{sig.tauSlowUs}µs</span>
                </div>
              </div>

              <div className="flex flex-col gap-1 pt-0.5">
                {[
                  { label: 'ذهب (Gold)', val: sig.probabilities.gold, color: 'bg-amber-400' },
                  { label: 'نحاس (Copper)', val: sig.probabilities.copper, color: 'bg-orange-400' },
                  { label: 'فضة (Silver)', val: sig.probabilities.silver, color: 'bg-slate-200' },
                  { label: 'برونز (Bronze)', val: sig.probabilities.bronze, color: 'bg-yellow-600' },
                  { label: 'ألمنيوم (Al)', val: sig.probabilities.aluminum, color: 'bg-cyan-400' },
                  { label: 'حديد (Iron)', val: sig.probabilities.iron, color: 'bg-red-500' }
                ].map((m) => (
                  <div key={m.label} className="flex items-center gap-2">
                    <span className="w-24 text-slate-300 truncate">{m.label}</span>
                    <div className="flex-1 h-2 bg-tac-bg rounded-full overflow-hidden border border-tac-border/50">
                      <div className={`h-full ${m.color}`} style={{ width: `${m.val}%` }} />
                    </div>
                    <span className="w-8 font-mono font-bold text-white text-end">{m.val}%</span>
                  </div>
                ))}
              </div>
              <p className="text-[9px] text-slate-400 leading-relaxed pt-1 border-t border-tac-border/50">
                {sig.confidenceNote}
              </p>
            </div>
          ) : (
            <p className="text-[10px] text-slate-400">
              اختر هدفاً معدنياً أو مرّر الماوس على أي جسم ثلاثي الأبعاد لعرض منحنى التلاشي (τ).
            </p>
          )}
        </div>

        {/* MERCURY VARIETIES SUB-TAB */}
        {materialTab === 'mercury' && (
          <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-0.5 text-[10px]">
            <div className="text-[9px] text-rose-200/90 bg-rose-950/50 border border-rose-500/30 rounded-lg p-1.5 leading-relaxed">
              تقييم توافق فيزيائي لأنواع الزئبق الحقيقية وفق المقاومية ({activeMetrics.resistivityOhmM} Ω·m) والاستقطاب المستحث IP ({activeMetrics.ipMvv} mV/V) واستجابة PI.
            </div>
            {mercuryList.map((hg) => (
              <div
                key={hg.id}
                className={`rounded-xl p-2 border flex flex-col gap-1 ${
                  !hg.verifiable
                    ? 'bg-red-950/40 border-red-500/50'
                    : 'bg-tac-bg border-tac-border'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-white flex items-center gap-1">
                      {!hg.verifiable && <AlertTriangle className="w-3 h-3 text-red-400 shrink-0" />}
                      <span className="truncate">{hg.nameAr}</span>
                    </div>
                    <span className="text-[9px] font-mono text-rose-300">{hg.formula} • {hg.densityGcm3}</span>
                  </div>
                  <span
                    className={`font-mono font-bold px-1.5 py-0.5 rounded shrink-0 ${
                      !hg.verifiable
                        ? 'bg-red-500/20 text-red-300 border border-red-400/40'
                        : 'bg-tac-card text-emerald-300 border border-tac-border'
                    }`}
                  >
                    {hg.verifiable ? `${hg.matchPct}%` : 'غير مثبت'}
                  </span>
                </div>
                {hg.verifiable && (
                  <div className="w-full h-1.5 bg-tac-card rounded-full overflow-hidden">
                    <div
                      className={hg.id === 'cinnabar' ? 'h-full bg-rose-500' : 'h-full bg-cyan-400'}
                      style={{ width: `${hg.matchPct}%` }}
                    />
                  </div>
                )}
                <p className="text-[9px] text-slate-400 leading-relaxed">{hg.noteAr}</p>
              </div>
            ))}
          </div>
        )}

        {/* ROCKS & GEMSTONES SUB-TAB */}
        {materialTab === 'rocks' && (
          <div className="flex flex-col gap-1.5 text-[10px]">
            <input
              value={rockFilter}
              onChange={(e) => setRockFilter(e.target.value)}
              placeholder="ابحث: ألماس، زمرد، كوارتز، نيزك، جيري..."
              className="w-full bg-tac-bg border border-tac-border rounded-lg px-2 py-1 text-[10px] text-white outline-none focus:border-violet-400"
            />
            <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-0.5">
              {rocksList.map((rk) => (
                <div
                  key={rk.id}
                  className="bg-tac-bg rounded-xl p-2 border border-tac-border flex flex-col gap-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{rk.nameAr}</div>
                      <div className="text-[9px] text-violet-300 truncate">{rk.gemstoneHostsAr}</div>
                    </div>
                    <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-tac-card text-violet-300 border border-tac-border shrink-0">
                      {rk.matchPct}%
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[8.5px] text-slate-400">
                    <span>ρ: {rk.resistivityRange}</span>
                    <span>εr: {rk.permittivityEr}</span>
                    <span>v: {rk.velocityMPerNs} m/ns</span>
                  </div>
                  <p className="text-[9px] text-slate-400 leading-relaxed">{rk.noteAr}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* MODULE 6: Smart AI Field Scan Co-Pilot */}
      <section className="panel-glass rounded-2xl p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between border-b border-tac-border pb-1.5">
          <h2 className="text-xs font-bold text-emerald-400 flex items-center gap-2">
            <Bot className="w-4 h-4" />
            {t.module6Title}
          </h2>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            SNR {audit.snrEstimateDb}dB • {audit.score}%
          </span>
        </div>

        {/* Sub-tabs */}
        <div className="grid grid-cols-3 gap-1 text-[10px]">
          {[
            { id: 'planner', label: t.plannerTab, icon: Compass },
            { id: 'chat', label: t.chatTab, icon: Sparkles },
            { id: 'physics', label: t.physicsTab, icon: BookOpen }
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setCopilotTab(tab.id as 'planner' | 'chat' | 'physics')}
                className={`py-1.5 px-1 rounded-lg font-bold border flex items-center justify-center gap-1 transition ${
                  copilotTab === tab.id
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                    : 'bg-tac-bg text-slate-400 border-tac-border hover:text-white'
                }`}
              >
                <Icon className="w-3 h-3" /> {tab.label}
              </button>
            );
          })}
        </div>

        {/* PLANNER TAB */}
        {copilotTab === 'planner' && (
          <div className="flex flex-col gap-2 text-[10px]">
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={goal}
                onChange={(e) => setGoal(e.target.value as PlannerGoal)}
                className="bg-tac-bg border border-tac-border rounded-lg px-2 py-1 text-white"
              >
                <option value="chamber">غرفة / سرداب</option>
                <option value="deep_cave">كهف عميق</option>
                <option value="tomb">قبر / مدفن</option>
                <option value="metal_cache">دفين معدني (Z2)</option>
                <option value="water">مياه جوفية</option>
                <option value="mineral_vein">عروق كوارتز/تمعدن</option>
              </select>
              <input
                type="number"
                min={1}
                max={30}
                value={planDepth}
                onChange={(e) => setPlanDepth(Number(e.target.value) || 4)}
                className="bg-tac-bg border border-tac-border rounded-lg px-2 py-1 text-white font-mono"
                title="Target Depth (m)"
              />
            </div>

            <div className="flex flex-wrap gap-2 text-[10px] text-slate-300">
              <label className="flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={useErt} onChange={(e) => setUseErt(e.target.checked)} className="accent-cyan-500" /> ERT
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={useLorenz} onChange={(e) => setUseLorenz(e.target.checked)} className="accent-amber-500" /> Lorenz Z2
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={useGpr} onChange={(e) => setUseGpr(e.target.checked)} className="accent-emerald-500" /> GPR
              </label>
              <button
                onClick={handleBuildPlan}
                className="ms-auto px-2.5 py-0.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold hover:bg-cyan-500/30"
              >
                توليد الخطة
              </button>
            </div>

            <div className="bg-tac-bg rounded-xl p-2 border border-tac-border max-h-40 overflow-y-auto space-y-1.5">
              <div className="flex justify-between font-mono text-emerald-300 font-bold">
                <span>{activePlan.gridSizeX}×{activePlan.gridSizeY} م</span>
                <span>~{activePlan.estimatedMinutes} دقيقة</span>
                <span>a=[{activePlan.ertSpacingsA.slice(0, 4).join(',')}]م</span>
              </div>
              {activePlan.steps.slice(0, 4).map((st, i) => (
                <p key={i} className="text-slate-300 leading-relaxed">
                  <b className="text-cyan-400">{i + 1}.</b> {st}
                </p>
              ))}
              <p className="text-amber-300/90 border-t border-tac-border/60 pt-1">
                ⚠ {activePlan.physicsCaution}
              </p>
            </div>

            <button
              onClick={() => onApplyPlanToGuided(activePlan)}
              className="w-full py-1.5 rounded-xl bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 font-bold hover:bg-emerald-500/30 transition"
            >
              تشغيل هذه الخطة في المسح الموجّه
            </button>
          </div>
        )}

        {/* CHAT TAB */}
        {copilotTab === 'chat' && (
          <div className="flex flex-col gap-2 text-[10px]">
            <div className="bg-tac-bg rounded-xl p-2 border border-tac-border h-40 overflow-y-auto flex flex-col gap-1.5">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-2 rounded-lg whitespace-pre-line leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-cyan-500/15 text-cyan-100 self-end max-w-[92%]'
                      : 'bg-tac-card text-slate-200 self-start max-w-[96%] border border-tac-border'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <span>{m.text}</span>
                    {m.role === 'assistant' && (
                      <button
                        onClick={() => speakGuidance(m.text, lang)}
                        title="Speak"
                        className="text-slate-400 hover:text-cyan-300 shrink-0"
                      >
                        <Volume2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                placeholder="اسأل عن الهدف أو طريقة المسح أو الماء..."
                className="flex-1 bg-tac-bg border border-tac-border rounded-xl px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-emerald-500"
              />
              <button
                onClick={handleSendChat}
                disabled={isThinking}
                className="px-2.5 rounded-xl bg-emerald-500 text-slate-950 font-bold hover:bg-emerald-400 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>

            <label className="flex items-center gap-1.5 text-[9px] text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={llmEnabled}
                onChange={(e) => setLlmEnabled(e.target.checked)}
                className="accent-violet-500"
              />
              ربط اختياري بخادم LLM خارجي (Ollama / OpenAI-Compatible)
            </label>
            {llmEnabled && (
              <div className="grid grid-cols-1 gap-1 bg-tac-bg p-1.5 rounded-lg border border-tac-border">
                <input
                  value={llmEndpoint}
                  onChange={(e) => setLlmEndpoint(e.target.value)}
                  placeholder="Endpoint URL"
                  className="bg-tac-card rounded px-2 py-1 text-[9px] text-white font-mono"
                />
                <div className="grid grid-cols-2 gap-1">
                  <input
                    value={llmModel}
                    onChange={(e) => setLlmModel(e.target.value)}
                    placeholder="Model"
                    className="bg-tac-card rounded px-2 py-1 text-[9px] text-white font-mono"
                  />
                  <input
                    type="password"
                    value={llmKey}
                    onChange={(e) => setLlmKey(e.target.value)}
                    placeholder="API Key (optional)"
                    className="bg-tac-card rounded px-2 py-1 text-[9px] text-white font-mono"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* PHYSICS REFERENCE & MYTH-BUSTER TAB */}
        {copilotTab === 'physics' && (
          <div className="bg-tac-bg rounded-xl p-2.5 border border-tac-border max-h-48 overflow-y-auto space-y-2 text-[10px] text-slate-300 leading-relaxed">
            <div>
              <b className="text-cyan-400 block">1) الفرق بين ERT و GPR و Lorenz Z2:</b>
              ERT يقيس مقاومية الأرض (ممتاز للفراغات العميقة حتى 20م والمياه). GPR يرسم حدود الغرف والأنابيب بدقة عالية. Lorenz Z2 يميّز الحديد عن غير الحديدي حتى ~3–4.5م.
            </div>
            <div>
              <b className="text-amber-400 block">2) لماذا لا نكتب "ذهب 100%"؟</b>
              تتداخل التوصيلية الكهربائية بين الذهب والفضة والنحاس والبرونز حسب الحجم والعمق والشكل؛ لذا نعرض ثابت التلاشي (τ) ونسباً احتمالية صادقة علمياً.
            </div>
            <div>
              <b className="text-red-400 block">3) حقيقة "الزئبق الأحمر":</b>
              لا وجود فيزيائي لما يُسمى الزئبق الأحمر السائل. المركب الطبيعي الحقيقي هو معدن الزنجفر (Cinnabar HgS) ويُستدل فقط على صخوره الحاضنة عبر IP والتحليل المخبري.
            </div>
            <div>
              <b className="text-violet-400 block">4) الأحجار الكريمة:</b>
              الألماس والزمرد والياقوت مواد عازلة كهربائياً لا تلتقطها كواشف المعادن؛ يُستخدم ERT/IP لرصد الصخور الحاضنة وعروق الكوارتز والبغماتيت.
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
