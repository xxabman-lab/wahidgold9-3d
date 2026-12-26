import { DeviceProfileId } from '../../types/geophysics';

export interface DeviceProfileSpec {
  id: DeviceProfileId;
  name: string;
  shortName: string;
  protocol: string;
  channelsDesc: string;
  typicalMaxDepthM: number;
  strengths: string;
  limitations: string;
}

export const DEVICE_PROFILES: Record<DeviceProfileId, DeviceProfileSpec> = {
  fusion: {
    id: 'fusion',
    name: 'Sensor Fusion (ERT + Lorenz Z2 + GPR)',
    shortName: 'Fusion',
    protocol: 'BLE / Serial / Wi-Fi / Files',
    channelsDesc: 'ERT + IP + 6-Ch PI + GPR',
    typicalMaxDepthM: 18,
    strengths: 'أعلى دقة علمية ممكنة: يرسم شكل الغرف والفراغات والمياه بـ ERT/GPR ويميّز المعادن بـ Lorenz Z2.',
    limitations: 'يتطلب مسح نفس المربع مرتين بإحداثيات متطابقة.'
  },
  lorenz_z2: {
    id: 'lorenz_z2',
    name: 'Lorenz Deepmax Z2 (6-Ch PI + GPS)',
    shortName: 'Lorenz Z2',
    protocol: 'DLOG CSV / USB-Serial',
    channelsDesc: '6 PI Gates + FE + GB + GPS',
    typicalMaxDepthM: 4.5,
    strengths: 'تمييز ممتاز بين الحديد والمعادن غير الحديدية مع مقاومة عالية للتربة المتمعدنة.',
    limitations: 'لا يرسم جدران الغرف بدقة ولا يفرق 100% بين الذهب والفضة والنحاس.'
  },
  esp32_ert: {
    id: 'esp32_ert',
    name: 'ESP32 ERT Pro (4-Electrode Wenner/Schlumberger)',
    shortName: 'ESP32 ERT',
    protocol: 'BLE GATT / WebSerial / Wi-Fi WS',
    channelsDesc: 'ρa (Ω·m) + SP + IP (mV/V) + SNR',
    typicalMaxDepthM: 20,
    strengths: 'اقتصادي وممتاز جداً لكشف الكهوف والغرف والمقابر والمياه الجوفية وعروق التمعدن.',
    limitations: 'لا يميز نوع المعدن الصغير؛ يُدمج مع Lorenz Z2 للتأكيد المزدوج.'
  },
  abem_syscal: {
    id: 'abem_syscal',
    name: 'ABEM Terrameter / IRIS Syscal / SuperSting (.dat)',
    shortName: 'ABEM/Syscal',
    protocol: 'Res2DInv (.dat) / CSV',
    channelsDesc: 'ERT Multi-Electrode + IP',
    typicalMaxDepthM: 35,
    strengths: 'معيار عالمي في أبحاث الجيوفيزياء للمياه الجوفية والكهوف وعروق الكبريتيدات.',
    limitations: 'يتطلب ملف تصدير Res2DInv قياسي.'
  },
  okm: {
    id: 'okm',
    name: 'OKM Visualizer 3D / eXp Series',
    shortName: 'OKM CSV',
    protocol: 'CSV / TXT Grid',
    channelsDesc: '16-bit Magnetometer / Resistivity',
    typicalMaxDepthM: 8,
    strengths: 'متوافق مع تصدير الشبكات الحرارية ثلاثية الأبعاد وإزالة الانجراف.',
    limitations: 'الحساس المغناطيسي وحده لا يلتقط الذهب النقي غير المغناطيسي.'
  },
  mala_gpr: {
    id: 'mala_gpr',
    name: 'MALÅ MIRA Compact / GX (GPR)',
    shortName: 'MALÅ GPR',
    protocol: 'RD3 / SEG-Y',
    channelsDesc: 'Radar B-Scan (Kirchhoff Ready)',
    typicalMaxDepthM: 8,
    strengths: 'أعلى دقة هندسية لرسم الأنابيب، الأسقف، القبور، والفراغات الواضحة.',
    limitations: 'يتأثر بشدة بالطين الرطب والتربة المالحة الموصلة.'
  },
  gssi_dzt: {
    id: 'gssi_dzt',
    name: 'GSSI SIR / UtilityScan (DZT)',
    shortName: 'GSSI DZT',
    protocol: 'DZT Binary',
    channelsDesc: '16/32-bit Radar Traces',
    typicalMaxDepthM: 7,
    strengths: 'مثالي لرسم خطوط الأنابيب والقبور والأرضيات الأثرية.',
    limitations: 'يحتاج معايرة سرعة الموجة حسب نوع التربة.'
  },
  sensors_software: {
    id: 'sensors_software',
    name: 'Sensors & Software PulseEKKO / Noggin (.dt1)',
    shortName: 'S&S GPR',
    protocol: 'DT1 Binary',
    channelsDesc: '128-byte Header + Int16 Traces',
    typicalMaxDepthM: 12,
    strengths: 'رادار أرضي أكاديمي رائد لرسم التجاويف والأنابيب بدقة عالية.',
    limitations: 'يتأثر بالطين الرطب والتربة المالحة.'
  },
  geometrics_bartington: {
    id: 'geometrics_bartington',
    name: 'Geometrics G-858 / Bartington Grad601 (Surfer/XYZ)',
    shortName: 'Mag/Grad',
    protocol: 'Surfer .grd (DSAA) / .xyz / .mag / NMEA',
    channelsDesc: 'Magnetic Gradient (nT) + GPS',
    typicalMaxDepthM: 9,
    strengths: 'حساسية فائقة للحديديات والأفران والمقابر والطوب المحروق والتشكيلات البازلتية.',
    limitations: 'المغناطيسي الصرف لا يلتقط الذهب النقي غير المغناطيسي.'
  },
  minelab_gpx4500: {
    id: 'minelab_gpx4500',
    name: 'Minelab GPX 4500 (Live Audio-to-3D Bridge)',
    shortName: 'GPX 4500',
    protocol: 'Web Audio API (Line-In / Mic / USB-C) + ESP32 Wireless',
    channelsDesc: 'Threshold RMS dB + Pitch Hz + Peak Hold (0–100)',
    typicalMaxDepthM: 2.0,
    strengths: 'تحويل صوت Threshold الحي إلى خريطة شذوذ حرارية 2D/3D ودمجها فوق مسح ESP32 ERT Pro لتأكيد الفراغ + المعدن.',
    limitations: 'تمثل شدة وتغيّر الإشارة الصوتية (Audio Signal Anomaly Heatmap) وليست قياساً مباشراً لعمق بالرادار أو منحنى τ بـ 6 قنوات مثل Lorenz Z2.'
  },
  minelab_suite: {
    id: 'minelab_suite',
    name: 'Minelab Pro Series (GPX 5000/6000 / GPZ 7000 / Manticore / CTX 3030 / Equinox)',
    shortName: 'Minelab Suite',
    protocol: 'Live Audio Bridge + XChange 2 (.gpx) + FE/CO CSV',
    channelsDesc: '10 Models • Coils • Recommended Settings • Waypoints',
    typicalMaxDepthM: 2.5,
    strengths: 'دعم شامل لسلسلة أجهزة Minelab العشرة القوية مع ملفات الإعدادات الموصى بها وجسر الصوت الحي واستيراد GPX وFE/CO.',
    limitations: 'الجسر الصوتي يعكس شدة الإشارة الصوتية فقط؛ يُنصح بدمجه مع ERT/GPR لتأكيد التجاويف والعمق الحقيقي.'
  },
  custom_serial: {
    id: 'custom_serial',
    name: 'Custom Arduino / ESP32 / VLF Sensor',
    shortName: 'Custom',
    protocol: 'USB Serial / BLE / WebSocket',
    channelsDesc: 'Open JSON / CSV Line Protocol',
    typicalMaxDepthM: 10,
    strengths: 'قابل للربط بأي كاشف أو حساس مفتوح المصدر يبث JSON أو CSV.',
    limitations: 'تأكد من تطابق معدل النقل (115200 baud).'
  }
};
