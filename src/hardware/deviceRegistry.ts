/**
 * wahidgold9 3D — Online / Offline Device Registry & Updates ("Mise à Jour") Engine
 * Allows fetching signed/checksummed device & code updates when online,
 * caching them in IndexedDB for full offline field operation,
 * and adding custom devices that merge seamlessly with the 20 built-in + 10 Minelab devices.
 */

import { computeSha256Seal } from '../engine/fieldQuality';
import { WorldDeviceSpec } from '../data/worldDevices20';
import { MinelabDetectorProfile } from './minelabSuite';

export const APP_VERSION = '6.2.0';
export const DEFAULT_REGISTRY_URL = './updates/registry.json';

export interface CustomDeviceSpec {
  id: string;
  name: string;
  brand: string;
  category: 'GPR' | 'ERT/IP' | 'PI/VLF' | 'MAG' | 'FDEM' | 'GNSS/RTK' | 'SEISMIC' | 'CUSTOM';
  connectionMode: string;
  freqOrRange: string;
  coils: string;
  formats: string;
  recommendedSettings?: string;
  honestNoteAr: string;
  addedAt?: number;
}

export interface CodePackItem {
  id: string;
  titleAr: string;
  version: string;
  language: string;
  filename: string;
  descriptionAr: string;
  code: string;
}

export interface UpdateRegistryManifest {
  schemaVersion: number;
  appVersion: string;
  minelabSuiteVersion: string;
  updatedAt: string;
  releaseNotesAr: string;
  devices: CustomDeviceSpec[];
  codePacks: CodePackItem[];
}

export interface CachedRegistryRecord {
  key: 'latest_registry';
  url: string;
  sha256: string;
  fetchedAt: number;
  manifest: UpdateRegistryManifest;
}

export interface MergedDeviceEntry {
  id: string;
  name: string;
  brand: string;
  category: string;
  source: 'builtin' | 'minelab' | 'online_update' | 'custom';
  connectionMode: string;
  formats: string;
  honestNoteAr: string;
}

export function validateRegistryManifest(raw: unknown): UpdateRegistryManifest {
  if (!raw || typeof raw !== 'object') {
    throw new Error('ملف التحديثات (registry.json) غير صالح.');
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.appVersion !== 'string' || !Array.isArray(obj.devices)) {
    throw new Error('بنية ملف التحديثات ناقصة: يتطلب appVersion و devices[].');
  }
  const devices: CustomDeviceSpec[] = obj.devices
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d, i) => ({
      id: String(d.id ?? `remote-${i}`),
      name: String(d.name ?? 'Unnamed Device'),
      brand: String(d.brand ?? 'Generic'),
      category: (String(d.category ?? 'CUSTOM') as CustomDeviceSpec['category']),
      connectionMode: String(d.connectionMode ?? 'File Import'),
      freqOrRange: String(d.freqOrRange ?? '—'),
      coils: String(d.coils ?? 'Standard'),
      formats: String(d.formats ?? 'CSV'),
      recommendedSettings: d.recommendedSettings ? String(d.recommendedSettings) : undefined,
      honestNoteAr: String(d.honestNoteAr ?? 'جهاز مضاف عبر تحديث أونلاين.')
    }));

  const rawPacks = Array.isArray(obj.codePacks) ? obj.codePacks : [];
  const codePacks: CodePackItem[] = rawPacks
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p, i) => ({
      id: String(p.id ?? `pack-${i}`),
      titleAr: String(p.titleAr ?? 'Code Pack'),
      version: String(p.version ?? '1.0.0'),
      language: String(p.language ?? 'text'),
      filename: String(p.filename ?? `code_${i}.txt`),
      descriptionAr: String(p.descriptionAr ?? ''),
      code: String(p.code ?? '')
    }));

  return {
    schemaVersion: Number(obj.schemaVersion ?? 1),
    appVersion: obj.appVersion,
    minelabSuiteVersion: String(obj.minelabSuiteVersion ?? '2.1.0'),
    updatedAt: String(obj.updatedAt ?? new Date().toISOString()),
    releaseNotesAr: String(obj.releaseNotesAr ?? ''),
    devices,
    codePacks
  };
}

