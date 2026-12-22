// Catálogo histórico e realista de unidades militares terrestres, navais e aéreas (1900–2026)
// Inclui desbloqueio progressivo por ano/época, variantes visuais e atributos coerentes.

export const UNIT_DOMAINS = {
  land: { id: 'land', label: 'Terrestre', short: 'Terra', color: '#84cc16' },
  naval: { id: 'naval', label: 'Naval', short: 'Mar', color: '#38bdf8' },
  air: { id: 'air', label: 'Aérea', short: 'Ar', color: '#f59e0b' }
};

export const MILITARY_ERAS = [
  { id: 'belle_epoque', from: 1900, to: 1913, label: 'Bela Época', subtitle: 'Infantaria de linha, cavalaria, artilharia de campanha e couraçados a carvão' },
  { id: 'great_war', from: 1914, to: 1929, label: 'Grande Guerra', subtitle: 'Trincheiras, dirigíveis, biplanos e primeiros tanques romboidais' },
  { id: 'ww2', from: 1930, to: 1949, label: 'Era Mundial', subtitle: 'Blindados de aço inclinado, porta-aviões e bombardeiros quadrimotores' },
  { id: 'cold_war', from: 1950, to: 1989, label: 'Guerra Fria', subtitle: 'Jatos supersônicos, submarinos nucleares e artilharia autopropulsada' },
  { id: 'modern', from: 1990, to: 2026, label: 'Era Contemporânea', subtitle: 'Aeronaves stealth, tanques compostos, fragatas lança-mísseis e porta-aviões nucleares' }
];

