import { RESOURCES, RESOURCE_MAP, MANUFACTURED_RESOURCES } from '../data/resources.js';
import { getResourcePoleIndex, getActiveResourceId } from '../map/resource-poles.js';
import { GOVERNMENTS } from '../data/governments.js';

export const TERRAIN_ECON_MODS = {
  plains: { id: 'plains', label: 'Planícies', agriMult: 1.12, miningMult: 0.94, infraMult: 1.04, indMult: 1.02 },
  urban: { id: 'urban', label: 'Área Urbana', agriMult: 0.85, miningMult: 0.95, infraMult: 1.14, indMult: 1.14 },
  hills: { id: 'hills', label: 'Colinas / Planalto', agriMult: 0.94, miningMult: 1.12, infraMult: 0.95, indMult: 0.98 },
  steppe: { id: 'steppe', label: 'Estepe / Semiárido', agriMult: 0.92, miningMult: 1.02, infraMult: 1.0, indMult: 0.98 },
  savanna: { id: 'savanna', label: 'Savana / Cerrado', agriMult: 1.05, miningMult: 0.98, infraMult: 0.98, indMult: 0.96 },
  marsh: { id: 'marsh', label: 'Pântano / Alagado', agriMult: 0.96, miningMult: 0.86, infraMult: 0.84, indMult: 0.9 },
  forest: { id: 'forest', label: 'Florestas', agriMult: 0.98, miningMult: 1.0, infraMult: 0.96, indMult: 0.98, timberMult: 1.28 },
  jungle: { id: 'jungle', label: 'Selva Tropical', agriMult: 0.92, miningMult: 0.92, infraMult: 0.88, indMult: 0.92, timberMult: 1.2, rubberMult: 1.28 },
  mountain: { id: 'mountain', label: 'Montanhas', agriMult: 0.72, miningMult: 1.26, infraMult: 0.86, indMult: 0.93 },
  mountains: { id: 'mountain', label: 'Montanhas', agriMult: 0.72, miningMult: 1.26, infraMult: 0.86, indMult: 0.93 },
  desert: { id: 'desert', label: 'Deserto / Árido', agriMult: 0.65, miningMult: 1.12, infraMult: 0.88, indMult: 0.95, oilMult: 1.24 },
  tundra: { id: 'tundra', label: 'Tundra / Gelo', agriMult: 0.62, miningMult: 1.08, infraMult: 0.84, indMult: 0.9, timberMult: 1.12 }
};

export function getTerrainEconMods(terrain) {
  return TERRAIN_ECON_MODS[terrain] || TERRAIN_ECON_MODS.plains;
}

