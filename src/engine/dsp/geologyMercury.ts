import {
  LiveProbeReading,
  MercuryMatch,
  RockStoneMatch,
  Target3D,
  VoxelGrid3D
} from '../../types/geophysics';
import { analyzeLorenzDecay, synthesizeLorenzChannels } from './metalDecay';

/**
 * Scientifically Rigorous Geology, Gemstone Host-Rock, Mercury Varieties,
 * and Live Subsurface Voxel Probe Engine.
 *
 * Physics Honesty Guarantee:
 * - Pure gemstones (diamond, emerald, ruby, sapphire) are electrical insulators
 *   and CANNOT be detected directly by metal detectors. Geophysics identifies their
 *   real host rock formations (pegmatite, kimberlite, quartz veins, crystal geodes).
 * - Real mercury occurs in nature as Cinnabar (α-HgS, red mercury sulfide),
 *   Metacinnabar (β-HgS), native liquid Hg⁰, natural Ag/Au amalgams, and Calomel (Hg₂Cl₂).
 *   So-called mythical "Red Mercury" is explicitly marked verifiable: false with 0%.
 */

export interface GeophysicalPointMetrics {
  resistivityOhmM: number;
  ipMvv: number;        // Induced Polarization chargeability (0..60 mV/V)
  metalVal: number;     // 0..1 normalized PI/VLF metal signal
  ferrousFrac: number;  // 0..1 ferrous response fraction
  voidVal: number;      // 0..1 air/void indicator
  waterVal: number;     // 0..1 conductive aquifer indicator
}

interface RockSpec extends Omit<RockStoneMatch, 'matchPct'> {
  logRhoCenter: number;
  logRhoSigma: number;
  ipCenter: number;
  ipSigma: number;
  metalWeight: number;
  ferrousTarget: number;
  voidBonus: number;
  waterBonus: number;
}

