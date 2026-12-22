import { ALL_PROVINCES } from '../data/provinces/index.js';
import { getEffectiveUnitSpeed, getEffectiveAirRange } from '../data/units.js';
import {
  WORLD_W,
  WORLD_H,
  projectLonLat,
  unprojectXY,
  decodeWorldTopology
} from '../map/topology-decoder.js';

const EARTH_RADIUS_KM = 6371;
const GW = 1024;
const GH = Math.round(GW * (WORLD_H / WORLD_W));
const SCALE_X = GW / WORLD_W;
const SCALE_Y = GH / WORLD_H;
const GRID_LEN = GW * GH;
const MIN_NAVIGABLE_SEA_CELLS = 200;

// Kept as an empty object export for backwards compatibility with any external references.
export const SEA_NODES = {};

const TERRAIN_LAND_SPEED_MULT = {
  urban: 1.15,
  plains: 1.0,
  steppe: 1.0,
  savanna: 0.98,
  hills: 0.86,
  marsh: 0.72,
  forest: 0.84,
  desert: 0.76,
  jungle: 0.68,
  tundra: 0.66,
  mountain: 0.62,
  mountains: 0.62
};

// Narrow maritime straits/canals (traversed ONLY by naval units; land grid stays intact so armies can cross too)
const MARITIME_PORTAL_DEFS = [
  {
    id: 'bosphorus',
    minYear: 0,
    a: [25.8, 39.8], // Aegean (main ocean)
    b: [29.9, 41.6], // Black Sea
    requireDifferentComp: true,
    via: [
      [26.35, 40.1],
      [27.85, 40.68],
      [29.1, 41.18]
    ]
  },
  {
    id: 'suez',
    minYear: 0,
    a: [32.3, 31.4], // Mediterranean
    b: [33.85, 27.6], // Red Sea
    requireDifferentComp: false,
    via: [
      [32.32, 30.85],
      [32.55, 29.92],
      [33.1, 28.65]
    ]
  },
  {
    id: 'panama',
    minYear: 1914,
    a: [-79.92, 9.62], // Caribbean
    b: [-79.55, 8.58], // Pacific
    requireDifferentComp: false,
    via: [
      [-79.88, 9.28],
      [-79.66, 8.95]
    ]
  }
];

let cachedRouting = null;

// Reusable scratch buffers for zero-allocation A* searches
let scratchG = null;
let scratchCame = null;
let scratchCamePortal = null;
let scratchSeen = null;
let scratchClosed = null;
let scratchHeapK = null;
let scratchHeapF = null;
let scratchStamp = 0;

function ensureScratch() {
  if (!scratchG) {
    scratchG = new Float32Array(GRID_LEN);
    scratchCame = new Int32Array(GRID_LEN);
    scratchCamePortal = new Int16Array(GRID_LEN);
    scratchSeen = new Uint32Array(GRID_LEN);
    scratchClosed = new Uint32Array(GRID_LEN);
    scratchHeapK = new Int32Array(GRID_LEN);
    scratchHeapF = new Float32Array(GRID_LEN);
  }
  scratchStamp += 1;
  if (scratchStamp >= 0x7ffffff0) {
    scratchSeen.fill(0);
    scratchClosed.fill(0);
    scratchStamp = 1;
  }
  return scratchStamp;
}

export function haversineKm(lon1, lat1, lon2, lat2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  let dLon = lon2 - lon1;
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  dLon *= toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function interpolateRouteMercator(lon1, lat1, lon2, lat2, t) {
  const [x1, y1] = projectLonLat(lon1, lat1);
  const [x2, y2] = projectLonLat(lon2, lat2);
  let dx = x2 - x1;
  if (dx > WORLD_W * 0.5) dx -= WORLD_W;
  if (dx < -WORLD_W * 0.5) dx += WORLD_W;
  let wx = x1 + dx * t;
  if (wx < 0) wx += WORLD_W;
  if (wx >= WORLD_W) wx -= WORLD_W;
  const wy = y1 + (y2 - y1) * t;
  return unprojectXY(wx, wy);
}

function wrapX(x) {
  return ((x % GW) + GW) % GW;
}

function lonLatToCellXY(lon, lat) {
  const [wx, wy] = projectLonLat(lon, lat);
  const gx = wrapX(Math.floor(wx * SCALE_X));
  const gy = Math.max(0, Math.min(GH - 1, Math.floor(wy * SCALE_Y)));
  return [gx, gy];
}

function lonLatToCellIdx(lon, lat) {
  const [gx, gy] = lonLatToCellXY(lon, lat);
  return gy * GW + gx;
}

function cellIdxToLonLat(idx) {
  const gx = idx % GW;
  const gy = (idx - gx) / GW;
  return unprojectXY((gx + 0.5) / SCALE_X, (gy + 0.5) / SCALE_Y);
}

function findNearestCellMatching(cx, cy, maxRadius, predicate) {
  if (cy >= 0 && cy < GH) {
    const startIdx = cy * GW + wrapX(cx);
    if (predicate(startIdx)) return startIdx;
  }
  for (let r = 1; r <= maxRadius; r++) {
    let bestIdx = -1;
    let bestD2 = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      const ny = cy + dy;
      if (ny < 0 || ny >= GH) continue;
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 >= bestD2) continue;
        const idx = ny * GW + wrapX(cx + dx);
        if (predicate(idx)) {
          bestD2 = d2;
          bestIdx = idx;
        }
      }
    }
    if (bestIdx !== -1) return bestIdx;
  }
  return -1;
}

const GW_IS_POW2 = (GW & (GW - 1)) === 0;
const GW_MASK = GW - 1;
const GW_SHIFT = GW_IS_POW2 ? Math.round(Math.log2(GW)) : 0;

function computeWaterComponents(grid, queue) {
  const waterComp = new Int32Array(GRID_LEN).fill(-1);
  const compSizes = [];
  let cid = 0;

  for (let i = 0; i < GRID_LEN; i++) {
    if (grid[i] !== -1 || waterComp[i] !== -1) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    waterComp[i] = cid;
    while (head < tail) {
      const cur = queue[head++];
      const x = GW_IS_POW2 ? cur & GW_MASK : cur % GW;
      const rowBase = cur - x;
      const n1 = rowBase + (x === 0 ? GW - 1 : x - 1);
      if (grid[n1] === -1 && waterComp[n1] === -1) {
        waterComp[n1] = cid;
        queue[tail++] = n1;
      }
      const n2 = rowBase + (x === GW - 1 ? 0 : x + 1);
      if (grid[n2] === -1 && waterComp[n2] === -1) {
        waterComp[n2] = cid;
        queue[tail++] = n2;
      }
      if (rowBase > 0) {
        const n3 = cur - GW;
        if (grid[n3] === -1 && waterComp[n3] === -1) {
          waterComp[n3] = cid;
          queue[tail++] = n3;
        }
      }
      if (rowBase < GRID_LEN - GW) {
        const n4 = cur + GW;
        if (grid[n4] === -1 && waterComp[n4] === -1) {
          waterComp[n4] = cid;
          queue[tail++] = n4;
        }
      }
    }
    compSizes.push(tail);
    cid += 1;
  }
  return { waterComp, compSizes };
}

