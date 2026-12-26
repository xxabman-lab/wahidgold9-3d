import {
  ERTReading,
  GPRVolume,
  LorenzChannelSample,
  SurveySnapshot,
  VoxelGrid3D
} from '../../types/geophysics';
import { estimateEffectiveDepth } from '../dsp/ertInversion';
import { backgroundRemoval, kirchhoffMigration2D } from '../dsp/gprMigration';
import { synthesizeLorenzChannels } from '../dsp/metalDecay';

export interface ScenarioBundle {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  snapshots: SurveySnapshot[];
  ertReadings: ERTReading[];
  lorenzSamples: LorenzChannelSample[];
  gprVolume: GPRVolume;
}

function makeEmptyGrid(nx: number, ny: number, nz: number, sizeX: number, sizeY: number, sizeZ: number): VoxelGrid3D {
  const total = nx * ny * nz;
  const res = new Float32Array(total);
  res.fill(120);
  return {
    nx, ny, nz, sizeX, sizeY, sizeZ,
    originGps: { lat: 33.5321, lon: -7.5844, altM: 142 },
    topography2D: new Float32Array(nx * ny),
    voidField: new Float32Array(total),
    metalField: new Float32Array(total),
    ferrousField: new Float32Array(total),
    ipField: new Float32Array(total),
    waterField: new Float32Array(total),
    resistivityOhmM: res,
    fusedField: new Float32Array(total)
  };
}

function addBoxBlob(
  field: Float32Array,
  nx: number, ny: number, nz: number,
  sizeX: number, sizeY: number, sizeZ: number,
  cx: number, cy: number, cz: number,
  rx: number, ry: number, rz: number,
  amp: number,
  sharpness = 2.6,
  extraFn?: (idx: number, val: number) => void
) {
  const dx = sizeX / (nx - 1);
  const dy = sizeY / (ny - 1);
  const dz = sizeZ / (nz - 1);
  for (let z = 0; z < nz; z++) {
    const az = Math.abs(z * dz - cz) / rx_safe(rz);
    if (az > 1.7) continue;
    for (let y = 0; y < ny; y++) {
      const ay = Math.abs(y * dy - cy) / rx_safe(ry);
      if (ay > 1.7) continue;
      for (let x = 0; x < nx; x++) {
        const ax = Math.abs(x * dx - cx) / rx_safe(rx);
        if (ax > 1.7) continue;
        const dist = Math.pow(ax ** sharpness + ay ** sharpness + az ** sharpness, 1 / sharpness);
        if (dist > 1.35) continue;
        const val = amp * Math.exp(-Math.pow(dist, 2.4) * 1.45);
        const idx = z * nx * ny + y * nx + x;
        if (val > field[idx]) field[idx] = Math.min(1, val);
        extraFn?.(idx, val);
      }
    }
  }
}

function rx_safe(v: number): number {
  return Math.max(0.1, v);
}

