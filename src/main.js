import { registerSW } from 'virtual:pwa-register';
import { buildInitialWorldState, seedInitialUnits } from './engine/world-builder.js';
import { ALL_PROVINCES } from './data/provinces/index.js';
import {
  UNIT_DOMAINS,
  formatUnitStrength,
  getUnitMoraleColor,
  isUnitMixedFormation,
  getUnitPureCategory,
  getUnitDisplayName
} from './data/units.js';
import { isUnitRecovering, getMoraleOffenseMult } from './engine/combat-engine.js';
import { isAtProvinceCenter } from './engine/unit-routing.js';
import { applyTickDeltaToState } from './engine/tick-sync.js';
import {
  loadWorldState,
  getActiveSaveMeta,
  saveWorldState,
  saveNamedSlot,
  listNamedSlots,
  loadNamedSlot,
  deleteNamedSlot
} from './db/indexeddb.js';
import { WorldMapCanvas } from './map/world-map.js';
import { loadMapConfig, saveMapConfig, normalizeModeId } from './map/map-config.js';
import { CONTINENT_MAP } from './data/continents.js';
import { RESOURCE_MAP } from './data/resources.js';
import { getActiveResourceId } from './map/resource-poles.js';
import { getCampaignById } from './data/campaigns.js';
import { getCountryFlag } from './data/countries.js';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import {
  renderMenuHubTab,
  renderProvinceTab,
  renderGovernmentTab,
  renderStatesTab,
  renderPopulationTab,
  renderNewspaperTab,
  renderArmyTab,
  renderDecisionsTab,
  renderReformsTab,
  renderClimateTab,
  renderEconomyTab,
  renderInfrastructureTab,
  renderDiplomacyTab,
  renderCountryDiplomacyTab,
  renderArchiveTab,
  renderCampaignModal,
  renderMapLegendPanel,
  renderBattleInspector,
  renderUnitDetailsModal,
  renderHistoricalEventModal,
  renderWarsTab,
  renderReportsTab,
  renderCampaignStartScreen
} from './ui/panels.js';

const MONTHS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const mapConfig = loadMapConfig();

const TAB_TITLES = {
  menu: 'Menu',
  province: 'Província',
  government: 'Governo',
  diplomacy: 'Diplomacia',
  country_diplo: 'Painel Diplomático',
  states: 'Estados',
  population: 'População',
  newspaper: 'Jornal',
  army: 'Exército',
  decisions: 'Decisões',
  reforms: 'Reformas',
  climate: 'Clima',
  economy: 'Economia',
  infrastructure: 'Infraestrutura',
  archive: 'Arquivo',
  wars: 'Guerras',
  reports: 'Relatórios'
};

const PROV_SUBTAB_LABELS = {
  resumo: 'Resumo',
  economia: 'Produção e impostos',
  populacao: 'População e estratos'
};

const ECONOMY_SUBTAB_LABELS = {
  resumo: 'Resumo',
  mercado: 'Mercado',
  materia_prima: 'Matéria-prima',
  produtos_finais: 'Produtos Finais'
};

const INFRA_SUBTAB_LABELS = {
  fila: 'Fila de Obras',
  portos: 'Portos',
  fortes: 'Fortes',
  quarteis: 'Quartéis',
  ferrovias: 'Ferrovias',
  fabricas: 'Fábricas'
};

const ARMY_SUBTAB_LABELS = {
  contingente: 'Contingente',
  batalhas: 'Batalhas',
  recrutamento: 'Recrutamento',
  estatisticas: 'Orçamento e Estat.'
};

const GOV_SUBTAB_LABELS = {
  visao: 'Visão Geral',
  gabinete: 'Gabinete & Focos',
  regime: 'Regime & Império'
};

const POP_SUBTAB_LABELS = {
  resumo: 'Resumo',
  pobre: 'Classe Baixa',
  media: 'Classe Média',
  rica: 'Elite',
  imperial: 'Corte'
};

const ARCHIVE_SUBTAB_LABELS = {
  saves: 'Salvamentos',
  mundo: 'Mundo',
  cronica: 'Crônica'
};

const NEWS_SUBTAB_LABELS = {
  despachos: 'Despachos',
  potencias: 'Potências'
};

const CLIMATE_SUBTAB_LABELS = {
  estados: 'Seus Estados',
  referencia: 'Referência Global'
};

const WARS_SUBTAB_LABELS = {
  ativas: 'Guerras Ativas',
  historico: 'Histórico'
};

const REPORTS_SUBTAB_LABELS = {
  global_paises: 'Global · Países',
  global_provincias: 'Global · Províncias',
  individual: 'Relatório Individual'
};

const uiState = {
  activeTab: 'menu',
  navStack: [],
  economySubTab: 'resumo',
  marketSubTab: 'internal',
  infraSubTab: 'fila',
  infraDetail: null,
  infraFactoryFilter: 'all',
  infraSearch: '',
  govSubTab: 'visao',
  popSubTab: 'resumo',
  climateSubTab: 'estados',
  newsSubTab: 'despachos',
  archiveSubTab: 'saves',
  warsSubTab: 'ativas',
  reportsSubTab: 'global_paises',
  reportsSearch: '',
  reportsContinent: 'ALL',
  reportsProvScope: 'all',
  reportsTerrain: 'ALL',
  reportCountryId: null,
  statesSearch: '',
  statesFilter: 'all',
  decisionsFilter: 'all',
  campaignScreenMode: 'choice',
  activeSaveMeta: null,
  sheetOpen: false,
  selectedProvIdx: null,
  selectedIcon: null,
  provinceSubTab: 'resumo',
  legendOpen: false,
  isPlaying: false,
  speedMs: 3000,
  diploContinent: 'ALL',
  diploStatus: 'ALL',
  diploSearch: '',
  diploFocusCountryId: null,
  diploActionCat: 'aproximar',
  selectedUnitId: null,
  selectedUnitIds: [],
  moveOrderUnitId: null,
  moveOrderUnitIds: [],
  activeUnitModalId: null,
  selectedBattleId: null,
  armySubTab: 'contingente',
  armyDomainFilter: 'all',
  recruitProvIdx: null,
  recruitPickerOpen: false,
  recruitProvSearch: '',
  lastQueuedProjectId: null,
  saveSlots: [],
  swReady: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  deferredInstallPrompt: null,
  isIOS: /iphone|ipad|ipod/.test((navigator.userAgent || '').toLowerCase()),
  isStandalone:
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true,
  peaceDrafts: {},
  selectedCampaignId: 'grand_1900',
  selectedCampaignCountryId: 'BR',
  missionTrackerOpen: true,
  missionTrackerTab: 'missions',
  missionFocusId: null,
  missionHistory: [],
  missionSnapshot: ''
};

let liveState = null;
let simTimer = null;
let workerBusy = false;
let lastPanelRenderMs = 0;
let queuedHighlightTimer = null;
let dbSyncTimer = null;
let lastDbSyncMs = 0;
const DB_AUTOSAVE_INTERVAL_MS = 35000;
const toastedBattleIds = new Set();
const MAX_TOASTED_BATTLE_IDS = 200;
let activeEventModalId = null;