export const UNIT_TYPES = [
  // === TERRESTRES ===
  {
    id: 'infantry',
    domain: 'land',
    unlockYear: 1900,
    name: 'Infantaria',
    desc: 'Força terrestre padrão para ocupação territorial, defesa de fronteiras e assalto.',
    speedKmDay: 45,
    maxRangeKm: null,
    cost: 120,
    armaments: 4,
    steel: 2,
    manpowerK: 3,
    batchSize: 3,
    reservePerUnit: 1,
    hpPerBatch: 100,
    attack: 12,
    defense: 15,
    strengthUnit: 'k',
    eraTiers: [
      {
        from: 1900,
        name: 'Infantaria de Linha',
        spriteVariant: 'line_infantry',
        eraLabel: 'Bela Época',
        desc: 'Soldados com quepe, túnica colorida, correame cruzado e fuzil de baioneta.',
        attackMult: 1.0,
        defenseMult: 1.0,
        speedMult: 1.0
      },
      {
        from: 1915,
        name: 'Infantaria de Trincheira',
        spriteVariant: 'trench_infantry',
        eraLabel: 'Grande Guerra',
        desc: 'Uniformes cáqui/cinza, capacete de aço e fuzis de ferrolho para guerra de posição.',
        attackMult: 1.08,
        defenseMult: 1.18,
        speedMult: 1.02,
        headline: 'Doutrina de Trincheira adotada pela Infantaria'
      },
      {
        from: 1940,
        name: 'Infantaria Motorizada',
        spriteVariant: 'ww2_infantry',
        eraLabel: 'Era Mundial',
        desc: 'Infantaria com capacete M1, submetralhadoras e transporte motorizado.',
        attackMult: 1.22,
        defenseMult: 1.22,
        speedMult: 1.22,
        headline: 'Infantaria Motorizada substitui colunas a pé'
      },
      {
        from: 1980,
        name: 'Infantaria Mecanizada',
        spriteVariant: 'coldwar_infantry',
        eraLabel: 'Guerra Fria',
        desc: 'Equipada com fuzis automáticos, armamento antitanque e coletes balísticos iniciais.',
        attackMult: 1.38,
        defenseMult: 1.34,
        speedMult: 1.35,
        headline: 'Modernização para Infantaria Mecanizada'
      },
      {
        from: 2005,
        name: 'Infantaria Tática Moderna',
        spriteVariant: 'modern_infantry',
        eraLabel: 'Era Contemporânea',
        desc: 'Fuzis de assalto com mira óptica, colete modular e capacete composto.',
        attackMult: 1.54,
        defenseMult: 1.48,
        speedMult: 1.44,
        headline: 'Infantaria Tática Digital em serviço'
      }
    ]
  },
  {
    id: 'cavalry_armor',
    domain: 'land',
    unlockYear: 1900,
    name: 'Cavalaria / Reconhecimento',
    desc: 'Alta mobilidade terrestre para reconhecimento, patrulha rápida e manobras de flanco.',
    speedKmDay: 90,
    maxRangeKm: null,
    cost: 140,
    armaments: 4,
    steel: 3,
    manpowerK: 1,
    batchSize: 1,
    reservePerUnit: 1,
    hpPerBatch: 85,
    attack: 18,
    defense: 11,
    strengthUnit: 'k',
    eraTiers: [
      {
        from: 1900,
        name: 'Regimento de Cavalaria',
        spriteVariant: 'cavalry',
        eraLabel: 'Bela Época',
        desc: 'Cavalaria montada tradicional armada com sabre, lança e carabina.',
        attackMult: 1.0,
        defenseMult: 1.0,
        speedMult: 1.0
      },
      {
        from: 1935,
        name: 'Esquadrão de Auto-Blindados',
        spriteVariant: 'scout_car',
        eraLabel: 'Era Mundial',
        desc: 'Veículos blindados sobre rodas substituem o cavalo em missões de reconhecimento.',
        attackMult: 1.24,
        defenseMult: 1.22,
        speedMult: 1.25,
        headline: 'Auto-Blindados de Reconhecimento substituem a Cavalaria'
      },
      {
        from: 1970,
        name: 'Blindado de Reconhecimento (IFV)',
        spriteVariant: 'recon_ifv',
        eraLabel: 'Guerra Fria',
        desc: 'Viatura sobre lagartas com canhão automático rápido e alta mobilidade.',
        attackMult: 1.44,
        defenseMult: 1.38,
        speedMult: 1.36,
        headline: 'Viaturas IFV de Reconhecimento entram em operação'
      }
    ]
  },
  {
    id: 'tank',
    domain: 'land',
    unlockYear: 1917,
    name: 'Carros de Combate',
    desc: 'Força blindada pesada projetada para romper linhas defensivas e liderar ofensivas.',
    speedKmDay: 62,
    maxRangeKm: null,
    cost: 240,
    armaments: 9,
    steel: 10,
    manpowerK: 0.5,
    batchSize: 0.5,
    reservePerUnit: 1,
    hpPerBatch: 140,
    attack: 28,
    defense: 24,
    strengthUnit: 'k',
    eraTiers: [
      {
        from: 1917,
        name: 'Tanque Pesado (1ª Guerra)',
        spriteVariant: 'tank_ww1',
        eraLabel: 'Grande Guerra',
        desc: 'Blindado romboidal com lagartas envolventes e canhões laterais para cruzar trincheiras.',
        attackMult: 1.0,
        defenseMult: 1.0,
        speedMult: 0.72,
        headline: 'Desbloqueado: Primeiros Tanques de Guerra'
      },
      {
        from: 1935,
        name: 'Tanque Médio',
        spriteVariant: 'tank_ww2',
        eraLabel: 'Era Mundial',
        desc: 'Blindagem inclinada, torre giratória de 360° e canhão antitanque de alto calibre.',
        attackMult: 1.26,
        defenseMult: 1.2,
        speedMult: 1.15,
        headline: 'Doutrina de Tanques Médios com torre giratória'
      },
      {
        from: 1965,
        name: 'Tanque Principal (MBT)',
        spriteVariant: 'tank_coldwar',
        eraLabel: 'Guerra Fria',
        desc: 'Torre baixa abobadada, canhão de alma lisa e sistema de estabilização.',
        attackMult: 1.48,
        defenseMult: 1.42,
        speedMult: 1.32,
        headline: 'Geração MBT (Guerra Fria) entra em serviço'
      },
      {
        from: 1995,
        name: 'MBT Composto Moderno',
        spriteVariant: 'tank_modern',
        eraLabel: 'Era Contemporânea',
        desc: 'Torre angular em cunha, blindagem composta/reativa e telêmetro laser.',
        attackMult: 1.72,
        defenseMult: 1.65,
        speedMult: 1.44,
        headline: 'MBTs modernos com blindagem composta em produção'
      }
    ]
  },
  {
    id: 'artillery',
    domain: 'land',
    unlockYear: 1900,
    name: 'Artilharia',
    desc: 'Poder de fogo pesado de longo alcance; deslocamento mais lento por estrada e ferrovia.',
    speedKmDay: 34,
    maxRangeKm: null,
    cost: 160,
    armaments: 7,
    steel: 5,
    manpowerK: 0.5,
    batchSize: 0.5,
    reservePerUnit: 1,
    hpPerBatch: 65,
    attack: 24,
    defense: 8,
    strengthUnit: 'k',
    eraTiers: [
      {
        from: 1900,
        name: 'Artilharia de Campanha',
        spriteVariant: 'field_gun',
        eraLabel: 'Bela Época',
        desc: 'Canhão de retrocesso com rodas de madeira raiadas e escudo frontal de aço.',
        attackMult: 1.0,
        defenseMult: 1.0,
        speedMult: 1.0
      },
      {
        from: 1942,
        name: 'Obuseiro Autopropulsado',
        spriteVariant: 'spg_artillery',
        eraLabel: 'Era Mundial',
        desc: 'Artilharia pesada montada sobre chassi blindado com lagartas.',
        attackMult: 1.3,
        defenseMult: 1.24,
        speedMult: 1.35,
        headline: 'Artilharia Autopropulsada em produção'
      },
      {
        from: 1985,
        name: 'Lançador de Foguetes (MLRS)',
        spriteVariant: 'mlrs',
        eraLabel: 'Guerra Fria',
        desc: 'Bateria móvel de saturação por foguetes e mísseis táticos guiados.',
        attackMult: 1.56,
        defenseMult: 1.28,
        speedMult: 1.52,
        headline: 'Baterias MLRS de longo alcance desbloqueadas'
      }
    ]
  },

  // === NAVAIS ===
  {
    id: 'cruiser',
    domain: 'naval',
    unlockYear: 1900,
    name: 'Cruzador / Fragata',
    desc: 'Navio de escolta e patrulha oceânica rápida entre províncias costeiras.',
    speedKmDay: 310,
    maxRangeKm: null,
    cost: 320,
    armaments: 10,
    steel: 14,
    manpowerK: 0.4,
    batchSize: 1,
    reservePerUnit: 0.4,
    hpPerBatch: 180,
    attack: 17,
    defense: 15,
    strengthUnit: ' nav.',
    eraTiers: [
      {
        from: 1900,
        name: 'Cruzador Protegido',
        spriteVariant: 'protected_cruiser',
        eraLabel: 'Bela Época',
        desc: 'Casco escuro, convés de teca e chaminés duplas a carvão para patrulha rápida.',
        attackMult: 1.0,
        defenseMult: 1.0,
        speedMult: 1.0
      },
      {
        from: 1935,
        name: 'Contratorpedeiro',
        spriteVariant: 'destroyer_ww2',
        eraLabel: 'Era Mundial',
        desc: 'Casco cinza-naval esguio com tubos lança-torpedos e defesa antiaérea.',
        attackMult: 1.24,
        defenseMult: 1.18,
        speedMult: 1.18,
        headline: 'Nova classe de Contratorpedeiros em estaleiros'
      },
      {
        from: 1975,
        name: 'Fragata Lança-Mísseis',
        spriteVariant: 'missile_frigate',
        eraLabel: 'Guerra Fria',
        desc: 'Superestrutura angular com radar de varredura e lançadores verticais (VLS).',
        attackMult: 1.52,
        defenseMult: 1.44,
        speedMult: 1.28,
        headline: 'Fragatas Lança-Mísseis substituem escoltas antigas'
      }
    ]
  },
  {
    id: 'battleship',
    domain: 'naval',
    unlockYear: 1900,
    name: 'Navio Capital',
    desc: 'Navio capital de projeção oceânica para domínio marítimo e bloqueios.',
    speedKmDay: 245,
    maxRangeKm: null,
    cost: 520,
    armaments: 18,
    steel: 28,
    manpowerK: 0.8,
    batchSize: 1,
    reservePerUnit: 0.8,
    hpPerBatch: 320,
    attack: 32,
    defense: 28,
    strengthUnit: ' nav.',
    eraTiers: [
      {
        from: 1900,
        name: 'Encouraçado Pré-Dreadnought',
        spriteVariant: 'predreadnought',
        eraLabel: 'Bela Época',
        desc: 'Couraçado a vapor com chaminés altas, fumaça de carvão e casamatas laterais.',
        attackMult: 1.0,
        defenseMult: 1.0,
        speedMult: 1.0
      },
      {
        from: 1909,
        name: 'Encouraçado Dreadnought',
        spriteVariant: 'dreadnought',
        eraLabel: 'Grande Guerra',
        desc: 'Artilharia principal unificada em torres duplas blindadas e mastro de gaiola.',
        attackMult: 1.22,
        defenseMult: 1.18,
        speedMult: 1.08,
        headline: 'Era Dreadnought revoluciona as marinhas globais'
      },
      {
        from: 1942,
        name: 'Frota Porta-Aviões',
        spriteVariant: 'aircraft_carrier',
        eraLabel: 'Era Mundial',
        desc: 'Convés corrido com pista demarcada, ilha lateral e grupo aéreo embarcado.',
        attackMult: 1.48,
        defenseMult: 1.32,
        speedMult: 1.2,
        headline: 'Porta-Aviões assumem o papel de Navio Capital'
      },
      {
        from: 1990,
        name: 'Superporta-Aviões Nuclear',
        spriteVariant: 'supercarrier',
        eraLabel: 'Era Contemporânea',
        desc: 'Convés angular de propulsão nuclear com ala de caças furtivos embarcada.',
        attackMult: 1.72,
        defenseMult: 1.56,
        speedMult: 1.3,
        headline: 'Superporta-Aviões Nucleares dominam os oceanos'
      }
    ]
  },
  {
    id: 'submarine',
    domain: 'naval',
    unlockYear: 1905,
    name: 'Submarino',
    desc: 'Guerra submarina furtiva ao longo de rotas marítimas e zonas costeiras.',
    speedKmDay: 265,
    maxRangeKm: null,
    cost: 280,
    armaments: 9,
    steel: 11,
    manpowerK: 0.25,
    batchSize: 1,
    reservePerUnit: 0.25,
    hpPerBatch: 110,
    attack: 24,
    defense: 12,
    strengthUnit: ' sub.',
    eraTiers: [
      {
        from: 1905,
        name: 'Submarino Diesel-Elétrico',
        spriteVariant: 'sub_diesel',
        eraLabel: 'Bela Época',
        desc: 'Casco esguio cinza-escuro com torre de comando, periscópio e torpedos iniciais.',
        attackMult: 1.0,
        defenseMult: 1.0,
        speedMult: 0.94,
        headline: 'Desbloqueado: Submarinos Diesel-Elétricos'
      },
      {
        from: 1960,
        name: 'Submarino Nuclear de Ataque',
        spriteVariant: 'sub_nuclear',
        eraLabel: 'Guerra Fria',
        desc: 'Casco hidrodinâmico negro em gota, lemes profundos e autonomia oceânica ilimitada.',
        attackMult: 1.48,
        defenseMult: 1.36,
        speedMult: 1.38,
        headline: 'Submarinos Nucleares de Ataque entram em patrulha'
      }
    ]
  },

  // === AÉREAS ===
  {
    id: 'fighter',
    domain: 'air',
    unlockYear: 1911,
    name: 'Esquadrão de Caça',
    desc: 'Superioridade aérea e interceptação rápida; voa sobre terra e mar dentro do alcance.',
    speedKmDay: 240,
    maxRangeKm: 2400,
    cost: 200,
    armaments: 7,
    steel: 5,
    manpowerK: 0.2,
    batchSize: 6,
    reservePerUnit: 0.033,
    hpPerBatch: 90,
    attack: 20,
    defense: 15,
    strengthUnit: ' av.',
    eraTiers: [
      {
        from: 1911,
        name: 'Caça Biplano',
        spriteVariant: 'biplane_fighter',
        eraLabel: 'Grande Guerra',
        desc: 'Duas asas enteladas com montantes, hélice frontal e metralhadora sincronizada.',
        attackMult: 0.88,
        defenseMult: 0.9,
        speedMult: 0.58,
        rangeMult: 0.55,
        headline: 'Desbloqueado: Primeiros Caças Biplanos'
      },
      {
        from: 1934,
        name: 'Caça Monoplano',
        spriteVariant: 'monoplane_fighter',
        eraLabel: 'Era Mundial',
        desc: 'Fuselagem metálica aerodinâmica, asas elípticas e canopy envidraçado.',
        attackMult: 1.18,
        defenseMult: 1.14,
        speedMult: 0.96,
        rangeMult: 0.9,
        headline: 'Caças Monoplanos metálicos substituem biplanos'
      },
      {
        from: 1951,
        name: 'Caça a Jato',
        spriteVariant: 'jet_fighter',
        eraLabel: 'Guerra Fria',
        desc: 'Asas enflechadas, entrada de ar frontal e propulsão a reação com rastros de condensação.',
        attackMult: 1.4,
        defenseMult: 1.32,
        speedMult: 1.42,
        rangeMult: 1.25,
        headline: 'Era dos Caças a Jato iniciada nos céus'
      },
      {
        from: 1980,
        name: 'Caça Multifunção (4ª Ger.)',
        spriteVariant: 'gen4_fighter',
        eraLabel: 'Guerra Fria',
        desc: 'Dupla deriva em delta, pós-combustão e mísseis ar-ar além do alcance visual.',
        attackMult: 1.56,
        defenseMult: 1.48,
        speedMult: 1.62,
        rangeMult: 1.45,
        headline: 'Caças de 4ª Geração com dupla deriva em operação'
      },
      {
        from: 2005,
        name: 'Caça Furtivo (5ª Ger.)',
        spriteVariant: 'stealth_fighter',
        eraLabel: 'Era Contemporânea',
        desc: 'Geometria facetada de baixa observabilidade radar e aviônica integrada.',
        attackMult: 1.76,
        defenseMult: 1.66,
        speedMult: 1.74,
        rangeMult: 1.65,
        headline: 'Caças Furtivos de 5ª Geração desbloqueados'
      }
    ]
  },
  {
    id: 'bomber',
    domain: 'air',
    unlockYear: 1906,
    name: 'Bombardeiro Estratégico',
    desc: 'Ataque estratégico de longo alcance sobre alvos terrestres e navais.',
    speedKmDay: 190,
    maxRangeKm: 3600,
    cost: 280,
    armaments: 10,
    steel: 8,
    manpowerK: 0.25,
    batchSize: 4,
    reservePerUnit: 0.0625,
    hpPerBatch: 115,
    attack: 29,
    defense: 11,
    strengthUnit: ' av.',
    eraTiers: [
      {
        from: 1906,
        name: 'Dirigível Estratégico',
        spriteVariant: 'zeppelin',
        eraLabel: 'Bela Época',
        desc: 'Aeronave rígida prateada com estabilizadores de cauda e gôndola de bombardeio.',
        attackMult: 0.72,
        defenseMult: 0.72,
        speedMult: 0.36,
        rangeMult: 0.85,
        headline: 'Desbloqueado: Dirigíveis Estratégicos rígidos'
      },
      {
        from: 1925,
        name: 'Bombardeiro Biplano',
        spriteVariant: 'biplane_bomber',
        eraLabel: 'Grande Guerra',
        desc: 'Bombardeiro bimotor de dupla asa com cabines abertas e maior carga de bombas.',
        attackMult: 0.96,
        defenseMult: 0.92,
        speedMult: 0.62,
        rangeMult: 0.78,
        headline: 'Bombardeiros Biplanos substituem dirigíveis'
      },
      {
        from: 1937,
        name: 'Bombardeiro Pesado Quadrimotor',
        spriteVariant: 'quad_bomber',
        eraLabel: 'Era Mundial',
        desc: 'Grande bombardeiro metálico com quatro motores a hélice e torres defensivas.',
        attackMult: 1.28,
        defenseMult: 1.2,
        speedMult: 0.95,
        rangeMult: 1.15,
        headline: 'Bombardeiros Quadrimotores entram em serviço'
      },
      {
        from: 1960,
        name: 'Bombardeiro Estratégico a Jato',
        spriteVariant: 'jet_bomber',
        eraLabel: 'Guerra Fria',
        desc: 'Envergadura enflechada intercontinental com múltiplos motores a jato sob as asas.',
        attackMult: 1.54,
        defenseMult: 1.32,
        speedMult: 1.46,
        rangeMult: 1.65,
        headline: 'Bombardeiros Intercontinentais a Jato operacionais'
      },
      {
        from: 1990,
        name: 'Bombardeiro Furtivo (Asa Voadora)',
        spriteVariant: 'stealth_bomber',
        eraLabel: 'Era Contemporânea',
        desc: 'Silhueta em asa voadora negra projetada para penetrar defesas aéreas modernas.',
        attackMult: 1.78,
        defenseMult: 1.58,
        speedMult: 1.56,
        rangeMult: 1.85,
        headline: 'Bombardeiro Furtivo em Asa Voadora desbloqueado'
      }
    ]
  }
];

