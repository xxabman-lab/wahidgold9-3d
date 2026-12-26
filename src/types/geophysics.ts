export type LanguageCode = 'ar' | 'en' | 'fr';

export type ERTArrayType = 'wenner' | 'schlumberger' | 'dipole_dipole' | 'gradient';

export type ColormapId =
  | 'turbo'
  | 'viridis'
  | 'plasma'
  | 'jet'
  | 'resistivity'
  | 'goldThermal'
  | 'voidMetalDual'
  | 'mono';

export type TargetCategory =
  | 'chamber'
  | 'tomb'
  | 'pipe'
  | 'metal_box'
  | 'water'
  | 'mineral_vein'
  | 'boulder_trash';

export type PolarityType = 'negative_air' | 'positive_metal' | 'positive_water' | 'mixed';

export type SoilType = 'dry_sand' | 'limestone' | 'loam' | 'wet_clay' | 'mineralized';

export type LorenzCoilType = '35cm_dd' | '1x1m' | '1.5x1.5m' | '2x2m';

export type HardwareConnectionMode =
  | 'disconnected'
  | 'ble'
  | 'serial'
  | 'websocket'
  | 'simulator'
  | 'audio_bridge';

export type DeviceProfileId =
  | 'fusion'
  | 'lorenz_z2'
  | 'esp32_ert'
  | 'abem_syscal'
  | 'okm'
  | 'mala_gpr'
  | 'gssi_dzt'
  | 'sensors_software'
  | 'geometrics_bartington'
  | 'minelab_gpx4500'
  | 'minelab_suite'
  | 'custom_serial';

export interface BackgroundSettings {
  preset: 'tactical' | 'gold_logo' | 'obsidian' | 'blueprint' | 'custom';
  customImageDataUrl: string | null;
  opacity: number; // 0.1..1.0 overlay dim
  blurPx: number; // 0..20
  applyTo3D: boolean;
}

export interface MercuryMatch {
  id: string;
  nameAr: string;
  nameEn: string;
  formula: string;
  physicalType: 'metallic' | 'sulfide_red' | 'sulfide_black' | 'amalgam' | 'chloride' | 'myth';
  matchPct: number;
  verifiable: boolean;
  resistivityRange: string;
  ipRange: string;
  densityGcm3: string;
  noteAr: string;
}

export interface RockStoneMatch {
  id: string;
  nameAr: string;
  nameEn: string;
  gemstoneHostsAr: string;
  matchPct: number;
  resistivityRange: string;
  permittivityEr: string;
  velocityMPerNs: number;
  ipRange: string;
  magneticClass: string;
  noteAr: string;
}

export interface LiveProbeReading {
  active: boolean;
  source: '3d' | 'cscan' | 'bscan' | 'ert';
  screenX: number;
  screenY: number;
  x: number;
  y: number;
  depthM: number;
  gps: GeoCoordinate;
  resistivityOhmM: number;
  voidPct: number;
  metalPct: number;
  ferrousPct: number;
  ipMvv: number;
  waterPct: number;
  nearestTargetLabel: string | null;
  nearestTargetCategory: TargetCategory | null;
  metalSummaryAr: string;
  topMetalNameAr: string;
  topMetalPct: number;
  topRock: RockStoneMatch;
  topMercury: MercuryMatch;
  allRocks: RockStoneMatch[];
  allMercury: MercuryMatch[];
}

export interface GeoCoordinate {
  lat: number;
  lon: number;
  altM?: number;
  accuracyM?: number;
}

export interface VoxelGrid3D {
  nx: number;
  ny: number;
  nz: number;
  sizeX: number; // meters
  sizeY: number; // meters
  sizeZ: number; // max depth in meters
  originGps: GeoCoordinate;
  topography2D: Float32Array; // size nx * ny (elevation offset in m)
  voidField: Float32Array; // 0..1 normalized high-resistivity cavity / GPR void strength
  metalField: Float32Array; // 0..1 normalized PI/VLF metal anomaly
  ferrousField: Float32Array; // 0..1 ferrous indicator fraction
  ipField: Float32Array; // 0..1 induced polarization chargeability (sulfide/quartz veins)
  waterField: Float32Array; // 0..1 conductive groundwater probability
  resistivityOhmM: Float32Array; // physical inverted resistivity (Ohm*m)
  fusedField: Float32Array; // weighted sensor fusion volume
}

export interface SurveySnapshot {
  id: string;
  label: string;
  timestamp: number;
  soilMoistureNote?: string;
  grid: VoxelGrid3D;
}

export interface Survey4D {
  snapshots: SurveySnapshot[];
  activeIndex: number;
  compareIndex: number;
  blendAlpha: number; // 0 = activeIndex, 1 = compareIndex
  diffMode: boolean;
}

export interface LorenzChannelSample {
  x: number;
  y: number;
  ch1: number; // 15 us
  ch2: number; // 35 us
  ch3: number; // 70 us
  ch4: number; // 140 us
  ch5: number; // 260 us
  ch6: number; // 450 us
  feRatio: number; // 0 = pure non-ferrous, 1 = pure ferrous
  groundBalance: number;
  gps?: GeoCoordinate;
  timestamp?: number;
}

