// Motor de Guerras Canônicas, Ocupações Progressivas, Fortificações,
// Tratados de Paz com Múltiplos Termos e Justificativa Equilibrada da IA.
// Regra fundamental: Ocupar uma província NÃO a anexa! Ela soma Pontuação de Guerra (War Score)
// e só muda de dono (`ownerId`) ao final da guerra através de um Tratado de Paz (ou objetivo de guerra).

import { getLandAnchorForProvince } from './unit-routing.js';
import { getUnitEraSpec, ensureUnitComposition } from '../data/units.js';

export const MAX_FORT_LEVEL = 5;

const TERRAIN_SIEGE_MULT = {
  plains: 1.0,
  farmland: 1.0,
  steppe: 0.96,
  savanna: 1.0,
  coastal: 1.05,
  urban: 1.28,
  forest: 1.14,
  jungle: 1.18,
  marsh: 1.2,
  desert: 1.1,
  tundra: 1.1,
  hills: 1.18,
  mountain: 1.35,
  mountains: 1.35
};

export function getFortBuildCost(currentLevel = 0) {
  const lvl = Math.max(0, Math.min(MAX_FORT_LEVEL, Math.floor(currentLevel || 0)));
  return 400 + lvl * 320 + lvl * lvl * 45;
}

export function getFortDefenseMultiplier(prov) {
  const lvl = Math.max(0, Math.min(MAX_FORT_LEVEL, Number(prov?.fortLevel || 0)));
  return 1 + lvl * 0.14;
}

export function ensureProvinceOccupationFields(prov) {
  if (!prov) return prov;
  if (!Number.isFinite(prov.fortLevel)) {
    if (prov.isCapital) prov.fortLevel = 1;
    else prov.fortLevel = 0;
  }
  prov.fortLevel = Math.max(0, Math.min(MAX_FORT_LEVEL, Math.floor(prov.fortLevel)));
  if (prov.occupiedBy === undefined) prov.occupiedBy = null;
  if (!Number.isFinite(prov.occupationProgress)) prov.occupationProgress = prov.occupiedBy ? 100 : 0;
  if (prov.occupationAttackerId === undefined) prov.occupationAttackerId = null;
  if (!Number.isFinite(prov.occupationDaysTotal)) prov.occupationDaysTotal = 0;
  if (!Number.isFinite(prov.occupationDaysElapsed)) prov.occupationDaysElapsed = 0;
  if (prov.occupiedBy && prov.occupiedBy === prov.ownerId) {
    prov.occupiedBy = null;
    prov.occupationProgress = 0;
    prov.occupationAttackerId = null;
    prov.occupationDaysElapsed = 0;
    prov.occupationDaysTotal = 0;
  }
  return prov;
}

export function getWarPairKey(a, b) {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

function getRelRef(state, a, b) {
  if (!state.diplomacy) state.diplomacy = {};
  const key = getWarPairKey(a, b);
  if (!state.diplomacy[key]) {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    state.diplomacy[key] = {
      pairKey: key,
      a: lo,
      b: hi,
      relation: 0,
      pact: 'none',
      trade: false,
      war: false,
      embargo: false,
      warScore: 0,
      militaryAccess: false,
      researchPact: false,
      guaranteedBy: null,
      sphereOwnerId: null,
      justifiedBy: null,
      truceUntilYear: 0,
      truceUntilMonth: 0
    };
  }
  return state.diplomacy[key];
}

export function findWarBetween(state, a, b) {
  if (!Array.isArray(state?.wars) || !a || !b || a === b) return null;
  for (const w of state.wars) {
    if (!w) continue;
    const aAtk = w.attackers.includes(a);
    const aDef = w.defenders.includes(a);
    const bAtk = w.attackers.includes(b);
    const bDef = w.defenders.includes(b);
    if ((aAtk && bDef) || (aDef && bAtk)) return w;
  }
  return null;
}

export function getCountryActiveWars(state, countryId) {
  if (!Array.isArray(state?.wars) || !countryId) return [];
  return state.wars.filter(
    (w) => w && (w.attackers.includes(countryId) || w.defenders.includes(countryId))
  );
}

export function isCountryAtWarWith(state, a, b) {
  if (!a || !b || a === b) return false;
  if (findWarBetween(state, a, b)) return true;
  const key = getWarPairKey(a, b);
  return Boolean(state?.diplomacy?.[key]?.war);
}

function getWarSide(war, countryId) {
  if (!war || !countryId) return null;
  if (war.attackers.includes(countryId)) return 'attacker';
  if (war.defenders.includes(countryId)) return 'defender';
  return null;
}

function dateValue(y, m = 1, d = 1) {
  return (y || 1900) * 10000 + (m || 1) * 100 + (d || 1);
}

export function isTruceActive(state, a, b) {
  const key = getWarPairKey(a, b);
  const rel = state?.diplomacy?.[key];
  if (!rel || !rel.truceUntilYear) return false;
  return dateValue(state.year, state.month, state.day) < dateValue(rel.truceUntilYear, rel.truceUntilMonth || 1, 1);
}

function computeProvinceStrategicWeight(prov) {
  if (!prov) return 1;
  const popW = Math.min(18, Math.sqrt(Math.max(1, prov.population || 50)) * 0.42);
  const capW = prov.isCapital ? 16 : 0;
  const facLvls = Object.values(prov.factories || {}).reduce((s, v) => s + (Number(v) || 0), 0);
  const indW = facLvls * 2.2;
  const fortW = (prov.fortLevel || 0) * 1.4;
  return Math.max(2, popW + capW + indW + fortW);
}

function pickDefaultWarGoal(state, attackerId, defenderId, cbType) {
  const defProvs = (state.provinces || []).filter((p) => p && p.ownerId === defenderId && p.inTheater !== false);
  if (cbType === 'colonial_protectorate' || cbType === 'imperial_vassal' || cbType === 'proxy_vassal') {
    return {
      type: cbType === 'colonial_protectorate' ? 'protectorate' : 'vassalize',
      label: cbType === 'colonial_protectorate' ? 'Estabelecer Protetorado' : 'Subjugar como Vassalo',
      targetCountryId: defenderId,
      targetProvIdxs: []
    };
  }
  if (cbType === 'liberate_subject' || cbType === 'decolonize') {
    return {
      type: 'liberate_subject',
      label: 'Libertar Subordinados',
      targetCountryId: defenderId,
      targetProvIdxs: []
    };
  }
  if (cbType === 'containment') {
    return {
      type: 'reparations',
      label: 'Contenção Internacional',
      targetCountryId: defenderId,
      targetProvIdxs: []
    };
  }
  if (defProvs.length > 0) {
    // Escolhe a província mais próxima/valiosa não-capital (ou capital se única)
    const nonCaps = defProvs.filter((p) => !p.isCapital);
    const pool = nonCaps.length > 0 ? nonCaps : defProvs;
    const atkCap = (state.provinces || []).find((p) => p && p.ownerId === attackerId && p.inTheater !== false && p.isCapital)
      || (state.provinces || []).find((p) => p && p.ownerId === attackerId && p.inTheater !== false);
    let chosen = pool[0];
    if (atkCap && Array.isArray(atkCap.center)) {
      let bestDist = Infinity;
      for (const p of pool) {
        if (!Array.isArray(p.center)) continue;
        const dx = p.center[0] - atkCap.center[0];
        const dy = p.center[1] - atkCap.center[1];
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          chosen = p;
        }
      }
    }
    return {
      type: 'annex_goal',
      label: `Conquistar ${chosen.name}`,
      targetCountryId: defenderId,
      targetProvIdxs: [chosen.idx]
    };
  }
  return {
    type: 'reparations',
    label: 'Reparações de Guerra',
    targetCountryId: defenderId,
    targetProvIdxs: []
  };
}