const ROCK_SPECS: RockSpec[] = [
  {
    id: 'quartz_vein',
    nameAr: 'عرق كوارتز حامل للذهب / التمعدن',
    nameEn: 'Gold-Bearing Quartz Vein',
    gemstoneHostsAr: 'ذهب حر، أميثيست، كوارتز صافي، كبريتيدات مصاحبة',
    resistivityRange: '500 – 4,000 Ω·m',
    permittivityEr: '4.5 – 5.2',
    velocityMPerNs: 0.135,
    ipRange: '12 – 45 mV/V',
    magneticClass: 'غير مغناطيسي (يزداد مع البيريت/البيروتيت)',
    noteAr: 'يتسم الكوارتز بمقاومية عالية، وعندما يصاحبه كبريتيد البيريت يرفع إشارة الاستقطاب المستحث IP بوضوح.',
    logRhoCenter: 3.05,
    logRhoSigma: 0.58,
    ipCenter: 22,
    ipSigma: 14,
    metalWeight: 0.25,
    ferrousTarget: 0.2,
    voidBonus: 0,
    waterBonus: 0
  },
  {
    id: 'pegmatite',
    nameAr: 'بغماتيت (حاضن الأحجار الكريمة)',
    nameEn: 'Gem-Bearing Pegmatite',
    gemstoneHostsAr: 'زمرد، تورمالين، أكوامارين، توباز، كوارتز، ميكا',
    resistivityRange: '800 – 6,000 Ω·m',
    permittivityEr: '5.0 – 6.5',
    velocityMPerNs: 0.125,
    ipRange: '2 – 12 mV/V',
    magneticClass: 'ضعيف جداً / غير مغناطيسي',
    noteAr: 'الأحجار الكريمة عازلة كهربائياً، لذا نرصد جيوب البغماتيت عالية المقاومية المحاطة بصخور أقل مقاومية.',
    logRhoCenter: 3.25,
    logRhoSigma: 0.55,
    ipCenter: 6,
    ipSigma: 7,
    metalWeight: -0.25,
    ferrousTarget: 0.1,
    voidBonus: 0.2,
    waterBonus: -0.35
  },
  {
    id: 'kimberlite',
    nameAr: 'كيمبرلايت / أنبوب بركاني (حاضن الألماس)',
    nameEn: 'Kimberlite Pipe (Diamond Host)',
    gemstoneHostsAr: 'ألماس (مضيف جيولوجي)، غارنيت، إلمنيت، أوليفين',
    resistivityRange: '30 – 180 Ω·m',
    permittivityEr: '7.5 – 11',
    velocityMPerNs: 0.098,
    ipRange: '5 – 18 mV/V',
    magneticClass: 'مغناطيسي متوسط (إلمنيت/ماغنيتايت)',
    noteAr: 'لا يُكشف الألماس مباشرة، بل يُستدل على أنابيب الكيمبرلايت المتآكلة كشذوذ منخفض المقاومية مع بصمة مغناطيسية.',
    logRhoCenter: 1.95,
    logRhoSigma: 0.42,
    ipCenter: 11,
    ipSigma: 8,
    metalWeight: 0.15,
    ferrousTarget: 0.52,
    voidBonus: -0.25,
    waterBonus: 0.2
  },
  {
    id: 'karst_limestone',
    nameAr: 'حجر جيري / دولوميت متكهّف',
    nameEn: 'Karst Limestone / Dolomite',
    gemstoneHostsAr: 'كالسيت، فلوريت، مغارات وكهوف طبيعية',
    resistivityRange: '300 – 3,500 Ω·m',
    permittivityEr: '6.0 – 8.5',
    velocityMPerNs: 0.11,
    ipRange: '1 – 6 mV/V',
    magneticClass: 'غير مغناطيسي',
    noteAr: 'بيئة مثالية لتشكل الغرف والكهوف الجيرية عالية المقاومية، وتحتها قد تتجمع المياه الجوفية.',
    logRhoCenter: 2.85,
    logRhoSigma: 0.55,
    ipCenter: 3,
    ipSigma: 5,
    metalWeight: -0.2,
    ferrousTarget: 0.1,
    voidBonus: 0.42,
    waterBonus: 0
  },
  {
    id: 'basalt_blacksand',
    nameAr: 'بازلت / رمل أسود مغناطيسي',
    nameEn: 'Basalt / Magnetite Black Sand',
    gemstoneHostsAr: 'زبرجد (Peridot)، ياقوت بازلتي، ماغنيتايت',
    resistivityRange: '200 – 1,800 Ω·m',
    permittivityEr: '8.0 – 12.0',
    velocityMPerNs: 0.09,
    ipRange: '4 – 14 mV/V',
    magneticClass: 'مغناطيسي مرتفع جداً',
    noteAr: 'يسبب تشويشاً أرضياً مرتفعاً لأجهزة الحث النبضي ويتطلب موازنة أرضية Ground Balance دقيقة.',
    logRhoCenter: 2.65,
    logRhoSigma: 0.5,
    ipCenter: 8,
    ipSigma: 7,
    metalWeight: 0.18,
    ferrousTarget: 0.72,
    voidBonus: -0.15,
    waterBonus: -0.2
  },
  {
    id: 'granite',
    nameAr: 'غرانيت صلب (صخر قاعدي)',
    nameEn: 'Granite Bedrock',
    gemstoneHostsAr: 'كوارتز دخاني، فيلدسبار، توباز، عروق قزدير/ذهب',
    resistivityRange: '1,200 – 12,000 Ω·m',
    permittivityEr: '5.0 – 6.0',
    velocityMPerNs: 0.125,
    ipRange: '1 – 5 mV/V',
    magneticClass: 'ضعيف',
    noteAr: 'مقاومية عالية جداً ومتجانسة تمثل الصخر الأساس الصلب تحت طبقة التربة الرسوبية.',
    logRhoCenter: 3.55,
    logRhoSigma: 0.58,
    ipCenter: 3,
    ipSigma: 4,
    metalWeight: -0.3,
    ferrousTarget: 0.15,
    voidBonus: 0.15,
    waterBonus: -0.4
  },
  {
    id: 'alluvial_sand',
    nameAr: 'حجر رملي / حصى وديان (تربة غرينية)',
    nameEn: 'Alluvial Sandstone / Placer Gravel',
    gemstoneHostsAr: 'شذرات ذهب غريني، عقيق، ياقوت منقول، زركون',
    resistivityRange: '80 – 500 Ω·m',
    permittivityEr: '4.0 – 7.5',
    velocityMPerNs: 0.115,
    ipRange: '1 – 7 mV/V',
    magneticClass: 'ضعيف إلى متوسط',
    noteAr: 'الرواسب الغرينية في مجاري الأودية القديمة تُعد أهم بيئات الذهب المنقول والأحجار شبه الكريمة.',
    logRhoCenter: 2.2,
    logRhoSigma: 0.42,
    ipCenter: 3,
    ipSigma: 5,
    metalWeight: 0,
    ferrousTarget: 0.25,
    voidBonus: -0.15,
    waterBonus: 0.05
  },
  {
    id: 'clay_shale',
    nameAr: 'طين رطب / سجيل موصل',
    nameEn: 'Wet Clay / Conductive Shale',
    gemstoneHostsAr: 'غير حاضن للأحجار الكريمة الصلبة (عازل مائي)',
    resistivityRange: '5 – 45 Ω·m',
    permittivityEr: '15 – 30',
    velocityMPerNs: 0.06,
    ipRange: '2 – 10 mV/V',
    magneticClass: 'غير مغناطيسي',
    noteAr: 'يمتص إشارة الرادار الأرضي بسرعة ويخفض عمق الاختراق؛ المقاومية المنخفضة تشبه طبقة المياه الجوفية.',
    logRhoCenter: 1.4,
    logRhoSigma: 0.36,
    ipCenter: 5,
    ipSigma: 6,
    metalWeight: -0.25,
    ferrousTarget: 0.15,
    voidBonus: -0.5,
    waterBonus: 0.45
  },
  {
    id: 'sulfide_ore',
    nameAr: 'خام كبريتيدات هيدروثرمالي (بيريت/غاليينا/زنجفر)',
    nameEn: 'Hydrothermal Sulfide Ore',
    gemstoneHostsAr: 'ذهب كبريتيدي، فضة، نحاس، زنجفر HgS',
    resistivityRange: '15 – 300 Ω·m',
    permittivityEr: '8.0 – 18.0',
    velocityMPerNs: 0.082,
    ipRange: '18 – 60 mV/V',
    magneticClass: 'متغير (مرتفع مع البيروتيت)',
    noteAr: 'أقوى مؤشر لاستكشاف العروق المعدنية الحاملة للذهب والزنجفر الطبيعي عبر ارتفاع حاد في IP.',
    logRhoCenter: 2.0,
    logRhoSigma: 0.55,
    ipCenter: 32,
    ipSigma: 13,
    metalWeight: 0.35,
    ferrousTarget: 0.32,
    voidBonus: -0.2,
    waterBonus: 0
  },
  {
    id: 'iron_meteorite',
    nameAr: 'نيزك حديدي / صخر غني بالحديد',
    nameEn: 'Iron / Stony-Iron Meteorite',
    gemstoneHostsAr: 'حديد-نيكل (Fe-Ni)، أوليفين (Pallasite)',
    resistivityRange: '1 – 150 Ω·m',
    permittivityEr: '10 – 40',
    velocityMPerNs: 0.07,
    ipRange: '15 – 55 mV/V',
    magneticClass: 'مغناطيسي فائق (Ferrous)',
    noteAr: 'إشارة معدنية حادة ومركزة مع نسبة حديدية مرتفعة جداً وتلاشي تيارات دوامية سريع.',
    logRhoCenter: 1.8,
    logRhoSigma: 0.65,
    ipCenter: 26,
    ipSigma: 16,
    metalWeight: 0.55,
    ferrousTarget: 0.88,
    voidBonus: -0.2,
    waterBonus: -0.3
  },
  {
    id: 'crystal_geode',
    nameAr: 'جيود بلوري / تجويف معدني مبطن',
    nameEn: 'Crystal Geode / Cavity',
    gemstoneHostsAr: 'أميثيست، كوارتز، أوبال، عقيق مجوّف',
    resistivityRange: '900 – 8,000 Ω·m',
    permittivityEr: '3.0 – 5.5',
    velocityMPerNs: 0.145,
    ipRange: '1 – 8 mV/V',
    magneticClass: 'غير مغناطيسي',
    noteAr: 'فراغ مغلق صغير أو متوسط يرفع المقاومية الكهربائية ويُظهر انعكاس طور هوائي واضحاً في GPR.',
    logRhoCenter: 3.3,
    logRhoSigma: 0.48,
    ipCenter: 4,
    ipSigma: 5,
    metalWeight: -0.15,
    ferrousTarget: 0.08,
    voidBonus: 0.55,
    waterBonus: -0.35
  }
];