function rememberToastedBattle(id) {
  if (!id) return;
  toastedBattleIds.add(id);
  if (toastedBattleIds.size > MAX_TOASTED_BATTLE_IDS) {
    const excess = toastedBattleIds.size - Math.floor(MAX_TOASTED_BATTLE_IDS / 2);
    let removed = 0;
    for (const k of toastedBattleIds) {
      toastedBattleIds.delete(k);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

const simWorker = new Worker(new URL('./workers/sim.worker.js', import.meta.url), { type: 'module' });
const economyWorker = new Worker(new URL('./workers/economy.worker.js', import.meta.url), { type: 'module' });
let liveSyncEpoch = 0;
let hasDirectDbChannel = false;
if (typeof MessageChannel !== 'undefined') {
  const dbChannel = new MessageChannel();
  simWorker.postMessage({ type: 'SET_DB_PORT', port: dbChannel.port1 }, [dbChannel.port1]);
  economyWorker.postMessage({ type: 'SET_DB_PORT', port: dbChannel.port2 }, [dbChannel.port2]);
  hasDirectDbChannel = true;
}

// DOM refs
const elCanvas = document.getElementById('world-canvas');
const elPlayerSwatch = document.getElementById('player-swatch');
const elPlayerName = document.getElementById('player-name');
const elPlayBtn = document.getElementById('btn-play-pause');
const elPlayIcon = document.getElementById('play-icon');
const elDateDisplay = document.getElementById('date-display');
const elTreasuryVal = document.getElementById('treasury-value');
const elTreasuryDelta = document.getElementById('treasury-delta');
const elTreasuryReadout = document.getElementById('treasury-readout');
const elMissionTracker = document.getElementById('mission-tracker');
const elMissionTrackerList = document.getElementById('mission-tracker-list');
const elMissionTrackerCount = document.getElementById('mission-tracker-count');
const elMissionTrackerToggle = document.getElementById('mission-tracker-toggle');
const elMissionTrackerCollapse = document.getElementById('mission-tracker-collapse');
const elMissionTrackerTabs = document.getElementById('mission-tracker-tabs');
const elPanel = document.getElementById('inspector-panel');
const elPanelBackBtn = document.getElementById('btn-panel-back');
const elPanelHeaderTitle = document.getElementById('panel-header-title');
const elPanelBreadcrumb = document.getElementById('panel-breadcrumb');
const elPanelBody = document.getElementById('panel-body');
const elTooltip = document.getElementById('map-tooltip');
const elToastRegion = document.getElementById('toast-region');
const elInstallBtn = document.getElementById('btn-install-pwa');
const elModalBackdrop = document.getElementById('modal-backdrop');
const elModalTitle = document.getElementById('modal-title');
const elModalBody = document.getElementById('modal-body');
const elCampScreen = document.getElementById('campaign-start-screen');
const elCampBody = document.getElementById('campaign-start-body');
const elLegendToggle = document.getElementById('btn-legend-toggle');
const elLegendPanel = document.getElementById('map-legend-panel');
const elHudCoords = document.getElementById('hud-coords');
const elHudScaleLabel = document.getElementById('hud-scale-label');
const elHudScaleBar = document.getElementById('hud-scale-bar');
const elMoveOrderBanner = document.getElementById('move-order-banner');
const elMoveOrderDot = document.getElementById('move-order-dot');
const elMoveOrderTitle = document.getElementById('move-order-title');
const elMoveOrderText = document.getElementById('move-order-text');
const elStopUnitMoveBtn = document.getElementById('btn-stop-unit-move');
const elRetreatUnitBtn = document.getElementById('btn-retreat-unit');
const elInspectUnitBtn = document.getElementById('btn-inspect-unit');
const elCancelMoveOrderBtn = document.getElementById('btn-cancel-move-order');
const elBattlePanel = document.getElementById('battle-panel');

function formatGeoCoord(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return '0.00° N, 0.00° L';
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'L' : 'O';
  return `${Math.abs(lat).toFixed(2)}° ${ns}, ${Math.abs(lon).toFixed(2)}° ${ew}`;
}

function updateScaleHud(metrics) {
  if (!metrics) return;
  if (elHudCoords && Number.isFinite(metrics.lon) && Number.isFinite(metrics.lat)) {
    elHudCoords.textContent = formatGeoCoord(metrics.lon, metrics.lat);
  }
  if (elHudScaleLabel && elHudScaleBar && metrics.kmPerPx > 0) {
    const rawKm = metrics.kmPerPx * 64;
    const steps = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5];
    const niceKm = steps.find((s) => s <= rawKm) || 5;
    const pxW = Math.max(28, Math.min(96, Math.round(niceKm / metrics.kmPerPx)));
    elHudScaleLabel.textContent = `${niceKm} km`;
    elHudScaleBar.style.width = `${pxW}px`;
  }
}

function showToast(msg) {
  const item = document.createElement('div');
  item.className = 'toast-item';
  item.textContent = msg;
  elToastRegion.appendChild(item);
  setTimeout(() => {
    item.remove();
  }, 3200);
}

let activeInfoTrigger = null;
let elInfoBalloonLayer = null;

function closeInfoBalloon() {
  if (activeInfoTrigger) {
    activeInfoTrigger.setAttribute('aria-expanded', 'false');
    activeInfoTrigger = null;
  }
  if (elInfoBalloonLayer) {
    elInfoBalloonLayer.remove();
    elInfoBalloonLayer = null;
  }
}

function parseSemanticLine(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  let tone = '';
  let body = text;
  if (body.startsWith('+ ')) {
    tone = 'is-pos';
    body = body.slice(2);
  } else if (body.startsWith('- ')) {
    tone = 'is-neg';
    body = body.slice(2);
  } else if (body.startsWith('! ')) {
    tone = 'is-warn';
    body = body.slice(2);
  }
  const sepIdx = body.indexOf('::');
  if (sepIdx > 0) {
    return {
      isKv: true,
      tone,
      key: body.slice(0, sepIdx).trim(),
      val: body.slice(sepIdx + 2).trim()
    };
  }
  return { isKv: false, tone, text: body };
}

function openInfoBalloon(triggerEl) {
  if (!triggerEl || !triggerEl.dataset?.infoTitle) return;
  if (activeInfoTrigger === triggerEl) {
    closeInfoBalloon();
    return;
  }
  closeInfoBalloon();

  const title = triggerEl.dataset.infoTitle || 'Detalhes';
  const meta = triggerEl.dataset.infoMeta || '';
  const rawBody = triggerEl.dataset.infoBody || '';
  const lines = rawBody.split('\n').map(parseSemanticLine).filter(Boolean);

  const layer = document.createElement('div');
  layer.id = 'info-balloon-layer';
  layer.className = 'info-balloon-layer';
  layer.addEventListener('click', (ev) => {
    if (ev.target === layer) closeInfoBalloon();
  });

  const card = document.createElement('div');
  card.className = 'info-balloon-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', title);

  const head = document.createElement('div');
  head.className = 'info-balloon-head';

  const headCopy = document.createElement('div');
  const titleEl = document.createElement('h4');
  titleEl.className = 'info-balloon-title';
  titleEl.textContent = title;
  headCopy.appendChild(titleEl);
  if (meta) {
    const metaEl = document.createElement('div');
    metaEl.className = 'info-balloon-meta';
    metaEl.textContent = meta;
    headCopy.appendChild(metaEl);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'info-balloon-close';
  closeBtn.setAttribute('aria-label', 'Fechar balão de informação');
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closeInfoBalloon);

  head.appendChild(headCopy);
  head.appendChild(closeBtn);
  card.appendChild(head);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'info-balloon-body';
  for (const item of lines) {
    if (item.isKv) {
      const row = document.createElement('div');
      row.className = 'info-balloon-kv';
      const kSpan = document.createElement('span');
      kSpan.className = 'info-balloon-k';
      kSpan.textContent = item.key;
      const vSpan = document.createElement('span');
      vSpan.className = `info-balloon-v tabular${item.tone ? ` ${item.tone}` : ''}`;
      vSpan.textContent = item.val;
      row.appendChild(kSpan);
      row.appendChild(vSpan);
      bodyEl.appendChild(row);
    } else {
      const p = document.createElement('p');
      p.className = `info-balloon-line${item.tone ? ` ${item.tone}` : ''}`;
      p.textContent = item.text;
      bodyEl.appendChild(p);
    }
  }
  card.appendChild(bodyEl);
  layer.appendChild(card);
  document.body.appendChild(layer);

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const trigRect = triggerEl.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  const margin = 12;

  let left = Math.max(margin, Math.min(vw - cardRect.width - margin, trigRect.left));
  let top = trigRect.bottom + 8;
  if (top + cardRect.height > vh - margin) {
    const above = trigRect.top - cardRect.height - 8;
    if (above >= margin) {
      top = above;
    } else {
      top = Math.max(margin, vh - cardRect.height - margin);
    }
  }
  card.style.left = `${Math.round(left)}px`;
  card.style.top = `${Math.round(top)}px`;

  activeInfoTrigger = triggerEl;
  triggerEl.setAttribute('aria-expanded', 'true');
  elInfoBalloonLayer = layer;
}

const _hudCache = {
  battleHtml: '',
  bannerHidden: true,
  bannerBorder: '',
  dotBg: '',
  dotShadow: '',
  title: '',
  text: '',
  stopHidden: null,
  retreatHidden: null,
  inspectTxt: '',
  topSwatch: '',
  topName: '',
  topTreas: '',
  topDelta: '',
  topDeltaCls: '',
  topDate: '',
  topPlayIcon: '',
  topPressed: '',
  topWarsTxt: '',
  topWarsHidden: null,
  unitModalHtml: '',
  panelHtml: '',
  hoverCoordText: '',
  tooltipVisible: false,
  tooltipKey: ''
};

function clearMoveOrderMode(keepSelectedHighlight = false) {
  uiState.moveOrderUnitId = null;
  uiState.moveOrderUnitIds = [];
  mapRenderer.setMoveOrderUnit(null);
  if (!keepSelectedHighlight) {
    uiState.selectedUnitId = null;
    uiState.selectedUnitIds = [];
    mapRenderer.setSelectedUnit(null);
  }
  if (elMoveOrderBanner && !_hudCache.bannerHidden) {
    _hudCache.bannerHidden = true;
    elMoveOrderBanner.classList.add('is-hidden');
  }
}

function clearBattleSelection() {
  uiState.selectedBattleId = null;
  mapRenderer.setSelectedBattle(null);
  _hudCache.battleHtml = '';
  if (elBattlePanel) {
    elBattlePanel.classList.add('is-hidden');
    elBattlePanel.innerHTML = '';
  }
}

function syncBattlePanel() {
  if (!elBattlePanel) return;
  if (!uiState.selectedBattleId || !liveState) {
    if (_hudCache.battleHtml !== '') {
      _hudCache.battleHtml = '';
    }
    elBattlePanel.classList.add('is-hidden');
    return;
  }
  const html = renderBattleInspector(liveState, uiState.selectedBattleId);
  if (!html) {
    clearBattleSelection();
    return;
  }
  if (html !== _hudCache.battleHtml) {
    _hudCache.battleHtml = html;
    elBattlePanel.innerHTML = html;
  }
  elBattlePanel.classList.remove('is-hidden');
}

function selectBattleOnMap(battleOrId) {
  const id = typeof battleOrId === 'string' ? battleOrId : battleOrId?.id;
  if (!id || !liveState) return;
  const exists = (liveState.battles || []).some((b) => b.id === id);
  if (!exists) {
    clearBattleSelection();
    return;
  }
  uiState.selectedBattleId = id;
  mapRenderer.setSelectedBattle(id);
  syncBattlePanel();
}

function formatUnitStrengthShort(unit) {
  return formatUnitStrength(unit);
}

function syncSelectedUnitBanner() {
  if (!elMoveOrderBanner) return;
  const activeIds = Array.isArray(uiState.moveOrderUnitIds) && uiState.moveOrderUnitIds.length > 0
    ? uiState.moveOrderUnitIds
    : uiState.moveOrderUnitId
      ? [uiState.moveOrderUnitId]
      : [];
  if (activeIds.length === 0 || !liveState) {
    if (!_hudCache.bannerHidden) {
      _hudCache.bannerHidden = true;
      elMoveOrderBanner.classList.add('is-hidden');
    }
    return;
  }
  const units = activeIds
    .map((id) => liveState.units?.find((u) => u && u.id === id))
    .filter((u) => u && u.ownerId === liveState.playerCountryId);

  if (units.length === 0) {
    clearMoveOrderMode();
    return;
  }
  if (units.length !== activeIds.length) {
    uiState.moveOrderUnitIds = units.map((u) => u.id);
    uiState.moveOrderUnitId = units[0].id;
    uiState.selectedUnitIds = [...uiState.moveOrderUnitIds];
    uiState.selectedUnitId = units[0].id;
    mapRenderer.setMoveOrderUnit(uiState.moveOrderUnitIds);
    mapRenderer.setSelectedUnit(uiState.selectedUnitIds);
  }

  const unit = units[0];
  const dom = UNIT_DOMAINS[unit.domain] || UNIT_DOMAINS.land;
  const anyFighting = units.some((u) => Boolean(u.battleId));
  const anyMoving = units.some((u) => Boolean(u.moving) && !u.battleId && !u.retreating && !u.evacuating);
  const accentColor = anyFighting ? '#ef4444' : unit.retreating ? '#f97316' : dom.color;

  if (elMoveOrderDot) {
    if (_hudCache.dotBg !== accentColor) {
      _hudCache.dotBg = accentColor;
      elMoveOrderDot.style.background = accentColor;
    }
    const nextShadow = `0 0 0 3px ${accentColor}40`;
    if (_hudCache.dotShadow !== nextShadow) {
      _hudCache.dotShadow = nextShadow;
      elMoveOrderDot.style.boxShadow = nextShadow;
    }
  }
  if (_hudCache.bannerBorder !== accentColor) {
    _hudCache.bannerBorder = accentColor;
    elMoveOrderBanner.style.borderColor = accentColor;
  }

  let nextTitle = '';
  let nextText = '';
  if (units.length > 1) {
    const year = liveState.year || 1900;
    const pureCat = getUnitPureCategory(unit);
    const catLabel = pureCat ? getUnitDisplayName(pureCat, year) : dom.label;
    const avgMorale = Math.round(units.reduce((s, u) => s + (u.morale ?? 100), 0) / units.length);
    nextTitle = `${units.length}× ${catLabel} selecionadas · Moral média ${avgMorale}%`;
    const marchHint = unit.domain === 'naval'
      ? 'Clique no mar ou porto para enviar a esquadra'
      : unit.domain === 'air'
        ? 'Clique em uma província no alcance para enviar o grupo aéreo'
        : 'Clique no território de destino para marchar em grupo';
    nextText = `${marchHint} · Segure 2s em uma unidade para detalhes`;
  } else {
    const morale = Math.round(unit.morale ?? 100);
    const effPct = Math.round(getMoraleOffenseMult(unit.morale ?? 100, unit.maxMorale || 100) * 100);
    nextTitle = `${unit.name} · ${formatUnitStrengthShort(unit)} · Moral ${morale}%`;
    if (unit.battleId) {
      const b = (liveState.battles || []).find((x) => x.id === unit.battleId);
      const nextStop = unit.resumeOrder?.destName ? ` · Ao vencer → ${unit.resumeOrder.destName}` : '';
      nextText = `⚔ Em combate em ${b?.locationName || 'Frente'} (Dia ${b?.days || 1}) · Eficácia ofensiva ${effPct}%${nextStop}`;
    } else if (unit.retreating) {
      nextText = `↺ Em retirada → ${unit.destName || 'Território próprio'} (${unit.etaDays || 1}d · moral ${morale}% — vulnerável!)`;
    } else if (unit.moving) {
      nextText = `Em trânsito → ${unit.destName || 'Destino'} (${unit.etaDays}d · ${Number(unit.remainingKm || 0).toLocaleString('pt-BR')} km) · Toque em outro destino para redirecionar`;
    } else if (isUnitRecovering(unit, liveState)) {
      nextText = `Recuperando contingente e moral em território próprio · Eficácia ${effPct}%`;
    } else if (unit.domain === 'naval') {
      nextText = 'Clique no mar ou em porto próprio, aliado ou em guerra · Segure 2s para detalhes';
    } else if (unit.domain === 'air') {
      nextText = 'Clique em província própria, aliada ou em guerra no alcance · Segure 2s para detalhes';
    } else {
      nextText = 'Clique em destino para marchar · 2× categoria · Segure 2s para detalhes';
    }
  }

  if (elMoveOrderTitle && _hudCache.title !== nextTitle) {
    _hudCache.title = nextTitle;
    elMoveOrderTitle.textContent = nextTitle;
  }
  if (elMoveOrderText && _hudCache.text !== nextText) {
    _hudCache.text = nextText;
    elMoveOrderText.textContent = nextText;
  }

  const stopHidden = !anyMoving;
  if (elStopUnitMoveBtn && _hudCache.stopHidden !== stopHidden) {
    _hudCache.stopHidden = stopHidden;
    elStopUnitMoveBtn.classList.toggle('is-hidden', stopHidden);
  }
  const retreatHidden = !anyFighting;
  if (elRetreatUnitBtn && _hudCache.retreatHidden !== retreatHidden) {
    _hudCache.retreatHidden = retreatHidden;
    elRetreatUnitBtn.classList.toggle('is-hidden', retreatHidden);
  }
  const inspectTxt = units.length > 1 ? 'Exército' : 'Detalhes';
  if (elInspectUnitBtn && _hudCache.inspectTxt !== inspectTxt) {
    _hudCache.inspectTxt = inspectTxt;
    elInspectUnitBtn.textContent = inspectTxt;
  }
  if (_hudCache.bannerHidden) {
    _hudCache.bannerHidden = false;
    elMoveOrderBanner.classList.remove('is-hidden');
  }
}

function selectUnitOnMap(unitOrIds, shouldClosePanel = false) {
  const rawIds = Array.isArray(unitOrIds) ? unitOrIds : unitOrIds ? [unitOrIds] : [];
  const validUnits = rawIds
    .map((id) => liveState?.units?.find((u) => u && u.id === id))
    .filter((u) => u && u.ownerId === liveState?.playerCountryId);
  if (validUnits.length === 0) return;

  const ids = validUnits.map((u) => u.id);
  uiState.selectedUnitIds = ids;
  uiState.selectedUnitId = ids[0];
  uiState.moveOrderUnitIds = ids;
  uiState.moveOrderUnitId = ids[0];
  mapRenderer.setSelectedUnit(ids);
  mapRenderer.setMoveOrderUnit(ids);
  if (shouldClosePanel) closePanel();
  syncSelectedUnitBanner();
  if (validUnits.length === 1 && validUnits[0].battleId) {
    selectBattleOnMap(validUnits[0].battleId);
  }
}

function selectUnitCategoryOnMap(unit) {
  if (!unit || !liveState || unit.ownerId !== liveState.playerCountryId) return;
  if (isUnitMixedFormation(unit)) {
    selectUnitOnMap([unit.id], false);
    showToast(`${unit.name} é formação mista — seleção dupla mantém apenas esta unidade.`);
    return;
  }
  const cat = getUnitPureCategory(unit);
  if (!cat) {
    selectUnitOnMap([unit.id], false);
    return;
  }
  const matchingIds = (liveState.units || [])
    .filter(
      (u) =>
        u &&
        u.ownerId === liveState.playerCountryId &&
        !isUnitMixedFormation(u) &&
        getUnitPureCategory(u) === cat
    )
    .map((u) => u.id);

  if (matchingIds.length <= 1) {
    selectUnitOnMap([unit.id], false);
    return;
  }
  selectUnitOnMap(matchingIds, false);
  const year = liveState.year || 1900;
  showToast(`${matchingIds.length}× ${getUnitDisplayName(cat, year)} selecionadas para marcha.`);
}

function openUnitModal(unitId) {
  if (!liveState || !unitId) return;
  const u = (liveState.units || []).find((x) => x && x.id === unitId);
  if (!u) return;
  uiState.activeUnitModalId = u.id;
  const owner = liveState.countries?.[u.ownerId];
  openModal(`${u.name} · ${owner?.baseName || u.ownerId}`, renderUnitDetailsModal(liveState, u.id));
}

function startMoveOrderMode(unitId) {
  selectUnitOnMap(unitId, true);
}

if (elCancelMoveOrderBtn) {
  elCancelMoveOrderBtn.addEventListener('click', () => clearMoveOrderMode());
}
if (elStopUnitMoveBtn) {
  elStopUnitMoveBtn.addEventListener('click', () => {
    const ids = uiState.moveOrderUnitIds?.length ? uiState.moveOrderUnitIds : uiState.moveOrderUnitId ? [uiState.moveOrderUnitId] : [];
    if (ids.length === 0) return;
    dispatchWorkerAction({ type: 'CANCEL_UNIT_MOVE', unitIds: ids });
  });
}
if (elRetreatUnitBtn) {
  elRetreatUnitBtn.addEventListener('click', () => {
    const ids = uiState.moveOrderUnitIds?.length ? uiState.moveOrderUnitIds : uiState.moveOrderUnitId ? [uiState.moveOrderUnitId] : [];
    if (ids.length === 0) return;
    dispatchWorkerAction({ type: 'RETREAT_UNIT', unitIds: ids });
  });
}
if (elBattlePanel) {
  elBattlePanel.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn || !liveState) return;
    const action = btn.dataset.action;
    if (action === 'close-battle') {
      clearBattleSelection();
    } else if (action === 'focus-battle') {
      const b = (liveState.battles || []).find((x) => x.id === btn.dataset.battle);
      if (b) mapRenderer.focusLonLat(b.lon, b.lat);
    } else if (action === 'retreat-unit') {
      dispatchWorkerAction({ type: 'RETREAT_UNIT', unitId: btn.dataset.unit });
    } else if (action === 'retreat-battle-all') {
      const bId = btn.dataset.battle;
      const pUnits = (liveState.units || []).filter(
        (u) => u.ownerId === liveState.playerCountryId && u.battleId === bId
      );
      if (pUnits.length === 0 && btn.dataset.unit) {
        dispatchWorkerAction({ type: 'RETREAT_UNIT', unitId: btn.dataset.unit });
      } else if (pUnits.length > 0) {
        dispatchWorkerAction({ type: 'RETREAT_UNIT', unitIds: pUnits.map((u) => u.id) });
      }
    }
  });
}
function armMapSelectionClickGuard() {
  // A seleção acontece no pointerup do canvas e pode abrir um painel antes do
  // click correspondente ser despachado. Impede que esse mesmo gesto acione
  // um botão que apareceu sob o ponteiro após a abertura do painel.
  uiState.suppressPanelClickUntil = performance.now() + 420;
}

function isMapSelectionClickGuarded(event) {
  return event?.detail !== 0 && performance.now() < (uiState.suppressPanelClickUntil || 0);
}

if (elInspectUnitBtn) {
  elInspectUnitBtn.addEventListener('click', () => {
    const activeIds = uiState.moveOrderUnitIds?.length ? uiState.moveOrderUnitIds : uiState.moveOrderUnitId ? [uiState.moveOrderUnitId] : [];
    if (activeIds.length === 1) {
      openUnitModal(activeIds[0]);
      return;
    }
    const unit = liveState?.units?.find((u) => u.id === activeIds[0]);
    if (!unit) return;
    uiState.selectedUnitId = unit.id;
    uiState.selectedUnitIds = activeIds;
    uiState.armySubTab = 'contingente';
    uiState.armyDomainFilter = unit.domain;
    mapRenderer.setSelectedUnit(activeIds);
    openRootPage('army', { subTab: 'contingente' });
  });
}

