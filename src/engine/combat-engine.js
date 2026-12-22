// Proportional multi-day combat, morale, interception, retreat & recovery engine.
// Pure Vanilla JS, deterministic-friendly (accepts optional rng for testing), 100% offline.

import { GOVERNMENTS } from '../data/governments.js';
import {
  UNIT_TYPE_MAP,
  formatCasualties,
  getUnitRawStrength,
  getUnitEraSpec,
  getUnitBatchSize,
  ensureUnitComposition,
  computeUnitStats,
  getEffectiveAirRange
} from '../data/units.js';
import {
  haversineKm,
  findUnitPath,
  isProvinceNavigableCoastal,
  getLandAnchorForProvince,
  getPortAnchorForProvince,
  getProvinceAccessStatus,
  getProvinceAtLonLat,
  isAtProvinceCenter,
  canEnterLandProvince,
  canEnterNavalPort,
  canStationAirProvince
} from './unit-routing.js';
import { getFortDefenseMultiplier, recordBattleInWar, ensureProvinceOccupationFields } from './war-engine.js';

// Alcance físico proporcional de ENGAJAMENTO/COMBATE (km).
// Estritamente separado do alcance de visão da névoa de guerra (fog-of-war.js):
// unidades podem avistar de longe, mas marcham até aqui antes da batalha começar.
export const CONTACT_RADIUS_KM = {
  land: 20,
  naval: 36,
  air: 48
};

const TERRAIN_DEFENSE_MULT = {
  plains: 1.0,
  farmland: 1.0,
  steppe: 0.98,
  savanna: 1.02,
  desert: 1.06,
  tundra: 1.06,
  forest: 1.12,
  jungle: 1.14,
  marsh: 1.14,
  hills: 1.15,
  mountain: 1.26,
  mountains: 1.26,
  urban: 1.18,
  coastal: 1.02
};

const BASE_CASUALTY_RATE = {
  land: 0.0085,
  naval: 0.014,
  air: 0.019
};

const BASE_MORALE_DAMAGE = {
  land: 1.7,
  naval: 2.4,
  air: 3.1
};

