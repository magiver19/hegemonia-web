// Protocolo de sincronização incremental + buffers transferíveis (zero-copy)
// entre sim.worker.js e main.js para eliminar structuredClone de ~1.7 MB a cada dia.

import { RESOURCES } from '../data/resources.js';

const RES_IDS = RESOURCES.map((r) => r.id);
const RES_LEN = RES_IDS.length; // 12

export const PROV_NUM_STRIDE = 76;
// 37 escalares base + RES_LEN (stockpile) + 15 (trends escalares) + 3*RES_LEN (trends.resources)
// + 9 (tradeStats escalares) + 2*RES_LEN (tradeStats produced/consumed) + 5 (reforms)
// + 4 (strataTotals) + 6 (popEffects) + 8 (rankBreakdown) + 5 (tributeStats) = 89 + 6*RES_LEN = 161
export const COUNTRY_NUM_STRIDE = 89 + RES_LEN * 6;

function diploRelSig(r) {
  if (!r) return '';
  return `${r.relation ?? 0}|${r.pact || ''}|${r.trade ? 1 : 0}|${r.war ? 1 : 0}|${r.embargo ? 1 : 0}|${r.warScore ?? 0}|${r.militaryAccess ? 1 : 0}|${r.researchPact ? 1 : 0}|${r.guaranteedBy || ''}|${r.sphereOwnerId || ''}|${r.justifiedBy || ''}|${r.cbType || ''}|${r.cbLabel || ''}`;
}

function provMetaSig(p) {
  const eco = p.economy;
  const imp = p.strata?.imperial;
  const foc = p.focus;
  let boostsKey = '';
  if (p.focusBoosts) {
    for (const k in p.focusBoosts) {
      boostsKey += `${k}:${p.focusBoosts[k]};`;
    }
  }
  const focKey = foc
    ? `${foc.id || ''}:${foc.name || ''}:${foc.short || ''}:${foc.targetStratum || ''}:${foc.blockedReason ?? '~'}:${foc.statusLabel || ''}`
    : '';
  return `${p.ownerId || ''}|${p.occupiedBy || ''}|${p.occupationAttackerId || ''}|${p.isCapital ? 1 : 0}|${p.inTheater === false ? 0 : 1}|${p.climate ? 1 : 0}|${eco?.climateId || ''}|${eco?.climateName || ''}|${eco?.seasonName || ''}|${eco?.terrainLabel || ''}|${imp?.label || ''}|${focKey}|${boostsKey}`;
}

function unitSig(u) {
  let compKey = '';
  if (u.composition) {
    for (const k in u.composition) compKey += `${k}:${u.composition[k]};`;
  }
  const edge = u.onEdge;
  const res = u.resumeOrder;
  return `${u.ownerId}|${u.name}|${u.type}|${u.domain}|${u.provIdx ?? ''}|${u.originProvIdx ?? ''}|${u.returnProvIdx ?? ''}|${u.lon}|${u.lat}|${u.strength}|${u.strengthExact ?? ''}|${u.maxStrength ?? ''}|${compKey}|${u.hp}|${u.maxHp}|${u.batches ?? ''}|${u.morale}|${u.maxMorale}|${u.battleId || ''}|${u.retreating ? 1 : 0}|${u.retreatGraceDays ?? 0}|${u.lastBattleId || ''}|${u.evacuating ? 1 : 0}|${u.embarked ? 1 : 0}|${u.atSea ? 1 : 0}|${u.moving ? 1 : 0}|${u.destProvIdx ?? ''}|${u.destCoord ? `${u.destCoord[0]},${u.destCoord[1]}` : ''}|${u.routeId || 0}|${u.supportTargetId || ''}|${u.route ? u.route.length : -1}|${u.segIdx ?? 0}|${u.segProgressKm ?? 0}|${u.remainingKm ?? 0}|${u.totalKm ?? 0}|${u.etaDays ?? 0}|${u.originName || ''}|${u.destName || ''}|${edge ? `${edge.a},${edge.b},${edge.distFromA}` : ''}|${res ? `${res.destProvIdx ?? ''},${res.destCoord?.[0] ?? ''},${res.destCoord?.[1] ?? ''}` : ''}`;
}

function countryMetaSig(c) {
  let decKey = '';
  if (c.activeDecisions) {
    for (const k in c.activeDecisions) decKey += `${k}:${c.activeDecisions[k]};`;
  }
  const ag = c.aiResourceGoal;
  const agKey = ag ? `${ag.targetId || ''}:${ag.resId || ''}:${ag.viability ?? ''}:${ag.milRatio ?? ''}:${ag.readinessScore ?? ''}` : '';
  return `${c.name || ''}|${c.baseName || ''}|${c.continentId || ''}|${c.color || ''}|${c.government || ''}|${c.ideology || ''}|${c.civilized ? 1 : 0}|${c.overlordId || ''}|${c.subjectType || ''}|${c.rankTier || ''}|${c.rankTierLabel || ''}|${c.marketPrivilegeLabel || ''}|${c.aiPriority || ''}|${agKey}|${decKey}|${c.strataTotals ? 1 : 0}|${c.popEffects ? 1 : 0}|${c.rankBreakdown ? 1 : 0}|${c.tributeStats ? 1 : 0}|${c.tradeStats ? 1 : 0}|${c.trends ? 1 : 0}|${c.reforms ? 1 : 0}`;
}