export function getEraDemandMult(res, year) {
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

export const CLIMATE_ZONES = {
  tropical: { id: 'tropical', name: 'Tropical Úmido', agriBase: 1.18, miningBase: 0.94, heatBase: 0.35 },
  subtropical: { id: 'subtropical', name: 'Subtropical', agriBase: 1.15, miningBase: 1.0, heatBase: 0.55 },
  mediterranean: { id: 'mediterranean', name: 'Mediterrâneo', agriBase: 1.08, miningBase: 1.02, heatBase: 0.65 },
  temperate: { id: 'temperate', name: 'Temperado', agriBase: 1.1, miningBase: 1.04, heatBase: 0.95 },
  continental: { id: 'continental', name: 'Continental Frio', agriBase: 0.88, miningBase: 0.98, heatBase: 1.35 },
  arid: { id: 'arid', name: 'Árido / Desértico', agriBase: 0.58, miningBase: 1.05, heatBase: 0.45 },
  polar: { id: 'polar', name: 'Subpolar / Tundra', agriBase: 0.35, miningBase: 0.86, heatBase: 1.75 }
};

export function classifyProvinceClimate(prov) {
  const lat = Math.abs(prov.center?.[1] ?? 25);
  if (prov.terrain === 'tundra' || lat >= 62) return 'polar';
  if (prov.terrain === 'desert') return 'arid';
  if (prov.terrain === 'jungle' || prov.terrain === 'marsh' || lat <= 14) return 'tropical';
  if (prov.terrain === 'savanna' || lat <= 27) return 'subtropical';
  if (lat <= 39) return prov.coastal ? 'mediterranean' : 'temperate';
  if (lat <= 52) return 'temperate';
  return 'continental';
}

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r4 = (v) => Math.round(v * 10000) / 10000;

const _SEASONAL_CLIMATE_CACHE = new Map();

export function getSeasonalClimateState(climateId, lat, month) {
  const zone = CLIMATE_ZONES[climateId] || CLIMATE_ZONES.temperate;
  const southHem = (lat || 0) < 0;
  // Normalize month to Northern Hemisphere equivalent (1=Jan winter, 7=Jul summer)
  const hemiMonth = southHem ? ((month + 5) % 12) + 1 : month;
  const bucket =
    hemiMonth === 12 || hemiMonth <= 2 ? 0
      : hemiMonth >= 6 && hemiMonth <= 8 ? 2
        : hemiMonth >= 9 && hemiMonth <= 11 ? 3
          : 1;
  const cacheKey = `${zone.id}|${climateId === 'tropical' ? 'T' : climateId === 'arid' ? 'A' : climateId === 'polar' || climateId === 'continental' ? 'C' : 'O'}|${bucket}`;
  let cached = _SEASONAL_CLIMATE_CACHE.get(cacheKey);
  if (cached) return cached;

  let seasonName = 'Primavera';
  let seasonAgri = 1.06;
  let seasonHeat = 1.0;
  let seasonMine = 1.0;

  if (bucket === 0) {
    seasonName = climateId === 'tropical' ? 'Estação Chuvosa' : 'Inverno';
    seasonAgri = climateId === 'tropical' ? 1.08 : climateId === 'arid' ? 0.92 : 0.74;
    seasonHeat = climateId === 'tropical' ? 0.85 : 1.38;
    seasonMine = climateId === 'polar' || climateId === 'continental' ? 0.88 : 0.98;
  } else if (bucket === 2) {
    seasonName = climateId === 'tropical' ? 'Estação Seca' : 'Verão';
    seasonAgri = climateId === 'arid' ? 0.78 : 1.18;
    seasonHeat = 0.7;
    seasonMine = 1.04;
  } else if (bucket === 3) {
    seasonName = 'Outono';
    seasonAgri = 1.08;
    seasonHeat = 1.05;
    seasonMine = 1.0;
  }

  cached = {
    climateId: zone.id,
    climateName: zone.name,
    seasonName,
    agriMod: r2(zone.agriBase * seasonAgri),
    miningMod: r2(zone.miningBase * seasonMine),
    heatMod: r2(zone.heatBase * seasonHeat)
  };
  _SEASONAL_CLIMATE_CACHE.set(cacheKey, cached);
  return cached;
}

export const NATIONAL_FOCUSES = [
  {
    id: 'promote_workers',
    name: 'Fomentar Operários',
    short: 'Operários',
    targetStratum: 'Trabalhadores / Operários',
    desc: 'Incentiva migração do campo para fábricas; exige infraestrutura e demanda industrial.',
    minInfra: 2
  },
  {
    id: 'promote_intellectuals',
    name: 'Fomentar Intelectuais',
    short: 'Intelectuais',
    targetStratum: 'Intelectuais e Clero',
    desc: 'Amplia alfabetização e pesquisa; depende de investimento educacional e estabilidade.',
    minInfra: 1
  },
  {
    id: 'promote_bureaucrats',
    name: 'Fomentar Burocratas',
    short: 'Burocratas',
    targetStratum: 'Burocratas',
    desc: 'Melhora arrecadação fiscal e eficiência administrativa do estado.',
    minInfra: 2
  },
  {
    id: 'promote_soldiers',
    name: 'Recrutamento Militar',
    short: 'Soldados',
    targetStratum: 'Soldados',
    desc: 'Converte população em soldados e guarnições; requer abastecimento alimentar.',
    minInfra: 1
  },
  {
    id: 'promote_capitalists',
    name: 'Atrair Capitalistas',
    short: 'Capitalistas',
    targetStratum: 'Capitalistas',
    stratumKey: 'capitalists',
    desc: 'Atrai investidores privados; exige infraestrutura sólida e bens de consumo.',
    minInfra: 3
  },
  {
    id: 'promote_farmers',
    name: 'Apoiar Camponeses',
    short: 'Camponeses',
    targetStratum: 'Camponeses',
    stratumKey: 'farmers',
    desc: 'Amplia produção agrícola, alimentos e estabilidade rural.',
    minInfra: 1
  },
  {
    id: 'promote_miners',
    name: 'Incentivar Mineiros',
    short: 'Mineiros',
    targetStratum: 'Mineiros',
    stratumKey: 'miners',
    desc: 'Acelera extração de carvão, ferro, petróleo e terras raras.',
    minInfra: 1
  },
  {
    id: 'promote_artisans',
    name: 'Fomentar Artesãos',
    short: 'Artesãos',
    targetStratum: 'Artesãos',
    stratumKey: 'artisans',
    desc: 'Sustenta manufaturas locais enquanto a indústria cresce.',
    minInfra: 1
  },
  {
    id: 'promote_clerks',
    name: 'Formar Técnicos / Comerciantes',
    short: 'Técnicos',
    targetStratum: 'Comerciantes e Técnicos',
    stratumKey: 'clerks',
    desc: 'Aumenta eficiência das fábricas, comércio e arrecadação média.',
    minInfra: 2
  },
  {
    id: 'promote_clergy',
    name: 'Apoiar Clero e Educação Local',
    short: 'Clero',
    targetStratum: 'Clérigos',
    stratumKey: 'clergy',
    desc: 'Reduz militância popular e apoia alfabetização básica.',
    minInfra: 1
  },
  {
    id: 'expand_extraction',
    name: 'Intensificar Extração (RGO)',
    short: 'Extração',
    targetStratum: 'Camponeses / Mineiros',
    stratumKey: 'miners',
    desc: 'Direciona mão de obra para ampliar a extração de matéria-prima local.',
    minInfra: 1
  }
];

export const NATIONAL_FOCUS_MAP = Object.fromEntries(NATIONAL_FOCUSES.map((f) => [f.id, f]));

export const POP_STRATA_META = [
  { key: 'farmers', group: 'poor', name: 'Camponeses', focusId: 'promote_farmers', impact: 'Alimentos e extração rural' },
  { key: 'miners', group: 'poor', name: 'Mineiros e extrativistas', focusId: 'promote_miners', impact: 'Carvão, ferro, petróleo e raros' },
  { key: 'laborers', group: 'poor', name: 'Trabalhadores / operários', focusId: 'promote_workers', impact: 'Mão de obra das fábricas' },
  { key: 'soldiers', group: 'poor', name: 'Soldados', focusId: 'promote_soldiers', impact: 'Efetivo militar e reposição' },
  { key: 'artisans', group: 'middle', name: 'Artesãos', focusId: 'promote_artisans', impact: 'Produção manufatureira local' },
  { key: 'clerks', group: 'middle', name: 'Comerciantes e técnicos', focusId: 'promote_clerks', impact: 'Eficiência fabril e comércio' },
  { key: 'intellectuals', group: 'middle', name: 'Intelectuais', focusId: 'promote_intellectuals', impact: 'Alfabetização e pesquisa' },
  { key: 'clergy', group: 'middle', name: 'Clérigos', focusId: 'promote_clergy', impact: 'Coesão social e menor militância' },
  { key: 'aristocrats', group: 'rich', name: 'Aristocratas', focusId: null, impact: 'Renda agrária e imposto rico' },
  { key: 'bureaucrats', group: 'rich', name: 'Burocratas', focusId: 'promote_bureaucrats', impact: 'Eficiência fiscal e administração' },
  { key: 'capitalists', group: 'rich', name: 'Capitalistas', focusId: 'promote_capitalists', impact: 'Investimento e força industrial' }
];

export function computeDetailedPopStrata(prov, owner, year = 1900) {
  if (!prov) return [];
  const strata = prov.strata || computeProvinceStrata(prov, owner, year);
  const totalPop = Math.max(1, prov.population || 1);
  const lit = Math.max(0, Math.min(100, prov.literacy ?? 35));
  const baseSat = prov.economy?.satisfaction ?? 85;
  const foodSat = prov.economy?.foodSatisfaction ?? 90;
  const goodsSat = prov.economy?.goodsSatisfaction ?? 82;
  const baseMil = prov.militancy ?? 1.5;
  const baseCon = prov.consciousness ?? 2.5;
  const taxRate = prov.taxRate ?? owner?.taxRate ?? 0.32;
  const pe = prov.popEffects || { adminPct: 70, workforcePct: 70, researchPct: 70, stabilityPct: 78 };

  return POP_STRATA_META.map((m) => {
    const count = Number(strata[m.group]?.[m.key] || 0);
    const sharePct = Number(((count / totalPop) * 100).toFixed(1));
    const isPoor = m.group === 'poor';
    const isRich = m.group === 'rich';
    const sat = Math.round(
      Math.max(
        10,
        Math.min(
          100,
          (isPoor ? foodSat * 0.65 + baseSat * 0.35 : isRich ? goodsSat * 0.55 + baseSat * 0.45 : baseSat * 0.6 + goodsSat * 0.4) -
            (taxRate - 0.3) * (isPoor ? 38 : isRich ? 20 : 28)
        )
      )
    );
    const mil = Number(
      Math.max(
        0,
        Math.min(
          10,
          baseMil + (sat < 65 ? (65 - sat) * 0.045 : -(sat - 65) * 0.015) + (m.key === 'clergy' ? -0.45 : m.key === 'laborers' ? 0.25 : 0)
        )
      ).toFixed(2)
    );
    const con = Number(
      Math.max(0, Math.min(10, baseCon + (isRich ? 1.1 : m.group === 'middle' ? 0.6 : -0.3) + (lit / 100) * 1.4)).toFixed(2)
    );
    const incomeBase =
      m.key === 'capitalists' ? 9.5
        : m.key === 'aristocrats' ? 7.8
          : m.key === 'bureaucrats' ? 4.4
            : m.key === 'intellectuals' || m.key === 'clerks' ? 3.2
              : m.key === 'artisans' ? 2.6
                : m.key === 'clergy' ? 2.1
                  : m.key === 'laborers' || m.key === 'miners' ? 1.5
                    : 1.25;
    const incomePerK = Number((incomeBase * (0.65 + (lit / 100) * 0.55) * (1 - taxRate * 0.35)).toFixed(2));
    const litEst = Math.round(Math.max(5, Math.min(99, lit + (isRich ? 18 : m.group === 'middle' ? 10 : -6))));

    let eff = Math.round(Math.max(25, Math.min(140, (sat / 85) * 65 + (litEst / 100) * 35 + (prov.infraLevel - 1) * 4)));
    let contributionTxt = '';
    if (m.key === 'bureaucrats') {
      eff = pe.adminPct || eff;
      contributionTxt = `Arrecadação / Admin ${eff}%`;
    } else if (m.key === 'laborers' || m.key === 'clerks') {
      eff = pe.workforcePct || eff;
      contributionTxt = `Fábricas ${eff}%`;
    } else if (m.key === 'intellectuals' || m.key === 'clergy') {
      eff = pe.researchPct || eff;
      contributionTxt = `Pesquisa / Ensino ${eff}%`;
    } else if (m.key === 'soldiers') {
      contributionTxt = `Reposição +${Math.max(1, Math.round(count * 0.35))}/mês`;
    } else if (m.key === 'farmers' || m.key === 'miners') {
      contributionTxt = `Extração ${eff}%`;
    } else {
      contributionTxt = `Estabilidade ${pe.stabilityPct || eff}%`;
    }

    return {
      key: m.key,
      group: m.group,
      name: m.name,
      focusId: m.focusId,
      impact: m.impact,
      count,
      sharePct,
      satisfaction: sat,
      militancy: mil,
      consciousness: con,
      literacy: litEst,
      incomePerK,
      efficiencyPct: eff,
      contributionTxt,
      isFocused: Boolean(prov.focus?.id && m.focusId && prov.focus.id === m.focusId)
    };
  });
}

export function evaluateProvinceFocus(prov, owner) {
  if (!prov?.focus?.id) return null;
  const def = NATIONAL_FOCUS_MAP[prov.focus.id];
  if (!def) return null;

  const infra = prov.infraLevel || 1;
  const sat = prov.economy?.satisfaction ?? 85;
  const foodSat = prov.economy?.foodSatisfaction ?? 90;
  const mil = prov.militancy ?? 1.5;
  const lit = prov.literacy ?? 35;
  const fac = prov.factories || {};
  const totalFac = (fac.steel || 0) + (fac.consumer_goods || 0) + (fac.machinery || 0) + (fac.armaments || 0);

  // 1. Infrastructure Factor (low infra slows or blocks advanced focuses)
  const infraFactors = [0, 0.18, 0.42, 0.68, 0.88, 1.0];
  let infraFactor = infraFactors[Math.min(5, Math.max(1, infra))];
  if (infra < def.minInfra) {
    infraFactor *= 0.25;
  }

  // 2. Resources & Economic Readiness Factor
  const rgoQty = prov.economy?.rgoOutput || 1.2;
  let resourceFactor = Math.min(1, (sat / 95) * 0.65 + Math.min(1, rgoQty / 4) * 0.35);
  if (def.id === 'promote_workers' || def.id === 'promote_capitalists') {
    if (totalFac === 0 && infra < 2) resourceFactor *= 0.22;
    else if (totalFac === 0) resourceFactor *= 0.55;
  }
  if (def.id === 'promote_intellectuals') {
    resourceFactor *= Math.min(1.15, 0.45 + (owner?.eduSpend ?? 0.5) * 0.8 + (lit / 100) * 0.3);
  }
  if (def.id === 'promote_soldiers') {
    resourceFactor *= Math.min(1.15, 0.4 + (owner?.milSpend ?? 0.45) * 0.85) * (foodSat / 100);
  }

  // 3. Population Acceptance (0..100%)
  let acceptance = 78;
  if (prov.ownerId !== prov.modernCountryId) acceptance -= 18;
  acceptance -= Math.max(0, mil - 1.5) * 9.5;
  acceptance -= Math.max(0, 82 - sat) * 0.85;
  acceptance -= Math.max(0, 85 - foodSat) * 0.65;
  acceptance += (infra - 1) * 4.5;
  if (def.id === 'promote_capitalists' && totalFac === 0) acceptance -= 20;
  if (def.id === 'promote_workers' && totalFac === 0) acceptance -= 12;
  if (def.id === 'promote_soldiers' && mil > 4) acceptance -= 14;
  acceptance = Math.max(5, Math.min(98, Math.round(acceptance)));

  let blockedReason = '';
  if (acceptance < 32) {
    blockedReason = 'População rejeita o foco (alta militância ou baixa satisfação)';
  } else if (infra < def.minInfra && sat < 72) {
    blockedReason = `Infraestrutura Nv.${infra} insuficiente (mínimo Nv.${def.minInfra}) e poucos recursos`;
  } else if (infra === 1 && resourceFactor < 0.32) {
    blockedReason = 'Poucos recursos e infraestrutura precária impedem o avanço';
  } else if (foodSat < 55) {
    blockedReason = 'Escassez de alimentos trava a mobilidade da população';
  }

  let speedPerDay = 0;
  if (!blockedReason) {
    const accMult = (acceptance - 20) / 78;
    speedPerDay = r2(Math.max(0.12, Math.min(3.6, 3.8 * infraFactor * resourceFactor * accMult)));
    if (speedPerDay < 0.2 && infra === 1 && resourceFactor < 0.4) {
      speedPerDay = 0;
      blockedReason = 'Estagnado por baixa infraestrutura e escassez local';
    }
  }

  let statusLabel = 'Avanço normal';
  if (speedPerDay === 0) statusLabel = 'Estagnado (não anda)';
  else if (speedPerDay < 0.75) statusLabel = 'Muito lento';
  else if (speedPerDay < 1.5) statusLabel = 'Lento';
  else if (speedPerDay >= 2.4) statusLabel = 'Rápido';

  return {
    acceptance,
    infraFactor: r2(infraFactor),
    resourceFactor: r2(resourceFactor),
    speedPerDay,
    blockedReason,
    statusLabel
  };
}

export function computeProvinceStrata(prov, owner, year, reuseExisting = false) {
  const tYear = Math.max(0, Math.min(1, (year - 1900) / 126));
  const pop = Math.max(10, prov.population || 50); // in thousands
  const fac = prov.factories || {};
  const facLevels = (fac.steel || 0) + (fac.consumer_goods || 0) + (fac.machinery || 0) + (fac.armaments || 0);
  const lit = (prov.literacy || 30) / 100;
  const govId = owner?.government || 'presidential_republic';
  const laborReform = owner?.reforms?.labor || 0;
  const eduSpend = owner?.eduSpend ?? 0.5;
  const milSpend = owner?.milSpend ?? 0.45;
  const boosts = prov.focusBoosts || {};

  const isMiningRgo = ['coal', 'iron', 'oil', 'rare_minerals'].includes(prov.rgo);

  // Poor class share (~72% - 88%)
  const slaveBase =
    year < 1925 && (govId === 'colonial_administration' || govId === 'absolute_monarchy') && laborReform === 0
      ? 0.08 * (1 - tYear * 0.9)
      : 0;
  const laborerShare = Math.min(0.46, 0.05 + facLevels * 0.024 + lit * 0.14 + (boosts.promote_workers || 0));
  const minerShare = (isMiningRgo ? 0.16 : 0.03) + (isMiningRgo ? (boosts.expand_extraction || 0) : 0) + (boosts.promote_miners || 0);
  const soldierShare = Math.min(0.14, 0.02 + milSpend * 0.04 + (boosts.promote_soldiers || 0));

  // Middle class share (~9% - 24%)
  const clergyShare = Math.max(0.01, 0.035 - tYear * 0.02 + (boosts.promote_intellectuals || 0) * 0.25 + (boosts.promote_clergy || 0));
  const intellectualShare = 0.015 + lit * 0.045 + eduSpend * 0.025 + (boosts.promote_intellectuals || 0);
  const artisanShare = Math.max(0.035, 0.085 - facLevels * 0.004 + (boosts.promote_artisans || 0));
  const clerkShare = 0.015 + facLevels * 0.008 + lit * 0.035 + (boosts.promote_workers || 0) * 0.25 + (boosts.promote_clerks || 0);

  // Rich class share (~1.8% - 7.5%), varying locally with literacy, core status & infra
  const isCore = prov.ownerId === prov.modernCountryId;
  const aristocratShare = Math.max(0.004, (govId.includes('monarchy') ? 0.018 : 0.008) * (1 - tYear * 0.55));
  const bureaucratShare =
    0.0055 +
    lit * 0.0075 +
    eduSpend * 0.009 +
    (owner?.reforms?.education || 0) * 0.002 +
    (prov.isCapital ? 0.005 : 0) +
    (isCore ? 0.002 : -0.001) +
    (boosts.promote_bureaucrats || 0);
  const capitalistShare = 0.004 + facLevels * 0.003 + tYear * 0.012 + (boosts.promote_capitalists || 0);

  const nonFarmer =
    slaveBase +
    laborerShare +
    minerShare +
    soldierShare +
    clergyShare +
    intellectualShare +
    artisanShare +
    clerkShare +
    aristocratShare +
    bureaucratShare +
    capitalistShare;

  const farmerShare = Math.max(0.1, 1 - nonFarmer);

  const ex = reuseExisting && prov.strata && prov.strata.poor && prov.strata.middle && prov.strata.rich && prov.strata.imperial ? prov.strata : null;

  const poor = ex ? ex.poor : {};
  poor.farmers = Math.round(pop * farmerShare);
  poor.miners = Math.round(pop * minerShare);
  poor.laborers = Math.round(pop * laborerShare);
  poor.serfs_slaves = Math.round(pop * slaveBase);
  poor.soldiers = Math.round(pop * soldierShare);
  poor.total = poor.farmers + poor.miners + poor.laborers + poor.serfs_slaves + poor.soldiers;

  const middle = ex ? ex.middle : {};
  middle.clergy = Math.round(pop * clergyShare);
  middle.intellectuals = Math.round(pop * intellectualShare);
  middle.artisans = Math.round(pop * artisanShare);
  middle.clerks = Math.round(pop * clerkShare);
  middle.total = middle.clergy + middle.intellectuals + middle.artisans + middle.clerks;

  const rich = ex ? ex.rich : {};
  rich.aristocrats = Math.round(pop * aristocratShare);
  rich.bureaucrats = Math.round(pop * bureaucratShare);
  rich.capitalists = Math.max(1, Math.round(pop * capitalistShare));
  rich.total = rich.aristocrats + rich.bureaucrats + rich.capitalists;

  // Coherent Imperial / Monarch Class (exact individual person count, NEVER thousands!)
  const isMonarchy = govId === 'absolute_monarchy' || govId === 'constitutional_monarchy';
  const imperial = ex ? ex.imperial : { monarch: 0, princes: 0, court: 0, totalPeople: 0, label: 'Sem Monarquia' };
  imperial.monarch = 0;
  imperial.princes = 0;
  imperial.court = 0;
  imperial.totalPeople = 0;
  imperial.label = 'Sem Monarquia';

  if (isMonarchy) {
    if (prov.isCapital) {
      const princes = govId === 'absolute_monarchy' ? 6 : 4;
      const court = govId === 'absolute_monarchy' ? 28 : 14;
      imperial.monarch = 1;
      imperial.princes = princes;
      imperial.court = court;
      imperial.totalPeople = 1 + princes + court;
      imperial.label = govId === 'absolute_monarchy' ? 'Corte Imperial Soberana' : 'Casa Real Constitucional';
    } else if (prov.terrain === 'urban' || prov.population >= 1500) {
      imperial.monarch = 0;
      imperial.princes = 1;
      imperial.court = 6;
      imperial.totalPeople = 7;
      imperial.label = 'Casa Principesca Provincial';
    }
  } else if (govId === 'theocracy' && prov.isCapital) {
    imperial.monarch = 1;
    imperial.princes = 0;
    imperial.court = 12;
    imperial.totalPeople = 13;
    imperial.label = 'Cúria Soberana';
  }

  // Adjust farmers so poor + middle + rich sum exactly to population (thousands)
  const diff = pop - (poor.total + middle.total + rich.total);
  poor.farmers = Math.max(1, poor.farmers + diff);
  poor.total = poor.farmers + poor.miners + poor.laborers + poor.serfs_slaves + poor.soldiers;

  if (ex) return ex;
  return { poor, middle, rich, imperial };
}

export function getProvinceConsumptionBasket(strata, prov, climateState, year, outObj = null) {
  const tYear = Math.max(0, Math.min(1, (year - 1900) / 126));
  const poorU = strata.poor.total / 300;
  const midU = strata.middle.total / 140;
  const richU = strata.rich.total / 45;
  const impU = strata.imperial.totalPeople * 0.08;
  const solU = (strata.poor.soldiers || 0) / 140;
  const infraU = Math.max(1, prov?.infraLevel || 1);

  const b = outObj || {};
  b.grain = r2(Math.max(0.01, poorU * 0.54 + midU * 0.29 + richU * 0.18 + impU * 0.4));
  b.timber = r2(Math.max(0.01, (poorU * 0.15 + midU * 0.13 + richU * 0.09) * climateState.heatMod));
  b.coal = r2(Math.max(0.01, (poorU * 0.08 + midU * 0.11 + richU * 0.09) * climateState.heatMod * (1 - tYear * 0.22)));
  b.steel = r2(Math.max(0.01, (midU * 0.09 + richU * 0.16 + impU * 0.11) * (0.40 + tYear * 1.1) + infraU * (0.18 + tYear * 0.5)));
  b.consumer_goods = r2(Math.max(0.01, poorU * 0.22 + midU * 0.48 + richU * 0.78 + impU * 1.1));
  b.machinery = r2(Math.max(0.01, (midU * 0.08 + richU * 0.22 + impU * 0.18) * (0.35 + tYear * 0.72)));
  b.oil = r2(Math.max(0.01, (midU * 0.05 + richU * 0.16 + impU * 0.16) * (0.14 + tYear * 0.90)));
  b.rubber = r2(Math.max(0.01, (midU * 0.03 + richU * 0.08) * (0.20 + tYear * 0.65)));
  b.rare_minerals = r2(Math.max(0.01, (midU * 0.015 + richU * 0.055) * Math.max(0.05, (tYear - 0.3) * 1.2)));
  b.armaments = r2(Math.max(0.01, solU * (0.38 + tYear * 0.45)));
  return b;
}

export function getDaysInMonth(year, month) {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

const RGO_UNIT_YIELD_MULT = {
  grain: 2.05,
  coal: 0.42,
  iron: 0.22,
  oil: 0.68,
  rubber: 0.48,
  timber: 0.64,
  cotton: 0.24,
  rare_minerals: 0.46
};
const BASKET_KEYS = ['grain', 'timber', 'coal', 'steel', 'consumer_goods', 'machinery', 'oil', 'rubber', 'rare_minerals', 'armaments'];
const MFG_INPUT_PAIRS = MANUFACTURED_RESOURCES.map((m) => ({
  def: m,
  inputs: Object.entries(m.inputs || {})
}));

export function runEconomicsStep(simState, dayScale = 1, { dryRun = false } = {}) {
  const year = simState.year;
  const month = simState.month;
  const tYear = Math.max(0, Math.min(1, (year - 1900) / 126));
  const techMult = 1 + tYear * 2.2;
  const monthlyFactor = 1 / Math.max(0.02, dayScale);
  const market = simState.market;

  const worldSupply = {};
  const worldDemand = {};
  for (let i = 0; i < RESOURCES.length; i++) {
    const rid = RESOURCES[i].id;
    worldSupply[rid] = 0;
    worldDemand[rid] = 0;
  }

  // Per-country accumulators
  const countryAcc = {};
  const countryIds = Object.keys(simState.countries);
  for (let i = 0; i < countryIds.length; i++) {
    const cid = countryIds[i];
    countryAcc[cid] = {
      totalPop: 0,
      litWeighted: 0,
      milWeighted: 0,
      provCount: 0,
      factoryLevels: 0,
      rgoValue: 0,
      factoryValue: 0,
      soldiers: 0,
      workers: 0,
      produced: {},
      consumed: {},
      demanded: {},
      taxBasePoor: 0,
      taxBaseMid: 0,
      taxBaseRich: 0,
      poorTotal: 0,
      midTotal: 0,
      richTotal: 0,
      imperialPeople: 0,
      popExactTotal: 0,
      adminWeighted: 0,
      workforceWeighted: 0,
      techWeighted: 0,
      stabilityWeighted: 0,
      taxRateWeighted: 0
    };
  }

  // Pass 1: Province-level Terrain, Climate, Strata, Extraction, Production & Local Demand
  const provs = simState.provinces;
  const resourcePoleIndex = getResourcePoleIndex(provs, year);
  const tmpBasket = {};
  for (let i = 0; i < provs.length; i++) {
    const p = provs[i];
    if (!p || p.inTheater === false) continue;
    const owner = simState.countries[p.ownerId];
    if (!owner) continue;
    const gov = GOVERNMENTS[owner.government] || GOVERNMENTS.presidential_republic;
    const acc = countryAcc[owner.id];
    const stk = owner.stockpile;

    const prevPopExact = p.popExact ?? p.population;
    const prevLit = p.literacy;
    const prevMil = p.militancy;
    const prevWealth = p.wealth || 1;
    const prevRgo = p.economy?.rgoOutput || 0;
    const prevFac = p.economy?.factoryOutput || 0;
    const prevSat = p.economy?.satisfaction ?? 90;
    const prevDailyNet = p.economy?.dailyNetBalance || 0;

    if (!p.climate) p.climate = classifyProvinceClimate(p);
    const lat = p.center?.[1] ?? 20;
    const clim = getSeasonalClimateState(p.climate, lat, month);
    const terrainMods = getTerrainEconMods(p.terrain);
    const strata = computeProvinceStrata(p, owner, year, !dryRun);
    p.strata = strata;

    const popSafe = Math.max(1, p.population);
    const coreMod = p.ownerId === p.modernCountryId ? 1.0 : 0.9;
    const occMod = p.occupiedBy && p.occupiedBy !== p.ownerId ? 0.72 : 1.0;
    const provinceTaxRate = Math.max(0.05, Math.min(0.75, p.taxRate ?? owner.taxRate ?? 0.32));
    p.taxRate = provinceTaxRate;
    const burRatio = strata.rich.bureaucrats / popSafe;
    const adminEff = Math.min(
      0.98,
      Math.max(
        0.44,
        (0.42 + burRatio * 11 + (p.literacy / 100) * 0.16 + ((p.infraLevel || 1) - 1) * 0.03) *
          terrainMods.infraMult *
          coreMod *
          occMod
      )
    );

    const intelRatio = (strata.middle.intellectuals + strata.middle.clergy * 0.35) / popSafe;
    const techEff = Math.min(
      0.98,
      Math.max(0.48, 0.55 + intelRatio * 2.4 + (p.literacy / 100) * 0.25 + (p.isCapital ? 0.035 : 0))
    );

    const terrainStress = p.terrain === 'mountain' || p.terrain === 'desert' || p.terrain === 'tundra' ? 0.03 : 0;
    const stabilityMod = Math.min(
      0.98,
      Math.max(0.55, (0.88 - Math.max(0, p.militancy - 1.1) * 0.055 - terrainStress) * occMod)
    );

    const facObj = p.factories || {};
    const totalFacLevels =
      (facObj.steel || 0) + (facObj.consumer_goods || 0) + (facObj.machinery || 0) + (facObj.armaments || 0);
    const neededWorkers = totalFacLevels * Math.max(18, p.population * 0.048);
    const availWorkers = strata.poor.laborers + strata.middle.clerks * 0.85;
    const ruralWorkforce =
      (0.74 + ((strata.middle.artisans + strata.middle.clerks) / popSafe) * 1.45 + ((p.infraLevel || 1) - 1) * 0.035) *
      terrainMods.indMult;
    const workforceCoverage =
      totalFacLevels > 0
        ? Math.min(0.98, Math.max(0.55, (availWorkers / Math.max(1, neededWorkers)) * (0.88 + terrainMods.indMult * 0.06)))
        : Math.min(0.98, Math.max(0.55, ruralWorkforce * 0.86));

    const infraBonus = 1 + (p.infraLevel - 1) * 0.22 * adminEff * terrainMods.infraMult;
    const litBonus = (0.75 + (p.literacy / 100) * 0.65) * techEff;

    const rgoId = getActiveResourceId(p, year);
    const resourcePole = resourcePoleIndex.get(i);
    const rgoNetworkMult = resourcePole?.role === 'pole' ? 1.08 : resourcePole?.role === 'satellite' ? 0.92 : 1.0;
    const isAgri = rgoId === 'grain' || rgoId === 'cotton' || rgoId === 'rubber' || rgoId === 'timber';
    const rgoClimMod = isAgri ? clim.agriMod : clim.miningMod;
    const rgoTerrainMod =
      rgoId === 'timber'
        ? (terrainMods.timberMult || terrainMods.agriMult)
        : rgoId === 'rubber'
          ? (terrainMods.rubberMult || terrainMods.agriMult)
          : rgoId === 'oil'
            ? (terrainMods.oilMult || terrainMods.miningMult)
            : isAgri
              ? terrainMods.agriMult
              : terrainMods.miningMult;
    const laborPower = isAgri
      ? (strata.poor.farmers * 0.92 + strata.poor.serfs_slaves * 0.72 + strata.poor.miners * 0.15) / 110
      : (strata.poor.miners * 1.2 + strata.poor.laborers * 0.35 + strata.poor.farmers * 0.12) / 115;
    const eliteEfficiency = 1 + Math.min(0.25, (strata.rich.aristocrats / popSafe) * 4);
    const yieldMult = RGO_UNIT_YIELD_MULT[rgoId] ?? 1.0;
    const rgoMonthlyRate = Math.max(
      0.22,
      laborPower * yieldMult * infraBonus * (0.9 + techMult * 0.24) * techEff * rgoClimMod * rgoTerrainMod * eliteEfficiency * stabilityMod * rgoNetworkMult
    );
    const rgoOut = r4(rgoMonthlyRate * dayScale);

    if (!dryRun) {
      stk[rgoId] = (stk[rgoId] || 0) + rgoOut;
    }
    worldSupply[rgoId] += rgoOut;
    acc.produced[rgoId] = (acc.produced[rgoId] || 0) + rgoOut;
    const rgoPrice = market[rgoId]?.price || 2.5;
    acc.rgoValue += rgoOut * rgoPrice;

    // Industrial & Artisan Production of Final Products
    let provFactoryLevels = 0;
    let provProdValue = rgoOut * rgoPrice;
    let factoryStepTotal = 0;

    const artisanBase = (strata.middle.artisans / 135) * (0.85 + litBonus * 0.32);
    const isUnciv = owner.civilized === false;
    const capBoost = 1 + Math.min(0.35, (strata.rich.capitalists / popSafe) * 8);
    const civIndMod = isUnciv ? 0.48 + ((owner.westernization || 0) / 100) * 0.25 : 1.0;
    const decIndMod = owner.activeDecisions?.ind_plan ? 1.12 : 1.0;
    const artisanCivMod = isUnciv ? 0.72 : 1.0;

    for (let mi = 0; mi < MFG_INPUT_PAIRS.length; mi++) {
      const { def: m, inputs } = MFG_INPUT_PAIRS[mi];
      const mid = m.id;
      const lvl = facObj[mid] || 0;
      provFactoryLevels += lvl;
      const factoryOpen = p.factoryOperations?.[mid]?.open !== false;
      if (lvl > 0 && !factoryOpen) continue;
      const artisanPart =
        mid === 'consumer_goods'
          ? artisanBase * 2.15
          : isUnciv
            ? 0
            : mid === 'machinery'
              ? artisanBase * 0.12
              : mid === 'armaments'
                ? artisanBase * 0.14
                : artisanBase * 0.34;
      const baseScale = lvl > 0 ? lvl : artisanPart > 0.04 ? (mid === 'consumer_goods' ? 0.65 : 0.22) : 0;
      if (baseScale <= 0) continue;

      let inputRatio = 1.0;
        const absorptionMult = totalFacLevels > 0
          ? resourcePole?.role === 'pole' ? 1.06 : resourcePole?.role === 'satellite' ? 0.96 : 1.0
          : 1.0;
        const scaleMult = baseScale * 1.85 * (lvl > 0 ? infraBonus : 1.0) * absorptionMult * dayScale;
      for (let ii = 0; ii < inputs.length; ii++) {
        const inp = inputs[ii][0];
        const req = inputs[ii][1] * scaleMult;
        worldDemand[inp] += req;
        acc.demanded[inp] = (acc.demanded[inp] || 0) + req;
        const avail = stk[inp] || 0;
        if (avail < req) {
          inputRatio = Math.min(inputRatio, Math.max(0.32, avail / Math.max(0.001, req)));
        }
      }
      for (let ii = 0; ii < inputs.length; ii++) {
        const inp = inputs[ii][0];
        const used = inputs[ii][1] * scaleMult * inputRatio;
        if (!dryRun) {
          stk[inp] = Math.max(0, (stk[inp] || 0) - used);
        }
        acc.consumed[inp] = (acc.consumed[inp] || 0) + used;
      }

      const workerScale = lvl > 0 ? workforceCoverage : 1;
      const factoryBaseMult =
        mid === 'consumer_goods' ? 2.05
          : mid === 'machinery' ? 2.3
            : mid === 'armaments' ? 1.95
              : 2.15;
      const prod = r4(
        (lvl * factoryBaseMult * infraBonus * litBonus * gov.industryMod * capBoost * workerScale * stabilityMod * civIndMod * decIndMod * terrainMods.indMult +
          artisanPart * stabilityMod * terrainMods.indMult * artisanCivMod) *
          inputRatio *
          (1 + tYear * 0.42) *
          dayScale
      );

      if (!dryRun) {
        stk[mid] = (stk[mid] || 0) + prod;
      }
      worldSupply[mid] += prod;
      acc.produced[mid] = (acc.produced[mid] || 0) + prod;
      const mPrice = market[mid]?.price || 5.5;
      acc.factoryValue += prod * mPrice;
      provProdValue += prod * mPrice;
      factoryStepTotal += prod;
    }

    // Provincial Demand & Consumption by 4 Social Classes
    const basket = getProvinceConsumptionBasket(strata, p, clim, year, tmpBasket);
    let totalDemandUnits = 0;
    let totalConsumedUnits = 0;
    let provDemandValue = 0;
    let provConsumedValue = 0;
    let foodSat = 1;
    let goodsSat = 1;

    for (let bi = 0; bi < BASKET_KEYS.length; bi++) {
      const resId = BASKET_KEYS[bi];
      const demQty = basket[resId] * dayScale;
      const price = market[resId]?.price || 2.5;
      worldDemand[resId] += demQty;
      acc.demanded[resId] = (acc.demanded[resId] || 0) + demQty;

      const avail = stk[resId] || 0;
      const sat = Math.min(1, avail / Math.max(0.0005, demQty));
      const consumed = demQty * sat;
      if (!dryRun) {
        stk[resId] = Math.max(0, avail - consumed);
      }
      acc.consumed[resId] = (acc.consumed[resId] || 0) + consumed;

      if (resId === 'grain') foodSat = sat;
      else if (resId === 'consumer_goods') goodsSat = sat;

      totalDemandUnits += demQty;
      totalConsumedUnits += consumed;
      provDemandValue += demQty * price;
      provConsumedValue += consumed * price;
    }

    const overallSat = Math.round((totalConsumedUnits / Math.max(0.0005, totalDemandUnits)) * 100);
    const dailyNetBal = r2(provProdValue - provConsumedValue);
    const rgoOutMonthly = r2(rgoOut * monthlyFactor);
    const facOutMonthly = r2(factoryStepTotal * monthlyFactor);

    const econ = !dryRun && p.economy ? p.economy : (p.economy = {});
    econ.climateId = clim.climateId;
    econ.climateName = clim.climateName;
    econ.seasonName = clim.seasonName;
    econ.climateAgriMod = clim.agriMod;
    econ.terrainLabel = terrainMods.label;
    econ.terrainInfraMult = terrainMods.infraMult;
    econ.rgoOutput = rgoOutMonthly;
    econ.factoryOutput = facOutMonthly;
    econ.productionValue = r1(provProdValue * monthlyFactor);
    econ.demandValue = r1(provDemandValue * monthlyFactor);
    econ.consumptionValue = r1(provConsumedValue * monthlyFactor);
    econ.dailyRgoOutput = r3(rgoOut);
    econ.dailyFactoryOutput = r3(factoryStepTotal);
    econ.dailyDemandValue = r2(provDemandValue);
    econ.dailyConsumptionValue = r2(provConsumedValue);
    econ.satisfaction = overallSat;
    econ.foodSatisfaction = Math.round(foodSat * 100);
    econ.goodsSatisfaction = Math.round(goodsSat * 100);
    econ.netBalance = r1((provProdValue - provConsumedValue) * monthlyFactor);
    econ.dailyNetBalance = dailyNetBal;

    if (!dryRun) {
      const healthcareBonus = (owner.reforms?.healthcare || 0) * 0.0004 + owner.socSpend * 0.0008;
      const growthRate = 0.0007 + healthcareBonus - (1 - foodSat) * 0.0022;
      p.popExact = Math.max(15, prevPopExact * (1 + growthRate * dayScale));
      p.population = Math.max(15, Math.round(p.popExact));

      const civEduMod = isUnciv ? 0.55 + ((owner.westernization || 0) / 100) * 0.3 : 1.0;
      const eduBoost = (owner.eduSpend * 0.06 + intelRatio * 1.4 + (owner.reforms?.education || 0) * 0.04) * civEduMod * dayScale;
      p.literacy = Math.min(99.5, r3(p.literacy + eduBoost * (1 - p.literacy / 105)));

      const taxPressure = Math.max(0, provinceTaxRate - 0.36) * 1.4;
      const shortagePressure = (1 - foodSat) * 1.25 + (1 - goodsSat) * 0.5;
      const garrisonBuffer = ((strata.poor.soldiers + strata.middle.clergy) / popSafe) * 1.6;
      const reformRelief =
        (owner.reforms?.labor || 0) * 0.08 +
        (owner.reforms?.suffrage || 0) * 0.06 +
        owner.socSpend * 0.35 +
        garrisonBuffer;
      p.militancy = Math.max(
        0.2,
        Math.min(10, r3(p.militancy + (taxPressure + shortagePressure - reformRelief) * 0.12 * dayScale))
      );
      p.consciousness = Math.max(
        0.5,
        Math.min(10, r3(p.consciousness + (p.literacy / 100) * 0.03 * dayScale))
      );
    }

    const pops = !dryRun && p.pops ? p.pops : (p.pops = {});
    pops.rural = strata.poor.farmers + strata.poor.miners + strata.poor.serfs_slaves;
    pops.workers = strata.poor.laborers;
    pops.artisans = strata.middle.artisans + strata.middle.clerks;
    pops.bureaucrats = strata.middle.clergy + strata.middle.intellectuals + strata.rich.bureaucrats;
    pops.soldiers = strata.poor.soldiers;
    pops.elites = strata.rich.aristocrats + strata.rich.capitalists;

    p.industrialIndex = Math.round((provFactoryLevels * 15 + (pops.workers / Math.max(1, p.population)) * 45) * workforceCoverage);
    p.troops = Math.max(2, Math.round(pops.soldiers * (0.35 + owner.milSpend * 0.95)));
    p.wealth = r2(
      0.55 +
        (p.literacy / 100) * 1.45 +
        provFactoryLevels * 0.38 * workforceCoverage +
        (p.infraLevel - 1) * 0.28 * terrainMods.infraMult +
        tYear * 1.6 +
        (overallSat / 100) * 0.3
    );

    if (!dryRun && p.focus && p.focus.id) {
      const evalRes = evaluateProvinceFocus(p, owner);
      if (evalRes) {
        p.focus.acceptance = evalRes.acceptance;
        p.focus.speedPerDay = evalRes.speedPerDay;
        p.focus.blockedReason = evalRes.blockedReason;
        p.focus.statusLabel = evalRes.statusLabel;

        const stepGain = evalRes.speedPerDay * Math.max(1, dayScale * 30);
        if (stepGain > 0) {
          p.focus.progress = r2(p.focus.progress + stepGain);
          if (p.focus.progress >= 100) {
            p.focus.progress = r2(p.focus.progress - 100);
            p.focus.cycles = (p.focus.cycles || 0) + 1;
            if (!p.focusBoosts) p.focusBoosts = {};
            p.focusBoosts[p.focus.id] = r3(Math.min(0.09, (p.focusBoosts[p.focus.id] || 0) + 0.015));
          }
        }
      }
    }

    const popEff = !dryRun && p.popEffects ? p.popEffects : (p.popEffects = {});
    popEff.adminPct = Math.round(adminEff * 100);
    popEff.workforcePct = Math.round(workforceCoverage * 100);
    popEff.researchPct = Math.round(techEff * 100);
    popEff.stabilityPct = Math.round(stabilityMod * 100);

    const trends = !dryRun && p.trends ? p.trends : (p.trends = {});
    if (dryRun) {
      trends.population = 0;
      trends.literacy = 0;
      trends.militancy = 0;
      trends.wealth = 0;
      trends.rgoOutput = 0;
      trends.factoryOutput = 0;
      trends.satisfaction = 0;
      trends.netBalance = 0;
    } else {
      trends.population = r3(p.popExact - prevPopExact);
      trends.literacy = r3(p.literacy - prevLit);
      trends.militancy = r3(p.militancy - prevMil);
      trends.wealth = r3(p.wealth - prevWealth);
      trends.rgoOutput = r2(rgoOutMonthly - prevRgo);
      trends.factoryOutput = r2(facOutMonthly - prevFac);
      trends.satisfaction = overallSat - prevSat;
      trends.netBalance = r2(dailyNetBal - prevDailyNet);
    }

    acc.totalPop += p.population;
    acc.popExactTotal += p.popExact;
    acc.litWeighted += p.literacy * p.population;
    acc.milWeighted += p.militancy * p.population;
    acc.provCount += 1;
    acc.factoryLevels += provFactoryLevels;
    acc.soldiers += p.pops.soldiers;
    acc.workers += p.pops.workers;

    acc.adminWeighted += adminEff * p.population;
    acc.workforceWeighted += workforceCoverage * p.population;
    acc.techWeighted += techEff * p.population;
    acc.stabilityWeighted += stabilityMod * p.population;
    acc.taxRateWeighted += provinceTaxRate * p.population;

    acc.poorTotal += strata.poor.total;
    acc.midTotal += strata.middle.total;
    acc.richTotal += strata.rich.total;
    acc.imperialPeople += strata.imperial.totalPeople;

    acc.taxBasePoor += strata.poor.total * 0.012 * adminEff;
    acc.taxBaseMid += strata.middle.total * 0.045 * adminEff;
    acc.taxBaseRich += strata.rich.total * 0.14 * adminEff;
  }

  return { worldSupply, worldDemand, countryAcc, dayScale };
}

export function runDailyEconomicsStep(simState, opts = {}) {
  const days = getDaysInMonth(simState.year || 1900, simState.month || 1);
  return runEconomicsStep(simState, 1 / days, opts);
}

export function runMonthlyEconomicsStep(simState, opts = {}) {
  return runEconomicsStep(simState, 1, opts);
}

export function settleMacroEconomyStep(simState, { isInitialSeed = false, hooks = {} } = {}) {
  const year = simState.year || 1900;
  const isNewMonth = (simState.day || 1) === 1;
  const { worldSupply, worldDemand, countryAcc, dayScale } = runDailyEconomicsStep(simState, { dryRun: isInitialSeed });
  const monthlyFactor = 1 / Math.max(0.02, dayScale);

  // 1. Global Market Clearing & Smooth Price Adjustment (single source of truth for Day 0 and daily ticks)
  for (let i = 0; i < RESOURCES.length; i++) {
    const r = RESOURCES[i];
    const mkt = simState.market[r.id];
    const eraMult = getEraDemandMult(r, year);
    const sup = Math.max(10, worldSupply[r.id] * monthlyFactor);
    const dem = Math.max(10, (worldDemand[r.id] * monthlyFactor + 120) * eraMult);
    const ratio = dem / sup;
    const targetPrice = r.basePrice * Math.max(0.48, Math.min(2.6, ratio));
    const prevPrice = mkt.price;
    const nextPrice = isInitialSeed
      ? r2(r.basePrice * 0.45 + targetPrice * 0.55)
      : r2(prevPrice * 0.992 + targetPrice * 0.008);
    mkt.supply = Math.round(sup);
    mkt.demand = Math.round(dem);
    mkt.price = nextPrice;
    mkt.trend = isInitialSeed
      ? 0
      : r1(((nextPrice - prevPrice) / Math.max(0.01, prevPrice)) * 100 * 30);
    if (isInitialSeed) {
      mkt.history = [nextPrice, nextPrice, nextPrice, nextPrice, nextPrice, nextPrice];
    } else if (isNewMonth) {
      mkt.history.push(nextPrice);
      if (mkt.history.length > 24) mkt.history.shift();
    }
  }

  // 2. Diplomatic Trade Access & Scientific Cooperation Modifiers
  const tradeBonusByCountry = {};
  const tradeLinksByCountry = {};
  const researchBonusByCountry = {};
  const diploVals = Object.values(simState.diplomacy || {});
  for (let i = 0; i < diploVals.length; i++) {
    const rel = diploVals[i];
    if (!rel) continue;
    if (rel.trade && !rel.war && !rel.embargo) {
      tradeBonusByCountry[rel.a] = (tradeBonusByCountry[rel.a] || 0) + 0.04;
      tradeBonusByCountry[rel.b] = (tradeBonusByCountry[rel.b] || 0) + 0.04;
      tradeLinksByCountry[rel.a] = (tradeLinksByCountry[rel.a] || 0) + 1;
      tradeLinksByCountry[rel.b] = (tradeLinksByCountry[rel.b] || 0) + 1;
    } else if (rel.war || rel.embargo) {
      tradeBonusByCountry[rel.a] = (tradeBonusByCountry[rel.a] || 0) - 0.05;
      tradeBonusByCountry[rel.b] = (tradeBonusByCountry[rel.b] || 0) - 0.05;
    }
    if (rel.sphereOwnerId && !rel.war && !rel.embargo) {
      tradeBonusByCountry[rel.a] = (tradeBonusByCountry[rel.a] || 0) + 0.06;
      tradeBonusByCountry[rel.b] = (tradeBonusByCountry[rel.b] || 0) + 0.06;
      tradeLinksByCountry[rel.a] = (tradeLinksByCountry[rel.a] || 0) + 1;
      tradeLinksByCountry[rel.b] = (tradeLinksByCountry[rel.b] || 0) + 1;
    }
    if (rel.researchPact && !rel.war) {
      researchBonusByCountry[rel.a] = (researchBonusByCountry[rel.a] || 0) + 0.015;
      researchBonusByCountry[rel.b] = (researchBonusByCountry[rel.b] || 0) + 0.015;
    }
  }
  if (!isInitialSeed) {
    const provs = simState.provinces;
    for (let i = 0; i < provs.length; i++) {
      const p = provs[i];
      const rBoost = researchBonusByCountry[p.ownerId];
      if (rBoost) {
        p.literacy = Math.min(99.5, r3(p.literacy + rBoost * dayScale));
      }
    }
  }

  // 3. Country Budgets, Exports/Imports, Coherent Pop Effects & Index Trends
  const countryEntries = Object.entries(simState.countries);
  const unitUpkeepByCountry = new Map();
  for (const u of simState.units || []) {
    if (!u) continue;
    const str = Math.max(0.25, u.strengthExact ?? u.strength ?? 1);
    const rate = u.domain === 'land'
      ? 1.45
      : u.domain === 'naval'
        ? (u.type === 'battleship' ? 12 : u.type === 'cruiser' ? 7 : 6)
        : u.domain === 'air'
          ? 1.15
          : 0;
    if (rate > 0) {
      unitUpkeepByCountry.set(u.ownerId, (unitUpkeepByCountry.get(u.ownerId) || 0) + str * rate);
    }
  }
  let totalActiveCountries = 0;
  for (let i = 0; i < countryEntries.length; i++) {
    const [cid, c] = countryEntries[i];
    const a = countryAcc[cid];
    if (a ? a.provCount > 0 : (c?.provinceCount || 0) > 0) totalActiveCountries += 1;
  }

  for (let ci = 0; ci < countryEntries.length; ci++) {
    const [cid, country] = countryEntries[ci];
    const acc = countryAcc[cid];

    const prevPopExact = country.popExactTotal ?? country.totalPop ?? 0;
    const prevLitExact = country.litExact ?? country.avgLiteracy ?? 0;
    const prevMil = country.avgMilitancy ?? 0;
    const prevGdp = country.gdp ?? 0;
    const prevInd = country.industrialScore ?? 0;
    const prevMilPow = country.militaryPower ?? 0;
    const prevPrestige = country.prestigeExact ?? country.prestige ?? 0;
    const prevTs = country.tradeStats || {};

    country.popExactTotal = acc.popExactTotal;
    country.totalPop = acc.totalPop;
    country.provinceCount = acc.provCount;
    country.strataTotals = {
      poor: acc.poorTotal,
      middle: acc.midTotal,
      rich: acc.richTotal,
      imperialPeople: acc.imperialPeople
    };

    if (acc.provCount === 0) {
      country.gdp = 0;
      country.militaryPower = 0;
      country.industrialScore = 0;
      country.dailyIncome = 0;
      country.dailyExpense = 0;
      country.monthlyIncome = 0;
      country.monthlyExpense = 0;
      country.popEffects = { adminPct: 0, workforcePct: 0, researchPct: 0, stabilityPct: 0, manpowerK: 0, taxYield: 0 };
      country.trends = {};
      country.tradeStats = {
        rgoValue: 0,
        industryValue: 0,
        demandValue: 0,
        consumptionValue: 0,
        exportsValue: 0,
        importsValue: 0,
        tradeBalance: 0,
        produced: {},
        consumed: {}
      };
      continue;
    }

    const popDiv = Math.max(1, acc.totalPop);
    const exactLit = r3(acc.litWeighted / popDiv);
    country.litExact = exactLit;
    country.avgLiteracy = Math.round(exactLit);
    country.avgMilitancy = r2(acc.milWeighted / popDiv);

    const mktPriv = hooks.getMarketPrestigePrivileges
      ? hooks.getMarketPrestigePrivileges(country, null, totalActiveCountries)
      : { priorityPct: 50, importCostMult: 1, exportBonusMult: 1, accessBonus: 0, label: 'Acesso Padrão' };
    const hasTradeRoute = (tradeLinksByCountry[cid] || 0) > 0;
    const tradeAccess = Math.max(hasTradeRoute ? 0.5 : 0.18, Math.min(1.38, 1 + (tradeBonusByCountry[cid] || 0) + mktPriv.accessBonus));
    country.marketPriority = mktPriv.priorityPct;
    country.marketPrivilegeLabel = mktPriv.label;
    let dailyExportsValue = 0;
    let dailyImportsValue = 0;
    let dailyDemandValTotal = 0;
    let dailyConsumedValTotal = 0;
    const monthlyProduced = {};
    const monthlyConsumed = {};
    const resTrends = {};
    const cStk = country.stockpile;

    for (let ri = 0; ri < RESOURCES.length; ri++) {
      const rid = RESOURCES[ri].id;
      const stk = cStk[rid] || 0;
      const prevStkVal = stk;
      const demDaily = acc.demanded[rid] || 0;
      const conDaily = acc.consumed[rid] || 0;
      const demMonthlyEq = demDaily * monthlyFactor;
      const price = simState.market[rid].price;

      dailyDemandValTotal += demDaily * price;
      dailyConsumedValTotal += conDaily * price;
      const mProd = r2((acc.produced[rid] || 0) * monthlyFactor);
      const mCon = r2(conDaily * monthlyFactor);
      monthlyProduced[rid] = mProd;
      monthlyConsumed[rid] = mCon;

      let nextStk = stk;
      const bufferTarget = 40 + demMonthlyEq * 1.4;
      if (stk > bufferTarget) {
        const exportQty = (stk - bufferTarget) * 0.38 * tradeAccess * dayScale;
        if (!isInitialSeed) {
          nextStk = stk - exportQty;
          cStk[rid] = nextStk;
        }
        dailyExportsValue += exportQty * price * (1 - country.tariffRate * 0.2) * mktPriv.exportBonusMult;
      } else if (hasTradeRoute && stk < Math.max(8, demMonthlyEq * 0.85) && country.treasury > 40) {
        const importQty = Math.min(45 + demMonthlyEq * 0.6, Math.max(8, demMonthlyEq * 0.9) - stk) * dayScale;
        if (!isInitialSeed) {
          nextStk = stk + importQty;
          cStk[rid] = nextStk;
        }
        dailyImportsValue += importQty * price * (1 + country.tariffRate * 0.85) * mktPriv.importCostMult * (2 - tradeAccess);
      }

      resTrends[rid] = isInitialSeed
        ? { prodDelta: 0, conDelta: 0, stkDelta: 0 }
        : {
            prodDelta: r2(mProd - (prevTs.produced?.[rid] || 0)),
            conDelta: r2(mCon - (prevTs.consumed?.[rid] || 0)),
            stkDelta: r2(nextStk - prevStkVal)
          };
    }

    const rgoValMonthly = r1(acc.rgoValue * monthlyFactor);
    const indValMonthly = r1(acc.factoryValue * monthlyFactor);
    const expValMonthly = r1(dailyExportsValue * monthlyFactor);
    const impValMonthly = r1(dailyImportsValue * monthlyFactor);
    const demValMonthly = r1(dailyDemandValTotal * monthlyFactor);
    const conValMonthly = r1(dailyConsumedValTotal * monthlyFactor);
    const tradeBalMonthly = r1(expValMonthly - impValMonthly);

    country.tradeStats = {
      rgoValue: rgoValMonthly,
      industryValue: indValMonthly,
      demandValue: demValMonthly,
      consumptionValue: conValMonthly,
      exportsValue: expValMonthly,
      importsValue: impValMonthly,
      tradeBalance: tradeBalMonthly,
      dailyExportsValue: r2(dailyExportsValue),
      dailyImportsValue: r2(dailyImportsValue),
      produced: monthlyProduced,
      consumed: monthlyConsumed
    };

    const adminFactor = acc.adminWeighted / popDiv;
    const workforceFactor = acc.workforceWeighted / popDiv;
    const techFactor = acc.techWeighted / popDiv;
    const stabilityFactor = acc.stabilityWeighted / popDiv;
    const taxRateFactor = acc.taxRateWeighted / popDiv;

    const baseGdp = Math.round(
      (rgoValMonthly + indValMonthly + Math.max(0, expValMonthly * 0.4)) * 1.35 + acc.totalPop * 0.08
    );
    country.gdp = baseGdp;
    country.industrialScore = Math.round((acc.factoryLevels * 12 + acc.workers * 0.015) * workforceFactor);

    const gov = GOVERNMENTS[country.government] || GOVERNMENTS.presidential_republic;
    const armStock = Math.min(2.0, 0.7 + (cStk.armaments || 0) / 150);
    country.militaryPower = Math.max(
      4,
      Math.round(
        (acc.soldiers * 0.065 + acc.factoryLevels * 2.2) *
          (0.6 + country.milSpend) *
          (1 + gov.militaryBonus) *
          armStock *
          stabilityFactor
      )
    );

    // Active military unit upkeep (armies, navies, air wings) scaled by era/spend so giant forces cost real money
    const upkeepEraMult = simState.year >= 1985 ? 1.3 : simState.year >= 1945 ? 1.18 : simState.year >= 1918 ? 1.08 : 1.0;
    let activeUnitUpkeep = unitUpkeepByCountry.get(cid) || 0;
    activeUnitUpkeep *= upkeepEraMult * (0.6 + 0.5 * country.milSpend);

    const classTaxPool = (acc.taxBasePoor + acc.taxBaseMid + acc.taxBaseRich) * 0.138;
    const monthlyTax = (baseGdp * 0.088 * adminFactor + classTaxPool) * taxRateFactor;
    const monthlyTariff = (expValMonthly + impValMonthly) * country.tariffRate * 0.25;
    const projMonthlyIncome = monthlyTax + Math.max(0, (expValMonthly - impValMonthly) * 0.22) + monthlyTariff;

    const eduCost = acc.totalPop * 0.0021 * country.eduSpend * (1 + (country.reforms?.education || 0) * 0.25);
    const milCost = acc.soldiers * 0.013 * (0.4 + country.milSpend) + activeUnitUpkeep;
    const socCost = acc.totalPop * 0.0017 * country.socSpend * (1 + (country.reforms?.healthcare || 0) * 0.25);
    const courtCost = acc.imperialPeople * 1.35;
    const projMonthlyExpense = eduCost + milCost + socCost + courtCost + Math.max(0, (impValMonthly - expValMonthly) * 0.2);
    country.unitUpkeepMonthly = Math.round(activeUnitUpkeep);

    const dailyIncome = projMonthlyIncome * dayScale;
    const dailyExpense = projMonthlyExpense * dayScale;
    const dailyTreasuryDelta = r2(dailyIncome - dailyExpense);

    country.dailyIncome = r2(dailyIncome);
    country.dailyExpense = r2(dailyExpense);
    country.monthlyIncome = Math.round(projMonthlyIncome);
    country.monthlyExpense = Math.round(projMonthlyExpense);

    if (!isInitialSeed) {
      country.treasuryExact = Math.max(-5000, (country.treasuryExact ?? country.treasury) + (dailyIncome - dailyExpense));
      country.treasury = Math.round(country.treasuryExact);

      country.prestigeExact = Math.max(
        1,
        (country.prestigeExact ?? country.prestige) + (country.industrialScore * 0.001 + exactLit * 0.002) * dayScale
      );
      country.prestige = Math.round(country.prestigeExact);
    }

    country.popEffects = {
      adminPct: Math.round(adminFactor * 100),
      workforcePct: Math.round(workforceFactor * 100),
      researchPct: Math.round(techFactor * 100),
      stabilityPct: Math.round(stabilityFactor * 100),
      manpowerK: acc.soldiers,
      taxYield: Math.round(monthlyTax)
    };

    country.trends = isInitialSeed
      ? {
          treasury: 0,
          gdp: 0,
          totalPop: 0,
          avgLiteracy: 0,
          avgMilitancy: 0,
          industrialScore: 0,
          militaryPower: 0,
          prestige: 0,
          rgoValue: 0,
          industryValue: 0,
          demandValue: 0,
          consumptionValue: 0,
          exportsValue: 0,
          importsValue: 0,
          tradeBalance: 0,
          resources: resTrends
        }
      : {
          treasury: dailyTreasuryDelta,
          gdp: country.gdp - prevGdp,
          totalPop: r3(acc.popExactTotal - prevPopExact),
          avgLiteracy: r3(exactLit - prevLitExact),
          avgMilitancy: r3(country.avgMilitancy - prevMil),
          industrialScore: country.industrialScore - prevInd,
          militaryPower: country.militaryPower - prevMilPow,
          prestige: r3(country.prestigeExact - prevPrestige),
          rgoValue: r1(rgoValMonthly - (prevTs.rgoValue || 0)),
          industryValue: r1(indValMonthly - (prevTs.industryValue || 0)),
          demandValue: r1(demValMonthly - (prevTs.demandValue || 0)),
          consumptionValue: r1(conValMonthly - (prevTs.consumptionValue || 0)),
          exportsValue: r1(expValMonthly - (prevTs.exportsValue || 0)),
          importsValue: r1(impValMonthly - (prevTs.importsValue || 0)),
          tradeBalance: r1(tradeBalMonthly - (prevTs.tradeBalance || 0)),
          resources: resTrends
        };
  }

  hooks.applySubjectTributesDaily?.(simState, dayScale, { dryRun: isInitialSeed });
  const rankRes = hooks.recomputeGlobalRankingOnState?.(simState) || null;
  return { worldSupply, worldDemand, countryAcc, dayScale, rankRes };
}

// Avalia prontidão real (economia, estoques, soldados e estabilidade) antes de declarar guerra
export function evaluateWarReadiness(state, countryId, precomputedUnits = null) {
  const c = state?.countries?.[countryId];
  if (!c) {
    return { score: 0, tier: 'unprepared', label: 'Indisponível', ready: false, blockers: ['País inválido'], moralePenalty: 25, militancyShock: 2.0, infamyPenalty: 3.0 };
  }
  const stk = c.stockpile || {};
  const units = precomputedUnits || (state.units || []).filter((u) => u.ownerId === countryId);
  const blockers = [];

  // 1. Tesouro (0..22 pts)
  const treasTarget = Math.max(900, (c.provinceCount || 1) * 180);
  const treasScore = Math.min(22, Math.round(((c.treasury || 0) / treasTarget) * 22));
  if (treasScore < 10) blockers.push(`Tesouro baixo (£${Math.round(c.treasury || 0)})`);

  // 2. Armamentos e Aço (0..28 pts)
  const armScore = Math.min(18, Math.round(((stk.armaments || 0) / 55) * 18));
  const steelScore = Math.min(10, Math.round(((stk.steel || 0) / 40) * 10));
  if ((stk.armaments || 0) < 12) blockers.push(`Armamentos baixos (${Math.round(stk.armaments || 0)} unid.)`);

  // 3. Força militar ativa (0..25 pts)
  const avgMorale = units.length ? units.reduce((s, u) => s + (u.morale ?? 100), 0) / units.length : 50;
  const milScore = Math.min(25, Math.round((units.length >= 2 ? 12 : units.length * 6) + (avgMorale / 100) * 13));
  if (units.length === 0) blockers.push('Sem tropas ativas');

  // 4. Estabilidade interna & Exaustão (0..25 pts)
  const avgMil = c.avgMilitancy ?? 2;
  const exhaustion = c.warExhaustion ?? 0;
  const stabScore = Math.max(0, Math.min(25, Math.round(25 - Math.max(0, avgMil - 1.5) * 3.8 - exhaustion * 0.45)));
  if (avgMil >= 4.5) blockers.push(`População agitada (militância ${avgMil.toFixed(1)})`);
  if (exhaustion >= 25) blockers.push(`Exaustão de guerra alta (${Math.round(exhaustion)}%)`);

  let score = Math.max(0, Math.min(100, treasScore + armScore + steelScore + milScore + stabScore));
  // Travas realistas: sem tropas, sem armamentos ou sem tesouro a nação não está pronta para guerra ofensiva
  if (units.length === 0) score = Math.min(score, 28);
  else if ((stk.armaments || 0) < 8 && treasScore < 6) score = Math.min(score, 36);
  else if ((stk.armaments || 0) < 8 || treasScore < 4) score = Math.min(score, 48);

  let tier = 'ready';
  let label = 'Pronto para Guerra';
  let moralePenalty = 0;
  let militancyShock = 0;
  let infamyPenalty = 0;

  if (score < 42) {
    tier = 'unprepared';
    label = 'Despreparado';
    moralePenalty = 22;
    militancyShock = 1.6;
    infamyPenalty = 2.5;
  } else if (score < 64) {
    tier = 'caution';
    label = 'Preparo Parcial';
    moralePenalty = 9;
    militancyShock = 0.7;
    infamyPenalty = 0;
  }

  return {
    score,
    tier,
    label,
    ready: score >= 64,
    blockers,
    moralePenalty,
    militancyShock,
    infamyPenalty,
    breakdown: { treasScore, armScore, steelScore, milScore, stabScore }
  };
}
