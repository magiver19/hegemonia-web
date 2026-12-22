import { ALL_PROVINCES } from '../data/provinces/index.js';
import { RESOURCE_MAP } from '../data/resources.js';
import { CULTURES, RELIGIONS } from '../data/cultures_religions.js';
import {
  WORLD_W,
  WORLD_H,
  projectLonLat,
  unprojectXY,
  decodeWorldTopology
} from './topology-decoder.js';
import {
  MAP_MODE_MAP,
  createDefaultMapConfig,
  interpolateColorStops
} from './map-config.js';
import {
  getRoutingTopology,
  getReachableProvincesForUnit,
  interpolateRouteMercator,
  isWaterLonLat,
  getWaterCompAtLonLat,
  getPortAnchorForProvince,
  getProvinceAccessStatus,
  isProvinceNavigableCoastal,
  findUnitPath,
  isAtProvinceCenter
} from '../engine/unit-routing.js';
import { formatUnitStrength, getUnitMoraleColor } from '../data/units.js';
import { drawUnitSprite, preloadUnitSprites, headingToDir8 } from './unit-sprites.js';
import { drawBattleExchangeFX, drawAirSupportOrbit, getUnitCombatRecoilOffset } from './battle-fx.js';
import { getResourcePoleIndex, getIndustrialPoleIndex, getActiveResourceId } from './resource-poles.js';
import {
  buildVisionContext,
  isUnitVisible,
  isBattleVisible,
  isProvinceVisible,
  getUnitVisionRadiusKm
} from '../engine/fog-of-war.js';
import { CONTACT_RADIUS_KM } from '../engine/combat-engine.js';
import { WebGLMapEngine } from './webgl-map-engine.js';

export { projectLonLat, unprojectXY };

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function shadeHex(hex, percent) {
  if (!hex || hex[0] !== '#') return '#4b5563';
  const num = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + percent));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + percent));
  const b = Math.min(255, Math.max(0, (num & 255) + percent));
  return `rgb(${r},${g},${b})`;
}

function mixHex(hexA, hexB, t) {
  if (!hexA || hexA[0] !== '#' || !hexB || hexB[0] !== '#') return hexA || '#4b5563';
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return `rgb(${r},${g},${bl})`;
}

function boxesOverlap(a, b, pad = 4) {
  return !(
    a.x2 + pad < b.x1 ||
    a.x1 - pad > b.x2 ||
    a.y2 + pad < b.y1 ||
    a.y1 - pad > b.y2
  );
}