function packProvinceNumbers(provinces, outBuf) {
  const len = provinces.length;
  for (let i = 0; i < len; i++) {
    const p = provinces[i];
    const base = i * PROV_NUM_STRIDE;
    if (!p) continue;
    outBuf[base + 0] = p.population ?? 0;
    outBuf[base + 1] = p.popExact ?? p.population ?? 0;
    outBuf[base + 2] = p.literacy ?? 0;
    outBuf[base + 3] = p.militancy ?? 0;
    outBuf[base + 4] = p.consciousness ?? 0;
    outBuf[base + 5] = p.wealth ?? 0;
    outBuf[base + 6] = p.industrialIndex ?? 0;
    outBuf[base + 7] = p.troops ?? 0;
    outBuf[base + 8] = p.infraLevel ?? 1;
    outBuf[base + 9] = p.fortLevel ?? 0;
    outBuf[base + 10] = p.barracksLevel ?? 0;
    outBuf[base + 11] = p.portLevel ?? 0;
    outBuf[base + 12] = p.occupationProgress ?? 0;
    outBuf[base + 13] = p.occupationDaysTotal ?? 0;
    outBuf[base + 14] = p.occupationDaysElapsed ?? 0;

    const eco = p.economy;
    if (eco) {
      outBuf[base + 15] = eco.climateAgriMod ?? 1;
      outBuf[base + 16] = eco.terrainInfraMult ?? 1;
      outBuf[base + 17] = eco.rgoOutput ?? 0;
      outBuf[base + 18] = eco.factoryOutput ?? 0;
      outBuf[base + 19] = eco.productionValue ?? 0;
      outBuf[base + 20] = eco.demandValue ?? 0;
      outBuf[base + 21] = eco.consumptionValue ?? 0;
      outBuf[base + 22] = eco.dailyRgoOutput ?? 0;
      outBuf[base + 23] = eco.dailyFactoryOutput ?? 0;
      outBuf[base + 24] = eco.dailyDemandValue ?? 0;
      outBuf[base + 25] = eco.dailyConsumptionValue ?? 0;
      outBuf[base + 26] = eco.satisfaction ?? 0;
      outBuf[base + 27] = eco.foodSatisfaction ?? 0;
      outBuf[base + 28] = eco.goodsSatisfaction ?? 0;
      outBuf[base + 29] = eco.netBalance ?? 0;
      outBuf[base + 30] = eco.dailyNetBalance ?? 0;
    }

    const tr = p.trends;
    if (tr) {
      outBuf[base + 31] = tr.population ?? 0;
      outBuf[base + 32] = tr.literacy ?? 0;
      outBuf[base + 33] = tr.militancy ?? 0;
      outBuf[base + 34] = tr.wealth ?? 0;
      outBuf[base + 35] = tr.rgoOutput ?? 0;
      outBuf[base + 36] = tr.factoryOutput ?? 0;
      outBuf[base + 37] = tr.satisfaction ?? 0;
      outBuf[base + 38] = tr.netBalance ?? 0;
    }

    const pe = p.popEffects;
    if (pe) {
      outBuf[base + 39] = pe.adminPct ?? 0;
      outBuf[base + 40] = pe.workforcePct ?? 0;
      outBuf[base + 41] = pe.researchPct ?? 0;
      outBuf[base + 42] = pe.stabilityPct ?? 0;
    }

    const pops = p.pops;
    if (pops) {
      outBuf[base + 43] = pops.rural ?? 0;
      outBuf[base + 44] = pops.workers ?? 0;
      outBuf[base + 45] = pops.artisans ?? 0;
      outBuf[base + 46] = pops.bureaucrats ?? 0;
      outBuf[base + 47] = pops.soldiers ?? 0;
      outBuf[base + 48] = pops.elites ?? 0;
    }

    const st = p.strata;
    if (st) {
      const poor = st.poor;
      if (poor) {
        outBuf[base + 49] = poor.farmers ?? 0;
        outBuf[base + 50] = poor.miners ?? 0;
        outBuf[base + 51] = poor.laborers ?? 0;
        outBuf[base + 52] = poor.serfs_slaves ?? 0;
        outBuf[base + 53] = poor.soldiers ?? 0;
        outBuf[base + 54] = poor.total ?? 0;
      }
      const mid = st.middle;
      if (mid) {
        outBuf[base + 55] = mid.clergy ?? 0;
        outBuf[base + 56] = mid.intellectuals ?? 0;
        outBuf[base + 57] = mid.artisans ?? 0;
        outBuf[base + 58] = mid.clerks ?? 0;
        outBuf[base + 59] = mid.total ?? 0;
      }
      const rich = st.rich;
      if (rich) {
        outBuf[base + 60] = rich.aristocrats ?? 0;
        outBuf[base + 61] = rich.bureaucrats ?? 0;
        outBuf[base + 62] = rich.capitalists ?? 0;
        outBuf[base + 63] = rich.total ?? 0;
      }
      const imp = st.imperial;
      if (imp) {
        outBuf[base + 64] = imp.monarch ?? 0;
        outBuf[base + 65] = imp.princes ?? 0;
        outBuf[base + 66] = imp.court ?? 0;
        outBuf[base + 67] = imp.totalPeople ?? 0;
      }
    }

    const fac = p.factories;
    if (fac) {
      outBuf[base + 68] = fac.steel ?? 0;
      outBuf[base + 69] = fac.consumer_goods ?? 0;
      outBuf[base + 70] = fac.machinery ?? 0;
      outBuf[base + 71] = fac.armaments ?? 0;
    }

    const foc = p.focus;
    if (foc) {
      outBuf[base + 72] = foc.progress ?? 0;
      outBuf[base + 73] = foc.cycles ?? 0;
      outBuf[base + 74] = foc.acceptance ?? 0;
      outBuf[base + 75] = foc.speedPerDay ?? 0;
    }
  }
}

