export const GOVERNMENTS = {
  absolute_monarchy: {
    id: 'absolute_monarchy',
    name: 'Monarquia Absoluta',
    short: 'Monarquia Abs.',
    taxFloor: 0.15,
    taxCeil: 0.85,
    reformResistance: 0.85,
    militaryBonus: 0.15,
    industryMod: 0.9
  },
  constitutional_monarchy: {
    id: 'constitutional_monarchy',
    name: 'Monarquia Constitucional',
    short: 'Monarquia Const.',
    taxFloor: 0.1,
    taxCeil: 0.7,
    reformResistance: 0.35,
    militaryBonus: 0.08,
    industryMod: 1.12
  },
  presidential_republic: {
    id: 'presidential_republic',
    name: 'República Presidencialista',
    short: 'Rep. Presidencial',
    taxFloor: 0.1,
    taxCeil: 0.68,
    reformResistance: 0.3,
    militaryBonus: 0.05,
    industryMod: 1.15
  },
  parliamentary_democracy: {
    id: 'parliamentary_democracy',
    name: 'Democracia Parlamentar',
    short: 'Dem. Parlamentar',
    taxFloor: 0.12,
    taxCeil: 0.75,
    reformResistance: 0.2,
    militaryBonus: 0.04,
    industryMod: 1.2
  },
  socialist_state: {
    id: 'socialist_state',
    name: 'Estado Socialista',
    short: 'Estado Socialista',
    taxFloor: 0.25,
    taxCeil: 0.9,
    reformResistance: 0.6,
    militaryBonus: 0.12,
    industryMod: 1.05
  },
  authoritarian_regime: {
    id: 'authoritarian_regime',
    name: 'Regime Autoritário',
    short: 'Autoritário',
    taxFloor: 0.15,
    taxCeil: 0.85,
    reformResistance: 0.75,
    militaryBonus: 0.18,
    industryMod: 0.96
  },
  colonial_administration: {
    id: 'colonial_administration',
    name: 'Administração Colonial',
    short: 'Colônia',
    taxFloor: 0.2,
    taxCeil: 0.8,
    reformResistance: 0.9,
    militaryBonus: 0.05,
    industryMod: 0.78
  }
};

export const IDEOLOGIES = [
  { id: 'conservative', name: 'Conservador', color: '#3B6EA5' },
  { id: 'liberal', name: 'Liberal', color: '#D4A44A' },
  { id: 'socialist', name: 'Socialista', color: '#C94A4A' },
  { id: 'nationalist', name: 'Nacionalista', color: '#6E5A4F' },
  { id: 'technocrat', name: 'Tecnocrata / Verde', color: '#2E9E6B' }
];

export const REFORMS = [
  {
    id: 'suffrage',
    category: 'Política',
    name: 'Sufrágio Eleitoral',
    levels: ['Nenhum', 'Censitário', 'Masculino Universal', 'Sufrágio Universal'],
    militancyRelief: 1.4,
    literacyBoost: 0.02,
    costPerPop: 0.05
  },
  {
    id: 'press',
    category: 'Política',
    name: 'Liberdade de Imprensa',
    levels: ['Imprensa Estatal', 'Censura Moderada', 'Imprensa Livre'],
    militancyRelief: 1.1,
    literacyBoost: 0.04,
    costPerPop: 0.03
  },
  {
    id: 'education',
    category: 'Social',
    name: 'Ensino Público',
    levels: ['Privado / Eclesiástico', 'Básico Público', 'Secundário Universal', 'Superior & Pesquisa'],
    militancyRelief: 0.9,
    literacyBoost: 0.14,
    costPerPop: 0.16
  },
  {
    id: 'labor',
    category: 'Social',
    name: 'Direitos Trabalhistas',
    levels: ['Sem Regulação', 'Jornada 10h', 'Jornada 8h & Férias', 'Seguridade Integral'],
    militancyRelief: 1.8,
    literacyBoost: 0.01,
    costPerPop: 0.14
  },
  {
    id: 'healthcare',
    category: 'Social',
    name: 'Saúde Pública',
    levels: ['Inexistente', 'Saneamento Básico', 'Rede Hospitalar', 'Sistema Universal'],
    militancyRelief: 1.3,
    literacyBoost: 0.02,
    costPerPop: 0.18
  }
];