export const ROCK_STONE_DATABASE: RockStoneMatch[] = ROCK_SPECS.map((s) => ({
  id: s.id,
  nameAr: s.nameAr,
  nameEn: s.nameEn,
  gemstoneHostsAr: s.gemstoneHostsAr,
  matchPct: 0,
  resistivityRange: s.resistivityRange,
  permittivityEr: s.permittivityEr,
  velocityMPerNs: s.velocityMPerNs,
  ipRange: s.ipRange,
  magneticClass: s.magneticClass,
  noteAr: s.noteAr
}));

export const MERCURY_DATABASE: MercuryMatch[] = [
  {
    id: 'cinnabar',
    nameAr: 'الزنجفر الطبيعي (خام الزئبق الأحمر)',
    nameEn: 'Cinnabar (Red Mercury Sulfide)',
    formula: 'α-HgS',
    physicalType: 'sulfide_red',
    matchPct: 0,
    verifiable: true,
    resistivityRange: '120 – 1,500 Ω·m',
    ipRange: '18 – 55 mV/V',
    densityGcm3: '8.1 g/cm³',
    noteAr: 'المعدن الأحمر الحقيقي الوحيد المرتبط بالزئبق طبيعياً؛ يُستدل على بيئته عبر عروق الكبريتيدات وارتفاع IP مع تحليل مخبري.'
  },
  {
    id: 'native_hg',
    nameAr: 'الزئبق المعدني السائل الطبيعي',
    nameEn: 'Native Liquid Mercury',
    formula: 'Hg⁰',
    physicalType: 'metallic',
    matchPct: 0,
    verifiable: true,
    resistivityRange: '0.000096 Ω·m (موصل)',
    ipRange: '20 – 60 mV/V',
    densityGcm3: '13.53 g/cm³',
    noteAr: 'معدن سائل غير مغناطيسي عالي الكثافة والتوصيلية؛ في الكاشف النبضي يعطي إشارة غير حديدية مشابهة لمعادن أخرى حسب الحجم.'
  },
  {
    id: 'metacinnabar',
    nameAr: 'الميتاسينابار (كبريتيد الزئبق الأسود)',
    nameEn: 'Metacinnabar (Black Sulfide)',
    formula: 'β-HgS',
    physicalType: 'sulfide_black',
    matchPct: 0,
    verifiable: true,
    resistivityRange: '10 – 400 Ω·m',
    ipRange: '16 – 50 mV/V',
    densityGcm3: '7.7 g/cm³',
    noteAr: 'معدن كبريتيدي داكن يرافق الزنجفر في العروق الحرارية المائية ويظهر غالباً بشذوذ IP مرتفع.'
  },
  {
    id: 'amalgam',
    nameAr: 'ملغم طبيعي (زئبق مع فضة أو ذهب)',
    nameEn: 'Natural Ag/Au-Hg Amalgam',
    formula: 'Ag₂Hg₃ / Au-Hg',
    physicalType: 'amalgam',
    matchPct: 0,
    verifiable: true,
    resistivityRange: 'موصل معدني عالٍ',
    ipRange: '15 – 48 mV/V',
    densityGcm3: '13.7 – 15.5 g/cm³',
    noteAr: 'سبائك طبيعية عالية التوصيلية تظهر في أجهزة الحث النبضي Lorenz Z2 كمعدن غير حديدي بطيء التلاشي.'
  },
  {
    id: 'calomel',
    nameAr: 'الكالوميل (كلوريد الزئبق الثانوي)',
    nameEn: 'Calomel (Mercury Chloride)',
    formula: 'Hg₂Cl₂',
    physicalType: 'chloride',
    matchPct: 0,
    verifiable: true,
    resistivityRange: '600 – 4,500 Ω·m',
    ipRange: '3 – 12 mV/V',
    densityGcm3: '7.16 g/cm³',
    noteAr: 'يتشكل كمعدن أكسدة ثانوي في قمم رواسب الزنجفر؛ عازل كهربائياً نسبياً لذا يُرصد من خلال الصخور الحاضنة.'
  },
  {
    id: 'mythical_red_mercury',
    nameAr: 'الزئبق الأحمر السائل (المزعوم)',
    nameEn: 'Mythical "Red Mercury"',
    formula: 'غير موجود علمياً',
    physicalType: 'myth',
    matchPct: 0,
    verifiable: false,
    resistivityRange: 'N/A',
    ipRange: 'N/A',
    densityGcm3: 'N/A',
    noteAr: 'تنبيه علمي صادق: لا يوجد فيزيائياً أو كيميائياً مادة تُسمى "الزئبق الأحمر السائل" يمكن لأي كاشف أو رادار رصدها. تحقق دائماً من خام الزنجفر الطبيعي (α-HgS) مخبرياً.'
  }
];