const DESTROY_THRESHOLD = {
  land: 0.06, // ~60 soldiers
  naval: 0.08,
  air: 0.35
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function makePairKey(a, b) {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

export function areCountriesAtWar(state, a, b) {
  if (!a || !b || a === b) return false;
  return Boolean(state?.diplomacy?.[makePairKey(a, b)]?.war);
}

export function getUnitSizeNorm(unit) {
  const raw = getUnitRawStrength(unit);
  if (unit.domain === 'land') return raw / 6;
  if (unit.domain === 'naval') return raw / 1.5;
  return raw / 12;
}

function calcCompositionMaxHp(comp, fallbackType, scaleRatio = 1) {
  let hp = 0;
  for (const [tId, val] of Object.entries(comp || {})) {
    const def = UNIT_TYPE_MAP[tId];
    const batch = Math.max(0.05, getUnitBatchSize(tId));
    hp += (def?.hpPerBatch || 100) * (Math.max(0, Number(val || 0)) / batch);
  }
  if (hp <= 0) {
    const def = UNIT_TYPE_MAP[fallbackType];
    hp = def?.hpPerBatch || 100;
  }
  return Math.max(10, Math.round(hp * Math.max(1, scaleRatio)));
}

export function scaleUnitCompositionToExact(u, nextExact) {
  if (!u) return;
  const clampedNext = Math.max(0, Number(nextExact) || 0);
  if (!u.composition || typeof u.composition !== 'object') {
    u.strengthExact = clampedNext;
    ensureUnitComposition(u);
    return;
  }
  let prevSum = 0;
  for (const v of Object.values(u.composition)) prevSum += Math.max(0, Number(v || 0));
  if (prevSum > 0.0001) {
    const factor = clampedNext / prevSum;
    for (const k of Object.keys(u.composition)) {
      const nv = Math.max(0, Number(u.composition[k] || 0) * factor);
      if (nv > 0.0001) u.composition[k] = nv;
      else delete u.composition[k];
    }
  } else if (clampedNext > 0.0001) {
    u.composition[u.type] = clampedNext;
  }
  u.strengthExact = clampedNext;
  if (clampedNext > 0.0001) ensureUnitComposition(u);
}

export function ensureUnitCombatFields(u) {
  if (!u) return u;
  const def = UNIT_TYPE_MAP[u.type];
  const fallbackStr = def
    ? getUnitBatchSize(def.id)
    : u.domain === 'naval'
      ? 1
      : u.domain === 'air'
        ? 6
        : 3;

  if (!Number.isFinite(u.strengthExact)) {
    u.strengthExact = Number.isFinite(u.strength) ? Math.max(0, u.strength) : fallbackStr;
  }
  if (u.strengthExact > 0.0001) {
    ensureUnitComposition(u);
    let compSum = 0;
    for (const v of Object.values(u.composition || {})) compSum += Math.max(0, Number(v || 0));
    if (compSum > 0.0001 && Math.abs(compSum - u.strengthExact) > 0.02) {
      u.strengthExact = compSum;
    }
  }
  if (!Number.isFinite(u.maxStrength) || u.maxStrength < u.strengthExact) {
    u.maxStrength = u.domain === 'land'
      ? Math.max(fallbackStr, Number(u.strengthExact.toFixed(2)))
      : Math.max(fallbackStr, Math.ceil(u.strengthExact));
  }
  if (u.domain === 'land') {
    u.strength = u.strengthExact <= (DESTROY_THRESHOLD.land || 0.06)
      ? 0
      : Math.max(0.1, Number(u.strengthExact.toFixed(2)));
  } else {
    u.strength = u.strengthExact <= (DESTROY_THRESHOLD[u.domain] || 0.05)
      ? 0
      : Math.max(1, Math.ceil(u.strengthExact - 0.01));
  }

  // Vida (HP) proporcional à composição e efetivo máximo
  const scaleToMax = u.strengthExact > 0.0001 ? u.maxStrength / u.strengthExact : 1;
  const calcMaxHp = u.strengthExact > 0.0001
    ? calcCompositionMaxHp(u.composition, u.type, scaleToMax)
    : (def?.hpPerBatch || 100);
  if (!Number.isFinite(u.maxHp) || u.maxHp < 10) {
    u.maxHp = calcMaxHp;
  }
  const strRatio = u.maxStrength > 0 ? clamp(u.strengthExact / u.maxStrength, 0, 1) : 1;
  u.hp = Math.max(0, Math.min(u.maxHp, Math.round(u.maxHp * strRatio)));

  if (u.originProvIdx === undefined || u.originProvIdx === null) {
    u.originProvIdx = u.provIdx ?? null;
  }

  if (!Number.isFinite(u.maxMorale) || u.maxMorale <= 0) u.maxMorale = 100;
  if (!Number.isFinite(u.morale)) u.morale = u.maxMorale;
  u.morale = clamp(u.morale, 0, u.maxMorale);

  if (u.battleId === undefined) u.battleId = null;
  if (u.retreating === undefined) u.retreating = false;
  if (!Number.isFinite(u.retreatGraceDays)) u.retreatGraceDays = 0;
  if (u.lastBattleId === undefined) u.lastBattleId = null;
  if (u.resumeOrder === undefined) u.resumeOrder = null;
  if (u.supportTargetId === undefined) u.supportTargetId = null;
  if (u.atSea === undefined) u.atSea = false;
  return u;
}

export function ensureAllUnitsCombatFields(state) {
  if (!state) return;
  if (!Array.isArray(state.battles)) state.battles = [];
  if (!Array.isArray(state.units)) return;
  for (const u of state.units) {
    ensureUnitCombatFields(u);
  }
}

export function getUnitQuality(unit, state, prov, isDefender) {
  const year = state.year || 1900;
  const stats = computeUnitStats(unit, year);
  const country = state.countries?.[unit.ownerId];
  const gov = country ? GOVERNMENTS[country.government] : null;

  const atk = stats.attack || 12;
  const dfn = stats.defense || 12;
  const effBonus = stats.combinedBonus?.efficiencyMult || 1.0;
  const offStat = isDefender ? dfn * 0.55 + atk * 0.45 : atk * 0.72 + dfn * 0.28;
  const defStat = isDefender ? dfn * 0.78 + atk * 0.22 : dfn * 0.58 + atk * 0.42;

  const eraMult = 1.0;
  const govMult = 1 + (gov?.militaryBonus || 0);
  const milSpend = clamp(country?.milSpend ?? 0.55, 0, 1);
  const budgetMult = 0.78 + 0.36 * milSpend;

  let terrainMult = 1.0;
  let fortMult = 1.0;
  if (unit.domain === 'land' && isDefender && prov) {
    if (prov.terrain) terrainMult = TERRAIN_DEFENSE_MULT[prov.terrain] ?? 1.0;
    fortMult = getFortDefenseMultiplier(prov);
  }

  return {
    off: (offStat / 14) * eraMult * govMult * budgetMult * effBonus,
    def: (defStat / 14) * eraMult * govMult * budgetMult * terrainMult * fortMult * (1 + (effBonus - 1) * 0.65)
  };
}

// Offensive multiplier scales directly with morale (50% morale => 50% combat output; 0% => 5% panicked fire)
export function getMoraleOffenseMult(morale, maxMorale = 100) {
  const ratio = clamp((morale || 0) / Math.max(1, maxMorale), 0, 1);
  if (ratio <= 0.005) return 0.05;
  return ratio;
}

// Incoming casualty vulnerability multiplier (ramps moderately as morale fades, then spikes sharply at 0 morale)
export function getMoraleVulnerabilityMult(morale, maxMorale = 100) {
  const ratio = clamp((morale || 0) / Math.max(1, maxMorale), 0, 1);
  if (ratio <= 0.005) return 5.5;
  if (ratio < 0.5) {
    const t = (0.5 - ratio) / 0.5;
    return 1.18 + t * t * 0.9; // up to ~2.08 right before 0; spikes to 5.5 at 0%
  }
  return 1.0 + (1 - ratio) * 0.36; // 1.0 at 100%, 1.18 at 50%
}

export function haltUnitOrder(u) {
  u.moving = false;
  u.route = null;
  u.segIdx = 0;
  u.segProgressKm = 0;
  u.remainingKm = 0;
  u.etaDays = 0;
  u.destProvIdx = null;
  u.destCoord = null;
  u.destName = null;
  u.routeId = (u.routeId || 0) + 1;
}

export function canUnitsEngage(state, a, b) {
  if (!a || !b || a.id === b.id) return false;
  if (a.domain !== b.domain) return false;
  if (Boolean(a.embarked) !== Boolean(b.embarked)) return false;
  if (a.evacuating || b.evacuating) return false;
  if (!areCountriesAtWar(state, a.ownerId, b.ownerId)) return false;
  if (getUnitRawStrength(a) <= (DESTROY_THRESHOLD[a.domain] || 0.05)) return false;
  if (getUnitRawStrength(b) <= (DESTROY_THRESHOLD[b.domain] || 0.05)) return false;

  // Same-battle disengagement grace: a just-routed unit gets retreatGraceDays to pull away
  // from the exact enemy unit/battle that just broke it, UNLESS a fresh third-party unit intercepts it.
  if (a.retreating && a.retreatGraceDays > 0 && a.lastBattleId && b.lastBattleId === a.lastBattleId) {
    return false;
  }
  if (b.retreating && b.retreatGraceDays > 0 && b.lastBattleId && a.lastBattleId === b.lastBattleId) {
    return false;
  }

  return true;
}

export function areUnitsInContact(a, b) {
  if (a.domain !== b.domain) return false;
  const dist = haversineKm(a.lon, a.lat, b.lon, b.lat);
  const radius = CONTACT_RADIUS_KM[a.domain] || 14;
  return dist <= radius;
}

function getLocationLabel(state, lon, lat, provIdx, domain) {
  if (provIdx !== null && provIdx !== undefined && state.provinces[provIdx]) {
    const p = state.provinces[provIdx];
    const name = p.name || p.id;
    return domain === 'naval' ? `Costa de ${name}` : name;
  }
  if (domain === 'naval') {
    const ns = lat >= 0 ? 'N' : 'S';
    const ew = lon >= 0 ? 'L' : 'O';
    return `Alto-mar (${Math.abs(lat).toFixed(0)}°${ns}, ${Math.abs(lon).toFixed(0)}°${ew})`;
  }
  return 'Fronteira';
}

function buildSideSnapshot(state, side, domain, isDefender, prov, unitById = null) {
  const uniqueIds = [...new Set(side.unitIds || [])];
  side.unitIds = uniqueIds;
  const unitLookup = unitById || new Map((state.units || []).map((u) => [u?.id, u]));
  const units = uniqueIds
    .map((id) => unitLookup.get(id))
    .filter((u) => u && getUnitRawStrength(u) > (DESTROY_THRESHOLD[domain] || 0.05));
  let totalStr = 0;
  let totalMax = 0;
  let moraleWeighted = 0;
  let effWeighted = 0;
  let totalOff = 0;
  let totalDef = 0;
  const countrySet = new Set(side.countryIds);

  for (const u of units) {
    ensureUnitCombatFields(u);
    countrySet.add(u.ownerId);
    const raw = getUnitRawStrength(u);
    const norm = getUnitSizeNorm(u);
    const q = getUnitQuality(u, state, prov, isDefender);
    const mRatio = clamp(u.morale / Math.max(1, u.maxMorale), 0, 1);
    const offMult = getMoraleOffenseMult(u.morale, u.maxMorale);

    totalStr += raw;
    totalMax += Math.max(raw, u.maxStrength || raw);
    moraleWeighted += u.morale * Math.max(0.05, raw);
    effWeighted += offMult * 100 * Math.max(0.05, raw);
    totalOff += norm * q.off * offMult;
    totalDef += norm * q.def * (0.42 + 0.58 * mRatio);
  }

  side.unitIds = units.map((u) => u.id);
  side.countryIds = [...countrySet];
  side.strengthExact = totalStr;
  side.maxStrength = Math.max(side.maxStrength || 0, totalMax);
  side.avgMorale = totalStr > 0 ? moraleWeighted / totalStr : 0;
  side.avgEffectiveness = totalStr > 0 ? effWeighted / totalStr : 0;
  side.unitCount = units.length;

  return { units, totalStr, totalOff, totalDef };
}

function lockUnitIntoBattle(u, battle, preserveOrder = true) {
  if (preserveOrder && u.moving && !u.retreating) {
    const remainingRoute =
      Array.isArray(u.route) && u.route.length > 0
        ? u.route.slice(u.segIdx || 0).map((seg, idx) => {
            if (idx !== 0) return { ...seg };
            const totalSeg = Math.max(0.01, seg.distKm || 1);
            const prog = Math.max(0, Math.min(totalSeg, u.segProgressKm || 0));
            const remDist = Math.max(0.5, totalSeg - prog);
            const frac = prog / totalSeg;
            const spd = Math.max(12, seg.speedKmDay || 45);
            const nextFromEdge =
              seg.isFixedEdge && Number.isFinite(seg.fromEdgeDist) && Number.isFinite(seg.toEdgeDist)
                ? seg.fromEdgeDist + (seg.toEdgeDist - seg.fromEdgeDist) * frac
                : seg.fromEdgeDist;
            return {
              ...seg,
              fromLon: u.lon,
              fromLat: u.lat,
              fromEdgeDist: nextFromEdge,
              distKm: Math.round(remDist * 10) / 10,
              days: remDist / spd
            };
          })
        : null;
    u.resumeOrder = {
      destProvIdx: u.destProvIdx ?? null,
      destCoord: u.destCoord ? [...u.destCoord] : null,
      destName: u.destName || null,
      route: remainingRoute,
      onEdge: u.onEdge ? { ...u.onEdge } : null
    };
  }
  const wasRouted = u.retreating || (u.morale || 0) <= 0.5;
  haltUnitOrder(u);
  u.battleId = battle.id;
  u.retreating = false;
  if (!battle.entryStrengthByUnit) battle.entryStrengthByUnit = {};
  if (battle.entryStrengthByUnit[u.id] === undefined) {
    battle.entryStrengthByUnit[u.id] = getUnitRawStrength(u);
  }
  if (wasRouted) {
    if (!battle.overrunLeft) battle.overrunLeft = {};
    battle.overrunLeft[u.id] = 2; // pinned for up to 2 fierce overrun ticks (severe loss / possible stackwipe)
    battle.isOverrun = true;
  }
}

export function createBattle(state, unitA, unitB, emitEvent) {
  if (!Array.isArray(state.battles)) state.battles = [];
  let lon = (unitA.lon + unitB.lon) * 0.5;
  if (Math.abs(unitA.lon - unitB.lon) > 180) {
    lon += 180;
    if (lon > 180) lon -= 360;
  }
  let lat = (unitA.lat + unitB.lat) * 0.5;
  const preliminaryProvIdx = (unitA.domain === 'land' ? getProvinceAtLonLat(lon, lat) : null) ?? unitB.provIdx ?? unitA.provIdx ?? null;
  const preliminaryProv = preliminaryProvIdx !== null ? state.provinces[preliminaryProvIdx] : null;
  const id = `bat_${state.year}_${state.month}_${state.day}_${Math.random().toString(36).slice(2, 7)}`;

  // Defender is the stationary unit (or owner of the province), otherwise unitB
  let attacker = unitA;
  let defender = unitB;
  if (!unitA.moving && unitB.moving) {
    attacker = unitB;
    defender = unitA;
  } else if (preliminaryProv && unitA.ownerId === preliminaryProv.ownerId && unitB.ownerId !== preliminaryProv.ownerId) {
    attacker = unitB;
    defender = unitA;
  }

  // Anchor battle on the stationary defender so defending units don't visually shift off province centers
  if (!defender.moving && attacker.moving) {
    lon = defender.lon;
    lat = defender.lat;
  }
  const geoProvIdx = unitA.domain === 'land' ? getProvinceAtLonLat(lon, lat) : null;
  const provIdx = geoProvIdx ?? defender.provIdx ?? attacker.provIdx ?? preliminaryProvIdx;

  const battle = {
    id,
    domain: attacker.domain,
    lon,
    lat,
    provIdx,
    locationName: getLocationLabel(state, lon, lat, provIdx, attacker.domain),
    days: 0,
    startedDate: `${String(state.day || 1).padStart(2, '0')}/${String(state.month || 1).padStart(2, '0')}/${state.year}`,
    isOverrun: false,
    overrunLeft: {},
    attacker: {
      leadCountryId: attacker.ownerId,
      countryIds: [attacker.ownerId],
      unitIds: [attacker.id],
      startStrength: getUnitRawStrength(attacker),
      maxStrength: attacker.maxStrength || getUnitRawStrength(attacker),
      strengthExact: getUnitRawStrength(attacker),
      casualties: 0,
      lastDayCasualties: 0,
      casualtiesByCountry: { [attacker.ownerId]: 0 },
      lastDayCasualtiesByCountry: {},
      avgMorale: attacker.morale,
      avgEffectiveness: getMoraleOffenseMult(attacker.morale, attacker.maxMorale) * 100,
      unitCount: 1
    },
    defender: {
      leadCountryId: defender.ownerId,
      countryIds: [defender.ownerId],
      unitIds: [defender.id],
      startStrength: getUnitRawStrength(defender),
      maxStrength: defender.maxStrength || getUnitRawStrength(defender),
      strengthExact: getUnitRawStrength(defender),
      casualties: 0,
      lastDayCasualties: 0,
      casualtiesByCountry: { [defender.ownerId]: 0 },
      lastDayCasualtiesByCountry: {},
      avgMorale: defender.morale,
      avgEffectiveness: getMoraleOffenseMult(defender.morale, defender.maxMorale) * 100,
      unitCount: 1
    }
  };

  lockUnitIntoBattle(attacker, battle, true);
  lockUnitIntoBattle(defender, battle, true);
  state.battles.push(battle);

  const atkName = state.countries?.[attacker.ownerId]?.baseName || attacker.ownerId;
  const defName = state.countries?.[defender.ownerId]?.baseName || defender.ownerId;
  const domTitle = attacker.domain === 'naval' ? 'Batalha Naval' : attacker.domain === 'air' ? 'Combate Aéreo' : 'Batalha';
  if (emitEvent) {
    emitEvent(
      'war',
      `${domTitle} em ${battle.locationName}`,
      `${attacker.name} (${atkName}) chocou-se com ${defender.name} (${defName})${battle.isOverrun ? ' — perseguição contra tropa sem moral!' : '.'}`
    );
  }
  return battle;
}

function tryJoinExistingBattle(state, unit) {
  if (!Array.isArray(state.battles) || state.battles.length === 0) return false;
  const radius = CONTACT_RADIUS_KM[unit.domain] || 20;
  for (const b of state.battles) {
    if (b.domain !== unit.domain) continue;
    const dist = haversineKm(unit.lon, unit.lat, b.lon, b.lat);
    if (dist > radius) continue;

    // Respect same-battle grace for just-routed unit, and never pull evacuating/embarked land units into shore battles
    if (unit.retreating && unit.retreatGraceDays > 0 && unit.lastBattleId === b.id) continue;
    if (unit.evacuating || unit.embarked) continue;

    const atkHostile = b.attacker.countryIds.some((cid) => areCountriesAtWar(state, unit.ownerId, cid));
    const defHostile = b.defender.countryIds.some((cid) => areCountriesAtWar(state, unit.ownerId, cid));

    if (atkHostile && !defHostile) {
      if (!b.defender.unitIds.includes(unit.id)) {
        b.defender.unitIds.push(unit.id);
        b.defender.startStrength += getUnitRawStrength(unit);
        if (!b.defender.countryIds.includes(unit.ownerId)) b.defender.countryIds.push(unit.ownerId);
        lockUnitIntoBattle(unit, b, true);
        buildSideSnapshot(state, b.defender, b.domain, true, state.provinces[b.provIdx]);
      }
      return true;
    }
    if (defHostile && !atkHostile) {
      if (!b.attacker.unitIds.includes(unit.id)) {
        b.attacker.unitIds.push(unit.id);
        b.attacker.startStrength += getUnitRawStrength(unit);
        if (!b.attacker.countryIds.includes(unit.ownerId)) b.attacker.countryIds.push(unit.ownerId);
        lockUnitIntoBattle(unit, b, true);
        buildSideSnapshot(state, b.attacker, b.domain, false, state.provinces[b.provIdx]);
      }
      return true;
    }
  }
  return false;
}

// Scans all free (non-engaged) units and immediately creates or reinforces battles on contact.
export function detectAndStartClashes(state, emitEvent, options = {}) {
  if (!Array.isArray(state?.units) || state.units.length < 2) return 0;
  const skipEnsure = Boolean(options.skipEnsure);
  let started = 0;

  // Collect active war countries once per scan (fast-exit if peaceful)
  const warCountries = new Set();
  const diplo = state.diplomacy || {};
  for (const key in diplo) {
    const r = diplo[key];
    if (r && r.war) {
      if (r.a) warCountries.add(r.a);
      if (r.b) warCountries.add(r.b);
    }
  }
  if (warCountries.size === 0) return 0;

  const byDomain = { land: [], naval: [], air: [] };

  for (let i = 0; i < state.units.length; i++) {
    const u = state.units[i];
    if (!u || u.battleId || !warCountries.has(u.ownerId)) continue;
    if (!skipEnsure) ensureUnitCombatFields(u);
    if (getUnitRawStrength(u) <= (DESTROY_THRESHOLD[u.domain] || 0.05)) continue;
    if (Array.isArray(state.battles) && state.battles.length > 0 && tryJoinExistingBattle(state, u)) continue;
    if (u.evacuating) continue;
    const bucket = byDomain[u.domain];
    if (bucket) bucket.push(u);
  }

  // Check pairs within the same domain only, sorted by latitude for sweep-and-prune culling
  for (const domain of ['land', 'naval', 'air']) {
    const free = byDomain[domain];
    const len = free.length;
    if (len < 2) continue;
    free.sort((x, y) => (x.lat || 0) - (y.lat || 0));
    const radius = CONTACT_RADIUS_KM[domain] || 14;
    const maxLatDiff = radius / 111 + 0.08;
    for (let i = 0; i < len; i++) {
      const a = free[i];
      if (a.battleId) continue;
      if (Array.isArray(state.battles) && state.battles.length > 0 && tryJoinExistingBattle(state, a)) continue;
      const aLat = a.lat || 0;
      for (let j = i + 1; j < len; j++) {
        const b = free[j];
        if ((b.lat || 0) - aLat > maxLatDiff) break;
        if (b.battleId) continue;
        if (a.ownerId === b.ownerId) continue;
        if (!canUnitsEngage(state, a, b)) continue;
        if (haversineKm(a.lon, a.lat, b.lon, b.lat) <= radius) {
          createBattle(state, a, b, emitEvent);
          started++;
          break;
        }
      }
    }
  }
  return started;
}

function hasHostileUnitInProvince(state, ownerId, provIdx, domain) {
  return (state.units || []).some(
    (o) =>
      o &&
      o.domain === domain &&
      o.provIdx === provIdx &&
      !o.retreating &&
      !o.evacuating &&
      !o.embarked &&
      areCountriesAtWar(state, ownerId, o.ownerId) &&
      getUnitRawStrength(o) > (DESTROY_THRESHOLD[domain] || 0.05)
  );
}

export function orderUnitRetreat(state, unit, battleId = null, emitEvent = null, opts = {}) {
  ensureUnitCombatFields(unit);
  // Capture the province the unit was trying to push into BEFORE clearing its orders
  const attemptedDestIdx =
    unit.destProvIdx !== null && unit.destProvIdx !== undefined
      ? unit.destProvIdx
      : unit.resumeOrder?.destProvIdx !== null && unit.resumeOrder?.destProvIdx !== undefined
        ? unit.resumeOrder.destProvIdx
        : null;
  const battleProvIdx =
    opts.battleProvIdx !== null && opts.battleProvIdx !== undefined ? opts.battleProvIdx : null;

  haltUnitOrder(unit);
  unit.battleId = null;
  unit.resumeOrder = null;
  unit.retreating = true;
  unit.retreatGraceDays = 2;
  if (battleId) unit.lastBattleId = battleId;

  const owned = (state.provinces || []).filter(
    (p) => p.ownerId === unit.ownerId && (unit.domain !== 'naval' || isProvinceNavigableCoastal(p.idx))
  );
  const curProv = state.provinces?.[unit.provIdx];
  const inOwnTerritory = Boolean(curProv && curProv.ownerId === unit.ownerId);

  // Never retreat forward into a province the unit was trying to attack (unless it's the only own province left)
  const blockedForward = new Set();
  if (attemptedDestIdx !== null && owned.length > 1) {
    const destP = state.provinces?.[attemptedDestIdx];
    if (!inOwnTerritory || (destP && destP.ownerId !== unit.ownerId)) {
      blockedForward.add(attemptedDestIdx);
    }
  }
  if (battleProvIdx !== null && owned.length > 1) {
    const bP = state.provinces?.[battleProvIdx];
    if (bP && bP.ownerId !== unit.ownerId) {
      blockedForward.add(battleProvIdx);
    }
  }

  // Build candidate retreat destinations sorted by preference:
  // 1) returnProvIdx (backward to own origin province, never forward to attempted target)
  // 2) nearest owned provinces (preferring enemy-free, non-blocked, different from current prov)
  const candidates = [];
  const seen = new Set();
  const pushCand = (p) => {
    if (!p || seen.has(p.idx) || blockedForward.has(p.idx)) return;
    seen.add(p.idx);
    candidates.push(p);
  };

  if (unit.returnProvIdx !== undefined && unit.returnProvIdx !== null) {
    const rp = state.provinces[unit.returnProvIdx];
    if (
      rp &&
      rp.ownerId === unit.ownerId &&
      rp.idx !== battleProvIdx &&
      !blockedForward.has(rp.idx) &&
      (unit.domain !== 'naval' || isProvinceNavigableCoastal(rp.idx))
    ) {
      pushCand(rp);
    }
  }

  const sortedOwned = owned
    .map((p) => {
      const anch = unit.domain === 'naval' ? getPortAnchorForProvince(p.idx) : getLandAnchorForProvince(p.idx);
      const dist = haversineKm(unit.lon, unit.lat, anch[0], anch[1]);
      const hostile = hasHostileUnitInProvince(state, unit.ownerId, p.idx, unit.domain) ? 1 : 0;
      const same = p.idx === unit.provIdx && !unit.onEdge && isAtProvinceCenter(unit, p.idx, 18) ? 1 : 0;
      const isBlocked = blockedForward.has(p.idx) ? 1 : 0;
      return { p, score: isBlocked * 200000 + hostile * 50000 + same * 25000 + dist };
    })
    .sort((x, y) => x.score - y.score);

  for (const item of sortedOwned.slice(0, 12)) pushCand(item.p);

  for (const cand of candidates) {
    const plan = findUnitPath(unit, cand.idx, state, null);
    if (plan.ok && plan.segments.length > 0) {
      // Skip paths that pass forward through the blocked attack target when another owned retreat exists
      const crossesForward =
        blockedForward.size > 0 &&
        candidates.length > 1 &&
        plan.segments.some(
          (seg) =>
            seg.toProvIdx !== null &&
            seg.toProvIdx !== undefined &&
            seg.toProvIdx !== cand.idx &&
            blockedForward.has(seg.toProvIdx)
        );
      if (crossesForward) continue;

      const firstSeg = plan.segments[0];
      let adjTotalKm = plan.totalKm;
      if (firstSeg && Number.isFinite(unit.lon) && Number.isFinite(unit.lat)) {
        const gapKm = haversineKm(unit.lon, unit.lat, firstSeg.fromLon, firstSeg.fromLat);
        if (gapKm > 0.05) {
          const prevDist = firstSeg.distKm || 0;
          firstSeg.fromLon = unit.lon;
          firstSeg.fromLat = unit.lat;
          firstSeg.distKm = Math.max(0.5, Math.round(haversineKm(unit.lon, unit.lat, firstSeg.toLon, firstSeg.toLat) * 10) / 10);
          adjTotalKm = Math.max(1, Math.round((plan.totalKm || 0) - prevDist + firstSeg.distKm));
        }
      }
      // Retreating units march slightly faster (1.15x) to disengage toward safety
      let totalDays = 0;
      for (const seg of plan.segments) {
        seg.speedKmDay = Math.max(18, Math.round((seg.speedKmDay || 45) * 1.15));
        seg.days = seg.distKm / seg.speedKmDay;
        totalDays += seg.days;
      }
      unit.moving = true;
      unit.destProvIdx = cand.idx;
      unit.destCoord = null;
      unit.destName = cand.name || cand.id;
      unit.route = plan.segments;
      unit.segIdx = 0;
      unit.segProgressKm = 0;
      unit.totalKm = adjTotalKm;
      unit.remainingKm = adjTotalKm;
      unit.etaDays = Math.max(1, Math.ceil(totalDays));
      unit.routeId = (unit.routeId || 0) + 1;
      if (emitEvent) {
        emitEvent('war', `Retirada: ${unit.name}`, `Moral esgotada! Recuando para ${unit.destName} para recompor contingente.`);
      }
      return { retreated: true, destName: unit.destName };
    }
  }

  // Fallback: if already in an owned province (e.g. 1-province nation or surrounded home), anchor safely there
  if (curProv && curProv.ownerId === unit.ownerId) {
    unit.retreating = false;
    return { retreated: false, destName: curProv.name || curProv.id };
  }

  // Last-resort offshore/encircled hold: NEVER teleport armies across the map!
  if (unit.domain === 'naval') {
    unit.atSea = true;
    unit.retreating = false;
    unit.originName = 'Alto-mar';
    return { retreated: false, destName: 'Alto-mar' };
  }
  if (unit.domain === 'land') {
    unit.strengthExact = Math.max(0, unit.strengthExact * 0.55);
    ensureUnitCombatFields(unit);
    unit.retreating = false;
    if (emitEvent) {
      emitEvent('war', `Cercado sem saída: ${unit.name}`, `Sem rota de retirada livre; a unidade permanece isolada com pesadas baixas.`);
    }
    return { retreated: false, destName: curProv?.name || unit.originName || null };
  }

  return { retreated: false, destName: null };
}

function tryResumeOrder(state, unit) {
  if (!unit.resumeOrder || unit.retreating || unit.battleId) {
    unit.resumeOrder = null;
    return false;
  }
  const order = unit.resumeOrder;
  unit.resumeOrder = null;

  // Do not keep pushing forward if badly battered by morale loss or severe casualties
  const strRatio = (unit.maxStrength || 1) > 0 ? getUnitRawStrength(unit) / Math.max(0.1, unit.maxStrength || 1) : 1;
  if ((unit.morale || 0) < 22 || strRatio < 0.34) return false;
  if (getUnitRawStrength(unit) <= (DESTROY_THRESHOLD[unit.domain] || 0.05)) return false;

  const hasDestProv = order.destProvIdx !== null && order.destProvIdx !== undefined;
  const destProv = hasDestProv ? state.provinces?.[order.destProvIdx] : null;
  if (hasDestProv && !destProv) return false;

  // Verify destination is still diplomatically accessible (e.g., peace treaty wasn't signed)
  if (destProv) {
    const canEnter =
      unit.domain === 'land'
        ? canEnterLandProvince(unit.ownerId, destProv.ownerId, state)
        : unit.domain === 'naval'
          ? canEnterNavalPort(unit.ownerId, destProv.ownerId, state)
          : canStationAirProvince(unit.ownerId, destProv.ownerId, state);
    if (!canEnter) return false;
  }

  // If already right at the destination center, snap cleanly and finish (no 0-km march)
  if (destProv && isAtProvinceCenter(unit, destProv.idx, 6)) {
    const anch = unit.domain === 'naval' ? getPortAnchorForProvince(destProv.idx) : getLandAnchorForProvince(destProv.idx);
    unit.provIdx = destProv.idx;
    unit.lon = anch[0];
    unit.lat = anch[1];
    unit.onEdge = null;
    unit.originName = destProv.name || destProv.id;
    return false;
  }
  if (!destProv && Array.isArray(order.destCoord) && haversineKm(unit.lon, unit.lat, order.destCoord[0], order.destCoord[1]) <= 6) {
    return false;
  }

  // 1. Prefer restoring the exact saved remaining fixed-route segments from the clash spot
  if (Array.isArray(order.route) && order.route.length > 0) {
    const savedValid = order.route.every((seg) => {
      if (!seg) return false;
      if (unit.domain === 'land') {
        if (!seg.isFixedEdge) return false;
        if (seg.toProvIdx !== null && seg.toProvIdx !== undefined) {
          const tp = state.provinces?.[seg.toProvIdx];
          if (tp && !canEnterLandProvince(unit.ownerId, tp.ownerId, state)) return false;
        }
      }
      return true;
    });

    if (savedValid) {
      let totalKm = 0;
      let totalDays = 0;
      const cloned = order.route.map((seg) => {
        const d = Math.max(0.5, seg.distKm || 0.5);
        const spd = Math.max(12, seg.speedKmDay || 45);
        totalKm += d;
        totalDays += d / spd;
        return { ...seg, distKm: d, days: d / spd };
      });
      if (totalKm > 0.5) {
        if (order.onEdge && !unit.onEdge) unit.onEdge = { ...order.onEdge };
        unit.moving = true;
        unit.destProvIdx = hasDestProv ? order.destProvIdx : null;
        unit.destCoord = order.destCoord ? [...order.destCoord] : null;
        unit.route = cloned;
        unit.segIdx = 0;
        unit.segProgressKm = 0;
        unit.totalKm = Math.round(totalKm);
        unit.remainingKm = Math.round(totalKm);
        unit.etaDays = Math.max(1, Math.ceil(totalDays));
        unit.destName = destProv?.name || destProv?.id || order.destName || 'Destino';
        unit.routeId = (unit.routeId || 0) + 1;
        return true;
      }
    }
  }

  // 2. Fallback: re-plan cleanly onto the fixed route network toward the destination center
  const plan = findUnitPath(unit, hasDestProv ? order.destProvIdx : null, state, order.destCoord || null);
  if (!plan.ok || plan.segments.length === 0) return false;

  const firstSeg = plan.segments[0];
  const lastSeg = plan.segments[plan.segments.length - 1];
  let adjTotalKm = plan.totalKm;
  let adjTotalDays = plan.totalDays;
  if (firstSeg && Number.isFinite(unit.lon) && Number.isFinite(unit.lat)) {
    const gapKm = haversineKm(unit.lon, unit.lat, firstSeg.fromLon, firstSeg.fromLat);
    if (gapKm > 0.05) {
      const prevDist = firstSeg.distKm || 0;
      firstSeg.fromLon = unit.lon;
      firstSeg.fromLat = unit.lat;
      firstSeg.distKm = Math.max(0.5, Math.round(haversineKm(unit.lon, unit.lat, firstSeg.toLon, firstSeg.toLat) * 10) / 10);
      firstSeg.days = firstSeg.distKm / Math.max(12, firstSeg.speedKmDay || 45);
      adjTotalKm = Math.max(1, Math.round((plan.totalKm || 0) - prevDist + firstSeg.distKm));
      adjTotalDays = Math.max(1, Math.ceil(plan.segments.reduce((s, seg) => s + (seg.days || 0), 0)));
    }
  }
  unit.moving = true;
  unit.destProvIdx = plan.destProvIdx;
  unit.destCoord = plan.destProvIdx === null ? [lastSeg.toLon, lastSeg.toLat] : null;
  unit.route = plan.segments;
  unit.segIdx = 0;
  unit.segProgressKm = 0;
  unit.totalKm = adjTotalKm;
  unit.remainingKm = adjTotalKm;
  unit.etaDays = adjTotalDays;
  unit.destName = plan.destLabel || order.destName || 'Destino';
  unit.routeId = (unit.routeId || 0) + 1;
  return true;
}

function removeDeadUnits(state, deadIds, emitEvent) {
  if (deadIds.size === 0) return;
  const kept = [];
  for (const u of state.units) {
    if (u && deadIds.has(u.id)) {
      const owner = state.countries?.[u.ownerId];
      const spec = getUnitEraSpec(u.type, state.year || 1900);
      if (owner && spec.def) {
        owner.militaryPower = Math.max(0, (owner.militaryPower || 0) - Math.round((spec.attack || 10) * 0.45));
      }
      if (emitEvent) {
        emitEvent(
          'war',
          `Unidade Aniquilada: ${u.name}`,
          `${u.name} (${owner?.baseName || u.ownerId}) sofreu perdas totais e foi destruída em combate!`
        );
      }
      continue;
    }
    kept.push(u);
  }
  for (const u of kept) {
    if (u.supportTargetId && deadIds.has(u.supportTargetId)) u.supportTargetId = null;
  }
  state.units = kept;
}

export function stepBattlesDaily(state, emitEvent, rng = Math.random) {
  if (!Array.isArray(state?.battles) || state.battles.length === 0) return [];

  const finishedSummaries = [];
  const deadIds = new Set();
  const stillActive = [];
  const unitById = new Map((state.units || []).map((u) => [u?.id, u]));

  for (const b of state.battles) {
    const battleDeadIds = new Set();
    const prov = b.provIdx !== null && b.provIdx !== undefined ? state.provinces[b.provIdx] : null;
    const snapA = buildSideSnapshot(state, b.attacker, b.domain, false, prov, unitById);
    const snapB = buildSideSnapshot(state, b.defender, b.domain, true, prov, unitById);

    // End battle immediately if peace was signed between all pairs or one side vanished
    const stillHostile =
      snapA.units.length > 0 &&
      snapB.units.length > 0 &&
      snapA.units.some((ua) => snapB.units.some((ub) => areCountriesAtWar(state, ua.ownerId, ub.ownerId)));

    if (!stillHostile) {
      for (const u of [...snapA.units, ...snapB.units]) {
        u.battleId = null;
        u.resumeOrder = null;
      }
      continue;
    }

    b.days += 1;
    const baseCas = BASE_CASUALTY_RATE[b.domain] || 0.045;
    const baseMor = BASE_MORALE_DAMAGE[b.domain] || 11.5;

    // Slight symmetric tactical roll per day
    const rollA = 0.88 + rng() * 0.24;
    const rollB = 0.88 + rng() * 0.24;

    // === Close Air Support (CAS) & Fighter Interception ===
    let casOffForA = 0;
    let casOffForB = 0;
    if (b.domain === 'land' || b.domain === 'naval') {
      const year = state.year || 1900;
      const aaMult = year >= 1985 ? 0.72 : year >= 1945 ? 0.8 : year >= 1925 ? 0.88 : 0.96;
      const atkCountries = new Set(b.attacker.countryIds || []);
      const defCountries = new Set(b.defender.countryIds || []);
      const atkAir = [];
      const defAir = [];

      for (const u of state.units || []) {
        if (!u || u.domain !== 'air' || u.battleId || u.retreating || u.evacuating) continue;
        if (getUnitRawStrength(u) <= (DESTROY_THRESHOLD.air || 0.35)) continue;
        const assignedTarget = u.supportTargetId
          ? (state.units || []).find((target) => target && target.id === u.supportTargetId)
          : null;
        const assignedToBattle = assignedTarget && (b.attacker.unitIds.includes(assignedTarget.id) || b.defender.unitIds.includes(assignedTarget.id));
        // An explicitly allocated aircraft only supports its selected land/naval unit;
        // this prevents one wing from silently joining every nearby battle.
        if (u.supportTargetId && !assignedToBattle) continue;
        const maxRange = Math.max(250, (getEffectiveAirRange(u, year) || 1200) * 0.65);
        const dist = haversineKm(u.lon, u.lat, b.lon, b.lat);
        if (dist > maxRange) continue;
        const helpsAtk = assignedToBattle
          ? b.attacker.unitIds.includes(assignedTarget.id)
          : atkCountries.has(u.ownerId) ||
            b.defender.countryIds.some((cid) => areCountriesAtWar(state, u.ownerId, cid)) &&
              !b.attacker.countryIds.some((cid) => areCountriesAtWar(state, u.ownerId, cid));
        const helpsDef = assignedToBattle
          ? b.defender.unitIds.includes(assignedTarget.id)
          : defCountries.has(u.ownerId) ||
            b.attacker.countryIds.some((cid) => areCountriesAtWar(state, u.ownerId, cid)) &&
              !b.defender.countryIds.some((cid) => areCountriesAtWar(state, u.ownerId, cid));
        if (helpsAtk && !helpsDef) atkAir.push(u);
        else if (helpsDef && !helpsAtk) defAir.push(u);
      }

      const calcAirPower = (list, enemyList) => {
        let strike = 0;
        let intercept = 0;
        for (const u of list) {
          const stats = computeUnitStats(u, year);
          const norm = getUnitSizeNorm(u);
          const mMult = Math.max(0.25, getMoraleOffenseMult(u.morale, u.maxMorale));
          const isBomber = u.type === 'bomber' || u.type === 'zeppelin';
          const roleMult = isBomber ? 1.45 : 0.95;
          const assignedFocus = u.supportTargetId ? 1.18 : 1;
          strike += norm * ((stats.attack || 18) / 15) * roleMult * mMult * assignedFocus;
          if (!isBomber) intercept += norm * ((stats.defense || 14) / 14) * mMult;
        }
        let enemyIntercept = 0;
        for (const eu of enemyList) {
          if (eu.type === 'bomber' || eu.type === 'zeppelin') continue;
          const es = computeUnitStats(eu, year);
          enemyIntercept += getUnitSizeNorm(eu) * ((es.defense || 14) / 14) * Math.max(0.25, getMoraleOffenseMult(eu.morale, eu.maxMorale));
        }
        const screenFactor = strike > 0 ? clamp(1 - (enemyIntercept / (strike + enemyIntercept + 0.5)) * 0.58, 0.35, 1.0) : 1.0;
        return {
          rawStrike: strike,
          effectiveStrike: strike * screenFactor * aaMult,
          screenedPct: Math.round((1 - screenFactor) * 100),
          intercept,
          unitNames: list.slice(0, 4).map((u) => u.name),
          unitIds: list.map((u) => u.id),
          sorties: list.length
        };
      };

      const airA = calcAirPower(atkAir, defAir);
      const airB = calcAirPower(defAir, atkAir);
      // Meaningful CAS punch without trivializing ground battles (caps at ~55% of opposing ground firepower)
      casOffForA = Math.min(airA.effectiveStrike * 0.95, Math.max(0.5, snapA.totalOff * 0.85));
      casOffForB = Math.min(airB.effectiveStrike * 0.95, Math.max(0.5, snapB.totalOff * 0.85));

      // Light air attrition from AA & enemy interception
      const attriteAir = (list, enemyIntercept) => {
        for (const au of list) {
          const prev = getUnitRawStrength(au);
          const lossFrac = (0.008 + Math.min(0.025, enemyIntercept * 0.004)) * (0.8 + rng() * 0.4);
          const next = Math.max(0, prev - au.maxStrength * lossFrac);
          if (next > DESTROY_THRESHOLD.air) {
            scaleUnitCompositionToExact(au, next);
            au.morale = clamp(au.morale - 0.9, 12, au.maxMorale);
            ensureUnitCombatFields(au);
          }
        }
      };
      if (atkAir.length > 0) attriteAir(atkAir, airB.intercept);
      if (defAir.length > 0) attriteAir(defAir, airA.intercept);

      b.airSupport = {
        active: true,
        domain: b.domain,
        attacker: {
          role: 'CAS / superioridade aérea',
          sorties: airA.sorties,
          power: Number(casOffForA.toFixed(2)),
          screenedPct: airA.screenedPct,
          units: airA.unitNames,
          unitIds: airA.unitIds
        },
        defender: {
          role: 'CAS / interceptação',
          sorties: airB.sorties,
          power: Number(casOffForB.toFixed(2)),
          screenedPct: airB.screenedPct,
          units: airB.unitNames,
          unitIds: airB.unitIds
        }
      };
    } else {
      b.airSupport = null;
    }

    const totalOffA = snapA.totalOff + casOffForA;
    const totalOffB = snapB.totalOff + casOffForB;

    const dealDamageToSide = (targetUnits, targetSide, enemyOff, enemyCasOff, targetDef, enemyRoll) => {
      const totalSize = targetUnits.reduce((s, u) => s + Math.max(0.05, getUnitSizeNorm(u)), 0);
      // Soft frontage scaling keeps huge battles dramatic and weeks-long
      const frontageFactor = targetUnits.length > 2 ? Math.max(0.55, 2.2 / Math.sqrt(targetUnits.length + 1.2)) : 1.0;
      const ratio = clamp(enemyOff / Math.max(0.3, targetDef), 0.14, 3.8);
      const moraleRatio = clamp(enemyOff / Math.max(0.45, totalSize * 1.15), 0.14, 2.8);
      const casMoraleBonus = enemyCasOff > 0.05 ? clamp(enemyCasOff * 0.55, 0, 1.45) : 0;
      const thresh = DESTROY_THRESHOLD[b.domain] || 0.05;
      const routedNow = [];
      let totalLost = 0;
      if (!targetSide.casualtiesByCountry || typeof targetSide.casualtiesByCountry !== 'object') {
        targetSide.casualtiesByCountry = {};
      }
      const dayByCountry = {};

      for (const u of targetUnits) {
        const share = Math.max(0.05, getUnitSizeNorm(u)) / Math.max(0.05, totalSize);
        const startMorale = u.morale;
        const vuln = getMoraleVulnerabilityMult(startMorale, u.maxMorale);
        const overrunTicks = b.overrunLeft?.[u.id] || 0;
        const isOverrunUnit = overrunTicks > 0 || startMorale <= 0.5;

        // Share factor keeps 1v1 and multi-unit battles balanced instead of exploding instantly
        const scale = Math.max(0.32, (share * targetUnits.length * 0.62 + 0.38) * frontageFactor);
        let cas = u.maxStrength * baseCas * ratio * vuln * enemyRoll * scale;

        if (isOverrunUnit) {
          const curRaw = getUnitRawStrength(u);
          const minOverrunFrac = clamp(0.24 * ratio * enemyRoll, 0.16, 0.72);
          cas = Math.max(cas * 1.8, curRaw * minOverrunFrac);
        }

        const prevRaw = getUnitRawStrength(u);
        const actualLost = Math.min(prevRaw, Math.max(0, cas));
        const nextExact = Math.max(0, prevRaw - actualLost);
        scaleUnitCompositionToExact(u, nextExact);
        totalLost += actualLost;
        if (actualLost > 0 && u.ownerId) {
          targetSide.casualtiesByCountry[u.ownerId] = (targetSide.casualtiesByCountry[u.ownerId] || 0) + actualLost;
          dayByCountry[u.ownerId] = (dayByCountry[u.ownerId] || 0) + actualLost;
        }

        // Morale loss (weeks–months cadence + air shock)
        const casShock = (actualLost / Math.max(0.1, prevRaw)) * 5.4;
        // Vantagem de fogo reduz a resistência gradualmente. A unidade só colapsa
        // com baixas relevantes ou moral realmente esgotada.
        const efficiencyPressure = clamp(ratio - 1, 0, 2.2) * 0.8;
        const morLoss = (baseMor * moraleRatio * enemyRoll * scale * 0.82 + casShock + efficiencyPressure + casMoraleBonus * 0.65) * (startMorale <= 0.5 ? 1.25 : 1);
        u.morale = clamp(u.morale - morLoss, 0, u.maxMorale);
        u.lastBattleId = b.id;

        if (overrunTicks > 0) {
          b.overrunLeft[u.id] = overrunTicks - 1;
        }

        ensureUnitCombatFields(u);

        const entryStr = b.entryStrengthByUnit?.[u.id] || u.maxStrength || prevRaw;
        const heavyCasualtiesBreak = u.strengthExact < entryStr * 0.32 && u.morale < 38;

        if (u.strengthExact <= thresh) {
          deadIds.add(u.id);
          battleDeadIds.add(u.id);
          u.battleId = null;
          u.retreating = false;
        } else if (u.morale <= 0.01 || heavyCasualtiesBreak) {
          const remainingPin = b.overrunLeft?.[u.id] || 0;
          if (remainingPin <= 0) {
            routedNow.push(u);
          }
        }
      }

      targetSide.lastDayCasualties = totalLost;
      targetSide.lastDayCasualtiesByCountry = dayByCountry;
      targetSide.casualties += totalLost;
      targetSide.unitIds = targetSide.unitIds.filter((id) => !deadIds.has(id) && !routedNow.some((ru) => ru.id === id));
      return routedNow;
    };

    // Simultaneous exchange of fire (with Close Air Support included!)
    const routedA = dealDamageToSide(snapA.units, b.attacker, totalOffB, casOffForB, snapA.totalDef, rollB);
    const routedB = dealDamageToSide(snapB.units, b.defender, totalOffA, casOffForA, snapB.totalDef, rollA);

    const retreatThresh = DESTROY_THRESHOLD[b.domain] || 0.05;
    const processRoutedUnit = (u, targetSide) => {
      const preRetreatRaw = getUnitRawStrength(u);
      orderUnitRetreat(state, u, b.id, emitEvent, { battleProvIdx: b.provIdx });
      const postRetreatRaw = getUnitRawStrength(u);
      const extraLost = Math.max(0, preRetreatRaw - postRetreatRaw);
      if (extraLost > 0 && targetSide) {
        targetSide.casualties += extraLost;
        targetSide.lastDayCasualties += extraLost;
        if (!targetSide.casualtiesByCountry) targetSide.casualtiesByCountry = {};
        if (!targetSide.lastDayCasualtiesByCountry) targetSide.lastDayCasualtiesByCountry = {};
        if (u.ownerId) {
          targetSide.casualtiesByCountry[u.ownerId] = (targetSide.casualtiesByCountry[u.ownerId] || 0) + extraLost;
          targetSide.lastDayCasualtiesByCountry[u.ownerId] = (targetSide.lastDayCasualtiesByCountry[u.ownerId] || 0) + extraLost;
        }
      }
      if (postRetreatRaw <= retreatThresh) {
        deadIds.add(u.id);
        battleDeadIds.add(u.id);
        u.retreating = false;
        u.moving = false;
      }
    };
    for (const u of routedA) processRoutedUnit(u, b.attacker);
    for (const u of routedB) processRoutedUnit(u, b.defender);

    // Refresh snapshots after exchange
    const afterA = buildSideSnapshot(state, b.attacker, b.domain, false, prov, unitById);
    const afterB = buildSideSnapshot(state, b.defender, b.domain, true, prov, unitById);

    if (afterA.units.length === 0 || afterB.units.length === 0) {
      const aWon = afterA.units.length > 0 && afterB.units.length === 0;
      const bWon = afterB.units.length > 0 && afterA.units.length === 0;
      const winners = aWon ? afterA.units : bWon ? afterB.units : [];
      const winSide = aWon ? b.attacker : bWon ? b.defender : null;
      const loseSide = aWon ? b.defender : bWon ? b.attacker : null;

      for (const w of winners) {
        w.battleId = null;
        w.lastBattleId = b.id;
        const resumed = tryResumeOrder(state, w);
        // Ocupação progressiva (NÃO anexação instantânea!): ao vencer no centro da província inimiga,
        // a unidade inicia/retoma o cerco com progresso proporcional ao forte e infraestrutura.
        const geoP = w.domain === 'land' ? getProvinceAtLonLat(w.lon, w.lat) : null;
        const centerProvIdx = geoP ?? w.provIdx;
        const wProv = centerProvIdx !== null && centerProvIdx !== undefined ? state.provinces[centerProvIdx] : null;
        if (
          w.domain === 'land' &&
          wProv &&
          wProv.ownerId !== w.ownerId &&
          areCountriesAtWar(state, w.ownerId, wProv.ownerId) &&
          (w.morale ?? 100) > 0.01 &&
          isAtProvinceCenter(w, wProv.idx, 18) &&
          !hasHostileUnitInProvince(state, w.ownerId, wProv.idx, 'land') &&
          (!resumed || w.destProvIdx !== wProv.idx)
        ) {
          ensureProvinceOccupationFields(wProv);
          if (wProv.occupiedBy !== w.ownerId && wProv.occupationAttackerId !== w.ownerId) {
            wProv.occupationAttackerId = w.ownerId;
            if (emitEvent) {
              emitEvent(
                'war',
                `Cerco iniciado em ${wProv.name}`,
                `${w.name} venceu em ${b.locationName} e iniciou a ocupação de ${wProv.name}${wProv.fortLevel > 0 ? ` (Forte Nv. ${wProv.fortLevel})` : ''}.`
              );
            }
          }
        }
      }

      if (winSide && loseSide) {
        recordBattleInWar(
          state,
          b,
          winSide.leadCountryId,
          loseSide.leadCountryId,
          b.attacker.casualties || 0,
          b.defender.casualties || 0
        );
        const wName = state.countries?.[winSide.leadCountryId]?.baseName || winSide.leadCountryId;
        const lName = state.countries?.[loseSide.leadCountryId]?.baseName || loseSide.leadCountryId;
        const lostCount = aWon ? routedB.filter((u) => !battleDeadIds.has(u.id)).length : routedA.filter((u) => !battleDeadIds.has(u.id)).length;
        const wasWipe = battleDeadIds.size > 0 && lostCount === 0;
        const summary = {
          battleId: b.id,
          locationName: b.locationName,
          domain: b.domain,
          days: b.days,
          winnerId: winSide.leadCountryId,
          loserId: loseSide.leadCountryId,
          winnerName: wName,
          loserName: lName,
          winnerCasualties: formatCasualties(b.domain, winSide.casualties),
          loserCasualties: formatCasualties(b.domain, loseSide.casualties),
          wasWipe
        };
        finishedSummaries.push(summary);
        if (emitEvent) {
          emitEvent(
            'war',
            wasWipe ? `Aniquilação em ${b.locationName}!` : `Vitória de ${wName} em ${b.locationName}`,
            `Após ${b.days} dia(s): ${wName} perdeu ${summary.winnerCasualties}; ${lName} perdeu ${summary.loserCasualties}${wasWipe ? ' (força inimiga destruída)' : ' (inimigo em retirada)'}.`
          );
        }
      }
      continue;
    }

    stillActive.push(b);
  }

  state.battles = stillActive;
  removeDeadUnits(state, deadIds, emitEvent);
  return finishedSummaries;
}

export function retreatUnitFromBattle(state, unitId, playerId, emitEvent) {
  const unit = (state.units || []).find((u) => u && u.id === unitId);
  if (!unit || unit.ownerId !== playerId) {
    return { ok: false, message: 'Unidade inválida.' };
  }
  if (!unit.battleId) {
    return { ok: false, message: 'Esta unidade não está em combate no momento.' };
  }
  const battle = (state.battles || []).find((b) => b.id === unit.battleId);
  let retreatSide = null;
  if (battle) {
    if (battle.attacker.unitIds.includes(unit.id)) retreatSide = battle.attacker;
    else if (battle.defender.unitIds.includes(unit.id)) retreatSide = battle.defender;
    battle.attacker.unitIds = battle.attacker.unitIds.filter((id) => id !== unit.id);
    battle.defender.unitIds = battle.defender.unitIds.filter((id) => id !== unit.id);
  }
  const preRetreatRaw = getUnitRawStrength(unit);
  const res = orderUnitRetreat(state, unit, battle?.id || null, emitEvent, {
    battleProvIdx: battle?.provIdx ?? null
  });
  const postRetreatRaw = getUnitRawStrength(unit);
  const breakoutLoss = Math.max(0, preRetreatRaw - postRetreatRaw);
  if (breakoutLoss > 0 && retreatSide) {
    retreatSide.casualties = (retreatSide.casualties || 0) + breakoutLoss;
    retreatSide.lastDayCasualties = (retreatSide.lastDayCasualties || 0) + breakoutLoss;
    if (!retreatSide.casualtiesByCountry) retreatSide.casualtiesByCountry = {};
    if (!retreatSide.lastDayCasualtiesByCountry) retreatSide.lastDayCasualtiesByCountry = {};
    retreatSide.casualtiesByCountry[unit.ownerId] = (retreatSide.casualtiesByCountry[unit.ownerId] || 0) + breakoutLoss;
    retreatSide.lastDayCasualtiesByCountry[unit.ownerId] = (retreatSide.lastDayCasualtiesByCountry[unit.ownerId] || 0) + breakoutLoss;
  }
  const wipedOnBreakout = postRetreatRaw <= (DESTROY_THRESHOLD[unit.domain] || 0.05);
  if (wipedOnBreakout) {
    removeDeadUnits(state, new Set([unit.id]), emitEvent);
  }

  // If the battle now has an empty side, close it cleanly on the spot
  if (battle && (battle.attacker.unitIds.length === 0 || battle.defender.unitIds.length === 0)) {
    const prov = battle.provIdx !== null ? state.provinces[battle.provIdx] : null;
    const remA = buildSideSnapshot(state, battle.attacker, battle.domain, false, prov).units;
    const remB = buildSideSnapshot(state, battle.defender, battle.domain, true, prov).units;
    for (const w of [...remA, ...remB]) {
      w.battleId = null;
      w.lastBattleId = battle.id;
      tryResumeOrder(state, w);
    }
    state.battles = state.battles.filter((b) => b.id !== battle.id);
  } else if (battle) {
    const prov = battle.provIdx !== null ? state.provinces[battle.provIdx] : null;
    buildSideSnapshot(state, battle.attacker, battle.domain, false, prov);
    buildSideSnapshot(state, battle.defender, battle.domain, true, prov);
  }

  if (wipedOnBreakout) {
    return {
      ok: true,
      message: `${unit.name} tentou romper o cerco, mas foi aniquilada na retirada!`
    };
  }
  return {
    ok: true,
    message: res.destName
      ? `${unit.name} iniciou retirada tática para ${res.destName}.`
      : `${unit.name} rompeu o combate.`
  };
}

export function sanitizeOrphanBattleRefs(state) {
  if (!Array.isArray(state?.units) || state.units.length === 0) return;
  const activeById = new Map();
  if (Array.isArray(state.battles)) {
    for (const b of state.battles) {
      if (b && b.id) activeById.set(b.id, b);
    }
  }
  for (const u of state.units) {
    if (!u || !u.battleId) continue;
    const b = activeById.get(u.battleId);
    const inAtk = b && Array.isArray(b.attacker?.unitIds) && b.attacker.unitIds.includes(u.id);
    const inDef = b && Array.isArray(b.defender?.unitIds) && b.defender.unitIds.includes(u.id);
    if (!b || (!inAtk && !inDef)) {
      u.battleId = null;
    }
  }
}

export function resolveBattlesAfterDiplomacy(state) {
  if (!Array.isArray(state?.battles) || state.battles.length === 0) {
    sanitizeOrphanBattleRefs(state);
    return;
  }
  const kept = [];
  for (const b of state.battles) {
    const atkUnits = b.attacker.unitIds.map((id) => state.units.find((u) => u.id === id)).filter(Boolean);
    const defUnits = b.defender.unitIds.map((id) => state.units.find((u) => u.id === id)).filter(Boolean);
    const stillHostile = atkUnits.some((ua) => defUnits.some((ub) => areCountriesAtWar(state, ua.ownerId, ub.ownerId)));
    if (!stillHostile) {
      for (const u of [...atkUnits, ...defUnits]) {
        u.battleId = null;
        u.resumeOrder = null;
      }
      continue;
    }
    kept.push(b);
  }
  state.battles = kept;
  sanitizeOrphanBattleRefs(state);
}

export function stepUnitRecoveryDaily(state) {
  if (!Array.isArray(state?.units)) return;
  for (const u of state.units) {
    if (!u) continue;
    ensureUnitCombatFields(u);

    if (u.retreatGraceDays > 0) {
      u.retreatGraceDays = Math.max(0, u.retreatGraceDays - 1);
      if (u.retreatGraceDays === 0 && !u.retreating) {
        u.lastBattleId = null;
      }
    }

    if (u.battleId || u.retreating) continue;

    const country = state.countries?.[u.ownerId];
    const spendFactor = 0.65 + 0.55 * clamp(country?.milSpend ?? 0.55, 0, 1);
    const geoIdx = u.domain === 'land' && u.onEdge ? getProvinceAtLonLat(u.lon, u.lat) : null;
    const effProvIdx = geoIdx ?? u.provIdx;
    const curProv = effProvIdx !== null && effProvIdx !== undefined ? state.provinces[effProvIdx] : null;
    const access = !u.atSea && curProv ? getProvinceAccessStatus(u.ownerId, curProv.ownerId, state) : 'sea';

    let moraleGain = 0;
    let strFracGain = 0;

    if (access === 'own') {
      moraleGain = (u.moving ? 2.2 : 6.0) * spendFactor;
      strFracGain = (u.moving ? 0.01 : 0.04) * spendFactor;
    } else if (access === 'ally' || access === 'access') {
      moraleGain = (u.moving ? 1.0 : 2.8) * spendFactor;
      strFracGain = u.moving ? 0 : 0.014 * spendFactor;
    } else if (!u.moving) {
      // Enemy territory or open sea: minimal morale catch-breath, no contingent replenishment
      moraleGain = 0.9 * spendFactor;
    }

    if (moraleGain > 0 && u.morale < u.maxMorale) {
      u.morale = clamp(u.morale + moraleGain, 0, u.maxMorale);
    }
    if (strFracGain > 0 && u.strengthExact < u.maxStrength) {
      const add = Math.min(u.maxStrength - u.strengthExact, u.maxStrength * strFracGain);
      scaleUnitCompositionToExact(u, Math.min(u.maxStrength, u.strengthExact + add));
      if (country && u.domain === 'land') {
        country.treasury = Math.max(0, (country.treasury || 0) - add * 3.5);
      }
    }
    ensureUnitCombatFields(u);
  }
}

export function isUnitRecovering(unit, state) {
  if (!unit || unit.battleId || unit.retreating) return false;
  const raw = getUnitRawStrength(unit);
  const max = unit.maxStrength || raw;
  const needs = (unit.morale ?? 100) < 99.5 || raw < max - 0.05;
  if (!needs) return false;
  const geoIdx = unit.domain === 'land' && unit.onEdge ? getProvinceAtLonLat(unit.lon, unit.lat) : null;
  const effProvIdx = geoIdx ?? unit.provIdx;
  const curProv = effProvIdx !== null && effProvIdx !== undefined ? state?.provinces?.[effProvIdx] : null;
  if (!curProv || unit.atSea) return false;
  return curProv.ownerId === unit.ownerId;
}

export function hasHostileDefendersInProvince(state, ownerId, provIdx, domain) {
  return hasHostileUnitInProvince(state, ownerId, provIdx, domain);
}

/**
 * Shared invasion viability evaluator used by BOTH NPC AI and the player Province Inspector.
 * Evaluates terrain, fortifications, defending units, attacking force power, and nearby air support.
 */
export function evaluateInvasionViability(state, attackerId, targetProvIdx, attackingUnits = null) {
  const prov = state?.provinces?.[targetProvIdx];
  if (!prov || !attackerId) {
    return { viable: false, tier: 'unfavorable', powerRatio: 0, atkPower: 0, defPower: 0, defenseMult: 1, enemyStrength: 0, enemyUnitCount: 0, airSupportBonus: 0, fortLevel: 0, terrain: 'plains', summary: 'Província inválida.' };
  }
  const year = state.year || 1900;
  const terrain = prov.terrain || 'plains';
  const terrainMult = TERRAIN_DEFENSE_MULT[terrain] ?? 1.0;
  const fortLevel = prov.fortLevel || 0;
  const fortMult = getFortDefenseMultiplier(prov);
  const defenseMult = Number((terrainMult * fortMult).toFixed(2));
  const [tLon, tLat] = getLandAnchorForProvince(prov.idx) || [prov.lon || 0, prov.lat || 0];

  const defenders = (state.units || []).filter(
    (u) =>
      u &&
      u.domain === 'land' &&
      u.provIdx === prov.idx &&
      !u.embarked &&
      !u.evacuating &&
      u.ownerId !== attackerId &&
      (u.ownerId === prov.ownerId || areCountriesAtWar(state, attackerId, u.ownerId)) &&
      getUnitRawStrength(u) > (DESTROY_THRESHOLD.land || 0.06)
  );

  let defPower = 0;
  let enemyStrength = 0;
  for (const d of defenders) {
    const q = getUnitQuality(d, state, prov, true);
    const norm = getUnitSizeNorm(d);
    const mMult = 0.42 + 0.58 * clamp((d.morale ?? 100) / Math.max(1, d.maxMorale || 100), 0, 1);
    defPower += norm * q.def * mMult;
    enemyStrength += getUnitRawStrength(d);
  }
  // Baseline garrison resistance from forts/urban centers even when undefended
  const garrisonFloor = Math.max(0.22, (0.18 + fortLevel * 0.22) * terrainMult);
  defPower = Math.max(defPower, garrisonFloor);

  // Determine attacking force
  let atkList = Array.isArray(attackingUnits) && attackingUnits.length > 0 ? attackingUnits : null;
  if (!atkList) {
    atkList = (state.units || []).filter(
      (u) =>
        u &&
        u.ownerId === attackerId &&
        u.domain === 'land' &&
        !u.battleId &&
        !u.retreating &&
        !u.evacuating &&
        getUnitRawStrength(u) > (DESTROY_THRESHOLD.land || 0.06) &&
        haversineKm(u.lon, u.lat, tLon, tLat) <= 1350
    );
  }

  let atkPower = 0;
  let atkStrength = 0;
  for (const a of atkList) {
    const q = getUnitQuality(a, state, prov, false);
    const norm = getUnitSizeNorm(a);
    const mMult = Math.max(0.15, getMoraleOffenseMult(a.morale ?? 100, a.maxMorale || 100));
    atkPower += norm * q.off * mMult;
    atkStrength += getUnitRawStrength(a);
  }

  // Friendly air support in operational range
  let airPower = 0;
  for (const u of state.units || []) {
    if (!u || u.ownerId !== attackerId || u.domain !== 'air' || u.battleId || u.retreating) continue;
    const range = Math.max(250, (getEffectiveAirRange(u, year) || 1200) * 0.65);
    if (haversineKm(u.lon, u.lat, tLon, tLat) <= range) {
      const s = computeUnitStats(u, year);
      airPower += getUnitSizeNorm(u) * ((s.attack || 18) / 16) * (u.type === 'bomber' ? 1.35 : 0.9);
    }
  }
  const airSupportBonus = Math.min(airPower * 0.65, atkPower * 0.45);
  const totalAtk = atkPower + airSupportBonus;
  const powerRatio = defPower > 0 ? Number((totalAtk / defPower).toFixed(2)) : 9.9;

  let tier = 'unfavorable';
  let viable = false;
  let summary = 'Inferioridade tática — concentre mais forças ou apoio aéreo.';
  if (defenders.length === 0 && atkStrength >= 0.4) {
    tier = 'favorable';
    viable = true;
    summary = fortLevel > 0 ? `Desguarnecida, mas possui Forte Nv. ${fortLevel}.` : 'Alvo aberto sem defensores detectados.';
  } else if (powerRatio >= 1.25) {
    tier = 'favorable';
    viable = true;
    summary = airSupportBonus > 0.2 ? 'Vantagem clara reforçada por apoio aéreo.' : 'Superioridade suficiente para ofensiva.';
  } else if (powerRatio >= 0.88) {
    tier = 'risky';
    viable = true;
    summary = 'Combate equilibrado — espere batalha longa e custosa.';
  }

  return {
    viable,
    tier,
    powerRatio,
    atkPower: Number(totalAtk.toFixed(2)),
    defPower: Number(defPower.toFixed(2)),
    defenseMult,
    atkStrength: Number(atkStrength.toFixed(1)),
    enemyStrength: Number(enemyStrength.toFixed(1)),
    enemyUnitCount: defenders.length,
    airSupportBonus: Number(airSupportBonus.toFixed(2)),
    fortLevel,
    terrain,
    summary
  };
}
