import { DSPSettings, SurveyProject, Target3D } from '../types/geophysics';
import { analyzeIsoVolumes } from '../engine/isoVolumeAnalyzer';

/**
 * wahidgold9 3D V2.0 — 20) Automated Engineering Field Report Generator
 * Exports self-contained printable HTML/PDF reports and Microsoft Word-compatible (.doc) reports.
 */

export interface FieldReportOptions {
  project: SurveyProject;
  targets: Target3D[];
  dsp: DSPSettings;
  snapshotPngDataUrl?: string | null;
  sha256Seal?: string | null;
}

export function generateHtmlFieldReport(opts: FieldReportOptions): string {
  const { project, targets, dsp, snapshotPngDataUrl, sha256Seal } = opts;
  const grid = project.snapshots[0]?.grid;
  const isoItems = grid ? analyzeIsoVolumes(grid, targets) : [];

  const rowsHtml = isoItems
    .map(
      (item, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${item.label}</strong></td>
        <td>${item.category}</td>
        <td>${item.topDepthM} – ${item.bottomDepthM} m</td>
        <td>${item.lengthM} × ${item.widthM} × ${item.heightM} m</td>
        <td>${item.volumeM3} m³</td>
        <td>${item.confidencePct}%</td>
        <td>${item.priority}/100</td>
        <td>${item.fusionConfirmed ? '✓ Dual Confirmed' : 'Single Layer'}</td>
      </tr>`
    )
    .join('');

  const imgBlock = snapshotPngDataUrl
    ? `<div style="margin:16px 0;text-align:center;"><img src="${snapshotPngDataUrl}" alt="3D Snapshot" style="max-width:100%;border-radius:10px;border:1px solid #cbd5e1;"/></div>`
    : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"/>
<title>wahidgold9 3D — Field Engineering Report</title>
<style>
  body { font-family: "Segoe UI", Tahoma, Arial, sans-serif; color:#0f172a; background:#ffffff; margin:24px; line-height:1.6; }
  h1, h2 { color:#0c4a6e; margin-bottom:6px; }
  .meta { background:#f1f5f9; border:1px solid #cbd5e1; border-radius:10px; padding:12px 16px; margin-bottom:18px; font-size:13px; }
  table { width:100%; border-collapse:collapse; margin-top:12px; font-size:12px; }
  th, td { border:1px solid #cbd5e1; padding:7px 9px; text-align:right; }
  th { background:#0f172a; color:#fef08a; }
  tr:nth-child(even) { background:#f8fafc; }
  .seal { font-family:monospace; font-size:11px; color:#334155; word-break:break-all; }
  .note { margin-top:18px; padding:10px 14px; background:#fffbeb; border:1px solid #f59e0b; border-radius:8px; font-size:12px; }
</style>
</head>
<body>
  <h1>wahidgold9 3D — التقرير الهندسي الجيوفيزيائي الميداني</h1>
  <div class="meta">
    <div><strong>المشروع:</strong> ${project.name}</div>
    <div><strong>التاريخ:</strong> ${new Date().toLocaleString()}</div>
    <div><strong>أبعاد المسح:</strong> ${grid ? `${grid.sizeX} × ${grid.sizeY} × ${grid.sizeZ} م` : 'N/A'} | <strong>إحداثيات GPS:</strong> ${grid ? `${grid.originGps.lat.toFixed(6)}, ${grid.originGps.lon.toFixed(6)}` : 'N/A'}</div>
    <div><strong>سجل الفلاتر:</strong> Soil=${dsp.soilType} (v=${dsp.soilVelocity} m/ns) | Dewow=${dsp.enableDewow} | Hampel=${dsp.enableDespike} | Destripe=${dsp.enableDestripe} | Kirchhoff=${dsp.enableMigration} | Interp=${dsp.interpolationMethod} | SEC=${dsp.secGain}x | ERT Iter=${dsp.ertIterations}</div>
    ${sha256Seal ? `<div class="seal"><strong>SHA-256 Integrity Seal:</strong> ${sha256Seal}</div>` : ''}
  </div>
  ${imgBlock}
  <h2>جدول الأهداف المعزولة (3D Iso-Volume Analysis)</h2>
  <table>
    <thead>
      <tr>
        <th>#</th><th>الهدف</th><th>الفئة</th><th>السقف–القاع</th><th>الأبعاد</th><th>الحجم</th><th>الثقة</th><th>الأولوية</th><th>التأكيد</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="9">لا توجد أهداف مسجلة.</td></tr>'}
    </tbody>
  </table>
  <div class="note">
    <strong>إخلاء مسؤولية علمي:</strong> يعتمد هذا التقرير على قياسات جيوفيزيائية فعلية ومعادلات استيفاء وعكس رياضي. احتمالات المعادن والصخور والمركبات تقديرية (وليست حكماً قطعياً) بسبب تداخل التوصيلية الكهربائية مع الحجم والعمق وتكوين التربة.
  </div>
</body>
</html>`;
}

export function generateDocxWordReport(opts: FieldReportOptions): string {
  // Microsoft Word opens Wordprocessing-compatible HTML saved with .doc MIME cleanly offline
  return generateHtmlFieldReport(opts).replace(
    '<html lang="ar" dir="rtl">',
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="ar" dir="rtl">'
  );
}