const mapRenderer = new WorldMapCanvas(elCanvas, {
  onSelectProvince: (provIdx) => {
    armMapSelectionClickGuard();
    uiState.selectedProvIdx = provIdx;
    uiState.selectedIcon = null;
    uiState.provinceSubTab = 'resumo';
    mapRenderer.setSelectedProvince(provIdx, null);
    const p = liveState?.provinces?.[provIdx];
    const ctr = p?.center || ALL_PROVINCES[provIdx]?.center;
    if (elHudCoords && ctr) elHudCoords.textContent = formatGeoCoord(ctr[0], ctr[1]);
    openRootPage('province');
  },
  onSelectIcon: (iconHit) => {
    armMapSelectionClickGuard();

    if (iconHit.kind === 'province-menu') {
      mapRenderer.activeProvinceMenuIdx = iconHit.provIdx;
      mapRenderer.activeProvinceMenuPinned = true;
      mapRenderer.scheduleDraw();
      uiState.selectedProvIdx = iconHit.provIdx;
      uiState.selectedIcon = null;
      mapRenderer.setSelectedProvince(iconHit.provIdx, null);
      return;
    }

    if (iconHit.kind === 'province-menu-option') {
      const optionKind = iconHit.optionKind;
      uiState.selectedProvIdx = iconHit.provIdx;
      uiState.selectedIcon = null;
      mapRenderer.activeProvinceMenuIdx = iconHit.provIdx;
      mapRenderer.activeProvinceMenuPinned = true;
      if (optionKind === 'army') {
        uiState.armySubTab = 'contingente';
        pushPage('army', { subTab: 'contingente' });
      } else if (optionKind === 'resource') {
        uiState.provinceSubTab = 'economia';
        pushPage('province');
      } else {
        const infraSub = optionKind === 'port' ? 'portos' : optionKind === 'barracks' ? 'quarteis' : optionKind === 'factory' ? 'fabricas' : optionKind === 'fort' ? 'fortes' : 'ferrovias';
        uiState.infraSubTab = infraSub;
        uiState.infraDetail = { kind: optionKind, provIdx: iconHit.provIdx, factoryKind: null };
        pushPage('infrastructure', { subTab: infraSub });
      }
      return;
    }

    uiState.selectedProvIdx = iconHit.provIdx;
    uiState.selectedIcon = iconHit;
    if (iconHit.kind === 'army') uiState.provinceSubTab = 'militar';
    else if (iconHit.kind === 'factory' || iconHit.kind === 'resource' || iconHit.kind === 'infra') uiState.provinceSubTab = 'economia';
    else if (iconHit.kind === 'capital') uiState.provinceSubTab = 'contexto';
    else uiState.provinceSubTab = 'resumo';
    mapRenderer.setSelectedProvince(iconHit.provIdx, iconHit.id);
    openRootPage('province');
  },
  onSelectBattle: (battle) => {
    armMapSelectionClickGuard();
    selectBattleOnMap(battle);
  },
  onSelectUnit: (unit) => {
    armMapSelectionClickGuard();
    if (unit.ownerId === liveState?.playerCountryId) {
      if (uiState.moveOrderUnitIds.length === 1 && uiState.moveOrderUnitIds[0] === unit.id) {
        clearMoveOrderMode();
      } else {
        selectUnitOnMap(unit.id, false);
      }
    } else {
      openUnitModal(unit.id);
    }
  },
  onDoubleClickUnit: (unit) => {
    armMapSelectionClickGuard();
    selectUnitCategoryOnMap(unit);
  },
  onInspectUnit: (unit) => {
    armMapSelectionClickGuard();
    openUnitModal(unit.id);
  },
  onOrderMoveDestination: (destProvIdx, unitOrIds, destCoord = null, visualHints = null) => {
    const reqIds = Array.isArray(unitOrIds) ? unitOrIds : unitOrIds ? [unitOrIds] : [];
    const units = reqIds
      .map((id) => liveState?.units?.find((u) => u && u.id === id))
      .filter((u) => u && u.ownerId === liveState?.playerCountryId);
    if (units.length === 0) {
      clearMoveOrderMode();
      return;
    }
    const primary = units[0];
    if (destProvIdx === null || destProvIdx === undefined) {
      const hasNaval = units.some((u) => u.domain === 'naval');
      if (hasNaval) {
        const navalIds = units.filter((u) => u.domain === 'naval').map((u) => u.id);
        dispatchWorkerAction({ type: 'MOVE_UNIT', unitIds: navalIds, destProvIdx: null, destCoord, visualHints });
      } else if (primary.domain === 'land') {
        showToast('Unidades terrestres só podem marchar em terra firme.');
      } else {
        showToast('Unidades aéreas precisam pousar em uma província (própria, aliada ou em guerra).');
      }
      return;
    }
    if (units.length === 1 && destProvIdx === primary.provIdx && !primary.moving && isAtProvinceCenter(primary, destProvIdx, 8)) {
      showToast('A unidade já está nesta província.');
      return;
    }
    dispatchWorkerAction({
      type: 'MOVE_UNIT',
      unitIds: units.map((u) => u.id),
      destProvIdx,
      destCoord,
      visualHints
    });
  },
  onViewChange: (metrics) => {
    updateScaleHud(metrics);
  },
  onHoverProvince: (provIdx, sx, sy, iconHit, lon, lat, unitHit = null, moveHint = null) => {
    if (elHudCoords && Number.isFinite(lon) && Number.isFinite(lat)) {
      const coordText = formatGeoCoord(lon, lat);
      if (coordText !== _hudCache.hoverCoordText) {
        _hudCache.hoverCoordText = coordText;
        elHudCoords.textContent = coordText;
      }
    }
    if ((provIdx === null && !iconHit && !unitHit && !moveHint) || !liveState) {
      if (_hudCache.tooltipVisible) {
        _hudCache.tooltipVisible = false;
        _hudCache.tooltipKey = '';
        elTooltip.classList.add('is-hidden');
      }
      return;
    }

    const tx = Math.min(elCanvas.clientWidth - 260, sx + 14);
    const ty = Math.max(54, sy - 10);
    const posTooltip = () => {
      elTooltip.style.left = '0px';
      elTooltip.style.top = '0px';
      elTooltip.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
      if (!_hudCache.tooltipVisible) {
        _hudCache.tooltipVisible = true;
        elTooltip.classList.remove('is-hidden');
      }
    };

    if (unitHit) {
      const uOwner = liveState.countries[unitHit.ownerId];
      const dom = UNIT_DOMAINS[unitHit.domain] || UNIT_DOMAINS.land;
      const mor = Math.round(unitHit.morale ?? 100);
      const tKey = `u|${unitHit.id}|${mor}|${unitHit.etaDays || 0}|${unitHit.remainingKm || 0}|${unitHit.battleId || ''}|${unitHit.retreating ? 1 : 0}|${moveHint || ''}`;
      if (tKey !== _hudCache.tooltipKey) {
        _hudCache.tooltipKey = tKey;
        elTooltip.textContent = '';
        const line1 = document.createElement('strong');
        line1.textContent = `${unitHit.name} (${dom.label})`;
        const line2 = document.createElement('div');
        line2.style.color = '#a2b1c2';
        line2.textContent = `${uOwner?.baseName || unitHit.ownerId} · ${formatUnitStrengthShort(unitHit)} · Moral ${mor}%`;
        elTooltip.appendChild(line1);
        elTooltip.appendChild(line2);
        const statusLine = document.createElement('div');
        statusLine.style.marginTop = '2px';
        if (unitHit.ownerId !== liveState.playerCountryId) {
          statusLine.style.color = '#fca5a5';
          statusLine.textContent = unitHit.battleId
            ? '⚔ Em combate · Clique para detalhes (use o chão ou botão direito para atacar)'
            : 'Clique para abrir detalhes desta unidade (ataque clicando no território)';
        } else if (unitHit.battleId) {
          statusLine.style.color = '#fca5a5';
          statusLine.textContent = '⚔ Em combate · Segure 2s para detalhes';
        } else if (unitHit.retreating) {
          statusLine.style.color = '#fdba74';
          statusLine.textContent = `↺ Em retirada → ${unitHit.destName || 'Território próprio'} (${unitHit.etaDays || 1}d)`;
        } else if (unitHit.moving) {
          statusLine.style.color = getUnitMoraleColor(mor);
          statusLine.textContent = `Em rota → ${unitHit.destName} (${unitHit.etaDays}d · ${unitHit.remainingKm} km) · Segure 2s: detalhes`;
        } else if (moveHint) {
          statusLine.style.color = moveHint.startsWith('✕') ? '#f87171' : '#f4e3bc';
          statusLine.textContent = moveHint;
        } else {
          statusLine.style.color = '#f4e3bc';
          statusLine.textContent = 'Clique: mover · 2× clique: categoria · Segure 2s: detalhes';
        }
        if (statusLine.textContent) elTooltip.appendChild(statusLine);
      }
      posTooltip();
      return;
    }
    if (provIdx === null && moveHint) {
      const cStr = moveHint.startsWith('⚔') ? 'Combate em andamento' : `Oceano · ${formatGeoCoord(lon, lat)}`;
      const tKey = `o|${cStr}|${moveHint}`;
      if (tKey !== _hudCache.tooltipKey) {
        _hudCache.tooltipKey = tKey;
        elTooltip.textContent = '';
        const line1 = document.createElement('strong');
        line1.textContent = cStr;
        const line2 = document.createElement('div');
        line2.style.color = moveHint.startsWith('✕') ? '#f87171' : moveHint.startsWith('⚔') ? '#fb923c' : '#38bdf8';
        line2.textContent = moveHint;
        elTooltip.appendChild(line1);
        elTooltip.appendChild(line2);
      }
      posTooltip();
      return;
    }
    const p = liveState.provinces[provIdx];
    if (!p) {
      if (_hudCache.tooltipVisible) {
        _hudCache.tooltipVisible = false;
        _hudCache.tooltipKey = '';
        elTooltip.classList.add('is-hidden');
      }
      return;
    }
    const owner = liveState.countries[p.ownerId];
    const cont = CONTINENT_MAP[p.continentId];
    const activeResourceId = getActiveResourceId(p, liveState.year || 1900);
    const rgo = RESOURCE_MAP[activeResourceId];
    const ctr = p.center || ALL_PROVINCES[provIdx]?.center;
    const tKey = `p|${provIdx}|${p.ownerId}|${iconHit?.id || ''}|${moveHint || ''}`;
    if (tKey !== _hudCache.tooltipKey) {
      _hudCache.tooltipKey = tKey;
      elTooltip.textContent = '';
      const line1 = document.createElement('strong');
      line1.textContent = iconHit ? `${iconHit.glyph} ${iconHit.label}` : `${p.name || p.id} · ${owner?.baseName || p.ownerId}`;
      const line2 = document.createElement('div');
      line2.style.color = '#a2b1c2';
      line2.textContent = `${cont?.name || ''} · ${rgo?.short || activeResourceId} · ${formatGeoCoord(ctr?.[0], ctr?.[1])}`;
      elTooltip.appendChild(line1);
      elTooltip.appendChild(line2);
      if (moveHint) {
        const line3 = document.createElement('div');
        line3.style.color = moveHint.startsWith('✕') ? '#f87171' : moveHint.startsWith('⚔') ? '#fb923c' : '#a3e635';
        line3.style.marginTop = '2px';
        line3.textContent = moveHint;
        elTooltip.appendChild(line3);
      }
    }
    posTooltip();
  }
});

mapRenderer.setConfig(mapConfig);
mapRenderer.setSimPlaying(false);

function syncMapModeUI() {
  mapConfig.activeMode = normalizeModeId(mapConfig.activeMode);
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    const btnMode = normalizeModeId(btn.dataset.mode);
    const act = btnMode === mapConfig.activeMode;
    btn.classList.toggle('is-active', act);
    btn.setAttribute('aria-selected', String(act));
  });
  if (elLegendPanel && elLegendToggle) {
    elLegendPanel.innerHTML = renderMapLegendPanel(mapConfig);
    elLegendPanel.classList.toggle('is-hidden', !uiState.legendOpen);
    elLegendToggle.setAttribute('aria-expanded', String(uiState.legendOpen));
  }
}

function money(value, digits = 0) {
  const n = Number(value) || 0;
  return `£${n.toLocaleString('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
}

function updateTreasuryInfo(player, dailyNet) {
  if (!elTreasuryReadout) return;
  const monthlyIncome = Number(player.monthlyIncome) || 0;
  const monthlyExpense = Number(player.monthlyExpense) || 0;
  const trade = player.tradeStats || {};
  const tribute = player.tributeStats || {};
  const tax = Number(player.popEffects?.taxYield) || 0;
  const tradeNet = Number(trade.tradeBalance) || 0;
  const lines = [
    `Tesouro atual::${money(player.treasury)}`,
    `Receita mensal::${money(monthlyIncome)}`,
    `Despesa mensal::${money(monthlyExpense)}`,
    `${monthlyIncome - monthlyExpense >= 0 ? '+ ' : '- '}Saldo mensal::${money(monthlyIncome - monthlyExpense)}`,
    `${dailyNet >= 0 ? '+ ' : '- '}Variação diária::${money(dailyNet, 1)}/d`,
    '',
    `+ Impostos projetados::${money(tax)}/m`,
    `${tradeNet >= 0 ? '+ ' : '- '}Saldo comercial::${money(tradeNet)}/m`,
    `+ Exportações::${money(trade.exportsValue || 0)}/m`,
    `- Importações::${money(trade.importsValue || 0)}/m`,
    `+ Tributos recebidos::${money(tribute.receivedGold || 0)}/m`,
    `- Tributos pagos::${money(tribute.paidGold || 0)}/m`,
    `- Manutenção militar::${money(player.unitUpkeepMonthly || 0)}/m`,
    `! Alíquotas: impostos ${((player.taxRate || 0) * 100).toFixed(1)}% · tarifas ${((player.tariffRate || 0) * 100).toFixed(1)}%`
  ].filter(Boolean);
  elTreasuryReadout.dataset.infoBody = lines.join('\n');
  elTreasuryReadout.dataset.infoMeta = `${liveState.year} · ${MONTHS_PT[liveState.month - 1]} · valores derivados da simulação`;
}

function missionLabel(mission) {
  const def = window.__HEGEMONIA_DIPLO_DEFS?.[mission.kind];
  return mission.label || def?.label || mission.kind || 'Missão diplomática';
}

function renderMissionTracker() {
  if (!elMissionTracker || !liveState) return;
  const active = (liveState.pendingDiploActions || []).filter((m) => m.actorId === liveState.playerCountryId);
  const completed = (liveState.chronicle || []).filter((e) => /missão .*concluída|acordo comercial ratificado|subsídio recebido/i.test(e.title || '')).slice(-4).reverse();
  const units = (liveState.units || []).filter((u) => u && u.ownerId === liveState.playerCountryId);
  const recruitment = (liveState.recruitmentQueue || []).filter((q) => q && q.ownerId === liveState.playerCountryId);
  const tab = ['missions', 'units', 'recruitment'].includes(uiState.missionTrackerTab) ? uiState.missionTrackerTab : 'missions';
  const total = tab === 'units' ? units.length : tab === 'recruitment' ? recruitment.length : active.length + completed.length;
  elMissionTrackerCount.textContent = String(total);
  elMissionTracker.classList.toggle('is-collapsed', !uiState.missionTrackerOpen);
  elMissionTrackerToggle.setAttribute('aria-expanded', String(uiState.missionTrackerOpen));
  elMissionTrackerCollapse.textContent = uiState.missionTrackerOpen ? 'Ocultar' : 'Mostrar';
  elMissionTrackerTabs?.querySelectorAll('[data-tracker-tab]').forEach((btn) => {
    const selected = btn.dataset.trackerTab === tab;
    btn.classList.toggle('is-active', selected);
    btn.setAttribute('aria-selected', String(selected));
  });
  if (!uiState.missionTrackerOpen) { elMissionTrackerList.innerHTML = ''; return; }
  const activeHtml = active.map((m) => {
    const target = liveState.countries?.[m.targetId];
    const pct = Math.max(4, Math.min(100, Number(m.progress) || 0));
    return `<button class="mission-tracker-item is-active" type="button" data-tracker-mission="${String(m.id).replaceAll('"','&quot;')}"><span class="mission-tracker-item-main"><strong>${missionLabel(m)}</strong><small>${target?.name || target?.baseName || m.targetId || 'Alvo'} · ${m.daysRemaining ?? '—'} dia(s)</small></span><span class="mission-tracker-pct tabular">${pct}%</span><span class="mission-tracker-progress"><i style="width:${pct}%"></i></span></button>`;
  }).join('');
  const doneHtml = completed.map((e) => `<button class="mission-tracker-item is-complete" type="button" data-tracker-complete="1"><span class="mission-tracker-item-main"><strong>${e.title}</strong><small>${e.year} · ${MONTHS_PT[(e.month || 1) - 1]}</small></span><span aria-hidden="true">✓</span></button>`).join('');
  if (tab === 'missions') {
    elMissionTrackerList.innerHTML = activeHtml + doneHtml || '<p class="mission-tracker-empty">Nenhuma missão registrada.</p>';
    return;
  }
  if (tab === 'units') {
    elMissionTrackerList.innerHTML = units.length
      ? units.map((u) => {
        const dom = UNIT_DOMAINS[u.domain] || UNIT_DOMAINS.land;
        const prov = liveState.provinces?.[u.provIdx];
        const status = u.battleId ? 'Em combate' : u.moving ? `Em marcha · ${u.etaDays || '—'}d` : u.retreating ? 'Em retirada' : u.embarked ? 'Embarcada' : 'Pronta';
        return `<button class="mission-tracker-item tracker-unit-item" type="button" data-tracker-unit="${escapeHtmlSimple(u.id)}"><span class="tracker-unit-domain" style="color:${dom.color};">${dom.label?.slice(0, 1) || 'U'}</span><span class="mission-tracker-item-main"><strong>${escapeHtmlSimple(u.name || getUnitDisplayName(u.type, liveState.year || 1900))}</strong><small>${escapeHtmlSimple(dom.label || u.domain)} · ${escapeHtmlSimple(prov?.name || u.originName || 'Em trânsito')} · ${status}</small></span><span class="mission-tracker-pct tabular">${escapeHtmlSimple(formatUnitStrength(u, { compact: true }))}</span></button>`;
      }).join('')
      : '<p class="mission-tracker-empty">Nenhuma unidade própria registrada.</p>';
    return;
  }
  elMissionTrackerList.innerHTML = recruitment.length
    ? recruitment.map((q) => {
      const dom = UNIT_DOMAINS[q.domain] || UNIT_DOMAINS.land;
      const totalDays = Math.max(1, Number(q.totalDays) || 1);
      const remaining = Math.max(0, Number(q.remainingDays) || 0);
      const pct = Math.max(3, Math.min(100, Math.round(((totalDays - remaining) / totalDays) * 100)));
      return `<div class="mission-tracker-item tracker-recruit-item${q.paused ? ' is-paused' : ''}"><span class="tracker-unit-domain" style="color:${dom.color};">${dom.label?.slice(0, 1) || 'R'}</span><span class="mission-tracker-item-main"><strong>${q.batchCount || 1}× ${escapeHtmlSimple(q.unitName || q.unitType || 'Unidade')}</strong><small>${escapeHtmlSimple(q.provName || 'Província')}${q.paused ? ' · Pausado' : ` · ${remaining} dia(s) restante(s)`}</small><span class="mission-tracker-progress"><i style="width:${pct}%;background:${dom.color};"></i></span></span><span class="mission-tracker-pct tabular">${pct}%</span></div>`;
    }).join('')
    : '<p class="mission-tracker-empty">Nenhuma unidade em recrutamento.</p>';
}