function buildSyntheticGPR(
  sizeX: number,
  sizeZ: number,
  targets: Array<{ x: number; z: number; amp: number; polarity: number }>,
  velocity = 0.1
): GPRVolume {
  const tracesX = 56;
  const samplesZ = 64;
  const totalTimeNs = (2 * sizeZ) / velocity;
  const dtNs = totalTimeNs / samplesZ;
  const rawXZ = new Float32Array(tracesX * samplesZ);

  const dx = sizeX / (tracesX - 1);

  for (let tx = 0; tx < tracesX; tx++) {
    const x = tx * dx;
    // Slight ground-wave direct coupling banding + weak soil noise
    for (let tz = 0; tz < samplesZ; tz++) {
      const t = tz * dtNs;
      rawXZ[tz * tracesX + tx] +=
        0.18 * Math.exp(-t / 6) * Math.sin(t * 0.9) +
        Math.sin(tx * 1.7 + tz * 0.5) * 0.025;
    }

    // Superpose true hyperbolic diffraction curves for each buried target
    for (const tg of targets) {
      const t0 = (2 * tg.z) / velocity;
      const tHyp = Math.sqrt(t0 * t0 + ((2 * (x - tg.x)) / velocity) ** 2);
      const offsetSpread = Math.exp(-(((x - tg.x) / (sizeX * 0.28)) ** 2));
      for (let tz = 0; tz < samplesZ; tz++) {
        const dt = tz * dtNs - tHyp;
        // Ricker wavelet
        const w = Math.PI * 0.28 * dt;
        const ricker = (1 - 2 * w * w) * Math.exp(-w * w);
        rawXZ[tz * tracesX + tx] += tg.polarity * tg.amp * offsetSpread * ricker;
      }
    }
  }

  const cleanRaw = backgroundRemoval(rawXZ, tracesX, samplesZ);
  const migrated = kirchhoffMigration2D(cleanRaw, tracesX, samplesZ, sizeX, dtNs, velocity, 16);

  return {
    tracesX,
    tracesY: 1,
    samplesZ,
    sizeX,
    sizeY: sizeX,
    dtNs,
    velocityMPerNs: velocity,
    rawSliceXZ: cleanRaw,
    migratedSliceXZ: migrated,
    format: 'SYNTHETIC'
  };
}

function finalizeGrid(g: VoxelGrid3D): VoxelGrid3D {
  const { nx, ny, nz, voidField, metalField, ferrousField, ipField, waterField, resistivityOhmM, fusedField } = g;
  const total = nx * ny * nz;
  for (let i = 0; i < total; i++) {
    // Coherent physical resistivity mapping
    const baseOhm = 120 + voidField[i] * 1850;
    resistivityOhmM[i] = Math.max(12, baseOhm * (1 - waterField[i] * 0.84));
    const synergy = voidField[i] > 0.3 && metalField[i] > 0.3 && ferrousField[i] < 0.45 ? 0.2 : 0;
    fusedField[i] = Math.min(1, Math.max(voidField[i], metalField[i], waterField[i] * 0.85, ipField[i] * 0.85) + synergy);
  }
  return g;
}

function generateERTReadingsForGrid(g: VoxelGrid3D): ERTReading[] {
  const readings: ERTReading[] = [];
  const spacings = [2, 4, 6, 8, 10];
  for (const a of spacings) {
    const depth = Math.min(g.sizeZ - 0.3, estimateEffectiveDepth('wenner', a));
    const iz = Math.min(g.nz - 1, Math.round((depth / g.sizeZ) * (g.nz - 1)));
    for (let x = 1; x < g.sizeX; x += Math.max(1.5, g.sizeX / 8)) {
      const ix = Math.min(g.nx - 1, Math.round((x / g.sizeX) * (g.nx - 1)));
      const iy = Math.floor(g.ny / 2);
      const idx = iz * g.nx * g.ny + iy * g.nx + ix;
      const rho = g.resistivityOhmM[idx];
      const I = 25;
      const V = (rho * (I / 1000)) / (2 * Math.PI * a);
      readings.push({
        x: Number(x.toFixed(1)),
        y: Number((g.sizeY / 2).toFixed(1)),
        a,
        arrayType: 'wenner',
        rhoApparent: Number(rho.toFixed(1)),
        depthEst: Number(depth.toFixed(2)),
        voltageV: Number(V.toFixed(4)),
        currentMa: I,
        spMv: 1.8,
        ipChargeability: Number((g.ipField[idx] * 42 + 2.5).toFixed(1)),
        contactOhm: 410,
        snrPct: 96,
        batteryV: 12.6,
        timestamp: Date.now()
      });
    }
  }
  return readings;
}

