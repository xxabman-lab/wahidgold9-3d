import { ERTArrayType, ERTReading, VoxelGrid3D } from '../../types/geophysics';
import { buildERT3DFields, computeGeometricFactorK, estimateEffectiveDepth } from '../dsp/ertInversion';

/**
 * ESP32 ERT Pro JSON / CSV / Res2DInv (.dat) Parser.
 */
export function parseERTJsonOrCsv(text: string): ERTReading[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // JSON array or line-delimited JSON objects
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      return arr
        .filter((o) => o && (typeof o.rho === 'number' || typeof o.rhoApparent === 'number'))
        .map((o, idx) => normalizeERTObject(o, idx));
    } catch {
      // Fall back to NDJSON (one JSON reading per line)
      const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
      const out: ERTReading[] = [];
      lines.forEach((line, idx) => {
        try {
          out.push(normalizeERTObject(JSON.parse(line), idx));
        } catch {
          // ignore malformed line
        }
      });
      if (out.length > 0) return out;
    }
  }

  // CSV / TSV table
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
  if (lines.length === 0) return [];

  const delim = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const start = /[a-z]/i.test(lines[0]) ? 1 : 0;
  const out: ERTReading[] = [];

  for (let i = start; i < lines.length; i++) {
    const p = lines[i].split(delim).map((s) => parseFloat(s.trim()));
    if (p.length < 4 || p.slice(0, 3).some(Number.isNaN)) continue;
    const x = p[0];
    const y = p[1];
    const a = Math.max(0.5, p[2]);
    const rho = Math.max(0.5, p[3]);
    out.push({
      x,
      y,
      a,
      arrayType: 'wenner',
      rhoApparent: rho,
      depthEst: estimateEffectiveDepth('wenner', a),
      voltageV: p[4] ?? 0.25,
      currentMa: p[5] ?? 25,
      spMv: p[6] ?? 0,
      ipChargeability: p[7] ?? 0,
      contactOhm: p[8] ?? 450,
      snrPct: 96,
      batteryV: 12.4,
      timestamp: Date.now() + i * 1000
    });
  }

  return out;
}

function normalizeERTObject(o: Record<string, unknown>, idx: number): ERTReading {
  const arrayType = (['wenner', 'schlumberger', 'dipole_dipole', 'gradient'].includes(String(o.array))
    ? String(o.array)
    : 'wenner') as ERTArrayType;
  const a = Number(o.a ?? o.spacing ?? 2.0) || 2.0;
  const rho = Number(o.rho ?? o.rhoApparent ?? 120) || 120;
  const depth = Number(o.depth ?? o.depthEst ?? estimateEffectiveDepth(arrayType, a));
  const V = Number(o.V ?? o.voltageV ?? 0.2);
  const I = Number(o.I ?? o.currentMa ?? 25);

  return {
    x: Number(o.x ?? idx * 1.0),
    y: Number(o.y ?? 5.0),
    a,
    arrayType,
    rhoApparent: rho > 0 ? rho : computeGeometricFactorK(arrayType, a) * (Math.abs(V) / Math.max(1e-4, I / 1000)),
    depthEst: depth,
    voltageV: V,
    currentMa: I,
    spMv: Number(o.sp_mv ?? o.spMv ?? 0),
    ipChargeability: Number(o.ip_mvv ?? o.ipChargeability ?? 0),
    contactOhm: Number(o.contact_ohm ?? o.contactOhm ?? 480),
    snrPct: Number(o.snr ?? o.snrPct ?? 95),
    batteryV: Number(o.batt ?? o.batteryV ?? 12.5),
    timestamp: Number(o.timestamp ?? Date.now())
  };
}

export function buildGridFromERTReadings(
  readings: ERTReading[],
  nx = 24,
  ny = 24,
  nz = 16,
  iterations = 6
): VoxelGrid3D {
  const sizeX = Math.max(8, Math.ceil(Math.max(...readings.map((r) => r.x), 10) + 1));
  const sizeY = Math.max(8, Math.ceil(Math.max(...readings.map((r) => r.y), 10) + 1));
  const sizeZ = Math.max(4, Math.ceil(Math.max(...readings.map((r) => r.depthEst), 5) * 1.25));

  const fields = buildERT3DFields(readings, nx, ny, nz, sizeX, sizeY, sizeZ, iterations);
  const total = nx * ny * nz;
  const fusedField = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    fusedField[i] = Math.min(1, Math.max(fields.voidField[i], fields.waterField[i] * 0.85, fields.ipField[i] * 0.85));
  }

  return {
    nx, ny, nz, sizeX, sizeY, sizeZ,
    originGps: { lat: 33.53, lon: -7.58 },
    topography2D: new Float32Array(nx * ny),
    voidField: fields.voidField,
    metalField: new Float32Array(total),
    ferrousField: new Float32Array(total),
    ipField: fields.ipField,
    waterField: fields.waterField,
    resistivityOhmM: fields.resistivityOhmM,
    fusedField
  };
}