export function createOrGetWar(state, attackerId, defenderId, opts = {}) {
  if (!state || !attackerId || !defenderId || attackerId === defenderId) return null;
  if (!state.countries?.[attackerId] || !state.countries?.[defenderId]) return null;
  if (!Array.isArray(state.wars)) state.wars = [];

  const existing = findWarBetween(state, attackerId, defenderId);
  if (existing) return existing;

  const atkCountry = state.countries[attackerId];
  const defCountry = state.countries[defenderId];
  const attackers = Array.isArray(opts.attackers) && opts.attackers.length
    ? Array.from(new Set(opts.attackers.filter((cid) => state.countries[cid]?.provinceCount > 0)))
    : [attackerId];
  if (!attackers.includes(attackerId)) attackers.unshift(attackerId);

  const defenders = Array.isArray(opts.defenders) && opts.defenders.length
    ? Array.from(new Set(opts.defenders.filter((cid) => state.countries[cid]?.provinceCount > 0)))
    : [defenderId];
  if (!defenders.includes(defenderId)) defenders.unshift(defenderId);

  // Arrasta suseranos automaticamente quando aplicável
  if (opts.autoCallOverlords !== false) {
    for (const defId of [...defenders]) {
      const ov = state.countries[defId]?.overlordId;
      if (ov && !attackers.includes(ov) && !defenders.includes(ov) && state.countries[ov]?.provinceCount > 0) {
        defenders.push(ov);
      }
    }
    for (const atkId of [...attackers]) {
      const ov = state.countries[atkId]?.overlordId;
      if (ov && !defenders.includes(ov) && !attackers.includes(ov) && state.countries[ov]?.provinceCount > 0) {
        attackers.push(ov);
      }
    }
  }

  const cbType = opts.cbType || 'territorial_claim';
  const cbLabel = opts.cbLabel || (opts.isCanonical ? 'Guerra Histórica Canônica' : 'Reivindicação Territorial');
  const warGoal = opts.warGoal || pickDefaultWarGoal(state, attackerId, defenderId, cbType);
  const warId = opts.id || `war_${attackerId}_${defenderId}_${state.year || 1900}_${state.month || 1}_${Date.now() % 10000}`;

  const war = {
    id: warId,
    name: opts.name || `Guerra ${atkCountry.baseName || atkCountry.name}–${defCountry.baseName || defCountry.name}`,
    description: opts.description || '',
    isCanonical: Boolean(opts.isCanonical),
    startDate: {
      year: state.year || 1900,
      month: state.month || 1,
      day: state.day || 1
    },
    attackers,
    defenders,
    leadAttackerId: attackerId,
    leadDefenderId: defenderId,
    cbType,
    cbLabel,
    warGoal,
    battlesScore: 0,
    occupationScore: 0,
    occupationScoreExact: 0,
    blockadeScore: 0,
    warScore: 0,
    lastAiPeaceOfferDay: 0,
    attackerCasualties: 0,
    defenderCasualties: 0,
    battlesWonAttacker: 0,
    battlesWonDefender: 0,
    occupiedByAttacker: [],
    occupiedByDefender: [],
    battleHistory: []
  };

  state.wars.push(war);

  // Sincroniza todas as relações diplomáticas entre os lados
  for (const a of attackers) {
    for (const d of defenders) {
      if (a === d) continue;
      const rel = getRelRef(state, a, d);
      rel.war = true;
      rel.pact = 'none';
      rel.trade = false;
      rel.militaryAccess = false;
      rel.researchPact = false;
      rel.guaranteedBy = null;
      rel.sphereOwnerId = null;
      rel.justifiedBy = null;
      rel.warId = war.id;
      rel.cbType = cbType;
      rel.cbLabel = cbLabel;
      if (rel.relation > -100) rel.relation = -165;
    }
  }

  recalculateWar(state, war);
  return war;
}

export function ensureStateWars(state) {
  if (!state) return;
  if (!Array.isArray(state.wars)) state.wars = [];
  if (!Array.isArray(state.warHistory)) state.warHistory = [];
  if (!state.canonicalChains || typeof state.canonicalChains !== 'object') {
    state.canonicalChains = {};
  }
  if (Array.isArray(state.provinces)) {
    for (let i = 0; i < state.provinces.length; i++) {
      ensureProvinceOccupationFields(state.provinces[i]);
    }
  }
  // Migra guerras antigas que só existiam em state.diplomacy
  if (state.diplomacy) {
    for (const rel of Object.values(state.diplomacy)) {
      if (!rel || !rel.war) continue;
      if (!findWarBetween(state, rel.a, rel.b)) {
        const w = createOrGetWar(state, rel.a, rel.b, {
          cbType: rel.cbType || 'historical_war',
          cbLabel: rel.cbLabel || 'Conflito Ativo',
          autoCallOverlords: false
        });
        if (w) {
          w.battlesScore = Math.max(-40, Math.min(40, Math.round((rel.warScore || 0) * 0.4)));
          w.occupationScoreExact = Math.max(-78, Math.min(78, Math.round((rel.warScore || 0) * 0.6)));
          w.occupationScore = Math.round(w.occupationScoreExact);
          w.warScore = rel.warScore || 0;
        }
      }
    }
  }
  for (const w of state.wars) {
    if (!w) continue;
    if (!Number.isFinite(w.occupationScoreExact)) {
      w.occupationScoreExact = Number(w.occupationScore || 0);
    }
    if (!Number.isFinite(w.lastAiPeaceOfferDay)) w.lastAiPeaceOfferDay = 0;
  }
  recalculateAllWars(state);
}

export function recordBattleInWar(state, battle, winnerId, loserId, atkCas = 0, defCas = 0) {
  if (!state || !battle) return;
  const war = findWarBetween(state, winnerId, loserId);
  if (!war) return;

  const winnerSide = getWarSide(war, winnerId);
  const bAtkSide = getWarSide(war, battle.attacker?.leadCountryId);
  const addAtkCas = bAtkSide === 'attacker' ? atkCas : defCas;
  const addDefCas = bAtkSide === 'attacker' ? defCas : atkCas;

  war.attackerCasualties = Math.round((war.attackerCasualties || 0) + Math.max(0, addAtkCas));
  war.defenderCasualties = Math.round((war.defenderCasualties || 0) + Math.max(0, addDefCas));

  if (winnerSide === 'attacker') war.battlesWonAttacker = (war.battlesWonAttacker || 0) + 1;
  else if (winnerSide === 'defender') war.battlesWonDefender = (war.battlesWonDefender || 0) + 1;

  // Pontos fixos por batalha isolada: proporcional ao tamanho do conflito e aos contingentes envolvidos
  const domainWeight = battle.domain === 'naval' ? 6 : battle.domain === 'air' ? 2.2 : 1;
  const engagedWeight = Math.max(
    1,
    ((battle.attacker?.startStrength || 1) + (battle.defender?.startStrength || 1)) * domainWeight
  );

  let totalWarForceWeight = 0;
  for (const u of state.units || []) {
    if (!u) continue;
    const str = u.strengthExact ?? u.strength ?? 0;
    if (str <= 0.01) continue;
    if (!getWarSide(war, u.ownerId)) continue;
    const uw = u.domain === 'naval' ? 6 : u.domain === 'air' ? 2.2 : 1;
    totalWarForceWeight += str * uw;
  }
  let totalWarProvs = 0;
  for (const p of state.provinces || []) {
    if (p && getWarSide(war, p.ownerId)) totalWarProvs += 1;
  }

  const conflictScale = Math.max(28, totalWarForceWeight + totalWarProvs * 1.5);
  const scaleRatio = Math.min(1.35, engagedWeight / conflictScale);

  const loserCas = winnerId === battle.attacker?.leadCountryId ? defCas : atkCas;
  const winnerCas = winnerId === battle.attacker?.leadCountryId ? atkCas : defCas;
  const casRatio = ((loserCas - winnerCas * 0.4) * domainWeight) / Math.max(6, engagedWeight * 0.55);
  const decisiveness = Math.max(0.62, Math.min(1.62, 0.78 + casRatio));
  // Batalhas grandes e custosas pesam mais, mas uma escaramuça não encerra a guerra.
  const battleImpact = Math.min(1.55, 0.72 + Math.sqrt(Math.max(0.08, scaleRatio)) * 0.92);
  const rawPts = (1.8 + 14.5 * battleImpact) * decisiveness;
  const fixedPts = Math.max(1, Math.min(16, Math.round(rawPts)));
  const signedDelta = winnerSide === 'attacker' ? fixedPts : winnerSide === 'defender' ? -fixedPts : 0;

  war.battlesScore = Math.max(-40, Math.min(40, Math.round((war.battlesScore || 0) + signedDelta)));

  if (!Array.isArray(war.battleHistory)) war.battleHistory = [];
  war.battleHistory.unshift({
    id: battle.id,
    locationName: battle.locationName || 'Frente',
    winnerId,
    loserId,
    domain: battle.domain || 'land',
    days: battle.days || 1,
    casualties: Math.round(atkCas + defCas),
    scoreDelta: fixedPts,
    signedDelta,
    engagedWeight: Number(engagedWeight.toFixed(2)),
    casualtyRatio: Number(Math.max(0, loserCas / Math.max(1, engagedWeight)).toFixed(3)),
    date: `${String(state.day || 1).padStart(2, '0')}/${String(state.month || 1).padStart(2, '0')}/${state.year || 1900}`
  });
  if (war.battleHistory.length > 20) war.battleHistory.length = 20;

  recalculateWar(state, war);
}

export function computeOccupationDays(prov, attackingUnits = [], state = null) {
  const fortLvl = Math.max(0, Math.min(MAX_FORT_LEVEL, Number(prov?.fortLevel || 0)));
  const infraLvl = Math.max(1, Math.min(5, Number(prov?.infraLevel || 1)));
  const terrainMult = TERRAIN_SIEGE_MULT[prov?.terrain] || 1.0;

  // Base 8 dias; cada nível de forte adiciona +65% de tempo de cerco!
  const fortMult = 1 + fortLvl * 0.65;
  // Infraestrutura mais desenvolvida possui logística defensiva, depósitos e subúrbios maiores
  const infraMult = 1 + (infraLvl - 1) * 0.14;
  const capitalMult = prov?.isCapital ? 1.25 : 1.0;

  // Força efetiva das unidades atacantes presentes acelera a ocupação
  let atkPower = 0;
  for (const u of attackingUnits) {
    if (!u || (u.strength || 0) <= 0) continue;
    const moraleFactor = 0.4 + 0.6 * Math.max(0, Math.min(1, (u.morale ?? 100) / Math.max(1, u.maxMorale || 100)));
    const spec = state ? getUnitEraSpec(u.type, state.year || 1900) : null;
    const typeFactor = u.type === 'artillery' ? 1.35 : u.type === 'tank' ? 1.28 : 1.0;
    const strRatio = Math.max(0.25, Math.min(2.0, (u.strength || 1) / Math.max(1, u.maxStrength || u.strength || 1)));
    atkPower += (spec ? spec.attack / 12 : 1.0) * moraleFactor * typeFactor * strRatio;
  }

  const speedDiv = Math.max(0.55, Math.min(2.4, 0.72 + Math.sqrt(Math.max(0.1, atkPower)) * 0.48));
  const rawDays = (8 * fortMult * infraMult * terrainMult * capitalMult) / speedDiv;
  return Math.max(4, Math.min(48, Math.round(rawDays)));
}

