// Asynchronous Geopolitical & Economic Simulation Web Worker
// Runs Victoria-2-style POPs, Real-Resource Market Clearing, Internal Reforms,
// External Diplomacy, War Resolution, and Historical Timeline (1900–2026).

import {
  RESOURCES,
  RESOURCE_MAP,
  getFactoryEraName,
  getMaxFactoryLevelForYear,
  getMaxInfraForYear,
  getMaxFortLevelForYear,
  getMaxBarracksForYear,
  getMaxPortForYear,
  getFactoryBuildCost,
  getInfraBuildCost,
  getBarracksBuildCost,
  getPortBuildCost,
  getBuildingDurationDays,
  getBuildingLabel,
  ensureProvinceBuildings
} from '../data/resources.js';
import { GOVERNMENTS, REFORMS, IDEOLOGIES } from '../data/governments.js';
import { getCountryEraProfile } from '../data/provinces/index.js';
import { COUNTRY_MAP } from '../data/countries.js';
import {
  getDaysInMonth,
  NATIONAL_FOCUS_MAP,
  evaluateProvinceFocus,
  evaluateWarReadiness,
  settleMacroEconomyStep
} from '../engine/economy-sim.js';
import { stepAiGovernors } from '../engine/ai-governor.js';
import { getIndustrialPoleInfo } from '../map/resource-poles.js';
import {
  UNIT_TYPES,
  UNIT_TYPE_MAP,
  getUnitDisplayName,
  isUnitUnlocked,
  getUnitEraSpec,
  getUnitBatchSize,
  getUnitReserveCostK,
  getUnitRecruitDays,
  ensureUnitComposition,
  computeUnitStats,
  getUnitRawStrength,
  getProvinceReserveInfo,
  getCountryReserveInfo
} from '../data/units.js';
import {
  findUnitPath,
  findAmphibiousReturnPlan,
  canEnterLandProvince,
  canEnterNavalPort,
  canStationAirProvince,
  getPortAnchorForProvince,
  getLandAnchorForProvince,
  getFixedLandEdge,
  getProvinceAtLonLat,
  isProvinceNavigableCoastal,
  interpolateRouteMercator,
  sanitizeUnitsOnLoad,
  haversineKm
} from '../engine/unit-routing.js';
import {
  CONTACT_RADIUS_KM,
  ensureUnitCombatFields,
  ensureAllUnitsCombatFields,
  detectAndStartClashes,
  stepBattlesDaily,
  stepUnitRecoveryDaily,
  retreatUnitFromBattle,
  resolveBattlesAfterDiplomacy,
  sanitizeOrphanBattleRefs,
  hasHostileDefendersInProvince,
  areCountriesAtWar,
  evaluateInvasionViability,
  orderUnitRetreat
} from '../engine/combat-engine.js';
import {
  applyHistoricalOrderToState,
  computeGlobalRanking,
  recomputeGlobalRankingOnState,
  stepGeopoliticsDaily,
  stepAiSelfInterestDiplomacy,
  applySubjectTributesDaily,
  DIPLO_ACTION_DEFS,
  SUBJECT_TYPES,
  getEraCasusBelliCatalog,
  getMarketPrestigePrivileges,
  enactStrategicDecision,
  applyEventChoice,
  getSubjectsOf
} from '../engine/geopolitics.js';
import {
  MAX_FORT_LEVEL,
  getFortBuildCost,
  ensureProvinceOccupationFields,
  ensureStateWars,
  createOrGetWar,
  stepOccupationsDaily,
  recalculateAllWars,
  applyPeaceTreaty,
  stepAiPeaceDecisions,
  evaluateAiWarMotivation,
  findWarBetween
} from '../engine/war-engine.js';
import { buildVisionContext, isUnitVisible, isBattleVisible } from '../engine/fog-of-war.js';
import { TickSyncEncoder } from '../engine/tick-sync.js';

let simState = null;
const tickEncoder = new TickSyncEncoder();
let dbSyncPort = null;
let lastWorkerDbSyncMs = Date.now();
let workerDbSyncTimer = null;
const WORKER_DB_AUTOSAVE_MS = 35000;

function clearWorkerDbSyncTimer() {
  if (workerDbSyncTimer) {
    clearTimeout(workerDbSyncTimer);
    workerDbSyncTimer = null;
  }
}

function scheduleWorkerDbSync({ throttleMs = 0, delayMs = 0 } = {}) {
  if (!dbSyncPort || !simState) return;
  const now = Date.now();
  if (throttleMs > 0 && now - lastWorkerDbSyncMs < throttleMs) return;
  if (delayMs > 0) {
    clearWorkerDbSyncTimer();
    workerDbSyncTimer = setTimeout(() => {
      workerDbSyncTimer = null;
      if (!dbSyncPort || !simState) return;
      lastWorkerDbSyncMs = Date.now();
      dbSyncPort.postMessage({ type: 'SYNC_DB', payload: simState });
    }, delayMs);
    return;
  }
  clearWorkerDbSyncTimer();
  lastWorkerDbSyncMs = now;
  dbSyncPort.postMessage({ type: 'SYNC_DB', payload: simState });
}