function updateTopBar() {
  if (!liveState) return;
  const player = liveState.countries[liveState.playerCountryId];
  if (player) {
    if (_hudCache.topSwatch !== player.color) {
      _hudCache.topSwatch = player.color;
      elPlayerSwatch.style.background = player.color;
    }
    const playerFlag = getCountryFlag(player.id || liveState.playerCountryId, liveState.year);
    if (_hudCache.topFlag !== playerFlag) {
      _hudCache.topFlag = playerFlag;
      elPlayerSwatch.textContent = playerFlag;
      elPlayerSwatch.setAttribute('aria-label', `Bandeira de ${player.name}`);
    }
    if (_hudCache.topName !== player.name) {
      _hudCache.topName = player.name;
      elPlayerName.textContent = player.name;
    }
    const nationButton = document.getElementById('btn-nation-switch');
    if (nationButton) {
      nationButton.setAttribute('aria-label', `Abrir menu de ${player.name}`);
      nationButton.title = `Abrir menu de ${player.name}`;
    }
    const treasTxt = `£${Math.round(player.treasury).toLocaleString('pt-BR')}`;
    if (_hudCache.topTreas !== treasTxt) {
      _hudCache.topTreas = treasTxt;
      elTreasuryVal.textContent = treasTxt;
    }
    const dailyNet =
      typeof player.trends?.treasury === 'number'
        ? player.trends.treasury
        : (player.dailyIncome || 0) - (player.dailyExpense || 0);
    const arrow = dailyNet > 0.01 ? '▲ +' : dailyNet < -0.01 ? '▼ -' : '• ';
    const deltaTxt = `${arrow}£${Math.abs(dailyNet).toFixed(1)}/d`;
    updateTreasuryInfo(player, dailyNet);
    const deltaCls = `tabular delta-text ${dailyNet > 0.01 ? 'is-pos' : dailyNet < -0.01 ? 'is-neg' : ''}`;
    if (_hudCache.topDelta !== deltaTxt) {
      _hudCache.topDelta = deltaTxt;
      elTreasuryDelta.textContent = deltaTxt;
    }
    if (_hudCache.topDeltaCls !== deltaCls) {
      _hudCache.topDeltaCls = deltaCls;
      elTreasuryDelta.className = deltaCls;
    }
  }
  const dayStr = String(liveState.day || 1).padStart(2, '0');
  const dateTxt = `${dayStr} ${MONTHS_PT[liveState.month - 1]} ${liveState.year}`;
  if (_hudCache.topDate !== dateTxt) {
    _hudCache.topDate = dateTxt;
    elDateDisplay.textContent = dateTxt;
  }
  const playIconTxt = uiState.isPlaying ? '❚❚' : '▶';
  if (_hudCache.topPlayIcon !== playIconTxt) {
    _hudCache.topPlayIcon = playIconTxt;
    elPlayIcon.textContent = playIconTxt;
  }
  renderMissionTracker();
  const pressedStr = String(uiState.isPlaying);
  if (_hudCache.topPressed !== pressedStr) {
    _hudCache.topPressed = pressedStr;
    elPlayBtn.setAttribute('aria-pressed', pressedStr);
  }
}

function makeNavNode(tabId, opts = {}) {
  const node = { tab: tabId };
  if (tabId === 'province') {
    node.provIdx = opts.provIdx !== undefined ? opts.provIdx : uiState.selectedProvIdx;
    node.subTab = opts.subTab || uiState.provinceSubTab || 'resumo';
  } else if (tabId === 'country_diplo') {
    node.countryId = opts.countryId !== undefined ? opts.countryId : uiState.diploFocusCountryId;
    node.subTab = opts.subTab || uiState.diploActionCat || 'aproximar';
  } else if (tabId === 'economy') {
    node.subTab = opts.subTab || uiState.economySubTab || 'resumo';
  } else if (tabId === 'infrastructure') {
    node.subTab = opts.subTab || uiState.infraSubTab || 'fila';
  } else if (tabId === 'army') {
    node.subTab = opts.subTab || uiState.armySubTab || 'contingente';
  } else if (tabId === 'government') {
    node.subTab = opts.subTab || uiState.govSubTab || 'visao';
  } else if (tabId === 'population') {
    node.subTab = opts.subTab || uiState.popSubTab || 'resumo';
  } else if (tabId === 'archive') {
    node.subTab = opts.subTab || uiState.archiveSubTab || 'saves';
  } else if (tabId === 'newspaper') {
    node.subTab = opts.subTab || uiState.newsSubTab || 'despachos';
  } else if (tabId === 'climate') {
    node.subTab = opts.subTab || uiState.climateSubTab || 'estados';
  } else if (tabId === 'wars') {
    node.subTab = opts.subTab || uiState.warsSubTab || 'ativas';
  } else if (tabId === 'reports') {
    node.subTab = opts.subTab || uiState.reportsSubTab || 'global_paises';
    if (opts.countryId !== undefined) node.countryId = opts.countryId;
  }
  return node;
}

function getNavNodeLabel(node) {
  if (!node) return 'Menu';
  if (node.tab === 'province') {
    const pIdx = node.provIdx ?? uiState.selectedProvIdx;
    const baseName = pIdx !== null && liveState?.provinces?.[pIdx]?.name
      ? liveState.provinces[pIdx].name
      : 'Província';
    return baseName;
  }
  if (node.tab === 'country_diplo') {
    const cid = node.countryId ?? uiState.diploFocusCountryId;
    return cid && liveState?.countries?.[cid]?.name
      ? liveState.countries[cid].name
      : 'País';
  }
  return TAB_TITLES[node.tab] || 'Menu';
}

function getNodeSubTabLabel(node) {
  if (!node || !node.subTab) return null;
  if (node.tab === 'province') return PROV_SUBTAB_LABELS[node.subTab] || null;
  if (node.tab === 'economy') return ECONOMY_SUBTAB_LABELS[node.subTab] || null;
  if (node.tab === 'infrastructure') return INFRA_SUBTAB_LABELS[node.subTab] || null;
  if (node.tab === 'army') return ARMY_SUBTAB_LABELS[node.subTab] || null;
  if (node.tab === 'government') return GOV_SUBTAB_LABELS[node.subTab] || null;
  if (node.tab === 'population') return POP_SUBTAB_LABELS[node.subTab] || null;
  if (node.tab === 'archive') return ARCHIVE_SUBTAB_LABELS[node.subTab] || null;
  if (node.tab === 'newspaper') return NEWS_SUBTAB_LABELS[node.subTab] || null;
  if (node.tab === 'climate') return CLIMATE_SUBTAB_LABELS[node.subTab] || null;
  if (node.tab === 'wars') return WARS_SUBTAB_LABELS[node.subTab] || null;
  if (node.tab === 'reports') return REPORTS_SUBTAB_LABELS[node.subTab] || null;
  return null;
}

function isSameNavNode(a, b) {
  if (!a || !b || a.tab !== b.tab) return false;
  if (a.tab === 'province' && a.provIdx !== b.provIdx) return false;
  if (a.tab === 'country_diplo' && a.countryId !== b.countryId) return false;
  return true;
}

function applyNavNode(node) {
  if (!node) return;
  uiState.activeTab = node.tab;
  if (node.tab === 'province') {
    if (node.provIdx !== undefined && node.provIdx !== null && liveState?.provinces?.[node.provIdx]) {
      uiState.selectedProvIdx = node.provIdx;
      mapRenderer.setSelectedProvince(node.provIdx, uiState.selectedIcon?.id || null);
    }
    if (node.subTab) uiState.provinceSubTab = node.subTab;
  } else if (node.tab === 'country_diplo') {
    if (node.countryId) uiState.diploFocusCountryId = node.countryId;
    if (node.subTab) uiState.diploActionCat = node.subTab;
  } else if (node.tab === 'economy') {
    if (node.subTab) uiState.economySubTab = node.subTab;
  } else if (node.tab === 'infrastructure') {
    if (node.subTab) uiState.infraSubTab = node.subTab;
  } else if (node.tab === 'army') {
    if (node.subTab) uiState.armySubTab = node.subTab;
  } else if (node.tab === 'government') {
    if (node.subTab) uiState.govSubTab = node.subTab;
  } else if (node.tab === 'population') {
    if (node.subTab) uiState.popSubTab = node.subTab;
  } else if (node.tab === 'archive') {
    if (node.subTab) uiState.archiveSubTab = node.subTab;
  } else if (node.tab === 'newspaper') {
    if (node.subTab) uiState.newsSubTab = node.subTab;
  } else if (node.tab === 'climate') {
    if (node.subTab) uiState.climateSubTab = node.subTab;
  } else if (node.tab === 'wars') {
    if (node.subTab) uiState.warsSubTab = node.subTab;
  } else if (node.tab === 'reports') {
    if (node.subTab) uiState.reportsSubTab = node.subTab;
    if (node.countryId) uiState.reportCountryId = node.countryId;
  }
}

function pushNavHistory(stackSnapshot) {
  try {
    window.history.pushState(
      { hegemoniaNav: true, stack: stackSnapshot.map((n) => ({ ...n })) },
      ''
    );
  } catch {
    // History API optional in restricted iframes
  }
}

function replaceNavHistory(stackSnapshot) {
  try {
    window.history.replaceState(
      { hegemoniaNav: true, stack: stackSnapshot.map((n) => ({ ...n })) },
      ''
    );
  } catch {
    // History API optional in restricted iframes
  }
}

function openRootPage(tabId, opts = {}) {
  closeInfoBalloon();
  const node = makeNavNode(tabId, opts);
  uiState.navStack = [node];
  applyNavNode(node);
  uiState.sheetOpen = true;
  pushNavHistory(uiState.navStack);
  syncTabsAndDrawer();
  renderActivePanel();
  elPanelBody.scrollTop = 0;
}

function pushPage(tabId, opts = {}) {
  closeInfoBalloon();
  const node = makeNavNode(tabId, opts);
  if (!uiState.sheetOpen || uiState.navStack.length === 0) {
    openRootPage(tabId, opts);
    return;
  }
  const top = uiState.navStack[uiState.navStack.length - 1];
  if (!isSameNavNode(top, node)) {
    uiState.navStack.push(node);
    pushNavHistory(uiState.navStack);
  } else {
    uiState.navStack[uiState.navStack.length - 1] = node;
    replaceNavHistory(uiState.navStack);
  }
  applyNavNode(node);
  uiState.sheetOpen = true;
  syncTabsAndDrawer();
  renderActivePanel();
  elPanelBody.scrollTop = 0;
}

function setChildSubTab(tabId, subTab, defaultSubTab) {
  closeInfoBalloon();
  const curIdx = uiState.navStack.length - 1;
  const top = curIdx >= 0 ? uiState.navStack[curIdx] : null;
  if (!top || top.tab !== tabId) return;

  const isDefault = subTab === defaultSubTab;
  if (top.subTab === subTab) return;

  const prev = curIdx > 0 ? uiState.navStack[curIdx - 1] : null;
  const prevIsSameFolderRoot = prev && isSameNavNode(prev, top) && prev.subTab === defaultSubTab;

  if (isDefault) {
    if (prevIsSameFolderRoot) {
      uiState.navStack.pop();
    } else {
      top.subTab = defaultSubTab;
    }
    replaceNavHistory(uiState.navStack);
  } else {
    const nextLeaf = { ...top, subTab };
    if (top.subTab === defaultSubTab && !prevIsSameFolderRoot) {
      uiState.navStack.push(nextLeaf);
      pushNavHistory(uiState.navStack);
    } else {
      uiState.navStack[curIdx] = nextLeaf;
      replaceNavHistory(uiState.navStack);
    }
  }

  applyNavNode(uiState.navStack[uiState.navStack.length - 1]);
  syncTabsAndDrawer();
  renderActivePanel();
  elPanelBody.scrollTop = 0;
}

function jumpToBreadcrumb(targetIndex) {
  closeInfoBalloon();
  if (!uiState.sheetOpen) return;
  if (targetIndex < 0) {
    closePanel();
    return;
  }
  if (targetIndex >= uiState.navStack.length) return;
  uiState.navStack = uiState.navStack.slice(0, targetIndex + 1);
  const dest = uiState.navStack[uiState.navStack.length - 1];
  applyNavNode(dest);
  replaceNavHistory(uiState.navStack);
  syncTabsAndDrawer();
  renderActivePanel();
  elPanelBody.scrollTop = 0;
}

function closePanel() {
  closeInfoBalloon();
  uiState.sheetOpen = false;
  uiState.navStack = [];
  syncTabsAndDrawer();
}

function navigateBack(fromPopState = false) {
  closeInfoBalloon();
  if (!uiState.sheetOpen) return;

  if (!fromPopState && window.history.state?.hegemoniaNav && uiState.navStack.length > 1) {
    window.history.back();
    return;
  }

  if (uiState.navStack.length > 1) {
    uiState.navStack.pop();
    applyNavNode(uiState.navStack[uiState.navStack.length - 1]);
    uiState.sheetOpen = true;
    syncTabsAndDrawer();
    renderActivePanel();
    elPanelBody.scrollTop = 0;
  } else {
    closePanel();
  }
}

function handleNativeBackButton() {
  if (uiState.sheetOpen && uiState.navStack.length > 1) {
    navigateBack(false);
    return;
  }
  const shouldExit = window.confirm('Você está na tela inicial. Deseja fechar o Hegemonia?');
  if (shouldExit) App.exitApp();
}

const SUBTAB_LEAF_TABS = new Set([
  'province',
  'economy',
  'infrastructure',
  'army',
  'government',
  'population',
  'archive',
  'newspaper',
  'climate',
  'wars',
  'reports'
]);

function renderPanelBreadcrumb() {
  if (!elPanelBreadcrumb) return;
  if (!uiState.sheetOpen || uiState.navStack.length === 0) {
    elPanelBreadcrumb.innerHTML = '';
    elPanelBreadcrumb.classList.add('is-empty');
    return;
  }
  elPanelBreadcrumb.classList.remove('is-empty');

  const crumbs = [{ label: 'Mapa', targetIndex: -1, isCurrent: false }];
  for (let i = 0; i < uiState.navStack.length; i++) {
    const node = uiState.navStack[i];
    const prev = i > 0 ? uiState.navStack[i - 1] : null;
    const isCurrent = i === uiState.navStack.length - 1;
    const subLabel = getNodeSubTabLabel(node);

    if (prev && isSameNavNode(prev, node) && subLabel) {
      crumbs.push({ label: subLabel, targetIndex: i, isCurrent });
    } else {
      const mainLabel = getNavNodeLabel(node);
      const hasSubAsLeaf = Boolean(isCurrent && subLabel && SUBTAB_LEAF_TABS.has(node.tab));
      crumbs.push({ label: mainLabel, targetIndex: i, isCurrent: isCurrent && !hasSubAsLeaf });
      if (hasSubAsLeaf) {
        crumbs.push({ label: subLabel, targetIndex: i, isCurrent: true });
      }
    }
  }

  elPanelBreadcrumb.innerHTML = crumbs
    .map((c, idx) => {
      const sep = idx > 0 ? '<span class="crumb-sep" aria-hidden="true">›</span>' : '';
      if (c.isCurrent) {
        return `${sep}<span class="crumb-current" aria-current="page">${escapeHtmlSimple(c.label)}</span>`;
      }
      return `${sep}<button type="button" class="crumb-btn" data-crumb-idx="${c.targetIndex}">${escapeHtmlSimple(c.label)}</button>`;
    })
    .join('');
}

