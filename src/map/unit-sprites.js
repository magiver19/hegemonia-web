// Renderizador de sprites pintadas reais (estilo Victoria 2 / Supremacy 1914 / 1940)
// 100% offline usando miniaturas PNG transparentes pré-carregadas de /units/*.png.
// - Navios e Submarinos seguem a mecânica visual do Supremacy 1914:
//   * Casco assentado na água (corte suave na linha d'água + reflexo escuro no mar + espuma)
//   * Ondulações concêntricas discretas ao redor do casco
//   * Esteira em V contínua e spray de proa alinhados ao rumo real da navegação
//   * Perfil 3/4 lateral sempre legível com inclinação suave na diagonal (sem virar 90° em pé),
//     espelhamento limpo Leste/Oeste (mastros sempre em cima) e balanço suave das ondas
//   * Fumaça de carvão nas chaminés dos navios clássicos e flâmula discreta de facção
// - Infantaria: marcha cadenciada com inclinação frontal, peso no passo e poeira
// - Cavalaria: galope rítmico com arfagem frontal/traseira e poeira
// - Veículos/Artilharia: vibração leve de suspensão sobre lagartas/rodas e trilha de poeira
// - Aeronaves/Dirigíveis: inclinação natural de voo e contrail alinhado à rota

import { getUnitEraSpec } from '../data/units.js';

const ASSET_BASE = '/units/';