function gaussian(x: number, mu: number, sigma: number): number {
  const z = (x - mu) / Math.max(1e-4, sigma);
  return Math.exp(-0.5 * z * z);
}

/**
 * Evaluates physical compatibility (%) for all 11 real geological formations & gemstone hosts.
 */
export function analyzeRocksAndStones(m: GeophysicalPointMetrics): RockStoneMatch[] {
  const logRho = Math.log10(Math.max(1, m.resistivityOhmM));

  const scored = ROCK_SPECS.map((s) => {
    const rhoScore = gaussian(logRho, s.logRhoCenter, s.logRhoSigma);
    const ipScore = gaussian(m.ipMvv, s.ipCenter, s.ipSigma);
    const feScore = 1 - Math.abs(m.ferrousFrac - s.ferrousTarget);
    let raw = rhoScore * 0.48 + ipScore * 0.28 + feScore * 0.14;
    raw += s.metalWeight * m.metalVal * 0.35;
    raw += s.voidBonus * m.voidVal * 0.35;
    raw += s.waterBonus * m.waterVal * 0.4;
    const matchPct = Math.round(Math.min(92, Math.max(6, raw * 92)));
    return {
      id: s.id,
      nameAr: s.nameAr,
      nameEn: s.nameEn,
      gemstoneHostsAr: s.gemstoneHostsAr,
      matchPct,
      resistivityRange: s.resistivityRange,
      permittivityEr: s.permittivityEr,
      velocityMPerNs: s.velocityMPerNs,
      ipRange: s.ipRange,
      magneticClass: s.magneticClass,
      noteAr: s.noteAr
    };
  });

  scored.sort((a, b) => b.matchPct - a.matchPct);
  return scored;
}

