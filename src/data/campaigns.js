// Catálogo oficial de campanhas de Hegemonia (Globais Longas & Teatros Regionais estilo Supremacy 1914)

export const CAMPAIGNS = [
  {
    id: 'grand_1900',
    title: 'A Grande Campanha',
    subtitle: '1900–2026 · Mundo Completo',
    scope: 'global',
    scopeLabel: 'Mapa-múndi',
    startYear: 1900,
    endYear: 2026,
    eraLabel: 'Bela Época → Era Contemporânea',
    defaultCountry: 'BR',
    bounds: null,
    featuredCountries: ['UK', 'FR', 'DE', 'RU', 'US', 'JP', 'CN', 'BR', 'AH', 'IT', 'TR'],
    description:
      'Conduza sua nação da Bela Época até o mundo multipolar de 2026. Todo o globo está aberto, com evolução gradual de fábricas, infraestrutura, unidades, guerras canônicas e eventos históricos.',
    highlights: [
      '126 anos de progressão histórica completa',
      'Fábricas, fortes e unidades desbloqueados conforme a época',
      'Guerras canônicas e cadeia de eventos globais'
    ]
  },
  {
    id: 'coldwar_1950',
    title: 'Cortina de Ferro',
    subtitle: '1950–2026 · Mundo Completo',
    scope: 'global',
    scopeLabel: 'Mapa-múndi',
    startYear: 1950,
    endYear: 2026,
    eraLabel: 'Guerra Fria → Era Contemporânea',
    defaultCountry: 'US',
    bounds: null,
    featuredCountries: ['US', 'RU', 'CN', 'UK', 'FR', 'DE', 'JP', 'BR', 'IN', 'VN'],
    description:
      'Inicie na polarização entre superpotências, descolonização da Ásia e África, corrida nuclear e transição para a globalização até 2026.',
    highlights: [
      '76 anos de disputa geopolítica e tecnológica',
      'Jatos supersônicos, submarinos nucleares e MLRS',
      'Guerra da Indochina ativa e crise da Coreia'
    ]
  },
  {
    id: 'europe_1914',
    title: 'Europa em Chamas',
    subtitle: '1914+ · Teatro Europeu',
    scope: 'theater',
    scopeLabel: 'Teatro Regional',
    startYear: 1914,
    endYear: 1945,
    eraLabel: 'A Grande Guerra (1914)',
    defaultCountry: 'FR',
    // [minLon, minLat, maxLon, maxLat] — inclui Islândia, Canárias, Norte da África, Otomano e Rússia Europeia
    bounds: [-26, 20, 56, 72],
    featuredCountries: ['FR', 'UK', 'DE', 'AH', 'RU', 'TR', 'IT', 'RS', 'BE', 'ES'],
    description:
      'Mapa recortado da Europa, Norte da África e Oriente Médio (estilo Supremacy 1914). Comece diretamente no estopim da Primeira Guerra Mundial com frentes fortificadas, trincheiras e alianças ativas.',
    highlights: [
      'Recorte focado na Europa e fronteiras participantes',
      'Grande Guerra já ativa: Entente vs Potências Centrais',
      'Fortes, trincheiras, couraçados e primeiros tanques (1917)'
    ]
  },
  {
    id: 'pacific_1936',
    title: 'Guerra no Pacífico e Ásia',
    subtitle: '1936+ · Teatro Asiático',
    scope: 'theater',
    scopeLabel: 'Teatro Regional',
    startYear: 1936,
    endYear: 1965,
    eraLabel: 'Era Mundial (1936)',
    defaultCountry: 'JP',
    // Inclui Índia Oriental, China, Japão, Coreia, Indochina, Austrália, Nova Zelândia e ilhas do Pacífico
    bounds: [66, -49, 180, 62],
    featuredCountries: ['JP', 'CN', 'US', 'RU', 'UK', 'FR', 'NL', 'AU', 'TH'],
    description:
      'Teatro focado no Leste Asiático, Sudeste Asiático e Pacífico. Dispute ilhas, rotas navais e centros industriais com a Segunda Guerra Sino-Japonesa em andamento.',
    highlights: [
      'Frentes navais, porta-aviões e aviação da Era Mundial',
      'Conflito Sino-Japonês ativo desde o primeiro dia',
      'Apenas nações e territórios do Pacífico/Ásia ativos'
    ]
  },
  {
    id: 'south_america_1900',
    title: 'Conquista da América do Sul',
    subtitle: '1900+ · Teatro Sul-Americano',
    scope: 'theater',
    scopeLabel: 'Teatro Regional',
    startYear: 1900,
    endYear: 2026,
    eraLabel: 'Bela Época (1900)',
    defaultCountry: 'BR',
    bounds: [-84, -57, -33, 14],
    featuredCountries: ['BR', 'AR', 'CL', 'PE', 'CO', 'VE', 'UY', 'PY', 'BO', 'EC'],
    description:
      'Cenário ágil e intenso focado exclusivamente na América do Sul desde 1900. Ideal para expandir ferrovias, industrializar províncias e disputar a hegemonia continental.',
    highlights: [
      'Partida rápida com 88 províncias sul-americanas',
      'Indústria e forças militares limitadas à Bela Época',
      'Progressão aberta de 1900 até 2026'
    ]
  },
  {
    id: 'eastern_europe_2026',
    title: 'Frente do Leste Europeu',
    subtitle: '2026+ · Teatro Contemporâneo',
    scope: 'theater',
    scopeLabel: 'Teatro Regional',
    startYear: 2026,
    endYear: 2050,
    eraLabel: 'Era Contemporânea (2026)',
    defaultCountry: 'UA',
    // Europa completa, Ucrânia, Rússia Ocidental, Turquia, Cáucaso e Mediterrâneo
    bounds: [-13, 33, 64, 72],
    featuredCountries: ['UA', 'RU', 'PL', 'DE', 'FR', 'UK', 'TR', 'SE', 'FI', 'IT'],
    description:
      'Teatro europeu moderno centrado no conflito Russo-Ucraniano. Infraestrutura digital, fortificações modernas, mísseis MLRS, caças stealth e fragatas contemporâneas.',
    highlights: [
      'Conflito Russo-Ucraniano ativo com fronteiras fortificadas',
      'Todas as tecnologias, fábricas e unidades modernas',
      'Câmera e diplomacia restritas ao teatro europeu'
    ]
  }
];