export function stepOccupationsDaily(state, pushEvent = null) {
  if (!state?.provinces || !Array.isArray(state.wars) || state.wars.length === 0) return;
  const units = Array.isArray(state.units) ? state.units : [];

  // Indexa unidades terrestres vivas e livres por província (sem retirada nem batalha ativa)
  const landUnitsByProv = new Map();
  for (const u of units) {
    if (!u || u.domain !== 'land') continue;
    if ((u.strength || 0) <= 0 || u.battleId || u.retreating) continue;
    // Unidades marchando apenas iniciam cerco ao chegarem no centro da província (ou se paradas)
    if (u.moving && u.provIdx === u.destProvIdx) continue;
    if (u.moving) continue;
    if (!landUnitsByProv.has(u.provIdx)) landUnitsByProv.set(u.provIdx, []);
    landUnitsByProv.get(u.provIdx).push(u);
  }

  const activeBattleProvSet = new Set();
  if (Array.isArray(state.battles)) {
    for (let bIdx = 0; bIdx < state.battles.length; bIdx++) {
      const bt = state.battles[bIdx];
      if (bt && bt.provIdx !== undefined && bt.provIdx !== null) activeBattleProvSet.add(bt.provIdx);
    }
  }

  for (let i = 0; i < state.provinces.length; i++) {
    const prov = state.provinces[i];
    if (!prov) continue;
    ensureProvinceOccupationFields(prov);

    if (activeBattleProvSet.has(prov.idx)) continue;

    const hereUnits = landUnitsByProv.get(prov.idx);
    if ((!hereUnits || hereUnits.length === 0) && !prov.occupiedBy && !(prov.occupationProgress > 0)) {
      continue;
    }

    const hostileUnits = [];
    const friendlyUnits = [];

    if (hereUnits) {
      for (const u of hereUnits) {
        if (u.ownerId === prov.ownerId) {
          friendlyUnits.push(u);
        } else {
          const w = findWarBetween(state, u.ownerId, prov.ownerId);
          if (w) {
            hostileUnits.push({ unit: u, war: w });
          } else {
            // Aliado do dono da província ajuda a libertar/proteger
            const rel = state.diplomacy?.[getWarPairKey(u.ownerId, prov.ownerId)];
            if (rel && (rel.pact === 'alliance' || rel.pact === 'defensive')) {
              friendlyUnits.push(u);
            }
          }
        }
      }
    }

    if (hostileUnits.length > 0 && friendlyUnits.length === 0) {
      // Escolhe o atacante principal (mais forte presente)
      hostileUnits.sort((a, b) => (b.unit.strength || 0) - (a.unit.strength || 0));
      const leadAttackerId = hostileUnits[0].unit.ownerId;
      const leadWar = hostileUnits[0].war;
      const sameSideAttackers = hostileUnits
        .filter((h) => getWarSide(leadWar, h.unit.ownerId) === getWarSide(leadWar, leadAttackerId))
        .map((h) => h.unit);

      // Já ocupada por este mesmo país/lado?
      if (prov.occupiedBy && (prov.occupiedBy === leadAttackerId || getWarSide(leadWar, prov.occupiedBy) === getWarSide(leadWar, leadAttackerId))) {
        prov.occupationProgress = 100;
        prov.occupationAttackerId = null;
        continue;
      }

      // Novo atacante ou retomada de cerco
      if (prov.occupationAttackerId !== leadAttackerId) {
        prov.occupationAttackerId = leadAttackerId;
        prov.occupationDaysElapsed = 0;
        prov.occupationProgress = prov.occupiedBy ? 0 : Math.min(prov.occupationProgress || 0, 20);
        if (prov.occupiedBy && prov.occupiedBy !== leadAttackerId) {
          prov.occupiedBy = null;
        }
      }

      const neededDays = computeOccupationDays(prov, sameSideAttackers, state);
      prov.occupationDaysTotal = neededDays;
      prov.occupationDaysElapsed = Math.min(neededDays, (prov.occupationDaysElapsed || 0) + 1);
      const stepPct = 100 / Math.max(1, neededDays);
      prov.occupationProgress = Number(Math.min(100, (prov.occupationProgress || 0) + stepPct).toFixed(1));

      if (prov.occupationProgress >= 99.9) {
        prov.occupiedBy = leadAttackerId;
        prov.occupationProgress = 100;
        prov.occupationAttackerId = null;
        prov.occupationDaysElapsed = neededDays;

        const atkCountry = state.countries[leadAttackerId];
        const defCountry = state.countries[prov.ownerId];
        if (atkCountry) {
          const pBonus = prov.isCapital ? 5 : 1.2;
          atkCountry.prestigeExact = (atkCountry.prestigeExact ?? atkCountry.prestige ?? 0) + pBonus;
          atkCountry.prestige = Math.round(atkCountry.prestigeExact);
        }
        if (defCountry && prov.isCapital) {
          defCountry.warExhaustion = Math.min(100, (defCountry.warExhaustion || 0) + 8);
        }

        const isGoal = leadWar?.warGoal?.targetProvIdxs?.includes(prov.idx);
        if (pushEvent) {
          pushEvent(
            'war',
            `Ocupação: ${prov.name}`,
            `${atkCountry?.name || leadAttackerId} ocupou ${prov.name} (${defCountry?.name || prov.ownerId}) em ${neededDays} dias.${isGoal ? ' ★ Objetivo de Guerra assegurado!' : ' Pontuação de guerra atualizada.'}`
          );
        }
      }
      continue;
    }

    // Se defensores/donos estão presentes sem inimigos, desocupam / quebram o cerco rapidamente!
    if (friendlyUnits.length > 0 && hostileUnits.length === 0 && (prov.occupiedBy || prov.occupationProgress > 0)) {
      const wasOccupiedBy = prov.occupiedBy;
      const libDays = Math.max(2, Math.round(computeOccupationDays(prov, friendlyUnits, state) * 0.45));
      const decPct = 100 / libDays;
      prov.occupationProgress = Number(Math.max(0, (prov.occupationProgress || 0) - decPct).toFixed(1));
      prov.occupationAttackerId = null;
      if (prov.occupationProgress <= 0.1) {
        prov.occupiedBy = null;
        prov.occupationProgress = 0;
        prov.occupationDaysElapsed = 0;
        prov.occupationDaysTotal = 0;
        if (wasOccupiedBy && pushEvent) {
          const ownerC = state.countries[prov.ownerId];
          pushEvent('war', `Libertação: ${prov.name}`, `Forças de ${ownerC?.name || prov.ownerId} retomaram o controle de ${prov.name}.`);
        }
      }
      continue;
    }

    // Se ninguém está na província mas havia um cerco incompleto, decai lentamente
    if (hostileUnits.length === 0 && friendlyUnits.length === 0 && !prov.occupiedBy && prov.occupationProgress > 0) {
      prov.occupationProgress = Number(Math.max(0, prov.occupationProgress - 4).toFixed(1));
      if (prov.occupationProgress <= 0.1) {
        prov.occupationProgress = 0;
        prov.occupationAttackerId = null;
        prov.occupationDaysElapsed = 0;
        prov.occupationDaysTotal = 0;
      }
    }
  }

  // Acúmulo gradual diário da pontuação de ocupação e recálculo único do placar de guerra
  for (const war of state.wars) {
    if (!war) continue;
    recalculateWar(state, war, { advanceOccupationScore: true });
  }
}