export const UNIT_TYPE_MAP = Object.fromEntries(UNIT_TYPES.map((u) => [u.id, u]));

export function getMilitaryEra(year = 1900) {
  const y = Number.isFinite(year) ? year : 1900;
  for (let i = MILITARY_ERAS.length - 1; i >= 0; i--) {
    if (y >= MILITARY_ERAS[i].from) return MILITARY_ERAS[i];
  }
  return MILITARY_ERAS[0];
}

export function getUnitEraSpec(typeId, year = 1900) {
  const def = UNIT_TYPE_MAP[typeId];
  if (!def) {
    return {
      def: null,
      tier: null,
      unlocked: false,
      unlockYear: 9999,
      name: String(typeId || ''),
      spriteVariant: 'line_infantry',
      eraLabel: 'Bela Época',
      desc: '',
      attack: 12,
      defense: 12,
      attackMult: 1,
      defenseMult: 1,
      speedMult: 1,
      rangeMult: 1
    };
  }
  const y = Number.isFinite(year) ? year : 1900;
  const unlockYear = def.unlockYear || 1900;
  const unlocked = y >= unlockYear;
  const tiers = def.eraTiers || [];
  let chosen = tiers[0] || {
    from: unlockYear,
    name: def.name,
    spriteVariant: def.id,
    eraLabel: getMilitaryEra(y).label,
    desc: def.desc,
    attackMult: 1,
    defenseMult: 1,
    speedMult: 1
  };
  for (const t of tiers) {
    if (y >= t.from) chosen = t;
  }
  const attackMult = chosen.attackMult ?? 1;
  const defenseMult = chosen.defenseMult ?? 1;
  const speedMult = chosen.speedMult ?? 1;
  const rangeMult = chosen.rangeMult ?? 1;
  return {
    def,
    tier: chosen,
    unlocked,
    unlockYear,
    name: chosen.name,
    spriteVariant: chosen.spriteVariant,
    eraLabel: chosen.eraLabel,
    desc: chosen.desc || def.desc,
    attack: def.attack * attackMult,
    defense: def.defense * defenseMult,
    attackMult,
    defenseMult,
    speedMult,
    rangeMult
  };
}

