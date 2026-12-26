import React from 'react';
import {
  BookOpen,
  Camera,
  Cpu,
  Download,
  FlaskConical,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  MapPin,
  Puzzle,
  Radar,
  Radio,
  RefreshCw,
  Save,
  ScanLine,
  Sparkles,
  Sun
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { SCENARIO_LIST } from '../engine/simulation/syntheticScenarios';
import { HardwareConnectionMode, LanguageCode } from '../types/geophysics';

interface HeaderBarProps {
  t: Translations;
  lang: LanguageCode;
  onLangChange: (lang: LanguageCode) => void;
  scenarioId: string;
  onScenarioChange: (id: string) => void;
  hwMode: HardwareConnectionMode;
  hwName: string;
  onOpenGuidedScan: () => void;
  onOpenHardware: () => void;
  onOpenFeatures: () => void;
  onOpenPlugins: () => void;
  onOpenExport: () => void;
  onOpenBackground: () => void;
  onOpenAr: () => void;
  onOpenProLab: () => void;
  onOpenAdvisor: () => void;
  onOpenSatellite: () => void;
  onOpenRadarSweep: () => void;
  onOpenUpdates: () => void;
  isNetworkOnline: boolean;
  sunlightMode: boolean;
  onToggleSunlight: () => void;
  onSaveProject: () => void;
  onOpenProjects: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  t,
  lang,
  onLangChange,
  scenarioId,
  onScenarioChange,
  hwMode,
  hwName,
  onOpenGuidedScan,
  onOpenHardware,
  onOpenFeatures,
  onOpenPlugins,
  onOpenExport,
  onOpenBackground,
  onOpenAr,
  onOpenProLab,
  onOpenAdvisor,
  onOpenSatellite,
  onOpenRadarSweep,
  onOpenUpdates,
  isNetworkOnline,
  sunlightMode,
  onToggleSunlight,
  onSaveProject,
  onOpenProjects
}) => {
  const isOnline = hwMode !== 'disconnected';

  return (
    <header className="panel-glass border-b border-tac-border sticky top-0 z-30 px-3 py-2 lg:px-4 no-print">
      <div className="max-w-[1960px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
        {/* Official Golden Brand Emblem */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl overflow-hidden border border-amber-400/70 shadow-glow-amber shrink-0 bg-black">
            <img
              src="./icons/icon-192.png?v=6.2"
              alt="wahidgold9 3D"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight bg-gradient-to-l from-amber-300 via-yellow-200 to-amber-400 bg-clip-text text-transparent truncate">
                {t.appName}
              </h1>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35 shrink-0">
                {t.versionBadge}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden xl:block truncate">
              {t.appSubtitle}
            </p>
          </div>
        </div>

        {/* Center/Right Controls */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <select
            aria-label="Scenario selector"
            value={scenarioId}
            onChange={(e) => onScenarioChange(e.target.value)}
            className="bg-tac-card border border-tac-border text-xs text-slate-100 rounded-xl px-2.5 py-2 focus:outline-none focus:border-cyan-500 max-w-[230px] sm:max-w-[270px] cursor-pointer"
          >
            {SCENARIO_LIST.map((s) => (
              <option key={s.id} value={s.id}>
                {lang === 'ar' ? s.nameAr : s.nameEn}
              </option>
            ))}
          </select>

          <button
            onClick={onOpenGuidedScan}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-l from-emerald-500 to-amber-400 text-slate-950 shadow-glow-emerald hover:brightness-110 transition active:scale-95"
          >
            <ScanLine className="w-4 h-4" />
            <span>فحص / SCAN</span>
          </button>

          <button
            onClick={onOpenRadarSweep}
            title="رادار التوجيه والرنات وتثليث الأسياخ"
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 hover:bg-emerald-500/30 transition"
          >
            <Radio className="w-3.5 h-3.5 text-emerald-300" />
            <span className="hidden md:inline">رادار التوجيه</span>
          </button>

          <button
            onClick={onOpenSatellite}
            title="تحديد الموقع بالقمر الاصطناعي وحفظه وإرساله إلى واتساب"
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-[#25D366]/20 text-[#6ee7b7] border border-[#25D366]/55 hover:bg-[#25D366]/30 transition"
          >
            <MapPin className="w-3.5 h-3.5 text-[#25D366]" />
            <span className="hidden sm:inline">موقعي / واتساب</span>
          </button>

          <a
            href="./docs/wahidgold9_3D_Manual_AR.pdf"
            target="_blank"
            rel="noopener noreferrer"
            title="دليل الاستخدام المصوّر (PDF)"
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-200 border border-amber-400/50 hover:bg-amber-500/25 transition"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-300" />
            <span className="hidden sm:inline">دليل PDF</span>
          </a>

          <button
            onClick={onOpenHardware}
            title={hwName || t.hardwareConnect}
            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-bold border transition active:scale-95 ${
              isOnline
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50 shadow-glow-emerald'
                : 'bg-tac-card text-slate-200 border-tac-border hover:border-cyan-500/50'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
              }`}
            />
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden md:inline">
              {isOnline ? hwMode.toUpperCase() : t.hardwareConnect}
            </span>
          </button>

          <button
            onClick={onOpenBackground}
            title={t.wallpaperBtn}
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-200 border border-amber-400/40 hover:bg-amber-500/25 transition"
          >
            <ImageIcon className="w-3.5 h-3.5 text-amber-300" />
            <span className="hidden lg:inline">{t.wallpaperBtn}</span>
          </button>

          <button
            onClick={onSaveProject}
            title={t.saveProject}
            className="p-2 rounded-xl bg-tac-card text-slate-200 border border-tac-border hover:border-cyan-500/50 transition"
          >
            <Save className="w-4 h-4 text-cyan-400" />
          </button>

          <button
            onClick={onOpenProjects}
            title={t.loadProject}
            className="p-2 rounded-xl bg-tac-card text-slate-200 border border-tac-border hover:border-cyan-500/50 transition"
          >
            <FolderOpen className="w-4 h-4 text-amber-400" />
          </button>

          <button
            onClick={onOpenProLab}
            title="Pro Lab V2.0 (DSP / FDTD / Dual-Freq / Joint)"
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 hover:bg-cyan-500/30 transition"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Pro Lab</span>
          </button>

          <button
            onClick={onOpenAdvisor}
            title="دليل التوافق واختيار الرادار (20 جهازاً + 10 Minelab)"
            className="flex items-center gap-1 px-2 py-2 rounded-xl text-xs font-bold bg-rose-500/15 text-rose-200 border border-rose-400/45 hover:bg-rose-500/25 transition"
          >
            <Radar className="w-3.5 h-3.5 text-rose-300" />
            <span className="hidden lg:inline">الأجهزة</span>
          </button>

          <button
            onClick={onOpenUpdates}
            title="مركز التحديثات أونلاين / أوفلاين (Mise à Jour) وإضافة أي جهاز جديد"
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-emerald-500/15 text-emerald-200 border border-emerald-400/50 hover:bg-emerald-500/25 transition"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isNetworkOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
            <RefreshCw className="w-3.5 h-3.5 text-emerald-300" />
            <span className="hidden md:inline">التحديثات</span>
          </button>

          <button
            onClick={onOpenAr}
            title="AR Camera Ground Overlay"
            className="flex items-center gap-1 px-2 py-2 rounded-xl text-xs font-bold bg-emerald-500/15 text-emerald-200 border border-emerald-400/45 hover:bg-emerald-500/25 transition"
          >
            <Camera className="w-3.5 h-3.5 text-emerald-300" />
            <span className="hidden xl:inline">AR</span>
          </button>

          <button
            onClick={onToggleSunlight}
            title="وضع التباين العالي تحت الشمس"
            className={`p-2 rounded-xl border transition ${
              sunlightMode
                ? 'bg-amber-400 text-slate-950 border-slate-900'
                : 'bg-tac-card text-amber-300 border-tac-border hover:border-amber-400'
            }`}
          >
            <Sun className="w-4 h-4" />
          </button>

          <button
            onClick={onOpenFeatures}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40 hover:bg-amber-500/25 transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t.features50}</span>
          </button>

          <button
            onClick={onOpenPlugins}
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-bold bg-violet-500/15 text-violet-300 border border-violet-500/40 hover:bg-violet-500/25 transition"
          >
            <Puzzle className="w-3.5 h-3.5" />
            <span>{t.plugins3d4d}</span>
          </button>

          <button
            onClick={onOpenExport}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/25 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{t.exportReport}</span>
          </button>

          {/* Language Switcher */}
          <div className="flex items-center gap-1 bg-tac-bg border border-tac-border rounded-xl px-1.5 py-1">
            <Globe className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
            {(['ar', 'en', 'fr'] as LanguageCode[]).map((code) => (
              <button
                key={code}
                onClick={() => onLangChange(code)}
                className={`px-1.5 py-0.5 rounded-lg text-[10px] font-bold uppercase transition ${
                  lang === code
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
};
