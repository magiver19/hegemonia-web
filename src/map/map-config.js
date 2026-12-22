import { RESOURCES, RAW_RESOURCES } from '../data/resources.js';
import { CULTURES, RELIGIONS } from '../data/cultures_religions.js';
import { CONTINENTS } from '../data/continents.js';

const STORAGE_KEY = 'hegemonia_map_config_v1';

export const MAP_MODES = [
  {
    id: 'political',
    label: 'Político',
    desc: 'Soberania nacional, impérios e fronteiras internacionais.',
    palettes: [
      { id: 'google_dark', label: 'Google Maps Noturno' },
      { id: 'google_light', label: 'Google Maps Claro' },
      { id: 'classic', label: 'Cartográfica Clássica' },
      { id: 'contrast', label: 'Alto Contraste' }
    ],
    filterType: 'continent'
  },
  {
    id: 'biome',
    label: 'Biomas',
    desc: 'Mapa físico completo com relevo sombreado (hillshade), cordilheiras, matas, desertos, estepes, savanas, gelo e pântanos.',
    palettes: [
      { id: 'physical', label: 'Atlas Físico Natural' },
      { id: 'vivid_relief', label: 'Relevo Topográfico Acentuado' },
      { id: 'hypsometric', label: 'Hipsométrico (Altitude)' }
    ],
    filterType: 'biome'
  },
  {
    id: 'economic',
    label: 'Econômico',
    desc: 'Riqueza provincial, desenvolvimento e renda per capita.',
    palettes: [
      { id: 'emerald_gold', label: 'Ouro & Esmeralda', stops: ['#233142', '#3B7A57', '#7BB661', '#E3B23C'] },
      { id: 'teal_amber', label: 'Azul-Petróleo & Âmbar', stops: ['#1C2B3A', '#2B6E8C', '#48A9A6', '#F4C95D'] },
      { id: 'mono_brass', label: 'Latão Monocromático', stops: ['#1A202C', '#4A5568', '#9C7A3C', '#F4D58D'] }
    ],
    filterType: 'continent'
  },
  {
    id: 'industrial',
    label: 'Industrial',
    desc: 'Concentração de fábricas e força de trabalho operária.',
    palettes: [
      { id: 'forge', label: 'Forja e Aço', stops: ['#1F2937', '#4B5563', '#B45309', '#F59E0B'] },
      { id: 'cobalt', label: 'Cobalto Industrial', stops: ['#1E293B', '#334155', '#2563EB', '#60A5FA'] },
      { id: 'crimson', label: 'Vapor e Carvão', stops: ['#18181B', '#52525B', '#991B1B', '#EF4444'] }
    ],
    filterType: 'continent'
  },
  {
    id: 'resources',
    label: 'Recursos',
    desc: 'Petróleo, carvão, ferro, terras raras e matérias-primas.',
    palettes: [
      { id: 'classic', label: 'Cores dos Recursos' },
      { id: 'vivid', label: 'Alto Contraste Mineral' }
    ],
    filterType: 'resource'
  },
  {
    id: 'military',
    label: 'Militar',
    desc: 'Presença e concentração de tropas terrestres e guarnições.',
    palettes: [
      { id: 'crimson_alert', label: 'Prontidão Carmesim', stops: ['#1E293B', '#475569', '#B91C1C', '#F87171'] },
      { id: 'olive_brass', label: 'Oliva Tático', stops: ['#1E293B', '#3F4E4F', '#6B8E23', '#EAB308'] }
    ],
    filterType: 'continent'
  },
  {
    id: 'population',
    label: 'Populacional',
    desc: 'Densidade e distribuição demográfica por estado.',
    palettes: [
      { id: 'heat', label: 'Termográfica', stops: ['#1E2D3D', '#3B6E8C', '#D97706', '#DC2626'] },
      { id: 'plum_gold', label: 'Ametista & Ouro', stops: ['#1E1B2E', '#5B4B8A', '#C06C84', '#F8B195'] }
    ],
    filterType: 'continent'
  },
  {
    id: 'cultural',
    label: 'Cultural',
    desc: 'Distribuição dos grandes grupos culturais e linguísticos.',
    palettes: [
      { id: 'classic', label: 'Etnográfica Clássica' },
      { id: 'contrast', label: 'Contraste Regional' }
    ],
    filterType: 'culture'
  },
  {
    id: 'religious',
    label: 'Religioso',
    desc: 'Distribuição das principais tradições religiosas.',
    palettes: [
      { id: 'classic', label: 'Confessional Clássica' },
      { id: 'contrast', label: 'Alto Contraste' }
    ],
    filterType: 'religion'
  },
  {
    id: 'diplomatic',
    label: 'Diplomático',
    desc: 'Alianças, pactos, comércio, guerras e blocos políticos.',
    palettes: [
      { id: 'classic', label: 'Blocos Padrão' },
      { id: 'colorblind', label: 'Daltônico Seguro (Azul/Laranja)' }
    ],
    filterType: 'diplomacy'
  },
  {
    id: 'administrative',
    label: 'Administrativo',
    desc: 'Eficiência administrativa provincial, burocracia, capitais e infraestrutura.',
    palettes: [
      { id: 'efficiency', label: 'Eficiência Administrativa', stops: ['#7F1D1D', '#B45309', '#CA8A04', '#65A30D', '#166534'] },
      { id: 'atlas', label: 'Divisão Estadual' },
      { id: 'google_light', label: 'Google Maps Claro' },
      { id: 'infra', label: 'Nível de Infraestrutura', stops: ['#24303F', '#3E5C76', '#748CAB', '#D4A44A'] }
    ],
    filterType: 'continent'
  }
];