export function getRoutingTopology(predecoded = null) {
  if (cachedRouting) return cachedRouting;

  const decoded = predecoded || decodeWorldTopology();
  const { provincesGeom, decodedArcsXY, arcGeomA, arcGeomB } = decoded;
  const provCount = ALL_PROVINCES.length;

  // 1. Exact shared-arc land adjacency, shared border sample points, arc lengths & coastline sample vertices
  const landAdj = Array.from({ length: provCount }, () => new Set());
  const sharedArcPtsXY = new Map();
  const sharedArcLen = new Map();
  const provCoastPtsXY = Array.from({ length: provCount }, () => []);
  for (let a = 0; a < decodedArcsXY.length; a++) {
    const gA = arcGeomA[a];
    const gB = arcGeomB[a];
    if (gA !== -1 && gB !== -1) {
      landAdj[gA].add(gB);
      landAdj[gB].add(gA);
      const pts = decodedArcsXY[a];
      if (pts && pts.length > 0) {
        const key = gA < gB ? gA * provCount + gB : gB * provCount + gA;
        let arcLen = 0;
        for (let k = 1; k < pts.length; k++) {
          const dx = Math.abs(pts[k][0] - pts[k - 1][0]);
          if (dx < WORLD_W * 0.4) {
            arcLen += Math.hypot(dx, pts[k][1] - pts[k - 1][1]);
          }
        }
        sharedArcLen.set(key, (sharedArcLen.get(key) || 0) + arcLen);

        let arr = sharedArcPtsXY.get(key);
        if (!arr) {
          arr = [];
          sharedArcPtsXY.set(key, arr);
        }
        const step = Math.max(1, Math.floor(pts.length / 10));
        const lastIdx = pts.length - 1;
        for (let k = 0; k < pts.length; k += step) {
          const frac = lastIdx > 0 ? k / lastIdx : 0.5;
          const isTip = pts.length > 3 && Math.min(frac, 1 - frac) < 0.16;
          arr.push({ pt: pts[k], tipPen: isTip ? 1.42 : 1.0 });
        }
        if (pts.length > 2) {
          arr.push({ pt: pts[Math.floor(pts.length / 2)], tipPen: 0.94 });
        }
      }
    } else if (gA !== -1 && gB === -1) {
      const pts = decodedArcsXY[a];
      if (!pts || pts.length === 0) continue;
      const step = Math.max(1, Math.floor(pts.length / 10));
      for (let k = 0; k < pts.length; k += step) {
        provCoastPtsXY[gA].push(pts[k]);
      }
    }
  }

  // 2. Scanline-rasterize every province in descending bbox area (enclaves paint last, even-odd rule handles holes)
  const grid = new Int16Array(GRID_LEN).fill(-1);
  const order = ALL_PROVINCES.map((p, i) => ({
    i,
    area: p.bbox ? Math.abs((p.bbox[2] - p.bbox[0]) * (p.bbox[3] - p.bbox[1])) : 0
  })).sort((a, b) => b.area - a.area);

  const xs = [];
  for (let oi = 0; oi < order.length; oi++) {
    const i = order[oi].i;
    const g = provincesGeom[i];
    if (!g || !g.ringsXY || g.ringsXY.length === 0) continue;

    let gMinY = Infinity;
    let gMaxY = -Infinity;
    const ringMeta = [];
    for (let r = 0; r < g.ringsXY.length; r++) {
      const ring = g.ringsXY[r];
      const len = ring.length;
      if (len < 3) continue;
      // Flatten ring coords into typed arrays once so inner scanline loop skips nested array derefs
      const rx = new Float32Array(len);
      const ry = new Float32Array(len);
      let rMin = Infinity;
      let rMax = -Infinity;
      for (let k = 0; k < len; k++) {
        const pt = ring[k];
        const x = pt[0] * SCALE_X;
        const y = pt[1];
        rx[k] = x;
        ry[k] = y;
        if (y < rMin) rMin = y;
        if (y > rMax) rMax = y;
      }
      if (rMin < gMinY) gMinY = rMin;
      if (rMax > gMaxY) gMaxY = rMax;
      ringMeta.push({ rx, ry, len, rMin, rMax });
    }
    if (ringMeta.length === 0) continue;

    const r0 = Math.max(0, Math.floor(gMinY * SCALE_Y));
    const r1 = Math.min(GH - 1, Math.ceil(gMaxY * SCALE_Y));
    for (let row = r0; row <= r1; row++) {
      const wy = (row + 0.5) / SCALE_Y;
      xs.length = 0;
      for (let rm = 0; rm < ringMeta.length; rm++) {
        const { rx, ry, len, rMin, rMax } = ringMeta[rm];
        if (wy < rMin || wy > rMax) continue;
        for (let a = 0, b = len - 1; a < len; b = a++) {
          const y1 = ry[a];
          const y2 = ry[b];
          if ((y1 > wy) !== (y2 > wy)) {
            xs.push(rx[a] + ((wy - y1) * (rx[b] - rx[a])) / (y2 - y1));
          }
        }
      }
      const xLen = xs.length;
      if (xLen < 2) continue;
      if (xLen === 2) {
        if (xs[0] > xs[1]) {
          const tmp = xs[0];
          xs[0] = xs[1];
          xs[1] = tmp;
        }
      } else {
        xs.sort((a, b) => a - b);
      }
      const base = row * GW;
      for (let k = 0; k + 1 < xLen; k += 2) {
        const c0 = Math.max(0, Math.ceil(xs[k] - 0.5));
        const c1 = Math.min(GW - 1, Math.floor(xs[k + 1] - 0.5));
        if (c0 <= c1) grid.fill(i, base + c0, base + c1 + 1);
      }
    }
  }

  // 3. Fill 1-2 cell enclosed pinhole quantization slivers so land armies never snag on micro-gaps
  const bfsQueue = new Int32Array(GRID_LEN);
  const firstPass = computeWaterComponents(grid, bfsQueue);
  let filledAny = false;
  for (let i = 0; i < GRID_LEN; i++) {
    if (grid[i] !== -1) continue;
    if (firstPass.compSizes[firstPass.waterComp[i]] > 2) continue;
    const x = i % GW;
    const y = (i - x) / GW;
    const nb =
      grid[y * GW + (x === 0 ? GW - 1 : x - 1)] >= 0
        ? grid[y * GW + (x === 0 ? GW - 1 : x - 1)]
        : grid[y * GW + (x === GW - 1 ? 0 : x + 1)] >= 0
          ? grid[y * GW + (x === GW - 1 ? 0 : x + 1)]
          : y > 0 && grid[i - GW] >= 0
            ? grid[i - GW]
            : y < GH - 1 && grid[i + GW] >= 0
              ? grid[i + GW]
              : -1;
    if (nb >= 0) {
      grid[i] = nb;
      filledAny = true;
    }
  }

  const { waterComp, compSizes } = filledAny ? computeWaterComponents(grid, bfsQueue) : firstPass;
  let mainOceanComp = 0;
  for (let c = 1; c < compSizes.length; c++) {
    if (compSizes[c] > compSizes[mainOceanComp]) mainOceanComp = c;
  }
  const navigableComp = new Uint8Array(compSizes.length);
  for (let c = 0; c < compSizes.length; c++) {
    if (compSizes[c] >= MIN_NAVIGABLE_SEA_CELLS) navigableComp[c] = 1;
  }

  // 4. Compute Chamfer/BFS distance fields (single combined frontier scan!)
  const distLand = new Uint8Array(GRID_LEN).fill(255);
  const distWater = new Uint8Array(GRID_LEN).fill(255);
  const waterQueue = new Int32Array(Math.max(1024, GRID_LEN >> 2));
  let head = 0;
  let tail = 0;
  let wTail = 0;
  for (let y = 0; y < GH; y++) {
    const rowBase = y * GW;
    const hasUp = y > 0;
    const hasDown = y < GH - 1;
    for (let x = 0; x < GW; x++) {
      const i = rowBase + x;
      const g = grid[i];
      const lx = rowBase + (x === 0 ? GW - 1 : x - 1);
      const rx = rowBase + (x === GW - 1 ? 0 : x + 1);
      if (g >= 0) {
        distLand[i] = 0;
        if (grid[lx] === -1 || grid[rx] === -1 || (hasUp && grid[i - GW] === -1) || (hasDown && grid[i + GW] === -1)) {
          bfsQueue[tail++] = i;
        }
      } else {
        distWater[i] = 0;
        if (grid[lx] >= 0 || grid[rx] >= 0 || (hasUp && grid[i - GW] >= 0) || (hasDown && grid[i + GW] >= 0)) {
          if (wTail < waterQueue.length) waterQueue[wTail++] = i;
        }
      }
    }
  }
  while (head < tail) {
    const cur = bfsQueue[head++];
    const d = distLand[cur];
    if (d >= 10) continue;
    const nd = d + 1;
    const x = GW_IS_POW2 ? cur & GW_MASK : cur % GW;
    const rowBase = cur - x;
    const n1 = rowBase + (x === 0 ? GW - 1 : x - 1);
    if (distLand[n1] === 255) { distLand[n1] = nd; bfsQueue[tail++] = n1; }
    const n2 = rowBase + (x === GW - 1 ? 0 : x + 1);
    if (distLand[n2] === 255) { distLand[n2] = nd; bfsQueue[tail++] = n2; }
    if (rowBase > 0) { const n3 = cur - GW; if (distLand[n3] === 255) { distLand[n3] = nd; bfsQueue[tail++] = n3; } }
    if (rowBase < GRID_LEN - GW) { const n4 = cur + GW; if (distLand[n4] === 255) { distLand[n4] = nd; bfsQueue[tail++] = n4; } }
  }

  head = 0;
  for (let i = 0; i < wTail; i++) bfsQueue[i] = waterQueue[i];
  tail = wTail;
  while (head < tail) {
    const cur = bfsQueue[head++];
    const d = distWater[cur];
    if (d >= 6) continue;
    const nd = d + 1;
    const x = GW_IS_POW2 ? cur & GW_MASK : cur % GW;
    const rowBase = cur - x;
    const n1 = rowBase + (x === 0 ? GW - 1 : x - 1);
    if (distWater[n1] === 255) { distWater[n1] = nd; bfsQueue[tail++] = n1; }
    const n2 = rowBase + (x === GW - 1 ? 0 : x + 1);
    if (distWater[n2] === 255) { distWater[n2] = nd; bfsQueue[tail++] = n2; }
    if (rowBase > 0) { const n3 = cur - GW; if (distWater[n3] === 255) { distWater[n3] = nd; bfsQueue[tail++] = n3; } }
    if (rowBase < GRID_LEN - GW) { const n4 = cur + GW; if (distWater[n4] === 255) { distWater[n4] = nd; bfsQueue[tail++] = n4; } }
  }

  // 5. Collect best interior land anchor cell and best adjacent coastal water cell for each province
  const provCenterCellX = new Float32Array(provCount);
  const provCenterCellY = new Float32Array(provCount);
  for (let i = 0; i < provCount; i++) {
    const c = ALL_PROVINCES[i].center || [0, 0];
    const [wx, wy] = projectLonLat(c[0], c[1]);
    provCenterCellX[i] = wx * SCALE_X;
    provCenterCellY[i] = wy * SCALE_Y;
  }

  const provLandAnchorCell = new Int32Array(provCount).fill(-1);
  const provLandBestScore = new Float32Array(provCount).fill(Infinity);
  const provCellCount = new Int32Array(provCount);

  const provPortCell = new Int32Array(provCount).fill(-1);
  const provPortIsMain = new Uint8Array(provCount);
  const provPortBestScore = new Float32Array(provCount).fill(Infinity);

  const considerPort = (pIdx, wIdx) => {
    if (grid[wIdx] !== -1) return;
    const wc = waterComp[wIdx];
    if (!navigableComp[wc]) return;
    const isMain = wc === mainOceanComp ? 1 : 0;
    const wx = wIdx % GW;
    const wy = (wIdx - wx) / GW;
    let dx = Math.abs(wx + 0.5 - provCenterCellX[pIdx]);
    if (dx > GW * 0.5) dx = GW - dx;
    const dy = wy + 0.5 - provCenterCellY[pIdx];
    const score = dx * dx + dy * dy;
    if (isMain > provPortIsMain[pIdx] || (isMain === provPortIsMain[pIdx] && score < provPortBestScore[pIdx])) {
      provPortIsMain[pIdx] = isMain;
      provPortBestScore[pIdx] = score;
      provPortCell[pIdx] = wIdx;
    }
  };

  for (let y = 0; y < GH; y++) {
    const rowBase = y * GW;
    for (let x = 0; x < GW; x++) {
      const idx = rowBase + x;
      const pIdx = grid[idx];
      if (pIdx < 0) continue;
      provCellCount[pIdx] += 1;

      let dx = Math.abs(x + 0.5 - provCenterCellX[pIdx]);
      if (dx > GW * 0.5) dx = GW - dx;
      const dy = y + 0.5 - provCenterCellY[pIdx];
      // Slight preference for staying at least 1 cell inland from water
      const coastPen = distWater[idx] <= 1 ? 6 : 0;
      const lScore = dx * dx + dy * dy + coastPen;
      if (lScore < provLandBestScore[pIdx]) {
        provLandBestScore[pIdx] = lScore;
        provLandAnchorCell[pIdx] = idx;
      }

      if (ALL_PROVINCES[pIdx].coastal) {
        const lx = x === 0 ? GW - 1 : x - 1;
        const rx = x === GW - 1 ? 0 : x + 1;
        if (grid[rowBase + lx] === -1) considerPort(pIdx, rowBase + lx);
        if (grid[rowBase + rx] === -1) considerPort(pIdx, rowBase + rx);
        if (y > 0 && grid[idx - GW] === -1) considerPort(pIdx, idx - GW);
        if (y < GH - 1 && grid[idx + GW] === -1) considerPort(pIdx, idx + GW);
      }
    }
  }

  // Handle tiny 0-cell provinces (microstates/enclaves/atolls) & edge-case coastal provinces
  const provLandAnchorCoord = new Array(provCount);
  const provIsEnclaveStub = new Uint8Array(provCount);
  for (let i = 0; i < provCount; i++) {
    const p = ALL_PROVINCES[i];
    if (provCellCount[i] === 0) {
      // Check if it shares a land border with a rasterized neighbor (e.g., Vatican, San Marino, Monaco, Brussels)
      const cx = Math.floor(provCenterCellX[i]);
      const cy = Math.floor(provCenterCellY[i]);
      if (landAdj[i].size > 0) {
        const stub = findNearestCellMatching(cx, cy, 3, (c) => grid[c] >= 0 && landAdj[i].has(grid[c]));
        if (stub !== -1) {
          provLandAnchorCell[i] = stub;
          provIsEnclaveStub[i] = 1;
        }
      }
      provLandAnchorCoord[i] = p.center || [0, 0];
    } else {
      // Keep original center coordinate if it sits right inside its own rasterized cell & safely inland
      const ctrCell = lonLatToCellIdx(p.center[0], p.center[1]);
      if (grid[ctrCell] === i && distWater[ctrCell] >= 2) {
        provLandAnchorCell[i] = ctrCell;
        provLandAnchorCoord[i] = [p.center[0], p.center[1]];
      } else {
        provLandAnchorCoord[i] = cellIdxToLonLat(provLandAnchorCell[i]);
      }
    }

    // Coastal port fallback ONLY for real tiny coastal islands (0 cells) or provinces with outer coastline arcs within 2 cells of sea
    if (p.coastal && p.name && provPortCell[i] === -1) {
      const samplePts = provCoastPtsXY[i];
      if (samplePts.length > 0) {
        for (let k = 0; k < samplePts.length; k++) {
          const sx = Math.floor(samplePts[k][0] * SCALE_X);
          const sy = Math.floor(samplePts[k][1] * SCALE_Y);
          const w = findNearestCellMatching(sx, sy, 2, (c) => grid[c] === -1 && navigableComp[waterComp[c]]);
          if (w !== -1) considerPort(i, w);
        }
      } else if (provCellCount[i] === 0 && p.center) {
        const [sx, sy] = lonLatToCellXY(p.center[0], p.center[1]);
        const w = findNearestCellMatching(sx, sy, 2, (c) => grid[c] === -1 && navigableComp[waterComp[c]]);
        if (w !== -1) considerPort(i, w);
      }
    }
  }

  // Push each port cell 1 cell further offshore when directly adjacent to deeper water (so ships float visibly in blue water)
  const provPortInfo = new Array(provCount).fill(null);
  for (let i = 0; i < provCount; i++) {
    const rawCell = provPortCell[i];
    if (rawCell === -1) continue;
    const wc = waterComp[rawCell];
    let bestCell = rawCell;
    if (distLand[rawCell] <= 1) {
      const x = rawCell % GW;
      const y = (rawCell - x) / GW;
      const candidates = [
        y * GW + (x === 0 ? GW - 1 : x - 1),
        y * GW + (x === GW - 1 ? 0 : x + 1),
        y > 0 ? rawCell - GW : -1,
        y < GH - 1 ? rawCell + GW : -1
      ];
      let bestDist = distLand[rawCell];
      for (let k = 0; k < candidates.length; k++) {
        const c = candidates[k];
        if (c >= 0 && grid[c] === -1 && waterComp[c] === wc && distLand[c] > bestDist) {
          bestDist = distLand[c];
          bestCell = c;
        }
      }
    }
    provPortInfo[i] = {
      cellIdx: bestCell,
      waterComp: wc,
      portCoord: cellIdxToLonLat(bestCell)
    };
  }

  // 6. Resolve narrow maritime strait/canal portals (Bosphorus, Suez, Panama)
  const portals = [];
  const portalEdgesByCell = new Map();
  const addPortalEdge = (fromCell, edge) => {
    let arr = portalEdgesByCell.get(fromCell);
    if (!arr) {
      arr = [];
      portalEdgesByCell.set(fromCell, arr);
    }
    arr.push(edge);
  };

  for (const def of MARITIME_PORTAL_DEFS) {
    const [ax, ay] = lonLatToCellXY(def.a[0], def.a[1]);
    const [bx, by] = lonLatToCellXY(def.b[0], def.b[1]);
    const cellA = findNearestCellMatching(ax, ay, 8, (c) => grid[c] === -1 && waterComp[c] === mainOceanComp);
    const cellB = findNearestCellMatching(bx, by, 8, (c) => {
      if (grid[c] !== -1 || !navigableComp[waterComp[c]]) return false;
      if (def.requireDifferentComp) return waterComp[c] !== mainOceanComp;
      return waterComp[c] === mainOceanComp;
    });
    if (cellA === -1 || cellB === -1) continue;
    const coordA = cellIdxToLonLat(cellA);
    const coordB = cellIdxToLonLat(cellB);
    const pIdx = portals.length;
    const ax0 = cellA % GW;
    const ay0 = (cellA - ax0) / GW;
    const bx0 = cellB % GW;
    const by0 = (cellB - bx0) / GW;
    const cellCost = Math.max(4, Math.hypot(bx0 - ax0, by0 - ay0) + 4);
    const portal = {
      idx: pIdx,
      id: def.id,
      minYear: def.minYear,
      cellA,
      cellB,
      compA: waterComp[cellA],
      compB: waterComp[cellB],
      coordA,
      coordB,
      viaAB: def.via,
      viaBA: [...def.via].reverse(),
      cellCost
    };
    portals.push(portal);
    addPortalEdge(cellA, { toCell: cellB, cost: cellCost, portalIdx: pIdx, forward: true });
    addPortalEdge(cellB, { toCell: cellA, cost: cellCost, portalIdx: pIdx, forward: false });
  }

  const provLandAnchorXY = new Array(provCount);
  for (let i = 0; i < provCount; i++) {
    const c = provLandAnchorCoord[i] || [0, 0];
    provLandAnchorXY[i] = projectLonLat(c[0], c[1]);
  }

  cachedRouting = {
    GW,
    GH,
    provCount,
    grid,
    distLand,
    distWater,
    waterComp,
    compSizes,
    mainOceanComp,
    navigableComp,
    landAdj,
    provCellCount,
    provLandAnchorCell,
    provLandAnchorCoord,
    provLandAnchorXY,
    provIsEnclaveStub,
    provPortInfo,
    portals,
    portalEdgesByCell,
    landEdges: [],
    landEdgeMap: new Map(),
    provAdjEdges: Array.from({ length: provCount }, () => [])
  };

  // 7. Precompute fixed canonical land route corridors between neighboring provinces
  buildFixedLandRoutes(cachedRouting, sharedArcPtsXY, sharedArcLen);

  return cachedRouting;
}

const ROUTE_ERAS = ['2026', '1991', '1950', '1936', '1919', '1900'];
const BORDER_CORRIDOR_TERRAIN_COST = {
  urban: 0.80,
  plains: 0.86,
  steppe: 0.94,
  savanna: 0.96,
  hills: 1.12,
  forest: 1.10,
  desert: 1.28,
  marsh: 1.32,
  jungle: 1.44,
  tundra: 1.50,
  mountain: 1.98,
  mountains: 1.98
};