export function recalculateWar(state, war, options = {}) {
  if (!state || !war) return 0;

  let atkTotalWeight = 0;
  let defTotalWeight = 0;
  let occupiedDefWeight = 0;
  let occupiedAtkWeight = 0;
  let atkProvsTotal = 0;
  let atkProvsOccupied = 0;
  let defProvsTotal = 0;
  let defProvsOccupied = 0;
  let goalHeldByAtk = false;
  let goalHeldByDef = false;
  const occByAtk = [];
  const occByDef = [];
  const goalSet = new Set(war.warGoal?.targetProvIdxs || []);

  for (const prov of state.provinces || []) {
    if (!prov) continue;
    const ownerSide = getWarSide(war, prov.ownerId);
    if (!ownerSide) continue;
    const isGoal = goalSet.has(prov.idx);
    const w = computeProvinceStrategicWeight(prov) * (isGoal ? 2.5 : 1);

    if (ownerSide === 'attacker') {
      atkTotalWeight += w;
      atkProvsTotal += 1;
    } else {
      defTotalWeight += w;
      defProvsTotal += 1;
    }

    if (prov.occupiedBy && prov.occupiedBy !== prov.ownerId) {
      const occSide = getWarSide(war, prov.occupiedBy);
      if (ownerSide === 'defender' && occSide === 'attacker') {
        occupiedDefWeight += w;
        defProvsOccupied += 1;
        occByAtk.push(prov.idx);
        if (isGoal) goalHeldByAtk = true;
      } else if (ownerSide === 'attacker' && occSide === 'defender') {
        occupiedAtkWeight += w;
        atkProvsOccupied += 1;
        occByDef.push(prov.idx);
        if (isGoal) goalHeldByDef = true;
      }
    }
  }

  war.occupiedByAttacker = occByAtk;
  war.occupiedByDefender = occByDef;

  const defOccRatio = defTotalWeight > 0 ? Math.min(1, occupiedDefWeight / defTotalWeight) : 0;
  const atkOccRatio = atkTotalWeight > 0 ? Math.min(1, occupiedAtkWeight / atkTotalWeight) : 0;
  war._occStats = { defOccRatio, atkOccRatio, goalHeldByAtk, goalHeldByDef };

  // Contagem de unidades militares vivas + pressão naval
  let atkLivingUnits = 0;
  let defLivingUnits = 0;
  let atkNaval = 0;
  let defNaval = 0;
  for (const u of state.units || []) {
    if (!u) continue;
    const str = u.strengthExact ?? u.strength ?? 0;
    if (str <= 0.01) continue;
    const s = getWarSide(war, u.ownerId);
    if (!s) continue;
    if (s === 'attacker') atkLivingUnits += 1;
    else defLivingUnits += 1;
    if (u.domain === 'naval') {
      if (s === 'attacker') atkNaval += str;
      else defNaval += str;
    }
  }

  const atkAllProvs = defProvsTotal > 0 && defProvsOccupied === defProvsTotal;
  const atkNoDefUnits = defLivingUnits === 0;
  const atkTotalVictory = atkAllProvs && atkNoDefUnits;

  const defAllProvs = atkProvsTotal > 0 && atkProvsOccupied === atkProvsTotal;
  const defNoAtkUnits = atkLivingUnits === 0;
  const defTotalVictory = defAllProvs && defNoAtkUnits;

  war.totalVictoryStatus = {
    atkAllProvs,
    atkNoDefUnits,
    defAllProvs,
    defNoAtkUnits,
    defProvsOccupied,
    defProvsTotal,
    atkProvsOccupied,
    atkProvsTotal,
    atkLivingUnits,
    defLivingUnits
  };

  if (!Number.isFinite(war.occupationScoreExact)) {
    war.occupationScoreExact = Number(war.occupationScore || 0);
  }
  const atkHoldsDefCap = (state.provinces || []).some(
    (p) => p && p.ownerId === war.leadDefenderId && p.isCapital && p.occupiedBy && getWarSide(war, p.occupiedBy) === 'attacker'
  );
  const defHoldsAtkCap = (state.provinces || []).some(
    (p) => p && p.ownerId === war.leadAttackerId && p.isCapital && p.occupiedBy && getWarSide(war, p.occupiedBy) === 'defender'
  );
  const goalBonusExact = goalHeldByAtk && !goalHeldByDef ? 22 : goalHeldByDef && !goalHeldByAtk ? -22 : 0;
  const capitalBonusExact = atkHoldsDefCap && !defHoldsAtkCap ? 14 : defHoldsAtkCap && !atkHoldsDefCap ? -14 : 0;

  if (options.advanceOccupationScore) {
    const occTarget = Math.max(-78, Math.min(78, (defOccRatio - atkOccRatio) * 58 + goalBonusExact + capitalBonusExact));
    const cur = war.occupationScoreExact;
    const diff = occTarget - cur;
    if (Math.abs(diff) > 0.01) {
      const advancingAwayFromZero =
        Math.abs(occTarget) > Math.abs(cur) && (cur === 0 || Math.sign(occTarget) === Math.sign(cur));
      let step;
      if (advancingAwayFromZero) {
        const activeRatio = diff > 0 ? defOccRatio : atkOccRatio;
        const holdsGoal = diff > 0 ? goalHeldByAtk : goalHeldByDef;
        const holdsCap = diff > 0 ? atkHoldsDefCap : defHoldsAtkCap;
        step = 0.25 + activeRatio * 1.9 + (holdsGoal ? 0.65 : 0) + (holdsCap ? 0.45 : 0);
      } else {
        step = 0.65 + Math.abs(diff) * 0.08;
      }
      const signedStep = Math.sign(diff) * Math.min(Math.abs(diff), step);
      war.occupationScoreExact = Number((cur + signedStep).toFixed(2));
    } else {
      war.occupationScoreExact = Number(occTarget.toFixed(2));
    }
  }
  const occupationScore = Math.max(-78, Math.min(78, Math.round(war.occupationScoreExact)));
  const battlesScore = Math.max(-40, Math.min(40, Math.round(war.battlesScore || 0)));

  const navalTotal = atkNaval + defNaval;
  const blockadeScore = navalTotal >= 4 ? Math.max(-10, Math.min(10, Math.round(((atkNaval - defNaval) / navalTotal) * 8))) : 0;

  war.battlesScore = battlesScore;
  war.occupationScore = occupationScore;
  war.blockadeScore = blockadeScore;
  war.scoreBreakdown = {
    occupation: occupationScore,
    battles: battlesScore,
    blockade: blockadeScore,
    goalHeldBy: goalHeldByAtk && !goalHeldByDef ? 'attacker' : goalHeldByDef && !goalHeldByAtk ? 'defender' : null,
    capitalHeldBy: atkHoldsDefCap && !defHoldsAtkCap ? 'attacker' : defHoldsAtkCap && !atkHoldsDefCap ? 'defender' : null,
    goalWeight: goalBonusExact,
    capitalWeight: capitalBonusExact
  };

  const rawScore = Math.round(battlesScore + occupationScore + blockadeScore);
  if (atkTotalVictory) {
    war.warScore = 100;
  } else if (defTotalVictory) {
    war.warScore = -100;
  } else {
    // Regra estrita: 100% só existe quando TODAS as províncias inimigas estão ocupadas E todas as unidades destruídas
    const posCap = atkAllProvs || atkNoDefUnits ? 98 : 94;
    const negCap = defAllProvs || defNoAtkUnits ? -98 : -94;
    war.warScore = Math.max(negCap, Math.min(posCap, rawScore));
  }

  // Espelha placar nas relações diplomáticas (positivo para `rel.a`)
  for (const a of war.attackers) {
    for (const d of war.defenders) {
      const rel = getRelRef(state, a, d);
      rel.war = true;
      rel.warId = war.id;
      rel.warScore = rel.a === a ? war.warScore : -war.warScore;
    }
  }

  return war.warScore;
}

export function recalculateAllWars(state) {
  if (!Array.isArray(state?.wars)) return;
  for (const w of state.wars) {
    recalculateWar(state, w);
  }
}

// ==========================================
// TRATADOS DE PAZ COM MÚLTIPLOS TERMOS
// ==========================================

export const PEACE_TERM_DEFS = {
  white_peace: {
    id: 'white_peace',
    label: 'Paz Branca (Status Quo)',
    desc: 'Devolve todas as províncias ocupadas sem alterações territoriais.',
    baseCost: 0
  },
  reparations: {
    id: 'reparations',
    label: 'Reparações de Guerra',
    desc: 'O lado derrotado paga indenização financeira imediata.',
    baseCost: 18
  },
  humiliate: {
    id: 'humiliate',
    label: 'Humilhação Diplomática',
    desc: 'Reduz severamente o prestígio rival e eleva o seu (+14 prestígio).',
    baseCost: 22
  },
  annex_goal: {
    id: 'annex_goal',
    label: 'Cumprir Objetivo de Guerra',
    desc: 'Anexa a província declarada como objetivo oficial deste conflito.',
    baseCost: 26
  },
  cede_occupied: {
    id: 'cede_occupied',
    label: 'Ceder Províncias Ocupadas',
    desc: 'Transfere apenas as províncias ocupadas selecionadas abaixo.',
    baseCost: 0
  },
  protectorate: {
    id: 'protectorate',
    label: 'Estabelecer Protetorado',
    desc: 'Subordina a liderança inimiga como Protetorado tributário.',
    baseCost: 48
  },
  vassalize: {
    id: 'vassalize',
    label: 'Subjugar como Vassalo',
    desc: 'Impõe vassalagem completa sobre a nação inimiga.',
    baseCost: 62
  },
  liberate_subject: {
    id: 'liberate_subject',
    label: 'Libertar Subordinado',
    desc: 'Força a libertação de uma colônia, protetorado ou vassalo rival.',
    baseCost: 30
  }
};

export function getProvincePeaceCost(prov, war = null) {
  const base = Math.round(10 + Math.min(24, computeProvinceStrategicWeight(prov) * 0.72));
  const isGoal = Boolean(war?.warGoal?.targetProvIdxs?.includes(prov?.idx));
  return isGoal ? Math.max(8, Math.round(base * 0.75)) : base;
}

