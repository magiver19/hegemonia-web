import { CONTINENTS } from '../data/continents.js';
import { COUNTRIES_LIST, COUNTRY_MAP } from '../data/countries.js';
import {
  RESOURCES,
  getMaxFactoryLevelForYear,
  getMaxInfraForYear
} from '../data/resources.js';
import { ALL_PROVINCES, getEraKeyForYear, getCountryEraProfile } from '../data/provinces/index.js';
import { getCampaignById, getCampaignSnapshot, isProvinceInCampaign } from '../data/campaigns.js';
import { GOVERNMENTS } from '../data/governments.js';
import {
  classifyProvinceClimate,
  computeProvinceStrata,
  getEraDemandMult,
  runDailyEconomicsStep,
  settleMacroEconomyStep
} from './economy-sim.js';
import { UNIT_TYPE_MAP, getUnitDisplayName, isUnitUnlocked } from '../data/units.js';
import {
  getPortAnchorForProvince,
  getLandAnchorForProvince,
  isProvinceNavigableCoastal,
  getRoutingTopology
} from './unit-routing.js';
import {
  applyHistoricalOrderToState,
  applySubjectTributesDaily,
  getMarketPrestigePrivileges,
  recomputeGlobalRankingOnState
} from './geopolitics.js';
import { seedCanonicalWarsForState } from './war-engine.js';

const ISLAND_NATION_IDS = new Set([
  'UK', 'IE', 'IS', 'MT', 'CY',
  'JP', 'TW', 'PH', 'ID', 'TL', 'LK', 'MV', 'SG', 'BN',
  'MG', 'KM', 'MU', 'SC', 'CV', 'ST',
  'CU', 'JM', 'HT', 'DO', 'BS', 'TT', 'AG', 'BB', 'DM', 'GD', 'KN', 'LC', 'VC',
  'NZ', 'PG', 'SB', 'VU', 'FJ', 'KI', 'MH', 'FM', 'NR', 'PW', 'WS', 'TO', 'TV'
]);

// Ilhas periféricas / ultramarinas que NÃO devem receber tropas metropolitanas iniciais
const ISOLATED_ISLAND_PROVINCE_IDS = new Set([
  'US_HI', 'US_PR', 'UK_FK', 'JP_Okinawa',
  'DK_GL', 'DK_FO', 'PT_acores', 'PT_madeira',
  'ES_Canary Is.', 'ES_Islas Baleares',
  'FR_Corse', 'FR_Guadeloupe', 'FR_PF', 'FR_TF', 'FR_NC', 'FR_Réunion', 'FR_Reunion',
  'IT_Sicily', 'IT_Sardegna',
  'CN_Hainan', 'CN_Paracel Islands', 'CN_HK', 'CN_MO', 'TW_main',
  'AU_Tasmania', 'AU_Ashmore and Cartier Islands', 'CA_Prince Edward Island'
]);

function getCanonicalCapitalIds(countryId, year = 1900) {
  switch (countryId) {
    case 'UK': return ['UK_Greater London', 'UK_Sudeste da Inglaterra', 'UK_South West'];
    case 'FR': return ['FR_Île-de-France', 'FR_Hauts-de-France', 'FR_Grand Est'];
    case 'DE': return ['DE_Berlin', 'DE_Bayern', 'DE_Nordrhein-Westfalen'];
    case 'DDR': return ['DE_Berlin', 'DE_Sachsen'];
    case 'US': return ['US_Maryland', 'US_Virginia', 'US_New York'];
    case 'RU': return year < 1918 ? ['RU_nw', 'RU_central', 'RU_volga'] : ['RU_central', 'RU_nw', 'RU_volga'];
    case 'JP': return ['JP_Kanto', 'JP_Kinki', 'JP_Chubu'];
    case 'CN': return ['CN_Beijing', 'CN_Shanghai', 'CN_Guangdong'];
    case 'AH': return ['AT_Wien', 'AT_Niederösterreich', 'HU_main', 'CZ_main'];
    case 'AT': return ['AT_Wien', 'AT_Niederösterreich'];
    case 'TR': return year < 1923 ? ['TR_marmara', 'TR_central', 'TR_west'] : ['TR_central', 'TR_marmara', 'TR_west'];
    case 'IT': return ['IT_Lazio', 'IT_Lombardia', 'IT_Piemonte'];
    case 'ES': return ['ES_Madrid', 'ES_Cataluña', 'ES_Castilla y León'];
    case 'PT': return ['PT_centro', 'PT_norte', 'PT_sul'];
    case 'NL': return ['NL_main'];
    case 'BE': return ['BE_Capital Region', 'BE_Flemish', 'BE_Walloon'];
    case 'DK': return ['DK_main'];
    case 'PL': return ['PL_Masovian', 'PL_Lesser Poland', 'PL_Greater Poland'];
    case 'UA': return ['UA_center', 'UA_east', 'UA_west'];
    case 'BR': return year >= 1960 ? ['BR_Goiás', 'BR_Rio de Janeiro', 'BR_São Paulo'] : ['BR_Rio de Janeiro', 'BR_São Paulo', 'BR_Minas Gerais'];
    case 'AR': return ['AR_Buenos Aires', 'AR_Córdoba', 'AR_Santa Fe'];
    case 'CA': return ['CA_Ontario', 'CA_Québec'];
    case 'AU': return year >= 1927 ? ['AU_Australian Capital Territory', 'AU_New South Wales', 'AU_Victoria'] : ['AU_New South Wales', 'AU_Victoria'];
    case 'IN': return ['IN_Haryana', 'IN_Maharashtra', 'IN_West Bengal'];
    case 'KR': return ['KR_main'];
    case 'KP': return ['KP_main'];
    case 'ID': return ['ID_java', 'ID_sumatra'];
    case 'TW': return ['TW_main'];
    case 'PH': return ['PH_luzon'];
    case 'SE': return ['SE_central', 'SE_south'];
    case 'FI': return ['FI_south'];
    default: return [];
  }
}

