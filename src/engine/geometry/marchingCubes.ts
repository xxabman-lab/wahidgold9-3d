/**
 * Watertight 3D Isosurface Reconstruction via Marching Tetrahedra
 * + Signed Volume & Surface Area Calculation
 * + ASCII STL & Wavefront OBJ Exporters (for Blender / CAD / 3D Printing)
 *
 * Each voxel hexahedron is decomposed into 6 tetrahedra sharing the main diagonal
 * (0 -> 6). Marching Tetrahedra has zero topological ambiguities and guarantees
 * crack-free watertight meshes across arbitrary geophysical scalar fields.
 */

export interface IsosurfaceMesh {
  positions: Float32Array; // [x0,y0,z0, x1,y1,z1, ...] in world meters (centered X,Z; Y= -depth)
  normals: Float32Array;   // smooth gradient normals per vertex
  triangleCount: number;
  volumeM3: number;
  surfaceAreaM2: number;
}

// 8 corners of a unit cube
const CORNER_OFFSETS: ReadonlyArray<[number, number, number]> = [
  [0, 0, 0], // 0
  [1, 0, 0], // 1
  [1, 1, 0], // 2
  [0, 1, 0], // 3
  [0, 0, 1], // 4
  [1, 0, 1], // 5
  [1, 1, 1], // 6
  [0, 1, 1]  // 7
];

// 6 tetrahedra partitioning the unit cube along main diagonal 0-6
const TETRA_CORNERS: ReadonlyArray<[number, number, number, number]> = [
  [0, 5, 1, 6],
  [0, 1, 2, 6],
  [0, 2, 3, 6],
  [0, 3, 7, 6],
  [0, 7, 4, 6],
  [0, 4, 5, 6]
];

function lerpVert(
  p1: [number, number, number],
  p2: [number, number, number],
  v1: number,
  v2: number,
  iso: number
): [number, number, number] {
  const denom = v2 - v1;
  const t = Math.abs(denom) < 1e-6 ? 0.5 : Math.min(1, Math.max(0, (iso - v1) / denom));
  return [
    p1[0] + (p2[0] - p1[0]) * t,
    p1[1] + (p2[1] - p1[1]) * t,
    p1[2] + (p2[2] - p1[2]) * t
  ];
}

function sampleField(
  field: Float32Array,
  nx: number,
  ny: number,
  nz: number,
  x: number,
  y: number,
  z: number
): number {
  const cx = Math.min(nx - 1, Math.max(0, x));
  const cy = Math.min(ny - 1, Math.max(0, y));
  const cz = Math.min(nz - 1, Math.max(0, z));
  return field[cz * nx * ny + cy * nx + cx];
}

function sampleGradientNormal(
  field: Float32Array,
  nx: number,
  ny: number,
  nz: number,
  wx: number,
  wy: number,
  wz: number,
  sizeX: number,
  sizeY: number,
  sizeZ: number
): [number, number, number] {
  // Map Three.js world (x, y=-depth, z=surveyY) back to voxel coords
  const gx = Math.round(((wx + sizeX * 0.5) / sizeX) * (nx - 1));
  const gy = Math.round(((wz + sizeY * 0.5) / sizeY) * (ny - 1));
  const gz = Math.round((-wy / sizeZ) * (nz - 1));

  // Negative gradient points outward from high-value anomaly interior
  const dx = sampleField(field, nx, ny, nz, gx - 1, gy, gz) - sampleField(field, nx, ny, nz, gx + 1, gy, gz);
  const dz = sampleField(field, nx, ny, nz, gx, gy - 1, gz) - sampleField(field, nx, ny, nz, gx, gy + 1, gz);
  const dy = -(sampleField(field, nx, ny, nz, gx, gy, gz - 1) - sampleField(field, nx, ny, nz, gx, gy, gz + 1));

  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return [0, 1, 0];
  return [dx / len, dy / len, dz / len];
}

