import {
  Target3D,
  TargetCategory,
  TrainingSample,
  VoxelGrid3D
} from '../../types/geophysics';
import { analyzeLorenzDecay, synthesizeLorenzChannels } from '../dsp/metalDecay';
import { extractAnomalyClusters, RawAnomalyCluster } from '../geometry/connectedComponents';

/**
 * Hybrid Physics + 3D Morphology + On-Device Adaptive k-NN AI Classifier.
 *
 * Combines rigorous geophysical rules (resistivity, polarity, dimensions, PCA elongation/linearity)
 * with an online k-NN model trained on user-verified excavation results stored in IndexedDB.
 */

let customTrainingSamples: TrainingSample[] = [];

export function setTrainingSamples(samples: TrainingSample[]): void {
  customTrainingSamples = samples.slice();
}

export function getTrainingSamples(): TrainingSample[] {
  return customTrainingSamples.slice();
}

export function addTrainingSample(sample: TrainingSample): void {
  customTrainingSamples = [...customTrainingSamples, sample];
}

export function getModelStats(): { count: number; byCategory: Partial<Record<TargetCategory, number>> } {
  const byCategory: Partial<Record<TargetCategory, number>> = {};
  for (const s of customTrainingSamples) {
    byCategory[s.category] = (byCategory[s.category] ?? 0) + 1;
  }
  return { count: customTrainingSamples.length, byCategory };
}

export function buildFeatureVector(
  cluster: RawAnomalyCluster,
  maxDepth: number,
  metalVal: number,
  ferrousFrac: number
): [number, number, number, number, number, number, number] {
  return [
    Math.min(5, cluster.morphology.elongation) / 5,
    Math.min(1, Math.max(0, cluster.morphology.compactness)),
    Math.min(1, Math.max(0, cluster.morphology.linearity)),
    Math.min(1, cluster.centroid.z / Math.max(1, maxDepth)),
    Math.min(1, Math.log10(1 + cluster.volumeM3) / 2.2),
    Math.min(1, Math.max(0, metalVal)),
    Math.min(1, Math.max(0, ferrousFrac))
  ];
}

function predictKNN(
  features: [number, number, number, number, number, number, number],
  k = 3
): { category: TargetCategory; voteWeight: number } | null {
  if (customTrainingSamples.length === 0) return null;
  const dists = customTrainingSamples.map((s) => {
    let sum = 0;
    for (let i = 0; i < features.length; i++) {
      const d = features[i] - s.features[i];
      sum += d * d;
    }
    return { category: s.category, dist: Math.sqrt(sum) };
  });
  dists.sort((a, b) => a.dist - b.dist);
  const topK = dists.slice(0, Math.min(k, dists.length));

  const weights: Partial<Record<TargetCategory, number>> = {};
  let totalW = 0;
  for (const item of topK) {
    const w = 1 / (item.dist + 0.08);
    weights[item.category] = (weights[item.category] ?? 0) + w;
    totalW += w;
  }

  let bestCat: TargetCategory = topK[0].category;
  let bestW = 0;
  for (const [cat, w] of Object.entries(weights) as Array<[TargetCategory, number]>) {
    if (w > bestW) {
      bestW = w;
      bestCat = cat;
    }
  }
  const avgDist = topK.reduce((acc, x) => acc + x.dist, 0) / topK.length;
  // Smooth influence: strong when close match exists in training DB
  const influence = Math.max(0, Math.min(0.65, Math.exp(-avgDist * 2.2) * 0.68));
  return { category: bestCat, voteWeight: influence };
}