/**
 * Evaluates geophysical compatibility (%) for all real mercury varieties.
 * Mythical "Red Mercury" ALWAYS returns verifiable: false and matchPct: 0.
 */
export function analyzeMercuryVarieties(m: GeophysicalPointMetrics): MercuryMatch[] {
  const logRho = Math.log10(Math.max(1, m.resistivityOhmM));
  const nonFerrous = Math.max(0, 1 - m.ferrousFrac);

  const result = MERCURY_DATABASE.map((entry) => {
    if (!entry.verifiable || entry.physicalType === 'myth') {
      return { ...entry, matchPct: 0 };
    }

    let raw = 0;
    if (entry.id === 'cinnabar') {
      // α-HgS red mercury sulfide host: elevated IP + moderate-to-high resistivity
      raw =
        gaussian(m.ipMvv, 30, 16) * 0.56 +
        gaussian(logRho, 2.55, 0.55) * 0.3 +
        nonFerrous * 0.14;
    } else if (entry.id === 'metacinnabar') {
      // β-HgS black sulfide: lower resistivity + high IP
      raw =
        gaussian(m.ipMvv, 28, 15) * 0.52 +
        gaussian(logRho, 1.9, 0.55) * 0.36 +
        (1 - m.voidVal) * 0.12;
    } else if (entry.id === 'native_hg') {
      // Liquid metallic Hg0: strong non-ferrous metal + low ferrous
      raw = m.metalVal * nonFerrous * 0.72 + gaussian(m.ipMvv, 26, 18) * 0.22;
    } else if (entry.id === 'amalgam') {
      // Ag/Au-Hg amalgam: high non-ferrous conductor + moderate IP
      raw = m.metalVal * nonFerrous * 0.68 + gaussian(m.ipMvv, 24, 18) * 0.24;
    } else if (entry.id === 'calomel') {
      // Hg2Cl2 chloride oxidation zone: high resistivity, low IP
      raw =
        gaussian(logRho, 3.1, 0.5) * 0.55 +
        gaussian(m.ipMvv, 6, 8) * 0.32 +
        m.voidVal * 0.13;
    }

    // Honest ceiling: indirect geophysics never declares 100% mineral identity
    const matchPct = Math.round(Math.min(78, Math.max(4, raw * 82)));
    return { ...entry, matchPct };
  });

  // Sort verifiable varieties descending while keeping mythical alert at the bottom
  const real = result.filter((r) => r.verifiable).sort((a, b) => b.matchPct - a.matchPct);
  const myth = result.filter((r) => !r.verifiable);
  return [...real, ...myth];
}