function cross(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * Extracts a smooth, watertight 3D isosurface mesh from a scalar voxel field.
 * Coordinate convention (Three.js right-handed):
 * - world X = survey X centered at [-sizeX/2, +sizeX/2]
 * - world Y = -depth in [ -sizeZ, 0 ]
 * - world Z = survey Y centered at [-sizeY/2, +sizeY/2]
 * Padding boundary values with 0 ensures closed meshes at grid walls.
 */
export function extractIsosurface(
  field: Float32Array,
  nx: number,
  ny: number,
  nz: number,
  sizeX: number,
  sizeY: number,
  sizeZ: number,
  isoLevel: number
): IsosurfaceMesh {
  const dx = nx > 1 ? sizeX / (nx - 1) : sizeX;
  const dy = ny > 1 ? sizeY / (ny - 1) : sizeY;
  const dz = nz > 1 ? sizeZ / (nz - 1) : sizeZ;

  const verts: number[] = [];
  const norms: number[] = [];
  let signedVol = 0;
  let areaSum = 0;

  // Read with zero-padded ghost shell to guarantee watertight closure at boundaries
  const paddedSample = (ix: number, iy: number, iz: number): number => {
    if (ix < 0 || ix >= nx || iy < 0 || iy >= ny || iz < 0 || iz >= nz) return 0;
    return field[iz * nx * ny + iy * nx + ix];
  };

  const toWorld = (ix: number, iy: number, iz: number): [number, number, number] => [
    ix * dx - sizeX * 0.5,
    -iz * dz,
    iy * dy - sizeY * 0.5
  ];

  const emitTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number]
  ) => {
    const na = sampleGradientNormal(field, nx, ny, nz, a[0], a[1], a[2], sizeX, sizeY, sizeZ);
    const nb = sampleGradientNormal(field, nx, ny, nz, b[0], b[1], b[2], sizeX, sizeY, sizeZ);
    const nc = sampleGradientNormal(field, nx, ny, nz, c[0], c[1], c[2], sizeX, sizeY, sizeZ);

    // Ensure winding agrees with outward average normal
    const ab: [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac: [number, number, number] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const faceN = cross(ab, ac);
    const faceLen = Math.hypot(faceN[0], faceN[1], faceN[2]);
    if (faceLen < 1e-8) return;

    const avgN: [number, number, number] = [
      na[0] + nb[0] + nc[0],
      na[1] + nb[1] + nc[1],
      na[2] + nb[2] + nc[2]
    ];

    let v1 = a;
    let v2 = b;
    let v3 = c;
    let n1 = na;
    let n2 = nb;
    let n3 = nc;

    if (dot(faceN, avgN) < 0) {
      v2 = c; v3 = b;
      n2 = nc; n3 = nb;
    }

    verts.push(v1[0], v1[1], v1[2], v2[0], v2[1], v2[2], v3[0], v3[1], v3[2]);
    norms.push(n1[0], n1[1], n1[2], n2[0], n2[1], n2[2], n3[0], n3[1], n3[2]);

    areaSum += 0.5 * faceLen;
    signedVol += dot(v1, cross(v2, v3)) / 6;
  };

  // Sweep padded cell range [-1 .. n-1] so boundary anomalies close smoothly
  const cPos: Array<[number, number, number]> = new Array(8);
  const cVal = new Float32Array(8);

  for (let iz = -1; iz < nz; iz++) {
    for (let iy = -1; iy < ny; iy++) {
      for (let ix = -1; ix < nx; ix++) {
        let minV = Infinity;
        let maxV = -Infinity;
        for (let k = 0; k < 8; k++) {
          const [ox, oy, oz] = CORNER_OFFSETS[k];
          const v = paddedSample(ix + ox, iy + oy, iz + oz);
          cVal[k] = v;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        // Fast skip if isoLevel outside cell range
        if (maxV < isoLevel || minV >= isoLevel) continue;

        for (let k = 0; k < 8; k++) {
          const [ox, oy, oz] = CORNER_OFFSETS[k];
          cPos[k] = toWorld(ix + ox, iy + oy, iz + oz);
        }

        for (let t = 0; t < 6; t++) {
          const tc = TETRA_CORNERS[t];
          const inside: number[] = [];
          const outside: number[] = [];
          for (let j = 0; j < 4; j++) {
            const ci = tc[j];
            if (cVal[ci] >= isoLevel) inside.push(ci);
            else outside.push(ci);
          }

          if (inside.length === 0 || inside.length === 4) continue;

          if (inside.length === 1) {
            const i0 = inside[0];
            const pA = lerpVert(cPos[i0], cPos[outside[0]], cVal[i0], cVal[outside[0]], isoLevel);
            const pB = lerpVert(cPos[i0], cPos[outside[1]], cVal[i0], cVal[outside[1]], isoLevel);
            const pC = lerpVert(cPos[i0], cPos[outside[2]], cVal[i0], cVal[outside[2]], isoLevel);
            emitTri(pA, pB, pC);
          } else if (inside.length === 3) {
            const o0 = outside[0];
            const pA = lerpVert(cPos[o0], cPos[inside[0]], cVal[o0], cVal[inside[0]], isoLevel);
            const pB = lerpVert(cPos[o0], cPos[inside[1]], cVal[o0], cVal[inside[1]], isoLevel);
            const pC = lerpVert(cPos[o0], cPos[inside[2]], cVal[o0], cVal[inside[2]], isoLevel);
            emitTri(pA, pB, pC);
          } else if (inside.length === 2) {
            const i0 = inside[0];
            const i1 = inside[1];
            const o0 = outside[0];
            const o1 = outside[1];
            const p00 = lerpVert(cPos[i0], cPos[o0], cVal[i0], cVal[o0], isoLevel);
            const p01 = lerpVert(cPos[i0], cPos[o1], cVal[i0], cVal[o1], isoLevel);
            const p10 = lerpVert(cPos[i1], cPos[o0], cVal[i1], cVal[o0], isoLevel);
            const p11 = lerpVert(cPos[i1], cPos[o1], cVal[i1], cVal[o1], isoLevel);
            emitTri(p00, p01, p11);
            emitTri(p00, p11, p10);
          }
        }
      }
    }
  }

  return {
    positions: new Float32Array(verts),
    normals: new Float32Array(norms),
    triangleCount: verts.length / 9,
    volumeM3: Number(Math.abs(signedVol).toFixed(3)),
    surfaceAreaM2: Number(areaSum.toFixed(3))
  };
}

/**
 * Exports one or more named meshes to ASCII STL format (CAD / Blender / 3D Printer).
 */
export function exportToSTL(meshes: IsosurfaceMesh[], solidName = 'wahidgold9_3d'): string {
  const lines: string[] = [`solid ${solidName}`];
  for (const mesh of meshes) {
    const p = mesh.positions;
    const n = mesh.normals;
    for (let i = 0; i < p.length; i += 9) {
      const nx = (n[i] + n[i + 3] + n[i + 6]) / 3;
      const ny = (n[i + 1] + n[i + 4] + n[i + 7]) / 3;
      const nz = (n[i + 2] + n[i + 5] + n[i + 8]) / 3;
      lines.push(`  facet normal ${nx.toFixed(5)} ${ny.toFixed(5)} ${nz.toFixed(5)}`);
      lines.push('    outer loop');
      lines.push(`      vertex ${p[i].toFixed(4)} ${p[i + 1].toFixed(4)} ${p[i + 2].toFixed(4)}`);
      lines.push(`      vertex ${p[i + 3].toFixed(4)} ${p[i + 4].toFixed(4)} ${p[i + 5].toFixed(4)}`);
      lines.push(`      vertex ${p[i + 6].toFixed(4)} ${p[i + 7].toFixed(4)} ${p[i + 8].toFixed(4)}`);
      lines.push('    endloop');
      lines.push('  endfacet');
    }
  }
  lines.push(`endsolid ${solidName}`);
  return lines.join('\n');
}

/**
 * Exports named meshes to Wavefront OBJ format.
 */
export function exportToOBJ(namedMeshes: Array<{ name: string; mesh: IsosurfaceMesh }>): string {
  const lines: string[] = ['# Exported by wahidgold9 3D Geophysical Engine'];
  let vertOffset = 1;
  for (const { name, mesh } of namedMeshes) {
    if (mesh.triangleCount === 0) continue;
    lines.push(`o ${name.replace(/\s+/g, '_')}`);
    const p = mesh.positions;
    const n = mesh.normals;
    for (let i = 0; i < p.length; i += 3) {
      lines.push(`v ${p[i].toFixed(4)} ${p[i + 1].toFixed(4)} ${p[i + 2].toFixed(4)}`);
    }
    for (let i = 0; i < n.length; i += 3) {
      lines.push(`vn ${n[i].toFixed(5)} ${n[i + 1].toFixed(5)} ${n[i + 2].toFixed(5)}`);
    }
    const vertCount = p.length / 3;
    for (let i = 0; i < vertCount; i += 3) {
      const a = vertOffset + i;
      const b = vertOffset + i + 1;
      const c = vertOffset + i + 2;
      lines.push(`f ${a}//${a} ${b}//${b} ${c}//${c}`);
    }
    vertOffset += vertCount;
  }
  return lines.join('\n');
}
