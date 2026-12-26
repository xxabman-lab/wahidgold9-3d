/**
 * wahidgold9 3D V2.0 — Complete 20-Device World Geophysical Hardware Database
 * Powers the offline Hardware Compatibility Matrix & Radar Buying Advisor.
 */

export interface WorldDeviceSpec {
  id: string;
  rank: number;
  name: string;
  manufacturer: string;
  category: 'GPR' | 'ERT/IP' | 'PI/VLF' | 'MAG' | 'FDEM' | 'GNSS/RTK' | 'SEISMIC';
  isTop4Gpr?: boolean;
  isComparisonRef?: boolean;
  antennaType: string;
  freqOrRange: string;
  scanRatePerSec: string;
  ipRating: string;
  maxDepthM: string;
  formats: string[];
  linkMethod: string;
  terrainBestFor: string;
  honestNoteAr: string;
}

export const WORLD_DEVICES_20: WorldDeviceSpec[] = [
  // Top-4 Priority GPR Radars
  {
    id: 'pulseekko_noggin',
    rank: 1,
    name: 'pulseEKKO® & Noggin®',
    manufacturer: 'Sensors & Software',
    category: 'GPR',
    isTop4Gpr: true,
    antennaType: 'قطبان منفصلان متحركان (True Bistatic)',
    freqOrRange: '12.5 – 1000 MHz',
    scanRatePerSec: 'حتى 1,000+ (Stacking 65,536)',
    ipRating: 'IP65',
    maxDepthM: 'حتى 30+ م (حسب التردد والتربة)',
    formats: ['.DT1', '.HD', 'SEG-Y'],
    linkMethod: 'استيراد مباشر .DT1/.HD + معالج CMP/WARR',
    terrainBestFor: 'الأعماق الكبيرة والكهوف ومعايرة السرعة بـ CMP/WARR',
    honestNoteAr: 'المعيار الأكاديمي الأقوى لدراسة سرعة الموجة والعمق الحقيقي بدقة سنتيمترية.'
  },
  {
    id: 'gssi_sir4000',
    rank: 2,
    name: 'GSSI SIR 4000 / UtilityScan Pro',
    manufacturer: 'GSSI',
    category: 'GPR',
    isTop4Gpr: true,
    antennaType: 'مزدوج التردد 300/800 DF + 3200 MLF',
    freqOrRange: '15 – 2600 MHz',
    scanRatePerSec: 'حتى 4,000 مسحة/ثانية',
    ipRating: 'IP65',
    maxDepthM: '0.2 – 15 م (حسب الهوائي)',
    formats: ['.DZT', '.DZX'],
    linkMethod: 'استيراد .DZT/.DZX + Dual-Freq Split View',
    terrainBestFor: 'أسرع مسح ميداني مزدوج التردد (عمق + دقة سطحية)',
    honestNoteAr: 'سرعة هائلة وعزل ممتاز IP65 مع دعم عجلة القياس وتقارير هندسية فورية.'
  },
  {
    id: 'mala_gx_rta',
    rank: 3,
    name: 'MALÅ GX / ProEx + RTA',
    manufacturer: 'Guideline Geo',
    category: 'GPR',
    isTop4Gpr: true,
    antennaType: 'هوائي ثعباني مرن RTA (Rough Terrain)',
    freqOrRange: '30 / 50 / 100 – 750 MHz',
    scanRatePerSec: 'حتى 2,000 مسحة/ثانية',
    ipRating: 'IP65',
    maxDepthM: '2 – 25 م (حسب التردد)',
    formats: ['.RD3', '.RD7', '.RAD'],
    linkMethod: 'استيراد 16/32-bit + تصحيح طبوغرافي تلقائي',
    terrainBestFor: 'الجبال الصخرية، الغابات، والمنحدرات الوعرة',
    honestNoteAr: 'الأفضل عالمياً في التضاريس الوعرة لأن هوائي RTA ينثني فوق الصخور دون فقد التلامس.'
  },
  {
    id: 'impulseradar_crossover',
    rank: 4,
    name: 'PinPointR / CrossOver',
    manufacturer: 'ImpulseRadar',
    category: 'GPR',
    isTop4Gpr: true,
    antennaType: 'لاسلكي مزدوج القناة (RTS Sampling)',
    freqOrRange: '400/800 MHz و 70–800 MHz',
    scanRatePerSec: 'عالي جداً (Real-Time Sampling)',
    ipRating: 'IP65',
    maxDepthM: '0.5 – 14 م',
    formats: ['.iprb', '.iprh', 'SEG-Y'],
    linkMethod: 'استيراد .iprb/.iprh + Wi-Fi WebSocket + RTK',
    terrainBestFor: 'أفضل قيمة مقابل سعر مع خفة وزن وربط لاسلكي',
    honestNoteAr: 'تقنية RTS الحديثة تعطي نسبة إشارة إلى ضوضاء (SNR) عالية جداً مع حجم مدمج.'
  },
  // Reference comparison device
  {
    id: 'okm_gepard',
    rank: 5,
    name: 'OKM Gepard GPR 3D',
    manufacturer: 'OKM',
    category: 'GPR',
    isComparisonRef: true,
    antennaType: 'هوائي أحادي غير محمي',
    freqOrRange: '60 – 300 MHz',
    scanRatePerSec: '~9 مسحات/ثانية (محدود)',
    ipRating: 'IP20 (غير مقاوم للمطر/الغبار)',
    maxDepthM: 'تقديري 3–12 م (حساس للتشويش)',
    formats: ['CSV', 'RAW Wi-Fi'],
    linkMethod: 'استيراد CSV/Wi-Fi مع توثيق حدود الدقة',
    terrainBestFor: 'هواة / ميزانية محدودة في أراضٍ جافة مفتوحة',
    honestNoteAr: 'مقارنة صادقة: معدل المسح البطيء (9/ث) وعدم حماية الهوائي يجعلان دقته أضعف بكثير من الـ 4 رادارات الرائدة أعلاه.'
  },
  // Rest of the 15 Global Instruments
  { id: 'ids_opera_duo', rank: 6, name: 'Opera Duo & Stream DP', manufacturer: 'IDS GeoRadar', category: 'GPR', antennaType: 'مزدوج/مصفوفة 3D', freqOrRange: '250 / 700 MHz', scanRatePerSec: 'عالي', ipRating: 'IP65', maxDepthM: '8 م', formats: ['.dt', 'SEG-Y'], linkMethod: 'استيراد .dt', terrainBestFor: 'البنية التحتية والخرائط 3D', honestNoteAr: 'ممتاز للشبكات الحضرية.' },
  { id: 'leica_ds2000', rank: 7, name: 'Leica DS2000 / DSX', manufacturer: 'Leica Geosystems', category: 'GPR', antennaType: 'مزدوج التردد', freqOrRange: '250 / 700 MHz', scanRatePerSec: 'عالي', ipRating: 'IP65', maxDepthM: '6 م', formats: ['SEG-Y', 'DXF'], linkMethod: 'استيراد SEG-Y/DXF', terrainBestFor: 'مسح المرافق مع CAD', honestNoteAr: 'تكامل مباشر مع AutoCAD.' },
  { id: 'zond_12e', rank: 8, name: 'Zond-12e / Python-3', manufacturer: 'Radar Systems', category: 'GPR', antennaType: 'منفصل / درون', freqOrRange: '38 – 2000 MHz', scanRatePerSec: 'متوسط-عالٍ', ipRating: 'IP65', maxDepthM: '25 م', formats: ['.sgy', '.prz'], linkMethod: 'استيراد .sgy/.prz', terrainBestFor: 'الجيولوجيا العميقة والدرون', honestNoteAr: 'ممتاز للبحث العميق.' },
  { id: 'us_radar_quantum', rank: 9, name: 'Quantum Imager', manufacturer: 'US Radar', category: 'GPR', antennaType: 'ثلاثي التردد UWB', freqOrRange: '3 Freq UWB', scanRatePerSec: 'عالي', ipRating: 'IP65', maxDepthM: '10 م', formats: ['SEG-Y', 'CSV'], linkMethod: 'استيراد SEG-Y', terrainBestFor: 'كشف الأنابيب والتجاويف', honestNoteAr: 'تغطية طيفية ثلاثية متزامنة.' },
  { id: 'abem_terrameter', rank: 10, name: 'Terrameter LS 2', manufacturer: 'ABEM', category: 'ERT/IP', antennaType: 'أقطاب متعددة 64/128', freqOrRange: 'DC ERT / IP', scanRatePerSec: 'متعدد القنوات', ipRating: 'IP66', maxDepthM: '100+ م', formats: ['.s4k', '.dat'], linkMethod: 'استيراد Res2DInv .dat', terrainBestFor: 'الكهوف العميقة والمياه والتمعدن', honestNoteAr: 'معيار عالمي لمسح المياه والكهوف.' },
  { id: 'iris_syscal', rank: 11, name: 'Syscal Pro', manufacturer: 'IRIS Instruments', category: 'ERT/IP', antennaType: '10 قنوات متزامنة', freqOrRange: 'ERT + IP', scanRatePerSec: '10 قنوات', ipRating: 'IP66', maxDepthM: '100+ م', formats: ['.bin', '.pro', '.dat'], linkMethod: 'استيراد .pro/.dat', terrainBestFor: 'التنقيب عن عروق الكبريتيدات والماء', honestNoteAr: 'دقة ممتازة في قياس IP.' },
  { id: 'agi_supersting', rank: 12, name: 'SuperSting R8', manufacturer: 'AGI', category: 'ERT/IP', antennaType: '8 قنوات ERT/IP', freqOrRange: 'ERT + IP', scanRatePerSec: '8 قنوات', ipRating: 'IP65', maxDepthM: '120+ م', formats: ['.stg', '.dat'], linkMethod: 'استيراد .stg/.dat', terrainBestFor: 'التصوير ثلاثي الأبعاد للمقاومية', honestNoteAr: 'موثوقية عالية في المشاريع الكبرى.' },
  { id: 'lorenz_z2', rank: 13, name: 'Lorenz Deepmax Z2', manufacturer: 'Lorenz Detecting Systems', category: 'PI/VLF', antennaType: 'إطار PI 1×1 – 2×2م', freqOrRange: '6 بوابات تأخير τ', scanRatePerSec: 'مباشر DLOG', ipRating: 'IP54', maxDepthM: '3.5 – 4.5 م (كتل كبيرة)', formats: ['DLOG CSV', '.grd'], linkMethod: 'بث حي Serial/BLE + استيراد', terrainBestFor: 'فرز المعادن الحديدية عن الثمينة', honestNoteAr: 'مثالي لتحديد المعادن داخل الفراغات التي ترصدها ERT/GPR.' },
  { id: 'bartington_grad601', rank: 14, name: 'Grad601-2 Fluxgate', manufacturer: 'Bartington', category: 'MAG', antennaType: 'مغناطيسي مزدوج القطب', freqOrRange: '±1000 nT', scanRatePerSec: 'عالي', ipRating: 'IP65', maxDepthM: '5 – 8 م (حديد/حراري)', formats: ['.xyz', '.csv', '.grd'], linkMethod: 'استيراد XYZ/Surfer GRD', terrainBestFor: 'الآثار والأفران والمدافن المحروقة', honestNoteAr: 'لا يلتقط الذهب النقي غير المغناطيسي بمفرده.' },
  { id: 'geometrics_g858', rank: 15, name: 'G-858 / MagArrow', manufacturer: 'Geometrics', category: 'MAG', antennaType: 'سيزيوم بخاري عالي الحساسية', freqOrRange: '0.01 nT', scanRatePerSec: '10 – 1000 Hz', ipRating: 'IP65', maxDepthM: '15+ م (حديد/جيولوجيا)', formats: ['.xyz', '.mag', '.grd'], linkMethod: 'استيراد XYZ/MAG/GRD', terrainBestFor: 'المسوحات الواسعة والدرون', honestNoteAr: 'حساسية ممتازة للتشكيلات الصخرية والحديدية.' },
  { id: 'sensys_mxpda', rank: 16, name: 'MXPDA / MAGDRONE', manufacturer: 'Sensys', category: 'MAG', antennaType: 'مصفوفة متعددة القنوات', freqOrRange: 'Fluxgate Array', scanRatePerSec: '200 Hz', ipRating: 'IP65', maxDepthM: '10+ م', formats: ['.xyz', '.csv'], linkMethod: 'استيراد XYZ', terrainBestFor: 'تغطية هكتارات يومياً', honestNoteAr: 'مناسب للخرائط الأثرية الكبيرة.' },
  { id: 'cmd_em31', rank: 17, name: 'CMD-Explorer / EM31-MK2', manufacturer: 'GF / Geonics', category: 'FDEM', antennaType: 'توصيلية حثية بدون أوتاد', freqOrRange: 'mS/m (FDEM)', scanRatePerSec: 'سريع جداً', ipRating: 'IP65', maxDepthM: '6 – 12 م', formats: ['CSV (mS/m)'], linkMethod: 'استيراد CSV FDEM', terrainBestFor: 'المياه الجوفية والملوحة والطين', honestNoteAr: 'يمسح المقاومية أثناء المشي دون غرس أوتاد.' },
  { id: 'minelab_gpz7000', rank: 18, name: 'GPZ 7000 / GPX 6000', manufacturer: 'Minelab', category: 'PI/VLF', antennaType: 'ZVT / PI سطحي-متوسط', freqOrRange: 'شذرات الذهب', scanRatePerSec: 'فوري', ipRating: 'مقاوم للرذاذ', maxDepthM: '0.2 – 1.8 م', formats: ['.gpx', '.csv'], linkMethod: 'استيراد GPX Waypoints', terrainBestFor: 'توثيق مواقع الشذرات فوق خريطة 3D', honestNoteAr: 'يصدر مسارات ونقاط GPS كطبقة سطحية مرجعية.' },
  { id: 'emlid_reach_rs3', rank: 19, name: 'Reach RS2+ / RS3', manufacturer: 'Emlid', category: 'GNSS/RTK', antennaType: 'مستقبل RTK متعدد التردد', freqOrRange: 'L1/L2/L5 GNSS', scanRatePerSec: '5 – 10 Hz NMEA', ipRating: 'IP67', maxDepthM: 'تحديد موقع 1–2 سم', formats: ['NMEA', '.nmea'], linkMethod: 'ربط حي BLE/Wi-Fi NMEA', terrainBestFor: 'التموضع السنتيمتري لكل نبضة مسح', honestNoteAr: 'يرفع دقة الدمج بين ERT وGPR وLorenz Z2 بشكل هائل.' },
  { id: 'geometrics_geode', rank: 20, name: 'Geode / SmartSolo (MASW)', manufacturer: 'Geometrics', category: 'SEISMIC', antennaType: 'جيوفونات سيزمية', freqOrRange: 'MASW Vs (m/s)', scanRatePerSec: 'متعدد القنوات', ipRating: 'IP67', maxDepthM: '50+ م', formats: ['SEG-Y', 'CSV Vs'], linkMethod: 'استيراد SEG-Y/CSV', terrainBestFor: 'تأكيد الكهوف العميقة بالتربة الطينية', honestNoteAr: 'السيزمي لا يتأثر بالطين المالح الذي يضعف الرادار.' }
];
