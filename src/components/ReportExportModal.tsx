import React from 'react';
import { Box, Download, FileJson, FileSpreadsheet, FileText, Globe, Layers, Printer, ShieldCheck, X } from 'lucide-react';
import { SurveyProject, Target3D } from '../types/geophysics';
import { serializeProjectToJSON } from '../engine/parsers/universalImporter';
import { exportToOBJ, exportToSTL, IsosurfaceMesh } from '../engine/geometry/marchingCubes';
import { exportToDXF, exportToGeoJSON, exportToKML, exportToSurferGRD } from '../exporters/gisCadExporter';
import { generateDocxWordReport, generateHtmlFieldReport } from '../exporters/reportExporter';

interface ReportExportModalProps {
  open: boolean;
  onClose: () => void;
  project: SurveyProject;
  targets: Target3D[];
  getMeshes: () => Array<{ name: string; mesh: IsosurfaceMesh }>;
  capturePNG?: () => string | null;
  sha256Seal?: string | null;
  sliceZ?: number;
  onToast: (msg: string) => void;
}

function downloadBlob(content: string, filename: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ReportExportModal: React.FC<ReportExportModalProps> = ({
  open,
  onClose,
  project,
  targets,
  getMeshes,
  capturePNG,
  sha256Seal,
  sliceZ = 2.0,
  onToast
}) => {
  if (!open) return null;

  const grid = project.snapshots[0]?.grid;

  const exportCSV = () => {
    const header = 'ID,Label,Category,Depth_m,Length_m,Width_m,Height_m,Volume_m3,Resistivity_OhmM,Priority,Confidence_Pct,FusionConfirmed\n';
    const rows = targets
      .map((t) =>
        `${t.id},"${t.label}",${t.category},${t.depthM},${t.dimensions.length},${t.dimensions.width},${t.dimensions.height},${t.volumeM3},${t.avgResistivityOhmM},${t.excavationPriority},${t.confidence},${t.fusionConfirmed}`
      )
      .join('\n');
    downloadBlob(header + rows, `wahidgold9_targets_${Date.now()}.csv`, 'text/csv;charset=utf-8');
    onToast('تم تصدير جدول الأهداف بصيغة CSV.');
  };

  const exportHtmlReport = () => {
    const html = generateHtmlFieldReport({
      project,
      targets,
      dsp: project.dsp,
      snapshotPngDataUrl: capturePNG?.() ?? null,
      sha256Seal
    });
    downloadBlob(html, `wahidgold9_report_${Date.now()}.html`, 'text/html;charset=utf-8');
    onToast('تم تصدير التقرير الهندسي الكامل (HTML/PDF Ready).');
  };

  const exportWordReport = () => {
    const doc = generateDocxWordReport({
      project,
      targets,
      dsp: project.dsp,
      snapshotPngDataUrl: capturePNG?.() ?? null,
      sha256Seal
    });
    downloadBlob(doc, `wahidgold9_report_${Date.now()}.doc`, 'application/msword;charset=utf-8');
    onToast('تم تصدير التقرير بصيغة Word (.doc).');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3">
      <div className="panel-glass rounded-2xl w-full max-w-2xl border border-cyan-500/40 overflow-hidden">
        <div className="p-3.5 border-b border-tac-border flex items-center justify-between bg-tac-panel">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Download className="w-4 h-4 text-cyan-400" />
            تصدير التقارير والمجسمات وملفات CAD / GIS (V2.0)
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-tac-card text-slate-300 border border-tac-border">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3">
          {sha256Seal && (
            <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-xl p-2 flex items-center gap-2 text-[10px] font-mono text-emerald-200 break-all">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>SHA-256: {sha256Seal}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            <button onClick={exportHtmlReport} className="p-2.5 rounded-xl bg-tac-bg border border-cyan-500/40 hover:border-cyan-300 text-start flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
              <div><b className="text-white block">تقرير HTML / PDF</b><span className="text-[9px] text-slate-400">صور + جداول + ختم</span></div>
            </button>
            <button onClick={exportWordReport} className="p-2.5 rounded-xl bg-tac-bg border border-sky-500/40 hover:border-sky-300 text-start flex items-center gap-2">
              <FileText className="w-4 h-4 text-sky-400 shrink-0" />
              <div><b className="text-white block">تقرير Word (.doc)</b><span className="text-[9px] text-slate-400">قابل للتحرير الكامل</span></div>
            </button>
            <button onClick={() => {
              downloadBlob(serializeProjectToJSON(project), `${project.name.replace(/\s+/g, '_')}.wg9`, 'application/json');
              onToast('تم تصدير مشروع (.wg9).');
            }} className="p-2.5 rounded-xl bg-tac-bg border border-cyan-500/30 hover:border-cyan-400 text-start flex items-center gap-2">
              <FileJson className="w-4 h-4 text-cyan-300 shrink-0" />
              <div><b className="text-white block">مشروع (.wg9)</b><span className="text-[9px] text-slate-400">كل الطبقات و 4D</span></div>
            </button>
            <button onClick={() => {
              if (!grid) return;
              downloadBlob(exportToDXF(targets, grid), `wahidgold9_cad_${Date.now()}.dxf`, 'application/dxf');
              onToast('تم تصدير ملف AutoCAD DXF.');
            }} className="p-2.5 rounded-xl bg-tac-bg border border-amber-500/35 hover:border-amber-400 text-start flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400 shrink-0" />
              <div><b className="text-white block">AutoCAD (.dxf)</b><span className="text-[9px] text-slate-400">مكعبات + تسميات 3D</span></div>
            </button>
            <button onClick={() => {
              if (!grid) return;
              downloadBlob(exportToKML(targets, grid, project.name), `wahidgold9_${Date.now()}.kml`, 'application/vnd.google-earth.kml+xml');
              onToast('تم تصدير ملف Google Earth KML.');
            }} className="p-2.5 rounded-xl bg-tac-bg border border-emerald-500/35 hover:border-emerald-400 text-start flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
              <div><b className="text-white block">Google Earth (.kml)</b><span className="text-[9px] text-slate-400">دبابيس جغرافية</span></div>
            </button>
            <button onClick={() => {
              if (!grid) return;
              downloadBlob(exportToGeoJSON(targets, grid), `wahidgold9_${Date.now()}.geojson`, 'application/geo+json');
              onToast('تم تصدير GeoJSON.');
            }} className="p-2.5 rounded-xl bg-tac-bg border border-teal-500/35 hover:border-teal-400 text-start flex items-center gap-2">
              <Globe className="w-4 h-4 text-teal-400 shrink-0" />
              <div><b className="text-white block">GIS (.geojson)</b><span className="text-[9px] text-slate-400">متوافق مع QGIS</span></div>
            </button>
            <button onClick={() => {
              if (!grid) return;
              downloadBlob(exportToSurferGRD(grid, sliceZ), `wahidgold9_slice_${Date.now()}.grd`, 'text/plain');
              onToast('تم تصدير Surfer DSAA (.grd).');
            }} className="p-2.5 rounded-xl bg-tac-bg border border-violet-500/35 hover:border-violet-400 text-start flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-400 shrink-0" />
              <div><b className="text-white block">Surfer (.grd)</b><span className="text-[9px] text-slate-400">DSAA ASCII Grid</span></div>
            </button>
            <button onClick={exportCSV} className="p-2.5 rounded-xl bg-tac-bg border border-emerald-500/30 hover:border-emerald-400 text-start flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-300 shrink-0" />
              <div><b className="text-white block">جدول Excel (.csv)</b><span className="text-[9px] text-slate-400">الأبعاد والأعماق</span></div>
            </button>
            <button onClick={() => {
              const meshes = getMeshes().map((x) => x.mesh);
              if (meshes.length === 0) return onToast('لا توجد مجسمات 3D للتصدير.');
              downloadBlob(exportToSTL(meshes, 'wahidgold9_3d'), `wahidgold9_${Date.now()}.stl`, 'model/stl');
              onToast('تم تصدير مجسم STL.');
            }} className="p-2.5 rounded-xl bg-tac-bg border border-amber-500/30 hover:border-amber-400 text-start flex items-center gap-2">
              <Box className="w-4 h-4 text-amber-300 shrink-0" />
              <div><b className="text-white block">مجسم 3D (.stl)</b><span className="text-[9px] text-slate-400">طباعة 3D و CAD</span></div>
            </button>
            <button onClick={() => {
              const named = getMeshes();
              if (named.length === 0) return onToast('لا توجد مجسمات 3D للتصدير.');
              downloadBlob(exportToOBJ(named), `wahidgold9_${Date.now()}.obj`, 'text/plain');
              onToast('تم تصدير مجسم OBJ.');
            }} className="p-2.5 rounded-xl bg-tac-bg border border-violet-500/30 hover:border-violet-400 text-start flex items-center gap-2">
              <Box className="w-4 h-4 text-violet-300 shrink-0" />
              <div><b className="text-white block">مجسم 3D (.obj)</b><span className="text-[9px] text-slate-400">متوافق مع Blender</span></div>
            </button>
            <button onClick={() => { onClose(); setTimeout(() => window.print(), 200); }} className="p-2.5 rounded-xl bg-tac-bg border border-slate-500/40 hover:border-white text-start flex items-center gap-2">
              <Printer className="w-4 h-4 text-slate-200 shrink-0" />
              <div><b className="text-white block">طباعة فورية / حفظ PDF</b><span className="text-[9px] text-slate-400">إخراج الصفحة الحالية</span></div>
            </button>
            <a
              href="./docs/wahidgold9_3D_Manual_AR.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/60 hover:bg-amber-500/25 text-start flex items-center gap-2"
            >
              <FileText className="w-4 h-4 text-amber-300 shrink-0" />
              <div><b className="text-amber-200 block">دليل التطبيق المصوّر (PDF)</b><span className="text-[9px] text-amber-100/80">الفتح والسكان بالخطوات وكل الميزات</span></div>
            </a>
            <a
              href="./docs/wahidgold9_3D_Radars_Guide_AR.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/60 hover:bg-emerald-500/25 text-start flex items-center gap-2"
            >
              <FileText className="w-4 h-4 text-emerald-300 shrink-0" />
              <div><b className="text-emerald-200 block">دليل الرادارات والتوجيه (PDF)</b><span className="text-[9px] text-emerald-100/80">رادار التوجيه والأسياخ والـ 4 رادارات</span></div>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
