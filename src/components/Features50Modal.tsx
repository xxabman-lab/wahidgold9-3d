import React, { useMemo, useState } from 'react';
import { Search, Sparkles, X } from 'lucide-react';
import { FEATURES_102, Feature102Item } from '../data/features102';

interface Features50ModalProps {
  open: boolean;
  onClose: () => void;
  onTriggerAction: (key: NonNullable<Feature102Item['actionKey']>) => void;
}

const CATEGORIES: Array<'ALL' | Feature102Item['category']> = [
  'ALL',
  '3D/4D',
  'DSP',
  'Geophysics',
  'AI',
  'Hardware',
  'AR & Reports',
  'World Devices',
  'Field UX'
];

export const Features50Modal: React.FC<Features50ModalProps> = ({
  open,
  onClose,
  onTriggerAction
}) => {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<'ALL' | Feature102Item['category']>('ALL');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FEATURES_102.filter((f) => {
      if (cat !== 'ALL' && f.category !== cat) return false;
      if (!q) return true;
      return f.titleAr.toLowerCase().includes(q) || f.descAr.toLowerCase().includes(q);
    });
  }, [query, cat]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3">
      <div className="panel-glass rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col border border-amber-500/40 shadow-glow-amber">
        <div className="p-3.5 border-b border-tac-border flex items-center justify-between bg-tac-panel">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                كتالوج الـ 102 ميزة مبتكرة داخل wahidgold9 3D V2.0
              </h2>
              <p className="text-[11px] text-slate-400">
                جميع الميزات الـ 52 الأساسية + 50 ميزة V2.0 جديدة (بما فيها الـ 20 جهازاً عالمياً) مسجلة وفعّالة دون إنترنت.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-tac-border flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث في 102 ميزة..."
              className="w-full bg-tac-bg border border-tac-border rounded-xl ps-8 pe-3 py-1.5 text-xs text-white focus:border-amber-400 outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                onClick={() => setCat(c)}
                className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                  cat === c
                    ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                    : 'bg-tac-bg text-slate-400 border-tac-border hover:text-white'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="p-3 overflow-y-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
          {filtered.map((f) => (
            <div
              key={f.id}
              className="bg-tac-bg rounded-xl p-2.5 border border-tac-border flex flex-col gap-1"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="w-6 h-5 rounded-md bg-cyan-500/15 text-cyan-300 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                    {f.id}
                  </span>
                  <h3 className="text-[11px] font-bold text-white leading-snug">{f.titleAr}</h3>
                </div>
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-tac-card text-amber-300 border border-tac-border shrink-0">
                  {f.category}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 leading-relaxed">{f.descAr}</p>
              {f.actionKey && (
                <button
                  onClick={() => {
                    onTriggerAction(f.actionKey!);
                    onClose();
                  }}
                  className="self-start mt-1 px-2 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold hover:bg-cyan-500/25"
                >
                  فتح الآن ←
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
