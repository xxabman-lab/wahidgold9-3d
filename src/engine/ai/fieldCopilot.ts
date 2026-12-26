import {
  ERTArrayType,
  LanguageCode,
  LorenzCoilType,
  ScanQualityAudit,
  SoilType,
  SurveyPlan,
  Target3D,
  VoxelGrid3D
} from '../../types/geophysics';

/**
 * Smart AI Field Scan Co-Pilot:
 * 1. Survey Planner (exact field geometry, walk pattern, coil & ERT spacing progression)
 * 2. Live Scan Quality Auditor (SNR, coverage, clipping, actionable corrections)
 * 3. Offline Geophysical Expert Q&A (context-aware on active 3D targets & physics myths)
 * 4. Optional External LLM Connector (OpenAI-compatible / Ollama / custom endpoint)
 * 5. Web Speech API Voice Coach
 */

export type PlannerGoal =
  | 'chamber'
  | 'deep_cave'
  | 'tomb'
  | 'metal_cache'
  | 'water'
  | 'mineral_vein';

export function generateSurveyPlan(
  goal: PlannerGoal,
  targetDepthM: number,
  soilType: SoilType,
  hasLorenzZ2: boolean,
  hasEsp32Ert: boolean,
  hasGpr: boolean
): SurveyPlan {
  const depth = Math.max(1, Math.min(30, targetDepthM));
  const sensors: string[] = [];
  if (hasEsp32Ert) sensors.push('ESP32 ERT Pro (4 أقطاب ستانلس)');
  if (hasLorenzZ2) sensors.push('Lorenz Deepmax Z2 (6 قنوات PI)');
  if (hasGpr) sensors.push('GPR رادار أرضي (B-Scan)');
  if (sensors.length === 0) sensors.push('وحدة استشعار خارجية / محاكاة');

  let gridSizeX = 10;
  let gridSizeY = 10;
  let lineSpacingM = 1.0;
  let stationSpacingM = 1.0;
  let walkPattern: 'zigzag' | 'parallel' = 'zigzag';
  let lorenzCoil: LorenzCoilType = '1x1m';
  let ertArray: ERTArrayType = 'wenner';
  let goalLabel = 'كشف غرفة / سرداب';

  switch (goal) {
    case 'tomb':
      goalLabel = 'كشف قبر / مدفن أثري';
      gridSizeX = 8; gridSizeY = 8; lineSpacingM = 0.5; stationSpacingM = 0.5;
      lorenzCoil = '1x1m'; ertArray = 'dipole_dipole';
      break;
    case 'chamber':
      goalLabel = 'كشف غرفة / سرداب أثري';
      gridSizeX = 12; gridSizeY = 12; lineSpacingM = 1.0; stationSpacingM = 1.0;
      lorenzCoil = '1x1m'; ertArray = 'wenner';
      break;
    case 'deep_cave':
      goalLabel = 'كشف كهف أو مغارة عميقة';
      gridSizeX = 24; gridSizeY = 16; lineSpacingM = 2.0; stationSpacingM = 2.0;
      lorenzCoil = '2x2m'; ertArray = 'schlumberger';
      break;
    case 'metal_cache':
      goalLabel = 'كشف صندوق / دفين معدني (Lorenz Z2)';
      gridSizeX = 10; gridSizeY = 10; lineSpacingM = 1.0; stationSpacingM = 0.5;
      lorenzCoil = depth <= 1.5 ? '35cm_dd' : depth <= 3.2 ? '1x1m' : '1.5x1.5m';
      ertArray = 'wenner';
      walkPattern = 'parallel';
      break;
    case 'water':
      goalLabel = 'التنقيب عن المياه الجوفية';
      gridSizeX = 30; gridSizeY = 10; lineSpacingM = 2.5; stationSpacingM = 2.0;
      ertArray = 'schlumberger'; lorenzCoil = '2x2m';
      break;
    case 'mineral_vein':
      goalLabel = 'رصد عروق الكوارتز والتمعدن (IP + PI)';
      gridSizeX = 16; gridSizeY = 12; lineSpacingM = 1.0; stationSpacingM = 1.0;
      ertArray = 'dipole_dipole'; lorenzCoil = '35cm_dd';
      break;
  }

  // Compute physically grounded Wenner/Schlumberger electrode spacings (a ≈ depth / 0.5)
  const maxA = Math.min(24, Math.max(4, Math.ceil(depth * 2)));
  const ertSpacingsA: number[] = [];
  for (let a = 2; a <= maxA; a += a < 8 ? 2 : 4) {
    ertSpacingsA.push(a);
  }
  if (ertSpacingsA[ertSpacingsA.length - 1] < maxA) {
    ertSpacingsA.push(maxA);
  }

  const linesCount = Math.ceil(gridSizeY / lineSpacingM) + 1;
  const ptsPerLine = Math.ceil(gridSizeX / stationSpacingM) + 1;
  const estimatedPoints = Math.min(400, linesCount * ptsPerLine);
  const estimatedMinutes = Math.max(8, Math.round(estimatedPoints * 0.28 + ertSpacingsA.length * 4));

  const soilHint =
    soilType === 'dry_sand'
      ? 'التربة الجافة ترفع مقاومة الأوتاد؛ بلّل حول أوتاد C1 وC2 بقليل من الماء المالح لتحسين SNR.'
      : soilType === 'wet_clay'
      ? 'الطين الرطب يمتص إشارة الرادار ويخفض عمق PI؛ ركّز على ERT وتصحيح التوازن الأرضي Ground Balance.'
      : soilType === 'mineralized'
      ? 'تربة عالية التمعدن: فعّل Hampel Despike وقلل حساسـية Lorenz Z2 مع تثبيت الموازنة الأرضية باستمرار.'
      : 'تربة مناسبة جداً للمسح المدمج (ERT + PI).';

  const steps: string[] = [
    `حدّد مربع المسح (${gridSizeX}×${gridSizeY} م) بأوتاد بلاستيكية غير معدنية وخيط واضح مع تحديد اتجاه الشمال.`,
    `اضبط خط المسح الأول عند النقطة (0,0) وسر بسرعة ثابتة وبمسافة خطوات ${stationSpacingM} م وتباعد خطوط ${lineSpacingM} م بنمط ${walkPattern === 'zigzag' ? 'ذهاباً وإياباً (Zig-Zag)' : 'متوازي بنفس الاتجاه'}.`,
    hasEsp32Ert
      ? `الطبقة 1 (الفراغات والمياه): شغّل وحدة ESP32 ERT بنظام ${ertArray} وبمسافات الأقطاب a = [${ertSpacingsA.join('م، ')}م] واضغط SCAN في كل محطة.`
      : 'الطبقة 1: استورد بيانات ERT أو GPR لرسم الفراغات والطبقات الجيولوجية.',
    hasLorenzZ2
      ? `الطبقة 2 (المعادن): مرّر جهاز Lorenz Deepmax Z2 بملف ${lorenzCoil} فوق نفس المربع وسجّل القنوات الـ 6 (DLOG) لتحليل منحنى التلاشي τ.`
      : 'الطبقة 2: اربط حساس PI أو VLF لتمييز الحديد عن المعادن الثمينة غير الحديدية.',
    `افتح "العارض الحجمي 3D" وتحقق من تطابق أي شذوذ معدني غير حديدي فوق حدود الفراغ (Dual Confirmation) قبل اتخاذ قرار الحفر.`,
    soilHint
  ];

  const physicsCaution =
    depth > 5 && hasLorenzZ2 && !hasEsp32Ert
      ? `تنبيه فيزيائي: أقصى عمق عملي لجهاز Lorenz Z2 حتى للكتل الضخمة لا يتجاوز ~4–5 أمتار. لكشف عمق ${depth} م يجب الاعتماد على وحدة ERT (تصل لـ ${Math.round(maxA * 0.5)}م بسهولة).`
      : 'التزم دائماً بجهد حقن آمن (12V بطارية، 24–48V DC، تيار 10–50mA) ولا تخلط الأوتاد المعدنية بمسح الحث النبضي في نفس اللحظة.';

  return {
    goalLabel,
    recommendedSensors: sensors,
    gridSizeX,
    gridSizeY,
    lineSpacingM,
    stationSpacingM,
    walkPattern,
    lorenzCoil,
    ertSpacingsA,
    ertArray,
    estimatedMinutes,
    estimatedPoints,
    steps,
    physicsCaution
  };
}