function getImportantProvinceOrder(countryId, year = 1900) {
  switch (countryId) {
    case 'UK': return ['UK_Greater London', 'UK_Sudeste da Inglaterra', 'UK_South West', 'UK_Noroeste da Inglaterra', 'UK_Escócia', 'UK_Yorkshire e Humber'];
    case 'FR': return ['FR_Île-de-France', 'FR_Grand Est', 'FR_Hauts-de-France', "FR_Provence-Alpes-Côte-d'Azur", 'FR_Normandie', 'FR_Auvergne-Rhône-Alpes'];
    case 'DE': return ['DE_Berlin', 'DE_Nordrhein-Westfalen', 'DE_Bayern', 'DE_Schleswig-Holstein', 'DE_Sachsen', 'DE_Niedersachsen'];
    case 'DDR': return ['DE_Berlin', 'DE_Sachsen'];
    case 'RU': return year < 1918
      ? ['RU_nw', 'RU_central', 'RU_volga', 'RU_urals', 'RU_siberia', 'RU_fareast']
      : ['RU_central', 'RU_nw', 'RU_volga', 'RU_urals', 'RU_siberia', 'RU_fareast'];
    case 'US': return ['US_Maryland', 'US_Virginia', 'US_New York', 'US_California', 'US_Texas', 'US_Illinois', 'US_Pennsylvania', 'US_Massachusetts'];
    case 'JP': return ['JP_Kanto', 'JP_Kinki', 'JP_Kyushu', 'JP_Chubu', 'JP_Tohoku', 'JP_Hokkaido'];
    case 'CN': return ['CN_Beijing', 'CN_Shanghai', 'CN_Guangdong', 'CN_Liaoning', 'CN_Hubei', 'CN_Sichuan', 'CN_Shandong'];
    case 'AH': return ['AT_Wien', 'HU_main', 'CZ_main', 'AT_Niederösterreich', 'SK_main', 'HR_main'];
    case 'TR': return year < 1923
      ? ['TR_marmara', 'TR_central', 'TR_west', 'TR_east']
      : ['TR_central', 'TR_marmara', 'TR_west', 'TR_east'];
    case 'IT': return ['IT_Lazio', 'IT_Lombardia', 'IT_Piemonte', 'IT_Veneto', 'IT_Campania', 'IT_Liguria'];
    case 'ES': return ['ES_Madrid', 'ES_Cataluña', 'ES_Andalucía', 'ES_País Vasco', 'ES_Valenciana', 'ES_Galicia'];
    case 'PT': return ['PT_centro', 'PT_norte', 'PT_sul'];
    case 'NL': return ['NL_main'];
    case 'BE': return ['BE_Capital Region', 'BE_Flemish', 'BE_Walloon'];
    case 'PL': return ['PL_Masovian', 'PL_Lesser Poland', 'PL_Silesian', 'PL_Pomeranian', 'PL_Lower Silesian'];
    case 'UA': return ['UA_center', 'UA_east', 'UA_south', 'UA_west'];
    case 'BR': return year >= 1960
      ? ['BR_Goiás', 'BR_Rio de Janeiro', 'BR_São Paulo', 'BR_Minas Gerais', 'BR_Rio Grande do Sul', 'BR_Bahia']
      : ['BR_Rio de Janeiro', 'BR_São Paulo', 'BR_Minas Gerais', 'BR_Rio Grande do Sul', 'BR_Bahia', 'BR_Pernambuco'];
    case 'AR': return ['AR_Buenos Aires', 'AR_Santa Fe', 'AR_Córdoba', 'AR_Entre Ríos'];
    case 'CA': return ['CA_Ontario', 'CA_Québec', 'CA_British Columbia', 'CA_Nova Scotia'];
    case 'AU': return year >= 1927
      ? ['AU_Australian Capital Territory', 'AU_New South Wales', 'AU_Victoria', 'AU_Queensland']
      : ['AU_New South Wales', 'AU_Victoria', 'AU_Queensland'];
    case 'IN': return ['IN_Haryana', 'IN_Maharashtra', 'IN_West Bengal', 'IN_Tamil Nadu', 'IN_Punjab', 'IN_Gujarat'];
    case 'ID': return ['ID_java', 'ID_sumatra', 'ID_sulawesi'];
    default: return [];
  }
}