function classifySingleCluster(
  cluster: RawAnomalyCluster,
  grid: VoxelGrid3D,
  idx: number
): Target3D {
  const { length, width, height } = cluster.dimensions;
  const { elongation, linearity, compactness } = cluster.morphology;

  // Sample average physical fields inside cluster voxels
  let resSum = 0;
  let ipSum = 0;
  let metalPeak = 0;
  let metalSum = 0;
  let feSum = 0;
  let voidPeak = 0;
  for (const vIdx of cluster.voxelIndices) {
    resSum += grid.resistivityOhmM[vIdx];
    ipSum += grid.ipField[vIdx];
    const m = grid.metalField[vIdx];
    metalSum += m;
    if (m > metalPeak) metalPeak = m;
    feSum += grid.ferrousField[vIdx];
    if (grid.voidField[vIdx] > voidPeak) voidPeak = grid.voidField[vIdx];
  }
  const n = Math.max(1, cluster.voxelIndices.length);
  const avgRes = resSum / n;
  const avgIp = ipSum / n;
  const avgMetal = metalSum / n;
  const avgFe = feSum / n;

  const fusionConfirmed =
    voidPeak >= 0.3 && metalPeak >= 0.32 && avgFe < 0.48;

  // Deterministic rule-based physical classification
  let category: TargetCategory = 'boulder_trash';
  let confidence = 62;
  let polarity: Target3D['polarity'] = 'mixed';
  const explainReasons: string[] = [];

  if (cluster.channel === 'water') {
    category = 'water';
    polarity = 'positive_water';
    confidence = Math.min(92, Math.round(64 + cluster.peakValue * 26));
    explainReasons.push(
      `مقاومية كهربائية منخفضة (${Math.round(avgRes)} Ω·m) تدل على طبقة مشبعة بالرطوبة/المياه الجوفية.`
    );
    if (width >= 1.2) explainReasons.push('امتداد أفقي طبقي مناسب لعدسة مائية أو مجرى جوفي.');
  } else if (cluster.channel === 'ip') {
    category = 'mineral_vein';
    polarity = 'mixed';
    confidence = Math.min(89, Math.round(60 + avgIp * 30));
    explainReasons.push(
      `شذوذ استقطاب مستحث (IP Chargeability) مرتفع (${Math.round(avgIp * 45)} mV/V) يشير إلى عرق كبريتيدي/كوارتز محتمل.`
    );
    if (elongation >= 1.6 || linearity >= 0.35) {
      explainReasons.push(`شكل خطي ممتد بزاوية ${cluster.morphology.strikeDeg}° متوافق مع البنيات الجيولوجية للعروق.`);
    }
  } else if (cluster.channel === 'void') {
    polarity = 'negative_air';
    const isPipeLike = elongation >= 2.15 || linearity >= 0.52;
    const isChamberLike = length >= 2.3 && width >= 1.65 && cluster.volumeM3 >= 2.2;
    const isTombLike = length >= 1.35 && length <= 2.7 && width >= 0.55 && width <= 1.45 && height >= 0.45;

    if (isPipeLike && width <= 1.4 && height <= 1.4) {
      category = 'pipe';
      confidence = Math.min(93, Math.round(68 + linearity * 24));
      explainReasons.push(`استطالة خطية عالية (${elongation.toFixed(1)}×) بزاوية ${cluster.morphology.strikeDeg}° مطابقة لأنبوب أو قناة.`);
    } else if (isChamberLike) {
      category = 'chamber';
      confidence = Math.min(94, Math.round(66 + cluster.peakValue * 22 + (fusionConfirmed ? 6 : 0)));
      explainReasons.push(`فراغ كبير منتظم (${length.toFixed(1)}×${width.toFixed(1)}×${height.toFixed(1)} م) بمقاومية عالية (${Math.round(avgRes)} Ω·m).`);
    } else if (isTombLike) {
      category = 'tomb';
      confidence = Math.min(90, Math.round(64 + cluster.peakValue * 22));
      explainReasons.push(`أبعاد قياسية قريبة من القبور والمدافن الأثرية (${length.toFixed(1)}×${width.toFixed(1)} م).`);
    } else {
      category = 'chamber';
      confidence = Math.min(82, Math.round(58 + cluster.peakValue * 20));
      explainReasons.push(`شذوذ فراغي عالي المقاومية (${Math.round(avgRes)} Ω·m) — يُوصى بزيادة كثافة المسح لتأكيد الحدود.`);
    }

    if (fusionConfirmed) {
      explainReasons.push('تأكيد مزدوج (Sensor Fusion): رُصدت إشارة معدنية غير حديدية متطابقة مع موقع الفراغ!');
    }
  } else {
    // Metal channel (PI / Lorenz Z2)
    polarity = 'positive_metal';
    if (avgFe >= 0.55) {
      category = 'boulder_trash';
      confidence = Math.min(91, Math.round(66 + avgFe * 24));
      explainReasons.push(`نسبة حديدية عالية (${Math.round(avgFe * 100)}%) — يُرجَّح وجود حديد سطحي أو شظايا معدنية.`);
    } else {
      category = 'metal_box';
      confidence = Math.min(92, Math.round(65 + metalPeak * 22 + (fusionConfirmed ? 6 : 0)));
      explainReasons.push(`كتلة معدنية غير حديدية مركّزة (${length.toFixed(1)}×${width.toFixed(1)} م) بتلاشي بطيء للتيارات الدوامية.`);
      if (compactness >= 0.4) {
        explainReasons.push('تماسك هندسي مرتفع يشبه صندوقاً أو كتلة معدنية مجمّعة.');
      }
      if (fusionConfirmed) {
        explainReasons.push('تأكيد مزدوج عالي الأهمية: الهدف المعدني داخل أو بجوار تجويف عالي المقاومية!');
      }
    }
  }

  // Adaptive On-Device k-NN check
  const features = buildFeatureVector(cluster, grid.sizeZ, avgMetal, avgFe);
  const knn = predictKNN(features, 3);
  if (knn && knn.voteWeight >= 0.42) {
    category = knn.category;
    confidence = Math.min(95, Math.round(confidence * (1 - knn.voteWeight * 0.4) + 92 * (knn.voteWeight * 0.4)));
    explainReasons.push('مُعدَّل بنموذج التعلم المحلي (On-Device AI) بناءً على مسحاتك الميدانية المؤكدة سابقاً.');
  }

  // Attach metal signature for metallic targets or confirmed chambers/veins
  let metalSignature: Target3D['metalSignature'];
  if (cluster.channel === 'metal' || fusionConfirmed || cluster.channel === 'ip') {
    const kind =
      cluster.channel === 'ip'
        ? 'mineral_vein'
        : avgFe >= 0.55
        ? 'iron_trash'
        : metalPeak >= 0.72
        ? 'gold_cache'
        : 'silver_copper';
    const synth = synthesizeLorenzChannels(kind, Math.max(0.25, metalPeak || avgIp));
    metalSignature = analyzeLorenzDecay(
      synth.channels,
      Math.max(0, Math.min(1, avgFe || synth.feRatio)),
      0.24,
      cluster.centroid.z
    );
  }

  // Excavation Priority (1..100)
  let priority = 35;
  if (fusionConfirmed) priority = 94;
  else if (category === 'metal_box') priority = 84;
  else if (category === 'chamber') priority = 76;
  else if (category === 'tomb') priority = 72;
  else if (category === 'mineral_vein') priority = 64;
  else if (category === 'water') priority = 58;
  else if (category === 'pipe') priority = 32;
  else priority = 18;

  priority = Math.min(99, Math.max(5, Math.round(priority * (0.78 + (confidence / 100) * 0.25))));

  const names: Record<TargetCategory, string> = {
    chamber: `غرفة / فراغ #${idx + 1}`,
    tomb: `قبر / مدفن #${idx + 1}`,
    pipe: `أنبوب / قناة #${idx + 1}`,
    metal_box: `هدف معدني غير حديدي #${idx + 1}`,
    water: `تجمع مياه جوفية #${idx + 1}`,
    mineral_vein: `عرق تمعدن / كوارتز #${idx + 1}`,
    boulder_trash: `حديد / شذوذ غير ثمين #${idx + 1}`
  };

  return {
    id: `${cluster.channel}-${idx + 1}`,
    label: names[category],
    category,
    confidence,
    excavationPriority: priority,
    bbox: cluster.bbox,
    centroid: cluster.centroid,
    dimensions: cluster.dimensions,
    depthM: Number(cluster.centroid.z.toFixed(2)),
    volumeM3: cluster.volumeM3,
    surfaceAreaM2: cluster.surfaceAreaM2,
    morphology: cluster.morphology,
    polarity,
    avgResistivityOhmM: Math.round(avgRes),
    avgIpChargeability: Math.round(avgIp * 45),
    peakMetalValue: Number(metalPeak.toFixed(3)),
    metalSignature,
    fusionConfirmed,
    explainReasons,
    voxelCount: cluster.voxelCount
  };
}