export function evaluatePeaceOffer(state, warId, proposerId, terms = ['white_peace'], selectedProvIdxs = []) {
  const war = (state?.wars || []).find((w) => w.id === warId);
  if (!war) return { ok: false, accepted: false, reason: 'Guerra não encontrada.', willingness: -100, requiredScore: 0, totalCost: 0, termsSummary: [] };

  const side = getWarSide(war, proposerId);
  if (!side) return { ok: false, accepted: false, reason: 'Você não participa desta guerra.', willingness: -100, requiredScore: 0, totalCost: 0, termsSummary: [] };

  const enemyLeadId = side === 'attacker' ? war.leadDefenderId : war.leadAttackerId;
  const proposer = state.countries[proposerId];
  const enemy = state.countries[enemyLeadId];
  if (!proposer || !enemy) {
    return { ok: false, accepted: false, reason: 'Beligerantes inválidos.', willingness: -100, requiredScore: 0, totalCost: 0, termsSummary: [] };
  }

  recalculateWar(state, war);
  const myScore = side === 'attacker' ? war.warScore : -war.warScore;
  const myOccList = side === 'attacker' ? war.occupiedByAttacker : war.occupiedByDefender;
  const myOccSet = new Set(myOccList || []);

  const cleanTerms = Array.isArray(terms) && terms.length > 0 ? Array.from(new Set(terms)) : ['white_peace'];
  const isWhitePeace = cleanTerms.includes('white_peace') && cleanTerms.length === 1;

  let totalCost = 0;
  let totalInfamy = 0;
  const termsSummary = [];
  const cedingProvs = [];

  const goalTargetProvs = (war.warGoal?.targetProvIdxs || [])
    .map((idx) => state.provinces[idx])
    .filter((p) => p && p.ownerId !== proposerId);
  const goalHeldByProposer = goalTargetProvs.some((p) => myOccSet.has(p.idx));

  if (isWhitePeace) {
    termsSummary.push('Paz Branca (devolve todas as ocupações)');
  } else {
    for (const t of cleanTerms) {
      if (t === 'white_peace') continue;
      if (t === 'reparations') {
        totalCost += PEACE_TERM_DEFS.reparations.baseCost;
        termsSummary.push('Reparações de guerra');
      } else if (t === 'humiliate') {
        totalCost += PEACE_TERM_DEFS.humiliate.baseCost;
        termsSummary.push('Humilhação diplomática');
      } else if (t === 'annex_goal') {
        totalCost += goalHeldByProposer ? 16 : 30;
        totalInfamy += 3.5;
        for (const gp of goalTargetProvs) {
          if (!cedingProvs.includes(gp.idx)) cedingProvs.push(gp.idx);
        }
        termsSummary.push(war.warGoal?.label || 'Objetivo de guerra');
      } else if (t === 'cede_occupied') {
        const validSelected = (selectedProvIdxs || []).filter((idx) => myOccSet.has(idx));
        for (const idx of validSelected) {
          const p = state.provinces[idx];
          if (!p || p.ownerId === proposerId) continue;
          if (cedingProvs.includes(idx)) continue;
          cedingProvs.push(idx);
          totalCost += getProvincePeaceCost(p, war);
          totalInfamy += p.isCapital ? 6.0 : 2.8;
        }
        if (validSelected.length > 0) {
          termsSummary.push(`Ceder ${validSelected.length} província(s) ocupada(s)`);
        }
      } else if (t === 'protectorate') {
        totalCost += PEACE_TERM_DEFS.protectorate.baseCost;
        totalInfamy += 6.5;
        termsSummary.push(`Tornar ${enemy.baseName || enemy.name} Protetorado`);
      } else if (t === 'vassalize') {
        totalCost += PEACE_TERM_DEFS.vassalize.baseCost;
        totalInfamy += 8.5;
        termsSummary.push(`Subjugar ${enemy.baseName || enemy.name} como Vassalo`);
      } else if (t === 'liberate_subject') {
        const hasSub = Object.values(state.countries).some((c) => c.overlordId === enemy.id && c.provinceCount > 0);
        if (hasSub) {
          totalCost += PEACE_TERM_DEFS.liberate_subject.baseCost;
          totalInfamy -= 3.0;
          termsSummary.push('Libertar subordinado');
        }
      }
    }
  }

  // Fatores de disposição para aceitar a paz (tratados possíveis bem abaixo de 100%)
  const enemyExhaustion = Number(enemy.warExhaustion || 0);
  const exhaustionBonus = Math.min(26, Math.round(enemyExhaustion * 0.45));
  const enemyCapOccupied = (state.provinces || []).some((p) => p.ownerId === enemy.id && p.isCapital && myOccSet.has(p.idx));
  const capitalBonus = enemyCapOccupied ? 16 : 0;
  const milRatio = (proposer.militaryPower || 1) / Math.max(1, enemy.militaryPower || 1);
  const milBonus = milRatio >= 2.2 ? 12 : milRatio >= 1.45 ? 6 : milRatio <= 0.65 ? -10 : 0;
  const goalLeverageBonus = goalHeldByProposer
    ? 10
    : goalTargetProvs.length === 0 && myScore >= 20
      ? 6
      : 0;

  // Para paz branca, inimigo considera exaustão e equilíbrio sem exigir vantagem
  const baseRequired = isWhitePeace ? -4 : totalCost;
  const willingness = Math.round(myScore + exhaustionBonus + capitalBonus + milBonus + goalLeverageBonus - baseRequired);
  const totalVictory = myScore >= 100;
  const accepted = willingness >= 0 || totalVictory;

  let reason = '';
  if (totalVictory) {
    reason = `${enemy.baseName || enemy.name} teve território ocupado e exército destruído: rendição incondicional (100%).`;
  } else if (accepted) {
    reason = isWhitePeace
      ? `${enemy.baseName || enemy.name} aceita encerrar o conflito sem perdas territoriais.`
      : `${enemy.baseName || enemy.name} aceita os termos propostos (placar + objetivo/exaustão superam o custo).`;
  } else {
    const missing = Math.abs(willingness);
    reason = `${enemy.baseName || enemy.name} recusa: faltam cerca de ${missing} pts de vantagem, objetivo de guerra ou exaustão inimiga.`;
  }

  return {
    ok: true,
    accepted,
    willingness,
    requiredScore: baseRequired,
    myScore,
    exhaustionBonus,
    capitalBonus,
    milBonus,
    goalLeverageBonus,
    goalHeldByProposer,
    totalCost,
    totalInfamy: Number(totalInfamy.toFixed(1)),
    cedingProvs,
    termsSummary,
    reason,
    enemyLeadId
  };
}

