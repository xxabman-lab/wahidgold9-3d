/**
 * wahidgold9 3D — Navigation, Satellite Pin, WhatsApp Share & 2-Point Azimuth Triangulation Math.
 */

export interface BearingRay2D {
  x: number;
  y: number;
  bearingDeg: number; // 0 = North (+Y), 90 = East (+X), clockwise
}

/**
 * Computes exact Haversine surface distance (meters) and forward azimuth bearing (0..360 deg)
 * between two WGS-84 GPS coordinates.
 */
export function computeHaversineDistanceAndBearing(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): { distanceM: number; bearingDeg: number } {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;

  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dPhi = toRad(lat2 - lat1);
  const dLambda = toRad(lon2 - lon1);

  const a =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distanceM = R * c;

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const bearingDeg = ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;

  return {
    distanceM: Number(distanceM.toFixed(2)),
    bearingDeg: Number(bearingDeg.toFixed(1))
  };
}

/**
 * Solves exact geometric ray intersection for 2-point azimuth triangulation
 * (standing at A facing θ1, walking to B facing θ2).
 * Returns null if rays are parallel or intersect strictly behind an observer.
 */
export function triangulateBearings2D(
  rayA: BearingRay2D,
  rayB: BearingRay2D
): { x: number; y: number; distFromA: number; distFromB: number; angleDiffDeg: number } | null {
  const toRad = (d: number) => (d * Math.PI) / 180;
  // Bearing 0° = +Y (North), 90° = +X (East)
  const dxA = Math.sin(toRad(rayA.bearingDeg));
  const dyA = Math.cos(toRad(rayA.bearingDeg));
  const dxB = Math.sin(toRad(rayB.bearingDeg));
  const dyB = Math.cos(toRad(rayB.bearingDeg));

  const det = dxA * (-dyB) - dyA * (-dxB); // dxA*dyB? Wait: A + t*dA = B + s*dB => t*dA - s*dB = B - A
  // Determinant of [dxA, -dxB; dyA, -dyB] = dxA*(-dyB) - (-dxB)*dyA
  if (Math.abs(det) < 0.05) return null; // nearly parallel rays

  const rx = rayB.x - rayA.x;
  const ry = rayB.y - rayA.y;

  const t = (rx * (-dyB) - (-dxB) * ry) / det;
  const s = (dxA * ry - dyA * rx) / det;

  if (t <= 0.1 || s <= 0.1) return null; // intersection is behind one observer

  const ix = rayA.x + t * dxA;
  const iy = rayA.y + t * dyA;

  let diff = Math.abs(rayA.bearingDeg - rayB.bearingDeg) % 360;
  if (diff > 180) diff = 360 - diff;

  return {
    x: Number(ix.toFixed(2)),
    y: Number(iy.toFixed(2)),
    distFromA: Number(t.toFixed(2)),
    distFromB: Number(s.toFixed(2)),
    angleDiffDeg: Number(diff.toFixed(1))
  };
}

/**
 * Converts local meter offsets (eastM, northM) from origin GPS to decimal WGS-84 coordinates.
 */
export function offsetGpsByMeters(
  originLat: number,
  originLon: number,
  eastM: number,
  northM: number
): { lat: number; lon: number } {
  const lat = originLat + northM / 111320;
  const lon = originLon + eastM / (111320 * Math.max(0.15, Math.cos((originLat * Math.PI) / 180)));
  return {
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6))
  };
}

/**
 * Builds direct Google Maps Satellite Pin URL and WhatsApp Share URL.
 */
export function buildWhatsAppSatelliteUrl(opts: {
  siteName: string;
  lat: number;
  lon: number;
  depthM?: number;
  targetNote?: string;
}): { whatsAppUrl: string; satelliteMapUrl: string; directionsUrl: string; messageText: string } {
  const latStr = opts.lat.toFixed(6);
  const lonStr = opts.lon.toFixed(6);
  const satelliteMapUrl = `https://www.google.com/maps?q=${latStr},${lonStr}&t=k`;
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${latStr},${lonStr}`;

  const lines = [
    `📍 موقع مسح — wahidgold9 3D`,
    `الاسم: ${opts.siteName}`,
    `الإحداثيات: ${latStr}, ${lonStr}`,
    opts.depthM !== undefined ? `العمق التقديري: ${opts.depthM} متر` : '',
    opts.targetNote ? `التفاصيل: ${opts.targetNote}` : '',
    `🛰️ القمر الاصطناعي (Google Maps Satellite):`,
    satelliteMapUrl,
    `🧭 الاتجاهات للوقوف فوق النقطة:`,
    directionsUrl
  ].filter(Boolean);

  const messageText = lines.join('\n');
  const whatsAppUrl = `https://wa.me/?text=${encodeURIComponent(messageText)}`;
  return { whatsAppUrl, satelliteMapUrl, directionsUrl, messageText };
}
