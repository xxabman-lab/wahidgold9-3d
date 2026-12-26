import { INNOVATIONS_52, InnovationFeature } from './features52';

export interface Feature102Item extends Omit<InnovationFeature, 'category' | 'actionKey'> {
  category:
    | '3D/4D'
    | 'DSP'
    | 'Hardware'
    | 'AI'
    | 'Geophysics'
    | 'Field UX'
    | 'AR & Reports'
    | 'World Devices';
  actionKey?:
    | InnovationFeature['actionKey']
    | 'ar'
    | 'prolab'
    | 'advisor'
    | 'sunlight'
    | 'background';
}

const V2_ADDITIONS_50: Feature102Item[] = [
  // 12 Advanced DSP & Physics (53-64)
  { id: 53, category: 'DSP', titleAr: 'معايرة سرعة الموجة التلقائية (Auto-Hyperbola Fit)', descAr: 'كشف الأقواس الرادارية وحساب v (m/ns) و εr تلقائياً لعمق سنتيمتري حقيقي.', actionKey: 'prolab' },
  { id: 54, category: 'DSP', titleAr: 'معالج CMP & WARR (طيف التماسك Semblance)', descAr: 'حساب السرعة-العمق لهوائيات القطبين المنفصلين مثل pulseEKKO و GSSI 3200 MLF.', actionKey: 'prolab' },
  { id: 55, category: 'DSP', titleAr: 'التصحيح التوبوغرافي الحقيقي (Static Terrain Tilt)', descAr: 'إزاحة المسارات الرادارية رأسياً وفق ارتفاعات DEM / GPS / IMU لتصحيح ميلان الجبال.', actionKey: 'prolab' },
  { id: 56, category: 'DSP', titleAr: 'المحاذاة التلقائية للصفر الزمني (Auto Time-Zero Snap)', descAr: 'كشف أول وصول لموجة السطح (First Break) لإزالة اهتزاز الهوائي.', actionKey: 'prolab' },
  { id: 57, category: 'DSP', titleAr: 'تحليل انعكاس القطبية والطور (Polarity Phase)', descAr: 'تمييز الفراغ الهوائي (طور سالب/فراغي) عن المعدن والماء (طور معكوس قوي).', actionKey: 'prolab' },
  { id: 58, category: 'DSP', titleAr: 'إزالة الصدى المتعدد (Wiener / Levinson-Durbin Deconv)', descAr: 'حذف الرنين والظلال الوهمية المتكررة أسفل المعادن والأنابيب.', actionKey: 'prolab' },
  { id: 59, category: 'DSP', titleAr: 'فلتر التردد والعدد الموجي (2D F-K Dip Filter)', descAr: 'تحويل 2D FFT مع قناع زاوية ميل لعزل انعكاسات الجدران والأشجار والأسلاك.', actionKey: 'prolab' },
  { id: 60, category: 'DSP', titleAr: 'إزالة موجة الهواء والخلفية التكيفية', descAr: 'تنقية الطبقة السطحية (0–50 سم) بوضوح فائق عبر طرح تكيّفي منزلق.', actionKey: 'prolab' },
  { id: 61, category: 'DSP', titleAr: 'حاسبة التوهين وعمق الاختراق (Skin-Depth Monitor)', descAr: 'تقدير α (dB/m) والعمق الفعلي مع تحذير الطين الرطب والتربة المالحة.', actionKey: 'prolab' },
  { id: 62, category: 'DSP', titleAr: 'تحليل الطيف اللحظي (STFT Spectrogram)', descAr: 'خريطة تردد-عمق تبرز مناطق امتصاص الترددات العالية (مياه / طين).', actionKey: 'prolab' },
  { id: 63, category: 'Geophysics', titleAr: 'التكامل العكسي المشترك (Joint ERT + GPR + Mag 3D)', descAr: 'دمج المقاومية + شدة وقطبية الرادار + المعدن في مصفوفة ثقة ثلاثية الأبعاد.', actionKey: 'prolab' },
  { id: 64, category: 'Hardware', titleAr: 'خريطة تلامس الأوتاد الحرارية (ERT Contact Heatmap)', descAr: 'تلوين حالة الأوتاد (أخضر <2kΩ / أصفر / أحمر >5kΩ) مع توصية الترطيب.', actionKey: 'prolab' },

  // 10 3D/AR/Reports Innovations (65-74)
  { id: 65, category: 'AR & Reports', titleAr: 'الواقع المعزز فوق الكاميرا (WebXR / Camera AR Overlay)', descAr: 'إسقاط مواقع الأهداف وأعماقها مباشرة فوق صورة الكاميرا الحية للموقع.', actionKey: 'ar' },
  { id: 66, category: '3D/4D', titleAr: 'محلل الحجم ثلاثي الأبعاد (3D Iso-Volume Analyzer)', descAr: 'حساب الطول×العرض×الارتفاع والحجم m³ وعمق السقف والقاع لكل هدف.', actionKey: 'export' },
  { id: 67, category: 'Geophysics', titleAr: 'محاكي الفيزياء الكهرومغناطيسية (2D FDTD Yee-Grid)', descAr: 'رسم هدف افتراضي وتوليد B-Scan واقعي من معادلات ماكسويل لمقارنته بالحقيقي.', actionKey: 'prolab' },
  { id: 68, category: '3D/4D', titleAr: 'التقطيع التلقائي المتتابع (Auto C-Scan Video Slicer)', descAr: 'تشغيل فيديو تلقائي ينزل عبر الأعماق كل 10 سم من السطح حتى القاع.' },
  { id: 69, category: '3D/4D', titleAr: 'إسقاط صورة جوية/قمر صناعي محلية فوق التضاريس 3D', descAr: 'تحميل صورة خريطة محلية وتثبيتها فوق السطح ثلاثي الأبعاد دون إنترنت.' },
  { id: 70, category: '3D/4D', titleAr: 'عرض مزدوج التردد (Dual-Frequency 300/800 MHz Split)', descAr: 'مقارنة متزامنة بين قناة العمق وقناة الدقة السطحية بمؤشر تقاطع واحد.', actionKey: 'prolab' },
  { id: 71, category: '3D/4D', titleAr: 'الفرق الزمني 4D المطبّع للرطوبة', descAr: 'إزالة تأثير الأمطار بين مسحين زمنيين لمنع ظهور الرطوبة كهدف وهمي.' },
  { id: 72, category: 'AR & Reports', titleAr: 'مولّد التقارير الهندسية (PDF / HTML / Word .doc)', descAr: 'تقرير متكامل باللقطات وجدول Iso-Volume وختم SHA-256 وسجل الفلاتر.', actionKey: 'export' },
  { id: 73, category: 'AR & Reports', titleAr: 'تصدير CAD و GIS (DXF, KML, GeoJSON, Surfer GRD)', descAr: 'فتح مباشر في AutoCAD و Google Earth و QGIS و Surfer.', actionKey: 'export' },
  { id: 74, category: 'Field UX', titleAr: 'وضع التباين العالي تحت الشمس (Sunlight Mode)', descAr: 'واجهة عالية الوضوح للاستخدام الميداني تحت أشعة الشمس القوية.', actionKey: 'sunlight' },

  // 8 Field Quality & Positioning (75-82)
  { id: 75, category: 'Field UX', titleAr: 'ماسح التداخل اللاسلكي (RFI Noise Floor Audit)', descAr: 'كشف ضوضاء الأبراج أو 50/60 Hz قبل المسح واقتراح الفلتر الأنسب.', actionKey: 'prolab' },
  { id: 76, category: 'Field UX', titleAr: 'معايرة عجلة القياس (Odometer Auto-Calibration)', descAr: 'حساب ticks_per_meter ودقة المليمتر عبر مسافة مرجعية.', actionKey: 'prolab' },
  { id: 77, category: 'Field UX', titleAr: 'دمج حساس الميلان والبوصلة (9-Axis IMU Tilt Fusion)', descAr: 'تصحيح العمق الرأسي والانزياح الجانبي للهوائي المائل.', actionKey: 'prolab' },
  { id: 78, category: 'Field UX', titleAr: 'بناء شبكة 3D من مسار GPS حر بدون خطوط مستقيمة', descAr: 'تحويل المسار الحر حول الصخور والأشجار إلى شبكة منتظمة بـ Kriging.', actionKey: 'prolab' },
  { id: 79, category: 'Field UX', titleAr: 'فاحص النبضات المفقودة وسلامة البث (Dropped-Trace)', descAr: 'رصد الفجوات الزمنية في اتصال Wi-Fi/BLE وتحديد مكانها بدقة.', actionKey: 'prolab' },
  { id: 80, category: 'Field UX', titleAr: 'دبابيس صور وملاحظات صوتية موثقة بالإحداثيات 3D', descAr: 'حفظ الصور والملاحظات داخل IndexedDB وعرضها كدبابيس في الفضاء 3D.', actionKey: 'prolab' },
  { id: 81, category: 'Field UX', titleAr: 'الختم الرقمي المشفّر للبيانات الخام (SHA-256 Seal)', descAr: 'ختم كل ملف مسح خام عند استيراده لإثبات عدم تعديله.', actionKey: 'export' },
  { id: 82, category: 'Geophysics', titleAr: 'مكتبة بصمات التربة المحلية (بما فيها التربة المغربية)', descAr: 'حفظ واستدعاء εr وسرعة الموجة وإعدادات الفلاتر المفضلة لكل تربة.', actionKey: 'prolab' },

  // 20 World Devices Ecosystem (83-102)
  { id: 83, category: 'World Devices', titleAr: 'Sensors & Software pulseEKKO® / Noggin® (.DT1 + .HD)', descAr: 'دعم القطبين المنفصلين الحقيقي (True Bistatic) ومسوحات CMP/WARR.', actionKey: 'advisor' },
  { id: 84, category: 'World Devices', titleAr: 'GSSI SIR 4000 / UtilityScan Pro (.DZT + .DZX)', descAr: 'دعم القناتين 300/800 DF و3200 MLF ومعدل مسح 4,000/ث.', actionKey: 'advisor' },
  { id: 85, category: 'World Devices', titleAr: 'MALÅ GX / ProEx + RTA (.RD7 32-bit + .RAD)', descAr: 'هوائي الثعبان المرن للجبال مع تصحيح طبوغرافي تلقائي.', actionKey: 'advisor' },
  { id: 86, category: 'World Devices', titleAr: 'ImpulseRadar PinPointR / CrossOver (.iprb + .iprh)', descAr: 'تقنية RTS اللاسلكية مزدوجة القناة وتزامن RTK.', actionKey: 'advisor' },
  { id: 87, category: 'World Devices', titleAr: 'IDS GeoRadar Opera Duo & Stream DP (.dt)', descAr: 'دعم مصفوفات الرادار ثنائية التردد للخرائط ثلاثية الأبعاد.', actionKey: 'advisor' },
  { id: 88, category: 'World Devices', titleAr: 'Leica DS2000 / DSX (SEG-Y / DXF)', descAr: 'استيراد خطوط المرافق ودمجها مباشرة في مشهد 3D.', actionKey: 'advisor' },
  { id: 89, category: 'World Devices', titleAr: 'Radar Systems Zond-12e / Python-3 (.prz)', descAr: 'دعم رادارات الأعماق والدرون الجيوفيزيائية.', actionKey: 'advisor' },
  { id: 90, category: 'World Devices', titleAr: 'US Radar Quantum Imager (Triple-Freq UWB)', descAr: 'دعم ملفات الترددات الثلاثية لكشف الأنابيب والفراغات.', actionKey: 'advisor' },
  { id: 91, category: 'World Devices', titleAr: 'OKM Gepard GPR 3D (مقارنة فنية صادقة)', descAr: 'توثيق حدود الدقة (9 مسحات/ث، IP20) مقارنة بالرادارات الرائدة.', actionKey: 'advisor' },
  { id: 92, category: 'World Devices', titleAr: 'ABEM Terrameter LS 2 (.s4k / Res2DInv .dat)', descAr: 'العكس المقاومي العميق للمياه والكهوف.', actionKey: 'advisor' },
  { id: 93, category: 'World Devices', titleAr: 'IRIS Syscal Pro (.pro / .bin ERT+IP)', descAr: 'استيراد قياسات المقاومية والاستقطاب المستحث المتزامنة.', actionKey: 'advisor' },
  { id: 94, category: 'World Devices', titleAr: 'AGI SuperSting R8 (.stg)', descAr: 'دعم المصفوفات متعددة القنوات لتصوير المقاومية 3D.', actionKey: 'advisor' },
  { id: 95, category: 'World Devices', titleAr: 'Lorenz Deepmax Z2 (بث مباشر Live DLOG + GPS)', descAr: 'ترقية الربط الحي لقنوات PI الـ 6 عبر Serial/BLE.', actionKey: 'hardware' },
  { id: 96, category: 'World Devices', titleAr: 'Bartington Grad601-2 (Fluxgate Mag nT)', descAr: 'خرائط التدرج المغناطيسي ثلاثية الأبعاد ودمجها مع GPR.', actionKey: 'advisor' },
  { id: 97, category: 'World Devices', titleAr: 'Geometrics G-858 / MagArrow (Cesium Mag)', descAr: 'مسوحات مغناطيسية واسعة ودقيقة والدرون.', actionKey: 'advisor' },
  { id: 98, category: 'World Devices', titleAr: 'Sensys MXPDA / MAGDRONE (.xyz)', descAr: 'دعم مصفوفات المسح المغناطيسي متعددة القنوات.', actionKey: 'advisor' },
  { id: 99, category: 'World Devices', titleAr: 'GF CMD-Explorer & Geonics EM31-MK2 (FDEM mS/m)', descAr: 'رصد التوصيلية والمياه الجوفية بدون غرس أوتاد.', actionKey: 'advisor' },
  { id: 100, category: 'World Devices', titleAr: 'Minelab GPZ 7000 / GPX 6000 (.gpx Waypoints)', descAr: 'إسقاط نقاط اكتشاف الشذرات فوق خريطة 3D كطبقة مرجعية.', actionKey: 'advisor' },
  { id: 101, category: 'World Devices', titleAr: 'Emlid Reach RS2+ / RS3 (RTK-GNSS NMEA 0183)', descAr: 'حالة Fix/Float/Single ودقة تموضع سنتيمترية 1–2 سم.', actionKey: 'advisor' },
  { id: 102, category: 'World Devices', titleAr: 'Geometrics Geode / SmartSolo (Seismic MASW Vs)', descAr: 'دمج السرعة السيزمية لتأكيد الكهوف العميقة داخل الطين.', actionKey: 'advisor' }
];

export const FEATURES_102: Feature102Item[] = [
  ...INNOVATIONS_52.map((f) => ({ ...f })),
  ...V2_ADDITIONS_50
];
