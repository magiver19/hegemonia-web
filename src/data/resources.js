export const RESOURCES = [
  {
    id: 'grain',
    name: 'Grãos e Alimentos',
    short: 'Grãos',
    kind: 'raw',
    basePrice: 2.2,
    color: '#B8A44C',
    eraDemand: { 1900: 1.0, 1950: 1.35, 2000: 1.75, 2026: 1.95 }
  },
  {
    id: 'coal',
    name: 'Carvão Mineral',
    short: 'Carvão',
    kind: 'raw',
    basePrice: 3.1,
    color: '#4B5563',
    eraDemand: { 1900: 1.4, 1950: 1.5, 2000: 1.15, 2026: 0.85 }
  },
  {
    id: 'iron',
    name: 'Minério de Ferro',
    short: 'Ferro',
    kind: 'raw',
    basePrice: 3.6,
    color: '#7C6F64',
    eraDemand: { 1900: 1.1, 1950: 1.6, 2000: 1.8, 2026: 1.9 }
  },
  {
    id: 'oil',
    name: 'Petróleo Bruto',
    short: 'Petróleo',
    kind: 'raw',
    basePrice: 5.4,
    color: '#1F2937',
    eraDemand: { 1900: 0.35, 1950: 1.5, 2000: 2.6, 2026: 2.35 }
  },
  {
    id: 'rubber',
    name: 'Borracha Natural',
    short: 'Borracha',
    kind: 'raw',
    basePrice: 4.5,
    color: '#5C7A52',
    eraDemand: { 1900: 0.7, 1950: 1.55, 2000: 1.65, 2026: 1.6 }
  },
  {
    id: 'timber',
    name: 'Madeira e Celulose',
    short: 'Madeira',
    kind: 'raw',
    basePrice: 2.0,
    color: '#785A3C',
    eraDemand: { 1900: 1.0, 1950: 1.25, 2000: 1.4, 2026: 1.45 }
  },
  {
    id: 'cotton',
    name: 'Algodão e Fibras',
    short: 'Algodão',
    kind: 'raw',
    basePrice: 2.5,
    color: '#D1D5DB',
    eraDemand: { 1900: 1.15, 1950: 1.35, 2000: 1.5, 2026: 1.55 }
  },
  {
    id: 'rare_minerals',
    name: 'Terras Raras e Lítio',
    short: 'Raros',
    kind: 'raw',
    basePrice: 8.2,
    color: '#5B8FB9',
    eraDemand: { 1900: 0.25, 1950: 0.75, 2000: 2.1, 2026: 3.1 }
  },
  {
    id: 'steel',
    name: 'Aço Industrial',
    short: 'Aço',
    kind: 'manufactured',
    basePrice: 6.4,
    color: '#64748B',
    inputs: { iron: 0.95, coal: 0.55 },
    eraDemand: { 1900: 1.0, 1950: 1.7, 2000: 2.0, 2026: 2.1 }
  },
  {
    id: 'consumer_goods',
    name: 'Bens de Consumo',
    short: 'Consumo',
    kind: 'manufactured',
    basePrice: 5.2,
    color: '#C28B4E',
    inputs: { cotton: 0.65, timber: 0.45, grain: 0.2, rubber: 0.15 },
    eraDemand: { 1900: 0.9, 1950: 1.45, 2000: 2.2, 2026: 2.5 }
  },
  {
    id: 'machinery',
    name: 'Maquinário e Semicondutores',
    short: 'Máquinas',
    kind: 'manufactured',
    basePrice: 10.5,
    color: '#3B82A6',
    inputs: { steel: 0.55, rare_minerals: 0.3, rubber: 0.25, coal: 0.2 },
    eraDemand: { 1900: 0.5, 1950: 1.3, 2000: 2.4, 2026: 3.2 }
  },
  {
    id: 'armaments',
    name: 'Armamentos e Defesa',
    short: 'Armas',
    kind: 'manufactured',
    basePrice: 9.8,
    color: '#9B4444',
    inputs: { steel: 0.6, oil: 0.35, coal: 0.2, rubber: 0.15 },
    eraDemand: { 1900: 0.85, 1950: 1.65, 2000: 1.5, 2026: 1.85 }
  }
];