// Mapeamento completo das 34 variantes históricas (src/data/units.js) para os PNGs reais
// waterlineClip: altura da linha d'água (fração de baixo para cima submersa suavemente no mar)
export const VARIANT_SPECS = {
  // Infantaria
  line_infantry:      { file: 'infantry_1900.png',     kind: 'infantry',  h: 39, lift: 0,  basePitchDeg: 0,    smoke: false, filter: null },
  trench_infantry:    { file: 'infantry_ww2.png',      kind: 'infantry',  h: 37, lift: 0,  basePitchDeg: 0,    smoke: false, filter: 'saturate(0.72) brightness(0.92)' },
  ww2_infantry:       { file: 'infantry_ww2.png',      kind: 'infantry',  h: 38, lift: 0,  basePitchDeg: 0,    smoke: false, filter: null },
  coldwar_infantry:   { file: 'infantry_modern.png',   kind: 'infantry',  h: 38, lift: 0,  basePitchDeg: 0,    smoke: false, filter: 'saturate(0.78) contrast(0.96)' },
  modern_infantry:    { file: 'infantry_modern.png',   kind: 'infantry',  h: 39, lift: 0,  basePitchDeg: 0,    smoke: false, filter: null },

  // Cavalaria / Reconhecimento
  cavalry:            { file: 'cavalry_1900.png',      kind: 'cavalry',   h: 41, lift: 0,  basePitchDeg: 0,    smoke: false, filter: null },
  scout_car:          { file: 'scout_car.png',         kind: 'vehicle',   w: 46, lift: 0,  basePitchDeg: 0,    smoke: false, filter: null },
  recon_ifv:          { file: 'tank_modern.png',       kind: 'vehicle',   w: 46, lift: 0,  basePitchDeg: 0,    smoke: false, filter: 'hue-rotate(12deg) saturate(0.82)' },

  // Carros de Combate
  tank_ww1:           { file: 'tank_ww1.png',          kind: 'vehicle',   w: 50, lift: 0,  basePitchDeg: 0,    smoke: true,  filter: null },
  tank_ww2:           { file: 'tank_ww2.png',          kind: 'vehicle',   w: 52, lift: 0,  basePitchDeg: 0,    smoke: false, filter: null },
  tank_coldwar:       { file: 'tank_modern.png',       kind: 'vehicle',   w: 52, lift: 0,  basePitchDeg: 0,    smoke: false, filter: 'saturate(0.82) brightness(0.9)' },
  tank_modern:        { file: 'tank_modern.png',       kind: 'vehicle',   w: 56, lift: 0,  basePitchDeg: 0,    smoke: false, filter: null },

  // Artilharia
  field_gun:          { file: 'artillery_1900.png',    kind: 'artillery', w: 44, lift: 0,  basePitchDeg: 0,    smoke: false, filter: null },
  spg_artillery:      { file: 'spg_artillery.png',     kind: 'vehicle',   w: 50, lift: 0,  basePitchDeg: 0,    smoke: false, filter: null },
  mlrs:               { file: 'mlrs.png',              kind: 'vehicle',   w: 50, lift: 0,  basePitchDeg: 0,    smoke: false, filter: null },

  // Navios & Submarinos — mecânica visual estilo Supremacy 1914 (casco assentado no mar!)
  protected_cruiser:  { file: 'cruiser_1900.png',      kind: 'ship',      w: 58, lift: 0, basePitchDeg: 6.0,  waterSink: 0.08, smoke: true,  filter: null },
  destroyer_ww2:      { file: 'dreadnought.png',       kind: 'ship',      w: 52, lift: 0, basePitchDeg: 8.0,  waterSink: 0.08, smoke: true,  filter: 'saturate(0.45) brightness(1.06)' },
  missile_frigate:    { file: 'missile_frigate.png',   kind: 'ship',      w: 58, lift: 0, basePitchDeg: 12.3, waterSink: 0.09, smoke: false, filter: null },
  predreadnought:     { file: 'battleship_1900.png',   kind: 'ship',      w: 62, lift: 0, basePitchDeg: 7.7,  waterSink: 0.08, smoke: true,  filter: null },
  dreadnought:        { file: 'dreadnought.png',       kind: 'ship',      w: 64, lift: 0, basePitchDeg: 8.0,  waterSink: 0.08, smoke: true,  filter: null },
  aircraft_carrier:   { file: 'aircraft_carrier.png',  kind: 'ship',      w: 66, lift: 0, basePitchDeg: 7.6,  waterSink: 0.08, smoke: false, filter: null },
  supercarrier:       { file: 'aircraft_carrier.png',  kind: 'ship',      w: 72, lift: 0, basePitchDeg: 7.6,  waterSink: 0.08, smoke: false, filter: 'brightness(1.06) contrast(1.04)' },
  sub_diesel:         { file: 'submarine_1905.png',    kind: 'submarine', w: 52, lift: 0, basePitchDeg: 6.2,  waterSink: 0.14, smoke: false, filter: null },
  sub_nuclear:        { file: 'submarine_1905.png',    kind: 'submarine', w: 58, lift: 0, basePitchDeg: 6.2,  waterSink: 0.14, smoke: false, filter: 'brightness(0.76) contrast(1.12)' },
  transport_ship:     { file: 'cruiser_1900.png',      kind: 'ship',      w: 50, lift: 0, basePitchDeg: 6.0,  waterSink: 0.09, smoke: true,  filter: 'saturate(0.55) sepia(0.28) brightness(0.96)' },

  // Caças
  biplane_fighter:    { file: 'biplane_fighter.png',   kind: 'plane',     w: 44, lift: 16, basePitchDeg: 0,   smoke: false, filter: null, contrail: false },
  monoplane_fighter:  { file: 'monoplane_fighter.png', kind: 'plane',     w: 48, lift: 17, basePitchDeg: 0,   smoke: false, filter: null, contrail: false },
  jet_fighter:        { file: 'jet_fighter.png',       kind: 'plane',     w: 48, lift: 19, basePitchDeg: 0,   smoke: false, filter: 'brightness(1.08) saturate(0.75)', contrail: true },
  gen4_fighter:       { file: 'jet_fighter.png',       kind: 'plane',     w: 50, lift: 20, basePitchDeg: 0,   smoke: false, filter: null, contrail: true },
  stealth_fighter:    { file: 'jet_fighter.png',       kind: 'plane',     w: 52, lift: 21, basePitchDeg: 0,   smoke: false, filter: 'brightness(0.72) contrast(1.18)', contrail: true },

  // Dirigíveis & Bombardeiros
  zeppelin:           { file: 'zeppelin_1906.png',     kind: 'zeppelin',  w: 62, lift: 21, basePitchDeg: 6.5, smoke: false, filter: null, contrail: false },
  biplane_bomber:     { file: 'biplane_fighter.png',   kind: 'plane',     w: 50, lift: 17, basePitchDeg: 0,   smoke: false, filter: 'brightness(0.86) sepia(0.22)', contrail: false },
  quad_bomber:        { file: 'quad_bomber.png',       kind: 'plane',     w: 58, lift: 19, basePitchDeg: 0,   smoke: false, filter: null, contrail: true },
  jet_bomber:         { file: 'stealth_bomber.png',    kind: 'plane',     w: 54, lift: 20, basePitchDeg: 0,   smoke: false, filter: 'brightness(1.22) saturate(0.6)', contrail: true },
  stealth_bomber:     { file: 'stealth_bomber.png',    kind: 'plane',     w: 58, lift: 21, basePitchDeg: 0,   smoke: false, filter: null, contrail: false }
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Cache global de HTMLImageElement + sprites pré-filtrados em offscreen canvas (elimina vazamento de GPU do ctx.filter por frame!)
const imageCache = new Map();
const filteredCache = new Map();
const MAX_FILTERED_CACHE = 256;
const loadListeners = new Set();
let preloadStarted = false;
let preloadPendingCount = 0;

function setFilteredCacheEntry(key, val) {
  if (filteredCache.has(key)) {
    filteredCache.delete(key);
  } else if (filteredCache.size >= MAX_FILTERED_CACHE) {
    const oldestKey = filteredCache.keys().next().value;
    const oldestVal = filteredCache.get(oldestKey);
    filteredCache.delete(oldestKey);
    const oldCanvas = oldestVal?.img || oldestVal;
    if (oldCanvas && typeof oldCanvas.width === 'number' && 'getContext' in oldCanvas) {
      oldCanvas.width = 0;
      oldCanvas.height = 0;
    }
  }
  filteredCache.set(key, val);
}

export function getUnitSpriteAssetUrl(variantOrType, year = 1900) {
  const spec = VARIANT_SPECS[variantOrType];
  if (spec) return ASSET_BASE + spec.file;
  const era = getUnitEraSpec(variantOrType, year);
  const eraSpec = VARIANT_SPECS[era.spriteVariant];
  return ASSET_BASE + (eraSpec ? eraSpec.file : 'infantry_1900.png');
}

function getSpriteSource(spec, entry, outlineColor = null) {
  if (!entry || !entry.loaded || !entry.img || entry.img.naturalWidth <= 0) return null;
  const natW = entry.img.naturalWidth;
  const natH = entry.img.naturalHeight;
  const baseKey = spec.filter ? `${spec.file}|${spec.filter}` : spec.file;

  let baseSource = entry.img;
  if (spec.filter && typeof document !== 'undefined') {
    let cachedBase = filteredCache.get(baseKey);
    if (!cachedBase) {
      const off = document.createElement('canvas');
      off.width = natW;
      off.height = natH;
      const octx = off.getContext('2d');
      if (octx) {
        try {
          if (typeof octx.filter === 'string') {
            octx.filter = spec.filter;
          }
          octx.drawImage(entry.img, 0, 0, natW, natH);
          if (typeof octx.filter === 'string') {
            octx.filter = 'none';
          }
          setFilteredCacheEntry(baseKey, off);
          cachedBase = off;
        } catch {
          off.width = 0;
          off.height = 0;
          cachedBase = entry.img;
        }
      }
    }
    if (cachedBase) baseSource = cachedBase;
  }

  if (!outlineColor || typeof document === 'undefined') {
    return { img: baseSource, padX: 0, padY: 0, baseW: natW, baseH: natH };
  }

  const outlineKey = `${baseKey}|outline:${outlineColor}`;
  const cachedOutline = filteredCache.get(outlineKey);
  if (cachedOutline) return cachedOutline;

  const refDim = Math.max(natW, natH);
  const outlinePx = clamp(Math.round(refDim * 0.03), 3, 7);
  const outerPx = outlinePx + clamp(Math.round(refDim * 0.014), 2, 3);
  const pad = outerPx + 2;

  const darkSil = document.createElement('canvas');
  darkSil.width = natW;
  darkSil.height = natH;
  const dctx = darkSil.getContext('2d');

  const colorSil = document.createElement('canvas');
  colorSil.width = natW;
  colorSil.height = natH;
  const cctx = colorSil.getContext('2d');

  const out = document.createElement('canvas');
  out.width = natW + pad * 2;
  out.height = natH + pad * 2;
  const octx = out.getContext('2d');

  if (!dctx || !cctx || !octx) {
    darkSil.width = 0;
    darkSil.height = 0;
    colorSil.width = 0;
    colorSil.height = 0;
    out.width = 0;
    out.height = 0;
    return { img: baseSource, padX: 0, padY: 0, baseW: natW, baseH: natH };
  }

  dctx.drawImage(baseSource, 0, 0, natW, natH);
  dctx.globalCompositeOperation = 'source-in';
  dctx.fillStyle = 'rgba(11, 19, 30, 0.88)';
  dctx.fillRect(0, 0, natW, natH);

  cctx.drawImage(baseSource, 0, 0, natW, natH);
  cctx.globalCompositeOperation = 'source-in';
  cctx.fillStyle = outlineColor;
  cctx.fillRect(0, 0, natW, natH);

  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    octx.drawImage(darkSil, pad + Math.cos(ang) * outerPx, pad + Math.sin(ang) * outerPx);
  }
  for (let i = 0; i < steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    octx.drawImage(colorSil, pad + Math.cos(ang) * outlinePx, pad + Math.sin(ang) * outlinePx);
  }
  octx.drawImage(baseSource, pad, pad, natW, natH);

  darkSil.width = 0;
  darkSil.height = 0;
  colorSil.width = 0;
  colorSil.height = 0;

  const packed = { img: out, padX: pad, padY: pad, baseW: natW, baseH: natH };
  setFilteredCacheEntry(outlineKey, packed);
  return packed;
}