function buildFixedLandRoutes(topo, sharedArcPtsXY, sharedArcLen) {
  const {
    provCount,
    grid,
    distWater,
    landAdj,
    provLandAnchorCell,
    provLandAnchorCoord,
    provLandAnchorXY,
    provIsEnclaveStub
  } = topo;

  const landEdges = [];
  const landEdgeMap = new Map();
  const provAdjEdges = Array.from({ length: provCount }, () => []);

  const ownerFor = (idx, era) => {
    const p = ALL_PROVINCES[idx];
    return p?.owners?.[era] || p?.modernCountryId || '';
  };

  // 1. Score all topological adjacency pairs by border length, distance, and terrain passability
  const candidates = [];
  const candByKey = new Map();
  const curAdj = Array.from({ length: provCount }, () => []);

  for (let a = 0; a < provCount; a++) {
    for (const b of landAdj[a]) {
      if (b <= a) continue;
      const key = a * provCount + b;
      const sLen = sharedArcLen.get(key) || 0;
      const cA = provLandAnchorCoord[a] || [0, 0];
      const cB = provLandAnchorCoord[b] || [0, 0];
      const dKm = Math.max(10, haversineKm(cA[0], cA[1], cB[0], cB[1]));
      const tA = BORDER_CORRIDOR_TERRAIN_COST[ALL_PROVINCES[a]?.terrain] ?? 1.0;
      const tB = BORDER_CORRIDOR_TERRAIN_COST[ALL_PROVINCES[b]?.terrain] ?? 1.0;
      const score = (Math.min(48, sLen) + 2.2) / (dKm * (tA + tB) * 0.5);
      const cand = { key, a, b, sLen, dKm, score };
      candidates.push(cand);
      candByKey.set(key, cand);
      curAdj[a].push({ to: b, dKm, key });
      curAdj[b].push({ to: a, dKm, key });
    }
  }

  // 2. Select coherent, well-spaced international border passes per contiguous pocket & era
  const mandatoryBorderKeys = new Set();
  for (const era of ROUTE_ERAS) {
    const domComp = new Int32Array(provCount).fill(-1);
    let cid = 0;
    for (let i = 0; i < provCount; i++) {
      if (domComp[i] !== -1) continue;
      const o = ownerFor(i, era);
      const q = [i];
      domComp[i] = cid;
      while (q.length > 0) {
        const u = q.pop();
        for (const v of landAdj[u]) {
          if (domComp[v] === -1 && ownerFor(v, era) === o) {
            domComp[v] = cid;
            q.push(v);
          }
        }
      }
      cid += 1;
    }

    // Group cross-border edges by touching domestic pocket pair (e.g. Mainland US<->CA separate from Alaska<->CA)
    const pocketPairs = new Map();
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const oA = ownerFor(c.a, era);
      const oB = ownerFor(c.b, era);
      if (oA === oB) continue;
      const ca = domComp[c.a];
      const cb = domComp[c.b];
      const pockKey = ca < cb ? `${ca}:${cb}` : `${cb}:${ca}`;
      let list = pocketPairs.get(pockKey);
      if (!list) {
        list = [];
        pocketPairs.set(pockKey, list);
      }
      list.push(c);
    }

    for (const list of pocketPairs.values()) {
      const strong = list.filter((c) => c.sLen >= 1.8);
      const pool = (strong.length > 0 ? strong : list).slice().sort((x, y) => y.score - x.score);
      if (pool.length === 0) continue;

      let maxSpanKm = 0;
      for (let i = 0; i < pool.length; i++) {
        const m1 = provLandAnchorCoord[pool[i].a] || [0, 0];
        const m2 = provLandAnchorCoord[pool[i].b] || [0, 0];
        const x1 = (m1[0] + m2[0]) * 0.5;
        const y1 = (m1[1] + m2[1]) * 0.5;
        for (let j = i + 1; j < pool.length; j++) {
          const n1 = provLandAnchorCoord[pool[j].a] || [0, 0];
          const n2 = provLandAnchorCoord[pool[j].b] || [0, 0];
          const d = haversineKm(x1, y1, (n1[0] + n2[0]) * 0.5, (n1[1] + n2[1]) * 0.5);
          if (d > maxSpanKm) maxSpanKm = d;
        }
      }

      const targetPasses = maxSpanKm > 2200 ? 3 : maxSpanKm > 900 ? 2 : 1;
      const minSpacingKm = maxSpanKm > 2200 ? 850 : 520;
      const chosen = pool.filter((c) => mandatoryBorderKeys.has(c.key));
      if (chosen.length === 0) {
        chosen.push(pool[0]);
        mandatoryBorderKeys.add(pool[0].key);
      }
      for (let i = 0; i < pool.length && chosen.length < targetPasses; i++) {
        const c = pool[i];
        if (mandatoryBorderKeys.has(c.key)) continue;
        const mA = provLandAnchorCoord[c.a] || [0, 0];
        const mB = provLandAnchorCoord[c.b] || [0, 0];
        const mx = (mA[0] + mB[0]) * 0.5;
        const my = (mA[1] + mB[1]) * 0.5;
        const tooClose = chosen.some((ch) => {
          const chA = provLandAnchorCoord[ch.a] || [0, 0];
          const chB = provLandAnchorCoord[ch.b] || [0, 0];
          return haversineKm(mx, my, (chA[0] + chB[0]) * 0.5, (chA[1] + chB[1]) * 0.5) < minSpacingKm;
        });
        if (!tooClose) {
          chosen.push(c);
          mandatoryBorderKeys.add(c.key);
        }
      }
    }
  }

  // 3. Prune redundant chords, spiderweb spokes, corner kisses & visual crossings while preserving 100% connectivity
  const kept = new Set(candidates.map((c) => c.key));
  const eraOwners = ROUTE_ERAS.map((era) => {
    const idMap = new Map();
    const arr = new Int32Array(provCount);
    let nextId = 1;
    for (let i = 0; i < provCount; i++) {
      const s = ownerFor(i, era);
      let id = idMap.get(s);
      if (!id) { id = nextId++; idMap.set(s, id); }
      arr[i] = id;
    }
    return arr;
  });

  // Precompute dense active edge geometry with O(1) swap-pop deletion for fast crossing checks
  const activeGeom = [];
  const activeGeomPos = new Map();
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const p1 = provLandAnchorXY[c.a];
    const p2 = provLandAnchorXY[c.b];
    if (!p1 || !p2 || Math.abs(p1[0] - p2[0]) > WORLD_W * 0.4) continue;
    activeGeomPos.set(c.key, activeGeom.length);
    activeGeom.push({
      key: c.key,
      a: c.a, b: c.b,
      x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1],
      minX: p1[0] < p2[0] ? p1[0] : p2[0],
      maxX: p1[0] > p2[0] ? p1[0] : p2[0],
      minY: p1[1] < p2[1] ? p1[1] : p2[1],
      maxY: p1[1] > p2[1] ? p1[1] : p2[1]
    });
  }
  const removeActiveGeom = (key) => {
    const pos = activeGeomPos.get(key);
    if (pos === undefined) return;
    activeGeomPos.delete(key);
    const lastIdx = activeGeom.length - 1;
    if (pos !== lastIdx) {
      const moved = activeGeom[lastIdx];
      activeGeom[pos] = moved;
      activeGeomPos.set(moved.key, pos);
    }
    activeGeom.pop();
  };

  // O(1)-reset stamped Dijkstra + binary min-heap
  const distArr = new Float32Array(provCount);
  const distStampArr = new Uint32Array(provCount);
  const seenArr = new Uint32Array(provCount);
  const qBuf = new Int32Array(provCount);
  const heapK = new Int32Array(provCount * 4);
  const heapD = new Float32Array(provCount * 4);
  let stamp = 0;

  const hasAltPath = (a, b, skipKey, maxKm, eraIdx = -1) => {
    stamp += 1;
    const ownerArr = eraIdx >= 0 ? eraOwners[eraIdx] : null;
    const ownerReq = ownerArr ? ownerArr[a] : 0;
    if (maxKm === Infinity) {
      let h = 0;
      let t = 0;
      qBuf[t++] = a;
      seenArr[a] = stamp;
      while (h < t) {
        const u = qBuf[h++];
        const nbs = curAdj[u];
        for (let i = 0; i < nbs.length; i++) {
          const e = nbs[i];
          if (e.key === skipKey || !kept.has(e.key) || seenArr[e.to] === stamp) continue;
          if (ownerArr && ownerArr[e.to] !== ownerReq) continue;
          if (e.to === b) return true;
          seenArr[e.to] = stamp;
          qBuf[t++] = e.to;
        }
      }
      return false;
    }

    distStampArr[a] = stamp;
    distArr[a] = 0;
    let hLen = 1;
    heapK[0] = a;
    heapD[0] = 0;
    while (hLen > 0) {
      const u = heapK[0];
      const du = heapD[0];
      hLen -= 1;
      if (hLen > 0) {
        const lk = heapK[hLen];
        const ld = heapD[hLen];
        let idx = 0;
        while (true) {
          const l = (idx << 1) + 1;
          if (l >= hLen) break;
          const r = l + 1;
          const best = r < hLen && heapD[r] < heapD[l] ? r : l;
          if (ld <= heapD[best]) break;
          heapK[idx] = heapK[best];
          heapD[idx] = heapD[best];
          idx = best;
        }
        heapK[idx] = lk;
        heapD[idx] = ld;
      }
      if (du > maxKm) return false;
      if (u === b) return true;
      if (seenArr[u] === stamp) continue;
      seenArr[u] = stamp;
      const nbs = curAdj[u];
      for (let i = 0; i < nbs.length; i++) {
        const e = nbs[i];
        const v = e.to;
        if (e.key === skipKey || !kept.has(e.key) || seenArr[v] === stamp) continue;
        if (ownerArr && ownerArr[v] !== ownerReq) continue;
        const nd = du + e.dKm;
        if (nd <= maxKm && (distStampArr[v] !== stamp || nd < distArr[v])) {
          distStampArr[v] = stamp;
          distArr[v] = nd;
          if (hLen < heapK.length) {
            let idx = hLen++;
            while (idx > 0) {
              const p = (idx - 1) >> 1;
              if (nd >= heapD[p]) break;
              heapK[idx] = heapK[p];
              heapD[idx] = heapD[p];
              idx = p;
            }
            heapK[idx] = v;
            heapD[idx] = nd;
          }
        }
      }
    }
    return false;
  };

  const geomCrosses = (g1, g2) => {
    if (g1.a === g2.a || g1.a === g2.b || g1.b === g2.a || g1.b === g2.b) return false;
    if (g1.maxX < g2.minX || g2.maxX < g1.minX || g1.maxY < g2.minY || g2.maxY < g1.minY) return false;
    const c1 = (g2.y1 - g1.y1) * (g2.x2 - g1.x1) > (g2.y2 - g1.y1) * (g2.x1 - g1.x1);
    const c2 = (g2.y1 - g1.y2) * (g2.x2 - g1.x2) > (g2.y2 - g1.y2) * (g2.x1 - g1.x2);
    if (c1 === c2) return false;
    const c3 = (g2.y1 - g1.y1) * (g1.x2 - g1.x1) > (g1.y2 - g1.y1) * (g2.x1 - g1.x1);
    const c4 = (g2.y2 - g1.y1) * (g1.x2 - g1.x1) > (g1.y2 - g1.y1) * (g2.x2 - g1.x1);
    return c3 !== c4;
  };

  const sortedAsc = [...candidates].sort((x, y) => x.score - y.score);
  const era2026 = eraOwners[0];
  for (let i = 0; i < sortedAsc.length; i++) {
    const c = sortedAsc[i];
    if (mandatoryBorderKeys.has(c.key)) continue;
    if (!hasAltPath(c.a, c.b, c.key, Infinity, -1)) continue;

    let breaksDomestic = false;
    for (let ei = 0; ei < ROUTE_ERAS.length; ei++) {
      const oArr = eraOwners[ei];
      if (oArr[c.a] === oArr[c.b] && !hasAltPath(c.a, c.b, c.key, Infinity, ei)) {
        breaksDomestic = true;
        break;
      }
    }
    if (breaksDomestic) continue;

    const isCross2026 = era2026[c.a] !== era2026[c.b];
    let isCrossAll = true;
    for (let ei = 0; ei < ROUTE_ERAS.length; ei++) {
      if (eraOwners[ei][c.a] === eraOwners[ei][c.b]) { isCrossAll = false; break; }
    }
    let crossesOther = false;
    const gPos = activeGeomPos.get(c.key);
    if (gPos !== undefined && c.sLen >= 1.8 && !isCrossAll) {
      const g1 = activeGeom[gPos];
      for (let j = 0; j < activeGeom.length; j++) {
        if (j === gPos) continue;
        if (geomCrosses(g1, activeGeom[j])) {
          crossesOther = true;
          break;
        }
      }
    }

    let degA = 0;
    for (let k = 0; k < curAdj[c.a].length; k++) if (kept.has(curAdj[c.a][k].key)) degA += 1;
    let degB = 0;
    for (let k = 0; k < curAdj[c.b].length; k++) if (kept.has(curAdj[c.b][k].key)) degB += 1;
    const ratio = degA >= 6 || degB >= 6 ? 1.78 : 1.54;

    if (
      c.sLen < 1.8 ||
      isCrossAll ||
      crossesOther ||
      (isCross2026 && hasAltPath(c.a, c.b, c.key, c.dKm * 2.1, -1)) ||
      hasAltPath(c.a, c.b, c.key, c.dKm * ratio, -1)
    ) {
      kept.delete(c.key);
      removeActiveGeom(c.key);
    }
  }

  // 4. Construct smooth, border-gate-aligned trajectories strictly inside {a, b}
  const pickBestBorderCoord = (a, b, axy, bxy) => {
    const key = a * provCount + b;
    const items = sharedArcPtsXY.get(key);
    if (!items || items.length === 0) return null;
    let bestPt = null;
    let bestCost = Infinity;
    for (let k = 0; k < items.length; k++) {
      const { pt, tipPen } = items[k];
      let d1x = Math.abs(pt[0] - axy[0]);
      if (d1x > WORLD_W * 0.5) d1x = WORLD_W - d1x;
      let d2x = Math.abs(pt[0] - bxy[0]);
      if (d2x > WORLD_W * 0.5) d2x = WORLD_W - d2x;
      const gx = wrapX(Math.floor(pt[0] * SCALE_X));
      const gy = Math.max(0, Math.min(GH - 1, Math.floor(pt[1] * SCALE_Y)));
      const coastPen = distWater[gy * GW + gx] === 0 ? 1.25 : 1.0;
      const cost = (Math.hypot(d1x, pt[1] - axy[1]) + Math.hypot(d2x, pt[1] - bxy[1])) * tipPen * coastPen;
      if (cost < bestCost) {
        bestCost = cost;
        bestPt = pt;
      }
    }
    return bestPt ? unprojectXY(bestPt[0], bestPt[1]) : null;
  };

  const isPolylineStrictlyInPair = (llPts, isClear) => {
    if (!llPts || llPts.length < 2) return false;
    for (let k = 0; k < llPts.length - 1; k++) {
      const [c0x, c0y] = lonLatToCellXY(llPts[k][0], llPts[k][1]);
      const [c1x, c1y] = lonLatToCellXY(llPts[k + 1][0], llPts[k + 1][1]);
      if (!hasSupercoverClearLine(c0x, c0y, c1x, c1y, isClear, 220)) return false;
    }
    return true;
  };

  const buildSmoothPassCoords = (coordA, mLL, coordB, isClear) => {
    const [ax, ay] = projectLonLat(coordA[0], coordA[1]);
    const [mx, my] = projectLonLat(mLL[0], mLL[1]);
    const [bx, by] = projectLonLat(coordB[0], coordB[1]);
    if (Math.abs(mx - ax) > WORLD_W * 0.4 || Math.abs(bx - mx) > WORLD_W * 0.4) {
      return [[coordA[0], coordA[1]], mLL, [coordB[0], coordB[1]]];
    }
    const v1x = ax - mx;
    const v1y = ay - my;
    const v2x = bx - mx;
    const v2y = by - my;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 0.5 || l2 < 0.5) {
      return [[coordA[0], coordA[1]], [coordB[0], coordB[1]]];
    }
    const cosAngle = (v1x * v2x + v1y * v2y) / (l1 * l2);
    // Nearly collinear straight path through the border pass
    if (cosAngle <= -0.94) {
      return [[coordA[0], coordA[1]], mLL, [coordB[0], coordB[1]]];
    }
    // Gently curve approach & exit around M so turns at borders look organic and organized
    const chordMidX = (ax + bx) * 0.5;
    const chordMidY = (ay + by) * 0.5;
    const q1 = unprojectXY(
      ax * 0.46 + mx * 0.44 + chordMidX * 0.10,
      ay * 0.46 + my * 0.44 + chordMidY * 0.10
    );
    const q2 = unprojectXY(
      bx * 0.46 + mx * 0.44 + chordMidX * 0.10,
      by * 0.46 + my * 0.44 + chordMidY * 0.10
    );
    const curved = [[coordA[0], coordA[1]], q1, mLL, q2, [coordB[0], coordB[1]]];
    if (isPolylineStrictlyInPair(curved, isClear)) return curved;
    return [[coordA[0], coordA[1]], mLL, [coordB[0], coordB[1]]];
  };

  for (let a = 0; a < provCount; a++) {
    for (const b of landAdj[a]) {
      if (b <= a) continue;
      const key = a * provCount + b;
      if (!kept.has(key)) continue;

      const coordA = provLandAnchorCoord[a] || [0, 0];
      const coordB = provLandAnchorCoord[b] || [0, 0];
      const xyA = provLandAnchorXY[a];
      const xyB = provLandAnchorXY[b];
      const cellA = provLandAnchorCell[a];
      const cellB = provLandAnchorCell[b];
      const isPairLand = (c) => grid[c] === a || grid[c] === b;
      const borderCoord = pickBestBorderCoord(a, b, xyA, xyB);

      let coords = null;

      if (cellA === -1 || cellB === -1 || cellA === cellB || provIsEnclaveStub[a] || provIsEnclaveStub[b]) {
        coords = borderCoord && !provIsEnclaveStub[a] && !provIsEnclaveStub[b]
          ? [[coordA[0], coordA[1]], borderCoord, [coordB[0], coordB[1]]]
          : [[coordA[0], coordA[1]], [coordB[0], coordB[1]]];
      } else {
        const ax = cellA % GW;
        const ay = (cellA - ax) / GW;
        const bx = cellB % GW;
        const by = (cellB - bx) / GW;

        // Primary path: pass cleanly through interior shared border gate M inside {a, b}
        if (borderCoord) {
          const [mx, my] = lonLatToCellXY(borderCoord[0], borderCoord[1]);
          const mCell = findNearestCellMatching(mx, my, 2, isPairLand);
          if (mCell !== -1) {
            const mcx = mCell % GW;
            const mcy = (mCell - mcx) / GW;
            if (
              hasSupercoverClearLine(ax, ay, mcx, mcy, isPairLand, 220) &&
              hasSupercoverClearLine(mcx, mcy, bx, by, isPairLand, 220)
            ) {
              const mLL = cellIdxToLonLat(mCell);
              coords = buildSmoothPassCoords(coordA, mLL, coordB, isPairLand);
            }
          }
        }

        // Secondary path: clean direct line strictly inside {a, b}
        if (!coords && hasSupercoverClearLine(ax, ay, bx, by, isPairLand, 220)) {
          coords = [[coordA[0], coordA[1]], [coordB[0], coordB[1]]];
        }

        // Fallback: A* strictly inside {a, b} for concave/crescent provinces, simplified & smoothed
        if (!coords) {
          const res = runGridAStar(
            cellA,
            cellB,
            isPairLand,
            (ni, baseW) => baseW + (distWater[ni] <= 1 ? 0.25 : 0),
            null,
            1900,
            true,
            1.15
          );
          if (res && res.cells.length >= 2) {
            const simp = simplifyCellPath(res.cells, res.portalFlags, isPairLand, 32);
            const rawPts = simp.map((node, idx) => {
              if (idx === 0) return [coordA[0], coordA[1]];
              if (idx === simp.length - 1) return [coordB[0], coordB[1]];
              return cellIdxToLonLat(node.cell);
            });
            for (let pass = 0; pass < 2; pass++) {
              for (let k = 1; k < rawPts.length - 1; k++) {
                const [p0x, p0y] = projectLonLat(rawPts[k - 1][0], rawPts[k - 1][1]);
                const [p1x, p1y] = projectLonLat(rawPts[k][0], rawPts[k][1]);
                const [p2x, p2y] = projectLonLat(rawPts[k + 1][0], rawPts[k + 1][1]);
                if (Math.abs(p1x - p0x) > WORLD_W * 0.5 || Math.abs(p2x - p1x) > WORLD_W * 0.5) continue;
                const nx = p0x * 0.22 + p1x * 0.56 + p2x * 0.22;
                const ny = p0y * 0.22 + p1y * 0.56 + p2y * 0.22;
                const nLL = unprojectXY(nx, ny);
                const [c0x, c0y] = lonLatToCellXY(rawPts[k - 1][0], rawPts[k - 1][1]);
                const [cnx, cny] = lonLatToCellXY(nLL[0], nLL[1]);
                const [c2x, c2y] = lonLatToCellXY(rawPts[k + 1][0], rawPts[k + 1][1]);
                if (
                  hasSupercoverClearLine(c0x, c0y, cnx, cny, isPairLand, 120) &&
                  hasSupercoverClearLine(cnx, cny, c2x, c2y, isPairLand, 120)
                ) {
                  rawPts[k] = nLL;
                }
              }
            }
            coords = rawPts;
          } else if (borderCoord) {
            coords = [[coordA[0], coordA[1]], borderCoord, [coordB[0], coordB[1]]];
          } else {
            coords = [[coordA[0], coordA[1]], [coordB[0], coordB[1]]];
          }
        }
      }

      const worldXY = coords.map(([lo, la]) => projectLonLat(lo, la));
      const cumKm = [0];
      let minX = worldXY[0][0];
      let maxX = worldXY[0][0];
      let minY = worldXY[0][1];
      let maxY = worldXY[0][1];
      let wraps = false;
      for (let k = 1; k < coords.length; k++) {
        const d = haversineKm(coords[k - 1][0], coords[k - 1][1], coords[k][0], coords[k][1]);
        cumKm.push(cumKm[k - 1] + d);
        const wx = worldXY[k][0];
        const wy = worldXY[k][1];
        if (Math.abs(wx - worldXY[k - 1][0]) > WORLD_W * 0.5) wraps = true;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;
      }
      const distKm = Math.max(4, cumKm[cumKm.length - 1]);
      if (cumKm[cumKm.length - 1] < 4) {
        cumKm[cumKm.length - 1] = distKm;
      }

      const edge = {
        key,
        a,
        b,
        coords,
        worldXY,
        cumKm,
        distKm,
        wraps,
        bboxXY: wraps ? [0, minY, WORLD_W, maxY] : [minX, minY, maxX, maxY]
      };
      landEdges.push(edge);
      landEdgeMap.set(key, edge);
      provAdjEdges[a].push({ to: b, edge, forward: true });
      provAdjEdges[b].push({ to: a, edge, forward: false });
    }
  }

  topo.landEdges = landEdges;
  topo.landEdgeMap = landEdgeMap;
  topo.provAdjEdges = provAdjEdges;
}

