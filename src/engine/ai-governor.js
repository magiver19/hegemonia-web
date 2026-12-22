// IA Governante Completa para NPCs — age como um jogador real para evoluir
// economia, população (focos por estrato), orçamento, indústria, exército,
// reformas, mercado e guerras viáveis por recursos estratégicos.

import {
  RESOURCE_MAP,
  getMaxFactoryLevelForYear,
  getMaxInfraForYear,
  getMaxFortLevelForYear,
  getFactoryEraName
} from '../data/resources.js';
import { GOVERNMENTS, REFORMS } from '../data/governments.js';
import {
  UNIT_TYPE_MAP,
  isUnitUnlocked,
  getUnitDisplayName,
  getUnitBatchSize,
  getUnitReserveCostK,
  getProvinceReserveInfo,
  ensureUnitComposition
} from '../data/units.js';
import { NATIONAL_FOCUS_MAP, evaluateWarReadiness } from './economy-sim.js';
import {
  getPortAnchorForProvince,
  getLandAnchorForProvince,
  isProvinceNavigableCoastal
} from './unit-routing.js';
import {
  MAX_FORT_LEVEL,
  getFortBuildCost,
  isTruceActive,
  getCountryActiveWars,
  isCountryAtWarWith
} from './war-engine.js';
import { getMarketPrestigePrivileges } from './geopolitics.js';
import { buildVisionContext, hasFullCountryIntel, isUnitVisible } from './fog-of-war.js';
import { getActiveResourceId, getIndustrialPoleInfo } from '../map/resource-poles.js';

const STRATEGIC_RESOURCES = ['oil', 'coal', 'iron', 'rubber', 'rare_minerals', 'grain'];

