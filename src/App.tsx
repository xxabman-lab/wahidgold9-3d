import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, Box, Target } from 'lucide-react';
import {
  BackgroundSettings,
  ColormapId,
  DSPSettings,
  DeviceProfileId,
  ERTArrayType,
  ERTReading,
  GPRVolume,
  HardwareConnectionMode,
  LanguageCode,
  LayerVisibility,
  LiveProbeReading,
  LorenzChannelSample,
  Measurement3D,
  PluginManifest,
  Survey4D,
  SurveyPlan,
  SurveyProject,
  Target3D,
  TargetCategory,
  TrainingSample
} from './types/geophysics';
import { TRANSLATIONS } from './i18n/translations';
import { createScenario } from './engine/simulation/syntheticScenarios';
import { applyDSPPipelineToGrid, compute4DSnapshotGrid } from './engine/dsp/sensorFusion';
import { buildVoxelGridFromStepCells, StepScanCell } from './engine/dsp/stepGridBuilder';
import { inspectVoxelPoint } from './engine/dsp/geologyMercury';
import { buildGridFromLorenzSamples } from './engine/parsers/lorenzZ2Parser';
import {
  addTrainingSample,
  classifyTargets,
  getModelStats,
  setTrainingSamples
} from './engine/ai/targetClassifier';
import { auditScanQuality } from './engine/ai/fieldCopilot';
import { importSurveyFile } from './engine/parsers/universalImporter';
import { buildGridFromERTReadings } from './engine/parsers/ertJsonCsvParser';
import { HardwareBridge } from './engine/hardware/hardwareBridge';
import { loadPlugins, savePlugins } from './plugins/pluginRegistry';
import {
  deleteCustomDevice,
  deleteGeoMarker,
  deleteProjectFromDb,
  listProjectsFromDb,
  loadBackgroundSettings,
  loadCachedRegistry,
  loadCustomDevices,
  loadGeoMarkers,
  loadProjectFromDb,
  loadTrainingSamplesFromDb,
  ProjectSummary,
  saveBackgroundSettings,
  saveCachedRegistry,
  saveCustomDevice,
  saveGeoMarker,
  saveProjectToDb,
  saveTrainingSampleToDb
} from './storage/projectDb';
import {
  AudioInputDeviceInfo,
  AudioTelemetryFrame,
  AudioThresholdBaseline,
  buildVoxelGridFromAudioGrid,
  exportMinelabAudioCsv,
  fuseMinelabAudioWithERT,
  Gpx4500AudioBridge,
  MinelabAudioScanPoint
} from './hardware/gpx4500AudioBridge';
import { getMinelabProfile, MinelabModelId } from './hardware/minelabSuite';
import { CachedRegistryRecord, CustomDeviceSpec } from './hardware/deviceRegistry';
import { computeSha256Seal } from './engine/fieldQuality';
import { serializeProjectToJSON } from './engine/parsers/universalImporter';
import { GeoMarker, SoilProfile } from './engine/fieldQuality';
import { DualFrequencyGPRResult } from './importers/top4GprParsers';
import { RtkGnssFix } from './importers/worldDevicesParsers';
import { HeaderBar } from './components/HeaderBar';
import { LeftControlDock } from './components/LeftControlDock';
import { Viewport3DHandle, Viewport3DStage } from './components/Viewport3DStage';
import { Scientific2DPanels } from './components/Scientific2DPanels';
import { RightAnalyticsDock } from './components/RightAnalyticsDock';
import { GuidedScanOverlay } from './components/GuidedScanOverlay';
import { HardwareConnectModal } from './components/HardwareConnectModal';
import { Features50Modal } from './components/Features50Modal';
import { PluginManagerModal } from './components/PluginManagerModal';
import { ReportExportModal } from './components/ReportExportModal';
import { ProjectsModal } from './components/ProjectsModal';
import { BackgroundModal } from './components/BackgroundModal';
import { ArGroundOverlay } from './components/ArGroundOverlay';
import { HardwareAdvisorModal } from './components/HardwareAdvisorModal';
import { ProToolsHubModal } from './components/ProToolsHubModal';
import { SatellitePinModal } from './components/SatellitePinModal';
import { RadarSweepModal } from './components/RadarSweepModal';
import { UpdatesHubModal } from './components/UpdatesHubModal';
import { HoverProbeHit } from './engine/renderer3d/SceneEngine';
import { Feature102Item } from './data/features102';

const DEFAULT_BG: BackgroundSettings = {
  preset: 'tactical',
  customImageDataUrl: null,
  opacity: 0.72,
  blurPx: 2,
  applyTo3D: false
};

const DEFAULT_DSP: DSPSettings = {
  soilType: 'loam',
  soilVelocity: 0.1,
  enableDewow: true,
  enableDespike: true,
  enableMedian: true,
  enableDestripe: true,
  enableMigration: true,
  interpolationMethod: 'kriging',
  secGain: 1.3,
  isoThreshold: 0.35,
  ertIterations: 6,
  fusionWeights: {
    voidWeight: 1.0,
    metalWeight: 1.0,
    ipWeight: 0.9,
    waterWeight: 0.85
  }
};

const DEFAULT_LAYERS: LayerVisibility = {
  soilCutaway: true,
  voids: true,
  nonFerrous: true,
  ferrous: true,
  water: true,
  mineralVeins: true,
  wireframeOverlay: false,
  topography: true,
  boundingBoxes: true,
  sliceZ: true,
  sliceX: false,
  sliceY: false,
  piHeatmap: true,
  compass: true
};

