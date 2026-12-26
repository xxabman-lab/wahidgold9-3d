import React from 'react';
import { Image as ImageIcon, RotateCcw, Upload, X } from 'lucide-react';
import { BackgroundSettings } from '../types/geophysics';

interface BackgroundModalProps {
  open: boolean;
  onClose: () => void;
  settings: BackgroundSettings;
  onChange: (next: BackgroundSettings) => void;
}

const PRESETS: Array<{ id: BackgroundSettings['preset']; label: string; desc: string; preview: string }> = [
  {
    id: 'tactical',
    label: 'التكتيكي القياسي',
    desc: 'أزرق ليلي علمي مع شبكة رادار خفيفة',
    preview: 'linear-gradient(135deg, #060b14 0%, #0d1d36 100%)'
  },
  {
    id: 'gold_logo',
    label: 'شعار wahidgold9 الذهبي',
    desc: 'خلفية ملكية مستوحاة من الشعار الرسمي',
    preview: 'url(./icons/wahidgold9-logo.jpg?v=6.1) center/cover no-repeat'
  },
  {
    id: 'obsidian',
    label: 'أوبسيديان داكن',
    desc: 'تباين أقصى للمسح تحت أشعة الشمس القوية',
    preview: 'radial-gradient(circle at top, #1f1a10 0%, #050507 100%)'
  },
  {
    id: 'blueprint',
    label: 'مخطط هندسي أزرق',
    desc: 'طابع هندسي جيوفيزيائي عالي الدقة',
    preview: 'linear-gradient(135deg, #04192d 0%, #0a3656 100%)'
  }
];

export const BackgroundModal: React.FC<BackgroundModalProps> = ({
  open,
  onClose,
  settings,
  onChange
}) => {
  if (!open) return null;

  const handleUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({
          ...settings,
          preset: 'custom',
          customImageDataUrl: reader.result
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const resetDefault = () => {
    onChange({
      preset: 'tactical',
      customImageDataUrl: null,
      opacity: 0.72,
      blurPx: 2,
      applyTo3D: false
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3">
      <div className="panel-glass rounded-2xl w-full max-w-lg border border-amber-500/40 shadow-glow-amber overflow-hidden">
        <div className="p-3.5 border-b border-tac-border flex items-center justify-between bg-tac-panel">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-sm font-extrabold text-white">تغيير خلفية البرنامج (wahidgold9 3D)</h2>
              <p className="text-[10px] text-slate-400">اختر أي صورة من جهازك أو من الخلفيات الجاهزة — تُحفظ تلقائياً دون إنترنت.</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border hover:border-amber-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3.5 text-xs">
          {/* Custom Image Upload */}
          <label className="border-2 border-dashed border-amber-500/45 hover:border-amber-400 rounded-xl p-3 text-center cursor-pointer bg-tac-bg/70 transition">
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUpload(f);
                e.target.value = '';
              }}
            />
            <Upload className="w-5 h-5 mx-auto text-amber-400 mb-1" />
            <span className="font-bold text-amber-200 block">ارفع أي صورة من الحاسوب أو الهاتف</span>
            <span className="text-[10px] text-slate-400">JPG, PNG, WEBP — تُحفظ داخل IndexedDB</span>
          </label>

          {/* Presets */}
          <div className="grid grid-cols-2 gap-2">
            {PRESETS.map((p) => {
              const active = settings.preset === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => onChange({ ...settings, preset: p.id })}
                  className={`rounded-xl overflow-hidden border text-start transition ${
                    active ? 'border-amber-400 ring-1 ring-amber-400/60' : 'border-tac-border hover:border-amber-500/40'
                  }`}
                >
                  <div className="h-14 w-full" style={{ background: p.preview }} />
                  <div className="p-2 bg-tac-bg">
                    <div className="font-bold text-white text-[11px]">{p.label}</div>
                    <div className="text-[9px] text-slate-400 truncate">{p.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Sliders */}
          <div className="bg-tac-bg rounded-xl p-3 border border-tac-border flex flex-col gap-2.5 text-[11px]">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">درجة التعتيم للوضوح العلمي</span>
                <span className="font-mono font-bold text-amber-300">{Math.round(settings.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.95}
                step={0.05}
                value={settings.opacity}
                onChange={(e) => onChange({ ...settings, opacity: parseFloat(e.target.value) })}
                className="w-full amber-slider"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">تمويه الخلفية (Blur)</span>
                <span className="font-mono font-bold text-cyan-300">{settings.blurPx}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                step={1}
                value={settings.blurPx}
                onChange={(e) => onChange({ ...settings, blurPx: parseInt(e.target.value, 10) })}
                className="w-full"
              />
            </div>

            <label className="flex items-center justify-between pt-1 border-t border-tac-border/70 cursor-pointer">
              <span className="text-slate-200 font-semibold">إظهار الخلفية أيضاً خلف المجسم ثلاثي الأبعاد (3D)</span>
              <input
                type="checkbox"
                checked={settings.applyTo3D}
                onChange={(e) => onChange({ ...settings, applyTo3D: e.target.checked })}
                className="w-4 h-4 accent-amber-500"
              />
            </label>
          </div>

          <div className="flex justify-between items-center">
            <button
              onClick={resetDefault}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-tac-card border border-tac-border text-slate-300 hover:text-white text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" /> إعادة الضبط
            </button>
            <button
              onClick={onClose}
              className="px-5 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-extrabold hover:bg-amber-400"
            >
              تم
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
