import { BackgroundSettings, SurveyProject, TrainingSample } from '../types/geophysics';
import { GeoMarker, SoilProfile } from '../engine/fieldQuality';
import { CachedRegistryRecord, CustomDeviceSpec } from '../hardware/deviceRegistry';
import { reviveProjectFromJSON, serializeProjectToJSON } from '../engine/parsers/universalImporter';

/**
 * Offline-First IndexedDB Persistence for wahidgold9 3D (DB v4).
 * Stores projects, AI training samples, custom wallpapers, geo-tagged photo/voice markers,
 * local soil signature profiles, custom user devices, and cached online update manifests.
 */

const DB_NAME = 'wahidgold9_3d_db';
const DB_VERSION = 4;
const STORE_PROJECTS = 'projects';
const STORE_TRAINING = 'training_samples';
const STORE_SETTINGS = 'settings';
const STORE_MARKERS = 'markers';
const STORE_SOILS = 'soil_profiles';
const STORE_CUSTOM_DEVICES = 'custom_devices';
const STORE_UPDATE_CACHE = 'update_cache';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TRAINING)) {
        db.createObjectStore(STORE_TRAINING, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_MARKERS)) {
        db.createObjectStore(STORE_MARKERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SOILS)) {
        db.createObjectStore(STORE_SOILS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CUSTOM_DEVICES)) {
        db.createObjectStore(STORE_CUSTOM_DEVICES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_UPDATE_CACHE)) {
        db.createObjectStore(STORE_UPDATE_CACHE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  snapshotCount: number;
}

export async function saveProjectToDb(project: SurveyProject): Promise<void> {
  const db = await openDb();
  const payload = {
    id: project.id,
    name: project.name,
    updatedAt: Date.now(),
    snapshotCount: project.snapshots.length,
    json: serializeProjectToJSON({ ...project, updatedAt: Date.now() })
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(payload);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listProjectsFromDb(): Promise<ProjectSummary[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => {
        const items = (req.result as Array<ProjectSummary>) ?? [];
        items.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(items.map(({ id, name, updatedAt, snapshotCount }) => ({ id, name, updatedAt, snapshotCount })));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function loadProjectFromDb(id: string): Promise<SurveyProject | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => {
      const rec = req.result as { json?: string } | undefined;
      if (!rec?.json) return resolve(null);
      resolve(reviveProjectFromJSON(JSON.parse(rec.json)));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteProjectFromDb(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveTrainingSampleToDb(sample: TrainingSample): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TRAINING, 'readwrite');
      tx.objectStore(STORE_TRAINING).put(sample);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore in headless/no-IDB environments
  }
}

export async function loadTrainingSamplesFromDb(): Promise<TrainingSample[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TRAINING, 'readonly');
      const req = tx.objectStore(STORE_TRAINING).getAll();
      req.onsuccess = () => resolve((req.result as TrainingSample[]) ?? []);
      tx.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveBackgroundSettings(settings: BackgroundSettings): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readwrite');
      tx.objectStore(STORE_SETTINGS).put({ key: 'background', value: settings });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore in environments without IndexedDB
  }
}

export async function loadBackgroundSettings(): Promise<BackgroundSettings | null> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const req = tx.objectStore(STORE_SETTINGS).get('background');
      req.onsuccess = () => {
        const rec = req.result as { value?: BackgroundSettings } | undefined;
        resolve(rec?.value ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveGeoMarker(marker: GeoMarker): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MARKERS, 'readwrite');
      tx.objectStore(STORE_MARKERS).put(marker);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadGeoMarkers(): Promise<GeoMarker[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MARKERS, 'readonly');
      const req = tx.objectStore(STORE_MARKERS).getAll();
      req.onsuccess = () => resolve((req.result as GeoMarker[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function deleteGeoMarker(id: string): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MARKERS, 'readwrite');
      tx.objectStore(STORE_MARKERS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function saveSoilProfile(profile: SoilProfile): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SOILS, 'readwrite');
      tx.objectStore(STORE_SOILS).put(profile);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadSoilProfiles(): Promise<SoilProfile[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SOILS, 'readonly');
      const req = tx.objectStore(STORE_SOILS).getAll();
      req.onsuccess = () => resolve((req.result as SoilProfile[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCustomDevice(device: CustomDeviceSpec): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CUSTOM_DEVICES, 'readwrite');
      tx.objectStore(STORE_CUSTOM_DEVICES).put(device);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadCustomDevices(): Promise<CustomDeviceSpec[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CUSTOM_DEVICES, 'readonly');
      const req = tx.objectStore(STORE_CUSTOM_DEVICES).getAll();
      req.onsuccess = () => resolve((req.result as CustomDeviceSpec[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function deleteCustomDevice(id: string): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CUSTOM_DEVICES, 'readwrite');
      tx.objectStore(STORE_CUSTOM_DEVICES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function saveCachedRegistry(record: CachedRegistryRecord): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_UPDATE_CACHE, 'readwrite');
      tx.objectStore(STORE_UPDATE_CACHE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadCachedRegistry(): Promise<CachedRegistryRecord | null> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_UPDATE_CACHE, 'readonly');
      const req = tx.objectStore(STORE_UPDATE_CACHE).get('latest_registry');
      req.onsuccess = () => resolve((req.result as CachedRegistryRecord) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}