function escapeHtmlSimple(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function syncTabsAndDrawer() {
  const rootNode = uiState.navStack[0];
  const rootTab = rootNode ? rootNode.tab : uiState.activeTab;
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const nav = btn.dataset.nav;
    const active =
      (nav === 'map' && !uiState.sheetOpen) ||
      (uiState.sheetOpen && (nav === uiState.activeTab || nav === rootTab));
    btn.classList.toggle('is-active', active);
  });

  if (elPanelHeaderTitle) {
    const activeNode = uiState.navStack[uiState.navStack.length - 1];
    elPanelHeaderTitle.textContent = getNavNodeLabel(activeNode || { tab: uiState.activeTab });
  }

  if (elPanelBackBtn) {
    const prevNode = uiState.navStack.length > 1 ? uiState.navStack[uiState.navStack.length - 2] : null;
    const prevLabel = prevNode
      ? getNodeSubTabLabel(prevNode) && uiState.navStack[uiState.navStack.length - 1] && isSameNavNode(prevNode, uiState.navStack[uiState.navStack.length - 1])
        ? `${getNavNodeLabel(prevNode)} (${getNodeSubTabLabel(prevNode)})`
        : getNavNodeLabel(prevNode)
      : 'Mapa';
    elPanelBackBtn.setAttribute('aria-label', `Voltar para ${prevLabel}`);
    elPanelBackBtn.title = `Voltar para ${prevLabel}`;
  }

  renderPanelBreadcrumb();
  elPanel.classList.toggle('is-open', uiState.sheetOpen);
  syncMapRenderSuspension();
}

function renderActivePanel({ fromTicker = false } = {}) {
  if (!liveState || !uiState.sheetOpen) return;

  if (fromTicker) {
    if (elInfoBalloonLayer || uiState.recruitPickerOpen || elPanelBody.dataset.pointerDown === '1') {
      return;
    }
    const activeEl = document.activeElement;
    if (
      activeEl &&
      elPanelBody.contains(activeEl) &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'SELECT' || activeEl.tagName === 'TEXTAREA')
    ) {
      return;
    }
  }

  lastPanelRenderMs = performance.now();
  const scrollBefore = elPanelBody.scrollTop;

  const openDetailsKeys = [];
  elPanelBody.querySelectorAll('details[open]').forEach((det) => {
    const sum = det.querySelector('summary');
    if (sum) openDetailsKeys.push(sum.textContent.trim());
  });

  let nextHtml = '';
  if (uiState.activeTab === 'menu') {
    nextHtml = renderMenuHubTab(liveState, uiState);
  } else if (uiState.activeTab === 'province') {
    nextHtml = renderProvinceTab(
      liveState,
      uiState.selectedProvIdx,
      uiState.selectedIcon,
      uiState.provinceSubTab
    );
  } else if (uiState.activeTab === 'government') {
    nextHtml = renderGovernmentTab(liveState, uiState);
  } else if (uiState.activeTab === 'states') {
    nextHtml = renderStatesTab(liveState, uiState);
  } else if (uiState.activeTab === 'population') {
    nextHtml = renderPopulationTab(liveState, uiState);
  } else if (uiState.activeTab === 'newspaper') {
    nextHtml = renderNewspaperTab(liveState, uiState);
  } else if (uiState.activeTab === 'army') {
    nextHtml = renderArmyTab(liveState, uiState);
  } else if (uiState.activeTab === 'decisions') {
    nextHtml = renderDecisionsTab(liveState, uiState);
  } else if (uiState.activeTab === 'reforms') {
    nextHtml = renderReformsTab(liveState);
  } else if (uiState.activeTab === 'climate') {
    nextHtml = renderClimateTab(liveState, uiState);
  } else if (uiState.activeTab === 'economy') {
    nextHtml = renderEconomyTab(liveState, uiState);
  } else if (uiState.activeTab === 'infrastructure') {
    nextHtml = renderInfrastructureTab(liveState, uiState);
  } else if (uiState.activeTab === 'diplomacy') {
    nextHtml = renderDiplomacyTab(liveState, uiState);
  } else if (uiState.activeTab === 'country_diplo') {
    nextHtml = renderCountryDiplomacyTab(liveState, uiState);
  } else if (uiState.activeTab === 'archive') {
    nextHtml = renderArchiveTab(liveState, uiState);
  } else if (uiState.activeTab === 'wars') {
    nextHtml = renderWarsTab(liveState, uiState);
  } else if (uiState.activeTab === 'reports') {
    nextHtml = renderReportsTab(liveState, uiState);
  }

  if (nextHtml === _hudCache.panelHtml) return;
  _hudCache.panelHtml = nextHtml;
  elPanelBody.innerHTML = nextHtml;

  if (openDetailsKeys.length > 0) {
    const keySet = new Set(openDetailsKeys);
    elPanelBody.querySelectorAll('details').forEach((det) => {
      const sum = det.querySelector('summary');
      if (sum && keySet.has(sum.textContent.trim())) {
        det.open = true;
      }
    });
  }

  elPanelBody.scrollTop = scrollBefore;
}

let panelTickerFrame = null;

function scheduleTickerPanelRender() {
  if (panelTickerFrame !== null || !uiState.sheetOpen || !liveState) return;
  const run = () => {
    panelTickerFrame = null;
    if (!uiState.sheetOpen || !liveState) return;
    renderActivePanel({ fromTicker: true });
  };
  if (typeof requestAnimationFrame === 'function') {
    panelTickerFrame = requestAnimationFrame(run);
  } else {
    panelTickerFrame = setTimeout(run, 0);
  }
}

function dispatchWorkerAction(payload) {
  simWorker.postMessage({ type: 'ACTION', payload });
}

function stopLoop() {
  uiState.isPlaying = false;
  if (simTimer) {
    clearInterval(simTimer);
    simTimer = null;
  }
  mapRenderer.setSimPlaying(false);
  updateTopBar();
}

function startLoop() {
  if (simTimer) clearInterval(simTimer);
  uiState.isPlaying = true;
  mapRenderer.setSimPlaying(true);
  const intervalMs = uiState.speedMs === 1000 ? 1000 : 3000;
  simTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!workerBusy) {
      workerBusy = true;
      simWorker.postMessage({ type: 'TICK_DAY' });
    }
  }, intervalMs);
  updateTopBar();
}

function scheduleBackgroundDbSync({ delayMs = 0, throttleMs = 0 } = {}) {
  if (!liveState || (typeof document !== 'undefined' && document.hidden)) return;
  const now = Date.now();
  if (throttleMs > 0 && now - lastDbSyncMs < throttleMs) return;

  if (delayMs > 0) {
    if (dbSyncTimer) clearTimeout(dbSyncTimer);
    dbSyncTimer = setTimeout(() => {
      dbSyncTimer = null;
      if (!liveState || (typeof document !== 'undefined' && document.hidden)) return;
      lastDbSyncMs = Date.now();
      economyWorker.postMessage({ type: 'SYNC_DB', payload: liveState });
    }, delayMs);
    return;
  }

  if (dbSyncTimer) {
    clearTimeout(dbSyncTimer);
    dbSyncTimer = null;
  }
  lastDbSyncMs = now;
  economyWorker.postMessage({ type: 'SYNC_DB', payload: liveState });
}

function syncMapRenderSuspension() {
  const campOpen = Boolean(elCampScreen && !elCampScreen.classList.contains('is-hidden'));
  const hidden = typeof document !== 'undefined' && document.hidden;
  mapRenderer.setRenderSuspended(hidden || campOpen || uiState.sheetOpen);
}

function openModal(title, html) {
  _hudCache.unitModalHtml = html || '';
  elModalTitle.textContent = title;
  elModalBody.innerHTML = html;
  elModalBackdrop.classList.remove('is-hidden');
}

function closeModal() {
  activeEventModalId = null;
  uiState.activeUnitModalId = null;
  _hudCache.unitModalHtml = '';
  elModalBackdrop.classList.add('is-hidden');
}

function renderCampaignOverlay(allowClose = true) {
  if (!elCampBody) return;
  elCampBody.innerHTML = renderCampaignStartScreen(
    uiState.selectedCampaignId,
    uiState.selectedCampaignCountryId,
    allowClose ? liveState : null,
    {
      mode: uiState.campaignScreenMode || 'choice',
      activeSaveMeta: uiState.activeSaveMeta || null,
      saveSlots: uiState.saveSlots || []
    }
  );
}

async function refreshCampaignSaveList() {
  try {
    uiState.activeSaveMeta = await getActiveSaveMeta();
    uiState.saveSlots = await listNamedSlots();
  } catch {
    uiState.activeSaveMeta = null;
    uiState.saveSlots = [];
  }
}

let campOverlaySeq = 0;

function openCampaignStartScreen(allowClose = true, mode = 'choice') {
  if (!elCampScreen || !elCampBody) return;
  if (uiState.isPlaying) stopLoop();
  const seq = ++campOverlaySeq;
  uiState.campaignScreenMode = mode;
  if (liveState?.campaign?.id) {
    uiState.selectedCampaignId = liveState.campaign.id;
    uiState.selectedCampaignCountryId = liveState.playerCountryId || uiState.selectedCampaignCountryId;
  }
  renderCampaignOverlay(allowClose && Boolean(liveState));
  elCampScreen.scrollTop = 0;
  elCampScreen.classList.remove('is-hidden');
  syncMapRenderSuspension();
  refreshCampaignSaveList().then(() => {
    if (seq !== campOverlaySeq) return;
    if (!elCampScreen.classList.contains('is-hidden')) {
      renderCampaignOverlay(allowClose && Boolean(liveState));
    }
  });
}

function closeCampaignStartScreen() {
  if (!elCampScreen) return;
  campOverlaySeq += 1;
  elCampScreen.classList.add('is-hidden');
  syncMapRenderSuspension();
  mapRenderer.resize();
}

function upgradeOrPatchLoadedState(state) {
  if (!state || !Array.isArray(state.provinces) || state.provinces.length !== ALL_PROVINCES.length ||
      !state.provinces[0]?.culture || !Array.isArray(state.provinces[0]?.center) ||
      !state.provinces[0]?.strata || !state.provinces[0]?.economy || !state.provinces[0]?.popEffects) {
    return buildInitialWorldState(state?.year || 1900, state?.playerCountryId || 'BR', state?.campaign?.id || null);
  }
  if (!state.day) state.day = 1;
  if (!Array.isArray(state.units) || state.units.length === 0) {
    state.units = seedInitialUnits(state.provinces, state.countries, state.year || 1900);
  }
  return state;
}

async function activateWorldState(state, { resetCamera = true, toastMsg = null } = {}) {
  stopLoop();
  clearMoveOrderMode();
  clearBattleSelection();
  toastedBattleIds.clear();
  const ready = upgradeOrPatchLoadedState(state);
  liveState = ready;
  simWorker.postMessage({ type: 'INIT', payload: ready });
  mapRenderer.setState(ready);
  const capital = ready.provinces.find((p) => p.ownerId === ready.playerCountryId && p.isCapital && p.inTheater !== false)
    || ready.provinces.find((p) => p.ownerId === ready.playerCountryId && p.inTheater !== false);
  if (capital) {
    uiState.selectedProvIdx = capital.idx;
    mapRenderer.setSelectedProvince(capital.idx, null);
  }
  syncTabsAndDrawer();
  closeCampaignStartScreen();
  mapRenderer._glStateDirty = true;
  mapRenderer._lastGlRenderKey = '';
  if (resetCamera) mapRenderer.resetView();
  else mapRenderer.scheduleDraw();
  if (toastMsg) showToast(toastMsg);
  try {
    await saveWorldState(ready);
    lastDbSyncMs = Date.now();
    await refreshCampaignSaveList();
  } catch {
    showToast('Campanha iniciada, mas não foi possível salvar. Verifique o armazenamento do navegador.');
  }
}

function maybeShowNextHistoricalEvent(state) {
  const pending = state?.pendingEvents;
  if (!Array.isArray(pending) || pending.length === 0) return;
  if (!elModalBackdrop.classList.contains('is-hidden')) return;
  const ev = pending[0];
  if (!ev || ev.id === activeEventModalId) return;
  activeEventModalId = ev.id;
  if (uiState.isPlaying) stopLoop();
  openModal(ev.title, renderHistoricalEventModal(ev));
}

function updateInstallUI() {
  if (uiState.isStandalone) {
    elInstallBtn.classList.add('is-hidden');
    return;
  }
  if (uiState.deferredInstallPrompt || uiState.isIOS) {
    elInstallBtn.classList.remove('is-hidden');
  } else {
    elInstallBtn.classList.add('is-hidden');
  }
}

function applyLiveStateToUI(state) {
  liveState = state;
  mapRenderer.setState(liveState);
  updateTopBar();
  syncSelectedUnitBanner();
  syncBattlePanel();

  if (uiState.activeUnitModalId && !elModalBackdrop.classList.contains('is-hidden')) {
    const unitHtml = renderUnitDetailsModal(state, uiState.activeUnitModalId);
    if (unitHtml !== _hudCache.unitModalHtml) {
      _hudCache.unitModalHtml = unitHtml;
      elModalBody.innerHTML = unitHtml;
    }
  }

  if (Array.isArray(state.lastBattleEvents) && state.lastBattleEvents.length > 0) {
    const pId = state.playerCountryId;
    for (const ev of state.lastBattleEvents) {
      if (!ev || !ev.battleId || toastedBattleIds.has(ev.battleId)) continue;
      if (ev.winnerId === pId || ev.loserId === pId) {
        rememberToastedBattle(ev.battleId);
        if (ev.winnerId === pId) {
          showToast(
            ev.wasWipe
              ? `Vitória total em ${ev.locationName}! Força inimiga aniquilada (-${ev.loserCasualties}).`
              : `Vitória em ${ev.locationName} (${ev.days}d)! Inimigo recuou (-${ev.loserCasualties}).`
          );
        } else {
          showToast(
            ev.wasWipe
              ? `Unidade aniquilada em ${ev.locationName}! (-${ev.loserCasualties}).`
              : `Derrota em ${ev.locationName} (${ev.days}d). Tropas em retirada (-${ev.loserCasualties}).`
          );
        }
      }
    }
    state.lastBattleEvents = [];
  }

  if (uiState.sheetOpen) {
    const nowMs = performance.now();
    if (!uiState.isPlaying || nowMs - lastPanelRenderMs >= 1500) {
      scheduleTickerPanelRender();
    }
  }

  maybeShowNextHistoricalEvent(state);
}

// Time, Economy & Geopolitics Worker listener (incremental zero-copy delta sync on ticks + direct worker DB channel)
simWorker.onmessage = (ev) => {
  const { type, state, delta, epoch, result } = ev.data || {};
  workerBusy = false;

  if (type === 'DAY_ADVANCED_TICK' && delta) {
    if (!liveState || delta.epoch !== liveSyncEpoch) {
      simWorker.postMessage({ type: 'REQUEST_FULL_SYNC' });
      return;
    }
    applyTickDeltaToState(liveState, delta);
    applyLiveStateToUI(liveState);
    if (!hasDirectDbChannel) {
      scheduleBackgroundDbSync({ throttleMs: DB_AUTOSAVE_INTERVAL_MS });
    }
    const campEndYear = liveState.endYear || liveState.campaign?.endYear || 2026;
    if (liveState.year >= campEndYear && liveState.month >= 12 && (liveState.day || 1) >= 31 && uiState.isPlaying) {
      stopLoop();
      showToast(`Campanha concluída em ${campEndYear}!`);
    }
    return;
  }

  if (state) {
    if (typeof epoch === 'number') liveSyncEpoch = epoch;
    applyLiveStateToUI(state);
  }

  if (type === 'DAY_ADVANCED' && state) {
    if (!hasDirectDbChannel) {
      scheduleBackgroundDbSync({ throttleMs: DB_AUTOSAVE_INTERVAL_MS });
    }
    const campEndYear = state.endYear || state.campaign?.endYear || 2026;
    if (state.year >= campEndYear && state.month >= 12 && (state.day || 1) >= 31 && uiState.isPlaying) {
      stopLoop();
      showToast(`Campanha concluída em ${campEndYear}!`);
    }
    return;
  }

  if (type === 'ACTION_RESULT' && result) {
    showToast(result.message);
    if (result.ok && result.queued && result.projectId) {
      uiState.lastQueuedProjectId = result.projectId;
      if (queuedHighlightTimer) clearTimeout(queuedHighlightTimer);
      renderActivePanel();
      queuedHighlightTimer = setTimeout(() => {
        queuedHighlightTimer = null;
        if (uiState.lastQueuedProjectId === result.projectId) {
          uiState.lastQueuedProjectId = null;
          renderActivePanel();
        }
      }, 2600);
    }
    if (result.ok && state && !hasDirectDbChannel) {
      scheduleBackgroundDbSync({ delayMs: 1800 });
    }
  }
};

