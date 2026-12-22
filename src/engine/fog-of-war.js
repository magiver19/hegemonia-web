// Sistema integral de Névoa de Guerra (Cortina de Fumaça)
// Vale igualmente para Jogador e IA NPC.
// IMPORTANTE: O raio de visão (reconhecimento) é estritamente separado do alcance
// de combate (CONTACT_RADIUS_KM em combat-engine.js), evitando teleporte no encontro.

import { haversineKm } from './unit-routing.js';

const BASE_VISION_KM = {
  infantry: 68,
  cavalry_armor: 105,
  tank: 84,
  artillery: 78,
  cruiser: 125,
  battleship: 145,
  submarine: 88,
  fighter: 168,
  bomber: 195
};

function makePairKey(a, b) {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

function getEraVisionMult(year = 1900) {
  if (year >= 2000) return 1.25;
  if (year >= 1980) return 1.20;
  if (year >= 1950) return 1.15;
  if (year >= 1936) return 1.10;
  if (year >= 1914) return 1.04;
  return 1.0;
}

// Raio de visão de reconhecimento (km) por unidade e época — NÃO é alcance de combate!
export function getUnitVisionRadiusKm(unit, year = 1900) {
  if (!unit) return 65;
  const base = BASE_VISION_KM[unit.type] || (unit.domain === 'air' ? 168 : unit.domain === 'naval' ? 120 : 68);
  const mult = getEraVisionMult(year);
  return Math.round(base * mult);
}

// Retorna o conjunto de países que compartilham visão mútua com viewerId:
// próprio país + alianças militares + relação direta suserano <-> subordinado
export function getSharedVisionCountryIds(state, viewerId) {
  const shared = new Set();
  if (!viewerId) return shared;
  shared.add(viewerId);
  if (!state?.countries) return shared;

  const viewer = state.countries[viewerId];
  if (!viewer) return shared;

  // Suserano direto
  if (viewer.overlordId && state.countries[viewer.overlordId]) {
    shared.add(viewer.overlordId);
  }

  const countries = state.countries;
  for (const cid in countries) {
    const c = countries[cid];
    if (!c || c.id === viewerId) continue;
    // Subordinado direto (colônia, protetorado ou vassalo)
    if (c.overlordId === viewerId) {
      shared.add(c.id);
      continue;
    }
    // Aliança militar formal
    const rel = state.diplomacy?.[makePairKey(viewerId, c.id)];
    if (rel && rel.pact === 'alliance' && !rel.war) {
      shared.add(c.id);
    }
  }

  return shared;
}

// Verdadeiro se viewerId tem inteligência estratégica completa sobre targetId
export function hasFullCountryIntel(state, viewerId, targetId) {
  if (!viewerId || !targetId) return false;
  if (viewerId === targetId) return true;
  const countries = state?.countries;
  if (!countries) return false;
  const viewer = countries[viewerId];
  const target = countries[targetId];
  if (!viewer || !target) return false;
  if (viewer.overlordId === targetId || target.overlordId === viewerId) return true;
  const rel = state.diplomacy?.[makePairKey(viewerId, targetId)];
  return Boolean(rel && rel.pact === 'alliance' && !rel.war);
}

// Restrição estrita para estatísticas econômicas/eficiências internas: exclusivamente próprio país e próprias províncias
export function hasStrictOwnCountryIntel(state, viewerId, targetId) {
  return Boolean(viewerId && targetId && viewerId === targetId);
}

export function hasStrictOwnProvinceIntel(state, viewerId, prov) {
  return Boolean(viewerId && prov && prov.ownerId === viewerId);
}

export function formatApproxPopRange(popK) {
  const val = Number(popK || 0);
  if (val <= 0) return '—';
  if (val < 300) return '< 300k';
  if (val < 1000) return '300k – 1M';
  if (val < 3000) return '1M – 3M';
  if (val < 8000) return '3M – 8M';
  if (val < 20000) return '8M – 20M';
  if (val < 50000) return '20M – 50M';
  if (val < 120000) return '50M – 120M';
  return '> 120M';
}

// Constrói o contexto rápido de visão para um país (usado pelo mapa, painéis e IA)
// Sem vazamento de vigília nas fronteiras: províncias estrangeiras só são reveladas se uma unidade estiver no alcance de visão.
export function buildVisionContext(state, viewerId) {
  const sharedIds = getSharedVisionCountryIds(state, viewerId);
  const year = state?.year || 1900;
  const unitSources = [];
  const ownedProvSet = new Set();
  const visibleProvSet = new Set();

  if (!state) {
    return { viewerId, sharedIds, unitSources, ownedProvSet, visibleProvSet, year };
  }

  const provs = state.provinces || [];
  for (let i = 0; i < provs.length; i++) {
    const p = provs[i];
    if (!p) continue;
    const isOwned = sharedIds.has(p.ownerId);
    const isOccupiedByUs = p.occupiedBy && sharedIds.has(p.occupiedBy);
    if (isOwned || isOccupiedByUs) {
      ownedProvSet.add(p.idx);
      visibleProvSet.add(p.idx);
    }
  }

  const units = state.units || [];
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u || !sharedIds.has(u.ownerId)) continue;
    if (!Number.isFinite(u.lon) || !Number.isFinite(u.lat)) continue;
    if ((u.strengthExact ?? u.strength ?? 0) <= 0) continue;
    unitSources.push({
      unitId: u.id,
      ownerId: u.ownerId,
      lon: u.lon,
      lat: u.lat,
      domain: u.domain,
      type: u.type,
      radiusKm: getUnitVisionRadiusKm(u, year)
    });
  }

  // Marca províncias cujo centro está dentro do raio de visão de alguma unidade própria/aliada
  for (let i = 0; i < provs.length; i++) {
    const p = provs[i];
    if (!p || visibleProvSet.has(p.idx) || !Array.isArray(p.center)) continue;
    const [plon, plat] = p.center;
    let revealed = false;

    for (let j = 0; j < unitSources.length; j++) {
      const s = unitSources[j];
      // Pré-filtro barato em graus antes do haversine
      const maxDeg = s.radiusKm / 95 + 1;
      if (Math.abs(plat - s.lat) > maxDeg) continue;
      if (haversineKm(s.lon, s.lat, plon, plat) <= s.radiusKm) {
        revealed = true;
        break;
      }
    }

    if (revealed) visibleProvSet.add(p.idx);
  }

  return {
    viewerId,
    sharedIds,
    unitSources,
    ownedProvSet,
    visibleProvSet,
    year
  };
}