export function getFixedLandEdge(a, b) {
  if (a === null || a === undefined || b === null || b === undefined || a === b) return null;
  const topo = getRoutingTopology();
  const lo = a < b ? a : b;
  const hi = a < b ? b : a;
  return topo.landEdgeMap.get(lo * topo.provCount + hi) || null;
}

export function getProvinceAtLonLat(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  const topo = getRoutingTopology();
  const p = topo.grid[lonLatToCellIdx(lon, lat)];
  return p >= 0 ? p : null;
}

export function isAtProvinceCenter(unit, provIdx, thresholdKm = 8) {
  if (!unit || provIdx === null || provIdx === undefined) return false;
  if (!Number.isFinite(unit.lon) || !Number.isFinite(unit.lat)) return false;
  const anchor = unit.domain === 'naval' ? getPortAnchorForProvince(provIdx) : getLandAnchorForProvince(provIdx);
  return haversineKm(unit.lon, unit.lat, anchor[0], anchor[1]) <= thresholdKm;
}

export function sampleFixedEdgeAtDist(edge, distFromA) {
  if (!edge || !edge.coords || edge.coords.length === 0) return [0, 0];
  const d = Math.max(0, Math.min(edge.distKm, distFromA));
  if (d <= 0.001) return [edge.coords[0][0], edge.coords[0][1]];
  if (d >= edge.distKm - 0.001) {
    const last = edge.coords[edge.coords.length - 1];
    return [last[0], last[1]];
  }
  for (let k = 1; k < edge.cumKm.length; k++) {
    if (d <= edge.cumKm[k] || k === edge.cumKm.length - 1) {
      const d0 = edge.cumKm[k - 1];
      const d1 = edge.cumKm[k];
      const t = d1 > d0 ? (d - d0) / (d1 - d0) : 1;
      return interpolateRouteMercator(
        edge.coords[k - 1][0],
        edge.coords[k - 1][1],
        edge.coords[k][0],
        edge.coords[k][1],
        t
      );
    }
  }
  const last = edge.coords[edge.coords.length - 1];
  return [last[0], last[1]];
}

function sliceFixedEdgePoints(edge, fromDistKm, toDistKm) {
  const fromD = Math.max(0, Math.min(edge.distKm, fromDistKm));
  const toD = Math.max(0, Math.min(edge.distKm, toDistKm));
  const forward = toD >= fromD;
  const startCoord = sampleFixedEdgeAtDist(edge, fromD);
  const endCoord = sampleFixedEdgeAtDist(edge, toD);
  const pts = [{ lon: startCoord[0], lat: startCoord[1], edgeDist: fromD }];

  if (forward) {
    for (let k = 1; k < edge.cumKm.length - 1; k++) {
      const ck = edge.cumKm[k];
      if (ck > fromD + 0.5 && ck < toD - 0.5) {
        pts.push({ lon: edge.coords[k][0], lat: edge.coords[k][1], edgeDist: ck });
      }
    }
  } else {
    for (let k = edge.cumKm.length - 2; k >= 1; k--) {
      const ck = edge.cumKm[k];
      if (ck < fromD - 0.5 && ck > toD + 0.5) {
        pts.push({ lon: edge.coords[k][0], lat: edge.coords[k][1], edgeDist: ck });
      }
    }
  }

  pts.push({ lon: endCoord[0], lat: endCoord[1], edgeDist: toD });
  return pts;
}

export function resolveUnitFixedEdge(unit) {
  if (!unit || unit.domain !== 'land') return null;
  if (unit.onEdge && Number.isFinite(unit.onEdge.a) && Number.isFinite(unit.onEdge.b)) {
    const edge = getFixedLandEdge(unit.onEdge.a, unit.onEdge.b);
    if (edge) {
      const raw = Number.isFinite(unit.onEdge.distFromA) ? unit.onEdge.distFromA : 0;
      const distFromA = unit.onEdge.a === edge.a ? raw : edge.distKm - raw;
      const clamped = Math.max(0, Math.min(edge.distKm, distFromA));
      if (clamped > 1 && clamped < edge.distKm - 1) {
        return { edge, a: edge.a, b: edge.b, distFromA: clamped };
      }
    }
  }
  // If actively marching on a fixed-edge segment, compute exact distFromA from segment metadata
  if (unit.moving && Array.isArray(unit.route) && unit.route[unit.segIdx]) {
    const seg = unit.route[unit.segIdx];
    if (seg.isFixedEdge && Number.isFinite(seg.edgeA) && Number.isFinite(seg.edgeB)) {
      const edge = getFixedLandEdge(seg.edgeA, seg.edgeB);
      if (edge) {
        const segLen = Math.max(0.01, seg.distKm || 1);
        const frac = Math.max(0, Math.min(1, (unit.segProgressKm || 0) / segLen));
        const distFromA = (seg.fromEdgeDist ?? 0) + ((seg.toEdgeDist ?? edge.distKm) - (seg.fromEdgeDist ?? 0)) * frac;
        const clamped = Math.max(0, Math.min(edge.distKm, distFromA));
        if (clamped > 1 && clamped < edge.distKm - 1) {
          return { edge, a: edge.a, b: edge.b, distFromA: clamped };
        }
      }
    }
  }
  return null;
}

function getPairKey(a, b) {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

export function getProvinceAccessStatus(unitOwnerId, targetOwnerId, state) {
  if (!unitOwnerId || !targetOwnerId) return 'blocked';
  if (unitOwnerId === targetOwnerId) return 'own';
  const rel = state?.diplomacy?.[getPairKey(unitOwnerId, targetOwnerId)];
  if (!rel) return 'blocked';
  if (rel.war) return 'war';
  if (rel.pact === 'alliance' || rel.pact === 'defensive') return 'ally';
  if (rel.militaryAccess) return 'access';
  return 'blocked';
}

export function canEnterLandProvince(unitOwnerId, targetOwnerId, state) {
  return getProvinceAccessStatus(unitOwnerId, targetOwnerId, state) !== 'blocked';
}

export function canEnterNavalPort(unitOwnerId, targetOwnerId, state) {
  return getProvinceAccessStatus(unitOwnerId, targetOwnerId, state) !== 'blocked';
}

export function canStationAirProvince(unitOwnerId, targetOwnerId, state) {
  return getProvinceAccessStatus(unitOwnerId, targetOwnerId, state) !== 'blocked';
}

export function isProvinceNavigableCoastal(provIdx) {
  const topo = getRoutingTopology();
  return Boolean(topo.provPortInfo[provIdx]);
}

export function getPortAnchorForProvince(provIdx) {
  const topo = getRoutingTopology();
  if (topo.provPortInfo[provIdx]) return [...topo.provPortInfo[provIdx].portCoord];
  return ALL_PROVINCES[provIdx]?.center ? [...ALL_PROVINCES[provIdx].center] : [0, 0];
}

export function getLandAnchorForProvince(provIdx) {
  const topo = getRoutingTopology();
  if (topo.provLandAnchorCoord[provIdx]) return [...topo.provLandAnchorCoord[provIdx]];
  return ALL_PROVINCES[provIdx]?.center ? [...ALL_PROVINCES[provIdx].center] : [0, 0];
}

export function isWaterLonLat(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  const topo = getRoutingTopology();
  return topo.grid[lonLatToCellIdx(lon, lat)] === -1;
}

export function isNavigableWaterLonLat(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  const topo = getRoutingTopology();
  const c = lonLatToCellIdx(lon, lat);
  return topo.grid[c] === -1 && topo.navigableComp[topo.waterComp[c]] === 1;
}

export function isLandLonLat(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  const topo = getRoutingTopology();
  return topo.grid[lonLatToCellIdx(lon, lat)] >= 0;
}

function areSeaCompsConnected(topo, compA, compB, year) {
  if (compA === compB) return true;
  if (!topo.navigableComp[compA] || !topo.navigableComp[compB]) return false;
  const visited = new Set([compA]);
  const stack = [compA];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const p of topo.portals) {
      if (year < p.minYear) continue;
      if (p.compA === cur && !visited.has(p.compB)) {
        if (p.compB === compB) return true;
        visited.add(p.compB);
        stack.push(p.compB);
      } else if (p.compB === cur && !visited.has(p.compA)) {
        if (p.compA === compB) return true;
        visited.add(p.compA);
        stack.push(p.compA);
      }
    }
  }
  return false;
}