simWorker.onerror = () => {
  workerBusy = false;
  showToast('Erro interno na simulação; fila liberada automaticamente.');
};

economyWorker.onerror = () => {
  // Background DB sync failures do not stall simulation
};

// Top Bar Controls
if (elTreasuryReadout) {
  elTreasuryReadout.addEventListener('click', () => openInfoBalloon(elTreasuryReadout));
  elTreasuryReadout.addEventListener('pointerenter', () => openInfoBalloon(elTreasuryReadout));
  elTreasuryReadout.addEventListener('pointerleave', (e) => {
    if (!e.relatedTarget?.closest?.('#info-balloon-layer')) closeInfoBalloon();
  });
}
if (elMissionTrackerToggle && elMissionTrackerCollapse) {
  const toggleMissions = () => { uiState.missionTrackerOpen = !uiState.missionTrackerOpen; renderMissionTracker(); };
  elMissionTrackerToggle.addEventListener('click', toggleMissions);
  elMissionTrackerCollapse.addEventListener('click', toggleMissions);
}
if (elMissionTrackerList) {
  elMissionTrackerList.addEventListener('click', (e) => {
    const unitBtn = e.target.closest('[data-tracker-unit]');
    if (unitBtn) {
      uiState.selectedUnitId = unitBtn.dataset.trackerUnit;
      uiState.selectedUnitIds = [unitBtn.dataset.trackerUnit];
      uiState.armySubTab = 'contingente';
      pushPage('army');
      return;
    }
    const btn = e.target.closest('[data-tracker-mission]');
    if (!btn) return;
    uiState.missionFocusId = btn.dataset.trackerMission;
    uiState.diploStatus = 'ALL';
    pushPage('diplomacy');
  });
}
if (elMissionTrackerTabs) {
  elMissionTrackerTabs.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-tracker-tab]');
    if (!tabBtn) return;
    uiState.missionTrackerTab = tabBtn.dataset.trackerTab || 'missions';
    renderMissionTracker();
  });
}

elPlayBtn.addEventListener('click', () => {
  if (uiState.isPlaying) stopLoop();
  else startLoop();
});

document.querySelectorAll('.speed-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    uiState.speedMs = Number(btn.dataset.speed) === 1000 ? 1000 : 3000;
    mapRenderer.setTickDuration(uiState.speedMs);
    document.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
    if (uiState.isPlaying) startLoop();
    showToast(uiState.speedMs === 1000 ? 'Acelerador ativo: 1 dia / 1s' : 'Velocidade normal: 1 dia / 3s');
  });
});

document.getElementById('btn-nation-switch').addEventListener('click', () => {
  if (liveState?.playerCountryId) openRootPage('government');
});

// 10 Map Modes Switcher
document.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    mapConfig.activeMode = normalizeModeId(btn.dataset.mode);
    saveMapConfig(mapConfig);
    mapRenderer.setConfig(mapConfig);
    syncMapModeUI();
  });
});

// Legend & Independent Layers / Palettes Configurator
if (elLegendToggle && elLegendPanel) {
  elLegendToggle.addEventListener('click', () => {
    uiState.legendOpen = !uiState.legendOpen;
    syncMapModeUI();
  });

  elLegendPanel.addEventListener('change', (e) => {
    const target = e.target;
    if (target.id === 'sel-map-mode') {
      mapConfig.activeMode = normalizeModeId(target.value);
      if (mapConfig.activeMode === 'administrative') {
        const adminSetting = mapConfig.modeSettings.administrative || {};
        if (!adminSetting.paletteId || adminSetting.paletteId === 'infra') adminSetting.paletteId = 'efficiency';
        adminSetting.subFilter = adminSetting.subFilter || 'ALL';
        mapConfig.modeSettings.administrative = adminSetting;
      }
      saveMapConfig(mapConfig);
      mapRenderer.setConfig(mapConfig);
      syncMapModeUI();
      return;
    }
    const modeId = normalizeModeId(mapConfig.activeMode);
    if (!mapConfig.modeSettings[modeId]) {
      mapConfig.modeSettings[modeId] = { paletteId: 'classic', subFilter: 'ALL' };
    }
    if (target.id === 'sel-map-palette') {
      mapConfig.modeSettings[modeId].paletteId = target.value;
      saveMapConfig(mapConfig);
      mapRenderer.setConfig(mapConfig);
      syncMapModeUI();
    } else if (target.id === 'sel-map-subfilter') {
      mapConfig.modeSettings[modeId].subFilter = target.value;
      saveMapConfig(mapConfig);
      mapRenderer.setConfig(mapConfig);
      syncMapModeUI();
    } else if (target.dataset && target.dataset.layer) {
      mapConfig.layers[target.dataset.layer] = target.checked;
      saveMapConfig(mapConfig);
      mapRenderer.setConfig(mapConfig);
    } else if (target.dataset && target.dataset.iconKind) {
      mapConfig.layers.iconKinds[target.dataset.iconKind] = target.checked;
      saveMapConfig(mapConfig);
      mapRenderer.setConfig(mapConfig);
    }
  });
}

// Zoom Controls
document.getElementById('btn-zoom-in').addEventListener('click', () => mapRenderer.zoomBy(1.32));
document.getElementById('btn-zoom-out').addEventListener('click', () => mapRenderer.zoomBy(0.76));
document.getElementById('btn-zoom-reset').addEventListener('click', () => mapRenderer.resetView());

// Bottom Nav, Back Button, Close Button & Gesture Navigation
document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    if (isMapSelectionClickGuarded(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const nav = btn.dataset.nav;
    if (nav === 'map') {
      closePanel();
    } else {
      openRootPage(nav);
    }
  });
});

if (elPanelBackBtn) {
  elPanelBackBtn.addEventListener('click', (e) => {
    if (isMapSelectionClickGuarded(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    navigateBack(false);
  });
}

document.getElementById('btn-close-sheet').addEventListener('click', (e) => {
  if (isMapSelectionClickGuarded(e)) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  closePanel();
});

if (elPanelBreadcrumb) {
  elPanelBreadcrumb.addEventListener('click', (e) => {
    const crumbBtn = e.target.closest('button[data-crumb-idx]');
    if (!crumbBtn) return;
    jumpToBreadcrumb(Number(crumbBtn.dataset.crumbIdx));
  });
}

// Respect browser/Android system Back gesture inside menu navigation
window.addEventListener('popstate', (ev) => {
  if (!uiState.sheetOpen) return;
  const st = ev.state;
  if (st && st.hegemoniaNav && Array.isArray(st.stack) && st.stack.length > 0) {
    uiState.navStack = st.stack.map((n) => ({ ...n }));
    applyNavNode(uiState.navStack[uiState.navStack.length - 1]);
    uiState.sheetOpen = true;
    syncTabsAndDrawer();
    renderActivePanel();
    elPanelBody.scrollTop = 0;
  } else {
    closePanel();
  }
});

if (Capacitor.isNativePlatform()) {
  void App.addListener('backButton', handleNativeBackButton);
}

// Touch swipe-right back gesture inside open menu pages
let swipeStart = null;
elPanel.addEventListener(
  'touchstart',
  (e) => {
    if (!uiState.sheetOpen || e.touches.length !== 1) {
      swipeStart = null;
      return;
    }
    const targetTag = e.target?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'SELECT') {
      swipeStart = null;
      return;
    }
    const t = e.touches[0];
    swipeStart = { x: t.clientX, y: t.clientY, time: Date.now() };
  },
  { passive: true }
);

elPanel.addEventListener(
  'touchend',
  (e) => {
    if (!swipeStart || !uiState.sheetOpen || e.changedTouches.length !== 1) {
      swipeStart = null;
      return;
    }
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeStart.x;
    const dy = t.clientY - swipeStart.y;
    const elapsed = Date.now() - swipeStart.time;
    swipeStart = null;
    if (dx > 70 && Math.abs(dy) < 48 && elapsed < 450 && dx > Math.abs(dy) * 1.6) {
      navigateBack(false);
    }
  },
  { passive: true }
);

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && activeInfoTrigger) {
    e.preventDefault();
    closeInfoBalloon();
    return;
  }
  if (uiState.sheetOpen) {
    if (e.key === 'Escape' || (e.altKey && e.key === 'ArrowLeft')) {
      navigateBack(false);
    }
  } else if (e.key === 'Escape') {
    if (uiState.selectedBattleId) clearBattleSelection();
    if (uiState.moveOrderUnitId) clearMoveOrderMode();
  }
});

elPanelBody.addEventListener('scroll', closeInfoBalloon, { passive: true });
elPanelBody.addEventListener('pointerdown', () => {
  elPanelBody.dataset.pointerDown = '1';
});
const clearPanelPointer = () => {
  delete elPanelBody.dataset.pointerDown;
};
window.addEventListener('pointerup', clearPanelPointer, { passive: true });
window.addEventListener('pointercancel', clearPanelPointer, { passive: true });