// Verifica se um ponto geográfico (lon, lat) está iluminado pela visão das unidades de ctx
export function isPointVisible(ctx, lon, lat, isSubmarine = false) {
  if (!ctx || !Number.isFinite(lon) || !Number.isFinite(lat)) return false;

  for (let i = 0; i < ctx.unitSources.length; i++) {
    const s = ctx.unitSources[i];
    const effectiveRadius = isSubmarine ? Math.min(85, s.radiusKm * 0.65) : s.radiusKm;
    const maxDeg = effectiveRadius / 95 + 0.5;
    if (Math.abs(lat - s.lat) > maxDeg) continue;
    if (haversineKm(s.lon, s.lat, lon, lat) <= effectiveRadius) return true;
  }

  return false;
}

export function isProvinceVisible(ctx, provOrIdx) {
  if (!ctx) return false;
  const idx = typeof provOrIdx === 'number' ? provOrIdx : provOrIdx?.idx;
  return ctx.visibleProvSet.has(idx);
}

export function isUnitVisible(ctx, unit) {
  if (!ctx || !unit) return false;
  if (ctx.sharedIds.has(unit.ownerId)) return true;

  // Unidade inimiga/neutra em território diretamente nosso ou ocupado por nós
  if (!unit.atSea && unit.provIdx !== null && unit.provIdx !== undefined && ctx.ownedProvSet.has(unit.provIdx)) {
    return true;
  }

  // Se estiver lutando em uma batalha visível onde participamos, também aparece
  if (unit.battleId) {
    const isSub = unit.type === 'submarine';
    if (isPointVisible(ctx, unit.lon, unit.lat, isSub)) return true;
  }

  return isPointVisible(ctx, unit.lon, unit.lat, unit.type === 'submarine');
}

export function isBattleVisible(ctx, battle) {
  if (!ctx || !battle) return false;
  const atkCountries = battle.attacker?.countryIds || [];
  const defCountries = battle.defender?.countryIds || [];
  for (const cid of atkCountries) if (ctx.sharedIds.has(cid)) return true;
  for (const cid of defCountries) if (ctx.sharedIds.has(cid)) return true;
  return isPointVisible(ctx, battle.lon, battle.lat, false);
}

// Filtra unidades visíveis para um país específico (usado no mapa, painéis e IA)
export function getVisibleUnitsForCountry(state, viewerId, ctx = null) {
  const vision = ctx || buildVisionContext(state, viewerId);
  return (state?.units || []).filter((u) => isUnitVisible(vision, u));
}

// Informação militar mascarada fora de aliança/suserania
export function getMaskedMilitaryIntel(state, viewerId, targetId, ctx = null) {
  const target = state?.countries?.[targetId];
  if (!target) return { exact: false, label: '—', spottedUnits: 0, tierLabel: 'Desconhecido' };
  if (hasFullCountryIntel(state, viewerId, targetId)) {
    return {
      exact: true,
      value: Math.round(target.militaryPower || 0),
      label: String(Math.round(target.militaryPower || 0)),
      spottedUnits: (state.units || []).filter((u) => u.ownerId === targetId).length,
      tierLabel: 'Inteligência Total'
    };
  }
  const vision = ctx || buildVisionContext(state, viewerId);
  const spotted = (state.units || []).filter((u) => u.ownerId === targetId && isUnitVisible(vision, u)).length;
  return {
    exact: false,
    value: null,
    label: spotted > 0 ? `? (${spotted} avist.)` : '?',
    spottedUnits: spotted,
    tierLabel: spotted > 0 ? 'Contato Visual' : 'Sem Inteligência'
  };
}