function trilinearSample(
  field: Float32Array,
  nx: number,
  ny: number,
  nz: number,
  gx: number,
  gy: number,
  gz: number
): number {
  const fx = Math.min(nx - 1, Math.max(0, gx));
  const fy = Math.min(ny - 1, Math.max(0, gy));
  const fz = Math.min(nz - 1, Math.max(0, gz));
  const x0 = Math.floor(fx), x1 = Math.min(nx - 1, x0 + 1);
  const y0 = Math.floor(fy), y1 = Math.min(ny - 1, y0 + 1);
  const z0 = Math.floor(fz), z1 = Math.min(nz - 1, z0 + 1);
  const tx = fx - x0, ty = fy - y0, tz = fz - z0;

  const at = (x: number, y: number, z: number) => field[z * nx * ny + y * nx + x];
  const c000 = at(x0, y0, z0), c100 = at(x1, y0, z0);
  const c010 = at(x0, y1, z0), c110 = at(x1, y1, z0);
  const c001 = at(x0, y0, z1), c101 = at(x1, y0, z1);
  const c011 = at(x0, y1, z1), c111 = at(x1, y1, z1);

  const c00 = c000 * (1 - tx) + c100 * tx;
  const c10 = c010 * (1 - tx) + c110 * tx;
  const c01 = c001 * (1 - tx) + c101 * tx;
  const c11 = c011 * (1 - tx) + c111 * tx;
  const c0 = c00 * (1 - ty) + c10 * ty;
  const c1 = c01 * (1 - ty) + c11 * ty;
  return c0 * (1 - tz) + c1 * tz;
}

/**
 * Inspects an exact subsurface 3D coordinate (x, y, depthM) under mouse hover or finger touch.
 */