const DIRS_8 = [
  [-1, 0, 1.0],
  [1, 0, 1.0],
  [0, -1, 1.0],
  [0, 1, 1.0],
  [-1, -1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [1, 1, Math.SQRT2]
];

function runGridAStar(startIdx, goalIdx, isWalkable, getStepCost, portalEdgesByCell, year, allowWrap = true, heurWeight = 1.18) {
  const stamp = ensureScratch();
  const gScore = scratchG;
  const came = scratchCame;
  const camePortal = scratchCamePortal;
  const seen = scratchSeen;
  const closed = scratchClosed;
  const heapK = scratchHeapK;
  const heapF = scratchHeapF;
  let hSize = 0;

  const push = (k, f) => {
    let i = hSize++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= f) break;
      heapK[i] = heapK[p];
      heapF[i] = heapF[p];
      i = p;
    }
    heapK[i] = k;
    heapF[i] = f;
  };

  const pop = () => {
    const res = heapK[0];
    const lastK = heapK[--hSize];
    const lastF = heapF[hSize];
    let i = 0;
    while (true) {
      const l = (i << 1) + 1;
      const r = l + 1;
      let sm = i;
      let smF = lastF;
      if (l < hSize && heapF[l] < smF) {
        sm = l;
        smF = heapF[l];
      }
      if (r < hSize && heapF[r] < smF) {
        sm = r;
      }
      if (sm === i) break;
      heapK[i] = heapK[sm];
      heapF[i] = heapF[sm];
      i = sm;
    }
    heapK[i] = lastK;
    heapF[i] = lastF;
    return res;
  };

  const gx = goalIdx % GW;
  const gy = (goalIdx - gx) / GW;
  const heur = (x, y) => {
    let dx = Math.abs(x - gx);
    if (allowWrap && dx > GW * 0.5) dx = GW - dx;
    const dy = Math.abs(y - gy);
    return Math.hypot(dx, dy) * heurWeight;
  };

  seen[startIdx] = stamp;
  gScore[startIdx] = 0;
  came[startIdx] = -1;
  camePortal[startIdx] = 0;
  push(startIdx, heur(startIdx % GW, Math.floor(startIdx / GW)));

  const portals = cachedRouting.portals;

  while (hSize > 0) {
    const cur = pop();
    if (cur === goalIdx) {
      const cells = [];
      const portalFlags = [];
      let c = cur;
      while (c !== -1) {
        cells.push(c);
        portalFlags.push(camePortal[c]);
        c = came[c];
      }
      cells.reverse();
      portalFlags.reverse();
      return { cells, portalFlags };
    }
    if (closed[cur] === stamp) continue;
    closed[cur] = stamp;

    const x = cur % GW;
    const y = (cur - x) / GW;
    const baseG = gScore[cur];

    for (let d = 0; d < 8; d++) {
      const ox = DIRS_8[d][0];
      const oy = DIRS_8[d][1];
      const ny = y + oy;
      if (ny < 0 || ny >= GH) continue;
      let nx = x + ox;
      if (nx < 0) {
        if (!allowWrap) continue;
        nx += GW;
      } else if (nx >= GW) {
        if (!allowWrap) continue;
        nx -= GW;
      }
      const ni = ny * GW + nx;
      if (closed[ni] === stamp || !isWalkable(ni)) continue;
      // Strict no-corner-cutting: diagonal move requires both orthogonal neighbors to be walkable
      if (ox !== 0 && oy !== 0) {
        if (!isWalkable(y * GW + nx) || !isWalkable(ny * GW + x)) continue;
      }
      const ng = baseG + getStepCost(ni, DIRS_8[d][2]);
      if (seen[ni] !== stamp || ng < gScore[ni]) {
        seen[ni] = stamp;
        gScore[ni] = ng;
        came[ni] = cur;
        camePortal[ni] = 0;
        push(ni, ng + heur(nx, ny));
      }
    }

    // Optional maritime strait/canal portal edges
    if (portalEdgesByCell && portalEdgesByCell.has(cur)) {
      const edges = portalEdgesByCell.get(cur);
      for (let e = 0; e < edges.length; e++) {
        const edge = edges[e];
        const pDef = portals[edge.portalIdx];
        if (year < pDef.minYear) continue;
        const ni = edge.toCell;
        if (closed[ni] === stamp) continue;
        const ng = baseG + edge.cost;
        if (seen[ni] !== stamp || ng < gScore[ni]) {
          seen[ni] = stamp;
          gScore[ni] = ng;
          came[ni] = cur;
          // Encode portalIdx + direction in Int16 (1-indexed, positive = forward, negative = reverse)
          camePortal[ni] = edge.forward ? edge.portalIdx + 1 : -(edge.portalIdx + 1);
          push(ni, ng + heur(ni % GW, Math.floor(ni / GW)));
        }
      }
    }
  }

  return null;
}

// Supercover Bresenham line-of-sight: checks EVERY cell touched by segment (including both cells at diagonal crossings)
function hasSupercoverClearLine(x0, y0, x1, y1, isClearCell, maxSpan) {
  let dx = x1 - x0;
  let dy = y1 - y0;
  if (Math.abs(dx) > GW * 0.5) return false; // Never simplify across antimeridian wrap
  if (Math.hypot(dx, dy) > maxSpan) return false;

  const xStep = dx < 0 ? -1 : 1;
  const yStep = dy < 0 ? -1 : 1;
  dx = Math.abs(dx);
  dy = Math.abs(dy);
  const ddx = dx * 2;
  const ddy = dy * 2;
  let x = x0;
  let y = y0;

  if (!isClearCell(y * GW + x)) return false;

  if (ddx >= ddy) {
    let errorPrev = dx;
    let error = dx;
    for (let i = 0; i < dx; i++) {
      x += xStep;
      error += ddy;
      if (error > ddx) {
        y += yStep;
        error -= ddx;
        if (error + errorPrev < ddx) {
          if (!isClearCell((y - yStep) * GW + x)) return false;
        } else if (error + errorPrev > ddx) {
          if (!isClearCell(y * GW + (x - xStep))) return false;
        } else {
          if (!isClearCell((y - yStep) * GW + x) || !isClearCell(y * GW + (x - xStep))) return false;
        }
      }
      if (!isClearCell(y * GW + x)) return false;
      errorPrev = error;
    }
  } else {
    let errorPrev = dy;
    let error = dy;
    for (let i = 0; i < dy; i++) {
      y += yStep;
      error += ddx;
      if (error > ddy) {
        x += xStep;
        error -= ddy;
        if (error + errorPrev < ddy) {
          if (!isClearCell(y * GW + (x - xStep))) return false;
        } else if (error + errorPrev > ddy) {
          if (!isClearCell((y - yStep) * GW + x)) return false;
        } else {
          if (!isClearCell(y * GW + (x - xStep)) || !isClearCell((y - yStep) * GW + x)) return false;
        }
      }
      if (!isClearCell(y * GW + x)) return false;
      errorPrev = error;
    }
  }
  return true;
}

function simplifyCellPath(cells, portalFlags, isClearCell, maxSpan, sameZone = null) {
  if (cells.length <= 2) return cells.map((c, i) => ({ cell: c, portal: portalFlags[i] || 0 }));
  const out = [{ cell: cells[0], portal: 0 }];
  let anchor = 0;

  while (anchor < cells.length - 1) {
    const anchorCell = cells[anchor];
    const nextCell = cells[anchor + 1];
    // If immediate next step crosses a portal, antimeridian, or zone border, emit it directly
    const nextPortal = portalFlags[anchor + 1] || 0;
    const ax = anchorCell % GW;
    const ay = (anchorCell - ax) / GW;
    const nx = nextCell % GW;
    if (nextPortal !== 0 || Math.abs(nx - ax) > GW * 0.5 || (sameZone && !sameZone(anchorCell, nextCell))) {
      out.push({ cell: nextCell, portal: nextPortal });
      anchor += 1;
      continue;
    }

    const linePred = sameZone ? (c) => isClearCell(c) && sameZone(anchorCell, c) : isClearCell;
    let farthest = anchor + 1;
    const limit = Math.min(cells.length - 1, anchor + maxSpan + 2);
    for (let test = anchor + 2; test <= limit; test++) {
      if ((portalFlags[test] || 0) !== 0) break;
      const tCell = cells[test];
      if (sameZone && !sameZone(anchorCell, tCell)) break;
      const tx = tCell % GW;
      const ty = (tCell - tx) / GW;
      if (Math.abs(tx - ax) > GW * 0.5) break;
      if (hasSupercoverClearLine(ax, ay, tx, ty, linePred, maxSpan)) {
        farthest = test;
      }
    }
    out.push({ cell: cells[farthest], portal: 0 });
    anchor = farthest;
  }

  return out;
}

function buildRouteSegments(waypoints, speedKmDay, terrainSpeeds = null) {
  const segments = [];
  let totalKm = 0;
  let totalDays = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const rawDist = haversineKm(a.lon, a.lat, b.lon, b.lat);
    if (rawDist < 0.5 && waypoints.length > 2) continue;
    const distKm = Math.max(4, Math.round(rawDist));
    const mult = terrainSpeeds ? terrainSpeeds[i] ?? 1 : 1;
    const segSpeed = Math.max(12, speedKmDay * mult);
    const days = distKm / segSpeed;
    segments.push({
      fromLon: a.lon,
      fromLat: a.lat,
      toLon: b.lon,
      toLat: b.lat,
      fromProvIdx: a.provIdx ?? null,
      toProvIdx: b.provIdx ?? null,
      distKm,
      speedKmDay: Math.round(segSpeed),
      days,
      isCanal: Boolean(a.isCanal || b.isCanal)
    });
    totalKm += distKm;
    totalDays += days;
  }
  return {
    segments,
    totalKm,
    totalDays: Math.max(1, Math.ceil(totalDays))
  };
}

function buildAllowedMask(unitOwnerId, state) {
  const provs = state.provinces || [];
  const mask = new Uint8Array(provs.length);
  for (let i = 0; i < provs.length; i++) {
    const p = provs[i];
    if (p && canEnterLandProvince(unitOwnerId, p.ownerId, state)) {
      mask[i] = 1;
    }
  }
  return mask;
}

function dijkstraGeneric(startKey, isGoal, getNeighbors, heuristic) {
  const open = [{ key: startKey, g: 0, f: heuristic(startKey) }];
  const gScore = new Map([[startKey, 0]]);
  const cameFrom = new Map();
  const closed = new Set();

  while (open.length > 0) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift();
    if (isGoal(cur.key)) {
      const path = [cur.key];
      let c = cur.key;
      while (cameFrom.has(c)) {
        c = cameFrom.get(c);
        path.unshift(c);
      }
      return path;
    }
    if (closed.has(cur.key)) continue;
    closed.add(cur.key);

    for (const nb of getNeighbors(cur.key)) {
      if (closed.has(nb.key)) continue;
      const tentG = cur.g + nb.cost;
      if (tentG < (gScore.get(nb.key) ?? Infinity)) {
        cameFrom.set(nb.key, cur.key);
        gScore.set(nb.key, tentG);
        open.push({ key: nb.key, g: tentG, f: tentG + heuristic(nb.key) });
      }
    }
  }
  return null;
}

function formatSeaLabel(lon, lat) {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'L' : 'O';
  return `Alto-mar (${Math.abs(lat).toFixed(1)}°${ns}, ${Math.abs(lon).toFixed(1)}°${ew})`;
}

function getTransportSpeedKmDay(year = 1900) {
  if (year >= 1980) return 290;
  if (year >= 1940) return 255;
  if (year >= 1918) return 230;
  return 205;
}

function subdivideLongWaypoints(waypoints, maxSegKm = 260) {
  if (!Array.isArray(waypoints) || waypoints.length < 2) return waypoints;
  const out = [waypoints[0]];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const dist = haversineKm(a.lon, a.lat, b.lon, b.lat);
    if (dist > maxSegKm && !a.isCanal && !b.isCanal) {
      let dLon = b.lon - a.lon;
      if (dLon > 180) dLon -= 360;
      else if (dLon < -180) dLon += 360;
      const dLat = b.lat - a.lat;
      const steps = Math.min(10, Math.ceil(dist / maxSegKm));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        let lon = a.lon + dLon * t;
        if (lon > 180) lon -= 360;
        else if (lon < -180) lon += 360;
        out.push({ lon, lat: a.lat + dLat * t, provIdx: null, isCanal: false });
      }
    }
    out.push(b);
  }
  return out;
}

const SEA_ROUTE_CACHE_MAX = 256;
const seaRouteCache = new Map();

function buildSeaRouteFromCells(topo, startCell, goalCell, speed, year, opts = {}) {
  const isWalkableWater = (c) => topo.grid[c] === -1 && topo.navigableComp[topo.waterComp[c]] === 1;
  const startComp = topo.waterComp[startCell];
  const goalComp = topo.waterComp[goalCell];
  if (!areSeaCompsConnected(topo, startComp, goalComp, year)) {
    return { ok: false, reason: 'Sem conexão oceânica entre origem e destino (mar fechado).' };
  }

  const panamaOpen = year >= 1914 ? 1 : 0;
  const cacheKey = `${startCell}_${goalCell}_${panamaOpen}`;
  let simplified = seaRouteCache.get(cacheKey);
  if (!simplified) {
    const res = runGridAStar(
      startCell,
      goalCell,
      isWalkableWater,
      (ni, baseW) => {
        const dl = topo.distLand[ni];
        const shorePen = dl <= 1 ? 0.95 : dl === 2 ? 0.18 : 0;
        return baseW + shorePen;
      },
      topo.portalEdgesByCell,
      year,
      true,
      1.38
    );

    if (!res) {
      return { ok: false, reason: 'Rota marítima indisponível entre origem e destino.' };
    }

    simplified = simplifyCellPath(res.cells, res.portalFlags, isWalkableWater, 12);
    if (seaRouteCache.size >= SEA_ROUTE_CACHE_MAX) {
      const oldestKey = seaRouteCache.keys().next().value;
      seaRouteCache.delete(oldestKey);
    }
    seaRouteCache.set(cacheKey, simplified);
  }
  const waypoints = [];
  for (let i = 0; i < simplified.length; i++) {
    const node = simplified[i];
    if (node.portal !== 0) {
      const pIdx = Math.abs(node.portal) - 1;
      const pDef = topo.portals[pIdx];
      const via = node.portal > 0 ? pDef.viaAB : pDef.viaBA;
      for (const pt of via) {
        waypoints.push({ lon: pt[0], lat: pt[1], provIdx: null, isCanal: true });
      }
    }
    if (i === 0 && opts.exactStartCoord) {
      waypoints.push({ lon: opts.exactStartCoord[0], lat: opts.exactStartCoord[1], provIdx: opts.startProvIdx ?? null });
    } else if (i === simplified.length - 1) {
      if (opts.exactGoalCoord) {
        waypoints.push({ lon: opts.exactGoalCoord[0], lat: opts.exactGoalCoord[1], provIdx: opts.goalProvIdx ?? null });
      } else if (opts.goalProvIdx !== null && opts.goalProvIdx !== undefined && topo.provPortInfo[opts.goalProvIdx]) {
        const pc = topo.provPortInfo[opts.goalProvIdx].portCoord;
        waypoints.push({ lon: pc[0], lat: pc[1], provIdx: opts.goalProvIdx });
      } else {
        const [lon, lat] = cellIdxToLonLat(node.cell);
        waypoints.push({ lon, lat, provIdx: null });
      }
    } else {
      const [lon, lat] = cellIdxToLonLat(node.cell);
      waypoints.push({ lon, lat, provIdx: null });
    }
  }

  const smoothWaypoints = subdivideLongWaypoints(waypoints, 260);
  const route = buildRouteSegments(smoothWaypoints, speed);
  if (route.segments.length === 0) {
    return { ok: false, reason: 'A embarcação já está nesta posição.' };
  }
  return { ok: true, ...route };
}

function collectConnectedSeaComps(topo, seedComps, year) {
  const seaComps = new Set(seedComps);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of topo.portals) {
      if (year < p.minYear) continue;
      if (seaComps.has(p.compA) && !seaComps.has(p.compB)) { seaComps.add(p.compB); changed = true; }
      if (seaComps.has(p.compB) && !seaComps.has(p.compA)) { seaComps.add(p.compA); changed = true; }
    }
  }
  return seaComps;
}