function packCountryNumbers(countryList, outBuf) {
  for (let i = 0; i < countryList.length; i++) {
    const c = countryList[i];
    const base = i * COUNTRY_NUM_STRIDE;
    if (!c) continue;

    outBuf[base + 0] = c.treasury ?? 0;
    outBuf[base + 1] = c.treasuryExact ?? c.treasury ?? 0;
    outBuf[base + 2] = c.taxRate ?? 0;
    outBuf[base + 3] = c.tariffRate ?? 0;
    outBuf[base + 4] = c.eduSpend ?? 0;
    outBuf[base + 5] = c.milSpend ?? 0;
    outBuf[base + 6] = c.socSpend ?? 0;
    outBuf[base + 7] = c.dailyIncome ?? 0;
    outBuf[base + 8] = c.dailyExpense ?? 0;
    outBuf[base + 9] = c.monthlyIncome ?? 0;
    outBuf[base + 10] = c.monthlyExpense ?? 0;
    outBuf[base + 11] = c.gdp ?? 0;
    outBuf[base + 12] = c.prestige ?? 0;
    outBuf[base + 13] = c.prestigeExact ?? c.prestige ?? 0;
    outBuf[base + 14] = c.industrialScore ?? 0;
    outBuf[base + 15] = c.militaryPower ?? 0;
    outBuf[base + 16] = c.totalPop ?? 0;
    outBuf[base + 17] = c.avgLiteracy ?? 0;
    outBuf[base + 18] = c.avgMilitancy ?? 0;
    outBuf[base + 19] = c.provinceCount ?? 0;
    outBuf[base + 20] = c.maxFocuses ?? 1;
    outBuf[base + 21] = c.westernization ?? 0;
    outBuf[base + 22] = c.infamy ?? 0;
    outBuf[base + 23] = c.warExhaustion ?? 0;
    outBuf[base + 24] = c.diploPoints ?? 0;
    outBuf[base + 25] = c.diploPointsCap ?? 10;
    outBuf[base + 26] = c.techBase ?? 1;
    outBuf[base + 27] = c.rank ?? 999;
    outBuf[base + 28] = c.rankScore ?? 0;
    outBuf[base + 29] = c.isGreatPower ? 1 : 0;
    outBuf[base + 30] = c.marketPriority ?? 999;
    outBuf[base + 31] = c.popExactTotal ?? 0;
    outBuf[base + 32] = c.litExact ?? 0;
    outBuf[base + 33] = c.diploGainPerDay ?? 0;

    let off = base + 34;

    const ref = c.reforms;
    outBuf[off++] = ref?.suffrage ?? 0;
    outBuf[off++] = ref?.press ?? 0;
    outBuf[off++] = ref?.education ?? 0;
    outBuf[off++] = ref?.labor ?? 0;
    outBuf[off++] = ref?.healthcare ?? 0;

    const st = c.strataTotals;
    outBuf[off++] = st?.poor ?? 0;
    outBuf[off++] = st?.middle ?? 0;
    outBuf[off++] = st?.rich ?? 0;
    outBuf[off++] = st?.imperialPeople ?? 0;

    const pe = c.popEffects;
    outBuf[off++] = pe?.adminPct ?? 0;
    outBuf[off++] = pe?.workforcePct ?? 0;
    outBuf[off++] = pe?.researchPct ?? 0;
    outBuf[off++] = pe?.stabilityPct ?? 0;
    outBuf[off++] = pe?.manpowerK ?? 0;
    outBuf[off++] = pe?.taxYield ?? 0;

    const rb = c.rankBreakdown;
    outBuf[off++] = rb?.prestige ?? 0;
    outBuf[off++] = rb?.industry ?? 0;
    outBuf[off++] = rb?.military ?? 0;
    outBuf[off++] = rb?.economy ?? 0;
    outBuf[off++] = rb?.empire ?? 0;
    outBuf[off++] = rb?.infamyPenalty ?? 0;
    outBuf[off++] = rb?.civMult ?? 1;
    outBuf[off++] = rb?.subjectsCount ?? 0;

    const ts = c.tributeStats;
    outBuf[off++] = ts?.receivedGold ?? 0;
    outBuf[off++] = ts?.paidGold ?? 0;
    outBuf[off++] = ts?.receivedGoods ?? 0;
    outBuf[off++] = ts?.paidGoods ?? 0;
    outBuf[off++] = ts?.subjectsCount ?? 0;

    const stk = c.stockpile;
    for (let r = 0; r < RES_LEN; r++) {
      outBuf[off++] = stk?.[RES_IDS[r]] ?? 0;
    }

    const tr = c.trends;
    outBuf[off++] = tr?.treasury ?? 0;
    outBuf[off++] = tr?.gdp ?? 0;
    outBuf[off++] = tr?.totalPop ?? 0;
    outBuf[off++] = tr?.avgLiteracy ?? 0;
    outBuf[off++] = tr?.avgMilitancy ?? 0;
    outBuf[off++] = tr?.industrialScore ?? 0;
    outBuf[off++] = tr?.militaryPower ?? 0;
    outBuf[off++] = tr?.prestige ?? 0;
    outBuf[off++] = tr?.rgoValue ?? 0;
    outBuf[off++] = tr?.industryValue ?? 0;
    outBuf[off++] = tr?.demandValue ?? 0;
    outBuf[off++] = tr?.consumptionValue ?? 0;
    outBuf[off++] = tr?.exportsValue ?? 0;
    outBuf[off++] = tr?.importsValue ?? 0;
    outBuf[off++] = tr?.tradeBalance ?? 0;

    const trRes = tr?.resources;
    for (let r = 0; r < RES_LEN; r++) {
      const rr = trRes?.[RES_IDS[r]];
      outBuf[off++] = rr?.prodDelta ?? 0;
      outBuf[off++] = rr?.conDelta ?? 0;
      outBuf[off++] = rr?.stkDelta ?? 0;
    }

    const td = c.tradeStats;
    outBuf[off++] = td?.rgoValue ?? 0;
    outBuf[off++] = td?.industryValue ?? 0;
    outBuf[off++] = td?.demandValue ?? 0;
    outBuf[off++] = td?.consumptionValue ?? 0;
    outBuf[off++] = td?.exportsValue ?? 0;
    outBuf[off++] = td?.importsValue ?? 0;
    outBuf[off++] = td?.tradeBalance ?? 0;
    outBuf[off++] = td?.dailyExportsValue ?? 0;
    outBuf[off++] = td?.dailyImportsValue ?? 0;

    const tdProd = td?.produced;
    const tdCons = td?.consumed;
    for (let r = 0; r < RES_LEN; r++) {
      const rid = RES_IDS[r];
      outBuf[off++] = tdProd?.[rid] ?? 0;
      outBuf[off++] = tdCons?.[rid] ?? 0;
    }
  }
}

