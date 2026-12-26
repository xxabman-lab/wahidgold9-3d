import { ColormapId } from '../types/geophysics';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

type ColorStop = [number, number, number, number]; // [t, r, g, b]

const STOPS: Record<ColormapId, ColorStop[]> = {
  turbo: [
    [0.0, 48, 18, 59],
    [0.18, 65, 69, 171],
    [0.35, 39, 160, 232],
    [0.5, 42, 224, 152],
    [0.67, 185, 226, 48],
    [0.83, 251, 138, 22],
    [1.0, 122, 4, 3]
  ],
  viridis: [
    [0.0, 68, 1, 84],
    [0.25, 59, 82, 139],
    [0.5, 33, 145, 140],
    [0.75, 94, 201, 98],
    [1.0, 253, 231, 37]
  ],
  plasma: [
    [0.0, 13, 8, 135],
    [0.25, 126, 3, 168],
    [0.5, 204, 71, 120],
    [0.75, 248, 149, 64],
    [1.0, 240, 249, 33]
  ],
  jet: [
    [0.0, 0, 0, 128],
    [0.22, 0, 80, 255],
    [0.45, 0, 230, 230],
    [0.6, 255, 240, 0],
    [0.82, 255, 90, 0],
    [1.0, 140, 0, 0]
  ],
  resistivity: [
    [0.0, 14, 58, 150],   // very conductive water / wet clay (low Ohm*m)
    [0.22, 16, 152, 220], // conductive aquifer
    [0.42, 34, 185, 130], // normal moist soil
    [0.62, 198, 180, 72], // dry sand / dry soil
    [0.82, 235, 118, 38], // limestone / rock
    [1.0, 255, 245, 190]  // air cavity / high-resistivity void
  ],
  goldThermal: [
    [0.0, 8, 12, 26],
    [0.28, 44, 28, 92],
    [0.52, 148, 42, 74],
    [0.74, 232, 132, 20],
    [0.9, 251, 206, 56],
    [1.0, 255, 250, 210]
  ],
  voidMetalDual: [
    [0.0, 6, 14, 34],
    [0.25, 14, 92, 168],
    [0.45, 18, 196, 224],
    [0.6, 30, 48, 82],
    [0.78, 245, 158, 11],
    [1.0, 254, 240, 138]
  ],
  mono: [
    [0.0, 10, 14, 22],
    [0.5, 116, 132, 156],
    [1.0, 245, 249, 255]
  ]
};

export const COLORMAP_LABELS: Record<ColormapId, string> = {
  turbo: 'Turbo Scientific',
  viridis: 'Viridis Perceptual',
  plasma: 'Plasma High-Contrast',
  jet: 'Jet Classic GPR',
  resistivity: 'ERT Resistivity (Ω·m)',
  goldThermal: 'Gold Thermal',
  voidMetalDual: 'Void/Metal Dual',
  mono: 'Radar Grayscale'
};

const LUT_CACHE: Partial<Record<ColormapId, Uint8Array>> = {};

export function getColormapLUT(id: ColormapId): Uint8Array {
  const existing = LUT_CACHE[id];
  if (existing) return existing;

  const stops = STOPS[id] || STOPS.turbo;
  const lut = new Uint8Array(256 * 3);

  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) {
      if (t >= stops[k][0] && t <= stops[k + 1][0]) {
        s0 = stops[k];
        s1 = stops[k + 1];
        break;
      }
    }
    const span = Math.max(1e-6, s1[0] - s0[0]);
    const u = Math.min(1, Math.max(0, (t - s0[0]) / span));
    lut[i * 3] = Math.round(s0[1] + (s1[1] - s0[1]) * u);
    lut[i * 3 + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * u);
    lut[i * 3 + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * u);
  }

  LUT_CACHE[id] = lut;
  return lut;
}

export function sampleColormap(id: ColormapId, value: number): RGB {
  const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  const idx = Math.round(clamped * 255) * 3;
  const lut = getColormapLUT(id);
  return { r: lut[idx], g: lut[idx + 1], b: lut[idx + 2] };
}

export function colormapCssGradient(id: ColormapId): string {
  const stops = STOPS[id] || STOPS.turbo;
  const parts = stops.map(
    ([t, r, g, b]) => `rgb(${r},${g},${b}) ${Math.round(t * 100)}%`
  );
  return `linear-gradient(to right, ${parts.join(', ')})`;
}

export function registerCustomColormap(id: ColormapId, stops: ColorStop[]): void {
  STOPS[id] = stops;
  delete LUT_CACHE[id];
}