function makePairKey(a, b) {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

function getRel(a, b) {
  const key = makePairKey(a, b);
  if (!simState.diplomacy[key]) {
    const ca = simState.countries[a];
    const cb = simState.countries[b];
    const sameIdeology = ca && cb && ca.ideology === cb.ideology ? 25 : -10;
    const sameCont = ca && cb && ca.continentId === cb.continentId ? 10 : 0;
    simState.diplomacy[key] = {
      pairKey: key,
      a: a < b ? a : b,
      b: a < b ? b : a,
      relation: sameIdeology + sameCont,
      pact: 'none',
      trade: false,
      war: false,
      embargo: false,
      warScore: 0,
      militaryAccess: false,
      researchPact: false,
      guaranteedBy: null,
      sphereOwnerId: null,
      justifiedBy: null
    };
  }
  return simState.diplomacy[key];
}

function getCountryScore(c) {
  if (!simState || !c) return 0;
  if (Number.isFinite(c.rankScore)) return c.rankScore;
  const { rankById } = computeGlobalRanking(simState);
  return rankById[c.id]?.score ?? Math.round((c.prestige || 0) + (c.industrialScore || 0) * 1.35 + (c.militaryPower || 0) * 1.45);
}

function isGreatPower(countryId) {
  if (!simState || !countryId) return false;
  const c = simState.countries?.[countryId];
  if (c && typeof c.isGreatPower === 'boolean') return c.isGreatPower;
  const { rankById } = computeGlobalRanking(simState);
  return Boolean(rankById[countryId]?.isGreatPower);
}

function getEraDemandMult(res, year) {
  const pts = [
    [1900, res.eraDemand[1900]],
    [1950, res.eraDemand[1950]],
    [2000, res.eraDemand[2000]],
    [2026, res.eraDemand[2026]]
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    const [y0, v0] = pts[i];
    const [y1, v1] = pts[i + 1];
    if (year >= y0 && year <= y1) {
      const t = (year - y0) / (y1 - y0);
      return v0 + (v1 - v0) * t;
    }
  }
  return pts[pts.length - 1][1];
}

function pushEvent(type, title, detail) {
  simState.chronicle.push({
    year: simState.year,
    month: simState.month,
    type,
    title,
    detail
  });
  if (simState.chronicle.length > 120) {
    simState.chronicle.splice(0, simState.chronicle.length - 120);
  }
}

function pruneStateCollections() {
  if (!simState) return;
  if (Array.isArray(simState.chronicle) && simState.chronicle.length > 120) {
    simState.chronicle.splice(0, simState.chronicle.length - 120);
  }
  if (Array.isArray(simState.firedEvents) && simState.firedEvents.length > 400) {
    simState.firedEvents.splice(0, simState.firedEvents.length - 400);
  }
  if (Array.isArray(simState.pendingEvents) && simState.pendingEvents.length > 20) {
    simState.pendingEvents.length = 20;
  }
  if (Array.isArray(simState.pendingDiploActions) && simState.pendingDiploActions.length > 60) {
    simState.pendingDiploActions.splice(0, simState.pendingDiploActions.length - 60);
  }
  if (Array.isArray(simState.warHistory) && simState.warHistory.length > 25) {
    simState.warHistory.length = 25;
  }
  if (Array.isArray(simState.units)) {
    for (let i = 0; i < simState.units.length; i++) {
      const u = simState.units[i];
      if (u && !u.moving && u.route) {
        u.route = null;
      }
    }
  }
}

function stepDailySimulation() {
  if (!simState) return;

  // Advance daily calendar
  simState.day = (simState.day || 1) + 1;
  let isNewMonth = false;
  const maxDays = getDaysInMonth(simState.year, simState.month);
  if (simState.day > maxDays) {
    simState.day = 1;
    simState.month += 1;
    isNewMonth = true;
    if (simState.month > 12) {
      simState.month = 1;
      simState.year += 1;
      if (simState.year > 2026) {
        simState.year = 2026;
        simState.month = 12;
        simState.day = 31;
        pushEvent('era', 'Horizonte 2026 Alcançado', 'A campanha completou a linha temporal histórica de 1900 a 2026.');
        return;
      }
    }
  }

  const year = simState.year;

  // Daily Real-Time Military Unit Movement, Mid-Route Clash Interception, Combat & Recovery
  stepUnitsDaily();
  stepRecruitmentQueueDaily();
  stepConstructionQueueDaily();
  stepAiWartimeUnits();

  // Ocupações progressivas baseadas em fortes/infraestrutura (já recalcula cada guerra em uma passada única!)
  stepOccupationsDaily(simState, pushEvent);

  // Atrito diário em províncias ocupadas ou sob guerra ativa
  if (Array.isArray(simState.wars) && simState.wars.length > 0) {
    const warCountries = new Set();
    for (const w of simState.wars) {
      for (const a of w.attackers) warCountries.add(a);
      for (const d of w.defenders) warCountries.add(d);
    }
    for (let i = 0; i < simState.provinces.length; i++) {
      const wp = simState.provinces[i];
      if (!warCountries.has(wp.ownerId)) continue;
      wp.popExact = Math.max(15, (wp.popExact ?? wp.population) * 0.9999);
      wp.population = Math.max(15, Math.round(wp.popExact));
      if (wp.occupiedBy && Math.random() < 0.14) {
        wp.militancy = Math.min(10, Number((wp.militancy + 0.03).toFixed(3)));
      }
    }
  }

  // Daily Interconnected Geopolitics: PD, Prestige, Infamy decay, Westernization, Timed Missions, Coalitions & Historical Events
  const geoRankRes = stepGeopoliticsDaily(simState, getRel, evictDisallowedUnits, pushEvent, { skipRanking: true });

  // IA Governante completa para NPCs (economia, focos de população, indústria, mercado, reformas, exército e alvos de recurso)
  const dailyRankById = geoRankRes?.rankById || computeGlobalRanking(simState).rankById;
  stepAiGovernors(simState, dailyRankById, pushEvent);

  // Monthly geopolitical checks (connected coherently when month turns)
  if (isNewMonth) {
    // Internal Revolution check
    for (const country of Object.values(simState.countries)) {
      if (country.provinceCount > 0 && country.avgMilitancy > 7.8 && Math.random() < 0.14) {
        const nextGov =
          country.government === 'absolute_monarchy'
            ? 'constitutional_monarchy'
            : country.government === 'authoritarian_regime'
              ? 'parliamentary_democracy'
              : 'socialist_state';
        country.government = nextGov;
        country.ideology = nextGov === 'socialist_state' ? 'socialist' : 'liberal';
        for (const p of simState.provinces) {
          if (p.ownerId === country.id) p.militancy = 2.5;
        }
        pushEvent(
          'politics',
          `Revolução Interna em ${country.name}`,
          `Alta militância derrubou o governo anterior; novo regime: ${GOVERNMENTS[nextGov].name}.`
        );
      }
    }

    // Atividade diplomática mensal coerente e negociação de paz responsiva
    stepAiSelfInterestDiplomacy(simState, getRel, evictDisallowedUnits, pushEvent);
    stepAiPeaceDecisions(simState, pushEvent, evictDisallowedUnits);

    // Avaliação trimestral de escalada militar/guerras oportunistas com MOTIVAÇÃO REAL
    if (simState.month % 3 === 0) {
      const rankById = dailyRankById;
      const activeIds = Object.values(simState.countries)
        .filter((c) => c.provinceCount > 0 && c.id !== simState.playerCountryId && !c.overlordId)
        .map((c) => c.id);
      if (activeIds.length > 4) {
        const a = activeIds[Math.floor(Math.random() * activeIds.length)];
        const ca = simState.countries[a];
        const oppTargetId = ca?.aiResourceGoal?.targetId;
        const b =
          oppTargetId && simState.countries[oppTargetId]?.provinceCount > 0 && oppTargetId !== a
            ? oppTargetId
            : activeIds[Math.floor(Math.random() * activeIds.length)];
        if (a !== b) {
          const cb = simState.countries[b];
          const rel = getRel(a, b);
          if (!rel.war && !cb.overlordId) {
            if (rel.relation > 85 && rel.pact === 'none' && Math.random() < 0.25) {
              rel.pact = 'defensive';
              rel.trade = true;
              pushEvent('diplomacy', `Pacto Defensivo`, `${ca.name} e ${cb.name} firmaram cooperação.`);
            } else {
              const atkReadiness = evaluateWarReadiness(simState, ca.id);
              const motivation = evaluateAiWarMotivation(simState, ca, cb, rel, rankById, {
                readiness: atkReadiness,
                resourceOpportunity: ca.aiResourceGoal
              });
              if (motivation.motivated) {
                if (rel.justifiedBy === ca.id) {
                  createOrGetWar(simState, ca.id, cb.id, {
                    cbType: motivation.cbType,
                    cbLabel: motivation.cbLabel,
                    isCanonical: false
                  });
                  pushEvent('war', `Guerra Declarada`, `${ca.name} declarou guerra contra ${cb.name} (${motivation.reason})`);
                } else {
                  rel.justifiedBy = ca.id;
                  rel.cbType = motivation.cbType;
                  rel.cbLabel = motivation.cbLabel;
                  rel.relation = Math.max(-200, rel.relation - 35);
                  pushEvent('diplomacy', `Tensão Diplomática: ${ca.name} vs ${cb.name}`, `${ca.name} justificou reivindicação: ${motivation.reason}`);
                }
              }
            }
          }
        }
      }
    }

    // Historical Era Milestones (Januaries — eventos globais agora rodam via HISTORICAL_EVENTS interativos)
    if (simState.month === 1) {
      // Military Technology & Unit Era Unlocks
      for (const ut of UNIT_TYPES) {
        for (const tier of ut.eraTiers || []) {
          if (tier.from === year && year > 1900) {
            const isNew = tier.from === ut.unlockYear;
            const title = tier.headline || (isNew ? `Nova Unidade: ${tier.name}` : `Evolução Militar: ${tier.name}`);
            pushEvent('era', `${year} · ${title}`, `${tier.desc} (${tier.eraLabel}).`);
          }
        }
      }

      for (const [cid, country] of Object.entries(simState.countries)) {
        const base = COUNTRY_MAP[cid];
        if (!base) continue;
        const prof = getCountryEraProfile(base, year);
        if (cid !== simState.playerCountryId && (year === 1919 || year === 1950 || year === 1991)) {
          country.name = prof.name;
        }
      }
    }
  }

  const macroRes = settleMacroEconomyStep(simState, {
    isInitialSeed: false,
    hooks: {
      getMarketPrestigePrivileges,
      applySubjectTributesDaily,
      recomputeGlobalRankingOnState
    }
  });

  // Alertas de ultrapassagem no ranking global para o jogador (com ranking atualizado do dia)
  const pRankEntry = macroRes?.rankRes?.rankById?.[simState.playerCountryId];
  if (pRankEntry) {
    const prevRank = simState._lastPlayerRank;
    if (typeof prevRank === 'number' && prevRank !== pRankEntry.rank) {
      if (pRankEntry.rank < prevRank && (pRankEntry.rank <= 8 || prevRank - pRankEntry.rank >= 2)) {
        pushEvent(
          'era',
          `Ascensão no Ranking: #${pRankEntry.rank}`,
          `${simState.countries[simState.playerCountryId]?.name || 'Sua nação'} subiu de #${prevRank} para #${pRankEntry.rank} (${pRankEntry.tierLabel || 'Potência'}).`
        );
      } else if (pRankEntry.rank > prevRank && (prevRank <= 8 || pRankEntry.rank - prevRank >= 2)) {
        pushEvent(
          'politics',
          `Queda no Ranking: #${pRankEntry.rank}`,
          `${simState.countries[simState.playerCountryId]?.name || 'Sua nação'} caiu de #${prevRank} para #${pRankEntry.rank}. Reforce economia, indústria ou forças armadas.`
        );
      }
    }
    simState._lastPlayerRank = pRankEntry.rank;
  }
}

function haltUnit(u) {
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

function assignUnitRoute(u, plan, opts = {}) {
  const firstSeg = plan.segments[0];
  const lastSeg = plan.segments[plan.segments.length - 1];
  const preservePos = opts.keepCurrentPos !== false && Number.isFinite(u.lon) && Number.isFinite(u.lat);
  if (!preservePos) {
    u.lon = firstSeg.fromLon;
    u.lat = firstSeg.fromLat;
  } else if (firstSeg && haversineKm(u.lon, u.lat, firstSeg.fromLon, firstSeg.fromLat) > 0.05) {
    firstSeg.fromLon = u.lon;
    firstSeg.fromLat = u.lat;
    const adjDist = Math.max(0.5, haversineKm(firstSeg.fromLon, firstSeg.fromLat, firstSeg.toLon, firstSeg.toLat));
    firstSeg.distKm = Math.round(adjDist * 10) / 10;
    firstSeg.days = adjDist / Math.max(12, firstSeg.speedKmDay || 45);
  }
  if (u.domain === 'land' && firstSeg.isSeaTransport) {
    u.embarked = true;
    u.atSea = true;
    u.onEdge = null;
  } else if (u.domain === 'land' && firstSeg.isFixedEdge && Number.isFinite(firstSeg.edgeA) && Number.isFinite(firstSeg.edgeB)) {
    const edge = getFixedLandEdge(firstSeg.edgeA, firstSeg.edgeB);
    const d0 = Number(firstSeg.fromEdgeDist) || 0;
    u.onEdge = edge && d0 > 0.5 && d0 < edge.distKm - 0.5 ? { a: firstSeg.edgeA, b: firstSeg.edgeB, distFromA: d0 } : null;
    if (!firstSeg.isSeaTransport) {
      u.embarked = false;
      u.atSea = false;
    }
  } else {
    u.onEdge = null;
    if (u.domain === 'land' && !firstSeg.isSeaTransport) {
      u.embarked = false;
      u.atSea = false;
    }
  }
  u.moving = true;
  u.resumeOrder = null;
  u.destProvIdx = plan.destProvIdx;
  u.destCoord = plan.destProvIdx === null ? [lastSeg.toLon, lastSeg.toLat] : null;
  u.route = plan.segments;
  u.segIdx = 0;
  u.segProgressKm = 0;
  u.totalKm = plan.totalKm;
  u.remainingKm = plan.totalKm;
  u.etaDays = plan.totalDays;
  u.originName = u.atSea ? u.originName || 'Alto-mar' : simState.provinces[u.provIdx]?.name || u.originName;
  u.destName = plan.destLabel || simState.provinces[plan.destProvIdx]?.name || 'Destino';
  u.routeId = (u.routeId || 0) + 1;
  if (opts.evacuating !== undefined) u.evacuating = Boolean(opts.evacuating);
  if (opts.retreating !== undefined) u.retreating = Boolean(opts.retreating);
  if (simState.provinces[u.provIdx]?.ownerId === u.ownerId && !opts.evacuating) {
    u.returnProvIdx = u.provIdx;
  }
}

function evictDisallowedUnits() {
  if (!simState) return;
  resolveBattlesAfterDiplomacy(simState);
  if (!Array.isArray(simState.units)) return;
  for (const u of simState.units) {
    if (!u) continue;
    const curProv = simState.provinces[u.provIdx];

    // If unit is already physically evacuating along a valid route home, keep it marching/sailing!
    if (u.evacuating && u.moving && Array.isArray(u.route) && u.route.length > 0) {
      const destProv = u.destProvIdx !== null && u.destProvIdx !== undefined ? simState.provinces[u.destProvIdx] : null;
      if (destProv && canEnterLandProvince(u.ownerId, destProv.ownerId, simState)) {
        continue;
      }
      u.evacuating = false;
    }

    // Check active destination and remaining route segment access
    if (u.moving) {
      let routeBlocked = false;
      if (u.destProvIdx !== null && u.destProvIdx !== undefined) {
        const destProv = simState.provinces[u.destProvIdx];
        const okDest =
          !destProv ||
          (u.domain === 'land'
            ? canEnterLandProvince(u.ownerId, destProv.ownerId, simState)
            : u.domain === 'naval'
              ? canEnterNavalPort(u.ownerId, destProv.ownerId, simState)
              : canStationAirProvince(u.ownerId, destProv.ownerId, simState));
        if (!okDest) routeBlocked = true;
      }
      if (!routeBlocked && u.domain === 'land' && Array.isArray(u.route)) {
        for (let s = u.segIdx || 0; s < u.route.length; s++) {
          const rs = u.route[s];
          if (!rs || rs.isSeaTransport) continue;
          const checkIdx =
            rs.toProvIdx !== null && rs.toProvIdx !== undefined
              ? rs.toProvIdx
              : rs.isFixedEdge && Number.isFinite(rs.edgeA) && Number.isFinite(rs.edgeB)
                ? (rs.toEdgeDist ?? 0) >= (rs.fromEdgeDist ?? 0)
                  ? rs.edgeB
                  : rs.edgeA
                : null;
          if (checkIdx !== null && checkIdx !== undefined) {
            const rp = simState.provinces[checkIdx];
            if (rp && !canEnterLandProvince(u.ownerId, rp.ownerId, simState)) {
              routeBlocked = true;
              break;
            }
          }
        }
      }
      if (routeBlocked) {
        haltUnit(u);
        u.retreating = false;
        u.evacuating = false;
      }
    }

    // Check current stationed land/air province access (ignore embarked land units currently at sea)
    if (u.domain === 'land' && u.embarked && u.atSea) {
      if (!u.moving) {
        const retPlan = findAmphibiousReturnPlan(u, simState);
        if (retPlan && retPlan.ok) {
          assignUnitRoute(u, retPlan, { evacuating: true, retreating: true, keepCurrentPos: true });
        }
      }
      continue;
    }

    let actualProv = curProv;
    if (u.domain === 'land' && u.onEdge && Number.isFinite(u.lon) && Number.isFinite(u.lat)) {
      const geoIdx = getProvinceAtLonLat(u.lon, u.lat);
      if (geoIdx >= 0 && simState.provinces[geoIdx]) {
        actualProv = simState.provinces[geoIdx];
      }
    }
    if ((u.domain === 'land' || u.domain === 'air') && actualProv) {
      const okHere =
        u.domain === 'land'
          ? canEnterLandProvince(u.ownerId, actualProv.ownerId, simState)
          : canStationAirProvince(u.ownerId, actualProv.ownerId, simState);
      if (!okHere) {
        // Real coherent post-war withdrawal (NO teleportation when a land or amphibious sea route exists!)
        const retPlan = u.domain === 'land' ? findAmphibiousReturnPlan(u, simState) : null;
        let airPlan = null;
        if (u.domain === 'air') {
          const ownProvs = (simState.provinces || []).filter((p) => p && p.ownerId === u.ownerId && p.inTheater !== false);
          ownProvs.sort((a, b) => haversineKm(u.lon, u.lat, a.center[0], a.center[1]) - haversineKm(u.lon, u.lat, b.center[0], b.center[1]));
          for (const op of ownProvs.slice(0, 6)) {
            const pRes = findUnitPath(u, op.idx, simState, null);
            if (pRes.ok && pRes.segments.length > 0) {
              airPlan = pRes;
              break;
            }
          }
        }
        const chosenPlan = retPlan || airPlan;
        if (chosenPlan && chosenPlan.ok && Array.isArray(chosenPlan.segments) && chosenPlan.segments.length > 0) {
          assignUnitRoute(u, chosenPlan, { evacuating: true, retreating: true, keepCurrentPos: true });
          const modeLabel = chosenPlan.isAmphibious
            ? 'via embarcações de transporte'
            : u.domain === 'air'
              ? 'por via aérea'
              : 'em marcha terrestre';
          pushEvent(
            'diplomacy',
            `Retirada pós-guerra: ${u.name}`,
            `${u.name} iniciou evacuação ${modeLabel} até ${chosenPlan.destLabel || 'território próprio'} (~${chosenPlan.totalDays}d).`
          );
        } else {
          // Last-resort fallback only when truly trapped with zero land AND zero sea/air connection
          const retP =
            (u.returnProvIdx !== undefined &&
            simState.provinces[u.returnProvIdx]?.ownerId === u.ownerId &&
            simState.provinces[u.returnProvIdx]?.inTheater !== false
              ? simState.provinces[u.returnProvIdx]
              : null) || simState.provinces.find((p) => p && p.ownerId === u.ownerId && p.inTheater !== false);
          haltUnit(u);
          u.retreating = false;
          u.evacuating = false;
          u.embarked = false;
          u.atSea = false;
          u.onEdge = null;
          if (retP) {
            const anch = getLandAnchorForProvince(retP.idx);
            u.provIdx = retP.idx;
            u.lon = anch[0];
            u.lat = anch[1];
            u.originName = retP.name || retP.id;
          }
        }
      }
    } else if (u.domain === 'naval' && !u.atSea && curProv && !canEnterNavalPort(u.ownerId, curProv.ownerId, simState)) {
      u.atSea = true;
      u.originName = 'Alto-mar';
      if (u.moving && u.destProvIdx === curProv.idx) haltUnit(u);
    }
  }
}

function handleUnitArrival(u) {
  const destProvIdx = u.destProvIdx;
  const destLabel = u.destName;
  const wasRetreating = Boolean(u.retreating);
  const wasEvacuating = Boolean(u.evacuating);
  const arrivedProv = destProvIdx !== null && destProvIdx !== undefined ? simState.provinces[destProvIdx] : null;
  haltUnit(u);
  if (wasRetreating || wasEvacuating) {
    u.retreating = false;
    u.evacuating = false;
    u.lastBattleId = null;
  }

  if (!arrivedProv) {
    if (u.domain === 'naval') {
      u.atSea = true;
      u.originName = destLabel || 'Alto-mar';
    }
    return;
  }

  if (u.domain === 'naval') {
    const canDock = canEnterNavalPort(u.ownerId, arrivedProv.ownerId, simState);
    if (canDock) {
      u.provIdx = arrivedProv.idx;
      u.onEdge = null;
      const port = getPortAnchorForProvince(arrivedProv.idx);
      if (!Number.isFinite(u.lon) || !Number.isFinite(u.lat) || haversineKm(u.lon, u.lat, port[0], port[1]) <= 2.5) {
        u.lon = port[0];
        u.lat = port[1];
      }
      u.atSea = false;
    } else {
      u.atSea = true;
      u.originName = 'Alto-mar';
      return;
    }
  } else if (u.domain === 'land') {
    u.embarked = false;
    u.atSea = false;
    if (!canEnterLandProvince(u.ownerId, arrivedProv.ownerId, simState)) {
      u.originName = simState.provinces[u.provIdx]?.name || u.originName;
      return;
    }
    u.provIdx = arrivedProv.idx;
    u.onEdge = null;
    if (arrivedProv.ownerId === u.ownerId) {
      u.returnProvIdx = arrivedProv.idx;
    }
    const anch = getLandAnchorForProvince(arrivedProv.idx);
    if (!Number.isFinite(u.lon) || !Number.isFinite(u.lat) || haversineKm(u.lon, u.lat, anch[0], anch[1]) <= 2.5) {
      u.lon = anch[0];
      u.lat = anch[1];
    }
  } else {
    if (!canStationAirProvince(u.ownerId, arrivedProv.ownerId, simState)) {
      u.originName = simState.provinces[u.provIdx]?.name || u.originName;
      return;
    }
    u.provIdx = arrivedProv.idx;
    u.onEdge = null;
    if (arrivedProv.ownerId === u.ownerId) {
      u.returnProvIdx = arrivedProv.idx;
    }
    const anch = getLandAnchorForProvince(arrivedProv.idx);
    if (!Number.isFinite(u.lon) || !Number.isFinite(u.lat) || haversineKm(u.lon, u.lat, anch[0], anch[1]) <= 2.5) {
      u.lon = anch[0];
      u.lat = anch[1];
    }
  }

  if (!wasRetreating && !wasEvacuating && arrivedProv.ownerId !== u.ownerId && areCountriesAtWar(simState, u.ownerId, arrivedProv.ownerId)) {
    const rel = simState.diplomacy?.[makePairKey(u.ownerId, arrivedProv.ownerId)];
    const hasDefenders = hasHostileDefendersInProvince(simState, u.ownerId, arrivedProv.idx, u.domain);
    if (!hasDefenders && rel && rel.war) {
      const attacker = simState.countries[u.ownerId];
      const defender = simState.countries[arrivedProv.ownerId];
      if (u.domain === 'land') {
        if ((u.morale ?? 100) > 0.01) {
          ensureProvinceOccupationFields(arrivedProv);
          if (arrivedProv.occupiedBy !== u.ownerId && arrivedProv.occupationAttackerId !== u.ownerId) {
            arrivedProv.occupationAttackerId = u.ownerId;
            arrivedProv.occupationDaysElapsed = 0;
            pushEvent(
              'war',
              `Cerco iniciado: ${arrivedProv.name}`,
              `${u.name} (${attacker?.baseName || u.ownerId}) iniciou a ocupação de ${arrivedProv.name}${arrivedProv.fortLevel > 0 ? ` (Forte Nv. ${arrivedProv.fortLevel})` : ''}.`
            );
          }
        }
      } else {
        arrivedProv.troops = Math.max(1, Math.round((arrivedProv.troops || 10) * 0.8));
        const wsSign = rel.a === u.ownerId ? 1 : -1;
        rel.warScore = Number(Math.max(-100, Math.min(100, (rel.warScore || 0) + wsSign * 3)).toFixed(2));
        pushEvent(
          'war',
          u.domain === 'air' ? `Ataque Aéreo em ${arrivedProv.name}` : `Bombardeio Naval em ${arrivedProv.name}`,
          `${u.name} atingiu defesas inimigas de ${defender?.baseName || arrivedProv.ownerId}.`
        );
        if (u.domain === 'air') {
          let baseP = u.returnProvIdx !== undefined ? simState.provinces[u.returnProvIdx] : null;
          if (!baseP || baseP.ownerId !== u.ownerId || baseP.inTheater === false) {
            const ownBases = (simState.provinces || [])
              .filter((p) => p && p.ownerId === u.ownerId && p.inTheater !== false && Array.isArray(p.center))
              .sort((a, b) => haversineKm(u.lon, u.lat, a.center[0], a.center[1]) - haversineKm(u.lon, u.lat, b.center[0], b.center[1]));
            baseP = ownBases[0] || null;
          }
          if (baseP && baseP.idx !== u.provIdx) {
            const retPlan = findUnitPath(u, baseP.idx, simState, null);
            if (retPlan.ok && Array.isArray(retPlan.segments) && retPlan.segments.length > 0) {
              assignUnitRoute(u, retPlan, { keepCurrentPos: true });
            }
          }
        }
      }
    }
  }
  u.originName = simState.provinces[u.provIdx]?.name || u.originName;
}

function advanceSingleUnitFraction(u, fracOfDay) {
  if (!u.moving || u.battleId || !Array.isArray(u.route) || u.route.length === 0) return;

  // Ordens persistidas podem ficar inválidas após diplomacia ou recarregamento.
  // Interromper uma rota corrompida evita saltos/teletransportes no mapa.
  if (!Number.isFinite(u.segIdx) || u.segIdx < 0 || u.segIdx > u.route.length) {
    haltUnit(u);
    return;
  }
  if (!Number.isFinite(u.lon) || !Number.isFinite(u.lat)) {
    const fallback = simState.provinces?.[u.provIdx]?.center;
    if (!Array.isArray(fallback) || fallback.length < 2) {
      haltUnit(u);
      return;
    }
    u.lon = Number(fallback[0]);
    u.lat = Number(fallback[1]);
  }

  let budgetRatio = Math.max(0, Math.min(1, Number(fracOfDay) || 0));
  while (budgetRatio > 1e-6 && u.segIdx < u.route.length) {
    const seg = u.route[u.segIdx];
    if (!seg) {
      haltUnit(u);
      return;
    }
    if (![seg.fromLon, seg.fromLat, seg.toLon, seg.toLat, seg.distKm, seg.speedKmDay].every(Number.isFinite)) {
      haltUnit(u);
      return;
    }
    u.segProgressKm = Math.max(0, Math.min(seg.distKm, Number(u.segProgressKm) || 0));

    // Automatically embark onto / disembark from naval transport vessels based on segment domain
    if (u.domain === 'land') {
      if (seg.isSeaTransport) {
        u.embarked = true;
        u.atSea = true;
        u.onEdge = null;
      } else if (u.embarked && !seg.isSeaTransport) {
        u.embarked = false;
        u.atSea = false;
      }
    }

    // Mid-march diplomatic boundary check for land units (skipped during sea transport & post-war evacuation)
    if (u.domain === 'land' && !seg.isSeaTransport && !u.evacuating) {
      const nextCheckIdx =
        seg.toProvIdx !== null && seg.toProvIdx !== undefined
          ? seg.toProvIdx
          : seg.isFixedEdge && Number.isFinite(seg.edgeA) && Number.isFinite(seg.edgeB)
            ? (seg.toEdgeDist ?? 0) >= (seg.fromEdgeDist ?? 0)
              ? seg.edgeB
              : seg.edgeA
            : null;
      if (nextCheckIdx !== null && nextCheckIdx !== undefined && nextCheckIdx !== u.provIdx) {
        const nextProv = simState.provinces[nextCheckIdx];
        if (nextProv && !canEnterLandProvince(u.ownerId, nextProv.ownerId, simState)) {
          haltUnit(u);
          u.retreating = false;
          pushEvent(
            'diplomacy',
            `Marcha interrompida: ${u.name}`,
            `Acesso a ${nextProv.name || nextProv.id} foi fechado durante o deslocamento.`
          );
          return;
        }
      }
    }

    const segDist = Math.max(0.05, seg.distKm || 0.05);
    const dailyKm = Math.max(12, seg.speedKmDay || 45);
    const remOnSeg = Math.max(0, segDist - (u.segProgressKm || 0));
    const coverKm = dailyKm * budgetRatio;

    if (coverKm >= remOnSeg) {
      budgetRatio -= remOnSeg / dailyKm;
      u.segIdx += 1;
      u.segProgressKm = 0;
      u.lon = Number(seg.toLon);
      u.lat = Number(seg.toLat);

      const nextSeg = u.segIdx < u.route.length ? u.route[u.segIdx] : null;
      if (u.domain === 'land' && seg.isSeaTransport && (!nextSeg || !nextSeg.isSeaTransport)) {
        u.embarked = false;
        u.atSea = false;
        if (seg.toProvIdx !== null && seg.toProvIdx !== undefined) {
          u.provIdx = seg.toProvIdx;
        }
      }

      if (
        seg.isFixedEdge &&
        !seg.isNodeArrival &&
        Number.isFinite(seg.edgeA) &&
        Number.isFinite(seg.edgeB)
      ) {
        u.onEdge = { a: seg.edgeA, b: seg.edgeB, distFromA: Number(seg.toEdgeDist) || 0 };
      } else if (!seg.isSeaTransport && seg.toProvIdx !== null && seg.toProvIdx !== undefined) {
        u.provIdx = seg.toProvIdx;
        u.onEdge = null;
        const nodeProv = simState.provinces[seg.toProvIdx];
        if (nodeProv?.ownerId === u.ownerId) {
          u.returnProvIdx = seg.toProvIdx;
        } else if (
          u.segIdx < u.route.length &&
          u.domain === 'land' &&
          !u.retreating &&
          !u.evacuating &&
          !u.embarked &&
          nodeProv &&
          areCountriesAtWar(simState, u.ownerId, nodeProv.ownerId)
        ) {
          if (hasHostileDefendersInProvince(simState, u.ownerId, seg.toProvIdx, 'land')) {
            budgetRatio = 0;
          } else if ((u.morale ?? 100) > 0.01) {
            ensureProvinceOccupationFields(nodeProv);
            if (nodeProv.occupiedBy !== u.ownerId) {
              nodeProv.occupationAttackerId = u.ownerId;
              budgetRatio = 0;
              u.moving = false;
              u.route = null;
              u.routeId = (u.routeId || 0) + 1;
              u.destProvIdx = null;
              u.etaDays = 0;
              pushEvent(
                'war',
                `Cerco em andamento: ${nodeProv.name}`,
                `${u.name} deteve-se para ocupar ${nodeProv.name}${nodeProv.fortLevel > 0 ? ` (Forte Nv. ${nodeProv.fortLevel})` : ''}.`
              );
              return;
            }
          }
        }
      }
    } else {
      u.segProgressKm = Math.min(segDist, (u.segProgressKm || 0) + coverKm);
      const frac = Math.max(0, Math.min(1, u.segProgressKm / segDist));
      const [nLon, nLat] = interpolateRouteMercator(seg.fromLon, seg.fromLat, seg.toLon, seg.toLat, frac);
      u.lon = nLon;
      u.lat = nLat;
      if (
        seg.isFixedEdge &&
        Number.isFinite(seg.edgeA) &&
        Number.isFinite(seg.edgeB) &&
        Number.isFinite(seg.fromEdgeDist) &&
        Number.isFinite(seg.toEdgeDist)
      ) {
        u.onEdge = {
          a: seg.edgeA,
          b: seg.edgeB,
          distFromA: seg.fromEdgeDist + (seg.toEdgeDist - seg.fromEdgeDist) * frac
        };
      }
      budgetRatio = 0;
    }
  }

  if (!Array.isArray(u.route) || u.route.length === 0) {
    u.moving = false;
    u.etaDays = 0;
    u.remainingKm = 0;
    return;
  }

  if (u.segIdx >= u.route.length) {
    handleUnitArrival(u);
    return;
  }

  let remKm = 0;
  let remDays = 0;
  for (let s = u.segIdx; s < u.route.length; s++) {
    const rs = u.route[s];
    const d = s === u.segIdx ? Math.max(0, rs.distKm - (u.segProgressKm || 0)) : rs.distKm;
    remKm += d;
    remDays += d / Math.max(12, rs.speedKmDay || 45);
  }
  u.remainingKm = Math.round(remKm);
  u.etaDays = Math.max(1, Math.ceil(remDays));
}

function calcUnitEffectivePower(u, year) {
  if (!u) return 0;
  const raw = Math.max(0, getUnitRawStrength(u));
  if (raw <= 0.001) return 0;
  const maxM = Math.max(1, Number(u.maxMorale || 100));
  const mRatio = Math.max(0, Math.min(1, (u.morale ?? 100) / maxM));
  const moraleFactor = 0.25 + 0.75 * mRatio;
  const spec = getUnitEraSpec(u.type, year || 1900);
  const avgStat = Math.max(6, ((spec?.attack || 10) + (spec?.defense || 10)) * 0.5);
  const techFactor = Math.max(0.7, Math.min(2.2, avgStat / 12));
  return raw * moraleFactor * techFactor;
}

function steerIdleUnitsToLocalBattles() {
  if (!Array.isArray(simState?.battles) || simState.battles.length === 0) return;
  const landRadius = CONTACT_RADIUS_KM.land || 20;
  for (const b of simState.battles) {
    if (!b || b.domain !== 'land' || b.provIdx === null || b.provIdx === undefined) continue;
    const atkIds = b.attacker?.countryIds || [];
    const defIds = b.defender?.countryIds || [];
    for (const u of simState.units) {
      if (!u || u.domain !== 'land' || u.battleId || u.moving || u.retreating || u.evacuating || u.embarked) continue;
      if (u.provIdx !== b.provIdx) continue;
      const dist = haversineKm(u.lon, u.lat, b.lon, b.lat);
      if (dist <= landRadius || dist > 450) continue;
      // Low-morale idle units stay back to recover instead of walking into an active battle
      if ((u.morale ?? 100) < 40) continue;
      const atkHostile = atkIds.some((cid) => areCountriesAtWar(simState, u.ownerId, cid));
      const defHostile = defIds.some((cid) => areCountriesAtWar(simState, u.ownerId, cid));
      if (atkHostile === defHostile) continue;
      const spd = Math.max(18, getUnitEraSpec(u.type, simState.year || 1900)?.speedKmDay || 42);
      const segDist = Math.max(0.5, Math.round(dist * 10) / 10);
      const days = segDist / spd;
      u.moving = true;
      u.destProvIdx = b.provIdx;
      u.destCoord = [b.lon, b.lat];
      u.destName = b.locationName || simState.provinces[b.provIdx]?.name || 'Combate';
      u.route = [
        {
          fromLon: u.lon,
          fromLat: u.lat,
          toLon: b.lon,
          toLat: b.lat,
          fromProvIdx: u.provIdx,
          toProvIdx: b.provIdx,
          distKm: segDist,
          speedKmDay: spd,
          days,
          isSeaTransport: false
        }
      ];
      u.segIdx = 0;
      u.segProgressKm = 0;
      u.totalKm = Math.round(segDist);
      u.remainingKm = Math.round(segDist);
      u.etaDays = Math.max(1, Math.ceil(days));
      u.routeId = (u.routeId || 0) + 1;
    }
  }
}

function stepUnitsDaily() {
  if (!Array.isArray(simState?.units)) return;
  ensureAllUnitsCombatFields(simState);
  sanitizeOrphanBattleRefs(simState);
  simState.lastBattleEvents = [];

  const warCountries = new Set();
  const diplo = simState.diplomacy || {};
  for (const key in diplo) {
    const r = diplo[key];
    if (r && r.war) {
      if (r.a) warCountries.add(r.a);
      if (r.b) warCountries.add(r.b);
    }
  }
  const hasAnyWar = warCountries.size > 0;

  if (hasAnyWar) {
    steerIdleUnitsToLocalBattles();
    detectAndStartClashes(simState, pushEvent, { skipEnsure: true });
  }

  const movingUnits = [];
  let hasWarMovingUnit = false;
  for (let i = 0; i < simState.units.length; i++) {
    const u = simState.units[i];
    if (!u || u.battleId || !u.moving) continue;
    movingUnits.push(u);
    if (hasAnyWar && warCountries.has(u.ownerId)) {
      hasWarMovingUnit = true;
    }
  }

  if (movingUnits.length > 0) {
    const subSteps = hasWarMovingUnit ? 4 : 1;
    const frac = 1 / subSteps;
    for (let step = 0; step < subSteps; step++) {
      let movedWarUnit = false;
      for (let i = 0; i < movingUnits.length; i++) {
        const u = movingUnits[i];
        if (u.battleId || !u.moving) continue;
        advanceSingleUnitFraction(u, frac);
        if (hasWarMovingUnit && warCountries.has(u.ownerId)) movedWarUnit = true;
      }
      if (movedWarUnit) {
        detectAndStartClashes(simState, pushEvent, { skipEnsure: true });
      }
    }
  }

  if (simState.battles && simState.battles.length > 0) {
    simState.lastBattleEvents = stepBattlesDaily(simState, pushEvent);
  }

  stepUnitRecoveryDaily(simState);
}

// Coalition-aware wartime AI maneuvering with morale discipline & coordinated force-ratio checks:
// - Never sends low-morale units (< 50 defense / < 60 offense) into combat.
// - Never sends tiny forces (e.g. 2k) blindly against huge enemy forces (e.g. 20k).
// - Assembles coordinated groups of idle healthy units when a target is defended.
function stepAiWartimeUnits() {
  if (!simState) return;
  const pId = simState.playerCountryId;
  const dayNum = simState.day || 1;
  const year = simState.year || 1900;

  const actorCoalitions = new Map();
  const ensureActor = (cid) => {
    if (!actorCoalitions.has(cid)) {
      actorCoalitions.set(cid, {
        actorId: cid,
        allyIds: new Set([cid]),
        enemyIds: new Set(),
        goalProvIdxs: new Set()
      });
    }
    return actorCoalitions.get(cid);
  };

  if (Array.isArray(simState.wars) && simState.wars.length > 0) {
    for (const w of simState.wars) {
      const atks = Array.isArray(w.attackers) && w.attackers.length > 0 ? w.attackers : [w.leadAttackerId];
      const defs = Array.isArray(w.defenders) && w.defenders.length > 0 ? w.defenders : [w.leadDefenderId];
      const goalIdxs = Array.isArray(w.warGoal?.targetProvIdxs) ? w.warGoal.targetProvIdxs : [];
      for (const aid of atks) {
        if (!aid || aid === pId) continue;
        const entry = ensureActor(aid);
        for (const x of atks) if (x) entry.allyIds.add(x);
        for (const x of defs) if (x) entry.enemyIds.add(x);
        for (const gi of goalIdxs) entry.goalProvIdxs.add(gi);
      }
      for (const did of defs) {
        if (!did || did === pId) continue;
        const entry = ensureActor(did);
        for (const x of defs) if (x) entry.allyIds.add(x);
        for (const x of atks) if (x) entry.enemyIds.add(x);
        for (const gi of goalIdxs) entry.goalProvIdxs.add(gi);
      }
    }
  } else {
    for (const rel of Object.values(simState.diplomacy || {})) {
      if (!rel || !rel.war) continue;
      if (rel.a !== pId) ensureActor(rel.a).enemyIds.add(rel.b);
      if (rel.b !== pId) ensureActor(rel.b).enemyIds.add(rel.a);
    }
  }

  if (actorCoalitions.size === 0) return;

  const MAX_TOTAL_AI_PATHS_PER_TICK = 6;
  const MIN_DEFENSE_MORALE = 50;
  const MIN_OFFENSE_MORALE = 60;
  const MIN_NAVAL_MORALE = 55;
  let aiPathsUsed = 0;
  let actorIdx = 0;

  for (const ctx of actorCoalitions.values()) {
    const isActorTurn = (actorIdx % 3) === (dayNum % 3);
    actorIdx += 1;
    if (!isActorTurn) continue;
    if (aiPathsUsed >= MAX_TOTAL_AI_PATHS_PER_TICK) break;

    const { actorId, allyIds, enemyIds, goalProvIdxs } = ctx;
    if (enemyIds.size === 0) continue;

    const allUnits = simState.units || [];

    // AI Tactical Retreat: pull back badly battered stacks in enemy territory so they don't die needlessly
    for (const u of allUnits) {
      if (!u || u.ownerId !== actorId || u.domain !== 'land' || u.retreating || u.evacuating) continue;
      const curP = simState.provinces?.[u.provIdx];
      const inEnemy = Boolean(curP && enemyIds.has(curP.ownerId));
      const strRatio = (u.maxStrength || 1) > 0 ? getUnitRawStrength(u) / Math.max(0.1, u.maxStrength || 1) : 1;
      if (inEnemy && ((u.morale ?? 100) < 28 || (strRatio < 0.34 && (u.morale ?? 100) < 48))) {
        if (u.battleId) {
          retreatUnitFromBattle(simState, u.id, actorId, pushEvent);
        } else {
          orderUnitRetreat(simState, u, null, null, { battleProvIdx: u.provIdx });
        }
      }
    }

    const readyLand = allUnits.filter((u) => {
      if (!u || u.ownerId !== actorId || u.domain !== 'land') return false;
      if (u.moving || u.battleId || u.retreating || u.evacuating) return false;
      if ((u.morale ?? 100) < MIN_DEFENSE_MORALE) return false;
      const p = simState.provinces[u.provIdx];
      // Hold enemy provinces currently under active siege until occupation finishes
      if (p && enemyIds.has(p.ownerId) && p.occupiedBy !== actorId && !allyIds.has(p.occupiedBy)) return false;
      return true;
    });

    const readyNaval = allUnits.filter(
      (u) =>
        u &&
        u.ownerId === actorId &&
        u.domain === 'naval' &&
        !u.moving &&
        !u.battleId &&
        !u.retreating &&
        (u.morale ?? 100) >= MIN_NAVAL_MORALE
    );

    const readyAir = allUnits.filter(
      (u) =>
        u &&
        u.ownerId === actorId &&
        u.domain === 'air' &&
        !u.moving &&
        !u.battleId &&
        !u.retreating &&
        (u.morale ?? 100) >= 45
    );

    if (readyLand.length === 0 && readyNaval.length === 0 && readyAir.length === 0) continue;

    const aiVision = buildVisionContext(simState, actorId);
    const enemyLand = allUnits.filter(
      (u) => u && enemyIds.has(u.ownerId) && u.domain === 'land' && !u.embarked && isUnitVisible(aiVision, u)
    );
    const enemyNaval = allUnits.filter(
      (u) => u && enemyIds.has(u.ownerId) && u.domain === 'naval' && isUnitVisible(aiVision, u)
    );

    // Precompute power committed by enemies and allies per province index
    const enemyProvPower = new Map();
    const enemyProvHasInvader = new Map();
    for (const eu of enemyLand) {
      const pwr = calcUnitEffectivePower(eu, year);
      const pIdx = eu.provIdx;
      if (pIdx !== null && pIdx !== undefined) {
        enemyProvPower.set(pIdx, (enemyProvPower.get(pIdx) || 0) + pwr);
        if (allyIds.has(simState.provinces[pIdx]?.ownerId)) {
          enemyProvHasInvader.set(pIdx, true);
        }
      }
      if (eu.moving && eu.destProvIdx !== null && eu.destProvIdx !== undefined && eu.destProvIdx !== pIdx) {
        enemyProvPower.set(eu.destProvIdx, (enemyProvPower.get(eu.destProvIdx) || 0) + pwr * 0.9);
        if (allyIds.has(simState.provinces[eu.destProvIdx]?.ownerId)) {
          enemyProvHasInvader.set(eu.destProvIdx, true);
        }
      }
    }

    const friendlyProvPower = new Map();
    for (const fu of allUnits) {
      if (!fu || !allyIds.has(fu.ownerId) || fu.domain !== 'land' || fu.retreating || fu.evacuating || fu.embarked) continue;
      if ((fu.morale ?? 100) < 30 && !fu.battleId) continue;
      const pwr = calcUnitEffectivePower(fu, year);
      if (fu.moving && fu.destProvIdx !== null && fu.destProvIdx !== undefined) {
        friendlyProvPower.set(fu.destProvIdx, (friendlyProvPower.get(fu.destProvIdx) || 0) + pwr);
      } else if (fu.provIdx !== null && fu.provIdx !== undefined) {
        friendlyProvPower.set(fu.provIdx, (friendlyProvPower.get(fu.provIdx) || 0) + pwr);
      }
    }

    const activeAlliedLandBattles = (simState.battles || []).filter((b) => {
      if (!b || b.domain !== 'land' || !isBattleVisible(aiVision, b)) return false;
      const atkAlly = (b.attacker?.countryIds || []).some((id) => allyIds.has(id));
      const defAlly = (b.defender?.countryIds || []).some((id) => allyIds.has(id));
      return atkAlly !== defAlly && b.provIdx !== null && b.provIdx !== undefined;
    });

    const unoccEnemyProvs = (simState.provinces || []).filter(
      (p) => p && p.inTheater !== false && enemyIds.has(p.ownerId) && !allyIds.has(p.occupiedBy)
    );

    const usedUnitIds = new Set();
    const assignedTargets = new Set();

    // Helper: pick closest unused units whose combined power covers targetNeeded, or null if insufficient
    const selectCoordinatedGroup = (targetProvIdx, minMorale, targetRatio, hardRatio, maxUnits, allowEmpty = false) => {
      const targetProv = simState.provinces[targetProvIdx];
      if (!targetProv || !Array.isArray(targetProv.center)) return null;
      const [tLon, tLat] = targetProv.center;
      const enemyPwr = enemyProvPower.get(targetProvIdx) || 0;
      const alreadyFriendly = friendlyProvPower.get(targetProvIdx) || 0;

      // Skip already well-covered targets
      if (enemyPwr > 0 && alreadyFriendly >= enemyPwr * Math.max(1.25, targetRatio + 0.25)) return null;
      if (enemyPwr <= 0 && !allowEmpty) return null;

      const available = readyLand
        .filter((u) => !usedUnitIds.has(u.id) && (u.morale ?? 100) >= minMorale && (u.provIdx !== targetProvIdx || u.onEdge))
        .map((u) => ({
          u,
          pwr: calcUnitEffectivePower(u, year),
          dist: haversineKm(u.lon, u.lat, tLon, tLat)
        }))
        .sort((a, b) => a.dist - b.dist);

      if (available.length === 0) return null;
      if (enemyPwr <= 0) {
        return [available[0]];
      }

      const maxBudget = Math.min(maxUnits, MAX_TOTAL_AI_PATHS_PER_TICK - aiPathsUsed);
      if (maxBudget <= 0) return null;

      const chosen = [];
      let sumPwr = alreadyFriendly;
      for (const cand of available) {
        if (chosen.length >= maxBudget) break;
        // Skip extremely distant reserves unless we're desperately reinforcing a core battle
        if (cand.dist > 2800 && chosen.length > 0) break;
        chosen.push(cand);
        sumPwr += cand.pwr;
        if (sumPwr >= enemyPwr * targetRatio) break;
      }

      // CRITICAL: Never send weak units into a lopsided slaughter (e.g. 2k vs 20k)
      if (chosen.length === 0 || sumPwr < enemyPwr * hardRatio) return null;
      return chosen;
    };

    const dispatchGroup = (group, targetProvIdx) => {
      let sent = 0;
      for (const item of group) {
        if (aiPathsUsed >= MAX_TOTAL_AI_PATHS_PER_TICK) break;
        const plan = findUnitPath(item.u, targetProvIdx, simState, null);
        aiPathsUsed += 1;
        if (plan.ok && Array.isArray(plan.segments) && plan.segments.length > 0) {
          assignUnitRoute(item.u, plan, { keepCurrentPos: true });
          usedUnitIds.add(item.u.id);
          friendlyProvPower.set(targetProvIdx, (friendlyProvPower.get(targetProvIdx) || 0) + item.pwr);
          sent += 1;
        }
      }
      if (sent > 0) assignedTargets.add(targetProvIdx);
      return sent;
    };

    // Priority 1: Reinforce winnable ongoing allied/own land battles (morale >= 50)
    const battleTargets = activeAlliedLandBattles
      .map((b) => {
        const atkAlly = (b.attacker?.countryIds || []).some((id) => allyIds.has(id));
        const allySide = atkAlly ? b.attacker : b.defender;
        const enemySide = atkAlly ? b.defender : b.attacker;
        const eMor = 0.25 + 0.75 * Math.max(0, Math.min(1, Number(enemySide?.avgMorale ?? 100) / 100));
        const aMor = 0.25 + 0.75 * Math.max(0, Math.min(1, Number(allySide?.avgMorale ?? 100) / 100));
        const eStr = Math.max(enemyProvPower.get(b.provIdx) || 0, Number(enemySide?.strengthExact || 0) * eMor);
        const aStr = Math.max(friendlyProvPower.get(b.provIdx) || 0, Number(allySide?.strengthExact || 0) * aMor);
        enemyProvPower.set(b.provIdx, eStr);
        friendlyProvPower.set(b.provIdx, aStr);
        return { provIdx: b.provIdx, urgency: eStr / Math.max(1, aStr + 0.5) };
      })
      .sort((a, b) => b.urgency - a.urgency);

    for (const bt of battleTargets) {
      if (aiPathsUsed >= MAX_TOTAL_AI_PATHS_PER_TICK) break;
      if (assignedTargets.has(bt.provIdx)) continue;
      const grp = selectCoordinatedGroup(bt.provIdx, MIN_DEFENSE_MORALE, 0.95, 0.72, 3, false);
      if (grp) dispatchGroup(grp, bt.provIdx);
    }

    // Priority 2: Intercept visible enemy invaders inside own/allied territory (morale >= 50)
    const threatenedProvs = [...enemyProvHasInvader.keys()].filter((idx) => !assignedTargets.has(idx));
    threatenedProvs.sort((a, b) => (enemyProvPower.get(b) || 0) - (enemyProvPower.get(a) || 0));
    for (const tpIdx of threatenedProvs) {
      if (aiPathsUsed >= MAX_TOTAL_AI_PATHS_PER_TICK) break;
      const grp = selectCoordinatedGroup(tpIdx, MIN_DEFENSE_MORALE, 0.92, 0.75, 3, false);
      if (grp) dispatchGroup(grp, tpIdx);
    }

    // Priority 3: Advance offensively onto war goals or closest winnable enemy provinces (morale >= 60 ONLY)
    if (aiPathsUsed < MAX_TOTAL_AI_PATHS_PER_TICK && unoccEnemyProvs.length > 0) {
      const refUnit = readyLand.find((u) => !usedUnitIds.has(u.id) && (u.morale ?? 100) >= MIN_OFFENSE_MORALE);
      if (refUnit) {
        const sortedOff = unoccEnemyProvs
          .filter((p) => !assignedTargets.has(p.idx) && Array.isArray(p.center))
          .map((p) => ({
            p,
            isGoal: goalProvIdxs.has(p.idx) ? 1 : 0,
            enemyPwr: enemyProvPower.get(p.idx) || 0,
            dist: haversineKm(refUnit.lon, refUnit.lat, p.center[0], p.center[1])
          }))
          .sort((a, b) => {
            if (b.isGoal !== a.isGoal) return b.isGoal - a.isGoal;
            // Prefer undefended or weaker enemy provinces first when distance is comparable
            const scoreA = a.dist + a.enemyPwr * 32;
            const scoreB = b.dist + b.enemyPwr * 32;
            return scoreA - scoreB;
          });

        for (const cand of sortedOff.slice(0, 6)) {
          if (aiPathsUsed >= MAX_TOTAL_AI_PATHS_PER_TICK) break;
          const isDefended = cand.enemyPwr > 0;
          const grp = selectCoordinatedGroup(
            cand.p.idx,
            MIN_OFFENSE_MORALE,
            isDefended ? 1.24 : 1.0,
            isDefended ? 1.02 : 0.0,
            isDefended ? 4 : 1,
            true
          );
          if (!grp) continue;
          // Double-check real terrain/fort/air viability before committing the offensive
          const viability = evaluateInvasionViability(
            simState,
            actorId,
            cand.p.idx,
            grp.map((item) => item.u)
          );
          if (!viability.viable || (isDefended && viability.tier === 'unfavorable')) continue;
          dispatchGroup(grp, cand.p.idx);
        }
      }
    }

    // Air Support AI: position idle air wings closer to active allied land/naval battles
    if (readyAir.length > 0 && activeAlliedLandBattles.length > 0 && aiPathsUsed < MAX_TOTAL_AI_PATHS_PER_TICK) {
      const topBattle = activeAlliedLandBattles[0];
      const ownAirbases = (simState.provinces || [])
        .filter((p) => p && (p.ownerId === actorId || allyIds.has(p.ownerId)) && Array.isArray(p.center))
        .map((p) => ({
          p,
          distToBattle: haversineKm(p.center[0], p.center[1], topBattle.lon, topBattle.lat)
        }))
        .sort((a, b) => a.distToBattle - b.distToBattle);
      const bestBase = ownAirbases[0];
      if (bestBase) {
        const air = readyAir.find((u) => haversineKm(u.lon, u.lat, topBattle.lon, topBattle.lat) > 950 && u.provIdx !== bestBase.p.idx);
        if (air) {
          aiPathsUsed += 1;
          const plan = findUnitPath(air, bestBase.p.idx, simState, null);
          if (plan.ok && Array.isArray(plan.segments) && plan.segments.length > 0) {
            assignUnitRoute(air, plan, { keepCurrentPos: true });
          }
        }
      }
    }

    // Naval AI: max 1 healthy ship per cycle, avoids sailing blindly into superior enemy fleets
    if (readyNaval.length > 0 && aiPathsUsed < MAX_TOTAL_AI_PATHS_PER_TICK) {
      const coastalTargets = unoccEnemyProvs.filter((p) => isProvinceNavigableCoastal(p.idx));
      for (const ship of readyNaval.slice(0, 1)) {
        if (coastalTargets.length === 0 || aiPathsUsed >= MAX_TOTAL_AI_PATHS_PER_TICK) break;
        const shipPwr = calcUnitEffectivePower(ship, year);
        coastalTargets.sort((a, b) => {
          const da = Array.isArray(a.center) ? haversineKm(ship.lon, ship.lat, a.center[0], a.center[1]) : 99999;
          const db = Array.isArray(b.center) ? haversineKm(ship.lon, ship.lat, b.center[0], b.center[1]) : 99999;
          return da - db;
        });
        for (const tgt of coastalTargets.slice(0, 3)) {
          if (!tgt || tgt.idx === ship.provIdx) continue;
          let localEnemyFleetPwr = 0;
          if (Array.isArray(tgt.center)) {
            for (const en of enemyNaval) {
              if (haversineKm(en.lon, en.lat, tgt.center[0], tgt.center[1]) <= 350) {
                localEnemyFleetPwr += calcUnitEffectivePower(en, year);
              }
            }
          }
          if (localEnemyFleetPwr > 0 && shipPwr < localEnemyFleetPwr * 0.85) continue;
          aiPathsUsed += 1;
          const plan = findUnitPath(ship, tgt.idx, simState, null);
          if (plan.ok && Array.isArray(plan.segments) && plan.segments.length > 0) {
            assignUnitRoute(ship, plan, { keepCurrentPos: true });
            break;
          }
        }
      }
    }
  }
}

function deployRecruitedUnit(job) {
  if (!simState || !job) return null;
  const prov = simState.provinces?.[job.provIdx];
  const owner = simState.countries?.[job.ownerId];
  const def = UNIT_TYPE_MAP[job.unitType];
  if (!prov || !owner || !def) return null;

  if (!Array.isArray(simState.units)) simState.units = [];
  const spec = getUnitEraSpec(def.id, simState.year);
  const totalStrength = Number(job.totalStrength || 0);
  const addedHp = Math.round((def.hpPerBatch || 100) * Math.max(1, job.batchCount || 1));

  const stationStack = job.mergeIntoUnitId
    ? simState.units.find(
        (u) =>
          u &&
          u.id === job.mergeIntoUnitId &&
          u.ownerId === owner.id &&
          u.domain === def.domain &&
          !u.battleId &&
          !u.retreating &&
          !u.evacuating
      )
    : job.autoMergeStation
      ? simState.units.find(
          (u) =>
            u &&
            u.ownerId === owner.id &&
            u.domain === def.domain &&
            u.provIdx === prov.idx &&
            !u.moving &&
            !u.battleId &&
            !u.retreating &&
            !u.evacuating &&
            !u.atSea &&
            !u.embarked
        )
      : null;

  let resultUnitId = null;
  if (stationStack) {
    ensureUnitComposition(stationStack);
    stationStack.composition[def.id] = (stationStack.composition[def.id] || 0) + totalStrength;
    const prevStr = Number(stationStack.strengthExact || stationStack.strength || 0);
    const nextStr = prevStr + totalStrength;
    stationStack.strengthExact = nextStr;
    stationStack.maxStrength = Math.max(Number(stationStack.maxStrength || prevStr) + totalStrength, nextStr);
    stationStack.strength = def.domain === 'land' ? Number(nextStr.toFixed(2)) : Math.max(1, Math.ceil(nextStr - 0.01));
    stationStack.maxHp = Math.round((stationStack.maxHp || 100) + addedHp);
    stationStack.hp = Math.round((stationStack.hp || 100) + addedHp);
    stationStack.morale = Math.round(((stationStack.morale ?? 100) * prevStr + 100 * totalStrength) / Math.max(0.01, nextStr));
    ensureUnitComposition(stationStack);
    ensureUnitCombatFields(stationStack);
    resultUnitId = stationStack.id;
  } else {
    const anchor = def.domain === 'naval' ? getPortAnchorForProvince(prov.idx) : getLandAnchorForProvince(prov.idx);
    const seqNum = simState.units.length + 1;
    const unitName = `${getUnitDisplayName(def.id, simState.year)} #${seqNum}`;
    const newUnit = {
      id: `u_${owner.id}_${Date.now()}_${seqNum}_${prov.idx}`,
      name: unitName,
      ownerId: owner.id,
      type: def.id,
      domain: def.domain,
      provIdx: prov.idx,
      originProvIdx: prov.idx,
      lon: anchor[0],
      lat: anchor[1],
      strength: def.domain === 'land' ? Number(totalStrength.toFixed(2)) : Math.max(1, Math.round(totalStrength)),
      strengthExact: totalStrength,
      maxStrength: totalStrength,
      composition: { [def.id]: totalStrength },
      hp: addedHp,
      maxHp: addedHp,
      morale: 100,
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
      originName: prov.name || prov.id,
      destName: null
    };
    ensureUnitCombatFields(newUnit);
    simState.units.push(newUnit);
    resultUnitId = newUnit.id;
  }

  owner.militaryPower = (owner.militaryPower || 0) + Math.round(spec.attack * 0.45 * Math.max(1, job.batchCount || 1));
  const effLabel = def.domain === 'land'
    ? `${Math.round(totalStrength * 1000).toLocaleString('pt-BR')} tropas`
    : `${Math.round(totalStrength)} ${def.id === 'submarine' ? 'sub.' : def.domain === 'naval' ? 'nav.' : 'av.'}`;
  if (owner.id === simState.playerCountryId) {
    pushEvent('war', `Unidade pronta em ${prov.name}`, `${job.batchCount}× ${spec.name} (${effLabel}) efetivado(s) em ${prov.name}.`);
  }
  return resultUnitId;
}

function stepRecruitmentQueueDaily() {
  if (!Array.isArray(simState?.recruitmentQueue) || simState.recruitmentQueue.length === 0) return;
  const remaining = [];
  for (const job of simState.recruitmentQueue) {
    if (!job) continue;
    const prov = simState.provinces?.[job.provIdx];
    const owner = simState.countries?.[job.ownerId];
    if (!prov || !owner || prov.ownerId !== job.ownerId) {
      // Província perdida durante o treinamento: estorna 50% dos recursos e remove da fila
      if (owner) {
        owner.treasury = (owner.treasury || 0) + Math.round((job.costGold || 0) * 0.5);
        owner.stockpile.armaments = (owner.stockpile.armaments || 0) + Math.round((job.costArm || 0) * 0.5);
        owner.stockpile.steel = (owner.stockpile.steel || 0) + Math.round((job.costSteel || 0) * 0.5);
      }
      if (job.ownerId === simState.playerCountryId && prov) {
        pushEvent('war', `Recrutamento cancelado: ${prov.name}`, `Treinamento de ${job.unitName} interrompido pela perda do controle da província.`);
      }
      continue;
    }
    if (prov.occupiedBy) {
      job.paused = true;
      remaining.push(job);
      continue;
    }
    job.paused = false;
    job.remainingDays = Math.max(0, (Number(job.remainingDays) || 1) - 1);
    if (job.remainingDays <= 0) {
      deployRecruitedUnit(job);
    } else {
      remaining.push(job);
    }
  }
  simState.recruitmentQueue = remaining;
}

function ensureAllProvinceBuildings(state) {
  if (!state || !Array.isArray(state.provinces)) return;
  let hadAnyBarracks = false;
  for (const p of state.provinces) {
    if (!p) continue;
    if (p.barracksLevel > 0) hadAnyBarracks = true;
    ensureProvinceBuildings(p);
    const factoryKinds = ['steel', 'consumer_goods', 'machinery', 'armaments'];
    let factoryTotal = factoryKinds.reduce((sum, kind) => sum + (Number(p.factories?.[kind]) || 0), 0);
    // Normaliza saves antigos para o novo teto absoluto por província.
    for (const kind of ['armaments', 'machinery', 'consumer_goods', 'steel']) {
      if (factoryTotal <= 5) break;
      const cut = Math.min(Number(p.factories?.[kind]) || 0, factoryTotal - 5);
      p.factories[kind] -= cut;
      factoryTotal -= cut;
    }
  }
  // Backfill único para saves anteriores ao sistema de Quartéis/Portos
  if (!hadAnyBarracks) {
    for (const p of state.provinces) {
      if (!p) continue;
      if (p.isCapital) {
        p.barracksLevel = Math.max(p.barracksLevel || 0, (state.year || 1900) >= 1914 ? 2 : 1);
        if (p.coastal) p.portLevel = Math.max(p.portLevel || 0, 1);
      } else if (p.terrain === 'urban') {
        p.barracksLevel = Math.max(p.barracksLevel || 0, 1);
        if (p.coastal) p.portLevel = Math.max(p.portLevel || 0, 1);
      }
    }
    for (const u of state.units || []) {
      const up = state.provinces[u?.provIdx];
      if (!up) continue;
      if (u.domain === 'naval') up.portLevel = Math.max(up.portLevel || 0, 1);
      else up.barracksLevel = Math.max(up.barracksLevel || 0, 1);
    }
  }
  if (!Array.isArray(state.constructionQueue)) state.constructionQueue = [];
}

function completeConstructionProject(job) {
  if (!simState || !job) return;
  const prov = simState.provinces?.[job.provIdx];
  const owner = simState.countries?.[job.ownerId];
  if (!prov || !owner) return;
  ensureProvinceBuildings(prov);
  ensureProvinceOccupationFields(prov);
  const year = simState.year || 1900;

  if (job.kind === 'factory') {
    const k = job.subKind;
    const factoryTotal = Object.values(prov.factories || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
    if (factoryTotal >= 5) return;
    prov.factories[k] = (prov.factories[k] || 0) + 1;
    prov.industrialIndex = (prov.industrialIndex || 0) + 15;
    owner.industrialScore = (owner.industrialScore || 0) + 12;
    if (owner.id === simState.playerCountryId) {
      pushEvent('economy', `Fábrica concluída em ${prov.name}`, `${getFactoryEraName(k, year)} elevada para Nv. ${prov.factories[k]}.`);
    }
  } else if (job.kind === 'infra') {
    prov.infraLevel = (prov.infraLevel || 1) + 1;
    prov.wealth = Number(((prov.wealth || 1) + 0.28).toFixed(2));
    if (owner.id === simState.playerCountryId) {
      pushEvent('economy', `Infraestrutura concluída em ${prov.name}`, `Ferrovias e logística modernizadas para Nv. ${prov.infraLevel}.`);
    }
  } else if (job.kind === 'fort') {
    prov.fortLevel = Math.min(MAX_FORT_LEVEL, (prov.fortLevel || 0) + 1);
    recalculateAllWars(simState);
    if (owner.id === simState.playerCountryId) {
      pushEvent('war', `Forte concluído em ${prov.name}`, `${prov.name} agora possui Fortificação Nv. ${prov.fortLevel}/${MAX_FORT_LEVEL}.`);
    }
  } else if (job.kind === 'barracks') {
    prov.barracksLevel = (prov.barracksLevel || 0) + 1;
    if (owner.id === simState.playerCountryId) {
      pushEvent('war', `Quartel concluído em ${prov.name}`, `Quartel Nv. ${prov.barracksLevel} pronto — recrutamento terrestre/aéreo habilitado e acelerado.`);
    }
  } else if (job.kind === 'port') {
    prov.portLevel = (prov.portLevel || 0) + 1;
    if (owner.id === simState.playerCountryId) {
      pushEvent('war', `Porto concluído em ${prov.name}`, `Porto e Estaleiro Nv. ${prov.portLevel} pronto — construção naval habilitada e acelerada.`);
    }
  }
}

function stepConstructionQueueDaily() {
  if (!Array.isArray(simState?.constructionQueue) || simState.constructionQueue.length === 0) return;
  const remaining = [];
  for (const job of simState.constructionQueue) {
    if (!job) continue;
    const prov = simState.provinces?.[job.provIdx];
    const owner = simState.countries?.[job.ownerId];
    if (!prov || !owner || prov.ownerId !== job.ownerId) {
      if (owner) {
        const refund = Math.round((job.costGold || 0) * 0.5);
        owner.treasury = (owner.treasury || 0) + refund;
        owner.treasuryExact = (owner.treasuryExact ?? owner.treasury) + refund;
      }
      if (job.ownerId === simState.playerCountryId && prov) {
        pushEvent('economy', `Obra interrompida em ${prov.name}`, `${job.label} cancelada pela perda de controle da província (50% estornado).`);
      }
      continue;
    }
    if (prov.occupiedBy) {
      job.paused = true;
      remaining.push(job);
      continue;
    }
    job.paused = false;
    job.remainingDays = Math.max(0, (Number(job.remainingDays) || 1) - 1);
    if (job.remainingDays <= 0) {
      completeConstructionProject(job);
    } else {
      remaining.push(job);
    }
  }
  simState.constructionQueue = remaining;
}

function enqueueConstructionProject(player, prov, kind, subKind, targetLevel, costGold) {
  if (!Array.isArray(simState.constructionQueue)) simState.constructionQueue = [];
  const dup = simState.constructionQueue.find(
    (q) => q && q.provIdx === prov.idx && q.ownerId === player.id && q.kind === kind && (q.subKind || null) === (subKind || null)
  );
  if (dup) {
    return {
      ok: false,
      message: `Já existe obra de ${dup.label} em andamento em ${prov.name} (${dup.remainingDays} d restantes).`
    };
  }
  if ((player.treasury || 0) < costGold) {
    return { ok: false, message: `Tesouro insuficiente (£${costGold} necessários).` };
  }
  const year = simState.year || 1900;
  const totalDays = getBuildingDurationDays(kind, targetLevel, prov.infraLevel || 2);
  const label = getBuildingLabel(kind, subKind, year);
  player.treasury -= costGold;
  player.treasuryExact = (player.treasuryExact ?? player.treasury) - costGold;
  const job = {
    id: `cq_${player.id}_${Date.now()}_${prov.idx}_${kind}_${Math.random().toString(36).slice(2, 5)}`,
    ownerId: player.id,
    provIdx: prov.idx,
    provName: prov.name || prov.id,
    kind,
    subKind: subKind || null,
    label,
    targetLevel,
    totalDays,
    remainingDays: totalDays,
    costGold,
    startedDate: `${String(simState.day || 1).padStart(2, '0')}/${String(simState.month || 1).padStart(2, '0')}/${year}`,
    paused: false
  };
  simState.constructionQueue.push(job);
  pushEvent(kind === 'fort' || kind === 'barracks' || kind === 'port' ? 'war' : 'economy', `Obra iniciada em ${prov.name}`, `${label} Nv. ${targetLevel} em construção (~${totalDays} dias).`);
  return {
    ok: true,
    queued: true,
    projectId: job.id,
    provIdx: prov.idx,
    kind,
    subKind: subKind || null,
    totalDays,
    message: `Obra iniciada: ${label} Nv. ${targetLevel} em ${prov.name} (~${totalDays} d).`
  };
}

function handleAction(action) {
  if (!simState) return { ok: false, message: 'Estado não inicializado.' };
  const player = simState.countries[simState.playerCountryId];

  switch (action.type) {
    case 'BUILD_FACTORY': {
      const prov = simState.provinces[action.provIdx];
      if (!prov || prov.ownerId !== player.id) return { ok: false, message: 'Província não pertence ao seu país.' };
      if (prov.inTheater === false) return { ok: false, message: 'Província fora do mapa desta campanha.' };
      if (prov.occupiedBy) return { ok: false, message: `Não é possível construir em ${prov.name} enquanto ocupada.` };
      const industrialPole = getIndustrialPoleInfo(simState.provinces, prov.idx);
      if (industrialPole?.role !== 'pole') {
        return { ok: false, message: 'Fábricas só podem ser construídas em províncias classificadas como polos industriais.' };
      }
      const kind = action.factoryKind;
      const cur = prov.factories[kind] || 0;
      const factoryTotal = Object.values(prov.factories || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
      const pendingFactoryJobs = (simState.constructionQueue || []).filter((job) => job?.kind === 'factory' && job.provIdx === prov.idx).length;
      if (factoryTotal + pendingFactoryJobs >= 5) {
        return { ok: false, message: 'Limite absoluto de 5 níveis de fábrica por província atingido.' };
      }
      const year = simState.year || 1900;
      const maxLvl = Math.min(5, getMaxFactoryLevelForYear(kind, year, player.civilized === false));
      const eraName = getFactoryEraName(kind, year);
      if (player.civilized === false && (kind === 'machinery' || kind === 'armaments')) {
        return { ok: false, message: 'Nações Não Civilizadas não podem construir indústrias pesadas (Maquinário/Armamentos). Conclua a Ocidentalização primeiro!' };
      }
      if (cur >= maxLvl) {
        return {
          ok: false,
          message: player.civilized === false
            ? 'Limite industrial Nv. 1 para Nações Não Civilizadas. Modernize-se em Decisões!'
            : `Limite de época (${year}) atingido para ${eraName} (Nv. ${maxLvl}). Avance na linha temporal para expandir.`
        };
      }
      const cost = getFactoryBuildCost(cur, player.civilized === false);
      return enqueueConstructionProject(player, prov, 'factory', kind, cur + 1, cost);
    }

    case 'TOGGLE_FACTORY': {
      const prov = simState.provinces[action.provIdx];
      if (!prov || prov.ownerId !== player.id) return { ok: false, message: 'Província não pertence ao seu país.' };
      if (prov.inTheater === false) return { ok: false, message: 'Província fora do mapa desta campanha.' };
      const kind = action.factoryKind;
      const level = Number(prov.factories?.[kind] || 0);
      if (level <= 0) return { ok: false, message: 'Esta linha fabril ainda não existe.' };
      prov.factoryOperations ||= {};
      const open = prov.factoryOperations[kind]?.open !== false;
      prov.factoryOperations[kind] = { ...(prov.factoryOperations[kind] || {}), open: !open };
      return { ok: true, message: `${getFactoryEraName(kind, simState.year || 1900)} em ${prov.name}: ${open ? 'fechada' : 'aberta'}.` };
    }

    case 'UPGRADE_INFRA': {
      const prov = simState.provinces[action.provIdx];
      if (!prov || prov.ownerId !== player.id) return { ok: false, message: 'Província não pertence ao seu país.' };
      if (prov.inTheater === false) return { ok: false, message: 'Província fora do mapa desta campanha.' };
      if (prov.occupiedBy) return { ok: false, message: `Não é possível modernizar ${prov.name} enquanto ocupada.` };
      const year = simState.year || 1900;
      const maxInfra = getMaxInfraForYear(year, player.civilized === false);
      if (prov.infraLevel >= maxInfra) {
        return {
          ok: false,
          message: player.civilized === false
            ? `Limite de infraestrutura Nv. ${maxInfra} para Nações Não Civilizadas.`
            : `Limite de infraestrutura da época (${year}) atingido (Nv. ${maxInfra}/5).`
        };
      }
      const cost = getInfraBuildCost(prov.infraLevel);
      return enqueueConstructionProject(player, prov, 'infra', null, prov.infraLevel + 1, cost);
    }

    case 'BUILD_BARRACKS': {
      const prov = simState.provinces[action.provIdx];
      if (!prov || prov.ownerId !== player.id) return { ok: false, message: 'Província não pertence ao seu país.' };
      if (prov.inTheater === false) return { ok: false, message: 'Província fora do mapa desta campanha.' };
      if (prov.occupiedBy) return { ok: false, message: `Não é possível construir quartel em ${prov.name} enquanto ocupada.` };
      ensureProvinceBuildings(prov);
      const year = simState.year || 1900;
      const maxLvl = getMaxBarracksForYear(year, player.civilized === false);
      if ((prov.barracksLevel || 0) >= maxLvl) {
        return { ok: false, message: `Quartel em ${prov.name} no limite da época (${year}): Nv. ${maxLvl}.` };
      }
      const cost = getBarracksBuildCost(prov.barracksLevel || 0);
      return enqueueConstructionProject(player, prov, 'barracks', null, (prov.barracksLevel || 0) + 1, cost);
    }

    case 'BUILD_PORT': {
      const prov = simState.provinces[action.provIdx];
      if (!prov || prov.ownerId !== player.id) return { ok: false, message: 'Província não pertence ao seu país.' };
      if (prov.inTheater === false) return { ok: false, message: 'Província fora do mapa desta campanha.' };
      if (prov.occupiedBy) return { ok: false, message: `Não é possível construir porto em ${prov.name} enquanto ocupada.` };
      if (!isProvinceNavigableCoastal(prov.idx)) {
        return { ok: false, message: `${prov.name} não possui litoral navegável para porto/estaleiro.` };
      }
      ensureProvinceBuildings(prov);
      const year = simState.year || 1900;
      const maxLvl = getMaxPortForYear(year, player.civilized === false);
      if ((prov.portLevel || 0) >= maxLvl) {
        return { ok: false, message: `Porto em ${prov.name} no limite da época (${year}): Nv. ${maxLvl}.` };
      }
      const cost = getPortBuildCost(prov.portLevel || 0);
      return enqueueConstructionProject(player, prov, 'port', null, (prov.portLevel || 0) + 1, cost);
    }

    case 'CANCEL_CONSTRUCTION': {
      if (!Array.isArray(simState.constructionQueue)) {
        return { ok: false, message: 'Nenhuma obra em andamento.' };
      }
      const idx = simState.constructionQueue.findIndex((q) => q && q.id === action.projectId && q.ownerId === player.id);
      if (idx === -1) return { ok: false, message: 'Obra não encontrada na fila.' };
      const [job] = simState.constructionQueue.splice(idx, 1);
      const refund = Math.round((job.costGold || 0) * 0.8);
      player.treasury = (player.treasury || 0) + refund;
      player.treasuryExact = (player.treasuryExact ?? player.treasury) + refund;
      return {
        ok: true,
        message: `Obra cancelada (${job.label} em ${job.provName}): £${refund} estornados (80%).`
      };
    }

    case 'UPDATE_BUDGET': {
      const gov = GOVERNMENTS[player.government] || GOVERNMENTS.presidential_republic;
      if (typeof action.taxRate === 'number') {
        player.taxRate = Math.max(gov.taxFloor, Math.min(gov.taxCeil, action.taxRate));
      }
      if (typeof action.tariffRate === 'number') {
        player.tariffRate = Math.max(0, Math.min(0.6, action.tariffRate));
      }
      if (typeof action.eduSpend === 'number') player.eduSpend = Math.max(0, Math.min(1, action.eduSpend));
      if (typeof action.milSpend === 'number') player.milSpend = Math.max(0, Math.min(1, action.milSpend));
      if (typeof action.socSpend === 'number') player.socSpend = Math.max(0, Math.min(1, action.socSpend));
      return { ok: true, message: 'Orçamento nacional atualizado.' };
    }

    case 'UPDATE_PROVINCE_TAX': {
      const prov = simState.provinces[action.provIdx];
      if (!prov || prov.ownerId !== player.id) return { ok: false, message: 'Apenas províncias próprias podem ter a alíquota ajustada.' };
      if (prov.inTheater === false) return { ok: false, message: 'Província fora do mapa desta campanha.' };
      const gov = GOVERNMENTS[player.government] || GOVERNMENTS.presidential_republic;
      const nextRate = Number(action.taxRate);
      if (!Number.isFinite(nextRate)) return { ok: false, message: 'Alíquota provincial inválida.' };
      prov.taxRate = Math.max(gov.taxFloor, Math.min(gov.taxCeil, nextRate));
      return { ok: true, message: `Imposto de ${prov.name} ajustado para ${Math.round(prov.taxRate * 100)}%.` };
    }

    case 'PASS_REFORM': {
      const def = REFORMS.find((r) => r.id === action.reformId);
      if (!def) return { ok: false, message: 'Reforma inválida.' };
      const curLvl = player.reforms[def.id] || 0;
      if (curLvl >= def.levels.length - 1) return { ok: false, message: 'Reforma já está no nível máximo.' };
      const cost = Math.round(250 + player.totalPop * def.costPerPop * 0.04);
      if (player.treasury < cost) return { ok: false, message: `Tesouro insuficiente (£${cost} necessários).` };
      player.treasury -= cost;
      player.reforms[def.id] = curLvl + 1;
      for (const p of simState.provinces) {
        if (p && p.inTheater !== false && p.ownerId === player.id) {
          p.militancy = Math.max(0.2, Number((p.militancy - def.militancyRelief * 0.5).toFixed(2)));
          p.literacy = Math.min(99, Number((p.literacy + def.literacyBoost * 8).toFixed(2)));
        }
      }
      if (!player.civilized) {
        player.westernization = Math.min(100, Number(((player.westernization || 0) + 12).toFixed(1)));
        if (player.westernization >= 100) {
          player.civilized = true;
          player.prestige = (player.prestige || 0) + 20;
          player.prestigeExact = player.prestige;
          pushEvent('era', `Civilização Alcançada: ${player.name}!`, `Reformas internas elevaram ${player.name} ao patamar de Nação Civilizada.`);
        }
      }
      pushEvent('politics', `Reforma Aprovada: ${def.name}`, `${player.name} avançou para "${def.levels[curLvl + 1]}".`);
      return { ok: true, message: `Reforma "${def.levels[curLvl + 1]}" promulgada.` };
    }

    case 'CHANGE_GOV': {
      const gov = GOVERNMENTS[action.government];
      if (!gov) return { ok: false, message: 'Regime inválido.' };
      if (player.treasury < 600) return { ok: false, message: 'Necessário £600 para transição institucional.' };
      player.treasury -= 600;
      player.government = gov.id;
      if (action.ideology && IDEOLOGIES.some((i) => i.id === action.ideology)) {
        player.ideology = action.ideology;
      }
      for (const p of simState.provinces) {
        if (p && p.inTheater !== false && p.ownerId === player.id) p.militancy = Math.min(10, Number((p.militancy + 0.8).toFixed(2)));
      }
      pushEvent('politics', `Transição de Regime em ${player.name}`, `Novo sistema adotado: ${gov.name}.`);
      return { ok: true, message: `Governo alterado para ${gov.name}.` };
    }

    case 'DIPLO_ACTION': {
      const target = simState.countries[action.targetId];
      if (!target || target.id === player.id) return { ok: false, message: 'País alvo inválido.' };
      const rel = getRel(player.id, target.id);
      const def = DIPLO_ACTION_DEFS[action.kind];
      if (!def) return { ok: false, message: 'Ação diplomática desconhecida.' };
      if (!Array.isArray(simState.pendingDiploActions)) simState.pendingDiploActions = [];

      // Restrição para colônias/vassalos que não possuem diplomacia externa autônoma
      if (
        player.overlordId &&
        SUBJECT_TYPES[player.subjectType]?.allowOwnDiplo === false &&
        !['demand_independence', 'peace', 'improve', 'trade'].includes(action.kind)
      ) {
        return { ok: false, message: `Como ${SUBJECT_TYPES[player.subjectType].label}, sua diplomacia é controlada por ${simState.countries[player.overlordId]?.name || player.overlordId}. Exija Independência primeiro!` };
      }

      // Evita duplicar missão já em curso para o mesmo alvo e tipo
      const dup = simState.pendingDiploActions.find(
        (m) => m.actorId === player.id && m.targetId === target.id && m.kind === action.kind
      );
      if (dup) {
        return { ok: false, message: `Já existe uma missão de "${def.label}" em curso com ${target.name} (${dup.daysRemaining}d restantes).` };
      }

      const queueMission = (durationDays, extra = {}) => {
        if ((player.diploPoints || 0) < def.dpCost) {
          return { ok: false, message: `Pontos Diplomáticos insuficientes (${def.dpCost} PD necessários; atual: ${Math.floor(player.diploPoints || 0)} PD).` };
        }
        if ((player.treasury || 0) < def.goldCost) {
          return { ok: false, message: `Tesouro insuficiente (£${def.goldCost} necessários).` };
        }
        player.diploPoints = Number(Math.max(0, (player.diploPoints || 0) - def.dpCost).toFixed(2));
        if (def.goldCost > 0) {
          player.treasury -= def.goldCost;
          player.treasuryExact = (player.treasuryExact ?? player.treasury) - def.goldCost;
        }
        simState.pendingDiploActions.push({
          id: `dm_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
          actorId: player.id,
          targetId: target.id,
          kind: action.kind,
          label: extra.label || def.label,
          cbType: extra.cbType || null,
          durationDays,
          daysRemaining: durationDays,
          progress: 0,
          startYear: simState.year,
          startMonth: simState.month,
          startDay: simState.day || 1
        });
        return {
          ok: true,
          message: `Missão iniciada: ${extra.label || def.label} com ${target.name} (${durationDays} dias · -${def.dpCost} PD).`
        };
      };

      const checkInstantCost = () => {
        if ((player.diploPoints || 0) < def.dpCost) {
          return { ok: false, message: `Pontos Diplomáticos insuficientes (${def.dpCost} PD necessários; atual: ${Math.floor(player.diploPoints || 0)} PD).` };
        }
        if ((player.treasury || 0) < def.goldCost) {
          return { ok: false, message: `Tesouro insuficiente (£${def.goldCost} necessários).` };
        }
        player.diploPoints = Number(Math.max(0, (player.diploPoints || 0) - def.dpCost).toFixed(2));
        if (def.goldCost > 0) {
          player.treasury -= def.goldCost;
          player.treasuryExact = (player.treasuryExact ?? player.treasury) - def.goldCost;
        }
        return null;
      };

      switch (action.kind) {
        case 'improve':
        case 'send_gift':
        case 'denounce':
          return queueMission(def.durationDays);

        case 'subsidy':
          if (rel.war) return { ok: false, message: 'Impossível subsidiar um país inimigo.' };
          return queueMission(def.durationDays);

        case 'insult': {
          const err = checkInstantCost();
          if (err) return err;
          rel.relation = Math.max(-200, rel.relation - 45);
          player.infamy = Number(((player.infamy || 0) + def.infamy).toFixed(2));
          if ((rel.pact === 'alliance' || rel.pact === 'defensive') && rel.relation < 0) {
            rel.pact = 'none';
            evictDisallowedUnits();
          }
          pushEvent('diplomacy', `Incidente Diplomático`, `${player.name} emitiu nota hostil contra ${target.name}.`);
          return { ok: true, message: `Insulto diplomático enviado a ${target.name} (-45 relação, -${def.dpCost} PD).` };
        }

        case 'recall_ambassador': {
          if (rel.war) return { ok: false, message: 'As embaixadas já estão fechadas devido à guerra.' };
          const err = checkInstantCost();
          if (err) return err;
          const hadAccess = Boolean(rel.militaryAccess);
          rel.relation = Math.max(-200, rel.relation - 25);
          rel.trade = false;
          rel.researchPact = false;
          rel.militaryAccess = false;
          if (hadAccess) evictDisallowedUnits();
          pushEvent('diplomacy', `Embaixador Chamado`, `${player.name} chamou seu embaixador em ${target.name} e suspendeu acordos bilaterais.`);
          return { ok: true, message: `Embaixador chamado de ${target.name} (-25 relação).` };
        }

        case 'embargo': {
          const err = checkInstantCost();
          if (err) return err;
          rel.embargo = !rel.embargo;
          if (rel.embargo) {
            rel.trade = false;
            rel.researchPact = false;
            player.infamy = Number(((player.infamy || 0) + def.infamy).toFixed(2));
          }
          rel.relation = Math.max(-200, rel.relation - (rel.embargo ? 25 : 0));
          return { ok: true, message: rel.embargo ? `Embargo econômico aplicado a ${target.name}.` : `Embargo suspenso.` };
        }

        case 'trade':
          if (rel.war) return { ok: false, message: 'Impossível firmar comércio em guerra.' };
          if (rel.embargo) return { ok: false, message: 'Suspenda o embargo antes de firmar acordo comercial.' };
          if (rel.trade) {
            rel.trade = false;
            rel.relation = Math.max(-200, rel.relation - 15);
            return { ok: true, message: `Acordo comercial encerrado com ${target.name}.` };
          }
          return queueMission(def.durationDays);

        case 'non_aggression':
          if (rel.war) return { ok: false, message: 'Não é possível firmar pacto durante guerra.' };
          if (rel.pact === 'non_aggression') {
            rel.pact = 'none';
            return { ok: true, message: `Pacto de Não Agressão com ${target.name} encerrado.` };
          }
          if (rel.relation < 15) return { ok: false, message: 'Relação mínima de +15 necessária para Pacto de Não Agressão.' };
          return queueMission(def.durationDays);

        case 'defensive':
          if (rel.war) return { ok: false, message: 'Não é possível firmar pacto durante guerra.' };
          if (rel.pact === 'defensive') {
            rel.pact = 'none';
            evictDisallowedUnits();
            return { ok: true, message: `Pacto Defensivo com ${target.name} encerrado.` };
          }
          if (rel.relation < 45) return { ok: false, message: `Relação mínima de +45 necessária (atual: ${rel.relation}).` };
          return queueMission(def.durationDays);

        case 'alliance':
          if (rel.war) return { ok: false, message: 'Não é possível aliar-se durante guerra.' };
          if (rel.pact === 'alliance') {
            rel.pact = 'none';
            evictDisallowedUnits();
            return { ok: true, message: `Aliança com ${target.name} encerrada.` };
          }
          if (rel.relation < 75) return { ok: false, message: `Relação mínima de +75 necessária (atual: ${rel.relation}).` };
          return queueMission(def.durationDays);

        case 'military_access':
          if (rel.war) return { ok: false, message: 'Impossível conceder acesso militar em guerra.' };
          if (rel.militaryAccess) {
            rel.militaryAccess = false;
            evictDisallowedUnits();
            return { ok: true, message: `Acesso militar revogado de ${target.name}.` };
          }
          if (rel.relation < 30) return { ok: false, message: 'Relação mínima de +30 necessária para Acesso Militar.' };
          return queueMission(def.durationDays);

        case 'research_pact':
          if (rel.war) return { ok: false, message: 'Impossível cooperar cientificamente em guerra.' };
          if (rel.researchPact) {
            rel.researchPact = false;
            return { ok: true, message: `Cooperação científica com ${target.name} encerrada.` };
          }
          if (rel.relation < 50) return { ok: false, message: 'Relação mínima de +50 necessária para Cooperação Científica.' };
          return queueMission(def.durationDays);

        case 'guarantee':
          if (rel.war) return { ok: false, message: 'Impossível garantir independência em guerra.' };
          if (rel.guaranteedBy === player.id) {
            rel.guaranteedBy = null;
            return { ok: true, message: `Garantia de independência sobre ${target.name} retirada.` };
          }
          if (rel.relation < 20) return { ok: false, message: 'Relação mínima de +20 necessária para garantir independência.' };
          return queueMission(def.durationDays);

        case 'sphere':
          if (rel.war) return { ok: false, message: 'Impossível incluir na esfera durante guerra.' };
          if (rel.sphereOwnerId === player.id) {
            rel.sphereOwnerId = null;
            return { ok: true, message: `${target.name} removido da sua Esfera de Influência.` };
          }
          if (!isGreatPower(player.id) && getCountryScore(player) <= getCountryScore(target)) {
            return { ok: false, message: 'Apenas Grandes Potências (ou país superior) podem incluir na esfera.' };
          }
          if (rel.relation < 90) return { ok: false, message: `Relação mínima de +90 necessária para esfera (atual: ${rel.relation}).` };
          return queueMission(def.durationDays);

        case 'invest_influence':
          if (rel.war) return { ok: false, message: 'Não é possível investir influência durante guerra.' };
          if (target.overlordId) return { ok: false, message: `${target.name} já é subordinado de outra potência.` };
          return queueMission(def.durationDays);

        case 'discredit_rival':
        case 'expel_advisors':
          if (rel.war) return { ok: false, message: 'Não é possível operar influência durante guerra.' };
          return queueMission(def.durationDays, { rivalId: action.rivalId || null });

        case 'demand_protectorate':
        case 'demand_vassal':
        case 'colonize_subject': {
          if (rel.war) return { ok: false, message: 'Negocie subjugação pelo Tratado de Paz durante guerra.' };
          if (target.overlordId) return { ok: false, message: `${target.name} já é subordinado de ${simState.countries[target.overlordId]?.name || target.overlordId}.` };
          if (player.civilized === false) return { ok: false, message: 'Nações Não Civilizadas não podem estabelecer protetorados, vassalos ou colônias.' };
          if (getCountryScore(player) <= getCountryScore(target) * 1.15) {
            return { ok: false, message: `Sua pontuação precisa ser superior à de ${target.name} para impor subordinação.` };
          }
          if (action.kind === 'colonize_subject' && target.civilized !== false) {
            return { ok: false, message: 'Apenas nações não civilizadas podem ser transformadas em Colônia diretamente.' };
          }
          return queueMission(def.durationDays);
        }

        case 'integrate_subject': {
          if (target.overlordId !== player.id) return { ok: false, message: `${target.name} não é seu subordinado.` };
          if (rel.war) return { ok: false, message: 'Não é possível integrar subordinado em guerra.' };
          return queueMission(def.durationDays);
        }

        case 'release_subject': {
          if (target.overlordId !== player.id) return { ok: false, message: `${target.name} não é seu subordinado.` };
          const err = checkInstantCost();
          if (err) return err;
          target.overlordId = null;
          target.subjectType = null;
          player.infamy = Number(Math.max(0, (player.infamy || 0) + def.infamy).toFixed(2));
          player.prestige = (player.prestige || 0) + def.prestige;
          player.prestigeExact = (player.prestigeExact ?? player.prestige) + def.prestige;
          recomputeGlobalRankingOnState(simState);
          pushEvent('diplomacy', `Independência Concedida`, `${player.name} libertou ${target.name} (-6.0 infâmia, +6 prestígio).`);
          return { ok: true, message: `${target.name} agora é independente (-6 infâmia)!` };
        }

        case 'demand_independence': {
          if (player.overlordId !== target.id) return { ok: false, message: `${target.name} não é seu suserano.` };
          return queueMission(def.durationDays);
        }

        case 'fund_rebels':
          return queueMission(def.durationDays);

        case 'justify_war': {
          if (rel.war) return { ok: false, message: 'Já estão em guerra.' };
          if (rel.justifiedBy === player.id) return { ok: false, message: `Você já possui Casus Belli contra ${target.name}.` };
          const cbCatalog = getEraCasusBelliCatalog(simState.year || 1900);
          const cbDef = cbCatalog.find((x) => x.id === action.cbType) || cbCatalog[0];
          if (cbDef.requiresPariah && (target.infamy || 0) < 35) {
            return { ok: false, message: 'Guerra de Contenção exige alvo com infâmia ≥ 35 (Pária Internacional).' };
          }
          if (cbDef.requiresUncivOrWeaker && target.civilized !== false && getCountryScore(target) >= getCountryScore(player)) {
            return { ok: false, message: 'Este Casus Belli exige nação não civilizada ou mais fraca.' };
          }
          return queueMission(cbDef.days, { label: `Justificar: ${cbDef.label}`, cbType: cbDef.id });
        }

        case 'revoke_claim':
          if (rel.war) return { ok: false, message: 'Não é possível retirar reivindicação durante a guerra.' };
          if (rel.justifiedBy !== player.id) return { ok: false, message: `Não há Casus Belli ativo contra ${target.name}.` };
          rel.justifiedBy = null;
          rel.cbType = null;
          rel.cbLabel = null;
          rel.relation = Math.min(200, rel.relation + 15);
          player.infamy = Number(Math.max(0, (player.infamy || 0) - 2).toFixed(2));
          pushEvent('diplomacy', `Reivindicação Retirada`, `${player.name} retirou seu Casus Belli contra ${target.name} (-2 infâmia).`);
          return { ok: true, message: `Casus Belli contra ${target.name} retirado (-2 infâmia, +15 relação).` };

        case 'war': {
          if (rel.war) return { ok: false, message: 'Já estão em guerra.' };
          const err = checkInstantCost();
          if (err) return err;
          const hadCB = rel.justifiedBy === player.id;
          const cbType = hadCB ? (rel.cbType || 'territorial_claim') : 'territorial_claim';
          const cbLabel = rel.cbLabel || 'Guerra Não Justificada';
          const readiness = evaluateWarReadiness(simState, player.id);

          let extraNotes = [];
          if (!hadCB) {
            player.infamy = Number(((player.infamy || 0) + 12.0).toFixed(2));
            extraNotes.push('+12 infâmia');
            for (const p of simState.provinces) {
              if (p.ownerId === player.id) {
                p.militancy = Math.min(10, Number((p.militancy + 0.55).toFixed(2)));
              }
            }
          }
          if (!readiness.ready) {
            if (readiness.infamyPenalty > 0) {
              player.infamy = Number(((player.infamy || 0) + readiness.infamyPenalty).toFixed(2));
              extraNotes.push(`+${readiness.infamyPenalty} infâmia`);
            }
            if (readiness.militancyShock > 0) {
              for (const p of simState.provinces) {
                if (p.ownerId === player.id) {
                  p.militancy = Math.min(10, Number((p.militancy + readiness.militancyShock).toFixed(2)));
                }
              }
              extraNotes.push(`+${readiness.militancyShock.toFixed(1)} militância`);
            }
            if (readiness.moralePenalty > 0 && Array.isArray(simState.units)) {
              for (const u of simState.units) {
                if (u.ownerId === player.id) {
                  u.morale = Math.max(18, Math.round((u.morale ?? 80) - readiness.moralePenalty));
                }
              }
              extraNotes.push(`-${readiness.moralePenalty} moral`);
            }
          }
          createOrGetWar(simState, player.id, target.id, {
            cbType,
            cbLabel,
            isCanonical: false,
            autoCallOverlords: true
          });
          const noteSuffix = extraNotes.length ? ` Penalidades: ${extraNotes.join(', ')}.` : '';
          pushEvent(
            'war',
            `Guerra: ${player.name} vs ${target.name}`,
            `${hadCB ? `Motivo: ${cbLabel}.` : 'Guerra sem Casus Belli!'} Prontidão: ${readiness.score}/100 (${readiness.label}).${noteSuffix}`
          );
          detectAndStartClashes(simState, pushEvent);
          recomputeGlobalRankingOnState(simState);
          return {
            ok: true,
            message: `Guerra declarada contra ${target.name} (${hadCB ? cbLabel : 'Sem Casus Belli'}).${noteSuffix}`
          };
        }

        case 'peace': {
          const w = findWarBetween(simState, player.id, target.id);
          if (!w && !rel.war) return { ok: false, message: 'Não há guerra ativa.' };
          const err = checkInstantCost();
          if (err) return err;
          if (w) {
            const res = applyPeaceTreaty(simState, w.id, player.id, ['white_peace'], [], pushEvent, evictDisallowedUnits);
            recomputeGlobalRankingOnState(simState);
            return res;
          }
          rel.war = false;
          rel.warScore = 0;
          rel.relation = -60;
          evictDisallowedUnits();
          pushEvent('diplomacy', `Tratado de Paz`, `${player.name} e ${target.name} encerraram o conflito.`);
          return { ok: true, message: `Paz branca assinada com ${target.name}.` };
        }

        case 'war_reparations': {
          const w = findWarBetween(simState, player.id, target.id);
          if (!w && !rel.war) return { ok: false, message: 'Não há guerra ativa.' };
          const playerScore = rel.a === player.id ? rel.warScore : -rel.warScore;
          if (playerScore < 20) return { ok: false, message: `Necessário placar de guerra ≥ +20% (atual: ${playerScore.toFixed(0)}%).` };
          const err = checkInstantCost();
          if (err) return err;
          if (w) {
            const res = applyPeaceTreaty(simState, w.id, player.id, ['reparations'], [], pushEvent, evictDisallowedUnits, { forceAccept: true });
            recomputeGlobalRankingOnState(simState);
            return res;
          }
          const rep = Math.min(Math.max(400, Math.round((target.treasury || 600) * 0.45)), 1400);
          target.treasury = Math.max(0, (target.treasury || 0) - rep);
          target.treasuryExact = target.treasury;
          player.treasury = (player.treasury || 0) + rep;
          player.treasuryExact = (player.treasuryExact ?? player.treasury) + rep;
          rel.war = false;
          rel.warScore = 0;
          rel.relation = -85;
          evictDisallowedUnits();
          recomputeGlobalRankingOnState(simState);
          pushEvent('diplomacy', `Reparações de Guerra`, `${target.name} pagou £${rep} a ${player.name}.`);
          return { ok: true, message: `Paz assinada com £${rep} em reparações!` };
        }

        case 'demand_province': {
          const w = findWarBetween(simState, player.id, target.id);
          if (!w && !rel.war) return { ok: false, message: 'Não há guerra ativa.' };
          const playerScore = rel.a === player.id ? rel.warScore : -rel.warScore;
          if (playerScore < 35) return { ok: false, message: `Necessário placar de guerra ≥ +35% para anexação (atual: ${playerScore.toFixed(0)}%).` };
          const occupiedTargetProvs = simState.provinces.filter((p) => p && p.inTheater !== false && p.ownerId === target.id && p.occupiedBy === player.id && !p.isCapital);
          if (occupiedTargetProvs.length === 0) {
            return { ok: false, message: `Ocupe ao menos uma província não-capital de ${target.name} para exigi-la em tratado.` };
          }
          const err = checkInstantCost();
          if (err) return err;
          const ceded = occupiedTargetProvs[0];
          if (w) {
            const res = applyPeaceTreaty(simState, w.id, player.id, ['cede_occupied'], [ceded.idx], pushEvent, evictDisallowedUnits, { forceAccept: true });
            recomputeGlobalRankingOnState(simState);
            return res;
          }
          ceded.ownerId = player.id;
          ceded.occupiedBy = null;
          ceded.militancy = Math.min(10, ceded.militancy + 2.0);
          player.infamy = Number(((player.infamy || 0) + def.infamy).toFixed(2));
          rel.war = false;
          rel.warScore = 0;
          rel.relation = -110;
          evictDisallowedUnits();
          recomputeGlobalRankingOnState(simState);
          pushEvent('war', `Cessão Territorial`, `${target.name} cedeu ${ceded.name} a ${player.name}.`);
          return { ok: true, message: `Paz assinada! ${ceded.name} anexada (+${def.infamy} infâmia).` };
        }

        case 'peace_vassal': {
          const w = findWarBetween(simState, player.id, target.id);
          if (!w && !rel.war) return { ok: false, message: 'Não há guerra ativa.' };
          const playerScore = rel.a === player.id ? rel.warScore : -rel.warScore;
          if (playerScore < 45) return { ok: false, message: `Necessário placar de guerra ≥ +45% para subjugar (atual: ${playerScore.toFixed(0)}%).` };
          const err = checkInstantCost();
          if (err) return err;
          const term = target.civilized === false ? 'protectorate' : 'vassalize';
          if (w) {
            const res = applyPeaceTreaty(simState, w.id, player.id, [term], [], pushEvent, evictDisallowedUnits, { forceAccept: true });
            recomputeGlobalRankingOnState(simState);
            return res;
          }
          target.overlordId = player.id;
          target.subjectType = target.civilized === false ? 'protectorate' : 'vassal';
          player.infamy = Number(((player.infamy || 0) + def.infamy).toFixed(2));
          rel.war = false;
          rel.warScore = 0;
          rel.pact = 'alliance';
          rel.trade = true;
          rel.militaryAccess = true;
          rel.guaranteedBy = player.id;
          rel.sphereOwnerId = player.id;
          evictDisallowedUnits();
          recomputeGlobalRankingOnState(simState);
          pushEvent('war', `Subjugação de ${target.name}`, `${target.name} tornou-se ${SUBJECT_TYPES[target.subjectType].label} de ${player.name}.`);
          return { ok: true, message: `${target.name} subjugado como ${SUBJECT_TYPES[target.subjectType].label}!` };
        }

        case 'peace_liberate': {
          const w = findWarBetween(simState, player.id, target.id);
          if (!w && !rel.war) return { ok: false, message: 'Não há guerra ativa.' };
          const playerScore = rel.a === player.id ? rel.warScore : -rel.warScore;
          if (playerScore < 30) return { ok: false, message: `Necessário placar de guerra ≥ +30% (atual: ${playerScore.toFixed(0)}%).` };
          const subs = getSubjectsOf(simState, target.id);
          if (subs.length === 0) return { ok: false, message: `${target.name} não possui subordinados para libertar.` };
          const err = checkInstantCost();
          if (err) return err;
          if (w) {
            const res = applyPeaceTreaty(simState, w.id, player.id, ['liberate_subject'], [], pushEvent, evictDisallowedUnits, { forceAccept: true });
            recomputeGlobalRankingOnState(simState);
            return res;
          }
          const freed = subs[0];
          freed.overlordId = null;
          freed.subjectType = null;
          player.infamy = Number(Math.max(0, (player.infamy || 0) + def.infamy).toFixed(2));
          rel.war = false;
          rel.warScore = 0;
          evictDisallowedUnits();
          recomputeGlobalRankingOnState(simState);
          pushEvent('diplomacy', `Libertação de ${freed.name}`, `${player.name} obrigou ${target.name} a libertar ${freed.name}.`);
          return { ok: true, message: `${freed.name} libertado!` };
        }

        default:
          return { ok: false, message: 'Ação diplomática desconhecida.' };
      }
    }

    case 'CANCEL_DIPLO_MISSION': {
      if (!Array.isArray(simState.pendingDiploActions)) return { ok: false, message: 'Nenhuma missão ativa.' };
      const idx = simState.pendingDiploActions.findIndex((m) => m.id === action.missionId && m.actorId === player.id);
      if (idx < 0) return { ok: false, message: 'Missão não encontrada.' };
      const [removed] = simState.pendingDiploActions.splice(idx, 1);
      return { ok: true, message: `Missão "${removed.label}" cancelada.` };
    }

    case 'ENACT_DECISION': {
      return enactStrategicDecision(simState, action.decisionId, pushEvent);
    }

    case 'CHOOSE_EVENT_OPTION': {
      return applyEventChoice(simState, action.eventId, action.choiceId, getRel, pushEvent, evictDisallowedUnits);
    }

    case 'TRADE_MARKET': {
      const mkt = simState.market[action.resourceId];
      if (!mkt) return { ok: false, message: 'Recurso inválido.' };
      const qty = action.amount || 25;
      const activeCount = Object.values(simState.countries).filter((c) => c.provinceCount > 0).length;
      const priv = getMarketPrestigePrivileges(player, null, activeCount);
      if (action.side === 'buy') {
        const cost = Math.round(mkt.price * qty * priv.importCostMult);
        if (player.treasury < cost) return { ok: false, message: `Tesouro insuficiente (£${cost}).` };
        player.treasury -= cost;
        player.treasuryExact = (player.treasuryExact ?? player.treasury) - cost;
        player.stockpile[mkt.id] = (player.stockpile[mkt.id] || 0) + qty;
        return { ok: true, message: `Comprado ${qty} unid. de ${RESOURCE_MAP[mkt.id].short} por £${cost} (${priv.label}).` };
      } else {
        const avail = player.stockpile[mkt.id] || 0;
        const sellQty = Math.min(avail, qty);
        if (sellQty < 1) return { ok: false, message: 'Estoque insuficiente para venda.' };
        const rev = Math.round(mkt.price * sellQty * priv.exportBonusMult);
        player.stockpile[mkt.id] = avail - sellQty;
        player.treasury += rev;
        player.treasuryExact = (player.treasuryExact ?? player.treasury) + rev;
        return { ok: true, message: `Vendido ${Math.round(sellQty)} unid. de ${RESOURCE_MAP[mkt.id].short} (+£${rev}).` };
      }
    }

    case 'SET_PROVINCE_FOCUS': {
      const prov = simState.provinces[action.provIdx];
      if (!prov || prov.ownerId !== player.id || prov.inTheater === false) return { ok: false, message: 'Província não está disponível nesta campanha.' };
      const focusDef = NATIONAL_FOCUS_MAP[action.focusId];
      if (!focusDef) return { ok: false, message: 'Foco nacional inválido.' };

      const maxFocuses = Math.max(1, Math.min(6, 1 + Math.floor((player.totalPop || 0) / 15000)));
      const activeFocused = simState.provinces.filter((p) => p && p.inTheater !== false && p.ownerId === player.id && p.focus && p.focus.id);
      const alreadyFocusedHere = Boolean(prov.focus && prov.focus.id);

      if (!alreadyFocusedHere && activeFocused.length >= maxFocuses) {
        return {
          ok: false,
          message: `Limite de Focos Nacionais atingido (${activeFocused.length}/${maxFocuses}). Remova um foco existente primeiro.`
        };
      }

      const prevCycles = prov.focus?.id === focusDef.id ? prov.focus.cycles || 0 : 0;
      const prevProgress = prov.focus?.id === focusDef.id ? prov.focus.progress || 0 : 0;
      prov.focus = {
        id: focusDef.id,
        progress: prevProgress,
        cycles: prevCycles
      };
      const evalRes = evaluateProvinceFocus(prov, player);
      if (evalRes) {
        prov.focus.acceptance = evalRes.acceptance;
        prov.focus.speedPerDay = evalRes.speedPerDay;
        prov.focus.blockedReason = evalRes.blockedReason;
        prov.focus.statusLabel = evalRes.statusLabel;
      }

      pushEvent(
        'politics',
        `Foco Nacional em ${prov.name}`,
        `${focusDef.name} direcionado para ${prov.name} (Aceitação ${prov.focus.acceptance ?? 0}% · ${prov.focus.statusLabel || ''}).`
      );

      if (evalRes && evalRes.speedPerDay === 0) {
        return {
          ok: true,
          message: `Foco aplicado em ${prov.name}, porém estagnado: ${evalRes.blockedReason}`
        };
      }
      return {
        ok: true,
        message: `Foco "${focusDef.short}" ativo em ${prov.name} (Aceitação ${prov.focus.acceptance ?? 0}%).`
      };
    }

    case 'CLEAR_PROVINCE_FOCUS': {
      const prov = simState.provinces[action.provIdx];
      if (!prov || prov.ownerId !== player.id) return { ok: false, message: 'Província não pertence ao seu país.' };
      prov.focus = null;
      return { ok: true, message: `Foco removido de ${prov.name}.` };
    }

    case 'SWITCH_COUNTRY': {
      if (!simState.countries[action.countryId]) return { ok: false, message: 'País inválido.' };
      simState.playerCountryId = action.countryId;
      pushEvent('era', `Mudança de Comando`, `Agora você conduz ${simState.countries[action.countryId].name}.`);
      return { ok: true, message: `Controlando agora: ${simState.countries[action.countryId].name}.` };
    }

    case 'RECRUIT_UNIT': {
      const prov = simState.provinces[action.provIdx];
      const def = UNIT_TYPE_MAP[action.unitType];
      if (!prov || prov.ownerId !== player.id) return { ok: false, message: 'Província não pertence ao seu país.' };
      if (prov.inTheater === false) return { ok: false, message: 'Província fora do mapa desta campanha.' };
      if (!def) return { ok: false, message: 'Tipo de unidade inválido.' };
      if (prov.occupiedBy) return { ok: false, message: `Não é possível recrutar em ${prov.name} enquanto ocupada.` };
      if (!isUnitUnlocked(def.id, simState.year)) {
        return {
          ok: false,
          message: `Unidade anacrônica: ${getUnitDisplayName(def.id, def.unlockYear)} só será desbloqueada em ${def.unlockYear}.`
        };
      }
      if (
        player.civilized === false &&
        ['tank', 'battleship', 'submarine', 'carrier', 'fighter', 'bomber'].includes(def.id)
      ) {
        return {
          ok: false,
          message: `Nações Não Civilizadas não operam ${getUnitDisplayName(def.id, simState.year)}. Conclua a Ocidentalização em Decisões!`
        };
      }
      ensureProvinceBuildings(prov);
      if (def.domain === 'naval') {
        if (!isProvinceNavigableCoastal(prov.idx)) {
          return { ok: false, message: `Navios não podem ser construídos em ${prov.name}: província sem litoral navegável.` };
        }
        if ((prov.portLevel || 0) < 1) {
          return { ok: false, message: `Construa um Porto e Estaleiro (Nv. 1+) em ${prov.name} antes de produzir navios.` };
        }
      } else if ((prov.barracksLevel || 0) < 1) {
        return { ok: false, message: `Construa um Quartel (Nv. 1+) em ${prov.name} antes de recrutar unidades.` };
      }

      const batch = getUnitBatchSize(def.id);
      const reservePerBatch = getUnitReserveCostK(def.id, batch);
      const resInfo = getProvinceReserveInfo(simState, prov.idx);
      const maxByReserve = reservePerBatch > 0 ? Math.floor((resInfo.availableK + 1e-6) / reservePerBatch) : 999;
      const maxByGold = def.cost > 0 ? Math.floor((player.treasury || 0) / def.cost) : 999;
      const maxByArm = def.armaments > 0 ? Math.floor((player.stockpile.armaments || 0) / def.armaments) : 999;
      const maxBySteel = def.steel > 0 ? Math.floor((player.stockpile.steel || 0) / def.steel) : 999;

      const requestedRaw = action.count === 'max' ? 9999 : Math.max(1, Math.floor(Number(action.count || 1)));
      const maxPossible = Math.min(maxByReserve, maxByGold, maxByArm, maxBySteel);
      const count = action.count === 'max' ? maxPossible : Math.min(requestedRaw, maxPossible);

      if (count <= 0) {
        if (maxByReserve <= 0) {
          const needTxt = def.domain === 'land'
            ? `${Math.round(reservePerBatch * 1000).toLocaleString('pt-BR')} reservistas`
            : `${Math.round(reservePerBatch * 1000).toLocaleString('pt-BR')} tripulantes`;
          return {
            ok: false,
            message: `Reservistas insuficientes em ${prov.name}: ${resInfo.availableTroops.toLocaleString('pt-BR')} disp. (necessário: ${needTxt}).`
          };
        }
        if (maxByGold <= 0) return { ok: false, message: `Tesouro insuficiente (necessário £${def.cost}).` };
        if (maxByArm <= 0) return { ok: false, message: `Armamentos insuficientes (${def.armaments} unid. necessárias).` };
        return { ok: false, message: `Aço insuficiente (${def.steel} unid. necessárias).` };
      }

      const totalCost = def.cost * count;
      const totalArm = def.armaments * count;
      const totalSteel = def.steel * count;
      const totalStrength = Number((batch * count).toFixed(4));
      const spec = getUnitEraSpec(def.id, simState.year);
      const facLvl = def.domain === 'naval' ? (prov.portLevel || 1) : (prov.barracksLevel || 1);
      const totalDays = getUnitRecruitDays(def.id, count, prov.infraLevel || 2, facLvl);

      player.treasury -= totalCost;
      player.stockpile.armaments -= totalArm;
      player.stockpile.steel -= totalSteel;

      if (!Array.isArray(simState.recruitmentQueue)) simState.recruitmentQueue = [];
      const job = {
        id: `rq_${player.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: player.id,
        provIdx: prov.idx,
        provName: prov.name || prov.id,
        unitType: def.id,
        unitName: spec.name,
        domain: def.domain,
        batchCount: count,
        totalStrength,
        totalDays,
        remainingDays: totalDays,
        costGold: totalCost,
        costArm: totalArm,
        costSteel: totalSteel,
        startedDate: `${String(simState.day || 1).padStart(2, '0')}/${String(simState.month || 1).padStart(2, '0')}/${simState.year}`,
        mergeIntoUnitId: action.mergeIntoUnitId || null,
        autoMergeStation: true,
        paused: false
      };
      simState.recruitmentQueue.push(job);

      const effLabel = def.domain === 'land'
        ? `${Math.round(totalStrength * 1000).toLocaleString('pt-BR')} tropas`
        : `${Math.round(totalStrength)} ${def.id === 'submarine' ? 'sub.' : def.domain === 'naval' ? 'nav.' : 'av.'}`;
      pushEvent('war', `Na fila em ${prov.name}`, `${count}× ${spec.name} (${effLabel}) em treinamento (~${totalDays} dias).`);
      return {
        ok: true,
        message: `${count}× ${spec.name} (${effLabel}) adicionado à fila em ${prov.name} (~${totalDays}d).`,
        queueId: job.id,
        recruitedBatches: count
      };
    }

    case 'MASS_RECRUIT': {
      const def = UNIT_TYPE_MAP[action.unitType || 'infantry'];
      if (!def) return { ok: false, message: 'Tipo de unidade inválido.' };
      if (!isUnitUnlocked(def.id, simState.year)) {
        return { ok: false, message: `${getUnitDisplayName(def.id, def.unlockYear)} só será desbloqueada em ${def.unlockYear}.` };
      }
      if (
        player.civilized === false &&
        ['tank', 'battleship', 'submarine', 'carrier', 'fighter', 'bomber'].includes(def.id)
      ) {
        return { ok: false, message: `Nações Não Civilizadas não operam ${getUnitDisplayName(def.id, simState.year)}.` };
      }

      const batch = getUnitBatchSize(def.id);
      const reservePerBatch = getUnitReserveCostK(def.id, batch);
      const eligibleProvs = simState.provinces
        .filter((p) => {
          if (!p || p.inTheater === false || p.ownerId !== player.id || p.occupiedBy) return false;
          ensureProvinceBuildings(p);
          if (def.domain === 'naval') return isProvinceNavigableCoastal(p.idx) && (p.portLevel || 0) >= 1;
          return (p.barracksLevel || 0) >= 1;
        })
        .map((p) => ({ prov: p, info: getProvinceReserveInfo(simState, p.idx) }))
        .filter((x) => x.info.availableK + 1e-6 >= reservePerBatch)
        .sort((a, b) => b.info.availableK - a.info.availableK);

      if (eligibleProvs.length === 0) {
        const reqLabel = def.domain === 'naval' ? 'Porto (Nv. 1+)' : 'Quartel (Nv. 1+)';
        return { ok: false, message: `Nenhuma província livre possui ${reqLabel} e reservistas suficientes para ${getUnitDisplayName(def.id, simState.year)}.` };
      }

      if (!Array.isArray(simState.recruitmentQueue)) simState.recruitmentQueue = [];
      const spec = getUnitEraSpec(def.id, simState.year);
      let totalBatches = 0;
      let totalCost = 0;
      let provCount = 0;
      let maxDays = 0;

      for (const item of eligibleProvs) {
        const prov = item.prov;
        const maxByReserve = Math.floor((item.info.availableK + 1e-6) / reservePerBatch);
        const maxByGold = def.cost > 0 ? Math.floor((player.treasury || 0) / def.cost) : 999;
        const maxByArm = def.armaments > 0 ? Math.floor((player.stockpile.armaments || 0) / def.armaments) : 999;
        const maxBySteel = def.steel > 0 ? Math.floor((player.stockpile.steel || 0) / def.steel) : 999;
        const count = Math.min(maxByReserve, maxByGold, maxByArm, maxBySteel);
        if (count <= 0) break;

        const cost = def.cost * count;
        const arm = def.armaments * count;
        const steel = def.steel * count;
        const uStr = Number((batch * count).toFixed(4));
        const facLvl = def.domain === 'naval' ? (prov.portLevel || 1) : (prov.barracksLevel || 1);
        const totalDays = getUnitRecruitDays(def.id, count, prov.infraLevel || 2, facLvl);
        if (totalDays > maxDays) maxDays = totalDays;

        player.treasury -= cost;
        player.stockpile.armaments -= arm;
        player.stockpile.steel -= steel;

        simState.recruitmentQueue.push({
          id: `rq_${player.id}_${Date.now()}_${prov.idx}_${Math.random().toString(36).slice(2, 5)}`,
          ownerId: player.id,
          provIdx: prov.idx,
          provName: prov.name || prov.id,
          unitType: def.id,
          unitName: spec.name,
          domain: def.domain,
          batchCount: count,
          totalStrength: uStr,
          totalDays,
          remainingDays: totalDays,
          costGold: cost,
          costArm: arm,
          costSteel: steel,
          startedDate: `${String(simState.day || 1).padStart(2, '0')}/${String(simState.month || 1).padStart(2, '0')}/${simState.year}`,
          mergeIntoUnitId: null,
          autoMergeStation: true,
          paused: false
        });

        totalBatches += count;
        totalCost += cost;
        provCount += 1;
      }

      if (totalBatches <= 0) {
        return {
          ok: false,
          message: `Recursos insuficientes para mobilização em massa (precisa £${def.cost}, ${def.armaments} unid. arm. e ${def.steel} unid. aço por lote).`
        };
      }

      const totalAmt = totalBatches * batch;
      const amtLabel = def.domain === 'land'
        ? `${Math.round(totalAmt * 1000).toLocaleString('pt-BR')} tropas`
        : `${Math.round(totalAmt)} ${def.id === 'submarine' ? 'sub.' : def.domain === 'naval' ? 'nav.' : 'av.'}`;
      pushEvent('war', `Mobilização em Massa (${provCount} prov.)`, `${totalBatches}× ${spec.name} (${amtLabel}) na fila de recrutamento por £${totalCost.toLocaleString('pt-BR')} (até ~${maxDays}d).`);
      return {
        ok: true,
        message: `Mobilização em Massa: ${totalBatches}× ${spec.name} (${amtLabel}) em ${provCount} província(s) na fila (até ~${maxDays}d)!`,
        recruitedBatches: totalBatches,
        provCount,
        totalCost
      };
    }

    case 'CANCEL_RECRUIT': {
      if (!Array.isArray(simState.recruitmentQueue)) {
        return { ok: false, message: 'Fila de recrutamento vazia.' };
      }
      const idx = simState.recruitmentQueue.findIndex((q) => q && q.id === action.queueId && q.ownerId === player.id);
      if (idx === -1) return { ok: false, message: 'Ordem de recrutamento não encontrada.' };
      const [job] = simState.recruitmentQueue.splice(idx, 1);
      const refundGold = Math.round((job.costGold || 0) * 0.8);
      const refundArm = Math.round((job.costArm || 0) * 0.8);
      const refundSteel = Math.round((job.costSteel || 0) * 0.8);
      player.treasury = (player.treasury || 0) + refundGold;
      player.stockpile.armaments = (player.stockpile.armaments || 0) + refundArm;
      player.stockpile.steel = (player.stockpile.steel || 0) + refundSteel;
      return {
        ok: true,
        message: `Recrutamento cancelado em ${job.provName}: £${refundGold} e 80% dos materiais estornados.`
      };
    }

    case 'MERGE_UNITS': {
      const ids = Array.isArray(action.unitIds) ? [...new Set(action.unitIds)] : [];
      if (ids.length < 2) return { ok: false, message: 'Selecione ao menos 2 unidades para agrupar.' };
      const units = ids
        .map((id) => (simState.units || []).find((u) => u && u.id === id))
        .filter((u) => u && u.ownerId === player.id);
      if (units.length < 2) return { ok: false, message: 'Unidades inválidas para agrupamento.' };

      const lead = units[0];
      const domain = lead.domain;
      const maxDist = domain === 'land' ? 55 : 95;
      for (const u of units) {
        ensureUnitCombatFields(u);
        if (u.domain !== domain) return { ok: false, message: 'Só é possível agrupar unidades do mesmo domínio (Terra, Mar ou Ar).' };
        if (u.battleId) return { ok: false, message: `${u.name} está em combate e não pode ser agrupada agora.` };
        if (u.retreating || u.evacuating) return { ok: false, message: `${u.name} está em retirada/evacuação.` };
        if (Boolean(u.embarked) !== Boolean(lead.embarked)) {
          return { ok: false, message: 'Não é possível misturar unidades embarcadas e em terra.' };
        }
        const sameProv = u.provIdx !== null && u.provIdx !== undefined && u.provIdx === lead.provIdx;
        const dist = haversineKm(lead.lon, lead.lat, u.lon, u.lat);
        if (!sameProv && dist > maxDist) {
          return { ok: false, message: `${u.name} está muito distante de ${lead.name} para agrupar (${Math.round(dist)} km).` };
        }
      }

      const mergedComp = {};
      let totalStr = 0;
      let totalMaxStr = 0;
      let totalMaxHp = 0;
      let totalHp = 0;
      let moraleSum = 0;

      for (const u of units) {
        const comp = ensureUnitComposition(u);
        const uStr = Math.max(0, Number(u.strengthExact || u.strength || 0));
        for (const [tId, val] of Object.entries(comp)) {
          mergedComp[tId] = (mergedComp[tId] || 0) + Number(val || 0);
        }
        totalStr += uStr;
        totalMaxStr += Math.max(uStr, Number(u.maxStrength || uStr));
        totalMaxHp += Math.max(10, Number(u.maxHp || 100));
        totalHp += Math.max(0, Number(u.hp ?? u.maxHp ?? 100));
        moraleSum += (u.morale ?? 100) * Math.max(0.05, uStr);
      }

      lead.composition = mergedComp;
      lead.strengthExact = Number(totalStr.toFixed(4));
      lead.maxStrength = Number(totalMaxStr.toFixed(4));
      lead.strength = domain === 'land' ? Number(totalStr.toFixed(2)) : Math.max(1, Math.ceil(totalStr - 0.01));
      lead.maxHp = Math.round(totalMaxHp);
      lead.hp = Math.min(lead.maxHp, Math.round(totalHp));
      lead.morale = Math.max(1, Math.min(100, Math.round(moraleSum / Math.max(0.05, totalStr))));
      ensureUnitComposition(lead);
      ensureUnitCombatFields(lead);

      const removeSet = new Set(units.slice(1).map((u) => u.id));
      simState.units = simState.units.filter((u) => u && !removeSet.has(u.id));

      const stats = computeUnitStats(lead, simState.year || 1900);
      const bonusTxt = stats.combinedBonus?.damagePct > 0
        ? ` · Bônus ${stats.combinedBonus.label}: +${stats.combinedBonus.damagePct}% dano / +${stats.combinedBonus.efficiencyPct}% efic.`
        : '';
      return {
        ok: true,
        unitId: lead.id,
        message: `${units.length} formações unidas em ${lead.name}${bonusTxt}!`
      };
    }

    case 'SPLIT_UNIT': {
      const unit = (simState.units || []).find((u) => u && u.id === action.unitId);
      if (!unit || unit.ownerId !== player.id) return { ok: false, message: 'Unidade inválida.' };
      ensureUnitCombatFields(unit);
      if (unit.battleId) return { ok: false, message: 'Unidade em combate não pode ser dividida.' };
      if (unit.retreating || unit.evacuating) return { ok: false, message: 'Unidade em retirada não pode ser dividida.' };

      const comp = ensureUnitComposition(unit);
      const entries = Object.entries(comp).filter(([, v]) => Number(v || 0) > 0.01);
      const splitComp = {};
      const keepComp = { ...comp };

      if (action.mode === 'auto' && entries.length > 1) {
        // Automático: destaca o tipo com menor presença relativa, preservando a formação principal.
        entries.sort((a, b) => (a[1] / getUnitBatchSize(a[0])) - (b[1] / getUnitBatchSize(b[0])));
        const [tId, val] = entries[0];
        splitComp[tId] = Number(val);
        delete keepComp[tId];
      } else if (action.typeId && comp[action.typeId]) {
        const tId = action.typeId;
        const avail = Number(comp[tId] || 0);
        const batch = getUnitBatchSize(tId);
        const requested = Number(action.amount || 0);
        let take = requested > 0 ? Math.min(avail, requested) : (entries.length > 1 ? avail : avail / 2);
        if (entries.length === 1 && avail - take < 0.05) {
          if (avail < batch * 2 - 0.01 && avail < 0.8) {
            return { ok: false, message: 'Esta unidade já está no tamanho mínimo e não pode ser dividida.' };
          }
          take = avail / 2;
        }
        if (take <= 0.02) return { ok: false, message: 'Quantidade insuficiente para separar.' };
        splitComp[tId] = Number(take.toFixed(4));
        const rem = Number((avail - take).toFixed(4));
        if (rem <= 0.02) delete keepComp[tId];
        else keepComp[tId] = rem;
      } else if (entries.length > 1) {
        // Separa o menor componente da formação mista
        entries.sort((a, b) => (a[1] / getUnitBatchSize(a[0])) - (b[1] / getUnitBatchSize(b[0])));
        const [tId, val] = entries[0];
        splitComp[tId] = val;
        delete keepComp[tId];
      } else {
        // Divide unidade homogênea ao meio
        const [tId, val] = entries[0];
        const batch = getUnitBatchSize(tId);
        if (unit.domain === 'land' && val < Math.max(0.5, batch)) {
          return { ok: false, message: `Tamanho mínimo atingido (${Math.round(val * 1000).toLocaleString('pt-BR')} tropas).` };
        }
        if (unit.domain !== 'land' && val < 2) {
          return { ok: false, message: 'Unidade com apenas 1 efetivo não pode ser dividida.' };
        }
        const half = unit.domain === 'land' ? Number((val / 2).toFixed(2)) : Math.floor(val / 2);
        if (half <= 0.05 || val - half <= 0.05) {
          return { ok: false, message: 'Não há efetivo suficiente para dividir esta unidade.' };
        }
        splitComp[tId] = half;
        keepComp[tId] = Number((val - half).toFixed(4));
      }

      if (Object.keys(keepComp).length === 0 || Object.keys(splitComp).length === 0) {
        return { ok: false, message: 'A divisão deixaria uma das formações vazia.' };
      }

      const prevStr = Math.max(0.01, Number(unit.strengthExact || unit.strength || 1));
      const prevMaxStr = Math.max(prevStr, Number(unit.maxStrength || prevStr));
      const ratioMax = prevMaxStr / prevStr;
      const splitStr = Object.values(splitComp).reduce((s, v) => s + v, 0);
      const keepStr = Object.values(keepComp).reduce((s, v) => s + v, 0);

      const calcHpFor = (c) => {
        let h = 0;
        for (const [k, v] of Object.entries(c)) {
          h += (UNIT_TYPE_MAP[k]?.hpPerBatch || 100) * (v / Math.max(0.05, getUnitBatchSize(k)));
        }
        return Math.max(10, Math.round(h * Math.max(1, ratioMax)));
      };

      const keepMaxHp = calcHpFor(keepComp);
      const splitMaxHp = calcHpFor(splitComp);
      const hpRatio = unit.maxHp > 0 ? Math.max(0, Math.min(1, (unit.hp ?? unit.maxHp) / unit.maxHp)) : 1;

      unit.composition = keepComp;
      unit.strengthExact = Number(keepStr.toFixed(4));
      unit.maxStrength = Number((keepStr * ratioMax).toFixed(4));
      unit.strength = unit.domain === 'land' ? Number(keepStr.toFixed(2)) : Math.max(1, Math.ceil(keepStr - 0.01));
      unit.maxHp = keepMaxHp;
      unit.hp = Math.max(1, Math.round(keepMaxHp * hpRatio));
      ensureUnitComposition(unit);
      ensureUnitCombatFields(unit);

      const seqNum = simState.units.length + 1;
      const domType = Object.entries(splitComp).sort((a, b) => (b[1] / getUnitBatchSize(b[0])) - (a[1] / getUnitBatchSize(a[0])))[0][0];
      const newUnit = {
        id: `u_${player.id}_s_${Date.now()}_${seqNum}`,
        name: `${getUnitDisplayName(domType, simState.year)} #${seqNum}`,
        ownerId: player.id,
        type: domType,
        domain: unit.domain,
        provIdx: unit.provIdx,
        originProvIdx: unit.originProvIdx ?? unit.provIdx,
        lon: unit.lon,
        lat: unit.lat,
        strength: unit.domain === 'land' ? Number(splitStr.toFixed(2)) : Math.max(1, Math.ceil(splitStr - 0.01)),
        strengthExact: Number(splitStr.toFixed(4)),
        maxStrength: Number((splitStr * ratioMax).toFixed(4)),
        composition: splitComp,
        hp: Math.max(1, Math.round(splitMaxHp * hpRatio)),
        maxHp: splitMaxHp,
        morale: unit.morale,
        maxMorale: unit.maxMorale || 100,
        battleId: null,
        retreating: false,
        retreatGraceDays: 0,
        lastBattleId: null,
        resumeOrder: null,
        onEdge: unit.onEdge || null,
        atSea: Boolean(unit.atSea),
        embarked: Boolean(unit.embarked),
        moving: false,
        destProvIdx: null,
        route: null,
        segIdx: 0,
        segProgressKm: 0,
        remainingKm: 0,
        totalKm: 0,
        etaDays: 0,
        originName: unit.originName || 'Base',
        destName: null
      };
      ensureUnitComposition(newUnit);
      ensureUnitCombatFields(newUnit);
      simState.units.push(newUnit);

      return {
        ok: true,
        unitId: newUnit.id,
        message: `${action.mode === 'auto' ? 'Divisão automática por tipo' : 'Formação separada'}: ${newUnit.name} destacada de ${unit.name}.`
      };
    }

    case 'DISBAND_UNIT': {
      const unit = (simState.units || []).find((u) => u && u.id === action.unitId);
      if (!unit || unit.ownerId !== player.id) return { ok: false, message: 'Unidade inválida.' };
      if (unit.battleId) return { ok: false, message: 'Não é possível dissolver uma unidade em combate.' };

      const comp = ensureUnitComposition(unit);
      const refundRate = unit.retreating ? 0.25 : 0.4;
      let armRefund = 0;
      let steelRefund = 0;
      let reserveReturnedK = 0;
      for (const [tId, val] of Object.entries(comp)) {
        const def = UNIT_TYPE_MAP[tId];
        if (!def) continue;
        const batch = Math.max(0.05, getUnitBatchSize(tId));
        const batches = Math.max(0, Number(val || 0)) / batch;
        armRefund += (def.armaments || 0) * batches * refundRate;
        steelRefund += (def.steel || 0) * batches * refundRate;
        reserveReturnedK += getUnitReserveCostK(tId, val);
      }

      player.stockpile.armaments = Number(((player.stockpile.armaments || 0) + armRefund).toFixed(1));
      player.stockpile.steel = Number(((player.stockpile.steel || 0) + steelRefund).toFixed(1));
      simState.units = (simState.units || []).filter((u) => u && u.id !== unit.id);

      const retTroops = Math.round(reserveReturnedK * 1000).toLocaleString('pt-BR');
      const originProv = simState.provinces[unit.originProvIdx ?? unit.provIdx];
      const provTxt = originProv ? ` à reserva de ${originProv.name}` : ' à reserva';
      return {
        ok: true,
        message: `${unit.name} dissolvida: ${retTroops} reservistas devolvidos${provTxt} (+${armRefund.toFixed(1)} arm., +${steelRefund.toFixed(1)} aço).`
      };
    }

    case 'ASSIGN_AIR_SUPPORT': {
      const air = (simState.units || []).find((u) => u && u.id === action.airUnitId);
      const target = (simState.units || []).find((u) => u && u.id === action.targetUnitId);
      if (!air || air.ownerId !== player.id || air.domain !== 'air') {
        return { ok: false, message: 'Selecione uma unidade aérea própria válida.' };
      }
      if (!target || target.ownerId !== player.id || !['land', 'naval'].includes(target.domain)) {
        return { ok: false, message: 'A aeronave só pode apoiar uma unidade terrestre ou naval própria.' };
      }
      if (air.id === target.id || air.battleId || air.retreating || air.evacuating) {
        return { ok: false, message: 'A aeronave está indisponível para alocação neste momento.' };
      }
      if (target.battleId && target.battleId !== air.battleId) {
        // A aeronave pode ser alocada a uma unidade já em combate; continua sendo um apoio separado.
      }
      air.supportTargetId = target.id;
      return { ok: true, message: `${air.name} alocada como apoio de ${target.name}. A unidade aérea continua separada.` };
    }

    case 'CLEAR_AIR_SUPPORT': {
      const air = (simState.units || []).find((u) => u && u.id === action.airUnitId);
      if (!air || air.ownerId !== player.id || air.domain !== 'air') {
        return { ok: false, message: 'Unidade aérea inválida.' };
      }
      air.supportTargetId = null;
      return { ok: true, message: `${air.name} deixou de estar alocada a uma unidade terrestre/naval.` };
    }

    case 'MOVE_UNIT': {
      const reqIds = Array.isArray(action.unitIds) && action.unitIds.length > 0
        ? Array.from(new Set(action.unitIds))
        : action.unitId
          ? [action.unitId]
          : [];
      if (reqIds.length === 0) {
        return { ok: false, message: 'Nenhuma unidade selecionada.' };
      }

      const hasProv = action.destProvIdx !== null && action.destProvIdx !== undefined;
      const destProv = hasProv ? simState.provinces[action.destProvIdx] : null;
      if (hasProv && (!destProv || destProv.inTheater === false)) return { ok: false, message: 'Província de destino fora do mapa desta campanha.' };

      const moved = [];
      let blockedCombat = 0;
      let blockedRetreat = 0;
      let firstFailReason = null;

      for (const id of reqIds) {
        const unit = (simState.units || []).find((u) => u && u.id === id);
        if (!unit || unit.ownerId !== player.id) continue;
        ensureUnitCombatFields(unit);
        if (unit.battleId) {
          blockedCombat += 1;
          continue;
        }
        if (unit.retreating || unit.evacuating) {
          blockedRetreat += 1;
          continue;
        }
        const hint = action.visualHints?.[unit.id];
        if (
          hint &&
          unit.moving &&
          Array.isArray(unit.route) &&
          unit.route.length > 0 &&
          (hint.routeId === undefined || hint.routeId === (unit.routeId || 0)) &&
          Number.isInteger(hint.segIdx) &&
          hint.segIdx >= 0 &&
          hint.segIdx < unit.route.length &&
          Number.isFinite(hint.segProgressKm)
        ) {
          const seg = unit.route[hint.segIdx];
          const segDist = Math.max(0.01, seg?.distKm || 1);
          const clampedProg = Math.max(0, Math.min(segDist, hint.segProgressKm));
          let unitKm = unit.segProgressKm || 0;
          for (let s = 0; s < (unit.segIdx || 0) && s < unit.route.length; s++) {
            unitKm += unit.route[s].distKm || 0;
          }
          let hintKm = clampedProg;
          for (let s = 0; s < hint.segIdx; s++) {
            hintKm += unit.route[s].distKm || 0;
          }
          const maxSlipKm = Math.max(45, (seg.speedKmDay || 60) * 1.9);
          if (hintKm <= unitKm + 4 && unitKm - hintKm <= maxSlipKm) {
            const frac = clampedProg / segDist;
            const [hLon, hLat] = interpolateRouteMercator(seg.fromLon, seg.fromLat, seg.toLon, seg.toLat, frac);
            unit.segIdx = hint.segIdx;
            unit.segProgressKm = clampedProg;
            unit.lon = hLon;
            unit.lat = hLat;
            if (
              seg.isFixedEdge &&
              Number.isFinite(seg.edgeA) &&
              Number.isFinite(seg.edgeB) &&
              Number.isFinite(seg.fromEdgeDist) &&
              Number.isFinite(seg.toEdgeDist)
            ) {
              const edge = getFixedLandEdge(seg.edgeA, seg.edgeB);
              const dA = seg.fromEdgeDist + (seg.toEdgeDist - seg.fromEdgeDist) * frac;
              unit.onEdge = edge && dA > 0.5 && dA < edge.distKm - 0.5
                ? { a: seg.edgeA, b: seg.edgeB, distFromA: dA }
                : null;
            } else {
              unit.onEdge = null;
            }
            if (unit.domain === 'land') {
              unit.embarked = Boolean(seg.isSeaTransport);
              unit.atSea = Boolean(seg.isSeaTransport);
            }
            if (seg.fromProvIdx !== null && seg.fromProvIdx !== undefined && !seg.isSeaTransport) {
              unit.provIdx = seg.fromProvIdx;
            }
          }
        }
        const plan = findUnitPath(unit, hasProv ? destProv.idx : null, simState, action.destCoord || null);
        if (!plan.ok) {
          if (!firstFailReason) firstFailReason = plan.reason;
          continue;
        }
        assignUnitRoute(unit, plan, { keepCurrentPos: true });
        moved.push({ unit, plan });
      }

      if (moved.length === 0) {
        if (reqIds.length === 1) {
          if (blockedCombat > 0) return { ok: false, message: 'Unidade em combate! Use "Recuar" para romper o confronto.' };
          if (blockedRetreat > 0) return { ok: false, message: 'Unidade em retirada (moral esgotada): aguarde chegar a uma província própria.' };
          return { ok: false, message: firstFailReason || 'Unidade não encontrada ou não pertence ao seu país.' };
        }
        return { ok: false, message: firstFailReason || 'Nenhuma das unidades selecionadas pôde receber esta ordem de marcha.' };
      }

      const clashes = detectAndStartClashes(simState, pushEvent);
      const engagedCount = moved.filter((m) => m.unit.battleId).length;

      if (reqIds.length === 1 && moved.length === 1) {
        const { unit, plan } = moved[0];
        if (clashes > 0 && unit.battleId) {
          return { ok: true, message: `${unit.name} entrou em combate imediato!` };
        }
        const modeHint = plan.isAmphibious ? ' (operação anfíbia via navio de transporte)' : '';
        return {
          ok: true,
          message: `${unit.name} em trânsito para ${unit.destName}${modeHint} (${plan.totalKm.toLocaleString('pt-BR')} km · ~${plan.totalDays} dias).`
        };
      }

      const destLabel = moved[0].unit.destName || destProv?.name || 'Destino';
      const extraParts = [];
      if (engagedCount > 0) extraParts.push(`${engagedCount} em combate imediato`);
      const skipped = reqIds.length - moved.length;
      if (skipped > 0) extraParts.push(`${skipped} indisponível(is)`);
      const suffix = extraParts.length > 0 ? ` (${extraParts.join(' · ')})` : '';
      return {
        ok: true,
        message: `${moved.length} unidades em marcha para ${destLabel}${suffix}.`
      };
    }

    case 'CANCEL_UNIT_MOVE': {
      const reqIds = Array.isArray(action.unitIds) && action.unitIds.length > 0
        ? Array.from(new Set(action.unitIds))
        : action.unitId
          ? [action.unitId]
          : [];
      let canceled = 0;
      let lastUnit = null;
      for (const id of reqIds) {
        const unit = (simState.units || []).find((u) => u && u.id === id);
        if (!unit || unit.ownerId !== player.id) continue;
        if (unit.battleId || unit.retreating || unit.evacuating || !unit.moving) continue;
        const wasMovingAtSea = unit.domain === 'naval' || unit.embarked;
        haltUnit(unit);
        unit.resumeOrder = null;
        if (wasMovingAtSea) {
          unit.atSea = true;
          unit.originName = 'Alto-mar';
        }
        canceled += 1;
        lastUnit = unit;
      }
      if (canceled === 0) {
        if (reqIds.length === 1) {
          const single = (simState.units || []).find((u) => u && u.id === reqIds[0]);
          if (!single || single.ownerId !== player.id) return { ok: false, message: 'Unidade inválida.' };
          if (single.battleId) return { ok: false, message: 'Unidade em combate! Use "Recuar" para sair da batalha.' };
          if (single.retreating || single.evacuating) return { ok: false, message: 'Não é possível cancelar uma retirada forçada.' };
        }
        return { ok: false, message: 'Nenhuma marcha ativa para cancelar.' };
      }
      return {
        ok: true,
        message: canceled === 1 && lastUnit ? `Movimento de ${lastUnit.name} cancelado.` : `Movimento de ${canceled} unidades cancelado.`
      };
    }

    case 'RETREAT_UNIT': {
      if (Array.isArray(action.unitIds) && action.unitIds.length > 0) {
        let retreated = 0;
        let lastRes = null;
        for (const id of action.unitIds) {
          const res = retreatUnitFromBattle(simState, id, player.id, pushEvent);
          if (res.ok) {
            retreated += 1;
            lastRes = res;
          }
        }
        if (retreated === 0) return { ok: false, message: 'Nenhuma unidade selecionada está em combate.' };
        return retreated === 1 && lastRes ? lastRes : { ok: true, message: `${retreated} unidades iniciaram retirada tática.` };
      }
      return retreatUnitFromBattle(simState, action.unitId, player.id, pushEvent);
    }

    case 'BUILD_FORT': {
      const prov = simState.provinces[action.provIdx];
      if (!prov || prov.ownerId !== player.id) return { ok: false, message: 'Província não pertence ao seu país.' };
      if (prov.inTheater === false) return { ok: false, message: 'Província fora do mapa desta campanha.' };
      ensureProvinceOccupationFields(prov);
      const maxFortEra = Math.min(MAX_FORT_LEVEL, getMaxFortLevelForYear(simState.year || 1900));
      if (prov.fortLevel >= maxFortEra) {
        return {
          ok: false,
          message: `Fortificações em ${prov.name} no limite da época (${simState.year || 1900}): Nv. ${maxFortEra}/${MAX_FORT_LEVEL}.`
        };
      }
      if (prov.occupiedBy) {
        return { ok: false, message: `Não é possível construir fortes enquanto ${prov.name} estiver ocupada.` };
      }
      const cost = getFortBuildCost(prov.fortLevel);
      return enqueueConstructionProject(player, prov, 'fort', null, (prov.fortLevel || 0) + 1, cost);
    }

    case 'PROPOSE_PEACE_TREATY': {
      const res = applyPeaceTreaty(
        simState,
        action.warId,
        player.id,
        action.terms || ['white_peace'],
        action.selectedProvIdxs || [],
        pushEvent,
        evictDisallowedUnits
      );
      if (res.ok) {
        recomputeGlobalRankingOnState(simState);
      }
      return res;
    }

    default:
      return { ok: false, message: 'Ação não reconhecida.' };
  }
}

self.onmessage = (ev) => {
  const { type, payload, reqId, port } = ev.data || {};

  if (type === 'SET_DB_PORT' && port) {
    dbSyncPort = port;
    return;
  }

  if (type === 'INIT') {
    clearWorkerDbSyncTimer();
    lastWorkerDbSyncMs = Date.now();
    simState = payload;
    simState._unitsRev = (simState._unitsRev || 0) + 1;
    applyHistoricalOrderToState(simState, { isMigration: true });
    ensureStateWars(simState);
    ensureAllProvinceBuildings(simState);
    sanitizeUnitsOnLoad(simState);
    ensureAllUnitsCombatFields(simState);
    resolveBattlesAfterDiplomacy(simState);
    tickEncoder.resetFromState(simState);
    self.postMessage({ type: 'STATE_SYNC', state: simState, epoch: tickEncoder.epoch, reqId });
    return;
  }

  if (type === 'REQUEST_FULL_SYNC') {
    if (simState) {
      tickEncoder.resetFromState(simState);
      self.postMessage({ type: 'STATE_SYNC', state: simState, epoch: tickEncoder.epoch, reqId });
    }
    return;
  }

  if (type === 'TICK_DAY') {
    stepDailySimulation();
    pruneStateCollections();
    simState._unitsRev = (simState._unitsRev || 0) + 1;
    const delta = tickEncoder.buildTickDelta(simState);
    self.postMessage({ type: 'DAY_ADVANCED_TICK', delta, reqId }, [delta.provNumBuf, delta.countryNumBuf]);
    scheduleWorkerDbSync({ throttleMs: WORKER_DB_AUTOSAVE_MS });
    return;
  }

  if (type === 'ACTION') {
    const result = handleAction(payload);
    if (result?.ok && simState) {
      simState._unitsRev = (simState._unitsRev || 0) + 1;
      scheduleWorkerDbSync({ delayMs: 1800 });
    }
    tickEncoder.resetFromState(simState);
    self.postMessage({ type: 'ACTION_RESULT', result, state: simState, epoch: tickEncoder.epoch, reqId });
  }
};
