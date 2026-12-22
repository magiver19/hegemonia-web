import worldTopology from '../data/world-topology.json';

export const WORLD_W = 2048;
export const LAT_MIN = -58;
export const LAT_MAX = 82;

function latToMerc(lat) {
  const clamped = Math.max(-59.5, Math.min(82.5, lat));
  const rad = (clamped * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

const MERC_MIN = latToMerc(LAT_MIN);
const MERC_MAX = latToMerc(LAT_MAX);
export const WORLD_H = Math.round((WORLD_W * (MERC_MAX - MERC_MIN)) / (Math.PI * 2));

export function projectLonLat(lon, lat) {
  const x = ((lon + 180) / 360) * WORLD_W;
  const merc = latToMerc(lat);
  const y = ((MERC_MAX - merc) / (MERC_MAX - MERC_MIN)) * WORLD_H;
  return [x, y];
}

export function unprojectXY(wx, wy) {
  const lon = (wx / WORLD_W) * 360 - 180;
  const merc = MERC_MAX - (wy / WORLD_H) * (MERC_MAX - MERC_MIN);
  const lat = (2 * Math.atan(Math.exp(merc)) - Math.PI / 2) * (180 / Math.PI);
  return [lon, lat];
}

// Pure Vanilla JS quantized TopoJSON arc decoder (zero external runtime library)
export function decodeWorldTopology() {
  const { transform, arcs, objects } = worldTopology;
  const sx = transform?.scale?.[0] ?? 1;
  const sy = transform?.scale?.[1] ?? 1;
  const tx = transform?.translate?.[0] ?? 0;
  const ty = transform?.translate?.[1] ?? 0;

  const decodedArcsLonLat = new Array(arcs.length);
  const decodedArcsXY = new Array(arcs.length);

  for (let i = 0; i < arcs.length; i++) {
    const raw = arcs[i];
    const ptsLonLat = new Array(raw.length);
    const ptsXY = new Array(raw.length);
    let qx = 0;
    let qy = 0;
    for (let k = 0; k < raw.length; k++) {
      qx += raw[k][0];
      qy += raw[k][1];
      const lon = qx * sx + tx;
      const lat = qy * sy + ty;
      ptsLonLat[k] = [lon, lat];
      ptsXY[k] = projectLonLat(lon, lat);
    }
    decodedArcsLonLat[i] = ptsLonLat;
    decodedArcsXY[i] = ptsXY;
  }

  // Track which 1 or 2 provinces own each shared arc for gap-free dynamic borders
  const arcGeomA = new Int32Array(arcs.length).fill(-1);
  const arcGeomB = new Int32Array(arcs.length).fill(-1);

  function stitchRing(arcIndices, geomIdx, useXY) {
    const out = [];
    const src = useXY ? decodedArcsXY : decodedArcsLonLat;
    for (let a = 0; a < arcIndices.length; a++) {
      const signed = arcIndices[a];
      const rev = signed < 0;
      const idx = rev ? ~signed : signed;

      if (useXY) {
        if (arcGeomA[idx] === -1) arcGeomA[idx] = geomIdx;
        else if (arcGeomA[idx] !== geomIdx && arcGeomB[idx] === -1) arcGeomB[idx] = geomIdx;
      }

      const pts = src[idx];
      if (!pts || pts.length === 0) continue;
      if (!rev) {
        for (let p = a === 0 ? 0 : 1; p < pts.length; p++) out.push(pts[p]);
      } else {
        for (let p = a === 0 ? pts.length - 1 : pts.length - 2; p >= 0; p--) out.push(pts[p]);
      }
    }
    return out;
  }

  const geoms = objects.provinces.geometries;
  const provincesGeom = geoms.map((gm, idx) => {
    const polys = gm.type === 'Polygon' ? [gm.arcs] : gm.arcs;
    const ringsXY = [];
    const ringsLonLat = [];
    const polygonsXY = [];
    for (const poly of polys) {
      const polyRingsXY = [];
      for (const ringArcs of poly) {
        const rXY = stitchRing(ringArcs, idx, true);
        const rLL = stitchRing(ringArcs, idx, false);
        if (rXY.length >= 3) {
          ringsXY.push(rXY);
          ringsLonLat.push(rLL);
          polyRingsXY.push(rXY);
        }
      }
      if (polyRingsXY.length > 0) {
        polygonsXY.push(polyRingsXY);
      }
    }
    return {
      idx,
      id: gm.id,
      ringsXY,
      ringsLonLat,
      polygonsXY,
      polygonArcIndices: polys
    };
  });

  return {
    decodedArcsXY,
    arcGeomA,
    arcGeomB,
    provincesGeom
  };
}
