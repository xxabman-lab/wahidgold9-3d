import { Target3D, TargetCategory, VoxelGrid3D } from '../types/geophysics';

/**
 * wahidgold9 3D V2.0 — 14) 3D Iso-Volume & Bounding Box Analyzer.
 * Reports solid dimensions (L×W×H), volume (m³), surface area (m²),
 * Top Depth (ceiling), and Bottom Depth (floor) for every isolated target.
 */

export interface IsoVolumeReportItem {
  id: string;
  label: string;
  category: TargetCategory;
  lengthM: number;
  widthM: number;
  heightM: number;
  volumeM3: number;
  surfaceAreaM2: number;
  topDepthM: number;
  bottomDepthM: number;
  centerDepthM: number;
  confidencePct: number;
  priority: number;
  fusionConfirmed: boolean;
}

export function analyzeIsoVolumes(
  grid: VoxelGrid3D,
  targets: Target3D[]
): IsoVolumeReportItem[] {
  return targets.map((t) => ({
    id: t.id,
    label: t.label,
    category: t.category,
    lengthM: t.dimensions.length,
    widthM: t.dimensions.width,
    heightM: t.dimensions.height,
    volumeM3: t.volumeM3,
    surfaceAreaM2: t.surfaceAreaM2,
    topDepthM: Number(Math.max(0, t.bbox.minZ).toFixed(2)),
    bottomDepthM: Number(Math.min(grid.sizeZ, t.bbox.maxZ).toFixed(2)),
    centerDepthM: t.depthM,
    confidencePct: t.confidence,
    priority: t.excavationPriority,
    fusionConfirmed: t.fusionConfirmed
  }));
}