export function isUnitUnlocked(typeId, year = 1900) {
  const def = UNIT_TYPE_MAP[typeId];
  if (!def) return false;
  return (Number.isFinite(year) ? year : 1900) >= (def.unlockYear || 1900);
}

export function getUnlockedUnitTypes(year = 1900) {
  const y = Number.isFinite(year) ? year : 1900;
  return UNIT_TYPES.filter((ut) => y >= (ut.unlockYear || 1900));
}

export function getNextEraUnlockInfo(year = 1900) {
  const y = Number.isFinite(year) ? year : 1900;
  const milestones = [];
  for (const ut of UNIT_TYPES) {
    for (const tier of ut.eraTiers || []) {
      if (tier.from > y) {
        milestones.push({
          year: tier.from,
          unitId: ut.id,
          domain: ut.domain,
          name: tier.name,
          isNewUnit: tier.from === ut.unlockYear
        });
      }
    }
  }
  if (milestones.length === 0) return null;
  milestones.sort((a, b) => a.year - b.year || (b.isNewUnit ? 1 : 0) - (a.isNewUnit ? 1 : 0));
  const nextYear = milestones[0].year;
  return {
    year: nextYear,
    items: milestones.filter((m) => m.year === nextYear)
  };
}

export function getUnitDisplayName(typeId, year = 1900) {
  return getUnitEraSpec(typeId, year).name;
}

export function getEffectiveUnitSpeed(typeId, year = 1900, infraLevel = 2) {
  const spec = getUnitEraSpec(typeId, year);
  if (!spec.def) return 40;
  const def = spec.def;
  const eraT = Math.max(0, Math.min(1, ((Number.isFinite(year) ? year : 1900) - 1900) / 126));
  if (def.domain === 'land') {
    const infraMult = 0.82 + Math.max(1, infraLevel) * 0.11;
    return Math.round(def.speedKmDay * spec.speedMult * (1 + eraT * 0.25) * infraMult);
  }
  if (def.domain === 'naval') {
    return Math.round(def.speedKmDay * spec.speedMult * (1 + eraT * 0.14));
  }
  // Air
  return Math.round(def.speedKmDay * spec.speedMult);
}

export function getEffectiveAirRange(typeId, year = 1900) {
  const spec = getUnitEraSpec(typeId, year);
  if (!spec.def || spec.def.domain !== 'air') return 0;
  return Math.round((spec.def.maxRangeKm || 2200) * spec.rangeMult);
}

export function getUnitRawStrength(unit) {
  if (!unit) return 0;
  const v = Number.isFinite(unit.strengthExact) ? unit.strengthExact : Number(unit.strength || 0);
  return Math.max(0, v);
}

export function getUnitStrengthPct(unit) {
  if (!unit) return 0;
  const raw = getUnitRawStrength(unit);
  const max = Math.max(0.01, Number(unit.maxStrength || unit.strength || 1));
  return Math.max(0, Math.min(100, Math.round((raw / max) * 100)));
}

export function getUnitBatchSize(typeId) {
  const def = UNIT_TYPE_MAP[typeId];
  if (!def) return 3;
  return def.batchSize || (def.domain === 'land' ? def.manpowerK || 3 : def.domain === 'naval' ? 1 : 6);
}

export function getUnitReserveCostK(typeId, amountExact = null) {
  const def = UNIT_TYPE_MAP[typeId];
  if (!def) return 0;
  const amt = amountExact === null ? getUnitBatchSize(typeId) : Math.max(0, Number(amountExact) || 0);
  if (def.domain === 'land') return amt;
  return amt * (def.reservePerUnit || 0.2);
}

export function ensureUnitComposition(unit) {
  if (!unit) return {};
  const domain = unit.domain || UNIT_TYPE_MAP[unit.type]?.domain || 'land';
  let comp = unit.composition && typeof unit.composition === 'object' ? unit.composition : null;
  const cleaned = {};
  let sum = 0;

  if (comp) {
    for (const [tId, rawVal] of Object.entries(comp)) {
      const def = UNIT_TYPE_MAP[tId];
      if (!def || def.domain !== domain) continue;
      const v = Number(rawVal || 0);
      if (Number.isFinite(v) && v > 0.0001) {
        cleaned[tId] = v;
        sum += v;
      }
    }
  }

  if (sum <= 0.0001) {
    const raw = getUnitRawStrength(unit) || getUnitBatchSize(unit.type);
    const key = UNIT_TYPE_MAP[unit.type]?.domain === domain ? unit.type : (domain === 'naval' ? 'cruiser' : domain === 'air' ? 'fighter' : 'infantry');
    cleaned[key] = raw;
    sum = raw;
  }

  unit.composition = cleaned;
  // Mantém u.type como o subtipo dominante (compatibilidade total com sprites, sons e FX!)
  let bestType = unit.type;
  let bestWeight = -1;
  for (const [tId, val] of Object.entries(cleaned)) {
    const batch = Math.max(0.05, getUnitBatchSize(tId));
    const weight = val / batch;
    if (weight > bestWeight) {
      bestWeight = weight;
      bestType = tId;
    }
  }
  unit.type = bestType;
  return cleaned;
}