export function makePairKey(a, b) {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

export function buildInitialWorldState(startYear = 1900, playerCountryId = 'BR', campaignId = 'grand_1900') {
  const campaign = getCampaignById(campaignId);
  const effectiveYear = Number.isFinite(startYear) ? startYear : campaign.startYear;
  const eraKey = getEraKeyForYear(effectiveYear);
  const tYear = Math.max(0, Math.min(1, (effectiveYear - 1900) / 126));
  const maxEraInfra = getMaxInfraForYear(effectiveYear, false);

  const provinces = ALL_PROVINCES.map((p) => {
    const ownerId = p.owners[eraKey] || p.modernCountryId;
    const growthMult =
      p.continentId === 'EU'
        ? 1 + tYear * 0.95
        : p.continentId === 'AF'
          ? 1 + tYear * 8.2
          : p.continentId === 'SA'
            ? 1 + tYear * 6.5
            : p.continentId === 'AS'
              ? 1 + tYear * 3.8
              : 1 + tYear * 3.2;

    const population = Math.round(p.basePop1900 * growthMult);
    // A educação avança com o tempo, mas não transforma todas as sociedades no mesmo valor:
    // a base histórica continua influenciando o teto alcançável de cada província.
    const modernLiteracyTarget = Math.min(98, Math.max(89, 88 + p.literacy1900 * 0.12));
    const literacy = Math.min(99, Math.round(p.literacy1900 + (modernLiteracyTarget - p.literacy1900) * Math.pow(tYear, 0.8)));

    const isUrban = p.terrain === 'urban';
    const workerShare = Math.min(0.45, (isUrban ? 0.24 : 0.08) + tYear * 0.24);
    const artisanShare = 0.08 + tYear * 0.05;
    const burShare = 0.03 + tYear * 0.06;
    const solShare = 0.03;
    const eliteShare = 0.02;
    const ruralShare = Math.max(0.15, 1 - workerShare - artisanShare - burShare - solShare - eliteShare);

    const infraLevel = Math.min(maxEraInfra, Math.max(1, Math.round((isUrban ? 2 : 1) + tYear * 3)));

    const capSteel = getMaxFactoryLevelForYear('steel', effectiveYear, false);
    const capCons = getMaxFactoryLevelForYear('consumer_goods', effectiveYear, false);
    const capMach = getMaxFactoryLevelForYear('machinery', effectiveYear, false);
    const capArm = getMaxFactoryLevelForYear('armaments', effectiveYear, false);

    const factories = {
      steel: Math.min(capSteel, isUrban ? Math.max(1, Math.round(1 + tYear * 2.5)) : Math.round(tYear * 1)),
      consumer_goods: Math.min(capCons, isUrban ? Math.max(1, Math.round(1 + tYear * 3)) : Math.round(tYear * 1.5)),
      machinery: Math.min(capMach, isUrban && literacy > 48 ? Math.max(1, Math.round(tYear * 3)) : 0),
      armaments: Math.min(capArm, isUrban && literacy > 45 ? Math.max(1, Math.round(tYear * 2)) : 0)
    };

    const totalFactories =
      factories.steel + factories.consumer_goods + factories.machinery + factories.armaments;
    const soldiers = Math.round(population * solShare);
    const wealth = Number(
      (0.6 + (literacy / 100) * 1.4 + totalFactories * 0.35 + (infraLevel - 1) * 0.28 + tYear * 1.6).toFixed(2)
    );

    const climate = classifyProvinceClimate(p);
    return {
      idx: p.idx,
      id: p.id,
      name: p.name,
      continentId: p.continentId,
      modernCountryId: p.modernCountryId,
      ownerId,
      rgo: p.rgo,
      terrain: p.terrain,
      climate,
      coastal: p.coastal,
      center: p.center,
      culture: p.culture,
      religion: p.religion,
      inTheater: isProvinceInCampaign(p, campaign),
      isCapital: false,
      population,
      popExact: population,
      literacy,
      militancy: Number(
        (
          1.05 +
          (ownerId !== p.modernCountryId ? 1.15 : 0) +
          (p.terrain === 'mountain' || p.terrain === 'desert' ? 0.25 : 0) +
          (literacy < 25 ? 0.3 : 0)
        ).toFixed(2)
      ),
      consciousness: Number((1.8 + (literacy / 100) * 4.0).toFixed(2)),
      infraLevel,
      fortLevel: 0,
      barracksLevel: isUrban ? 1 : 0,
      portLevel: p.coastal && isUrban ? 1 : 0,
      occupiedBy: null,
      occupationProgress: 0,
      occupationAttackerId: null,
      occupationDaysTotal: 0,
      occupationDaysElapsed: 0,
      wealth,
      industrialIndex: totalFactories * 15 + (isUrban ? 12 : 0),
      troops: Math.max(2, Math.round(soldiers * 0.45)),
      factories,
      focus: null,
      focusBoosts: {},
      popEffects: {
        adminPct: 0,
        workforcePct: 0,
        researchPct: 0,
        stabilityPct: 0
      },
      trends: {
        population: 0,
        literacy: 0,
        militancy: 0,
        wealth: 0,
        rgoOutput: 0,
        factoryOutput: 0,
        satisfaction: 0,
        netBalance: 0
      },
      pops: {
        rural: Math.round(population * ruralShare),
        workers: Math.round(population * workerShare),
        artisans: Math.round(population * artisanShare),
        bureaucrats: Math.round(population * burShare),
        soldiers,
        elites: Math.round(population * eliteShare)
      }
    };
  });

  // Mark one canonical/homeland capital province per active country
  const topo = getRoutingTopology();
  const activeProvsByOwner = new Map();
  for (const p of provinces) {
    if (campaign.scope === 'theater' && !p.inTheater) continue;
    let list = activeProvsByOwner.get(p.ownerId);
    if (!list) {
      list = [];
      activeProvsByOwner.set(p.ownerId, list);
    }
    list.push(p);
  }
  for (const [ownerId, owned] of activeProvsByOwner.entries()) {
    const ownedSet = new Set(owned.map((p) => p.idx));
    const canonicalIds = getCanonicalCapitalIds(ownerId, effectiveYear);
    let chosen = null;
    for (const cid of canonicalIds) {
      chosen = owned.find((p) => p.id === cid);
      if (chosen) break;
    }
    if (!chosen) {
      const cMeta = COUNTRY_MAP[ownerId];
      const isIslandCountry = ISLAND_NATION_IDS.has(ownerId);
      let bestScore = -Infinity;
      for (const p of owned) {
        let score = p.population;
        if (p.modernCountryId === ownerId) score += 20000000;
        if (cMeta && p.continentId === cMeta.continentId) score += 2000000;
        if (!isIslandCountry && ISOLATED_ISLAND_PROVINCE_IDS.has(p.id)) score -= 15000000;
        if (p.terrain === 'urban') score += 350000;
        const adj = topo.landAdj?.[p.idx];
        if (adj) {
          let sameCount = 0;
          for (const nb of adj) if (ownedSet.has(nb)) sameCount += 1;
          if (sameCount > 0) score += 250000 + sameCount * 35000;
        }
        if (score > bestScore) {
          bestScore = score;
          chosen = p;
        }
      }
    }
    if (chosen) {
      provinces[chosen.idx].isCapital = true;
      provinces[chosen.idx].barracksLevel = Math.max(provinces[chosen.idx].barracksLevel || 0, effectiveYear >= 1914 ? 2 : 1);
      if (provinces[chosen.idx].coastal) {
        provinces[chosen.idx].portLevel = Math.max(provinces[chosen.idx].portLevel || 0, 1);
      }
    }
  }

  const countries = {};
  for (const c of COUNTRIES_LIST) {
    const profile = getCountryEraProfile(c, effectiveYear);
    const ownedProvs = provinces.filter(
      (p) => p.ownerId === c.id && (campaign.scope !== 'theater' || p.inTheater)
    );
    const totalPop = ownedProvs.reduce((s, p) => s + p.population, 0);
    const avgLit =
      ownedProvs.length > 0
        ? ownedProvs.reduce((s, p) => s + p.literacy * p.population, 0) / Math.max(1, totalPop)
        : 45;

    const isDem = profile.gov === 'parliamentary_democracy' || profile.gov === 'presidential_republic';
    const reforms = {
      suffrage: isDem ? Math.min(3, Math.round(1 + tYear * 2)) : Math.round(tYear * 1),
      press: isDem ? Math.min(2, Math.round(1 + tYear * 1)) : 0,
      education: Math.min(3, Math.round((avgLit / 100) * 2.6)),
      labor: Math.min(3, Math.round(tYear * 2.5)),
      healthcare: Math.min(3, Math.round(tYear * 2.4))
    };

    const stockpile = {};
    for (const r of RESOURCES) {
      stockpile[r.id] = Math.round(40 + (totalPop / 500) * (r.kind === 'raw' ? 1.5 : 0.8));
    }

    const govDef = GOVERNMENTS[profile.gov] || GOVERNMENTS.presidential_republic;
    const baseTax =
      profile.gov === 'socialist_state'
        ? 0.44
        : profile.gov === 'absolute_monarchy' || profile.gov === 'colonial_administration'
          ? 0.36
          : profile.gov === 'parliamentary_democracy'
            ? 0.29
            : 0.31;
    const taxRate = Number(
      Math.max(
        govDef.taxFloor,
        Math.min(
          govDef.taxCeil,
          baseTax + (profile.ideology === 'liberal' ? -0.04 : profile.ideology === 'socialist' ? 0.05 : 0) + tYear * 0.03
        )
      ).toFixed(2)
    );
    const tariffRate = Number(
      Math.max(
        0.05,
        Math.min(
          0.45,
          (profile.ideology === 'liberal' ? 0.08 : profile.ideology === 'nationalist' ? 0.2 : 0.14) - tYear * 0.03
        )
      ).toFixed(2)
    );
    const eduSpend = Number(
      Math.max(0.25, Math.min(0.95, 0.32 + (avgLit / 100) * 0.38 + tYear * 0.15)).toFixed(2)
    );
    const milSpend = Number(
      Math.max(
        0.25,
        Math.min(
          0.95,
          (profile.ideology === 'nationalist' || profile.gov === 'authoritarian_regime' ? 0.56 : 0.4) +
            (effectiveYear >= 1914 && effectiveYear <= 1945 ? 0.1 : 0)
        )
      ).toFixed(2)
    );
    const socSpend = Number(
      Math.max(
        0.15,
        Math.min(0.95, 0.2 + (profile.ideology === 'socialist' ? 0.24 : isDem ? 0.12 : 0) + tYear * 0.26)
      ).toFixed(2)
    );

    countries[c.id] = {
      id: c.id,
      name: profile.name,
      baseName: c.name,
      continentId: c.continentId,
      color: c.color,
      government: profile.gov,
      ideology: profile.ideology,
      treasury: Math.max(800, Math.round(totalPop * 0.45 + 1200)),
      treasuryExact: Math.max(800, Math.round(totalPop * 0.45 + 1200)),
      taxRate,
      tariffRate,
      eduSpend,
      milSpend,
      socSpend,
      reforms,
      stockpile,
      dailyIncome: 0,
      dailyExpense: 0,
      monthlyIncome: 0,
      monthlyExpense: 0,
      gdp: Math.round(totalPop * (0.8 + tYear * 2.4)),
      prestige: Math.round(10 + ownedProvs.length * 4 + avgLit / 10),
      prestigeExact: Math.round(10 + ownedProvs.length * 4 + avgLit / 10),
      industrialScore: ownedProvs.reduce(
        (s, p) =>
          s + (p.factories.steel + p.factories.consumer_goods + p.factories.machinery + p.factories.armaments) * 8,
        0
      ),
      militaryPower: Math.max(5, Math.round(totalPop * 0.004)),
      totalPop,
      avgLiteracy: Math.round(avgLit),
      avgMilitancy: 1.4,
      provinceCount: ownedProvs.length,
      maxFocuses: Math.max(1, Math.min(6, 1 + Math.floor(totalPop / 15000))),
      strataTotals: { poor: 0, middle: 0, rich: 0, imperialPeople: 0 },
      popEffects: {
        adminPct: 0,
        workforcePct: 0,
        researchPct: 0,
        stabilityPct: 0,
        manpowerK: Math.round(totalPop * 0.03),
        taxYield: 0
      },
      trends: {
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
        resources: {}
      },
      tradeStats: {
        rgoValue: 0,
        industryValue: 0,
        demandValue: 0,
        consumptionValue: 0,
        exportsValue: 0,
        importsValue: 0,
        tradeBalance: 0
      }
    };
  }

  // Populate initial 4-tier strata so seedInitialUnits & historical checks have soldier reserves
  for (const p of provinces) {
    if (campaign.scope === 'theater' && !p.inTheater) continue;
    const owner = countries[p.ownerId];
    if (!owner) continue;
    p.strata = computeProvinceStrata(p, owner, effectiveYear);
    p.pops = {
      rural: p.strata.poor.farmers + p.strata.poor.miners + p.strata.poor.serfs_slaves,
      workers: p.strata.poor.laborers,
      artisans: p.strata.middle.artisans + p.strata.middle.clerks,
      bureaucrats: p.strata.middle.clergy + p.strata.middle.intellectuals + p.strata.rich.bureaucrats,
      soldiers: p.strata.poor.soldiers,
      elites: p.strata.rich.aristocrats + p.strata.rich.capitalists
    };
  }

  let validPlayerId = playerCountryId;
  if (!countries[validPlayerId] || countries[validPlayerId].provinceCount === 0) {
    if (countries[campaign.defaultCountry]?.provinceCount > 0) {
      validPlayerId = campaign.defaultCountry;
    } else {
      const firstActive = Object.values(countries).find((c) => c.provinceCount > 0);
      validPlayerId = firstActive ? firstActive.id : 'UK';
    }
  }

  const market = {};
  for (const r of RESOURCES) {
    const mult = getEraDemandMult(r, effectiveYear);
    const price = Number((r.basePrice * (0.85 + mult * 0.2)).toFixed(2));
    market[r.id] = {
      id: r.id,
      price,
      supply: 100,
      demand: 100,
      trend: 0,
      history: [price, price, price, price, price, price]
    };
  }

  const diplomacy = {};
  const seedRel = (a, b, relation, pact = 'none', trade = false, war = false) => {
    if (!COUNTRY_MAP[a] || !COUNTRY_MAP[b]) return;
    const pairKey = makePairKey(a, b);
    diplomacy[pairKey] = {
      pairKey,
      a: a < b ? a : b,
      b: a < b ? b : a,
      relation,
      pact,
      trade,
      war,
      embargo: false,
      warScore: 0
    };
  };

  if (startYear < 1919) {
    seedRel('UK', 'FR', 110, 'alliance', true);
    seedRel('FR', 'RU', 120, 'alliance', true);
    seedRel('DE', 'AH', 145, 'alliance', true);
    seedRel('DE', 'TR', 85, 'defensive', true);
    seedRel('DE', 'FR', -120, 'none', false);
    seedRel('RU', 'AH', -110, 'none', false);
    seedRel('BR', 'AR', 35, 'none', true);
    seedRel('BR', 'US', 95, 'defensive', true);
  } else if (startYear < 1946) {
    seedRel('UK', 'FR', 135, 'alliance', true);
    seedRel('US', 'UK', 125, 'defensive', true);
    seedRel('DE', 'IT', 90, 'defensive', true);
    seedRel('DE', 'RU', -130, 'none', false);
    seedRel('JP', 'CN', -145, 'none', false);
    seedRel('BR', 'US', 110, 'alliance', true);
  } else if (startYear < 1991) {
    seedRel('US', 'UK', 165, 'alliance', true);
    seedRel('US', 'FR', 135, 'alliance', true);
    seedRel('US', 'DE', 140, 'alliance', true);
    seedRel('US', 'JP', 130, 'alliance', true);
    seedRel('US', 'RU', -155, 'none', false);
    seedRel('RU', 'CN', 90, 'defensive', true);
    seedRel('BR', 'AR', 55, 'non_aggression', true);
  } else {
    seedRel('US', 'UK', 150, 'alliance', true);
    seedRel('FR', 'DE', 160, 'alliance', true);
    seedRel('BR', 'AR', 120, 'alliance', true);
    seedRel('CN', 'RU', 115, 'defensive', true);
    seedRel('US', 'CN', -55, 'none', true);
    seedRel('US', 'RU', -125, 'none', false);
  }

  const continents = CONTINENTS.map((c) => {
    const cProvs = provinces.filter((p) => p.continentId === c.id);
    return {
      ...c,
      totalPop: cProvs.reduce((s, p) => s + p.population, 0),
      provinceCount: cProvs.length
    };
  });

  const chronicle = [
    {
      year: effectiveYear,
      month: 1,
      day: 1,
      type: 'era',
      title: `${campaign.title} (${effectiveYear})`,
      detail: `${countries[validPlayerId].name} assume o comando com ${countries[validPlayerId].provinceCount} províncias no cenário ${campaign.scopeLabel}.`
    }
  ];

  const activeProvincesForUnits = campaign.scope === 'theater' ? provinces.filter((p) => p.inTheater) : provinces;
  const units = seedInitialUnits(activeProvincesForUnits, countries, effectiveYear);
  for (const u of units) {
    const up = provinces[u.provIdx];
    if (!up) continue;
    if (u.domain === 'naval') up.portLevel = Math.max(up.portLevel || 0, 1);
    else up.barracksLevel = Math.max(up.barracksLevel || 0, 1);
  }

  const worldState = {
    year: effectiveYear,
    month: 1,
    day: 1,
    eraStart: effectiveYear,
    endYear: campaign.endYear || 2026,
    campaign: getCampaignSnapshot(campaign),
    playerCountryId: validPlayerId,
    continents,
    countries,
    provinces,
    units,
    recruitmentQueue: [],
    constructionQueue: [],
    battles: [],
    wars: [],
    warHistory: [],
    canonicalChains: {},
    diplomacy,
    market,
    chronicle,
    pendingDiploActions: [],
    pendingEvents: [],
    firedEvents: [],
    activeCoalitions: []
  };

  applyHistoricalOrderToState(worldState, { isMigration: false });
  seedCanonicalWarsForState(worldState);

  // Calibra estoques iniciais e mercado com a mesma engine diária (zero saltos abruptos no Dia 1)
  const probe = runDailyEconomicsStep(worldState, { dryRun: true });
  const monthlyFactor = 1 / Math.max(0.02, probe.dayScale);
  for (const [cid, country] of Object.entries(worldState.countries)) {
    const acc = probe.countryAcc[cid];
    if (!acc || acc.provCount === 0) continue;
    for (const r of RESOURCES) {
      const demMonthlyEq = (acc.demanded[r.id] || 0) * monthlyFactor;
      const prodMonthly = (acc.produced[r.id] || 0) * monthlyFactor;
      country.stockpile[r.id] = Number(Math.max(16, demMonthlyEq * 1.18 + prodMonthly * 0.45).toFixed(1));
    }
  }
  settleMacroEconomyStep(worldState, {
    isInitialSeed: true,
    hooks: {
      getMarketPrestigePrivileges,
      applySubjectTributesDaily,
      recomputeGlobalRankingOnState
    }
  });
  for (const c of Object.values(worldState.countries)) {
    if ((c.provinceCount || 0) === 0) continue;
    const rawTreasury = Math.round((c.monthlyExpense || 140) * 1.35 + (c.totalPop || 0) * 0.015 + 320);
    const baseTreasury = Math.max(450, Math.min(18000, rawTreasury));
    c.treasury = baseTreasury;
    c.treasuryExact = baseTreasury;
  }
  return worldState;
}

function buildCanonicalCountryOOB(country, owned, year, hasHomeland) {
  const land = [];
  const naval = [];
  const air = [];
  const cid = country.id;
  const pop = country.totalPop || 0;

  const pushSpec = (arr, typeId, count, batches) => {
    if (!isUnitUnlocked(typeId, year)) return;
    for (let i = 0; i < count; i++) {
      arr.push({ typeId, batches });
    }
  };

  // Força expedicionária reduzida se um império só aparecer com colônias num teatro regional
  if (!hasHomeland) {
    const infCount = owned.length >= 12 ? 3 : owned.length >= 4 ? 2 : 1;
    pushSpec(land, 'infantry', infCount, owned.length >= 10 ? 3 : 2);
    if (owned.length >= 4) pushSpec(land, 'artillery', 1, 1);
    pushSpec(naval, 'cruiser', owned.length >= 6 ? 2 : 1, 1);
    if (owned.length >= 6) pushSpec(naval, 'battleship', 1, 1);
    pushSpec(air, 'fighter', 1, 6);
    return { land, naval, air };
  }

  // Perfis históricos por potência e época (1900, 1914, 1919/1936, 1950+, 1991/2026)
  if (cid === 'UK') {
    if (year < 1919) {
      pushSpec(land, 'infantry', 3, 3);
      pushSpec(land, 'cavalry_armor', 1, 1);
      pushSpec(land, 'artillery', 1, 2);
      pushSpec(naval, 'battleship', 3, 1);
      pushSpec(naval, 'cruiser', 4, 1);
      pushSpec(naval, 'submarine', 2, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 1, 4);
    } else if (year < 1948) {
      pushSpec(land, 'infantry', 3, 3);
      pushSpec(land, 'tank', 2, 2);
      pushSpec(land, 'cavalry_armor', 1, 1);
      pushSpec(land, 'artillery', 1, 2);
      pushSpec(naval, 'battleship', 3, 1);
      pushSpec(naval, 'cruiser', 3, 1);
      pushSpec(naval, 'submarine', 2, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 2, 4);
    } else {
      pushSpec(land, 'infantry', 2, 3);
      pushSpec(land, 'tank', 1, 2);
      pushSpec(land, 'artillery', 1, 2);
      pushSpec(naval, 'battleship', 2, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 2, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 1, 4);
    }
    return { land, naval, air };
  }

  if (cid === 'DE') {
    if (year < 1919) {
      pushSpec(land, 'infantry', 5, 4);
      pushSpec(land, 'cavalry_armor', 2, 1);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'battleship', 2, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 2, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 2, 4);
    } else if (year < 1946) {
      pushSpec(land, 'infantry', 4, 4);
      pushSpec(land, 'tank', 3, 2);
      pushSpec(land, 'cavalry_armor', 1, 2);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'battleship', 1, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 2, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 2, 4);
    } else {
      pushSpec(land, 'infantry', 3, 3);
      pushSpec(land, 'tank', 2, 2);
      pushSpec(land, 'artillery', 1, 2);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 1, 1);
      pushSpec(air, 'fighter', 2, 6);
    }
    return { land, naval, air };
  }

  if (cid === 'FR') {
    if (year < 1919) {
      pushSpec(land, 'infantry', 4, 4);
      pushSpec(land, 'cavalry_armor', 2, 1);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'battleship', 2, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 1, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 1, 4);
    } else if (year < 1946) {
      pushSpec(land, 'infantry', 4, 4);
      pushSpec(land, 'tank', 2, 2);
      pushSpec(land, 'cavalry_armor', 1, 1);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'battleship', 2, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 1, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 1, 4);
    } else {
      pushSpec(land, 'infantry', 3, 3);
      pushSpec(land, 'tank', 1, 2);
      pushSpec(land, 'artillery', 1, 2);
      pushSpec(naval, 'battleship', 1, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 1, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 1, 4);
    }
    return { land, naval, air };
  }

  if (cid === 'RU') {
    if (year < 1922) {
      pushSpec(land, 'infantry', 6, 4);
      pushSpec(land, 'cavalry_armor', 3, 2);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'battleship', 1, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 1, 1);
      pushSpec(air, 'fighter', 1, 6);
      pushSpec(air, 'bomber', 1, 4);
    } else if (year < 1991) {
      pushSpec(land, 'infantry', 5, 4);
      pushSpec(land, 'tank', 3, 2);
      pushSpec(land, 'cavalry_armor', 2, 1);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'battleship', 1, 1);
      pushSpec(naval, 'cruiser', 3, 1);
      pushSpec(naval, 'submarine', 3, 1);
      pushSpec(air, 'fighter', 3, 6);
      pushSpec(air, 'bomber', 2, 4);
    } else {
      pushSpec(land, 'infantry', 5, 4);
      pushSpec(land, 'tank', 3, 2);
      pushSpec(land, 'cavalry_armor', 1, 2);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'battleship', 1, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 2, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 2, 4);
    }
    return { land, naval, air };
  }

  if (cid === 'US') {
    if (year < 1918) {
      pushSpec(land, 'infantry', 2, 3);
      pushSpec(land, 'cavalry_armor', 1, 2);
      pushSpec(land, 'artillery', 1, 2);
      pushSpec(naval, 'battleship', 2, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 1, 1);
      pushSpec(air, 'fighter', 1, 6);
    } else if (year < 1946) {
      pushSpec(land, 'infantry', 3, 3);
      pushSpec(land, 'tank', 1, 2);
      pushSpec(land, 'artillery', 1, 2);
      pushSpec(naval, 'battleship', 3, 1);
      pushSpec(naval, 'cruiser', 3, 1);
      pushSpec(naval, 'submarine', 2, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 2, 4);
    } else {
      pushSpec(land, 'infantry', 4, 3);
      pushSpec(land, 'tank', 3, 2);
      pushSpec(land, 'cavalry_armor', 2, 1);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'battleship', 3, 1);
      pushSpec(naval, 'cruiser', 3, 1);
      pushSpec(naval, 'submarine', 3, 1);
      pushSpec(air, 'fighter', 3, 6);
      pushSpec(air, 'bomber', 2, 4);
    }
    return { land, naval, air };
  }

  if (cid === 'JP') {
    if (year < 1919) {
      pushSpec(land, 'infantry', 3, 3);
      pushSpec(land, 'cavalry_armor', 1, 1);
      pushSpec(land, 'artillery', 1, 2);
      pushSpec(naval, 'battleship', 2, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 1, 1);
      pushSpec(air, 'fighter', 1, 6);
    } else if (year < 1946) {
      pushSpec(land, 'infantry', 4, 4);
      pushSpec(land, 'tank', 2, 2);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'battleship', 3, 1);
      pushSpec(naval, 'cruiser', 3, 1);
      pushSpec(naval, 'submarine', 2, 1);
      pushSpec(air, 'fighter', 3, 6);
      pushSpec(air, 'bomber', 2, 4);
    } else {
      pushSpec(land, 'infantry', 2, 3);
      pushSpec(land, 'tank', 1, 2);
      pushSpec(land, 'artillery', 1, 1);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 1, 1);
      pushSpec(air, 'fighter', 2, 6);
    }
    return { land, naval, air };
  }

  if (cid === 'CN') {
    if (year < 1949) {
      pushSpec(land, 'infantry', 5, 4);
      pushSpec(land, 'cavalry_armor', 2, 1);
      pushSpec(land, 'artillery', 1, 2);
      pushSpec(naval, 'cruiser', 1, 1);
      pushSpec(air, 'fighter', 1, 6);
    } else if (year < 1991) {
      pushSpec(land, 'infantry', 5, 4);
      pushSpec(land, 'tank', 2, 2);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'cruiser', 2, 1);
      pushSpec(naval, 'submarine', 2, 1);
      pushSpec(air, 'fighter', 2, 6);
      pushSpec(air, 'bomber', 1, 4);
    } else {
      pushSpec(land, 'infantry', 5, 4);
      pushSpec(land, 'tank', 3, 2);
      pushSpec(land, 'cavalry_armor', 1, 2);
      pushSpec(land, 'artillery', 2, 2);
      pushSpec(naval, 'battleship', 1, 1);
      pushSpec(naval, 'cruiser', 3, 1);
      pushSpec(naval, 'submarine', 2, 1);
      pushSpec(air, 'fighter', 3, 6);
      pushSpec(air, 'bomber', 2, 4);
    }
    return { land, naval, air };
  }

  if (cid === 'AH') {
    pushSpec(land, 'infantry', 4, 3);
    pushSpec(land, 'cavalry_armor', 2, 1);
    pushSpec(land, 'artillery', 2, 2);
    pushSpec(naval, 'battleship', 1, 1);
    pushSpec(naval, 'cruiser', 1, 1);
    pushSpec(air, 'fighter', 1, 6);
    pushSpec(air, 'bomber', 1, 4);
    return { land, naval, air };
  }

  if (cid === 'IT' || cid === 'TR') {
    pushSpec(land, 'infantry', 3, 3);
    pushSpec(land, 'cavalry_armor', 1, 1);
    pushSpec(land, 'artillery', 1, 2);
    if (year >= 1935) pushSpec(land, 'tank', 1, 2);
    pushSpec(naval, 'battleship', 1, 1);
    pushSpec(naval, 'cruiser', 2, 1);
    pushSpec(naval, 'submarine', 1, 1);
    pushSpec(air, 'fighter', 1, 6);
    if (year >= 1936) pushSpec(air, 'bomber', 1, 4);
    return { land, naval, air };
  }

  if (cid === 'UA' || cid === 'PL' || cid === 'IN' || cid === 'KR') {
    const infN = cid === 'IN' ? 4 : 3;
    pushSpec(land, 'infantry', infN, 3);
    pushSpec(land, 'cavalry_armor', 1, 2);
    pushSpec(land, 'artillery', 2, 2);
    pushSpec(land, 'tank', year >= 1950 ? 2 : 1, 2);
    pushSpec(naval, 'cruiser', cid === 'IN' || cid === 'KR' ? 2 : 1, 1);
    pushSpec(naval, 'submarine', 1, 1);
    pushSpec(air, 'fighter', 2, 6);
    return { land, naval, air };
  }

  if (cid === 'BR' || cid === 'AR' || cid === 'ES' || cid === 'CA' || cid === 'AU' || cid === 'SE') {
    pushSpec(land, 'infantry', 2, 3);
    pushSpec(land, 'cavalry_armor', 1, 1);
    pushSpec(land, 'artillery', 1, 1);
    if (year >= 1940) pushSpec(land, 'tank', 1, 1);
    pushSpec(naval, 'cruiser', year < 1920 && (cid === 'BR' || cid === 'AR' || cid === 'ES') ? 2 : 1, 1);
    if (year < 1920 && (cid === 'BR' || cid === 'AR')) pushSpec(naval, 'battleship', 1, 1);
    if (year >= 1950) pushSpec(naval, 'submarine', 1, 1);
    pushSpec(air, 'fighter', 1, 6);
    return { land, naval, air };
  }

  // Fallback coerente para médias e pequenas nações conforme população/extensão
  const isMajor = pop > 18000 || owned.length >= 10;
  const isMid = pop > 6000 || owned.length >= 4;
  pushSpec(land, 'infantry', isMajor ? 3 : isMid ? 2 : 1, isMajor ? 3 : isMid ? 2 : 1);
  if (isMid) {
    pushSpec(land, 'cavalry_armor', 1, 1);
    pushSpec(land, 'artillery', 1, 1);
  }
  if (isMajor) pushSpec(land, 'tank', 1, 2);
  if (isMid || pop > 1800 || ISLAND_NATION_IDS.has(cid)) {
    pushSpec(naval, 'cruiser', isMajor ? 2 : 1, 1);
    if (isMajor) pushSpec(naval, 'battleship', 1, 1);
  }
  if (isMid) pushSpec(air, 'fighter', 1, 6);
  if (isMajor) pushSpec(air, 'bomber', 1, 4);
  return { land, naval, air };
}