export class TickSyncEncoder {
  constructor() {
    this.epoch = 0;
    this.seq = 0;
    this.provMetaSigs = [];
    this.countryMetaSigs = new Map();
    this.activeCountryIds = new Set();
    this.unitStateCache = new Map(); // id -> { sig, routeId, hasRoute }
    this.lastUnitOrder = [];
    this.diploSigs = new Map();
    this.chronicleLen = 0;
    this.chronicleTailSig = '';
    this.firedLen = 0;
    this.firedTail = '';
    this.warHistLen = 0;
    this.warHistTailSig = '';
    this.canonicalKeys = new Set();
  }

  resetFromState(state) {
    this.epoch += 1;
    this.seq = 0;
    if (!state) return;

    const provs = state.provinces || [];
    this.provMetaSigs = new Array(provs.length);
    for (let i = 0; i < provs.length; i++) {
      this.provMetaSigs[i] = provs[i] ? provMetaSig(provs[i]) : '';
    }

    this.countryMetaSigs.clear();
    this.activeCountryIds.clear();
    const countries = state.countries || {};
    for (const cid in countries) {
      const c = countries[cid];
      if (!c) continue;
      if (c.provinceCount > 0) this.activeCountryIds.add(cid);
      this.countryMetaSigs.set(cid, countryMetaSig(c));
    }

    this.unitStateCache.clear();
    const units = state.units || [];
    this.lastUnitOrder = new Array(units.length);
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u) {
        this.lastUnitOrder[i] = null;
        continue;
      }
      this.lastUnitOrder[i] = u.id;
      this.unitStateCache.set(u.id, {
        sig: unitSig(u),
        routeId: u.routeId || 0,
        hasRoute: Boolean(u.route)
      });
    }

    this.diploSigs.clear();
    const diplo = state.diplomacy || {};
    for (const k in diplo) {
      if (diplo[k]) this.diploSigs.set(k, diploRelSig(diplo[k]));
    }

    const ch = state.chronicle || [];
    this.chronicleLen = ch.length;
    const chLast = ch.length > 0 ? ch[ch.length - 1] : null;
    this.chronicleTailSig = chLast ? `${chLast.year}|${chLast.month}|${chLast.type}|${chLast.title}` : '';

    const fe = state.firedEvents || [];
    this.firedLen = fe.length;
    this.firedTail = fe.length > 0 ? fe[fe.length - 1] : '';

    const wh = state.warHistory || [];
    this.warHistLen = wh.length;
    const whLast = wh.length > 0 ? wh[wh.length - 1] : null;
    this.warHistTailSig = whLast ? `${whLast.id || whLast.name || ''}|${whLast.endYear || ''}|${whLast.endMonth || ''}` : '';

    this.canonicalKeys.clear();
    const cc = state.canonicalChains || {};
    for (const k in cc) this.canonicalKeys.add(k);
  }

  buildTickDelta(state) {
    this.seq += 1;
    const provs = state.provinces || [];
    const provNumArr = new Float64Array(provs.length * PROV_NUM_STRIDE);
    packProvinceNumbers(provs, provNumArr);

    const provMetaDiffs = [];
    for (let i = 0; i < provs.length; i++) {
      const p = provs[i];
      if (!p) continue;
      const sig = provMetaSig(p);
      if (sig !== this.provMetaSigs[i]) {
        this.provMetaSigs[i] = sig;
        provMetaDiffs.push({
          idx: i,
          ownerId: p.ownerId,
          occupiedBy: p.occupiedBy ?? null,
          occupationAttackerId: p.occupationAttackerId ?? null,
          isCapital: Boolean(p.isCapital),
          inTheater: p.inTheater !== false,
          climate: p.climate || null,
          climateId: p.economy?.climateId || 'temperate',
          climateName: p.economy?.climateName || 'Temperado',
          seasonName: p.economy?.seasonName || 'Ano Todo',
          terrainLabel: p.economy?.terrainLabel || '',
          impLabel: p.strata?.imperial?.label || 'Nobreza',
          focus: p.focus || null,
          focusBoosts: p.focusBoosts || null
        });
      }
    }

    // Active countries: pack numeric fields into transferable Float64Array + sparse meta diffs
    const countries = state.countries || {};
    const countryIds = [];
    const countryObjs = [];
    const nextActiveIds = new Set();
    const countryMetaDiffs = [];
    for (const cid in countries) {
      const c = countries[cid];
      if (!c) continue;
      const isActive = c.provinceCount > 0;
      const wasActive = this.activeCountryIds.has(cid);
      if (isActive) nextActiveIds.add(cid);
      if (isActive || wasActive) {
        countryIds.push(cid);
        countryObjs.push(c);
        const msig = countryMetaSig(c);
        if (msig !== this.countryMetaSigs.get(cid)) {
          this.countryMetaSigs.set(cid, msig);
          countryMetaDiffs.push({
            id: cid,
            name: c.name,
            baseName: c.baseName,
            continentId: c.continentId,
            color: c.color,
            government: c.government,
            ideology: c.ideology,
            civilized: Boolean(c.civilized),
            overlordId: c.overlordId ?? null,
            subjectType: c.subjectType ?? null,
            rankTier: c.rankTier || 'minor',
            rankTierLabel: c.rankTierLabel || '',
            marketPrivilegeLabel: c.marketPrivilegeLabel || '',
            aiPriority: c.aiPriority,
            aiResourceGoal: c.aiResourceGoal,
            activeDecisions: c.activeDecisions || {},
            hasStrataTotals: Boolean(c.strataTotals),
            hasPopEffects: Boolean(c.popEffects),
            hasRankBreakdown: Boolean(c.rankBreakdown),
            hasTributeStats: Boolean(c.tributeStats),
            hasTradeStats: Boolean(c.tradeStats),
            hasTrends: Boolean(c.trends),
            hasReforms: Boolean(c.reforms)
          });
        }
      }
    }
    this.activeCountryIds = nextActiveIds;

    const countryNumArr = new Float64Array(countryObjs.length * COUNTRY_NUM_STRIDE);
    packCountryNumbers(countryObjs, countryNumArr);

    // Incremental units delta
    const units = state.units || [];
    const unitDiffs = [];
    const seenUnitIds = new Set();
    let orderChanged = units.length !== this.lastUnitOrder.length;
    const nextOrder = new Array(units.length);

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u) {
        nextOrder[i] = null;
        if (this.lastUnitOrder[i] !== null) orderChanged = true;
        continue;
      }
      nextOrder[i] = u.id;
      seenUnitIds.add(u.id);
      if (!orderChanged && this.lastUnitOrder[i] !== u.id) orderChanged = true;

      const sig = unitSig(u);
      const prev = this.unitStateCache.get(u.id);
      const curRouteId = u.routeId || 0;
      const hasRoute = Boolean(u.route);

      if (!prev || prev.sig !== sig) {
        const keepRoute = Boolean(prev && prev.hasRoute && hasRoute && prev.routeId === curRouteId);
        if (keepRoute) {
          const patch = { ...u, _keepRoute: true };
          delete patch.route;
          unitDiffs.push(patch);
        } else {
          unitDiffs.push(u);
        }
        this.unitStateCache.set(u.id, { sig, routeId: curRouteId, hasRoute });
      }
    }

    const unitRemoved = [];
    if (this.unitStateCache.size > seenUnitIds.size) {
      for (const uid of this.unitStateCache.keys()) {
        if (!seenUnitIds.has(uid)) {
          this.unitStateCache.delete(uid);
          unitRemoved.push(uid);
          orderChanged = true;
        }
      }
    }
    this.lastUnitOrder = nextOrder;

    const diploChanged = {};
    let diploChangedCount = 0;
    const diploRemoved = [];
    const diplo = state.diplomacy || {};
    for (const k in diplo) {
      const rel = diplo[k];
      if (!rel) continue;
      const sig = diploRelSig(rel);
      if (sig !== this.diploSigs.get(k)) {
        this.diploSigs.set(k, sig);
        diploChanged[k] = rel;
        diploChangedCount += 1;
      }
    }
    if (this.diploSigs.size > Object.keys(diplo).length) {
      for (const k of this.diploSigs.keys()) {
        if (!diplo[k]) {
          this.diploSigs.delete(k);
          diploRemoved.push(k);
        }
      }
    }

    // Chronicle incremental
    const ch = state.chronicle || [];
    let chroniclePatch = null;
    const chLast = ch.length > 0 ? ch[ch.length - 1] : null;
    const nextChTailSig = chLast ? `${chLast.year}|${chLast.month}|${chLast.type}|${chLast.title}` : '';
    if (
      this.chronicleLen > 0 &&
      ch.length >= this.chronicleLen &&
      ch.length < 120 &&
      ch[this.chronicleLen - 1] &&
      `${ch[this.chronicleLen - 1].year}|${ch[this.chronicleLen - 1].month}|${ch[this.chronicleLen - 1].type}|${ch[this.chronicleLen - 1].title}` ===
        this.chronicleTailSig
    ) {
      if (ch.length > this.chronicleLen) {
        chroniclePatch = { append: ch.slice(this.chronicleLen) };
      }
    } else if (ch.length !== this.chronicleLen || nextChTailSig !== this.chronicleTailSig) {
      chroniclePatch = { replace: ch };
    }
    this.chronicleLen = ch.length;
    this.chronicleTailSig = nextChTailSig;

    // Fired events incremental
    const fe = state.firedEvents || [];
    let firedPatch = null;
    const nextFeTail = fe.length > 0 ? fe[fe.length - 1] : '';
    if (this.firedLen > 0 && fe.length >= this.firedLen && fe.length < 400 && fe[this.firedLen - 1] === this.firedTail) {
      if (fe.length > this.firedLen) {
        firedPatch = { append: fe.slice(this.firedLen) };
      }
    } else if (fe.length !== this.firedLen || nextFeTail !== this.firedTail) {
      firedPatch = { replace: fe };
    }
    this.firedLen = fe.length;
    this.firedTail = nextFeTail;

    // War history incremental
    const wh = state.warHistory || [];
    let warHistPatch = null;
    const whLast = wh.length > 0 ? wh[wh.length - 1] : null;
    const nextWhTailSig = whLast ? `${whLast.id || whLast.name || ''}|${whLast.endYear || ''}|${whLast.endMonth || ''}` : '';
    if (
      this.warHistLen > 0 &&
      wh.length >= this.warHistLen &&
      wh.length < 25 &&
      wh[this.warHistLen - 1] &&
      `${wh[this.warHistLen - 1].id || wh[this.warHistLen - 1].name || ''}|${wh[this.warHistLen - 1].endYear || ''}|${wh[this.warHistLen - 1].endMonth || ''}` ===
        this.warHistTailSig
    ) {
      if (wh.length > this.warHistLen) {
        warHistPatch = { append: wh.slice(this.warHistLen) };
      }
    } else if (wh.length !== this.warHistLen || nextWhTailSig !== this.warHistTailSig) {
      warHistPatch = { replace: wh };
    }
    this.warHistLen = wh.length;
    this.warHistTailSig = nextWhTailSig;

    // Canonical chains incremental
    const cc = state.canonicalChains || {};
    let canonicalAdded = null;
    for (const k in cc) {
      if (!this.canonicalKeys.has(k)) {
        this.canonicalKeys.add(k);
        if (!canonicalAdded) canonicalAdded = {};
        canonicalAdded[k] = cc[k];
      }
    }

    return {
      epoch: this.epoch,
      seq: this.seq,
      year: state.year,
      month: state.month,
      day: state.day,
      eraStart: state.eraStart,
      endYear: state.endYear,
      playerCountryId: state.playerCountryId,
      _unitsRev: state._unitsRev,
      _lastPlayerRank: state._lastPlayerRank,
      provNumBuf: provNumArr.buffer,
      provMetaDiffs: provMetaDiffs.length > 0 ? provMetaDiffs : null,
      countryNumBuf: countryNumArr.buffer,
      countryIds,
      countryMetaDiffs: countryMetaDiffs.length > 0 ? countryMetaDiffs : null,
      unitDiffs: unitDiffs.length > 0 ? unitDiffs : null,
      unitRemoved: unitRemoved.length > 0 ? unitRemoved : null,
      unitOrder: orderChanged ? nextOrder : null,
      diploChanged: diploChangedCount > 0 ? diploChanged : null,
      diploRemoved: diploRemoved.length > 0 ? diploRemoved : null,
      recruitmentQueue: state.recruitmentQueue,
      constructionQueue: state.constructionQueue,
      battles: state.battles,
      wars: state.wars,
      pendingDiploActions: state.pendingDiploActions,
      pendingEvents: state.pendingEvents,
      activeCoalitions: state.activeCoalitions,
      sphereInfluence: state.sphereInfluence || null,
      market: state.market,
      lastBattleEvents: state.lastBattleEvents,
      chroniclePatch,
      firedPatch,
      warHistPatch,
      canonicalAdded
    };
  }
}