export interface ERTReading {
  x: number;
  y: number;
  a: number; // electrode spacing in meters
  n?: number; // multiplier for dipole/schlumberger
  arrayType: ERTArrayType;
  rhoApparent: number; // Ohm*m
  depthEst: number; // meters
  voltageV: number;
  currentMa: number;
  spMv: number; // self-potential baseline
  ipChargeability: number; // mV/V
  contactOhm: number; // electrode contact resistance
  snrPct: number; // stacking repeatability SNR %
  batteryV: number;
  timestamp: number;
}

export interface GPRVolume {
  tracesX: number;
  tracesY: number;
  samplesZ: number;
  sizeX: number;
  sizeY: number;
  dtNs: number; // two-way sampling interval in nanoseconds
  velocityMPerNs: number;
  rawSliceXZ: Float32Array; // unmigrated B-scan (hyperbolas visible!)
  migratedSliceXZ: Float32Array; // Kirchhoff migrated focused B-scan
  format: 'SEG-Y' | 'DZT' | 'RD3' | 'DT1' | 'SYNTHETIC';
}

export interface MetalProbabilities {
  gold: number;
  silver: number;
  copper: number;
  bronze: number;
  aluminum: number;
  iron: number;
}

export interface MetalSignature {
  tauFastUs: number;
  tauSlowUs: number;
  conductivityIndex: number; // 0..100
  ferrousIndex: number; // 0..100 (higher = more ferrous)
  mineralizationIndex: number; // 0..100
  probabilities: MetalProbabilities; // sums to 100
  channels6: [number, number, number, number, number, number];
  depthEstM: number;
  sizeEstCm: number;
  confidenceNote: string;
}

export interface TargetMorphology {
  elongation: number; // L1 / L2
  planarity: number; // (L2 - L3) / L1
  compactness: number; // L3 / L1
  linearity: number; // (L1 - L2) / L1
  strikeDeg: number; // azimuth angle 0..180 deg
}

export interface Target3D {
  id: string;
  label: string;
  category: TargetCategory;
  confidence: number; // 0..100
  excavationPriority: number; // 1..100
  bbox: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  centroid: { x: number; y: number; z: number };
  dimensions: { length: number; width: number; height: number };
  depthM: number;
  volumeM3: number;
  surfaceAreaM2: number;
  morphology: TargetMorphology;
  polarity: PolarityType;
  avgResistivityOhmM: number;
  avgIpChargeability: number;
  peakMetalValue: number;
  metalSignature?: MetalSignature;
  fusionConfirmed: boolean;
  explainReasons: string[];
  voxelCount: number;
}

export interface DSPSettings {
  soilType: SoilType;
  soilVelocity: number; // m/ns
  enableDewow: boolean;
  enableDespike: boolean;
  enableMedian: boolean;
  enableDestripe: boolean;
  enableMigration: boolean;
  interpolationMethod: 'kriging' | 'bicubic' | 'idw';
  secGain: number; // 0.5..3.0
  isoThreshold: number; // 0.1..0.85
  ertIterations: number; // 1..10
  fusionWeights: {
    voidWeight: number;
    metalWeight: number;
    ipWeight: number;
    waterWeight: number;
  };
}

export interface LayerVisibility {
  soilCutaway: boolean;
  voids: boolean;
  nonFerrous: boolean;
  ferrous: boolean;
  water: boolean;
  mineralVeins: boolean;
  wireframeOverlay: boolean;
  topography: boolean;
  boundingBoxes: boolean;
  sliceZ: boolean;
  sliceX: boolean;
  sliceY: boolean;
  piHeatmap: boolean;
  compass: boolean;
}

export interface TrainingSample {
  id: string;
  timestamp: number;
  category: TargetCategory;
  notes?: string;
  features: [number, number, number, number, number, number, number];
  // [elongation, compactness, linearity, depthNorm, volumeLog, metalVal, ferrousFrac]
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  kind: 'parser' | 'filter' | 'colormap' | 'rule';
  enabled: boolean;
  builtin?: boolean;
  config?: Record<string, unknown>;
}

export interface SurveyProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  scenarioId?: string;
  deviceProfile: DeviceProfileId;
  dsp: DSPSettings;
  snapshots: SurveySnapshot[];
  ertReadings: ERTReading[];
  lorenzSamples: LorenzChannelSample[];
  gprVolume?: GPRVolume;
  notes?: string;
}

export interface Measurement3D {
  p1: { x: number; y: number; z: number } | null;
  p2: { x: number; y: number; z: number } | null;
  distanceM: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface SurveyPlan {
  goalLabel: string;
  recommendedSensors: string[];
  gridSizeX: number;
  gridSizeY: number;
  lineSpacingM: number;
  stationSpacingM: number;
  walkPattern: 'zigzag' | 'parallel';
  lorenzCoil: LorenzCoilType;
  ertSpacingsA: number[];
  ertArray: ERTArrayType;
  estimatedMinutes: number;
  estimatedPoints: number;
  steps: string[];
  physicsCaution: string;
}

export interface ScanQualityAudit {
  score: number; // 0..100
  status: 'excellent' | 'good' | 'caution' | 'poor';
  snrEstimateDb: number;
  coveragePct: number;
  issues: string[];
  recommendations: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
}
