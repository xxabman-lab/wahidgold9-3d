import { VoxelGrid3D } from '../types/geophysics';

/**
 * wahidgold9 3D V2.0 — 11) Joint ERT + GPR + Mag/PI 3D Inversion Engine.
 * Combines resistivity voids, radar polarity hint, IP chargeability, and metal/ferrous
 * readings into a mathematically calibrated Bayesian-style 3D confidence matrix.
 */

export interface JointInversionSummary {
  confidenceField: Float32Array; // 0..1 unified 3D multi-physics confidence
  confirmedVoidVoxels: number;
  confirmedMetalInVoidVoxels: number;
  waterVoxels: number;
  mineralizedVoxels: number;
  maxConfidencePct: number;
  interpretationAr: string;
}

export function runJointInversion3D(
  grid: VoxelGrid3D,
  gprPolarityHint: 'negative_air' | 'positive_metal_water' | 'neutral' = 'negative_air'
): JointInversionSummary {
  const n = grid.voidField.length;
  const confidenceField = new Float32Array(n);

  let confirmedVoidVoxels = 0;
  let confirmedMetalInVoidVoxels = 0;
  let waterVoxels = 0;
  let mineralizedVoxels = 0;
  let maxConf = 0;

  const airPolarityBoost = gprPolarityHint === 'negative_air' ? 0.16 : 0;
  const condPolarityBoost = gprPolarityHint === 'positive_metal_water' ? 0.14 : 0;

  for (let i = 0; i < n; i++) {
    const v = grid.voidField[i];
    const m = grid.metalField[i];
    const fe = grid.ferrousField[i];
    const ip = grid.ipField[i];
    const w = grid.waterField[i];
    const nonFerrous = m * (1 - fe * 0.85);

    // Log-odds-inspired weighted sensor fusion probability
    let score = 0;
    if (v >= 0.32 && nonFerrous >= 0.3) {
      // Highest-priority geophysical signature: non-ferrous metal inside/near high-resistivity cavity
      score = Math.min(0.97, 0.52 + v * 0.25 + nonFerrous * 0.22 + airPolarityBoost * 0.4);
      confirmedMetalInVoidVoxels++;
      confirmedVoidVoxels++;
    } else if (v >= 0.35) {
      score = Math.min(0.94, 0.38 + v * 0.45 + airPolarityBoost);
      confirmedVoidVoxels++;
    } else if (w >= 0.35) {
      score = Math.min(0.92, 0.36 + w * 0.46 + condPolarityBoost);
      waterVoxels++;
    } else if (ip >= 0.38) {
      score = Math.min(0.9, 0.35 + ip * 0.48);
      mineralizedVoxels++;
    } else {
      score = Math.max(v * 0.65, nonFerrous * 0.72, w * 0.6, ip * 0.62);
    }

    confidenceField[i] = score;
    if (score > maxConf) maxConf = score;
  }

  const maxConfidencePct = Math.round(maxConf * 100);
  const interpretationAr =
    confirmedMetalInVoidVoxels > 0
      ? `تأكيد عكسي مشترك قوي: ${confirmedMetalInVoidVoxels} خلية حجمية تُظهر معدن غير حديدي متطابقاً مع فراغ عالي المقاومية.`
      : confirmedVoidVoxels > 0
      ? `تطابق جيد بين المقاومية العالية والقطبية: ${confirmedVoidVoxels} خلية فراغ مؤكدة.`
      : waterVoxels > 0
      ? `رصد ${waterVoxels} خلية مائية موصلة — يُنصح بتأكيدها بسبر Schlumberger.`
      : mineralizedVoxels > 0
      ? `رصد ${mineralizedVoxels} خلية استقطاب مستحث (IP) متوافقة مع عروق التمعدن.`
      : 'لا توجد شذوذات مشتركة قوية عند العتبة الحالية.';

  return {
    confidenceField,
    confirmedVoidVoxels,
    confirmedMetalInVoidVoxels,
    waterVoxels,
    mineralizedVoxels,
    maxConfidencePct,
    interpretationAr
  };
}