export const RESOURCE_MAP = Object.fromEntries(RESOURCES.map((r) => [r.id, r]));
export const RAW_RESOURCES = RESOURCES.filter((r) => r.kind === 'raw');
export const MANUFACTURED_RESOURCES = RESOURCES.filter((r) => r.kind === 'manufactured');

// Alinhamento rigoroso de fábricas, infraestrutura e fortificações por época histórica
export function getIndustrialEraId(year = 1900) {
  if (year < 1914) return 'belle_epoque';
  if (year < 1930) return 'great_war';
  if (year < 1950) return 'ww2';
  if (year < 1990) return 'cold_war';
  return 'modern';
}

const FACTORY_ERA_NAMES = {
  steel: {
    belle_epoque: 'Siderurgia a Carvão',
    great_war: 'Alto-Forno Industrial',
    ww2: 'Complexo Siderúrgico',
    cold_war: 'Metalurgia Pesada',
    modern: 'Metalurgia Avançada'
  },
  consumer_goods: {
    belle_epoque: 'Têxteis e Manufatura',
    great_war: 'Fábricas de Bens Básicos',
    ww2: 'Indústria em Massa',
    cold_war: 'Bens de Consumo e Química',
    modern: 'Bens Globais e Cadeia de Valor'
  },
  machinery: {
    belle_epoque: 'Oficinas a Vapor e Máquinas',
    great_war: 'Indústria Mecânica e Elétrica',
    ww2: 'Automotiva e Máquinas Pesadas',
    cold_war: 'Eletrônica e Automação',
    modern: 'Semicondutores e Robótica'
  },
  armaments: {
    belle_epoque: 'Arsenal de Fuzis e Canhões',
    great_war: 'Fábrica de Munição e Blindados',
    ww2: 'Arsenal Aéreo e Blindados',
    cold_war: 'Complexo Militar e Mísseis',
    modern: 'Defesa de Precisão e Drones'
  }
};

const FACTORY_ERA_MAX_LVL = {
  belle_epoque: { steel: 3, consumer_goods: 3, machinery: 2, armaments: 2 },
  great_war: { steel: 4, consumer_goods: 4, machinery: 3, armaments: 3 },
  ww2: { steel: 5, consumer_goods: 5, machinery: 4, armaments: 4 },
  cold_war: { steel: 6, consumer_goods: 6, machinery: 5, armaments: 5 },
  modern: { steel: 6, consumer_goods: 6, machinery: 6, armaments: 6 }
};

export function getFactoryEraName(kind, year = 1900) {
  const era = getIndustrialEraId(year);
  return FACTORY_ERA_NAMES[kind]?.[era] || RESOURCE_MAP[kind]?.name || kind;
}

export function getMaxFactoryLevelForYear(kind, year = 1900, isUnciv = false) {
  if (isUnciv) return kind === 'machinery' || kind === 'armaments' ? 0 : 1;
  const era = getIndustrialEraId(year);
  return FACTORY_ERA_MAX_LVL[era]?.[kind] ?? 6;
}

export function getMaxInfraForYear(year = 1900, isUnciv = false) {
  if (isUnciv) return 2;
  const era = getIndustrialEraId(year);
  if (era === 'belle_epoque') return 2;
  if (era === 'great_war') return 3;
  if (era === 'ww2') return 4;
  return 5;
}

export function getInfraEraLabel(year = 1900) {
  const era = getIndustrialEraId(year);
  if (era === 'belle_epoque') return 'Trilhos e Estradas';
  if (era === 'great_war') return 'Ferrovias Estratégicas';
  if (era === 'ww2') return 'Rodovias e Ferrovias Pesadas';
  if (era === 'cold_war') return 'Autoestradas e Logística Aérea';
  return 'Logística Digital e Alta Velocidade';
}

