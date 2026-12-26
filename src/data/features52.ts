export interface InnovationFeature {
  id: number;
  category: '3D/4D' | 'DSP' | 'Hardware' | 'AI' | 'Geophysics' | 'Field UX';
  titleAr: string;
  descAr: string;
  actionKey?: 'guided' | 'hardware' | 'plugins' | 'export' | 'measure' | 'planner' | 'chat' | 'physics' | 'timelapse';
}

export const INNOVATIONS_52: InnovationFeature[] = [
  // 3D/4D Visualization (10)
  { id: 1, category: '3D/4D', titleAr: 'إعادة بناء الأجسام الصلبة (Marching Tetrahedra)', descAr: 'خوارزمية هندسية بدون شقوق لبناء مجسمات 3D مغلقة للغرف والأنابيب والدفائن.' },
  { id: 2, category: '3D/4D', titleAr: 'التحليل الزمني رباعي الأبعاد (4D Time-Lapse)', descAr: 'مقارنة لقطتين زمنيتين (جاف مقابل ممطر) للتمييز المؤكد بين الفراغ الهوائي والماء.', actionKey: 'timelapse' },
  { id: 3, category: '3D/4D', titleAr: 'وضع الفرق الزمني (4D Delta Diff)', descAr: 'إبراز التغيرات المكانية الدقيقة فقط بين المسحات الموسمية المتتابعة.' },
  { id: 4, category: '3D/4D', titleAr: 'التقطيع الطبقي ثلاثي المحاور (Z / X / Y Slices)', descAr: 'مقاطع أفقية وطولية وعرضية حية متزامنة داخل المكعب ثلاثي الأبعاد.' },
  { id: 5, category: '3D/4D', titleAr: 'شريط القياس الليزري ثلاثي الأبعاد (3D Tape Measure)', descAr: 'انقر نقطتين في الفضاء 3D لقياس المسافة الحقيقية وΔX وΔY وΔZ بالمتر.', actionKey: 'measure' },
  { id: 6, category: '3D/4D', titleAr: 'إزالة التربة بالكامل (Soil Cutaway)', descAr: 'إخفاء التربة الطبيعية لرؤية الأهداف والفراغات معلقة بوضوح من كل الزوايا.' },
  { id: 7, category: '3D/4D', titleAr: 'سطح التضاريس الطبوغرافي 3D', descAr: 'دمج ارتفاعات السطح مع نموذج الأعماق لتصحيح القراءات على المنحدرات.' },
  { id: 8, category: '3D/4D', titleAr: '8 لوحات ألوان علمية (Turbo, Viridis, Resistivity...)', descAr: 'تدرجات لونية إدراكية عالية التباين لإبراز أضعف الشذوذات.' },
  { id: 9, category: '3D/4D', titleAr: 'تصدير المجسمات ثلاثية الأبعاد (STL / OBJ)', descAr: 'افتح الفراغات والغرف المكتشفة في Blender أو AutoCAD أو اطبعها طبعاً 3D.', actionKey: 'export' },
  { id: 10, category: '3D/4D', titleAr: 'زوايا كاميرا تكتيكية وتركيز تلقائي على الهدف', descAr: 'تحكم سلس بالماوس واللمس مع انتقال ناعم إلى كل هدف محدد.' },

  // DSP & Physics (11)
  { id: 11, category: 'DSP', titleAr: 'فلتر Hampel MAD لإزالة المسامير والقفزات', descAr: 'يعزل الشظايا السطحية وأخطاء الاهتزاز دون تشويه الأهداف العريضة.' },
  { id: 12, category: 'DSP', titleAr: 'إزالة خطوط الذهاب والإياب (Zig-Zag Destripe)', descAr: 'يوحّد القراءات بين خطوط المشي المتعاكسة لإلغاء التشويه الشريطي.' },
  { id: 13, category: 'DSP', titleAr: 'إزالة الانجراف وتوحيد الصفر (Dewow & Drift)', descAr: 'يزيل انزياح الأجهزة الحراري والتيار الثابت تلقائياً.' },
  { id: 14, category: 'DSP', titleAr: 'الفلتر الوسيط ثنائي وثلاثي الأبعاد (2D/3D Median)', descAr: 'ينقي الحجم كاملًا مع الحفاظ التام على حواف الجدران والغرف.' },
  { id: 15, category: 'DSP', titleAr: 'استيفاء Ordinary Kriging الجيوإحصائي الحقيقي', descAr: 'يبني شبكة عالية الكثافة بنموذج Variogram كروي وحلّ مصفوفات دقيقة.' },
  { id: 16, category: 'DSP', titleAr: 'استيفاء Catmull-Rom Bicubic و IDW', descAr: 'بدائل سريعة للمقارنة وإخراج سطوح سلسة فائقة الوضوح.' },
  { id: 17, category: 'DSP', titleAr: 'هجرة إشارة الرادار (Kirchhoff 2D Migration)', descAr: 'تحول الأقواس الرادارية (Hyperbolas) إلى الموقع والحجم الهندسي الحقيقي.' },
  { id: 18, category: 'DSP', titleAr: 'الغلاف التحليلي لهلبرت (Hilbert Envelope)', descAr: 'استخراج طاقة الانعكاس الصافية لتمييز الحدود الفاصلة.' },
  { id: 19, category: 'DSP', titleAr: 'تضخيم الأعماق الذكي (SEC / AGC Gain)', descAr: 'تعويض توهين الإشارة بالعمق حسب نوع التربة.' },
  { id: 20, category: 'DSP', titleAr: 'معايرة ثابت العزل الكهربائي للتربة (εr → v)', descAr: 'تحويل زمن الرادار (ns) إلى أمتار حقيقية بدقة للرمل والصخر والطين.' },
  { id: 21, category: 'DSP', titleAr: 'عكس المقاومية الكهربائية التكراري (ERT Inversion)', descAr: 'تحويل السبر الظاهري إلى نموذج مقاومية حقيقي (Ω·m) مع حساب RMS Misfit.' },

  // Geophysics & Metal (9)
  { id: 22, category: 'Geophysics', titleAr: 'محلل منحنى التلاشي (Lorenz Z2 6-Channel τ)', descAr: 'يحسب ثابتَي التلاشي السريع والبطيء (τ₁, τ₂) ومؤشر التوصيلية.' },
  { id: 23, category: 'Geophysics', titleAr: 'فرز حديدي مقابل غير حديدي (Ferrous Rejection)', descAr: 'يفصل الحديد في طبقة مستقلة يمكن إخفاؤها للتركيز على الثمين.' },
  { id: 24, category: 'Geophysics', titleAr: 'نسب احتمالية صادقة علمياً للمعادن', descAr: 'توزيع ذهب/فضة/نحاس/برونز/ألمنيوم/حديد بدون ادعاء 100% وهمي.' },
  { id: 25, category: 'Geophysics', titleAr: 'دعم 4 مصفوفات ERT (Wenner/Schlumberger/Dipole/Gradient)', descAr: 'معاملات هندسية K دقيقة وعمق فعال محسوب وفق Barker (1989).' },
  { id: 26, category: 'Geophysics', titleAr: 'الاستقطاب المستحث (IP Chargeability) لعروق الذهب', descAr: 'يرصد شذوذ الكبريتيدات وعروق الكوارتز الحاملة للتمعدن.' },
  { id: 27, category: 'Geophysics', titleAr: 'خريطة المياه الجوفية (Hydrogeology Layer)', descAr: 'تعزل الطبقات الموصلة (8–55 Ω·m) كاحتمال عدسات مائية جوفية.' },
  { id: 28, category: 'Geophysics', titleAr: 'تقدير عمق ملفات Lorenz Deepmax Z2 الواقعي', descAr: 'يحسب العمق المتوقع لملفات 35cm و1x1m و1.5x1.5m و2x2m حسب التربة.' },
  { id: 29, category: 'Geophysics', titleAr: 'التأكيد المزدوج (Sensor Fusion Confirmation)', descAr: 'يرفع أولوية الهدف عند تطابق إشارة غير حديدية مع حدود فراغ.' },
  { id: 30, category: 'Geophysics', titleAr: 'المرجع العلمي ودحض خرافة الزئبق الأحمر', descAr: 'يوضح الفرق بين الزنجفر الحقيقي (HgS) والادعاءات الوهمية، وحدود الأحجار الكريمة.', actionKey: 'physics' },

  // AI & Intelligence (7)
  { id: 31, category: 'AI', titleAr: 'تصنيف 3D هجين (PCA + فيزياء + k-NN)', descAr: 'يميز الغرفة عن القبر والأنبوب والصندوق والماء والعرق الكوارتزي.' },
  { id: 32, category: 'AI', titleAr: 'تحليل الشكل الهندسي بالأقطار الرئيسية (PCA)', descAr: 'يحسب الاستطالة، الخطية، التسطح، التماسك، وزاوية الامتداد.' },
  { id: 33, category: 'AI', titleAr: 'التدريب المحلي على الجهاز (On-Device AI Trainer)', descAr: 'سجّل نتائج الحفر المؤكدة ليتعلم البرنامج تلقائياً في IndexedDB.' },
  { id: 34, category: 'AI', titleAr: 'مخطط المسح الميداني الذكي (Smart Survey Planner)', descAr: 'يولّد أبعاد الشبكة وتباعد الأقطاب a والملف الأنسب لكل هدف.', actionKey: 'planner' },
  { id: 35, category: 'AI', titleAr: 'مدقق جودة المسح الحي (SNR & Saturation Auditor)', descAr: 'يقيّم دقة المسح لحظياً ويعطي توصيات فورية لتحسين الإشارة.' },
  { id: 36, category: 'AI', titleAr: 'مستشار جيوفيزيائي ذكي دون إنترنت + دعم LLM اختياري', descAr: 'يجيب على أسئلتك من بيانات المسح الفعلية أو عبر API خارجي اختياري.', actionKey: 'chat' },
  { id: 37, category: 'AI', titleAr: 'بطاقة تفسير قرار الذكاء (Explainable AI Card)', descAr: 'تعرض الأسباب الفيزيائية الدقيقة ودرجة أولوية الحفر (1–100).' },

  // Hardware & Universal Ingestion (8)
  { id: 38, category: 'Hardware', titleAr: 'كود ESP32 ERT Pro مطوّر بـ 3 طرق اتصال', descAr: 'BLE GATT + USB Serial + Wi-Fi AP WebSocket (متوافق مع الآيباد والآيفون!).', actionKey: 'hardware' },
  { id: 39, category: 'Hardware', titleAr: 'تراكم القياس ثنائي القطبية (Multi-Cycle Stacking)', descAr: '2–16 دورة موجب/سالب لحذف الضوضاء وحساب SNR.' },
  { id: 40, category: 'Hardware', titleAr: 'قياس الجهد الطبيعي SP و IP وحماية التيار', descAr: 'فصل تلقائي عند >60mA وفحص مقاومة تلامس الأوتاد والبطارية.' },
  { id: 41, category: 'Hardware', titleAr: 'توسيع مدى تلقائي لمحوّل ADS1115 (Auto-Gain PGA)', descAr: 'ضبط تلقائي للدقة 16-bit بدون تشبع في التربة الجافة أو الرطبة.' },
  { id: 42, category: 'Hardware', titleAr: 'مستورد ثنائي حقيقي لـ SEG-Y Rev1 (IBM/IEEE)', descAr: 'يقرأ ملفات الرادار الأرضي الاحترافية مباشرة في المتصفح.' },
  { id: 43, category: 'Hardware', titleAr: 'مستورد GSSI DZT و MALÅ RD3 الأصلي', descAr: 'تحليل مباشر لأشهر ملفات الرادار الأرضي العالمية.' },
  { id: 44, category: 'Hardware', titleAr: 'مستورد Lorenz Z2 DLOG و OKM Visualizer CSV', descAr: 'تعرف تلقائي ذكي على الأعمدة والصيغ بمجرد سحب الملف.' },
  { id: 45, category: 'Hardware', titleAr: 'محاكي أجهزة حي للتدريب والاختبار الداخلي', descAr: 'يبث قراءات ERT واقعية حية لتجربة المسح قبل النزول للميدان.', actionKey: 'hardware' },

  // Cross-Platform Field UX & Extensibility (7)
  { id: 46, category: 'Field UX', titleAr: 'شاشة المسح الموجّه بالذكاء والصوت (Guided Field Scanner)', descAr: 'خريطة حية تبني نفسها خانة بخانة مع أسهم مشي وإرشاد صوتي ونغمة خطو.', actionKey: 'guided' },
  { id: 47, category: 'Field UX', titleAr: 'تطبيق ويب تقدمي يعمل دون إنترنت (Offline PWA)', descAr: 'يتثبّت على Windows وmacOS وAndroid وiPad/iPhone ويعمل بالصحراء بدون شبكة.' },
  { id: 48, category: 'Field UX', titleAr: 'واجهة بـ 3 لغات فورية (العربية / EN / FR)', descAr: 'تحويل فوري للاتجاه RTL/LTR والمصطلحات العلمية.' },
  { id: 49, category: 'Field UX', titleAr: 'حفظ تلقائي للمشاريع (IndexedDB + .wg9 Archive)', descAr: 'ملفات مشاريع محمولة تحفظ كل الطبقات و4D والبيانات الخام.' },
  { id: 50, category: 'Field UX', titleAr: 'تقارير ميدانية قابلة للطباعة + CSV + GeoJSON/KML', descAr: 'إخراج تقرير هندسي متكامل أو عرض مواقع الأهداف على Google Earth.', actionKey: 'export' },
  { id: 51, category: 'Field UX', titleAr: 'نظام الإضافات المستقبلي لوحدات 3D/4D الجديدة', descAr: 'ثبّت وفعّل أي محلل أو فلتر أو لوحة ألوان مستقبلية بصيغة JSON.', actionKey: 'plugins' },
  { id: 52, category: 'Field UX', titleAr: 'خادم Python DSP مرفق + مشغّل Windows/macOS بالواي فاي', descAr: 'ربط الهواتف والتابلت على نفس الشبكة المحلية بضغطة واحدة عبر F:\\wahidgold9 3D.' }
];
