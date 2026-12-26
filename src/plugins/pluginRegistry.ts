import { PluginManifest } from '../types/geophysics';

/**
 * Future-Proof 3D / 4D Module & Plugin Registry.
 * Allows installing/toggling custom parsers, colormaps, DSP filters, and AI rules
 * without recompiling the core wahidgold9 3D platform.
 */

const STORAGE_KEY = 'wahidgold9_plugins_v1';

const BUILTIN_PLUGINS: PluginManifest[] = [
  {
    id: 'builtin-masonry-edge',
    name: 'Archaeological Masonry Edge Enhancer',
    version: '1.2.0',
    author: 'wahidgold9 Core Lab',
    description: 'يعزز تباين الحواف القائمة للغرف والأساسات الحجرية والمدافن في خرائط C-Scan و3D.',
    kind: 'filter',
    enabled: true,
    builtin: true
  },
  {
    id: 'builtin-4d-delta',
    name: '4D Thermal & Hydrogeology Delta Pack',
    version: '1.0.4',
    author: 'wahidgold9 Core Lab',
    description: 'يضيف أنماط مقارنة التغيّر الزمني للمياه الجوفية والفراغات بين المسحات الموسمية.',
    kind: 'colormap',
    enabled: true,
    builtin: true
  },
  {
    id: 'builtin-res2dinv-rule',
    name: 'Deep Karst & Aquifer Classification Rule',
    version: '1.1.0',
    author: 'wahidgold9 Core Lab',
    description: 'قواعد تصنيف متقدمة لتجاويف الكارست (>900 Ω·m) وعدسات المياه العذبة (8–55 Ω·m).',
    kind: 'rule',
    enabled: true,
    builtin: true
  }
];

export function loadPlugins(): PluginManifest[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return BUILTIN_PLUGINS.slice();
    const saved = JSON.parse(raw) as PluginManifest[];
    const merged = new Map<string, PluginManifest>();
    for (const b of BUILTIN_PLUGINS) merged.set(b.id, b);
    for (const s of saved) merged.set(s.id, s);
    return Array.from(merged.values());
  } catch {
    return BUILTIN_PLUGINS.slice();
  }
}

export function savePlugins(list: PluginManifest[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

export function validatePluginManifest(obj: unknown): PluginManifest {
  if (!obj || typeof obj !== 'object') throw new Error('صيغة الإضافة غير صالحة.');
  const o = obj as Record<string, unknown>;
  if (!o.id || !o.name || !o.version) {
    throw new Error('يجب أن تحتوي الإضافة على id و name و version.');
  }
  const kind = ['parser', 'filter', 'colormap', 'rule'].includes(String(o.kind))
    ? (String(o.kind) as PluginManifest['kind'])
    : 'filter';
  return {
    id: String(o.id),
    name: String(o.name),
    version: String(o.version),
    author: String(o.author ?? 'Community'),
    description: String(o.description ?? 'Custom 3D/4D Extension Module'),
    kind,
    enabled: true,
    builtin: false,
    config: (o.config as Record<string, unknown>) ?? {}
  };
}