function generateLorenzSamplesForGrid(g: VoxelGrid3D): LorenzChannelSample[] {
  const samples: LorenzChannelSample[] = [];
  for (let y = 0; y <= g.sizeY; y += 2) {
    const iy = Math.min(g.ny - 1, Math.round((y / g.sizeY) * (g.ny - 1)));
    for (let x = 0; x <= g.sizeX; x += 2) {
      const ix = Math.min(g.nx - 1, Math.round((x / g.sizeX) * (g.nx - 1)));
      let peakM = 0;
      let peakFe = 0;
      for (let z = 0; z < g.nz; z++) {
        const idx = z * g.nx * g.ny + iy * g.nx + ix;
        if (g.metalField[idx] > peakM) {
          peakM = g.metalField[idx];
          peakFe = g.ferrousField[idx];
        }
      }
      const kind = peakFe > 0.55 ? 'iron_trash' : peakM > 0.65 ? 'gold_cache' : 'silver_copper';
      const synth = synthesizeLorenzChannels(kind, Math.max(0.05, peakM));
      samples.push({
        x, y,
        ch1: Number(synth.channels[0].toFixed(3)),
        ch2: Number(synth.channels[1].toFixed(3)),
        ch3: Number(synth.channels[2].toFixed(3)),
        ch4: Number(synth.channels[3].toFixed(3)),
        ch5: Number(synth.channels[4].toFixed(3)),
        ch6: Number(synth.channels[5].toFixed(3)),
        feRatio: Number(peakFe.toFixed(2)),
        groundBalance: 0.22,
        gps: { lat: g.originGps.lat + y * 0.000009, lon: g.originGps.lon + x * 0.00001 }
      });
    }
  }
  return samples;
}