export function applyTickDeltaToState(liveState, delta) {
  if (!liveState || !delta) return liveState;

  liveState.year = delta.year;
  liveState.month = delta.month;
  liveState.day = delta.day;
  liveState.eraStart = delta.eraStart;
  liveState.endYear = delta.endYear;
  liveState.playerCountryId = delta.playerCountryId;
  liveState._unitsRev = delta._unitsRev;
  liveState._lastPlayerRank = delta._lastPlayerRank;

  const numArr = new Float64Array(delta.provNumBuf);
  const provs = liveState.provinces || [];
  const count = Math.min(provs.length, Math.floor(numArr.length / PROV_NUM_STRIDE));

  for (let i = 0; i < count; i++) {
    const p = provs[i];
    if (!p) continue;
    const base = i * PROV_NUM_STRIDE;

    p.population = numArr[base + 0];
    p.popExact = numArr[base + 1];
    p.literacy = numArr[base + 2];
    p.militancy = numArr[base + 3];
    p.consciousness = numArr[base + 4];
    p.wealth = numArr[base + 5];
    p.industrialIndex = numArr[base + 6];
    p.troops = numArr[base + 7];
    p.infraLevel = numArr[base + 8];
    p.fortLevel = numArr[base + 9];
    p.barracksLevel = numArr[base + 10];
    p.portLevel = numArr[base + 11];
    p.occupationProgress = numArr[base + 12];
    p.occupationDaysTotal = numArr[base + 13];
    p.occupationDaysElapsed = numArr[base + 14];

    if (!p.economy) p.economy = {};
    const eco = p.economy;
    eco.climateAgriMod = numArr[base + 15];
    eco.terrainInfraMult = numArr[base + 16];
    eco.rgoOutput = numArr[base + 17];
    eco.factoryOutput = numArr[base + 18];
    eco.productionValue = numArr[base + 19];
    eco.demandValue = numArr[base + 20];
    eco.consumptionValue = numArr[base + 21];
    eco.dailyRgoOutput = numArr[base + 22];
    eco.dailyFactoryOutput = numArr[base + 23];
    eco.dailyDemandValue = numArr[base + 24];
    eco.dailyConsumptionValue = numArr[base + 25];
    eco.satisfaction = numArr[base + 26];
    eco.foodSatisfaction = numArr[base + 27];
    eco.goodsSatisfaction = numArr[base + 28];
    eco.netBalance = numArr[base + 29];
    eco.dailyNetBalance = numArr[base + 30];

    if (!p.trends) p.trends = {};
    const tr = p.trends;
    tr.population = numArr[base + 31];
    tr.literacy = numArr[base + 32];
    tr.militancy = numArr[base + 33];
    tr.wealth = numArr[base + 34];
    tr.rgoOutput = numArr[base + 35];
    tr.factoryOutput = numArr[base + 36];
    tr.satisfaction = numArr[base + 37];
    tr.netBalance = numArr[base + 38];

    if (!p.popEffects) p.popEffects = {};
    const pe = p.popEffects;
    pe.adminPct = numArr[base + 39];
    pe.workforcePct = numArr[base + 40];
    pe.researchPct = numArr[base + 41];
    pe.stabilityPct = numArr[base + 42];

    if (!p.pops) p.pops = {};
    const pops = p.pops;
    pops.rural = numArr[base + 43];
    pops.workers = numArr[base + 44];
    pops.artisans = numArr[base + 45];
    pops.bureaucrats = numArr[base + 46];
    pops.soldiers = numArr[base + 47];
    pops.elites = numArr[base + 48];

    if (!p.strata) p.strata = {};
    const st = p.strata;
    if (!st.poor) st.poor = {};
    st.poor.farmers = numArr[base + 49];
    st.poor.miners = numArr[base + 50];
    st.poor.laborers = numArr[base + 51];
    st.poor.serfs_slaves = numArr[base + 52];
    st.poor.soldiers = numArr[base + 53];
    st.poor.total = numArr[base + 54];

    if (!st.middle) st.middle = {};
    st.middle.clergy = numArr[base + 55];
    st.middle.intellectuals = numArr[base + 56];
    st.middle.artisans = numArr[base + 57];
    st.middle.clerks = numArr[base + 58];
    st.middle.total = numArr[base + 59];

    if (!st.rich) st.rich = {};
    st.rich.aristocrats = numArr[base + 60];
    st.rich.bureaucrats = numArr[base + 61];
    st.rich.capitalists = numArr[base + 62];
    st.rich.total = numArr[base + 63];

    if (!st.imperial) st.imperial = {};
    st.imperial.monarch = numArr[base + 64];
    st.imperial.princes = numArr[base + 65];
    st.imperial.court = numArr[base + 66];
    st.imperial.totalPeople = numArr[base + 67];

    if (!p.factories) p.factories = {};
    p.factories.steel = numArr[base + 68];
    p.factories.consumer_goods = numArr[base + 69];
    p.factories.machinery = numArr[base + 70];
    p.factories.armaments = numArr[base + 71];

    if (p.focus) {
      p.focus.progress = numArr[base + 72];
      p.focus.cycles = numArr[base + 73];
      p.focus.acceptance = numArr[base + 74];
      p.focus.speedPerDay = numArr[base + 75];
    }
  }

  if (Array.isArray(delta.provMetaDiffs)) {
    for (let j = 0; j < delta.provMetaDiffs.length; j++) {
      const m = delta.provMetaDiffs[j];
      const p = provs[m.idx];
      if (!p) continue;
      p.ownerId = m.ownerId;
      p.occupiedBy = m.occupiedBy;
      p.occupationAttackerId = m.occupationAttackerId;
      p.isCapital = m.isCapital;
      p.inTheater = m.inTheater;
      if (m.climate) p.climate = m.climate;
      if (!p.economy) p.economy = {};
      p.economy.climateId = m.climateId;
      p.economy.climateName = m.climateName;
      p.economy.seasonName = m.seasonName;
      p.economy.terrainLabel = m.terrainLabel;
      if (!p.strata) p.strata = {};
      if (!p.strata.imperial) p.strata.imperial = {};
      p.strata.imperial.label = m.impLabel;
      p.focus = m.focus;
      if (m.focusBoosts) p.focusBoosts = m.focusBoosts;
    }
  }

  // Unpack country numbers + meta diffs
  if (delta.countryNumBuf && Array.isArray(delta.countryIds)) {
    if (!liveState.countries) liveState.countries = {};
    const cArr = new Float64Array(delta.countryNumBuf);
    const cIds = delta.countryIds;

    if (Array.isArray(delta.countryMetaDiffs)) {
      for (let j = 0; j < delta.countryMetaDiffs.length; j++) {
        const m = delta.countryMetaDiffs[j];
        let c = liveState.countries[m.id];
        if (!c) {
          c = { id: m.id };
          liveState.countries[m.id] = c;
        }
        c.name = m.name;
        c.baseName = m.baseName;
        c.continentId = m.continentId;
        c.color = m.color;
        c.government = m.government;
        c.ideology = m.ideology;
        c.civilized = m.civilized;
        c.overlordId = m.overlordId;
        c.subjectType = m.subjectType;
        c.rankTier = m.rankTier;
        c.rankTierLabel = m.rankTierLabel;
        c.marketPrivilegeLabel = m.marketPrivilegeLabel;
        if (m.aiPriority !== undefined) c.aiPriority = m.aiPriority;
        else delete c.aiPriority;
        if (m.aiResourceGoal !== undefined) c.aiResourceGoal = m.aiResourceGoal;
        else delete c.aiResourceGoal;
        c.activeDecisions = m.activeDecisions || {};
      }
    }

    for (let i = 0; i < cIds.length; i++) {
      const cid = cIds[i];
      let c = liveState.countries[cid];
      if (!c) {
        c = { id: cid };
        liveState.countries[cid] = c;
      }
      const base = i * COUNTRY_NUM_STRIDE;

      c.treasury = cArr[base + 0];
      c.treasuryExact = cArr[base + 1];
      c.taxRate = cArr[base + 2];
      c.tariffRate = cArr[base + 3];
      c.eduSpend = cArr[base + 4];
      c.milSpend = cArr[base + 5];
      c.socSpend = cArr[base + 6];
      c.dailyIncome = cArr[base + 7];
      c.dailyExpense = cArr[base + 8];
      c.monthlyIncome = cArr[base + 9];
      c.monthlyExpense = cArr[base + 10];
      c.gdp = cArr[base + 11];
      c.prestige = cArr[base + 12];
      c.prestigeExact = cArr[base + 13];
      c.industrialScore = cArr[base + 14];
      c.militaryPower = cArr[base + 15];
      c.totalPop = cArr[base + 16];
      c.avgLiteracy = cArr[base + 17];
      c.avgMilitancy = cArr[base + 18];
      c.provinceCount = cArr[base + 19];
      c.maxFocuses = cArr[base + 20];
      c.westernization = cArr[base + 21];
      c.infamy = cArr[base + 22];
      c.warExhaustion = cArr[base + 23];
      c.diploPoints = cArr[base + 24];
      c.diploPointsCap = cArr[base + 25];
      c.techBase = cArr[base + 26];
      c.rank = cArr[base + 27];
      c.rankScore = cArr[base + 28];
      c.isGreatPower = cArr[base + 29] >= 0.5;
      c.marketPriority = cArr[base + 30];
      c.popExactTotal = cArr[base + 31];
      c.litExact = cArr[base + 32];
      c.diploGainPerDay = cArr[base + 33];

      let off = base + 34;

      if (!c.reforms) c.reforms = {};
      c.reforms.suffrage = cArr[off++];
      c.reforms.press = cArr[off++];
      c.reforms.education = cArr[off++];
      c.reforms.labor = cArr[off++];
      c.reforms.healthcare = cArr[off++];

      if (!c.strataTotals) c.strataTotals = {};
      c.strataTotals.poor = cArr[off++];
      c.strataTotals.middle = cArr[off++];
      c.strataTotals.rich = cArr[off++];
      c.strataTotals.imperialPeople = cArr[off++];

      if (!c.popEffects) c.popEffects = {};
      c.popEffects.adminPct = cArr[off++];
      c.popEffects.workforcePct = cArr[off++];
      c.popEffects.researchPct = cArr[off++];
      c.popEffects.stabilityPct = cArr[off++];
      c.popEffects.manpowerK = cArr[off++];
      c.popEffects.taxYield = cArr[off++];

      if (!c.rankBreakdown) c.rankBreakdown = {};
      c.rankBreakdown.prestige = cArr[off++];
      c.rankBreakdown.industry = cArr[off++];
      c.rankBreakdown.military = cArr[off++];
      c.rankBreakdown.economy = cArr[off++];
      c.rankBreakdown.empire = cArr[off++];
      c.rankBreakdown.infamyPenalty = cArr[off++];
      c.rankBreakdown.civMult = cArr[off++];
      c.rankBreakdown.subjectsCount = cArr[off++];

      if (!c.tributeStats) c.tributeStats = {};
      c.tributeStats.receivedGold = cArr[off++];
      c.tributeStats.paidGold = cArr[off++];
      c.tributeStats.receivedGoods = cArr[off++];
      c.tributeStats.paidGoods = cArr[off++];
      c.tributeStats.subjectsCount = cArr[off++];

      if (!c.stockpile) c.stockpile = {};
      for (let r = 0; r < RES_LEN; r++) {
        c.stockpile[RES_IDS[r]] = cArr[off++];
      }

      if (!c.trends) c.trends = {};
      const tr = c.trends;
      tr.treasury = cArr[off++];
      tr.gdp = cArr[off++];
      tr.totalPop = cArr[off++];
      tr.avgLiteracy = cArr[off++];
      tr.avgMilitancy = cArr[off++];
      tr.industrialScore = cArr[off++];
      tr.militaryPower = cArr[off++];
      tr.prestige = cArr[off++];
      tr.rgoValue = cArr[off++];
      tr.industryValue = cArr[off++];
      tr.demandValue = cArr[off++];
      tr.consumptionValue = cArr[off++];
      tr.exportsValue = cArr[off++];
      tr.importsValue = cArr[off++];
      tr.tradeBalance = cArr[off++];
      if (!tr.resources) tr.resources = {};
      for (let r = 0; r < RES_LEN; r++) {
        const rid = RES_IDS[r];
        let rr = tr.resources[rid];
        if (!rr) {
          rr = {};
          tr.resources[rid] = rr;
        }
        rr.prodDelta = cArr[off++];
        rr.conDelta = cArr[off++];
        rr.stkDelta = cArr[off++];
      }

      if (!c.tradeStats) c.tradeStats = {};
      const td = c.tradeStats;
      td.rgoValue = cArr[off++];
      td.industryValue = cArr[off++];
      td.demandValue = cArr[off++];
      td.consumptionValue = cArr[off++];
      td.exportsValue = cArr[off++];
      td.importsValue = cArr[off++];
      td.tradeBalance = cArr[off++];
      td.dailyExportsValue = cArr[off++];
      td.dailyImportsValue = cArr[off++];
      if (!td.produced) td.produced = {};
      if (!td.consumed) td.consumed = {};
      for (let r = 0; r < RES_LEN; r++) {
        const rid = RES_IDS[r];
        td.produced[rid] = cArr[off++];
        td.consumed[rid] = cArr[off++];
      }
    }
  }

  // Apply incremental unit diffs
  if (delta.unitDiffs || delta.unitRemoved || delta.unitOrder) {
    if (!Array.isArray(liveState.units)) liveState.units = [];
    const byId = new Map();
    for (let i = 0; i < liveState.units.length; i++) {
      const u = liveState.units[i];
      if (u) byId.set(u.id, u);
    }
    if (Array.isArray(delta.unitRemoved)) {
      for (let i = 0; i < delta.unitRemoved.length; i++) {
        byId.delete(delta.unitRemoved[i]);
      }
    }
    if (Array.isArray(delta.unitDiffs)) {
      for (let i = 0; i < delta.unitDiffs.length; i++) {
        const patch = delta.unitDiffs[i];
        if (!patch) continue;
        if (patch._keepRoute) {
          const prev = byId.get(patch.id);
          delete patch._keepRoute;
          patch.route = prev?.route || null;
        }
        byId.set(patch.id, patch);
      }
    }
    if (Array.isArray(delta.unitOrder)) {
      const next = new Array(delta.unitOrder.length);
      for (let i = 0; i < delta.unitOrder.length; i++) {
        const uid = delta.unitOrder[i];
        next[i] = uid ? byId.get(uid) || null : null;
      }
      liveState.units = next;
    } else if (Array.isArray(delta.unitDiffs)) {
      for (let i = 0; i < liveState.units.length; i++) {
        const u = liveState.units[i];
        if (u && byId.has(u.id)) {
          liveState.units[i] = byId.get(u.id);
        }
      }
    }
  }

  if (delta.diploChanged) {
    if (!liveState.diplomacy) liveState.diplomacy = {};
    for (const k in delta.diploChanged) {
      liveState.diplomacy[k] = delta.diploChanged[k];
    }
  }
  if (delta.diploRemoved && liveState.diplomacy) {
    for (let i = 0; i < delta.diploRemoved.length; i++) {
      delete liveState.diplomacy[delta.diploRemoved[i]];
    }
  }

  liveState.recruitmentQueue = delta.recruitmentQueue;
  liveState.constructionQueue = delta.constructionQueue;
  liveState.battles = delta.battles;
  liveState.wars = delta.wars;
  liveState.pendingDiploActions = delta.pendingDiploActions;
  liveState.pendingEvents = delta.pendingEvents;
  liveState.activeCoalitions = delta.activeCoalitions;
  if (delta.sphereInfluence) liveState.sphereInfluence = delta.sphereInfluence;
  liveState.market = delta.market;
  liveState.lastBattleEvents = delta.lastBattleEvents;

  if (delta.chroniclePatch) {
    if (delta.chroniclePatch.replace) {
      liveState.chronicle = delta.chroniclePatch.replace;
    } else if (delta.chroniclePatch.append) {
      if (!Array.isArray(liveState.chronicle)) liveState.chronicle = [];
      liveState.chronicle.push(...delta.chroniclePatch.append);
    }
  }
  if (delta.firedPatch) {
    if (delta.firedPatch.replace) {
      liveState.firedEvents = delta.firedPatch.replace;
    } else if (delta.firedPatch.append) {
      if (!Array.isArray(liveState.firedEvents)) liveState.firedEvents = [];
      liveState.firedEvents.push(...delta.firedPatch.append);
    }
  }
  if (delta.warHistPatch) {
    if (delta.warHistPatch.replace) {
      liveState.warHistory = delta.warHistPatch.replace;
    } else if (delta.warHistPatch.append) {
      if (!Array.isArray(liveState.warHistory)) liveState.warHistory = [];
      liveState.warHistory.push(...delta.warHistPatch.append);
    }
  }
  if (delta.canonicalAdded) {
    if (!liveState.canonicalChains) liveState.canonicalChains = {};
    for (const k in delta.canonicalAdded) {
      liveState.canonicalChains[k] = delta.canonicalAdded[k];
    }
  }

  return liveState;
}