export function applyPeaceTreaty(
  state,
  warId,
  proposerId,
  terms = ['white_peace'],
  selectedProvIdxs = [],
  pushEvent = null,
  evictFn = null,
  options = {}
) {
  const evalRes = evaluatePeaceOffer(state, warId, proposerId, terms, selectedProvIdxs);
  if (!evalRes.ok) return { ok: false, message: evalRes.reason };
  if (!evalRes.accepted && !options?.forceAccept) {
    return { ok: false, accepted: false, message: evalRes.reason, evaluation: evalRes };
  }

  const warIdx = (state.wars || []).findIndex((w) => w.id === warId);
  if (warIdx < 0) return { ok: false, message: 'Guerra não encontrada.' };
  const war = state.wars[warIdx];
  const side = getWarSide(war, proposerId);
  const proposer = state.countries[proposerId];
  const enemy = state.countries[evalRes.enemyLeadId];
  const cleanTerms = Array.isArray(terms) && terms.length > 0 ? Array.from(new Set(terms)) : ['white_peace'];
  const isWhitePeace = cleanTerms.includes('white_peace') && cleanTerms.length === 1;

  const cededNames = [];

  if (!isWhitePeace) {
    // 1. Transfere SOMENTE províncias explicitamente anexadas pelo tratado / objetivo de guerra!
    for (const pIdx of evalRes.cedingProvs) {
      const p = state.provinces[pIdx];
      if (!p || p.ownerId === proposerId) continue;
      // Garante que o derrotado não fique completamente sem nenhuma província se estiver usando apenas annex_goal
      const enemyOwnedCount = state.provinces.filter((x) => x && x.ownerId === p.ownerId && x.inTheater !== false).length;
      if (enemyOwnedCount <= 1 && evalRes.myScore < 90 && !cleanTerms.includes('vassalize')) continue;
      const oldOwner = p.ownerId;
      p.ownerId = proposerId;
      p.isCapital = false;
      p.occupiedBy = null;
      p.occupationProgress = 0;
      p.occupationAttackerId = null;
      p.occupationDaysElapsed = 0;
      p.occupationDaysTotal = 0;
      p.militancy = Math.min(10, Number(((p.militancy || 1.5) + 1.9).toFixed(2)));
      cededNames.push(p.name);

      // Reatribui capital se a antiga capital foi cedida
      const stillHasCap = state.provinces.some((x) => x && x.ownerId === oldOwner && x.inTheater !== false && x.isCapital);
      if (!stillHasCap) {
        const nextCap = state.provinces.find((x) => x && x.ownerId === oldOwner && x.inTheater !== false);
        if (nextCap) nextCap.isCapital = true;
      }
    }

    // 2. Reparações
    if (cleanTerms.includes('reparations') && enemy && proposer) {
      const rep = Math.min(Math.max(400, Math.round((enemy.treasury || 600) * 0.45)), 1600);
      enemy.treasury = Math.max(0, (enemy.treasury || 0) - rep);
      enemy.treasuryExact = enemy.treasury;
      proposer.treasury = (proposer.treasury || 0) + rep;
      proposer.treasuryExact = (proposer.treasuryExact ?? proposer.treasury) + rep;
    }

    // 3. Humilhação
    if (cleanTerms.includes('humiliate') && enemy && proposer) {
      enemy.prestigeExact = Math.max(1, (enemy.prestigeExact ?? enemy.prestige ?? 10) - 22);
      enemy.prestige = Math.round(enemy.prestigeExact);
      proposer.prestigeExact = (proposer.prestigeExact ?? proposer.prestige ?? 10) + 14;
      proposer.prestige = Math.round(proposer.prestigeExact);
    }

    // 4. Libertar subordinado
    if (cleanTerms.includes('liberate_subject') && enemy) {
      const sub = Object.values(state.countries).find((c) => c.overlordId === enemy.id && c.provinceCount > 0);
      if (sub) {
        sub.overlordId = null;
        sub.subjectType = null;
        if (proposer) {
          proposer.prestigeExact = (proposer.prestigeExact ?? proposer.prestige ?? 10) + 10;
          proposer.prestige = Math.round(proposer.prestigeExact);
        }
      }
    }

    // 5. Subjugação (Protetorado / Vassalo)
    if ((cleanTerms.includes('vassalize') || cleanTerms.includes('protectorate')) && enemy && proposer && enemy.id !== proposer.id) {
      enemy.overlordId = proposer.id;
      enemy.subjectType = cleanTerms.includes('vassalize') ? 'vassal' : 'protectorate';
      proposer.prestigeExact = (proposer.prestigeExact ?? proposer.prestige ?? 10) + 14;
      proposer.prestige = Math.round(proposer.prestigeExact);
    }

    // Infâmia líquida
    if (proposer && evalRes.totalInfamy !== 0) {
      proposer.infamy = Number(Math.max(0, (proposer.infamy || 0) + evalRes.totalInfamy).toFixed(2));
    }
  }

  // Liberta TODAS as demais províncias ocupadas nesta guerra de volta aos seus donos reais!
  const allBelligerents = new Set([...war.attackers, ...war.defenders]);
  for (const p of state.provinces || []) {
    if (!p) continue;
    if (p.occupiedBy && allBelligerents.has(p.occupiedBy) && allBelligerents.has(p.ownerId)) {
      p.occupiedBy = null;
      p.occupationProgress = 0;
      p.occupationAttackerId = null;
      p.occupationDaysElapsed = 0;
      p.occupationDaysTotal = 0;
    } else if (!p.occupiedBy && p.occupationAttackerId && allBelligerents.has(p.occupationAttackerId) && allBelligerents.has(p.ownerId)) {
      p.occupationProgress = 0;
      p.occupationAttackerId = null;
      p.occupationDaysElapsed = 0;
      p.occupationDaysTotal = 0;
    }
  }

  // Encerra batalhas ativas entre os lados
  if (Array.isArray(state.battles)) {
    const keepBattles = [];
    for (const b of state.battles) {
      const aHit = allBelligerents.has(b.attacker?.leadCountryId);
      const dHit = allBelligerents.has(b.defender?.leadCountryId);
      if (aHit && dHit) {
        for (const u of state.units || []) {
          if (u.battleId === b.id) u.battleId = null;
        }
      } else {
        keepBattles.push(b);
      }
    }
    state.battles = keepBattles;
  }

  // Atualiza diplomacia e define trégua de 2 anos!
  const truceYear = (state.year || 1900) + 2;
  const truceMonth = state.month || 1;
  for (const a of war.attackers) {
    for (const d of war.defenders) {
      const rel = getRelRef(state, a, d);
      rel.war = false;
      rel.warScore = 0;
      rel.warId = null;
      rel.truceUntilYear = truceYear;
      rel.truceUntilMonth = truceMonth;
      rel.relation = isWhitePeace ? Math.max(-70, rel.relation) : Math.max(-130, rel.relation);
      if ((cleanTerms.includes('vassalize') || cleanTerms.includes('protectorate')) && enemy && proposer) {
        if ((a === proposer.id && d === enemy.id) || (d === proposer.id && a === enemy.id)) {
          rel.pact = 'alliance';
          rel.trade = true;
          rel.militaryAccess = true;
          rel.guaranteedBy = proposer.id;
          rel.sphereOwnerId = proposer.id;
        }
      }
    }
  }

  // Atualiza contagem de províncias nos países
  for (const c of Object.values(state.countries)) {
    if (c) c.provinceCount = 0;
  }
  for (const p of state.provinces || []) {
    if (p && state.countries[p.ownerId]) {
      state.countries[p.ownerId].provinceCount += 1;
    }
  }

  // Salva histórico
  if (!Array.isArray(state.warHistory)) state.warHistory = [];
  state.warHistory.unshift({
    id: war.id,
    name: war.name,
    isCanonical: war.isCanonical,
    winnerId: proposerId,
    loserId: evalRes.enemyLeadId,
    finalScore: side === 'attacker' ? war.warScore : -war.warScore,
    terms: evalRes.termsSummary,
    cededNames,
    endDate: `${String(state.day || 1).padStart(2, '0')}/${String(state.month || 1).padStart(2, '0')}/${state.year || 1900}`
  });
  if (state.warHistory.length > 25) state.warHistory.length = 25;

  state.wars.splice(warIdx, 1);

  if (typeof evictFn === 'function') evictFn();

  const summaryTxt = evalRes.termsSummary.join(' · ') || 'Paz Branca';
  if (pushEvent) {
    pushEvent(
      'diplomacy',
      `Tratado de Paz: ${war.name}`,
      `${proposer?.name || proposerId} impôs: ${summaryTxt}.${cededNames.length ? ` Territórios cedidos: ${cededNames.join(', ')}.` : ' Demais províncias ocupadas devolvidas.'}`
    );
  }

  return {
    ok: true,
    accepted: true,
    message: `Tratado de paz assinado! (${summaryTxt})`,
    cededNames
  };
}

function getWarElapsedDays(state, war) {
  const sy = war?.startDate?.year || state?.year || 1900;
  const sm = war?.startDate?.month || state?.month || 1;
  const sd = war?.startDate?.day || state?.day || 1;
  const curDays = (state?.year || 1900) * 365 + (state?.month || 1) * 30 + (state?.day || 1);
  const startDays = sy * 365 + sm * 30 + sd;
  return Math.max(0, curDays - startDays);
}

function pickAiPeaceTerms(state, war, winnerId, myScore) {
  const side = getWarSide(war, winnerId);
  const myOcc = side === 'attacker' ? war.occupiedByAttacker || [] : war.occupiedByDefender || [];
  const goalProvs = (war.warGoal?.targetProvIdxs || []).filter((idx) => {
    const p = state.provinces[idx];
    return p && p.ownerId !== winnerId && myOcc.includes(idx);
  });

  if (myScore < 16) {
    return { terms: ['white_peace'], provIdxs: [] };
  }
  const terms = [];
  let provIdxs = [];
  if (goalProvs.length > 0 && myScore >= 20) {
    terms.push('annex_goal');
  } else if (myOcc.length > 0 && myScore >= 28) {
    const bestOcc = myOcc
      .map((idx) => state.provinces[idx])
      .filter((p) => p && !p.isCapital && p.ownerId !== winnerId)
      .sort((a, b) => getProvincePeaceCost(a, war) - getProvincePeaceCost(b, war));
    if (bestOcc.length > 0) {
      terms.push('cede_occupied');
      provIdxs = [bestOcc[0].idx];
    }
  }
  if (myScore >= 22) terms.push('reparations');
  if (myScore >= 46) terms.push('humiliate');
  if (terms.length === 0) terms.push('white_peace');
  return { terms, provIdxs };
}