function finishPreloadItem() {
  if (preloadPendingCount > 0) preloadPendingCount -= 1;
  for (const cb of loadListeners) {
    try { cb(); } catch { /* ignore */ }
  }
  if (preloadPendingCount <= 0) {
    loadListeners.clear();
  }
}

function requestImage(file) {
  if (typeof Image === 'undefined') return null;
  let entry = imageCache.get(file);
  if (entry) return entry;

  const img = new Image();
  img.decoding = 'async';
  entry = { img, loaded: false, failed: false };
  imageCache.set(file, entry);

  img.onload = () => {
    entry.loaded = true;
    finishPreloadItem();
  };
  img.onerror = () => {
    entry.failed = true;
    finishPreloadItem();
  };
  img.src = ASSET_BASE + file;
  return entry;
}

export function preloadUnitSprites(onLoad) {
  if (typeof Image === 'undefined') return;
  if (!preloadStarted) {
    preloadStarted = true;
    if (typeof onLoad === 'function') loadListeners.add(onLoad);
    const uniqueFiles = new Set(Object.values(VARIANT_SPECS).map((s) => s.file));
    preloadPendingCount = uniqueFiles.size;
    for (const file of uniqueFiles) requestImage(file);
  } else if (typeof onLoad === 'function') {
    if (preloadPendingCount > 0) loadListeners.add(onLoad);
    let anyLoaded = false;
    for (const e of imageCache.values()) {
      if (e.loaded) { anyLoaded = true; break; }
    }
    if (anyLoaded) {
      try { onLoad(); } catch { /* ignore */ }
    }
  }
}