export function findUnitPath(unit, destProvIdx, state, destCoord = null, options = {}) {
  const topo = getRoutingTopology();
  const year = state.year || 1900;
  const provs = state.provinces || [];
  const origProv = provs[unit.provIdx];

  // === 1. LAND DOMAIN (strictly land road network when connected, automatic 3-leg amphibious sea transport across water!) ===
  if (unit.domain === 'land') {
    const allowEvacuation = Boolean(options?.allowEvacuation || unit.evacuating);
    if (destProvIdx === null || destProvIdx === undefined) {
      return { ok: false, reason: 'Unidades terrestres só podem marchar até uma província.' };
    }
    const destProv = provs[destProvIdx];
    if (!destProv) {
      return { ok: false, reason: 'Província de destino inválida.' };
    }
    const onEdgeInfo = unit.embarked ? null : resolveUnitFixedEdge(unit);
    if (!unit.embarked && !onEdgeInfo && unit.provIdx === destProvIdx && !unit.moving && isAtProvinceCenter(unit, destProvIdx, 8)) {
      return { ok: false, reason: 'A unidade já está no centro da província de destino.' };
    }

    if (!canEnterLandProvince(unit.ownerId, destProv.ownerId, state)) {
      const targetName = state.countries?.[destProv.ownerId]?.baseName || destProv.ownerId;
      return {
        ok: false,
        reason: `Território fechado (${targetName}): marche apenas em território próprio, aliado ou em guerra.`
      };
    }

    const allowedMask = buildAllowedMask(unit.ownerId, state);
    if (!allowedMask[destProvIdx]) {
      return {
        ok: false,
        reason: 'Rota terrestre impossível: território de destino fechado.'
      };
    }

    const buildLandSearchMask = (useEvac) => {
      if (!useEvac) return allowedMask;
      const m = new Uint8Array(provs.length);
      for (let i = 0; i < provs.length; i++) m[i] = allowedMask[i] ? 1 : 0;
      if (origProv) m[origProv.idx] = 1;
      if (Number.isFinite(unit.lon) && Number.isFinite(unit.lat)) {
        const pHere = getProvinceAtLonLat(unit.lon, unit.lat);
        if (pHere !== null && pHere >= 0) m[pHere] = 1;
      }
      if (options?.allowForeignTransit) {
        for (let i = 0; i < provs.length; i++) m[i] = 1;
      }
      return m;
    };

    const provSpeedMult = new Float32Array(provs.length);
    for (let i = 0; i < provs.length; i++) {
      const p = provs[i];
      if (!p) continue;
      const tMult = TERRAIN_LAND_SPEED_MULT[p.terrain] ?? 0.9;
      const iMult = 0.85 + (p.infraLevel || 1) * 0.06;
      provSpeedMult[i] = tMult * iMult;
    }
    const edgeMult = (a, b) => ((provSpeedMult[a] || 0.9) + (provSpeedMult[b] || 0.9)) * 0.5;
    const baseSpeed = getEffectiveUnitSpeed(unit.type, year, origProv?.infraLevel || 2);
    const transportSpeed = getTransportSpeedKmDay(year);

    const runNodeAStar = (startNode, goalNode, mask) => {
      if (startNode === goalNode) return { path: [startNode], cost: 0 };
      const goalAnchor = getLandAnchorForProvince(goalNode);
      const open = [];
      let openSeq = 0;
      const before = (a, b) => a.f < b.f || (a.f === b.f && a.seq < b.seq);
      const pushOpen = (entry) => {
        let i = open.length;
        open.push(entry);
        while (i > 0) {
          const parent = (i - 1) >> 1;
          if (!before(entry, open[parent])) break;
          open[i] = open[parent];
          i = parent;
        }
        open[i] = entry;
      };
      const popOpen = () => {
        const first = open[0];
        const last = open.pop();
        if (open.length > 0) {
          let i = 0;
          while (true) {
            const left = (i << 1) + 1;
            if (left >= open.length) break;
            const right = left + 1;
            const child = right < open.length && before(open[right], open[left]) ? right : left;
            if (!before(open[child], last)) break;
            open[i] = open[child];
            i = child;
          }
          open[i] = last;
        }
        return first;
      };
      const gScore = new Map([[startNode, 0]]);
      const came = new Map();
      const closed = new Set();
      pushOpen({ key: startNode, g: 0, f: 0, seq: openSeq++ });
      while (open.length > 0) {
        const cur = popOpen();
        if (cur.key === goalNode) {
          const path = [cur.key];
          let c = cur.key;
          while (came.has(c)) {
            c = came.get(c);
            path.unshift(c);
          }
          return { path, cost: cur.g };
        }
        if (closed.has(cur.key)) continue;
        closed.add(cur.key);
        const adj = topo.provAdjEdges[cur.key];
        for (let i = 0; i < adj.length; i++) {
          const nb = adj[i];
          if (closed.has(nb.to) || !mask[nb.to]) continue;
          const stepCost = nb.edge.distKm / Math.max(0.35, edgeMult(cur.key, nb.to));
          const ng = cur.g + stepCost;
          if (ng < (gScore.get(nb.to) ?? Infinity)) {
            came.set(nb.to, cur.key);
            gScore.set(nb.to, ng);
            const nc = topo.provLandAnchorCoord[nb.to] || goalAnchor;
            const h = haversineKm(nc[0], nc[1], goalAnchor[0], goalAnchor[1]) * 0.72;
            pushOpen({ key: nb.to, g: ng, f: ng + h, seq: openSeq++ });
          }
        }
      }
      return null;
    };

    const appendEdgeSliceInto = (arr, totals, edge, fromDistKm, toDistKm, hopFrom, hopTo, exactStartCoord = null) => {
      const pts = sliceFixedEdgePoints(edge, fromDistKm, toDistKm);
      if (exactStartCoord && pts.length > 0) {
        pts[0] = { lon: exactStartCoord[0], lat: exactStartCoord[1], edgeDist: fromDistKm };
      }
      const mult = edgeMult(edge.a, edge.b);
      const segSpeed = Math.max(12, baseSpeed * mult);
      for (let k = 0; k < pts.length - 1; k++) {
        const p0 = pts[k];
        const p1 = pts[k + 1];
        const rawDist = k === 0 && exactStartCoord
          ? haversineKm(p0.lon, p0.lat, p1.lon, p1.lat)
          : Math.abs(p1.edgeDist - p0.edgeDist);
        const isLast = k === pts.length - 2;
        if (rawDist < 0.25 && !isLast) continue;
        const distKm = Math.max(0.5, rawDist);
        const days = distKm / segSpeed;
        arr.push({
          fromLon: p0.lon,
          fromLat: p0.lat,
          toLon: p1.lon,
          toLat: p1.lat,
          fromProvIdx: hopFrom,
          toProvIdx: isLast ? hopTo : null,
          edgeA: edge.a,
          edgeB: edge.b,
          fromEdgeDist: p0.edgeDist,
          toEdgeDist: p1.edgeDist,
          isNodeArrival: isLast,
          isFixedEdge: true,
          isSeaTransport: false,
          distKm: Math.round(distKm * 10) / 10,
          speedKmDay: Math.round(segSpeed),
          days,
          isCanal: false
        });
        totals.km += distKm;
        totals.days += days;
      }
    };

    const appendLandPathInto = (arr, totals, path, exactStartCoord = null) => {
      for (let i = 0; i < path.length - 1; i++) {
        const uNode = path[i];
        const vNode = path[i + 1];
        const hopEdge = getFixedLandEdge(uNode, vNode);
        if (!hopEdge) continue;
        const eStart = i === 0 ? exactStartCoord : null;
        if (uNode === hopEdge.a) {
          appendEdgeSliceInto(arr, totals, hopEdge, 0, hopEdge.distKm, uNode, vNode, eStart);
        } else {
          appendEdgeSliceInto(arr, totals, hopEdge, hopEdge.distKm, 0, uNode, vNode, eStart);
        }
      }
    };

    const bfsReachablePorts = (seedNodes, mask) => {
      const dist = new Map();
      const q = [];
      for (const s of seedNodes) {
        if (s < 0 || !mask[s] || dist.has(s)) continue;
        dist.set(s, 0);
        q.push(s);
      }
      const ports = [];
      while (q.length > 0) {
        let bestI = 0;
        for (let i = 1; i < q.length; i++) {
          if ((dist.get(q[i]) ?? Infinity) < (dist.get(q[bestI]) ?? Infinity)) bestI = i;
        }
        const cur = q.splice(bestI, 1)[0];
        const curD = dist.get(cur) || 0;
        if (topo.provPortInfo[cur]) {
          ports.push({ provIdx: cur, portInfo: topo.provPortInfo[cur], landDistKm: curD });
        }
        const adj = topo.provAdjEdges[cur];
        for (let i = 0; i < adj.length; i++) {
          const nb = adj[i];
          if (!mask[nb.to]) continue;
          const nd = curD + nb.edge.distKm;
          if (nd < (dist.get(nb.to) ?? Infinity)) {
            dist.set(nb.to, nd);
            q.push(nb.to);
          }
        }
      }
      return ports;
    };

    const tryBuildAmphibiousFromLand = (startNode, mask, exactStartCoord = null, edgePrefix = null) => {
      const origPorts = bfsReachablePorts([startNode], mask);
      if (origPorts.length === 0) return null;
      const destPorts = bfsReachablePorts([destProvIdx], allowedMask);
      if (destPorts.length === 0) return null;

      const pairs = [];
      for (const op of origPorts) {
        for (const dp of destPorts) {
          if (op.provIdx === dp.provIdx) continue;
          if (!areSeaCompsConnected(topo, op.portInfo.waterComp, dp.portInfo.waterComp, year)) continue;
          const seaEst = haversineKm(op.portInfo.portCoord[0], op.portInfo.portCoord[1], dp.portInfo.portCoord[0], dp.portInfo.portCoord[1]) * 1.25;
          const estDays = op.landDistKm / Math.max(12, baseSpeed) + seaEst / transportSpeed + dp.landDistKm / Math.max(12, baseSpeed);
          pairs.push({ op, dp, estDays });
        }
      }
      if (pairs.length === 0) return null;
      pairs.sort((a, b) => a.estDays - b.estDays);

      for (const cand of pairs.slice(0, 4)) {
        const { op, dp } = cand;
        const seaRes = buildSeaRouteFromCells(topo, op.portInfo.cellIdx, dp.portInfo.cellIdx, transportSpeed, year, {
          exactStartCoord: op.portInfo.portCoord,
          exactGoalCoord: dp.portInfo.portCoord,
          startProvIdx: op.provIdx,
          goalProvIdx: dp.provIdx
        });
        if (!seaRes.ok || seaRes.segments.length === 0) continue;

        const segments = [];
        const totals = { km: 0, days: 0 };
        const nodePath = [];

        if (edgePrefix && edgePrefix.segments.length > 0) {
          for (const s of edgePrefix.segments) {
            segments.push(s);
            totals.km += s.distKm;
            totals.days += s.days;
          }
        }

        if (startNode !== op.provIdx) {
          const leg1 = runNodeAStar(startNode, op.provIdx, mask);
          if (!leg1 || leg1.path.length < 2) continue;
          appendLandPathInto(segments, totals, leg1.path, exactStartCoord);
          nodePath.push(...leg1.path);
        } else {
          nodePath.push(startNode);
        }

        const opLand = getLandAnchorForProvince(op.provIdx);
        const opStart = startNode === op.provIdx && exactStartCoord ? exactStartCoord : opLand;
        const embarkDist = Math.max(1, haversineKm(opStart[0], opStart[1], op.portInfo.portCoord[0], op.portInfo.portCoord[1]));
        const embarkDays = embarkDist / transportSpeed;
        segments.push({
          fromLon: opStart[0],
          fromLat: opStart[1],
          toLon: op.portInfo.portCoord[0],
          toLat: op.portInfo.portCoord[1],
          fromProvIdx: op.provIdx,
          toProvIdx: op.provIdx,
          isNodeArrival: false,
          isFixedEdge: false,
          isSeaTransport: true,
          embarkProvIdx: op.provIdx,
          disembarkProvIdx: dp.provIdx,
          distKm: Math.round(embarkDist * 10) / 10,
          speedKmDay: Math.round(transportSpeed),
          days: embarkDays,
          isCanal: false
        });
        totals.km += embarkDist;
        totals.days += embarkDays;

        for (const s of seaRes.segments) {
          segments.push({
            ...s,
            isFixedEdge: false,
            isNodeArrival: false,
            isSeaTransport: true,
            embarkProvIdx: op.provIdx,
            disembarkProvIdx: dp.provIdx
          });
          totals.km += s.distKm;
          totals.days += s.days;
        }

        const dpLand = getLandAnchorForProvince(dp.provIdx);
        const disembarkDist = Math.max(1, haversineKm(dp.portInfo.portCoord[0], dp.portInfo.portCoord[1], dpLand[0], dpLand[1]));
        const disembarkDays = disembarkDist / Math.max(12, baseSpeed);
        segments.push({
          fromLon: dp.portInfo.portCoord[0],
          fromLat: dp.portInfo.portCoord[1],
          toLon: dpLand[0],
          toLat: dpLand[1],
          fromProvIdx: dp.provIdx,
          toProvIdx: dp.provIdx,
          isNodeArrival: dp.provIdx === destProvIdx,
          isFixedEdge: false,
          isSeaTransport: false,
          isDisembark: true,
          distKm: Math.round(disembarkDist * 10) / 10,
          speedKmDay: Math.round(baseSpeed),
          days: disembarkDays,
          isCanal: false
        });
        totals.km += disembarkDist;
        totals.days += disembarkDays;

        if (dp.provIdx !== destProvIdx) {
          const leg3 = runNodeAStar(dp.provIdx, destProvIdx, allowedMask);
          if (!leg3 || leg3.path.length < 2) continue;
          appendLandPathInto(segments, totals, leg3.path, dpLand);
          nodePath.push(...leg3.path);
        } else {
          nodePath.push(dp.provIdx);
        }

        return {
          ok: true,
          isAmphibious: true,
          originPortIdx: op.provIdx,
          destPortIdx: dp.provIdx,
          destProvIdx,
          destLabel: destProv.name || destProv.id,
          nodePath,
          hops: Math.max(1, nodePath.length - 1),
          segments,
          totalKm: Math.round(totals.km),
          totalDays: Math.max(1, Math.ceil(totals.days))
        };
      }
      return null;
    };

    if (unit.embarked && unit.atSea && Number.isFinite(unit.lon) && Number.isFinite(unit.lat)) {
      const isWalkableWater = (c) => topo.grid[c] === -1 && topo.navigableComp[topo.waterComp[c]] === 1;
      const [ux, uy] = lonLatToCellXY(unit.lon, unit.lat);
      const startCell = isWalkableWater(uy * GW + ux) ? uy * GW + ux : findNearestCellMatching(ux, uy, 6, isWalkableWater);
      if (startCell !== -1) {
        const destPorts = bfsReachablePorts([destProvIdx], allowedMask);
        const startComp = topo.waterComp[startCell];
        const validPorts = destPorts
          .filter((dp) => areSeaCompsConnected(topo, startComp, dp.portInfo.waterComp, year))
          .sort((a, b) => {
            const da = haversineKm(unit.lon, unit.lat, a.portInfo.portCoord[0], a.portInfo.portCoord[1]) * 1.25 / transportSpeed + a.landDistKm / Math.max(12, baseSpeed);
            const db = haversineKm(unit.lon, unit.lat, b.portInfo.portCoord[0], b.portInfo.portCoord[1]) * 1.25 / transportSpeed + b.landDistKm / Math.max(12, baseSpeed);
            return da - db;
          });
        for (const dp of validPorts.slice(0, 4)) {
          const seaRes = buildSeaRouteFromCells(topo, startCell, dp.portInfo.cellIdx, transportSpeed, year, {
            exactStartCoord: [unit.lon, unit.lat],
            exactGoalCoord: dp.portInfo.portCoord,
            goalProvIdx: dp.provIdx
          });
          if (!seaRes.ok || seaRes.segments.length === 0) continue;
          const segments = [];
          const totals = { km: 0, days: 0 };
          for (const s of seaRes.segments) {
            segments.push({ ...s, isFixedEdge: false, isNodeArrival: false, isSeaTransport: true, disembarkProvIdx: dp.provIdx });
            totals.km += s.distKm;
            totals.days += s.days;
          }
          const dpLand = getLandAnchorForProvince(dp.provIdx);
          const disembarkDist = Math.max(1, haversineKm(dp.portInfo.portCoord[0], dp.portInfo.portCoord[1], dpLand[0], dpLand[1]));
          segments.push({
            fromLon: dp.portInfo.portCoord[0],
            fromLat: dp.portInfo.portCoord[1],
            toLon: dpLand[0],
            toLat: dpLand[1],
            fromProvIdx: dp.provIdx,
            toProvIdx: dp.provIdx,
            isNodeArrival: dp.provIdx === destProvIdx,
            isFixedEdge: false,
            isSeaTransport: false,
            isDisembark: true,
            distKm: Math.round(disembarkDist * 10) / 10,
            speedKmDay: Math.round(baseSpeed),
            days: disembarkDist / Math.max(12, baseSpeed),
            isCanal: false
          });
          totals.km += disembarkDist;
          totals.days += disembarkDist / Math.max(12, baseSpeed);
          const nodePath = [dp.provIdx];
          if (dp.provIdx !== destProvIdx) {
            const leg3 = runNodeAStar(dp.provIdx, destProvIdx, allowedMask);
            if (!leg3 || leg3.path.length < 2) continue;
            appendLandPathInto(segments, totals, leg3.path, dpLand);
            nodePath.push(...leg3.path.slice(1));
          }
          return {
            ok: true,
            isAmphibious: true,
            destPortIdx: dp.provIdx,
            destProvIdx,
            destLabel: destProv.name || destProv.id,
            nodePath,
            hops: Math.max(1, nodePath.length - 1),
            segments,
            totalKm: Math.round(totals.km),
            totalDays: Math.max(1, Math.ceil(totals.days))
          };
        }
      }
      return { ok: false, reason: 'Navio de transporte sem porto conectado ao destino.' };
    }

    const landSearchMask = buildLandSearchMask(allowEvacuation);
    const destAnchor = getLandAnchorForProvince(destProvIdx);
    const segments = [];
    const totals = { km: 0, days: 0 };
    let nodePath = [];

    if (onEdgeInfo) {
      const { edge, a, b, distFromA } = onEdgeInfo;
      const eMult = Math.max(0.35, edgeMult(a, b));
      let bestChoice = null;
      if (landSearchMask[a]) {
        const resA = runNodeAStar(a, destProvIdx, landSearchMask);
        if (resA) {
          const totalC = distFromA / eMult + resA.cost;
          bestChoice = { exitNode: a, exitDist: 0, otherNode: b, path: resA.path, cost: totalC };
        }
      }
      if (landSearchMask[b]) {
        const resB = runNodeAStar(b, destProvIdx, landSearchMask);
        if (resB) {
          const totalC = (edge.distKm - distFromA) / eMult + resB.cost;
          if (!bestChoice || totalC < bestChoice.cost) {
            bestChoice = { exitNode: b, exitDist: edge.distKm, otherNode: a, path: resB.path, cost: totalC };
          }
        }
      }
      if (!bestChoice) {
        const startPt = Number.isFinite(unit.lon) && Number.isFinite(unit.lat)
          ? [unit.lon, unit.lat]
          : sampleFixedEdgeAtDist(edge, distFromA);
        const candidates = [];
        if (landSearchMask[a]) candidates.push({ exitNode: a, exitDist: 0, dist: distFromA });
        if (landSearchMask[b]) candidates.push({ exitNode: b, exitDist: edge.distKm, dist: edge.distKm - distFromA });
        candidates.sort((x, y) => x.dist - y.dist);
        for (const c of candidates) {
          const prefSegs = [];
          const prefTotals = { km: 0, days: 0 };
          appendEdgeSliceInto(prefSegs, prefTotals, edge, distFromA, c.exitDist, c.exitNode === a ? b : a, c.exitNode, startPt);
          const amph = tryBuildAmphibiousFromLand(c.exitNode, landSearchMask, null, { segments: prefSegs, totals: prefTotals });
          if (amph) return amph;
        }
        return {
          ok: false,
          reason: 'Rota terrestre ou anfíbia impossível entre origem e destino.'
        };
      }
      const startPt = Number.isFinite(unit.lon) && Number.isFinite(unit.lat)
        ? [unit.lon, unit.lat]
        : sampleFixedEdgeAtDist(edge, distFromA);
      appendEdgeSliceInto(segments, totals, edge, distFromA, bestChoice.exitDist, bestChoice.otherNode, bestChoice.exitNode, startPt);
      appendLandPathInto(segments, totals, bestChoice.path, null);
      nodePath = [bestChoice.otherNode, ...bestChoice.path];
    } else {
      let startNode = origProv && landSearchMask[origProv.idx] ? origProv.idx : -1;
      if (startNode === -1 && Number.isFinite(unit.lon) && Number.isFinite(unit.lat)) {
        const pHere = getProvinceAtLonLat(unit.lon, unit.lat);
        if (pHere !== null && landSearchMask[pHere]) startNode = pHere;
      }
      if (startNode === -1) {
        return { ok: false, reason: 'Posição terrestre atual isolada ou sem acesso terrestre.' };
      }

      if (startNode === destProvIdx) {
        const sLon = Number.isFinite(unit.lon) ? unit.lon : destAnchor[0];
        const sLat = Number.isFinite(unit.lat) ? unit.lat : destAnchor[1];
        const dKm = haversineKm(sLon, sLat, destAnchor[0], destAnchor[1]);
        if (dKm <= (unit.moving ? 0.1 : 1)) {
          return { ok: false, reason: 'A unidade já está no centro da província de destino.' };
        }
        const segSpeed = Math.max(12, baseSpeed * (provSpeedMult[destProvIdx] || 0.9));
        segments.push({
          fromLon: sLon,
          fromLat: sLat,
          toLon: destAnchor[0],
          toLat: destAnchor[1],
          fromProvIdx: startNode,
          toProvIdx: destProvIdx,
          isNodeArrival: true,
          isFixedEdge: true,
          isSeaTransport: false,
          distKm: Math.max(0.5, Math.round(dKm * 10) / 10),
          speedKmDay: Math.round(segSpeed),
          days: dKm / segSpeed,
          isCanal: false
        });
        totals.km = dKm;
        totals.days = dKm / segSpeed;
        nodePath = [startNode];
      } else {
        const exactStart =
          Number.isFinite(unit.lon) && Number.isFinite(unit.lat) && (unit.moving || !isAtProvinceCenter(unit, startNode, 1.5))
            ? [unit.lon, unit.lat]
            : null;
        const res = runNodeAStar(startNode, destProvIdx, landSearchMask);
        if (res && res.path.length >= 2) {
          appendLandPathInto(segments, totals, res.path, exactStart);
          nodePath = res.path;
        } else {
          const amph = tryBuildAmphibiousFromLand(startNode, landSearchMask, exactStart, null);
          if (amph) return amph;
          return {
            ok: false,
            reason: 'Rota terrestre ou anfíbia impossível: sem estrada contínua nem conexão portuária navegável.'
          };
        }
      }
    }

    if (segments.length === 0) {
      return { ok: false, reason: 'A unidade já está no centro da província de destino.' };
    }

    return {
      ok: true,
      isAmphibious: false,
      destProvIdx,
      destLabel: destProv.name || destProv.id,
      nodePath,
      hops: Math.max(1, nodePath.length - 1),
      segments,
      totalKm: Math.round(totals.km),
      totalDays: Math.max(1, Math.ceil(totals.days))
    };
  }

  // === 2. NAVAL DOMAIN (strictly navigable water pixels + narrow strait/canal portals, ZERO land crossings) ===
  if (unit.domain === 'naval') {
    const isWalkableWater = (c) => topo.grid[c] === -1 && topo.navigableComp[topo.waterComp[c]] === 1;

    let startCell = -1;
    let keepExactStart = false;
    if (Number.isFinite(unit.lon) && Number.isFinite(unit.lat)) {
      const [ux, uy] = lonLatToCellXY(unit.lon, unit.lat);
      const exactC = uy * GW + ux;
      if (isWalkableWater(exactC)) {
        startCell = exactC;
        keepExactStart = true;
      } else {
        startCell = findNearestCellMatching(ux, uy, 6, isWalkableWater);
        if (startCell !== -1) {
          const sc = cellIdxToLonLat(startCell);
          if (haversineKm(unit.lon, unit.lat, sc[0], sc[1]) <= 120) {
            keepExactStart = true;
          }
        }
      }
    }
    if (startCell === -1 && origProv && topo.provPortInfo[origProv.idx]) {
      startCell = topo.provPortInfo[origProv.idx].cellIdx;
    }
    if (startCell === -1) {
      return { ok: false, reason: 'Unidade naval presa sem saída para o mar.' };
    }

    let goalCell = -1;
    let keepExactGoal = false;
    let destLabel = '';
    let resolvedDestProvIdx = null;

    if (destProvIdx !== null && destProvIdx !== undefined) {
      const destProv = provs[destProvIdx];
      if (!destProv) {
        return { ok: false, reason: 'Província de destino inválida.' };
      }
      if (!topo.provPortInfo[destProvIdx]) {
        return {
          ok: false,
          reason: `Navios só navegam no mar: ${destProv.name || destProv.id} não possui litoral navegável.`
        };
      }
      if (!canEnterNavalPort(unit.ownerId, destProv.ownerId, state)) {
        const targetName = state.countries?.[destProv.ownerId]?.baseName || destProv.ownerId;
        return {
          ok: false,
          reason: `Porto fechado (${targetName}): atraque apenas em territórios próprios, aliados ou em guerra.`
        };
      }
      goalCell = topo.provPortInfo[destProvIdx].cellIdx;
      resolvedDestProvIdx = destProvIdx;
      destLabel = destProv.name || destProv.id;
    } else if (Array.isArray(destCoord) && Number.isFinite(destCoord[0]) && Number.isFinite(destCoord[1])) {
      const [gx, gy] = lonLatToCellXY(destCoord[0], destCoord[1]);
      const exactG = gy * GW + gx;
      if (isWalkableWater(exactG)) {
        goalCell = exactG;
        keepExactGoal = true;
      } else {
        const snapped = findNearestCellMatching(gx, gy, 2, isWalkableWater);
        if (snapped === -1) {
          return { ok: false, reason: 'Navios só podem navegar em águas marítimas abertas.' };
        }
        goalCell = snapped;
      }
      const gCoord = keepExactGoal ? destCoord : cellIdxToLonLat(goalCell);
      destLabel = formatSeaLabel(gCoord[0], gCoord[1]);
    } else {
      return { ok: false, reason: 'Selecione o mar ou uma província costeira com porto.' };
    }

    if (startCell === goalCell) {
      return { ok: false, reason: 'A frota já está posicionada neste ponto marítimo.' };
    }

    const speed = getEffectiveUnitSpeed(unit.type, year, 3);
    const route = buildSeaRouteFromCells(topo, startCell, goalCell, speed, year, {
      exactStartCoord: keepExactStart ? [unit.lon, unit.lat] : null,
      exactGoalCoord: keepExactGoal ? destCoord : null,
      startProvIdx: unit.provIdx ?? null,
      goalProvIdx: resolvedDestProvIdx
    });
    if (!route.ok) return route;

    return {
      ok: true,
      destProvIdx: resolvedDestProvIdx,
      destLabel,
      ...route
    };
  }

  // === 3. AIR DOMAIN (flies linearly over land and sea respecting operational range per leg) ===
  if (unit.domain === 'air') {
    if (destProvIdx === null || destProvIdx === undefined) {
      return { ok: false, reason: 'Unidades aéreas precisam pousar em uma província (própria, aliada ou em guerra).' };
    }
    const destProv = provs[destProvIdx];
    if (!origProv || !destProv) {
      return { ok: false, reason: 'Província de origem ou destino inválida.' };
    }
    const destAnchor = getLandAnchorForProvince(destProvIdx);
    const startLon = Number.isFinite(unit.lon) ? unit.lon : origProv.center[0];
    const startLat = Number.isFinite(unit.lat) ? unit.lat : origProv.center[1];
    const directDist = haversineKm(startLon, startLat, destAnchor[0], destAnchor[1]);

    if (unit.provIdx === destProvIdx && ((!unit.moving && isAtProvinceCenter(unit, destProvIdx, 8)) || directDist < 1)) {
      return { ok: false, reason: 'A unidade aérea já está nesta província.' };
    }
    if (!canStationAirProvince(unit.ownerId, destProv.ownerId, state)) {
      const targetName = state.countries?.[destProv.ownerId]?.baseName || destProv.ownerId;
      return {
        ok: false,
        reason: `Espaço aéreo fechado (${targetName}): opere apenas em territórios próprios, aliados ou em guerra.`
      };
    }

    const maxHopKm = getEffectiveAirRange(unit.type, year);

    let airPath = null;
    if (directDist <= maxHopKm) {
      airPath = [unit.provIdx, destProvIdx];
    } else {
      const airBases = provs
        .filter((p) => p.idx === unit.provIdx || p.idx === destProvIdx || canStationAirProvince(unit.ownerId, p.ownerId, state))
        .map((p) => p.idx);

      airPath = dijkstraGeneric(
        unit.provIdx,
        (k) => k === destProvIdx,
        (k) => {
          const isMidOrigin = k === unit.provIdx && unit.moving;
          const pA = provs[k];
          const fromLon = isMidOrigin ? startLon : pA.center[0];
          const fromLat = isMidOrigin ? startLat : pA.center[1];
          const res = [];
          for (const bIdx of airBases) {
            if (bIdx === k) continue;
            const pB = provs[bIdx];
            const d = haversineKm(fromLon, fromLat, pB.center[0], pB.center[1]);
            if (d <= maxHopKm) res.push({ key: bIdx, cost: d });
          }
          return res;
        },
        (k) => {
          const isMidOrigin = k === unit.provIdx && unit.moving;
          const p = provs[k];
          const fromLon = isMidOrigin ? startLon : p.center[0];
          const fromLat = isMidOrigin ? startLat : p.center[1];
          return haversineKm(fromLon, fromLat, destAnchor[0], destAnchor[1]);
        }
      );
    }

    if (!airPath) {
      return {
        ok: false,
        reason: `Fora do alcance operacional (${Math.round(directDist)} km > autonomia de ${maxHopKm} km sem base intermediária).`
      };
    }

    const rawWaypoints = airPath.map((pIdx, i) => {
      if (i === 0) return { lon: startLon, lat: startLat, provIdx: pIdx };
      const anchor = getLandAnchorForProvince(pIdx);
      return { lon: anchor[0], lat: anchor[1], provIdx: pIdx };
    });

    // Subdivide long air legs so flight progresses linearly and smoothly without coarse jumps
    const waypoints = [rawWaypoints[0]];
    const maxStepKm = 110;
    for (let i = 0; i < rawWaypoints.length - 1; i++) {
      const a = rawWaypoints[i];
      const b = rawWaypoints[i + 1];
      const legKm = haversineKm(a.lon, a.lat, b.lon, b.lat);
      const steps = Math.max(1, Math.ceil(legKm / maxStepKm));
      for (let s = 1; s < steps; s++) {
        const [mLon, mLat] = interpolateRouteMercator(a.lon, a.lat, b.lon, b.lat, s / steps);
        waypoints.push({ lon: mLon, lat: mLat, provIdx: null });
      }
      waypoints.push(b);
    }

    const speed = getEffectiveUnitSpeed(unit.type, year, 3);
    const route = buildRouteSegments(waypoints, speed);
    return {
      ok: true,
      destProvIdx,
      destLabel: destProv.name || destProv.id,
      ...route
    };
  }

  return { ok: false, reason: 'Domínio militar desconhecido.' };
}

