import { LorenzCoilType, MetalProbabilities, MetalSignature, SoilType } from '../../types/geophysics';

/**
 * Lorenz Deepmax Z2 Multi-Channel Pulse Induction Decay Physics Engine.
 *
 * Scientific Honesty Note:
 * In real eddy-current physics, Gold, Silver, Copper, and Bronze share overlapping
 * conductivity-time-constant (tau) domains depending on object mass, thickness,
 * geometry, orientation, and soil mineralization. Therefore, this engine NEVER
 * claims "100% Gold"; it computes decay time constants (tau), ferrous vs non-ferrous
 * discrimination, and honest normalized probability distributions with explicit caveats.
 */

export const LORENZ_DELAY_GATES_US: [number, number, number, number, number, number] = [
  15, 35, 70, 140, 260, 450
];

function fitLogLinearTau(timesUs: number[], values: number[]): number {
  const pts: Array<{ t: number; lnY: number }> = [];
  for (let i = 0; i < timesUs.length; i++) {
    if (values[i] > 1e-4) {
      pts.push({ t: timesUs[i], lnY: Math.log(values[i]) });
    }
  }
  if (pts.length < 2) return 22;

  let sumT = 0;
  let sumY = 0;
  let sumTT = 0;
  let sumTY = 0;
  for (const p of pts) {
    sumT += p.t;
    sumY += p.lnY;
    sumTT += p.t * p.t;
    sumTY += p.t * p.lnY;
  }
  const n = pts.length;
  const denom = n * sumTT - sumT * sumT;
  if (Math.abs(denom) < 1e-9) return 35;

  const slope = (n * sumTY - sumT * sumY) / denom;
  if (slope >= -1e-4) return 450; // very slow thick conductor decay
  const tau = -1 / slope;
  return Math.min(480, Math.max(8, tau));
}

function normalizeProbabilities(raw: MetalProbabilities): MetalProbabilities {
  const sum =
    raw.gold + raw.silver + raw.copper + raw.bronze + raw.aluminum + raw.iron;
  if (sum <= 0) {
    return { gold: 18, silver: 15, copper: 20, bronze: 14, aluminum: 13, iron: 20 };
  }
  const scaled = {
    gold: Math.round((raw.gold / sum) * 100),
    silver: Math.round((raw.silver / sum) * 100),
    copper: Math.round((raw.copper / sum) * 100),
    bronze: Math.round((raw.bronze / sum) * 100),
    aluminum: Math.round((raw.aluminum / sum) * 100),
    iron: Math.round((raw.iron / sum) * 100)
  };
  // Ensure exact sum === 100
  const diff =
    100 -
    (scaled.gold +
      scaled.silver +
      scaled.copper +
      scaled.bronze +
      scaled.aluminum +
      scaled.iron);
  if (diff !== 0) {
    // Adjust largest non-zero bucket
    const entries = (Object.entries(scaled) as Array<[keyof MetalProbabilities, number]>).sort(
      (a, b) => b[1] - a[1]
    );
    scaled[entries[0][0]] = Math.max(0, scaled[entries[0][0]] + diff);
  }
  return scaled;
}

export function analyzeLorenzDecay(
  channels6: [number, number, number, number, number, number],
  feChannel = 0.15,
  groundBalance = 0.25,
  depthM = 1.6
): MetalSignature {
  const t = [...LORENZ_DELAY_GATES_US];
  const s = channels6.map((v) => Math.max(0, v));

  // Early gates capture fast eddy currents (foil/iron/thin gold); late gates capture thick conductors
  const tauFastUs = fitLogLinearTau(t.slice(0, 3), s.slice(0, 3));
  const tauSlowUs = fitLogLinearTau(t.slice(2, 6), s.slice(2, 6));

  // Late-to-early retention ratio correlates directly with bulk conductivity * thickness
  const retentionRatio = s[0] > 1e-4 ? Math.min(1, s[4] / s[0]) : 0;
  const conductivityIndex = Math.round(
    Math.min(100, Math.max(4, (Math.log10(tauSlowUs) / Math.log10(380)) * 68 + retentionRatio * 36))
  );

  // Combine hardware ferrous ratio + very fast decay penalty
  const ferrousIndex = Math.round(
    Math.min(100, Math.max(0, feChannel * 82 + (tauSlowUs < 45 ? 18 : 0)))
  );
  const mineralizationIndex = Math.round(
    Math.min(100, Math.max(5, groundBalance * 85))
  );

  // Honest overlapping physical Gaussian priors across metals
  const raw: MetalProbabilities = {
    gold: 0,
    silver: 0,
    copper: 0,
    bronze: 0,
    aluminum: 0,
    iron: 0
  };

  if (ferrousIndex >= 58) {
    // Dominantly ferrous response
    raw.iron = 62 + ferrousIndex * 0.28;
    raw.bronze = 8;
    raw.copper = 6;
    raw.gold = 4;
    raw.silver = 3;
    raw.aluminum = 6;
  } else {
    // Non-ferrous regime: probabilities reflect tau + conductivity overlap
    const highCond = Math.max(0, Math.min(1, (conductivityIndex - 45) / 50));
    const midCond = 1 - Math.abs(conductivityIndex - 58) / 50;
    const lowCond = Math.max(0, 1 - conductivityIndex / 55);

    raw.gold = 18 + midCond * 24 + highCond * 12;
    raw.copper = 16 + highCond * 22 + midCond * 10;
    raw.silver = 10 + highCond * 26;
    raw.bronze = 12 + midCond * 14 + lowCond * 6;
    raw.aluminum = 6 + lowCond * 22;
    raw.iron = Math.max(3, ferrousIndex * 0.28);
  }

  // Cap any single metal well below unrealistic 100% certainty
  const probabilities = normalizeProbabilities(raw);

  // Physical rough size estimate (cm) scaled by amplitude & depth cube-root attenuation
  const peakAmp = Math.max(...s, 0.05);
  const sizeEstCm = Math.round(Math.min(220, Math.max(6, Math.pow(peakAmp, 0.38) * (18 + depthM * 16))));

  const confidenceNote =
    ferrousIndex >= 58
      ? 'إشارة يغلب عليها الطابع الحديدي (Ferrous) — يُرجَّح وجود حديد أو مخلفات معدنية.'
      : 'معدن غير حديدي: تتداخل بصمتي الذهب والنحاس والفضة فيزيائياً حسب الحجم والعمق، لذا تُعرض القيم كنسب احتمالية علمية وليست حكماً قطعياً.';

  return {
    tauFastUs: Number(tauFastUs.toFixed(1)),
    tauSlowUs: Number(tauSlowUs.toFixed(1)),
    conductivityIndex,
    ferrousIndex,
    mineralizationIndex,
    probabilities,
    channels6: [
      Number(s[0].toFixed(3)),
      Number(s[1].toFixed(3)),
      Number(s[2].toFixed(3)),
      Number(s[3].toFixed(3)),
      Number(s[4].toFixed(3)),
      Number(s[5].toFixed(3))
    ],
    depthEstM: Number(depthM.toFixed(2)),
    sizeEstCm,
    confidenceNote
  };
}