export function isUnitMixedFormation(unit) {
  if (!unit) return false;
  const comp = unit.composition && typeof unit.composition === 'object'
    ? unit.composition
    : { [unit.type]: getUnitRawStrength(unit) };
  let count = 0;
  for (const val of Object.values(comp)) {
    if (Number(val || 0) > 0.01) {
      count += 1;
      if (count > 1) return true;
    }
  }
  return false;
}

export function getUnitPureCategory(unit) {
  if (!unit || isUnitMixedFormation(unit)) return null;
  const comp = unit.composition && typeof unit.composition === 'object' ? unit.composition : null;
  if (comp) {
    for (const [k, val] of Object.entries(comp)) {
      if (Number(val || 0) > 0.01) return k;
    }
  }
  return unit.type || null;
}

export function getUnitCombinedArmsBonus(unit, year = 1900) {
  if (!unit) return { damageMult: 1, efficiencyMult: 1, damagePct: 0, efficiencyPct: 0, label: null, distinctTypes: 1 };
  const comp = unit.composition && typeof unit.composition === 'object' ? unit.composition : { [unit.type]: getUnitRawStrength(unit) };
  const activeTypes = Object.entries(comp)
    .filter(([, v]) => Number(v || 0) > 0.02)
    .map(([k]) => k);
  const set = new Set(activeTypes);
  const distinctTypes = set.size;

  let dmgPct = 0;
  let effPct = 0;
  const labels = [];

  if (unit.domain === 'land') {
    const hasInf = set.has('infantry');
    const hasCav = set.has('cavalry_armor');
    const hasArt = set.has('artillery');
    const hasTank = set.has('tank');
    if (hasInf && hasArt) { dmgPct += 12; effPct += 8; labels.push('Inf+Art'); }
    if (hasInf && hasCav) { dmgPct += 8; effPct += 8; labels.push('Inf+Cav'); }
    if (hasInf && hasTank) { dmgPct += 14; effPct += 10; labels.push('Inf+Tanque'); }
    if (hasCav && hasArt && !hasInf) { dmgPct += 6; effPct += 6; labels.push('Cav+Art'); }
    if (distinctTypes >= 3) { dmgPct += 10; effPct += 10; labels.push('Armas Combinadas'); }
  } else if (unit.domain === 'naval') {
    const hasCru = set.has('cruiser');
    const hasBb = set.has('battleship');
    const hasSub = set.has('submarine');
    if (hasCru && hasBb) { dmgPct += 12; effPct += 10; labels.push('Escolta+Capital'); }
    if (hasSub && (hasCru || hasBb)) { dmgPct += 10; effPct += 8; labels.push('Sub+Superfície'); }
    if (distinctTypes >= 3) { dmgPct += 8; effPct += 8; labels.push('Esquadra Completa'); }
  } else if (unit.domain === 'air') {
    if (set.has('fighter') && set.has('bomber')) {
      dmgPct += 16;
      effPct += 14;
      labels.push('Escolta Aérea');
    }
  }

  dmgPct = Math.min(38, dmgPct);
  effPct = Math.min(32, effPct);
  return {
    damageMult: 1 + dmgPct / 100,
    efficiencyMult: 1 + effPct / 100,
    damagePct: dmgPct,
    efficiencyPct: effPct,
    distinctTypes,
    label: labels.length > 0 ? labels[labels.length - 1] : null,
    details: labels
  };
}

export function computeUnitStats(unit, year = 1900) {
  if (!unit) {
    return { attack: 0, defense: 0, hp: 0, maxHp: 100, strengthExact: 0, totalBatches: 0, combinedBonus: getUnitCombinedArmsBonus(null, year), compositionList: [] };
  }
  const comp = unit.composition && typeof unit.composition === 'object' ? unit.composition : { [unit.type]: getUnitRawStrength(unit) };
  let totalStr = 0;
  let totalBatches = 0;
  let weightedAtk = 0;
  let weightedDef = 0;
  let maxHpCalc = 0;
  const compositionList = [];

  for (const [tId, rawVal] of Object.entries(comp)) {
    const val = Math.max(0, Number(rawVal || 0));
    if (val <= 0.0001) continue;
    const def = UNIT_TYPE_MAP[tId];
    const spec = getUnitEraSpec(tId, year);
    const batch = Math.max(0.05, getUnitBatchSize(tId));
    const batches = val / batch;
    const hpBatch = def?.hpPerBatch || 100;
    totalStr += val;
    totalBatches += batches;
    weightedAtk += spec.attack * batches;
    weightedDef += spec.defense * batches;
    maxHpCalc += hpBatch * batches;
    compositionList.push({
      typeId: tId,
      name: spec.name,
      shortName: def?.domain === 'land'
        ? (tId === 'infantry' ? 'Inf.' : tId === 'cavalry_armor' ? 'Cav.' : tId === 'artillery' ? 'Art.' : 'Tanq.')
        : def?.domain === 'naval'
          ? (tId === 'battleship' ? 'Nav.Cap' : tId === 'submarine' ? 'Sub.' : 'Cruz.')
          : (tId === 'bomber' ? 'Bomb.' : 'Caça'),
      amountExact: val,
      batches,
      batchSize: batch,
      domain: def?.domain || unit.domain,
      displayAmount: def?.domain === 'land'
        ? Math.round(val * 1000).toLocaleString('pt-BR')
        : `${Math.max(1, Math.round(val))} ${tId === 'submarine' ? 'sub.' : def?.domain === 'naval' ? 'nav.' : 'av.'}`
    });
  }

  compositionList.sort((a, b) => b.batches - a.batches);
  const combinedBonus = getUnitCombinedArmsBonus(unit, year);
  const avgAtk = totalBatches > 0 ? weightedAtk / totalBatches : getUnitEraSpec(unit.type, year).attack;
  const avgDef = totalBatches > 0 ? weightedDef / totalBatches : getUnitEraSpec(unit.type, year).defense;
  const effAtk = Number((avgAtk * combinedBonus.damageMult).toFixed(1));
  const effDef = Number((avgDef * (1 + (combinedBonus.efficiencyPct || 0) / 200)).toFixed(1));
  const maxHp = Math.max(10, Math.round(unit.maxHp || maxHpCalc || 100));
  const hpRatio = totalStr > 0 && Number.isFinite(unit.maxStrength) && unit.maxStrength > 0
    ? Math.max(0, Math.min(1, totalStr / unit.maxStrength))
    : 1;
  const hp = Number.isFinite(unit.hp)
    ? Math.max(0, Math.min(maxHp, Math.round(unit.hp)))
    : Math.max(0, Math.round(maxHp * hpRatio));

  return {
    attack: effAtk,
    defense: effDef,
    baseAttack: Number(avgAtk.toFixed(1)),
    baseDefense: Number(avgDef.toFixed(1)),
    hp,
    maxHp,
    strengthExact: totalStr,
    totalBatches,
    combinedBonus,
    compositionList
  };
}