export const CAMPAIGN_MAP = Object.fromEntries(CAMPAIGNS.map((c) => [c.id, c]));

export function getCampaignById(id) {
  return CAMPAIGN_MAP[id] || CAMPAIGNS[0];
}

export function isProvinceInCampaign(prov, campaign) {
  if (!campaign || campaign.scope !== 'theater' || !Array.isArray(campaign.bounds)) {
    return true;
  }
  const [minLon, minLat, maxLon, maxLat] = campaign.bounds;
  const lon = prov?.center?.[0];
  const lat = prov?.center?.[1];
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return true;

  // Considera inclusão por centro OU sobreposição substancial dentro do teatro
  if (lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat) return true;

  // Evita excluir ilhas/territórios costeiros cujo polígono fica majoritariamente dentro do quadro,
  // ignorando províncias trans-oceânicas / antimeridiano muito largas (> 40°).
  const bbox = prov?.bbox;
  if (Array.isArray(bbox) && bbox.length === 4) {
    const spanLon = bbox[2] - bbox[0];
    const spanLat = bbox[3] - bbox[1];
    if (spanLon > 0 && spanLon <= 35 && spanLat > 0 && spanLat <= 30) {
      const ix0 = Math.max(bbox[0], minLon);
      const iy0 = Math.max(bbox[1], minLat);
      const ix1 = Math.min(bbox[2], maxLon);
      const iy1 = Math.min(bbox[3], maxLat);
      if (ix1 > ix0 && iy1 > iy0) {
        const overlapRatio = ((ix1 - ix0) * (iy1 - iy0)) / Math.max(0.01, spanLon * spanLat);
        if (overlapRatio >= 0.45) return true;
      }
    }
  }
  return false;
}

export function getCampaignSnapshot(campaign) {
  const c = getCampaignById(campaign?.id || campaign);
  return {
    id: c.id,
    title: c.title,
    subtitle: c.subtitle,
    scope: c.scope,
    scopeLabel: c.scopeLabel,
    startYear: c.startYear,
    endYear: c.endYear,
    eraLabel: c.eraLabel,
    bounds: c.bounds ? [...c.bounds] : null
  };
}