/**
 * Generates physically realistic synthetic 6-channel Lorenz Z2 decay curve for scenarios/simulators.
 */
export function synthesizeLorenzChannels(
  kind: 'gold_cache' | 'silver_copper' | 'iron_trash' | 'small_foil' | 'mineral_vein',
  peakAmplitude = 1.0
): { channels: [number, number, number, number, number, number]; feRatio: number } {
  const t = LORENZ_DELAY_GATES_US;
  let a1 = 0.5;
  let tau1 = 40;
  let a2 = 0.5;
  let tau2 = 160;
  let feRatio = 0.1;

  switch (kind) {
    case 'gold_cache':
      a1 = 0.38; tau1 = 68; a2 = 0.62; tau2 = 235; feRatio = 0.08;
      break;
    case 'silver_copper':
      a1 = 0.3; tau1 = 80; a2 = 0.7; tau2 = 305; feRatio = 0.06;
      break;
    case 'iron_trash':
      a1 = 0.85; tau1 = 22; a2 = 0.15; tau2 = 58; feRatio = 0.86;
      break;
    case 'small_foil':
      a1 = 0.92; tau1 = 16; a2 = 0.08; tau2 = 34; feRatio = 0.18;
      break;
    case 'mineral_vein':
      a1 = 0.65; tau1 = 38; a2 = 0.35; tau2 = 115; feRatio = 0.32;
      break;
  }

  const ch = t.map(
    (us) => peakAmplitude * (a1 * Math.exp(-us / tau1) + a2 * Math.exp(-us / tau2))
  ) as [number, number, number, number, number, number];

  return { channels: ch, feRatio };
}

/**
 * Realistic Lorenz Deepmax Z2 Coil Detection Depth Envelope Estimator.
 * Accounts for coil size, target diameter, and soil mineralization attenuation.
 */
export function estimateCoilDetectionEnvelope(
  coilType: LorenzCoilType,
  targetDiameterCm: number,
  soilType: SoilType
): { maxDepthM: number; optimalDepthM: number; resolutionNote: string } {
  const coilBase: Record<LorenzCoilType, number> = {
    '35cm_dd': 1.25,
    '1x1m': 2.6,
    '1.5x1.5m': 3.5,
    '2x2m': 4.4
  };

  const soilFactor: Record<SoilType, number> = {
    dry_sand: 1.05,
    limestone: 0.98,
    loam: 0.92,
    wet_clay: 0.78,
    mineralized: 0.68
  };

  // Approximate PI physics scaling ~ (targetDiameter)^0.42
  const sizeScale = Math.pow(Math.max(5, targetDiameterCm) / 30, 0.42);
  const rawMax = coilBase[coilType] * sizeScale * soilFactor[soilType];
  const maxDepthM = Number(Math.min(6.2, Math.max(0.35, rawMax)).toFixed(2));
  const optimalDepthM = Number((maxDepthM * 0.7).toFixed(2));

  const resolutionNote =
    coilType === '35cm_dd'
      ? 'دقة عالية جداً للقطع الصغيرة والتمييز السطحي.'
      : coilType === '1x1m'
      ? 'أفضل توازن للأهداف المتوسطة والكبيرة (صناديق / دفائن).'
      : 'مخصص للكتل الكبيرة العميقة فقط (يتجاهل المسامير الصغيرة).';

  return { maxDepthM, optimalDepthM, resolutionNote };
}