export function createScenario(id: string): ScenarioBundle {
  const nx = 24, ny = 24, nz = 16;

  if (id === 'deep_cave_water') {
    const g = makeEmptyGrid(nx, ny, nz, 20, 16, 18);
    // Natural rolling topography
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        g.topography2D[y * nx + x] = 0.65 * Math.sin((x / nx) * Math.PI * 1.4) + 0.35 * Math.cos((y / ny) * Math.PI * 2);
      }
    }
    // Deep Karst Cave
    addBoxBlob(g.voidField, nx, ny, nz, 20, 16, 18, 9.5, 8.0, 8.5, 4.5, 3.2, 2.8, 0.94, 2.3);
    // Underlying groundwater aquifer
    addBoxBlob(g.waterField, nx, ny, nz, 20, 16, 18, 12.5, 8.0, 14.0, 6.2, 5.2, 2.1, 0.92, 2.1);
    finalizeGrid(g);
    return {
      id,
      nameAr: 'كهف عميق ومياه جوفية (ERT 0–18م)',
      nameEn: 'Deep Karst Cave & Aquifer (0–18m)',
      descriptionAr: 'نموذج جيولوجي واقعي لكهف هوائي عالي المقاومية (>1600 Ω·m) تعلوه تربة صخرية وتحته عدسة مياه جوفية (18–45 Ω·m).',
      snapshots: [{ id: 't1', label: 'مسح الكهف (0–18م)', timestamp: Date.now(), grid: g }],
      ertReadings: generateERTReadingsForGrid(g),
      lorenzSamples: generateLorenzSamplesForGrid(g),
      gprVolume: buildSyntheticGPR(20, 12, [{ x: 9.5, z: 5.5, amp: 1.0, polarity: -1 }], 0.11)
    };
  }

  if (id === 'necropolis_pipes') {
    const g = makeEmptyGrid(nx, ny, nz, 12, 12, 6);
    // Tomb 1
    addBoxBlob(g.voidField, nx, ny, nz, 12, 12, 6, 3.8, 3.5, 2.1, 1.15, 0.58, 0.72, 0.88, 3.4);
    // Tomb 2
    addBoxBlob(g.voidField, nx, ny, nz, 12, 12, 6, 8.2, 3.6, 2.2, 1.1, 0.56, 0.7, 0.84, 3.4);
    // Continuous Pipe running along X
    addBoxBlob(g.voidField, nx, ny, nz, 12, 12, 6, 6.0, 8.8, 1.6, 5.2, 0.45, 0.48, 0.9, 2.8);
    // Small metallic artifact inside tomb 1
    addBoxBlob(g.metalField, nx, ny, nz, 12, 12, 6, 3.9, 3.5, 2.2, 0.65, 0.55, 0.55, 0.78, 2.4, (i) => {
      g.ferrousField[i] = 0.09;
    });
    finalizeGrid(g);
    return {
      id,
      nameAr: 'مقبرة أثرية وقنوات/أنابيب ممتدة',
      nameEn: 'Necropolis Tombs & Buried Pipes',
      descriptionAr: 'يوضح قدرة الذكاء الاصطناعي على التمييز الهندسي بين قبرين قياسيين وأنبوب ممدود عبر PCA.',
      snapshots: [{ id: 't1', label: 'مسح المقبرة', timestamp: Date.now(), grid: g }],
      ertReadings: generateERTReadingsForGrid(g),
      lorenzSamples: generateLorenzSamplesForGrid(g),
      gprVolume: buildSyntheticGPR(
        12, 6,
        [
          { x: 3.8, z: 2.1, amp: 0.95, polarity: -1 },
          { x: 8.2, z: 2.2, amp: 0.85, polarity: -1 },
          { x: 6.0, z: 1.6, amp: 0.9, polarity: 1 }
        ],
        0.1
      )
    };
  }

  if (id === 'mineral_vein') {
    const g = makeEmptyGrid(nx, ny, nz, 16, 12, 10);
    // Diagonal mineralized quartz/sulfide vein using rotated distance
    const dx = 16 / (nx - 1), dy = 12 / (ny - 1), dz = 10 / (nz - 1);
    for (let z = 0; z < nz; z++) {
      const pz = z * dz;
      for (let y = 0; y < ny; y++) {
        const py = y * dy;
        for (let x = 0; x < nx; x++) {
          const px = x * dx;
          // Vein dipping diagonally across the block
          const veinLine = Math.abs((py - 6) - (px - 8) * 0.45);
          const dipPlane = Math.abs((pz - 4.2) - (px - 8) * 0.28);
          const d = Math.hypot(veinLine / 1.15, dipPlane / 1.25);
          if (d < 1.8) {
            const val = Math.exp(-d * d * 1.15) * 0.92;
            const i = z * nx * ny + y * nx + x;
            g.ipField[i] = val;
            if (val > 0.45 && pz < 4.5) {
              g.metalField[i] = Math.max(g.metalField[i], val * 0.62);
              g.ferrousField[i] = 0.28;
            }
          }
          g.topography2D[y * nx + x] = 0.45 * Math.sin(px * 0.28) + 0.2 * Math.cos(py * 0.45);
        }
      }
    }
    finalizeGrid(g);
    return {
      id,
      nameAr: 'عرق كوارتز وتمعدن كبريتيدي (IP + PI)',
      nameEn: 'Gold-Bearing Quartz/Sulfide Vein (IP)',
      descriptionAr: 'رصد عرق مائل غني بالكبريتيدات والكوارتز عبر الاستقطاب المستحث (IP Chargeability) مع تقييم احتمالي للتمعدن.',
      snapshots: [{ id: 't1', label: 'مسح العروق IP', timestamp: Date.now(), grid: g }],
      ertReadings: generateERTReadingsForGrid(g),
      lorenzSamples: generateLorenzSamplesForGrid(g),
      gprVolume: buildSyntheticGPR(16, 10, [{ x: 8, z: 4.2, amp: 0.78, polarity: 1 }], 0.11)
    };
  }

  if (id === 'timelapse_4d') {
    const t1 = makeEmptyGrid(nx, ny, nz, 12, 12, 7);
    // Dry Season: Chamber looks high resistivity air
    addBoxBlob(t1.voidField, nx, ny, nz, 12, 12, 7, 5.8, 6.0, 2.8, 2.4, 2.0, 1.1, 0.92, 3.2);
    finalizeGrid(t1);

    // Post-rain Season: Water lens expands beneath the chamber!
    const t2 = makeEmptyGrid(nx, ny, nz, 12, 12, 7);
    addBoxBlob(t2.voidField, nx, ny, nz, 12, 12, 7, 5.8, 6.0, 2.8, 2.4, 2.0, 1.1, 0.9, 3.2);
    addBoxBlob(t2.waterField, nx, ny, nz, 12, 12, 7, 6.2, 6.2, 4.9, 3.6, 3.0, 1.25, 0.9, 2.2);
    // Add newly confirmed metallic response check
    addBoxBlob(t2.metalField, nx, ny, nz, 12, 12, 7, 6.1, 5.9, 3.0, 0.75, 0.75, 0.6, 0.82, 2.6, (i) => {
      t2.ferrousField[i] = 0.08;
    });
    finalizeGrid(t2);

    return {
      id,
      nameAr: 'التحليل الزمني 4D (موسم جاف ← بعد المطر)',
      nameEn: '4D Time-Lapse (Dry vs Post-Rain)',
      descriptionAr: 'مقارنة لقطتين زمنيتين لنفس الموقع: إثبات أن الغرفة الهوائية تبقى عالية المقاومية بينما يتمدد الماء بالأسفل.',
      snapshots: [
        { id: 't1', label: 'T1 — موسم جاف', timestamp: Date.now() - 86400000 * 90, soilMoistureNote: 'تربة جافة', grid: t1 },
        { id: 't2', label: 'T2 — بعد الأمطار', timestamp: Date.now(), soilMoistureNote: 'رطوبة عالية', grid: t2 }
      ],
      ertReadings: generateERTReadingsForGrid(t2),
      lorenzSamples: generateLorenzSamplesForGrid(t2),
      gprVolume: buildSyntheticGPR(12, 7, [{ x: 5.8, z: 2.8, amp: 1.0, polarity: -1 }], 0.085)
    };
  }

  if (id === 'iron_clutter') {
    const g = makeEmptyGrid(nx, ny, nz, 10, 10, 5);
    // Surface iron trash spikes
    addBoxBlob(g.metalField, nx, ny, nz, 10, 10, 5, 2.2, 2.4, 0.5, 0.65, 0.65, 0.45, 0.92, 2.2, (i) => {
      g.ferrousField[i] = 0.88;
    });
    addBoxBlob(g.metalField, nx, ny, nz, 10, 10, 5, 7.6, 7.2, 0.6, 0.7, 0.7, 0.48, 0.86, 2.2, (i) => {
      g.ferrousField[i] = 0.84;
    });
    // Deep buried non-ferrous cache hidden beneath clutter
    addBoxBlob(g.metalField, nx, ny, nz, 10, 10, 5, 5.1, 5.0, 2.4, 0.95, 0.85, 0.65, 0.9, 2.8, (i) => {
      g.ferrousField[i] = 0.09;
    });
    // Add artificial single-pixel noise spikes on top slice for despiking test
    g.metalField[3 * nx + 18] = 0.99;
    g.ferrousField[3 * nx + 18] = 0.95;
    g.metalField[19 * nx + 5] = 0.98;
    g.ferrousField[19 * nx + 5] = 0.92;
    finalizeGrid(g);
    return {
      id,
      nameAr: 'اختبار عزل الحديد والتشويش السطحي (Clutter)',
      nameEn: 'High-Clutter Iron Rejection Test',
      descriptionAr: 'نفايات حديدية ومسامير سطحية فوق هدف غير حديدي عميق — مثالي لاختبار Hampel Despike وعزل Ferrous.',
      snapshots: [{ id: 't1', label: 'اختبار التشويش', timestamp: Date.now(), grid: g }],
      ertReadings: generateERTReadingsForGrid(g),
      lorenzSamples: generateLorenzSamplesForGrid(g),
      gprVolume: buildSyntheticGPR(10, 5, [{ x: 5.1, z: 2.4, amp: 0.92, polarity: 1 }], 0.1)
    };
  }

  // Default: Comprehensive Royal Vault + Dual-Confirmed Non-Ferrous Cache + Tomb + Pipe + Iron
  const g = makeEmptyGrid(nx, ny, nz, 12, 12, 6);
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      g.topography2D[y * nx + x] = 0.22 * Math.sin((x / nx) * Math.PI) * Math.cos((y / ny) * Math.PI * 0.5);
    }
  }
  // Main vaulted chamber
  addBoxBlob(g.voidField, nx, ny, nz, 12, 12, 6, 4.2, 4.5, 2.7, 2.15, 1.75, 1.15, 0.95, 3.6);
  // Dual-confirmed Non-Ferrous metallic box INSIDE the chamber!
  addBoxBlob(g.metalField, nx, ny, nz, 12, 12, 6, 4.6, 4.5, 2.95, 0.95, 0.85, 0.65, 0.94, 2.8, (i) => {
    g.ferrousField[i] = 0.08;
  });
  // Secondary Tomb
  addBoxBlob(g.voidField, nx, ny, nz, 12, 12, 6, 9.2, 3.4, 2.0, 1.1, 0.56, 0.68, 0.84, 3.4);
  // Continuous Pipe along X
  addBoxBlob(g.voidField, nx, ny, nz, 12, 12, 6, 6.0, 9.4, 1.5, 4.8, 0.48, 0.46, 0.88, 2.8);
  // Surface ferrous nail/trash
  addBoxBlob(g.metalField, nx, ny, nz, 12, 12, 6, 9.0, 7.6, 0.75, 0.68, 0.65, 0.5, 0.72, 2.2, (i) => {
    g.ferrousField[i] = 0.85;
  });
  finalizeGrid(g);

  return {
    id: 'royal_vault',
    nameAr: 'مسح شامل: غرفة + هدف غير حديدي + قبر + أنبوب + حديد',
    nameEn: 'Royal Vault Fusion (Chamber + Cache + Tomb + Pipe)',
    descriptionAr: 'السيناريو الرئيسي المدمج: غرفة عالية المقاومية تحتوي على كتلة غير حديدية بتأكيد مزدوج (ERT + Lorenz Z2) بجانب قبر وأنبوب وهدف حديدي.',
    snapshots: [{ id: 't1', label: 'المسح المدمج الرئيسي', timestamp: Date.now(), grid: g }],
    ertReadings: generateERTReadingsForGrid(g),
    lorenzSamples: generateLorenzSamplesForGrid(g),
    gprVolume: buildSyntheticGPR(
      12, 6,
      [
        { x: 4.2, z: 2.7, amp: 1.0, polarity: -1 },
        { x: 9.2, z: 2.0, amp: 0.82, polarity: -1 },
        { x: 6.0, z: 1.5, amp: 0.88, polarity: 1 }
      ],
      0.1
    )
  };
}

export const SCENARIO_LIST = [
  { id: 'royal_vault', nameAr: 'مسح شامل مدمج (غرفة + دفين غير حديدي + قبر + أنبوب)', nameEn: 'Royal Vault Fusion' },
  { id: 'deep_cave_water', nameAr: 'كهف عميق ومياه جوفية (ERT 0–18م)', nameEn: 'Deep Cave & Aquifer' },
  { id: 'necropolis_pipes', nameAr: 'مقبرة أثرية وقنوات / أنابيب ممتدة', nameEn: 'Tombs & Buried Pipes' },
  { id: 'mineral_vein', nameAr: 'عرق كوارتز وتمعدن كبريتيدي (IP + PI)', nameEn: 'Quartz / Sulfide Vein (IP)' },
  { id: 'timelapse_4d', nameAr: 'التحليل الزمني 4D (جاف ← بعد المطر)', nameEn: '4D Time-Lapse Verification' },
  { id: 'iron_clutter', nameAr: 'اختبار عزل الحديد والتشويش السطحي', nameEn: 'Iron Clutter Rejection' }
];