function pairKey(a, b) {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

function getRel(state, a, b) {
  const k = pairKey(a, b);
  if (!state.diplomacy[k]) {
    state.diplomacy[k] = {
      pairKey: k,
      a: a < b ? a : b,
      b: a < b ? b : a,
      relation: 0,
      pact: 'none',
      trade: false,
      war: false,
      embargo: false,
      warScore: 0
    };
  }
  return state.diplomacy[k];
}

// Identifica o recurso estratégico mais escasso na economia do país
export function findScarceStrategicResource(country) {
  const stk = country?.stockpile || {};
  let worst = null;
  let worstScore = Infinity;
  for (const resId of STRATEGIC_RESOURCES) {
    const qty = Number(stk[resId] || 0);
    const target = resId === 'grain' ? 60 : resId === 'coal' || resId === 'iron' ? 45 : 32;
    const ratio = qty / target;
    if (ratio < 0.72 && ratio < worstScore) {
      worstScore = ratio;
      worst = { resId, qty, target, ratio };
    }
  }
  return worst;
}

// Avalia se uma guerra ofensiva por recurso estratégico é viável (custo-benefício real)
export function evaluateAiResourceWarOpportunity(state, attacker, rankById = {}, indexCtx = null) {
  if (!attacker || attacker.provinceCount <= 0 || attacker.overlordId) return null;
  if (getCountryActiveWars(state, attacker.id).length > 0) return null;
  if ((attacker.infamy || 0) >= 22) return null;

  const unitsByOwner = indexCtx?.unitsByOwner || (() => {
    const m = new Map();
    for (const u of state.units || []) {
      if (!u) continue;
      let arr = m.get(u.ownerId);
      if (!arr) { arr = []; m.set(u.ownerId, arr); }
      arr.push(u);
    }
    return m;
  })();

  const readiness = evaluateWarReadiness(state, attacker.id, unitsByOwner.get(attacker.id) || []);
  if (readiness.score < 56) return null;

  const scarce = findScarceStrategicResource(attacker);
  if (!scarce) return null;

  let provsByOwner = indexCtx?.provsByOwner;
  if (!provsByOwner) {
    provsByOwner = new Map();
    for (const p of state.provinces || []) {
      if (!p || p.inTheater === false) continue;
      if (!provsByOwner.has(p.ownerId)) provsByOwner.set(p.ownerId, []);
      provsByOwner.get(p.ownerId).push(p);
    }
  }
  const activeCountries = indexCtx?.activeCountries || Object.values(state.countries).filter((c) => c && c.provinceCount > 0);
  let alliesByCountry = indexCtx?.alliesByCountry;
  if (!alliesByCountry) {
    alliesByCountry = new Map();
    for (const rr of Object.values(state.diplomacy || {})) {
      if (!rr || (rr.pact !== 'alliance' && rr.pact !== 'defensive')) continue;
      let la = alliesByCountry.get(rr.a);
      if (!la) { la = []; alliesByCountry.set(rr.a, la); }
      la.push(rr.b);
      let lb = alliesByCountry.get(rr.b);
      if (!lb) { lb = []; alliesByCountry.set(rr.b, lb); }
      lb.push(rr.a);
    }
  }

  const atkProvs = provsByOwner.get(attacker.id) || [];
  if (atkProvs.length === 0) return null;
  const atkCap = atkProvs.find((p) => p.isCapital) || atkProvs[0];
  if (!Array.isArray(atkCap?.center)) return null;

  let bestOpp = null;
  let cachedVision = null;
  const getVision = () => cachedVision || (cachedVision = buildVisionContext(state, attacker.id));

  for (const tgt of activeCountries) {
    if (
      tgt.id === attacker.id ||
      tgt.overlordId ||
      isCountryAtWarWith(state, attacker.id, tgt.id) ||
      isTruceActive(state, attacker.id, tgt.id)
    ) {
      continue;
    }

    const rel = state.diplomacy?.[pairKey(attacker.id, tgt.id)];
    if (rel && (rel.pact === 'alliance' || rel.pact === 'defensive' || rel.pact === 'non_aggression' || rel.relation > 25)) continue;

    const tgtAllProvs = provsByOwner.get(tgt.id) || [];
    let hasScarceRgo = false;
    for (let pi = 0; pi < tgtAllProvs.length; pi++) {
      if (getActiveResourceId(tgtAllProvs[pi], state.year || 1900) === scarce.resId) { hasScarceRgo = true; break; }
    }
    if (!hasScarceRgo) continue;

    // Estima força do alvo respeitando névoa de guerra (sem trapaça da IA!)
    const hasIntel = hasFullCountryIntel(state, attacker.id, tgt.id);
    let enemyPower;
    if (hasIntel) {
      enemyPower = Math.max(10, tgt.militaryPower || 10);
    } else {
      const vision = getVision();
      const tgtUnits = unitsByOwner.get(tgt.id) || [];
      let spottedCount = 0;
      for (let ui = 0; ui < tgtUnits.length; ui++) {
        if (isUnitVisible(vision, tgtUnits[ui])) spottedCount += 1;
      }
      const baseEst = Math.max(12, (tgt.provinceCount || 1) * 18);
      enemyPower = Math.max(baseEst, spottedCount * 24 + baseEst * 0.45) * 1.15;
    }

    let allyCount = 0;
    const tgtAllies = alliesByCountry.get(tgt.id);
    if (tgtAllies) {
      for (let ai = 0; ai < tgtAllies.length; ai++) {
        const otherId = tgtAllies[ai];
        if (otherId === attacker.id) continue;
        const other = state.countries[otherId];
        if (!other || other.provinceCount <= 0) continue;
        const allyEst = hasFullCountryIntel(state, attacker.id, otherId)
          ? (other.militaryPower || 10)
          : Math.max(12, (other.provinceCount || 1) * 18);
        enemyPower += allyEst * 0.75;
        allyCount += 1;
      }
    }

    const milRatio = (attacker.militaryPower || 10) / enemyPower;
    if (milRatio < 1.28) continue;

    // Proximidade geográfica (evita guerras globais sem sentido!)
    let bestProv = null;
    let minDist = Infinity;
    for (let pi = 0; pi < tgtAllProvs.length; pi++) {
      const tp = tgtAllProvs[pi];
      if (getActiveResourceId(tp, state.year || 1900) !== scarce.resId || !Array.isArray(tp.center)) continue;
      const d = Math.hypot(tp.center[0] - atkCap.center[0], tp.center[1] - atkCap.center[1]);
      if (d < minDist) {
        minDist = d;
        bestProv = tp;
      }
    }

    if (!bestProv || minDist > 42) continue;

    const resLabel = RESOURCE_MAP[scarce.resId]?.short || scarce.resId;
    const viability = (milRatio - 1) * 40 + (1 - scarce.ratio) * 35 + (readiness.score - 50) * 0.6 - minDist * 0.5 - allyCount * 15;
    if (viability > 18 && (!bestOpp || viability > bestOpp.viability)) {
      bestOpp = {
        targetId: tgt.id,
        resId: scarce.resId,
        resLabel,
        targetProvIdx: bestProv.idx,
        targetProvName: bestProv.name,
        milRatio: Number(milRatio.toFixed(2)),
        readinessScore: readiness.score,
        viability: Number(viability.toFixed(1)),
        cbType: 'resource_claim',
        cbLabel: `Acesso Estratégico a ${resLabel} (${bestProv.name})`
      };
    }
  }

  return bestOpp;
}

function adjustAiBudget(country, atWar, avgMil) {
  const gov = GOVERNMENTS[country.government] || GOVERNMENTS.presidential_republic;
  const floor = gov.taxFloor ?? 0.1;
  const ceil = gov.taxCeil ?? 0.6;
  const treasLow = (country.treasury || 0) < Math.max(600, (country.provinceCount || 1) * 140);
  const netNeg = (country.dailyIncome || 0) < (country.dailyExpense || 0);

  let taxTarget = treasLow || netNeg ? Math.min(ceil, 0.44) : avgMil > 4 ? Math.max(floor, 0.24) : 0.32;
  let tariffTarget = treasLow ? 0.24 : 0.12;
  let eduTarget = country.civilized === false ? 0.72 : (country.avgLiteracy || 50) < 75 ? 0.66 : 0.54;
  let milTarget = atWar ? 0.88 : treasLow ? 0.36 : 0.54;
  let socTarget = avgMil > 4.2 ? 0.72 : avgMil > 2.8 ? 0.52 : 0.38;

  if (country.treasury < 250) {
    eduTarget = Math.max(0.25, eduTarget - 0.18);
    socTarget = Math.max(0.2, socTarget - 0.15);
    milTarget = atWar ? 0.62 : Math.max(0.22, milTarget - 0.15);
  }

  const lerp = (cur, tgt) => Number((cur + (tgt - cur) * 0.45).toFixed(2));
  country.taxRate = Math.max(floor, Math.min(ceil, lerp(country.taxRate ?? 0.32, taxTarget)));
  country.tariffRate = Math.max(0, Math.min(0.55, lerp(country.tariffRate ?? 0.12, tariffTarget)));
  country.eduSpend = Math.max(0.1, Math.min(1, lerp(country.eduSpend ?? 0.5, eduTarget)));
  country.milSpend = Math.max(0.1, Math.min(1, lerp(country.milSpend ?? 0.45, milTarget)));
  country.socSpend = Math.max(0.1, Math.min(1, lerp(country.socSpend ?? 0.4, socTarget)));
}

function manageAiNationalFocuses(state, country, ownedProvs, atWar, scarceRes) {
  const maxFocuses = Math.max(1, Math.min(6, 1 + Math.floor((country.totalPop || 0) / 15000)));
  const candidates = [...ownedProvs].sort((a, b) => (b.population || 0) - (a.population || 0));
  let assigned = 0;

  for (const p of candidates) {
    if (p.occupiedBy) continue;
    if (assigned >= maxFocuses) break;

    const pe = p.popEffects || {};
    const facSum = Object.values(p.factories || {}).reduce((s, v) => s + (Number(v) || 0), 0);
    let desired = null;

    if (atWar || ((country.popEffects?.manpowerK || 0) < 12 && (p.pops?.soldiers || 0) < 20)) {
      desired = 'promote_soldiers';
    } else if ((pe.adminPct || 100) < 82) {
      desired = 'promote_bureaucrats';
    } else if (scarceRes && getActiveResourceId(p, state.year || 1900) === scarceRes.resId) {
      desired = scarceRes.resId === 'grain' ? 'promote_farmers' : 'promote_miners';
    } else if (facSum > 0 && (pe.workforcePct || 100) < 88) {
      desired = 'promote_workers';
    } else if (facSum >= 2 && (p.infraLevel || 1) >= 2 && (p.literacy || 40) >= 50) {
      desired = 'promote_clerks';
    } else if ((p.literacy || 40) < 65) {
      desired = (p.militancy || 0) > 3.8 ? 'promote_clergy' : 'promote_intellectuals';
    } else if (p.infraLevel >= 3 && facSum >= 2 && (country.treasury || 0) > 1500) {
      desired = 'promote_capitalists';
    } else if (['coal', 'iron', 'oil', 'rare_minerals'].includes(getActiveResourceId(p, state.year || 1900))) {
      desired = 'promote_miners';
    } else {
      desired = 'promote_workers';
    }

    const def = NATIONAL_FOCUS_MAP[desired];
    if (!def) continue;
    if (!p.focus || p.focus.id !== desired) {
      p.focus = {
        id: def.id,
        name: def.name,
        short: def.short,
        targetStratum: def.targetStratum,
        progress: 0,
        cycles: 0,
        acceptance: 75,
        speedPerDay: 1.0,
        blockedReason: '',
        statusLabel: 'IA Governante'
      };
    }
    assigned += 1;
  }
}

function tradeAiMarket(state, country, scarceRes) {
  if (!state.market || !country.stockpile) return;
  const priv = getMarketPrestigePrivileges(state, country.id);
  const buyMult = priv?.buyPriceMult ?? 1.0;
  const sellMult = priv?.sellPriceMult ?? 1.0;

  // Compra insumos críticos faltantes se tiver tesouro
  const buyTargets = ['armaments', 'steel', 'coal', 'iron', 'oil', 'grain'];
  if (scarceRes && !buyTargets.includes(scarceRes.resId)) buyTargets.unshift(scarceRes.resId);

  for (const resId of buyTargets) {
    const qty = Number(country.stockpile[resId] || 0);
    const minNeed = resId === 'armaments' ? 28 : resId === 'grain' ? 45 : 22;
    if (qty >= minNeed) continue;
    const mkt = state.market[resId];
    if (!mkt) continue;
    const buyAmt = 15;
    const cost = Math.round(mkt.price * buyAmt * buyMult);
    if ((country.treasury || 0) > cost + 450) {
      country.treasury -= cost;
      country.stockpile[resId] = qty + buyAmt;
      mkt.demand = (mkt.demand || 100) + buyAmt;
      break;
    }
  }

  // Vende excedentes grandes para financiar desenvolvimento
  for (const [resId, rawQty] of Object.entries(country.stockpile)) {
    const qty = Number(rawQty || 0);
    if (qty < 160) continue;
    const mkt = state.market[resId];
    if (!mkt) continue;
    const sellAmt = 20;
    country.stockpile[resId] = qty - sellAmt;
    country.treasury += Math.round(mkt.price * sellAmt * sellMult);
    mkt.supply = (mkt.supply || 100) + sellAmt;
    break;
  }
}

function developAiEconomyAndDefense(state, country, ownedProvs, atWar, pushEvent) {
  const year = state.year || 1900;
  const isUnciv = country.civilized === false;
  const treasury = country.treasury || 0;
  if (treasury < 750) return null;

  // 1. Prioriza forte em fronteira exposta se estiver em guerra ou vizinho hostil
  const maxFort = Math.min(MAX_FORT_LEVEL, getMaxFortLevelForYear(year));
  if (atWar || treasury > 1600) {
    const borderProv = ownedProvs.find((p) => !p.occupiedBy && (p.fortLevel || 0) < maxFort && p.isCapital);
    if (borderProv && (borderProv.fortLevel || 0) < (atWar ? maxFort : Math.min(2, maxFort))) {
      const fCost = getFortBuildCost(borderProv.fortLevel || 0);
      if (treasury >= fCost + 450 && Math.random() < (atWar ? 0.55 : 0.22)) {
        country.treasury -= fCost;
        borderProv.fortLevel = (borderProv.fortLevel || 0) + 1;
        return 'Fortificando Fronteiras';
      }
    }
  }

  // 2. Melhora infraestrutura em províncias urbanas/produtivas
  const maxInfra = getMaxInfraForYear(year, isUnciv);
  const infraCand = ownedProvs
    .filter((p) => !p.occupiedBy && (p.infraLevel || 1) < maxInfra)
    .sort((a, b) => (b.population || 0) - (a.population || 0))[0];
  if (infraCand) {
    const iCost = 350 + (infraCand.infraLevel || 1) * 250;
    if (treasury >= iCost + 550 && Math.random() < 0.35) {
      country.treasury -= iCost;
      infraCand.infraLevel = (infraCand.infraLevel || 1) + 1;
      infraCand.wealth = Number(((infraCand.wealth || 1) + 0.25).toFixed(2));
      return 'Expandindo Infraestrutura';
    }
  }

  // 3. Constrói/expande fábricas dentro do limite da época
  const facPriority = atWar
    ? ['armaments', 'steel', 'machinery', 'consumer_goods']
    : (country.stockpile?.steel || 0) < 35
      ? ['steel', 'consumer_goods', 'armaments', 'machinery']
      : ['steel', 'machinery', 'consumer_goods', 'armaments'];

  const facProv = [...ownedProvs]
    .filter((p) => !p.occupiedBy && getIndustrialPoleInfo(state.provinces, p.idx)?.role === 'pole')
    .sort((a, b) => (b.literacy || 0) + (b.terrain === 'urban' ? 30 : 0) - ((a.literacy || 0) + (a.terrain === 'urban' ? 30 : 0)))[0];

  if (facProv) {
    const factoryTotal = Object.values(facProv.factories || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
    if (factoryTotal >= 5) return 'Polo industrial no limite';
    for (const kind of facPriority) {
      const cur = facProv.factories?.[kind] || 0;
      const maxLvl = Math.min(5, getMaxFactoryLevelForYear(kind, year, isUnciv));
      if (cur >= maxLvl) continue;
      const cost = Math.round((450 + cur * 300) * (isUnciv ? 1.25 : 1.0));
      if (treasury >= cost + 500) {
        country.treasury -= cost;
        if (!facProv.factories) facProv.factories = {};
        facProv.factories[kind] = cur + 1;
        facProv.industrialIndex = (facProv.industrialIndex || 0) + 15;
        country.industrialScore = (country.industrialScore || 0) + 12;
        if (country.powerScore >= 120 && Math.random() < 0.14 && typeof pushEvent === 'function') {
          pushEvent(
            'economy',
            `Expansão Industrial: ${country.baseName}`,
            `${country.name} inaugurou ${getFactoryEraName(kind, year)} (Nv. ${cur + 1}) em ${facProv.name}.`
          );
        }
        return 'Industrializando';
      }
    }
  }

  return null;
}

function recruitAiUnits(state, country, ownedProvs, atWar, rankById) {
  const year = state.year || 1900;
  const existing = (state.units || []).filter((u) => u.ownerId === country.id);
  const targetUnits = Math.max(
    2,
    Math.min(
      atWar ? 18 : 12,
      Math.round(ownedProvs.length * (atWar ? 0.55 : 0.32) + (rankById[country.id]?.isGreatPower ? 3 : 0))
    )
  );
  if (existing.length >= targetUnits) return false;

  const stk = country.stockpile || {};
  const treas = country.treasury || 0;
  if (treas < 340) return false;

  const unoccupied = ownedProvs.filter((p) => !p.occupiedBy);
  if (unoccupied.length === 0) return false;

  // Ordena províncias pela disponibilidade de reservistas próprios
  const landCandidates = unoccupied
    .map((p) => ({ prov: p, availK: getProvinceReserveInfo(state, p.idx).availableK }))
    .filter((x) => x.availK >= 0.5)
    .sort((a, b) => b.availK - a.availK);
  const coastalCandidates = unoccupied
    .filter((p) => isProvinceNavigableCoastal(p.idx))
    .map((p) => ({ prov: p, availK: getProvinceReserveInfo(state, p.idx).availableK }))
    .filter((x) => x.availK >= 0.25)
    .sort((a, b) => b.availK - a.availK);

  if (landCandidates.length === 0 && coastalCandidates.length === 0) return false;

  // Escolhe tipo coerente com época, necessidade e estoque
  const pool = ['infantry'];
  if (isUnitUnlocked('artillery', year) && existing.filter((u) => (u.composition?.artillery || (u.type === 'artillery' ? 1 : 0)) > 0).length < 2) pool.push('artillery');
  if (isUnitUnlocked('tank', year) && existing.filter((u) => (u.composition?.tank || (u.type === 'tank' ? 1 : 0)) > 0).length < 2) pool.push('tank');
  if (isUnitUnlocked('cavalry_armor', year) && existing.filter((u) => (u.composition?.cavalry_armor || (u.type === 'cavalry_armor' ? 1 : 0)) > 0).length < 2) pool.push('cavalry_armor');
  if (coastalCandidates.length > 0 && isUnitUnlocked('cruiser', year) && existing.filter((u) => u.domain === 'naval').length < 3) pool.push('cruiser');
  if (isUnitUnlocked('fighter', year) && existing.filter((u) => u.domain === 'air').length < 2) pool.push('fighter');

  const chosenType = pool[Math.floor(Math.random() * pool.length)];
  const def = UNIT_TYPE_MAP[chosenType];
  if (!def) return false;
  if (treas < def.cost + 200) return false;
  if ((stk.armaments || 0) < def.armaments || (stk.steel || 0) < def.steel) return false;

  const batch = getUnitBatchSize(chosenType);
  const reserveCost = getUnitReserveCostK(chosenType, batch);
  const poolProvs = def.domain === 'naval' ? coastalCandidates : landCandidates;
  const pick = poolProvs.find((x) => x.availK >= reserveCost);
  if (!pick) return false;
  const spawnProv = pick.prov;

  country.treasury -= def.cost;
  country.stockpile.armaments = Math.max(0, (stk.armaments || 0) - def.armaments);
  country.stockpile.steel = Math.max(0, (stk.steel || 0) - def.steel);

  // Se já existe unidade ociosa do mesmo domínio nesta província com menos de 6 lotes, agrupa (armas combinadas!)
  const stationStack = existing.find(
    (u) =>
      u.domain === def.domain &&
      u.provIdx === spawnProv.idx &&
      !u.moving &&
      !u.battleId &&
      !u.retreating &&
      !u.evacuating &&
      !u.atSea &&
      Object.values(u.composition || { [u.type]: u.strengthExact || u.strength }).reduce((s, v) => s + v, 0) < (def.domain === 'land' ? 18 : def.domain === 'naval' ? 4 : 24)
  );

  if (stationStack) {
    ensureUnitComposition(stationStack);
    stationStack.composition[chosenType] = (stationStack.composition[chosenType] || 0) + batch;
    const prevStr = Number(stationStack.strengthExact || stationStack.strength || 0);
    const nextStr = prevStr + batch;
    stationStack.strengthExact = nextStr;
    stationStack.maxStrength = Math.max(Number(stationStack.maxStrength || prevStr) + batch, nextStr);
    stationStack.strength = def.domain === 'land' ? Number(nextStr.toFixed(2)) : Math.max(1, Math.ceil(nextStr - 0.01));
    stationStack.maxHp = Math.round((stationStack.maxHp || 100) + (def.hpPerBatch || 100));
    stationStack.hp = Math.round((stationStack.hp || 100) + (def.hpPerBatch || 100));
    stationStack.morale = Math.round(((stationStack.morale ?? 100) * prevStr + 92 * batch) / Math.max(0.01, nextStr));
    ensureUnitComposition(stationStack);
    return true;
  }

  const anchor = def.domain === 'naval' ? getPortAnchorForProvince(spawnProv.idx) : getLandAnchorForProvince(spawnProv.idx);
  const seq = state.units.length + 1;
  const maxHp = def.hpPerBatch || 100;
  state.units.push({
    id: `u_ai_${country.id}_${state.year}_${seq}`,
    name: `${getUnitDisplayName(chosenType, year)} ${seq}`,
    ownerId: country.id,
    type: chosenType,
    domain: def.domain,
    provIdx: spawnProv.idx,
    originProvIdx: spawnProv.idx,
    lon: anchor[0],
    lat: anchor[1],
    strength: batch,
    strengthExact: batch,
    maxStrength: batch,
    composition: { [chosenType]: batch },
    hp: maxHp,
    maxHp,
    morale: 92,
    maxMorale: 100,
    battleId: null,
    retreating: false,
    retreatGraceDays: 0,
    lastBattleId: null,
    resumeOrder: null,
    onEdge: null,
    atSea: false,
    moving: false,
    destProvIdx: null,
    route: null,
    segIdx: 0,
    segProgressKm: 0,
    remainingKm: 0,
    totalKm: 0,
    etaDays: 0,
    originName: spawnProv.name || spawnProv.id,
    destName: null
  });
  return true;
}

function manageAiReforms(country) {
  if (!country.reforms) return false;
  const avgMil = country.avgMilitancy ?? 1.8;
  const treas = country.treasury || 0;
  if (avgMil < 2.8 && treas < 2200) return false;

  for (const def of REFORMS) {
    const cur = country.reforms[def.id] || 0;
    if (cur >= (def.maxLevel || 3)) continue;
    const cost = Math.round((def.baseCost || 500) * (1 + cur * 0.4));
    if (treas >= cost + 500) {
      country.treasury -= cost;
      country.reforms[def.id] = cur + 1;
      country.prestige = (country.prestige || 0) + 4;
      country.avgMilitancy = Math.max(0.5, (country.avgMilitancy || 1.5) - 0.5);
      return true;
    }
  }
  return false;
}

// Ciclo diário escalonado: governa todas as nações NPC de forma leve e inteligente
export function stepAiGovernors(state, rankById = {}, pushEvent = null) {
  if (!state || !state.countries) return;
  const day = state.day || 1;
  const playerId = state.playerCountryId;

  const activeCountries = [];
  const npcs = [];
  for (const c of Object.values(state.countries)) {
    if (!c || c.provinceCount <= 0) continue;
    activeCountries.push(c);
    if (c.id !== playerId) npcs.push(c);
  }

  let indexCtx = null;
  const getIndexCtx = () => {
    if (indexCtx) return indexCtx;
    const provsByOwner = new Map();
    for (const p of state.provinces || []) {
      if (!p || p.inTheater === false) continue;
      if (!provsByOwner.has(p.ownerId)) provsByOwner.set(p.ownerId, []);
      provsByOwner.get(p.ownerId).push(p);
    }
    const unitsByOwner = new Map();
    for (const u of state.units || []) {
      if (!u) continue;
      if (!unitsByOwner.has(u.ownerId)) unitsByOwner.set(u.ownerId, []);
      unitsByOwner.get(u.ownerId).push(u);
    }
    const alliesByCountry = new Map();
    for (const rr of Object.values(state.diplomacy || {})) {
      if (!rr || (rr.pact !== 'alliance' && rr.pact !== 'defensive')) continue;
      let la = alliesByCountry.get(rr.a);
      if (!la) { la = []; alliesByCountry.set(rr.a, la); }
      la.push(rr.b);
      let lb = alliesByCountry.get(rr.b);
      if (!lb) { lb = []; alliesByCountry.set(rr.b, lb); }
      lb.push(rr.a);
    }
    indexCtx = { provsByOwner, unitsByOwner, activeCountries, alliesByCountry };
    return indexCtx;
  };

  for (let i = 0; i < npcs.length; i++) {
    // Escalonamento suave: cada NPC toma decisões estratégicas ~1x por mês
    if ((i + day) % 15 !== 0) continue;

    const c = npcs[i];
    const ctx = getIndexCtx();
    const ownedProvs = ctx.provsByOwner.get(c.id) || [];
    if (ownedProvs.length === 0) continue;

    const atWar = getCountryActiveWars(state, c.id).length > 0;
    const scarceRes = findScarceStrategicResource(c);
    const avgMil = c.avgMilitancy ?? 1.8;

    // 1. Orçamento dinâmico
    adjustAiBudget(c, atWar, avgMil);

    // 2. Focos Nacionais por estrato populacional
    manageAiNationalFocuses(state, c, ownedProvs, atWar, scarceRes);

    // 3. Mercado global (compra escassos / vende excedentes)
    tradeAiMarket(state, c, scarceRes);

    // 4. Obras (fortes, infraestrutura e fábricas dentro da época)
    const devStatus = developAiEconomyAndDefense(state, c, ownedProvs, atWar, pushEvent);

    // 5. Recrutamento militar realista
    const didRecruit = recruitAiUnits(state, c, ownedProvs, atWar, rankById);

    // 6. Reformas sociais/políticas
    const didReform = manageAiReforms(c);

    // 7. Avaliação de oportunidade de guerra por recurso (guardada para a etapa diplomática)
    const resOpp = !atWar ? evaluateAiResourceWarOpportunity(state, c, rankById, ctx) : null;
    if (resOpp) c.aiResourceGoal = resOpp;
    else delete c.aiResourceGoal;

    // Rótulo legível da prioridade atual da IA
    if (atWar) c.aiPriority = 'Em Guerra';
    else if (resOpp) c.aiPriority = `Buscando ${resOpp.resLabel}`;
    else if (didRecruit) c.aiPriority = 'Fortalecendo Exército';
    else if (devStatus) c.aiPriority = devStatus;
    else if (didReform) c.aiPriority = 'Reforma Interna';
    else c.aiPriority = 'Desenvolvendo Economia';
  }
}
