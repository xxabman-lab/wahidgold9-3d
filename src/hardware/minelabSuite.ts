/**
 * wahidgold9 3D — Complete Minelab Pro Series Catalog (10 Flagship Detectors)
 * Includes coil geometry factors (for relative audio footprint visualization),
 * verified field settings cards, supported import/bridge methods, and honest physics notes.
 */

export type MinelabModelId =
  | 'gpx4500'
  | 'gpx5000'
  | 'gpx6000'
  | 'gpz7000'
  | 'sdc2300'
  | 'manticore'
  | 'ctx3030'
  | 'equinox900'
  | 'xterra_elite'
  | 'gold_monster_1000';

export interface MinelabCoilOption {
  id: string;
  label: string;
  footprintM: number; // relative lateral spread for 2D/3D audio anomaly interpolation
  depthFactor: number; // relative visualization depth envelope multiplier (NOT radar depth!)
}

export interface MinelabRecommendedSetting {
  key: string;
  value: string;
  labelAr: string;
}

export interface MinelabDetectorProfile {
  id: MinelabModelId;
  name: string;
  shortName: string;
  technology: string;
  category: 'PI' | 'ZVT' | 'Multi-IQ' | 'FBS 2' | 'VLF';
  defaultCoilId: string;
  coils: MinelabCoilOption[];
  recommendedSettings: MinelabRecommendedSetting[];
  bridgeModes: Array<'live_audio' | 'esp32_wireless' | 'gpx_xchange2' | 'feco_csv' | 'audio_csv'>;
  formats: string[];
  typicalAudioFreqHz: number;
  relativeDepthNoteAr: string;
  honestNoteAr: string;
  fieldTipsAr: string;
}

export const MINELAB_AUDIO_HONEST_NOTE_AR =
  'بيانات الجسر الصوتي لأجهزة Minelab (بما فيها GPX 4500) تمثل شدة وتغيّر الإشارة الصوتية (Audio Signal Anomaly Heatmap 2D/3D) فوق طنين الخلفية (Threshold)، وليست قياساً مباشراً لعمق بالرادار (GPR) أو منحنى تلاشي التيارات الدوامية τ بـ 6 قنوات مثل Lorenz Z2.';