export async function fetchOnlineRegistry(
  url = DEFAULT_REGISTRY_URL,
  timeoutMs = 8000
): Promise<{ manifest: UpdateRegistryManifest; sha256: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!res.ok) {
      throw new Error(`فشل جلب التحديثات (${res.status} ${res.statusText}).`);
    }
    const rawText = await res.text();
    const manifest = validateRegistryManifest(JSON.parse(rawText));
    const sha256 = await computeSha256Seal(rawText);
    return { manifest, sha256 };
  } finally {
    clearTimeout(timer);
  }
}

export function mergeDeviceRegistries(
  world20: WorldDeviceSpec[],
  minelab10: MinelabDetectorProfile[],
  remoteDevices: CustomDeviceSpec[] = [],
  customDevices: CustomDeviceSpec[] = []
): MergedDeviceEntry[] {
  const map = new Map<string, MergedDeviceEntry>();

  for (const d of world20) {
    map.set(d.id, {
      id: d.id,
      name: d.name,
      brand: d.manufacturer,
      category: d.category,
      source: 'builtin',
      connectionMode: d.linkMethod,
      formats: d.formats.join(', '),
      honestNoteAr: d.honestNoteAr
    });
  }
  for (const m of minelab10) {
    map.set(`minelab_${m.id}`, {
      id: `minelab_${m.id}`,
      name: m.name,
      brand: 'Minelab',
      category: m.category,
      source: 'minelab',
      connectionMode: m.bridgeModes.join(', '),
      formats: m.formats.join(', '),
      honestNoteAr: m.honestNoteAr
    });
  }
  for (const r of remoteDevices) {
    map.set(r.id, {
      id: r.id,
      name: r.name,
      brand: r.brand,
      category: r.category,
      source: 'online_update',
      connectionMode: r.connectionMode,
      formats: r.formats,
      honestNoteAr: r.honestNoteAr
    });
  }
  for (const c of customDevices) {
    map.set(c.id, {
      id: c.id,
      name: c.name,
      brand: c.brand,
      category: c.category,
      source: 'custom',
      connectionMode: c.connectionMode,
      formats: c.formats,
      honestNoteAr: c.honestNoteAr
    });
  }

  return Array.from(map.values());
}

export function serializeDevicePack(devices: CustomDeviceSpec[]): string {
  return JSON.stringify(
    {
      format: 'wahidgold9-device-pack',
      version: 1,
      exportedAt: new Date().toISOString(),
      devices
    },
    null,
    2
  );
}

export function parseDevicePack(jsonText: string): CustomDeviceSpec[] {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.devices) ? parsed.devices : null;
  if (!list) throw new Error('صيغة حزمة الأجهزة (.wg9dev.json) غير صالحة.');
  return list
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object' && d.name))
    .map((d, idx) => ({
      id: String(d.id ?? `custom-${Date.now()}-${idx}`),
      name: String(d.name),
      brand: String(d.brand ?? 'Custom'),
      category: (String(d.category ?? 'CUSTOM') as CustomDeviceSpec['category']),
      connectionMode: String(d.connectionMode ?? 'Live Audio / CSV'),
      freqOrRange: String(d.freqOrRange ?? '—'),
      coils: String(d.coils ?? 'Standard'),
      formats: String(d.formats ?? 'CSV'),
      recommendedSettings: d.recommendedSettings ? String(d.recommendedSettings) : undefined,
      honestNoteAr: String(d.honestNoteAr ?? 'جهاز مخصّص مضاف من المستخدم.'),
      addedAt: Number(d.addedAt ?? Date.now())
    }));
}