const BASE_RECRUIT_DAYS = {
  infantry: 12,
  cavalry_armor: 14,
  artillery: 16,
  tank: 20,
  fighter: 18,
  bomber: 24,
  submarine: 32,
  destroyer: 36,
  cruiser: 40,
  battleship: 50,
  carrier: 55
};

export function getUnitRecruitDays(unitType, batchCount = 1, infraLevel = 2, facilityLevel = 1) {
  const def = UNIT_TYPE_MAP[unitType];
  const base = BASE_RECRUIT_DAYS[unitType] ?? (def?.domain === 'naval' ? 38 : def?.domain === 'air' ? 20 : 14);
  const extraBatches = Math.max(0, Math.floor(Number(batchCount) || 1) - 1);
  const scaleDays = Math.min(24, Math.round(extraBatches * (def?.domain === 'naval' ? 4 : 2)));
  const infraFactor = Math.max(0.72, 1 - Math.max(0, (Number(infraLevel) || 2) - 2) * 0.07);
  const facFactor = Math.max(0.72, 1 - Math.max(0, (Number(facilityLevel) || 1) - 1) * 0.14);
  return Math.max(5, Math.round((base + scaleDays) * infraFactor * facFactor));
}

export function getProvinceReserveInfo(state, provIdx) {
  const p = state?.provinces?.[provIdx];
  if (!p) {
    return { totalReserveK: 0, mobilizedK: 0, availableK: 0, totalTroops: 0, mobilizedTroops: 0, availableTroops: 0 };
  }
  const totalReserveK = Math.max(0, Number(p.strata?.poor?.soldiers ?? p.pops?.soldiers ?? 0));
  let mobilizedK = 0;
  for (const u of state.units || []) {
    if (!u) continue;
    const origIdx = u.originProvIdx !== undefined && u.originProvIdx !== null ? u.originProvIdx : u.provIdx;
    if (origIdx !== provIdx || u.ownerId !== p.ownerId) continue;
    const comp = u.composition && typeof u.composition === 'object' ? u.composition : { [u.type]: getUnitRawStrength(u) };
    for (const [tId, val] of Object.entries(comp)) {
      mobilizedK += getUnitReserveCostK(tId, val);
    }
  }
  for (const q of state.recruitmentQueue || []) {
    if (!q || q.provIdx !== provIdx || q.ownerId !== p.ownerId) continue;
    mobilizedK += getUnitReserveCostK(q.unitType, q.totalStrength || 0);
  }
  const availableK = Math.max(0, totalReserveK - mobilizedK);
  return {
    totalReserveK,
    mobilizedK,
    availableK,
    totalTroops: Math.round(totalReserveK * 1000),
    mobilizedTroops: Math.round(mobilizedK * 1000),
    availableTroops: Math.round(availableK * 1000)
  };
}

export function getCountryReserveInfo(state, countryId) {
  let totalReserveK = 0;
  let mobilizedK = 0;
  let availableK = 0;
  let eligibleProvs = 0;
  for (const p of state?.provinces || []) {
    if (!p || p.ownerId !== countryId || p.inTheater === false) continue;
    const r = getProvinceReserveInfo(state, p.idx);
    totalReserveK += r.totalReserveK;
    mobilizedK += r.mobilizedK;
    availableK += r.availableK;
    if (!p.occupiedBy && r.availableK >= 0.5) eligibleProvs++;
  }
  return {
    totalReserveK,
    mobilizedK,
    availableK,
    eligibleProvs,
    totalTroops: Math.round(totalReserveK * 1000),
    mobilizedTroops: Math.round(mobilizedK * 1000),
    availableTroops: Math.round(availableK * 1000)
  };
}

export function formatFormationLabel(unit, year = 1900) {
  if (!unit) return '';
  const stats = computeUnitStats(unit, year);
  if (stats.compositionList.length <= 1) return '';
  return stats.compositionList.map((c) => `${c.shortName} ${c.displayAmount}`).join(' · ');
}

export function formatUnitStrength(unit, { compact = false } = {}) {
  if (!unit) return '';
  const raw = getUnitRawStrength(unit);
  if (unit.domain === 'land') {
    const troops = raw >= 100 ? Math.round(raw) : Math.round(raw * 1000);
    return compact ? troops.toLocaleString('pt-BR') : `${troops.toLocaleString('pt-BR')} tropas`;
  }
  const count = raw <= 0.01 ? 0 : Math.ceil(raw - 0.01);
  if (unit.domain === 'naval') {
    const isMixed = unit.composition && Object.keys(unit.composition).filter((k) => (unit.composition[k] || 0) > 0.01).length > 1;
    const suffix = !isMixed && unit.type === 'submarine' ? 'sub.' : 'nav.';
    return `${count} ${suffix}`;
  }
  return `${count} av.`;
}

export function formatCasualties(domain, amountExact) {
  const raw = Math.max(0, Number(amountExact || 0));
  if (domain === 'land') {
    const troops = raw >= 100 ? Math.round(raw) : Math.round(raw * 1000);
    return troops.toLocaleString('pt-BR');
  }
  const count = Math.floor(raw + 0.01);
  if (domain === 'naval') return `${count} nav.`;
  return `${count} av.`;
}

export function getUnitMoraleColor(morale) {
  const m = Number.isFinite(morale) ? morale : 100;
  if (m >= 70) return '#34C782';
  if (m >= 40) return '#F59E0B';
  if (m >= 15) return '#F97316';
  return '#EF4444';
}