function addRoundRectPath(ctx, x, y, w, h, r) {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function getCountryShortLabel(country, fallback = '??') {
  const raw = String(country?.baseName || country?.name || fallback).trim();
  const letters = raw.replace(/[^A-Za-zÀ-ÿ0-9]/g, '');
  return (letters.slice(0, 2) || fallback).toUpperCase();
}

function drawBattleSideMarker(ctx, battle, side, sx, sy, scale, time, year, isSelected, isLight) {
  const markerScale = Math.max(0.52, Math.min(0.90, 0.52 + scale * 0.10));
  const color = side.color;
  const spriteScale = Math.max(0.34, Math.min(0.82, 0.38 + scale * 0.06));
  const spriteTop = 23 * spriteScale;
  const badgeW = 46 * markerScale;
  const badgeH = 13 * markerScale;
  const flags = side.flags || [];
  const flagStep = Math.max(9, Math.min(13, 12 * markerScale));
  const flagStart = -((flags.length - 1) * flagStep) / 2;

  ctx.save();
  ctx.translate(sx, sy);

  // Uma bandeira por unidade da formação, mantida acima do único sprite do lado.
  ctx.font = `700 ${Math.max(5, 6.2 * markerScale)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < flags.length; i++) {
    const entry = flags[i];
    const fx = flagStart + i * flagStep;
    const fy = -spriteTop - 7 * markerScale;
    const flagColor = entry.country?.color || color;
    ctx.strokeStyle = '#0B131E';
    ctx.lineWidth = Math.max(0.7, markerScale);
    ctx.beginPath();
    ctx.moveTo(fx - 3 * markerScale, fy + 4 * markerScale);
    ctx.lineTo(fx - 3 * markerScale, fy + 11 * markerScale);
    ctx.stroke();
    ctx.fillStyle = flagColor;
    ctx.beginPath();
    ctx.moveTo(fx - 2 * markerScale, fy + 4 * markerScale);
    ctx.lineTo(fx + 5 * markerScale, fy + 6 * markerScale);
    ctx.lineTo(fx - 2 * markerScale, fy + 9 * markerScale);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(getCountryShortLabel(entry.country), fx + 1 * markerScale, fy + 7 * markerScale);
  }

  // O sprite original dominante da formação: infantaria, cavalaria, artilharia ou navio.
  if (side.leadUnit) {
    ctx.save();
    ctx.translate(0, 0);
    ctx.scale(spriteScale, spriteScale);
    drawUnitSprite(ctx, {
      type: side.leadUnit.embarked ? 'transport_ship' : side.leadUnit.type,
      domain: side.leadUnit.embarked ? 'naval' : side.leadUnit.domain,
      variantOverride: side.leadUnit.embarked ? 'transport_ship' : null,
      year,
      heading: side.isAttacker ? 0 : Math.PI,
      hasHeading: false,
      dir8: side.isAttacker ? 'E' : 'W',
      mirrorOverride: side.isAttacker ? 1 : -1,
      phase: time / 140,
      isAnimating: true,
      isBattle: true,
      ownerColor: side.leadCountry?.color || color,
      contourColor: '#F4E3BC',
      relRole: side.isAttacker ? 'player' : 'enemy',
      isSelected
    });
    ctx.restore();
  }

  // Total exclusivo deste lado, alinhado abaixo do próprio marcador.
  ctx.font = `700 ${Math.max(6, 7.2 * markerScale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const badgeY = spriteTop + 7 * markerScale;
  ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.96)' : 'rgba(11, 19, 30, 0.96)';
  ctx.beginPath();
  addRoundRectPath(ctx, -badgeW / 2, badgeY, badgeW, badgeH, 3 * markerScale);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillText(`${side.label} ${side.text}`, 0, badgeY + badgeH / 2 + 0.3);
  ctx.restore();
}

function detRand(seedA, seedB) {
  let n = Math.imul(seedA + 374761393, 668265263) ^ Math.imul(seedB + 1274126177, 2246822519);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export class WorldMapCanvas {
  constructor(canvas, { onSelectProvince, onSelectIcon, onSelectUnit, onDoubleClickUnit, onInspectUnit, onSelectBattle, onOrderMoveDestination, onHoverProvince, onViewChange }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectProvince = onSelectProvince;
    this.onSelectIcon = onSelectIcon;
    this.onSelectUnit = onSelectUnit;
    this.onDoubleClickUnit = onDoubleClickUnit;
    this.onInspectUnit = onInspectUnit;
    this.onSelectBattle = onSelectBattle;
    this.onOrderMoveDestination = onOrderMoveDestination;
    this.onHoverProvince = onHoverProvince;
    this.onViewChange = onViewChange;

    this.state = null;
    this.mapConfig = createDefaultMapConfig();
    this.selectedProvIdx = null;
    this.selectedIconId = null;
    this.selectedUnitId = null;
    this.selectedUnitIds = new Set();
    this.selectedBattleId = null;
    this.moveOrderUnitId = null;
    this.moveOrderUnitIds = new Set();
    this.hoveredProvIdx = null;
    this.hoveredIcon = null;
    this.hoveredUnit = null;
    this.activeProvinceMenuIdx = null;
    this.activeProvinceMenuPinned = false;
    this.hoveredLonLat = null;
    this.renderedBattles = [];
    this.reachableCacheKey = null;
    this.reachableInfo = null;
    this.hoverPreviewKey = null;
    this.hoverPreviewPlan = null;
    this.unitVisualState = new Map();
    this.routeDistancePrefixCache = new WeakMap();
    this.unitFacingMem = new Map();
    this.tickDurationMs = 3000;

    this.cam = { x: 0, y: 0, scale: 1 };
    this.dpr = window.devicePixelRatio || 1;
    this.glDpr = Math.min(1.45, this.dpr);
    this.viewW = 800;
    this.viewH = 450;

    // Decode exact shared-arc Natural Earth TopoJSON once at boot
    const decoded = decodeWorldTopology();
    this.decodedTopology = decoded;
    this.decodedArcsXY = decoded.decodedArcsXY;
    this.arcGeomA = decoded.arcGeomA;
    this.arcGeomB = decoded.arcGeomB;

    // Precompute world-space AABB for every decoded arc once at boot for O(1) viewport culling
    const arcCount = this.decodedArcsXY.length;
    this.arcBboxXY = new Float32Array(arcCount * 4);
    for (let a = 0; a < arcCount; a++) {
      const pts = this.decodedArcsXY[a];
      const off = a * 4;
      if (!pts || pts.length === 0) {
        this.arcBboxXY[off] = 0;
        this.arcBboxXY[off + 1] = 0;
        this.arcBboxXY[off + 2] = -1;
        this.arcBboxXY[off + 3] = -1;
        continue;
      }
      let minX = pts[0][0];
      let minY = pts[0][1];
      let maxX = minX;
      let maxY = minY;
      for (let k = 1; k < pts.length; k++) {
        const px = pts[k][0];
        const py = pts[k][1];
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      this.arcBboxXY[off] = minX;
      this.arcBboxXY[off + 1] = minY;
      this.arcBboxXY[off + 2] = maxX;
      this.arcBboxXY[off + 3] = maxY;
    }

    this.geom = ALL_PROVINCES.map((p, idx) => {
      const gDec = decoded.provincesGeom[idx];
      let bboxXY = null;
      if (p.bbox) {
        const [x0, y0] = projectLonLat(p.bbox[0], p.bbox[1]);
        const [x1, y1] = projectLonLat(p.bbox[2], p.bbox[3]);
        bboxXY = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
      }
      return {
        idx,
        id: p.id,
        bbox: p.bbox,
        bboxXY,
        center: p.center,
        centerXY: projectLonLat(p.center[0], p.center[1]),
        ringsXY: gDec ? gDec.ringsXY : [],
        ringsLonLat: gDec ? gDec.ringsLonLat : []
      };
    });

    // Lightweight 18x9 lon/lat spatial grid built once at boot for fast O(1) hit-testing
    this._hitGridCols = 18;
    this._hitGridRows = 9;
    this._provSpatialGrid = Array.from({ length: this._hitGridCols * this._hitGridRows }, () => []);
    for (let i = 0; i < this.geom.length; i++) {
      const bb = this.geom[i].bbox;
      if (!bb) continue;
      const c0 = Math.max(0, Math.min(this._hitGridCols - 1, Math.floor(((bb[0] - 0.05 + 180) / 360) * this._hitGridCols)));
      const c1 = Math.max(0, Math.min(this._hitGridCols - 1, Math.floor(((bb[2] + 0.05 + 180) / 360) * this._hitGridCols)));
      const r0 = Math.max(0, Math.min(this._hitGridRows - 1, Math.floor(((bb[1] - 0.05 + 90) / 180) * this._hitGridRows)));
      const r1 = Math.max(0, Math.min(this._hitGridRows - 1, Math.floor(((bb[3] + 0.05 + 90) / 180) * this._hitGridRows)));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          this._provSpatialGrid[r * this._hitGridCols + c].push(i);
        }
      }
    }

    this.renderedIcons = [];
    this.renderedUnits = [];
    this.pointers = new Map();
    this.dragMoved = false;
    this.isCameraDragging = false;
    this.lastPinchDist = null;
    this.lastDrag = null;
    this.holdTimer = null;
    this.holdState = null;
    this.HOLD_DURATION_MS = 2150;
    this.lastUnitClick = { unitId: null, timeMs: 0 };
    this.rafPending = false;
    this.rafId = null;
    this.animTimerId = null;
    this.lastDrawMs = 0;
    this.isRenderSuspended = false;

    // Detecção de dispositivo móvel para ajustar DPR, resolução de névoa e FPS passivo
    this.isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 900 || /android|iphone|ipad|ipod/i.test(navigator.userAgent || ''));

    // Precompute unique adjacent province pairs once at boot for instant O(1)-cached neighbor country detection
    const borderPairSeen = new Set();
    this.landBorderPairs = [];
    const provCount = ALL_PROVINCES.length;
    for (let a = 0; a < this.decodedArcsXY.length; a++) {
      const gA = this.arcGeomA[a];
      const gB = this.arcGeomB[a];
      if (gA === -1 || gB === -1 || gA === gB) continue;
      const lo = gA < gB ? gA : gB;
      const hi = gA < gB ? gB : gA;
      const key = lo * provCount + hi;
      if (borderPairSeen.has(key)) continue;
      borderPairSeen.add(key);
      this.landBorderPairs.push([lo, hi]);
    }
    this._neighborCountryIds = new Set();
    this._neighborCacheKey = '';

    // Estruturas reutilizáveis para evitar alocação de Maps/gradientes/patterns por frame
    this._unitByIdMap = new Map();
    this._unitByIdSeq = -1;
    this._battleByIdMap = new Map();
    this._aliveUnitIdsSet = new Set();
    this._goalProvSet = new Set();
    this._goalProvSeq = -1;
    this._visibleBattleSet = new Set();
    this._visibleUnitsBuf = [];
    this._relStyleCache = new Map();
    this._relStyleKey = '';
    this._poseMap = new Map();
    this._staticGroupMap = new Map();
    this._battleGroupMap = new Map();
    this._battleSidesMap = new Map();
    this._slotOffsets = new Map();
    this._battleParticipants = new Map();
    this._renderGroupsBuf = [];
    this._occHatchPatterns = new Map();
    this._occFrontCache = { sig: '', buckets: null };
    this._textWidthCache = new Map();
    this._countryLabelCacheKey = '';
    this._countryLabelItems = [];
    this._visionCacheKey = '';
    this._cachedVisionCtx = null;
    this._fogStateSig = '';
    this._staticFogMaskSig = '';
    this._overlayStructSig = '';
    this._overlayOwnershipSig = '';
    this._routeStateSig = '';
    this._provLabelOrderKey = '';
    this._provLabelOrder = [];
    this._fogUnitXYR = new Float32Array(256 * 4);
    this._staticWorldFogCanvas = null;
    this._staticWorldFogKey = '';
    this._hadMovingFogUnit = false;
    this._slotOffsetCache = new Map();
    this._stateSyncSeq = 0;
    this._glVisualLookupKey = '';
    this._cachedGlVisualKey = '';
    this._glRouteWatchKey = '';
    this._lastHoverProbeMs = 0;
    this._lastHoverPt = { x: -999, y: -999 };
    this._lastHoverNotifyX = -999;
    this._lastHoverNotifyY = -999;
    this._lastHoverNotifyHint = null;
    this._lastHoverCoordKey = '';
    this.fogCanvas = null;
    this.worldFogCanvas = null;
    this._worldFogRevKey = '';
    this._worldFogDrawMs = 0;
    this.fogBrushCanvas = null;
    this.terrainCanvas = null;
    this._terrainCacheKey = '';
    this._terrainScale = 1;
    this.isSimPlaying = false;
    this.lastFogDrawMs = 0;
    this.lastFogCamKey = '';
    this.fogRevision = 0;
    this._glStateDirty = true;
    this._glSyncKey = '';
    this._glSceneEpoch = 0;
    this._lastGlRenderKey = '';
    this._lastGlResourceEpoch = -1;
    this._labelSpriteCache = new Map();
    this._labelSpriteDpr = 0;
    this._cachedRect = null;
    this._dragVisualActive = false;
    this._dragVisualBaseCam = null;
    this._lastHudNotifyMs = 0;
    this._hudNotifyTimer = null;

    this._onVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        this._glSceneEpoch += 1;
        this._lastGlRenderKey = '';
        if (!this.isRenderSuspended) this.scheduleDraw();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }

    // Mount WebGL2 GPU backing canvas directly behind the interactive 2D overlay canvas
    this.glCanvas = null;
    this.glEngine = null;
    if (typeof document !== 'undefined' && this.canvas?.parentElement) {
      try {
        const glCanvas = document.createElement('canvas');
        glCanvas.className = 'world-canvas-gl';
        glCanvas.setAttribute('aria-hidden', 'true');
        this.canvas.parentElement.insertBefore(glCanvas, this.canvas);
        this.glCanvas = glCanvas;
        const eng = new WebGLMapEngine(glCanvas, decoded, ALL_PROVINCES);
        if (eng.ready) {
          this.glEngine = eng;
          this._lastGlResourceEpoch = eng._resourceEpoch || 0;
        } else {
          glCanvas.remove();
          this.glCanvas = null;
        }
      } catch {
        this.glEngine = null;
      }
    }

    preloadUnitSprites(() => this.scheduleDraw());
    this.bindEvents();
    this.resize();
  }

  measureTextCached(ctx, font, text) {
    const key = `${font}|${text}`;
    let w = this._textWidthCache.get(key);
    if (w !== undefined) return w;
    w = ctx.measureText(text).width;
    if (this._textWidthCache.size >= 2000) {
      this._textWidthCache.clear();
    }
    this._textWidthCache.set(key, w);
    return w;
  }

  _clearLabelSpriteCache() {
    if (!this._labelSpriteCache) return;
    for (const spr of this._labelSpriteCache.values()) {
      if (spr?.canvas) {
        spr.canvas.width = 0;
        spr.canvas.height = 0;
      }
    }
    this._labelSpriteCache.clear();
  }

  // Pre-renders stroked+filled labels once into tiny DPR-matched canvases to eliminate slow per-frame Skia strokeText() on mobile!
  _drawStrokedLabelSprite(ctx, text, font, strokeStyle, lineWidth, fillStyle, x, y, baseline = 'middle') {
    if (typeof document === 'undefined' || !text) {
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = baseline;
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = strokeStyle;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = fillStyle;
      ctx.fillText(text, x, y);
      return;
    }
    const dpr = Math.max(1, Math.min(2, this.dpr || 1));
    if (this._labelSpriteDpr !== dpr) {
      this._clearLabelSpriteCache();
      this._labelSpriteDpr = dpr;
    }
    const key = `${font}|${lineWidth.toFixed(1)}|${strokeStyle}|${fillStyle}|${text}`;
    let spr = this._labelSpriteCache.get(key);
    if (spr) {
      // Touch for simple LRU ordering
      this._labelSpriteCache.delete(key);
      this._labelSpriteCache.set(key, spr);
    } else {
      const mFont = font.match(/(\d+(?:\.\d+)?)px/);
      const fontPx = mFont ? Number(mFont[1]) : 11;
      const textW = this.measureTextCached(ctx, font, text);
      const pad = Math.ceil(lineWidth + 3);
      const cssW = Math.ceil(textW + pad * 2);
      const cssH = Math.ceil(fontPx * 1.45 + pad * 2);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(cssW * dpr));
      c.height = Math.max(1, Math.ceil(cssH * dpr));
      const sctx = c.getContext('2d');
      if (!sctx) return;
      sctx.scale(dpr, dpr);
      sctx.font = font;
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      sctx.lineJoin = 'round';
      sctx.miterLimit = 2;
      sctx.lineWidth = lineWidth;
      sctx.strokeStyle = strokeStyle;
      sctx.strokeText(text, cssW * 0.5, cssH * 0.5);
      sctx.fillStyle = fillStyle;
      sctx.fillText(text, cssW * 0.5, cssH * 0.5);
      spr = { canvas: c, w: cssW, h: cssH, halfW: cssW * 0.5, halfH: cssH * 0.5, pad };
      if (this._labelSpriteCache.size >= 360) {
        const oldestKey = this._labelSpriteCache.keys().next().value;
        const oldest = this._labelSpriteCache.get(oldestKey);
        if (oldest?.canvas) {
          oldest.canvas.width = 0;
          oldest.canvas.height = 0;
        }
        this._labelSpriteCache.delete(oldestKey);
      }
      this._labelSpriteCache.set(key, spr);
    }
    const drawY = baseline === 'bottom' ? y - spr.h + spr.pad * 0.5 : y - spr.halfH;
    ctx.drawImage(spr.canvas, Math.round(x - spr.halfW), Math.round(drawY), spr.w, spr.h);
  }

  ensureFogBrush() {
    if (this.fogBrushCanvas || typeof document === 'undefined') return this.fogBrushCanvas;
    const size = 128;
    const half = size / 2;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const bctx = c.getContext('2d');
    if (bctx) {
      const grad = bctx.createRadialGradient(half, half, half * 0.62, half, half, half);
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.82)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bctx.fillStyle = grad;
      bctx.beginPath();
      bctx.arc(half, half, half, 0, Math.PI * 2);
      bctx.fill();
    }
    this.fogBrushCanvas = c;
    return c;
  }

  getOccupationHatchPattern(ctx, color, isPolitical) {
    const key = `${color}|${isPolitical ? 1 : 0}`;
    let pat = this._occHatchPatterns.get(key);
    if (pat) return pat;
    if (typeof document === 'undefined') return null;
    const size = 16;
    const tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    const tctx = tile.getContext('2d');
    if (!tctx) return null;
    tctx.fillStyle = color;
    tctx.globalAlpha = isPolitical ? 0.34 : 0.24;
    tctx.fillRect(0, 0, size, size);
    tctx.strokeStyle = color;
    tctx.globalAlpha = 0.88;
    tctx.lineWidth = 3.2;
    tctx.beginPath();
    tctx.moveTo(-4, size + 4);
    tctx.lineTo(size + 4, -4);
    tctx.moveTo(-4, 4);
    tctx.lineTo(4, -4);
    tctx.moveTo(size - 4, size + 4);
    tctx.lineTo(size + 4, size - 4);
    tctx.stroke();
    pat = ctx.createPattern(tile, 'repeat');
    if (pat) {
      if (this._occHatchPatterns.size >= 48) {
        const oldest = this._occHatchPatterns.keys().next().value;
        this._occHatchPatterns.delete(oldest);
      }
      this._occHatchPatterns.set(key, pat);
    }
    return pat;
  }

  cancelScheduledDraw() {
    if (this.animTimerId) {
      clearTimeout(this.animTimerId);
      this.animTimerId = null;
    }
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.rafPending = false;
  }

  releaseTransientCanvases() {
    this.cancelHoldTimer();
    this.pointers.clear();
    if (this.fogCanvas) {
      this.fogCanvas.width = 0;
      this.fogCanvas.height = 0;
      this.fogCanvas = null;
      this.lastFogCamKey = '';
    }
    if (this._staticWorldFogCanvas) {
      this._staticWorldFogCanvas.width = 0;
      this._staticWorldFogCanvas.height = 0;
      this._staticWorldFogCanvas = null;
      this._staticWorldFogKey = '';
    }
    if (this._staticOverlayCanvas) {
      this._staticOverlayCanvas.width = 0;
      this._staticOverlayCanvas.height = 0;
      this._staticOverlayCanvas = null;
      this._staticOverlayKey = '';
    }
    if (this._textWidthCache.size > 500) {
      this._textWidthCache.clear();
    }
    this._clearLabelSpriteCache();
  }

  setRenderSuspended(suspended) {
    const next = Boolean(suspended);
    if (this.isRenderSuspended === next) return;
    this.isRenderSuspended = next;
    if (next) {
      this.cancelScheduledDraw();
    } else {
      this._glSceneEpoch += 1;
      this._lastGlRenderKey = '';
      this.resize();
      this.scheduleDraw();
    }
  }

  destroy() {
    this.cancelHoldTimer();
    this.cancelScheduledDraw();
    if (this._onVisibilityChange && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
      this._onVisibilityChange = null;
    }
    this._clearLabelSpriteCache();
    if (this._routeWarmTimer) {
      clearTimeout(this._routeWarmTimer);
      this._routeWarmTimer = null;
    }
    if (this._routeIdleId !== null && typeof cancelIdleCallback === 'function') {
      cancelIdleCallback(this._routeIdleId);
      this._routeIdleId = null;
    }
    if (this._hudNotifyTimer) {
      clearTimeout(this._hudNotifyTimer);
      this._hudNotifyTimer = null;
    }
    if (this.fogCanvas) {
      this.fogCanvas.width = 0;
      this.fogCanvas.height = 0;
      this.fogCanvas = null;
    }
    if (this.fogBrushCanvas) {
      this.fogBrushCanvas.width = 0;
      this.fogBrushCanvas.height = 0;
      this.fogBrushCanvas = null;
    }
    if (this.terrainCanvas) {
      this.terrainCanvas.width = 0;
      this.terrainCanvas.height = 0;
      this.terrainCanvas = null;
    }
    if (this.worldFogCanvas) {
      this.worldFogCanvas.width = 0;
      this.worldFogCanvas.height = 0;
      this.worldFogCanvas = null;
    }
    if (this.glEngine) {
      this.glEngine.dispose();
      this.glEngine = null;
    }
    if (this.glCanvas) {
      this.glCanvas.remove();
      this.glCanvas = null;
    }
    this.unitVisualState.clear();
    this.unitFacingMem.clear();
    this._unitByIdMap.clear();
    this._battleByIdMap.clear();
    this._occHatchPatterns.clear();
    this._occFrontCache = { sig: '', buckets: null };
    this.pointers.clear();
  }

  setSimPlaying(isPlaying) {
    const next = Boolean(isPlaying);
    if (this.isSimPlaying === next) return;
    this.isSimPlaying = next;
    if (next) this.scheduleDraw({ passive: true });
  }

  ensureTerrainLayerCanvas() {
    if (typeof document === 'undefined' || !this.state?.provinces) return null;
    const provs = this.state.provinces;
    const tScale = this.isMobile ? 0.55 : 0.75;
    const key = `${this.state.campaign?.id || 'world'}|${provs.length}|${tScale}`;
    if (this.terrainCanvas && this._terrainCacheKey === key) return this.terrainCanvas;

    const tw = Math.round(WORLD_W * tScale);
    const th = Math.round(WORLD_H * tScale);
    if (!this.terrainCanvas) this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = tw;
    this.terrainCanvas.height = th;
    this._terrainScale = tScale;
    const tctx = this.terrainCanvas.getContext('2d');
    if (!tctx) return null;

    tctx.clearRect(0, 0, tw, th);
    tctx.save();
    tctx.scale(tScale, tScale);
    tctx.lineJoin = 'round';
    tctx.lineCap = 'round';

    for (let i = 0; i < this.geom.length; i++) {
      const g = this.geom[i];
      const liveProv = provs[i];
      if (!liveProv || liveProv.inTheater === false || !g || !g.bboxXY || !g.ringsXY?.length) continue;

      const [minX, minY, maxX, maxY] = g.bboxXY;
      const bw = Math.max(0.5, maxX - minX);
      const bh = Math.max(0.5, maxY - minY);
      const areaApprox = bw * bh;
      const terrain = liveProv.terrain || 'plains';
      const absLat = Math.abs(liveProv.center?.[1] ?? 20);

      tctx.save();
      tctx.beginPath();
      for (let r = 0; r < g.ringsXY.length; r++) {
        const ring = g.ringsXY[r];
        if (!ring || ring.length < 3) continue;
        tctx.moveTo(ring[0][0], ring[0][1]);
        for (let k = 1; k < ring.length; k++) tctx.lineTo(ring[k][0], ring[k][1]);
        tctx.closePath();
      }
      tctx.clip();

      // Perspectiva altimétrica base: áreas montanhosas elevam-se; planícies/urbanas formam bacias mais baixas
      if (terrain === 'mountain') {
        tctx.fillStyle = 'rgba(255, 248, 232, 0.08)';
        tctx.fillRect(minX, minY, bw, bh);
        tctx.strokeStyle = 'rgba(7, 11, 20, 0.34)';
        tctx.lineWidth = 1.6;
        tctx.stroke();

        const peakCount = Math.max(6, Math.min(28, Math.round(Math.sqrt(areaApprox) * 1.65)));
        const peaks = [];
        for (let k = 0; k < peakCount; k++) {
          const px = minX + (0.08 + detRand(i * 97 + k, 11) * 0.84) * bw;
          const py = minY + (0.12 + detRand(i * 97 + k, 23) * 0.80) * bh;
          const span = Math.max(2.4, Math.min(8.5, Math.sqrt(areaApprox) * 0.17 * (0.65 + detRand(i * 97 + k, 37) * 0.7)));
          const h = span * (0.68 + detRand(i * 97 + k, 53) * 0.45);
          const ridgeShift = (detRand(i * 97 + k, 71) - 0.5) * span * 0.45;
          peaks.push({ px, py, span, h, ridgeShift, snow: absLat > 34 || k % 3 === 0 });
        }

        // Sombra de base em lote
        tctx.fillStyle = 'rgba(8, 12, 22, 0.18)';
        tctx.beginPath();
        for (let k = 0; k < peaks.length; k++) {
          const { px, py, span, h } = peaks[k];
          tctx.moveTo(px + span * 0.87, py + 0.5);
          tctx.ellipse(px + span * 0.15, py + 0.5, span * 0.72, h * 0.24, 0, 0, Math.PI * 2);
        }
        tctx.fill();

        // Face NW iluminada em lote
        tctx.fillStyle = 'rgba(255, 246, 224, 0.34)';
        tctx.beginPath();
        for (let k = 0; k < peaks.length; k++) {
          const { px, py, span, h, ridgeShift } = peaks[k];
          tctx.moveTo(px - span * 0.65, py);
          tctx.lineTo(px + ridgeShift, py - h);
          tctx.lineTo(px + ridgeShift * 0.35, py + h * 0.12);
          tctx.closePath();
        }
        tctx.fill();

        // Face SE sombreada em lote
        tctx.fillStyle = 'rgba(8, 13, 24, 0.44)';
        tctx.beginPath();
        for (let k = 0; k < peaks.length; k++) {
          const { px, py, span, h, ridgeShift } = peaks[k];
          tctx.moveTo(px + ridgeShift, py - h);
          tctx.lineTo(px + span * 0.70, py);
          tctx.lineTo(px + ridgeShift * 0.35, py + h * 0.12);
          tctx.closePath();
        }
        tctx.fill();

        // Cristas iluminadas em lote
        tctx.strokeStyle = 'rgba(255, 250, 238, 0.38)';
        tctx.lineWidth = 0.6;
        tctx.beginPath();
        for (let k = 0; k < peaks.length; k++) {
          const { px, py, span, h, ridgeShift } = peaks[k];
          tctx.moveTo(px - span * 0.55, py - h * 0.08);
          tctx.lineTo(px + ridgeShift, py - h);
        }
        tctx.stroke();

        // Cumes nevados em lote
        tctx.fillStyle = 'rgba(244, 250, 255, 0.42)';
        tctx.beginPath();
        for (let k = 0; k < peaks.length; k++) {
          if (!peaks[k].snow) continue;
          const { px, py, span, h, ridgeShift } = peaks[k];
          tctx.moveTo(px + ridgeShift, py - h);
          tctx.lineTo(px + ridgeShift - span * 0.2, py - h * 0.64);
          tctx.lineTo(px + ridgeShift + span * 0.16, py - h * 0.68);
          tctx.closePath();
        }
        tctx.fill();
      } else if (terrain === 'forest' || terrain === 'jungle') {
        const isJungle = terrain === 'jungle';
        tctx.fillStyle = isJungle ? 'rgba(12, 92, 52, 0.18)' : 'rgba(20, 78, 46, 0.15)';
        tctx.fillRect(minX, minY, bw, bh);

        const clusterCount = Math.max(7, Math.min(34, Math.round(Math.sqrt(areaApprox) * (isJungle ? 2.0 : 1.6))));
        const trees = [];
        for (let k = 0; k < clusterCount; k++) {
          const tx = minX + (0.06 + detRand(i * 131 + k, 17) * 0.88) * bw;
          const ty = minY + (0.06 + detRand(i * 131 + k, 29) * 0.88) * bh;
          const r = Math.max(1.3, Math.min(4.4, Math.sqrt(areaApprox) * 0.085 * (0.65 + detRand(i * 131 + k, 43) * 0.7)));
          trees.push({ tx, ty, r });
        }

        tctx.fillStyle = isJungle ? 'rgba(6, 36, 22, 0.34)' : 'rgba(8, 28, 18, 0.28)';
        tctx.beginPath();
        for (let k = 0; k < trees.length; k++) {
          const { tx, ty, r } = trees[k];
          const sr = r * 0.96;
          tctx.moveTo(tx + r * 0.28 + sr, ty + r * 0.28);
          tctx.arc(tx + r * 0.28, ty + r * 0.28, sr, 0, Math.PI * 2);
        }
        tctx.fill();

        tctx.fillStyle = isJungle ? 'rgba(26, 128, 72, 0.30)' : 'rgba(34, 110, 62, 0.26)';
        tctx.beginPath();
        for (let k = 0; k < trees.length; k++) {
          const { tx, ty, r } = trees[k];
          const cr = r * 0.9;
          tctx.moveTo(tx + cr, ty);
          tctx.arc(tx, ty, cr, 0, Math.PI * 2);
        }
        tctx.fill();

        tctx.fillStyle = isJungle ? 'rgba(116, 208, 106, 0.26)' : 'rgba(98, 184, 112, 0.22)';
        tctx.beginPath();
        for (let k = 0; k < trees.length; k++) {
          const { tx, ty, r } = trees[k];
          const hr = r * 0.45;
          tctx.moveTo(tx - r * 0.24 + hr, ty - r * 0.24);
          tctx.arc(tx - r * 0.24, ty - r * 0.24, hr, 0, Math.PI * 2);
        }
        tctx.fill();
      } else if (terrain === 'desert') {
        tctx.fillStyle = 'rgba(218, 174, 98, 0.14)';
        tctx.fillRect(minX, minY, bw, bh);

        const stepY = Math.max(3.4, Math.min(6.8, bh * 0.16));
        const stepX = Math.max(4.5, bw / 18);

        tctx.strokeStyle = 'rgba(255, 240, 204, 0.28)';
        tctx.lineWidth = 0.85;
        tctx.beginPath();
        let rowIdx = 0;
        for (let dy = minY + stepY * 0.6; dy < maxY; dy += stepY) {
          rowIdx += 1;
          const phase = detRand(i * 41 + rowIdx, 7) * 6;
          for (let dx = minX; dx <= maxX; dx += stepX) {
            const wy = dy + Math.sin(dx * 0.32 + phase) * 1.15;
            if (dx === minX) tctx.moveTo(dx, wy);
            else tctx.lineTo(dx, wy);
          }
        }
        tctx.stroke();

        tctx.strokeStyle = 'rgba(108, 68, 24, 0.24)';
        tctx.lineWidth = 0.7;
        tctx.beginPath();
        rowIdx = 0;
        for (let dy = minY + stepY * 0.6; dy < maxY; dy += stepY) {
          rowIdx += 1;
          const phase = detRand(i * 41 + rowIdx, 7) * 6;
          for (let dx = minX; dx <= maxX; dx += stepX) {
            const wy = dy + 0.85 + Math.sin(dx * 0.32 + phase) * 1.15;
            if (dx === minX) tctx.moveTo(dx, wy);
            else tctx.lineTo(dx, wy);
          }
        }
        tctx.stroke();
      } else if (terrain === 'tundra') {
        tctx.fillStyle = 'rgba(216, 240, 255, 0.25)';
        tctx.fillRect(minX, minY, bw, bh);

        const floeCount = Math.max(6, Math.min(24, Math.round(Math.sqrt(areaApprox) * 1.4)));
        const floes = [];
        const len = Math.max(2.5, Math.min(9.0, Math.sqrt(areaApprox) * 0.17));
        for (let k = 0; k < floeCount; k++) {
          const fx = minX + detRand(i * 73 + k, 13) * bw;
          const fy = minY + detRand(i * 73 + k, 31) * bh;
          const ang = (detRand(i * 73 + k, 47) - 0.5) * 0.9;
          floes.push({ fx, fy, ex: fx + Math.cos(ang) * len, ey: fy + Math.sin(ang) * len });
        }

        tctx.strokeStyle = 'rgba(255, 255, 255, 0.46)';
        tctx.lineWidth = 0.9;
        tctx.beginPath();
        for (let k = 0; k < floes.length; k++) {
          tctx.moveTo(floes[k].fx, floes[k].fy);
          tctx.lineTo(floes[k].ex, floes[k].ey);
        }
        tctx.stroke();

        tctx.strokeStyle = 'rgba(46, 92, 138, 0.28)';
        tctx.lineWidth = 0.65;
        tctx.beginPath();
        for (let k = 0; k < floes.length; k++) {
          tctx.moveTo(floes[k].fx + 0.55, floes[k].fy + 0.65);
          tctx.lineTo(floes[k].ex + 0.55, floes[k].ey + 0.65);
        }
        tctx.stroke();
      } else if (terrain === 'urban') {
        tctx.strokeStyle = 'rgba(8, 12, 22, 0.14)';
        tctx.lineWidth = 1.2;
        tctx.stroke();

        const step = Math.max(2.6, Math.min(4.6, Math.min(bw, bh) * 0.24));
        tctx.strokeStyle = 'rgba(255, 242, 210, 0.12)';
        tctx.lineWidth = 0.45;
        tctx.beginPath();
        for (let gx = minX; gx <= maxX; gx += step) {
          tctx.moveTo(gx, minY);
          tctx.lineTo(gx, maxY);
        }
        for (let gy = minY; gy <= maxY; gy += step) {
          tctx.moveTo(minX, gy);
          tctx.lineTo(maxX, gy);
        }
        tctx.stroke();
      } else {
        tctx.strokeStyle = 'rgba(8, 14, 24, 0.11)';
        tctx.lineWidth = 1.1;
        tctx.stroke();

        const stepY = Math.max(4.4, Math.min(9.5, bh * 0.25));
        const stepX = Math.max(6, bw / 14);
        tctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
        tctx.lineWidth = 0.55;
        tctx.beginPath();
        let row = 0;
        for (let cy = minY + stepY; cy < maxY - stepY * 0.4; cy += stepY) {
          row += 1;
          const ph = detRand(i * 19 + row, 5) * 4;
          for (let cx = minX; cx <= maxX; cx += stepX) {
            const wy = cy + Math.sin(cx * 0.18 + ph) * 0.9;
            if (cx === minX) tctx.moveTo(cx, wy);
            else tctx.lineTo(cx, wy);
          }
        }
        tctx.stroke();
      }

      tctx.restore();
    }

    tctx.restore();
    this._terrainCacheKey = key;
    return this.terrainCanvas;
  }

  ensureRoutingTopology() {
    if (!this._routingTopoCache) {
      this._routingTopoCache = getRoutingTopology(this.decodedTopology);
    }
    return this._routingTopoCache;
  }

  _scheduleRoutingWarmup() {
    if (this._routingTopoCache || this._routeWarmTimer || this._routeIdleId !== null) return;
    const run = () => {
      this._routeWarmTimer = null;
      this._routeIdleId = null;
      if (this.isRenderSuspended || !this.glEngine) return;
      this.ensureRoutingTopology();
      this._glRouteWatchKey = '';
      this._glSceneEpoch += 1;
      this.scheduleDraw();
    };
    if (typeof requestIdleCallback === 'function') {
      this._routeIdleId = requestIdleCallback(run, { timeout: 600 });
    } else {
      this._routeWarmTimer = setTimeout(run, 80);
    }
  }

  getNeighborCountryIds() {
    const state = this.state;
    const playerId = state?.playerCountryId;
    const provs = state?.provinces;
    if (!playerId || !Array.isArray(provs)) return this._neighborCountryIds;
    const cacheKey = `${playerId}|${this.fogRevision}`;
    if (this._neighborCacheKey === cacheKey) return this._neighborCountryIds;

    this._neighborCacheKey = cacheKey;
    const neighbors = new Set();
    for (let i = 0; i < this.landBorderPairs.length; i++) {
      const [gA, gB] = this.landBorderPairs[i];
      const pA = provs[gA];
      const pB = provs[gB];
      if (!pA || !pB) continue;
      const ctrlA = pA.occupiedBy || pA.ownerId;
      const ctrlB = pB.occupiedBy || pB.ownerId;
      if (ctrlA === playerId && ctrlB && ctrlB !== playerId) neighbors.add(ctrlB);
      if (ctrlB === playerId && ctrlA && ctrlA !== playerId) neighbors.add(ctrlA);
      if (pA.ownerId === playerId && pB.ownerId && pB.ownerId !== playerId) neighbors.add(pB.ownerId);
      if (pB.ownerId === playerId && pA.ownerId && pA.ownerId !== playerId) neighbors.add(pA.ownerId);
    }
    this._neighborCountryIds = neighbors;
    return neighbors;
  }

  setTickDuration(ms) {
    const nextMs = Math.max(400, Number(ms) || 3000);
    const now = performance.now();
    for (const vs of this.unitVisualState.values()) {
      const curDisp = this.getInterpolatedKm(vs, now);
      vs.fromKm = curDisp;
      vs.animStartMs = now;
      vs.animDurMs = nextMs;
    }
    this.tickDurationMs = nextMs;
  }

  _hashStr32(h, s) {
    if (!s) return h;
    for (let i = 0; i < s.length; i++) {
      h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    }
    return h;
  }

  _computeGlSyncVisualKey(modeId, setting, reach, isLight) {
    const paletteId = setting.paletteId || '';
    const subFilter = setting.subFilter || 'ALL';
    const reachKey = reach ? `${reach.unit?.id ?? ''}|${this.reachableCacheKey || ''}` : '';
    const selKey = modeId === 'diplomatic' ? (this.selectedProvIdx ?? '') : '';
    const lookupKey = `${this._stateSyncSeq}|${modeId}|${paletteId}|${subFilter}|${isLight ? 1 : 0}|${selKey}|${reachKey}`;
    if (this._glVisualLookupKey === lookupKey && this._cachedGlVisualKey) {
      return this._cachedGlVisualKey;
    }

    const provs = this.state?.provinces || [];
    const campId = this.state?.campaign?.id || '';
    let h = 2166136261;

    for (let i = 0; i < provs.length; i++) {
      const p = provs[i];
      if (!p) continue;
      h = Math.imul(h ^ (i + 1) ^ (p.inTheater === false ? 0 : 128), 16777619);
      h = this._hashStr32(h, p.ownerId);
      if (p.occupiedBy) {
        h = Math.imul(h ^ 47, 16777619);
        h = this._hashStr32(h, p.occupiedBy);
      }
      const occProg = p.occupationProgress || 0;
      if (occProg > 0 && occProg < 100) {
        h = Math.imul(h ^ (Math.round(occProg * 2) + 1024), 16777619);
        if (p.occupationAttackerId) h = this._hashStr32(h, p.occupationAttackerId);
      }
      if (modeId === 'administrative' && paletteId === 'efficiency') {
        h = Math.imul(h ^ (Math.round(p.popEffects?.adminPct ?? 0) + 4096), 16777619);
      } else if (modeId === 'administrative' && paletteId === 'infra') {
        h = Math.imul(h ^ ((p.infraLevel || 1) + 8192), 16777619);
      } else if (modeId === 'economic') {
        h = Math.imul(h ^ (Math.round((p.wealth ?? 1) * 50) + 8192), 16777619);
      } else if (modeId === 'industrial') {
        h = Math.imul(h ^ ((p.industrialIndex ?? 0) + 16384), 16777619);
      } else if (modeId === 'military') {
        h = Math.imul(h ^ ((p.troops ?? 0) + 32768), 16777619);
      } else if (modeId === 'population') {
        h = Math.imul(h ^ (Math.round((p.population || 0) * 0.05) + 65536), 16777619);
      }
    }

    let diploKey = '';
    if (modeId === 'diplomatic') {
      const refId =
        this.selectedProvIdx !== null
          ? provs[this.selectedProvIdx]?.ownerId
          : this.state?.playerCountryId;
      let dh = 2166136261;
      const diplo = this.state?.diplomacy || {};
      for (const k in diplo) {
        const r = diplo[k];
        if (!r || (r.a !== refId && r.b !== refId)) continue;
        const code = (r.war ? 1 : 0) | (r.embargo ? 2 : 0) | (r.trade ? 4 : 0) | (r.pact === 'alliance' ? 8 : r.pact === 'defensive' ? 16 : 0) | ((r.relation <= -60 ? 32 : r.relation >= 60 ? 64 : 0));
        if (code) {
          dh = this._hashStr32(dh, k);
          dh = Math.imul(dh ^ code, 16777619);
        }
      }
      diploKey = `|${refId || ''}|${dh >>> 0}|${this.selectedProvIdx ?? ''}`;
    }

    const computedKey = `${modeId}|${paletteId}|${subFilter}|${isLight ? 1 : 0}|${campId}|${h >>> 0}${diploKey}|${reachKey}`;
    this._glVisualLookupKey = lookupKey;
    this._cachedGlVisualKey = computedKey;
    return computedKey;
  }

  computeFogStateParts(simState) {
    if (!simState) return { staticSig: '', unitSig: '', structSig: '', provOwnerSig: '', routeStateSig: '', fullSig: '' };
    const playerId = simState.playerCountryId || '';
    const campId = simState.campaign?.id || 'world';
    const year = simState.year || 1900;
    const eraBracket = year >= 2000 ? 5 : year >= 1980 ? 4 : year >= 1950 ? 3 : year >= 1936 ? 2 : year >= 1914 ? 1 : 0;

    const sharedIds = new Set();
    sharedIds.add(playerId);
    const countries = simState.countries || {};
    const viewer = countries[playerId];
    if (viewer?.overlordId && countries[viewer.overlordId]) sharedIds.add(viewer.overlordId);
    for (const cid in countries) {
      const c = countries[cid];
      if (c && c.overlordId === playerId) sharedIds.add(cid);
    }

    let dipHash = 2166136261;
    let routeDipHash = 2166136261;
    const diplo = simState.diplomacy || {};
    for (const k in diplo) {
      const r = diplo[k];
      if (!r) continue;
      if (r.war || r.pact || r.militaryAccess) {
        routeDipHash = this._hashStr32(routeDipHash, k);
        routeDipHash = Math.imul(routeDipHash ^ ((r.war ? 1 : 0) | (r.militaryAccess ? 2 : 0)), 16777619);
        if (r.pact) routeDipHash = this._hashStr32(routeDipHash, r.pact);
      }
      if (r.a !== playerId && r.b !== playerId) continue;
      if (r.pact === 'alliance' && !r.war) {
        const other = r.a === playerId ? r.b : r.a;
        sharedIds.add(other);
        dipHash = Math.imul(dipHash ^ 2, 16777619);
        dipHash = this._hashStr32(dipHash, other);
      } else if (r.war) {
        const other = r.a === playerId ? r.b : r.a;
        dipHash = Math.imul(dipHash ^ 1, 16777619);
        dipHash = this._hashStr32(dipHash, other);
      }
    }

    const provs = simState.provinces || [];
    let provHash = 2166136261;
    let structHash = 2166136261;
    let provOwnerHash = 2166136261;
    for (let i = 0; i < provs.length; i++) {
      const p = provs[i];
      if (!p) continue;
      const own = sharedIds.has(p.ownerId);
      const occ = p.occupiedBy && sharedIds.has(p.occupiedBy);
      if (own || occ || p.inTheater === false) {
        provHash = Math.imul(provHash ^ ((i + 1) | (own ? 2048 : 0) | (occ ? 4096 : 0) | (p.inTheater === false ? 8192 : 0)), 16777619);
      }
      provOwnerHash = Math.imul(provOwnerHash ^ ((i + 1) | (p.inTheater === false ? 0 : 2048)), 16777619);
      provOwnerHash = this._hashStr32(provOwnerHash, p.ownerId);

      const fac = p.factories;
      const facSum = fac ? (fac.steel || 0) + (fac.consumer_goods || 0) + (fac.machinery || 0) + (fac.armaments || 0) : 0;
      const sBits = ((p.infraLevel || 1) & 15) | ((facSum & 63) << 4) | (p.isCapital ? 1024 : 0);
      structHash = Math.imul(structHash ^ sBits ^ (i << 11), 16777619);
    }

    const units = simState.units || [];
    let unitSigCount = 0;
    let unitHash = 2166136261;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u || (u.strengthExact ?? u.strength ?? 0) <= 0) continue;
      if (sharedIds.has(u.ownerId)) {
        unitSigCount += 1;
        const qlon = Math.round((u.lon || 0) * 20);
        const qlat = Math.round((u.lat || 0) * 20);
        unitHash = Math.imul(unitHash ^ (u.provIdx ?? 0) ^ (qlon << 7) ^ (qlat << 15) ^ (u.moving ? 131 : 17), 16777619);
      }
    }

    const staticSig = `${campId}|${playerId}|${provHash >>> 0}|${dipHash >>> 0}`;
    const unitSig = `${eraBracket}|${unitSigCount}|${unitHash >>> 0}`;
    const structSig = `${structHash >>> 0}`;
    const provOwnerSig = `${campId}|${provOwnerHash >>> 0}`;
    const routeStateSig = `${playerId}|${provOwnerSig}|${routeDipHash >>> 0}`;
    return { staticSig, unitSig, structSig, provOwnerSig, routeStateSig, fullSig: `${staticSig}|${unitSig}` };
  }

  computeFogStateSignature(simState) {
    return this.computeFogStateParts(simState).fullSig;
  }

  setState(simState) {
    const now = performance.now();
    this.state = simState;
    this._stateSyncSeq = (this._stateSyncSeq || 0) + 1;
    if (!simState) this.reachableCacheKey = null;
    this.hoverPreviewKey = null;
    this.hoverPreviewPlan = null;
    const fogParts = this.computeFogStateParts(simState);
    this._overlayStructSig = fogParts.structSig;
    this._overlayOwnershipSig = fogParts.provOwnerSig;
    this._routeStateSig = fogParts.routeStateSig;
    if (fogParts.staticSig !== this._staticFogMaskSig) {
      this._staticFogMaskSig = fogParts.staticSig;
    }
    if (fogParts.fullSig !== this._fogStateSig) {
      this._fogStateSig = fogParts.fullSig;
      this.fogRevision += 1;
    }

    if (simState && Array.isArray(simState.units)) {
      const aliveIds = this._aliveUnitIdsSet;
      aliveIds.clear();
      for (let ui = 0; ui < simState.units.length; ui++) {
        const u = simState.units[ui];
        if (!u) continue;
        aliveIds.add(u.id);
        if (u.moving && Array.isArray(u.route) && u.route.length > 0) {
          const sIdx = u.segIdx || 0;
          let routePrefix = this.routeDistancePrefixCache.get(u.route);
          if (!routePrefix) {
            routePrefix = new Float64Array(u.route.length + 1);
            for (let s = 0; s < u.route.length; s++) {
              routePrefix[s + 1] = routePrefix[s] + (u.route[s].distKm || 0);
            }
            this.routeDistancePrefixCache.set(u.route, routePrefix);
          }
          const completedSegments = Math.min(u.route.length, Math.max(0, Math.ceil(sIdx)));
          const traveled = (routePrefix[completedSegments] || 0) + (u.segProgressKm || 0);
          const rId = u.routeId || 0;
          const prev = this.unitVisualState.get(u.id);
          if (prev && prev.routeId === rId) {
            if (traveled > prev.toKm + 0.05) {
              const curDisp = this.getInterpolatedKm(prev, now);
              prev.fromKm = curDisp;
              prev.toKm = traveled;
              prev.animStartMs = now;
              prev.animDurMs = this.tickDurationMs;
            }
            // Keep smooth visual interpolation if delta lags slightly behind displayed pose
          } else {
            this.unitVisualState.set(u.id, {
              routeId: rId,
              fromKm: traveled,
              toKm: traveled,
              animStartMs: now,
              animDurMs: this.tickDurationMs
            });
          }
        } else {
          this.unitVisualState.delete(u.id);
        }
      }
      for (const id of this.unitVisualState.keys()) {
        if (!aliveIds.has(id)) this.unitVisualState.delete(id);
      }
      for (const id of this.unitFacingMem.keys()) {
        if (!aliveIds.has(id)) this.unitFacingMem.delete(id);
      }
    }

    this.scheduleDraw();
  }

  getInterpolatedKm(vs, now) {
    if (!vs || vs.animDurMs <= 0) return vs ? vs.toKm : 0;
    const t = Math.max(0, Math.min(1, (now - vs.animStartMs) / vs.animDurMs));
    return vs.fromKm + (vs.toKm - vs.fromKm) * t;
  }

  setConfig(mapConfig) {
    this.mapConfig = mapConfig;
    this._glStateDirty = true;
    this._staticOverlayKey = '';
    this.scheduleDraw();
  }

  setSelectedProvince(provIdx, iconId = null) {
    this.selectedProvIdx = provIdx;
    this.selectedIconId = iconId;
    if ((this.mapConfig?.activeMode || 'political') === 'diplomatic') {
      this._glStateDirty = true;
    }
    this._staticOverlayKey = '';
    this.scheduleDraw();
  }

  setSelectedUnit(unitOrIds = null) {
    if (Array.isArray(unitOrIds)) {
      this.selectedUnitIds = new Set(unitOrIds.filter(Boolean));
      this.selectedUnitId = unitOrIds.find(Boolean) || null;
    } else if (unitOrIds) {
      this.selectedUnitIds = new Set([unitOrIds]);
      this.selectedUnitId = unitOrIds;
    } else {
      this.selectedUnitIds.clear();
      this.selectedUnitId = null;
    }
    this.scheduleDraw();
  }

  setMoveOrderUnit(unitOrIds = null) {
    if (Array.isArray(unitOrIds)) {
      this.moveOrderUnitIds = new Set(unitOrIds.filter(Boolean));
      this.moveOrderUnitId = unitOrIds.find(Boolean) || null;
    } else if (unitOrIds) {
      this.moveOrderUnitIds = new Set([unitOrIds]);
      this.moveOrderUnitId = unitOrIds;
    } else {
      this.moveOrderUnitIds.clear();
      this.moveOrderUnitId = null;
    }
    this.reachableCacheKey = null;
    this.hoverPreviewKey = null;
    this.hoverPreviewPlan = null;
    if (!this.moveOrderUnitId) this.reachableInfo = null;
    this.canvas.style.cursor = this.moveOrderUnitId ? 'crosshair' : 'grab';
    this._glStateDirty = true;
    this.scheduleDraw();
  }

  getHoverRoutePreview(unit, destProvIdx) {
    if (!unit || !this.state || destProvIdx === null || destProvIdx === undefined) return null;
    if (unit.domain !== 'land' && unit.domain !== 'air') return null;
    if (destProvIdx === unit.provIdx && !unit.moving && isAtProvinceCenter(unit, destProvIdx, 8)) return null;
    const pose = unit.moving ? this.sampleUnitVisualPose(unit, performance.now()) : null;
    const pLon = pose ? pose.lon : unit.lon;
    const pLat = pose ? pose.lat : unit.lat;
    const key = `${unit.id}_${destProvIdx}_${unit.routeId || 0}_${pose ? pose.segIdx : (unit.segIdx || 0)}_${Math.round((pLon || 0) * 10)}_${Math.round((pLat || 0) * 10)}_${this.state._unitsRev || 0}_${this.state.year || 1900}`;
    if (this.hoverPreviewKey === key) return this.hoverPreviewPlan;
    this.ensureRoutingTopology();
    const probeUnit = pose
      ? { ...unit, lon: pose.lon, lat: pose.lat, segIdx: pose.segIdx, segProgressKm: pose.segProgressKm }
      : unit;
    const plan = findUnitPath(probeUnit, destProvIdx, this.state, null);
    this.hoverPreviewKey = key;
    this.hoverPreviewPlan = plan && plan.ok ? plan : null;
    return this.hoverPreviewPlan;
  }

  setSelectedBattle(battleId = null) {
    this.selectedBattleId = battleId;
    this.scheduleDraw();
  }

  getSelectedUnitReachability() {
    if (!this.moveOrderUnitId || !this.state || !Array.isArray(this.state.units)) return null;
    const unit = this.state.units.find((u) => u.id === this.moveOrderUnitId);
    if (!unit || unit.ownerId !== this.state.playerCountryId) return null;
    if (unit.battleId || unit.retreating) return null;
    const key = `${unit.id}_${unit.provIdx}_${unit.moving ? 'm' : 's'}_${Math.round((unit.lon || 0) * 2)}_${Math.round((unit.lat || 0) * 2)}_${this.state.year || 1900}_${this._routeStateSig || ''}`;
    if (this.reachableCacheKey === key && this.reachableInfo) {
      return this.reachableInfo;
    }
    this.ensureRoutingTopology();
    const res = getReachableProvincesForUnit(unit, this.state);
    this.reachableInfo = { unit, status: res.status, seaComps: res.seaComps };
    this.reachableCacheKey = key;
    return this.reachableInfo;
  }

  getMoveCursorAndStatus(lon, lat, provHit, unitHit) {
    const selUnit = this.moveOrderUnitId ? this.state?.units?.find((u) => u.id === this.moveOrderUnitId) : null;
    if (selUnit && selUnit.ownerId === this.state?.playerCountryId) {
      if (unitHit && unitHit.ownerId !== this.state.playerCountryId) {
        return {
          cursor: 'pointer',
          hint: `Clique: ver ${unitHit.name} · Clique no território ou botão direito para atacar`,
          allowed: true
        };
      }
      if (unitHit && unitHit.ownerId === this.state.playerCountryId && !this.moveOrderUnitIds.has(unitHit.id)) {
        return { cursor: 'pointer', hint: `Clique: selecionar ${unitHit.name} · Segurar 2s: detalhes`, allowed: true };
      }
      if (unitHit && this.moveOrderUnitIds.has(unitHit.id)) {
        return { cursor: 'pointer', hint: 'Clique: desmarcar · 2× clique: categoria · Segurar 2s: detalhes', allowed: true };
      }
      if (selUnit.battleId) {
        return { cursor: 'not-allowed', hint: '✕ Em combate: use "Recuar" para sair da batalha', allowed: false };
      }
      if (selUnit.retreating) {
        return { cursor: 'not-allowed', hint: '✕ Em retirada (moral 0%): aguarde chegar à província própria', allowed: false };
      }
    }
    const reach = this.getSelectedUnitReachability();
    if (!reach) return { cursor: 'crosshair', hint: null, allowed: false };
    const { unit, status, seaComps } = reach;

    if (provHit === null) {
      if (unit.domain === 'naval') {
        const wc = getWaterCompAtLonLat(lon, lat);
        if (wc !== -1 && seaComps && seaComps.has(wc)) {
          return { cursor: 'crosshair', hint: '✓ Clique para navegar até este ponto no mar', allowed: true };
        }
        return { cursor: 'not-allowed', hint: '✕ Águas sem conexão marítima com esta frota', allowed: false };
      }
      if (unit.domain === 'land') {
        return { cursor: 'not-allowed', hint: '✕ Unidades terrestres só marcham em terra firme', allowed: false };
      }
      return { cursor: 'not-allowed', hint: '✕ Unidades aéreas precisam pousar em uma província', allowed: false };
    }

    const p = this.state.provinces?.[provHit];
    if (!p) return { cursor: 'not-allowed', hint: null, allowed: false };
    const code = status[provHit] || 0;
    const access = getProvinceAccessStatus(unit.ownerId, p.ownerId, this.state);

    if (code > 0) {
      if (provHit === unit.provIdx && !unit.moving && isAtProvinceCenter(unit, provHit, 8)) {
        return { cursor: 'default', hint: 'A unidade já está posicionada aqui', allowed: false };
      }
      let etaSuffix = '';
      if (unit.domain === 'land') {
        const plan = this.getHoverRoutePreview(unit, provHit);
        if (plan && plan.ok) {
          etaSuffix = ` · ~${plan.totalDays}d · ${plan.totalKm.toLocaleString('pt-BR')} km`;
        }
      }
      const verb = unit.domain === 'naval' ? 'atracar' : unit.domain === 'air' ? 'voar' : 'marchar';
      if (code === 1) return { cursor: 'crosshair', hint: `✓ Clique para ${verb} (Seu território)${etaSuffix}`, allowed: true };
      if (code === 2) return { cursor: 'crosshair', hint: `✓ Clique para ${verb} (Território aliado)${etaSuffix}`, allowed: true };
      if (code === 3) return { cursor: 'crosshair', hint: `⚔ Clique para atacar (Em guerra)${etaSuffix}`, allowed: true };
      return { cursor: 'crosshair', hint: `✓ Clique para ${verb} (Acesso militar)${etaSuffix}`, allowed: true };
    }

    if (unit.domain === 'naval' && !isProvinceNavigableCoastal(provHit)) {
      return { cursor: 'not-allowed', hint: '✕ Sem litoral: navios só navegam no mar', allowed: false };
    }
    if (access === 'blocked') {
      return { cursor: 'not-allowed', hint: '✕ Território fechado (somente próprio, aliado ou em guerra)', allowed: false };
    }
    if (unit.domain === 'land') {
      return { cursor: 'not-allowed', hint: '✕ Sem rota terrestre contínua até este território', allowed: false };
    }
    if (unit.domain === 'naval') {
      return { cursor: 'not-allowed', hint: '✕ Mar fechado: sem conexão oceânica', allowed: false };
    }
    return { cursor: 'not-allowed', hint: '✕ Fora do alcance operacional aéreo', allowed: false };
  }

  sampleUnitVisualPose(u, time) {
    if (!u.moving || !Array.isArray(u.route) || u.route.length === 0) {
      return {
        lon: u.lon,
        lat: u.lat,
        segIdx: 0,
        segProgressKm: 0,
        headingInfo: this.getUnitHeadingInfo(u)
      };
    }

    const vs = this.unitVisualState.get(u.id);
    if (!vs || vs.routeId !== (u.routeId || 0)) {
      return {
        lon: u.lon,
        lat: u.lat,
        segIdx: u.segIdx || 0,
        segProgressKm: u.segProgressKm || 0,
        headingInfo: this.getUnitHeadingInfo(u)
      };
    }

    const targetKm = this.getInterpolatedKm(vs, time);
    let acc = 0;
    let segIdx = 0;
    let segProgressKm = 0;
    let lon = u.lon;
    let lat = u.lat;
    let activeSeg = u.route[u.route.length - 1];

    for (let s = 0; s < u.route.length; s++) {
      const seg = u.route[s];
      const d = Math.max(0.01, seg.distKm || 1);
      if (acc + d >= targetKm || s === u.route.length - 1) {
        segProgressKm = Math.max(0, Math.min(d, targetKm - acc));
        const frac = Math.max(0, Math.min(1, segProgressKm / d));
        const [nLon, nLat] = interpolateRouteMercator(seg.fromLon, seg.fromLat, seg.toLon, seg.toLat, frac);
        lon = nLon;
        lat = nLat;
        segIdx = s;
        activeSeg = seg;
        break;
      }
      acc += d;
    }

    const headingInfo = activeSeg
      ? this.getHeadingFromPoints(activeSeg.fromLon, activeSeg.fromLat, activeSeg.toLon, activeSeg.toLat)
      : this.getUnitHeadingInfo(u);

    return { lon, lat, segIdx, segProgressKm, headingInfo };
  }

  getVisualMoveHints(unitIds) {
    if (!this.state || !Array.isArray(this.state.units) || !Array.isArray(unitIds) || unitIds.length === 0) {
      return null;
    }
    const now = performance.now();
    const hints = {};
    let count = 0;
    for (const id of unitIds) {
      const u = this.state.units.find((x) => x && x.id === id);
      if (!u || !u.moving || !Array.isArray(u.route) || u.route.length === 0) continue;
      const pose = this.sampleUnitVisualPose(u, now);
      hints[id] = {
        routeId: u.routeId || 0,
        segIdx: pose.segIdx,
        segProgressKm: pose.segProgressKm,
        lon: pose.lon,
        lat: pose.lat
      };
      count += 1;
    }
    return count > 0 ? hints : null;
  }

  focusLonLat(lon, lat, minZoom = null) {
    const [wx, wy] = projectLonLat(lon, lat);
    const targetScale = Math.max(this.cam.scale, minZoom || (this.viewW < 640 ? 2.2 : 2.8));
    this.cam.scale = targetScale;
    this.cam.x = this.viewW / 2 - wx * targetScale;
    this.cam.y = this.viewH / 2 - wy * targetScale;
    this.clampCamera();
    this.notifyViewChange();
    this.scheduleDraw();
  }

  getViewMetrics() {
    const [cx, cy] = this.screenToWorld(this.viewW / 2, this.viewH / 2);
    const [lon, lat] = unprojectXY(cx, cy);
    // Earth circumference at equator ~40075 km across WORLD_W * cam.scale pixels
    const cosLat = Math.max(0.25, Math.cos((lat * Math.PI) / 180));
    const kmPerPx = (40075 * cosLat) / (WORLD_W * this.cam.scale);
    return { lon, lat, scale: this.cam.scale, kmPerPx };
  }

  notifyViewChange(immediate = false) {
    if (!this.onViewChange) return;
    const now = performance.now();
    if (immediate || now - this._lastHudNotifyMs >= 100) {
      this._lastHudNotifyMs = now;
      if (this._hudNotifyTimer) {
        clearTimeout(this._hudNotifyTimer);
        this._hudNotifyTimer = null;
      }
      this.onViewChange(this.getViewMetrics());
      return;
    }
    if (!this._hudNotifyTimer) {
      this._hudNotifyTimer = setTimeout(() => {
        this._hudNotifyTimer = null;
        this._lastHudNotifyMs = performance.now();
        if (this.onViewChange) this.onViewChange(this.getViewMetrics());
      }, 100);
    }
  }

  resize() {
    if (typeof document !== 'undefined' && document.hidden) return;
    const parent = this.canvas?.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    if (!rect || rect.width < 16 || rect.height < 16) return;
    this._cachedRect = rect;

    this.isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 900 || /android|iphone|ipad|ipod/i.test(navigator.userAgent || ''));
    const nextDpr = Math.min(this.isMobile ? 1.35 : 1.5, window.devicePixelRatio || 1);
    const nextGlDpr = Math.min(this.isMobile ? 1.15 : 1.25, window.devicePixelRatio || 1);
    const nextViewW = Math.round(rect.width);
    const nextViewH = Math.round(rect.height);
    const nextPxW = Math.round(nextViewW * nextDpr);
    const nextPxH = Math.round(nextViewH * nextDpr);
    const nextGlPxW = Math.round(nextViewW * nextGlDpr);
    const nextGlPxH = Math.round(nextViewH * nextGlDpr);

    const sizeChanged =
      this.canvas.width !== nextPxW ||
      this.canvas.height !== nextPxH ||
      (this.glCanvas && (this.glCanvas.width !== nextGlPxW || this.glCanvas.height !== nextGlPxH)) ||
      this.dpr !== nextDpr ||
      this.glDpr !== nextGlDpr ||
      this.viewW !== nextViewW ||
      this.viewH !== nextViewH;

    this.dpr = nextDpr;
    this.glDpr = nextGlDpr;
    this.viewW = nextViewW;
    this.viewH = nextViewH;

    if (sizeChanged) {
      this.canvas.width = nextPxW;
      this.canvas.height = nextPxH;
      this.canvas.style.width = `${nextViewW}px`;
      this.canvas.style.height = `${nextViewH}px`;
      if (this.glCanvas) {
        this.glCanvas.style.width = `${nextViewW}px`;
        this.glCanvas.style.height = `${nextViewH}px`;
      }
      if (this.glEngine) {
        this.glEngine.resize(nextGlPxW, nextGlPxH);
      }
      this._glSceneEpoch += 1;
      this._lastGlRenderKey = '';
      this.lastFogCamKey = '';
    }

    if (this.cam.scale === 1 && this.cam.x === 0 && this.cam.y === 0) {
      this.resetView();
    } else if (sizeChanged && !this.isRenderSuspended) {
      this.scheduleDraw();
    }
  }

  getActiveBoundsWorld() {
    const camp = this.state?.campaign;
    if (camp?.scope === 'theater' && Array.isArray(camp.bounds) && camp.bounds.length === 4) {
      const [minLon, minLat, maxLon, maxLat] = camp.bounds;
      const [x0, yMax] = projectLonLat(minLon, minLat);
      const [x1, yMin] = projectLonLat(maxLon, maxLat);
      return [
        Math.max(0, Math.min(x0, x1)),
        Math.max(0, Math.min(yMin, yMax)),
        Math.min(WORLD_W, Math.max(x0, x1)),
        Math.min(WORLD_H, Math.max(yMin, yMax))
      ];
    }
    return [0, 0, WORLD_W, WORLD_H];
  }

  resetView() {
    const [bx0, by0, bx1, by1] = this.getActiveBoundsWorld();
    const bw = Math.max(80, bx1 - bx0);
    const bh = Math.max(60, by1 - by0);
    const isTheater = this.state?.campaign?.scope === 'theater';
    const scaleX = (this.viewW * (isTheater ? 0.92 : 0.96)) / bw;
    const scaleY = (this.viewH * (isTheater ? 0.88 : 0.94)) / bh;
    this.cam.scale = isTheater
      ? Math.max(0.5, Math.min(12, Math.min(scaleX, scaleY)))
      : this.viewW < 640
        ? Math.max(scaleX * 1.45, scaleY * 0.72)
        : Math.min(scaleX, scaleY);
    const cx = (bx0 + bx1) / 2;
    const cy = (by0 + by1) / 2;
    this.cam.x = this.viewW / 2 - cx * this.cam.scale;
    this.cam.y = this.viewH / 2 - cy * this.cam.scale;
    this.clampCamera();
    this.notifyViewChange();
    this.scheduleDraw();
  }

  zoomBy(factor, cx = this.viewW / 2, cy = this.viewH / 2) {
    if (this.activeProvinceMenuIdx !== null) {
      this.activeProvinceMenuIdx = null;
      this.activeProvinceMenuPinned = false;
    }
    const [bx0, by0, bx1, by1] = this.getActiveBoundsWorld();
    const bw = Math.max(80, bx1 - bx0);
    const bh = Math.max(60, by1 - by0);
    // Aproximação progressiva estilo mapa online, com teto alto para revelar
    // províncias pequenas e detalhes de fronteira.
    const minScale = Math.min(this.viewW / bw, this.viewH / bh) * 0.90;
    const maxScale = 1000;
    const nextScale = Math.max(minScale, Math.min(maxScale, this.cam.scale * factor));
    const ratio = nextScale / this.cam.scale;
    this.cam.x = cx - (cx - this.cam.x) * ratio;
    this.cam.y = cy - (cy - this.cam.y) * ratio;
    this.cam.scale = nextScale;
    this.clampCamera();
    this.notifyViewChange();
    this.scheduleDraw();
  }

  focusProvince(provIdx, minZoom = null) {
    const g = this.geom[provIdx];
    if (!g) return;
    const [wx, wy] = g.centerXY;
    const targetScale = Math.max(this.cam.scale, minZoom || (this.viewW < 640 ? 3.6 : 4.2));
    this.cam.scale = targetScale;
    this.cam.x = this.viewW / 2 - wx * targetScale;
    this.cam.y = this.viewH / 2 - wy * targetScale;
    this.clampCamera();
    this.notifyViewChange();
    this.scheduleDraw();
  }

  getMapFrameScreenRect() {
    const [bx0, by0, bx1, by1] = this.getActiveBoundsWorld();
    const x0 = bx0 * this.cam.scale + this.cam.x;
    const y0 = by0 * this.cam.scale + this.cam.y;
    const x1 = bx1 * this.cam.scale + this.cam.x;
    const y1 = by1 * this.cam.scale + this.cam.y;
    return {
      x: x0,
      y: y0,
      w: Math.max(40, x1 - x0),
      h: Math.max(40, y1 - y0),
      isTheater: this.state?.campaign?.scope === 'theater'
    };
  }

  clampCamera() {
    const [bx0, by0, bx1, by1] = this.getActiveBoundsWorld();
    const isTheater = this.state?.campaign?.scope === 'theater';
    const padX = isTheater ? Math.min(this.viewW * 0.12, 72) : Math.min(this.viewW * 0.25, 160);
    const padY = isTheater ? Math.min(this.viewH * 0.12, 60) : Math.min(this.viewH * 0.22, 120);
    const leftEdge = bx0 * this.cam.scale;
    const rightEdge = bx1 * this.cam.scale;
    const topEdge = by0 * this.cam.scale;
    const bottomEdge = by1 * this.cam.scale;
    const spanX = rightEdge - leftEdge;
    const spanY = bottomEdge - topEdge;
    if (spanX + padX * 2 <= this.viewW) {
      this.cam.x = this.viewW / 2 - (leftEdge + rightEdge) / 2;
    } else {
      const maxX = padX - leftEdge;
      const minX = this.viewW - padX - rightEdge;
      this.cam.x = Math.min(maxX, Math.max(minX, this.cam.x));
    }
    if (spanY + padY * 2 <= this.viewH) {
      this.cam.y = this.viewH / 2 - (topEdge + bottomEdge) / 2;
    } else {
      const maxY = padY - topEdge;
      const minY = this.viewH - padY - bottomEdge;
      this.cam.y = Math.min(maxY, Math.max(minY, this.cam.y));
    }
  }

  screenToWorld(sx, sy) {
    return [(sx - this.cam.x) / this.cam.scale, (sy - this.cam.y) / this.cam.scale];
  }

  hitTestIcon(sx, sy) {
    for (let i = this.renderedIcons.length - 1; i >= 0; i--) {
      const ic = this.renderedIcons[i];
      if (Math.hypot(ic.sx - sx, ic.sy - sy) <= ic.radius + 5) {
        return ic;
      }
    }
    return null;
  }

  hitTestUnit(sx, sy) {
    for (let i = this.renderedUnits.length - 1; i >= 0; i--) {
      const ru = this.renderedUnits[i];
      const dx = sx - ru.sx;
      const dy = sy - ru.sy;
      if (ru.isDot) {
        if (Math.hypot(dx, dy) <= (ru.radius || 7)) return ru.unit;
        continue;
      }
      const halfW = ru.width ? ru.width / 2 + 6 : 20;
      const top = ru.hitTop ?? 32;
      const bottom = ru.hitBottom ?? 20;
      if (Math.abs(dx) <= halfW && dy >= -top && dy <= bottom) {
        return ru.unit;
      }
    }
    return null;
  }

  hitTestBattle(sx, sy) {
    for (let i = (this.renderedBattles || []).length - 1; i >= 0; i--) {
      const rb = this.renderedBattles[i];
      if (Math.hypot(sx - rb.sx, sy - rb.sy) <= rb.radius + 5) {
        return rb.battle;
      }
    }
    return null;
  }

  hitTestLonLat(lon, lat) {
    const grid = this._provSpatialGrid;
    if (grid && Number.isFinite(lon) && Number.isFinite(lat)) {
      const c = Math.max(0, Math.min(this._hitGridCols - 1, Math.floor(((lon + 180) / 360) * this._hitGridCols)));
      const r = Math.max(0, Math.min(this._hitGridRows - 1, Math.floor(((lat + 90) / 180) * this._hitGridRows)));
      const bucket = grid[r * this._hitGridCols + c];
      for (let bi = bucket.length - 1; bi >= 0; bi--) {
        const i = bucket[bi];
        const g = this.geom[i];
        if (!g || !g.bbox) continue;
        const [minLon, minLat, maxLon, maxLat] = g.bbox;
        if (lon < minLon - 0.05 || lon > maxLon + 0.05 || lat < minLat - 0.05 || lat > maxLat + 0.05) continue;
        let inside = false;
        const rings = g.ringsLonLat;
        for (let ri = 0; ri < rings.length; ri++) {
          if (pointInRing(lon, lat, rings[ri])) inside = !inside;
        }
        if (inside) return i;
      }
      return null;
    }
    for (let i = this.geom.length - 1; i >= 0; i--) {
      const g = this.geom[i];
      if (!g.bbox) continue;
      const [minLon, minLat, maxLon, maxLat] = g.bbox;
      if (lon < minLon - 0.05 || lon > maxLon + 0.05 || lat < minLat - 0.05 || lat > maxLat + 0.05) continue;
      let inside = false;
      for (const ring of g.ringsLonLat) {
        if (pointInRing(lon, lat, ring)) inside = !inside;
      }
      if (inside) return i;
    }
    return null;
  }

  hitTestProvince(sx, sy) {
    const [wx, wy] = this.screenToWorld(sx, sy);
    const [lon, lat] = unprojectXY(wx, wy);

    const exact = this.hitTestLonLat(lon, lat);
    if (exact !== null) {
      if (this.state?.provinces?.[exact]?.inTheater === false) return null;
      return exact;
    }

    let bestIdx = null;
    let bestDist = 14;
    for (let i = 0; i < this.geom.length; i++) {
      if (this.state?.provinces?.[i]?.inTheater === false) continue;
      const [cx, cy] = this.geom[i].centerXY;
      const scx = cx * this.cam.scale + this.cam.x;
      const scy = cy * this.cam.scale + this.cam.y;
      const d = Math.hypot(scx - sx, scy - sy);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  cancelHoldTimer() {
    if (this.holdTimer) {
      clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
    if (this.holdState) {
      this.holdState = null;
      this.scheduleDraw();
    }
  }

  bindEvents() {
    const canvas = this.canvas;

    canvas.addEventListener('pointerdown', (e) => {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore on synthetic events or restricted WebViews
      }
      const rect = canvas.getBoundingClientRect();
      this._cachedRect = rect;
      const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.pointers.set(e.pointerId, pt);
      this.cancelHoldTimer();
      if (this.pointers.size === 1) {
        this._clearDragVisualTransform();
        this._dragVisualBaseCam = { x: this.cam.x, y: this.cam.y, scale: this.cam.scale };
        this.dragMoved = false;
        this.lastDrag = pt;
        if (e.button !== 2) {
          const battleHit = this.hitTestBattle(pt.x, pt.y);
          const unitHit = battleHit ? null : this.hitTestUnit(pt.x, pt.y);
          if (unitHit && unitHit.ownerId === this.state?.playerCountryId) {
            const holdInfo = {
              pointerId: e.pointerId,
              unitId: unitHit.id,
              sx: pt.x,
              sy: pt.y,
              startMs: performance.now(),
              triggered: false
            };
            this.holdState = holdInfo;
            this.holdTimer = setTimeout(() => {
              this.holdTimer = null;
              if (!this.holdState || this.holdState.pointerId !== holdInfo.pointerId || this.dragMoved) return;
              this.holdState.triggered = true;
              const liveUnit = this.state?.units?.find((u) => u.id === holdInfo.unitId) || unitHit;
              this.scheduleDraw();
              if (this.onInspectUnit && liveUnit) {
                this.onInspectUnit(liveUnit);
              }
            }, this.HOLD_DURATION_MS);
            this.scheduleDraw({ passive: true });
          }
        }
      } else if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const rect = this._cachedRect || (this._cachedRect = canvas.getBoundingClientRect());
      const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };

      if (this.pointers.has(e.pointerId)) {
        this.pointers.set(e.pointerId, pt);

        if (this.pointers.size === 2) {
          this.cancelHoldTimer();
          if (this.activeProvinceMenuIdx !== null) {
            this.activeProvinceMenuIdx = null;
            this.activeProvinceMenuPinned = false;
          }
          const pts = Array.from(this.pointers.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const midX = (pts[0].x + pts[1].x) / 2;
          const midY = (pts[0].y + pts[1].y) / 2;
          this.dragMoved = true;
          this.isCameraDragging = true;
          this._applyDragVisualTransform();
          if (this.lastPinchDist && dist > 0) {
            this.zoomBy(dist / this.lastPinchDist, midX, midY);
          }
          this.lastPinchDist = dist;
          this._applyDragVisualTransform();
          return;
        }

        if (this.pointers.size === 1 && this.lastDrag) {
          const dx = pt.x - this.lastDrag.x;
          const dy = pt.y - this.lastDrag.y;
          if (Math.hypot(dx, dy) > 4) {
            this.dragMoved = true;
            this.isCameraDragging = true;
            this._dragVisualActive = true;
            this.cancelHoldTimer();
            if (this.activeProvinceMenuIdx !== null) {
              this.activeProvinceMenuIdx = null;
              this.activeProvinceMenuPinned = false;
            }
          } else if (this.holdState && Math.hypot(pt.x - this.holdState.sx, pt.y - this.holdState.sy) > 8) {
            this.dragMoved = true;
            this.cancelHoldTimer();
          }
          this.cam.x += dx;
          this.cam.y += dy;
          this.clampCamera();
          this.lastDrag = pt;
          if (this.isCameraDragging) this._applyDragVisualTransform();
          this.notifyViewChange();
          return;
        }
      }

      if (e.pointerType === 'mouse' && this.pointers.size === 0) {
        const nowMs = performance.now();
        const moveDist = Math.hypot(pt.x - this._lastHoverPt.x, pt.y - this._lastHoverPt.y);
        if (moveDist < 2.5 && nowMs - this._lastHoverProbeMs < 36) return;
        this._lastHoverProbeMs = nowMs;
        this._lastHoverPt = pt;

        const [wx, wy] = this.screenToWorld(pt.x, pt.y);
        const [lon, lat] = unprojectXY(wx, wy);
        this.hoveredLonLat = [lon, lat];
        const battleHit = this.hitTestBattle(pt.x, pt.y);
        const unitHit = battleHit ? null : this.hitTestUnit(pt.x, pt.y);
        const iconHit = battleHit || unitHit || this.moveOrderUnitId ? null : this.hitTestIcon(pt.x, pt.y);
        const hoveredMenuProvIdx = iconHit?.menuProvIdx ?? null;
        if (hoveredMenuProvIdx !== null) {
          if (this.activeProvinceMenuIdx !== hoveredMenuProvIdx || !this.activeProvinceMenuPinned) {
            this.activeProvinceMenuIdx = hoveredMenuProvIdx;
            this.activeProvinceMenuPinned = false;
            this.scheduleDraw();
          }
        } else if (!this.activeProvinceMenuPinned && this.activeProvinceMenuIdx !== null) {
          this.activeProvinceMenuIdx = null;
          this.scheduleDraw();
        }
        const provHit = battleHit
          ? battleHit.provIdx
          : unitHit
            ? unitHit.provIdx
            : iconHit
              ? iconHit.provIdx
              : this.moveOrderUnitId
                ? this.hitTestLonLat(lon, lat)
                : this.hitTestProvince(pt.x, pt.y);

        let moveHint = null;
        let cursor = battleHit || provHit !== null || iconHit || unitHit ? 'pointer' : 'grab';
        if (battleHit && !this.moveOrderUnitId) {
          moveHint = `⚔ Batalha em ${battleHit.locationName} (Dia ${battleHit.days || 1}) · Clique para detalhes`;
        } else if (this.moveOrderUnitId) {
          const info = this.getMoveCursorAndStatus(lon, lat, provHit, unitHit);
          cursor = info.cursor;
          moveHint = info.hint;
        }
        canvas.style.cursor = cursor;

        const targetChanged =
          provHit !== this.hoveredProvIdx ||
          iconHit?.id !== this.hoveredIcon?.id ||
          unitHit?.id !== this.hoveredUnit?.id;
        const hintChanged = moveHint !== this._lastHoverNotifyHint;
        const coordKey = `${Math.round(lon * 5)}|${Math.round(lat * 5)}`;
        const coordChanged = coordKey !== this._lastHoverCoordKey;
        const tooltipMoved = Math.abs(pt.x - this._lastHoverNotifyX) >= 3 || Math.abs(pt.y - this._lastHoverNotifyY) >= 3;
        const tooltipVisible = provHit !== null || Boolean(iconHit) || Boolean(unitHit) || Boolean(moveHint);

        if (targetChanged) {
          this.hoveredProvIdx = provHit;
          this.hoveredIcon = iconHit;
          this.hoveredUnit = unitHit;
          this._lastHoverNotifyHint = moveHint;
          this._lastHoverCoordKey = coordKey;
          this._lastHoverNotifyX = pt.x;
          this._lastHoverNotifyY = pt.y;
          if (this.onHoverProvince) this.onHoverProvince(provHit, pt.x, pt.y, iconHit, lon, lat, unitHit, moveHint);
          this.scheduleDraw();
        } else if (this.onHoverProvince && (hintChanged || coordChanged || (tooltipVisible && tooltipMoved))) {
          this._lastHoverNotifyHint = moveHint;
          this._lastHoverCoordKey = coordKey;
          this._lastHoverNotifyX = pt.x;
          this._lastHoverNotifyY = pt.y;
          this.onHoverProvince(provHit, pt.x, pt.y, iconHit, lon, lat, unitHit, moveHint);
        }
      }
    });

    const endPointer = (e) => {
      const rect = canvas.getBoundingClientRect();
      const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const wasSingle = this.pointers.size === 1;
      const wasHoldTriggered = Boolean(
        this.holdState && this.holdState.pointerId === e.pointerId && this.holdState.triggered
      );
      this.cancelHoldTimer();
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.lastPinchDist = null;
      if (this.pointers.size === 1) {
        this.lastDrag = Array.from(this.pointers.values())[0];
      }
      if (this.pointers.size === 0 && this.dragMoved) {
        this.isCameraDragging = false;
        this._clearDragVisualTransform();
        this._glSceneEpoch += 1;
        this._lastGlRenderKey = '';
        this.notifyViewChange(true);
        this.scheduleDraw();
      }
      if (wasHoldTriggered) return;
      if (wasSingle && !this.dragMoved && e.button !== 2) {
        const battleHit = this.hitTestBattle(pt.x, pt.y);
        const unitHit = battleHit ? null : this.hitTestUnit(pt.x, pt.y);
        const playerId = this.state?.playerCountryId;
        const menuIconHit = battleHit || unitHit ? null : this.hitTestIcon(pt.x, pt.y);

        // Menu radial aberto é modal apenas para o próprio marcador e suas
        // opções. Qualquer clique em outra parte do mapa o recolhe.
        if (
          this.activeProvinceMenuIdx !== null &&
          (!menuIconHit || menuIconHit.menuProvIdx !== this.activeProvinceMenuIdx)
        ) {
          this.activeProvinceMenuIdx = null;
          this.activeProvinceMenuPinned = false;
          this.scheduleDraw();
        }

        if (unitHit) {
          if (unitHit.ownerId !== playerId) {
            if (this.onInspectUnit) this.onInspectUnit(unitHit);
            return;
          }
          const nowMs = performance.now();
          const isDouble =
            this.lastUnitClick.unitId === unitHit.id && nowMs - this.lastUnitClick.timeMs <= 380;
          if (isDouble) {
            this.lastUnitClick = { unitId: null, timeMs: 0 };
            if (this.onDoubleClickUnit) this.onDoubleClickUnit(unitHit);
            else if (this.onSelectUnit) this.onSelectUnit(unitHit);
          } else {
            this.lastUnitClick = { unitId: unitHit.id, timeMs: nowMs };
            if (this.onSelectUnit) this.onSelectUnit(unitHit);
          }
          return;
        }

        if (this.moveOrderUnitIds.size > 0) {
          const orderedIds = Array.from(this.moveOrderUnitIds);
          const selUnit = this.state?.units?.find((u) => u.id === this.moveOrderUnitId);
          if (battleHit && selUnit && (selUnit.battleId === battleHit.id || selUnit.battleId)) {
            if (this.onSelectBattle) this.onSelectBattle(battleHit);
            return;
          }
          if (battleHit && this.onOrderMoveDestination) {
            this.onOrderMoveDestination(battleHit.provIdx, orderedIds, [battleHit.lon, battleHit.lat], this.getVisualMoveHints(orderedIds));
            return;
          }
          if (selUnit && (selUnit.battleId || selUnit.retreating)) {
            return;
          }
          const [wx, wy] = this.screenToWorld(pt.x, pt.y);
          const [lon, lat] = unprojectXY(wx, wy);
          const exactProv = this.hitTestLonLat(lon, lat);
          if (this.onOrderMoveDestination) {
            this.onOrderMoveDestination(exactProv, orderedIds, [lon, lat], this.getVisualMoveHints(orderedIds));
          }
          return;
        }

        if (battleHit && this.onSelectBattle) {
          this.onSelectBattle(battleHit);
          return;
        }
        const iconHit = menuIconHit;
        if (iconHit) {
          if (iconHit.isCluster) {
            this.zoomBy(1.75, pt.x, pt.y);
            if (this.onSelectProvince) this.onSelectProvince(iconHit.provIdx);
            return;
          }
          if (this.onSelectIcon) {
            this.onSelectIcon(iconHit);
            return;
          }
        }
        const hit = this.hitTestProvince(pt.x, pt.y);
        if (hit !== null && this.onSelectProvince) {
          this.onSelectProvince(hit);
        }
      }
    };

    canvas.addEventListener('contextmenu', (e) => {
      if (this.moveOrderUnitIds.size === 0 || !this.onOrderMoveDestination) return;
      e.preventDefault();
      const orderedIds = Array.from(this.moveOrderUnitIds);
      const rect = canvas.getBoundingClientRect();
      const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const [wx, wy] = this.screenToWorld(pt.x, pt.y);
      const [lon, lat] = unprojectXY(wx, wy);
      const exactProv = this.hitTestLonLat(lon, lat);
      this.onOrderMoveDestination(exactProv, orderedIds, [lon, lat], this.getVisualMoveHints(orderedIds));
    });

    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('pointerleave', () => {
      this.cancelHoldTimer();
      if (!this.activeProvinceMenuPinned) {
        this.activeProvinceMenuIdx = null;
        this.scheduleDraw();
      }
      if (this.hoveredProvIdx !== null || this.hoveredIcon !== null || this.hoveredUnit !== null) {
        this.hoveredProvIdx = null;
        this.hoveredIcon = null;
        this.hoveredUnit = null;
        this.hoveredLonLat = null;
        this.hoverPreviewKey = null;
        this.hoverPreviewPlan = null;
        if (this.onHoverProvince) this.onHoverProvince(null, 0, 0, null, null, null, null, null);
        this.scheduleDraw();
      }
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.22 : 0.82;
        this.zoomBy(factor, cx, cy);
      },
      { passive: false }
    );
  }

  isGoogleLightTheme() {
    const modeId = this.mapConfig.activeMode || 'political';
    const palId = this.mapConfig.modeSettings?.[modeId]?.paletteId;
    return (modeId === 'political' || modeId === 'administrative') && palId === 'google_light';
  }

  getProvinceFillColor(liveProv, idx) {
    if (!this.state || !liveProv) return '#2B3A4E';

    const modeId = this.mapConfig.activeMode || 'political';
    const modeDef = MAP_MODE_MAP[modeId] || MAP_MODE_MAP.political;
    const setting = this.mapConfig.modeSettings?.[modeId] || { paletteId: modeDef.palettes[0].id, subFilter: 'ALL' };
    const palette = modeDef.palettes.find((p) => p.id === setting.paletteId) || modeDef.palettes[0];
    const subFilter = setting.subFilter || 'ALL';
    const owner = this.state.countries[liveProv.ownerId];
    const isLight = this.isGoogleLightTheme();

    if (modeDef.filterType === 'continent' && subFilter !== 'ALL' && liveProv.continentId !== subFilter) {
      return isLight ? '#DCD9D0' : '#182332';
    }

    if (modeId === 'political') {
      const base = owner ? owner.color : '#4b5563';
      if (setting.paletteId === 'google_light') return mixHex(base, '#EDEAE2', 0.56);
      if (setting.paletteId === 'google_dark' || setting.paletteId === 'muted') return mixHex(base, '#263344', 0.28);
      if (setting.paletteId === 'contrast') return shadeHex(base, 18);
      return base;
    }

    if (modeId === 'biome') {
      const tKey = liveProv.terrain || 'plains';
      if (subFilter !== 'ALL') {
        const matches = tKey === subFilter || (subFilter === 'mountain' && tKey === 'mountains');
        if (!matches) return '#0A0D12';
      }
      const BIOME_COLORS = {
        plains: '#7D9B59',
        urban: '#8B8782',
        hills: '#8F7A5B',
        mountain: '#7A6F67',
        mountains: '#7A6F67',
        forest: '#3F6F42',
        jungle: '#245E37',
        savanna: '#A9A254',
        steppe: '#B59B69',
        desert: '#D3B277',
        tundra: '#DCE8F2',
        marsh: '#4E7969'
      };
      return BIOME_COLORS[tKey] || '#7D9B59';
    }

    if (modeId === 'administrative') {
      if (setting.paletteId === 'efficiency' && palette.stops) {
        const adminPct = Math.max(0, Math.min(100, Number(liveProv.popEffects?.adminPct) || 0));
        return interpolateColorStops(palette.stops, adminPct / 100);
      }
      if (setting.paletteId === 'infra' && palette.stops) {
        return interpolateColorStops(palette.stops, (liveProv.infraLevel - 1) / 4);
      }
      const base = owner ? owner.color : '#4b5563';
      const offset = ((idx % 5) - 2) * 14;
      if (isLight) return mixHex(shadeHex(base, offset), '#EDEAE2', 0.45);
      return shadeHex(base, offset);
    }

    if (modeId === 'economic' && palette.stops) {
      const wealth = liveProv.wealth ?? 1.0;
      const t = Math.min(1, Math.max(0, (wealth - 0.5) / 4.2));
      return interpolateColorStops(palette.stops, t);
    }

    if (modeId === 'industrial' && palette.stops) {
      const fac = liveProv.factories || {};
      const ind =
        liveProv.industrialIndex ??
        ((fac.steel || 0) + (fac.consumer_goods || 0) + (fac.machinery || 0) + (fac.armaments || 0)) * 15;
      const t = Math.min(1, ind / 135);
      return interpolateColorStops(palette.stops, t);
    }

    if (modeId === 'military' && palette.stops) {
      const troops = liveProv.troops ?? Math.round((liveProv.pops?.soldiers || 10) * 0.5);
      const t = Math.min(1, Math.log10(Math.max(2, troops)) / 3.2);
      return interpolateColorStops(palette.stops, t);
    }

    if (modeId === 'population' && palette.stops) {
      const t = Math.min(1, Math.log10(Math.max(15, liveProv.population)) / 5.3);
      return interpolateColorStops(palette.stops, t);
    }

    if (modeId === 'resources') {
      if (subFilter !== 'ALL' && liveProv.rgo !== subFilter) return '#182230';
      const c = RESOURCE_MAP[liveProv.rgo]?.color || '#64748b';
      return setting.paletteId === 'vivid' ? shadeHex(c, 20) : c;
    }

    if (modeId === 'cultural') {
      if (subFilter !== 'ALL' && liveProv.culture !== subFilter) return '#182230';
      const c = CULTURES[liveProv.culture]?.color || '#64748b';
      return setting.paletteId === 'contrast' ? shadeHex(c, 16) : c;
    }

    if (modeId === 'religious') {
      if (subFilter !== 'ALL' && liveProv.religion !== subFilter) return '#182230';
      const c = RELIGIONS[liveProv.religion]?.color || '#64748b';
      return setting.paletteId === 'contrast' ? shadeHex(c, 16) : c;
    }

    if (modeId === 'diplomatic') {
      const refId =
        this.selectedProvIdx !== null
          ? this.state.provinces[this.selectedProvIdx]?.ownerId
          : this.state.playerCountryId;
      const cb = setting.paletteId === 'colorblind';
      if (liveProv.ownerId === refId) return '#D4A44A';
      const key = refId < liveProv.ownerId ? `${refId}__${liveProv.ownerId}` : `${liveProv.ownerId}__${refId}`;
      const rel = this.state.diplomacy[key];
      const isWar = rel?.war || rel?.embargo || (rel && rel.relation <= -60);
      const isAlly = rel?.pact === 'alliance' || rel?.pact === 'defensive';
      const isTrade = rel?.trade || (rel && rel.relation >= 60);

      if (subFilter === 'ALLIES' && !isAlly) return '#1A2433';
      if (subFilter === 'TRADE' && !isTrade) return '#1A2433';
      if (subFilter === 'WARS' && !isWar) return '#1A2433';

      if (rel?.war) return cb ? '#F97316' : '#C94A4A';
      if (isAlly) return cb ? '#2563EB' : '#2E9E6B';
      if (isTrade) return cb ? '#38BDF8' : '#4E8CA8';
      if (rel?.embargo || (rel && rel.relation <= -60)) return cb ? '#EA580C' : '#9A5248';
      return '#2C3847';
    }

    return '#4b5563';
  }

  getIconZoomScale(scale = this.cam.scale || 1) {
    // Ícones não podem crescer indefinidamente com a câmera. A curva
    // logarítmica mantém o mapa limpo e deixa o espaço provincial controlar o
    // tamanho final do marcador.
    return Math.max(0.42, Math.min(0.82, 0.42 + Math.log2(Math.max(1, scale)) * 0.085));
  }

  getUnitZoomScale(scale = this.cam.scale || 1) {
    // A unidade deve ser reconhecível, mas subordinada à província. Cresce
    // lentamente como um elemento de mapa, sem virar um personagem grande.
    return Math.max(0.24, Math.min(1.18, 0.16 + Math.pow(Math.max(1, scale), 0.58) * 0.085));
  }

  getUnitProvinceScale(unit, scale = this.cam.scale || 1) {
    const provIdx = unit?.provIdx;
    const geom = provIdx !== null && provIdx !== undefined ? this.geom?.[provIdx] : null;
    const bbox = geom?.bboxXY;
    if (!bbox || bbox.length < 4) return 0.72;
    const widthPx = Math.abs(bbox[2] - bbox[0]) * scale;
    const heightPx = Math.abs(bbox[3] - bbox[1]) * scale;
    const minorSidePx = Math.min(widthPx, heightPx);
    // A menor dimensão visível da província limita o token. O fator não cresce
    // indefinidamente com o zoom: depois que há espaço suficiente, o tamanho é
    // controlado apenas pela curva global de zoom acima.
    return Math.max(0.06, Math.min(1.8, minorSidePx / 110));
  }

  collectStrategicIcons(labelBoxes = []) {
    if (!this.state || !this.mapConfig.layers?.strategicIcons) return [];
    const scale = this.cam.scale || 1;
    // No mapa global não desenhamos marcos provinciais: eles entram apenas
    // quando a câmera já está em uma escala de leitura local.
    if (scale < 2.05 && this.selectedProvIdx === null) return [];

    const kinds = this.mapConfig.layers.iconKinds || {};
    const modeId = this.mapConfig.activeMode;
    const isThematic = modeId === 'military' || modeId === 'industrial' || modeId === 'resources';
    const iconScale = this.getIconZoomScale(scale);
    const baseRadius = Math.max(4.5, Math.min(9.5, 9.5 * iconScale));
    const rawIcons = [];
    const resourcePoleIndex = getResourcePoleIndex(this.state.provinces, this.state.year || 1900);
    const industrialPoleIndex = kinds.factory ? getIndustrialPoleIndex(this.state.provinces) : new Map();

    for (let i = 0; i < this.state.provinces.length; i++) {
      const p = this.state.provinces[i];
      const g = this.geom[i];
      if (!p || !g || p.inTheater === false) continue;

      const isSelectedProv = i === this.selectedProvIdx;
      const isPlayer = p.ownerId === this.state.playerCountryId;

      // Ícones provinciais só aparecem no zoom tático; a seleção continua
      // sendo uma exceção para permitir que o jogador acompanhe sua província.
      if (scale < 2.15 && !isSelectedProv) continue;
      if (scale < 2.55 && !isSelectedProv && !(isThematic && scale >= 2.35)) {
        continue;
      }
      if (scale < 2.85 && !isThematic && !isSelectedProv) {
        continue;
      }

      const [wx, wy] = g.centerXY;
      const sx = wx * scale + this.cam.x;
      const sy = wy * scale + this.cam.y;
      if (sx < -30 || sx > this.viewW + 30 || sy < -30 || sy > this.viewH + 30) continue;
      const provinceMinorPx = Math.min(
        Math.max(1, (g.bboxXY?.[2] || 0) - (g.bboxXY?.[0] || 0)) * scale,
        Math.max(1, (g.bboxXY?.[3] || 0) - (g.bboxXY?.[1] || 0)) * scale
      );
      const provinceRadius = Math.max(3.5, Math.min(8.5, provinceMinorPx * 0.13));

      const localIcons = [];
      const resourcePole = resourcePoleIndex.get(i);
      const facTotal =
        (p.factories?.steel || 0) +
        (p.factories?.consumer_goods || 0) +
        (p.factories?.machinery || 0) +
        (p.factories?.armaments || 0);

      if (kinds.capital && p.isCapital) {
        localIcons.push({
          id: `${p.id}_cap`,
          kind: 'capital',
          provIdx: i,
          label: `Capital: ${p.name}`,
          glyph: '★',
          color: '#F4E3BC',
          bg: '#2A2212',
          priority: isPlayer || isSelectedProv ? 10 : 5
        });
      }

      // Note: generic ⚔ garrison circle replaced by authentic Land/Naval/Air units in Layer 6

      if (kinds.factory && ((modeId === 'industrial' && facTotal >= 1 && scale >= 2.45) || (scale >= 3.0 && facTotal >= 3))) {
        const industrialPole = industrialPoleIndex.get(i);
        const industrialLabel = industrialPole?.role === 'pole'
          ? `Polo industrial · ${facTotal} níveis · ${industrialPole.memberCount} região(ões)`
          : industrialPole
            ? `Região industrial subsequente · polo: ${this.state.provinces[industrialPole.poleIdx]?.name || 'principal'}`
            : `Indústrias: Nv.${facTotal}`;
        localIcons.push({
          id: `${p.id}_fac`,
          kind: 'factory',
          provIdx: i,
          label: industrialLabel,
          glyph: '⚙',
          color: '#FCD34D',
          bg: '#2B2111',
          priority: modeId === 'industrial' ? (industrialPole?.role === 'pole' ? 8 : 7) : 2,
          industrialRole: industrialPole?.role || null,
          poleIdx: industrialPole?.poleIdx ?? i
        });
      }

      // Um único marco por polo reduz drasticamente a poluição visual e o
      // custo de colisão. A região subsequente só aparece quando selecionada.
      const showResourceIcon = resourcePole?.role === 'pole' || isSelectedProv;
      if (kinds.resource && showResourceIcon && ((modeId === 'resources' && scale >= 2.55) || scale >= 3.25)) {
        const resourceId = getActiveResourceId(p, this.state.year || 1900);
        const res = RESOURCE_MAP[resourceId];
        const isResourcePole = resourcePole?.role === 'pole';
        const resourceLabel = isResourcePole
          ? `Polo de ${res?.short || resourceId} · ${resourcePole.memberCount} região(ões)`
          : `Região subsequente de ${res?.short || resourceId} · polo: ${this.state.provinces[resourcePole?.poleIdx]?.name || 'principal'}`;
        localIcons.push({
          id: `${p.id}_res`,
          kind: 'resource',
          provIdx: i,
          label: resourceLabel,
          glyph: resourceId === 'oil' ? '◆' : resourceId === 'rare_minerals' ? '◈' : '⛏',
          color: '#E2E8F0',
          bg: res?.color || '#334155',
          priority: modeId === 'resources' ? (isResourcePole ? 8 : 7) : 1,
          resourceRole: resourcePole?.role || 'satellite',
          poleIdx: resourcePole?.poleIdx ?? i,
          clusterCount: resourcePole?.memberCount || 1
        });
      }

      if (kinds.infra && ((p.infraLevel >= 4 && scale >= 3.0) || (modeId === 'administrative' && p.coastal && p.infraLevel >= 3 && scale >= 2.8))) {
        localIcons.push({
          id: `${p.id}_inf`,
          kind: 'infra',
          provIdx: i,
          label: p.coastal ? `Porto & Ferrovia Nv.${p.infraLevel}` : `Ferrovia Nv.${p.infraLevel}`,
          glyph: p.coastal ? '⚓' : '≡',
          color: '#93C5FD',
          bg: '#162538',
          priority: modeId === 'administrative' ? 4 : 1
        });
      }

      // Um único marco central por província. As administrações ficam no
      // menu radial, evitando a antiga constelação de ícones sobre o mapa.
        // O menu radial é uma ação explícita de clique; selecionar uma
        // província ou apenas passar o mouse não deve abri-lo sozinho.
        const menuOpen = this.activeProvinceMenuIdx === i;
      const owner = this.state.countries?.[p.ownerId];
      const markerColor = isPlayer ? '#F4E3BC' : owner?.color || '#CBD5E1';
      rawIcons.push({
        id: `${p.id}_province`,
        kind: 'province-menu',
        provIdx: i,
        menuProvIdx: i,
        label: `${p.name} · abrir administrações`,
        glyph: p.isCapital ? '★' : '⌂',
        color: markerColor,
        bg: isPlayer ? '#2A2212' : '#172033',
        priority: isSelectedProv ? 12 : 4,
        sx,
        sy,
        radius: isSelectedProv
          ? Math.min(Math.max(6.5, baseRadius), provinceRadius)
          : Math.min(Math.max(4.5, baseRadius * 0.82), provinceRadius),
        iconScale,
        menuOpen
      });

      if (menuOpen) {
        const options = [
          { key: 'fort', label: 'Forte', glyph: '🛡', color: '#ef4444', enabled: true },
          { key: 'barracks', label: 'Quartel', glyph: '⚔', color: '#f59e0b', enabled: true },
          { key: 'factory', label: 'Fábrica', glyph: '⚙', color: '#a78bfa', enabled: true },
          { key: 'port', label: 'Porto', glyph: '⚓', color: '#38bdf8', enabled: Boolean(p.coastal) },
          { key: 'infra', label: 'Ferrovia', glyph: '▥', color: '#34d399', enabled: true },
          { key: 'resource', label: 'Recurso', glyph: '⛏', color: '#e2e8f0', enabled: Boolean(p.rgo) },
          { key: 'army', label: 'Exército', glyph: '✦', color: '#84cc16', enabled: (this.state.units || []).some((u) => u && u.provIdx === i) }
        ].filter((option) => option.enabled);
        // O menu precisa permanecer claramente legível no zoom tático: o
        // raio anterior deixava as opções quase coladas ao marcador central.
        // O painel fica no centro do container, como uma HUD radial, em vez
        // de ficar comprimido sobre o pequeno marcador geográfico.
        const menuCenterX = this.viewW / 2;
        const menuCenterY = this.viewH / 2;
        const menuRadius = Math.max(86, Math.min(132, Math.min(this.viewW, this.viewH) * 0.18));
        const optionRadius = Math.max(8.5, baseRadius * 1.08);
        options.forEach((option, optionIndex) => {
          const angle = -Math.PI / 2 + (optionIndex / Math.max(1, options.length)) * Math.PI * 2;
          rawIcons.push({
            id: `${p.id}_menu_${option.key}`,
            kind: 'province-menu-option',
            optionKind: option.key,
            provIdx: i,
            menuProvIdx: i,
            label: `${option.label} · ${p.name}`,
            glyph: option.glyph,
            color: option.color,
            bg: '#101827',
            priority: 13,
            sx: menuCenterX + Math.cos(angle) * menuRadius,
            sy: menuCenterY + Math.sin(angle) * menuRadius,
            radius: optionRadius,
            iconScale,
            menuCenterX,
            menuCenterY,
            menuRadius,
            menuOpen: true
          });
        });
      }
    }

    // Smart clustering in screen-space (mais agressivo no zoom médio/afastado)
    if (this.mapConfig.layers.clusterIcons && scale < 2.8) {
      const cell = scale < 1.7 ? 48 : scale < 2.2 ? 38 : 28;
      const grid = new Map();
      for (const ic of rawIcons) {
        const key = `${Math.floor(ic.sx / cell)}_${Math.floor(ic.sy / cell)}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(ic);
      }
      const clustered = [];
      for (const group of grid.values()) {
        group.sort((a, b) => b.priority - a.priority);
        const top = group[0];
        if (group.length === 1) {
          clustered.push(top);
        } else {
          clustered.push({
            ...top,
            isCluster: true,
            clusterCount: group.length,
            label: `${group.length} marcos estratégicos (toque para aproximar)`,
            radius: Math.max(5.5, Math.min(10.5, top.radius + 1.0))
          });
        }
      }
      return clustered;
    }

    // Filter non-selected non-player icons that overlap directly on text boxes at mid zoom
    if (scale < 3.0) {
      return rawIcons.filter((ic) => {
        if (ic.provIdx === this.selectedProvIdx || ic.priority >= 8) return true;
        const r = ic.radius;
        const icBox = { x1: ic.sx - r, y1: ic.sy - r, x2: ic.sx + r, y2: ic.sy + r };
        return !labelBoxes.some((lb) => boxesOverlap(icBox, lb, 2));
      });
    }

    return rawIcons;
  }

  _applyDragVisualTransform() {
    const base = this._dragVisualBaseCam;
    if (!base || !this.glCanvas) return;
    const ratio = this.cam.scale / Math.max(0.0001, base.scale);
    const tx = this.cam.x - ratio * base.x;
    const ty = this.cam.y - ratio * base.y;
    const transform = `translate3d(${tx.toFixed(3)}px, ${ty.toFixed(3)}px, 0) scale(${ratio.toFixed(6)})`;
    this._dragVisualActive = true;
    this.canvas.style.transformOrigin = '0 0';
    this.glCanvas.style.transformOrigin = '0 0';
    this.canvas.style.transform = transform;
    this.glCanvas.style.transform = transform;
  }

  _clearDragVisualTransform() {
    this._dragVisualActive = false;
    this._dragVisualBaseCam = null;
    this.canvas.style.transform = '';
    if (this.glCanvas) this.glCanvas.style.transform = '';
  }

  scheduleDraw({ passive = false, minGapMs = null } = {}) {
    if ((typeof document !== 'undefined' && document.hidden) || this.isRenderSuspended) return;
    if (this.rafPending) return;
    if (passive) {
      if (this.pointers.size > 0 || this.animTimerId) return;
      const minGap = minGapMs ?? (this.isMobile ? 33 : 34);
      const elapsed = performance.now() - (this.lastDrawMs || 0);
      const wait = Math.max(0, minGap - elapsed);
      this.animTimerId = setTimeout(() => {
        this.animTimerId = null;
        if ((typeof document !== 'undefined' && document.hidden) || this.isRenderSuspended) return;
        if (this.rafPending) return;
        this.rafPending = true;
        this.rafId = requestAnimationFrame((ts) => {
          this.rafId = null;
          this.rafPending = false;
          if ((typeof document !== 'undefined' && document.hidden) || this.isRenderSuspended) return;
          this.lastDrawMs = ts;
          this.draw(ts);
        });
      }, wait);
      return;
    }
    if (this.animTimerId) {
      clearTimeout(this.animTimerId);
      this.animTimerId = null;
    }
    this.rafPending = true;
    this.rafId = requestAnimationFrame((ts) => {
      this.rafId = null;
      this.rafPending = false;
      if ((typeof document !== 'undefined' && document.hidden) || this.isRenderSuspended) return;
      this.lastDrawMs = ts;
      this.draw(ts);
    });
  }

  draw(ts = performance.now()) {
    if ((typeof document !== 'undefined' && document.hidden) || this.isRenderSuspended || this.viewW < 16 || this.viewH < 16) return;
    if (this.isCameraDragging && this._dragVisualActive) return;
    this.animTime = ts;
    const ctx = this.ctx;
    const isLight = this.isGoogleLightTheme();

    const frame = this.getMapFrameScreenRect();
    // Mantém WebGL para frames estáticos, mas usa o caminho Canvas2D durante
    // o arraste para evitar stalls síncronos da GPU em WebViews/driver móveis.
    const useGL = Boolean(this.glEngine && this.glEngine.ready && !this.glEngine.contextLost && !this.isCameraDragging);

    if (useGL) {
      // Clear transparent 2D overlay canvas
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

      // Detect WebGL2 context recovery and force full state/route/fog re-sync
      if ((this.glEngine._resourceEpoch || 0) !== this._lastGlResourceEpoch) {
        this._lastGlResourceEpoch = this.glEngine._resourceEpoch || 0;
        this._glStateDirty = true;
        this._glSyncKey = '';
        this._glRouteWatchKey = '';
        this._worldFogRevKey = '';
        this._glSceneEpoch += 1;
        this._lastGlRenderKey = '';
      }

      if (!this.state) {
        const emptyKey = `empty|${this._glSceneEpoch}|${this.viewW}|${this.viewH}|${this.glDpr}|${this.cam.x.toFixed(2)}|${this.cam.y.toFixed(2)}|${this.cam.scale.toFixed(4)}|${frame.x},${frame.y},${frame.w},${frame.h}|${isLight ? 1 : 0}`;
        if (emptyKey !== this._lastGlRenderKey) {
          const ok = this.glEngine.render({
            viewW: this.viewW,
            viewH: this.viewH,
            dpr: this.glDpr,
            camX: this.cam.x,
            camY: this.cam.y,
            camScale: this.cam.scale,
            frame,
            isLight,
            mapConfig: this.mapConfig,
            selectedProvIdx: null,
            hoveredProvIdx: null,
            hasReach: false,
            reachStatusHovered: 0,
            isNavalReach: false,
            showFog: false
          });
          if (ok) this._lastGlRenderKey = emptyKey;
        }
        return;
      }

      const playerId = this.state.playerCountryId;
      const layers = this.mapConfig.layers || {};
      const provs = this.state.provinces;
      const reach = this.moveOrderUnitId ? this.getSelectedUnitReachability() : null;

      // Sync GPU state textures & border buffers ONLY when visual colors/borders/reach actually change
      const modeId = this.mapConfig.activeMode || 'political';
      const setting = this.mapConfig.modeSettings?.[modeId] || {};
      const syncKey = this._computeGlSyncVisualKey(modeId, setting, reach, isLight);
      if (this._glStateDirty || syncKey !== this._glSyncKey) {
        this.glEngine.syncState(
          this.state,
          this.mapConfig,
          (lp, idx) => this.getProvinceFillColor(lp, idx),
          reach
        );
        this._glStateDirty = false;
        this._glSyncKey = syncKey;
        this._glSceneEpoch += 1;
      }

      // Sync fixed land route GPU buffers without blocking frame-1 initial paint!
      const routeWatchKey = `${this._routeStateSig || ''}|${this.moveOrderUnitId ?? ''}`;
      if (routeWatchKey !== this._glRouteWatchKey) {
        if (this._routingTopoCache || this.moveOrderUnitId) {
          this._glRouteWatchKey = routeWatchKey;
          this.glEngine.syncRoutes(this.ensureRoutingTopology(), this.state, reach, getProvinceAccessStatus);
          this._glSceneEpoch += 1;
        } else {
          this._scheduleRoutingWarmup();
        }
      }

      // Compute cached vision context & update world-space Fog of War on GPU without Canvas2D stalls
      const year = this.state.year || 1900;
      const eraBracket = year >= 2000 ? 5 : year >= 1980 ? 4 : year >= 1950 ? 3 : year >= 1936 ? 2 : year >= 1914 ? 1 : 0;
      const visionKey = `${playerId}|${this.fogRevision}|${eraBracket}`;
      if (this._visionCacheKey !== visionKey || !this._cachedVisionCtx) {
        this._cachedVisionCtx = buildVisionContext(this.state, playerId);
        this._visionCacheKey = visionKey;
      }
      this.currentVisionCtx = this._cachedVisionCtx;
      this.updateWorldFogTexture(this.currentVisionCtx, isLight, ts);

      const hasReach = Boolean(reach);
      const reachStatusHovered = reach && this.hoveredProvIdx !== null ? (reach.status[this.hoveredProvIdx] || 0) : 0;
      const isNavalReach = Boolean(reach && reach.unit?.domain === 'naval');
      const showFog = Boolean(this.currentVisionCtx);

      // Skip re-rendering the entire WebGL2 world when only 2D units/battles/hold ring animated!
      const glRenderKey = `${this._glSceneEpoch}|${this.viewW}|${this.viewH}|${this.glDpr}|${this.cam.x.toFixed(2)}|${this.cam.y.toFixed(2)}|${this.cam.scale.toFixed(4)}|${frame.x},${frame.y},${frame.w},${frame.h},${frame.isTheater ? 1 : 0}|${isLight ? 1 : 0}|${modeId}|${setting.paletteId || ''}|${layers.terrainRelief !== false ? 1 : 0}${layers.provincialBorders !== false ? 1 : 0}${layers.nationalBorders !== false ? 1 : 0}${layers.fixedRoutes !== false ? 1 : 0}|${this.selectedProvIdx ?? -1}|${this.hoveredProvIdx ?? -1}|${hasReach ? 1 : 0}|${reachStatusHovered}|${isNavalReach ? 1 : 0}|${showFog ? 1 : 0}`;
      let glOk = true;
      if (glRenderKey !== this._lastGlRenderKey) {
        glOk = this.glEngine.render({
          viewW: this.viewW,
          viewH: this.viewH,
          dpr: this.glDpr,
          camX: this.cam.x,
          camY: this.cam.y,
          camScale: this.cam.scale,
          frame,
          isLight,
          mapConfig: this.mapConfig,
          selectedProvIdx: this.selectedProvIdx,
          hoveredProvIdx: this.hoveredProvIdx,
          hasReach,
          reachStatusHovered,
          isNavalReach,
          showFog
        });
        if (glOk) this._lastGlRenderKey = glRenderKey;
      }

      if (glOk) {
        // Draw crisp Screen-Space Labels, Icons, War Overlays, Units & Frame!
        this.drawScreenSpaceOverlays(ctx, isLight, frame, layers, provs, playerId, true);
        return;
      }
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Fundo externo fosco (mesa cartográfica onde o mapa emoldurado repousa)
    ctx.fillStyle = isLight ? '#2B333E' : '#070B12';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Moldura leve sem shadowBlur em tela cheia (evita blur Gaussiano contínuo na GPU mobile)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.fillRect(frame.x - 4, frame.y - 3, frame.w + 8, frame.h + 9);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.fillRect(frame.x - 2, frame.y - 1, frame.w + 4, frame.h + 4);
    ctx.fillStyle = isLight ? '#A3CCFF' : '#132236';
    ctx.fillRect(frame.x, frame.y, frame.w, frame.h);

    // Recorta todas as camadas do mapa exatamente dentro da moldura!
    ctx.beginPath();
    ctx.rect(frame.x, frame.y, frame.w, frame.h);
    ctx.clip();

    // LAYER 0: Google Maps Cartographic Ocean & Graticule
    ctx.fillStyle = isLight ? '#A3CCFF' : '#132236';
    ctx.fillRect(frame.x, frame.y, frame.w, frame.h);

    ctx.translate(this.cam.x, this.cam.y);
    ctx.scale(this.cam.scale, this.cam.scale);

    ctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.25)' : 'rgba(148, 179, 214, 0.065)';
    ctx.lineWidth = 0.8 / this.cam.scale;
    for (let lon = -150; lon <= 150; lon += 30) {
      const [x] = projectLonLat(lon, 0);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_H);
      ctx.stroke();
    }
    for (let lat = -45; lat <= 75; lat += 15) {
      const [, y] = projectLonLat(0, lat);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_W, y);
      ctx.stroke();
    }
    const [, eqY] = projectLonLat(0, 0);
    ctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.45)' : 'rgba(212, 164, 74, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, eqY);
    ctx.lineTo(WORLD_W, eqY);
    ctx.stroke();

    if (!this.state) {
      ctx.restore();
      return;
    }

    const playerId = this.state.playerCountryId;
    const layers = this.mapConfig.layers || {};
    const provs = this.state.provinces;

    // Viewport culling bounds in world coordinates
    const vx0 = -this.cam.x / this.cam.scale - 40;
    const vy0 = -this.cam.y / this.cam.scale - 40;
    const vx1 = (this.viewW - this.cam.x) / this.cam.scale + 40;
    const vy1 = (this.viewH - this.cam.y) / this.cam.scale + 40;
    const arcBbox = this.arcBboxXY;

    // Coastal Shelf Glow (Google Maps littoral water edge, viewport-culled)
    ctx.save();
    ctx.strokeStyle = isLight ? '#87B7EB' : 'rgba(72, 145, 206, 0.22)';
    ctx.lineWidth = Math.max(1.2, 3.6 / this.cam.scale);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let a = 0; a < this.decodedArcsXY.length; a++) {
      if (this.arcGeomB[a] !== -1) continue;
      const off = a * 4;
      if (arcBbox[off + 2] < vx0 || arcBbox[off] > vx1 || arcBbox[off + 3] < vy0 || arcBbox[off + 1] > vy1) continue;
      const pts = this.decodedArcsXY[a];
      if (!pts || pts.length < 2) continue;
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    }
    ctx.stroke();
    ctx.restore();

    // LAYER 1: Real Gap-Free Geography & Thematic Fill
    const reach = this.moveOrderUnitId ? this.getSelectedUnitReachability() : null;
    const seamStrokeW = 0.5 / this.cam.scale;
    for (let i = 0; i < this.geom.length; i++) {
      const g = this.geom[i];
      const liveProv = provs[i];
      if (!liveProv || !g || !g.bboxXY) continue;

      const [pMinX, pMinY, pMaxX, pMaxY] = g.bboxXY;
      // Nunca descarta províncias muito largas/antimeridiano (ex.: Rússia Oriental, Pacífico, Alasca, Nova Zelândia)
      const isWideSpan = g.bbox[2] - g.bbox[0] > 160;
      if (!isWideSpan && (pMaxX < vx0 || pMinX > vx1 || pMaxY < vy0 || pMinY > vy1)) continue;

      const outOfTheater = liveProv.inTheater === false;
      const fillCol = outOfTheater
        ? isLight ? '#8E9EAD' : '#0E1724'
        : this.getProvinceFillColor(liveProv, i);
      ctx.fillStyle = fillCol;
      ctx.strokeStyle = fillCol;
      ctx.lineWidth = seamStrokeW;
      ctx.beginPath();
      for (const ring of g.ringsXY) {
        if (ring.length < 3) continue;
        ctx.moveTo(ring[0][0], ring[0][1]);
        for (let k = 1; k < ring.length; k++) ctx.lineTo(ring[k][0], ring[k][1]);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
      if (outOfTheater) continue;

      if (reach) {
        const rCode = reach.status[i] || 0;
        if (reach.unit.domain === 'naval') {
          if (rCode === 0) {
            ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.22)' : 'rgba(6, 11, 19, 0.34)';
            ctx.fill();
          } else if (rCode === 1) {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.20)';
            ctx.fill();
          } else if (rCode === 2 || rCode === 4) {
            ctx.fillStyle = 'rgba(45, 212, 191, 0.24)';
            ctx.fill();
          } else if (rCode === 3) {
            ctx.fillStyle = 'rgba(232, 72, 72, 0.28)';
            ctx.fill();
          }
        } else {
          if (rCode === 0) {
            ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.34)' : 'rgba(6, 11, 19, 0.48)';
            ctx.fill();
          } else if (rCode === 1) {
            ctx.fillStyle = isLight ? 'rgba(132, 204, 22, 0.14)' : 'rgba(163, 230, 53, 0.09)';
            ctx.fill();
          } else if (rCode === 2 || rCode === 4) {
            ctx.fillStyle = 'rgba(46, 184, 120, 0.24)';
            ctx.fill();
          } else if (rCode === 3) {
            ctx.fillStyle = 'rgba(232, 72, 72, 0.26)';
            ctx.fill();
          }
        }
      } else if (liveProv.ownerId === playerId && this.mapConfig.activeMode === 'political') {
        ctx.fillStyle = isLight ? 'rgba(212, 164, 74, 0.14)' : 'rgba(244, 227, 188, 0.08)';
        ctx.fill();
      }

      // Overlay visual de ocupação militar via CanvasPattern (sem ctx.clip() por frame!)
      if (liveProv.occupiedBy && liveProv.occupiedBy !== liveProv.ownerId) {
        const occCol = this.state.countries?.[liveProv.occupiedBy]?.color || '#EF4444';
        const isPol = this.mapConfig.activeMode === 'political';
        const pat = this.getOccupationHatchPattern(ctx, occCol, isPol);
        ctx.save();
        if (pat) {
          if (typeof pat.setTransform === 'function' && typeof DOMMatrix !== 'undefined') {
            const patScale = Math.max(0.25, 1 / Math.max(0.45, this.cam.scale));
            pat.setTransform(new DOMMatrix().scale(patScale, patScale));
          }
          ctx.fillStyle = pat;
          ctx.fill();
        } else {
          ctx.fillStyle = occCol;
          ctx.globalAlpha = isPol ? 0.36 : 0.26;
          ctx.fill();
        }
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = occCol;
        ctx.lineWidth = Math.max(1.0, 2.8 / Math.max(0.45, this.cam.scale));
        ctx.stroke();
        ctx.restore();
      } else if (
        !liveProv.occupiedBy &&
        liveProv.occupationProgress > 0 &&
        liveProv.occupationProgress < 100 &&
        liveProv.occupationAttackerId
      ) {
        const atkCol = this.state.countries?.[liveProv.occupationAttackerId]?.color || '#F59E0B';
        ctx.save();
        ctx.fillStyle = atkCol;
        ctx.globalAlpha = 0.16 + (liveProv.occupationProgress / 100) * 0.20;
        ctx.fill();
        ctx.restore();
      }

      if (i === this.hoveredProvIdx) {
        if (reach) {
          const rCode = reach.status[i] || 0;
          ctx.fillStyle =
            rCode === 0
              ? 'rgba(239, 68, 68, 0.22)'
              : rCode === 3
                ? 'rgba(248, 113, 113, 0.32)'
                : 'rgba(255, 255, 255, 0.22)';
        } else {
          ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.16)';
        }
        ctx.fill();
      }
    }

    // LAYER 1B: Synchronized Procedural Terrain Relief & Biome Textures (viewport-clipped blit)
    if (layers.terrainRelief !== false) {
      const terrainCanvas = this.ensureTerrainLayerCanvas();
      if (terrainCanvas) {
        const sx0 = Math.max(0, Math.floor(vx0));
        const sy0 = Math.max(0, Math.floor(vy0));
        const sx1 = Math.min(WORLD_W, Math.ceil(vx1));
        const sy1 = Math.min(WORLD_H, Math.ceil(vy1));
        const sw = sx1 - sx0;
        const sh = sy1 - sy0;
        if (sw > 1 && sh > 1) {
          const ts = this._terrainScale || 1;
          const srcX = Math.max(0, sx0 * ts);
          const srcY = Math.max(0, sy0 * ts);
          const srcW = Math.min(terrainCanvas.width - srcX, sw * ts);
          const srcH = Math.min(terrainCanvas.height - srcY, sh * ts);
          if (srcW > 1 && srcH > 1) {
            ctx.save();
            const activeMode = this.mapConfig.activeMode;
            const reliefAlpha =
              activeMode === 'political' || activeMode === 'administrative' || activeMode === 'military'
                ? (isLight ? 0.86 : 0.92)
                : 0.54;
            ctx.globalAlpha = reliefAlpha;
            ctx.drawImage(terrainCanvas, srcX, srcY, srcW, srcH, sx0, sy0, srcW / ts, srcH / ts);
            ctx.restore();
          }
        }
      }
    }

    // LAYER 1C: Núcleos provinciais de grande estratégia. A província deixa
    // de ser apenas uma textura ou um ícone: em zoom tático ela ganha uma
    // malha urbana, vias, quarteirões e um centro administrativo, sempre
    // recortados pelo contorno geográfico real da topologia.

    // LAYER 2: Shared-Arc Provincial / State Borders (viewport-culled single pass)
    if (layers.provincialBorders !== false) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = isLight
        ? this.mapConfig.activeMode === 'administrative' ? 'rgba(51, 65, 85, 0.55)' : 'rgba(71, 85, 105, 0.34)'
        : this.mapConfig.activeMode === 'administrative' ? 'rgba(226, 232, 240, 0.35)' : 'rgba(255, 255, 255, 0.16)';
      // Espessura em pixels de tela: sem piso em unidades do mapa, para que
      // a borda não vire uma faixa quando o zoom chega a centenas de vezes.
      ctx.lineWidth = (this.cam.scale > 2 ? 0.9 : 0.65) / this.cam.scale;
      ctx.setLineDash([]);
      ctx.beginPath();
      for (let a = 0; a < this.decodedArcsXY.length; a++) {
        const gA = this.arcGeomA[a];
        const gB = this.arcGeomB[a];
        if (gA === -1 || gB === -1) continue;
        if (provs[gA]?.ownerId !== provs[gB]?.ownerId) continue;
        const off = a * 4;
        if (arcBbox[off + 2] < vx0 || arcBbox[off] > vx1 || arcBbox[off + 3] < vy0 || arcBbox[off + 1] > vy1) continue;
        const pts = this.decodedArcsXY[a];
        if (!pts || pts.length < 2) continue;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      }
      ctx.stroke();
      ctx.restore();
    }

    // LAYER 3: Shared-Arc National Borders & Coastlines (viewport-culled dual-casing style)
    if (layers.nationalBorders !== false) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Collect visible international land border arcs once, then stroke casing + inner border
      // O estado de tracejado é explícito: evita que a camada provincial contamine
      // fronteiras nacionais e costas em implementações Canvas2D diferentes.
      ctx.setLineDash([]);
      ctx.beginPath();
      for (let a = 0; a < this.decodedArcsXY.length; a++) {
        const gA = this.arcGeomA[a];
        const gB = this.arcGeomB[a];
        if (gA === -1 || gB === -1) continue;
        if (provs[gA]?.ownerId === provs[gB]?.ownerId) continue;
        const off = a * 4;
        if (arcBbox[off + 2] < vx0 || arcBbox[off] > vx1 || arcBbox[off + 3] < vy0 || arcBbox[off + 1] > vy1) continue;
        const pts = this.decodedArcsXY[a];
        if (!pts || pts.length < 2) continue;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      }

      // 3A: Soft outer casing
      ctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.65)' : 'rgba(7, 12, 20, 0.72)';
      ctx.lineWidth = 2.5 / this.cam.scale;
      ctx.stroke();

      // 3B: Crisp inner stroke (reuses the exact same path!)
      ctx.strokeStyle = isLight ? '#5E6B7B' : 'rgba(226, 232, 240, 0.56)';
      ctx.lineWidth = 1.15 / this.cam.scale;
      ctx.stroke();

      // 3B-bis: Occupation frontline contour. A assinatura só precisa ser
      // recalculada quando chega um novo snapshot do estado; antes ela era
      // reconstruída em todos os frames, mesmo durante animação de unidades.
      let occSig = this._occFrontCache.stateSeq === this._stateSyncSeq
        ? this._occFrontCache.sig
        : '';
      if (this._occFrontCache.stateSeq !== this._stateSyncSeq) {
        const occupiedParts = [];
        for (let i = 0; i < provs.length; i++) {
          const p = provs[i];
          if (p && p.occupiedBy && p.occupiedBy !== p.ownerId) {
            occupiedParts.push(`${i}:${p.occupiedBy}`);
          }
        }
        occSig = occupiedParts.join('|');
        this._occFrontCache.stateSeq = this._stateSyncSeq;
      }
      if (occSig !== this._occFrontCache.sig) {
        if (!occSig) {
          this._occFrontCache = { sig: '', buckets: null, stateSeq: this._stateSyncSeq };
        } else {
          const buckets = new Map();
          for (let a = 0; a < this.decodedArcsXY.length; a++) {
            const gA = this.arcGeomA[a];
            const gB = this.arcGeomB[a];
            if (gA === -1 || gB === -1) continue;
            const pA = provs[gA];
            const pB = provs[gB];
            if (!pA || !pB) continue;
            const occA = pA.occupiedBy && pA.occupiedBy !== pA.ownerId ? pA.occupiedBy : null;
            const occB = pB.occupiedBy && pB.occupiedBy !== pB.ownerId ? pB.occupiedBy : null;
            if (!occA && !occB) continue;
            const ctrlA = occA || pA.ownerId;
            const ctrlB = occB || pB.ownerId;
            if (ctrlA === ctrlB) continue;
            const pts = this.decodedArcsXY[a];
            if (!pts || pts.length < 2) continue;
            const frontId = occA || occB;
            let bucket = buckets.get(frontId);
            if (!bucket) {
              bucket = [];
              buckets.set(frontId, bucket);
            }
            bucket.push(pts);
          }
          this._occFrontCache = { sig: occSig, buckets: buckets.size > 0 ? buckets : null, stateSeq: this._stateSyncSeq };
        }
      }
      const occFrontBuckets = this._occFrontCache.buckets;
      if (occFrontBuckets) {
        ctx.beginPath();
        for (const arcsList of occFrontBuckets.values()) {
          for (const pts of arcsList) {
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
          }
        }
        ctx.strokeStyle = 'rgba(7, 12, 20, 0.88)';
        ctx.lineWidth = 3.6 / this.cam.scale;
        ctx.stroke();
        ctx.lineWidth = 2.05 / this.cam.scale;
        for (const [occId, arcsList] of occFrontBuckets.entries()) {
          ctx.strokeStyle = this.state.countries?.[occId]?.color || '#EF4444';
          ctx.beginPath();
          for (const pts of arcsList) {
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
          }
          ctx.stroke();
        }
      }

      // 3C: Coastlines (viewport-culled)
      ctx.setLineDash([]);
      ctx.strokeStyle = isLight ? '#6E9AC9' : 'rgba(10, 19, 31, 0.85)';
      ctx.lineWidth = 0.95 / this.cam.scale;
      ctx.beginPath();
      for (let a = 0; a < this.decodedArcsXY.length; a++) {
        if (this.arcGeomA[a] === -1 || this.arcGeomB[a] !== -1) continue;
        const off = a * 4;
        if (arcBbox[off + 2] < vx0 || arcBbox[off] > vx1 || arcBbox[off + 3] < vy0 || arcBbox[off + 1] > vy1) continue;
        const pts = this.decodedArcsXY[a];
        if (!pts || pts.length < 2) continue;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      }
      ctx.stroke();

      // 3C-bis: Contorno real do teatro (viewport-culled)
      if (frame.isTheater) {
        ctx.strokeStyle = isLight ? '#92400E' : 'rgba(212, 164, 74, 0.88)';
        ctx.lineWidth = 2.4 / this.cam.scale;
        ctx.beginPath();
        for (let a = 0; a < this.decodedArcsXY.length; a++) {
          const gA = this.arcGeomA[a];
          const gB = this.arcGeomB[a];
          if (gA === -1 || gB === -1) continue;
          const inA = provs[gA]?.inTheater !== false;
          const inB = provs[gB]?.inTheater !== false;
          if (inA === inB) continue;
          const off = a * 4;
          if (arcBbox[off + 2] < vx0 || arcBbox[off] > vx1 || arcBbox[off + 3] < vy0 || arcBbox[off + 1] > vy1) continue;
          const pts = this.decodedArcsXY[a];
          if (!pts || pts.length < 2) continue;
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // LAYER 3D: Fixed Province-to-Province Land March Routes & Center Hub Nodes
    // A camada de fronteiras pode estar desligada; ainda assim o estado de
    // tracejado deve ser limpo antes de desenhar rotas e destaques.
    ctx.setLineDash([]);
    if (layers.fixedRoutes !== false || (reach && reach.unit.domain === 'land')) {
      this.drawFixedRoutesLayer(ctx, isLight, reach, vx0, vy0, vx1, vy1);
    }

    // Hovered destination province outline while a unit is selected
    if (reach && this.hoveredProvIdx !== null && this.geom[this.hoveredProvIdx] && !this.hoveredUnit) {
      const hg = this.geom[this.hoveredProvIdx];
      const rCode = reach.status[this.hoveredProvIdx] || 0;
      ctx.save();
      ctx.beginPath();
      for (const ring of hg.ringsXY) {
        if (ring.length < 3) continue;
        ctx.moveTo(ring[0][0], ring[0][1]);
        for (let k = 1; k < ring.length; k++) ctx.lineTo(ring[k][0], ring[k][1]);
        ctx.closePath();
      }
      ctx.strokeStyle =
        rCode === 0
          ? 'rgba(239, 68, 68, 0.78)'
          : rCode === 3
            ? '#F87171'
            : rCode === 2 || rCode === 4
              ? '#34D399'
              : reach.unit.domain === 'naval'
                ? '#38BDF8'
                : '#A3E635';
      ctx.lineWidth = 2.2 / this.cam.scale;
      if (rCode === 0) ctx.setLineDash([4 / this.cam.scale, 3 / this.cam.scale]);
      ctx.stroke();
      ctx.restore();
    }

    // Selected Province Highlight (when not in active unit move-order mode)
    if (!reach && this.selectedProvIdx !== null && this.geom[this.selectedProvIdx]) {
      const sg = this.geom[this.selectedProvIdx];
      ctx.beginPath();
      for (const ring of sg.ringsXY) {
        if (ring.length < 3) continue;
        ctx.moveTo(ring[0][0], ring[0][1]);
        for (let k = 1; k < ring.length; k++) ctx.lineTo(ring[k][0], ring[k][1]);
        ctx.closePath();
      }
      ctx.fillStyle = isLight ? 'rgba(212, 164, 74, 0.28)' : 'rgba(244, 227, 188, 0.20)';
      ctx.fill();
      ctx.strokeStyle = isLight ? '#B45309' : '#F4E3BC';
      // Contorno cartográfico selecionado: casing escuro + linha interna
      // dourada, seguindo exatamente os anéis reais da topologia.
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(7, 12, 20, 0.92)';
      ctx.lineWidth = 4.6 / this.cam.scale;
      ctx.stroke();
      ctx.strokeStyle = isLight ? '#B45309' : '#F4E3BC';
      ctx.lineWidth = 2.4 / this.cam.scale;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    this.drawScreenSpaceOverlays(ctx, isLight, frame, layers, provs, playerId, false);
  }

  drawScreenSpaceOverlays(ctx, isLight, frame, layers, provs, playerId, skipFog2D = false) {
    // LAYER 4 + LAYER 5: Direct screen-space labels & strategic icons (zero offscreen full-screen double-blit)
    const labelBoxes = [];
    if (layers.labels !== false) {
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.beginPath();
      ctx.rect(frame.x, frame.y, frame.w, frame.h);
      ctx.clip();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      if (this.cam.scale < 2.1) {
        const lblKey = `${this.state.campaign?.id || 'world'}|${playerId}|${this._overlayOwnershipSig || ''}`;
        if (this._countryLabelCacheKey !== lblKey) {
          const countryAcc = {};
          for (let i = 0; i < provs.length; i++) {
            const p = provs[i];
            const g = this.geom[i];
            if (!p || !g || !g.bbox || p.inTheater === false) continue;
            const area = Math.max(0.2, (g.bbox[2] - g.bbox[0]) * (g.bbox[3] - g.bbox[1]));
            if (!countryAcc[p.ownerId]) {
              countryAcc[p.ownerId] = { wx: 0, wy: 0, w: 0, maxArea: -1, mainCenter: g.centerXY };
            }
            const acc = countryAcc[p.ownerId];
            acc.wx += g.centerXY[0] * area;
            acc.wy += g.centerXY[1] * area;
            acc.w += area;
            if (area > acc.maxArea) {
              acc.maxArea = area;
              acc.mainCenter = g.centerXY;
            }
          }

          this._countryLabelItems = Object.entries(countryAcc)
            .map(([cid, acc]) => {
              const cx = acc.w > 1800 ? acc.mainCenter[0] : acc.wx / acc.w;
              const cy = acc.w > 1800 ? acc.mainCenter[1] : acc.wy / acc.w;
              return { cid, weight: acc.w + (cid === playerId ? 5000 : 0), cx, cy };
            })
            .sort((a, b) => b.weight - a.weight);
          this._countryLabelCacheKey = lblKey;
        }

        const cFont = `600 ${Math.round(Math.min(13, 10 + this.cam.scale * 1.1))}px system-ui, -apple-system, sans-serif`;
        ctx.font = cFont;

        for (let idxItem = 0; idxItem < this._countryLabelItems.length; idxItem++) {
          const it = this._countryLabelItems[idxItem];
          const sx = it.cx * this.cam.scale + this.cam.x;
          const sy = it.cy * this.cam.scale + this.cam.y;
          if (sx < -60 || sx > this.viewW + 60 || sy < -20 || sy > this.viewH + 20) continue;

          const country = this.state.countries[it.cid];
          if (!country) continue;
          const label = (country.baseName || country.name).toUpperCase();
          const halfW = this.measureTextCached(ctx, cFont, label) / 2 + 4;
          const halfH = 7;
          const box = { x1: sx - halfW, y1: sy - halfH, x2: sx + halfW, y2: sy + halfH };

          if (labelBoxes.some((b) => boxesOverlap(box, b, 6))) continue;
          labelBoxes.push(box);

          const cStroke = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(10, 17, 26, 0.90)';
          const cFill =
            it.cid === playerId
              ? isLight ? '#92400E' : '#F4E3BC'
              : isLight ? '#1E293B' : 'rgba(241, 245, 249, 0.92)';
          this._drawStrokedLabelSprite(ctx, label, cFont, cStroke, 3, cFill, sx, sy, 'middle');
        }
      } else {
        const orderKey = `${this.state.campaign?.id || 'world'}|${this._overlayStructSig || ''}`;
        if (this._provLabelOrderKey !== orderKey) {
          const list = [];
          for (let i = 0; i < this.geom.length; i++) {
            const g = this.geom[i];
            const p = provs[i];
            if (!p || !g || !g.bbox || p.inTheater === false) continue;
            const area = (g.bbox[2] - g.bbox[0]) * (g.bbox[3] - g.bbox[1]);
            list.push({ i, prio: area + (p.isCapital ? 500 : 0) });
          }
          list.sort((a, b) => b.prio - a.prio);
          this._provLabelOrder = list.map((x) => x.i);
          this._provLabelOrderKey = orderKey;
        }

        const pFont = `600 11px system-ui, -apple-system, sans-serif`;
        ctx.font = pFont;
        const labelStroke = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(10, 17, 26, 0.90)';
        const labelFill = isLight ? '#1E293B' : 'rgba(226, 232, 240, 0.92)';
        const selFill = isLight ? '#92400E' : '#F4E3BC';

        const drawOneProvLabel = (idx) => {
          const g = this.geom[idx];
          const p = provs[idx];
          if (!p || !g || p.inTheater === false) return;
          const sx = g.centerXY[0] * this.cam.scale + this.cam.x;
          const sy = g.centerXY[1] * this.cam.scale + this.cam.y;
          if (sx < -60 || sx > this.viewW + 60 || sy < -20 || sy > this.viewH + 20) return;

          const label = p.name;
          const halfW = this.measureTextCached(ctx, pFont, label) / 2 + 4;
          const halfH = 7;
          const box = { x1: sx - halfW, y1: sy - halfH, x2: sx + halfW, y2: sy + halfH };
          const isSel = idx === this.selectedProvIdx;
          if (!isSel && labelBoxes.some((b) => boxesOverlap(box, b, 5))) return;
          labelBoxes.push(box);

          this._drawStrokedLabelSprite(ctx, label, pFont, labelStroke, 2.8, isSel ? selFill : labelFill, sx, sy, 'middle');
        };

        if (this.selectedProvIdx !== null && this.selectedProvIdx >= 0) {
          drawOneProvLabel(this.selectedProvIdx);
        }
        const order = this._provLabelOrder;
        for (let k = 0; k < order.length; k++) {
          const idx = order[k];
          if (idx === this.selectedProvIdx) continue;
          drawOneProvLabel(idx);
        }
      }
      ctx.restore();
    }

    // Dynamic Layers (5: Icons, 5B: War overlays, 5C: 2D fog if needed, 6: Units/Battles) clipped inside frame
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.beginPath();
    ctx.rect(frame.x, frame.y, frame.w, frame.h);
    ctx.clip();

    // O mapa principal pode estar sendo renderizado em WebGL2. As cidades e
    // estruturas são elementos interativos 2D, portanto precisam ser
    // desenhadas explicitamente por cima da textura GPU nesta rota também.
    ctx.save();
    ctx.translate(this.cam.x, this.cam.y);
    ctx.scale(this.cam.scale, this.cam.scale);
    const overlayVx0 = -this.cam.x / this.cam.scale - 40;
    const overlayVy0 = -this.cam.y / this.cam.scale - 40;
    const overlayVx1 = (this.viewW - this.cam.x) / this.cam.scale + 40;
    const overlayVy1 = (this.viewH - this.cam.y) / this.cam.scale + 40;
    ctx.restore();

    // LAYER 5: Strategic Dynamic Icons
    this.renderedIcons = this.collectStrategicIcons(labelBoxes);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const activeMenuOption = this.renderedIcons.find(
      (ic) => ic.kind === 'province-menu-option' && ic.menuProvIdx === this.activeProvinceMenuIdx
    );
    if (activeMenuOption) {
      const menuOuterRadius = activeMenuOption.menuRadius + 30;
      ctx.save();
      ctx.beginPath();
      ctx.arc(activeMenuOption.menuCenterX, activeMenuOption.menuCenterY, menuOuterRadius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(7, 13, 22, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(244, 227, 188, 0.48)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(activeMenuOption.menuCenterX, activeMenuOption.menuCenterY, Math.max(34, activeMenuOption.menuRadius - 25), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    for (let k = 0; k < this.renderedIcons.length; k++) {
      const ic = this.renderedIcons[k];
      const isSelected = ic.id === this.selectedIconId || (this.hoveredIcon && ic.id === this.hoveredIcon.id);
      const icRatio = Math.max(0.48, Math.min(1.0, ic.radius / 9.5));
      const isProvinceMarker = ic.kind === 'province-menu';
      const isMenuOption = ic.kind === 'province-menu-option';
      const isDeepProvinceView = isProvinceMarker && this.cam.scale >= 3.15;
      const markerRadius = isDeepProvinceView ? Math.max(2.6, Math.min(4.2, ic.radius * 0.46)) : ic.radius;

      ctx.beginPath();
      ctx.arc(ic.sx, ic.sy, markerRadius, 0, Math.PI * 2);
      ctx.fillStyle = ic.bg;
      ctx.fill();
      ctx.lineWidth = (isSelected || isProvinceMarker ? (isDeepProvinceView ? 1.15 : 2) : 1.1) * icRatio;
      ctx.strokeStyle = isSelected || isProvinceMarker ? '#F4E3BC' : 'rgba(255, 255, 255, 0.35)';
      ctx.stroke();

      if (!isDeepProvinceView || isSelected || ic.menuOpen) {
        ctx.fillStyle = ic.color;
        ctx.font = `700 ${Math.max(5.5, (isProvinceMarker ? 11 : ic.isCluster ? 9 : 10) * icRatio).toFixed(1)}px system-ui, sans-serif`;
        ctx.fillText(ic.glyph, ic.sx, ic.sy + 0.4 * icRatio);
      }

      if (isProvinceMarker && ic.menuOpen) {
        ctx.beginPath();
        ctx.arc(ic.sx, ic.sy, Math.max(markerRadius + 5, 11 * icRatio), 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(244, 227, 188, 0.34)';
        ctx.lineWidth = Math.max(0.8, 1.1 * icRatio);
        ctx.setLineDash([2.5, 3.5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (isMenuOption) {
        const optionLabel = ic.label.split(' · ')[0];
        const labelFont = `700 ${Math.max(9.5, 10.5 * icRatio).toFixed(1)}px system-ui, sans-serif`;
        ctx.font = labelFont;
        const labelWidth = this.measureTextCached(ctx, labelFont, optionLabel) + 14;
        const labelHeight = 20;
        const labelX = ic.sx - labelWidth / 2;
        const labelY = ic.sy + ic.radius + 9;
        ctx.fillStyle = 'rgba(3, 8, 16, 0.94)';
        ctx.strokeStyle = 'rgba(244, 227, 188, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        addRoundRectPath(ctx, labelX, labelY, labelWidth, labelHeight, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(optionLabel, ic.sx, labelY + labelHeight / 2 + 0.5);
      }

      if (ic.isCluster) {
        const bx = ic.sx + 7.5 * icRatio;
        const by = ic.sy - 6.8 * icRatio;
        const br = Math.max(3.6, 5.8 * icRatio);
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = '#D4A44A';
        ctx.fill();
        ctx.fillStyle = '#0B131E';
        ctx.font = `700 ${Math.max(5.5, 8.2 * icRatio).toFixed(1)}px ui-monospace, monospace`;
        ctx.fillText(String(ic.clusterCount), bx, by + 0.4);
      }
    }

    // Atualiza contexto de Névoa de Guerra com cache por revisão real de visão
    const year = this.state.year || 1900;
    const eraBracket = year >= 2000 ? 5 : year >= 1980 ? 4 : year >= 1950 ? 3 : year >= 1936 ? 2 : year >= 1914 ? 1 : 0;
    const visionKey = `${playerId}|${this.fogRevision}|${eraBracket}`;
    if (this._visionCacheKey !== visionKey || !this._cachedVisionCtx) {
      this._cachedVisionCtx = buildVisionContext(this.state, playerId);
      this._visionCacheKey = visionKey;
    }
    this.currentVisionCtx = this._cachedVisionCtx;

    // LAYER 5B: Fortificações, Barras de Cerco e Marcadores de Ocupação
    this.drawWarOverlaysLayer(ctx, isLight);

    // LAYER 5C: Cortina de Fumaça / Névoa de Guerra (pula no Canvas 2D quando já desenhada na GPU em WebGL2!)
    if (!skipFog2D) {
      this.drawFogOfWarLayer(ctx, isLight);
    }

    // LAYER 6: Real Land, Naval & Air Military Units + Tactical Routes
    this.drawMilitaryUnitsLayer(ctx, isLight);

    ctx.restore();

    // LAYER 7: Moldura cartográfica dupla (borda em latão, régua de coordenadas e placa do teatro)
    this.drawMapFrameOverlay(ctx, isLight, frame);
  }

  _ensureUnitByIdMap() {
    if (this._unitByIdSeq === this._stateSyncSeq) return this._unitByIdMap;
    const unitById = this._unitByIdMap;
    unitById.clear();
    const units = this.state?.units || [];
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u) unitById.set(u.id, u);
    }
    this._unitByIdSeq = this._stateSyncSeq;
    return unitById;
  }

  // World-space Fog of War updater using 100% GPU-native WebGL2 FBOs (zero Canvas2D-to-WebGL upload stalls!)
  updateWorldFogTexture(vision, isLight, time = performance.now()) {
    if (!this.glEngine?.ready || !vision || !this.state || !this.geom) return;

    const fw = this.isMobile ? 768 : 1024;
    const fh = Math.round(fw * (WORLD_H / WORLD_W));
    const revKey = `${this.fogRevision}|${this.state.playerCountryId}|${isLight ? 1 : 0}|${fw}`;
    const minIntervalMs = this.isMobile ? 240 : 160;

    if (this._worldFogRevKey === revKey && (!this.isSimPlaying || time - this._worldFogDrawMs < minIntervalMs)) {
      return;
    }

    const unitById = this._ensureUnitByIdMap();
    let hasMovingFogUnit = false;
    if (this.isSimPlaying) {
      const us = vision.unitSources;
      for (let i = 0; i < us.length; i++) {
        if (unitById.get(us[i].unitId)?.moving) {
          hasMovingFogUnit = true;
          break;
        }
      }
    }
    const stoppedMoving = Boolean(this._hadMovingFogUnit && !hasMovingFogUnit);
    if (this._worldFogRevKey === revKey && !stoppedMoving && !hasMovingFogUnit) {
      return;
    }
    this._hadMovingFogUnit = hasMovingFogUnit;

    const unitSources = vision.unitSources || [];
    const nUnits = unitSources.length;
    if (!this._fogUnitXYR || this._fogUnitXYR.length < nUnits * 4) {
      this._fogUnitXYR = new Float32Array(Math.max(256, nUnits * 2) * 4);
    }
    const uArr = this._fogUnitXYR;
    for (let i = 0; i < nUnits; i++) {
      const s = unitSources[i];
      const liveUnit = unitById.get(s.unitId);
      const pose = liveUnit ? this.sampleUnitVisualPose(liveUnit, time) : s;
      const [wx, wy] = projectLonLat(pose.lon, pose.lat);
      const cosLat = Math.max(0.22, Math.cos((pose.lat * Math.PI) / 180));
      const dLon = s.radiusKm / (111.32 * cosLat);
      const [wx1] = projectLonLat(pose.lon + dLon, pose.lat);
      const rWorld = Math.max(4, Math.abs(wx1 - wx));
      const base = i * 4;
      uArr[base] = wx;
      uArr[base + 1] = wy;
      uArr[base + 2] = rWorld;
      uArr[base + 3] = rWorld;
    }

    this._worldFogRevKey = revKey;
    this._worldFogDrawMs = time;
    this._glSceneEpoch += 1;
    this.glEngine.syncGpuFog(
      vision.ownedProvSet,
      (this.state.provinces || []).length,
      uArr,
      nUnits,
      isLight,
      fw,
      fh,
      `${this._staticFogMaskSig || ''}|${this.state.campaign?.id || 'world'}`
    );
  }

  drawMapFrameOverlay(ctx, isLight, frame) {
    if (!frame || frame.w < 60 || frame.h < 40) return;
    const { x, y, w, h, isTheater } = frame;
    const camp = this.state?.campaign;
    const borderCol = isLight ? '#5C4B2D' : '#C9A24E';
    const outerCol = isLight ? '#2D2618' : '#0B1018';
    const innerRule = isLight ? 'rgba(92, 75, 45, 0.72)' : 'rgba(244, 227, 188, 0.45)';
    const bandW = 6;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Moldura dupla externa (efeito atlas histórico)
    ctx.lineWidth = bandW + 3;
    ctx.strokeStyle = outerCol;
    ctx.strokeRect(x - bandW * 0.5, y - bandW * 0.5, w + bandW, h + bandW);

    ctx.lineWidth = bandW - 1.5;
    ctx.strokeStyle = borderCol;
    ctx.strokeRect(x - bandW * 0.5, y - bandW * 0.5, w + bandW, h + bandW);

    // Marcas alternadas de régua (meridianos/paralelos) na borda da moldura
    const tickPx = 42;
    ctx.save();
    ctx.fillStyle = outerCol;
    const hTicks = Math.max(2, Math.floor(w / tickPx));
    const stepX = w / hTicks;
    for (let i = 0; i < hTicks; i += 2) {
      ctx.fillRect(x + i * stepX, y - bandW + 0.8, stepX, bandW - 1.6);
      ctx.fillRect(x + i * stepX, y + h + 0.8, stepX, bandW - 1.6);
    }
    const vTicks = Math.max(2, Math.floor(h / tickPx));
    const stepY = h / vTicks;
    for (let j = 0; j < vTicks; j += 2) {
      ctx.fillRect(x - bandW + 0.8, y + j * stepY, bandW - 1.6, stepY);
      ctx.fillRect(x + w + 0.8, y + j * stepY, bandW - 1.6, stepY);
    }
    ctx.restore();

    // Filete interno fino
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = innerRule;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

    // Cantoneiras clássicas em latão nos 4 cantos
    const cLen = Math.min(20, w * 0.08, h * 0.08);
    ctx.strokeStyle = isLight ? '#F4E3BC' : '#F4E3BC';
    ctx.lineWidth = 2;
    const drawCorner = (cx, cy, dx, dy) => {
      ctx.beginPath();
      ctx.moveTo(cx + dx * cLen, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * cLen);
      ctx.stroke();
    };
    drawCorner(x - bandW, y - bandW, 1, 1);
    drawCorner(x + w + bandW, y - bandW, -1, 1);
    drawCorner(x - bandW, y + h + bandW, 1, -1);
    drawCorner(x + w + bandW, y + h + bandW, -1, -1);

    // Placa cartográfica discreta com o título da campanha (no canto inferior esquerdo da moldura)
    if (camp?.title) {
      const title = isTheater ? `${camp.title.toUpperCase()} · ${this.state.year || camp.startYear}` : `${camp.title.toUpperCase()} · ${this.state.year || 1900}`;
      const titleFont = '700 10.5px Georgia, "Times New Roman", serif';
      ctx.font = titleFont;
      const tw = this.measureTextCached(ctx, titleFont, title);
      const px = Math.max(12, x + 12);
      const py = Math.min(this.viewH - 36, y + h - 30);
      if (py > y + 24 && px + tw + 20 < this.viewW - 8) {
        ctx.fillStyle = isLight ? 'rgba(244, 236, 214, 0.92)' : 'rgba(9, 14, 24, 0.86)';
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1.2;
        ctx.fillRect(px, py, tw + 18, 22);
        ctx.strokeRect(px, py, tw + 18, 22);
        ctx.fillStyle = isLight ? '#2D2618' : '#F4E3BC';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(title, px + 9, py + 11.5);
      }
    }

    ctx.restore();
  }

  drawFogOfWarLayer(ctx, isLight) {
    const vision = this.currentVisionCtx;
    if (!vision || !this.state || !this.geom || this.viewW <= 0 || this.viewH <= 0) return;

    const scale = this.cam.scale || 1;
    const camX = this.cam.x || 0;
    const camY = this.cam.y || 0;
    const time = this.animTime || performance.now();

    // Canvas auxiliar em resolução reduzida + pincel radial pré-assado (zero createRadialGradient por frame!)
    const ds = this.isMobile ? 0.35 : 0.45;
    const fw = Math.max(2, Math.ceil(this.viewW * ds));
    const fh = Math.max(2, Math.ceil(this.viewH * ds));
    if (!this.fogCanvas) {
      this.fogCanvas = document.createElement('canvas');
    }
    const sizeChanged = this.fogCanvas.width !== fw || this.fogCanvas.height !== fh;
    if (sizeChanged) {
      this.fogCanvas.width = fw;
      this.fogCanvas.height = fh;
    }

    const unitById = this._ensureUnitByIdMap();

    const camKey = `${scale.toFixed(3)}|${Math.round(camX)}|${Math.round(camY)}|${this.fogRevision}|${isLight ? 1 : 0}|${vision.unitSources.length}`;
    const hasMovingFogUnit =
      this.isSimPlaying && vision.unitSources.some((s) => unitById.get(s.unitId)?.moving);
    const cacheIntervalMs = this.isMobile ? 180 : 120;
    const canReuseFog =
      !sizeChanged &&
      this.lastFogCamKey === camKey &&
      (!hasMovingFogUnit || time - this.lastFogDrawMs < cacheIntervalMs);

    if (!canReuseFog) {
      const fctx = this.fogCanvas.getContext('2d');
      if (!fctx) return;

      fctx.save();
      fctx.setTransform(1, 0, 0, 1, 0, 0);
      fctx.clearRect(0, 0, fw, fh);

      // Véu de fumaça escuro sobre territórios estrangeiros sem presença de unidades (mantém fronteiras legíveis)
      fctx.globalCompositeOperation = 'source-over';
      fctx.fillStyle = isLight ? 'rgba(30, 36, 46, 0.52)' : 'rgba(6, 10, 18, 0.66)';
      fctx.fillRect(0, 0, fw, fh);

      // Recorta buracos de visão onde há território próprio/ocupado/aliado ou unidades
      fctx.globalCompositeOperation = 'destination-out';
      fctx.scale(ds, ds);

      // 1. Províncias próprias, ocupadas ou de aliados/subordinados (100% reveladas, viewport-culled e em lote)
      fctx.fillStyle = 'rgba(0, 0, 0, 1)';
      const provs = this.state.provinces || [];
      const fVx0 = -camX / scale - 40;
      const fVy0 = -camY / scale - 40;
      const fVx1 = (this.viewW - camX) / scale + 40;
      const fVy1 = (this.viewH - camY) / scale + 40;
      fctx.beginPath();
      for (const pIdx of vision.ownedProvSet) {
        const g = this.geom[pIdx];
        const p = provs[pIdx];
        if (!g || !g.ringsXY || !p) continue;
        if (g.bboxXY && g.bbox) {
          const isWideSpan = g.bbox[2] - g.bbox[0] > 160;
          if (!isWideSpan && (g.bboxXY[2] < fVx0 || g.bboxXY[0] > fVx1 || g.bboxXY[3] < fVy0 || g.bboxXY[1] > fVy1)) {
            continue;
          }
        }
        for (let r = 0; r < g.ringsXY.length; r++) {
          const ring = g.ringsXY[r];
          if (!ring || ring.length < 3) continue;
          fctx.moveTo(ring[0][0] * scale + camX, ring[0][1] * scale + camY);
          for (let k = 1; k < ring.length; k++) {
            fctx.lineTo(ring[k][0] * scale + camX, ring[k][1] * scale + camY);
          }
          fctx.closePath();
        }
      }
      fctx.fill();

      const brush = this.ensureFogBrush();
      // 2. Campo de visão móvel de cada unidade própria/aliada usando máscara radial reutilizável
      for (let i = 0; i < vision.unitSources.length; i++) {
        const s = vision.unitSources[i];
        const liveUnit = unitById.get(s.unitId);
        const pose = liveUnit ? this.sampleUnitVisualPose(liveUnit, time) : s;
        const [wx, wy] = projectLonLat(pose.lon, pose.lat);
        const sx = wx * scale + camX;
        const sy = wy * scale + camY;
        const cosLat = Math.max(0.22, Math.cos((pose.lat * Math.PI) / 180));
        const dLon = s.radiusKm / (111.32 * cosLat);
        const [wx1] = projectLonLat(pose.lon + dLon, pose.lat);
        const rPx = Math.max(4, Math.abs(wx1 - wx) * scale);
        if (sx + rPx < -20 || sx - rPx > this.viewW + 20 || sy + rPx < -20 || sy - rPx > this.viewH + 20) continue;
        if (brush) {
          fctx.drawImage(brush, sx - rPx, sy - rPx, rPx * 2, rPx * 2);
        } else {
          fctx.beginPath();
          fctx.arc(sx, sy, rPx, 0, Math.PI * 2);
          fctx.fill();
        }
      }

      fctx.restore();
      this.lastFogCamKey = camKey;
      this.lastFogDrawMs = time;
    }

    const kmToScreenPx = (lon, lat, km) => {
      const cosLat = Math.max(0.22, Math.cos((lat * Math.PI) / 180));
      const dLon = km / (111.32 * cosLat);
      const [wx0] = projectLonLat(lon, lat);
      const [wx1] = projectLonLat(lon + dLon, lat);
      return Math.max(4, Math.abs(wx1 - wx0) * scale);
    };

    // Compõe a cortina de fumaça suavizada sobre o mapa
    ctx.save();
    ctx.drawImage(this.fogCanvas, 0, 0, this.viewW, this.viewH);

    // 4. Quando unidade(s) própria(s)/aliada(s) estão selecionadas, desenha raio de visão
    //    e alcance proporcional de combate
    if (this.selectedUnitIds.size > 0) {
      let drawnRings = 0;
      for (const selId of this.selectedUnitIds) {
        if (drawnRings >= 8) break;
        const selUnit = unitById.get(selId);
        if (!selUnit || !vision.sharedIds.has(selUnit.ownerId)) continue;
        drawnRings += 1;
        const pose = this.sampleUnitVisualPose(selUnit, time);
        const [wx, wy] = projectLonLat(pose.lon, pose.lat);
        const sx = wx * scale + camX;
        const sy = wy * scale + camY;
        const visKm = getUnitVisionRadiusKm(selUnit, this.state.year || 1900);
        const visR = kmToScreenPx(pose.lon, pose.lat, visKm);

        ctx.save();
        ctx.strokeStyle = 'rgba(244, 211, 128, 0.45)';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(sx, sy, visR, 0, Math.PI * 2);
        ctx.stroke();

        // Anel interno discreto de contato de combate (separado do alcance de visão)
        const combatKm = CONTACT_RADIUS_KM[selUnit.domain] || 14;
        const combatR = kmToScreenPx(pose.lon, pose.lat, combatKm);
        if (combatR >= 4) {
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
          ctx.lineWidth = 1.15;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(sx, sy, combatR, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }

  drawWarOverlaysLayer(ctx, isLight) {
    const provs = this.state?.provinces;
    if (!Array.isArray(provs) || provs.length === 0) return;
    const scale = this.cam.scale || 1;
    const ovScale = Math.max(0.48, Math.min(1.0, 0.24 + scale * 0.23));
    const playerId = this.state.playerCountryId;
    const goalProvSet = this._goalProvSet;
    if (this._goalProvSeq !== this._stateSyncSeq) {
      goalProvSet.clear();
      const wars = Array.isArray(this.state.wars) ? this.state.wars : [];
      for (let wi = 0; wi < wars.length; wi++) {
        const idxs = wars[wi]?.warGoal?.targetProvIdxs;
        if (!idxs) continue;
        for (let gi = 0; gi < idxs.length; gi++) goalProvSet.add(idxs[gi]);
      }
      this._goalProvSeq = this._stateSyncSeq;
    }
    const time = this.animTime || performance.now();

    for (let i = 0; i < provs.length; i++) {
      const p = provs[i];
      const g = this.geom[i];
      if (!p || !g || !g.centerXY || p.inTheater === false) continue;

      const isOccupied = Boolean(p.occupiedBy && p.occupiedBy !== p.ownerId);
      const isBesieged = !isOccupied && p.occupationProgress > 0 && p.occupationProgress < 100 && Boolean(p.occupationAttackerId);
      const isVisibleProv = !this.currentVisionCtx || isProvinceVisible(this.currentVisionCtx, p);
      const isSelectedProv = i === this.selectedProvIdx;
      const fortLvl = isVisibleProv ? Math.max(0, Math.floor(p.fortLevel || 0)) : 0;
      const isGoal = goalProvSet.has(p.idx);

      if (!isOccupied && !isBesieged && fortLvl <= 0 && !isGoal) continue;
      if (!isVisibleProv && !isGoal && p.ownerId !== playerId && p.occupiedBy !== playerId) continue;
      if (!isOccupied && !isBesieged && !isGoal && !isSelectedProv && scale < 1.85) continue;

      const sx = g.centerXY[0] * scale + this.cam.x;
      const sy = g.centerXY[1] * scale + this.cam.y;
      if (sx < -40 || sx > this.viewW + 40 || sy < -40 || sy > this.viewH + 40) continue;

      // 1. Escudo de Fortificação (nível 1..5) — proporcional ao zoom e oculto no zoom afastado
      if (fortLvl > 0 && (scale >= 1.85 || isSelectedProv || (scale >= 1.25 && (isBesieged || isOccupied || isGoal)))) {
        const fx = sx + 15 * ovScale;
        const fy = sy - 11 * ovScale;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(fx, fy - 7 * ovScale);
        ctx.lineTo(fx + 6.5 * ovScale, fy - 4.5 * ovScale);
        ctx.lineTo(fx + 5.5 * ovScale, fy + 2.5 * ovScale);
        ctx.lineTo(fx, fy + 7.2 * ovScale);
        ctx.lineTo(fx - 5.5 * ovScale, fy + 2.5 * ovScale);
        ctx.lineTo(fx - 6.5 * ovScale, fy - 4.5 * ovScale);
        ctx.closePath();
        ctx.fillStyle = isLight ? '#1E293B' : '#0B131E';
        ctx.fill();
        ctx.lineWidth = Math.max(0.8, 1.3 * ovScale);
        ctx.strokeStyle = isBesieged ? '#F59E0B' : '#CBD5E1';
        ctx.stroke();
        ctx.fillStyle = '#F8FAFC';
        ctx.font = `700 ${Math.max(5.5, 8.5 * ovScale).toFixed(1)}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(fortLvl), fx, fy + 0.5 * ovScale);
        ctx.restore();
      }

      // 2. Anel pulsante discreto para Objetivo de Guerra
      if (isGoal) {
        const pulse = Math.max(4.5, 10 * ovScale) + Math.sin(time / 240) * Math.max(1, 2.2 * ovScale);
        ctx.save();
        ctx.strokeStyle = isOccupied ? '#34D399' : '#F87171';
        ctx.lineWidth = Math.max(0.9, 1.4 * ovScale);
        ctx.setLineDash([Math.max(2, 3 * ovScale), Math.max(2, 3 * ovScale)]);
        ctx.beginPath();
        ctx.arc(sx, sy, pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 3. Barra de Cerco Progressivo (0..100%)
      if (isBesieged) {
        const pct = Math.max(2, Math.min(99, Math.round(p.occupationProgress || 0)));
        const atkCol = this.state.countries?.[p.occupationAttackerId]?.color || '#F59E0B';
        if (scale < 1.25 && !isSelectedProv) {
          // Zoom muito afastado: apenas ponto discreto
          ctx.save();
          ctx.fillStyle = atkCol;
          ctx.strokeStyle = 'rgba(11, 19, 30, 0.9)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else {
          const bw = 46 * ovScale;
          const bh = Math.max(3.5, 6 * ovScale);
          const bx = sx - bw / 2;
          const by = sy + 13 * ovScale;
          ctx.save();
          ctx.fillStyle = 'rgba(11, 19, 30, 0.94)';
          ctx.strokeStyle = atkCol;
          ctx.lineWidth = Math.max(0.8, 1.1 * ovScale);
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, 3 * ovScale);
          else ctx.rect(bx, by, bw, bh);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = atkCol;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bx + 1, by + 1, Math.max(1.5, (bw - 2) * (pct / 100)), Math.max(1.5, bh - 2), 2 * ovScale);
          else ctx.rect(bx + 1, by + 1, Math.max(1.5, (bw - 2) * (pct / 100)), Math.max(1.5, bh - 2));
          ctx.fill();

          if (scale >= 1.85 || isSelectedProv) {
            const label = `CERCO ${pct}%`;
            const sFont = `700 ${Math.max(5.5, 8 * ovScale).toFixed(1)}px ui-monospace, monospace`;
            const sLineW = Math.max(1.6, 2.6 * ovScale);
            this._drawStrokedLabelSprite(ctx, label, sFont, 'rgba(11, 19, 30, 0.92)', sLineW, '#FDE68A', sx, by - 1.5, 'bottom');
          }
          ctx.restore();
        }
      } else if (isOccupied && (scale >= 1.75 || isSelectedProv)) {
        // 4. Tag nítida de território ocupado (oculta no zoom afastado onde a hachura já informa!)
        const occCol = this.state.countries?.[p.occupiedBy]?.color || '#EF4444';
        const occShort = p.occupiedBy;
        ctx.save();
        const fontPx = Math.max(5.5, 8 * ovScale);
        const ocFont = `700 ${fontPx.toFixed(1)}px ui-monospace, monospace`;
        ctx.font = ocFont;
        const txt = `OCUP ${occShort}`;
        const tw = this.measureTextCached(ctx, ocFont, txt) + 8 * ovScale;
        const th = Math.max(8, 12 * ovScale);
        const bx = sx - tw / 2;
        const by = sy + 12 * ovScale;
        ctx.fillStyle = 'rgba(11, 19, 30, 0.92)';
        ctx.strokeStyle = occCol;
        ctx.lineWidth = Math.max(0.8, 1.2 * ovScale);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, tw, th, 3 * ovScale);
        else ctx.rect(bx, by, tw, th);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, sx, by + th * 0.54);
        ctx.restore();
      }
    }
  }

  getHeadingFromPoints(fromLon, fromLat, toLon, toLat) {
    const [cWX, cWY] = projectLonLat(fromLon, fromLat);
    const [nWX, nWY] = projectLonLat(toLon, toLat);
    let dx = nWX - cWX;
    if (dx > WORLD_W * 0.5) dx -= WORLD_W;
    if (dx < -WORLD_W * 0.5) dx += WORLD_W;
    const dy = nWY - cWY;
    if (Math.hypot(dx, dy) < 0.0001) {
      return { heading: 0.6, deg: 35, isLeft: false, dir8: 'SE', hasHeading: false };
    }
    const heading = Math.atan2(dy, dx);
    const deg = ((heading * 180) / Math.PI + 360) % 360;
    const isLeft = deg > 90 && deg < 270;

    let dir8 = 'E';
    if (deg >= 337.5 || deg < 22.5) dir8 = 'E';
    else if (deg >= 22.5 && deg < 67.5) dir8 = 'SE';
    else if (deg >= 67.5 && deg < 112.5) dir8 = 'S';
    else if (deg >= 112.5 && deg < 157.5) dir8 = 'SW';
    else if (deg >= 157.5 && deg < 202.5) dir8 = 'W';
    else if (deg >= 202.5 && deg < 247.5) dir8 = 'NW';
    else if (deg >= 247.5 && deg < 292.5) dir8 = 'N';
    else dir8 = 'NE';

    return { heading, deg, isLeft, dir8, hasHeading: true };
  }

  getUnitHeadingInfo(u) {
    if (!u.moving || !Array.isArray(u.route) || u.route.length === 0) {
      return { heading: 0.6, deg: 35, isLeft: false, dir8: 'SE', hasHeading: false };
    }
    const seg = u.route[u.segIdx] || u.route[0];
    if (!seg) {
      return { heading: 0.6, deg: 35, isLeft: false, dir8: 'SE', hasHeading: false };
    }
    return this.getHeadingFromPoints(u.lon, u.lat, seg.toLon, seg.toLat);
  }

  drawMilitaryUnitsLayer(ctx, isLight) {
    this.renderedUnits = [];
    this.renderedBattles = [];
    const units = this.state?.units;
    const battles = Array.isArray(this.state?.battles) ? this.state.battles : [];
    this._unitByIdMap.clear();
    for (const unit of units || []) if (unit?.id) this._unitByIdMap.set(unit.id, unit);
    const battleById = this._battleByIdMap;
    battleById.clear();
    for (let i = 0; i < battles.length; i++) {
      const b = battles[i];
      if (b) battleById.set(b.id, b);
    }
    if (!Array.isArray(units) || units.length === 0) return;
    if (this.mapConfig.layers?.iconKinds?.army === false) return;

    const playerId = this.state.playerCountryId;
    const modeId = this.mapConfig.activeMode;
    const scale = this.cam.scale || 1;
    const unitScale = this.getUnitZoomScale(scale);
    const routeScale = Math.max(0.45, Math.min(1.0, 0.28 + scale * 0.20));
    const showAllCountries = scale >= 2.45 || (modeId === 'military' && scale >= 2.15);
    const dotOnlyMode = scale < 2.15;
    const hideIdleFar = scale < 2.05;
    const year = this.state.year || 1900;
    const time = this.animTime || performance.now();

    const visionCtx = this.currentVisionCtx || buildVisionContext(this.state, playerId);
    const neighborCountryIds = this.getNeighborCountryIds();
    const relKey = `${this._stateSyncSeq}|${playerId}|${isLight ? 1 : 0}`;
    if (this._relStyleKey !== relKey) {
      this._relStyleKey = relKey;
      this._relStyleCache.clear();
    }
    const relStyleCache = this._relStyleCache;
    const getOwnerRelStyle = (ownerId) => {
      if (!ownerId) return { role: 'neutral', contourColor: isLight ? '#475569' : '#94A3B8' };
      let cached = relStyleCache.get(ownerId);
      if (cached) return cached;

      if (ownerId === playerId) {
        cached = { role: 'player', contourColor: null };
      } else {
        const pairKey = playerId < ownerId ? `${playerId}__${ownerId}` : `${ownerId}__${playerId}`;
        const rel = this.state.diplomacy?.[pairKey];
        const ownerObj = this.state.countries?.[ownerId];
        const isAlly =
          !rel?.war &&
          (visionCtx.sharedIds.has(ownerId) ||
            rel?.pact === 'alliance' ||
            rel?.pact === 'defensive' ||
            ownerObj?.overlordId === playerId ||
            this.state.countries?.[playerId]?.overlordId === ownerId);

        if (rel?.war) {
          cached = { role: 'enemy', contourColor: '#EF4444' };
        } else if (isAlly) {
          cached = { role: 'ally', contourColor: '#38BDF8' };
        } else if (neighborCountryIds.has(ownerId)) {
          cached = { role: 'neighbor', contourColor: '#F59E0B' };
        } else {
          cached = { role: 'neutral', contourColor: isLight ? '#475569' : '#94A3B8' };
        }
      }
      relStyleCache.set(ownerId, cached);
      return cached;
    };

    const visibleBattleSet = this._visibleBattleSet;
    visibleBattleSet.clear();
    for (let i = 0; i < battles.length; i++) {
      const b = battles[i];
      if (b && isBattleVisible(visionCtx, b)) visibleBattleSet.add(b.id);
    }

    const padW = 160 / scale;
    const uVx0 = -this.cam.x / scale - padW;
    const uVy0 = -this.cam.y / scale - padW;
    const uVx1 = (this.viewW - this.cam.x) / scale + padW;
    const uVy1 = (this.viewH - this.cam.y) / scale + padW;
    const visibleUnits = this._visibleUnitsBuf;
    visibleUnits.length = 0;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u || !Number.isFinite(u.lon) || !Number.isFinite(u.lat)) continue;
      const isKey = this.selectedUnitIds.has(u.id) || this.moveOrderUnitIds.has(u.id) || u.id === this.hoveredUnit?.id;
      if (hideIdleFar && !isKey && !u.battleId && !u.moving && !u.retreating) continue;
      if (!isKey && !u.moving && !u.retreating && !u.battleId) {
        const [wx, wy] = projectLonLat(u.lon, u.lat);
        if (wx < uVx0 || wx > uVx1 || wy < uVy0 || wy > uVy1) continue;
      }
      const inVisibleBattle = Boolean(u.battleId && visibleBattleSet.has(u.battleId));
      // No mapa global, unidades ociosas e em marcha só entram no zoom tático.
      // Batalhas, seleção e retirada permanecem exceções úteis para o jogador.
      if (!isKey && scale < 2.15 && !inVisibleBattle && !u.retreating) continue;
      // Névoa de guerra: só renderiza unidades próprias, de aliados/subordinados, avistadas ou engajadas em batalha visível
      if (!inVisibleBattle && !isUnitVisible(visionCtx, u)) continue;
      if (visionCtx.sharedIds.has(u.ownerId) || u.moving || u.battleId || u.retreating || isKey || showAllCountries) {
        visibleUnits.push(u);
      }
    }

    // Pre-sample visual poses so routes and tokens share exact smoothly-interpolated positions
    const poseMap = this._poseMap;
    poseMap.clear();
    for (let i = 0; i < visibleUnits.length; i++) {
      const u = visibleUnits[i];
      poseMap.set(u.id, this.sampleUnitVisualPose(u, time));
    }

    // 1. Draw tactical movement routes underneath unit tokens
    const wrapWorldPx = WORLD_W * scale * 0.5;
    for (const u of visibleUnits) {
      const isSelected = this.selectedUnitIds.has(u.id) || this.moveOrderUnitIds.has(u.id);
      const pose = poseMap.get(u.id);

      // 1A-bis: Queued continuation route while a player unit is temporarily locked in combat
      if (u.battleId) {
        if (u.ownerId === playerId && Array.isArray(u.resumeOrder?.route) && u.resumeOrder.route.length > 0 && (isSelected || scale >= 1.15)) {
          const rRoute = u.resumeOrder.route;
          const rStartIdx = Math.max(0, u.resumeOrder.segIdx || 0);
          const [startWX, startWY] = projectLonLat(pose.lon, pose.lat);
          let prevSX = startWX * scale + this.cam.x;
          let prevSY = startWY * scale + this.cam.y;
          let endSX = prevSX;
          let endSY = prevSY;

          ctx.save();
          ctx.strokeStyle = 'rgba(253, 230, 138, 0.52)';
          ctx.lineWidth = (isSelected ? 2.1 : 1.5) * routeScale;
          ctx.lineCap = 'round';
          ctx.setLineDash([Math.max(2.5, 4 * routeScale), Math.max(3, 5 * routeScale)]);
          ctx.beginPath();
          ctx.moveTo(prevSX, prevSY);
          for (let s = rStartIdx; s < rRoute.length; s++) {
            const seg = rRoute[s];
            const [wx, wy] = projectLonLat(seg.toLon, seg.toLat);
            const sx = wx * scale + this.cam.x;
            const sy = wy * scale + this.cam.y;
            if (Math.abs(sx - prevSX) > wrapWorldPx) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
            prevSX = sx;
            prevSY = sy;
            endSX = sx;
            endSY = sy;
          }
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(endSX, endSY, Math.max(2, 4 * routeScale), 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(253, 230, 138, 0.72)';
          ctx.lineWidth = Math.max(0.8, 1.4 * routeScale);
          ctx.stroke();
          ctx.restore();
        }
        continue;
      }

      if (!u.moving || !Array.isArray(u.route) || u.route.length === 0) continue;
      if (u.ownerId !== playerId && !isSelected && modeId !== 'military' && !u.retreating) continue;
      if (scale < 2.15 && !isSelected && !u.retreating) continue;

      const domainCol = u.retreating
        ? '#EF4444'
        : u.domain === 'naval' || u.embarked
          ? '#38BDF8'
          : u.domain === 'air'
            ? '#F59E0B'
            : '#84CC16';
      const strokeW = (isSelected ? 2.7 : 1.9) * routeScale;

      const [startWX, startWY] = projectLonLat(pose.lon, pose.lat);
      let prevSX = startWX * scale + this.cam.x;
      let prevSY = startWY * scale + this.cam.y;
      let endSX = prevSX;
      let endSY = prevSY;
      const checkpoints = [];
      const seaPath = [];
      const landPath = [];

      const startSegIdx = pose.segIdx || 0;
      for (let s = startSegIdx; s < u.route.length; s++) {
        const seg = u.route[s];
        const [wx, wy] = projectLonLat(seg.toLon, seg.toLat);
        const sx = wx * scale + this.cam.x;
        const sy = wy * scale + this.cam.y;
        const skipJump = Math.abs(sx - prevSX) > wrapWorldPx;
        const segBucket = seg.isSeaTransport ? seaPath : landPath;
        if (!skipJump) {
          segBucket.push([prevSX, prevSY, sx, sy]);
        }
        if (seg.isNodeArrival && s < u.route.length - 1 && scale >= 1.55) {
          checkpoints.push([sx, sy, Boolean(seg.isSeaTransport)]);
        }
        prevSX = sx;
        prevSY = sy;
        endSX = sx;
        endSY = sy;
      }

      const drawSegBucket = (bucket, color, dash) => {
        if (bucket.length === 0) return;
        ctx.beginPath();
        for (let i = 0; i < bucket.length; i++) {
          ctx.moveTo(bucket[i][0], bucket[i][1]);
          ctx.lineTo(bucket[i][2], bucket[i][3]);
        }
        ctx.strokeStyle = 'rgba(11, 19, 30, 0.72)';
        ctx.lineWidth = strokeW + Math.max(0.9, 2.2 * routeScale);
        ctx.stroke();

        ctx.strokeStyle = color;
        ctx.lineWidth = strokeW;
        ctx.lineDashOffset = -(time / 36) % 24;
        ctx.setLineDash([Math.max(2.5, dash[0] * routeScale), Math.max(2, dash[1] * routeScale)]);
        ctx.stroke();
      };

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      drawSegBucket(
        landPath,
        u.retreating ? '#F87171' : isSelected ? '#F4E3BC' : domainCol,
        u.retreating ? [4, 5] : u.domain === 'air' ? [6, 4] : [6, 4]
      );
      drawSegBucket(
        seaPath,
        u.retreating ? '#FB7185' : '#38BDF8',
        u.retreating ? [6, 4] : [8, 4]
      );

      // Intermediate province-center checkpoints along fixed route
      ctx.setLineDash([]);
      if (checkpoints.length > 0) {
        const cpR = Math.max(1.6, 2.8 * routeScale);
        for (let c = 0; c < checkpoints.length; c++) {
          ctx.beginPath();
          ctx.arc(checkpoints[c][0], checkpoints[c][1], cpR, 0, Math.PI * 2);
          ctx.fillStyle = checkpoints[c][2] ? '#38BDF8' : isSelected ? '#F4E3BC' : domainCol;
          ctx.fill();
          ctx.strokeStyle = '#0B131E';
          ctx.lineWidth = Math.max(0.7, 1.1 * routeScale);
          ctx.stroke();
        }
      }

      // Destination waypoint target circle
      ctx.beginPath();
      ctx.arc(endSX, endSY, Math.max(2.4, (isSelected ? 5.5 : 4) * routeScale), 0, Math.PI * 2);
      ctx.fillStyle = domainCol;
      ctx.fill();
      ctx.strokeStyle = '#0B131E';
      ctx.lineWidth = Math.max(0.7, 1.2 * routeScale);
      ctx.stroke();
      ctx.restore();
    }

    // 1C. Live hover fixed-route preview when commanding a land unit
    const activeReach = this.moveOrderUnitId ? this.getSelectedUnitReachability() : null;
    if (
      activeReach &&
      activeReach.unit.domain === 'land' &&
      this.hoveredProvIdx !== null &&
      (activeReach.status[this.hoveredProvIdx] || 0) > 0 &&
      (!this.hoveredUnit || this.hoveredUnit.ownerId !== playerId)
    ) {
      const selU = activeReach.unit;
      const plan = this.getHoverRoutePreview(selU, this.hoveredProvIdx);
      if (plan && plan.ok && Array.isArray(plan.segments) && plan.segments.length > 0) {
        const rCode = activeReach.status[this.hoveredProvIdx] || 1;
        const prevCol = rCode === 3 ? '#F87171' : rCode === 2 || rCode === 4 ? '#34D399' : '#F4E3BC';
        const selPose = poseMap.get(selU.id) || { lon: selU.lon, lat: selU.lat };
        const [swx, swy] = projectLonLat(selPose.lon, selPose.lat);
        let prevSX = swx * scale + this.cam.x;
        let prevSY = swy * scale + this.cam.y;
        let endSX = prevSX;
        let endSY = prevSY;
        const midNodes = [];

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const prevLand = [];
        const prevSea = [];
        for (let s = 0; s < plan.segments.length; s++) {
          const seg = plan.segments[s];
          const [wx, wy] = projectLonLat(seg.toLon, seg.toLat);
          const sx = wx * scale + this.cam.x;
          const sy = wy * scale + this.cam.y;
          if (Math.abs(sx - prevSX) <= wrapWorldPx) {
            (seg.isSeaTransport ? prevSea : prevLand).push([prevSX, prevSY, sx, sy]);
          }
          if (seg.isNodeArrival && s < plan.segments.length - 1) {
            midNodes.push([sx, sy, Boolean(seg.isSeaTransport)]);
          }
          prevSX = sx;
          prevSY = sy;
          endSX = sx;
          endSY = sy;
        }

        const drawPrevBucket = (bucket, color, dash) => {
          if (bucket.length === 0) return;
          ctx.beginPath();
          for (let i = 0; i < bucket.length; i++) {
            ctx.moveTo(bucket[i][0], bucket[i][1]);
            ctx.lineTo(bucket[i][2], bucket[i][3]);
          }
          ctx.strokeStyle = 'rgba(7, 13, 22, 0.85)';
          ctx.lineWidth = Math.max(2.2, 5.4 * routeScale);
          ctx.stroke();

          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1.3, 2.9 * routeScale);
          ctx.setLineDash([Math.max(3, dash[0] * routeScale), Math.max(2, dash[1] * routeScale)]);
          ctx.lineDashOffset = -(time / 32) % 22;
          ctx.stroke();
        };

        drawPrevBucket(prevLand, prevCol, [7, 4]);
        drawPrevBucket(prevSea, '#38BDF8', [9, 4]);
        ctx.setLineDash([]);

        // Intermediate hub checkpoints
        const mR = Math.max(2, 3.2 * routeScale);
        for (let m = 0; m < midNodes.length; m++) {
          ctx.beginPath();
          ctx.arc(midNodes[m][0], midNodes[m][1], mR, 0, Math.PI * 2);
          ctx.fillStyle = midNodes[m][2] ? '#38BDF8' : prevCol;
          ctx.fill();
          ctx.strokeStyle = '#0B131E';
          ctx.lineWidth = Math.max(0.8, 1.2 * routeScale);
          ctx.stroke();
        }

        // Pulsing destination ring at exact province center
        const pulse = Math.max(4, 7 * routeScale) + Math.sin(time / 170) * Math.max(1.1, 2.1 * routeScale);
        ctx.beginPath();
        ctx.arc(endSX, endSY, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = prevCol;
        ctx.lineWidth = Math.max(1.2, 2 * routeScale);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(endSX, endSY, Math.max(2.2, 3.8 * routeScale), 0, Math.PI * 2);
        ctx.fillStyle = prevCol;
        ctx.fill();
        ctx.strokeStyle = '#0B131E';
        ctx.lineWidth = Math.max(0.8, 1.3 * routeScale);
        ctx.stroke();

        // Compact ETA / distance pill slightly above the destination dot
        const badgeText = `~${plan.totalDays}d · ${plan.totalKm.toLocaleString('pt-BR')} km${plan.isAmphibious ? ' (Anfíbia)' : ''}`;
        const prevBadgeFont = '700 10.5px system-ui, -apple-system, sans-serif';
        ctx.font = prevBadgeFont;
        const tw = this.measureTextCached(ctx, prevBadgeFont, badgeText);
        const bw = tw + 12;
        const bh = 18;
        const bx = endSX - bw / 2;
        const by = endSY - pulse - bh - 5;
        ctx.fillStyle = 'rgba(9, 15, 25, 0.90)';
        ctx.strokeStyle = prevCol;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, 4);
        else ctx.rect(bx, by, bw, bh);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = prevCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, endSX, by + bh / 2 + 0.5);
        ctx.restore();
      }
    }

    // 1B. Naval hover offshore anchor preview when a fleet is selected
    if (activeReach && activeReach.unit.domain === 'naval' && !this.hoveredUnit) {
      let targetLonLat = null;
      if (this.hoveredProvIdx !== null && (activeReach.status[this.hoveredProvIdx] || 0) > 0) {
        targetLonLat = getPortAnchorForProvince(this.hoveredProvIdx);
      } else if (this.hoveredProvIdx === null && this.hoveredLonLat) {
        const wc = getWaterCompAtLonLat(this.hoveredLonLat[0], this.hoveredLonLat[1]);
        if (wc !== -1 && activeReach.seaComps && activeReach.seaComps.has(wc)) {
          targetLonLat = this.hoveredLonLat;
        }
      }
      if (targetLonLat) {
        const [twx, twy] = projectLonLat(targetLonLat[0], targetLonLat[1]);
        const tsx = twx * scale + this.cam.x;
        const tsy = twy * scale + this.cam.y;
        const pulse = Math.max(4, 7 * routeScale) + Math.sin(time / 180) * Math.max(1, 2 * routeScale);
        ctx.save();
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = Math.max(1.1, 1.8 * routeScale);
        ctx.beginPath();
        ctx.arc(tsx, tsy, pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(tsx, tsy, Math.max(1.8, 2.8 * routeScale), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 2. Agrupa visualmente (SEM unificar literalmente as unidades!) contingentes parados na mesma província
    //    e contingentes POR PAÍS de cada lado de uma batalha (para que aliados apareçam empilhados atrás com seu próprio total).
    const renderGroups = this._renderGroupsBuf;
    renderGroups.length = 0;
    const staticGroupMap = this._staticGroupMap;
    staticGroupMap.clear();
    const battleGroupMap = this._battleGroupMap;
    battleGroupMap.clear();
    const battleSidesMap = this._battleSidesMap;
    battleSidesMap.clear();
    for (let i = 0; i < visibleUnits.length; i++) {
      const u = visibleUnits[i];
      const rawBattle = u.battleId ? battleById.get(u.battleId) : null;
      const inAtk = rawBattle && Array.isArray(rawBattle.attacker?.unitIds) && rawBattle.attacker.unitIds.includes(u.id);
      const inDef = rawBattle && Array.isArray(rawBattle.defender?.unitIds) && rawBattle.defender.unitIds.includes(u.id);
      const battle = inAtk || inDef ? rawBattle : null;
      if (battle) {
        const isAtk = inAtk;
        const countryKey = `${battle.id}|${isAtk ? 'a' : 'd'}|${u.ownerId}`;
        let grp = battleGroupMap.get(countryKey);
        if (!grp) {
          grp = { lead: u, ownerId: u.ownerId, units: [], battle, isAtk, isStaticStack: false };
          battleGroupMap.set(countryKey, grp);
          let sidePair = battleSidesMap.get(battle.id);
          if (!sidePair) {
            sidePair = { attackers: [], defenders: [] };
            battleSidesMap.set(battle.id, sidePair);
          }
          sidePair[isAtk ? 'attackers' : 'defenders'].push(grp);
        }
        grp.units.push(u);
        if (this.moveOrderUnitIds.has(u.id) || this.selectedUnitIds.has(u.id)) grp.lead = u;
      } else if (!u.moving && !u.retreating && !u.embarked && u.provIdx !== null && u.provIdx !== undefined) {
        const sKey = `${u.ownerId}|${u.provIdx}|${u.domain}`;
        let grp = staticGroupMap.get(sKey);
        if (!grp) {
          grp = { lead: u, ownerId: u.ownerId, units: [], battle: null, isAtk: false, isStaticStack: true };
          staticGroupMap.set(sKey, grp);
          renderGroups.push(grp);
        }
        grp.units.push(u);
        if (this.moveOrderUnitIds.has(u.id) || this.selectedUnitIds.has(u.id)) grp.lead = u;
      } else {
        renderGroups.push({ lead: u, ownerId: u.ownerId, units: [u], battle: null, isAtk: false, isStaticStack: false });
      }
    }

    // Pré-computa totais por grupo e posiciona cada país aliado em formação escalonada sem qualquer sobreposição
    const finalizeGroupStats = (grp) => {
      const grpUnits = grp.units;
      let totalStrengthExact = 0;
      let moraleWeighted = 0;
      let weightSum = 0;
      for (let gIdx = 0; gIdx < grpUnits.length; gIdx++) {
        const gu = grpUnits[gIdx];
        const rawS = Number.isFinite(gu.strengthExact) ? Math.max(0, gu.strengthExact) : Math.max(0, gu.strength || 0);
        const w = Math.max(0.05, rawS);
        const gm = Number.isFinite(gu.morale) ? gu.morale : 100;
        const gMax = Math.max(1, Number(gu.maxMorale || 100));
        totalStrengthExact += rawS;
        moraleWeighted += (gm / gMax) * 100 * w;
        weightSum += w;
      }
      grp.grpCount = grpUnits.length;
      grp.totalStrengthExact = totalStrengthExact;
      grp.moraleAvgPct = weightSum > 0 ? moraleWeighted / weightSum : 100;
      grp.isPlayer = grp.ownerId === playerId;
      grp.isActiveSelected = grpUnits.some((gu) => this.moveOrderUnitIds.has(gu.id));
      grp.isSelected =
        grp.isActiveSelected ||
        grpUnits.some((gu) => this.selectedUnitIds.has(gu.id) || gu.id === this.hoveredUnit?.id);
      const u = grp.lead;
      grp.countStr = grp.grpCount > 1
        ? formatUnitStrength({ domain: u.domain, type: u.type, strengthExact: totalStrengthExact }, { compact: true })
        : formatUnitStrength(u, { compact: true });
      const badgeFont = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.font = badgeFont;
      grp.badgeW = Math.max(46, this.measureTextCached(ctx, badgeFont, grp.countStr) + 18);
      grp.badgeScale = grp.isSelected || grp.isActiveSelected || grp.battle ? Math.max(0.72, unitScale) : Math.max(0.60, unitScale);
    };

    for (const grp of renderGroups) finalizeGroupStats(grp);

    for (const sidePair of battleSidesMap.values()) {
      const sortSide = (arr, leadId) => {
        arr.sort((a, b) => {
          const aLead = a.ownerId === leadId ? 0 : 1;
          const bLead = b.ownerId === leadId ? 0 : 1;
          if (aLead !== bLead) return aLead - bLead;
          if (Math.abs(b.totalStrengthExact - a.totalStrengthExact) > 0.001) {
            return b.totalStrengthExact - a.totalStrengthExact;
          }
          return (a.ownerId || '').localeCompare(b.ownerId || '');
        });
      };

      const sampleGrp = sidePair.attackers[0] || sidePair.defenders[0];
      if (!sampleGrp) continue;
      const battle = sampleGrp.battle;
      for (const grp of sidePair.attackers) finalizeGroupStats(grp);
      for (const grp of sidePair.defenders) finalizeGroupStats(grp);
      sortSide(sidePair.attackers, battle.attacker?.leadCountryId);
      sortSide(sidePair.defenders, battle.defender?.leadCountryId);

      const atkFront = sidePair.attackers[0];
      const defFront = sidePair.defenders[0];
      const bScale = Math.max(0.72, unitScale);
      const baseHalf = (battle.domain === 'naval' ? 28 : battle.domain === 'air' ? 26 : 24) * unitScale;
      const atkHalfNeed = atkFront ? atkFront.badgeW * 0.5 * atkFront.badgeScale + 7 : 0;
      const defHalfNeed = defFront ? defFront.badgeW * 0.5 * defFront.badgeScale + 7 : 0;
      const frontHalfGap = Math.max(baseHalf, atkHalfNeed, defHalfNeed);

      const assignSidePositions = (sideArr, sideSign) => {
        if (sideArr.length === 0) return;
        let maxBadgeW = 46;
        for (let idx = 0; idx < sideArr.length; idx++) {
          if (sideArr[idx].badgeW > maxBadgeW) maxBadgeW = sideArr[idx].badgeW;
        }
        const backStepX = Math.max(30 * unitScale, (maxBadgeW * 0.72 + 12) * bScale);
        const stackStepY = Math.max(26 * unitScale, 33 * bScale);
        for (let rank = 0; rank < sideArr.length; rank++) {
          const g = sideArr[rank];
          if (rank === 0) {
            g.battleOffsetX = sideSign * frontHalfGap;
            g.battleOffsetY = 0;
            g.dotOffsetX = sideSign * 6.5;
            g.dotOffsetY = 0;
          } else {
            const col = Math.floor((rank - 1) / 2) + 1;
            const rowSlot = (rank - 1) % 2; // 0 = acima, 1 = abaixo ("umas em cima da outra" atrás da linha de frente)
            const yDir = rowSlot === 0 ? -1 : 1;
            const yTier = Math.floor(col / 3) + 1;
            g.battleOffsetX = sideSign * (frontHalfGap + col * backStepX);
            g.battleOffsetY = yDir * stackStepY * yTier;
            g.dotOffsetX = sideSign * (6.5 + col * 6);
            g.dotOffsetY = yDir * 5.2;
          }
          g.battleStackRank = rank;
        }
        // Painter's order: aliados mais atrás desenham primeiro para ficarem visualmente por trás do contingente da frente
        for (let rank = sideArr.length - 1; rank >= 0; rank--) {
          renderGroups.push(sideArr[rank]);
        }
      };

      assignSidePositions(sidePair.attackers, -1);
      assignSidePositions(sidePair.defenders, 1);
    }

    // Unidades estacionadas ficam ancoradas no mesmo centro canônico do
    // marcador da província, mas nunca exatamente sobre ele. Os grupos são
    // dispostos em um arco curto abaixo do marcador para manter o ícone de
    // administração legível e evitar que as miniaturas se empilhem.
    const staticGroupsByProvince = new Map();
    for (const grp of renderGroups) {
      // Navios permanecem no ancoradouro navegável; apenas unidades de solo
      // e ar podem ser organizadas ao redor do centro terrestre da província.
      if (!grp.isStaticStack || grp.lead?.domain === 'naval' || grp.lead?.embarked) continue;
      const provIdx = grp.lead?.provIdx;
      const geom = provIdx !== null && provIdx !== undefined ? this.geom[provIdx] : null;
      if (!geom?.centerXY) continue;
      let provinceGroups = staticGroupsByProvince.get(provIdx);
      if (!provinceGroups) {
        provinceGroups = [];
        staticGroupsByProvince.set(provIdx, provinceGroups);
      }
      provinceGroups.push(grp);
    }
    for (const [provIdx, provinceGroups] of staticGroupsByProvince) {
      provinceGroups.sort((a, b) => {
        const domainA = a.lead?.domain || '';
        const domainB = b.lead?.domain || '';
        if (domainA !== domainB) return domainA.localeCompare(domainB);
        return (a.ownerId || '').localeCompare(b.ownerId || '');
      });
      const count = provinceGroups.length;
      const provinceGeom = this.geom[provIdx];
      const center = provinceGeom?.centerXY;
      if (!center) continue;
      const bbox = provinceGeom.bboxXY;
      const provinceWidthPx = bbox ? Math.abs(bbox[2] - bbox[0]) * scale : 0;
      const provinceHeightPx = bbox ? Math.abs(bbox[3] - bbox[1]) * scale : 0;
      const provinceMinorSidePx = Math.min(provinceWidthPx, provinceHeightPx);
      // O afastamento acompanha a província: quando ela fica pequena no
      // zoom afastado, o arco também encolhe e permanece dentro do território.
      const radius = Math.max(3, Math.min(46, provinceMinorSidePx * 0.24));
      for (let rank = 0; rank < count; rank++) {
        const angle = count === 1
          ? Math.PI / 2
          : Math.PI * 0.22 + (rank / Math.max(1, count - 1)) * Math.PI * 0.56;
        provinceGroups[rank].provinceAnchor = center;
        provinceGroups[rank].provinceOffsetX = Math.cos(angle) * radius;
        provinceGroups[rank].provinceOffsetY = Math.sin(angle) * radius;
      }
    }

    // Cada lado da batalha tem um único marcador dominante; as unidades continuam separadas no estado.
    const battleVisualMap = new Map();
    for (const battle of battles) {
      if (!battle || !visibleBattleSet.has(battle.id)) continue;
      const attackers = (battle.attacker?.unitIds || [])
        .map((id) => this._unitByIdMap.get(id))
        .filter(Boolean);
      const defenders = (battle.defender?.unitIds || [])
        .map((id) => this._unitByIdMap.get(id))
        .filter(Boolean);
      const allParticipants = [...attackers, ...defenders];
      const sumStrength = (list) => list.reduce((sum, unit) => sum + (Number.isFinite(unit.strengthExact) ? Math.max(0, unit.strengthExact) : Math.max(0, unit.strength || 0)), 0);
      const makeSide = (list, isAttacker) => {
        const leadUnit = [...list].sort((a, b) => {
          const sa = Number.isFinite(a.strengthExact) ? a.strengthExact : (a.strength || 0);
          const sb = Number.isFinite(b.strengthExact) ? b.strengthExact : (b.strength || 0);
          return sb - sa;
        })[0] || null;
        return {
          isAttacker,
          leadUnit,
          leadCountry: leadUnit ? this.state.countries?.[leadUnit.ownerId] : null,
          strength: sumStrength(list),
          text: formatUnitStrength({ domain: battle.domain, type: leadUnit?.type || 'infantry', strengthExact: sumStrength(list) }, { compact: true }),
          label: isAttacker ? 'ATQ' : 'DEF',
          color: isAttacker ? '#38BDF8' : '#EF4444',
          flags: list.map((unit) => ({
            unit,
            country: this.state.countries?.[unit.ownerId]
          }))
        };
      };
      battleVisualMap.set(battle.id, {
        attacker: makeSide(attackers, true),
        defender: makeSide(defenders, false),
        totalStrengthExact: sumStrength(allParticipants)
      });
    }
    const drawnBattleMarkers = new Set();

    const slotOffsets = this._slotOffsets;
    slotOffsets.clear();
    const needsDomainCheck = renderGroups.length > 1 && !dotOnlyMode;
    if (needsDomainCheck) this.ensureRoutingTopology();

    const battleParticipants = this._battleParticipants;
    battleParticipants.clear();
    let hasVisibleMovingUnitOnScreen = false;
    let hasVisibleBattleOnScreen = false;

    for (const grp of renderGroups) {
      const u = grp.lead;
      const grpUnits = grp.units;
      const provinceGeom = u.provIdx !== null && u.provIdx !== undefined ? this.geom?.[u.provIdx] : null;
      const provinceBbox = provinceGeom?.bboxXY;
      const provinceMinorSidePx = provinceBbox
        ? Math.min(
          Math.abs(provinceBbox[2] - provinceBbox[0]) * scale,
          Math.abs(provinceBbox[3] - provinceBbox[1]) * scale
        )
        : 0;
      // O sprite estacionado precisa caber no contorno da província. O teto
      // usa uma margem ampla (128 px para a largura nativa do maior sprite)
      // e cresce gradualmente conforme a província ganha espaço no zoom.
      const stackCount = Math.max(1, Number(grp.grpCount) || 1);
      const stackAllowance = 110 + Math.max(0, stackCount - 1) * 24;
      const provinceFitScale = grp.isStaticStack && provinceMinorSidePx > 0
        ? Math.max(0.06, Math.min(1.8, provinceMinorSidePx / stackAllowance))
        : 1.35;
      const visualUnitScale = Math.max(
        0.06,
        Math.min(2.0, unitScale * this.getUnitProvinceScale(u, scale), provinceFitScale)
      );
      const grpCount = grp.grpCount;
      const pose = poseMap.get(u.id);
      const battle = grp.battle;
      const isPlayer = grp.isPlayer;
      const isActiveSelected = grp.isActiveSelected;
      const isSelected = grp.isSelected;
      const drawAsDot = battle
        ? scale < 1.70 && !isSelected && !isActiveSelected
        : dotOnlyMode && !isSelected && !isActiveSelected;
      const totalStrengthExact = grp.totalStrengthExact;
      const moraleAvgPct = grp.moraleAvgPct;
      let sx;
      let sy;
      let battleFacing = null;
      let clashLungeX = 0;

      if (battle) {
        const [bwx, bwy] = projectLonLat(battle.lon, battle.lat);
        const bsx = bwx * scale + this.cam.x;
        const bsy = bwy * scale + this.cam.y;
        const isAtk = grp.isAtk;
        sx = bsx + (drawAsDot ? grp.dotOffsetX : grp.battleOffsetX);
        sy = bsy + (drawAsDot ? grp.dotOffsetY : grp.battleOffsetY);
        battleFacing = isAtk
          ? { heading: 0, dir8: 'E', isLeft: false }
          : { heading: Math.PI, dir8: 'W', isLeft: true };
        clashLungeX = getUnitCombatRecoilOffset(u, battle, isAtk, time, year) * unitScale;

        if (!battleParticipants.has(battle.id)) {
          battleParticipants.set(battle.id, { attackers: [], defenders: [] });
        }
        battleParticipants.get(battle.id)[isAtk ? 'attackers' : 'defenders'].push({
          unit: u,
          sx,
          sy
        });

        if (!drawnBattleMarkers.has(battle.id) && scale >= 1.70) {
          const [bwx, bwy] = projectLonLat(battle.lon, battle.lat);
          const battleSx = bwx * scale + this.cam.x;
          const battleSy = bwy * scale + this.cam.y;
          const visualStats = battleVisualMap.get(battle.id);
          if (visualStats && battleSx >= -180 && battleSx <= this.viewW + 180 && battleSy >= -180 && battleSy <= this.viewH + 180) {
            const sideGap = Math.max(15, Math.min(30, 18 + scale * 3));
            drawBattleSideMarker(ctx, battle, visualStats.attacker, battleSx - sideGap, battleSy, scale, time, year, battle.id === this.selectedBattleId, isLight);
            drawBattleSideMarker(ctx, battle, visualStats.defender, battleSx + sideGap, battleSy, scale, time, year, battle.id === this.selectedBattleId, isLight);
          }
          drawnBattleMarkers.add(battle.id);
        }
      } else {
        const [wx, wy] = projectLonLat(pose.lon, pose.lat);
        sx = wx * scale + this.cam.x;
        sy = wy * scale + this.cam.y;
      }

      if (!battle && grp.provinceAnchor && u.domain !== 'naval' && !u.embarked) {
        sx = grp.provinceAnchor[0] * scale + this.cam.x + (grp.provinceOffsetX || 0);
        sy = grp.provinceAnchor[1] * scale + this.cam.y + (grp.provinceOffsetY || 0);
      }

      if (sx < -60 || sx > this.viewW + 60 || sy < -60 || sy > this.viewH + 60) continue;
      if (u.moving || u.retreating || u.battleId) hasVisibleMovingUnitOnScreen = true;

      if (!u.moving && !battle && !drawAsDot) {
        const slotCell = Math.max(8, Math.round(16 * unitScale));
        const key = `${Math.round(sx / slotCell)}_${Math.round(sy / slotCell)}`;
        const idxInSlot = slotOffsets.get(key) || 0;
        slotOffsets.set(key, idxInSlot + 1);
        if (idxInSlot > 0) {
          const effNaval = u.domain === 'naval' || u.embarked;
          const slotCacheKey = u.domain === 'air'
            ? null
            : `${pose.lon.toFixed(2)}|${pose.lat.toFixed(2)}|${idxInSlot}|${effNaval ? 1 : 0}|${Math.round(scale * 20)}|${Math.round(unitScale * 20)}`;
          const cachedDelta = slotCacheKey ? this._slotOffsetCache.get(slotCacheKey) : null;
          if (cachedDelta) {
            sx += cachedDelta[0];
            sy += cachedDelta[1];
          } else {
            const rOff = (20 + Math.floor((idxInSlot - 1) / 4) * 10) * unitScale;
            let dxRes = 0;
            let dyRes = 0;
            let placed = false;
            for (let attempt = 0; attempt < 8; attempt++) {
              const ang = (idxInSlot - 1) * 1.45 + attempt * (Math.PI / 4);
              const ddx = Math.cos(ang) * rOff;
              const ddy = Math.sin(ang) * rOff;
              if (u.domain === 'air') {
                dxRes = ddx;
                dyRes = ddy;
                placed = true;
                break;
              }
              const [cwx, cwy] = this.screenToWorld(sx + ddx, sy + ddy);
              const [clon, clat] = unprojectXY(cwx, cwy);
              const waterHere = isWaterLonLat(clon, clat);
              if ((effNaval && waterHere) || (!effNaval && !waterHere)) {
                dxRes = ddx;
                dyRes = ddy;
                placed = true;
                break;
              }
            }
            if (!placed) {
              dxRes = ((idxInSlot % 3) - 1) * 5 * unitScale;
              dyRes = -Math.min(2, idxInSlot) * 4 * unitScale;
            }
            if (slotCacheKey) {
              if (this._slotOffsetCache.size >= 1200) this._slotOffsetCache.clear();
              this._slotOffsetCache.set(slotCacheKey, [dxRes, dyRes]);
            }
            sx += dxRes;
            sy += dyRes;
          }
        }
      }

      const ownerColor = this.state.countries?.[grp.ownerId]?.color || '#64748B';
      const relStyle = getOwnerRelStyle(grp.ownerId);
      const effDomain = u.embarked ? 'naval' : u.domain;
      const domainColor = u.retreating
        ? '#EF4444'
        : effDomain === 'naval'
          ? '#38BDF8'
          : effDomain === 'air'
            ? '#F59E0B'
            : '#84CC16';

      // Em combate, o marcador composto acima substitui todos os sprites individuais.
      // A lista de participantes ainda é mantida para efeitos, seleção da batalha e combate.
      if (battle) continue;

      // LOD afastado: renderiza apenas pontos táticos leves (alta performance e mapa limpo!)
      if (drawAsDot) {
        if (battle && scale < 1.0) continue; // Em batalha bem afastada, o ponto pulsante da batalha já representa o choque
        const isEnemy = relStyle.role === 'enemy';
        const isNeighbor = relStyle.role === 'neighbor';
        const isAlly = relStyle.role === 'ally';
        const dotR = battle
          ? 3.2
          : u.moving || u.retreating
            ? 3.0
            : isPlayer || isEnemy
              ? 2.8
              : isNeighbor || isAlly
                ? 2.6
                : 2.3;
        const dotStroke = isPlayer
          ? '#F4E3BC'
          : isEnemy
            ? '#EF4444'
            : isNeighbor
              ? '#F59E0B'
              : isAlly
                ? '#38BDF8'
                : isLight
                  ? 'rgba(30, 41, 59, 0.88)'
                  : 'rgba(148, 163, 184, 0.78)';
        const dotStrokeW = isEnemy ? 1.55 : isNeighbor ? 1.35 : isPlayer || isAlly ? 1.15 : 0.85;
        ctx.save();
        if (isEnemy || isNeighbor) {
          ctx.beginPath();
          ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(11, 19, 30, 0.88)';
          ctx.lineWidth = dotStrokeW + 1.25;
          ctx.stroke();
        }
        ctx.fillStyle = battle ? '#EF4444' : ownerColor;
        ctx.strokeStyle = dotStroke;
        ctx.lineWidth = dotStrokeW;
        ctx.beginPath();
        ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        this.renderedUnits.push({ unit: u, sx, sy, width: dotR * 2, radius: dotR + 4, isDot: true });
        continue;
      }

      const moraleRatio = Math.max(0, Math.min(1, moraleAvgPct / 100));
      const moraleColor = getUnitMoraleColor(moraleAvgPct);

      // 3. Orientação suave + histerese de espelhamento (evita piscar em rotas N/S!)
      const rawHeadingInfo = battleFacing || pose.headingInfo;
      let facingMem = this.unitFacingMem.get(u.id);
      if (!facingMem) {
        facingMem = {
          heading: Number.isFinite(rawHeadingInfo?.heading) ? rawHeadingInfo.heading : 0,
          mirrorX: rawHeadingInfo?.isLeft ? -1 : 1,
          hasHeading: Boolean(rawHeadingInfo?.hasHeading)
        };
        this.unitFacingMem.set(u.id, facingMem);
      }

      if (battleFacing) {
        facingMem.heading = battleFacing.heading;
        facingMem.mirrorX = battleFacing.isLeft ? -1 : 1;
        facingMem.hasHeading = false;
      } else if (rawHeadingInfo?.hasHeading && Number.isFinite(rawHeadingInfo.heading)) {
        if (!facingMem.hasHeading) {
          // Snap imediato ao iniciar marcha (evita começar torto a partir do ângulo padrão!)
          facingMem.heading = rawHeadingInfo.heading;
          facingMem.mirrorX = Math.cos(rawHeadingInfo.heading) < 0 ? -1 : 1;
          facingMem.hasHeading = true;
        } else {
          // Interpolação pelo menor arco angular (sem while infinito)
          const rawDiff = rawHeadingInfo.heading - facingMem.heading;
          const diff = ((((rawDiff + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
          facingMem.heading += diff * 0.28;
          facingMem.hasHeading = true;

          const cx = Math.cos(facingMem.heading);
          if (cx < -0.14) facingMem.mirrorX = -1;
          else if (cx > 0.14) facingMem.mirrorX = 1;
        }
      } else {
        facingMem.hasHeading = false;
      }

      const headingInfo = {
        heading: facingMem.heading,
        dir8: facingMem.hasHeading ? headingToDir8(facingMem.heading) : (rawHeadingInfo?.dir8 || 'SE'),
        hasHeading: facingMem.hasHeading,
        mirrorX: facingMem.mirrorX
      };
      const isAnimating = u.moving || Boolean(battle);
      const strideSpeed = battle ? 115 : u.domain === 'land' ? (u.type === 'cavalry_armor' ? 118 : 138) : u.domain === 'naval' ? 280 : 120;
      const phase = (time / strideSpeed) % (Math.PI * 2);

      // Oculta badges pesados (efetivo/moral/ETA) no zoom afastado, exceto batalha ativa ou unidade selecionada
      const showBadge = isSelected || isActiveSelected || (battle ? scale >= 1.35 : scale >= 2.25);
      const badgeScale = Math.max(0.28, Math.min(0.78, grp.badgeScale * (visualUnitScale / Math.max(0.3, unitScale)) * 0.72));

      ctx.save();

      // 4. Sombra de contato elíptica 3D (navios e transportes desenham sua própria sombra girando no eixo!)
      if (effDomain !== 'naval') {
        const shadowScale = effDomain === 'air'
          ? 0.88 + Math.sin(phase * 1.25) * 0.06
          : isAnimating && u.type === 'infantry'
            ? 0.92 + Math.abs(Math.cos(phase)) * 0.1
            : 1.0;
        const shadowX = effDomain === 'air' ? sx + 4 * visualUnitScale : sx;
        const shadowY = effDomain === 'air' ? sy + 1 * visualUnitScale : sy - 2 * visualUnitScale;
        const shadowRx = 16 * visualUnitScale;
        const shadowRy = 4.4 * visualUnitScale;
        ctx.fillStyle = effDomain === 'air' ? 'rgba(0, 0, 0, 0.28)' : 'rgba(0, 0, 0, 0.44)';
        ctx.beginPath();
        ctx.ellipse(shadowX, shadowY, shadowRx * shadowScale, shadowRy * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Anel de seleção apoiado no plano da água/solo (escalado proporcionalmente)
      if (isActiveSelected) {
        const selScale = Math.max(0.30, visualUnitScale);
        const pulseRx = ((effDomain === 'naval' ? 30 : 26) + Math.sin(time / 190) * 3) * selScale;
        const pulseRy = pulseRx * (effDomain === 'naval' ? 0.34 : 0.38);
        ctx.fillStyle = effDomain === 'naval' ? 'rgba(56, 189, 248, 0.14)' : 'rgba(212, 164, 74, 0.18)';
        ctx.beginPath();
        ctx.ellipse(sx, sy - 2 * unitScale, pulseRx, pulseRy, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#F4E3BC';
        ctx.lineWidth = Math.max(1.2, 2.1 * selScale);
        ctx.beginPath();
        ctx.ellipse(sx, sy - 2 * unitScale, pulseRx, pulseRy, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (isSelected) {
        const selScale = Math.max(0.30, visualUnitScale);
        ctx.strokeStyle = '#D4A44A';
        ctx.lineWidth = Math.max(1.1, 1.8 * selScale);
        ctx.beginPath();
        ctx.ellipse(sx, sy - 2 * unitScale, (effDomain === 'naval' ? 28 : 24) * selScale, (effDomain === 'naval' ? 9.8 : 9.2) * selScale, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Marcador discreto de proa/direção real no plano do mar/solo durante movimento
      if (u.moving && headingInfo.hasHeading && (scale >= 1.65 || isSelected)) {
        const hAng = headingInfo.heading;
        const rx = (effDomain === 'naval' ? 27 : 20) * visualUnitScale;
        const ry = (effDomain === 'naval' ? 10.5 : 9.5) * visualUnitScale;
        const cyRef = sy - 2 * visualUnitScale;
        const ax = sx + Math.cos(hAng) * rx;
        const ay = cyRef + Math.sin(hAng) * ry;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(hAng);
        ctx.scale(visualUnitScale, visualUnitScale);
        ctx.fillStyle = isSelected ? '#F4E3BC' : domainColor;
        ctx.strokeStyle = '#0B121D';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(4.6, 0);
        ctx.lineTo(-2.2, -3.0);
        ctx.lineTo(-0.8, 0);
        ctx.lineTo(-2.2, 3.0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 5. Miniatura pintada real escalada proporcionalmente ao zoom
      ctx.save();
      ctx.translate(sx + clashLungeX, sy - 2 * visualUnitScale);
      const spriteDrawScale = isSelected || isActiveSelected
        ? Math.max(0.06, Math.min(2.0, visualUnitScale, provinceFitScale))
        : visualUnitScale;
      ctx.scale(spriteDrawScale, spriteDrawScale);
      if (u.retreating) ctx.globalAlpha = 0.82;

      drawUnitSprite(ctx, {
        type: u.embarked ? 'transport_ship' : u.type,
        domain: effDomain,
        variantOverride: u.embarked ? 'transport_ship' : null,
        year,
        heading: headingInfo.heading,
        hasHeading: headingInfo.hasHeading,
        dir8: headingInfo.dir8,
        mirrorOverride: headingInfo.mirrorX,
        phase,
        isAnimating,
        isBattle: Boolean(battle),
        ownerColor,
        contourColor: relStyle.contourColor,
        relRole: relStyle.role,
        isSelected
      });
      ctx.restore();

      // 6. Strength Badge, Morale Bar e ETA/REC escalados (ocultos em zoom afastado se não selecionado)
      let hitBadgeW = 24 * spriteDrawScale;
      if (showBadge) {
        const countStr = grp.countStr;
        const badgeW = grp.badgeW;
        ctx.save();
        ctx.translate(sx, sy + 3 * spriteDrawScale);
        ctx.scale(badgeScale, badgeScale);

        const badgeH = 15;
        const badgeX = -badgeW / 2;
        const badgeY = 0;
        hitBadgeW = badgeW * badgeScale;

        // Badge pill background
        ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.94)' : 'rgba(11, 19, 30, 0.94)';
        ctx.beginPath();
        addRoundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 4);
        ctx.fill();

        // Badge border
        const badgeBorderColor = isPlayer
          ? (isSelected ? '#F4E3BC' : battle ? '#EF4444' : domainColor)
          : relStyle.role === 'enemy'
            ? '#EF4444'
            : relStyle.role === 'neighbor'
              ? '#F59E0B'
              : relStyle.role === 'ally'
                ? '#38BDF8'
                : isSelected
                  ? '#F4E3BC'
                  : battle
                    ? '#EF4444'
                    : relStyle.contourColor || ownerColor;
        ctx.strokeStyle = badgeBorderColor;
        ctx.lineWidth = isSelected ? 2 : (relStyle.role === 'enemy' || relStyle.role === 'neighbor') ? 1.65 : 1.2;
        ctx.stroke();

        // Country color pip on left of badge (each country token displays its own color)
        ctx.fillStyle = ownerColor;
        ctx.beginPath();
        ctx.arc(badgeX + 6.5, badgeY + badgeH / 2, 2.8, 0, Math.PI * 2);
        ctx.fill();

        // Efetivo text
        ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = isSelected ? '#F4E3BC' : '#F1F5F9';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(countStr, badgeX + 12.5, badgeY + badgeH / 2 + 0.5);

        // 6B. Sleek Morale Bar directly beneath badge
        const barY = badgeY + badgeH + 2;
        const barH = 3.2;
        ctx.fillStyle = 'rgba(11, 19, 30, 0.92)';
        ctx.beginPath();
        addRoundRectPath(ctx, badgeX, barY, badgeW, barH, 1.5);
        ctx.fill();
        if (moraleRatio > 0.01) {
          ctx.fillStyle = moraleColor;
          ctx.beginPath();
          addRoundRectPath(ctx, badgeX, barY, Math.max(2, badgeW * moraleRatio), barH, 1.5);
          ctx.fill();
        } else {
          const pulseA = 0.45 + 0.45 * Math.sin(time / 160);
          ctx.strokeStyle = `rgba(239, 68, 68, ${pulseA.toFixed(2)})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // 7. Attached Moving ETA, Retreat or Stacked Unit Count Badge
        //    Em batalha do lado esquerdo (atacante), ancora no lado externo esquerdo para nunca invadir o centro.
        const attachOuterLeft = Boolean(battle && grp.isAtk);
        if (u.retreating) {
          const tagText = 'REC';
          const tagFont = '700 7.5px ui-monospace, monospace';
          ctx.font = tagFont;
          const tw = this.measureTextCached(ctx, tagFont, tagText) + 7;
          const tx = attachOuterLeft ? badgeX - tw + 2 : badgeX + badgeW - 2;
          const ty = badgeY - 5;
          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          addRoundRectPath(ctx, tx, ty, tw, 11.5, 3);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tagText, tx + tw / 2, ty + 6);
        } else if (u.moving && u.etaDays > 0) {
          const etaText = `▶ ${u.etaDays}d`;
          const etaFont = '700 8px ui-monospace, monospace';
          ctx.font = etaFont;
          const etaW = this.measureTextCached(ctx, etaFont, etaText) + 8;
          const etaH = 12;
          const etaX = attachOuterLeft ? badgeX - etaW + 2 : badgeX + badgeW - 2;
          const etaY = badgeY - 5;

          ctx.fillStyle = domainColor;
          ctx.beginPath();
          addRoundRectPath(ctx, etaX, etaY, etaW, etaH, 3);
          ctx.fill();

          ctx.fillStyle = '#0B131E';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(etaText, etaX + etaW / 2, etaY + etaH / 2 + 0.5);
        } else if (grpCount > 1) {
          const cntText = `×${grpCount}`;
          const cntFont = '700 7.5px ui-monospace, monospace';
          ctx.font = cntFont;
          const cw = this.measureTextCached(ctx, cntFont, cntText) + 7;
          const cx = attachOuterLeft ? badgeX - cw + 2 : badgeX + badgeW - 2;
          const cy = badgeY - 5;
          ctx.fillStyle = battle ? '#EF4444' : isPlayer ? '#D4A44A' : '#475569';
          ctx.beginPath();
          addRoundRectPath(ctx, cx, cy, cw, 11.5, 3);
          ctx.fill();
          ctx.fillStyle = battle ? '#FFFFFF' : '#0B131E';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cntText, cx + cw / 2, cy + 6);
        }
        ctx.restore();
      }

      // Anel de carregamento do toque longo (2s–2.5s) para abrir o painel da unidade própria
      if (this.holdState && !this.holdState.triggered && this.holdState.unitId === u.id) {
        const holdFrac = Math.max(0.03, Math.min(1, (time - this.holdState.startMs) / this.HOLD_DURATION_MS));
        const hr = Math.max(16, 22 * Math.max(0.65, unitScale));
        const hy = sy - 8 * unitScale;
        ctx.save();
        ctx.strokeStyle = 'rgba(11, 19, 30, 0.78)';
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.arc(sx, hy, hr, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#F4E3BC';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(sx, hy, hr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * holdFrac);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();

      this.renderedUnits.push({
        unit: u,
        groupCount: grpCount,
        totalStrengthExact,
        sx,
        sy,
        width: hitBadgeW,
        radius: Math.max(7, 14 * spriteDrawScale),
        isDot: false,
        hitTop: Math.max(12, 34 * spriteDrawScale),
        hitBottom: showBadge ? Math.max(10, 23 * badgeScale) : Math.max(8, 10 * spriteDrawScale)
      });
    }

    // 8. Animações de troca de balas, projéteis, explosões e medalhão superior de batalha (somente visíveis!)
    let hasVisibleAirOrbit = false;
    for (const b of battles) {
      if (!b || !Number.isFinite(b.lon) || !Number.isFinite(b.lat)) continue;
      if (!isBattleVisible(visionCtx, b)) continue;
      const [bwx, bwy] = projectLonLat(b.lon, b.lat);
      const bsx = bwx * scale + this.cam.x;
      const bsyRaw = bwy * scale + this.cam.y;
      if (bsx < -90 || bsx > this.viewW + 90 || bsyRaw < -90 || bsyRaw > this.viewH + 90) continue;
      hasVisibleBattleOnScreen = true;

      const isSelBattle = b.id === this.selectedBattleId;
      const pulse = Math.sin(time / 180);

      // Zoom muito afastado: apenas ponto pulsante compacto de combate (sem balas/medalhão pesado)
      if (scale < 1.0 && !isSelBattle) {
        const dotR = 4.2 + pulse * 1.1;
        ctx.save();
        ctx.fillStyle = 'rgba(239, 68, 68, 0.30)';
        ctx.beginPath();
        ctx.arc(bsx, bsyRaw, dotR + 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#EF4444';
        ctx.strokeStyle = '#F4E3BC';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(bsx, bsyRaw, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        this.renderedBattles.push({ battle: b, sx: bsx, sy: bsyRaw, radius: 8 });
        continue;
      }

      // 8A. Aviões de apoio permanecem em suas bases e orbitam visualmente o conflito.
      const airIds = [
        ...(b.airSupport?.attacker?.unitIds || []),
        ...(b.airSupport?.defender?.unitIds || [])
      ];
      if (airIds.length > 0) {
        const airUnits = airIds.map((id) => this._unitByIdMap.get(id)).filter((u) => u && u.domain === 'air');
        if (airUnits.length > 0) {
          hasVisibleAirOrbit = true;
          drawAirSupportOrbit(ctx, b, airUnits, time, Math.max(0.55, unitScale));
        }
      }

      // 8B. Balas, clarões de boca, obuses, torpedos, mísseis e explosões escalados ao zoom
      const sides = battleParticipants.get(b.id);
      if (scale >= 1.35 && sides && sides.attackers.length > 0 && sides.defenders.length > 0) {
        const fxScale = Math.max(0.45, unitScale);
        ctx.save();
        ctx.translate(bsx, bsyRaw);
        ctx.scale(fxScale, fxScale);
        const scaledAtk = sides.attackers.map((p) => ({ unit: p.unit, sx: (p.sx - bsx) / fxScale, sy: (p.sy - bsyRaw) / fxScale }));
        const scaledDef = sides.defenders.map((p) => ({ unit: p.unit, sx: (p.sx - bsx) / fxScale, sy: (p.sy - bsyRaw) / fxScale }));
        drawBattleExchangeFX(ctx, b, scaledAtk, scaledDef, time, year);
        ctx.restore();
      }

      // 8B. Medalhão compacto posicionado ACIMA do campo de tiro, proporcional ao zoom
      const medScale = isSelBattle ? Math.max(0.70, unitScale) : Math.max(0.48, Math.min(1.0, 0.25 + scale * 0.22));
      const bsy = bsyRaw - 38 * medScale;
      const outerR = (isSelBattle ? 15 : 13) + pulse * 2.2;
      const atkCol = this.state.countries?.[b.attacker.leadCountryId]?.color || '#38BDF8';
      const defCol = this.state.countries?.[b.defender.leadCountryId]?.color || '#EF4444';

      ctx.save();
      ctx.translate(bsx, bsy);
      ctx.scale(medScale, medScale);

      ctx.fillStyle = b.isOverrun ? 'rgba(239, 68, 68, 0.34)' : 'rgba(239, 68, 68, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.fill();

      // Shield medallion
      ctx.fillStyle = '#0B131E';
      ctx.beginPath();
      ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isSelBattle ? '#F4E3BC' : b.isOverrun ? '#F87171' : '#EF4444';
      ctx.lineWidth = isSelBattle ? 2.2 : 1.7;
      ctx.stroke();

      // Crisp crossed swords
      ctx.strokeStyle = '#F4E3BC';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4.4, -4.4);
      ctx.lineTo(4.4, 4.4);
      ctx.moveTo(4.4, -4.4);
      ctx.lineTo(-4.4, 4.4);
      ctx.moveTo(-4.4, 2.0);
      ctx.lineTo(-2.0, 4.4);
      ctx.moveTo(4.4, 2.0);
      ctx.lineTo(2.0, 4.4);
      ctx.stroke();

      // Day counter pill & dual morale bar only when zoomed in enough (or selected)
      if (scale >= 1.75 || isSelBattle) {
        const dayTxt = `D${b.days || 1}`;
        const dayFont = '700 8px ui-monospace, monospace';
        ctx.font = dayFont;
        const dw = this.measureTextCached(ctx, dayFont, dayTxt) + 8;
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        addRoundRectPath(ctx, -dw / 2, -20, dw, 10.5, 3);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dayTxt, 0, -14.5);

        const mw = 48;
        const mh = 4.6;
        const mx = -mw / 2;
        const my = 12.5;
        ctx.fillStyle = 'rgba(11, 19, 30, 0.95)';
        ctx.beginPath();
        addRoundRectPath(ctx, mx, my, mw, mh, 2);
        ctx.fill();
        const atkPct = Math.max(0, Math.min(1, (b.attacker.avgMorale || 0) / 100));
        const defPct = Math.max(0, Math.min(1, (b.defender.avgMorale || 0) / 100));
        ctx.fillStyle = atkCol;
        ctx.fillRect(mx + 1, my + 1, (mw / 2 - 1.5) * atkPct, mh - 2);
        ctx.fillStyle = defCol;
        const defW = (mw / 2 - 1.5) * defPct;
        ctx.fillRect(mx + mw - 1 - defW, my + 1, defW, mh - 2);
        ctx.fillStyle = '#F4E3BC';
        ctx.fillRect(-0.5, my, 1, mh);
      }

      ctx.restore();
      this.renderedBattles.push({ battle: b, sx: bsx, sy: bsy, radius: Math.max(8, 18 * medScale) });
    }

    // Apoio aéreo mantém o loop visual ativo mesmo com a simulação pausada.
    const hasActiveMotion = Boolean(
      (this.holdState && !this.holdState.triggered) ||
        hasVisibleAirOrbit ||
        (this.isSimPlaying && (hasVisibleBattleOnScreen || hasVisibleMovingUnitOnScreen))
    );
    if (hasActiveMotion) {
      this.scheduleDraw({ passive: true });
    }
  }

  drawFixedRoutesLayer(ctx, isLight, reach, vx0, vy0, vx1, vy1) {
    const topo = this.ensureRoutingTopology();
    if (!topo || !Array.isArray(topo.landEdges) || !this.state?.provinces) return;

    const provs = this.state.provinces;
    const playerId = this.state.playerCountryId;
    const scale = this.cam.scale || 1;
    const isLandSel = Boolean(reach && reach.unit && reach.unit.domain === 'land');
    const halfWorld = WORLD_W * 0.5;
    const zoomFade = Math.max(0.42, Math.min(1.0, (scale - 0.35) / 0.55));
    const widthScale = Math.max(0.68, Math.min(1.15, 0.68 + (scale - 0.45) * 0.32));

    const traceEdge = (edge) => {
      const pts = edge.worldXY;
      if (!pts || pts.length < 2) return;
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) {
        if (Math.abs(pts[k][0] - pts[k - 1][0]) > halfWorld) {
          ctx.moveTo(pts[k][0], pts[k][1]);
        } else {
          ctx.lineTo(pts[k][0], pts[k][1]);
        }
      }
    };

    const strokeBucket = (edges, color, widthPx, dashPx = null, casingColor = null) => {
      if (!edges.length) return;
      ctx.beginPath();
      for (let i = 0; i < edges.length; i++) traceEdge(edges[i]);
      if (casingColor && scale >= 0.72) {
        ctx.setLineDash([]);
        ctx.strokeStyle = casingColor;
        ctx.lineWidth = (widthPx + 1.2) / scale;
        ctx.stroke();
      }
      ctx.setLineDash(dashPx ? [dashPx[0] / scale, dashPx[1] / scale] : []);
      ctx.strokeStyle = color;
      ctx.lineWidth = widthPx / scale;
      ctx.stroke();
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const edges = topo.landEdges;
    const casing = isLight ? 'rgba(255, 255, 255, 0.45)' : 'rgba(8, 14, 24, 0.58)';

    if (isLandSel) {
      const blocked = [];
      const own = [];
      const ally = [];
      const war = [];
      const st = reach.status;

      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const bb = e.bboxXY;
        if (bb[2] < vx0 || bb[0] > vx1 || bb[3] < vy0 || bb[1] > vy1) continue;
        const cA = st[e.a] || 0;
        const cB = st[e.b] || 0;
        if (cA === 0 || cB === 0) blocked.push(e);
        else if (cA === 3 || cB === 3) war.push(e);
        else if (cA === 2 || cA === 4 || cB === 2 || cB === 4) ally.push(e);
        else own.push(e);
      }

      strokeBucket(blocked, isLight ? `rgba(51, 65, 85, ${(0.18 * zoomFade).toFixed(3)})` : `rgba(148, 163, 184, ${(0.16 * zoomFade).toFixed(3)})`, 0.9 * widthScale);
      strokeBucket(own, isLight ? 'rgba(77, 124, 15, 0.80)' : 'rgba(218, 240, 128, 0.76)', 1.65 * widthScale, null, casing);
      strokeBucket(ally, isLight ? 'rgba(5, 150, 105, 0.80)' : 'rgba(52, 211, 153, 0.76)', 1.65 * widthScale, null, casing);
      strokeBucket(war, isLight ? 'rgba(220, 38, 38, 0.86)' : 'rgba(248, 113, 113, 0.84)', 1.85 * widthScale, [5, 3], casing);
    } else {
      const foreign = [];
      const borderNeutral = [];
      const borderAlly = [];
      const borderWar = [];
      const playerOwn = [];

      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const bb = e.bboxXY;
        if (bb[2] < vx0 || bb[0] > vx1 || bb[3] < vy0 || bb[1] > vy1) continue;
        const oA = provs[e.a]?.ownerId;
        const oB = provs[e.b]?.ownerId;
        const aIsP = oA === playerId;
        const bIsP = oB === playerId;
        if (aIsP && bIsP) {
          playerOwn.push(e);
        } else if (aIsP || bIsP) {
          const other = aIsP ? oB : oA;
          const acc = getProvinceAccessStatus(playerId, other, this.state);
          if (acc === 'war') borderWar.push(e);
          else if (acc === 'ally' || acc === 'access') borderAlly.push(e);
          else borderNeutral.push(e);
        } else {
          foreign.push(e);
        }
      }

      if (foreign.length) {
        const fAlpha = (0.16 + 0.16 * zoomFade) * (isLight ? 1.0 : 0.92);
        strokeBucket(foreign, isLight ? `rgba(51, 65, 85, ${fAlpha.toFixed(3)})` : `rgba(226, 232, 240, ${fAlpha.toFixed(3)})`, 0.96 * widthScale);
      }
      strokeBucket(borderNeutral, isLight ? 'rgba(71, 85, 105, 0.36)' : 'rgba(203, 213, 225, 0.32)', 1.05 * widthScale, [3, 3]);
      strokeBucket(playerOwn, isLight ? 'rgba(120, 78, 22, 0.68)' : 'rgba(244, 227, 188, 0.62)', 1.45 * widthScale, null, casing);
      strokeBucket(borderAlly, isLight ? 'rgba(5, 150, 105, 0.66)' : 'rgba(52, 211, 153, 0.62)', 1.42 * widthScale, null, casing);
      strokeBucket(borderWar, isLight ? 'rgba(220, 38, 38, 0.78)' : 'rgba(248, 113, 113, 0.76)', 1.6 * widthScale, [4, 3], casing);
    }

    // Province-center hub nodes (always visible at all zoom levels)
    const anchors = topo.provLandAnchorXY;
    const adjEdges = topo.provAdjEdges;
    if (Array.isArray(anchors)) {
      ctx.setLineDash([]);
      const drawNodes = (pts, rPx, fill, stroke, strokePx = 1.05) => {
        if (!pts.length) return;
        const r = rPx / scale;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const x = pts[i][0];
          const y = pts[i][1];
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, Math.PI * 2);
        }
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = strokePx / scale;
        ctx.stroke();
      };

      const dotCenter = isLight ? '#F8FAFC' : '#0B131E';
      const nodeScale = Math.max(0.68, Math.min(1.05, 0.68 + (scale - 0.45) * 0.28));
      if (isLandSel) {
        const ownPts = [];
        const allyPts = [];
        const warPts = [];
        const st = reach.status;
        for (let i = 0; i < anchors.length; i++) {
          const c = st[i] || 0;
          if (c === 0) continue;
          const xy = anchors[i];
          if (!xy || xy[0] < vx0 || xy[0] > vx1 || xy[1] < vy0 || xy[1] > vy1) continue;
          if (c === 3) warPts.push(xy);
          else if (c === 2 || c === 4) allyPts.push(xy);
          else ownPts.push(xy);
        }
        drawNodes(ownPts, 3.4 * nodeScale, dotCenter, isLight ? '#4D7C0F' : '#DAF080', 1.35);
        drawNodes(allyPts, 3.4 * nodeScale, dotCenter, isLight ? '#059669' : '#34D399', 1.35);
        drawNodes(warPts, 3.6 * nodeScale, dotCenter, isLight ? '#DC2626' : '#F87171', 1.45);
      } else {
        const playerPts = [];
        const otherPts = [];
        for (let i = 0; i < anchors.length; i++) {
          if (adjEdges && (!adjEdges[i] || adjEdges[i].length === 0)) continue;
          const xy = anchors[i];
          if (!xy || xy[0] < vx0 || xy[0] > vx1 || xy[1] < vy0 || xy[1] > vy1) continue;
          if (provs[i]?.ownerId === playerId) {
            playerPts.push(xy);
          } else {
            otherPts.push(xy);
          }
        }
        if (otherPts.length) {
          drawNodes(otherPts, 2.0 * nodeScale, dotCenter, isLight ? `rgba(51, 65, 85, ${(0.48 * zoomFade + 0.14).toFixed(3)})` : `rgba(203, 213, 225, ${(0.40 * zoomFade + 0.12).toFixed(3)})`, 0.85);
        }
        drawNodes(playerPts, 2.7 * nodeScale, dotCenter, isLight ? '#8A5A19' : '#F4E3BC', 1.2);
      }
    }

    ctx.restore();
  }
}