export function inspectVoxelPoint(
  grid: VoxelGrid3D,
  targets: Target3D[],
  xM: number,
  yM: number,
  depthM: number,
  source: LiveProbeReading['source'],
  screenX: number,
  screenY: number
): LiveProbeReading {
  const cx = Math.min(grid.sizeX, Math.max(0, xM));
  const cy = Math.min(grid.sizeY, Math.max(0, yM));
  const cz = Math.min(grid.sizeZ, Math.max(0, depthM));

  const gx = (cx / Math.max(0.01, grid.sizeX)) * (grid.nx - 1);
  const gy = (cy / Math.max(0.01, grid.sizeY)) * (grid.ny - 1);
  const gz = (cz / Math.max(0.01, grid.sizeZ)) * (grid.nz - 1);

  const voidVal = trilinearSample(grid.voidField, grid.nx, grid.ny, grid.nz, gx, gy, gz);
  const metalVal = trilinearSample(grid.metalField, grid.nx, grid.ny, grid.nz, gx, gy, gz);
  const ferrousFrac = trilinearSample(grid.ferrousField, grid.nx, grid.ny, grid.nz, gx, gy, gz);
  const ipVal = trilinearSample(grid.ipField, grid.nx, grid.ny, grid.nz, gx, gy, gz);
  const waterVal = trilinearSample(grid.waterField, grid.nx, grid.ny, grid.nz, gx, gy, gz);
  const resistivityOhmM = Math.round(
    trilinearSample(grid.resistivityOhmM, grid.nx, grid.ny, grid.nz, gx, gy, gz)
  );
  const ipMvv = Number((ipVal * 45).toFixed(1));

  const metrics: GeophysicalPointMetrics = {
    resistivityOhmM,
    ipMvv,
    metalVal,
    ferrousFrac,
    voidVal,
    waterVal
  };

  const allRocks = analyzeRocksAndStones(metrics);
  const allMercury = analyzeMercuryVarieties(metrics);

  // Locate enclosing or nearest Target3D
  let nearest: Target3D | null = null;
  let bestDist = Infinity;
  for (const tg of targets) {
    const inside =
      cx >= tg.bbox.minX - 0.3 &&
      cx <= tg.bbox.maxX + 0.3 &&
      cy >= tg.bbox.minY - 0.3 &&
      cy <= tg.bbox.maxY + 0.3 &&
      cz >= tg.bbox.minZ - 0.3 &&
      cz <= tg.bbox.maxZ + 0.3;
    const d = Math.hypot(cx - tg.centroid.x, cy - tg.centroid.y, cz - tg.centroid.z);
    if (inside && (!nearest || d < bestDist)) {
      nearest = tg;
      bestDist = d * 0.1;
    } else if (!nearest && d < 2.1 && d < bestDist) {
      nearest = tg;
      bestDist = d;
    }
  }

  // Honest metal summary
  let topMetalNameAr = 'لا توجد إشارة معدنية قوية';
  let topMetalPct = 0;
  let metalSummaryAr = 'تربة طبيعية / فراغ';

  if (metalVal >= 0.22) {
    const kind =
      ferrousFrac >= 0.55
        ? 'iron_trash'
        : metalVal >= 0.7
        ? 'gold_cache'
        : 'silver_copper';
    const synth = synthesizeLorenzChannels(kind, metalVal);
    const sig = analyzeLorenzDecay(synth.channels, ferrousFrac, 0.22, cz);
    const entries: Array<[string, number]> = [
      ['ذهب محتمل', sig.probabilities.gold],
      ['نحاس محتمل', sig.probabilities.copper],
      ['فضة محتملة', sig.probabilities.silver],
      ['برونز', sig.probabilities.bronze],
      ['ألمنيوم', sig.probabilities.aluminum],
      ['حديد', sig.probabilities.iron]
    ];
    entries.sort((a, b) => b[1] - a[1]);
    topMetalNameAr = entries[0][0];
    topMetalPct = entries[0][1];
    metalSummaryAr =
      ferrousFrac >= 0.55
        ? `حديدي (${entries[0][0]} ${entries[0][1]}%)`
        : `غير حديدي: ${entries[0][0]} ${entries[0][1]}% / ${entries[1][0]} ${entries[1][1]}%`;
  } else if (voidVal >= 0.3) {
    metalSummaryAr = 'فراغ / تجويف هوائي';
  } else if (waterVal >= 0.3) {
    metalSummaryAr = 'رطوبة / مياه جوفية';
  }

  const gps = {
    lat: Number((grid.originGps.lat + cy * 0.000009).toFixed(6)),
    lon: Number((grid.originGps.lon + cx * 0.0000105).toFixed(6))
  };

  return {
    active: true,
    source,
    screenX,
    screenY,
    x: Number(cx.toFixed(2)),
    y: Number(cy.toFixed(2)),
    depthM: Number(cz.toFixed(2)),
    gps,
    resistivityOhmM,
    voidPct: Math.round(voidVal * 100),
    metalPct: Math.round(metalVal * 100),
    ferrousPct: Math.round(ferrousFrac * 100),
    ipMvv,
    waterPct: Math.round(waterVal * 100),
    nearestTargetLabel: nearest ? nearest.label : null,
    nearestTargetCategory: nearest ? nearest.category : null,
    metalSummaryAr,
    topMetalNameAr,
    topMetalPct,
    topRock: allRocks[0],
    topMercury: allMercury[0],
    allRocks,
    allMercury
  };
}