// Computes a coherent physical withdrawal route (strictly over land OR via amphibious transport ships)
// back to the unit's nearest accessible home province — used after peace treaties / border closures!
export function findAmphibiousReturnPlan(unit, state) {
  if (!unit || !state) return null;
  const provs = state.provinces || [];
  const ownProvs = provs.filter((p) => p && p.ownerId === unit.ownerId);
  if (ownProvs.length === 0) return null;

  const uLon = Number.isFinite(unit.lon) ? unit.lon : provs[unit.provIdx]?.center?.[0] || 0;
  const uLat = Number.isFinite(unit.lat) ? unit.lat : provs[unit.provIdx]?.center?.[1] || 0;

  const candidates = ownProvs
    .map((p) => ({
      prov: p,
      dist: Array.isArray(p.center) ? haversineKm(uLon, uLat, p.center[0], p.center[1]) : 99999,
      isReturnHome: p.idx === unit.returnProvIdx
    }))
    .sort((a, b) => a.dist - b.dist);

  const shortlist = candidates.slice(0, 10);
  if (unit.returnProvIdx !== undefined) {
    const retEntry = candidates.find((c) => c.isReturnHome);
    if (retEntry && !shortlist.includes(retEntry)) shortlist.unshift(retEntry);
  }

  let bestPlan = null;
  for (const allowForeignTransit of [false, true]) {
    for (const cand of shortlist) {
      const plan = findUnitPath(unit, cand.prov.idx, state, null, {
        allowEvacuation: true,
        allowForeignTransit
      });
      if (plan.ok && Array.isArray(plan.segments) && plan.segments.length > 0) {
        if (!bestPlan || plan.totalDays < bestPlan.totalDays || (plan.totalDays === bestPlan.totalDays && !plan.isAmphibious && bestPlan.isAmphibious)) {
          bestPlan = plan;
        }
        if (!plan.isAmphibious && plan.totalDays <= 14) return plan;
      }
    }
    if (bestPlan) return bestPlan;
  }
  return bestPlan;
}