// Panel Event Delegation
elPanelBody.addEventListener('click', async (e) => {
  if (isMapSelectionClickGuarded(e)) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  const infoTrigger = e.target.closest('[data-info-title]');
  if (infoTrigger) {
    e.stopPropagation();
    openInfoBalloon(infoTrigger);
    return;
  }

  const missionCard = e.target.closest('[data-mission-card]');
  if (missionCard && !e.target.closest('[data-action="cancel-diplo-mission"]') && liveState) {
    uiState.missionFocusId = missionCard.dataset.missionCard;
    renderActivePanel();
    return;
  }

  const openTabBtn = e.target.closest('button[data-open-tab]');
  if (openTabBtn && liveState) {
    pushPage(openTabBtn.dataset.openTab);
    return;
  }

  const provSubBtn = e.target.closest('button[data-prov-sub]');
  if (provSubBtn && liveState) {
    setChildSubTab('province', provSubBtn.dataset.provSub, 'resumo');
    return;
  }

  const econSubBtn = e.target.closest('button[data-economy-sub]');
  if (econSubBtn && liveState) {
    setChildSubTab('economy', econSubBtn.dataset.economySub, 'resumo');
    return;
  }

  const marketSubBtn = e.target.closest('button[data-market-sub]');
  if (marketSubBtn && liveState) {
    uiState.marketSubTab = marketSubBtn.dataset.marketSub;
    closeInfoBalloon();
    renderActivePanel();
    elPanelBody.scrollTop = 0;
    return;
  }

  const openInfraBtn = e.target.closest('button[data-open-infra]');
  if (openInfraBtn && liveState) {
    const targetSub = openInfraBtn.dataset.openInfra || 'fila';
    uiState.infraSubTab = targetSub;
    pushPage('infrastructure', { subTab: targetSub });
    return;
  }

  const infraSubBtn = e.target.closest('button[data-infra-sub]');
  if (infraSubBtn && liveState) {
    uiState.infraDetail = null;
    if (uiState.activeTab === 'infrastructure') {
      setChildSubTab('infrastructure', infraSubBtn.dataset.infraSub, 'fila');
    } else {
      uiState.infraSubTab = infraSubBtn.dataset.infraSub;
      pushPage('infrastructure', { subTab: infraSubBtn.dataset.infraSub });
    }
    return;
  }

  const infraPanelBtn = e.target.closest('button[data-infra-panel]');
  if (infraPanelBtn && liveState) {
    uiState.infraDetail = {
      kind: infraPanelBtn.dataset.infraPanel,
      provIdx: Number(infraPanelBtn.dataset.prov),
      factoryKind: infraPanelBtn.dataset.factoryKind || null
    };
    closeInfoBalloon();
    renderActivePanel();
    elPanelBody.scrollTop = 0;
    return;
  }

  const infraAdminCard = e.target.closest('div.infra-admin-card[data-infra-panel]');
  if (infraAdminCard && liveState && !e.target.closest('button')) {
    uiState.infraDetail = {
      kind: infraAdminCard.dataset.infraPanel,
      provIdx: Number(infraAdminCard.dataset.prov),
      factoryKind: infraAdminCard.dataset.factoryKind || null
    };
    closeInfoBalloon();
    renderActivePanel();
    elPanelBody.scrollTop = 0;
    return;
  }

  const infraFacBtn = e.target.closest('button[data-infra-factory]');
  if (infraFacBtn && liveState) {
    uiState.infraFactoryFilter = infraFacBtn.dataset.infraFactory;
    closeInfoBalloon();
    renderActivePanel();
    return;
  }

  const armySubBtn = e.target.closest('button[data-army-sub]');
  if (armySubBtn && liveState) {
    setChildSubTab('army', armySubBtn.dataset.armySub, 'contingente');
    return;
  }

  const armyDomBtn = e.target.closest('button[data-army-domain]');
  if (armyDomBtn && liveState) {
    uiState.armyDomainFilter = armyDomBtn.dataset.armyDomain;
    closeInfoBalloon();
    renderActivePanel();
    return;
  }

  const govSubBtn = e.target.closest('button[data-gov-sub]');
  if (govSubBtn && liveState) {
    setChildSubTab('government', govSubBtn.dataset.govSub, 'visao');
    return;
  }

  const popSubBtn = e.target.closest('button[data-pop-sub]');
  if (popSubBtn && liveState) {
    setChildSubTab('population', popSubBtn.dataset.popSub, 'resumo');
    return;
  }

  const climateSubBtn = e.target.closest('button[data-climate-sub]');
  if (climateSubBtn && liveState) {
    setChildSubTab('climate', climateSubBtn.dataset.climateSub, 'estados');
    return;
  }

  const newsSubBtn = e.target.closest('button[data-news-sub]');
  if (newsSubBtn && liveState) {
    setChildSubTab('newspaper', newsSubBtn.dataset.newsSub, 'despachos');
    return;
  }

  const archiveSubBtn = e.target.closest('button[data-archive-sub]');
  if (archiveSubBtn && liveState) {
    setChildSubTab('archive', archiveSubBtn.dataset.archiveSub, 'saves');
    return;
  }

  const warsSubBtn = e.target.closest('button[data-wars-sub]');
  if (warsSubBtn && liveState) {
    setChildSubTab('wars', warsSubBtn.dataset.warsSub, 'ativas');
    return;
  }

  const reportsSubBtn = e.target.closest('button[data-reports-sub]');
  if (reportsSubBtn && liveState) {
    setChildSubTab('reports', reportsSubBtn.dataset.reportsSub, 'global_paises');
    return;
  }

  const reportContBtn = e.target.closest('button[data-report-continent]');
  if (reportContBtn && liveState) {
    uiState.reportsContinent = reportContBtn.dataset.reportContinent;
    closeInfoBalloon();
    renderActivePanel();
    return;
  }

  const reportScopeBtn = e.target.closest('button[data-report-scope]');
  if (reportScopeBtn && liveState) {
    uiState.reportsProvScope = reportScopeBtn.dataset.reportScope;
    closeInfoBalloon();
    renderActivePanel();
    return;
  }

  const reportTerrainBtn = e.target.closest('button[data-report-terrain]');
  if (reportTerrainBtn && liveState) {
    uiState.reportsTerrain = reportTerrainBtn.dataset.reportTerrain;
    closeInfoBalloon();
    renderActivePanel();
    return;
  }

  const statesFilterBtn = e.target.closest('button[data-states-filter]');
  if (statesFilterBtn && liveState) {
    uiState.statesFilter = statesFilterBtn.dataset.statesFilter;
    closeInfoBalloon();
    renderActivePanel();
    return;
  }

  const decisionsFilterBtn = e.target.closest('button[data-decisions-filter]');
  if (decisionsFilterBtn && liveState) {
    uiState.decisionsFilter = decisionsFilterBtn.dataset.decisionsFilter;
    closeInfoBalloon();
    renderActivePanel();
    return;
  }

  const diploCatBtn = e.target.closest('button[data-diplo-cat]');
  if (diploCatBtn && liveState) {
    uiState.diploActionCat = diploCatBtn.dataset.diploCat;
    const top = uiState.navStack[uiState.navStack.length - 1];
    if (top && top.tab === 'country_diplo') top.subTab = uiState.diploActionCat;
    closeInfoBalloon();
    renderActivePanel();
    return;
  }

  const btn = e.target.closest('button[data-action]');
  if (!btn || !liveState) return;
  const action = btn.dataset.action;

  if (action === 'clear-mission-focus') {
    uiState.missionFocusId = null;
    renderActivePanel();
  } else if (action === 'build-factory') {
    dispatchWorkerAction({
      type: 'BUILD_FACTORY',
      provIdx: Number(btn.dataset.prov),
      factoryKind: btn.dataset.kind
    });
  } else if (action === 'toggle-factory') {
    dispatchWorkerAction({
      type: 'TOGGLE_FACTORY',
      provIdx: Number(btn.dataset.prov),
      factoryKind: btn.dataset.kind
    });
  } else if (action === 'upgrade-infra') {
    dispatchWorkerAction({
      type: 'UPGRADE_INFRA',
      provIdx: Number(btn.dataset.prov)
    });
  } else if (action === 'build-fort') {
    dispatchWorkerAction({
      type: 'BUILD_FORT',
      provIdx: Number(btn.dataset.prov)
    });
  } else if (action === 'build-barracks') {
    dispatchWorkerAction({
      type: 'BUILD_BARRACKS',
      provIdx: Number(btn.dataset.prov)
    });
  } else if (action === 'build-port') {
    dispatchWorkerAction({
      type: 'BUILD_PORT',
      provIdx: Number(btn.dataset.prov)
    });
  } else if (action === 'cancel-construction') {
    dispatchWorkerAction({
      type: 'CANCEL_CONSTRUCTION',
      projectId: btn.dataset.project
    });
  } else if (action === 'propose-peace') {
    const warId = btn.dataset.war;
    const draft = uiState.peaceDrafts[warId] || { terms: ['white_peace'], provIdxs: [] };
    const terms = Array.isArray(draft.terms) && draft.terms.length ? draft.terms : ['white_peace'];
    const selectedProvIdxs = Array.isArray(draft.provIdxs) ? draft.provIdxs : [];
    dispatchWorkerAction({
      type: 'PROPOSE_PEACE_TREATY',
      warId,
      terms,
      selectedProvIdxs
    });
    delete uiState.peaceDrafts[warId];
  } else if (action === 'reset-peace-draft') {
    const warId = btn.dataset.war;
    uiState.peaceDrafts[warId] = { terms: ['white_peace'], provIdxs: [] };
    renderActivePanel();
  } else if (action === 'set-focus') {
    const focusId = document.getElementById('sel-prov-focus')?.value;
    if (focusId) {
      dispatchWorkerAction({
        type: 'SET_PROVINCE_FOCUS',
        provIdx: Number(btn.dataset.prov),
        focusId
      });
    }
  } else if (action === 'set-stratum-focus') {
    const focusId = btn.dataset.focus;
    if (focusId) {
      dispatchWorkerAction({
        type: 'SET_PROVINCE_FOCUS',
        provIdx: Number(btn.dataset.prov),
        focusId
      });
    }
  } else if (action === 'clear-focus') {
    dispatchWorkerAction({
      type: 'CLEAR_PROVINCE_FOCUS',
      provIdx: Number(btn.dataset.prov)
    });
  } else if (action === 'open-country-diplo' || action === 'open-diplo-target') {
    const targetId = btn.dataset.country;
    uiState.diploFocusCountryId = targetId;
    const pId = liveState.playerCountryId;
    const pairKey = pId < targetId ? `${pId}__${targetId}` : `${targetId}__${pId}`;
    const rel = liveState.diplomacy?.[pairKey];
    uiState.diploActionCat = rel?.war ? 'guerra' : 'aproximar';
    pushPage('country_diplo');
  } else if (action === 'open-country-report') {
    const targetId = btn.dataset.country || liveState.playerCountryId;
    uiState.reportCountryId = targetId;
    uiState.reportsSubTab = 'individual';
    pushPage('reports', { subTab: 'individual', countryId: targetId });
  } else if (action === 'open-self-gov') {
    pushPage('government');
  } else if (action === 'switch-country') {
    clearMoveOrderMode();
    clearBattleSelection();
    dispatchWorkerAction({ type: 'SWITCH_COUNTRY', countryId: btn.dataset.country });
  } else if (action === 'trade-buy') {
    dispatchWorkerAction({ type: 'TRADE_MARKET', resourceId: btn.dataset.res, side: 'buy', amount: 25 });
  } else if (action === 'trade-sell') {
    dispatchWorkerAction({ type: 'TRADE_MARKET', resourceId: btn.dataset.res, side: 'sell', amount: 25 });
  } else if (action === 'pass-reform') {
    dispatchWorkerAction({ type: 'PASS_REFORM', reformId: btn.dataset.reform });
  } else if (action === 'change-gov') {
    const gov = document.getElementById('sel-gov-change')?.value;
    const ideology = document.getElementById('sel-ideo-change')?.value;
    dispatchWorkerAction({ type: 'CHANGE_GOV', government: gov, ideology });
  } else if (action === 'enact-decision') {
    dispatchWorkerAction({
      type: 'ENACT_DECISION',
      decisionId: btn.dataset.decision
    });
  } else if (action === 'open-diplo-mission') {
    uiState.missionFocusId = btn.dataset.mission;
    pushPage('diplomacy');
  } else if (action === 'cancel-diplo-mission') {
    dispatchWorkerAction({
      type: 'CANCEL_DIPLO_MISSION',
      missionId: btn.dataset.mission
    });
  } else if (action === 'diplo') {
    dispatchWorkerAction({
      type: 'DIPLO_ACTION',
      kind: btn.dataset.kind,
      targetId: btn.dataset.country,
      cbType: btn.dataset.cb || null
    });
  } else if (action === 'select-unit-panel') {
    const unitId = btn.dataset.unit;
    const unit = liveState.units?.find((u) => u.id === unitId);
    if (unit) {
      uiState.selectedUnitId = unit.id;
      uiState.selectedUnitIds = [unit.id];
      uiState.armySubTab = 'contingente';
      uiState.armyDomainFilter = unit.domain;
      mapRenderer.setSelectedUnit(unit.id);
      pushPage('army', { subTab: 'contingente' });
    }
  } else if (action === 'open-recruit-here') {
    uiState.recruitProvIdx = Number(btn.dataset.prov);
    uiState.recruitPickerOpen = false;
    uiState.recruitProvSearch = '';
    uiState.armySubTab = 'recrutamento';
    pushPage('army', { subTab: 'recrutamento' });
  } else if (action === 'toggle-recruit-picker') {
    uiState.recruitPickerOpen = !uiState.recruitPickerOpen;
    if (uiState.recruitPickerOpen) uiState.recruitProvSearch = '';
    renderActivePanel();
    if (uiState.recruitPickerOpen) {
      const inp = document.getElementById('inp-recruit-prov-search');
      if (inp) inp.focus({ preventScroll: true });
    }
  } else if (action === 'pick-recruit-prov') {
    const provIdx = Number(btn.dataset.prov);
    if (Number.isFinite(provIdx)) {
      uiState.recruitProvIdx = provIdx;
      uiState.recruitPickerOpen = false;
      uiState.recruitProvSearch = '';
      renderActivePanel();
    }
  } else if (action === 'cancel-recruit') {
    const queueId = btn.dataset.queue;
    if (queueId) {
      dispatchWorkerAction({ type: 'CANCEL_RECRUIT', queueId });
    }
  } else if (action === 'recruit-unit') {
    const ownerId = liveState?.playerCountryId;
    const owned = (liveState?.provinces || []).filter((p) => p && p.ownerId === ownerId && p.inTheater !== false);
    const resolvedProv = owned.some((p) => p.idx === uiState.recruitProvIdx)
      ? uiState.recruitProvIdx
      : (owned[0]?.idx ?? null);
    if (resolvedProv !== null && Number.isFinite(Number(resolvedProv))) {
      const provIdx = Number(resolvedProv);
      uiState.recruitProvIdx = provIdx;
      const rawCount = btn.dataset.count || '1';
      dispatchWorkerAction({
        type: 'RECRUIT_UNIT',
        provIdx,
        unitType: btn.dataset.unitType,
        count: rawCount === 'max' ? 'max' : Math.max(1, Number(rawCount) || 1)
      });
    }
  } else if (action === 'mass-recruit') {
    dispatchWorkerAction({
      type: 'MASS_RECRUIT',
      unitType: btn.dataset.unitType || 'infantry'
    });
  } else if (action === 'assign-air-support') {
    const airUnitId = btn.dataset.air || document.getElementById(`sel-air-for-${btn.dataset.target}`)?.value;
    const targetUnitId = btn.dataset.target || document.getElementById(`sel-air-target-${btn.dataset.air}`)?.value;
    if (!airUnitId || !targetUnitId) {
      showToast('Selecione uma aeronave e uma unidade terrestre/naval para alocar.');
      return;
    }
    dispatchWorkerAction({ type: 'ASSIGN_AIR_SUPPORT', airUnitId, targetUnitId });
  } else if (action === 'clear-air-support') {
    dispatchWorkerAction({ type: 'CLEAR_AIR_SUPPORT', airUnitId: btn.dataset.air });
  } else if (action === 'merge-units-here') {
    const ids = String(btn.dataset.unitIds || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (ids.length >= 2) {
      dispatchWorkerAction({
        type: 'MERGE_UNITS',
        unitIds: ids
      });
    }
  } else if (action === 'split-unit') {
    dispatchWorkerAction({
      type: 'SPLIT_UNIT',
      unitId: btn.dataset.unit
    });
  } else if (action === 'split-unit-auto') {
    dispatchWorkerAction({
      type: 'SPLIT_UNIT',
      unitId: btn.dataset.unit,
      mode: 'auto'
    });
  } else if (action === 'split-unit-manual') {
    const input = document.getElementById(`split-amount-${btn.dataset.unit}-${btn.dataset.typeId}`);
    dispatchWorkerAction({
      type: 'SPLIT_UNIT',
      unitId: btn.dataset.unit,
      typeId: btn.dataset.typeId,
      amount: Number(input?.value || 0)
    });
  } else if (action === 'disband-unit') {
    dispatchWorkerAction({
      type: 'DISBAND_UNIT',
      unitId: btn.dataset.unit
    });
  } else if (action === 'locate-unit') {
    const unit = liveState.units?.find((u) => u.id === btn.dataset.unit);
    if (unit) {
      mapRenderer.focusLonLat(unit.lon, unit.lat);
      selectUnitOnMap(unit.id, true);
    }
  } else if (action === 'order-move-map') {
    startMoveOrderMode(btn.dataset.unit);
  } else if (action === 'move-unit-select') {
    const unitId = btn.dataset.unit;
    const selEl = document.getElementById(`sel-dest-${unitId}`);
    const destProvIdx = Number(selEl?.value);
    if (Number.isFinite(destProvIdx)) {
      dispatchWorkerAction({
        type: 'MOVE_UNIT',
        unitId,
        destProvIdx
      });
    }
  } else if (action === 'cancel-unit-move') {
    dispatchWorkerAction({
      type: 'CANCEL_UNIT_MOVE',
      unitId: btn.dataset.unit
    });
  } else if (action === 'retreat-unit') {
    dispatchWorkerAction({
      type: 'RETREAT_UNIT',
      unitId: btn.dataset.unit
    });
  } else if (action === 'focus-battle') {
    const b = (liveState.battles || []).find((x) => x.id === btn.dataset.battle);
    if (b) {
      mapRenderer.focusLonLat(b.lon, b.lat);
      selectBattleOnMap(b.id);
      closePanel();
    }
  } else if (action === 'focus-prov') {
    const pIdx = Number(btn.dataset.prov);
    if (liveState.provinces[pIdx] && liveState.provinces[pIdx].inTheater !== false) {
      uiState.selectedProvIdx = pIdx;
      uiState.selectedIcon = null;
      uiState.provinceSubTab = 'resumo';
      mapRenderer.setSelectedProvince(pIdx, null);
      mapRenderer.focusProvince(pIdx);
      pushPage('province', { provIdx: pIdx, subTab: 'resumo' });
    }
  } else if (action === 'focus-country') {
    const cid = btn.dataset.country;
    const prov =
      liveState.provinces.find((p) => p && p.ownerId === cid && p.inTheater !== false && p.isCapital) ||
      liveState.provinces.find((p) => p && p.ownerId === cid && p.inTheater !== false);
    if (prov) {
      uiState.selectedProvIdx = prov.idx;
      uiState.selectedIcon = null;
      mapRenderer.setSelectedProvince(prov.idx, null);
      mapRenderer.focusProvince(prov.idx);
      closePanel();
    }
  } else if (action === 'save-now') {
    const slotId = `slot_${Date.now()}`;
    const player = liveState.countries[liveState.playerCountryId];
    const label = `${player?.baseName || liveState.playerCountryId} · ${MONTHS_PT[liveState.month - 1]} ${liveState.year}`;
    await saveWorldState(liveState);
    await saveNamedSlot(slotId, label, liveState);
    uiState.saveSlots = await listNamedSlots();
    renderActivePanel();
    showToast('Campanha salva no IndexedDB local.');
  } else if (action === 'load-slot') {
    const loaded = await loadNamedSlot(btn.dataset.slot);
    if (loaded) {
      stopLoop();
      clearMoveOrderMode();
      clearBattleSelection();
      toastedBattleIds.clear();
      simWorker.postMessage({ type: 'INIT', payload: loaded });
      await saveWorldState(loaded);
      lastDbSyncMs = Date.now();
      showToast('Campanha carregada do IndexedDB.');
    }
  } else if (action === 'delete-slot') {
    await deleteNamedSlot(btn.dataset.slot);
    uiState.saveSlots = await listNamedSlots();
    renderActivePanel();
    showToast('Salvamento removido.');
  } else if (action === 'open-era-modal') {
    openCampaignStartScreen(Boolean(liveState));
  } else if (action === 'export-json') {
    const blob = new Blob([JSON.stringify(liveState)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hegemonia_${liveState.playerCountryId}_${liveState.year}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON exportado.');
  }
});

// Panel Input & Slider Delegation
elPanelBody.addEventListener('input', (e) => {
  const target = e.target;
  if (target.id === 'inp-diplo-search') {
    uiState.diploSearch = target.value;
    renderActivePanel();
    const reInput = document.getElementById('inp-diplo-search');
    if (reInput) {
      reInput.focus();
      reInput.setSelectionRange(reInput.value.length, reInput.value.length);
    }
  }
  if (target.id === 'inp-states-search') {
    uiState.statesSearch = target.value;
    renderActivePanel();
    const reInput = document.getElementById('inp-states-search');
    if (reInput) {
      reInput.focus();
      reInput.setSelectionRange(reInput.value.length, reInput.value.length);
    }
  }
  if (target.id === 'inp-reports-search') {
    const selStart = target.selectionStart ?? target.value.length;
    const selEnd = target.selectionEnd ?? target.value.length;
    uiState.reportsSearch = target.value;
    renderActivePanel();
    const reInput = document.getElementById('inp-reports-search');
    if (reInput) {
      reInput.focus({ preventScroll: true });
      reInput.setSelectionRange(selStart, selEnd);
    }
  }
  if (target.id === 'inp-recruit-prov-search') {
    uiState.recruitProvSearch = target.value;
    const needle = target.value.trim().toLowerCase();
    const drawer = target.closest('.custom-picker-drawer');
    if (drawer) {
      let visibleCount = 0;
      drawer.querySelectorAll('.custom-picker-opt').forEach((opt) => {
        const hay = opt.dataset.search || '';
        const hide = Boolean(needle && !hay.includes(needle));
        opt.hidden = hide;
        if (!hide) visibleCount += 1;
      });
      const emptyEl = drawer.querySelector('.custom-picker-empty');
      if (emptyEl) emptyEl.hidden = visibleCount > 0;
    }
  }
  if (target.id === 'inp-infra-search') {
    uiState.infraSearch = target.value;
    const needle = target.value.trim().toLowerCase();
    const listEl = document.getElementById('infra-prov-list');
    if (listEl) {
      listEl.querySelectorAll('.infra-prov-row').forEach((row) => {
        const hay = row.dataset.infraSearchKey || '';
        row.hidden = Boolean(needle && !hay.includes(needle));
      });
    }
  }
  if (target.dataset && target.dataset.budget) {
    const topLabel = target.previousElementSibling?.querySelector('.tabular');
    if (topLabel) topLabel.textContent = `${target.value}%`;
  }
  if (target.dataset && target.dataset.provinceTax) {
    const topLabel = target.previousElementSibling?.querySelector('.tabular');
    if (topLabel) topLabel.textContent = `${target.value}%`;
  }
});

document.addEventListener('click', (e) => {
  if (!uiState.recruitPickerOpen) return;
  if (!e.target?.closest?.('.custom-picker')) {
    uiState.recruitPickerOpen = false;
    uiState.recruitProvSearch = '';
    renderActivePanel();
  }
});

elPanelBody.addEventListener('change', async (e) => {
  const target = e.target;
  if (target.dataset && target.dataset.provinceTax) {
    dispatchWorkerAction({
      type: 'UPDATE_PROVINCE_TAX',
      provIdx: Number(target.dataset.provinceTax),
      taxRate: Number(target.value) / 100
    });
  } else if (target.dataset && target.dataset.budget) {
    dispatchWorkerAction({
      type: 'UPDATE_BUDGET',
      [target.dataset.budget]: Number(target.value) / 100
    });
  } else if (target.id === 'sel-diplo-cont') {
    uiState.diploContinent = target.value;
    renderActivePanel();
  } else if (target.id === 'sel-diplo-status') {
    uiState.diploStatus = target.value;
    renderActivePanel();
  } else if (target.id === 'sel-report-country') {
    uiState.reportCountryId = target.value;
    const top = uiState.navStack[uiState.navStack.length - 1];
    if (top && top.tab === 'reports') top.countryId = target.value;
    renderActivePanel();
  } else if (target.dataset?.peaceTerm && target.dataset?.war) {
    const warId = target.dataset.war;
    const termId = target.dataset.peaceTerm;
    const cur = uiState.peaceDrafts[warId] || { terms: ['white_peace'], provIdxs: [] };
    let nextTerms = Array.isArray(cur.terms) ? [...cur.terms] : [];
    if (target.checked) {
      if (termId === 'white_peace') {
        nextTerms = ['white_peace'];
      } else {
        nextTerms = nextTerms.filter((t) => t !== 'white_peace');
        if (!nextTerms.includes(termId)) nextTerms.push(termId);
      }
    } else {
      nextTerms = nextTerms.filter((t) => t !== termId);
      if (nextTerms.length === 0) nextTerms = ['white_peace'];
    }
    uiState.peaceDrafts[warId] = {
      terms: nextTerms,
      provIdxs: nextTerms.includes('cede_occupied') ? [...(cur.provIdxs || [])] : []
    };
    renderActivePanel();
  } else if (target.dataset?.peaceProv && target.dataset?.war) {
    const warId = target.dataset.war;
    const pIdx = Number(target.dataset.peaceProv);
    const cur = uiState.peaceDrafts[warId] || { terms: ['cede_occupied'], provIdxs: [] };
    let nextProvs = Array.isArray(cur.provIdxs) ? [...cur.provIdxs] : [];
    if (target.checked) {
      if (!nextProvs.includes(pIdx)) nextProvs.push(pIdx);
    } else {
      nextProvs = nextProvs.filter((x) => x !== pIdx);
    }
    uiState.peaceDrafts[warId] = {
      terms: Array.isArray(cur.terms) && cur.terms.length ? [...cur.terms] : ['cede_occupied'],
      provIdxs: nextProvs
    };
    renderActivePanel();
  } else if (target.id === 'inp-import-json' && target.files?.[0]) {
    try {
      const txt = await target.files[0].text();
      const parsed = JSON.parse(txt);
      if (parsed && Array.isArray(parsed.provinces) && parsed.countries) {
        stopLoop();
        clearMoveOrderMode();
        toastedBattleIds.clear();
        simWorker.postMessage({ type: 'INIT', payload: parsed });
        await saveWorldState(parsed);
        lastDbSyncMs = Date.now();
        showToast('Backup JSON importado para o IndexedDB.');
      } else {
        showToast('Arquivo JSON inválido.');
      }
    } catch {
      showToast('Erro ao ler arquivo JSON.');
    }
  }
});

// Campaign Start Screen events
if (elCampBody) {
  elCampBody.addEventListener('click', async (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    const actBtn = target.closest('button[data-action]');
    const act = actBtn?.dataset?.action;

    if (act === 'camp-mode-choice') {
      uiState.campaignScreenMode = 'choice';
      renderCampaignOverlay(Boolean(liveState));
      if (elCampScreen) elCampScreen.scrollTop = 0;
      return;
    }

    if (act === 'camp-mode-new') {
      uiState.campaignScreenMode = 'new';
      renderCampaignOverlay(Boolean(liveState));
      if (elCampScreen) elCampScreen.scrollTop = 0;
      return;
    }

    if (act === 'camp-mode-load') {
      await refreshCampaignSaveList();
      uiState.campaignScreenMode = 'load';
      renderCampaignOverlay(Boolean(liveState));
      if (elCampScreen) elCampScreen.scrollTop = 0;
      return;
    }

    if (act === 'camp-load-active') {
      const saved = await loadWorldState();
      if (!saved) {
        showToast('Nenhuma sessão salva encontrada.');
        await refreshCampaignSaveList();
        renderCampaignOverlay(Boolean(liveState));
        return;
      }
      const cName = saved.countries?.[saved.playerCountryId]?.baseName || saved.playerCountryId || '';
      await activateWorldState(saved, {
        resetCamera: true,
        toastMsg: `Campanha carregada: ${cName} (${saved.year})`
      });
      return;
    }

    if (act === 'camp-load-slot') {
      const slotId = actBtn.dataset.slot;
      const loaded = await loadNamedSlot(slotId);
      if (!loaded) {
        showToast('Não foi possível carregar este salvamento.');
        return;
      }
      const cName = loaded.countries?.[loaded.playerCountryId]?.baseName || loaded.playerCountryId || '';
      await activateWorldState(loaded, {
        resetCamera: true,
        toastMsg: `Save carregado: ${cName} (${loaded.year})`
      });
      return;
    }

    if (act === 'camp-delete-slot') {
      const slotId = actBtn.dataset.slot;
      await deleteNamedSlot(slotId);
      await refreshCampaignSaveList();
      renderCampaignOverlay(Boolean(liveState));
      showToast('Salvamento excluído.');
      return;
    }

    if (act === 'select-campaign') {
      uiState.selectedCampaignId = actBtn.dataset.campaign;
      const camp = getCampaignById(uiState.selectedCampaignId);
      uiState.selectedCampaignCountryId = camp.defaultCountry;
      renderCampaignOverlay(Boolean(liveState));
      return;
    }

    const closeBtn = target.closest('#btn-continue-campaign, #btn-close-campaign-screen');
    if (closeBtn) {
      if (!liveState) return;
      closeCampaignStartScreen();
      mapRenderer.resetView();
      return;
    }

    const launchBtn = target.closest('#btn-launch-campaign');
    if (launchBtn) {
      const campId = launchBtn.dataset.campaign || uiState.selectedCampaignId || 'grand_1900';
      const camp = getCampaignById(campId);
      const selCountry = document.getElementById('sel-camp-country')?.value || camp.defaultCountry;
      const fresh = buildInitialWorldState(camp.startYear, selCountry, camp.id);
      await activateWorldState(fresh, {
        resetCamera: true,
        toastMsg: `${camp.title} iniciada (${camp.startYear})!`
      });
    }
  });

  elCampBody.addEventListener('change', (e) => {
    if (e.target.id === 'sel-camp-country') {
      uiState.selectedCampaignCountryId = e.target.value;
    }
  });
}

// Modal Actions
document.getElementById('btn-modal-close').addEventListener('click', (e) => {
  if (isMapSelectionClickGuarded(e)) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  closeModal();
});
elModalBackdrop.addEventListener('click', (e) => {
  if (isMapSelectionClickGuarded(e)) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  if (e.target === elModalBackdrop) closeModal();
});

elModalBody.addEventListener('click', async (e) => {
  if (isMapSelectionClickGuarded(e)) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  const modalBtn = e.target.closest('button[data-action]');
  if (modalBtn && liveState) {
    const action = modalBtn.dataset.action;
    if (action === 'event-choice') {
      const eventId = modalBtn.dataset.eventId;
      const choiceId = modalBtn.dataset.choiceId;
      dispatchWorkerAction({ type: 'CHOOSE_EVENT_OPTION', eventId, choiceId });
      closeModal();
      return;
    }
    if (action === 'modal-assign-air-support') {
      const airUnitId = modalBtn.dataset.air || document.getElementById(`modal-air-for-${modalBtn.dataset.target}`)?.value;
      const targetUnitId = modalBtn.dataset.target || document.getElementById(`modal-air-target-${modalBtn.dataset.air}`)?.value;
      if (!airUnitId || !targetUnitId) {
        showToast('Selecione uma aeronave e uma unidade terrestre/naval para alocar.');
        return;
      }
      dispatchWorkerAction({ type: 'ASSIGN_AIR_SUPPORT', airUnitId, targetUnitId });
      closeModal();
      return;
    }
    if (action === 'modal-clear-air-support') {
      dispatchWorkerAction({ type: 'CLEAR_AIR_SUPPORT', airUnitId: modalBtn.dataset.air });
      closeModal();
      return;
    }
    if (action === 'modal-focus-unit') {
      const u = liveState.units?.find((x) => x.id === modalBtn.dataset.unit);
      if (u) mapRenderer.focusLonLat(u.lon, u.lat);
      closeModal();
      return;
    }
    if (action === 'modal-move-unit') {
      const unitId = modalBtn.dataset.unit;
      closeModal();
      startMoveOrderMode(unitId);
      return;
    }
    if (action === 'modal-select-category') {
      const u = liveState.units?.find((x) => x.id === modalBtn.dataset.unit);
      closeModal();
      if (u) selectUnitCategoryOnMap(u);
      return;
    }
    if (action === 'modal-stop-unit') {
      dispatchWorkerAction({ type: 'CANCEL_UNIT_MOVE', unitId: modalBtn.dataset.unit });
      return;
    }
    if (action === 'modal-retreat-unit') {
      dispatchWorkerAction({ type: 'RETREAT_UNIT', unitId: modalBtn.dataset.unit });
      closeModal();
      return;
    }
    if (action === 'modal-focus-battle') {
      const b = (liveState.battles || []).find((x) => x.id === modalBtn.dataset.battle);
      if (b) {
        mapRenderer.focusLonLat(b.lon, b.lat);
        selectBattleOnMap(b.id);
      }
      closeModal();
      return;
    }
    if (action === 'modal-open-army') {
      const u = liveState.units?.find((x) => x.id === modalBtn.dataset.unit);
      closeModal();
      if (u) {
        uiState.selectedUnitId = u.id;
        uiState.selectedUnitIds = [u.id];
        uiState.armySubTab = 'contingente';
        uiState.armyDomainFilter = u.domain;
        mapRenderer.setSelectedUnit(u.id);
        openRootPage('army', { subTab: 'contingente' });
      }
      return;
    }
    if (action === 'modal-open-diplo') {
      const targetId = modalBtn.dataset.country;
      closeModal();
      if (targetId && liveState.countries?.[targetId]) {
        uiState.diploFocusCountryId = targetId;
        const pId = liveState.playerCountryId;
        const pairKey = pId < targetId ? `${pId}__${targetId}` : `${targetId}__${pId}`;
        const rel = liveState.diplomacy?.[pairKey];
        uiState.diploActionCat = rel?.war ? 'guerra' : 'aproximar';
        openRootPage('country_diplo');
      }
      return;
    }
  }

  if (e.target.id === 'btn-start-campaign') {
    const year = Number(document.getElementById('sel-new-era')?.value || 1900);
    const countryId = document.getElementById('sel-new-country')?.value || 'BR';
    stopLoop();
    clearMoveOrderMode();
    clearBattleSelection();
    toastedBattleIds.clear();
    const fresh = buildInitialWorldState(year, countryId);
    simWorker.postMessage({ type: 'INIT', payload: fresh });
    await saveWorldState(fresh);
    lastDbSyncMs = Date.now();
    const firstProv =
      fresh.provinces.find((p) => p && p.ownerId === fresh.playerCountryId && p.inTheater !== false && p.isCapital) ||
      fresh.provinces.find((p) => p && p.ownerId === fresh.playerCountryId && p.inTheater !== false);
    if (firstProv) {
      uiState.selectedProvIdx = firstProv.idx;
      uiState.selectedIcon = null;
      mapRenderer.setSelectedProvince(firstProv.idx, null);
      mapRenderer.focusProvince(firstProv.idx);
    }
    closeModal();
    showToast(`Campanha iniciada em ${year}!`);
  }
});

// PWA Install Flow & Service Worker Registration
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  uiState.deferredInstallPrompt = e;
  updateInstallUI();
});

window.addEventListener('appinstalled', () => {
  uiState.isStandalone = true;
  uiState.deferredInstallPrompt = null;
  updateInstallUI();
  showToast('Hegemonia instalado como aplicativo offline.');
});

elInstallBtn.addEventListener('click', async () => {
  if (uiState.deferredInstallPrompt) {
    await uiState.deferredInstallPrompt.prompt();
    const choice = await uiState.deferredInstallPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      uiState.deferredInstallPrompt = null;
      updateInstallUI();
    }
  } else if (uiState.isIOS) {
    openModal(
      'Instalar no iPhone / iPad',
      `<p>Para jogar 100% offline na tela inicial:</p>
       <ol style="padding-left:18px;margin:0;display:flex;flex-direction:column;gap:8px;">
         <li>Toque no botão <strong>Compartilhar</strong> na barra do Safari.</li>
         <li>Role e toque em <strong>Adicionar à Tela de Início</strong>.</li>
       </ol>`
    );
  }
});