export function stepAiPeaceDecisions(state, pushEvent = null, evictFn = null) {
  if (!state || !Array.isArray(state.wars) || state.wars.length === 0) return;
  const pId = state.playerCountryId;
  const simDaysTotal = (state.year || 1900) * 365 + (state.month || 1) * 30 + (state.day || 1);

  for (const w of [...state.wars]) {
    if (!w) continue;
    recalculateWar(state, w);
    const warDays = getWarElapsedDays(state, w);
    const score = Number(w.warScore || 0);
    const playerInWar = w.attackers.includes(pId) || w.defenders.includes(pId);

    // 1. Guerras IA vs IA: paz negociada abaixo de 100% ou rendição total em 100%
    if (!playerInWar) {
      const winnerId = score >= 0 ? w.leadAttackerId : w.leadDefenderId;
      const loserId = score >= 0 ? w.leadDefenderId : w.leadAttackerId;
      const absScore = Math.abs(score);
      const stats = w._occStats || {};
      const winnerHoldsGoal = score >= 0 ? stats.goalHeldByAtk : stats.goalHeldByDef;
      const winnerEx = state.countries[winnerId]?.warExhaustion || 0;
      const loserEx = state.countries[loserId]?.warExhaustion || 0;

      let chosen = null;
      if (absScore >= 100) {
        chosen = pickAiPeaceTerms(state, w, winnerId, 100);
      } else if (absScore >= 40 || (winnerHoldsGoal && absScore >= 26 && warDays >= 45)) {
        const cand = pickAiPeaceTerms(state, w, winnerId, absScore);
        const evalRes = evaluatePeaceOffer(state, w.id, winnerId, cand.terms, cand.provIdxs);
        if (evalRes.accepted) chosen = cand;
      } else if (warDays >= 180 && absScore < 16 && (winnerEx + loserEx) >= 45) {
        chosen = { terms: ['white_peace'], provIdxs: [] };
      }

      if (chosen) {
        applyPeaceTreaty(state, w.id, winnerId, chosen.terms, chosen.provIdxs, pushEvent, evictFn);
      }
      continue;
    }

    // 2. Guerras envolvendo o Jogador: NPC pode exigir ou oferecer tratado de paz abaixo de 100%!
    if ((simDaysTotal - (w.lastAiPeaceOfferDay || 0)) < 45) continue;
    if (Array.isArray(state.pendingEvents) && state.pendingEvents.some((pe) => pe?._peaceProposalPayload?.warId === w.id)) {
      continue;
    }

    const playerInAtk = w.attackers.includes(pId);
    const aiLeadId = playerInAtk ? w.leadDefenderId : w.leadAttackerId;
    const aiSideScore = playerInAtk ? -score : score;
    const aiCountry = state.countries[aiLeadId];
    const playerCountry = state.countries[pId];
    if (!aiCountry || !playerCountry) continue;

    const stats = w._occStats || {};
    const aiHoldsGoal = playerInAtk ? stats.goalHeldByDef : stats.goalHeldByAtk;
    const aiExhaustion = aiCountry.warExhaustion || 0;
    const playerExhaustion = playerCountry.warExhaustion || 0;

    let offerTerms = null;
    let headline = '';
    let bodyDesc = '';

    if (aiSideScore >= 34 || (aiHoldsGoal && aiSideScore >= 24 && warDays >= 45)) {
      offerTerms = pickAiPeaceTerms(state, w, aiLeadId, aiSideScore);
      const evalCheck = evaluatePeaceOffer(state, w.id, aiLeadId, offerTerms.terms, offerTerms.provIdxs);
      const termsTxt = evalCheck.termsSummary.join(' · ') || 'Paz Branca';
      headline = `Proposta de Paz: ${aiCountry.baseName || aiCountry.name}`;
      bodyDesc = `${aiCountry.name} exige a assinatura de um tratado de paz em ${w.name} (vantagem inimiga: +${aiSideScore}%). Termos: ${termsTxt}.`;
    } else if (warDays >= 180 && Math.abs(aiSideScore) < 16 && (aiExhaustion >= 35 || playerExhaustion >= 30)) {
      offerTerms = { terms: ['white_peace'], provIdxs: [] };
      headline = `Trégua Proposta: ${aiCountry.baseName || aiCountry.name}`;
      bodyDesc = `Após longo desgaste em ${w.name}, ${aiCountry.name} propõe Paz Branca (retorno ao status quo sem perdas territoriais).`;
    } else if (aiSideScore <= -42 && warDays >= 60) {
      offerTerms = { terms: ['white_peace'], provIdxs: [] };
      headline = `Oferta de Rendição Parcial: ${aiCountry.baseName || aiCountry.name}`;
      bodyDesc = `Pressionado pelas suas forças (${score >= 0 ? '+' : ''}${score}%), ${aiCountry.name} solicita Paz Branca imediata — ou você pode rejeitar para exigir mais termos no painel de Guerras.`;
    }

    if (!offerTerms) continue;
    w.lastAiPeaceOfferDay = simDaysTotal;
    if (!Array.isArray(state.pendingEvents)) state.pendingEvents = [];

    const evalSummary = evaluatePeaceOffer(state, w.id, aiLeadId, offerTerms.terms, offerTerms.provIdxs);
    const termsLabel = evalSummary.termsSummary.join(' · ') || 'Paz Branca';

    state.pendingEvents.push({
      id: `peace_offer_${w.id}_${simDaysTotal}`,
      year: state.year || 1900,
      month: state.month || 1,
      category: 'diplomacy',
      title: headline,
      desc: bodyDesc,
      _peaceProposalPayload: {
        warId: w.id,
        proposerId: aiLeadId,
        terms: offerTerms.terms,
        provIdxs: offerTerms.provIdxs
      },
      choices: [
        {
          id: 'accept_npc_peace',
          label: 'Aceitar Tratado de Paz',
          desc: `Encerrar ${w.name} nos termos: ${termsLabel}.`
        },
        {
          id: 'reject_npc_peace',
          label: 'Recusar e Continuar Guerra',
          desc: 'Manter a campanha militar ativa até novas condições.'
        }
      ]
    });
  }
}

// ==========================================
// JUSTIFICATIVA EQUILIBRADA DA IA (SEM GUERRAS ALEATÓRIAS!)
// ==========================================

export function evaluateAiWarMotivation(state, attacker, target, rel, rankById = {}, options = {}) {
  if (!attacker || !target || attacker.id === target.id) {
    return { motivated: false, reason: 'Inválido' };
  }
  if (attacker.provinceCount <= 0 || target.provinceCount <= 0) {
    return { motivated: false, reason: 'Nação extinta' };
  }
  if (attacker.overlordId && attacker.overlordId !== target.id) {
    return { motivated: false, reason: 'Nação subordinada' };
  }
  if (rel?.war || isCountryAtWarWith(state, attacker.id, target.id)) {
    return { motivated: false, reason: 'Já em guerra' };
  }
  if (isTruceActive(state, attacker.id, target.id)) {
    return { motivated: false, reason: 'Trégua ativa' };
  }
  if (rel && ['alliance', 'defensive', 'non_aggression'].includes(rel.pact)) {
    return { motivated: false, reason: 'Pacto vigente' };
  }
  if ((attacker.warExhaustion || 0) >= 32) {
    return { motivated: false, reason: 'Alta exaustão de guerra' };
  }
  if (getCountryActiveWars(state, attacker.id).length > 0) {
    return { motivated: false, reason: 'Já está em conflito' };
  }

  const atkRank = rankById[attacker.id];
  const tgtInfamy = target.infamy || 0;
  const atkInfamy = attacker.infamy || 0;
  const milRatio = (attacker.militaryPower || 1) / Math.max(1, target.militaryPower || 1);
  const readiness = options?.readiness || null;
  const resourceOpp = options?.resourceOpportunity || attacker.aiResourceGoal || null;
  const isReadyOffensive = !readiness || readiness.score >= 52;

  // 1. Coalizão de Contenção contra Pária Internacional
  if (tgtInfamy >= 35 && atkRank?.isGreatPower && atkInfamy < 20) {
    return {
      motivated: true,
      cbType: 'containment',
      cbLabel: 'Guerra de Contenção',
      score: 90,
      reason: `${target.name} tornou-se Pária Internacional (infâmia ${tgtInfamy.toFixed(0)}).`
    };
  }

  // 2. Independência de subordinado forte com suserano desgastado
  if (attacker.overlordId === target.id && milRatio >= 0.65 && ((target.warExhaustion || 0) >= 24 || (rel?.relation || 0) <= -50)) {
    return {
      motivated: true,
      cbType: 'liberate_subject',
      cbLabel: 'Guerra de Independência',
      score: 75,
      reason: `Luta por soberania contra ${target.name}.`
    };
  }

  // Sem prontidão econômica/militar mínima, a IA não inicia guerras ofensivas
  if (!isReadyOffensive) {
    return {
      motivated: false,
      reason: `Nação despreparada (prontidão ${readiness.score}/100).`
    };
  }

  // 3. Reivindicação ativa já justificada + vantagem ou relação péssima
  if (rel?.justifiedBy === attacker.id && milRatio >= 1.15 && atkInfamy < 28) {
    return {
      motivated: true,
      cbType: rel.cbType || 'territorial_claim',
      cbLabel: rel.cbLabel || 'Reivindicação Territorial',
      score: 80,
      reason: `Casus Belli ativo contra ${target.name}.`
    };
  }

  // 4. Guerra viável por recurso estratégico escasso (custo-benefício avaliado pela IA governante)
  if (
    resourceOpp &&
    resourceOpp.targetId === target.id &&
    atkInfamy < 22 &&
    milRatio >= 1.25 &&
    (!readiness || readiness.score >= 56)
  ) {
    return {
      motivated: true,
      cbType: 'resource_claim',
      cbLabel: resourceOpp.cbLabel || `Acesso Estratégico a ${resourceOpp.resLabel}`,
      score: Math.min(88, 48 + Math.round((resourceOpp.viability || 20) * 0.55)),
      reason: `Interesse estratégico em ${resourceOpp.resLabel} (${resourceOpp.targetProvName}, vantagem ${resourceOpp.milRatio}x).`
    };
  }

  // 5. Rivalidade profunda (relação <= -85) + superioridade militar + infâmia baixa
  if ((rel?.relation || 0) <= -85 && milRatio >= 1.35 && atkInfamy < 18) {
    return {
      motivated: true,
      cbType: 'territorial_claim',
      cbLabel: 'Reivindicação Territorial',
      score: 62,
      reason: `Tensão diplomática extrema (${rel.relation}) com vantagem militar.`
    };
  }

  // 6. Expansão colonial histórica (somente até 1938, GP/SP civilizada vs não civilizada, baixa infâmia)
  if (
    (state.year || 1900) <= 1938 &&
    atkRank?.isGreatPower &&
    attacker.civilized !== false &&
    target.civilized === false &&
    !target.overlordId &&
    atkInfamy < 14 &&
    milRatio >= 1.85 &&
    (rel?.relation || 0) <= -30
  ) {
    return {
      motivated: true,
      cbType: 'colonial_protectorate',
      cbLabel: 'Estabelecer Protetorado',
      score: 58,
      reason: `Expansão colonial contra nação não civilizada com relação hostil.`
    };
  }

  return { motivated: false, reason: 'Sem motivação real suficiente.' };
}

// ==========================================
// GUERRAS CANÔNICAS NO INÍCIO DE CADA ÉPOCA
// ==========================================