export function seedInitialUnits(provinces, countries, year = 1900) {
  const units = [];
  let seq = 1;
  const usedByProv = new Map();
  const topo = getRoutingTopology();

  const makeUnit = (ownerId, typeId, prov, strength) => {
    const def = UNIT_TYPE_MAP[typeId];
    if (!def || !prov || !isUnitUnlocked(typeId, year) || strength <= 0) return null;
    const isNaval = def.domain === 'naval';
    const anchor = isNaval ? getPortAnchorForProvince(prov.idx) : getLandAnchorForProvince(prov.idx);
    const batch = def.batchSize || (def.domain === 'land' ? def.manpowerK || 3 : def.domain === 'naval' ? 1 : 6);
    const batches = Math.max(1, Math.round(strength / batch));
    const maxHp = Math.max(10, Math.round((def.hpPerBatch || 100) * (strength / batch)));
    const reserveCost = def.domain === 'land' ? strength : strength * (def.reservePerUnit || 0.2);
    usedByProv.set(prov.idx, (usedByProv.get(prov.idx) || 0) + reserveCost);

    return {
      id: `u_${ownerId}_${seq++}`,
      name: `${getUnitDisplayName(typeId, year)} ${seq - 1}`,
      ownerId,
      type: typeId,
      domain: def.domain,
      provIdx: prov.idx,
      originProvIdx: prov.idx,
      returnProvIdx: prov.idx,
      lon: anchor[0],
      lat: anchor[1],
      strength: def.domain === 'land' ? Number(strength.toFixed(2)) : strength,
      strengthExact: strength,
      maxStrength: strength,
      composition: { [typeId]: strength },
      hp: maxHp,
      maxHp,
      batches,
      morale: 100,
      maxMorale: 100,
      battleId: null,
      retreating: false,
      retreatGraceDays: 0,
      lastBattleId: null,
      resumeOrder: null,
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
  };

  const getProvAvailK = (prov) => {
    const cap = Math.max(0, Number(prov?.strata?.poor?.soldiers ?? prov?.troops ?? 3));
    return Math.max(0, cap - (usedByProv.get(prov.idx) || 0));
  };

  const pickLandStrength = (prov, typeId, desiredBatches, minBatches = 1) => {
    const def = UNIT_TYPE_MAP[typeId];
    const batch = def?.batchSize || 3;
    const avail = getProvAvailK(prov);
    const maxByReserve = Math.floor(avail / batch);
    if (maxByReserve >= minBatches) {
      return Math.min(desiredBatches, maxByReserve) * batch;
    }
    return minBatches * batch;
  };

  for (const country of Object.values(countries)) {
    const owned = provinces.filter((p) => p.ownerId === country.id);
    if (owned.length === 0) continue;

    const capital = owned.find((p) => p.isCapital) || owned[0];
    const ownedSet = new Set(owned.map((p) => p.idx));
    const isIslandCountry = ISLAND_NATION_IDS.has(country.id);
    const hasHomeland = owned.some((p) => p.modernCountryId === country.id);

    // BFS terrestre a partir da capital para garantir que países continentais só recebam forças no continente/metrópole
    const capitalComp = new Set([capital.idx]);
    const bfsQ = [capital.idx];
    for (let qi = 0; qi < bfsQ.length; qi++) {
      const cur = bfsQ[qi];
      const adj = topo.landAdj?.[cur];
      if (!adj) continue;
      for (const nb of adj) {
        if (ownedSet.has(nb) && !capitalComp.has(nb)) {
          capitalComp.add(nb);
          bfsQ.push(nb);
        }
      }
    }

    const baseHome = hasHomeland ? owned.filter((p) => p.modernCountryId === country.id) : owned;
    let spawnProvs = [];
    if (!isIslandCountry) {
      spawnProvs = baseHome.filter((p) => capitalComp.has(p.idx) && !ISOLATED_ISLAND_PROVINCE_IDS.has(p.id));
      if (spawnProvs.length === 0) {
        spawnProvs = owned.filter((p) => capitalComp.has(p.idx) && !ISOLATED_ISLAND_PROVINCE_IDS.has(p.id));
      }
      if (spawnProvs.length === 0) {
        spawnProvs = owned.filter((p) => capitalComp.has(p.idx));
      }
    } else {
      spawnProvs = baseHome.filter((p) => !(ISOLATED_ISLAND_PROVINCE_IDS.has(p.id) && p.modernCountryId !== country.id && p.id !== 'TW_main') || p.id === 'TW_main');
      if (country.id === 'UK') spawnProvs = spawnProvs.filter((p) => p.id !== 'UK_FK');
      if (country.id === 'JP') spawnProvs = spawnProvs.filter((p) => p.id !== 'JP_Okinawa');
      if (spawnProvs.length === 0) spawnProvs = baseHome;
    }
    if (spawnProvs.length === 0) spawnProvs = [capital];

    const impOrder = getImportantProvinceOrder(country.id, year);
    const impRank = new Map(impOrder.map((id, i) => [id, i]));
    spawnProvs.sort((a, b) => {
      if (a.idx === capital.idx) return -1;
      if (b.idx === capital.idx) return 1;
      const ra = impRank.has(a.id) ? impRank.get(a.id) : 999;
      const rb = impRank.has(b.id) ? impRank.get(b.id) : 999;
      if (ra !== rb) return ra - rb;
      const sa = (a.terrain === 'urban' ? 400000 : 0) + (a.industrialIndex || 0) * 1500 + (a.population || 0);
      const sb = (b.terrain === 'urban' ? 400000 : 0) + (b.industrialIndex || 0) * 1500 + (b.population || 0);
      return sb - sa;
    });

    let coastalProvs = spawnProvs.filter((p) => isProvinceNavigableCoastal(p.idx));
    if (coastalProvs.length === 0) {
      coastalProvs = baseHome.filter(
        (p) => isProvinceNavigableCoastal(p.idx) && (isIslandCountry || !ISOLATED_ISLAND_PROVINCE_IDS.has(p.id))
      );
    }

    const oob = buildCanonicalCountryOOB(country, owned, year, hasHomeland);

    // 1. Forças Terrestres distribuídas pela capital e principais províncias metropolitanas
    oob.land.forEach((spec, idx) => {
      const targetProv = spawnProvs[idx % spawnProvs.length];
      units.push(makeUnit(country.id, spec.typeId, targetProv, pickLandStrength(targetProv, spec.typeId, spec.batches, 1)));
    });

    // 2. Forças Navais estritamente em portos metropolitanos/continentais navegáveis
    if (coastalProvs.length > 0) {
      oob.naval.forEach((spec, idx) => {
        const portProv = coastalProvs[idx % coastalProvs.length];
        units.push(makeUnit(country.id, spec.typeId, portProv, spec.batches));
      });
    }

    // 3. Forças Aéreas estacionadas na capital e centros importantes
    oob.air.forEach((spec, idx) => {
      const airProv = spawnProvs[idx % spawnProvs.length];
      units.push(makeUnit(country.id, spec.typeId, airProv, spec.batches));
    });
  }

  return units.filter(Boolean);
}