export const MAP_MODE_MAP = Object.fromEntries(MAP_MODES.map((m) => [m.id, m]));

const LEGACY_MODE_ALIASES = {
  states: 'administrative',
  continent: 'political',
  diplomacy: 'diplomatic',
  terrain: 'biome',
  relief: 'biome',
  biomas: 'biome'
};

export function normalizeModeId(modeId) {
  const mapped = LEGACY_MODE_ALIASES[modeId] || modeId;
  return MAP_MODE_MAP[mapped] ? mapped : 'political';
}

export function createDefaultMapConfig() {
  const modeSettings = {};
  for (const m of MAP_MODES) {
    modeSettings[m.id] = {
      paletteId: m.palettes[0].id,
      subFilter: 'ALL'
    };
  }
  return {
    activeMode: 'political',
    modeSettings,
    layers: {
      terrainRelief: true,
      nationalBorders: true,
      provincialBorders: true,
      fixedRoutes: true,
      strategicIcons: true,
      clusterIcons: true,
      labels: true,
      iconKinds: {
        capital: true,
        army: true,
        factory: true,
        resource: true,
        infra: true
      }
    }
  };
}

export function loadMapConfig() {
  const def = createDefaultMapConfig();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    return {
      ...def,
      ...parsed,
      activeMode: normalizeModeId(parsed.activeMode),
      modeSettings: { ...def.modeSettings, ...(parsed.modeSettings || {}) },
      layers: {
        ...def.layers,
        ...(parsed.layers || {}),
        iconKinds: { ...def.layers.iconKinds, ...(parsed.layers?.iconKinds || {}) }
      }
    };
  } catch {
    return def;
  }
}