export const CANONICAL_WARS_BY_ERA = {
  1900: [
    {
      id: 'canon_1900_boxer',
      name: 'Levante e Guerra dos Boxers',
      description: 'A Aliança das Oito Nações intervém militarmente contra o Império Qing em defesa das legações em Pequim.',
      leadAttackerId: 'UK',
      leadDefenderId: 'CN',
      attackers: ['UK', 'FR', 'DE', 'RU', 'JP', 'US', 'IT', 'AH'],
      defenders: ['CN'],
      cbType: 'imperial_vassal',
      cbLabel: 'Intervenção das Oito Nações',
      initialOccupiedByAttacker: 1
    }
  ],
  1914: [
    {
      id: 'canon_1914_great_war',
      name: 'A Grande Guerra (1914)',
      description: 'As Potências Centrais e a Tríplice Entente colidem na Europa em frentes de trincheiras, fortes e grandes exércitos.',
      leadAttackerId: 'DE',
      leadDefenderId: 'FR',
      attackers: ['DE', 'AH', 'TR'],
      defenders: ['FR', 'UK', 'RU', 'RS', 'BE'],
      cbType: 'revisionist_claim',
      cbLabel: 'Hegemonia Europeia',
      initialOccupiedByAttacker: 1,
      fortifyDefenderBorder: true
    }
  ],
  1919: [
    {
      id: 'canon_1919_polish_soviet',
      name: 'Guerra Polaco-Soviética',
      description: 'A recém-restaurada República da Polônia e a Rússia Soviética disputam as fronteiras do Leste Europeu.',
      leadAttackerId: 'PL',
      leadDefenderId: 'RU',
      attackers: ['PL'],
      defenders: ['RU'],
      cbType: 'revisionist_claim',
      cbLabel: 'Fronteira Oriental',
      initialOccupiedByAttacker: 1
    },
    {
      id: 'canon_1919_greco_turkish',
      name: 'Guerra Greco-Turca',
      description: 'Após a Primeira Guerra Mundial, forças gregas avançam na Anatólia diante da resistência nacionalista turca.',
      leadAttackerId: 'GR',
      leadDefenderId: 'TR',
      attackers: ['GR'],
      defenders: ['TR'],
      cbType: 'revisionist_claim',
      cbLabel: 'Campanha da Anatólia',
      initialOccupiedByAttacker: 1
    }
  ],
  1936: [
    {
      id: 'canon_1936_sino_japanese',
      name: 'Conflito Sino-Japonês (Norte da China)',
      description: 'Incursões japonesas pressionam o norte da China após a ocupação da Manchúria.',
      leadAttackerId: 'JP',
      leadDefenderId: 'CN',
      attackers: ['JP'],
      defenders: ['CN'],
      cbType: 'revisionist_claim',
      cbLabel: 'Expansão na Manchúria',
      initialOccupiedByAttacker: 1
    }
  ],
  1950: [
    {
      id: 'canon_1950_indochina',
      name: 'Primeira Guerra da Indochina',
      description: 'O Viet Minh luta pela independência contra a presença colonial francesa na Indochina.',
      leadAttackerId: 'VN',
      leadDefenderId: 'FR',
      attackers: ['VN'],
      defenders: ['FR'],
      cbType: 'decolonize',
      cbLabel: 'Independência Nacional',
      initialOccupiedByAttacker: 1
    }
  ],
  1991: [
    {
      id: 'canon_1991_gulf_war',
      name: 'Guerra do Golfo',
      description: 'Coalizão internacional liderada pelos Estados Unidos enfrenta o Iraque após a invasão do Kuwait.',
      leadAttackerId: 'US',
      leadDefenderId: 'IQ',
      attackers: ['US', 'UK', 'FR', 'SA'],
      defenders: ['IQ'],
      cbType: 'containment',
      cbLabel: 'Resolução de Contenção (ONU)',
      initialOccupiedByAttacker: 1
    }
  ],
  2026: [
    {
      id: 'canon_2026_russo_ukrainian',
      name: 'Guerra Russo-Ucraniana',
      description: 'Conflito de alta intensidade no leste e sul da Ucrânia com frentes fortificadas e guerras de posição.',
      leadAttackerId: 'RU',
      leadDefenderId: 'UA',
      attackers: ['RU'],
      defenders: ['UA'],
      cbType: 'strategic_intervention',
      cbLabel: 'Disputa Territorial do Leste',
      initialOccupiedByAttacker: 1,
      fortifyDefenderBorder: true
    }
  ]
};

function spawnFrontlineUnit(state, ownerId, prov, type = 'infantry', tag = '1ª') {
  if (!prov || !state.countries[ownerId]) return null;
  if (!Array.isArray(state.units)) state.units = [];
  const anchor = getLandAnchorForProvince(prov.idx);
  const spec = getUnitEraSpec(type, state.year || 1900);
  const str = type === 'infantry' ? 24 : type === 'artillery' ? 14 : 18;
  const u = {
    id: `u_canon_${ownerId}_${prov.idx}_${state.units.length}`,
    name: `${spec.name} (${tag})`,
    ownerId,
    type,
    domain: 'land',
    provIdx: prov.idx,
    lon: anchor[0],
    lat: anchor[1],
    strength: str,
    strengthExact: str,
    maxStrength: str,
    composition: { [type]: str },
    morale: 95,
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
  ensureUnitComposition(u);
  state.units.push(u);
  return u;
}

export function seedCanonicalWarsForState(state) {
  if (!state) return;
  ensureStateWars(state);
  const era = state.year || 1900;
  const defs = CANONICAL_WARS_BY_ERA[era] || [];

  for (const def of defs) {
    const validAtk = def.attackers.filter((cid) => state.countries[cid]?.provinceCount > 0);
    const validDef = def.defenders.filter((cid) => state.countries[cid]?.provinceCount > 0);
    if (validAtk.length === 0 || validDef.length === 0) continue;

    const leadAtk = validAtk.includes(def.leadAttackerId) ? def.leadAttackerId : validAtk[0];
    const leadDef = validDef.includes(def.leadDefenderId) ? def.leadDefenderId : validDef[0];

    // Seleciona província de frente (mais próxima da fronteira / litoral)
    const defProvs = (state.provinces || []).filter((p) => p.ownerId === leadDef && p.inTheater !== false);
    if (defProvs.length === 0) continue;
    const atkCap = (state.provinces || []).find((p) => p.ownerId === leadAtk && p.inTheater !== false && p.isCapital)
      || (state.provinces || []).find((p) => p.ownerId === leadAtk && p.inTheater !== false);

    let frontProvs = [...defProvs].filter((p) => !p.isCapital);
    if (frontProvs.length === 0) frontProvs = [...defProvs];
    if (atkCap && Array.isArray(atkCap.center)) {
      frontProvs.sort((a, b) => {
        const da = Array.isArray(a.center) ? Math.hypot(a.center[0] - atkCap.center[0], a.center[1] - atkCap.center[1]) : 9999;
        const db = Array.isArray(b.center) ? Math.hypot(b.center[0] - atkCap.center[0], b.center[1] - atkCap.center[1]) : 9999;
        return da - db;
      });
    }

    const goalProv = frontProvs[0];
    const war = createOrGetWar(state, leadAtk, leadDef, {
      id: def.id,
      name: def.name,
      description: def.description,
      isCanonical: true,
      attackers: validAtk,
      defenders: validDef,
      cbType: def.cbType,
      cbLabel: def.cbLabel,
      warGoal: {
        type: 'annex_goal',
        label: `Objetivo: ${goalProv.name}`,
        targetCountryId: leadDef,
        targetProvIdxs: [goalProv.idx]
      },
      autoCallOverlords: false
    });

    if (!war) continue;

    // Marca fortificações fronteiriças realistas
    if (def.fortifyDefenderBorder) {
      for (let i = 0; i < Math.min(3, defProvs.length); i++) {
        defProvs[i].fortLevel = Math.max(defProvs[i].fortLevel || 0, 2);
      }
    } else if (goalProv) {
      goalProv.fortLevel = Math.max(goalProv.fortLevel || 0, 1);
    }

    // Ocupação inicial realista (NÃO anexação: ownerId permanece do defensor!)
    const occCount = Math.min(def.initialOccupiedByAttacker || 0, Math.max(0, defProvs.length - 1));
    for (let i = 0; i < occCount; i++) {
      const op = frontProvs[i];
      if (!op) continue;
      op.occupiedBy = leadAtk;
      op.occupationProgress = 100;
      op.occupationAttackerId = null;
      op.occupationDaysElapsed = 10;
      op.occupationDaysTotal = 10;
      // Posiciona força atacante na província ocupada
      spawnFrontlineUnit(state, leadAtk, op, 'infantry', 'Vanguarda');
    }

    // Posiciona defensor na segunda linha / capital para permitir contra-ataques e cercos visuais
    const defHoldProv = frontProvs[occCount] || defProvs.find((p) => p.isCapital) || defProvs[0];
    if (defHoldProv) {
      spawnFrontlineUnit(state, leadDef, defHoldProv, 'infantry', 'Guarnição');
      if (def.fortifyDefenderBorder) {
        defHoldProv.fortLevel = Math.max(defHoldProv.fortLevel || 0, 2);
      }
    }

    recalculateWar(state, war);
    if (occCount > 0) {
      const occStats = war._occStats || {};
      war.occupationScoreExact = Math.min(
        14,
        Math.round((occStats.defOccRatio || 0) * 42 + (occStats.goalHeldByAtk ? 5 : 0))
      );
      recalculateWar(state, war);
    }
  }
}