// Fast reachability map for highlighting valid provinces on the map when a unit is selected
// Status codes: 0 = unreachable/blocked, 1 = own, 2 = ally, 3 = war, 4 = access
export function getReachableProvincesForUnit(unit, state) {
  const topo = getRoutingTopology();
  const provs = state?.provinces || [];
  const status = new Uint8Array(provs.length);
  if (!unit || !state) return { status, seaComps: null };

  const codeFor = (ownerId) => {
    const s = getProvinceAccessStatus(unit.ownerId, ownerId, state);
    if (s === 'own') return 1;
    if (s === 'ally') return 2;
    if (s === 'war') return 3;
    if (s === 'access') return 4;
    return 0;
  };

  if (unit.domain === 'land') {
    const year = state.year || 1900;
    const allowedMask = buildAllowedMask(unit.ownerId, state);
    const visited = new Uint8Array(provs.length);
    const q = [];
    const seedSeaComps = [];

    if (unit.embarked && unit.atSea && Number.isFinite(unit.lon) && Number.isFinite(unit.lat)) {
      const isWalkableWater = (c) => topo.grid[c] === -1 && topo.navigableComp[topo.waterComp[c]] === 1;
      const [ux, uy] = lonLatToCellXY(unit.lon, unit.lat);
      const startCell = findNearestCellMatching(ux, uy, 6, isWalkableWater);
      if (startCell !== -1) seedSeaComps.push(topo.waterComp[startCell]);
    } else {
      const onEdgeInfo = resolveUnitFixedEdge(unit);
      const seeds = [];
      if (onEdgeInfo) {
        if (allowedMask[onEdgeInfo.a]) seeds.push(onEdgeInfo.a);
        if (allowedMask[onEdgeInfo.b]) seeds.push(onEdgeInfo.b);
      }
      if (seeds.length === 0 && unit.provIdx !== null && unit.provIdx !== undefined && allowedMask[unit.provIdx]) {
        seeds.push(unit.provIdx);
      }
      if (seeds.length === 0 && Number.isFinite(unit.lon) && Number.isFinite(unit.lat)) {
        const pHere = getProvinceAtLonLat(unit.lon, unit.lat);
        if (pHere !== null && allowedMask[pHere]) seeds.push(pHere);
      }
      for (const s of seeds) {
        if (visited[s]) continue;
        visited[s] = 1;
        status[s] = codeFor(provs[s]?.ownerId);
        q.push(s);
      }
    }

    const expandLandBFS = () => {
      let head = 0;
      while (head < q.length) {
        const cur = q[head++];
        const pi = topo.provPortInfo[cur];
        if (pi) seedSeaComps.push(pi.waterComp);
        const adj = topo.provAdjEdges[cur];
        for (let i = 0; i < adj.length; i++) {
          const nb = adj[i].to;
          if (visited[nb] || !allowedMask[nb]) continue;
          visited[nb] = 1;
          status[nb] = codeFor(provs[nb]?.ownerId);
          q.push(nb);
        }
      }
    };

    expandLandBFS();

    let seaComps = null;
    if (seedSeaComps.length > 0) {
      seaComps = collectConnectedSeaComps(topo, seedSeaComps, year);
      let addedOverseas = false;
      for (let i = 0; i < provs.length; i++) {
        if (visited[i] || !allowedMask[i]) continue;
        const pi = topo.provPortInfo[i];
        if (!pi || !seaComps.has(pi.waterComp)) continue;
        visited[i] = 1;
        status[i] = codeFor(provs[i]?.ownerId);
        q.push(i);
        addedOverseas = true;
      }
      if (addedOverseas) expandLandBFS();
    }

    return { status, seaComps };
  }

  if (unit.domain === 'naval') {
    const year = state.year || 1900;
    const isWalkableWater = (c) => topo.grid[c] === -1 && topo.navigableComp[topo.waterComp[c]] === 1;
    let startCell = -1;
    if (Number.isFinite(unit.lon) && Number.isFinite(unit.lat)) {
      const [ux, uy] = lonLatToCellXY(unit.lon, unit.lat);
      startCell = findNearestCellMatching(ux, uy, 6, isWalkableWater);
    }
    if (startCell === -1 && unit.provIdx !== null && topo.provPortInfo[unit.provIdx]) {
      startCell = topo.provPortInfo[unit.provIdx].cellIdx;
    }
    if (startCell === -1) return { status, seaComps: new Set() };

    const startComp = topo.waterComp[startCell];
    const seaComps = new Set([startComp]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of topo.portals) {
        if (year < p.minYear) continue;
        if (seaComps.has(p.compA) && !seaComps.has(p.compB)) { seaComps.add(p.compB); changed = true; }
        if (seaComps.has(p.compB) && !seaComps.has(p.compA)) { seaComps.add(p.compA); changed = true; }
      }
    }

    for (let i = 0; i < provs.length; i++) {
      const pi = topo.provPortInfo[i];
      if (!pi || !seaComps.has(pi.waterComp)) continue;
      status[i] = codeFor(provs[i]?.ownerId);
    }
    return { status, seaComps };
  }

  if (unit.domain === 'air') {
    const year = state.year || 1900;
    const maxHopKm = getEffectiveAirRange(unit.type, year);
    const startIdx = unit.provIdx;
    if (startIdx === null || startIdx === undefined || !provs[startIdx]) return { status, seaComps: null };
    const visited = new Uint8Array(provs.length);
    const q = [startIdx];
    visited[startIdx] = 1;
    status[startIdx] = codeFor(provs[startIdx].ownerId);
    while (q.length > 0) {
      const cur = q.shift();
      const pA = provs[cur];
      for (let i = 0; i < provs.length; i++) {
        if (visited[i]) continue;
        const code = codeFor(provs[i]?.ownerId);
        if (code === 0) continue;
        if (haversineKm(pA.center[0], pA.center[1], provs[i].center[0], provs[i].center[1]) <= maxHopKm) {
          visited[i] = 1;
          status[i] = code;
          q.push(i);
        }
      }
    }
    return { status, seaComps: null };
  }

  return { status, seaComps: null };
}

export function getWaterCompAtLonLat(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return -1;
  const topo = getRoutingTopology();
  const c = lonLatToCellIdx(lon, lat);
  if (topo.grid[c] !== -1) return -1;
  const wc = topo.waterComp[c];
  return topo.navigableComp[wc] ? wc : -1;
}

// Repairs legacy saves where naval units sat on land or routes crossed illegal terrain
export function sanitizeUnitsOnLoad(state) {
  if (!state || !Array.isArray(state.units) || !Array.isArray(state.provinces)) return false;
  const topo = getRoutingTopology();
  let changed = false;

  const isRouteValid = (u) => {
    if (!u.moving || !Array.isArray(u.route) || u.route.length === 0) return true;
    const isNav = u.domain === 'naval';
    const isLand = u.domain === 'land';
    const isAir = u.domain === 'air';
    if (isAir) {
      const dp = state.provinces[u.destProvIdx];
      return Boolean(dp && canStationAirProvince(u.ownerId, dp.ownerId, state));
    }
    if (!isNav && !isLand) return true;
    if (isNav && u.destProvIdx !== null && u.destProvIdx !== undefined) {
      const dp = state.provinces[u.destProvIdx];
      if (!dp || !topo.provPortInfo[dp.idx] || !canEnterNavalPort(u.ownerId, dp.ownerId, state)) return false;
    }
    const allowedMask = isLand ? buildAllowedMask(u.ownerId, state) : null;
    for (let s = u.segIdx || 0; s < u.route.length; s++) {
      const seg = u.route[s];
      if (!seg || seg.isCanal) continue;
      if (isLand) {
        if (seg.isSeaTransport || seg.isDisembark) continue;
        // Migrate any legacy pre-fixed-network land routes or pruned edges onto the current road graph
        if (!seg.isFixedEdge) return false;
        if (Number.isFinite(seg.edgeA) && Number.isFinite(seg.edgeB) && !getFixedLandEdge(seg.edgeA, seg.edgeB)) {
          return false;
        }
        if (!u.evacuating && seg.toProvIdx !== null && seg.toProvIdx !== undefined && !allowedMask[seg.toProvIdx]) return false;
        continue;
      }
      const [x0, y0] = lonLatToCellXY(seg.fromLon, seg.fromLat);
      const [x1, y1] = lonLatToCellXY(seg.toLon, seg.toLat);
      if (Math.abs(x1 - x0) > GW * 0.5) continue;
      const ok = hasSupercoverClearLine(
        x0,
        y0,
        x1,
        y1,
        (c) => topo.grid[c] === -1,
        400
      );
      if (!ok) return false;
    }
    return true;
  };

  for (const u of state.units) {
    if (!u) continue;
    const curProv = state.provinces[u.provIdx];

    if (u.domain === 'naval') {
      const onGoodWater = Number.isFinite(u.lon) && Number.isFinite(u.lat) && isNavigableWaterLonLat(u.lon, u.lat);
      if (!onGoodWater) {
        if (curProv && topo.provPortInfo[curProv.idx]) {
          const pc = topo.provPortInfo[curProv.idx].portCoord;
          u.lon = pc[0];
          u.lat = pc[1];
          changed = true;
        } else {
          // Move misplaced ship (from falsely-coastal inland province) to nearest owned coastal port
          const ownedPort = state.provinces.find((p) => p.ownerId === u.ownerId && topo.provPortInfo[p.idx]);
          if (ownedPort) {
            const pc = topo.provPortInfo[ownedPort.idx].portCoord;
            u.provIdx = ownedPort.idx;
            u.lon = pc[0];
            u.lat = pc[1];
            u.originName = ownedPort.name || ownedPort.id;
            changed = true;
          }
        }
      }
    } else if (u.domain === 'land') {
      // Preserve embarked troopships legitimately sailing on navigable water
      if (u.embarked && u.atSea && Number.isFinite(u.lon) && Number.isFinite(u.lat) && isNavigableWaterLonLat(u.lon, u.lat)) {
        continue;
      }
      // Preserve units actively executing a post-war withdrawal route home
      if (u.evacuating && u.moving && Array.isArray(u.route) && u.route.length > 0) {
        continue;
      }
      const allowedMask = buildAllowedMask(u.ownerId, state);
      const edgeInfo = resolveUnitFixedEdge(u);
      const c = Number.isFinite(u.lon) && Number.isFinite(u.lat) ? lonLatToCellIdx(u.lon, u.lat) : -1;
      const isTinyAllowed = Boolean(curProv && allowedMask[curProv.idx] === 1 && topo.provCellCount[curProv.idx] === 0);
      const onAllowedLand =
        Boolean(edgeInfo && (allowedMask[edgeInfo.a] || allowedMask[edgeInfo.b])) ||
        isTinyAllowed ||
        (c >= 0 && topo.grid[c] >= 0 && allowedMask[topo.grid[c]] === 1);
      if (!onAllowedLand) {
        if (curProv && allowedMask[curProv.idx] === 1) {
          const anch = getLandAnchorForProvince(curProv.idx);
          u.lon = anch[0];
          u.lat = anch[1];
          u.onEdge = null;
          changed = true;
        } else if (curProv && c >= 0 && topo.grid[c] >= 0) {
          // Leave unit on its actual land province so evictDisallowedUnits() can dispatch a real return march/transport!
          const retPlan = findAmphibiousReturnPlan(u, state);
          if (retPlan && retPlan.ok && Array.isArray(retPlan.segments) && retPlan.segments.length > 0) {
            u.moving = true;
            u.evacuating = true;
            u.retreating = true;
            u.route = retPlan.segments;
            u.segIdx = 0;
            u.segProgressKm = 0;
            u.destProvIdx = retPlan.destProvIdx;
            u.destCoord = null;
            u.totalKm = retPlan.totalKm;
            u.remainingKm = retPlan.totalKm;
            u.etaDays = retPlan.totalDays;
            u.destName = retPlan.destLabel || 'Território próprio';
            u.embarked = Boolean(retPlan.segments[0].isSeaTransport);
            u.atSea = u.embarked;
            u.onEdge = null;
            changed = true;
          } else {
            const fallback = state.provinces.find((p) => p.ownerId === u.ownerId);
            if (fallback) {
              const anch = getLandAnchorForProvince(fallback.idx);
              u.provIdx = fallback.idx;
              u.lon = anch[0];
              u.lat = anch[1];
              u.onEdge = null;
              u.embarked = false;
              u.atSea = false;
              u.originName = fallback.name || fallback.id;
              changed = true;
            }
          }
        } else {
          const fallback = state.provinces.find((p) => p.ownerId === u.ownerId);
          if (fallback) {
            const anch = getLandAnchorForProvince(fallback.idx);
            u.provIdx = fallback.idx;
            u.lon = anch[0];
            u.lat = anch[1];
            u.onEdge = null;
            u.embarked = false;
            u.atSea = false;
            u.originName = fallback.name || fallback.id;
            changed = true;
          }
        }
      } else if (!u.moving && !u.battleId && !u.retreating && !u.evacuating && !edgeInfo && curProv && allowedMask[curProv.idx] === 1 && !isAtProvinceCenter(u, curProv.idx, 8)) {
        // Snap idle legacy land unit to the exact fixed-route node at its province center
        const anch = getLandAnchorForProvince(curProv.idx);
        u.lon = anch[0];
        u.lat = anch[1];
        u.onEdge = null;
        changed = true;
      }
    }

    // Re-route any active march from an old/buggy route
    if (u.moving && !isRouteValid(u)) {
      const replan = findUnitPath(u, u.destProvIdx ?? null, state, u.destCoord || null);
      if (replan.ok) {
        u.route = replan.segments;
        u.segIdx = 0;
        u.segProgressKm = 0;
        u.totalKm = replan.totalKm;
        u.remainingKm = replan.totalKm;
        u.etaDays = replan.totalDays;
        u.routeId = (u.routeId || 0) + 1;
      } else {
        u.moving = false;
        u.route = null;
        u.segIdx = 0;
        u.segProgressKm = 0;
        u.remainingKm = 0;
        u.etaDays = 0;
        u.destProvIdx = null;
        u.destCoord = null;
        u.destName = null;
      }
      changed = true;
    }
  }

  return changed;
}
