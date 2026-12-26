import { Target3D, VoxelGrid3D } from '../types/geophysics';

/**
 * wahidgold9 3D V2.0 — 21) CAD & GIS Exporters:
 * - AutoCAD ASCII DXF (.dxf) with 3D bounding-box wireframes + TEXT depth labels
 * - Google Earth KML (.kml) with Placemarks & GPS coordinates
 * - GeoJSON (.geojson) RFC 7946 FeatureCollection
 * - Golden Software Surfer DSAA ASCII Grid (.grd)
 */

export function exportToDXF(targets: Target3D[], grid: VoxelGrid3D): string {
  const lines: string[] = [
    '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES'
  ];

  const emitLine = (layer: string, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
    lines.push(
      '0', 'LINE', '8', layer,
      '10', x1.toFixed(3), '20', y1.toFixed(3), '30', z1.toFixed(3),
      '11', x2.toFixed(3), '21', y2.toFixed(3), '31', z2.toFixed(3)
    );
  };

  // Outer survey box
  emitLine('SURVEY_GRID', 0, 0, 0, grid.sizeX, 0, 0);
  emitLine('SURVEY_GRID', grid.sizeX, 0, 0, grid.sizeX, grid.sizeY, 0);
  emitLine('SURVEY_GRID', grid.sizeX, grid.sizeY, 0, 0, grid.sizeY, 0);
  emitLine('SURVEY_GRID', 0, grid.sizeY, 0, 0, 0, 0);

  for (const t of targets) {
    const layer = t.category.toUpperCase();
    const { minX, maxX, minY, maxY, minZ, maxZ } = t.bbox;
    const zTop = -minZ;
    const zBot = -maxZ;
    // Top rectangle
    emitLine(layer, minX, minY, zTop, maxX, minY, zTop);
    emitLine(layer, maxX, minY, zTop, maxX, maxY, zTop);
    emitLine(layer, maxX, maxY, zTop, minX, maxY, zTop);
    emitLine(layer, minX, maxY, zTop, minX, minY, zTop);
    // Bottom rectangle
    emitLine(layer, minX, minY, zBot, maxX, minY, zBot);
    emitLine(layer, maxX, minY, zBot, maxX, maxY, zBot);
    emitLine(layer, maxX, maxY, zBot, minX, maxY, zBot);
    emitLine(layer, minX, maxY, zBot, minX, minY, zBot);
    // Vertical pillars
    emitLine(layer, minX, minY, zTop, minX, minY, zBot);
    emitLine(layer, maxX, minY, zTop, maxX, minY, zBot);
    emitLine(layer, maxX, maxY, zTop, maxX, maxY, zBot);
    emitLine(layer, minX, maxY, zTop, minX, maxY, zBot);

    lines.push(
      '0', 'TEXT', '8', 'LABELS',
      '10', t.centroid.x.toFixed(3),
      '20', t.centroid.y.toFixed(3),
      '30', zTop.toFixed(3),
      '40', '0.35',
      '1', `${t.category} ${t.depthM}m (${t.confidence}%)`
    );
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}

export function exportToKML(targets: Target3D[], grid: VoxelGrid3D, projectName = 'wahidgold9 3D'): string {
  const origin = grid.originGps;
  const placemarks = targets
    .map((t) => {
      const lon = (origin.lon + t.centroid.x * 0.0000105).toFixed(6);
      const lat = (origin.lat + t.centroid.y * 0.000009).toFixed(6);
      const desc = `Category: ${t.category} | Depth: ${t.depthM}m | Dims: ${t.dimensions.length}x${t.dimensions.width}x${t.dimensions.height}m | Vol: ${t.volumeM3} m3 | Confidence: ${t.confidence}% | Resistivity: ${t.avgResistivityOhmM} Ohm-m`;
      return `    <Placemark>
      <name>${escapeXml(t.label)}</name>
      <description>${escapeXml(desc)}</description>
      <Point>
        <coordinates>${lon},${lat},${(-t.depthM).toFixed(2)}</coordinates>
      </Point>
    </Placemark>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(projectName)}</name>
${placemarks}
  </Document>
</kml>`;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function exportToGeoJSON(targets: Target3D[], grid: VoxelGrid3D): string {
  const origin = grid.originGps;
  const features = targets.map((t) => ({
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [
        Number((origin.lon + t.centroid.x * 0.0000105).toFixed(6)),
        Number((origin.lat + t.centroid.y * 0.000009).toFixed(6)),
        Number((-t.depthM).toFixed(2))
      ]
    },
    properties: {
      id: t.id,
      name: t.label,
      category: t.category,
      depthM: t.depthM,
      volumeM3: t.volumeM3,
      resistivityOhmM: t.avgResistivityOhmM,
      priority: t.excavationPriority,
      confidence: t.confidence,
      fusionConfirmed: t.fusionConfirmed
    }
  }));
  return JSON.stringify({ type: 'FeatureCollection', features }, null, 2);
}

export function exportToSurferGRD(grid: VoxelGrid3D, sliceZDepth: number): string {
  const iz = Math.min(grid.nz - 1, Math.max(0, Math.round((sliceZDepth / Math.max(0.1, grid.sizeZ)) * (grid.nz - 1))));
  const off = iz * grid.nx * grid.ny;
  let zMin = Infinity;
  let zMax = -Infinity;
  for (let i = 0; i < grid.nx * grid.ny; i++) {
    const v = grid.resistivityOhmM[off + i];
    if (v < zMin) zMin = v;
    if (v > zMax) zMax = v;
  }

  const rows: string[] = [];
  for (let y = 0; y < grid.ny; y++) {
    const vals: string[] = [];
    for (let x = 0; x < grid.nx; x++) {
      vals.push(grid.resistivityOhmM[off + y * grid.nx + x].toFixed(2));
    }
    rows.push(vals.join(' '));
  }

  return [
    'DSAA',
    `${grid.nx} ${grid.ny}`,
    `0 ${grid.sizeX}`,
    `0 ${grid.sizeY}`,
    `${zMin.toFixed(2)} ${zMax.toFixed(2)}`,
    ...rows
  ].join('\n');
}
