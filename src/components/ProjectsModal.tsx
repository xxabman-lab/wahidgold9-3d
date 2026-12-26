import React from 'react';
import { FolderOpen, Trash2, X } from 'lucide-react';
import { ProjectSummary } from '../storage/projectDb';

interface ProjectsModalProps {
  open: boolean;
  onClose: () => void;
  projects: ProjectSummary[];
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  open,
  onClose,
  projects,
  onLoad,
  onDelete
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3">
      <div className="panel-glass rounded-2xl w-full max-w-lg border border-amber-500/40">
        <div className="p-3.5 border-b border-tac-border flex items-center justify-between bg-tac-panel">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-amber-400" />
            المشاريع المحفوظة محلياً (IndexedDB)
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 max-h-80 overflow-y-auto flex flex-col gap-2">
          {projects.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">
              لا توجد مشاريع محفوظة بعد. اضغط زر "حفظ" في الشريط العلوي لحفظ مسحك الحالي دون إنترنت.
            </p>
          ) : (
            projects.map((p) => (
              <div
                key={p.id}
                className="bg-tac-bg rounded-xl p-2.5 border border-tac-border flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{p.name}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {p.snapshotCount} snapshots • {new Date(p.updatedAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => {
                      onLoad(p.id);
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 text-[10px] font-bold"
                  >
                    فتح
                  </button>
                  <button
                    onClick={() => onDelete(p.id)}
                    className="p-1.5 rounded-lg bg-red-500/15 text-red-300 border border-red-400/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
