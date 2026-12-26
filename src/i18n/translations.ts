import { LanguageCode, TargetCategory } from '../types/geophysics';

export interface Translations {
  appName: string;
  appSubtitle: string;
  versionBadge: string;
  saveProject: string;
  loadProject: string;
  guidedScan: string;
  hardwareConnect: string;
  features50: string;
  plugins3d4d: string;
  exportReport: string;
  wallpaperBtn: string;
  probeToggle: string;
  mercuryTab: string;
  rocksTab: string;
  offlineReady: string;
  connected: string;
  disconnected: string;
  module1Title: string;
  module2Title: string;
  module3Title: string;
  module4Title: string;
  module5Title: string;
  module6Title: string;
  deviceProfile: string;
  importDropTitle: string;
  importDropSub: string;
  fieldDims: string;
  maxDepth: string;
  activeChannels: string;
  gpsCoords: string;
  coilCalculator: string;
  soilCalibration: string;
  dewowDrift: string;
  despikeHampel: string;
  medianFilter: string;
  destripeZigzag: string;
  kirchhoffMigration: string;
  interpolation: string;
  secGain: string;
  isoThreshold: string;
  ertIterations: string;
  fusionControls: string;
  depthSlice: string;
  sliceX: string;
  sliceY: string;
  measure3D: string;
  camIso: string;
  camTop: string;
  camFront: string;
  camSide: string;
  camReset: string;
  cScanTitle: string;
  bScanTitle: string;
  ertSectionTitle: string;
  vesTitle: string;
  detectedTargets: string;
  confidence: string;
  priority: string;
  dims: string;
  depth: string;
  volume: string;
  surfaceArea: string;
  strikeAngle: string;
  polarity: string;
  fusionConfirmedBadge: string;
  confirmExcavation: string;
  metalDecayTitle: string;
  conductivityIdx: string;
  ferrousIdx: string;
  mineralizationIdx: string;
  plannerTab: string;
  chatTab: string;
  physicsTab: string;
  timeLapse4D: string;
  diffMode: string;
  disclaimerShort: string;
  categories: Record<TargetCategory, string>;
}