export function saveMapConfig(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export function interpolateColorStops(stops, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const c0 = parseInt(stops[idx].slice(1), 16);
  const c1 = parseInt(stops[idx + 1].slice(1), 16);
  const r = Math.round(((c0 >> 16) & 255) * (1 - frac) + ((c1 >> 16) & 255) * frac);
  const g = Math.round(((c0 >> 8) & 255) * (1 - frac) + ((c1 >> 8) & 255) * frac);
  const b = Math.round((c0 & 255) * (1 - frac) + (c1 & 255) * frac);
  return `rgb(${r},${g},${b})`;
}

export function getSubFilterOptions(modeId) {
  const mode = MAP_MODE_MAP[modeId];
  if (!mode) return [];
  if (mode.filterType === 'continent') {
    return [
      { id: 'ALL', label: 'Todos os Continentes' },
      ...CONTINENTS.map((c) => ({ id: c.id, label: c.name }))
    ];
  }
  if (mode.filterType === 'resource') {
    return [
      { id: 'ALL', label: 'Todos os Recursos' },
      ...RAW_RESOURCES.map((r) => ({ id: r.id, label: r.name }))
    ];
  }
  if (mode.filterType === 'culture') {
    return [
      { id: 'ALL', label: 'Todas as Culturas' },
      ...Object.values(CULTURES).map((c) => ({ id: c.id, label: c.name }))
    ];
  }
  if (mode.filterType === 'religion') {
    return [
      { id: 'ALL', label: 'Todas as Religiões' },
      ...Object.values(RELIGIONS).map((r) => ({ id: r.id, label: r.name }))
    ];
  }
  if (mode.filterType === 'diplomacy') {
    return [
      { id: 'ALL', label: 'Todas as Relações' },
      { id: 'ALLIES', label: 'Apenas Aliados e Pactos' },
      { id: 'TRADE', label: 'Parceiros Comerciais' },
      { id: 'WARS', label: 'Guerras e Embargos' }
    ];
  }
  if (mode.filterType === 'biome') {
    return [
      { id: 'ALL', label: 'Todos os Biomas' },
      { id: 'mountain', label: 'Montanhas / Cordilheiras' },
      { id: 'hills', label: 'Colinas / Planaltos' },
      { id: 'forest', label: 'Florestas / Taiga' },
      { id: 'jungle', label: 'Selva Tropical' },
      { id: 'savanna', label: 'Savana / Cerrado' },
      { id: 'steppe', label: 'Estepe / Semiárido' },
      { id: 'desert', label: 'Deserto / Árido' },
      { id: 'tundra', label: 'Tundra / Gelo' },
      { id: 'marsh', label: 'Pântano / Alagado' },
      { id: 'plains', label: 'Planícies / Campos' },
      { id: 'urban', label: 'Áreas Urbanas' }
    ];
  }
  return [];
}

export function getLegendItems(modeId, config) {
  const safeId = normalizeModeId(modeId);
  const mode = MAP_MODE_MAP[safeId] || MAP_MODE_MAP.political;
  const setting = config.modeSettings[safeId] || { paletteId: mode.palettes[0].id };
  const pal = mode.palettes.find((p) => p.id === setting.paletteId) || mode.palettes[0];

  if (pal.stops) {
    const labels =
      modeId === 'administrative' && setting.paletteId === 'efficiency'
        ? ['0–20%', '20–40%', '40–60%', '60–80%', '80–100%']
        : modeId === 'economic'
        ? ['Baixa', 'Média', 'Próspera', 'Alta Renda']
        : modeId === 'industrial'
          ? ['Agrária', 'Inicial', 'Manufatureira', 'Polo Industrial']
          : modeId === 'military'
            ? ['Mínima', 'Guarnição', 'Mobilizada', 'Concentração Alta']
            : modeId === 'population'
              ? ['Esparsa (<500k)', 'Moderada', 'Densa', 'Metrópole (>20M)']
              : ['Nível 1', 'Nível 2', 'Nível 3–4', 'Nível 5'];
    return pal.stops.map((color, idx) => ({ color, label: labels[idx] || '' }));
  }

  if (modeId === 'political') {
    return [
      { color: '#D4A44A', label: 'País Selecionado / Jogador' },
      { color: '#4E7A9E', label: 'Demais Estados Soberanos' },
      { color: '#070C14', label: 'Fronteira Nacional (linha espessa)' },
      { color: '#4A5A70', label: 'Divisão Estadual (linha tracejada)' }
    ];
  }

  if (modeId === 'administrative') {
    return [
      { color: '#7F1D1D', label: 'Eficiência muito baixa (0–20%)' },
      { color: '#B45309', label: 'Eficiência baixa (20–40%)' },
      { color: '#CA8A04', label: 'Eficiência média (40–60%)' },
      { color: '#65A30D', label: 'Eficiência alta (60–80%)' },
      { color: '#166534', label: 'Eficiência muito alta (80–100%)' },
      { color: '#587898', label: 'Estados / Províncias Distintas' },
      { color: '#F4E3BC', label: 'Capital Administrativa (★)' },
      { color: '#070C14', label: 'Fronteira Nacional' }
    ];
  }

  if (modeId === 'resources') {
    return RAW_RESOURCES.map((r) => ({ color: r.color, label: r.short }));
  }

  if (modeId === 'cultural') {
    return Object.values(CULTURES)
      .slice(0, 10)
      .map((c) => ({ color: c.color, label: c.name }));
  }

  if (modeId === 'religious') {
    return Object.values(RELIGIONS).map((r) => ({ color: r.color, label: r.name }));
  }

  if (modeId === 'diplomatic') {
    const cb = setting.paletteId === 'colorblind';
    return [
      { color: '#D4A44A', label: 'País em Foco' },
      { color: cb ? '#2563EB' : '#2E9E6B', label: 'Aliança / Pacto Defensivo' },
      { color: cb ? '#38BDF8' : '#4E8CA8', label: 'Acordo Comercial / Amigável' },
      { color: cb ? '#F97316' : '#C94A4A', label: 'Em Guerra / Hostilidade' },
      { color: '#2C3847', label: 'Neutro' }
    ];
  }

  if (modeId === 'biome') {
    if (setting.paletteId === 'hypsometric') {
      return [
        { color: '#6F9965', label: 'Planícies baixas (0–200m)' },
        { color: '#B4B96E', label: 'Terras médias (200–600m)' },
        { color: '#C6975B', label: 'Planaltos e colinas (600–1500m)' },
        { color: '#8F6041', label: 'Cordilheiras (1500–3500m)' },
        { color: '#E8EFF5', label: 'Cumes nevados / Gelo (>3500m)' }
      ];
    }
    return [
      { color: '#245E37', label: 'Selva Tropical' },
      { color: '#3F6F42', label: 'Floresta / Taiga' },
      { color: '#7D9B59', label: 'Planícies / Campos' },
      { color: '#A9A254', label: 'Savana / Cerrado' },
      { color: '#B59B69', label: 'Estepe / Semiárido' },
      { color: '#D3B277', label: 'Deserto / Dunas' },
      { color: '#4E7969', label: 'Pântano / Alagado' },
      { color: '#8F7A5B', label: 'Colinas / Planalto' },
      { color: '#7A6F67', label: 'Montanha / Cordilheira' },
      { color: '#DCE8F2', label: 'Tundra / Gelo / Neve' },
      { color: '#8B8782', label: 'Área Urbana' }
    ];
  }

  return [];
}