/**
 * Runs 3D connected component extraction + AI classification across all geophysical channels.
 */
export function classifyTargets(grid: VoxelGrid3D, isoThreshold = 0.35): Target3D[] {
  const th = Math.min(0.85, Math.max(0.15, isoThreshold));
  const voidClusters = extractAnomalyClusters(
    grid.voidField, grid.nx, grid.ny, grid.nz, grid.sizeX, grid.sizeY, grid.sizeZ, th, 'void', 6
  ).slice(0, 6);
  const metalClusters = extractAnomalyClusters(
    grid.metalField, grid.nx, grid.ny, grid.nz, grid.sizeX, grid.sizeY, grid.sizeZ, th * 0.95, 'metal', 3
  ).slice(0, 6);
  const waterClusters = extractAnomalyClusters(
    grid.waterField, grid.nx, grid.ny, grid.nz, grid.sizeX, grid.sizeY, grid.sizeZ, Math.max(0.32, th * 0.95), 'water', 6
  ).slice(0, 3);
  const ipClusters = extractAnomalyClusters(
    grid.ipField, grid.nx, grid.ny, grid.nz, grid.sizeX, grid.sizeY, grid.sizeZ, Math.max(0.35, th * 0.95), 'ip', 5
  ).slice(0, 3);

  const all = [...voidClusters, ...metalClusters, ...waterClusters, ...ipClusters];
  const targets = all.map((c, i) => classifySingleCluster(c, grid, i));
  targets.sort((a, b) => b.excavationPriority - a.excavationPriority);
  return targets.slice(0, 14);
}