window.addEventListener('online', () => {
  uiState.isOnline = true;
  if (uiState.activeTab === 'archive') renderActivePanel();
});

window.addEventListener('offline', () => {
  uiState.isOnline = false;
  showToast('Modo offline ativo — operando localmente.');
  if (uiState.activeTab === 'archive') renderActivePanel();
});

let resizeTimer = null;
const scheduleMapResize = () => {
  if (typeof document !== 'undefined' && document.hidden) return;
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    resizeTimer = null;
    if (typeof document !== 'undefined' && document.hidden) return;
    mapRenderer.resize();
  }, 90);
};
const mapStageResizeObserver = typeof ResizeObserver !== 'undefined' && mapRenderer.canvas?.parentElement
  ? new ResizeObserver(scheduleMapResize)
  : null;
if (mapStageResizeObserver) {
  mapStageResizeObserver.observe(mapRenderer.canvas.parentElement);
} else {
  window.addEventListener('resize', scheduleMapResize);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (dbSyncTimer) {
      clearTimeout(dbSyncTimer);
      dbSyncTimer = null;
    }
    mapRenderer.setRenderSuspended(true);
    mapRenderer.releaseTransientCanvases();
  } else {
    syncMapRenderSuspension();
    mapRenderer.resize();
  }
});

window.addEventListener('pagehide', () => {
  if (dbSyncTimer) {
    clearTimeout(dbSyncTimer);
    dbSyncTimer = null;
  }
  mapRenderer.setRenderSuspended(true);
  mapRenderer.releaseTransientCanvases();
});

// Bootstrap Application
async function bootstrap() {
  try {
    if (import.meta.env.PROD) {
      registerSW({
        immediate: true,
        onOfflineReady() {
          uiState.swReady = true;
          if (uiState.activeTab === 'archive') renderActivePanel();
        }
      });
    } else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const reg of regs) reg.unregister();
      }).catch(() => {});
    }
  } catch {
    // SW registration optional in restricted sandboxes
  }

  updateInstallUI();
  syncMapModeUI();

  // Sempre abre imediatamente a tela inicial de escolha (Nova Campanha ou Carregar Existente).
  // Os metadados dos saves são carregados em paralelo dentro de openCampaignStartScreen sem bloquear nem entrar no mapa.
  liveState = null;
  openCampaignStartScreen(false, 'choice');
}

bootstrap();