export default function App() {
  const [lang, setLang] = useState<LanguageCode>('ar');
  const [scenarioId, setScenarioId] = useState('royal_vault');
  const [deviceProfile, setDeviceProfile] = useState<DeviceProfileId>('fusion');
  const [dsp, setDsp] = useState<DSPSettings>(DEFAULT_DSP);
  const [layers, setLayers] = useState<LayerVisibility>(DEFAULT_LAYERS);
  const [colormap, setColormap] = useState<ColormapId>('turbo');

  // Core survey state
  const [survey4D, setSurvey4D] = useState<Survey4D>(() => {
    const bundle = createScenario('royal_vault');
    return { snapshots: bundle.snapshots, activeIndex: 0, compareIndex: 0, blendAlpha: 0, diffMode: false };
  });
  const [ertReadings, setErtReadings] = useState<ERTReading[]>(() => createScenario('royal_vault').ertReadings);
  const [lorenzSamples, setLorenzSamples] = useState<LorenzChannelSample[]>(() => createScenario('royal_vault').lorenzSamples);
  const [gprVolume, setGprVolume] = useState<GPRVolume | undefined>(() => createScenario('royal_vault').gprVolume);
  const [lastImportedLabel, setLastImportedLabel] = useState<string | null>(null);

  // Slicers & Measurement
  const [sliceZ, setSliceZ] = useState(2.6);
  const [sliceX, setSliceX] = useState(6.0);
  const [sliceY, setSliceY] = useState(4.5);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurement, setMeasurement] = useState<Measurement3D>({
    p1: null, p2: null, distanceM: 0, dx: 0, dy: 0, dz: 0
  });
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'controls' | 'viewport' | 'analytics'>('viewport');

  // Modals & Overlays
  const [guidedOpen, setGuidedOpen] = useState(false);
  const [guidedDemoPop, setGuidedDemoPop] = useState(false);
  const [activePlan, setActivePlan] = useState<SurveyPlan | null>(null);
  const [hwOpen, setHwOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [copilotTabHint, setCopilotTabHint] = useState<'planner' | 'chat' | 'physics' | undefined>(undefined);

  // Plugins & Storage
  const [plugins, setPlugins] = useState<PluginManifest[]>(() => loadPlugins());
  const [savedProjects, setSavedProjects] = useState<ProjectSummary[]>([]);
  const [modelSampleCount, setModelSampleCount] = useState(0);

  // Live Hardware Bridge + Probe + Wallpaper
  const [hwMode, setHwMode] = useState<HardwareConnectionMode>('disconnected');
  const [hwName, setHwName] = useState('');
  const [hwLogs, setHwLogs] = useState<string[]>([]);
  const [latestReading, setLatestReading] = useState<ERTReading | null>(null);
  const [liveAuto3D, setLiveAuto3D] = useState(true);
  const liveAuto3DRef = useRef(liveAuto3D);
  liveAuto3DRef.current = liveAuto3D;
  const liveErtBufRef = useRef<ERTReading[]>([]);
  const liveLorenzBufRef = useRef<LorenzChannelSample[]>([]);
  const [bgOpen, setBgOpen] = useState(false);
  const [bgSettings, setBgSettings] = useState<BackgroundSettings>(DEFAULT_BG);
  const [sunlightMode, setSunlightMode] = useState(false);
  const [arOpen, setArOpen] = useState(false);
  const [proLabOpen, setProLabOpen] = useState(false);
  const [advisorOpen, setAdvisorOpen] = useState(false);
  const [satelliteOpen, setSatelliteOpen] = useState(false);
  const [radarSweepOpen, setRadarSweepOpen] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [hwInitialTab, setHwInitialTab] = useState<'connect' | 'minelab' | 'wiring'>('connect');
  const [guidedInitialMode, setGuidedInitialMode] = useState<'fusion' | 'ert' | 'lorenz' | 'minelab_audio' | undefined>(undefined);
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [cachedRegistry, setCachedRegistry] = useState<CachedRegistryRecord | null>(null);
  const [customDevices, setCustomDevices] = useState<CustomDeviceSpec[]>([]);

  // Minelab GPX 4500 & Complete Minelab Suite Live Audio Bridge state
  const audioBridgeRef = useRef<Gpx4500AudioBridge | null>(null);
  const [audioRunning, setAudioRunning] = useState(false);
  const [audioSimMode, setAudioSimMode] = useState(false);
  const [audioModelId, setAudioModelId] = useState<MinelabModelId>('gpx4500');
  const [audioCoil, setAudioCoil] = useState<string>('11" DD');
  const [audioInputs, setAudioInputs] = useState<AudioInputDeviceInfo[]>([]);
  const [audioFrame, setAudioFrame] = useState<AudioTelemetryFrame | null>(null);
  const [audioBaseline, setAudioBaseline] = useState<AudioThresholdBaseline>({
    baselineRmsDb: -32,
    baselinePitchHz: 320,
    noiseFloorDb: -30,
    sampleCount: 0,
    calibratedAt: 0
  });
  const [minelabAudioPoints, setMinelabAudioPoints] = useState<MinelabAudioScanPoint[]>([]);
  const [satInitial, setSatInitial] = useState<{ lat: number; lon: number; title: string } | null>(null);
  const [normalizeMoisture4D, setNormalizeMoisture4D] = useState(true);
  const [dualFreqGpr, setDualFreqGpr] = useState<DualFrequencyGPRResult | undefined>(undefined);
  const [rtkFix, setRtkFix] = useState<RtkGnssFix | null>(null);
  const [sha256Seal, setSha256Seal] = useState<string | null>(null);
  const [terrainOverlayUrl, setTerrainOverlayUrl] = useState<string | null>(null);
  const [geoMarkers, setGeoMarkers] = useState<GeoMarker[]>([]);
  const [probeTouchLock, setProbeTouchLock] = useState(false);
  const [liveProbe, setLiveProbe] = useState<LiveProbeReading | null>(null);
  const bridgeRef = useRef<HardwareBridge | null>(null);
  const viewportRef = useRef<Viewport3DHandle>(null);

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
  }, []);

  const t = TRANSLATIONS[lang];

  // Sync RTL/LTR & document title
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Load persisted AI training samples, projects list & custom wallpaper
  useEffect(() => {
    loadTrainingSamplesFromDb().then((samples) => {
      if (samples.length > 0) {
        setTrainingSamples(samples);
        setModelSampleCount(samples.length);
      }
    });
    loadBackgroundSettings().then((savedBg) => {
      if (savedBg) setBgSettings(savedBg);
    });
    loadGeoMarkers().then(setGeoMarkers);
    listProjectsFromDb().then(setSavedProjects);
    loadCustomDevices().then(setCustomDevices);
    loadCachedRegistry().then(setCachedRegistry);

    const onOnline = () => setIsNetworkOnline(true);
    const onOffline = () => setIsNetworkOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    // Optional URL demo hooks for live screenshots & guided quick-start
    const params = new URLSearchParams(window.location.search);
    const demo = params.get('demo');
    if (demo === 'scan') {
      setGuidedDemoPop(true);
      setGuidedOpen(true);
    } else if (demo === 'prolab') {
      setProLabOpen(true);
    } else if (demo === 'advisor') {
      setAdvisorOpen(true);
    } else if (demo === 'hardware') {
      setHwInitialTab('connect');
      setHwOpen(true);
    } else if (demo === 'minelab') {
      setHwInitialTab('minelab');
      setHwOpen(true);
    } else if (demo === 'updates') {
      setUpdatesOpen(true);
    } else if (demo === 'radar') {
      setRadarSweepOpen(true);
    } else if (demo === 'satellite') {
      setSatelliteOpen(true);
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Initialize Minelab GPX 4500 & Suite Audio Bridge once
  useEffect(() => {
    audioBridgeRef.current = new Gpx4500AudioBridge((frame) => {
      setAudioFrame(frame);
    });
    return () => {
      audioBridgeRef.current?.stop();
    };
  }, []);

  const handleBgChange = useCallback((next: BackgroundSettings) => {
    setBgSettings(next);
    saveBackgroundSettings(next);
  }, []);

  // Initialize HardwareBridge once (ERT + Lorenz Z2 + NMEA GPS live streaming!)
  useEffect(() => {
    bridgeRef.current = new HardwareBridge({
      onReading: (r) => {
        setLatestReading(r);
        setErtReadings((prev) => [...prev.slice(-240), r]);
        liveErtBufRef.current = [...liveErtBufRef.current.slice(-180), r];
        if (liveAuto3DRef.current && liveErtBufRef.current.length >= 4) {
          const liveGrid = buildGridFromERTReadings(liveErtBufRef.current, 20, 20, 14, 4);
          setSurvey4D({
            snapshots: [{ id: 'live-ert', label: 'بث حي ESP32 ERT', timestamp: Date.now(), grid: liveGrid }],
            activeIndex: 0, compareIndex: 0, blendAlpha: 0, diffMode: false
          });
          setLastImportedLabel('LIVE ERT');
        }
      },
      onLorenzSample: (s) => {
        setLorenzSamples((prev) => [...prev.slice(-240), s]);
        liveLorenzBufRef.current = [...liveLorenzBufRef.current.slice(-180), s];
        if (liveAuto3DRef.current && liveLorenzBufRef.current.length >= 4) {
          const liveGrid = buildGridFromLorenzSamples(liveLorenzBufRef.current, 20, 20, 14);
          setSurvey4D({
            snapshots: [{ id: 'live-z2', label: 'بث حي Lorenz Z2', timestamp: Date.now(), grid: liveGrid }],
            activeIndex: 0, compareIndex: 0, blendAlpha: 0, diffMode: false
          });
          setLastImportedLabel('LIVE Z2');
        }
      },
      onGpsFix: (fix) => {
        setSurvey4D((prev) => {
          const first = prev.snapshots[0];
          if (!first) return prev;
          return {
            ...prev,
            snapshots: [{ ...first, grid: { ...first.grid, originGps: fix } }, ...prev.snapshots.slice(1)]
          };
        });
      },
      onLog: (line) => setHwLogs((prev) => [...prev.slice(-80), line]),
      onStatusChange: (mode, name) => {
        setHwMode(mode);
        setHwName(name);
      },
      onError: (msg) => showToast(msg)
    });
    return () => {
      bridgeRef.current?.disconnect();
    };
  }, [showToast]);

  // Compute active 3D/4D grid + DSP processing pipeline
  const rawActiveGrid = useMemo(() => {
    const snaps = survey4D.snapshots;
    if (snaps.length >= 2) {
      return compute4DSnapshotGrid(
        snaps[0].grid,
        snaps[1].grid,
        survey4D.blendAlpha,
        survey4D.diffMode,
        normalizeMoisture4D
      );
    }
    return snaps[0].grid;
  }, [survey4D, normalizeMoisture4D]);

  const processedGrid = useMemo(
    () => applyDSPPipelineToGrid(rawActiveGrid, dsp),
    [rawActiveGrid, dsp]
  );

  const targets = useMemo(
    () => classifyTargets(processedGrid, dsp.isoThreshold),
    [processedGrid, dsp.isoThreshold]
  );

  const selectedTarget = useMemo(() => {
    if (selectedTargetId) {
      const hit = targets.find((tg) => tg.id === selectedTargetId);
      if (hit) return hit;
    }
    return targets[0] ?? null;
  }, [targets, selectedTargetId]);

  const audit = useMemo(
    () => auditScanQuality(processedGrid, targets),
    [processedGrid, targets]
  );

  // Live probe handlers (mouse hover / touch inspect) — decoupled from mesh rebuilds
  const handle3DHoverProbe = useCallback(
    (hit: HoverProbeHit | null) => {
      if (!hit) {
        setLiveProbe(null);
        return;
      }
      setLiveProbe(
        inspectVoxelPoint(processedGrid, targets, hit.x, hit.y, hit.depthM, '3d', hit.screenX, hit.screenY)
      );
    },
    [processedGrid, targets]
  );

  const handleCanvasProbe = useCallback(
    (hit: { x: number; y: number; depthM: number; source: 'cscan' | 'bscan' | 'ert'; screenX: number; screenY: number } | null) => {
      if (!hit) {
        setLiveProbe(null);
        return;
      }
      setLiveProbe(
        inspectVoxelPoint(processedGrid, targets, hit.x, hit.y, hit.depthM, hit.source, hit.screenX, hit.screenY)
      );
    },
    [processedGrid, targets]
  );

  // Resolve full-app background wallpaper CSS
  const wallpaperStyle: React.CSSProperties | null = useMemo(() => {
    if (bgSettings.preset === 'tactical') return null;
    if (bgSettings.preset === 'gold_logo') {
      return { backgroundImage: 'url(./icons/wahidgold9-logo.jpg?v=6.2)', backgroundSize: 'cover', backgroundPosition: 'center' };
    }
    if (bgSettings.preset === 'obsidian') {
      return { background: 'radial-gradient(circle at top, #281f0f 0%, #050507 75%)' };
    }
    if (bgSettings.preset === 'blueprint') {
      return { background: 'linear-gradient(135deg, #04192d 0%, #0a3656 50%, #041322 100%)' };
    }
    if (bgSettings.preset === 'custom' && bgSettings.customImageDataUrl) {
      return { backgroundImage: `url(${bgSettings.customImageDataUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' };
    }
    return null;
  }, [bgSettings]);

  // Switch synthetic scenario
  const handleScenarioChange = (id: string) => {
    setScenarioId(id);
    const bundle = createScenario(id);
    setSurvey4D({
      snapshots: bundle.snapshots,
      activeIndex: 0,
      compareIndex: bundle.snapshots.length > 1 ? 1 : 0,
      blendAlpha: 0,
      diffMode: false
    });
    setErtReadings(bundle.ertReadings);
    setLorenzSamples(bundle.lorenzSamples);
    setGprVolume(bundle.gprVolume);
    setLastImportedLabel(null);
    setSelectedTargetId(null);

    const g = bundle.snapshots[0].grid;
    setSliceZ(Number((g.sizeZ * 0.44).toFixed(1)));
    setSliceX(Number((g.sizeX * 0.5).toFixed(1)));
    setSliceY(Number((g.sizeY * 0.45).toFixed(1)));
    showToast(`تم تحميل سيناريو: ${bundle.nameAr}`);
  };

  // Universal file import
  const handleFileImport = async (file: File) => {
    try {
      const res = await importSurveyFile(file, dsp.soilVelocity);
      if (res.project) {
        setSurvey4D({
          snapshots: res.project.snapshots,
          activeIndex: 0,
          compareIndex: res.project.snapshots.length > 1 ? 1 : 0,
          blendAlpha: 0,
          diffMode: false
        });
        if (res.project.dsp) setDsp(res.project.dsp);
      } else {
        setSurvey4D({
          snapshots: [{ id: `imp-${Date.now()}`, label: file.name, timestamp: Date.now(), grid: res.grid }],
          activeIndex: 0,
          compareIndex: 0,
          blendAlpha: 0,
          diffMode: false
        });
      }
      if (res.ertReadings) setErtReadings(res.ertReadings);
      if (res.lorenzSamples) setLorenzSamples(res.lorenzSamples);
      if (res.gprVolume) setGprVolume(res.gprVolume);
      if (res.dualFreqGpr) setDualFreqGpr(res.dualFreqGpr);
      if (res.rtkFix) setRtkFix(res.rtkFix);
      if (res.sha256Seal) setSha256Seal(res.sha256Seal);
      setLastImportedLabel(res.formatLabel);
      setSliceZ(Number((res.grid.sizeZ * 0.45).toFixed(1)));
      setSliceX(Number((res.grid.sizeX * 0.5).toFixed(1)));
      setSliceY(Number((res.grid.sizeY * 0.5).toFixed(1)));
      setSelectedTargetId(null);
      showToast(`✓ تم استيراد الملف بنجاح (${res.formatLabel})`);
    } catch (e) {
      showToast(`⚠ خطأ في الاستيراد: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // On-device AI ground-truth confirmation
  const handleConfirmExcavation = async (tg: Target3D, confirmedCat: TargetCategory) => {
    const sample: TrainingSample = {
      id: `tr-${Date.now()}`,
      timestamp: Date.now(),
      category: confirmedCat,
      notes: tg.label,
      features: [
        Math.min(5, tg.morphology.elongation) / 5,
        tg.morphology.compactness,
        tg.morphology.linearity,
        Math.min(1, tg.depthM / Math.max(1, processedGrid.sizeZ)),
        Math.min(1, Math.log10(1 + tg.volumeM3) / 2.2),
        tg.peakMetalValue,
        tg.metalSignature ? tg.metalSignature.ferrousIndex / 100 : 0.1
      ]
    };
    addTrainingSample(sample);
    await saveTrainingSampleToDb(sample);
    setModelSampleCount(getModelStats().count);
    showToast(`✓ تم تدريب نموذج الذكاء محلياً على نتيجة "${t.categories[confirmedCat]}".`);
  };

  const buildCurrentProject = (): SurveyProject => ({
    id: `wg9-${scenarioId}`,
    name: `wahidgold9_${scenarioId}`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    scenarioId,
    deviceProfile,
    dsp,
    snapshots: survey4D.snapshots,
    ertReadings,
    lorenzSamples,
    gprVolume
  });

  const handleSaveProject = async () => {
    try {
      await saveProjectToDb(buildCurrentProject());
      setSavedProjects(await listProjectsFromDb());
      showToast('✓ تم حفظ المشروع في الذاكرة المحلية (IndexedDB — يعمل دون إنترنت).');
    } catch {
      showToast('⚠ تعذر الحفظ في IndexedDB، يمكنك التصدير بصيغة .wg9.');
    }
  };

  const handleLoadProject = async (id: string) => {
    const proj = await loadProjectFromDb(id);
    if (!proj) return;
    setSurvey4D({
      snapshots: proj.snapshots,
      activeIndex: 0,
      compareIndex: proj.snapshots.length > 1 ? 1 : 0,
      blendAlpha: 0,
      diffMode: false
    });
    setErtReadings(proj.ertReadings);
    setLorenzSamples(proj.lorenzSamples);
    setGprVolume(proj.gprVolume);
    if (proj.dsp) setDsp(proj.dsp);
    setLastImportedLabel('IndexedDB');
    showToast(`✓ تم فتح المشروع: ${proj.name}`);
  };

  const handleDeleteProject = async (id: string) => {
    await deleteProjectFromDb(id);
    setSavedProjects(await listProjectsFromDb());
  };

  const handleSelectTarget = (tg: Target3D) => {
    setSelectedTargetId(tg.id);
    setSliceZ(Math.min(processedGrid.sizeZ, Math.max(0.1, tg.depthM)));
    viewportRef.current?.focusOnTarget(tg);
  };

  const handleFinishGuided3D = (readings: ERTReading[]) => {
    const grid = buildGridFromERTReadings(readings, 24, 24, 16, dsp.ertIterations);
    setSurvey4D({
      snapshots: [{ id: `live-${Date.now()}`, label: 'مسح ميداني مباشر ERT', timestamp: Date.now(), grid }],
      activeIndex: 0,
      compareIndex: 0,
      blendAlpha: 0,
      diffMode: false
    });
    setErtReadings(readings);
    setLastImportedLabel('LIVE ERT');
    setSliceZ(Number((grid.sizeZ * 0.45).toFixed(1)));
    showToast(`✓ تم بناء المجسم 3D من ${readings.length} قراءة ميدانية!`);
  };

  const handleFinishGuidedCells = (
    cells: StepScanCell[],
    cols: number,
    rows: number,
    stepM: number,
    spacingA: number
  ) => {
    const maxDepth = Math.max(4.5, Number((spacingA * 1.1).toFixed(1)));
    const grid = buildVoxelGridFromStepCells(cells, cols, rows, stepM, maxDepth, 24, 24, 16);
    setSurvey4D({
      snapshots: [{ id: `step3d-${Date.now()}`, label: `مسح الخطوات (${cells.length} مربع)`, timestamp: Date.now(), grid }],
      activeIndex: 0,
      compareIndex: 0,
      blendAlpha: 0,
      diffMode: false
    });
    const newErt: ERTReading[] = cells.map((c, idx) => ({
      x: c.x, y: c.y, a: spacingA, arrayType: 'wenner',
      rhoApparent: c.rhoOhmM, depthEst: c.depthEstM,
      voltageV: Number(((c.rhoOhmM * 0.025) / (2 * Math.PI * spacingA)).toFixed(4)),
      currentMa: 25, spMv: 1.0, ipChargeability: c.ipMvv,
      contactOhm: 400, snrPct: 96, batteryV: 12.6, timestamp: c.timestamp + idx
    }));
    setErtReadings(newErt);
    setLastImportedLabel('STEP 3D');
    setSliceZ(Number((grid.sizeZ * 0.45).toFixed(1)));
    setSliceX(Number((grid.sizeX * 0.5).toFixed(1)));
    setSliceY(Number((grid.sizeY * 0.5).toFixed(1)));
    showToast(`✓ تم تحويل ${cells.length} مربع خطوة إلى مجسم ثلاثي الأبعاد!`);
  };

  const handleFinishMinelab3D = (
    points: MinelabAudioScanPoint[],
    cols: number,
    rows: number,
    stepM: number,
    coilType: string,
    modelId: MinelabModelId
  ) => {
    const grid = buildVoxelGridFromAudioGrid(points, cols, rows, stepM, coilType, modelId);
    const prof = getMinelabProfile(modelId);
    setMinelabAudioPoints(points);
    setSurvey4D({
      snapshots: [{ id: `mlab-${Date.now()}`, label: `${prof.shortName} Audio (${points.length} مربع)`, timestamp: Date.now(), grid }],
      activeIndex: 0, compareIndex: 0, blendAlpha: 0, diffMode: false
    });
    setLastImportedLabel(`${prof.shortName} AUDIO`);
    setSliceZ(Number((grid.sizeZ * 0.45).toFixed(1)));
    showToast(`✓ تم بناء خريطة الشذوذ الصوتي 3D لـ ${prof.name} (${points.length} نقطة).`);
  };

  const handleFuseMinelabWithErt = (pts?: MinelabAudioScanPoint[]) => {
    const activePts = pts && pts.length > 0 ? pts : minelabAudioPoints;
    if (activePts.length === 0) {
      showToast('⚠ امسح مربعات Minelab GPX 4500 أولاً قبل الدمج.');
      return;
    }
    const { fusedGrid, jointSummary, overlapCount } = fuseMinelabAudioWithERT(processedGrid, activePts);
    setSurvey4D({
      snapshots: [{ id: `joint-mlab-${Date.now()}`, label: 'دمج ERT + Minelab Audio', timestamp: Date.now(), grid: fusedGrid }],
      activeIndex: 0, compareIndex: 0, blendAlpha: 0, diffMode: false
    });
    setLastImportedLabel('JOINT ERT+GPX');
    showToast(`✓ تم الدمج العكسي المشترك: ${overlapCount} نقطة تتقاطع مع فراغ ERT (ثقة قصوى ${jointSummary.maxConfidencePct}%).`);
  };

  const handleExportMinelabCsv = async (pts?: MinelabAudioScanPoint[]) => {
    const activePts = pts && pts.length > 0 ? pts : minelabAudioPoints;
    if (activePts.length === 0) return;
    const body = exportMinelabAudioCsv(activePts);
    const seal = await computeSha256Seal(body);
    const sealedCsv = exportMinelabAudioCsv(activePts, seal);
    const blob = new Blob([sealedCsv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wahidgold9_minelab_${audioModelId}_${Date.now()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setSha256Seal(seal);
    showToast(`✓ تم تصدير جلسة ${audioModelId.toUpperCase()} CSV مع ختم SHA-256.`);
  };

  const handleExportMinelabWg9 = () => {
    if (minelabAudioPoints.length === 0) return;
    const grid = buildVoxelGridFromAudioGrid(minelabAudioPoints, 6, 5, 1.0, audioCoil, audioModelId);
    const proj: SurveyProject = {
      ...buildCurrentProject(),
      name: `wahidgold9_minelab_${audioModelId}`,
      deviceProfile: audioModelId === 'gpx4500' ? 'minelab_gpx4500' : 'minelab_suite',
      snapshots: [{ id: `mlab-${Date.now()}`, label: `${audioModelId.toUpperCase()} Audio`, timestamp: Date.now(), grid }],
      notes: 'Minelab Live Audio Anomaly Heatmap (Audio Signal — Not Direct GPR Depth)'
    };
    const blob = new Blob([serializeProjectToJSON(proj)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proj.name}_${Date.now()}.wg9`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('✓ تم حفظ جلسة Minelab Audio بصيغة .wg9.');
  };

  const handleFeatureAction = (key: NonNullable<Feature102Item['actionKey']>) => {
    switch (key) {
      case 'guided': setGuidedOpen(true); break;
      case 'hardware': setHwOpen(true); break;
      case 'plugins': setPluginsOpen(true); break;
      case 'export': setExportOpen(true); break;
      case 'measure': setMeasureMode(true); setMobileTab('viewport'); break;
      case 'planner': setCopilotTabHint('planner'); setMobileTab('analytics'); break;
      case 'chat': setCopilotTabHint('chat'); setMobileTab('analytics'); break;
      case 'physics': setCopilotTabHint('physics'); setMobileTab('analytics'); break;
      case 'timelapse': handleScenarioChange('timelapse_4d'); break;
      case 'ar': setArOpen(true); break;
      case 'prolab': setProLabOpen(true); break;
      case 'advisor': setAdvisorOpen(true); break;
      case 'sunlight': setSunlightMode((s) => !s); break;
      case 'background': setBgOpen(true); break;
    }
  };

  return (
    <div className={`min-h-screen flex flex-col bg-tac-bg grid-bg-subtle text-slate-100 pb-16 lg:pb-3 relative ${sunlightMode ? 'sunlight-mode' : ''}`}>
      {/* Persistent Custom Wallpaper Backdrop Layer */}
      {wallpaperStyle && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden no-print">
          <div
            className="w-full h-full scale-105"
            style={{
              ...wallpaperStyle,
              filter: bgSettings.blurPx > 0 ? `blur(${bgSettings.blurPx}px)` : undefined
            }}
          />
          <div
            className="absolute inset-0 bg-[#050a14]"
            style={{ opacity: bgSettings.opacity }}
          />
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-16 lg:bottom-5 left-4 z-50 px-4 py-2.5 rounded-xl bg-tac-panel border border-cyan-400/60 text-xs font-bold text-cyan-100 shadow-glow-cyan">
          {toast}
        </div>
      )}

      <div className="relative z-10 flex flex-col min-h-screen">
      <HeaderBar
        t={t}
        lang={lang}
        onLangChange={setLang}
        scenarioId={scenarioId}
        onScenarioChange={handleScenarioChange}
        hwMode={hwMode}
        hwName={hwName}
        onOpenGuidedScan={() => { setGuidedInitialMode(undefined); setGuidedOpen(true); }}
        onOpenHardware={() => { setHwInitialTab('connect'); setHwOpen(true); }}
        onOpenFeatures={() => setFeaturesOpen(true)}
        onOpenPlugins={() => setPluginsOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onOpenBackground={() => setBgOpen(true)}
        onOpenAr={() => setArOpen(true)}
        onOpenProLab={() => setProLabOpen(true)}
        onOpenAdvisor={() => setAdvisorOpen(true)}
        onOpenSatellite={() => { setSatInitial(null); setSatelliteOpen(true); }}
        onOpenRadarSweep={() => setRadarSweepOpen(true)}
        onOpenUpdates={() => setUpdatesOpen(true)}
        isNetworkOnline={isNetworkOnline}
        sunlightMode={sunlightMode}
        onToggleSunlight={() => setSunlightMode((s) => !s)}
        onSaveProject={handleSaveProject}
        onOpenProjects={async () => {
          setSavedProjects(await listProjectsFromDb());
          setProjectsOpen(true);
        }}
      />

      {/* Main 3-Column Tactical Workspace */}
      <main className="flex-1 max-w-[1960px] w-full mx-auto p-2.5 lg:p-3 grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Right/First column (Controls & DSP) */}
        <aside className={`lg:col-span-3 ${mobileTab === 'controls' ? 'block' : 'hidden lg:block'}`}>
          <LeftControlDock
            t={t}
            grid={processedGrid}
            deviceProfile={deviceProfile}
            onDeviceProfileChange={setDeviceProfile}
            onFileImport={handleFileImport}
            dsp={dsp}
            onDspChange={setDsp}
            survey4D={survey4D}
            onSurvey4DChange={setSurvey4D}
            normalizeMoisture4D={normalizeMoisture4D}
            onNormalizeMoisture4DChange={setNormalizeMoisture4D}
            lastImportedLabel={lastImportedLabel}
          />
        </aside>

        {/* Center column (3D/4D Volumetric Viewport + 2D Scientific Panels) */}
        <section className={`lg:col-span-6 flex flex-col gap-3 ${mobileTab === 'viewport' ? 'flex' : 'hidden lg:flex'}`}>
          <Viewport3DStage
            ref={viewportRef}
            t={t}
            grid={processedGrid}
            targets={targets}
            isoThreshold={dsp.isoThreshold}
            layers={layers}
            onLayersChange={setLayers}
            colormap={colormap}
            onColormapChange={setColormap}
            selectedTargetId={selectedTarget?.id ?? null}
            onSelectTarget={(id) => {
              const found = targets.find((x) => x.id === id);
              if (found) handleSelectTarget(found);
            }}
            sliceZ={sliceZ}
            onSliceZChange={setSliceZ}
            sliceX={sliceX}
            onSliceXChange={setSliceX}
            sliceY={sliceY}
            onSliceYChange={setSliceY}
            measureMode={measureMode}
            onMeasureModeChange={setMeasureMode}
            measurement={measurement}
            onMeasurementUpdate={setMeasurement}
            onSnapshotToast={showToast}
            probeTouchLock={probeTouchLock}
            onProbeTouchLockChange={setProbeTouchLock}
            onHoverProbe={handle3DHoverProbe}
            liveProbe={liveProbe}
            bgSettings={bgSettings}
            terrainOverlayUrl={terrainOverlayUrl}
            onTerrainOverlayChange={(url) => {
              setTerrainOverlayUrl(url);
              if (url) showToast('✓ تم إسقاط الخريطة الجوية فوق التضاريس 3D.');
            }}
            geoMarkers={geoMarkers}
          />

          <Scientific2DPanels
            t={t}
            grid={processedGrid}
            gprVolume={gprVolume}
            ertReadings={ertReadings}
            sliceZ={sliceZ}
            sliceY={sliceY}
            enableMigration={dsp.enableMigration}
            ertIterations={dsp.ertIterations}
            colormap={colormap}
            onCanvasProbe={handleCanvasProbe}
          />
        </section>

        {/* Left/Third column (AI Classifier + Metal/Mercury/Rocks + AI Co-Pilot) */}
        <aside className={`lg:col-span-3 ${mobileTab === 'analytics' ? 'block' : 'hidden lg:block'}`}>
          <RightAnalyticsDock
            t={t}
            lang={lang}
            grid={processedGrid}
            targets={targets}
            selectedTarget={selectedTarget}
            liveProbe={liveProbe}
            onSelectTarget={handleSelectTarget}
            onConfirmExcavation={handleConfirmExcavation}
            modelSampleCount={modelSampleCount}
            audit={audit}
            soilType={dsp.soilType}
            onApplyPlanToGuided={(plan) => {
              setActivePlan(plan);
              setGuidedOpen(true);
            }}
            initialCopilotTab={copilotTabHint}
          />
        </aside>
      </main>

      {/* Mobile / Small Tablet Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 panel-glass border-t border-tac-border grid grid-cols-3 text-[11px] font-bold no-print">
        <button
          onClick={() => setMobileTab('controls')}
          className={`py-2.5 flex flex-col items-center gap-0.5 ${
            mobileTab === 'controls' ? 'text-cyan-400 bg-cyan-500/10' : 'text-slate-400'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" /> DSP & أجهزة
        </button>
        <button
          onClick={() => setMobileTab('viewport')}
          className={`py-2.5 flex flex-col items-center gap-0.5 ${
            mobileTab === 'viewport' ? 'text-cyan-400 bg-cyan-500/10' : 'text-slate-400'
          }`}
        >
          <Box className="w-4 h-4" /> العارض 3D
        </button>
        <button
          onClick={() => setMobileTab('analytics')}
          className={`py-2.5 flex flex-col items-center gap-0.5 ${
            mobileTab === 'analytics' ? 'text-cyan-400 bg-cyan-500/10' : 'text-slate-400'
          }`}
        >
          <Target className="w-4 h-4" /> الذكاء والمعادن
        </button>
      </nav>

      {/* Modals & Overlays */}
      <GuidedScanOverlay
        open={guidedOpen}
        onClose={() => setGuidedOpen(false)}
        lang={lang}
        plan={activePlan}
        hwMode={audioRunning ? 'audio_bridge' : hwMode}
        onTriggerScan={(x, y, a, arr: ERTArrayType) =>
          bridgeRef.current
            ? bridgeRef.current.triggerScan(x, y, a, arr, 4)
            : Promise.reject(new Error('No bridge'))
        }
        onFinishBuild3D={handleFinishGuided3D}
        onFinishBuild3DCells={handleFinishGuidedCells}
        onFinishBuildMinelab3D={handleFinishMinelab3D}
        latestReading={latestReading}
        autoPopulateDemo={guidedDemoPop}
        audioFrame={audioFrame}
        audioActive={audioRunning}
        audioModelId={audioModelId}
        audioCoil={audioCoil}
        initialSensorMode={guidedInitialMode}
        onResetAudioPeak={() => audioBridgeRef.current?.resetPeakHold()}
        onOpenMinelabBridge={() => { setGuidedOpen(false); setHwInitialTab('minelab'); setHwOpen(true); }}
        onFuseMinelabWithErt={handleFuseMinelabWithErt}
        onExportMinelabCsv={handleExportMinelabCsv}
        onAudioPointsChange={setMinelabAudioPoints}
      />

      <HardwareConnectModal
        open={hwOpen}
        onClose={() => setHwOpen(false)}
        initialTab={hwInitialTab}
        hwMode={audioRunning ? 'audio_bridge' : hwMode}
        hwName={audioRunning ? `${getMinelabProfile(audioModelId).name} Audio` : hwName}
        logs={hwLogs}
        onConnectBle={() => bridgeRef.current!.connectBLE()}
        onConnectSerial={() => bridgeRef.current!.connectSerial(115200)}
        onConnectWs={(url) => bridgeRef.current!.connectWebSocket(url)}
        onConnectSim={() => {
          liveErtBufRef.current = [];
          bridgeRef.current!.connectSimulator();
        }}
        onStartLorenzSim={() => {
          liveLorenzBufRef.current = [];
          bridgeRef.current!.startLorenzSimulatorStream();
        }}
        onDisconnect={() => bridgeRef.current!.disconnect()}
        onCheckContact={() => bridgeRef.current!.checkContact()}
        onTestScan={() => bridgeRef.current!.triggerScan(5.0, 5.0, 4.0, 'wenner', 4)}
        liveAuto3D={liveAuto3D}
        onLiveAuto3DChange={setLiveAuto3D}
        audioRunning={audioRunning}
        audioSimMode={audioSimMode}
        audioModelId={audioModelId}
        onAudioModelChange={setAudioModelId}
        audioCoil={audioCoil}
        onAudioCoilChange={setAudioCoil}
        audioInputs={audioInputs}
        onRefreshAudioInputs={() => { Gpx4500AudioBridge.listAudioInputs().then(setAudioInputs); }}
        audioFrame={audioFrame}
        audioBaseline={audioBaseline}
        onStartAudioLive={async (deviceId) => {
          await audioBridgeRef.current?.startLiveInput(deviceId);
          setAudioRunning(true);
          setAudioSimMode(false);
          setDeviceProfile(audioModelId === 'gpx4500' ? 'minelab_gpx4500' : 'minelab_suite');
          showToast(`✓ تم تشغيل الإدخال الصوتي الحي لـ ${getMinelabProfile(audioModelId).name}.`);
        }}
        onStartAudioSim={async () => {
          const prof = getMinelabProfile(audioModelId);
          await audioBridgeRef.current?.startSimulator(prof.typicalAudioFreqHz, false);
          setAudioRunning(true);
          setAudioSimMode(true);
          setAudioBaseline(audioBridgeRef.current!.getBaseline());
          setDeviceProfile(audioModelId === 'gpx4500' ? 'minelab_gpx4500' : 'minelab_suite');
          showToast(`✓ تم تشغيل محاكي ${prof.name} الصوتي بنجاح!`);
        }}
        onStopAudio={() => {
          audioBridgeRef.current?.stop();
          setAudioRunning(false);
          setAudioSimMode(false);
        }}
        onCalibrateAudio={async (onProgress) => {
          const base = await audioBridgeRef.current!.startCalibration(3000, onProgress);
          setAudioBaseline(base);
          showToast(`✓ تمت معايرة طنين الخلفية: ${base.baselineRmsDb.toFixed(1)} dB / ${base.baselinePitchHz.toFixed(0)} Hz`);
        }}
        onResetAudioPeak={() => audioBridgeRef.current?.resetPeakHold()}
        onTriggerSimTarget={(kind) => audioBridgeRef.current?.triggerSimTarget(kind)}
        onToggleSimSpeaker={(on) => audioBridgeRef.current?.setMonitorSpeaker(on)}
        onOpenMinelabStepScan={() => {
          setHwOpen(false);
          setGuidedInitialMode('minelab_audio');
          setGuidedOpen(true);
        }}
        onFuseMinelabWithErt={() => handleFuseMinelabWithErt()}
        onExportMinelabCsv={() => handleExportMinelabCsv()}
        onExportMinelabWg9={handleExportMinelabWg9}
        minelabPointCount={minelabAudioPoints.length}
      />

      <UpdatesHubModal
        open={updatesOpen}
        onClose={() => setUpdatesOpen(false)}
        isOnline={isNetworkOnline}
        cachedRegistry={cachedRegistry}
        onRegistryUpdated={async (rec) => {
          setCachedRegistry(rec);
          await saveCachedRegistry(rec);
        }}
        customDevices={customDevices}
        onAddCustomDevice={async (d) => {
          await saveCustomDevice(d);
          setCustomDevices((prev) => [...prev.filter((x) => x.id !== d.id), d]);
        }}
        onDeleteCustomDevice={async (id) => {
          await deleteCustomDevice(id);
          setCustomDevices((prev) => prev.filter((x) => x.id !== id));
        }}
        onToast={showToast}
      />

      <BackgroundModal
        open={bgOpen}
        onClose={() => setBgOpen(false)}
        settings={bgSettings}
        onChange={handleBgChange}
      />

      <Features50Modal
        open={featuresOpen}
        onClose={() => setFeaturesOpen(false)}
        onTriggerAction={handleFeatureAction}
      />

      <PluginManagerModal
        open={pluginsOpen}
        onClose={() => setPluginsOpen(false)}
        plugins={plugins}
        onPluginsChange={(next) => {
          setPlugins(next);
          savePlugins(next);
        }}
      />

      <ReportExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        project={buildCurrentProject()}
        targets={targets}
        getMeshes={() => viewportRef.current?.getMeshes() ?? []}
        capturePNG={() => viewportRef.current?.capturePNG() ?? null}
        sha256Seal={sha256Seal}
        sliceZ={sliceZ}
        onToast={showToast}
      />

      <ArGroundOverlay
        open={arOpen}
        onClose={() => setArOpen(false)}
        targets={targets}
      />

      <SatellitePinModal
        open={satelliteOpen}
        onClose={() => setSatelliteOpen(false)}
        originGps={processedGrid.originGps}
        targets={targets}
        markers={geoMarkers}
        initialLat={satInitial?.lat ?? null}
        initialLon={satInitial?.lon ?? null}
        initialTitle={satInitial?.title ?? null}
        onSaveMarker={async (m) => {
          await saveGeoMarker(m);
          setGeoMarkers((prev) => [...prev, m]);
        }}
        onDeleteMarker={async (id) => {
          await deleteGeoMarker(id);
          setGeoMarkers((prev) => prev.filter((x) => x.id !== id));
        }}
        onToast={showToast}
      />

      <RadarSweepModal
        open={radarSweepOpen}
        onClose={() => setRadarSweepOpen(false)}
        targets={targets}
        originGps={processedGrid.originGps}
        onSendPointToSatellite={(lat, lon, title) => {
          setSatInitial({ lat, lon, title });
          setSatelliteOpen(true);
        }}
      />

      <HardwareAdvisorModal
        open={advisorOpen}
        onClose={() => setAdvisorOpen(false)}
        onSimulateTop4={(model) => {
          bridgeRef.current?.simulateTop4GprStream(model);
          showToast(`✓ تم تفعيل محاكي ${model} الحي مع RTK-GNSS.`);
        }}
        onOpenMinelabModel={(id) => {
          setAudioModelId(id);
          setAudioCoil(getMinelabProfile(id).defaultCoilId);
          setHwInitialTab('minelab');
          setHwOpen(true);
        }}
        customDevices={customDevices}
        remoteDevices={cachedRegistry?.manifest.devices ?? []}
        onOpenUpdatesHub={() => setUpdatesOpen(true)}
      />

      <ProToolsHubModal
        open={proLabOpen}
        onClose={() => setProLabOpen(false)}
        grid={processedGrid}
        targets={targets}
        gprVolume={gprVolume}
        dualFreqGpr={dualFreqGpr}
        ertReadings={ertReadings}
        rtkFix={rtkFix}
        sha256Seal={sha256Seal}
        geoMarkers={geoMarkers}
        onAddMarker={async (m) => {
          await saveGeoMarker(m);
          setGeoMarkers((prev) => [...prev, m]);
          showToast(`✓ تم إضافة الدبوس "${m.title}" داخل مشهد 3D.`);
        }}
        onDeleteMarker={async (id) => {
          await deleteGeoMarker(id);
          setGeoMarkers((prev) => prev.filter((x) => x.id !== id));
        }}
        onApplySoilProfile={(sp: SoilProfile) => {
          setDsp((prev) => ({
            ...prev,
            soilType: sp.soilType,
            soilVelocity: sp.velocityMPerNs,
            secGain: sp.preferredGain,
            enableMigration: sp.preferredMigration
          }));
          showToast(`✓ تم تطبيق بصمة التربة: ${sp.nameAr}`);
        }}
      />

      <ProjectsModal
        open={projectsOpen}
        onClose={() => setProjectsOpen(false)}
        projects={savedProjects}
        onLoad={handleLoadProject}
        onDelete={handleDeleteProject}
      />
      </div>
    </div>
  );
}