export function getMaxFortLevelForYear(year = 1900) {
  const era = getIndustrialEraId(year);
  if (era === 'belle_epoque') return 2;
  if (era === 'great_war') return 4;
  return 5;
}

export function getNextEraUnlockHint(kind, year = 1900) {
  const era = getIndustrialEraId(year);
  if (era === 'belle_epoque') return 'Expande em 1914';
  if (era === 'great_war') return 'Expande em 1930';
  if (era === 'ww2') return 'Expande em 1950';
  if (era === 'cold_war') return 'Expande em 1990';
  return 'Limite máximo';
}

// === INFRAESTRUTURA, QUARTÉIS, PORTOS E FILA DE CONSTRUÇÃO ===
export const MAX_BARRACKS_LEVEL = 3;
export const MAX_PORT_LEVEL = 3;

export function getMaxBarracksForYear(year = 1900, isUnciv = false) {
  if (isUnciv) return 1;
  const era = getIndustrialEraId(year);
  if (era === 'belle_epoque') return 2;
  return MAX_BARRACKS_LEVEL;
}

export function getMaxPortForYear(year = 1900, isUnciv = false) {
  if (isUnciv) return 1;
  const era = getIndustrialEraId(year);
  if (era === 'belle_epoque') return 2;
  return MAX_PORT_LEVEL;
}

export function getFactoryBuildCost(curLvl = 0, isUnciv = false) {
  return Math.round((450 + Math.max(0, curLvl) * 300) * (isUnciv ? 1.25 : 1.0));
}

export function getInfraBuildCost(curLvl = 1) {
  return 350 + Math.max(0, curLvl) * 250;
}

export function getBarracksBuildCost(curLvl = 0) {
  return 320 + Math.max(0, curLvl) * 260;
}

export function getPortBuildCost(curLvl = 0) {
  return 380 + Math.max(0, curLvl) * 300;
}

export function getBuildingDurationDays(kind, targetLevel = 1, infraLevel = 2) {
  const lvl = Math.max(1, Number(targetLevel) || 1);
  let base;
  if (kind === 'barracks') base = 10 + lvl * 5;
  else if (kind === 'fort') base = 14 + lvl * 8;
  else if (kind === 'infra') base = 15 + lvl * 7;
  else if (kind === 'port') base = 16 + lvl * 7;
  else if (kind === 'factory') base = 18 + lvl * 8;
  else base = 14 + lvl * 6;
  const infraFactor = Math.max(0.7, 1 - Math.max(0, (Number(infraLevel) || 2) - 2) * 0.06);
  return Math.max(6, Math.round(base * infraFactor));
}

export function getBuildingLabel(kind, subKind = null, year = 1900) {
  if (kind === 'factory') return getFactoryEraName(subKind, year);
  if (kind === 'infra') return `Ferrovias / ${getInfraEraLabel(year)}`;
  if (kind === 'fort') return 'Fortificação';
  if (kind === 'barracks') return 'Quartel';
  if (kind === 'port') return 'Porto e Estaleiro';
  return 'Obra';
}

export function getBuildingShortKind(kind) {
  if (kind === 'factory') return 'Fábrica';
  if (kind === 'infra') return 'Ferrovia';
  if (kind === 'fort') return 'Forte';
  if (kind === 'barracks') return 'Quartel';
  if (kind === 'port') return 'Porto';
  return 'Obra';
}

export function ensureProvinceBuildings(prov) {
  if (!prov) return prov;
  if (prov.barracksLevel === undefined || prov.barracksLevel === null || !Number.isFinite(Number(prov.barracksLevel))) {
    prov.barracksLevel = 0;
  }
  if (prov.portLevel === undefined || prov.portLevel === null || !Number.isFinite(Number(prov.portLevel))) {
    prov.portLevel = 0;
  }
  return prov;
}