export const TRANSLATIONS: Record<LanguageCode, Translations> = {
  ar: {
    appName: 'wahidgold9 3D',
    appSubtitle: 'النظام العالمي الموحّد للمسح الجيوفيزيائي 3D/4D وتحليل المعادن',
    versionBadge: 'v6.2 PRO',
    saveProject: 'حفظ المشروع',
    loadProject: 'فتح',
    guidedScan: 'المسح الموجّه بالذكاء',
    hardwareConnect: 'ربط الأجهزة الحية',
    features50: '102 ميزة',
    plugins3d4d: 'إضافات 3D/4D',
    exportReport: 'تصدير التقرير',
    wallpaperBtn: 'الخلفية',
    probeToggle: 'مجس الفحص (لمس/ماوس)',
    mercuryTab: 'أنواع الزئبق',
    rocksTab: 'الحجارة والصخور',
    offlineReady: 'جاهز دون إنترنت',
    connected: 'متصل',
    disconnected: 'غير متصل',
    module1Title: 'مستورد البيانات الشامل',
    module2Title: 'محرك المعالجة الجيوفيزيائية (DSP)',
    module3Title: 'العارض الحجمي 3D / 4D',
    module4Title: 'مصنّف الأشكال الهندسية (AI)',
    module5Title: 'محلل نوع المعدن ومنحنى التلاشي (PI)',
    module6Title: 'المساعد الذكي للمسح الميداني (AI Co-Pilot)',
    deviceProfile: 'ملف تعريف الجهاز',
    importDropTitle: 'استيراد ملف مسح خام',
    importDropSub: 'CSV, SEG-Y, DZT, RD3, JSON, .wg9, .dat',
    fieldDims: 'أبعاد الميدان',
    maxDepth: 'أقصى عمق معاير',
    activeChannels: 'القنوات الفعّالة',
    gpsCoords: 'إحداثيات GPS',
    coilCalculator: 'حاسبة عمق ملفات Lorenz Z2',
    soilCalibration: 'معايرة التربة وسرعة الموجة',
    dewowDrift: 'إزالة الانجراف (Dewow & Drift)',
    despikeHampel: 'حذف القفزات والمسامير (Hampel Despike)',
    medianFilter: 'الفلتر الوسيط 2D/3D (Median)',
    destripeZigzag: 'إلغاء خطوط الذهاب والإياب (Destripe)',
    kirchhoffMigration: 'هجرة إشارة الرادار (Kirchhoff)',
    interpolation: 'خوارزمية الاستيفاء الرياضي',
    secGain: 'تضخيم الأعماق (SEC/AGC Gain)',
    isoThreshold: 'عتبة عزل المجسمات (Isosurface)',
    ertIterations: 'دورات عكس المقاومية (ERT Inversion)',
    fusionControls: 'أوزان دمج الحساسات و4D',
    depthSlice: 'مقطع العمق (Z)',
    sliceX: 'مقطع طولي (X)',
    sliceY: 'مقطع عرضي (Y)',
    measure3D: 'شريط القياس 3D',
    camIso: 'منظور 3D',
    camTop: 'علوي',
    camFront: 'أمامي',
    camSide: 'جانبي',
    camReset: 'إعادة ضبط',
    cScanTitle: 'خريطة أفقية (C-Scan)',
    bScanTitle: 'رادارغرام عمودي (B-Scan)',
    ertSectionTitle: 'مقطع المقاومية (ERT)',
    vesTitle: 'منحنى السبر الكهربائي (VES)',
    detectedTargets: 'الأهداف المكتشفة',
    confidence: 'نسبة الثقة',
    priority: 'أولوية الحفر',
    dims: 'الأبعاد (ط×ع×إ)',
    depth: 'العمق',
    volume: 'الحجم',
    surfaceArea: 'مساحة السطح',
    strikeAngle: 'زاوية الامتداد',
    polarity: 'القطبية الفيزيائية',
    fusionConfirmedBadge: 'تأكيد مزدوج (ERT + PI)',
    confirmExcavation: 'تأكيد نتيجة الحفر لتدريب الذكاء',
    metalDecayTitle: 'منحنى تلاشي التيارات الدوامية (τ)',
    conductivityIdx: 'مؤشر التوصيلية',
    ferrousIdx: 'مؤشر الحديدية',
    mineralizationIdx: 'مؤشر التمعدن',
    plannerTab: 'مخطط المسح',
    chatTab: 'المستشار الذكي',
    physicsTab: 'المرجع العلمي',
    timeLapse4D: 'الزمن الرابع (4D Time-Lapse)',
    diffMode: 'عرض الفرق الزمني',
    disclaimerShort: 'تحليل احتمالي مبني على الفيزياء الجيوفيزيائية الفعلية وليس تخميناً قطعياً.',
    categories: {
      chamber: 'غرفة / سرداب / كهف',
      tomb: 'قبر / مدفن أثري',
      pipe: 'أنبوب / قناة ممتدة',
      metal_box: 'صندوق / كتلة معدنية مركّزة',
      water: 'تجمع مياه جوفية / طبقة مائية',
      mineral_vein: 'عرق كوارتز / تمعدن كبريتيدي',
      boulder_trash: 'صخرة / نفايات حديدية سطحية'
    }
  },
  en: {
    appName: 'wahidgold9 3D',
    appSubtitle: 'Universal 3D/4D Geophysical Subsurface Imaging & Metal Fusion Suite',
    versionBadge: 'v6.2 PRO',
    saveProject: 'Save',
    loadProject: 'Open',
    guidedScan: 'AI Guided Scan',
    hardwareConnect: 'Live Hardware',
    features50: '102 Features',
    plugins3d4d: '3D/4D Plugins',
    exportReport: 'Export Report',
    wallpaperBtn: 'Background',
    probeToggle: 'Live Probe (Hover/Touch)',
    mercuryTab: 'Mercury Types',
    rocksTab: 'Rocks & Gems',
    offlineReady: 'Offline Ready',
    connected: 'Connected',
    disconnected: 'Offline',
    module1Title: 'Universal Data Ingestion',
    module2Title: 'Geophysical DSP Engine',
    module3Title: '3D / 4D Volumetric Viewport',
    module4Title: 'AI 3D Target Classifier',
    module5Title: 'Metal Decay Signature (PI)',
    module6Title: 'AI Field Scan Co-Pilot',
    deviceProfile: 'Hardware Profile',
    importDropTitle: 'Import Raw Survey File',
    importDropSub: 'CSV, SEG-Y, DZT, RD3, JSON, .wg9, .dat',
    fieldDims: 'Grid Bounds',
    maxDepth: 'Calibrated Max Depth',
    activeChannels: 'Active Channels',
    gpsCoords: 'GPS Origin',
    coilCalculator: 'Lorenz Z2 Coil Depth Estimator',
    soilCalibration: 'Soil Velocity Calibration',
    dewowDrift: 'Dewow & Drift Removal',
    despikeHampel: 'Hampel Despike (Nails/Jitter)',
    medianFilter: 'Median Filter 2D/3D',
    destripeZigzag: 'Zig-Zag Destriping',
    kirchhoffMigration: 'Kirchhoff GPR Migration',
    interpolation: 'Interpolation Method',
    secGain: 'SEC / AGC Depth Gain',
    isoThreshold: 'Isosurface Threshold',
    ertIterations: 'ERT Inversion Iterations',
    fusionControls: 'Sensor Fusion & 4D Controls',
    depthSlice: 'Depth Slice (Z)',
    sliceX: 'Inline Slice (X)',
    sliceY: 'Crossline Slice (Y)',
    measure3D: '3D Tape Measure',
    camIso: '3D ISO',
    camTop: 'Top',
    camFront: 'Front',
    camSide: 'Side',
    camReset: 'Reset',
    cScanTitle: '2D C-Scan (Horizontal)',
    bScanTitle: '2D B-Scan (Radargram)',
    ertSectionTitle: 'ERT Resistivity Section',
    vesTitle: 'VES Sounding Curve',
    detectedTargets: 'Detected Targets',
    confidence: 'Confidence',
    priority: 'Dig Priority',
    dims: 'Dimensions (L×W×H)',
    depth: 'Depth',
    volume: 'Volume',
    surfaceArea: 'Surface Area',
    strikeAngle: 'Strike Azimuth',
    polarity: 'Physical Polarity',
    fusionConfirmedBadge: 'Dual Confirmed (ERT+PI)',
    confirmExcavation: 'Confirm Dig Result (Train AI)',
    metalDecayTitle: 'Eddy-Current Decay Curve (τ)',
    conductivityIdx: 'Conductivity Index',
    ferrousIdx: 'Ferrous Index',
    mineralizationIdx: 'Mineralization Index',
    plannerTab: 'Scan Planner',
    chatTab: 'AI Advisor',
    physicsTab: 'Physics Guide',
    timeLapse4D: '4D Time-Lapse',
    diffMode: 'Delta Diff Mode',
    disclaimerShort: 'Probabilistic physics-based interpretation — never fabricated certainty.',
    categories: {
      chamber: 'Chamber / Vault / Cave',
      tomb: 'Tomb / Burial Cavity',
      pipe: 'Pipe / Conduit / Tunnel',
      metal_box: 'Compact Metal Cache / Box',
      water: 'Groundwater Aquifer / Lens',
      mineral_vein: 'Quartz / Sulfide Mineral Vein',
      boulder_trash: 'Boulder / Surface Ferrous Trash'
    }
  },
  fr: {
    appName: 'wahidgold9 3D',
    appSubtitle: 'Plateforme Universelle d’Imagerie Géophysique 3D/4D & Fusion Métaux',
    versionBadge: 'v6.2 PRO',
    saveProject: 'Enregistrer',
    loadProject: 'Ouvrir',
    guidedScan: 'Scan Guidé IA',
    hardwareConnect: 'Matériel Direct',
    features50: '102 Fonctions',
    plugins3d4d: 'Modules 3D/4D',
    exportReport: 'Exporter Rapport',
    wallpaperBtn: 'Fond',
    probeToggle: 'Sonde Active (Tactile/Souris)',
    mercuryTab: 'Types Mercure',
    rocksTab: 'Roches & Gemmes',
    offlineReady: 'Hors-ligne Prêt',
    connected: 'Connecté',
    disconnected: 'Déconnecté',
    module1Title: 'Importation Universelle',
    module2Title: 'Moteur DSP Géophysique',
    module3Title: 'Visionneuse 3D / 4D',
    module4Title: 'Classificateur 3D (IA)',
    module5Title: 'Analyse Signature Métal (PI)',
    module6Title: 'Co-Pilote Terrain IA',
    deviceProfile: 'Profil Matériel',
    importDropTitle: 'Importer un fichier brut',
    importDropSub: 'CSV, SEG-Y, DZT, RD3, JSON, .wg9, .dat',
    fieldDims: 'Dimensions Grille',
    maxDepth: 'Profondeur Max',
    activeChannels: 'Canaux Actifs',
    gpsCoords: 'Origine GPS',
    coilCalculator: 'Estimateur Profondeur Lorenz Z2',
    soilCalibration: 'Vitesse & Type de Sol',
    dewowDrift: 'Suppression Dérive (Dewow)',
    despikeHampel: 'Filtre Anti-Pics (Hampel)',
    medianFilter: 'Filtre Médian 2D/3D',
    destripeZigzag: 'Correction Zig-Zag',
    kirchhoffMigration: 'Migration Kirchhoff GPR',
    interpolation: 'Interpolation',
    secGain: 'Gain Profondeur (SEC/AGC)',
    isoThreshold: 'Seuil Isosurface',
    ertIterations: 'Itérations Inversion ERT',
    fusionControls: 'Fusion Capteurs & 4D',
    depthSlice: 'Coupe Profondeur (Z)',
    sliceX: 'Coupe X',
    sliceY: 'Coupe Y',
    measure3D: 'Mesure 3D',
    camIso: 'Vue 3D',
    camTop: 'Dessus',
    camFront: 'Face',
    camSide: 'Côté',
    camReset: 'Réinit.',
    cScanTitle: 'C-Scan 2D (Horizontal)',
    bScanTitle: 'B-Scan 2D (Radargramme)',
    ertSectionTitle: 'Section Résistivité ERT',
    vesTitle: 'Courbe Sondage VES',
    detectedTargets: 'Cibles Détectées',
    confidence: 'Confiance',
    priority: 'Priorité',
    dims: 'Dimensions (L×l×H)',
    depth: 'Profondeur',
    volume: 'Volume',
    surfaceArea: 'Surface',
    strikeAngle: 'Azimut',
    polarity: 'Polarité Physique',
    fusionConfirmedBadge: 'Double Confirmé (ERT+PI)',
    confirmExcavation: 'Valider Fouille (Entraîner IA)',
    metalDecayTitle: 'Courbe de Décroissance (τ)',
    conductivityIdx: 'Indice Conductivité',
    ferrousIdx: 'Indice Ferreux',
    mineralizationIdx: 'Minéralisation',
    plannerTab: 'Plan de Scan',
    chatTab: 'Conseiller IA',
    physicsTab: 'Guide Physique',
    timeLapse4D: '4D Temporel',
    diffMode: 'Mode Différence',
    disclaimerShort: 'Interprétation probabiliste fondée sur la physique réelle.',
    categories: {
      chamber: 'Chambre / Caveau / Grotte',
      tomb: 'Tombe / Sépulture',
      pipe: 'Conduite / Tunnel',
      metal_box: 'Coffre / Masse Métallique',
      water: 'Nappe Phréatique / Eau',
      mineral_vein: 'Veine Quartz / Sulfures',
      boulder_trash: 'Roche / Déchet Ferreux'
    }
  }
};