export function headingToDir8(heading) {
  if (!Number.isFinite(heading)) return 'SE';
  const deg = ((heading * 180) / Math.PI + 360) % 360;
  if (deg >= 337.5 || deg < 22.5) return 'E';
  if (deg >= 22.5 && deg < 67.5) return 'SE';
  if (deg >= 67.5 && deg < 112.5) return 'S';
  if (deg >= 112.5 && deg < 157.5) return 'SW';
  if (deg >= 157.5 && deg < 202.5) return 'W';
  if (deg >= 202.5 && deg < 247.5) return 'NW';
  if (deg >= 247.5 && deg < 292.5) return 'N';
  return 'NE';
}

function shouldMirrorLeft(dir8, heading, forcedMirrorX = null) {
  if (forcedMirrorX === 1 || forcedMirrorX === -1) return forcedMirrorX === -1;
  if (Number.isFinite(heading)) {
    const cx = Math.cos(heading);
    if (cx < -0.18) return true;
    if (cx > 0.18) return false;
  }
  return dir8 === 'W' || dir8 === 'SW' || dir8 === 'NW';
}

// =============================================================================
// MECÂNICA VISUAL NAVAL ESTILO SUPREMACY 1914
// - Casco assentado e fundido na linha d'água (reflexo escuro + recorte + espuma)
// - Ondulações concêntricas sutis, esteira em V real atrás da popa e spray de proa
// - Perfil 3/4 lateral sempre legível com inclinação diagonal suave (nunca em pé 90°)
// - Espelhamento limpo Leste/Oeste mantendo mastros e chaminés sempre em cima
// =============================================================================
function drawSupremacyNavalUnit(ctx, spec, heading, hasHeading, mirrorX, phase, isAnimating, isBattle, ownerColor, isSelected, contourColor = null, relRole = 'neutral') {
  const basePitchRad = ((spec.basePitchDeg || 0) * Math.PI) / 180;
  const isSub = spec.kind === 'submarine';
  const waterY = -1; // plano da superfície do mar no sistema local do sprite
  const waterSink = spec.waterSink ?? (isSub ? 0.14 : 0.08);
  const emphasized = relRole === 'enemy' || relRole === 'neighbor';
  const spriteOutlineColor = (relRole === 'enemy' || relRole === 'neighbor' || relRole === 'ally') ? contourColor : null;

  const entry = requestImage(spec.file);
  let drawW = spec.w || 58;
  let drawH = drawW * 0.48;
  const loaded = Boolean(entry && entry.loaded && entry.img && entry.img.naturalWidth > 0);
  if (loaded) {
    drawH = drawW * (entry.img.naturalHeight / entry.img.naturalWidth);
  }

  // Inclinação diagonal suave e coerente (estilo Supremacy 1914: gira sobre o próprio eixo sem ficar em pé 90°)
  const bowPitch = hasHeading && !isBattle && Number.isFinite(heading)
    ? Math.atan2(Math.sin(heading), Math.abs(Math.cos(heading)))
    : 0;
  const diagTilt = hasHeading && !isBattle ? Math.sin(bowPitch) * 0.175 : 0; // máx ~±10° alinhado ao rumo
  const waveBob = isAnimating
    ? Math.sin(phase * 0.85) * (isBattle ? 0.45 : isSub ? 0.6 : 0.8)
    : 0;
  const waveRoll = isAnimating
    ? Math.sin(phase * 0.65) * (isSub ? 0.008 : 0.012)
    : 0;

  // Ângulo real no plano do mar (para esteira em V e espuma de popa em 360°!)
  const trailAngle = hasHeading && Number.isFinite(heading)
    ? heading + Math.PI
    : (mirrorX === 1 ? Math.PI : 0);
  const bx = Math.cos(trailAngle);
  const by = Math.sin(trailAngle);
  const px = -by;
  const py = bx;
  const squashY = 0.54;

  // 1. Ondulações suaves concêntricas na superfície do mar ao redor do casco (com contorno diplomático se inimigo/vizinho)
  ctx.save();
  const rPulse = isAnimating ? (Math.sin(phase * 0.9) + 1) * 0.5 : 0.35;
  if (emphasized && contourColor) {
    ctx.strokeStyle = contourColor;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.55;
  } else {
    ctx.strokeStyle = `rgba(186, 230, 253, ${(isAnimating ? 0.24 - rPulse * 0.08 : 0.14).toFixed(2)})`;
    ctx.lineWidth = 1.05;
  }
  ctx.beginPath();
  ctx.ellipse(0, waterY + 1, drawW * (0.47 + rPulse * 0.08), 5.6 + rPulse * 1.8, diagTilt * mirrorX * 0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Reflexo / sombra escura da água diretamente abaixo da linha d'água (efeito "casco dentro do mar")
  ctx.fillStyle = 'rgba(2, 18, 38, 0.52)';
  ctx.beginPath();
  ctx.ellipse(0, waterY + 2, drawW * 0.45, isSub ? 3.8 : 4.8, diagTilt * mirrorX, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Esteira em V contínua + turbulência central atrás da popa seguindo o rumo real
  if (isAnimating && !isBattle) {
    const wave = (Math.sin(phase * 1.5) + 1) * 0.5;
    const sternDist = drawW * 0.36;
    const sx0 = bx * sternDist;
    const sy0 = waterY + by * sternDist * squashY;

    ctx.save();
    // Braços em V da esteira Kelvin
    ctx.strokeStyle = `rgba(224, 242, 254, ${(0.44 + wave * 0.26).toFixed(2)})`;
    ctx.lineWidth = 1.65;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const len = (isSub ? 15 : 22) + wave * 7;
      const spread = (isSub ? 5.5 : 8.5) + wave * 2.5;
      ctx.beginPath();
      ctx.moveTo(sx0 + px * side * 2.0, sy0 + py * side * 2.0 * squashY);
      ctx.lineTo(sx0 + bx * len + px * side * spread, sy0 + (by * len + py * side * spread) * squashY);
      ctx.stroke();
    }

    // Trilha branca suave de espuma da hélice no eixo central (sem alocar gradiente por frame)
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.42)';
    ctx.lineWidth = isSub ? 2.2 : 3.0;
    ctx.beginPath();
    ctx.moveTo(sx0, sy0);
    ctx.lineTo(sx0 + bx * (14 + wave * 4), sy0 + by * (14 + wave * 4) * squashY);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.22)';
    ctx.lineWidth = isSub ? 1.6 : 2.1;
    ctx.beginPath();
    ctx.moveTo(sx0 + bx * (10 + wave * 3), sy0 + by * (10 + wave * 3) * squashY);
    ctx.lineTo(sx0 + bx * (22 + wave * 6), sy0 + by * (22 + wave * 6) * squashY);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Fumaça leve das chaminés a carvão (atrás do casco, subindo e derivando para trás)
  if (isAnimating && spec.smoke) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const t = ((phase / (Math.PI * 2)) + i / 3) % 1;
      const fx = -mirrorX * 2 + bx * (4 + t * 24);
      const fy = waterY - drawH * 0.68 - t * 11 + by * t * 5;
      ctx.fillStyle = `rgba(226, 232, 240, ${(0.38 * (1 - t)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.9 + t * 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Navio pintado em perfil 3/4 lateral RECORTADO na linha d'água (parece imerso no mar!)
  const sinkPx = drawH * waterSink;
  ctx.save();
  ctx.translate(0, waterY + waveBob);
  // Recorta sutilmente o fundo vermelho abaixo do nível do mar no plano inclinado da água
  ctx.rotate(diagTilt * mirrorX);
  ctx.beginPath();
  ctx.rect(-drawW * 0.85, -drawH * 1.45, drawW * 1.7, drawH * 1.45 + 1.2);
  ctx.clip();

  ctx.scale(mirrorX, 1);
  // Nível exato da linha d'água (remove a inclinação pintada basePitchDeg) + balanço leve de onda
  ctx.rotate(-basePitchRad + waveRoll);

  const packed = loaded ? getSpriteSource(spec, entry, spriteOutlineColor) : null;
  if (packed && packed.img) {
    const padRatioW = drawW * (packed.padX / packed.baseW);
    const padRatioH = drawH * (packed.padY / packed.baseH);
    ctx.drawImage(
      packed.img,
      -drawW / 2 - padRatioW,
      -drawH + sinkPx - padRatioH,
      drawW + padRatioW * 2,
      drawH + padRatioH * 2
    );
  } else {
    ctx.fillStyle = ownerColor;
    ctx.strokeStyle = spriteOutlineColor || '#0B121D';
    ctx.lineWidth = spriteOutlineColor ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.moveTo(-drawW * 0.42, 0);
    ctx.lineTo(drawW * 0.44, 0);
    ctx.lineTo(drawW * 0.3, -10);
    ctx.lineTo(-drawW * 0.32, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 5. Espuma branca brilhante costurando a linha d'água (casco cortando o mar!) + spray de proa
  ctx.save();
  ctx.translate(0, waterY + waveBob * 0.35);
  ctx.rotate(diagTilt * mirrorX);
  const foamAlpha = isAnimating ? 0.68 + Math.sin(phase * 1.8) * 0.14 : 0.36;
  ctx.strokeStyle = `rgba(240, 249, 255, ${(foamAlpha * 0.85).toFixed(2)})`;
  ctx.lineWidth = isAnimating ? 1.8 : 1.25;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-drawW * 0.41 * mirrorX, 0.5);
  ctx.quadraticCurveTo(0, 1.8, drawW * 0.44 * mirrorX, 0.2);
  ctx.stroke();

  if (isAnimating && !isBattle) {
    // Crista de espuma saltando na proa em movimento
    const bowX = drawW * 0.42 * mirrorX;
    const sprayH = 2.6 + Math.sin(phase * 2.2) * 1.1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(bowX - mirrorX * 4, 0.5);
    ctx.quadraticCurveTo(bowX + mirrorX * 2, -sprayH, bowX + mirrorX * 5, 1.0);
    ctx.stroke();
  }
  ctx.restore();

  // 6. Flâmula nacional limpa e discreta no mastro/popa (leitura imediata de dono, estilo Supremacy!)
  const flagX = -mirrorX * (drawW * 0.30);
  const flagBaseY = waterY + waveBob - drawH * 0.36;
  const flagTopY = flagBaseY - 10;
  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(flagX, flagBaseY + 2);
  ctx.lineTo(flagX, flagTopY);
  ctx.stroke();

  const waveTip = isAnimating ? Math.sin(phase * 2.6) * 1.2 : 0;
  ctx.fillStyle = ownerColor;
  ctx.strokeStyle = spriteOutlineColor || (isSelected ? '#F4E3BC' : 'rgba(255, 255, 255, 0.72)');
  ctx.lineWidth = spriteOutlineColor ? 1.05 : isSelected ? 1.1 : 0.75;
  ctx.beginPath();
  ctx.moveTo(flagX, flagTopY);
  ctx.lineTo(flagX - mirrorX * 8.5, flagTopY + 2.2 + waveTip);
  ctx.lineTo(flagX, flagTopY + 5.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// =============================================================================
// TERRESTRES E AÉREOS: CINEMÁTICA COERENTE DE MARCHA, GALOPE, LAGARTA E VOO
// =============================================================================
function computeMotionKinematics(spec, heading, hasHeading, phase, isAnimating, isBattle) {
  const basePitchRad = ((spec.basePitchDeg || 0) * Math.PI) / 180;
  const forwardAngle = hasHeading && Number.isFinite(heading)
    ? Math.atan2(Math.sin(heading), Math.abs(Math.cos(heading)))
    : 0;

  let offsetY = 0;
  let tilt = 0;
  let scaleX = 1;
  let scaleY = 1;

  if (spec.kind === 'infantry') {
    if (isAnimating) {
      const s = Math.sin(phase);
      const absS = Math.abs(s);
      // Marcha cadenciada: passada visível, peso alternando entre as pernas
      // e leve inclinação do corpo sem tirar a tropa do eixo da rota.
      offsetY = -absS * (isBattle ? 2.0 : 3.8);
      tilt = s * (isBattle ? 0.028 : 0.05);
    }
  } else if (spec.kind === 'cavalry') {
    if (isAnimating) {
      const g = phase * 1.1;
      // Galope com suspensão mais evidente e balanço frontal/traseiro.
      offsetY = -Math.abs(Math.sin(g)) * (isBattle ? 2.4 : 4.8);
      tilt = Math.sin(g - 0.5) * (isBattle ? 0.032 : 0.055);
    }
  } else if (spec.kind === 'vehicle' || spec.kind === 'artillery') {
    if (isAnimating && !isBattle) {
      // Blindados/artilharia sempre nivelados sobre o solo com micro-vibração de esteira
      offsetY = Math.sin(phase * 3.1) * 0.9;
      tilt = Math.sin(phase * 2.2) * 0.012;
    } else if (isBattle && isAnimating) {
      offsetY = Math.sin(phase * 2.2) * 0.55;
      tilt = 0;
    }
  } else if (spec.kind === 'plane') {
    // Aeronaves giram suavemente sobre o centro alinhadas ao ângulo real da rota
    const courseAlign = hasHeading && !isBattle
      ? clamp(forwardAngle * 0.72, -0.52, 0.52)
      : 0;
    // Flutuação de voo e pequena oscilação de atitude durante a rota.
    offsetY = isAnimating ? Math.sin(phase * 1.25) * 2.8 : 0;
    tilt = courseAlign + (isAnimating ? Math.sin(phase * 0.9) * 0.032 : 0);
  } else if (spec.kind === 'zeppelin') {
    const courseAlign = hasHeading && !isBattle
      ? clamp(forwardAngle * 0.32, -0.22, 0.22)
      : 0;
    offsetY = isAnimating ? Math.sin(phase * 0.6) * 2.6 : 0;
    tilt = courseAlign + (isAnimating ? Math.sin(phase * 0.5) * 0.024 : 0) - basePitchRad;
  }

  return { offsetY, tilt, scaleX, scaleY };
}

function drawGroundOwnerRim(ctx, ownerColor, isSelected, contourColor = null, relRole = 'neutral') {
  const rimColor = isSelected && relRole === 'player' ? '#F4E3BC' : contourColor || ownerColor;
  const emphasized = relRole === 'enemy' || relRole === 'neighbor';
  ctx.save();
  if (emphasized || relRole === 'ally') {
    ctx.strokeStyle = 'rgba(11, 19, 30, 0.82)';
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = emphasized ? 3.0 : 2.5;
    ctx.beginPath();
    ctx.ellipse(0, -1, 14, 3.8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = rimColor;
  ctx.globalAlpha = isSelected ? 0.95 : emphasized ? 0.92 : 0.72;
  ctx.lineWidth = isSelected ? 1.8 : emphasized ? 1.75 : 1.4;
  ctx.beginPath();
  ctx.ellipse(0, -1, 14, 3.8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawHeadingAlignedTrailFX(ctx, spec, domain, heading, hasHeading, mirrorX, phase, isAnimating, drawW, drawH, lift) {
  if (!isAnimating) return;

  const trailAngle = hasHeading && Number.isFinite(heading)
    ? heading + Math.PI
    : (mirrorX === 1 ? Math.PI : 0);
  const bx = Math.cos(trailAngle);
  const by = Math.sin(trailAngle);
  const squashY = 0.56;
  const px = -by;
  const py = bx;

  ctx.save();
  if (domain === 'air' && spec.contrail) {
    const startX = bx * (drawW * 0.28);
    const startY = -lift - drawH * 0.45 + by * (drawW * 0.14);
    const endX = startX + bx * 28;
    const endY = startY + by * 18;
    const midX = startX + bx * 14;
    const midY = startY + by * 9;
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.48)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(midX, midY);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.20)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(midX, midY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
  } else if (domain === 'land') {
    const count = spec.kind === 'vehicle' ? 3 : 2;
    const spreadAmp = spec.kind === 'vehicle' ? 22 : spec.kind === 'cavalry' ? 20 : 14;
    for (let i = 0; i < count; i++) {
      const t = ((phase / (Math.PI * 2)) + i / count) % 1;
      const d = 5 + t * spreadAmp;
      const side = (i % 2 === 0 ? 1 : -1) * (spec.kind === 'vehicle' ? 3.5 : 1.5);
      const dx = bx * d + px * side;
      const dy = -2 + (by * d + py * side) * squashY - t * 4.5;
      ctx.fillStyle = `rgba(226, 214, 189, ${(0.44 * (1 - t)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(dx, dy, (spec.kind === 'vehicle' ? 2.1 : 1.6) + t * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dois rastros curtos alternados reforçam a leitura de marcha/galope
    // mesmo quando a miniatura está reduzida pelo zoom do mapa.
    if (spec.kind === 'infantry' || spec.kind === 'cavalry') {
      const step = Math.sin(phase);
      ctx.strokeStyle = `rgba(226, 214, 189, ${(0.34 + Math.abs(step) * 0.18).toFixed(2)})`;
      ctx.lineWidth = spec.kind === 'cavalry' ? 1.5 : 1.1;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const d = 7 + (side * step) * 3;
        const sx = bx * d + px * side * 2.2;
        const sy = -1.5 + (by * d + py * side * 2.2) * squashY;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + bx * 4.2, sy + by * 2.2 * squashY);
        ctx.stroke();
      }
    }
    if (spec.smoke) {
      const t = (phase / (Math.PI * 2)) % 1;
      ctx.fillStyle = `rgba(71, 85, 105, ${(0.4 * (1 - t)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(bx * (10 + t * 14), -drawH * 0.62 - t * 8, 2 + t * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawOwnerPennant(ctx, ownerColor, mirrorX, drawW, drawH, lift, offsetY, contourColor = null) {
  const px = -mirrorX * (drawW * 0.34);
  const baseY = -lift + offsetY - drawH * 0.34;
  const poleTop = baseY - 11;

  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(px, baseY + 3);
  ctx.lineTo(px, poleTop);
  ctx.stroke();

  const dir = -mirrorX;
  ctx.fillStyle = ownerColor;
  ctx.strokeStyle = contourColor || 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = contourColor ? 1.05 : 0.7;
  ctx.beginPath();
  ctx.moveTo(px, poleTop);
  ctx.lineTo(px + dir * 7.5, poleTop + 2.4);
  ctx.lineTo(px, poleTop + 5.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFallbackSilhouette(ctx, domain, ownerColor, lift, contourColor = null) {
  ctx.save();
  ctx.fillStyle = ownerColor;
  ctx.strokeStyle = contourColor || '#0B121D';
  ctx.lineWidth = contourColor ? 1.8 : 1.2;
  if (domain === 'air') {
    ctx.beginPath();
    ctx.moveTo(16, -lift - 8);
    ctx.lineTo(-14, -lift - 14);
    ctx.lineTo(-10, -lift - 8);
    ctx.lineTo(-14, -lift - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(-8, -24, 16, 22, 3);
    } else {
      ctx.rect(-8, -24, 16, 22);
    }
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawUnitSprite(ctx, opts = {}) {
  const {
    type,
    domain = 'land',
    year = 1900,
    heading = null,
    hasHeading = false,
    dir8 = null,
    mirrorOverride = null,
    phase = 0,
    isAnimating = false,
    isBattle = false,
    ownerColor = '#3B82F6',
    contourColor = null,
    relRole = 'neutral',
    isSelected = false,
    variantOverride = null
  } = opts;

  const variant = variantOverride || getUnitEraSpec(type, year).spriteVariant;
  const spec = VARIANT_SPECS[variant] || VARIANT_SPECS.line_infantry;
  const resolvedDir8 = dir8 || (hasHeading && Number.isFinite(heading) ? headingToDir8(heading) : 'SE');
  const mirrorX = shouldMirrorLeft(resolvedDir8, heading, mirrorOverride) ? -1 : 1;

  // Navios e submarinos seguem a mecânica visual do Supremacy 1914!
  if (domain === 'naval') {
    drawSupremacyNavalUnit(
      ctx,
      spec,
      heading,
      hasHeading,
      mirrorX,
      phase,
      isAnimating,
      isBattle,
      ownerColor,
      isSelected,
      contourColor,
      relRole
    );
    return variant;
  }

  const lift = spec.lift || 0;
  const estW = spec.w || 32;
  const estH = spec.h || 26;
  const spriteOutlineColor = (relRole === 'enemy' || relRole === 'neighbor' || relRole === 'ally') ? contourColor : null;

  if (domain !== 'air') {
    drawGroundOwnerRim(ctx, ownerColor, isSelected, contourColor, relRole);
  }

  const entry = requestImage(spec.file);
  if (entry && entry.loaded && entry.img && entry.img.naturalWidth > 0) {
    const natW = entry.img.naturalWidth;
    const natH = entry.img.naturalHeight;
    let drawW, drawH;
    if (spec.h && !spec.w) {
      drawH = spec.h;
      drawW = drawH * (natW / natH);
    } else {
      drawW = spec.w || estW;
      drawH = drawW * (natH / natW);
    }

    const kin = computeMotionKinematics(spec, heading, hasHeading, phase, isAnimating, isBattle);

    drawHeadingAlignedTrailFX(ctx, spec, domain, heading, hasHeading, mirrorX, phase, isAnimating, drawW, drawH, lift);

    ctx.save();
    const isCenteredPivot = domain === 'air';
    const pivotY = isCenteredPivot ? -lift + kin.offsetY - drawH * 0.45 : -lift + kin.offsetY - drawH * 0.5;

    ctx.translate(0, pivotY);
    ctx.scale(mirrorX * kin.scaleX, kin.scaleY);
    if (kin.tilt) ctx.rotate(kin.tilt);

    const packed = getSpriteSource(spec, entry, spriteOutlineColor);
    if (packed && packed.img) {
      const padRatioW = drawW * (packed.padX / packed.baseW);
      const padRatioH = drawH * (packed.padY / packed.baseH);
      // Gira sempre em torno do centro real do sprite (pré-filtrado e contornado em cache, sem ctx.filter por frame)
      ctx.drawImage(
        packed.img,
        -drawW / 2 - padRatioW,
        -drawH * 0.5 - padRatioH,
        drawW + padRatioW * 2,
        drawH + padRatioH * 2
      );
    }
    ctx.restore();

    if (domain !== 'air') {
      drawOwnerPennant(ctx, ownerColor, mirrorX, drawW, drawH, lift, kin.offsetY, spriteOutlineColor);
    }
  } else {
    drawHeadingAlignedTrailFX(ctx, spec, domain, heading, hasHeading, mirrorX, phase, isAnimating, estW, estH, lift);
    drawFallbackSilhouette(ctx, domain, ownerColor, lift, spriteOutlineColor);
  }

  return variant;
}