export function auditScanQuality(grid: VoxelGrid3D, targets: Target3D[]): ScanQualityAudit {
  const f = grid.fusedField;
  let sum = 0;
  let maxV = 0;
  let nearZero = 0;
  let saturated = 0;

  for (let i = 0; i < f.length; i++) {
    const v = f[i];
    sum += v;
    if (v > maxV) maxV = v;
    if (v < 0.015) nearZero++;
    if (v > 0.96) saturated++;
  }
  const mean = sum / Math.max(1, f.length);
  let varSum = 0;
  for (let i = 0; i < f.length; i++) {
    const d = f[i] - mean;
    varSum += d * d;
  }
  const std = Math.sqrt(varSum / Math.max(1, f.length));
  const snrDb = Number(Math.min(48, Math.max(6, 20 * Math.log10((maxV + 1e-4) / Math.max(0.02, std * 0.65)))).toFixed(1));
  const coveragePct = Math.round(Math.min(100, Math.max(25, 100 - (nearZero / f.length) * 35)));

  const issues: string[] = [];
  const recommendations: string[] = [];
  let score = 92;

  if (saturated / f.length > 0.08) {
    score -= 18;
    issues.push('تشبّع مرتفع في بعض القراءات (>96%).');
    recommendations.push('خفّض تضخيم الأعماق (SEC Gain) أو ارفع عتبة العزل Isosurface لتوضيح الحدود الهندسية.');
  }
  if (snrDb < 14) {
    score -= 15;
    issues.push(`نسبة الإشارة إلى الضوضاء منخفضة (${snrDb} dB).`);
    recommendations.push('فعّل Hampel Despike والفلتر الوسيط 2D/3D، وتأكد من ترطيب أوتاد ERT.');
  }
  if (targets.some((t) => t.category === 'boulder_trash')) {
    score -= 6;
    issues.push('تم رصد تشويش حديدي سطحي أو مخلفات معدنية.');
    recommendations.push('أخفِ طبقة الحديد (Ferrous) من شريط العرض 3D للتركيز على الأهداف الثمينة والفراغات.');
  }
  if (targets.some((t) => t.fusionConfirmed)) {
    score = Math.min(98, score + 6);
    recommendations.push('توجد أهداف مؤكدة مزدوجاً (ERT + PI) — افحصها أولاً بتقطيع العمق Z وبطاقة التلاشي τ.');
  }
  if (issues.length === 0) {
    recommendations.push('جودة المسح ممتازة. احفظ المشروع بصيغة .wg9 أو قارنه بمسح زمني لاحق (4D Time-Lapse).');
  }

  score = Math.min(100, Math.max(25, score));
  const status = score >= 82 ? 'excellent' : score >= 65 ? 'good' : score >= 45 ? 'caution' : 'poor';

  return { score, status, snrEstimateDb: snrDb, coveragePct, issues, recommendations };
}