export const MINELAB_PRO_SERIES: MinelabDetectorProfile[] = [
  {
    id: 'gpx4500',
    name: 'Minelab GPX 4500',
    shortName: 'GPX 4500',
    technology: 'MPS / DVT / SETA (Pulse Induction)',
    category: 'PI',
    defaultCoilId: '11" DD',
    coils: [
      { id: '11" DD', label: '11" DD (قياسي)', footprintM: 0.30, depthFactor: 1.0 },
      { id: '15x12" Mono', label: '15×12" Mono (عميق)', footprintM: 0.42, depthFactor: 1.25 },
      { id: '18" Mono', label: '18" Mono (كتل عميقة)', footprintM: 0.50, depthFactor: 1.45 },
      { id: 'Custom', label: 'Custom (صحن مخصّص)', footprintM: 0.36, depthFactor: 1.15 }
    ],
    recommendedSettings: [
      { key: 'Ground Balance', value: 'Fixed', labelAr: 'الموازنة الأرضية' },
      { key: 'Audio Type', value: 'Deep', labelAr: 'نوع الصوت' },
      { key: 'Motion', value: 'Slow', labelAr: 'سرعة الحركة' },
      { key: 'Volume Limit', value: '12', labelAr: 'سقف الصوت' },
      { key: 'Iron Reject', value: 'OFF', labelAr: 'عزل الحديد' },
      { key: 'Soil / Timings', value: 'Enhance / Normal', labelAr: 'توقيت التربة' },
      { key: 'Stabilizer', value: '8–10', labelAr: 'المثبّت' }
    ],
    bridgeModes: ['live_audio', 'esp32_wireless', 'audio_csv'],
    formats: ['Live Audio', 'Audio CSV', '.wg9'],
    typicalAudioFreqHz: 320,
    relativeDepthNoteAr: '0.2 – 2.0 م (تقدير نسبي حسب حجم الهدف ونوع الصحن)',
    honestNoteAr: 'أداء قوي جداً في التربة المتمعدنة؛ الجسر الصوتي يقيس ΔdB و ΔHz فوق الـ Threshold دون تعديل الإشارة الأصلية.',
    fieldTipsAr: 'استخدم كابل Attenuator أو خفّض Volume Limit إلى 12 لتجنب التشبع الصوتي (Clipping).'
  },
  {
    id: 'gpx5000',
    name: 'Minelab GPX 5000',
    shortName: 'GPX 5000',
    technology: 'MPS / DVT / SETA (8 Soil Timings)',
    category: 'PI',
    defaultCoilId: '11" DD',
    coils: [
      { id: '11" DD', label: '11" DD', footprintM: 0.30, depthFactor: 1.0 },
      { id: '15x12" Mono', label: '15×12" Mono', footprintM: 0.42, depthFactor: 1.28 },
      { id: '18" Mono', label: '18" Mono', footprintM: 0.50, depthFactor: 1.48 },
      { id: 'Custom', label: 'Custom', footprintM: 0.36, depthFactor: 1.15 }
    ],
    recommendedSettings: [
      { key: 'Soil / Timings', value: 'Fine Gold / Enhance / Salt-Gold / Sharp / Normal / Sens Extra / Sens Smooth / Coin-Relic', labelAr: 'توقيتات التربة الـ 8' },
      { key: 'Ground Balance', value: 'Fixed', labelAr: 'الموازنة الأرضية' },
      { key: 'Audio Type', value: 'Deep', labelAr: 'نوع الصوت' },
      { key: 'Motion', value: 'Slow', labelAr: 'سرعة الحركة' },
      { key: 'Volume Limit', value: '12', labelAr: 'سقف الصوت' },
      { key: 'Iron Reject', value: 'OFF', labelAr: 'عزل الحديد' }
    ],
    bridgeModes: ['live_audio', 'esp32_wireless', 'audio_csv'],
    formats: ['Live Audio', 'Audio CSV', '.wg9'],
    typicalAudioFreqHz: 340,
    relativeDepthNoteAr: '0.2 – 2.2 م (تقدير نسبي حسب التوقيت والصحن)',
    honestNoteAr: 'يدعم 8 توقيتات للتربة منها Fine Gold وSalt/Gold وSharp وSensitive Extra؛ تُحفظ كحالة معايرة مع المسح.',
    fieldTipsAr: 'اختر Fine Gold للشذرات الدقيقة، وEnhance أو Sharp للتربة المتمعدنة والأهداف الأعمق.'
  },
  {
    id: 'gpx6000',
    name: 'Minelab GPX 6000',
    shortName: 'GPX 6000',
    technology: 'GeoSense-PI™',
    category: 'PI',
    defaultCoilId: 'GPX 11" Mono',
    coils: [
      { id: 'GPX 11" Mono', label: 'GPX 11" Mono', footprintM: 0.28, depthFactor: 1.0 },
      { id: 'GPX 14" DD', label: 'GPX 14" DD', footprintM: 0.38, depthFactor: 1.18 },
      { id: 'GPX 17" Elliptical Mono', label: 'GPX 17" Elliptical Mono', footprintM: 0.46, depthFactor: 1.38 }
    ],
    recommendedSettings: [
      { key: 'Sensitivity', value: 'Auto+ / 7–9', labelAr: 'الحساسية' },
      { key: 'Threshold', value: 'ON (خافت وثابت)', labelAr: 'طنين الخلفية' },
      { key: 'Ground Type', value: 'Difficult / Normal', labelAr: 'نوع التربة' },
      { key: 'Volume', value: '5–7', labelAr: 'مستوى الصوت' }
    ],
    bridgeModes: ['live_audio', 'esp32_wireless', 'audio_csv'],
    formats: ['Live Audio', 'Audio CSV', '.wg9'],
    typicalAudioFreqHz: 380,
    relativeDepthNoteAr: '0.1 – 1.8 م (ممتاز للشذرات الدقيقة والمتوسطة)',
    honestNoteAr: 'تأكد من تفعيل Threshold للحصول على مرجع ثابت عند معايرة الـ 3 ثوانٍ في الجسر الصوتي.',
    fieldTipsAr: 'يمكن ربط خرج الصوت اللاسلكي أو كابل السماعة بجسر ESP32 للعمل مع iPhone دون أسلاك.'
  },
  {
    id: 'gpz7000',
    name: 'Minelab GPZ 7000',
    shortName: 'GPZ 7000',
    technology: 'ZVT (Zero Voltage Transmission)',
    category: 'ZVT',
    defaultCoilId: 'GPZ 14"x13" Super-D',
    coils: [
      { id: 'GPZ 14"x13" Super-D', label: 'GPZ 14"×13" Super-D', footprintM: 0.38, depthFactor: 1.35 },
      { id: 'GPZ 19" Super-D', label: 'GPZ 19" Super-D (عميق)', footprintM: 0.52, depthFactor: 1.65 }
    ],
    recommendedSettings: [
      { key: 'Gold Mode', value: 'General / High Yield / Extra Deep', labelAr: 'وضع الذهب' },
      { key: 'Ground Type', value: 'Difficult / Normal', labelAr: 'نوع الأرض' },
      { key: 'Threshold', value: '24–27', labelAr: 'طنين الخلفية' },
      { key: 'Volume Limit', value: '10–12', labelAr: 'سقف الصوت' },
      { key: 'Audio Smoothing', value: 'Low / OFF', labelAr: 'تنعيم الصوت' }
    ],
    bridgeModes: ['live_audio', 'esp32_wireless', 'gpx_xchange2', 'audio_csv'],
    formats: ['Live Audio', '.gpx (XChange 2)', 'Audio CSV', '.wg9'],
    typicalAudioFreqHz: 310,
    relativeDepthNoteAr: '0.2 – 2.5 م (عمق عالٍ للشذرات والكتل المتوسطة)',
    honestNoteAr: 'يدعم استيراد نقاط GPS من XChange 2 (.gpx) إضافةً إلى الجسر الصوتي الحي.',
    fieldTipsAr: 'أوقف Audio Smoothing أو اجعله Low لكي لا تُخفى الأهداف العميقة الخافتة عن الجسر الصوتي.'
  },
  {
    id: 'sdc2300',
    name: 'Minelab SDC 2300',
    shortName: 'SDC 2300',
    technology: 'MPF (Multi Period Fast PI)',
    category: 'PI',
    defaultCoilId: '8" Waterproof Mono',
    coils: [
      { id: '8" Waterproof Mono', label: '8" Waterproof Mono', footprintM: 0.22, depthFactor: 0.85 }
    ],
    recommendedSettings: [
      { key: 'Mode', value: 'Normal 3–4 / Salt 1–2', labelAr: 'الوضع' },
      { key: 'Threshold', value: '4–5', labelAr: 'طنين الخلفية' },
      { key: 'Noise Cancel', value: 'Auto', labelAr: 'إلغاء الضوضاء' }
    ],
    bridgeModes: ['live_audio', 'esp32_wireless', 'audio_csv'],
    formats: ['Live Audio', 'Audio CSV', '.wg9'],
    typicalAudioFreqHz: 420,
    relativeDepthNoteAr: '0.05 – 0.9 م (حساس جداً للشذرات الصغيرة)',
    honestNoteAr: 'مصمم لالتقاط الشذرات المتناهية الصغر في الصخور والشقوق أكثر من الأجسام العميقة الكبيرة.',
    fieldTipsAr: 'اجعل حركة الصحن بطيئة ومتلاصقة بالأرض مع تفعيل مسح 0.5م × 0.5م.'
  },
  {
    id: 'manticore',
    name: 'Minelab MANTICORE',
    shortName: 'MANTICORE',
    technology: 'Multi-IQ+ (High Power Multi-Freq)',
    category: 'Multi-IQ',
    defaultCoilId: 'M11 (11" DD)',
    coils: [
      { id: 'M11', label: 'M11 (11" DD)', footprintM: 0.28, depthFactor: 1.0 },
      { id: 'M15', label: 'M15 (15×12" DD)', footprintM: 0.40, depthFactor: 1.22 },
      { id: 'M9', label: 'M9 (9" DD)', footprintM: 0.24, depthFactor: 0.90 },
      { id: 'M8', label: 'M8 (8×5.5" DD)', footprintM: 0.20, depthFactor: 0.80 }
    ],
    recommendedSettings: [
      { key: 'Search Mode', value: 'All-Terrain / Prospecting', labelAr: 'وضع البحث' },
      { key: 'Target ID Map', value: '2D FE/CO (0–99)', labelAr: 'خريطة التعريف' },
      { key: 'Threshold', value: 'ON (10–15)', labelAr: 'طنين الخلفية' },
      { key: 'Recovery Speed', value: '3–5', labelAr: 'سرعة الاسترداد' }
    ],
    bridgeModes: ['live_audio', 'esp32_wireless', 'feco_csv', 'audio_csv'],
    formats: ['Live Audio', 'FE/CO CSV', 'Audio CSV', '.wg9'],
    typicalAudioFreqHz: 510,
    relativeDepthNoteAr: '0.1 – 1.2 م (مع فرز FE/CO ثنائي البعد ممتاز)',
    honestNoteAr: 'يستورد جداول FE/CO ثنائية البعد لتصنيف الحديد مقابل غير الحديدي بجانب الجسر الصوتي.',
    fieldTipsAr: 'سجّل قراءات FE (الحديد) وCO (التوصيلية) مع الإحداثيات في ملف CSV لاستيرادها في العارض 3D.'
  },
  {
    id: 'ctx3030',
    name: 'Minelab CTX 3030',
    shortName: 'CTX 3030',
    technology: 'FBS 2 + Smartfind 2D + Integrated GPS',
    category: 'FBS 2',
    defaultCoilId: 'CTX 11"',
    coils: [
      { id: 'CTX 11"', label: 'CTX 11" Smart DD', footprintM: 0.28, depthFactor: 1.0 },
      { id: 'CTX 17x13"', label: 'CTX 17×13" Smart DD', footprintM: 0.44, depthFactor: 1.28 },
      { id: 'CTX 6"', label: 'CTX 6" Smart DD', footprintM: 0.16, depthFactor: 0.72 }
    ],
    recommendedSettings: [
      { key: 'Target Separation', value: 'Ferrous-Coin / High Trash', labelAr: 'فصل الأهداف' },
      { key: 'Smartfind 2D', value: 'FE (1–35) / CO (1–50)', labelAr: 'مصفوفة FE-CO' },
      { key: 'GPS FindPoints', value: 'ON (XChange 2)', labelAr: 'نقاط GPS' },
      { key: 'Audio Response', value: 'Long / Normal', labelAr: 'استجابة الصوت' }
    ],
    bridgeModes: ['live_audio', 'gpx_xchange2', 'feco_csv', 'audio_csv'],
    formats: ['Live Audio', '.gpx (XChange 2)', 'FE/CO CSV', 'Audio CSV'],
    typicalAudioFreqHz: 480,
    relativeDepthNoteAr: '0.1 – 1.1 م (دقة عالية في تحديد FE/CO + GPS مدمج)',
    honestNoteAr: 'متوافق بالكامل مع استيراد نقاط FindPoints من برنامج XChange 2 (.gpx) وخرائط FE-CO.',
    fieldTipsAr: 'صدّر مسارك من XChange 2 بصيغة GPX وأسقطه فوق طبقة ERT/GPR داخل wahidgold9 3D.'
  },
  {
    id: 'equinox900',
    name: 'Minelab EQUINOX 900 / 800',
    shortName: 'EQUINOX 900/800',
    technology: 'Multi-IQ (Simultaneous Multi-Frequency)',
    category: 'Multi-IQ',
    defaultCoilId: 'EQX 11"',
    coils: [
      { id: 'EQX 11"', label: 'EQX 11" DD', footprintM: 0.28, depthFactor: 1.0 },
      { id: 'EQX 15x12"', label: 'EQX 15×12" DD', footprintM: 0.40, depthFactor: 1.2 },
      { id: 'EQX 6"', label: 'EQX 6" DD', footprintM: 0.16, depthFactor: 0.72 }
    ],
    recommendedSettings: [
      { key: 'Mode', value: 'Park / Field / Gold 1–2', labelAr: 'الوضع' },
      { key: 'VDI Range', value: '-19 to 99 (EQX 900)', labelAr: 'مدى التعريف' },
      { key: 'Threshold', value: '3–6', labelAr: 'طنين الخلفية' },
      { key: 'Iron Bias', value: '0–2', labelAr: 'انحياز الحديد' }
    ],
    bridgeModes: ['live_audio', 'esp32_wireless', 'feco_csv', 'audio_csv'],
    formats: ['Live Audio', 'FE/CO CSV', 'Audio CSV', '.wg9'],
    typicalAudioFreqHz: 520,
    relativeDepthNoteAr: '0.1 – 0.95 م (ممتاز للمسوحات السريعة والعملات)',
    honestNoteAr: 'مؤشر VDI يوفر فرزاً جيداً للحديد مقابل المعادن غير الحديدية لكنه يتأثر بالعمق وحجم الهدف.',
    fieldTipsAr: 'في وضع Gold 1/2 فعّل Threshold ثابت قبل بدء معايرة الـ 3 ثوانٍ.'
  },
  {
    id: 'xterra_elite',
    name: 'Minelab X-TERRA PRO / ELITE',
    shortName: 'X-TERRA PRO/ELITE',
    technology: 'Pro-Switch / Multi-IQ',
    category: 'Multi-IQ',
    defaultCoilId: 'V12X',
    coils: [
      { id: 'V12X', label: 'V12X (12×9" Elliptical DD)', footprintM: 0.30, depthFactor: 1.0 },
      { id: 'V10X', label: 'V10X (10×7" Elliptical DD)', footprintM: 0.25, depthFactor: 0.90 },
      { id: 'V8X', label: 'V8X (8×5" Elliptical DD)', footprintM: 0.20, depthFactor: 0.78 }
    ],
    recommendedSettings: [
      { key: 'Mode', value: 'Field / Park / Beach', labelAr: 'الوضع' },
      { key: 'Frequency', value: 'Multi-IQ / 10–15 kHz', labelAr: 'التردد' },
      { key: 'All-Metal', value: 'ON أثناء المسح الشبكي', labelAr: 'جميع المعادن' },
      { key: 'Volume', value: '15–18', labelAr: 'الصوت' }
    ],
    bridgeModes: ['live_audio', 'esp32_wireless', 'audio_csv'],
    formats: ['Live Audio', 'Audio CSV', '.wg9'],
    typicalAudioFreqHz: 560,
    relativeDepthNoteAr: '0.05 – 0.85 م',
    honestNoteAr: 'يدعم الجسر الصوتي المباشر لالتقاط شدة الاستجابة فوق المربعات وتكوين خريطة حرارية 2D/3D.',
    fieldTipsAr: 'فعّل وضع All-Metal عند رسم خريطة الشبكة حتى لا تُفقد الأهداف العميقة الخافتة.'
  },
  {
    id: 'gold_monster_1000',
    name: 'Minelab GOLD MONSTER 1000',
    shortName: 'GOLD MONSTER 1000',
    technology: '45 kHz Ultra-High Frequency VLF',
    category: 'VLF',
    defaultCoilId: 'GM 10 (10x6")',
    coils: [
      { id: 'GM 10 (10x6")', label: 'GM 10 (10×6" DD)', footprintM: 0.24, depthFactor: 0.82 },
      { id: 'GM 05 (5")', label: 'GM 05 (5" Round DD)', footprintM: 0.14, depthFactor: 0.65 }
    ],
    recommendedSettings: [
      { key: 'Mode', value: 'Deep All-Metal', labelAr: 'الوضع' },
      { key: 'Sensitivity', value: 'Auto+ / Manual 7–9', labelAr: 'الحساسية' },
      { key: 'Volume', value: '4–5', labelAr: 'الصوت' }
    ],
    bridgeModes: ['live_audio', 'esp32_wireless', 'audio_csv'],
    formats: ['Live Audio', 'Audio CSV', '.wg9'],
    typicalAudioFreqHz: 780,
    relativeDepthNoteAr: '0.05 – 0.55 م (مخصص للشذرات السطحية الدقيقة)',
    honestNoteAr: 'تردده المرتفع (45 kHz) ممتاز للذهب الدقيق لكنه محدود العمق في التربة المتمعدنة الرطبة.',
    fieldTipsAr: 'اضبط الخطوة في جدول المربعات إلى 0.5م لتغطية دقيقة بصحن GM 10 أو GM 05.'
  }
];

export function getMinelabProfile(id: MinelabModelId): MinelabDetectorProfile {
  return MINELAB_PRO_SERIES.find((m) => m.id === id) ?? MINELAB_PRO_SERIES[0];
}
