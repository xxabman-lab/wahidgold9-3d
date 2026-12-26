import React, { useState } from 'react';
import { Puzzle, Server, Upload, X } from 'lucide-react';
import { PluginManifest } from '../types/geophysics';
import { validatePluginManifest } from '../plugins/pluginRegistry';

interface PluginManagerModalProps {
  open: boolean;
  onClose: () => void;
  plugins: PluginManifest[];
  onPluginsChange: (next: PluginManifest[]) => void;
}

export const PluginManagerModal: React.FC<PluginManagerModalProps> = ({
  open,
  onClose,
  plugins,
  onPluginsChange
}) => {
  const [serverStatus, setServerStatus] = useState<'idle' | 'checking' | 'online' | 'offline'>('idle');
  const [importErr, setImportErr] = useState<string | null>(null);

  if (!open) return null;

  const probePythonServer = async () => {
    setServerStatus('checking');
    try {
      const res = await fetch('http://localhost:8091/health');
      setServerStatus(res.ok ? 'online' : 'offline');
    } catch {
      setServerStatus('offline');
    }
  };

  const handleImportJson = async (file: File) => {
    setImportErr(null);
    try {
      const manifest = validatePluginManifest(JSON.parse(await file.text()));
      onPluginsChange([...plugins.filter((p) => p.id !== manifest.id), manifest]);
    } catch (e) {
      setImportErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3">
      <div className="panel-glass rounded-2xl w-full max-w-2xl max-h-[88vh] overflow-y-auto border border-violet-500/40">
        <div className="p-3.5 border-b border-tac-border flex items-center justify-between bg-tac-panel">
          <div className="flex items-center gap-2">
            <Puzzle className="w-5 h-5 text-violet-400" />
            <div>
              <h2 className="text-sm font-extrabold text-white">مركز الإضافات المستقبلية (3D / 4D Plugin Engine)</h2>
              <p className="text-[10px] text-slate-400">
                أضف أي كود أو فلتر أو لوحة ألوان أو قاعدة ذكاء اصطناعي جديدة دون تعديل النواة.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 flex flex-col gap-3">
          {/* Python Companion Probe */}
          <div className="bg-tac-bg rounded-xl p-3 border border-tac-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-cyan-400" />
              <div>
                <div className="font-bold text-white">خادم المعالجة المرافق (Python DSP API)</div>
                <div className="text-[10px] text-slate-400 font-mono">http://localhost:8091/health</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  serverStatus === 'online'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                    : serverStatus === 'offline'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-400/40'
                    : 'bg-tac-card text-slate-400 border-tac-border'
                }`}
              >
                {serverStatus === 'online'
                  ? 'متصل'
                  : serverStatus === 'offline'
                  ? 'يعمل المتصفح محلياً'
                  : 'غير مفحوص'}
              </span>
              <button
                onClick={probePythonServer}
                className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 text-[10px] font-bold"
              >
                فحص الخادم
              </button>
            </div>
          </div>

          {/* Import Plugin */}
          <label className="border-2 border-dashed border-violet-500/40 rounded-xl p-3 text-center cursor-pointer bg-tac-bg/60 hover:border-violet-400 transition">
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportJson(f);
                e.target.value = '';
              }}
            />
            <Upload className="w-5 h-5 mx-auto text-violet-400 mb-1" />
            <span className="text-xs font-bold text-slate-200">استيراد وحدة جديدة (.wg9plugin.json)</span>
          </label>
          {importErr && <div className="text-xs text-red-300">{importErr}</div>}

          {/* Installed Plugins */}
          <div className="flex flex-col gap-2">
            {plugins.map((p) => (
              <div
                key={p.id}
                className="bg-tac-bg rounded-xl p-2.5 border border-tac-border flex items-start justify-between gap-2"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white">{p.name}</span>
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-tac-card text-violet-300 border border-tac-border">
                      v{p.version} • {p.kind}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">{p.description}</p>
                </div>
                <input
                  type="checkbox"
                  checked={p.enabled}
                  onChange={() =>
                    onPluginsChange(
                      plugins.map((x) => (x.id === p.id ? { ...x, enabled: !x.enabled } : x))
                    )
                  }
                  className="w-4 h-4 accent-violet-500 mt-1 cursor-pointer"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