/**
 * Context-aware offline geophysical expert answering user questions in Arabic/English/French.
 */
export function askOfflineCopilot(
  question: string,
  targets: Target3D[],
  grid: VoxelGrid3D,
  lang: LanguageCode = 'ar'
): string {
  const q = question.toLowerCase();
  const top = targets[0];

  // Red mercury / Cinnabar scientific clarification
  if (q.includes('زئبق') || q.includes('mercury') || q.includes('mercure')) {
    return lang === 'en'
      ? 'Scientific fact: So-called "Red Mercury" does not exist in physics or verifiable geochemistry, and no metal detector/GPR/ERT sensor can detect it. The real mineral is Cinnabar (HgS — mercury sulfide), which is non-magnetic and can only be indirectly associated with sulfide/hydrothermal veins via IP Chargeability + lab assay.'
      : 'حقيقة علمية موثوقة: لا يوجد علمياً أو فيزيائياً ما يُسمى "الزئبق الأحمر السائل"، ولا يمكن لأي جهاز حث نبضي أو رادار أرضي أو مقاومية كهربائية رصده. المركب الحقيقي الموجود بالطبيعة هو معدن الزنجفر (Cinnabar - HgS كبريتيد الزئبق)، وهو غير مغناطيسي ويُستدل فقط على بيئته الصخرية الهيدروثرمالية عبر شذوذ الاستقطاب المستحث (IP) والتحليل المخبري.';
  }

  // Gemstones clarification
  if (q.includes('حجر') || q.includes('ألماس') || q.includes('زمرد') || q.includes('ياقوت') || q.includes('gem')) {
    return lang === 'en'
      ? 'Gemstones (diamond, emerald, sapphire, ruby) are electrically insulating non-metallic crystals, so NO metal detector can detect them directly. Scientifically, geophysics locates their host formations (pegmatite dikes, kimberlite pipes, quartz veins, cavities) using ERT resistivity contrasts and IP chargeability.'
      : 'توضيح فيزيائي: الأحجار الكريمة (الألماس، الياقوت، الزمرد) بلورات عازلة كهربائياً وغير معدنية، لذلك لا يلتقطها أي كاشف معادن إطلاقاً. الطريقة العلمية الحقيقية هي استخدام ERT وIP لرصد الصخور المضيفة لها (مثل عروق الكوارتز، صخور البغماتيت، أو التجاويف الجيولوجية) ثم الفحص الجيولوجي المباشر.';
  }

  // Water / Aquifer questions
  if (q.includes('ماء') || q.includes('مياه') || q.includes('بئر') || q.includes('water') || q.includes('eau')) {
    const waterTargets = targets.filter((t) => t.category === 'water');
    if (waterTargets.length > 0) {
      const w = waterTargets[0];
      return `رصد النظام ${waterTargets.length} شذوذ مائي محتمل. أبرزها عند عمق ${w.depthM} م وبمقاومية متوسطة ${w.avgResistivityOhmM} Ω·m (أبعاد تقريبية ${w.dimensions.length}×${w.dimensions.width} م). القراءات بين 8–55 Ω·m متوافقة علمياً مع طبقة مشبعة بالمياه العذبة، لكن يُنصح بتأكيدها بسبر كهربائي عميق (Schlumberger VES).`;
    }
    return 'للكشف عن المياه الجوفية استخدم وحدة ESP32 ERT بنظام Schlumberger ووسّع المسافة a (مثلاً 4، 8، 12، 20م). الطبقات المشبعة بالمياه العذبة تُظهر هبوطاً حاداً في المقاومية (تقريباً 8–55 Ω·m) بعكس الفراغات الهوائية (>800 Ω·m).';
  }

  // Gold / Silver / Copper / Lorenz questions
  if (q.includes('ذهب') || q.includes('فضة') || q.includes('نحاس') || q.includes('gold') || q.includes('lorenz')) {
    const metalTarget = targets.find((t) => t.metalSignature);
    if (metalTarget && metalTarget.metalSignature) {
      const ms = metalTarget.metalSignature;
      return `في الهدف الأبرز "${metalTarget.label}" بعمق ${metalTarget.depthM} م: مؤشر التوصيلية = ${ms.conductivityIndex}/100، ثابت التلاشي τ = ${ms.tauSlowUs} µs، والحديدية = ${ms.ferrousIndex}/100. الاحتمالات العلمية: ذهب ${ms.probabilities.gold}%، نحاس ${ms.probabilities.copper}%، فضة ${ms.probabilities.silver}%، برونز ${ms.probabilities.bronze}%، حديد ${ms.probabilities.iron}%. تذكّر أن القيم احتمالية بسبب تداخل التوصيلية حسب حجم وعمق الهدف.`;
    }
    return 'لتمييز المعادن الثمينة عن الحديد، تأكد من مسح المنطقة بجهاز Lorenz Deepmax Z2 في وضع تسجيل القنوات الـ 6 (DLOG). يحسب البرنامج ثابت التلاشي (τ): الحديد يتلاشى سريعاً وبنسبة Ferrous مرتفعة، بينما الذهب/النحاس/الفضة السميكة تحتفظ بالإشارة في القنوات المتأخرة.';
  }

  // How to scan / Steps
  if (q.includes('كيف') || q.includes('خطوات') || q.includes('مسح') || q.includes('scan') || q.includes('comment')) {
    return 'أفضل طريقة مسح ميداني مزدوجة الدقة:\n1) افتح تبويب "مخطط المسح" وأنشئ خطة مخصصة لعمقك وتربتك.\n2) اضغط زر "المسح الموجّه بالذكاء" لتوجيهك خطوة بخطوة بصوت وإشارات مرئية.\n3) امسح الفراغات أولاً بـ ESP32 ERT، ثم المعادن فوق نفس الشبكة بـ Lorenz Z2.\n4) راجع الأهداف ذات شارة "تأكيد مزدوج (ERT+PI)".';
  }

  // General summary of current scan
  if (top) {
    const confirmed = targets.filter((t) => t.fusionConfirmed).length;
    return `ملخص المسح الحالي (${grid.sizeX}×${grid.sizeY}×${grid.sizeZ} م): اكتُشف ${targets.length} شذوذاً ثلاثي الأبعاد (${confirmed} منها بتأكيد مزدوج ERT+PI). الهدف ذو الأولوية القصوى هو "${top.label}" بعمق ${top.depthM} م، أبعاد ${top.dimensions.length}×${top.dimensions.width}×${top.dimensions.height} م، ثقة ${top.confidence}% وأولوية حفر ${top.excavationPriority}/100.\nالسبب: ${top.explainReasons[0] ?? 'تباين فيزيائي واضح.'}`;
  }

  return 'مرحباً! أنا المساعد الذكي لـ wahidgold9 3D. يمكنك سؤالي عن نتائج المسح الحالي، أو أفضل طريقة لمسح هدف معين بـ Lorenz Z2 وESP32 ERT، أو عن تفسير المقاومية الكهربائية ومنحنى التلاشي τ.';
}

/**
 * Optional External LLM endpoint call (OpenAI-compatible / Ollama / custom).
 */
export async function askExternalLLM(
  endpoint: string,
  apiKey: string,
  model: string,
  prompt: string,
  contextSummary: string
): Promise<string> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
    },
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content:
            'You are the scientific geophysical AI co-pilot for wahidgold9 3D. Answer concisely in Arabic (or the user language). Be scientifically honest: never claim 100% gold or mythical red mercury. Active scan context: ' +
            contextSummary
        },
        { role: 'user', content: prompt }
      ],
      temperature: 0.3
    })
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || 'لم يتم استلام نص من الخادم.';
}

/**
 * Browser Web Speech API Voice Guidance Coach.
 */
export function speakGuidance(text: string, lang: LanguageCode = 'ar'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'ar' ? 'ar-SA' : lang === 'fr' ? 'fr-FR' : 'en-US';
    utter.rate = 0.98;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore silently if browser blocks speech
  }
}