// Silhuetas SVG nítidas e coerentes com cada era histórica para listas e cartões de UI
export function getUnitSvgIcon(typeId, size = 18, color = 'currentColor', year = 1900) {
  const variant = getUnitEraSpec(typeId, year).spriteVariant;
  const open = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`;
  const close = `</svg>`;

  switch (variant) {
    // INFANTRY
    case 'line_infantry':
      return `${open}<path d="M10 4.5h4l-.5 2.5h-3z" fill="${color}" stroke="none"/><path d="M11.5 2.5v2" stroke-width="1.4"/><circle cx="12" cy="8.2" r="2" fill="${color}" stroke="none"/><path d="M8.5 21l1.8-6.5-1.3-3.5 3-1.2 3 1.2-1.3 3.5L15.5 21" fill="${color}" fill-opacity="0.22"/><path d="M4.5 14.5L19.5 4.5"/><path d="M18.2 3.2l2.1 2.1" stroke-width="1.4"/>${close}`;
    case 'trench_infantry':
      return `${open}<path d="M7.5 8c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4H7.5z" fill="${color}" fill-opacity="0.35"/><path d="M6.2 8h11.6"/><path d="M8.5 21l1.5-6.8-.8-3.2h5.6l-.8 3.2 1.5 6.8" fill="${color}" fill-opacity="0.22"/><path d="M5 13l14-4.5M19 8.5l2-1.2"/>${close}`;
    case 'ww2_infantry':
      return `${open}<path d="M8.5 8a3.5 3.5 0 0 1 7 0H8.5z" fill="${color}" fill-opacity="0.4"/><path d="M9 10.5h6l.8 4.2H8.2z" fill="${color}" fill-opacity="0.22"/><path d="M9.4 14.7L8.4 21M14.6 14.7l1 6.3"/><path d="M14.5 12.5l5.5-2M17 11.6v2.2"/>${close}`;
    case 'coldwar_infantry':
    case 'modern_infantry':
      return `${open}<path d="M8.5 7.5a3.5 3.5 0 0 1 7 0l.6 1.2H7.9z" fill="${color}" fill-opacity="0.42"/><path d="M8.5 10.5h7v5.2h-7z" fill="${color}" fill-opacity="0.26"/><path d="M10 15.7l-1 5.3M14 15.7l1 5.3"/><path d="M12.5 13h8M17.5 11.8h2v2.4"/><path d="M15.6 13v2.3" stroke-width="1.3"/>${close}`;

    // CAVALRY & RECON
    case 'cavalry':
      return `${open}<path d="M5 13.5c0-2.5 2.5-3.8 6-3.8h3.5l2.5-4.2 2.4 1.1-.8 3.2-2.4 1.8-.5 3.4" fill="${color}" fill-opacity="0.22"/><path d="M6.5 14l-1.5 6M9.5 14l.5 6M14.5 14l-.4 6M16.5 14l1.5 6"/><path d="M10 9.7V6.2h2.6v3.5"/><circle cx="11.3" cy="4.4" r="1.5" fill="${color}" stroke="none"/><path d="M8.5 8L4.5 5.2"/>${close}`;
    case 'scout_car':
      return `${open}<path d="M4 13l2-3.5h8l3.5 2.5L21 13v3H4v-3z" fill="${color}" fill-opacity="0.28"/><path d="M9.5 9.5l1-2.5h4l1 2.5"/><path d="M15.5 8.2h5.2"/><circle cx="7.5" cy="17.5" r="2.2" fill="${color}" fill-opacity="0.3"/><circle cx="17" cy="17.5" r="2.2" fill="${color}" fill-opacity="0.3"/>${close}`;
    case 'recon_ifv':
      return `${open}<path d="M3 13.5L5.5 10h11l4.5 2.5v3.5H3z" fill="${color}" fill-opacity="0.26"/><path d="M8 10l1.2-3h4.8l1.2 3"/><path d="M15.2 8.2H21.5"/><rect x="3.5" y="15.5" width="16.5" height="3.2" rx="1.6" fill="${color}" fill-opacity="0.2"/>${close}`;

    // TANKS
    case 'tank_ww1':
      return `${open}<path d="M3 15.5L6.5 9h10.5L21 14.5 18 18.5H5.5z" fill="${color}" fill-opacity="0.26"/><path d="M5 13h13.5M14.5 11.5h5M15.5 14h4"/><circle cx="7.5" cy="15.8" r="1" fill="${color}"/><circle cx="12" cy="15.8" r="1" fill="${color}"/><circle cx="16.5" cy="15.8" r="1" fill="${color}"/>${close}`;
    case 'tank_ww2':
      return `${open}<rect x="2.5" y="14" width="18" height="4.8" rx="2.4" fill="${color}" fill-opacity="0.28"/><path d="M6.5 14l2-4.8h6.5l1.5 4.8"/><path d="M15.5 11H22"/><circle cx="6.2" cy="16.4" r="1" fill="${color}"/><circle cx="10.2" cy="16.4" r="1" fill="${color}"/><circle cx="14.2" cy="16.4" r="1" fill="${color}"/><circle cx="18" cy="16.4" r="1" fill="${color}"/>${close}`;
    case 'tank_coldwar':
      return `${open}<rect x="2" y="14.2" width="19" height="4.6" rx="2.2" fill="${color}" fill-opacity="0.3"/><path d="M6 14.2c.6-3.2 2.4-4.5 5.2-4.5s4.6 1.3 5.2 4.5" fill="${color}" fill-opacity="0.25"/><path d="M15.5 11.4H22.5M18.8 11.4v0"/>${close}`;
    case 'tank_modern':
      return `${open}<path d="M2 15.2l1.8-1.6h16.4L22 15.6 20 18.8H3.8z" fill="${color}" fill-opacity="0.3"/><path d="M5.5 13.6L8 9.8h8l2.2 2.2-1.2 1.6" fill="${color}" fill-opacity="0.28"/><path d="M17.2 11.2H23"/><path d="M5.5 16.2h13" stroke-dasharray="1.5 2"/>${close}`;

    // ARTILLERY
    case 'field_gun':
      return `${open}<circle cx="9.5" cy="16" r="4.2" fill="${color}" fill-opacity="0.16"/><circle cx="9.5" cy="16" r="1" fill="${color}"/><path d="M9.5 11.8v8.4M5.3 16h8.4" stroke-width="1.1"/><path d="M11.5 12.2l9-5.5M13.5 13.5l7.5-4.5M5.5 18.2L2 19.5M12.5 13l-1-3"/>${close}`;
    case 'spg_artillery':
      return `${open}<rect x="3" y="14.2" width="16.5" height="4.8" rx="2.2" fill="${color}" fill-opacity="0.28"/><path d="M5.5 14.2l1.2-5h6l2 5" fill="${color}" fill-opacity="0.22"/><path d="M13 10.6L21.5 5.2"/>${close}`;
    case 'mlrs':
      return `${open}<path d="M3 16h17v-3h-3.5l-1.5-3h-2.5v6"/><rect x="4" y="6.5" width="9.5" height="5" rx="1" transform="rotate(-24 8.75 9)" fill="${color}" fill-opacity="0.32"/><circle cx="7" cy="17.8" r="2"/><circle cx="15" cy="17.8" r="2"/>${close}`;

    // CRUISERS
    case 'protected_cruiser':
      return `${open}<path d="M1.8 15h20.4l-2.4 4H4.2z" fill="${color}" fill-opacity="0.26"/><path d="M6.5 15v-3.5h9V15M9 11.5V8M12.5 11.5V8M17 15l2.5-2.2"/><path d="M5 13.2H2.5" stroke-width="1.2"/>${close}`;
    case 'destroyer_ww2':
      return `${open}<path d="M1.5 15.2H22l-2.2 3.8H3.8z" fill="${color}" fill-opacity="0.28"/><path d="M6 15.2V12h8v3.2M9.5 12V8.2M13 12V9.5M16.5 13.4h3.2M4.5 13.4H2.5"/>${close}`;
    case 'missile_frigate':
      return `${open}<path d="M1.5 15.5l1.5-2h18.5l-2.2 5H3.5z" fill="${color}" fill-opacity="0.3"/><path d="M6.5 13.5l1.8-4h5.2l1.8 4" fill="${color}" fill-opacity="0.25"/><path d="M10.8 9.5V5.5M9.4 6.8h2.8M17 12h3"/>${close}`;

    // BATTLESHIPS & CARRIERS
    case 'predreadnought':
      return `${open}<path d="M1.5 15.2h21l-2.5 4H4z" fill="${color}" fill-opacity="0.3"/><path d="M5 15.2v-4h12v4M8 11.2V6.8h1.5M12 11.2V6.8h1.5M15.5 11.2V8"/><path d="M5 13.2H2.2M18.5 13.2h3.2"/>${close}`;
    case 'dreadnought':
      return `${open}<path d="M1.2 15.5h21.6L20 19.5H4z" fill="${color}" fill-opacity="0.34"/><path d="M4.5 15.5v-4.2h13v4.2M7.5 11.3V7h1.4M10.8 11.3V5.5l1.2 2M14.2 11.3V7.5h1.2"/><path d="M4.5 13.4H1.6M18 13.4h4"/>${close}`;
    case 'aircraft_carrier':
      return `${open}<path d="M1.5 15h21L20 18.8H3.8z" fill="${color}" fill-opacity="0.3"/><path d="M2 12.8h20v2.2H2z" fill="${color}" fill-opacity="0.22"/><path d="M12.5 12.8V8.5h3.5v4.3M4 13.9h6" stroke-dasharray="1.8 1.8"/>${close}`;
    case 'supercarrier':
      return `${open}<path d="M1 15h22l-2.5 4H3.5z" fill="${color}" fill-opacity="0.34"/><path d="M1.5 12.2h21v2.8h-21z" fill="${color}" fill-opacity="0.26"/><path d="M13.8 12.2V7.2h3.6v5M15.6 7.2V5"/><path d="M4 13.6h8" stroke-dasharray="2 1.8"/>${close}`;

    // SUBMARINES
    case 'sub_diesel':
      return `${open}<path d="M2.5 15.2c0-2 3.8-3.6 9.5-3.6s9.5 1.6 9.5 3.6c0 1.9-3.8 3.4-9.5 3.4S2.5 17.1 2.5 15.2z" fill="${color}" fill-opacity="0.26"/><path d="M10.2 11.6V8.2h2.8v3.4M11.6 8.2V5.5h2.2M3.5 15.2l-1.5-2"/>${close}`;
    case 'sub_nuclear':
      return `${open}<path d="M2 15.2c0-2.6 4.2-4.2 10-4.2s10 1.6 10 4.2c0 2.1-4.2 3.6-10 3.6S2 17.3 2 15.2z" fill="${color}" fill-opacity="0.38"/><path d="M10.5 11V7.6h3.2L13 11M1.5 12.8l2 2.4-2 2.4"/>${close}`;

    // FIGHTERS
    case 'biplane_fighter':
      return `${open}<path d="M12 3v17.5" stroke-width="2"/><path d="M4 8.5h16M4 11.2h16" stroke-width="2"/><path d="M7.5 8.5v2.7M16.5 8.5v2.7M9.2 19h5.6"/><path d="M9.5 3.2h5" stroke-width="1.3"/>${close}`;
    case 'monoplane_fighter':
      return `${open}<path d="M12 2.5l1.6 6.8L21.5 12l-.6 2.2-7.4-1.2-.8 5.8 2.4 1.6V22l-3.1-1-3.1 1v-1.6l2.4-1.6-.8-5.8-7.4 1.2L2.5 12l7.9-2.7L12 2.5z" fill="${color}" fill-opacity="0.28"/>${close}`;
    case 'jet_fighter':
      return `${open}<path d="M12 2l1.8 6.8 7.6 6.2-.8 1.6-6.9-2.6-.9 5.5 2.4 2H8.8l2.4-2-.9-5.5-6.9 2.6-.8-1.6 7.6-6.2L12 2z" fill="${color}" fill-opacity="0.3"/>${close}`;
    case 'gen4_fighter':
      return `${open}<path d="M12 2l2 6.5 6.8 7.5-1.2 1.2-5.6-2-.8 3.6 2 2.7h-2.2l-1-2-1 2H8.8l2-2.7-.8-3.6-5.6 2-1.2-1.2 6.8-7.5L12 2z" fill="${color}" fill-opacity="0.32"/><path d="M8.5 7.5L12 8.2l3.5-.7"/>${close}`;
    case 'stealth_fighter':
      return `${open}<path d="M12 2.2l2.8 5.2 6.8 6.8-1.6 2.2-4.8-1.2 1.6 4.8-3.6-1.2L12 21l-1.2-2.2-3.6 1.2 1.6-4.8L4 16.4l-1.6-2.2 6.8-6.8L12 2.2z" fill="${color}" fill-opacity="0.42"/>${close}`;

    // BOMBERS
    case 'zeppelin':
      return `${open}<ellipse cx="12" cy="11.5" rx="9.5" ry="4.4" fill="${color}" fill-opacity="0.28"/><path d="M2.8 10L1 7.8v7.4l1.8-2.2M8.5 15.8l1.2 2.2h4.6l1.2-2.2"/><path d="M3.2 11.5h17.6" stroke-width="1"/>${close}`;
    case 'biplane_bomber':
      return `${open}<path d="M12 3v18" stroke-width="2"/><path d="M2 8.8h20M2.8 12h18.4" stroke-width="2"/><path d="M6.5 8.2v4.6M17.5 8.2v4.6M9 19.6h6"/>${close}`;
    case 'quad_bomber':
      return `${open}<path d="M12 2.2l1.8 6.5L22 11.5v2.4l-8.2-1.2-.8 6.4 3.2 2V22l-4.2-1-4.2 1v-.9l3.2-2-.8-6.4L2 13.9v-2.4l8.2-2.8L12 2.2z" fill="${color}" fill-opacity="0.3"/><path d="M5.2 9.4v3.2M8.4 8.6v3.2M15.6 8.6v3.2M18.8 9.4v3.2"/>${close}`;
    case 'jet_bomber':
      return `${open}<path d="M12 2l1.6 6.2L22 15.2l-.6 1.6-7.9-3.6-.7 6.2 3.2 2.4-.6.8-3.4-1.2-3.4 1.2-.6-.8 3.2-2.4-.7-6.2-7.9 3.6-.6-1.6 8.4-7L12 2z" fill="${color}" fill-opacity="0.32"/><path d="M6.8 12.2v1.8M17.2 12.2v1.8"/>${close}`;
    case 'stealth_bomber':
      return `${open}<path d="M12 4.5L22.5 16l-3.8 1.5-2.8-2.2-3.9 2.2-3.9-2.2-2.8 2.2L1.5 16L12 4.5z" fill="${color}" fill-opacity="0.45"/>${close}`;

    default:
      return `${open}<circle cx="12" cy="12" r="7"/>${close}`;
  }
}
