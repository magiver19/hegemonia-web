import { ALL_PROVINCES, getEraKeyForYear, getCountryEraProfile } from '../data/provinces/index.js';
import { CONTINENT_MAP } from '../data/continents.js';
import {
  RESOURCES,
  RESOURCE_MAP,
  MANUFACTURED_RESOURCES,
  getFactoryEraName,
  getMaxFactoryLevelForYear,
  getMaxInfraForYear,
  getInfraEraLabel,
  getMaxFortLevelForYear,
  getMaxBarracksForYear,
  getMaxPortForYear,
  getFactoryBuildCost,
  getInfraBuildCost,
  getBarracksBuildCost,
  getPortBuildCost,
  getBuildingDurationDays,
  getBuildingShortKind,
  getNextEraUnlockHint
} from '../data/resources.js';
import { GOVERNMENTS, IDEOLOGIES, REFORMS } from '../data/governments.js';
import { ERA_BOOKMARKS, COUNTRY_MAP, getCountryFlag } from '../data/countries.js';
import { CAMPAIGNS, getCampaignById, isProvinceInCampaign } from '../data/campaigns.js';
import { CULTURES, RELIGIONS } from '../data/cultures_religions.js';
import { MAP_MODES, MAP_MODE_MAP, normalizeModeId, getLegendItems, getSubFilterOptions } from '../map/map-config.js';
import {
  CLIMATE_ZONES,
  classifyProvinceClimate,
  getSeasonalClimateState,
  NATIONAL_FOCUSES,
  NATIONAL_FOCUS_MAP,
  evaluateProvinceFocus,
  computeDetailedPopStrata,
  evaluateWarReadiness
} from '../engine/economy-sim.js';
import {
  UNIT_TYPES,
  UNIT_TYPE_MAP,
  UNIT_DOMAINS,
  getUnitDisplayName,
  getUnitEraSpec,
  getMilitaryEra,
  isUnitUnlocked,
  getNextEraUnlockInfo,
  getEffectiveUnitSpeed,
  getEffectiveAirRange,
  getUnitStrengthPct,
  getUnitBatchSize,
  getUnitReserveCostK,
  getUnitRecruitDays,
  computeUnitStats,
  getProvinceReserveInfo,
  getCountryReserveInfo,
  formatFormationLabel,
  formatUnitStrength,
  formatCasualties,
  getUnitMoraleColor,
  isUnitMixedFormation,
  getUnitPureCategory
} from '../data/units.js';
import { getUnitSpriteAssetUrl } from '../map/unit-sprites.js';
import { getResourcePoleInfo, getIndustrialPoleInfo, getActiveResourceId } from '../map/resource-poles.js';
import {
  isProvinceNavigableCoastal,
  getRoutingTopology,
  getProvinceAccessStatus
} from '../engine/unit-routing.js';
import { getMoraleOffenseMult, isUnitRecovering, CONTACT_RADIUS_KM, evaluateInvasionViability } from '../engine/combat-engine.js';
import {
  buildVisionContext,
  isProvinceVisible,
  isUnitVisible,
  isBattleVisible,
  getMaskedMilitaryIntel,
  getUnitVisionRadiusKm,
  hasFullCountryIntel,
  hasStrictOwnCountryIntel,
  hasStrictOwnProvinceIntel,
  formatApproxPopRange
} from '../engine/fog-of-war.js';
import {
  STATUS_TIERS,
  SUBJECT_TYPES,
  DIPLO_ACTION_DEFS,
  getInfamyTier,
  getEraCasusBelliCatalog,
  getSubjectsOf,
  getOverlordOf,
  computeGlobalRanking,
  getMarketPrestigePrivileges,
  getDiploPointGainPerDay,
  getAvailableDecisions,
  getSphereStandings
} from '../engine/geopolitics.js';
import {
  MAX_FORT_LEVEL,
  getFortBuildCost,
  PEACE_TERM_DEFS,
  evaluatePeaceOffer,
  getProvincePeaceCost
} from '../engine/war-engine.js';

function fmtCoords(center) {
  if (!Array.isArray(center) || center.length < 2) return '—';
  const [lon, lat] = center;
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'L' : 'O';
  return `${Math.abs(lat).toFixed(2)}° ${ns}, ${Math.abs(lon).toFixed(2)}° ${ew}`;
}

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function fmtPop(thousands) {
  if (thousands >= 1000) return `${(thousands / 1000).toFixed(2)}M`;
  return `${thousands}k`;
}

function fmtMoney(val) {
  const sign = val < 0 ? '-' : '';
  return `${sign}£${Math.abs(Math.round(val)).toLocaleString('pt-BR')}`;
}

function fmtTrend(val, { decimals = 1, prefix = '', suffix = '', invert = false } = {}) {
  const num = Number(val || 0);
  const abs = Math.abs(num);
  const eps = Math.pow(10, -(decimals + 1));
  if (abs < eps) {
    return `<span class="trend-badge is-flat tabular">• 0${suffix}</span>`;
  }
  const isUp = num > 0;
  const good = invert ? !isUp : isUp;
  const cls = good ? 'is-up' : 'is-down';
  const arrow = isUp ? '▲' : '▼';
  const sign = isUp ? '+' : '-';
  return `<span class="trend-badge ${cls} tabular">${arrow} ${sign}${prefix}${abs.toFixed(decimals)}${suffix}</span>`;
}

function makePairKey(a, b) {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

const TERRAIN_INFO = {
  plains: { label: 'Planícies', defPct: 0, speedPct: 0 },
  farmland: { label: 'Terras Agrícolas', defPct: 0, speedPct: 0 },
  steppe: { label: 'Estepe', defPct: -2, speedPct: 0 },
  savanna: { label: 'Savana', defPct: 2, speedPct: 0 },
  urban: { label: 'Urbano', defPct: 0, speedPct: 15 },
  coastal: { label: 'Litoral', defPct: 2, speedPct: 0 },
  forest: { label: 'Floresta', defPct: 12, speedPct: -16 },
  jungle: { label: 'Selva Tropical', defPct: 14, speedPct: -32 },
  marsh: { label: 'Pântano', defPct: 14, speedPct: -10 },
  desert: { label: 'Deserto', defPct: 6, speedPct: -24 },
  tundra: { label: 'Tundra / Gelo', defPct: 6, speedPct: -34 },
  hills: { label: 'Colinas', defPct: 15, speedPct: -10 },
  mountain: { label: 'Montanhas', defPct: 26, speedPct: -38 },
  mountains: { label: 'Montanhas', defPct: 26, speedPct: -38 }
};

function getTerrainInfo(terrain) {
  return TERRAIN_INFO[terrain] || { label: terrain || 'Planícies', defPct: 0, speedPct: 0 };
}

function fmtSignedPct(val) {
  if (!val) return '0%';
  return `${val > 0 ? '+' : ''}${val}%`;
}

function infoIconSvg() {
  return `<svg class="info-ico-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`;
}

function menuIconSvg(paths, cls = 'menu-cat-ico') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

function infoAttrs(title, lines, meta = '') {
  const bodyText = Array.isArray(lines) ? lines.filter(Boolean).join('\n') : String(lines || '');
  const metaAttr = meta ? ` data-info-meta="${esc(meta)}"` : '';
  return `data-info-title="${esc(title)}" data-info-body="${esc(bodyText)}"${metaAttr}`;
}

function renderInfoIconBtn(title, lines, meta = '', label = '') {
  return `<button type="button" class="info-icon-btn" ${infoAttrs(title, lines, meta)} aria-label="Mais informações: ${esc(title)}" aria-expanded="false">${infoIconSvg()}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
}

function renderPageTop({ title, role, metaHtml = '', actionsHtml = '', info = null }) {
  const infoBtn = info ? renderInfoIconBtn(info.title, info.lines, info.meta || '', info.label || '') : '';
  const rightHtml = actionsHtml || infoBtn ? `<div class="page-top-actions">${actionsHtml}${infoBtn}</div>` : '';
  return `
    <header class="page-top">
      <div class="page-top-main">
        <h2 class="page-top-title">${esc(title)}</h2>
        ${role ? `<p class="page-top-role">${esc(role)}</p>` : ''}
        ${metaHtml ? `<div class="page-top-meta tabular">${metaHtml}</div>` : ''}
      </div>
      ${rightHtml}
    </header>
  `;
}

function renderSubTabs(dataAttr, tabs, activeId, ariaLabel = 'Submenus') {
  const buttons = tabs
    .map(
      (t) => `
      <button type="button" class="subtab-btn ${t.id === activeId ? 'is-active' : ''}" role="tab" aria-selected="${t.id === activeId}" ${dataAttr}="${esc(t.id)}">${esc(t.label)}</button>
    `
    )
    .join('');
  return `
    <div class="subtabs-bar" role="tablist" aria-label="${esc(ariaLabel)}">
      <div class="subtabs-track">${buttons}</div>
    </div>
  `;
}

function renderCategorySection(title, bodyHtml, { sub = '', info = null, actionHtml = '' } = {}) {
  const hasRight = Boolean(info || actionHtml);
  return `
    <section class="cat-section">
      <div class="cat-head">
        <div class="cat-head-copy">
          <h3 class="cat-title">${esc(title)}</h3>
          ${sub ? `<span class="cat-sub">${esc(sub)}</span>` : ''}
        </div>
        ${hasRight ? `<div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">${actionHtml}${info ? renderInfoIconBtn(info.title, info.lines, info.meta || '', info.label || '') : ''}</div>` : ''}
      </div>
      ${bodyHtml}
    </section>
  `;
}

function renderConstructionQueueCards(jobs, opts = {}) {
  if (!Array.isArray(jobs) || jobs.length === 0) return '';
  const highlightId = opts.highlightId || null;
  const showProvince = Boolean(opts.showProvince);
  return jobs
    .map((q) => {
      const totalDays = Math.max(1, Number(q.totalDays) || 1);
      const remDays = Math.max(0, Number(q.remainingDays) || 0);
      const pct = Math.max(4, Math.min(100, Math.round(((totalDays - remDays) / totalDays) * 100)));
      const kindTag = getBuildingShortKind(q.kind);
      const isHighlight = highlightId && q.id === highlightId;
      return `
        <div class="build-queue-card${q.paused ? ' is-paused' : ''}${isHighlight ? ' is-just-queued' : ''}" data-project-id="${esc(q.id)}">
          <div class="build-queue-head">
            <div class="list-main">
              <span class="list-title">
                <span class="build-kind-pill is-${esc(q.kind)}">${esc(kindTag)}</span>
                ${esc(q.label)} <span class="tabular" style="color:var(--accent);">→ Nv. ${q.targetLevel}</span>
              </span>
              <span class="meta-line tabular">
                ${showProvince ? `<strong>${esc(q.provName)}</strong> · ` : ''}${
                  q.paused
                    ? '<span class="build-queue-paused">Obra pausada (província ocupada)</span>'
                    : `Conclusão em <strong>${remDays} d</strong> (de ${totalDays} d) · ${pct}%`
                }
              </span>
            </div>
            <div style="display:inline-flex;align-items:center;gap:5px;flex-shrink:0;">
              ${showProvince ? `<button type="button" class="btn btn-sm" data-action="focus-prov" data-prov="${q.provIdx}">Ver</button>` : ''}
              <button type="button" class="btn btn-sm btn-danger" data-action="cancel-construction" data-project="${esc(q.id)}" title="Cancelar obra e estornar 80% (£${Math.round((q.costGold || 0) * 0.8)})">Cancelar</button>
            </div>
          </div>
          <div class="build-queue-bar" aria-label="Progresso da obra: ${pct}%">
            <div class="build-queue-fill${q.paused ? ' is-paused' : ' is-active'}" style="width:${pct}%;"></div>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderProvinceInfrastructure(state, prov, owner, player, isPlayerOwned) {
  const year = state.year || 1900;
  const econ = prov.economy || {};
  const taxRate = Number(prov.taxRate ?? owner?.taxRate ?? 0.32);
  const maxInfra = getMaxInfraForYear(year, player?.civilized === false);
  const maxFort = Math.min(MAX_FORT_LEVEL, getMaxFortLevelForYear(year));
  const maxBarracks = getMaxBarracksForYear(year, player?.civilized === false);
  const maxPort = getMaxPortForYear(year, player?.civilized === false);
  const provJobs = (state.constructionQueue || []).filter((q) => q && q.provIdx === prov.idx && q.ownerId === prov.ownerId);
  const findJob = (kind, subKind = null) => provJobs.find((q) => q.kind === kind && (q.subKind || null) === (subKind || null)) || null;
  const totalFactories = MANUFACTURED_RESOURCES.reduce((sum, m) => sum + (prov.factories?.[m.id] || 0), 0);
  const hasPort = isProvinceNavigableCoastal(prov.idx);
  const unitRows = UNIT_TYPES
    .filter((ut) => isUnitUnlocked(ut.id, year, player?.civilized === false))
    .map((ut) => {
      const spec = getUnitEraSpec(ut.id, year);
      const batch = getUnitBatchSize(ut.id);
      const reserve = getUnitReserveCostK(ut.id, batch);
      const upkeepRate = ut.domain === 'land' ? 1.45 : ut.domain === 'naval' ? (ut.id === 'battleship' ? 12 : ut.id === 'cruiser' ? 7 : 6) : 1.15;
      const facilityBlocked = ut.domain === 'naval' ? (prov.portLevel || 0) < 1 : (prov.barracksLevel || 0) < 1;
      return `<article class="infra-catalog-card unit-catalog-card">
        <div class="list-main"><span class="list-title">${esc(spec?.name || ut.name)}</span><span class="list-sub">${esc(UNIT_DOMAINS[ut.domain]?.label || ut.domain)} · lote ${batch}k · reserva ${reserve.toFixed(1)}k</span></div>
        <div style="text-align:right"><span class="tabular">£${Math.round(ut.cost || 0)} recrut. · £${upkeepRate.toFixed(2)}/k/mês</span><br><span class="meta-line">${facilityBlocked ? 'Exige ' + (ut.domain === 'naval' ? 'porto' : 'quartel') : 'Disponível no quartel local'}</span></div>
      </article>`;
    }).join('');

  if (!isPlayerOwned) {
    return `<div class="prov-section" role="tabpanel" aria-label="Infraestrutura provincial restrita">
      <div class="reports-lock-banner"><strong>🔒 Infraestrutura restrita</strong><span>Construções, quartéis, fábricas, estoque militar e impostos de ${esc(prov.name)} pertencem ao país soberano.</span></div>
      ${renderCategorySection('Leitura pública', `<div class="prov-kv-list"><div class="prov-kv-row"><span class="prov-kv-key">Infraestrutura</span><span class="prov-kv-val">Nv. ${prov.infraLevel}/${maxInfra}</span></div><div class="prov-kv-row"><span class="prov-kv-key">Fábricas visíveis</span><span class="prov-kv-val">${totalFactories} nível(is)</span></div><div class="prov-kv-row"><span class="prov-kv-key">Acesso marítimo</span><span class="prov-kv-val">${hasPort ? 'Porto navegável' : 'Sem porto navegável'}</span></div></div>`)}
    </div>`;
  }

  const buildingCard = (title, level, max, kind, cost, detail, actionLabel) => {
    const job = findJob(kind);
    const blocked = Boolean(prov.occupiedBy) || level >= max;
    return `<article class="infra-catalog-card"><div class="list-main"><span class="list-title">${title}</span><span class="list-sub tabular">Nv. ${level}/${max} · ${detail}</span><span class="meta-line">Painel individual · ação exclusiva desta província</span></div>${job ? `<span class="build-status-badge${job.paused ? ' is-paused' : ''}">${job.paused ? 'Pausado' : `Em obra · ${job.remainingDays}d`}</span>` : `<button type="button" class="btn btn-sm" data-action="${kind === 'infra' ? 'upgrade-infra' : `build-${kind}`}" data-prov="${prov.idx}" ${blocked ? 'disabled' : ''}>${level >= max ? 'Limite da era' : `${actionLabel} (£${cost})`}</button>`}</article>`;
  };

  const factoryRows = MANUFACTURED_RESOURCES.map((m) => {
    const lvl = prov.factories?.[m.id] || 0;
    const isOpen = prov.factoryOperations?.[m.id]?.open !== false;
    const maxLvl = getMaxFactoryLevelForYear(m.id, year, player?.civilized === false);
    const job = findJob('factory', m.id);
    const atCap = totalFactories >= 5 || lvl >= maxLvl || Boolean(prov.occupiedBy) || getIndustrialPoleInfo(state.provinces, prov.idx)?.role !== 'pole';
    return `<article class="infra-catalog-card factory-catalog-card${job ? ' is-building' : ''}"><div class="list-main"><span class="list-title">${esc(getFactoryEraName(m.id, year))}</span><span class="list-sub tabular">Nível ${lvl}/${maxLvl} · ${lvl > 0 && !isOpen ? 'fechada' : 'operando'}</span><span class="meta-line">Produção provincial: ${(econ.factoryOutput || 0).toFixed(1)} unid./mês · orçamento do governo usado nas obras</span></div><div style="display:inline-flex;gap:5px;align-items:center;">${lvl > 0 ? `<button type="button" class="btn btn-sm" data-action="toggle-factory" data-prov="${prov.idx}" data-kind="${m.id}">${isOpen ? 'Fechar fábrica' : 'Abrir fábrica'}</button>` : ''}${job ? `<span class="build-status-badge">Em obra · ${job.remainingDays}d</span>` : `<button type="button" class="btn btn-sm" data-action="build-factory" data-prov="${prov.idx}" data-kind="${m.id}" ${atCap ? 'disabled' : ''}>${lvl >= maxLvl ? 'Limite' : totalFactories >= 5 ? 'Limite total 5' : `Aumentar nível (£${getFactoryBuildCost(lvl)})`}</button>`}</div></article>`;
  }).join('');

  return `<div class="prov-section province-infra-panel" role="tabpanel" aria-label="Infraestrutura de ${esc(prov.name)}">
    <div class="prov-kpi-strip">
      <div class="prov-stat-cell"><span class="kpi-label">Infraestrutura</span><span class="prov-stat-val tabular">Nv. ${prov.infraLevel}/${maxInfra}</span><span class="meta-line">Logística e capacidade local</span></div>
      <div class="prov-stat-cell"><span class="kpi-label">Quartel</span><span class="prov-stat-val tabular">Nv. ${prov.barracksLevel || 0}/${maxBarracks}</span><span class="meta-line">${prov.troops || 0}k reservistas</span></div>
      <div class="prov-stat-cell"><span class="kpi-label">Fábricas</span><span class="prov-stat-val tabular">${totalFactories}/5</span><span class="meta-line">Apenas polo industrial</span></div>
    </div>
    ${renderCategorySection('Catálogo de infraestrutura provincial', `<div class="infra-catalog-grid">${buildingCard('Ferrovias e logística', prov.infraLevel || 1, maxInfra, 'infra', getInfraBuildCost(prov.infraLevel), getInfraEraLabel(year), 'Aumentar nível')}${buildingCard('Fortificação', prov.fortLevel || 0, maxFort, 'fort', getFortBuildCost(prov.fortLevel || 0), `${(prov.fortLevel || 0) * 14}% defesa`, 'Construir')}${buildingCard('Quartel', prov.barracksLevel || 0, maxBarracks, 'barracks', getBarracksBuildCost(prov.barracksLevel || 0), 'mobilização terrestre', 'Construir')}${hasPort ? buildingCard('Porto e estaleiro', prov.portLevel || 0, maxPort, 'port', getPortBuildCost(prov.portLevel || 0), 'produção naval', 'Construir') : ''}</div>`, { sub: 'Cada cartão controla somente a infraestrutura de ' + prov.name })}
    ${renderCategorySection('Catálogo de unidades da província', `<div class="meta-line">Cada unidade abaixo informa lote, reserva populacional, custo de recrutamento e manutenção. O botão abre o recrutamento já vinculado a ${esc(prov.name)}.</div><div class="infra-catalog-grid">${unitRows}</div><div class="action-row"><button type="button" class="btn btn-primary" data-action="open-recruit-here" data-prov="${prov.idx}">Recrutar nesta província</button></div>`, { sub: `${prov.barracksLevel || 0} nível(is) de quartel` })}
    ${renderCategorySection('Catálogo de fábricas provinciais', `<div class="meta-line">Cada fábrica possui seu próprio nível, custo de expansão e controle operacional. Fábricas fechadas não produzem.</div><div class="infra-catalog-grid">${factoryRows}</div>`, { sub: `${totalFactories}/5 níveis · ${(econ.factoryOutput || 0).toFixed(1)} unid./mês` })}
  </div>`;
}

export function renderProvinceTab(state, selectedProvIdx, selectedIcon = null, activeSubTab = 'resumo') {
  if (selectedProvIdx === null || !state.provinces[selectedProvIdx]) {
    const ownedCount = state.countries[state.playerCountryId]?.provinceCount || 0;
    const capital = state.provinces.find((p) => p && p.ownerId === state.playerCountryId && p.inTheater !== false && p.isCapital)
      || state.provinces.find((p) => p && p.ownerId === state.playerCountryId && p.inTheater !== false);
    const activeProvCount = state.provinces.filter((p) => p && p.inTheater !== false).length;
    return `
      ${renderPageTop({
        title: 'Província',
        role: 'Inspecione e gerencie qualquer estado clicando diretamente no mapa.',
        metaHtml: `${activeProvCount} províncias no teatro · ${ownedCount} sob seu domínio`
      })}
      <div class="prov-stat-strip">
        <div class="prov-stat-cell">
          <span class="kpi-label">Províncias no mapa</span>
          <span class="prov-stat-val tabular">${activeProvCount}</span>
        </div>
        <div class="prov-stat-cell">
          <span class="kpi-label">Sob seu domínio</span>
          <span class="prov-stat-val tabular">${ownedCount} estados</span>
        </div>
      </div>
      ${
        capital
          ? `<div class="action-row">
              <button type="button" class="btn btn-primary" data-action="focus-prov" data-prov="${capital.idx}">
                Abrir ${esc(capital.name)}
              </button>
            </div>`
          : ''
      }
    `;
  }

  const prov = state.provinces[selectedProvIdx];
  const center = prov.center || ALL_PROVINCES[prov.idx]?.center;
  const owner = state.countries[prov.ownerId];
  const player = state.countries[state.playerCountryId];
  const cont = CONTINENT_MAP[prov.continentId];
  const activeResourceId = getActiveResourceId(prov, state.year || 1900);
  const rgo = RESOURCE_MAP[activeResourceId];
  const culture = CULTURES[prov.culture];
  const religion = RELIGIONS[prov.religion];
  const isPlayerOwned = hasStrictOwnProvinceIntel(state, state.playerCountryId, prov);
  const gov = owner ? GOVERNMENTS[owner.government] : null;
  const ideo = owner ? IDEOLOGIES[owner.ideology] : null;
  const mktPrice = state.market[activeResourceId]?.price || 2;
  const terrainInfo = getTerrainInfo(prov.terrain);
  const hasNavPort = isProvinceNavigableCoastal(prov.idx);
  const diploAccess = !isPlayerOwned ? getProvinceAccessStatus(state.playerCountryId, prov.ownerId, state) : 'own';
  const accessLabel =
    diploAccess === 'own'
      ? 'Território próprio'
      : diploAccess === 'war'
        ? 'Em guerra'
        : diploAccess === 'ally'
          ? 'Aliado'
          : diploAccess === 'access'
            ? 'Acesso militar'
            : 'Fronteira fechada';

  const econ = prov.economy || {};
  const tr = prov.trends || {};
  const pe = prov.popEffects || { adminPct: 70, workforcePct: 70, researchPct: 70, stabilityPct: 78 };
  const dailyNet = econ.dailyNetBalance ?? (econ.netBalance ?? 0) / 30;
  const monthlyNet = econ.netBalance ?? 0;
  const dailyRgo = econ.dailyRgoOutput ?? (econ.rgoOutput ?? 0) / 30;
  const monthlyRgo = econ.rgoOutput ?? 0;
  const satVal = econ.satisfaction ?? 90;
  const foodSatVal = econ.foodSatisfaction ?? 90;
  const milVal = Number(prov.militancy ?? 1.5);
  const infraCost = getInfraBuildCost(prov.infraLevel);
  const barracksLvl = prov.barracksLevel || 0;
  const portLvl = prov.portLevel || 0;
  const maxBarracksEra = getMaxBarracksForYear(state.year || 1900, player?.civilized === false);
  const maxPortEra = getMaxPortForYear(state.year || 1900, player?.civilized === false);
  const barracksCost = getBarracksBuildCost(barracksLvl);
  const portCost = getPortBuildCost(portLvl);
  const provJobs = (state.constructionQueue || []).filter((q) => q && q.provIdx === prov.idx && q.ownerId === prov.ownerId);
  const findBuildJob = (kind, subKind = null) =>
    provJobs.find((q) => q.kind === kind && (q.subKind || null) === (subKind || null)) || null;
  const provQueueBlockHtml = '';
  const totalFactoryLvls = MANUFACTURED_RESOURCES.reduce((sum, m) => sum + (prov.factories[m.id] || 0), 0);
  const resourcePole = getResourcePoleInfo(state.provinces, prov.idx, state.year || 1900);
  const industrialPole = getIndustrialPoleInfo(state.provinces, prov.idx);
  const resourcePoleProv = resourcePole ? state.provinces[resourcePole.poleIdx] : prov;
  const industrialPoleProv = industrialPole ? state.provinces[industrialPole.poleIdx] : prov;
  const resourceMembers = resourcePole
    ? resourcePole.memberIdxs.map((idx) => state.provinces[idx]).filter(Boolean)
    : [prov];
  const resourceStructureHtml = resourcePole || industrialPole
    ? `<div class="prov-notice-bar ${resourcePole?.role === 'pole' ? 'prov-resource-pole' : 'prov-resource-satellite'}">
         <span class="prov-notice-title">${resourcePole?.role === 'pole' ? '⛏ Polo de recursos' : resourcePole ? '↳ Região subsequente' : '⚙ Polo industrial'}</span>
         ${resourcePole ? `<span class="meta-line">${esc(rgo?.name || prov.rgo)} · ${resourcePole.role === 'pole' ? 'Alta absorção industrial' : `Extração complementar ao polo ${esc(resourcePoleProv?.name || 'principal')}`} · ${resourcePole.memberCount} região(ões) conectada(s)</span>
         <span class="meta-line">${resourceMembers.map((member) => `${member.idx === resourcePole.poleIdx ? '★ ' : ''}${esc(member.name)}`).join(' · ')}</span>` : ''}
         ${industrialPole ? `<span class="meta-line">⚙ ${industrialPole.role === 'pole' ? 'Polo industrial' : `Região industrial subsequente ao polo ${esc(industrialPoleProv?.name || 'principal')}`} · ${industrialPole.memberCount} região(ões) fabris conectada(s)</span>` : ''}
       </div>`
    : '';

  const visionCtx = buildVisionContext(state, state.playerCountryId);
  const provIsVisible = isProvinceVisible(visionCtx, prov);
  const localUnits = (state.units || []).filter((u) => u.provIdx === prov.idx && isUnitVisible(visionCtx, u));
  const activeFocusDef = prov.focus?.id ? NATIONAL_FOCUS_MAP[prov.focus.id] : null;
  const focusEval = prov.focus?.id ? evaluateProvinceFocus(prov, owner) : null;

  const validTabs = new Set(['resumo', 'economia', 'populacao']);
  const sub = validTabs.has(activeSubTab) ? activeSubTab : 'resumo';

  let iconBannerHtml = '';
  if (selectedIcon && selectedIcon.provIdx === prov.idx) {
    let iconDetail = selectedIcon.label;
    if (selectedIcon.kind === 'army') {
      iconDetail = `Guarnição local de ${prov.troops || 0}k tropas · Prontidão ${Math.round((owner?.milSpend || 0.45) * 100)}%`;
    } else if (selectedIcon.kind === 'resource') {
      iconDetail = `${resourcePole?.role === 'pole' ? 'Polo de recursos e absorção industrial' : 'Região subsequente de extração'} · ${rgo?.name || prov.rgo} · Cotação global £${mktPrice.toFixed(2)}`;
    } else if (selectedIcon.kind === 'factory') {
      iconDetail = `${industrialPole?.role === 'pole' ? 'Polo industrial' : 'Região industrial subsequente'} · Níveis ativos ${totalFactoryLvls}`;
    } else if (selectedIcon.kind === 'capital') {
      iconDetail = `Sede administrativa de ${owner?.name || prov.ownerId} · Prestígio ${owner?.prestige || 0}`;
    } else if (selectedIcon.kind === 'infra') {
      iconDetail = `${prov.coastal ? 'Porto marítimo e malha ferroviária' : 'Malha ferroviária e rodoviária'} · Nível ${prov.infraLevel}/5`;
    }
    iconBannerHtml = `
      <div class="prov-notice-bar">
        <span class="prov-notice-title">${esc(selectedIcon.glyph)} ${esc(selectedIcon.label)}</span>
        <span class="meta-line">${esc(iconDetail)}</span>
      </div>
    `;
  }

  const headerHtml = `
    ${renderPageTop({
      title: `${prov.isCapital ? '★ ' : ''}${prov.name}`,
      role: `${owner?.name || prov.ownerId} · ${cont?.name || prov.continentId} · ${prov.coastal ? 'Costeira' : 'Interior'}${prov.isCapital ? ' · Capital' : ''}${resourcePole?.role === 'pole' ? ' · Polo de recursos' : resourcePole ? ' · Região subsequente' : ''}${industrialPole?.role === 'pole' ? ' · Polo industrial' : industrialPole ? ' · Região industrial subsequente' : ''}`,
      actionsHtml: `<span class="meta-line prov-access-text is-${diploAccess}">${esc(accessLabel)}</span>`,
      info: {
        title: `${prov.isCapital ? '★ ' : ''}${prov.name}`,
        meta: `${owner?.name || prov.ownerId} · ${accessLabel}`,
        lines: [
          `Regime soberano::${gov?.name || '—'}${ideo?.name ? ` · ${ideo.name}` : ''}`,
          `Terreno::${terrainInfo.label} (Def ${fmtSignedPct(terrainInfo.defPct)} · Marcha ${fmtSignedPct(terrainInfo.speedPct)})`,
          `Clima e estação::${econ.climateName || 'Temperado'} · ${econ.seasonName || 'Estação'}`,
          `Recurso natural::${rgo?.name || prov.rgo} (£${mktPrice.toFixed(2)}/unid.)`,
          `Cultura & Religião::${culture?.name || prov.culture || '—'} · ${religion?.name || prov.religion || '—'}`,
          `Infraestrutura & Forte::Nv. ${prov.infraLevel}/5 · Forte Nv. ${prov.fortLevel || 0}/${MAX_FORT_LEVEL}`
        ]
      }
    })}

    ${resourceStructureHtml}

    ${
      prov.occupiedBy && prov.occupiedBy !== prov.ownerId
        ? `<div class="prov-notice-bar prov-war-alert">
             <span class="prov-notice-title">⚑ Província ocupada por ${esc(state.countries[prov.occupiedBy]?.name || prov.occupiedBy)}</span>
             <span class="meta-line">O controle efetivo pertence ao ocupante, mas a soberania (${esc(owner?.baseName || prov.ownerId)}) só muda em um Tratado de Paz.</span>
           </div>`
        : !prov.occupiedBy && prov.occupationProgress > 0 && prov.occupationAttackerId
          ? `<div class="prov-notice-bar prov-siege-alert">
               <span class="prov-notice-title">⚔ Cerco em andamento: ${Math.round(prov.occupationProgress)}%</span>
               <span class="meta-line tabular">Sitiante: ${esc(state.countries[prov.occupationAttackerId]?.baseName || prov.occupationAttackerId)} · Dia ${prov.occupationDaysElapsed || 0}/${prov.occupationDaysTotal || '?'} · Forte Nv. ${prov.fortLevel || 0}/${MAX_FORT_LEVEL}</span>
               <div class="progress-track" style="margin-top:4px;"><div class="progress-fill" style="width:${Math.min(100, prov.occupationProgress)}%;background:#f59e0b;"></div></div>
             </div>`
          : ''
    }

    ${
      !isPlayerOwned && state.playerCountryId
        ? (() => {
            const via = evaluateInvasionViability(state, state.playerCountryId, prov.idx);
            const col = via.tier === 'favorable' ? 'var(--positive)' : via.tier === 'risky' ? 'var(--warning)' : 'var(--negative)';
            const lbl = via.tier === 'favorable' ? 'Viável' : via.tier === 'risky' ? 'Arriscada' : 'Desfavorável';
            return `<div class="prov-notice-bar" style="border-left:3px solid ${col};">
              <div class="prov-row-between">
                <span class="prov-notice-title">Viabilidade de Invasão: <strong style="color:${col};">${lbl}</strong></span>
                <span class="tabular meta-line">Razão ${via.powerRatio.toFixed(2)}× · Def ${via.defenseMult}×${via.airSupportBonus > 0.1 ? ` · +CAS` : ''}</span>
              </div>
              <span class="meta-line">${esc(via.summary)}</span>
            </div>`;
          })()
        : ''
    }

    ${iconBannerHtml}

    <div class="prov-subtabs-wrap">
      <div class="prov-subtab-group" role="tablist" aria-label="Painéis da província">
        <span class="prov-subtab-kicker">Painéis</span>
        <div class="prov-subtab-row">
          <button type="button" class="prov-subtab ${sub === 'resumo' ? 'is-active' : ''}" role="tab" aria-selected="${sub === 'resumo'}" data-prov-sub="resumo">Resumo</button>
          <button type="button" class="prov-subtab ${sub === 'economia' ? 'is-active' : ''}" role="tab" aria-selected="${sub === 'economia'}" data-prov-sub="economia">Produção e impostos</button>
          <button type="button" class="prov-subtab ${sub === 'populacao' ? 'is-active' : ''}" role="tab" aria-selected="${sub === 'populacao'}" data-prov-sub="populacao">População e estratos</button>
        </div>
      </div>
    </div>
  `;

  let bodyHtml = '';

  if (sub === 'resumo') {
    const netColor = dailyNet >= 0 ? 'var(--positive)' : 'var(--negative)';
    const satStatus = satVal >= 75 ? 'Estável' : satVal >= 50 ? 'Tensa' : 'Crítica';
    const milStatus = milVal >= 6 ? 'Alta' : milVal >= 3 ? 'Moderada' : 'Baixa';

    const quickActionsHtml = `
      <div class="action-row prov-priority-actions">
        ${
          isPlayerOwned
            ? `<button type="button" class="btn" data-prov-sub="economia">Regular impostos locais</button>`
            : `<button type="button" class="btn btn-primary" data-action="open-diplo-target" data-country="${esc(prov.ownerId)}">
                Diplomacia com ${esc(owner?.baseName || prov.ownerId)}
              </button>
              <button type="button" class="btn" data-action="open-country-report" data-country="${esc(prov.ownerId)}">
                Relatório de ${esc(owner?.baseName || prov.ownerId)}
              </button>
              <button type="button" class="btn" data-action="switch-country" data-country="${esc(prov.ownerId)}">
                Assumir ${esc(owner?.baseName || prov.ownerId)}
              </button>`
        }
      </div>
    `;

    const adminShortcutsHtml = isPlayerOwned
      ? `<div class="province-admin-shortcuts" aria-label="Atalhos de administração provincial">
          <div class="province-admin-shortcuts-head">
            <div><span class="kpi-label">Administração local</span><strong>Construções e recrutamento</strong></div>
            <span class="meta-line">Acesso direto para ${esc(prov.name)}</span>
          </div>
          <div class="province-admin-shortcuts-grid">
            <button type="button" class="province-admin-shortcut" data-open-infra="infra"><span class="province-admin-shortcut-icon">▥</span><span><strong>Ferrovias</strong><small>Nv. ${prov.infraLevel || 1}</small></span></button>
            <button type="button" class="province-admin-shortcut" data-open-infra="fortes"><span class="province-admin-shortcut-icon">🛡</span><span><strong>Fortificação</strong><small>Nv. ${prov.fortLevel || 0}</small></span></button>
            <button type="button" class="province-admin-shortcut" data-open-infra="quarteis"><span class="province-admin-shortcut-icon">⚔</span><span><strong>Quartel</strong><small>Nv. ${prov.barracksLevel || 0}</small></span></button>
            ${hasNavPort ? `<button type="button" class="province-admin-shortcut" data-open-infra="portos"><span class="province-admin-shortcut-icon">⚓</span><span><strong>Porto</strong><small>Nv. ${prov.portLevel || 0}</small></span></button>` : ''}
            <button type="button" class="province-admin-shortcut" data-open-infra="fabricas"><span class="province-admin-shortcut-icon">⚙</span><span><strong>Fábricas</strong><small>${totalFactoryLvls}/5 níveis</small></span></button>
            <button type="button" class="province-admin-shortcut is-primary" data-action="open-recruit-here" data-prov="${prov.idx}"><span class="province-admin-shortcut-icon">✦</span><span><strong>Recrutar</strong><small>Abrir fila local</small></span></button>
          </div>
        </div>`
      : '';

    const summaryKvHtml = `
      <div class="prov-kv-list">
        <div class="prov-kv-row">
          <span class="prov-kv-key">Fortificações</span>
          <span class="prov-kv-val tabular">${provIsVisible ? `Nv. ${prov.fortLevel || 0}/${MAX_FORT_LEVEL} (+${(prov.fortLevel || 0) * 14}% defesa · +${(prov.fortLevel || 0) * 65}% cerco)` : 'Oculto (sem visão)'}</span>
        </div>
        <div class="prov-kv-row">
          <span class="prov-kv-key">Recurso · Indústria</span>
          <span class="prov-kv-val tabular">${
            isPlayerOwned
              ? `${esc(rgo?.name || prov.rgo)} (${dailyRgo.toFixed(2)}/d) · ${totalFactoryLvls} fáb.`
              : `${esc(rgo?.name || prov.rgo)} · Indústria 🔒 Restrito`
          }</span>
        </div>
        <div class="prov-kv-row">
          <span class="prov-kv-key">Foco provincial</span>
          <span class="prov-kv-val">
            ${
              isPlayerOwned
                ? activeFocusDef && focusEval
                  ? `${esc(activeFocusDef.name)} · <span class="tabular">${(prov.focus.progress || 0).toFixed(0)}%</span> (${esc(focusEval.statusLabel)})`
                  : 'Nenhum foco ativo'
                : '🔒 Restrito ao país soberano'
            }
          </span>
        </div>
        <div class="prov-kv-row">
          <span class="prov-kv-key">Infraestrutura construída</span>
          <span class="prov-kv-val">Ferrovias Nv. ${prov.infraLevel || 1} · Forte Nv. ${prov.fortLevel || 0} · Quartel Nv. ${prov.barracksLevel || 0}${hasNavPort ? ` · Porto Nv. ${prov.portLevel || 0}` : ''} · ${totalFactoryLvls} nível(is) fabris</span>
        </div>
        <div class="prov-kv-row">
          <span class="prov-kv-key">Contexto rápido</span>
          <span class="prov-kv-val">${esc(terrainInfo.label)} · ${esc(econ.climateName || 'Temperado')} · ${esc(culture?.name || prov.culture || '—')}</span>
        </div>
      </div>
    `;

    const lockedNoticeHtml = !isPlayerOwned
      ? `<div class="reports-lock-banner">
           <strong>🔒 Inteligência Provincial Restrita</strong>
           <span>Estatísticas internas completas (eficiências, orçamento, produção exata, satisfação e estratos) ficam disponíveis apenas para províncias sob sua soberania.</span>
         </div>`
      : '';

    bodyHtml = `
      <div class="prov-section" role="tabpanel" aria-label="Resumo operacional">
        ${lockedNoticeHtml}
        ${adminShortcutsHtml}
        <div class="prov-kpi-strip">
          <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
            'População e Alfabetização',
            isPlayerOwned
              ? [
                  `População::${fmtPop(prov.population)}`,
                  `Alfabetização::${Math.round(prov.literacy)}%`,
                  `Tendência::${tr.population >= 0 ? '+' : ''}${(tr.population || 0).toFixed(2)}k/dia`,
                  `Eficiência adm.::${pe.adminPct}% · Fabril ${pe.workforcePct}%`
                ]
              : [
                  `Faixa estimada::${formatApproxPopRange(prov.population)}`,
                  `Cultura::${culture?.name || prov.culture || '—'}`,
                  '🔒 Censo exato, alfabetização e eficiências internas são restritos ao país soberano.'
                ]
          )}>
            <span class="kpi-label">População</span>
            <span class="prov-stat-val tabular">${isPlayerOwned ? fmtPop(prov.population) : formatApproxPopRange(prov.population)}</span>
            <span class="meta-line tabular">${
              isPlayerOwned
                ? `${Math.round(prov.literacy)}% alf. ${fmtTrend(tr.population, { decimals: 2, suffix: 'k/d' })}`
                : 'Estimativa pública'
            }</span>
          </button>
          <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
            'Balanço Financeiro Local',
            isPlayerOwned
              ? [
                  `Saldo diário::${dailyNet >= 0 ? '+' : ''}£${dailyNet.toFixed(2)}`,
                  `Saldo mensal::${monthlyNet >= 0 ? '+' : ''}£${monthlyNet.toFixed(0)}`,
                  `Extração RGO::${dailyRgo.toFixed(2)} unid./dia (${esc(rgo?.name || prov.rgo)})`,
                  `Produção industrial::${(econ.factoryOutput ?? 0).toFixed(1)} unid./mês`
                ]
              : [
                  `Recurso natural::${rgo?.name || prov.rgo} (£${mktPrice.toFixed(2)}/unid.)`,
                  '🔒 Balanço fiscal e saída produtiva exata são restritos ao país soberano.'
                ]
          )}>
            <span class="kpi-label">Saldo diário</span>
            <span class="prov-stat-val tabular" style="color:${isPlayerOwned ? netColor : 'var(--text-muted)'}">${
              isPlayerOwned ? `${dailyNet >= 0 ? '+' : ''}£${dailyNet.toFixed(2)}` : '🔒 Restrito'
            }</span>
            <span class="meta-line tabular">${
              isPlayerOwned ? `${monthlyNet >= 0 ? '+' : ''}£${monthlyNet.toFixed(0)}/mês` : 'Orçamento protegido'
            }</span>
          </button>
          <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
            'Ordem Social e Satisfação',
            isPlayerOwned
              ? [
                  `Satisfação geral::${satVal}% (${satStatus})`,
                  `Satisfação alimentar::${foodSatVal}%`,
                  `Militância local::${milVal.toFixed(1)} (${milStatus})`,
                  milVal >= 6 ? '! Risco elevado de agitação popular.' : '+ Ordem local dentro do esperado.'
                ]
              : ['🔒 Satisfação interna e militância provincial são restritas ao país soberano.']
          )}>
            <span class="kpi-label">Satisfação</span>
            <span class="prov-stat-val tabular">${isPlayerOwned ? `${satVal}% · ${satStatus}` : '🔒 Restrito'}</span>
            <span class="meta-line tabular">${isPlayerOwned ? `Militância ${milVal.toFixed(1)} (${milStatus})` : 'Ordem interna protegida'}</span>
          </button>
          <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
            'Infraestrutura e Guarnição',
            [
              `Infraestrutura::Nv. ${prov.infraLevel}/5`,
              `Fortificações::${provIsVisible ? `Nv. ${prov.fortLevel || 0}/${MAX_FORT_LEVEL}` : 'Sem visão'}`,
              `Guarnição::${isPlayerOwned ? `${prov.troops || 0}k reservistas (${localUnits.length} unid.)` : provIsVisible ? `${localUnits.length} unid. avistada(s)` : 'Sob névoa de guerra'}`,
              `Acesso naval::${hasNavPort ? `Porto navegável (Nv. ${portLvl})` : 'Sem porto profundo'}`
            ]
          )}>
            <span class="kpi-label">Infra e guarnição</span>
            <span class="prov-stat-val tabular">${
              isPlayerOwned
                ? `Nv. ${prov.infraLevel}/5 · ${prov.troops || 0}k`
                : `Nv. ${prov.infraLevel}/5 · ${provIsVisible ? `${localUnits.length} unid.` : '?'}`
            }</span>
            <span class="meta-line tabular">${provIsVisible ? `${localUnits.length} unidade(s) no estado` : 'Sob névoa de guerra'}</span>
          </button>
        </div>

        ${renderCategorySection('Ações Rápidas', quickActionsHtml)}
        ${renderCategorySection('Síntese Provincial', summaryKvHtml, { sub: 'Toque nos cards acima para detalhamento' })}
      </div>
    `;
  } else if (sub === 'economia') {
    const localTaxRate = Number(prov.taxRate ?? owner?.taxRate ?? 0.32);
    bodyHtml = !isPlayerOwned
      ? `<div class="prov-section" role="tabpanel" aria-label="Impostos provinciais restritos"><div class="reports-lock-banner"><strong>🔒 Fiscalidade restrita</strong><span>A alíquota, a arrecadação e o saldo de ${esc(prov.name)} são informações do país soberano.</span></div></div>`
      : `<div class="prov-section" role="tabpanel" aria-label="Impostos provinciais">
          <div class="prov-kpi-strip">
            <div class="prov-stat-cell"><span class="kpi-label">Alíquota local</span><span class="prov-stat-val tabular">${Math.round(localTaxRate * 100)}%</span><span class="meta-line">Apenas ${esc(prov.name)}</span></div>
            <div class="prov-stat-cell"><span class="kpi-label">Saldo diário</span><span class="prov-stat-val tabular">${dailyNet >= 0 ? '+' : ''}£${dailyNet.toFixed(2)}</span><span class="meta-line">Resultado após consumo local</span></div>
            <div class="prov-stat-cell"><span class="kpi-label">Receita RGO</span><span class="prov-stat-val tabular">£${(monthlyRgo * mktPrice).toFixed(0)}/mês</span><span class="meta-line">Base bruta estimada</span></div>
            <div class="prov-stat-cell"><span class="kpi-label">Administração</span><span class="prov-stat-val tabular">${pe.adminPct}%</span><span class="meta-line">Eficiência de cobrança</span></div>
          </div>
          ${renderCategorySection('Regular impostos desta província', `<label class="range-row"><span>Alíquota local</span><strong class="tabular">${Math.round(localTaxRate * 100)}%</strong></label><input class="range-control" type="range" min="${Math.round((GOVERNMENTS[player.government]?.taxFloor ?? 0.1) * 100)}" max="${Math.round((GOVERNMENTS[player.government]?.taxCeil ?? 0.6) * 100)}" value="${Math.round(localTaxRate * 100)}" data-province-tax="${prov.idx}" /><span class="meta-line">Impostos altos aumentam a arrecadação local, mas elevam a militância dos estratos desta província.</span>`)}
          ${renderCategorySection('Balanço local', `<div class="prov-kv-list"><div class="prov-kv-row"><span class="prov-kv-key">Produção e extração</span><span class="prov-kv-val">£${(econ.productionValue || 0).toFixed(0)} / mês</span></div><div class="prov-kv-row"><span class="prov-kv-key">Consumo local</span><span class="prov-kv-val">£${(econ.consumptionValue || 0).toFixed(0)} / mês</span></div><div class="prov-kv-row"><span class="prov-kv-key">Saldo mensal</span><span class="prov-kv-val" style="color:${monthlyNet >= 0 ? 'var(--positive)' : 'var(--negative)'}">${monthlyNet >= 0 ? '+' : ''}£${monthlyNet.toFixed(0)}</span></div></div>`)}
        </div>`;
  } else if (sub === 'rgo') {
    if (!isPlayerOwned) {
      bodyHtml = `
        <div class="prov-section" role="tabpanel" aria-label="Economia e produção restrita">
          <div class="reports-lock-banner">
            <strong>🔒 Economia Interna Restrita</strong>
            <span>Os valores detalhados de produção RGO, balanço fiscal, fábricas, demanda local e foco de <strong>${esc(prov.name)}</strong> pertencem exclusivamente a <strong>${esc(owner?.name || prov.ownerId)}</strong>.</span>
          </div>
          <div class="prov-kpi-strip">
            <div class="prov-stat-cell">
              <span class="kpi-label">Recurso Natural</span>
              <span class="prov-stat-val">${esc(rgo?.name || prov.rgo)}</span>
              <span class="meta-line tabular">Cotação global £${mktPrice.toFixed(2)}/unid.</span>
            </div>
            <div class="prov-stat-cell">
              <span class="kpi-label">Clima e Estação</span>
              <span class="prov-stat-val tabular">${Math.round((econ.climateAgriMod ?? 1) * 100)}%</span>
              <span class="meta-line">${esc(econ.climateName || 'Temperado')} · ${esc(econ.seasonName || 'Estação')}</span>
            </div>
            <div class="prov-stat-cell">
              <span class="kpi-label">Infraestrutura</span>
              <span class="prov-stat-val tabular">Nv. ${prov.infraLevel}/5</span>
              <span class="meta-line">${hasNavPort ? 'Porto mapeado' : prov.coastal ? 'Litoral' : 'Interior'}</span>
            </div>
            <div class="prov-stat-cell">
              <span class="kpi-label">Contabilidade Local</span>
              <span class="prov-stat-val">🔒 Restrito</span>
              <span class="meta-line">Somente país soberano</span>
            </div>
          </div>
          ${renderCategorySection(
            'Dados Públicos de Mercado',
            `<div class="prov-kv-list">
              <div class="prov-kv-row"><span class="prov-kv-key">Commodity principal</span><span class="prov-kv-val">${esc(rgo?.name || prov.rgo)} (£${mktPrice.toFixed(2)})</span></div>
              <div class="prov-kv-row"><span class="prov-kv-key">Indústrias & Foco</span><span class="prov-kv-val">🔒 Confidencial</span></div>
              <div class="prov-kv-row"><span class="prov-kv-key">Receita e Consumo</span><span class="prov-kv-val">🔒 Confidencial</span></div>
            </div>`
          )}
        </div>
      `;
    } else {
      const maxFocuses = owner ? Math.max(1, Math.min(6, 1 + Math.floor((owner.totalPop || 0) / 15000))) : 1;
      const activeFocusCount = owner
        ? state.provinces.filter((p) => p && p.ownerId === owner.id && p.inTheater !== false && p.focus && p.focus.id).length
        : 0;
      const focusOptionsHtml = NATIONAL_FOCUSES.map(
        (f) => `<option value="${f.id}" ${prov.focus?.id === f.id ? 'selected' : ''}>${esc(f.name)} (Infra ≥ ${f.minInfra})</option>`
      ).join('');

      const factoryRows = MANUFACTURED_RESOURCES.map((m) => {
        const yr = state.year || 1900;
        const lvl = prov.factories[m.id] || 0;
        const maxLvl = getMaxFactoryLevelForYear(m.id, yr, player?.civilized === false);
        const eraName = getFactoryEraName(m.id, yr);
        const cost = getFactoryBuildCost(lvl, player?.civilized === false);
        const activeJob = findBuildJob('factory', m.id);
        const estDays = getBuildingDurationDays('factory', lvl + 1, prov.infraLevel || 2);
        const atMax = lvl >= maxLvl;
        const factoryPoleAllowed = industrialPole?.role === 'pole';
        const provinceFactoryTotalAtCap = totalFactoryLvls >= 5;
        const capHint = activeJob
          ? `Em obra → Nv. ${activeJob.targetLevel} · ${activeJob.paused ? 'Pausado' : `${activeJob.remainingDays} d restantes`}`
          : maxLvl === 0
            ? 'Exige Ocidentalização'
            : atMax && maxLvl < 6
              ? getNextEraUnlockHint(m.id, yr)
              : `Nível ${lvl}/${maxLvl} (era ${yr})${!atMax ? ` · ~${estDays} d` : ''}`;
        return `
          <div class="list-item${activeJob ? ' is-building' : ''}">
            <div class="list-main">
              <span class="list-title">${esc(eraName)}</span>
              <span class="list-sub tabular">${esc(capHint)}</span>
            </div>
            ${
              activeJob
                ? `<span class="build-status-badge${activeJob.paused ? ' is-paused' : ''}">${activeJob.paused ? 'Pausado' : `Em obra · ${activeJob.remainingDays}d`}</span>`
                : `<span class="meta-line">${!factoryPoleAllowed ? 'Exige polo industrial' : provinceFactoryTotalAtCap ? 'Limite total 5' : atMax ? (maxLvl < 6 ? 'Limite da época' : 'Máximo') : `Expansão disponível (£${cost})`} · Gerenciar em Infraestrutura</span>`
            }
          </div>
        `;
      }).join('');

      const focusSectionHtml = `
        <div class="focus-card ${activeFocusDef ? 'is-active' : ''}">
          <div class="prov-row-between">
            <h3 class="block-title" style="margin:0;">Foco provincial</h3>
            <span class="meta-line tabular">Ativos no país: ${activeFocusCount}/${maxFocuses}</span>
          </div>
          <p class="meta-line" style="margin:0;">Direciona a mobilidade social conforme aceitação local, infraestrutura e recursos.</p>
          <select id="sel-prov-focus" class="select-control" aria-label="Selecionar foco provincial">
            ${focusOptionsHtml}
          </select>
          <div class="action-row">
            <button type="button" class="btn btn-sm btn-primary" data-action="set-focus" data-prov="${prov.idx}">Aplicar foco</button>
            ${
              activeFocusDef
                ? `<button type="button" class="btn btn-sm btn-danger" data-action="clear-focus" data-prov="${prov.idx}">Remover foco</button>`
                : ''
            }
          </div>
          ${
            activeFocusDef && focusEval
              ? `
            <div style="display:flex;flex-direction:column;gap:5px;margin-top:4px;">
              <div class="prov-row-between" style="font-size:12px;">
                <strong>${esc(activeFocusDef.name)} (${esc(focusEval.statusLabel)})</strong>
                <span class="tabular">${(prov.focus.progress || 0).toFixed(1)}% · Ciclos: ${prov.focus.cycles || 0}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill ${focusEval.speedPerDay === 0 ? 'is-stalled' : ''}" style="width:${Math.min(100, prov.focus.progress || 0)}%"></div>
              </div>
              <div class="meta-line tabular">
                Aceitação: <strong>${focusEval.acceptance}%</strong> · Ritmo: ${focusEval.speedPerDay > 0 ? `+${focusEval.speedPerDay.toFixed(2)}%/dia` : '0%/dia'}
              </div>
              ${focusEval.blockedReason ? `<div class="focus-warn">⚠ ${esc(focusEval.blockedReason)}</div>` : ''}
            </div>
          `
              : ''
          }
        </div>
      `;

      bodyHtml = `
        <div class="prov-section" role="tabpanel" aria-label="Economia e produção">
          <div class="prov-kpi-strip">
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              `Extração (${rgo?.name || prov.rgo})`,
              [
                `Produção diária::${dailyRgo.toFixed(2)} unid./dia`,
                `Produção mensal::${monthlyRgo.toFixed(1)} unid./mês`,
                `Cotação global::£${mktPrice.toFixed(2)} / unid.`,
                `Terreno local::${terrainInfo.label}`,
                `Receita bruta estimada::£${(monthlyRgo * mktPrice).toFixed(0)}/mês`
              ]
            )}>
              <span class="kpi-label">Extração (${esc(rgo?.short || prov.rgo)})</span>
              <span class="prov-stat-val tabular">${dailyRgo.toFixed(2)} unid./d</span>
              <span class="meta-line tabular">${monthlyRgo.toFixed(1)} unid./mês · £${mktPrice.toFixed(2)}/unid.</span>
            </button>
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'Produção vs Consumo Local',
              [
                `Valor produzido/mês::£${(econ.productionValue ?? 0).toFixed(0)}`,
                `Consumo atendido/mês::£${(econ.consumptionValue ?? 0).toFixed(0)}`,
                `Demanda local/mês::£${(econ.demandValue ?? 0).toFixed(0)}`,
                `Produção fabril::${(econ.factoryOutput ?? 0).toFixed(1)} unid./mês`
              ]
            )}>
              <span class="kpi-label">Produção · Consumo</span>
              <span class="prov-stat-val tabular">£${(econ.productionValue ?? 0).toFixed(0)} / £${(econ.consumptionValue ?? 0).toFixed(0)}</span>
              <span class="meta-line tabular">Demanda local £${(econ.demandValue ?? 0).toFixed(0)}</span>
            </button>
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'Balanço Fiscal da Província',
              [
                `Saldo diário::${dailyNet >= 0 ? '+' : ''}£${dailyNet.toFixed(2)}`,
                `Saldo mensal::${monthlyNet >= 0 ? '+' : ''}£${monthlyNet.toFixed(0)}`,
                dailyNet >= 0 ? '+ Província superavitária.' : '- Província deficitária (subsidiada pelo Tesouro).'
              ]
            )}>
              <span class="kpi-label">Saldo diário</span>
              <span class="prov-stat-val tabular" style="color:${dailyNet >= 0 ? 'var(--positive)' : 'var(--negative)'}">${dailyNet >= 0 ? '+' : ''}£${dailyNet.toFixed(2)}</span>
              <span class="meta-line">${fmtTrend(tr.netBalance, { decimals: 2, prefix: '£', suffix: '/d' })}</span>
            </button>
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'Clima, Relevo e Fábricas',
              [
                `Clima::${econ.climateName || 'Temperado'}`,
                `Estação atual::${econ.seasonName || 'Estação'}`,
                `Modificador agrícola::${Math.round((econ.climateAgriMod ?? 1) * 100)}%`,
                `Terreno::${terrainInfo.label} (Infra ${Math.round((econ.terrainInfraMult ?? 1) * 100)}%)`,
                `Saída fabril mensal::${(econ.factoryOutput ?? 0).toFixed(1)} unid./mês`
              ]
            )}>
              <span class="kpi-label">Clima · Fábricas</span>
              <span class="prov-stat-val tabular">${Math.round((econ.climateAgriMod ?? 1) * 100)}%</span>
              <span class="meta-line">${esc(econ.seasonName || 'Estação')} · ${(econ.factoryOutput ?? 0).toFixed(1)} unid./mês</span>
            </button>
          </div>

          ${provQueueBlockHtml}

          ${renderCategorySection(
            'Infraestrutura Local',
            `<div class="prov-kv-list">
              <div class="prov-kv-row">
                <span class="prov-kv-key">Ferrovias (${esc(getInfraEraLabel(state.year || 1900))})</span>
                <span class="prov-kv-val tabular">
                  ${(() => {
                    const maxInfra = getMaxInfraForYear(state.year || 1900, player?.civilized === false);
                    const infraJob = findBuildJob('infra');
                    const infraDays = getBuildingDurationDays('infra', prov.infraLevel + 1, prov.infraLevel || 2);
                    if (infraJob) {
                      return `Nv. ${prov.infraLevel}/${maxInfra} · <span class="build-status-badge${infraJob.paused ? ' is-paused' : ''}">${infraJob.paused ? 'Pausado' : `Em obra · ${infraJob.remainingDays}d`}</span>`;
                    }
                    return `Nv. ${prov.infraLevel}/${maxInfra} · <span class="meta-line">${prov.infraLevel >= maxInfra ? 'Limite' : `Melhorar (£${infraCost} · ~${infraDays}d)`} · Gerenciar em Infraestrutura</span>`;
                  })()}
                </span>
              </div>
              ${
                hasNavPort
                  ? `
                <div class="prov-kv-row">
                  <span class="prov-kv-key">Porto e Estaleiro</span>
                  <span class="prov-kv-val tabular">
                    ${(() => {
                      const portJob = findBuildJob('port');
                      const portDays = getBuildingDurationDays('port', portLvl + 1, prov.infraLevel || 2);
                      if (portJob) {
                        return `Nv. ${portLvl}/${maxPortEra} · <span class="build-status-badge${portJob.paused ? ' is-paused' : ''}">${portJob.paused ? 'Pausado' : `Em obra · ${portJob.remainingDays}d`}</span>`;
                      }
                      return `Nv. ${portLvl}/${maxPortEra} · <span class="meta-line">${portLvl >= maxPortEra ? 'Limite' : `${portLvl === 0 ? 'Construir' : 'Ampliar'} (£${portCost} · ~${portDays}d)`} · Gerenciar em Infraestrutura</span>`;
                    })()}
                  </span>
                </div>
              `
                  : ''
              }
            </div>`,
            { sub: 'Logística e acesso marítimo' }
          )}

          ${focusSectionHtml}

          ${renderCategorySection(
            'Indústrias da Província',
            `<div class="list-stack">${factoryRows}</div>`,
            { sub: `${totalFactoryLvls} nível(is) · ${(econ.factoryOutput ?? 0).toFixed(1)} unid./mês` }
          )}
        </div>
      `;
    }
  } else if (sub === 'militar') {
    const topo = getRoutingTopology();
    const adjEntries = topo?.provAdjEdges?.[prov.idx] || [];
    const sortedNeighbors = adjEntries
      .map((entry) => {
        const nbProv = state.provinces[entry.to];
        if (!nbProv || nbProv.inTheater === false) return null;
        const nbOwner = state.countries[nbProv.ownerId];
        const nbAccess = getProvinceAccessStatus(state.playerCountryId, nbProv.ownerId, state);
        return {
          idx: nbProv.idx,
          name: nbProv.name || nbProv.id,
          ownerName: nbOwner?.baseName || nbProv.ownerId,
          distKm: Math.round(entry.edge?.distKm || 0),
          access: nbAccess
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.distKm - b.distKm);

    const unitsHtml =
      !provIsVisible
        ? `<div class="meta-line">Província coberta pela cortina de fumaça. Aproxime unidades de reconhecimento ou estabeleça aliança para ver tropas aqui.</div>`
        : localUnits.length === 0
          ? `<div class="meta-line">Nenhuma divisão, esquadra ou esquadrão avistado neste estado.</div>`
          : `<div class="list-stack">${localUnits
            .map((u) => {
              const dom = UNIT_DOMAINS[u.domain] || UNIT_DOMAINS.land;
              const uOwner = state.countries[u.ownerId];
              const morale = Math.round(u.morale ?? 100);
              const morColor = getUnitMoraleColor(morale);
              const recovering = isUnitRecovering(u, state);
              const statusTag = u.battleId
                ? `<span class="unit-status-tag is-combat">Em combate</span>`
                : u.evacuating
                  ? `<span class="unit-status-tag is-retreat">Retorno Pós-Guerra${u.embarked ? ' · Embarcada' : ''}</span>`
                  : u.retreating
                    ? `<span class="unit-status-tag is-retreat">Em retirada</span>`
                    : u.embarked
                      ? `<span class="unit-status-tag is-naval">Embarcada</span>`
                      : recovering
                        ? `<span class="unit-status-tag is-recover">Recuperando</span>`
                        : '';
              const moveTxt = u.battleId
                ? ''
                : u.evacuating
                  ? ` · Retornando → ${esc(u.destName || '')} (${u.etaDays}d)`
                  : u.retreating
                    ? ` · Recuando → ${esc(u.destName || '')} (${u.etaDays}d)`
                    : u.moving
                      ? ` · Em rota → ${esc(u.destName || '')} (${u.etaDays}d)`
                      : '';
              const uStats = computeUnitStats(u, state.year || 1900);
              const formLabel = formatFormationLabel(u, state.year || 1900);
              const bonusTag = uStats.combinedBonus?.damagePct > 0
                ? `<span class="unit-status-tag is-combined">${esc(uStats.combinedBonus.label)} +${uStats.combinedBonus.damagePct}%</span>`
                : '';
              return `
                <div class="list-item">
                  <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                    <span class="unit-svg-box" style="border-color:${u.embarked ? '#38BDF8' : dom.color};color:${u.embarked ? '#38BDF8' : dom.color};">
                      <img class="unit-mini-img" src="${esc(getUnitSpriteAssetUrl(u.embarked ? 'transport_ship' : u.type, state.year || 1900))}" alt="${esc(u.name)}" loading="lazy" />
                    </span>
                    <div class="list-main">
                      <span class="list-title">${esc(u.name)} · ${esc(formatUnitStrength(u, { compact: true }))} ${statusTag} ${bonusTag}</span>
                      <span class="list-sub">${esc(uOwner?.baseName || u.ownerId)} · ${esc(u.embarked ? 'Navio de Transporte' : dom.label)} · <span style="color:${morColor};font-weight:700;">Moral ${morale}%</span>${moveTxt}</span>
                      <span class="meta-line tabular">Dano ${uStats.attack} · Def ${uStats.defense} · Vida ${uStats.hp}/${uStats.maxHp}${formLabel ? ` · ${esc(formLabel)}` : ''}</span>
                    </div>
                  </div>
                  <div style="display:flex;gap:4px;flex-shrink:0;">
                    ${
                      u.battleId
                        ? `<button type="button" class="btn btn-sm btn-danger" data-action="focus-battle" data-battle="${esc(u.battleId)}">Batalha</button>`
                        : ''
                    }
                    ${
                      u.ownerId === state.playerCountryId
                        ? `<button type="button" class="btn btn-sm" data-action="select-unit-panel" data-unit="${esc(u.id)}">Comandar</button>`
                        : ''
                    }
                  </div>
                </div>
              `;
            })
            .join('')}</div>`;

    const neighborsHtml =
      sortedNeighbors.length === 0
        ? `<div class="meta-line">Sem conexões terrestres fixas (província insular). Acesso por via naval ou aérea.</div>`
        : `<table class="data-table">
            <thead>
              <tr><th>Destino conectado</th><th>Acesso</th><th class="num">Distância</th><th class="num">Ação</th></tr>
            </thead>
            <tbody>
              ${sortedNeighbors
                .map((nb) => {
                  const lbl =
                    nb.access === 'own'
                      ? 'Própria'
                      : nb.access === 'war'
                        ? 'Guerra'
                        : nb.access === 'ally'
                          ? 'Aliada'
                          : nb.access === 'access'
                            ? 'Acesso'
                            : 'Fechada';
                  return `
                    <tr>
                      <td>
                        <div class="list-title">${esc(nb.name)}</div>
                        <div class="meta-line">${esc(nb.ownerName)}</div>
                      </td>
                      <td><span class="prov-access-text is-${nb.access}">${lbl}</span></td>
                      <td class="num tabular">${nb.distKm.toLocaleString('pt-BR')} km</td>
                      <td class="num"><button type="button" class="btn btn-sm" data-action="focus-prov" data-prov="${nb.idx}">Abrir</button></td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>`;

    const milInstallationsKv = `
      <div class="prov-kv-list">
        <div class="prov-kv-row">
          <span class="prov-kv-key">Fortificação</span>
          <span class="prov-kv-val tabular">
            ${(() => {
              const maxFort = Math.min(MAX_FORT_LEVEL, getMaxFortLevelForYear(state.year || 1900));
              const fLvl = prov.fortLevel || 0;
              const fortJob = findBuildJob('fort');
              const fortDays = getBuildingDurationDays('fort', fLvl + 1, prov.infraLevel || 2);
              if (isPlayerOwned && fortJob) {
                return `Nv. ${fLvl}/${maxFort} (+${fLvl * 14}% def.) · <span class="build-status-badge${fortJob.paused ? ' is-paused' : ''}">${fortJob.paused ? 'Pausado' : `Em obra · ${fortJob.remainingDays}d`}</span>`;
              }
              return `Nv. ${fLvl}/${maxFort} (+${fLvl * 14}% def.)${
                isPlayerOwned
                  ? ` · <span class="meta-line">${fLvl >= maxFort ? 'Limite' : `Forte (£${getFortBuildCost(fLvl)} · ~${fortDays}d)`} · Gerenciar em Infraestrutura</span>`
                  : ''
              }`;
            })()}
          </span>
        </div>
        <div class="prov-kv-row">
          <span class="prov-kv-key">Quartel <span class="meta-line">(recrut.)</span></span>
          <span class="prov-kv-val tabular">
            ${(() => {
              const bJob = findBuildJob('barracks');
              const bDays = getBuildingDurationDays('barracks', barracksLvl + 1, prov.infraLevel || 2);
              if (isPlayerOwned && bJob) {
                return `Nv. ${barracksLvl}/${maxBarracksEra} · <span class="build-status-badge${bJob.paused ? ' is-paused' : ''}">${bJob.paused ? 'Pausado' : `Em obra · ${bJob.remainingDays}d`}</span>`;
              }
              return `${barracksLvl > 0 ? `Nv. ${barracksLvl}/${maxBarracksEra}` : 'Ausente'}${
                isPlayerOwned
                  ? ` · <span class="meta-line">${barracksLvl >= maxBarracksEra ? 'Limite' : `${barracksLvl === 0 ? 'Construir' : 'Ampliar'} (£${barracksCost} · ~${bDays}d)`} · Gerenciar em Infraestrutura</span>`
                  : ''
              }`;
            })()}
          </span>
        </div>
        ${
          hasNavPort
            ? `
          <div class="prov-kv-row">
            <span class="prov-kv-key">Porto / Estaleiro</span>
            <span class="prov-kv-val tabular">
              ${(() => {
                const pJob = findBuildJob('port');
                const pDays = getBuildingDurationDays('port', portLvl + 1, prov.infraLevel || 2);
                if (isPlayerOwned && pJob) {
                  return `Nv. ${portLvl}/${maxPortEra} · <span class="build-status-badge${pJob.paused ? ' is-paused' : ''}">${pJob.paused ? 'Pausado' : `Em obra · ${pJob.remainingDays}d`}</span>`;
                }
                return `${portLvl > 0 ? `Nv. ${portLvl}/${maxPortEra}` : 'Ausente'}${
                  isPlayerOwned
                    ? ` · <button type="button" class="btn btn-sm" style="min-height:30px;padding:3px 9px;margin-left:6px;" data-action="build-port" data-prov="${prov.idx}" ${portLvl >= maxPortEra || prov.occupiedBy ? 'disabled' : ''}>${portLvl >= maxPortEra ? 'Limite' : `${portLvl === 0 ? 'Construir' : 'Ampliar'} (£${portCost} · ~${pDays}d)`}</button>`
                    : ''
                }`;
              })()}
            </span>
          </div>
        `
            : ''
        }
      </div>
    `;

    bodyHtml = `
      <div class="prov-section" role="tabpanel" aria-label="Situação militar e rotas">
        <div class="prov-kpi-strip">
          <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
            'Guarnição e Reservistas',
            [
              `Reservistas locais::${prov.troops || 0}k`,
              `Unidades visíveis::${localUnits.length}`,
              `Quartel::${barracksLvl > 0 ? `Nv. ${barracksLvl}/${maxBarracksEra}` : 'Ausente'}`
            ]
          )}>
            <span class="kpi-label">Guarnição local</span>
            <span class="prov-stat-val tabular">${prov.troops || 0}k</span>
            <span class="meta-line tabular">${localUnits.length} unidade(s) ativa(s)</span>
          </button>
          <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
            'Vantagem Tática do Terreno',
            [
              `Terreno::${terrainInfo.label}`,
              `Defesa natural::${fmtSignedPct(terrainInfo.defPct)}`,
              `Fortificação::+${(prov.fortLevel || 0) * 14}% defesa · +${(prov.fortLevel || 0) * 65}% tempo de cerco`
            ]
          )}>
            <span class="kpi-label">Defesa do terreno</span>
            <span class="prov-stat-val tabular">${fmtSignedPct(terrainInfo.defPct)}</span>
            <span class="meta-line">${esc(terrainInfo.label)}</span>
          </button>
          <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
            'Logística de Marcha',
            [
              `Modificador de terreno::${fmtSignedPct(terrainInfo.speedPct)}`,
              `Infraestrutura::Nv. ${prov.infraLevel}/5`,
              `Conexões terrestres::${sortedNeighbors.length} rota(s)`
            ]
          )}>
            <span class="kpi-label">Marcha terrestre</span>
            <span class="prov-stat-val tabular">${fmtSignedPct(terrainInfo.speedPct)}</span>
            <span class="meta-line tabular">Infraestrutura Nv. ${prov.infraLevel}/5</span>
          </button>
          <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
            'Acesso Marítimo e Portuário',
            [
              `Situação costeira::${hasNavPort ? 'Porto navegável' : prov.coastal ? 'Costa rasa' : 'Interior'}`,
              `Estaleiro::Nv. ${portLvl}/${maxPortEra}`
            ]
          )}>
            <span class="kpi-label">Acesso naval</span>
            <span class="prov-stat-val">${hasNavPort ? 'Porto ativo' : 'Sem porto'}</span>
            <span class="meta-line">${prov.coastal ? 'Costa mapeada' : 'Interior'}</span>
          </button>
        </div>

        ${provQueueBlockHtml}
        ${renderCategorySection('Defesas e Instalações', milInstallationsKv)}
        ${renderCategorySection('Unidades Estacionadas', unitsHtml, {
          sub: `${localUnits.length} unidade(s)`,
          actionHtml: ''
        })}
        <details class="compact-disclosure">
          <summary>Rotas terrestres conectadas (${sortedNeighbors.length})</summary>
          <div class="compact-disclosure-body">${neighborsHtml}</div>
        </details>
      </div>
    `;
  } else if (sub === 'populacao' || sub === 'estratos') {
    if (!isPlayerOwned) {
      bodyHtml = `
        <div class="prov-section" role="tabpanel" aria-label="Demografia restrita">
          <div class="reports-lock-banner">
            <strong>🔒 Censo Social e Eficiências Restritos</strong>
            <span>Detalhes completos de alfabetização, militância, eficiências administrativas/fabris e renda por estrato estão disponíveis apenas para suas próprias províncias.</span>
          </div>
          <div class="prov-kpi-strip">
            <div class="prov-stat-cell">
              <span class="kpi-label">Faixa Demográfica</span>
              <span class="prov-stat-val tabular">${formatApproxPopRange(prov.population)}</span>
              <span class="meta-line">Censo público estimado</span>
            </div>
            <div class="prov-stat-cell">
              <span class="kpi-label">Cultura</span>
              <span class="prov-stat-val">${esc(culture?.name || prov.culture || '—')}</span>
              <span class="meta-line">Identidade predominante</span>
            </div>
            <div class="prov-stat-cell">
              <span class="kpi-label">Religião</span>
              <span class="prov-stat-val">${esc(religion?.name || prov.religion || '—')}</span>
              <span class="meta-line">Tradição local</span>
            </div>
            <div class="prov-stat-cell">
              <span class="kpi-label">Eficiência & Estratos</span>
              <span class="prov-stat-val">🔒 Restrito</span>
              <span class="meta-line">Somente país soberano</span>
            </div>
          </div>
        </div>
      `;
    } else {
      const detailedStrata = computeDetailedPopStrata(prov, owner, state.year || 1900);
      const activeFocusId = prov.focus?.id || null;
      const strata = prov.strata || {
        poor: { total: prov.pops.rural + prov.pops.workers + prov.pops.soldiers },
        middle: { total: prov.pops.artisans },
        rich: { total: prov.pops.bureaucrats + prov.pops.elites },
        imperial: { monarch: 0, princes: 0, court: 0, totalPeople: 0, label: 'Sem Monarquia' }
      };

      const groupLabels = [
        { id: 'poor', label: 'Classe Pobre', total: strata.poor?.total || 0 },
        { id: 'middle', label: 'Classe Média', total: strata.middle?.total || 0 },
        { id: 'rich', label: 'Classe Rica', total: strata.rich?.total || 0 }
      ];

      const renderStratumCard = (s) => {
        const satColor = s.satisfaction >= 70 ? 'var(--positive)' : s.satisfaction >= 45 ? 'var(--warning)' : 'var(--negative)';
        const isFocused = s.isFocused || (activeFocusId && activeFocusId === s.focusId);
        const focusBtn = isPlayerOwned && s.focusId
          ? isFocused
            ? `<button type="button" class="btn btn-sm pop-focus-btn is-active" data-action="clear-focus" data-prov="${prov.idx}" title="Remover foco deste estrato">Em Foco</button>`
            : `<button type="button" class="btn btn-sm pop-focus-btn" data-action="set-stratum-focus" data-prov="${prov.idx}" data-focus="${esc(s.focusId)}" title="Aplicar Foco Nacional direto neste estrato">Focar</button>`
          : '';

        return `
          <div class="pop-stratum-card ${isFocused ? 'is-focused' : ''}">
            <div class="pop-stratum-head">
              <div class="pop-stratum-title">
                <strong>${esc(s.name)}</strong>
                <span class="meta-line tabular">${fmtPop(s.count)} (${s.sharePct}%)</span>
              </div>
              ${focusBtn}
            </div>
            <div class="pop-stratum-bar" title="Satisfação ${s.satisfaction}%">
              <div class="pop-stratum-fill" style="width:${Math.max(4, Math.min(100, s.satisfaction))}%;background:${satColor};"></div>
            </div>
            <div class="pop-stratum-stats tabular">
              <span title="Satisfação">Sat. <strong style="color:${satColor}">${s.satisfaction}%</strong></span>
              <span title="Militância">Mil. <strong>${s.militancy.toFixed(1)}</strong></span>
              <span title="Consciência">Cons. <strong>${s.consciousness.toFixed(1)}</strong></span>
              <span title="Alfabetização">Alf. <strong>${s.literacy}%</strong></span>
              <span title="Renda por mil habitantes">Renda <strong>£${s.incomePerK.toFixed(1)}</strong></span>
              <span title="Eficiência produtiva">Ef. <strong>${s.efficiencyPct}%</strong></span>
            </div>
            <div class="pop-stratum-contrib">${esc(s.contributionTxt)}</div>
          </div>
        `;
      };

      const groupedHtml = groupLabels
        .map((g) => {
          const items = detailedStrata.filter((s) => s.group === g.id);
          if (items.length === 0) return '';
          return `
            <details class="compact-disclosure" ${g.id === 'poor' ? 'open' : ''}>
              <summary>
                <span>${esc(g.label)}</span>
                <span class="meta-line tabular">${fmtPop(g.total)} (${items.length} estratos)</span>
              </summary>
              <div class="compact-disclosure-body">
                <div class="pop-strata-list">
                  ${items.map(renderStratumCard).join('')}
                </div>
              </div>
            </details>
          `;
        })
        .join('');

      const popInfluenceKv = `
        <div class="prov-kv-list">
          <div class="prov-kv-row"><span class="prov-kv-key">Administração (burocratas)</span><span class="prov-kv-val tabular">${pe.adminPct}%</span></div>
          <div class="prov-kv-row"><span class="prov-kv-key">Ocupação fabril (operários)</span><span class="prov-kv-val tabular">${pe.workforcePct}%</span></div>
          <div class="prov-kv-row"><span class="prov-kv-key">Ensino e pesquisa (intelectuais)</span><span class="prov-kv-val tabular">${pe.researchPct}%</span></div>
          <div class="prov-kv-row"><span class="prov-kv-key">Estabilidade produtiva</span><span class="prov-kv-val tabular">${pe.stabilityPct}%</span></div>
        </div>
      `;

      bodyHtml = `
        <div class="prov-section" role="tabpanel" aria-label="Demografia e classes sociais">
          <div class="prov-kpi-strip">
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'População Provincial',
              [
                `Total::${fmtPop(prov.population)}`,
                `Crescimento::${tr.population >= 0 ? '+' : ''}${(tr.population || 0).toFixed(2)}k/dia`
              ]
            )}>
              <span class="kpi-label">População total</span>
              <span class="prov-stat-val tabular">${fmtPop(prov.population)}</span>
              <span class="meta-line">${fmtTrend(tr.population, { decimals: 2, suffix: 'k/d' })}</span>
            </button>
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'Alfabetização Local',
              [
                `Nível atual::${Math.round(prov.literacy)}%`,
                `Impulso pesquisa::${pe.researchPct}%`
              ]
            )}>
              <span class="kpi-label">Alfabetização</span>
              <span class="prov-stat-val tabular">${Math.round(prov.literacy)}%</span>
              <span class="meta-line">${fmtTrend(tr.literacy, { decimals: 2, suffix: '%/d' })}</span>
            </button>
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'Satisfação Populacional',
              [
                `Alimentar::${foodSatVal}%`,
                `Satisfação geral::${satVal}%`,
                `Estabilidade produtiva::${pe.stabilityPct}%`
              ]
            )}>
              <span class="kpi-label">Satisfação alim.</span>
              <span class="prov-stat-val tabular">${foodSatVal}%</span>
              <span class="meta-line tabular">Geral ${satVal}%</span>
            </button>
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'Militância e Risco Social',
              [
                `Militância::${milVal.toFixed(2)} / 10`,
                milVal >= 6 ? '- Agitação elevada!' : '+ Baixo risco de revolta.'
              ]
            )}>
              <span class="kpi-label">Militância</span>
              <span class="prov-stat-val tabular">${milVal.toFixed(2)}</span>
              <span class="meta-line">${fmtTrend(tr.militancy, { decimals: 2, suffix: ' mil.', invert: true })}</span>
            </button>
          </div>

          ${renderCategorySection('Influência no Estado', popInfluenceKv)}

          ${renderCategorySection(
            'Estratos por Classe Social',
            `
              <div class="meta-line">Toque em <strong>Focar</strong> em qualquer estrato para direcionar o Foco Nacional.</div>
              ${groupedHtml}
            `,
            { sub: 'Toque na classe para expandir' }
          )}

          ${
            strata.imperial?.totalPeople > 0
              ? `
            <details class="compact-disclosure">
              <summary>
                <span>Classe Imperial</span>
                <span class="meta-line tabular">${strata.imperial.totalPeople} pessoas</span>
              </summary>
              <div class="compact-disclosure-body">
                <div class="prov-kv-list">
                  <div class="prov-kv-row"><span class="prov-kv-key">Soberano</span><span class="prov-kv-val tabular">${strata.imperial.monarch}</span></div>
                  <div class="prov-kv-row"><span class="prov-kv-key">Príncipes e princesas</span><span class="prov-kv-val tabular">${strata.imperial.princes}</span></div>
                  <div class="prov-kv-row"><span class="prov-kv-key">Corte real (${esc(strata.imperial.label)})</span><span class="prov-kv-val tabular">${strata.imperial.court}</span></div>
                </div>
              </div>
            </details>`
              : ''
          }
        </div>
      `;
    }
  } else {
    bodyHtml = `
      <div class="prov-section" role="tabpanel" aria-label="Contexto geográfico e político">
        ${renderCategorySection(
          'Geografia e Clima',
          `
          <div class="prov-kv-list">
            <div class="prov-kv-row"><span class="prov-kv-key">Continente</span><span class="prov-kv-val">${esc(cont?.name || prov.continentId)}</span></div>
            <div class="prov-kv-row"><span class="prov-kv-key">Coordenadas</span><span class="prov-kv-val tabular">${esc(fmtCoords(center))}</span></div>
            <div class="prov-kv-row"><span class="prov-kv-key">Relevo predominante</span><span class="prov-kv-val">${esc(terrainInfo.label)} (defesa ${fmtSignedPct(terrainInfo.defPct)} · marcha ${fmtSignedPct(terrainInfo.speedPct)})</span></div>
            <div class="prov-kv-row"><span class="prov-kv-key">Litoral e porto</span><span class="prov-kv-val">${hasNavPort ? 'Costeira com porto navegável' : prov.coastal ? 'Costeira sem porto profundo' : 'Província interior'}</span></div>
            <div class="prov-kv-row"><span class="prov-kv-key">Clima e estação</span><span class="prov-kv-val">${esc(econ.climateName || 'Temperado')} · ${esc(econ.seasonName || 'Estação')} (${Math.round((econ.climateAgriMod ?? 1) * 100)}% agrícola)</span></div>
          </div>
          `
        )}

        ${renderCategorySection(
          'Identidade Cultural',
          `
          <div class="prov-kv-list">
            <div class="prov-kv-row"><span class="prov-kv-key">Cultura predominante</span><span class="prov-kv-val">${esc(culture?.name || prov.culture || '—')}</span></div>
            <div class="prov-kv-row"><span class="prov-kv-key">Religião predominante</span><span class="prov-kv-val">${esc(religion?.name || prov.religion || '—')}</span></div>
            <div class="prov-kv-row"><span class="prov-kv-key">Recurso natural local</span><span class="prov-kv-val">${esc(rgo?.name || prov.rgo)}</span></div>
          </div>
          `
        )}

        ${renderCategorySection(
          'Enquadramento Político',
          `
          <div class="prov-kv-list">
            <div class="prov-kv-row"><span class="prov-kv-key">Estado soberano</span><span class="prov-kv-val">${esc(owner?.name || prov.ownerId)}</span></div>
            <div class="prov-kv-row"><span class="prov-kv-key">Regime e ideologia</span><span class="prov-kv-val">${esc(gov?.name || '—')}${ideo?.name ? ` · ${esc(ideo.name)}` : ''}</span></div>
            <div class="prov-kv-row"><span class="prov-kv-key">Estatuto administrativo</span><span class="prov-kv-val">${prov.isCapital ? 'Capital nacional' : 'Província / estado'}</span></div>
            <div class="prov-kv-row"><span class="prov-kv-key">Situação diplomática</span><span class="prov-kv-val"><span class="prov-access-text is-${diploAccess}">${esc(accessLabel)}</span></span></div>
          </div>
          <div class="action-row">
            ${
              isPlayerOwned
                ? `<button type="button" class="btn" data-action="open-self-gov">Abrir governo</button>`
                : `<button type="button" class="btn btn-primary" data-action="open-diplo-target" data-country="${esc(prov.ownerId)}">Abrir diplomacia</button>`
            }
          </div>
          `
        )}
      </div>
    `;
  }

  return `${headerHtml}${bodyHtml}`;
}

export function renderEconomyTab(state, uiState = {}) {
  const player = state.countries[state.playerCountryId];
  const gov = GOVERNMENTS[player.government] || GOVERNMENTS.presidential_republic;
  const sub = uiState.economySubTab || 'resumo';
  const net = player.monthlyIncome - player.monthlyExpense;

  const pageTopHtml = renderPageTop({
    title: 'Economia & Comércio',
    role: 'Finanças públicas, política fiscal, mercado interno/externo e cadeias produtivas.',
    metaHtml: `${esc(player.name)} · PIB ${fmtMoney(player.gdp)} · Indústria ${player.industrialScore}`,
    info: {
      title: 'Resumo Econômico Nacional',
      meta: esc(player.name),
      lines: [
        `PIB Anual::${fmtMoney(player.gdp)}`,
        `Pontuação Industrial::${player.industrialScore}`,
        `Receita Mensal::${fmtMoney(player.monthlyIncome)}`,
        `Despesa Mensal::${fmtMoney(player.monthlyExpense)}`,
        `Saldo Fiscal::${net >= 0 ? '+' : ''}${fmtMoney(net)}`,
        `Tesouro Atual::${fmtMoney(player.treasury)}`
      ]
    }
  });

  const tabsHtml = renderSubTabs(
    'data-economy-sub',
    [
      { id: 'resumo', label: 'Resumo' },
      { id: 'mercado', label: 'Mercado' },
      { id: 'materia_prima', label: 'Matéria-prima' },
      { id: 'produtos_finais', label: 'Produtos Finais' }
    ],
    sub,
    'Subabas de Economia'
  );

  if (sub === 'mercado') {
    return `${pageTopHtml}${tabsHtml}${renderMarketTab(state, uiState)}`;
  }
  if (sub === 'materia_prima') {
    return `${pageTopHtml}${tabsHtml}${renderRawMaterialsTab(state)}`;
  }
  if (sub === 'produtos_finais') {
    return `${pageTopHtml}${tabsHtml}${renderFinalProductsTab(state)}`;
  }

  const ts = player.tradeStats || {};
  const st = player.strataTotals || { poor: 0, middle: 0, rich: 0, imperialPeople: 0 };
  const playerBuilds = (state.constructionQueue || []).filter((q) => q && q.ownerId === player.id);

  const kpisHtml = `
    <div class="kpi-grid">
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Orçamento e Tesouro',
        [
          `Receita mensal::${fmtMoney(player.monthlyIncome)}`,
          `Despesa mensal::${fmtMoney(player.monthlyExpense)}`,
          `Saldo fiscal líquido::${net >= 0 ? '+' : ''}${fmtMoney(net)}`,
          `Reservas do Tesouro::${fmtMoney(player.treasury)}`,
          'Ajuste impostos, tarifas e gastos nas barras abaixo para equilibrar as contas.'
        ],
        'Clique fora ou em ✕ para fechar'
      )}>
        <span class="kpi-label">Saldo Fiscal · Tesouro</span>
        <span class="kpi-val tabular" style="color:${net >= 0 ? 'var(--positive)' : 'var(--negative)'}">
          ${net >= 0 ? '+' : ''}${fmtMoney(net)} · ${fmtMoney(player.treasury)}
        </span>
        <span class="meta-line tabular">Rec. ${fmtMoney(player.monthlyIncome)} / Desp. ${fmtMoney(player.monthlyExpense)}</span>
      </button>

      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Produção e Mercado Interno',
        [
          `Extração primária (RGO)::${fmtMoney(ts.rgoValue || 0)}`,
          `Manufatura industrial::${fmtMoney(ts.industryValue || 0)}`,
          `Demanda interna::${fmtMoney(ts.demandValue || 0)}`,
          `Consumo efetivo::${fmtMoney(ts.consumptionValue || 0)}`,
          'A industrialização eleva a pontuação de potência e o valor agregado.'
        ]
      )}>
        <span class="kpi-label">Produção · Consumo</span>
        <span class="kpi-val tabular">${fmtMoney((ts.rgoValue || 0) + (ts.industryValue || 0))} / ${fmtMoney(ts.consumptionValue || 0)}</span>
        <span class="meta-line tabular">Extr. ${fmtMoney(ts.rgoValue || 0)} · Ind. ${fmtMoney(ts.industryValue || 0)}</span>
      </button>

      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Balança Comercial Externa',
        [
          `Exportações mensais::+${fmtMoney(ts.exportsValue || 0)}`,
          `Importações mensais::-${fmtMoney(ts.importsValue || 0)}`,
          `Saldo da balança::${(ts.tradeBalance || 0) >= 0 ? '+' : ''}${fmtMoney(ts.tradeBalance || 0)}`,
          `Tarifa alfandegária::${Math.round(player.tariffRate * 100)}%`,
          'Acordos comerciais e alto prestígio melhoram os preços de troca global.'
        ]
      )}>
        <span class="kpi-label">Balança Comercial</span>
        <span class="kpi-val tabular" style="color:${(ts.tradeBalance || 0) >= 0 ? 'var(--positive)' : 'var(--negative)'}">
          ${(ts.tradeBalance || 0) >= 0 ? '+' : ''}${fmtMoney(ts.tradeBalance || 0)}
        </span>
        <span class="meta-line tabular">+${fmtMoney(ts.exportsValue || 0)} / -${fmtMoney(ts.importsValue || 0)}</span>
      </button>

      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Classes Sociais Nacionais',
        [
          `Classe Pobre::${fmtPop(st.poor || 0)}`,
          `Classe Média::${fmtPop(st.middle || 0)}`,
          `Classe Rica::${fmtPop(st.rich || 0)}`,
          `Classe Imperial::${st.imperialPeople > 0 ? `${st.imperialPeople} pessoas` : 'República'}`,
          'Acesse o menu População para inspecionar cada estrato em detalhes.'
        ]
      )}>
        <span class="kpi-label">Classes Sociais</span>
        <span class="kpi-val tabular">${fmtPop((st.poor || 0) + (st.middle || 0) + (st.rich || 0))}</span>
        <span class="meta-line tabular">Pobre ${fmtPop(st.poor || 0)} · Média ${fmtPop(st.middle || 0)} · Rica ${fmtPop(st.rich || 0)}</span>
      </button>
    </div>
  `;

  const fiscalHtml = `
    <div class="slider-grid">
      <div class="slider-field">
        <div class="slider-top">
          <label for="rng-tax">Impostos (${Math.round(gov.taxFloor * 100)}%–${Math.round(gov.taxCeil * 100)}%)</label>
          <span class="tabular">${Math.round(player.taxRate * 100)}%</span>
        </div>
        <input id="rng-tax" type="range" min="${Math.round(gov.taxFloor * 100)}" max="${Math.round(gov.taxCeil * 100)}" value="${Math.round(player.taxRate * 100)}" data-budget="taxRate" />
      </div>
      <div class="slider-field">
        <div class="slider-top">
          <label for="rng-tariff">Tarifas Alfandegárias</label>
          <span class="tabular">${Math.round(player.tariffRate * 100)}%</span>
        </div>
        <input id="rng-tariff" type="range" min="0" max="60" value="${Math.round(player.tariffRate * 100)}" data-budget="tariffRate" />
      </div>
      <div class="slider-field">
        <div class="slider-top">
          <label for="rng-edu">Educação e Ciência</label>
          <span class="tabular">${Math.round(player.eduSpend * 100)}%</span>
        </div>
        <input id="rng-edu" type="range" min="0" max="100" value="${Math.round(player.eduSpend * 100)}" data-budget="eduSpend" />
      </div>
      <div class="slider-field">
        <div class="slider-top">
          <label for="rng-mil">Forças Armadas</label>
          <span class="tabular">${Math.round(player.milSpend * 100)}%</span>
        </div>
        <input id="rng-mil" type="range" min="0" max="100" value="${Math.round(player.milSpend * 100)}" data-budget="milSpend" />
      </div>
      <div class="slider-field">
        <div class="slider-top">
          <label for="rng-soc">Saúde e Seguridade</label>
          <span class="tabular">${Math.round(player.socSpend * 100)}%</span>
        </div>
        <input id="rng-soc" type="range" min="0" max="100" value="${Math.round(player.socSpend * 100)}" data-budget="socSpend" />
      </div>
    </div>
  `;

  const actionsHtml = `
    <div class="infra-shortcut-bar">
      <span class="meta-line">${playerBuilds.length > 0 ? `<strong>${playerBuilds.length}</strong> obra(s) na fila de infraestrutura.` : 'Expanda portos, ferrovias e fábricas no painel de obras.'}</span>
      <button type="button" class="btn btn-sm${playerBuilds.length > 0 ? ' btn-primary' : ''}" data-open-infra="${playerBuilds.length > 0 ? 'fila' : 'ferrovias'}">Infraestrutura${playerBuilds.length > 0 ? ` (${playerBuilds.length})` : ''}</button>
    </div>
    <div class="action-row">
      <button type="button" class="btn btn-primary" data-economy-sub="mercado">Abrir Mercado</button>
      <button type="button" class="btn" data-economy-sub="materia_prima">Matéria-prima</button>
      <button type="button" class="btn" data-economy-sub="produtos_finais">Produtos Finais</button>
      <button type="button" class="btn" data-open-tab="population">Ver População</button>
    </div>
  `;

  return `
    ${pageTopHtml}
    ${tabsHtml}
    ${renderCategorySection('Indicadores Fiscais e Comércio', kpisHtml, { sub: 'Toque nos cards para detalhes' })}
    ${renderCategorySection('Política Fiscal e Orçamento', fiscalHtml, {
      sub: 'Impostos, tarifas e pastas',
      info: {
        title: 'Impacto do Orçamento',
        lines: [
          'Impostos altos::Aumentam receita, mas elevam militância e reduzem consumo.',
          'Tarifas::Protegem o Tesouro, encarecem importações.',
          'Educação::Acelera alfabetização e transição para classe média.',
          'Forças Armadas::Mantém moral e reposição de efetivos.',
          'Saúde e Seguridade::Reduz descontentamento e favorece natalidade.'
        ]
      }
    })}
    ${renderCategorySection('Atalhos Operacionais', actionsHtml)}
  `;
}

function renderInfrastructureDetail(state, uiState, detail) {
  const player = state.countries[state.playerCountryId];
  const prov = state.provinces?.[detail?.provIdx];
  if (!player || !prov || prov.ownerId !== player.id) return '';
  const year = state.year || 1900;
  const backSub = detail.kind === 'factory' ? 'fabricas' : detail.kind === 'port' ? 'portos' : detail.kind === 'fort' ? 'fortes' : detail.kind === 'infra' ? 'ferrovias' : 'quarteis';
  const back = `<button type="button" class="btn btn-sm" data-infra-sub="${backSub}">Voltar ao catálogo</button>`;
  const queue = (state.recruitmentQueue || []).filter((q) => q && q.ownerId === player.id && q.provIdx === prov.idx);
  const reserve = getProvinceReserveInfo(state, prov.idx);
  const unitCards = UNIT_TYPES.filter((ut) => isUnitUnlocked(ut.id, year, player.civilized === false)).map((ut) => {
    const spec = getUnitEraSpec(ut.id, year);
    const batch = getUnitBatchSize(ut.id);
    const reserveCost = getUnitReserveCostK(ut.id, batch);
    const days = getUnitRecruitDays(ut.id, prov.barracksLevel || 0, prov.infraLevel || 1, year);
    const upkeep = ut.domain === 'land' ? 1.45 : ut.domain === 'naval' ? (ut.id === 'battleship' ? 12 : ut.id === 'cruiser' ? 7 : 6) : 1.15;
    const blocked = ut.domain === 'naval' ? (prov.portLevel || 0) < 1 : (prov.barracksLevel || 0) < 1;
    return `<article class="infra-catalog-card unit-catalog-card"><div class="infra-card-visual"><span class="unit-svg-box" style="border-color:${UNIT_DOMAINS[ut.domain]?.color || '#94a3b8'};color:${UNIT_DOMAINS[ut.domain]?.color || '#94a3b8'}"><img class="unit-mini-img" src="${esc(getUnitSpriteAssetUrl(ut.id, year))}" alt="${esc(spec?.name || ut.name)}" loading="lazy" /></span><div class="list-main"><span class="list-title">${esc(spec?.name || ut.name)}</span><span class="list-sub">${esc(UNIT_DOMAINS[ut.domain]?.label || ut.domain)} · lote ${batch}k · ${days} dias</span><span class="meta-line">Reserva ${reserveCost.toFixed(1)}k · recrutamento £${Math.round(ut.cost || 0)} · manutenção £${upkeep.toFixed(2)}/k/mês</span></div></div><button type="button" class="btn btn-sm${blocked ? '' : ' btn-primary'}" data-action="recruit-unit" data-unit-type="${ut.id}" data-count="1" ${blocked ? 'disabled' : ''}>${blocked ? 'Infraestrutura insuficiente' : 'Recrutar 1 lote'}</button></article>`;
  }).join('');
  const queueHtml = queue.length ? queue.map((q) => `<div class="list-item"><div class="list-main"><span class="list-title">${esc(q.unitName)} · ${q.batchCount} lote(s)</span><span class="list-sub tabular">${q.paused ? 'Pausado' : `${q.remainingDays} dias restantes de ${q.totalDays}`} · ${Math.round(Number(q.totalStrength || 0) * 1000).toLocaleString('pt-BR')} efetivo</span></div><button type="button" class="btn btn-sm btn-danger" data-action="cancel-recruit" data-queue="${esc(q.id)}">Cancelar</button></div>`).join('') : '<span class="meta-line">Nenhum recrutamento em andamento neste quartel.</span>';

  if (detail.kind === 'port') {
    const portLevel = prov.portLevel || 0;
    const maxPort = getMaxPortForYear(year, player.civilized === false);
    const portJob = (state.constructionQueue || []).find((q) => q && q.ownerId === player.id && q.provIdx === prov.idx && q.kind === 'port');
    const navalCards = UNIT_TYPES.filter((ut) => ut.domain === 'naval' && isUnitUnlocked(ut.id, year, player.civilized === false)).map((ut) => {
      const spec = getUnitEraSpec(ut.id, year);
      const batch = getUnitBatchSize(ut.id);
      const reserveCost = getUnitReserveCostK(ut.id, batch);
      const upkeep = ut.id === 'battleship' ? 12 : ut.id === 'cruiser' ? 7 : 6;
      return `<article class="infra-catalog-card unit-catalog-card"><div class="infra-card-visual"><span class="unit-svg-box" style="border-color:${UNIT_DOMAINS.naval.color};color:${UNIT_DOMAINS.naval.color}"><img class="unit-mini-img" src="${esc(getUnitSpriteAssetUrl(ut.id, year))}" alt="${esc(spec?.name || ut.name)}" loading="lazy" /></span><div class="list-main"><span class="list-title">${esc(spec?.name || ut.name)}</span><span class="list-sub">Naval · lote ${batch} · ${getUnitRecruitDays(ut.id, 1, prov.infraLevel || 1, portLevel)} dias</span><span class="meta-line">Reserva ${reserveCost.toFixed(1)}k · recrutamento £${Math.round(ut.cost || 0)} · manutenção £${upkeep.toFixed(2)}/mês</span></div></div><button type="button" class="btn btn-sm btn-primary" data-action="recruit-unit" data-prov="${prov.idx}" data-unit-type="${ut.id}" data-count="1" ${portLevel < 1 ? 'disabled' : ''}>${portLevel < 1 ? 'Porto insuficiente' : 'Recrutar 1 lote'}</button></article>`;
    }).join('');
    return `${renderPageTop({ title: `Porto · ${prov.name}`, role: 'Painel individual de administração portuária e estaleiro naval', metaHtml: `Nível ${portLevel}/${maxPort} · ${portJob ? 'Em expansão' : 'Operacional'}`, actionsHtml: back })}
      ${renderCategorySection('Indicadores do porto', `<div class="prov-kpi-strip"><div class="prov-stat-cell"><span class="kpi-label">Nível</span><span class="prov-stat-val tabular">Nv. ${portLevel}/${maxPort}</span><span class="meta-line">Capacidade do estaleiro</span></div><div class="prov-stat-cell"><span class="kpi-label">Estado</span><span class="prov-stat-val">${portLevel > 0 ? 'Operacional' : 'Inativo'}</span><span class="meta-line">${portLevel > 0 ? 'Construção naval habilitada' : 'Construa o primeiro nível'}</span></div><div class="prov-stat-cell"><span class="kpi-label">Fila naval</span><span class="prov-stat-val tabular">${queue.length}</span><span class="meta-line">Recrutamentos ativos</span></div></div>`)}
      ${renderCategorySection('Ações do estaleiro', `<div class="action-row">${portJob ? `<span class="build-status-badge${portJob.paused ? ' is-paused' : ''}">${portJob.paused ? 'Pausado' : `Em expansão · ${portJob.remainingDays}d`}</span>` : `<button type="button" class="btn btn-primary" data-action="build-port" data-prov="${prov.idx}" ${portLevel >= maxPort || prov.occupiedBy ? 'disabled' : ''}>${portLevel >= maxPort ? 'Limite da era' : `${portLevel ? 'Ampliar' : 'Construir'} (£${getPortBuildCost(portLevel)})`}</button>`}<button type="button" class="btn" data-action="focus-prov" data-prov="${prov.idx}">Ver no mapa</button></div><span class="meta-line">O nível do porto controla a capacidade de construção, recrutamento e manutenção naval desta província.</span>`)}
      ${renderCategorySection('Unidades navais recrutáveis', `<div class="infra-catalog-grid">${navalCards || '<span class="meta-line">Nenhuma unidade naval desbloqueada nesta era.</span>'}</div>`)}
      ${renderCategorySection(`Fila naval · ${prov.name}`, `<div class="list-stack">${queueHtml}</div>`, { sub: 'Cada item pode ser cancelado individualmente' })}`;
  }

  if (detail.kind === 'barracks') {
    return `${renderPageTop({ title: `Quartel · ${prov.name}`, role: 'Painel individual de mobilização e recrutamento', metaHtml: `Nível ${prov.barracksLevel || 0} · Reserva disponível ${reserve.availableTroops.toLocaleString('pt-BR')}k`, actionsHtml: back })}
      ${renderCategorySection('Indicadores do quartel', `<div class="prov-kpi-strip"><div class="prov-stat-cell"><span class="kpi-label">Nível</span><span class="prov-stat-val tabular">Nv. ${prov.barracksLevel || 0}</span><span class="meta-line">Limite da era</span></div><div class="prov-stat-cell"><span class="kpi-label">Reserva</span><span class="prov-stat-val tabular">${reserve.availableTroops.toLocaleString('pt-BR')}k</span><span class="meta-line">População mobilizável</span></div><div class="prov-stat-cell"><span class="kpi-label">Fila local</span><span class="prov-stat-val tabular">${queue.length}</span><span class="meta-line">Recrutamentos ativos</span></div></div>`)}
      ${renderCategorySection('Unidades recrutáveis neste quartel', `<div class="infra-catalog-grid">${unitCards}</div>`)}
      ${renderCategorySection(`Fila de recrutamento · ${prov.name}`, `<div class="list-stack">${queueHtml}</div>`, { sub: 'Cada item pode ser cancelado individualmente' })}`;
  }

  if (detail.kind === 'fort') {
    const level = prov.fortLevel || 0;
    const maxFort = Math.min(MAX_FORT_LEVEL, getMaxFortLevelForYear(year));
    const job = (state.constructionQueue || []).find((q) => q && q.ownerId === player.id && q.provIdx === prov.idx && q.kind === 'fort');
    return `${renderPageTop({ title: `Forte · ${prov.name}`, role: 'Painel individual de defesa territorial e resistência a cerco', metaHtml: `Nível ${level}/${maxFort} · ${job ? 'Em expansão' : 'Operacional'}`, actionsHtml: back })}
      ${renderCategorySection('Indicadores da fortificação', `<div class="prov-kpi-strip"><div class="prov-stat-cell"><span class="kpi-label">Nível defensivo</span><span class="prov-stat-val tabular">Nv. ${level}/${maxFort}</span><span class="meta-line">+${level * 14}% defesa local</span></div><div class="prov-stat-cell"><span class="kpi-label">Resistência a cerco</span><span class="prov-stat-val tabular">+${level * 65}%</span><span class="meta-line">Atraso de ocupação</span></div><div class="prov-stat-cell"><span class="kpi-label">Estado</span><span class="prov-stat-val">${job ? 'Em obra' : level > 0 ? 'Ativo' : 'Sem forte'}</span><span class="meta-line">${job ? `${job.remainingDays} dias restantes` : 'Defesa provincial'}</span></div></div>`)}
      ${renderCategorySection('Ações da fortificação', `<div class="action-row">${job ? `<span class="build-status-badge${job.paused ? ' is-paused' : ''}">${job.paused ? 'Pausado' : `Em expansão · ${job.remainingDays}d`}</span>` : `<button type="button" class="btn btn-primary" data-action="build-fort" data-prov="${prov.idx}" ${level >= maxFort || prov.occupiedBy ? 'disabled' : ''}>${level >= maxFort ? 'Limite da era' : `${level ? 'Ampliar' : 'Construir'} (£${getFortBuildCost(level)})`}</button>`}<button type="button" class="btn" data-action="focus-prov" data-prov="${prov.idx}">Ver no mapa</button></div><span class="meta-line">O forte protege esta província e aumenta o tempo necessário para uma ocupação inimiga.</span>`)}
      ${renderCategorySection('Efeito local', `<div class="prov-kv-list"><div class="prov-kv-row"><span class="prov-kv-key">Defesa de combate</span><span class="prov-kv-val tabular">+${level * 14}%</span></div><div class="prov-kv-row"><span class="prov-kv-key">Duração de cerco</span><span class="prov-kv-val tabular">+${level * 65}%</span></div></div>`)}`;
  }

  if (detail.kind === 'infra') {
    const level = prov.infraLevel || 1;
    const maxInfra = getMaxInfraForYear(year, player.civilized === false);
    const job = (state.constructionQueue || []).find((q) => q && q.ownerId === player.id && q.provIdx === prov.idx && q.kind === 'infra');
    return `${renderPageTop({ title: `Ferrovias · ${prov.name}`, role: 'Painel individual de logística, obras e escoamento', metaHtml: `Nível ${level}/${maxInfra} · ${job ? 'Em melhoria' : 'Operacional'}`, actionsHtml: back })}
      ${renderCategorySection('Indicadores logísticos', `<div class="prov-kpi-strip"><div class="prov-stat-cell"><span class="kpi-label">Nível ferroviário</span><span class="prov-stat-val tabular">Nv. ${level}/${maxInfra}</span><span class="meta-line">Malha local</span></div><div class="prov-stat-cell"><span class="kpi-label">Marcha terrestre</span><span class="prov-stat-val tabular">${Math.round(82 + level * 11)}%</span><span class="meta-line">Eficiência de deslocamento</span></div><div class="prov-stat-cell"><span class="kpi-label">Obras e escoamento</span><span class="prov-stat-val">Acelerados</span><span class="meta-line">Bônus logístico provincial</span></div></div>`)}
      ${renderCategorySection('Ações da ferrovia', `<div class="action-row">${job ? `<span class="build-status-badge${job.paused ? ' is-paused' : ''}">${job.paused ? 'Pausada' : `Em melhoria · ${job.remainingDays}d`}</span>` : `<button type="button" class="btn btn-primary" data-action="upgrade-infra" data-prov="${prov.idx}" ${level >= maxInfra || prov.occupiedBy ? 'disabled' : ''}>${level >= maxInfra ? 'Limite da era' : `Melhorar (£${getInfraBuildCost(level)})`}</button>`}<button type="button" class="btn" data-action="focus-prov" data-prov="${prov.idx}">Ver no mapa</button></div><span class="meta-line">A infraestrutura reduz tempos de construção e melhora a circulação de forças terrestres nesta província.</span>`)}`;
  }

  const kind = detail.factoryKind || 'textiles';
  const lvl = prov.factories?.[kind] || 0;
  const isOpen = prov.factoryOperations?.[kind]?.open !== false;
  const job = (state.constructionQueue || []).find((q) => q && q.ownerId === player.id && q.provIdx === prov.idx && q.kind === 'factory' && q.subKind === kind);
  const factoryName = getFactoryEraName(kind, year);
  return `${renderPageTop({ title: `${factoryName} · ${prov.name}`, role: 'Painel individual de desempenho fabril', metaHtml: `Nível ${lvl} · ${isOpen ? 'Operando' : 'Fechada'}`, actionsHtml: back })}
    ${renderCategorySection('Desempenho da fábrica', `<div class="prov-kpi-strip"><div class="prov-stat-cell"><span class="kpi-label">Nível</span><span class="prov-stat-val tabular">${lvl}</span><span class="meta-line">Limite provincial: 5 níveis totais</span></div><div class="prov-stat-cell"><span class="kpi-label">Estado</span><span class="prov-stat-val">${isOpen ? 'Operando' : 'Fechada'}</span><span class="meta-line">${isOpen ? 'Produção habilitada' : 'Produção suspensa'}</span></div><div class="prov-stat-cell"><span class="kpi-label">Produção local</span><span class="prov-stat-val tabular">${(prov.economy?.factoryOutput || 0).toFixed(1)}</span><span class="meta-line">Unidades por mês</span></div></div>`)}
    ${renderCategorySection('Ações da fábrica', `<div class="action-row"><button type="button" class="btn btn-primary" data-action="toggle-factory" data-prov="${prov.idx}" data-kind="${kind}">${isOpen ? 'Fechar fábrica' : 'Abrir fábrica'}</button>${job ? `<span class="build-status-badge">Em expansão · ${job.remainingDays}d</span>` : `<button type="button" class="btn" data-action="build-factory" data-prov="${prov.idx}" data-kind="${kind}">${lvl >= 5 ? 'Limite' : `Aumentar nível (£${getFactoryBuildCost(lvl)})`}</button>`}</div><span class="meta-line">A expansão usa o tesouro do governo e mantém o controle isolado desta fábrica.</span>`)}
    ${renderCategorySection('Situação operacional', `<div class="prov-kv-list"><div class="prov-kv-row"><span class="prov-kv-key">Polo industrial</span><span class="prov-kv-val">${getIndustrialPoleInfo(state.provinces, prov.idx)?.role === 'pole' ? 'Sim' : 'Não'}</span></div><div class="prov-kv-row"><span class="prov-kv-key">Obra em andamento</span><span class="prov-kv-val">${job ? `Sim · ${job.remainingDays} dias` : 'Não'}</span></div><div class="prov-kv-row"><span class="prov-kv-key">Limite provincial</span><span class="prov-kv-val">${Object.values(prov.factories || {}).reduce((s, v) => s + (Number(v) || 0), 0)}/5 níveis</span></div></div>`)}`;
}

const INFRA_CARD_VISUALS = {
  port: { icon: '⚓', label: 'Porto e Estaleiro', tone: '#38bdf8' },
  barracks: { icon: '⚔', label: 'Quartel', tone: '#f59e0b' },
  factory: { icon: '⚙', label: 'Fábrica', tone: '#a78bfa' },
  fort: { icon: '🛡', label: 'Forte', tone: '#ef4444' },
  infra: { icon: '▥', label: 'Ferrovia', tone: '#34d399' }
};

function renderInfrastructureVisual(kind, title, subtitle = '') {
  const visual = INFRA_CARD_VISUALS[kind] || INFRA_CARD_VISUALS.infra;
  return `<span class="infra-visual-icon" style="--infra-accent:${visual.tone}" aria-hidden="true">${visual.icon}</span><span class="infra-visual-copy"><strong>${esc(title)}</strong><span>${esc(subtitle || visual.label)}</span></span>`;
}

export function renderInfrastructureTab(state, uiState = {}) {
  if (uiState.infraDetail) {
    const detailHtml = renderInfrastructureDetail(state, uiState, uiState.infraDetail);
    if (detailHtml) return detailHtml;
  }
  const player = state.countries[state.playerCountryId];
  const year = state.year || 1900;
  const isUnciv = player?.civilized === false;
  const validSubs = new Set(['fila', 'portos', 'fortes', 'quarteis', 'ferrovias', 'fabricas', 'unidades']);
  const sub = validSubs.has(uiState.infraSubTab) ? uiState.infraSubTab : 'fila';
  const searchNeedle = String(uiState.infraSearch || '').trim().toLowerCase();
  const factoryFilter = String(uiState.infraFactoryFilter || 'all');
  const highlightId = uiState.lastQueuedProjectId || null;

  const ownedProvs = (state.provinces || [])
    .filter((p) => p && p.inTheater !== false && p.ownerId === player.id)
    .sort((a, b) => (b.isCapital ? 1 : 0) - (a.isCapital ? 1 : 0) || (a.name || '').localeCompare(b.name || '', 'pt-BR'));

  const allBuilds = (state.constructionQueue || []).filter((q) => q && q.ownerId === player.id);
  const byKindCount = {
    port: allBuilds.filter((q) => q.kind === 'port').length,
    fort: allBuilds.filter((q) => q.kind === 'fort').length,
    barracks: allBuilds.filter((q) => q.kind === 'barracks').length,
    infra: allBuilds.filter((q) => q.kind === 'infra').length,
    factory: allBuilds.filter((q) => q.kind === 'factory').length
  };

  const findJob = (provIdx, kind, subKind = null) =>
    allBuilds.find((q) => q.provIdx === provIdx && q.kind === kind && (q.subKind || null) === (subKind || null)) || null;

  const filterBySearch = (p) => {
    if (!searchNeedle) return true;
    const hay = `${p.name || ''} ${p.id || ''} ${p.isCapital ? 'capital' : ''}`.toLowerCase();
    return hay.includes(searchNeedle);
  };

  const pageTopHtml = renderPageTop({
    title: 'Infraestrutura & Obras',
    role: 'Construa portos, fortes, quartéis, ferrovias e fábricas em seus estados.',
    metaHtml: `${esc(player.name)} · Tesouro ${fmtMoney(player.treasury || 0)} · Fila ${allBuilds.length}`,
    info: {
      title: 'Regras de Construção',
      meta: `Era ${year}`,
      lines: [
        'Progresso diário::Obras avançam todos os dias de forma independente do recrutamento.',
        'Velocidade::Ferrovias locais aceleram todas as construções da província.',
        'Ocupação::Obras ficam pausadas caso a província seja ocupada por inimigos.',
        'Cancelamento::Cancelar uma obra estorna 80% do ouro investido.'
      ]
    }
  });

  const tabsHtml = renderSubTabs(
    'data-infra-sub',
    [
      { id: 'fila', label: `Fila (${allBuilds.length})` },
      { id: 'portos', label: `Portos${byKindCount.port > 0 ? ` (${byKindCount.port})` : ''}` },
      { id: 'fortes', label: `Fortes${byKindCount.fort > 0 ? ` (${byKindCount.fort})` : ''}` },
      { id: 'quarteis', label: `Quartéis${byKindCount.barracks > 0 ? ` (${byKindCount.barracks})` : ''}` },
      { id: 'unidades', label: 'Unidades' },
      { id: 'ferrovias', label: `Ferrovias${byKindCount.infra > 0 ? ` (${byKindCount.infra})` : ''}` },
      { id: 'fabricas', label: `Fábricas${byKindCount.factory > 0 ? ` (${byKindCount.factory})` : ''}` }
    ],
    sub,
    'Categorias de Infraestrutura'
  );

  if (sub === 'fila') {
    const pausedCount = allBuilds.filter((q) => q.paused).length;
    const soonest = allBuilds.filter((q) => !q.paused).sort((a, b) => (a.remainingDays || 0) - (b.remainingDays || 0))[0] || null;
    const summaryHtml = `
      <div class="infra-kpi-strip">
        <div class="prov-stat-cell">
          <span class="kpi-label">Obras ativas</span>
          <span class="prov-stat-val tabular">${allBuilds.length - pausedCount}</span>
          <span class="meta-line tabular">${pausedCount > 0 ? `${pausedCount} pausada(s)` : 'Todas em progresso'}</span>
        </div>
        <div class="prov-stat-cell">
          <span class="kpi-label">Próxima conclusão</span>
          <span class="prov-stat-val tabular">${soonest ? `${soonest.remainingDays} d` : '—'}</span>
          <span class="meta-line">${soonest ? esc(soonest.provName) : 'Sem obras na fila'}</span>
        </div>
      </div>
    `;
    const listHtml =
      allBuilds.length > 0
        ? `<div class="build-queue-list">${renderConstructionQueueCards(allBuilds, { showProvince: true, highlightId })}</div>`
        : `
        <div class="infra-cat-empty">
          <strong class="prov-notice-title">Nenhuma obra em andamento</strong>
          <span class="meta-line">Escolha uma categoria acima para expandir sua infraestrutura nacional.</span>
          <div class="action-row" style="margin-top:6px;">
            <button type="button" class="btn btn-sm btn-primary" data-infra-sub="quarteis">Quartéis</button>
            <button type="button" class="btn btn-sm" data-infra-sub="portos">Portos</button>
            <button type="button" class="btn btn-sm" data-infra-sub="fortes">Fortes</button>
            <button type="button" class="btn btn-sm" data-infra-sub="ferrovias">Ferrovias</button>
            <button type="button" class="btn btn-sm" data-infra-sub="fabricas">Fábricas</button>
          </div>
        </div>
      `;
    return `
      ${pageTopHtml}
      ${tabsHtml}
      ${renderCategorySection('Resumo da Fila', summaryHtml)}
      ${renderCategorySection(`Projetos em Execução (${allBuilds.length})`, listHtml, { sub: allBuilds.length ? 'Estorno de 80% ao cancelar' : '' })}
    `;
  }

  if (sub === 'unidades') {
    const unitCatalogHtml = ownedProvs.map((p) => {
      const available = UNIT_TYPES.filter((ut) => isUnitUnlocked(ut.id, year, isUnciv));
      const unitRows = available.map((ut) => {
        const spec = getUnitEraSpec(ut.id, year);
        const batch = getUnitBatchSize(ut.id);
        const reserve = getUnitReserveCostK(ut.id, batch);
        const upkeep = ut.domain === 'land' ? 1.45 : ut.domain === 'naval' ? (ut.id === 'battleship' ? 12 : ut.id === 'cruiser' ? 7 : 6) : 1.15;
        const blocked = ut.domain === 'naval' ? (p.portLevel || 0) < 1 : (p.barracksLevel || 0) < 1;
        return `<article class="infra-catalog-card unit-catalog-card"><div class="infra-card-visual"><span class="unit-svg-box" style="border-color:${UNIT_DOMAINS[ut.domain]?.color || '#94a3b8'};color:${UNIT_DOMAINS[ut.domain]?.color || '#94a3b8'}"><img class="unit-mini-img" src="${esc(getUnitSpriteAssetUrl(ut.id, year))}" alt="${esc(spec?.name || ut.name)}" loading="lazy" /></span><div class="list-main"><span class="list-title">${esc(spec?.name || ut.name)}</span><span class="list-sub">${esc(UNIT_DOMAINS[ut.domain]?.label || ut.domain)} · lote ${batch}k · reserva ${reserve.toFixed(1)}k</span><span class="meta-line">Recrutamento £${Math.round(ut.cost || 0)} · manutenção £${upkeep.toFixed(2)}/k/mês · ${blocked ? 'bloqueada por infraestrutura' : 'disponível nesta província'}</span></div></div><button type="button" class="btn btn-sm${blocked ? '' : ' btn-primary'}" data-action="open-recruit-here" data-prov="${p.idx}" ${blocked ? 'disabled' : ''}>${blocked ? 'Indisponível' : 'Abrir painel'}</button></article>`;
      }).join('');
      return renderCategorySection(`${esc(p.name)} · unidades`, `<div class="infra-catalog-grid">${unitRows}</div>`, { sub: `Quartel Nv. ${p.barracksLevel || 0} · Porto Nv. ${p.portLevel || 0}` });
    }).join('');
    return `${pageTopHtml}${tabsHtml}${renderCategorySection('Catálogo global de unidades', '<span class="meta-line">Selecione uma unidade e abra o painel de recrutamento já direcionado à província escolhida. Esta tela pertence a Infraestruturas e Obras; o painel da província permanece informativo.</span>')}${unitCatalogHtml}`;
  }

  const kindMap = {
    portos: 'port',
    fortes: 'fort',
    quarteis: 'barracks',
    ferrovias: 'infra',
    fabricas: 'factory'
  };
  const activeKind = kindMap[sub];
  const catQueue = allBuilds.filter((q) => q.kind === activeKind);
  const catQueueHtml =
    catQueue.length > 0
      ? renderCategorySection(
          `Em Obra (${catQueue.length})`,
          `<div class="build-queue-list">${renderConstructionQueueCards(catQueue, { showProvince: true, highlightId })}</div>`,
          { actionHtml: `<button type="button" class="btn btn-sm" data-infra-sub="fila">Ver fila (${allBuilds.length})</button>` }
        )
      : '';

  const searchBarHtml = `
    <input
      id="inp-infra-search"
      class="input-control infra-search-input"
      type="search"
      placeholder="Filtrar província por nome..."
      autocomplete="off"
      value="${esc(uiState.infraSearch || '')}"
    />
  `;

  if (sub === 'portos') {
    const maxPort = getMaxPortForYear(year, isUnciv);
    const coastalProvs = ownedProvs.filter((p) => isProvinceNavigableCoastal(p.idx));
    const withPortCount = coastalProvs.filter((p) => (p.portLevel || 0) >= 1).length;
    const rowsHtml = coastalProvs
      .map((p) => {
        const lvl = p.portLevel || 0;
        const job = findJob(p.idx, 'port');
        const cost = getPortBuildCost(lvl);
        const days = getBuildingDurationDays('port', lvl + 1, p.infraLevel || 2);
        const atMax = lvl >= maxPort;
        const hiddenAttr = filterBySearch(p) ? '' : ' hidden';
        const searchKey = `${p.name || ''} ${p.id || ''} ${p.isCapital ? 'capital' : ''}`.toLowerCase();
        return `
          <div class="list-item infra-prov-row infra-admin-card${job ? ' is-building' : ''}" data-infra-panel="port" data-prov="${p.idx}" role="button" tabindex="0" data-infra-search-key="${esc(searchKey)}"${hiddenAttr}>
            <div class="list-main infra-admin-main">
              ${renderInfrastructureVisual('port', p.name, `Porto e Estaleiro · Nv. ${lvl}/${maxPort}`)}
              <span class="list-title">${p.isCapital ? '★ ' : ''}${esc(p.name)} <span class="meta-line tabular">· Nv. ${lvl}/${maxPort}</span></span>
              <span class="list-sub tabular">${
                job
                  ? `Em obra → Nv. ${job.targetLevel} · ${job.paused ? 'Pausado' : `${job.remainingDays} d restantes`}`
                  : p.occupiedBy
                    ? 'Província ocupada (construção bloqueada)'
                    : `${lvl > 0 ? 'Estaleiro naval habilitado' : 'Sem porto — navios bloqueados'}${!atMax ? ` · ~${days} d` : ''}`
              }</span>
            </div>
            <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
              <button type="button" class="btn btn-sm" data-action="focus-prov" data-prov="${p.idx}">Mapa</button>
              ${
                job
                  ? `<span class="build-status-badge${job.paused ? ' is-paused' : ''}">${job.paused ? 'Pausado' : `Em obra · ${job.remainingDays}d`}</span>`
                  : `<button type="button" class="btn btn-sm${lvl === 0 ? ' btn-primary' : ''}" data-action="build-port" data-prov="${p.idx}" ${atMax || p.occupiedBy ? 'disabled' : ''}>${atMax ? 'Limite' : `${lvl === 0 ? 'Construir' : 'Ampliar'} (£${cost})`}</button>`
              }
            </div>
          </div>
        `;
      })
      .join('');
    return `
      ${pageTopHtml}
      ${tabsHtml}
      <div class="infra-kpi-strip">
        <div class="prov-stat-cell"><span class="kpi-label">Portos ativos</span><span class="prov-stat-val tabular">${withPortCount}/${coastalProvs.length}</span><span class="meta-line">Costeiras navegáveis</span></div>
        <div class="prov-stat-cell"><span class="kpi-label">Limite da era (${year})</span><span class="prov-stat-val tabular">Nv. ${maxPort}</span><span class="meta-line tabular">Em obra: ${byKindCount.port}</span></div>
      </div>
      ${catQueueHtml}
      ${renderCategorySection('Portos e Estaleiros Navais', `${searchBarHtml}<div class="list-stack" id="infra-prov-list">${rowsHtml || '<div class="infra-cat-empty"><span class="meta-line">Nenhuma província costeira navegável sob seu domínio no mapa atual.</span></div>'}</div>`, {
        info: {
          title: 'Portos e Estaleiros',
          lines: [
            'Requisito naval::Portos Nv. 1+ habilitam a construção e o embarque de navios.',
            'Níveis superiores::Aceleram o estaleiro e aumentam o limite pela era.'
          ]
        }
      })}
    `;
  }

  if (sub === 'fortes') {
    const maxFort = Math.min(MAX_FORT_LEVEL, getMaxFortLevelForYear(year));
    const totalLevels = ownedProvs.reduce((s, p) => s + (p.fortLevel || 0), 0);
    const rowsHtml = ownedProvs
      .map((p) => {
        const lvl = p.fortLevel || 0;
        const job = findJob(p.idx, 'fort');
        const cost = getFortBuildCost(lvl);
        const days = getBuildingDurationDays('fort', lvl + 1, p.infraLevel || 2);
        const atMax = lvl >= maxFort;
        const hiddenAttr = filterBySearch(p) ? '' : ' hidden';
        const searchKey = `${p.name || ''} ${p.id || ''} ${p.isCapital ? 'capital' : ''}`.toLowerCase();
        return `
          <div class="list-item infra-prov-row infra-admin-card${job ? ' is-building' : ''}" data-infra-panel="fort" data-prov="${p.idx}" role="button" tabindex="0" data-infra-search-key="${esc(searchKey)}"${hiddenAttr}>
            <div class="list-main">
              ${renderInfrastructureVisual('fort', p.name, `Forte e defesa territorial · Nv. ${lvl}/${maxFort}`)}
              <span class="list-title">${p.isCapital ? '★ ' : ''}${esc(p.name)} <span class="meta-line tabular">· Nv. ${lvl}/${maxFort} (+${lvl * 14}% def.)</span></span>
              <span class="list-sub tabular">${
                job
                  ? `Em obra → Nv. ${job.targetLevel} · ${job.paused ? 'Pausado' : `${job.remainingDays} d restantes`}`
                  : p.occupiedBy
                    ? 'Província ocupada (construção bloqueada)'
                    : `${lvl > 0 ? 'Fortificações ativas' : 'Sem fortificação'}${!atMax ? ` · ~${days} d` : ''}`
              }</span>
            </div>
            <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
              <button type="button" class="btn btn-sm" data-action="focus-prov" data-prov="${p.idx}">Mapa</button>
              ${
                job
                  ? `<span class="build-status-badge${job.paused ? ' is-paused' : ''}">${job.paused ? 'Pausado' : `Em obra · ${job.remainingDays}d`}</span>`
                  : `<button type="button" class="btn btn-sm${lvl === 0 ? ' btn-primary' : ''}" data-action="build-fort" data-prov="${p.idx}" ${atMax || p.occupiedBy ? 'disabled' : ''}>${atMax ? 'Limite' : `${lvl === 0 ? 'Construir' : 'Ampliar'} (£${cost})`}</button>`
              }
            </div>
          </div>
        `;
      })
      .join('');
    return `
      ${pageTopHtml}
      ${tabsHtml}
      <div class="infra-kpi-strip">
        <div class="prov-stat-cell"><span class="kpi-label">Níveis erguidos</span><span class="prov-stat-val tabular">${totalLevels}</span><span class="meta-line tabular">${ownedProvs.length} províncias</span></div>
        <div class="prov-stat-cell"><span class="kpi-label">Limite da era (${year})</span><span class="prov-stat-val tabular">Nv. ${maxFort}</span><span class="meta-line tabular">Em obra: ${byKindCount.fort}</span></div>
      </div>
      ${catQueueHtml}
      ${renderCategorySection('Fortes e Defesas Territoriais', `${searchBarHtml}<div class="list-stack" id="infra-prov-list">${rowsHtml}</div>`, {
        info: {
          title: 'Fortificações Territoriais',
          lines: [
            'Defesa tática::+14% de proteção defensiva por nível durante batalhas na província.',
            'Resistência a cerco::+65% de duração do cerco inimigo por nível.'
          ]
        }
      })}
    `;
  }

  if (sub === 'quarteis') {
    const maxBarracks = getMaxBarracksForYear(year, isUnciv);
    const withBarracks = ownedProvs.filter((p) => (p.barracksLevel || 0) >= 1).length;
    const rowsHtml = ownedProvs
      .map((p) => {
        const lvl = p.barracksLevel || 0;
        const job = findJob(p.idx, 'barracks');
        const cost = getBarracksBuildCost(lvl);
        const days = getBuildingDurationDays('barracks', lvl + 1, p.infraLevel || 2);
        const atMax = lvl >= maxBarracks;
        const hiddenAttr = filterBySearch(p) ? '' : ' hidden';
        const searchKey = `${p.name || ''} ${p.id || ''} ${p.isCapital ? 'capital' : ''}`.toLowerCase();
        return `
          <div class="list-item infra-prov-row infra-admin-card${job ? ' is-building' : ''}" data-infra-panel="barracks" data-prov="${p.idx}" role="button" tabindex="0" data-infra-search-key="${esc(searchKey)}"${hiddenAttr}>
            <div class="list-main infra-admin-main">
              ${renderInfrastructureVisual('barracks', p.name, `Quartel · Nv. ${lvl}/${maxBarracks}`)}
              <span class="list-title">${p.isCapital ? '★ ' : ''}${esc(p.name)} <span class="meta-line tabular">· Nv. ${lvl}/${maxBarracks}</span></span>
              <span class="list-sub tabular">${
                job
                  ? `Em obra → Nv. ${job.targetLevel} · ${job.paused ? 'Pausado' : `${job.remainingDays} d restantes`}`
                  : p.occupiedBy
                    ? 'Província ocupada (construção bloqueada)'
                    : `${lvl > 0 ? 'Recrutamento terrestre/aéreo habilitado' : 'Sem quartel — recrutamento bloqueado'}${!atMax ? ` · ~${days} d` : ''}`
              }</span>
            </div>
            <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
              <button type="button" class="btn btn-sm" data-action="focus-prov" data-prov="${p.idx}">Mapa</button>
              <button type="button" class="btn btn-sm btn-primary" data-infra-panel="barracks" data-prov="${p.idx}">Abrir quartel</button>
              ${
                job
                  ? `<span class="build-status-badge${job.paused ? ' is-paused' : ''}">${job.paused ? 'Pausado' : `Em obra · ${job.remainingDays}d`}</span>`
                  : `<button type="button" class="btn btn-sm${lvl === 0 ? ' btn-primary' : ''}" data-action="build-barracks" data-prov="${p.idx}" ${atMax || p.occupiedBy ? 'disabled' : ''}>${atMax ? 'Limite' : `${lvl === 0 ? 'Construir' : 'Ampliar'} (£${cost})`}</button>`
              }
            </div>
          </div>
        `;
      })
      .join('');
    return `
      ${pageTopHtml}
      ${tabsHtml}
      <div class="infra-kpi-strip">
        <div class="prov-stat-cell"><span class="kpi-label">Quartéis ativos</span><span class="prov-stat-val tabular">${withBarracks}/${ownedProvs.length}</span><span class="meta-line">Províncias no mapa</span></div>
        <div class="prov-stat-cell"><span class="kpi-label">Limite da era (${year})</span><span class="prov-stat-val tabular">Nv. ${maxBarracks}</span><span class="meta-line tabular">Em obra: ${byKindCount.barracks}</span></div>
      </div>
      ${catQueueHtml}
      ${renderCategorySection('Quartéis e Bases de Mobilização', `${searchBarHtml}<div class="list-stack" id="infra-prov-list">${rowsHtml}</div>`, {
        info: {
          title: 'Quartéis de Mobilização',
          lines: [
            'Requisito::Obrigatório (Nv. 1+) para recrutar unidades terrestres e aéreas.',
            'Treinamento::Cada nível adicional acelera o tempo de recrutamento local.'
          ]
        }
      })}
    `;
  }

  if (sub === 'ferrovias') {
    const maxInfra = getMaxInfraForYear(year, isUnciv);
    const avgInfra = ownedProvs.length
      ? (ownedProvs.reduce((s, p) => s + (p.infraLevel || 1), 0) / ownedProvs.length).toFixed(1)
      : '0.0';
    const rowsHtml = ownedProvs
      .map((p) => {
        const lvl = p.infraLevel || 1;
        const job = findJob(p.idx, 'infra');
        const cost = getInfraBuildCost(lvl);
        const days = getBuildingDurationDays('infra', lvl + 1, lvl);
        const atMax = lvl >= maxInfra;
        const hiddenAttr = filterBySearch(p) ? '' : ' hidden';
        const searchKey = `${p.name || ''} ${p.id || ''} ${p.isCapital ? 'capital' : ''}`.toLowerCase();
        return `
          <div class="list-item infra-prov-row infra-admin-card${job ? ' is-building' : ''}" data-infra-panel="infra" data-prov="${p.idx}" role="button" tabindex="0" data-infra-search-key="${esc(searchKey)}"${hiddenAttr}>
            <div class="list-main">
              ${renderInfrastructureVisual('infra', p.name, `Ferrovias e logística · Nv. ${lvl}/${maxInfra}`)}
              <span class="list-title">${p.isCapital ? '★ ' : ''}${esc(p.name)} <span class="meta-line tabular">· Nv. ${lvl}/${maxInfra}</span></span>
              <span class="list-sub tabular">${
                job
                  ? `Em obra → Nv. ${job.targetLevel} · ${job.paused ? 'Pausado' : `${job.remainingDays} d restantes`}`
                  : p.occupiedBy
                    ? 'Província ocupada (construção bloqueada)'
                    : `Acelera marcha, obras e escoamento local${!atMax ? ` · ~${days} d` : ''}`
              }</span>
            </div>
            <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
              <button type="button" class="btn btn-sm" data-action="focus-prov" data-prov="${p.idx}">Mapa</button>
              ${
                job
                  ? `<span class="build-status-badge${job.paused ? ' is-paused' : ''}">${job.paused ? 'Pausado' : `Em obra · ${job.remainingDays}d`}</span>`
                  : `<button type="button" class="btn btn-sm" data-action="upgrade-infra" data-prov="${p.idx}" ${atMax || p.occupiedBy ? 'disabled' : ''}>${atMax ? 'Limite' : `Melhorar (£${cost})`}</button>`
              }
            </div>
          </div>
        `;
      })
      .join('');
    return `
      ${pageTopHtml}
      ${tabsHtml}
      <div class="infra-kpi-strip">
        <div class="prov-stat-cell"><span class="kpi-label">Nível médio</span><span class="prov-stat-val tabular">${avgInfra}</span><span class="meta-line tabular">${ownedProvs.length} províncias</span></div>
        <div class="prov-stat-cell"><span class="kpi-label">Limite da era (${year})</span><span class="prov-stat-val tabular">Nv. ${maxInfra}/5</span><span class="meta-line tabular">Em obra: ${byKindCount.infra}</span></div>
      </div>
      ${catQueueHtml}
      ${renderCategorySection('Ferrovias e Logística', `${searchBarHtml}<div class="list-stack" id="infra-prov-list">${rowsHtml}</div>`, {
        sub: esc(getInfraEraLabel(year)),
        info: {
          title: 'Malha Ferroviária',
          meta: esc(getInfraEraLabel(year)),
          lines: [
            'Logística militar::Acelera a velocidade de marcha terrestre na província.',
            'Desenvolvimento::Reduz tempo de obras e habilita focos provinciais avançados.'
          ]
        }
      })}
    `;
  }

  // Fábricas
  const unlockedKinds = MANUFACTURED_RESOURCES.filter((m) => getMaxFactoryLevelForYear(m.id, year, isUnciv) > 0);
  const effectiveKind = factoryFilter !== 'all' && unlockedKinds.some((m) => m.id === factoryFilter)
    ? factoryFilter
    : unlockedKinds[0]?.id || 'textiles';
  const kindChipsHtml = unlockedKinds
    .map((m) => `
      <button type="button" class="subnav-btn${m.id === effectiveKind ? ' is-active' : ''}" data-infra-factory="${esc(m.id)}">
        ${esc(getFactoryEraName(m.id, year))}
      </button>
    `)
    .join('');
  const maxFac = Math.min(5, getMaxFactoryLevelForYear(effectiveKind, year, isUnciv));
  const totalFacLvl = ownedProvs.reduce((s, p) => s + (p.factories?.[effectiveKind] || 0), 0);
  const rowsHtml = ownedProvs
    .map((p) => {
      const lvl = p.factories?.[effectiveKind] || 0;
      const job = findJob(p.idx, 'factory', effectiveKind);
      const cost = getFactoryBuildCost(lvl, isUnciv);
      const days = getBuildingDurationDays('factory', lvl + 1, p.infraLevel || 2);
      const atMax = lvl >= maxFac;
      const provinceFactoryTotal = Object.values(p.factories || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
      const industrialPole = getIndustrialPoleInfo(state.provinces, p.idx);
      const factoryPoleAllowed = industrialPole?.role === 'pole';
      const provinceFactoryTotalAtCap = provinceFactoryTotal >= 5;
      const hiddenAttr = filterBySearch(p) ? '' : ' hidden';
      const searchKey = `${p.name || ''} ${p.id || ''} ${p.isCapital ? 'capital' : ''}`.toLowerCase();
      return `
        <div class="list-item infra-prov-row infra-admin-card${job ? ' is-building' : ''}" data-infra-panel="factory" data-prov="${p.idx}" data-factory-kind="${esc(effectiveKind)}" role="button" tabindex="0" data-infra-search-key="${esc(searchKey)}"${hiddenAttr}>
            <div class="list-main infra-admin-main">
              ${renderInfrastructureVisual('factory', p.name, `${getFactoryEraName(effectiveKind, year)} · Nv. ${lvl}/${maxFac}`)}
              <span class="list-title">${p.isCapital ? '★ ' : ''}${esc(p.name)} <span class="meta-line tabular">· Nv. ${lvl}/${maxFac}</span></span>
            <span class="list-sub tabular">${
              job
                ? `Em obra → Nv. ${job.targetLevel} · ${job.paused ? 'Pausado' : `${job.remainingDays} d restantes`}`
                : p.occupiedBy
                  ? 'Província ocupada (construção bloqueada)'
                  : `${esc(getFactoryEraName(effectiveKind, year))}${!atMax ? ` · ~${days} d` : ''}`
            }</span>
          </div>
          <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
            <button type="button" class="btn btn-sm" data-action="focus-prov" data-prov="${p.idx}">Mapa</button>
            <button type="button" class="btn btn-sm btn-primary" data-infra-panel="factory" data-prov="${p.idx}" data-factory-kind="${esc(effectiveKind)}">Abrir fábrica</button>
            ${
              job
                ? `<span class="build-status-badge${job.paused ? ' is-paused' : ''}">${job.paused ? 'Pausado' : `Em obra · ${job.remainingDays}d`}</span>`
                : `<button type="button" class="btn btn-sm" data-action="build-factory" data-prov="${p.idx}" data-kind="${esc(effectiveKind)}" ${atMax || provinceFactoryTotalAtCap || !factoryPoleAllowed || p.occupiedBy ? 'disabled' : ''}>${!factoryPoleAllowed ? 'Exige polo' : provinceFactoryTotalAtCap ? 'Limite total 5' : atMax ? 'Limite' : `Expandir (£${cost})`}</button>`
            }
          </div>
        </div>
      `;
    })
    .join('');

  return `
    ${pageTopHtml}
    ${tabsHtml}
    <div class="infra-filter-row" role="tablist" aria-label="Tipo de fábrica">${kindChipsHtml}</div>
    <div class="infra-kpi-strip">
      <div class="prov-stat-cell"><span class="kpi-label">${esc(getFactoryEraName(effectiveKind, year))}</span><span class="prov-stat-val tabular">${totalFacLvl} nível(is)</span><span class="meta-line tabular">${ownedProvs.length} províncias</span></div>
      <div class="prov-stat-cell"><span class="kpi-label">Limite da era (${year})</span><span class="prov-stat-val tabular">Nv. ${maxFac}</span><span class="meta-line tabular">Em obra: ${byKindCount.factory}</span></div>
    </div>
    ${catQueueHtml}
    ${renderCategorySection('Fábricas por Província', `${searchBarHtml}<div class="list-stack" id="infra-prov-list">${rowsHtml}</div>`, {
      info: {
        title: 'Complexos Industriais',
        meta: esc(getFactoryEraName(effectiveKind, year)),
        lines: [
          `Níveis no país::${totalFacLvl}`,
          `Teto da era (${year})::Nv. ${maxFac}`,
          'Insumos e mão de obra::Fábricas transformam matérias-primas em produtos finais e elevam o PIB.'
        ]
      }
    })}
  `;
}

export function computePowerRanking(state) {
  return computeGlobalRanking(state);
}

function renderTierBadge(tierId, fallbackLabel = '') {
  const tier = STATUS_TIERS[tierId] || STATUS_TIERS.independent;
  const cls =
    tierId === 'superpower'
      ? 'is-sp'
      : tierId === 'great_power'
        ? 'is-gp'
        : tierId === 'secondary_power'
          ? 'is-ps'
          : tierId === 'uncivilized'
            ? 'is-nc'
            : tierId === 'colony' || tierId === 'protectorate' || tierId === 'vassal'
              ? 'is-sub'
              : '';
  return `<span class="tier-badge ${cls}" title="${esc(fallbackLabel || tier.label)}">${esc(tier.short)}</span>`;
}

function formatActionCost(kind, fallback = '') {
  const def = DIPLO_ACTION_DEFS[kind];
  if (!def) return fallback;
  const parts = [];
  if (def.dpCost > 0) parts.push(`${def.dpCost} PD`);
  if (def.goldCost > 0) parts.push(`£${def.goldCost}`);
  if (def.durationDays > 0) parts.push(`${def.durationDays}d`);
  else parts.push('Imediato');
  if (def.infamy > 0) parts.push(`+${def.infamy} inf.`);
  else if (def.infamy < 0) parts.push(`${def.infamy} inf.`);
  return parts.join(' · ');
}

function summarizeRelation(rel, playerId) {
  if (!rel) return { label: 'Neutro (0)', tone: 'var(--text-secondary)', tags: [] };
  const tags = [];
  if (rel.war) {
    const sc = rel.a === playerId ? rel.warScore : -rel.warScore;
    tags.push(`Em Guerra (${sc > 0 ? '+' : ''}${Math.round(sc)}%)`);
  }
  if (rel.pact === 'alliance') tags.push('Aliança');
  else if (rel.pact === 'defensive') tags.push('Pacto Def.');
  else if (rel.pact === 'non_aggression') tags.push('Não Agressão');
  if (rel.trade) tags.push('Comércio');
  if (rel.militaryAccess) tags.push('Acesso Mil.');
  if (rel.researchPact) tags.push('Científico');
  if (rel.sphereOwnerId === playerId) tags.push('Sua Esfera');
  else if (rel.sphereOwnerId) tags.push('Em Esfera');
  if (rel.guaranteedBy === playerId) tags.push('Garantido');
  if (rel.embargo) tags.push('Embargo');
  if (rel.justifiedBy === playerId) tags.push('Casus Belli');

  const tone = rel.war
    ? 'var(--negative)'
    : rel.relation >= 75
      ? 'var(--positive)'
      : rel.relation <= -50
        ? 'var(--negative)'
        : 'var(--text-secondary)';
  return {
    label: `Rel ${rel.relation > 0 ? '+' : ''}${rel.relation}`,
    tone,
    tags
  };
}

export function renderDiplomacyTab(state, uiState) {
  const player = state.countries[state.playerCountryId];
  const filterCont = uiState.diploContinent || 'ALL';
  const filterStatus = uiState.diploStatus || 'ALL';
  const search = (uiState.diploSearch || '').trim().toLowerCase();
  const { ranked, rankById } = computePowerRanking(state);
  const playerRank = rankById[player.id] || { rank: '—', score: 0, tierId: 'independent', tierLabel: 'Independente', isGreatPower: false };
  const playerInfamyTier = getInfamyTier(player.infamy || 0);
  const playerDpGain = getDiploPointGainPerDay(player, playerRank);
  const diploVisionCtx = buildVisionContext(state, player.id);
  const playerSubs = getSubjectsOf(state, player.id);
  const playerOverlord = getOverlordOf(state, player.id);
  const pendingMissions = (state.pendingDiploActions || []).filter((m) => m.actorId === player.id);

  const matchesFilters = (c, rankInfo) => {
    if (filterCont !== 'ALL' && c.continentId !== filterCont) return false;
    if (search && !c.name.toLowerCase().includes(search) && !(c.baseName || '').toLowerCase().includes(search)) {
      return false;
    }
    if (filterStatus === 'SUPER') return rankInfo.isSuperpower;
    if (filterStatus === 'GP8') return rankInfo.isGreatPower;
    if (filterStatus === 'SECONDARY') return rankInfo.isSecondary;
    if (filterStatus === 'UNCIV') return c.civilized === false;
    if (filterStatus === 'SUBJECTS') return c.overlordId === player.id || Boolean(c.overlordId);
    if (c.id === player.id) return filterStatus === 'ALL';
    const rel = state.diplomacy[makePairKey(player.id, c.id)];
    if (filterStatus === 'WAR') return Boolean(rel?.war);
    if (filterStatus === 'ALLIES') return rel?.pact === 'alliance' || rel?.pact === 'defensive' || rel?.pact === 'non_aggression';
    if (filterStatus === 'TRADE') return Boolean(rel?.trade);
    if (filterStatus === 'SPHERE') return rel?.sphereOwnerId === player.id;
    if (filterStatus === 'EMBARGO') return Boolean(rel?.embargo);
    return true;
  };

  const renderCard = ({ country: c, score }, rankInfo) => {
    const isSelf = c.id === player.id;
    const rel = isSelf ? null : state.diplomacy[makePairKey(player.id, c.id)];
    const summary = isSelf ? null : summarizeRelation(rel, player.id);
    const gov = GOVERNMENTS[c.government];
    const badgeCls = rankInfo.isSuperpower ? 'rank-badge is-sp' : rankInfo.isGreatPower ? 'rank-badge is-gp' : 'rank-badge';
    const cardCls = rankInfo.isSuperpower ? 'diplo-country-card is-sp' : rankInfo.isGreatPower ? 'diplo-country-card is-gp' : 'diplo-country-card';
    const overlord = getOverlordOf(state, c.id);
    const subsCount = rankInfo.subjectsCount || 0;
    const infVal = Number(c.infamy || 0);
    const infTier = getInfamyTier(infVal);
    const subLineParts = [];
    if (overlord) subLineParts.push(`${SUBJECT_TYPES[c.subjectType]?.label || 'Subordinado'} de ${overlord.baseName || overlord.id}`);
    else if (subsCount > 0) subLineParts.push(`${subsCount} sub.`);
    if (c.civilized === false) subLineParts.push(`Ocid. ${Math.round(c.westernization || 0)}%`);
    if (infVal >= 15) subLineParts.push(`Inf. ${infVal.toFixed(1)}`);

    const statusText = isSelf
      ? `Seu País · ${rankInfo.tierLabel}`
      : [summary.label, ...summary.tags, ...subLineParts].join(' · ');

    return `
      <button
        class="${cardCls}"
        style="border-left-color:${esc(c.color)}"
        type="button"
        data-action="${isSelf ? 'open-self-gov' : 'open-country-diplo'}"
        data-country="${esc(c.id)}"
      >
        <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
          <span class="${badgeCls} tabular">#${rankInfo.rank}</span>
          <div class="list-main">
            <span class="list-title" style="display:flex;align-items:center;gap:6px;">
              <span class="country-flag country-flag--compact" aria-hidden="true">${getCountryFlag(c, state.year)}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(c.name)}</span>
              ${renderTierBadge(rankInfo.tierId, rankInfo.tierLabel)}
            </span>
            <span class="list-sub tabular">${esc(gov?.short || '')} · Pts ${score} · Prest ${c.prestige || 0} · Mil ${esc(getMaskedMilitaryIntel(state, player.id, c.id, diploVisionCtx).label)} · ${c.provinceCount} est.</span>
            <span class="meta-line tabular" style="color:${isSelf ? 'var(--accent)' : infVal >= 35 ? infTier.color : summary.tone};">
              ${esc(statusText)}
            </span>
            ${!isSelf && c.aiPriority ? `<span class="ai-priority-tag">IA: ${esc(c.aiPriority)}</span>` : ''}
          </div>
        </div>
        <span class="meta-line" style="font-size:16px;color:var(--accent);flex-shrink:0;">›</span>
      </button>
    `;
  };

  const focusedMission = pendingMissions.find((m) => m.id === uiState.missionFocusId) || null;
  const focusedTarget = focusedMission ? state.countries[focusedMission.targetId] : null;
  const focusedDef = focusedMission ? DIPLO_ACTION_DEFS[focusedMission.kind] : null;
  const focusedPct = focusedMission ? Math.max(0, Math.min(100, focusedMission.progress || 0)) : 0;
  const missionDetailHtml = focusedMission
    ? `<div class="mission-detail-panel">
        <div class="prov-row-between"><div><span class="eyebrow">MISSÃO SELECIONADA</span><h3 class="block-title" style="margin:3px 0 0;">${esc(focusedMission.label || focusedDef?.label || focusedMission.kind)}</h3></div><button type="button" class="btn btn-sm" data-action="clear-mission-focus">Fechar detalhe</button></div>
        <div class="mission-detail-grid">
          <div><span class="kpi-label">Alvo</span><strong>${esc(focusedTarget?.name || focusedTarget?.baseName || focusedMission.targetId)}</strong></div>
          <div><span class="kpi-label">Status</span><strong>${focusedMission.daysRemaining} dia(s) restante(s)</strong></div>
          <div><span class="kpi-label">Custo</span><strong>${focusedDef?.dpCost || 0} PD · £${focusedDef?.goldCost || 0}</strong></div>
          <div><span class="kpi-label">Duração</span><strong>${focusedMission.durationDays || '—'} dias</strong></div>
          <div><span class="kpi-label">Infâmia</span><strong>${focusedDef?.infamy || 0}</strong></div>
          <div><span class="kpi-label">Prestígio</span><strong>+${focusedDef?.prestige || 0}</strong></div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${focusedPct}%"></div></div><div class="meta-line tabular">Progresso: ${focusedPct}% · iniciado em ${focusedMission.startDay || '—'}/${focusedMission.startMonth || '—'}/${focusedMission.startYear || '—'}</div>
        <button type="button" class="btn btn-sm btn-danger" data-action="cancel-diplo-mission" data-mission="${esc(focusedMission.id)}">Cancelar missão</button>
      </div>`
    : '';

  const missionsHtml = pendingMissions.length
    ? `
      <div class="missions-box">
        ${missionDetailHtml}
        <div class="prov-row-between">
          <h3 class="block-title" style="margin:0;">Missões Diplomáticas em Andamento (${pendingMissions.length})</h3>
        </div>
        <div class="list-stack" style="gap:6px;">
          ${pendingMissions
            .map((m) => {
              const target = state.countries[m.targetId];
              const def = DIPLO_ACTION_DEFS[m.kind];
              const label = m.cbLabel ? `${def?.label || m.kind}: ${m.cbLabel}` : (def?.label || m.kind);
              const pct = Math.max(4, Math.min(100, m.progress || 0));
              return `
                <div class="mission-card" data-mission-card="${esc(m.id)}" role="button" tabindex="0">
                  <div class="prov-row-between" style="gap:8px;">
                    <div class="list-main">
                      <span class="list-title">${esc(label)} → ${esc(target?.baseName || m.targetId)}</span>
                      <span class="meta-line tabular">${m.daysRemaining} dia(s) restante(s) · ${pct}%</span>
                    </div>
                    <button type="button" class="btn btn-sm btn-danger" data-action="cancel-diplo-mission" data-mission="${esc(m.id)}">Cancelar</button>
                  </div>
                  <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `
    : '';

  const showTopSection = filterStatus === 'ALL' || filterStatus === 'SUPER' || filterStatus === 'GP8';
  const topEntries = showTopSection
    ? ranked.filter((e) => rankById[e.country.id].isGreatPower && matchesFilters(e.country, rankById[e.country.id]))
    : [];
  const otherEntries = ranked.filter((e) => {
    const ri = rankById[e.country.id];
    if (showTopSection && ri.isGreatPower) return false;
    return matchesFilters(e.country, ri);
  });

  const topHtml = topEntries.map((e) => renderCard(e, rankById[e.country.id])).join('');
  const othersHtml = otherEntries.map((e) => renderCard(e, rankById[e.country.id])).join('');

  const pbd = playerRank.breakdown || {};
  const diploSummaryHtml = `
    <div class="diplo-summary-strip">
      <button type="button" class="diplo-sum-cell is-interactive" ${infoAttrs(
        `Posição Mundial #${playerRank.rank}`,
        [
          `Categoria::${playerRank.tierLabel}`,
          `Pontuação Total::${playerRank.score} pts`,
          `Prestígio::+${pbd.prestige || 0}`,
          `Indústria::+${pbd.industry || 0}`,
          `Militar::+${pbd.military || 0}`,
          `PIB::+${pbd.economy || 0}`,
          `Império::+${pbd.empire || 0}`,
          (pbd.infamyPenalty || 0) > 0 ? `- Penalidade de Infâmia::-${pbd.infamyPenalty}` : ''
        ]
      )}>
        <span class="kpi-label">Posição</span>
        <span class="diplo-sum-val tabular">#${playerRank.rank} ${renderTierBadge(playerRank.tierId, playerRank.tierLabel)}</span>
      </button>
      <button type="button" class="diplo-sum-cell is-interactive" ${infoAttrs(
        'Pontos Diplomáticos (PD)',
        [
          `Reserva atual::${Math.floor(player.diploPoints || 0)} / ${player.diploPointsCap || 100} PD`,
          `Ganho diário::+${playerDpGain} PD/dia`,
          'Necessário para enviar missões, assinar pactos, fabricar Casus Belli e declarar guerras.'
        ]
      )}>
        <span class="kpi-label">Pontos Diplo.</span>
        <span class="diplo-sum-val tabular">${Math.floor(player.diploPoints || 0)}<span class="meta-line">/${player.diploPointsCap || 100} (+${playerDpGain}/d)</span></span>
      </button>
      <button type="button" class="diplo-sum-cell is-interactive" ${infoAttrs(
        'Prestígio Internacional',
        [
          `Prestígio atual::${player.prestige || 0}`,
          `Posição no ranking::#${playerRank.rank}`,
          'Eleva sua prioridade de compra no mercado global e reforça o respeito diplomático.'
        ]
      )}>
        <span class="kpi-label">Prestígio</span>
        <span class="diplo-sum-val tabular">${player.prestige || 0}</span>
      </button>
      <button type="button" class="diplo-sum-cell is-interactive" ${infoAttrs(
        'Infâmia Internacional',
        [
          `Infâmia atual::${Number(player.infamy || 0).toFixed(1)} (${playerInfamyTier.label})`,
          '0–14.9::Respeitado',
          '15–24.9::Suspeito',
          '25–34.9::Agressor (ágio comercial)',
          '35+::! Pária (guerras de contenção)'
        ]
      )}>
        <span class="kpi-label">Infâmia</span>
        <span class="diplo-sum-val tabular" style="color:${playerInfamyTier.color};">${Number(player.infamy || 0).toFixed(1)} <span class="meta-line">${esc(playerInfamyTier.label)}</span></span>
      </button>
    </div>
  `;

  const diploFiltersHtml = `
    <div class="diplo-filters">
      <input id="inp-diplo-search" class="input-control" type="search" placeholder="Buscar país..." value="${esc(uiState.diploSearch || '')}" aria-label="Buscar país" />
      <select id="sel-diplo-cont" class="select-control" aria-label="Filtrar por continente">
        <option value="ALL" ${filterCont === 'ALL' ? 'selected' : ''}>Todos Continentes</option>
        <option value="SA" ${filterCont === 'SA' ? 'selected' : ''}>América do Sul</option>
        <option value="NA" ${filterCont === 'NA' ? 'selected' : ''}>América do Norte</option>
        <option value="EU" ${filterCont === 'EU' ? 'selected' : ''}>Europa</option>
        <option value="AF" ${filterCont === 'AF' ? 'selected' : ''}>África</option>
        <option value="AS" ${filterCont === 'AS' ? 'selected' : ''}>Ásia</option>
        <option value="OC" ${filterCont === 'OC' ? 'selected' : ''}>Oceania</option>
      </select>
      <select id="sel-diplo-status" class="select-control" aria-label="Filtrar por status ou ranking">
        <option value="ALL" ${filterStatus === 'ALL' ? 'selected' : ''}>Todos Status</option>
        <option value="SUPER" ${filterStatus === 'SUPER' ? 'selected' : ''}>Superpotências (SP)</option>
        <option value="GP8" ${filterStatus === 'GP8' ? 'selected' : ''}>Grandes Potências (Top 8)</option>
        <option value="SECONDARY" ${filterStatus === 'SECONDARY' ? 'selected' : ''}>Potências Secundárias (PS)</option>
        <option value="UNCIV" ${filterStatus === 'UNCIV' ? 'selected' : ''}>Não Civilizadas (NC)</option>
        <option value="SUBJECTS" ${filterStatus === 'SUBJECTS' ? 'selected' : ''}>Colônias, Protetorados e Vassalos</option>
        <option value="WAR" ${filterStatus === 'WAR' ? 'selected' : ''}>Em Guerra</option>
        <option value="ALLIES" ${filterStatus === 'ALLIES' ? 'selected' : ''}>Aliados e Pactos</option>
        <option value="TRADE" ${filterStatus === 'TRADE' ? 'selected' : ''}>Acordo Comercial</option>
        <option value="SPHERE" ${filterStatus === 'SPHERE' ? 'selected' : ''}>Minha Esfera</option>
        <option value="EMBARGO" ${filterStatus === 'EMBARGO' ? 'selected' : ''}>Embargados</option>
      </select>
    </div>
  `;

  return `
    ${renderPageTop({
      title: 'Diplomacia Mundial',
      role: 'Relações bilaterais, tratados, alianças, esfera de influência e ações externas.',
      metaHtml: `${esc(player.name)} · #${playerRank.rank} (${esc(playerRank.tierLabel)}) · ${ranked.length} nações`,
      info: {
        title: 'Ordem Diplomática Mundial',
        lines: [
          `Seu ranking::#${playerRank.rank} (${playerRank.score} pts)`,
          `Subordinados::${playerSubs.length}`,
          `Missões em andamento::${pendingMissions.length}`,
          'Toque em qualquer indicador de posição/PD/infâmia acima para ver o detalhamento.'
        ]
      }
    })}

    ${diploSummaryHtml}

    ${
      playerOverlord
        ? `<div class="prov-notice-bar"><span class="prov-notice-title">Subordinado: ${esc(SUBJECT_TYPES[player.subjectType]?.label || 'Vassalo')} de ${esc(playerOverlord.name)}</span><span class="meta-line">Paga tributos diários de ouro e matérias-primas ao suserano.</span></div>`
        : playerSubs.length > 0
          ? `<div class="meta-line">Império com <strong>${playerSubs.length} subordinado(s)</strong>: ${playerSubs.map((s) => `${esc(s.baseName || s.id)} (${SUBJECT_TYPES[s.subjectType]?.short || 'SUB'})`).join(', ')}</div>`
          : ''
    }

    ${missionsHtml}

    ${renderCategorySection('Filtros e Busca', diploFiltersHtml)}

    ${
      topEntries.length > 0
        ? renderCategorySection(`Superpotências e Grandes Potências (${topEntries.length})`, `<div class="gp-grid">${topHtml}</div>`)
        : ''
    }

    ${
      filterStatus !== 'GP8' && filterStatus !== 'SUPER'
        ? renderCategorySection(
            `Demais Nações (${otherEntries.length})`,
            `<div class="list-stack" style="gap:8px;">${othersHtml || '<p class="meta-line">Nenhuma nação encontrada para estes filtros.</p>'}</div>`
          )
        : ''
    }
  `;
}

export function renderCountryDiplomacyTab(state, uiState) {
  const player = state.countries[state.playerCountryId];
  const target = state.countries[uiState.diploFocusCountryId];
  if (!target || target.id === player.id) {
    return `<p class="meta-line">Selecione um país na lista de Diplomacia para abrir seu painel.</p>`;
  }

  const { rankById } = computePowerRanking(state);
  const rankInfo = rankById[target.id] || { rank: '—', score: 0, isGreatPower: false };
  const playerRank = rankById[player.id] || { rank: '—', score: 0, isGreatPower: false };
  const gov = GOVERNMENTS[target.government] || GOVERNMENTS.presidential_republic;
  const ideo = IDEOLOGIES.find((i) => i.id === target.ideology);
  const cont = CONTINENT_MAP[target.continentId];
  const rel = state.diplomacy[makePairKey(player.id, target.id)] || {
    a: player.id < target.id ? player.id : target.id,
    b: player.id < target.id ? target.id : player.id,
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
    justifiedBy: null
  };

  const relPct = Math.round(((rel.relation + 200) / 400) * 100);
  const relColor = rel.relation >= 45 ? 'var(--positive)' : rel.relation <= -40 ? 'var(--negative)' : 'var(--warning)';
  const attitude =
    rel.war
      ? 'Em Guerra'
      : rel.relation >= 120
        ? 'Fraterno'
        : rel.relation >= 60
          ? 'Amigável'
          : rel.relation >= 15
            ? 'Cordial'
            : rel.relation >= -35
              ? 'Neutro'
              : rel.relation >= -100
                ? 'Tenso'
                : 'Hostil';

  const playerWarScore = rel.a === player.id ? rel.warScore || 0 : -(rel.warScore || 0);
  const canSphere = playerRank.isGreatPower || playerRank.score > rankInfo.score;
  const targetOverlord = getOverlordOf(state, target.id);
  const targetSubs = getSubjectsOf(state, target.id);
  const isTargetMySubject = target.overlordId === player.id;
  const isTargetMyOverlord = player.overlordId === target.id;
  const targetInfamy = Number(target.infamy || 0);
  const targetInfTier = getInfamyTier(targetInfamy);
  const playerDp = Math.floor(player.diploPoints || 0);
  const bd = rankInfo.breakdown || {};
  const cbCatalog = getEraCasusBelliCatalog(state.year || 1900);
  const targetIsUncivOrWeaker = target.civilized === false || (target.militaryPower || 0) < (player.militaryPower || 1) * 0.72;
  const targetIsPariah = targetInfamy >= 35;
  const warReadiness = evaluateWarReadiness(state, player.id);
  const cdVisionCtx = buildVisionContext(state, player.id);
  const targetMilIntel = getMaskedMilitaryIntel(state, player.id, target.id, cdVisionCtx);
  const hasIntelOnTarget = hasFullCountryIntel(state, player.id, target.id);

  const tags = [];
  if (hasIntelOnTarget) tags.push(`<span class="treaty-tag is-pos">Visão Compartilhada</span>`);
  else tags.push(`<span class="treaty-tag">Inteligência Oculta</span>`);
  if (rel.war) tags.push(`<span class="treaty-tag is-neg">EM GUERRA (Placar: ${playerWarScore > 0 ? '+' : ''}${playerWarScore.toFixed(0)}%)</span>`);
  if (isTargetMySubject) tags.push(`<span class="treaty-tag is-accent">Seu ${esc(SUBJECT_TYPES[target.subjectType]?.label || 'Subordinado')}</span>`);
  else if (isTargetMyOverlord) tags.push(`<span class="treaty-tag is-neg">Seu Suserano</span>`);
  else if (targetOverlord) tags.push(`<span class="treaty-tag">${esc(SUBJECT_TYPES[target.subjectType]?.label || 'Subordinado')} de ${esc(targetOverlord.baseName || targetOverlord.id)}</span>`);
  if (target.civilized === false) tags.push(`<span class="treaty-tag">Não Civilizada (${Math.round(target.westernization || 0)}%)</span>`);
  if (targetInfamy >= 15) tags.push(`<span class="treaty-tag is-neg">Infâmia ${targetInfamy.toFixed(1)} · ${esc(targetInfTier.label)}</span>`);
  if (rel.pact === 'alliance') tags.push(`<span class="treaty-tag is-pos">Aliança Militar</span>`);
  else if (rel.pact === 'defensive') tags.push(`<span class="treaty-tag is-pos">Pacto Defensivo</span>`);
  else if (rel.pact === 'non_aggression') tags.push(`<span class="treaty-tag is-accent">Não Agressão</span>`);
  if (rel.trade) tags.push(`<span class="treaty-tag is-pos">Acordo Comercial</span>`);
  if (rel.militaryAccess) tags.push(`<span class="treaty-tag is-pos">Acesso Militar</span>`);
  if (rel.researchPact) tags.push(`<span class="treaty-tag is-pos">Cooperação Científica</span>`);
  if (rel.guaranteedBy === player.id) tags.push(`<span class="treaty-tag is-accent">Independência Garantida</span>`);
  if (rel.sphereOwnerId === player.id) tags.push(`<span class="treaty-tag is-accent">Na Sua Esfera</span>`);
  else if (rel.sphereOwnerId) tags.push(`<span class="treaty-tag">Esfera de ${esc(state.countries[rel.sphereOwnerId]?.baseName || rel.sphereOwnerId)}</span>`);
  if (rel.embargo) tags.push(`<span class="treaty-tag is-neg">Embargo Econômico</span>`);
  if (rel.justifiedBy === player.id) tags.push(`<span class="treaty-tag is-neg">CB: ${esc(rel.cbLabel || 'Casus Belli')}</span>`);

  const targetActiveMissions = (state.pendingDiploActions || []).filter(
    (m) => m.actorId === player.id && m.targetId === target.id
  );

  return `
    ${renderPageTop({
      title: target.name,
      role: `${rankInfo.tierLabel} · ${gov.name} · ${cont?.name || target.continentId}`,
      metaHtml: `#${rankInfo.rank} Global · ${target.provinceCount} estados · ${attitude}`,
      info: {
        title: `Inteligência: ${target.name}`,
        meta: `${rankInfo.tierLabel} · ${hasIntelOnTarget ? 'Visão Compartilhada' : 'Inteligência Oculta'}`,
        lines: [
          `Regime & Ideologia::${gov.name}${ideo?.name ? ` · ${ideo.name}` : ''}`,
          `Poder Militar::${targetMilIntel.label}`,
          `Pontuação::${rankInfo.score} pts (Prest. +${bd.prestige || 0} · Ind. +${bd.industry || 0} · Mil. +${bd.military || 0})`,
          `Infâmia::${targetInfamy.toFixed(1)} (${targetInfTier.label})`,
          target.aiPriority ? `Prioridade da IA::${target.aiPriority}` : ''
        ]
      }
    })}

    <div class="diplo-hero" style="border-left:5px solid ${esc(target.color)};">
      <div class="diplo-hero-top">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <span class="diplo-swatch-lg" style="background:${esc(target.color)};"></span>
          <div class="list-main">
            <span class="list-title" style="font-size:15px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span>Relação: ${esc(attitude)}</span>
              ${renderTierBadge(rankInfo.tierId, rankInfo.tierLabel)}
            </span>
            <span class="list-sub tabular">Seus PD: ${playerDp} · Relação ${rel.relation > 0 ? '+' : ''}${rel.relation}/200</span>
            ${target.aiPriority ? `<span class="ai-priority-tag">IA: ${esc(target.aiPriority)}</span>` : ''}
          </div>
        </div>
        <span class="${rankInfo.isSuperpower ? 'rank-badge is-sp' : rankInfo.isGreatPower ? 'rank-badge is-gp' : 'rank-badge'} tabular">
          #${rankInfo.rank}
        </span>
      </div>

      <div class="relation-track">
        <div class="relation-fill" style="width:${relPct}%;background:${relColor};"></div>
      </div>

      <div class="treaty-row">
        ${tags.length ? tags.join('') : '<span class="treaty-tag">Sem tratados ativos</span>'}
      </div>

      <div class="action-row">
        <button class="btn btn-sm" data-action="focus-country" data-country="${esc(target.id)}">Localizar no Mapa</button>
        <button class="btn btn-sm" data-action="open-country-report" data-country="${esc(target.id)}">Relatório Individual</button>
        <button class="btn btn-sm" data-action="switch-country" data-country="${esc(target.id)}">Assumir País</button>
      </div>
    </div>

    ${
      targetActiveMissions.length
        ? `<div class="missions-box">${targetActiveMissions
            .map((m) => {
              const def = DIPLO_ACTION_DEFS[m.kind];
              const pct = Math.max(4, Math.min(100, m.progress || 0));
              return `
                <div class="mission-card">
                  <div class="prov-row-between">
                    <span class="list-title">${esc(m.cbLabel || def?.label || m.kind)} · ${m.daysRemaining}d restante(s)</span>
                    <button type="button" class="btn btn-sm btn-danger" data-action="cancel-diplo-mission" data-mission="${esc(m.id)}">Cancelar</button>
                  </div>
                  <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
                </div>
              `;
            })
            .join('')}</div>`
        : ''
    }

    <div class="kpi-grid">
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Força Militar e Território',
        [
          `Poder Militar::${targetMilIntel.label}`,
          `Estados controlados::${target.provinceCount}`,
          hasIntelOnTarget ? '+ Visão estratégica compartilhada ativa.' : 'Inteligência aproximada (estabeleça aliança para visão exata).'
        ]
      )}>
        <span class="kpi-label">Militar · Estados</span>
        <span class="kpi-val tabular">${esc(targetMilIntel.label)} · ${target.provinceCount} est.</span>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Indústria e Prestígio',
        [
          `Pontuação Industrial::${target.industrialScore}`,
          `Prestígio::${target.prestige || 0}`
        ]
      )}>
        <span class="kpi-label">Indústria · Prestígio</span>
        <span class="kpi-val tabular">${target.industrialScore} · ${target.prestige || 0}</span>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Infâmia e Civilização',
        [
          `Infâmia::${targetInfamy.toFixed(1)} (${targetInfTier.label})`,
          `Status::${target.civilized === false ? `Não Civilizada (${Math.round(target.westernization || 0)}%)` : 'Civilizada'}`
        ]
      )}>
        <span class="kpi-label">Infâmia · Civilização</span>
        <span class="kpi-val tabular" style="color:${targetInfTier.color};">${targetInfamy.toFixed(1)} · ${target.civilized === false ? `${Math.round(target.westernization || 0)}%` : 'Civil.'}</span>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        `Composição da Pontuação (#${rankInfo.rank})`,
        [
          `Total::${rankInfo.score} pts`,
          `Prestígio::+${bd.prestige || 0}`,
          `Indústria::+${bd.industry || 0}`,
          `Militar::+${bd.military || 0}`,
          `PIB::+${bd.economy || 0}`,
          `Império::+${bd.empire || 0}`,
          (bd.infamyPenalty || 0) > 0 ? `- Infâmia::-${bd.infamyPenalty}` : '',
          `Subordinados::${targetSubs.length}`
        ]
      )}>
        <span class="kpi-label">Pontuação · Subord.</span>
        <span class="kpi-val tabular">${rankInfo.score} · ${targetSubs.length} sub.</span>
      </button>
    </div>

    ${(() => {
      const hasCB = rel.justifiedBy === player.id;
      const activeTreaties =
        (rel.trade ? 1 : 0) +
        (rel.pact && rel.pact !== 'none' ? 1 : 0) +
        (rel.militaryAccess ? 1 : 0) +
        (rel.researchPact ? 1 : 0);
      const activeOutros = (rel.guaranteedBy === player.id ? 1 : 0) + (rel.sphereOwnerId === player.id ? 1 : 0) + (isTargetMySubject ? 1 : 0);
      const tId = esc(target.id);
      const reqSub = (needed, current, extra = '') => {
        const ok = current >= needed;
        const prefix = extra ? `${extra} · ` : '';
        return ok
          ? `${prefix}Rel. ≥ ${needed > 0 ? '+' : ''}${needed}`
          : `${prefix}Exige rel. ≥ ${needed > 0 ? '+' : ''}${needed} (atual ${current > 0 ? '+' : ''}${current})`;
      };

      const iconSvg = (paths) =>
        `<svg class="diplo-cat-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

      const cbButtonsHtml = cbCatalog
        .map((cb) => {
          const disabled =
            hasCB ||
            (cb.requiresPariah && !targetIsPariah) ||
            (cb.requiresUncivOrWeaker && !targetIsUncivOrWeaker);
          const whyDisabled = cb.requiresPariah && !targetIsPariah
            ? 'Exige alvo Pária (Infâmia ≥ 35)'
            : cb.requiresUncivOrWeaker && !targetIsUncivOrWeaker
              ? 'Exige alvo Não Civilizado ou mais fraco'
              : cb.desc;
          return `
            <button type="button" class="btn diplo-action-btn is-wide" data-action="diplo" data-kind="justify_war" data-cb="${esc(cb.id)}" data-country="${tId}" ${disabled ? 'disabled' : ''}>
              <span>CB: ${esc(cb.label)}</span>
              <span class="diplo-action-sub">${cb.dpCost} PD · £250 · ${cb.days}d · +${cb.infamy} inf. · ${esc(whyDisabled)}</span>
            </button>
          `;
        })
        .join('');

      const categories = [
        {
          id: 'aproximar',
          label: 'Aproximar',
          title: 'Aproximar Relações',
          desc: 'Missões diplomáticas consomem Pontos Diplomáticos (PD) e levam dias para concluir.',
          tone: 'is-pos',
          badge: '',
          icon: iconSvg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>'),
          body: `
            <div class="diplo-actions-grid">
              <button type="button" class="btn diplo-action-btn" data-action="diplo" data-kind="improve" data-country="${tId}">
                <span>Melhorar Relações</span>
                <span class="diplo-action-sub">${formatActionCost('improve')} · +30 rel. · +1 prest.</span>
              </button>
              <button type="button" class="btn diplo-action-btn" data-action="diplo" data-kind="send_gift" data-country="${tId}">
                <span>Missão de Prestígio</span>
                <span class="diplo-action-sub">${formatActionCost('send_gift')} · +55 rel. · +3 prest.</span>
              </button>
              <button type="button" class="btn diplo-action-btn is-wide" data-action="diplo" data-kind="subsidy" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                <span>Subsidiar Economia</span>
                <span class="diplo-action-sub">${rel.war ? 'Indisponível em guerra' : `${formatActionCost('subsidy')} · +35 rel. · +2 prest.`}</span>
              </button>
            </div>
          `
        },
        {
          id: 'afastar',
          label: 'Afastar',
          title: 'Afastar e Isolar',
          desc: 'Esfrie relações, suspenda acordos bilaterais ou enfraqueça o prestígio rival.',
          tone: 'is-warn',
          badge: rel.embargo ? 'Emb.' : '',
          icon: iconSvg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 11h-6"/>'),
          body: `
            <div class="diplo-actions-grid">
              <button type="button" class="btn diplo-action-btn" data-action="diplo" data-kind="insult" data-country="${tId}">
                <span>Insulto Diplomático</span>
                <span class="diplo-action-sub">${formatActionCost('insult')} · -45 rel.</span>
              </button>
              <button type="button" class="btn diplo-action-btn" data-action="diplo" data-kind="recall_ambassador" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                <span>Chamar Embaixador</span>
                <span class="diplo-action-sub">${rel.war ? 'Embaixadas fechadas' : `${formatActionCost('recall_ambassador')} · -25 rel.`}</span>
              </button>
              <button type="button" class="btn diplo-action-btn btn-danger" data-action="diplo" data-kind="denounce" data-country="${tId}">
                <span>Denunciar Nação</span>
                <span class="diplo-action-sub">${formatActionCost('denounce')} · -60 rel. · -4 prest. lá</span>
              </button>
              <button type="button" class="btn diplo-action-btn ${rel.embargo ? 'btn-danger' : ''}" data-action="diplo" data-kind="embargo" data-country="${tId}">
                <span>${rel.embargo ? 'Suspender Embargo' : 'Embargo Econômico'}</span>
                <span class="diplo-action-sub">${rel.embargo ? 'Ativo · Reabre comércio' : `${formatActionCost('embargo')} · Corta trocas`}</span>
              </button>
            </div>
          `
        },
        {
          id: 'tratados',
          label: 'Tratados',
          title: 'Tratados e Alianças',
          desc: 'Ratificação leva dias diplomáticos e consome PD conforme a importância do tratado.',
          tone: 'is-accent',
          badge: activeTreaties > 0 ? String(activeTreaties) : '',
          icon: iconSvg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>'),
          body: `
            <div class="diplo-actions-grid">
              <button type="button" class="btn diplo-action-btn ${rel.trade ? 'btn-positive' : ''}" data-action="diplo" data-kind="trade" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                <span>${rel.trade ? 'Encerrar Comércio' : 'Acordo Comercial'}</span>
                <span class="diplo-action-sub">${rel.trade ? 'Ativo · +4% acesso' : formatActionCost('trade')}</span>
              </button>
              <button type="button" class="btn diplo-action-btn ${rel.pact === 'non_aggression' ? 'btn-positive' : ''}" data-action="diplo" data-kind="non_aggression" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                <span>${rel.pact === 'non_aggression' ? 'Romper Não Agressão' : 'Pacto Não Agressão'}</span>
                <span class="diplo-action-sub">${rel.pact === 'non_aggression' ? 'Ativo no momento' : reqSub(15, rel.relation, formatActionCost('non_aggression'))}</span>
              </button>
              <button type="button" class="btn diplo-action-btn ${rel.pact === 'defensive' ? 'btn-positive' : ''}" data-action="diplo" data-kind="defensive" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                <span>${rel.pact === 'defensive' ? 'Romper Pacto Def.' : 'Pacto Defensivo'}</span>
                <span class="diplo-action-sub">${rel.pact === 'defensive' ? 'Ativo · Trânsito mil.' : reqSub(45, rel.relation, formatActionCost('defensive'))}</span>
              </button>
              <button type="button" class="btn diplo-action-btn ${rel.pact === 'alliance' ? 'btn-positive' : ''}" data-action="diplo" data-kind="alliance" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                <span>${rel.pact === 'alliance' ? 'Romper Aliança' : 'Aliança Militar'}</span>
                <span class="diplo-action-sub">${rel.pact === 'alliance' ? 'Ativa · Defesa mútua' : reqSub(75, rel.relation, formatActionCost('alliance'))}</span>
              </button>
              <button type="button" class="btn diplo-action-btn ${rel.militaryAccess ? 'btn-positive' : ''}" data-action="diplo" data-kind="military_access" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                <span>${rel.militaryAccess ? 'Revogar Acesso Mil.' : 'Acesso Militar'}</span>
                <span class="diplo-action-sub">${rel.militaryAccess ? 'Ativo · Passagem livre' : reqSub(30, rel.relation, formatActionCost('military_access'))}</span>
              </button>
              <button type="button" class="btn diplo-action-btn ${rel.researchPact ? 'btn-positive' : ''}" data-action="diplo" data-kind="research_pact" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                <span>${rel.researchPact ? 'Fim Coop. Científica' : 'Cooperação Científica'}</span>
                <span class="diplo-action-sub">${rel.researchPact ? 'Ativa · +Alfabet.' : reqSub(50, rel.relation, formatActionCost('research_pact'))}</span>
              </button>
            </div>
          `
        },
        {
          id: 'guerra',
          label: 'Guerra',
          title: `Guerra (${state.year}) e Tratados de Paz`,
          desc: rel.war
            ? 'Negocie paz, reparações, anexação, subjugação vassala ou libertação de subordinados.'
            : 'Escolha um Casus Belli coerente com a época para reduzir infâmia e desgaste interno.',
          tone: 'is-neg',
          badge: rel.war ? 'Ativa' : hasCB ? 'CB' : '',
          icon: iconSvg('<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="M5 14l4 4"/><path d="M7 17l-3 3"/>'),
          body: !rel.war
            ? `
              <div class="war-readiness-box is-${esc(warReadiness.tier)}">
                <div class="prov-row-between">
                  <strong>Prontidão de Guerra: ${esc(warReadiness.label)}</strong>
                  <span class="tabular"><strong>${warReadiness.score}/100</strong></span>
                </div>
                <div class="pop-stratum-bar">
                  <div class="pop-stratum-fill" style="width:${Math.max(4, Math.min(100, warReadiness.score))}%;background:${warReadiness.tier === 'ready' ? 'var(--positive)' : warReadiness.tier === 'caution' ? 'var(--warning)' : 'var(--negative)'};"></div>
                </div>
                ${
                  warReadiness.blockers?.length
                    ? `<div class="meta-line">Pendências: ${warReadiness.blockers.map((b) => esc(b)).join(' · ')}</div>`
                    : `<div class="meta-line">Sua economia, tesouro e forças armadas estão prontos para campanha.</div>`
                }
                ${
                  !warReadiness.ready
                    ? `<div class="meta-line" style="color:var(--negative);">Atacar despreparado aplica: -${warReadiness.moralePenalty} moral, +${warReadiness.militancyShock.toFixed(1)} militância e +${warReadiness.infamyPenalty} infâmia.</div>`
                    : ''
                }
              </div>
              <div class="diplo-war-note ${hasCB ? 'is-ready' : ''}">
                ${
                  hasCB
                    ? `Casus Belli ativo (${esc(rel.cbLabel || 'Reivindicação')}): pronto para declarar guerra.`
                    : 'Sem Casus Belli: guerrear sem justificativa gera +12 de Infâmia e militância interna.'
                }
              </div>
              <div class="diplo-actions-grid">
                ${cbButtonsHtml}
                ${
                  hasCB
                    ? `
                  <button type="button" class="btn diplo-action-btn is-wide" data-action="diplo" data-kind="revoke_claim" data-country="${tId}">
                    <span>Retirar Reivindicação</span>
                    <span class="diplo-action-sub">${formatActionCost('revoke_claim')} · +15 rel.</span>
                  </button>
                `
                    : ''
                }
                <button type="button" class="btn diplo-action-btn btn-danger is-wide" data-action="diplo" data-kind="war" data-country="${tId}">
                  <span>Declarar Guerra</span>
                  <span class="diplo-action-sub">${hasCB ? `${formatActionCost('war')} · CB: ${esc(rel.cbLabel || '')}` : `${formatActionCost('war')} · +12 infâmia (sem CB!)`}${!warReadiness.ready ? ' · Despreparado!' : ''}</span>
                </button>
              </div>
            `
            : `
              <div class="diplo-war-note is-war">
                <span>Conflito em andamento</span>
                <strong class="tabular">Placar: ${playerWarScore > 0 ? '+' : ''}${playerWarScore.toFixed(0)}%</strong>
              </div>
              <div class="diplo-actions-grid">
                <button type="button" class="btn diplo-action-btn btn-positive" data-action="diplo" data-kind="peace" data-country="${tId}">
                  <span>Propor Paz Branca</span>
                  <span class="diplo-action-sub">${formatActionCost('peace')} · Encerra hostilidades</span>
                </button>
                <button type="button" class="btn diplo-action-btn btn-positive" data-action="diplo" data-kind="war_reparations" data-country="${tId}" ${playerWarScore < 20 ? 'disabled' : ''}>
                  <span>Exigir Reparações</span>
                  <span class="diplo-action-sub">Placar ≥ +20% · ${formatActionCost('war_reparations')}</span>
                </button>
                <button type="button" class="btn diplo-action-btn btn-primary is-wide" data-action="diplo" data-kind="demand_province" data-country="${tId}" ${playerWarScore < 35 ? 'disabled' : ''}>
                  <span>Anexar Província por Paz</span>
                  <span class="diplo-action-sub">Placar ≥ +35% · ${formatActionCost('demand_province')}</span>
                </button>
                <button type="button" class="btn diplo-action-btn btn-primary" data-action="diplo" data-kind="peace_vassal" data-country="${tId}" ${playerWarScore < 45 ? 'disabled' : ''}>
                  <span>Subjugar em Tratado</span>
                  <span class="diplo-action-sub">Placar ≥ +45% · ${formatActionCost('peace_vassal')}</span>
                </button>
                <button type="button" class="btn diplo-action-btn btn-positive" data-action="diplo" data-kind="peace_liberate" data-country="${tId}" ${playerWarScore < 30 || targetSubs.length === 0 ? 'disabled' : ''}>
                  <span>Libertar Subordinado</span>
                  <span class="diplo-action-sub">${targetSubs.length === 0 ? 'Alvo sem subordinados' : `Placar ≥ +30% · ${formatActionCost('peace_liberate')}`}</span>
                </button>
              </div>
            `
        },
        {
          id: 'outros',
          label: 'Suserania',
          title: 'Esfera, Vassalos, Protetorados e Colônias',
          desc: 'Subordinados enviam diariamente tributos em ouro e matérias-primas estratégicas.',
          tone: 'is-info',
          badge: activeOutros > 0 ? String(activeOutros) : '',
          icon: iconSvg('<circle cx="12" cy="12" r="9"/><path d="M2.5 12h19"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"/>'),
          body: `
            <div class="diplo-actions-grid">
              <button type="button" class="btn diplo-action-btn ${rel.guaranteedBy === player.id ? 'btn-positive' : ''}" data-action="diplo" data-kind="guarantee" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                <span>${rel.guaranteedBy === player.id ? 'Retirar Garantia' : 'Garantir Independência'}</span>
                <span class="diplo-action-sub">${rel.guaranteedBy === player.id ? 'Ativa no momento' : reqSub(20, rel.relation, formatActionCost('guarantee'))}</span>
              </button>
              <button type="button" class="btn diplo-action-btn ${rel.sphereOwnerId === player.id ? 'btn-positive' : ''}" data-action="diplo" data-kind="sphere" data-country="${tId}" ${rel.war || !canSphere ? 'disabled' : ''}>
                <span>${rel.sphereOwnerId === player.id ? 'Remover da Esfera' : 'Esfera de Influência'}</span>
                <span class="diplo-action-sub">${!canSphere ? 'Exige ser GP ou superior' : rel.sphereOwnerId === player.id ? 'Ativa · +6% acesso' : reqSub(90, rel.relation, formatActionCost('sphere'))}</span>
              </button>
              ${
                canSphere && !targetOverlord
                  ? (() => {
                      const standings = getSphereStandings(state, tId);
                      const topRival = standings.find((s) => s.gpId !== player.id);
                      const myScore = standings.find((s) => s.gpId === player.id)?.value || 0;
                      const barsHtml = standings.length > 0
                        ? standings.slice(0, 4).map((s) => `
                            <div class="prov-kv-row" style="padding:2px 0;">
                              <span style="display:inline-flex;align-items:center;gap:6px;"><span class="swatch" style="background:${esc(s.color)};width:8px;height:8px;"></span>${esc(s.name)}</span>
                              <span class="tabular"><strong>${s.value}/100</strong> · ${esc(s.tier)}</span>
                            </div>`).join('')
                        : `<div class="meta-line">Nenhuma potência disputa influência aqui ainda.</div>`;
                      return `
                        <div class="prov-notice-bar is-wide" style="grid-column:1/-1;margin:4px 0;">
                          <span class="prov-notice-title">Disputa de Esfera (${myScore}/100 seu)</span>
                          ${barsHtml}
                        </div>
                        <button type="button" class="btn diplo-action-btn" data-action="diplo" data-kind="invest_influence" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                          <span>Investir Influência</span>
                          <span class="diplo-action-sub">+24 pts · ${formatActionCost('invest_influence')}</span>
                        </button>
                        <button type="button" class="btn diplo-action-btn" data-action="diplo" data-kind="discredit_rival" data-country="${tId}" ${rel.war || !topRival ? 'disabled' : ''}>
                          <span>Desacreditar Rival</span>
                          <span class="diplo-action-sub">${topRival ? `-24 pts em ${esc(topRival.name)}` : 'Sem rival ativo'}</span>
                        </button>
                        <button type="button" class="btn diplo-action-btn is-wide" data-action="diplo" data-kind="expel_advisors" data-country="${tId}" ${rel.war || !topRival ? 'disabled' : ''}>
                          <span>Expulsar Assessores Rivais</span>
                          <span class="diplo-action-sub">${topRival ? `-42 pts em ${esc(topRival.name)} · ${formatActionCost('expel_advisors')}` : 'Sem missão rival'}</span>
                        </button>
                      `;
                    })()
                  : ''
              }

              ${
                isTargetMyOverlord
                  ? `<button type="button" class="btn diplo-action-btn btn-primary is-wide" data-action="diplo" data-kind="demand_independence" data-country="${tId}">
                      <span>Exigir Independência</span>
                      <span class="diplo-action-sub">${formatActionCost('demand_independence')} · Pode levar à guerra</span>
                    </button>`
                  : isTargetMySubject
                    ? `<button type="button" class="btn diplo-action-btn btn-primary" data-action="diplo" data-kind="integrate_subject" data-country="${tId}" ${rel.war ? 'disabled' : ''}>
                        <span>Anexar Subordinado</span>
                        <span class="diplo-action-sub">${formatActionCost('integrate_subject')}</span>
                      </button>
                      <button type="button" class="btn diplo-action-btn btn-positive" data-action="diplo" data-kind="release_subject" data-country="${tId}">
                        <span>Conceder Independência</span>
                        <span class="diplo-action-sub">${formatActionCost('release_subject')} · +6 prest.</span>
                      </button>`
                    : `
                      <button type="button" class="btn diplo-action-btn" data-action="diplo" data-kind="demand_protectorate" data-country="${tId}" ${rel.war || targetOverlord ? 'disabled' : ''}>
                        <span>Exigir Protetorado</span>
                        <span class="diplo-action-sub">${targetOverlord ? 'Já subordinado' : formatActionCost('demand_protectorate')}</span>
                      </button>
                      <button type="button" class="btn diplo-action-btn" data-action="diplo" data-kind="demand_vassal" data-country="${tId}" ${rel.war || targetOverlord ? 'disabled' : ''}>
                        <span>Exigir Vassalagem</span>
                        <span class="diplo-action-sub">${targetOverlord ? 'Já subordinado' : formatActionCost('demand_vassal')}</span>
                      </button>
                      <button type="button" class="btn diplo-action-btn is-wide" data-action="diplo" data-kind="colonize_subject" data-country="${tId}" ${rel.war || targetOverlord || target.civilized !== false ? 'disabled' : ''}>
                        <span>Estabelecer Colônia</span>
                        <span class="diplo-action-sub">${target.civilized !== false ? 'Apenas contra não civilizadas' : targetOverlord ? 'Já subordinado' : formatActionCost('colonize_subject')}</span>
                      </button>
                    `
              }

              <button type="button" class="btn diplo-action-btn btn-danger is-wide" data-action="diplo" data-kind="fund_rebels" data-country="${tId}">
                <span>Financiar Oposição</span>
                <span class="diplo-action-sub">${formatActionCost('fund_rebels')} · +0.95 militância lá</span>
              </button>
            </div>
          `
        }
      ];

      const validIds = new Set(['aproximar', 'afastar', 'tratados', 'guerra', 'outros', 'todas']);
      const fallbackCat = rel.war ? 'guerra' : 'aproximar';
      const activeCat = validIds.has(uiState.diploActionCat) ? uiState.diploActionCat : fallbackCat;

      const tabsHtml = [
        ...categories.map(
          (cat) => `
          <button
            type="button"
            role="tab"
            aria-selected="${activeCat === cat.id ? 'true' : 'false'}"
            class="diplo-cat-tab ${cat.tone} ${activeCat === cat.id ? 'is-active' : ''}"
            data-diplo-cat="${cat.id}"
          >
            ${cat.icon}
            <span class="diplo-cat-label">${esc(cat.label)}</span>
            ${cat.badge ? `<span class="diplo-cat-badge tabular">${esc(cat.badge)}</span>` : ''}
          </button>
        `
        ),
        `
          <button
            type="button"
            role="tab"
            aria-selected="${activeCat === 'todas' ? 'true' : 'false'}"
            class="diplo-cat-tab ${activeCat === 'todas' ? 'is-active' : ''}"
            data-diplo-cat="todas"
          >
            ${iconSvg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>')}
            <span class="diplo-cat-label">Todas</span>
          </button>
        `
      ].join('');

      const visibleCats = activeCat === 'todas' ? categories : categories.filter((c) => c.id === activeCat);
      const panelsHtml = visibleCats
        .map(
          (cat) => `
          <section class="diplo-cat-panel ${cat.tone}" role="tabpanel" aria-label="${esc(cat.title)}">
            <div class="diplo-cat-head">
              ${cat.icon}
              <div class="diplo-cat-head-copy">
                <h3 class="diplo-cat-title">${esc(cat.title)}</h3>
                <p class="diplo-cat-desc">${esc(cat.desc)}</p>
              </div>
            </div>
            ${cat.body}
          </section>
        `
        )
        .join('');

      return renderCategorySection(
        'Ações Diplomáticas',
        `
          <div class="diplo-cat-tabs" role="tablist" aria-label="Categorias de ações diplomáticas">
            ${tabsHtml}
          </div>
          <div class="diplo-cat-stack">
            ${panelsHtml}
          </div>
        `,
        { sub: 'Selecione uma categoria' }
      );
    })()}
  `;
}

export function renderArchiveTab(state, uiState = {}) {
  const swText = uiState.swReady ? 'Service Worker ativo (100% offline)' : 'Cache local em preparação';
  const onlineText = uiState.isOnline ? 'Conexão disponível' : 'Modo Offline ativo';
  const validSubs = new Set(['saves', 'mundo', 'cronica']);
  const sub = validSubs.has(uiState.archiveSubTab) ? uiState.archiveSubTab : 'saves';
  const slots = uiState.saveSlots || [];

  const pageTopHtml = renderPageTop({
    title: 'Arquivo & Sistema',
    role: 'Salvamentos locais em IndexedDB, backups JSON, banco mundial e crônica.',
    metaHtml: `${onlineText} · ${swText}`,
    info: {
      title: 'Armazenamento Offline e Backup',
      lines: [
        `Rede::${onlineText}`,
        `Cache Offline::${swText}`,
        `Salvamentos manuais::${slots.length} slot(s)`,
        `Eventos na crônica::${state.chronicle.length}`,
        'O progresso da campanha atual é salvo automaticamente no IndexedDB do navegador.'
      ]
    }
  });

  const tabsHtml = renderSubTabs(
    'data-archive-sub',
    [
      { id: 'saves', label: `Salvamentos (${slots.length})` },
      { id: 'mundo', label: 'Hierarquia Mundial' },
      { id: 'cronica', label: `Crônica (${state.chronicle.length})` }
    ],
    sub,
    'Submenus de Arquivo'
  );

  if (sub === 'mundo') {
    const contStats = state.continents
      .map((c) => {
        const cProvs = state.provinces.filter((p) => p && p.inTheater !== false && p.continentId === c.id);
        if (cProvs.length === 0) return '';
        const owners = new Set(cProvs.map((p) => p.ownerId)).size;
        const pop = cProvs.reduce((s, p) => s + p.population, 0);
        return `
          <tr>
            <td>${esc(c.name)}</td>
            <td class="num tabular">${owners}</td>
            <td class="num tabular">${cProvs.length}</td>
            <td class="num tabular">${fmtPop(pop)}</td>
          </tr>
        `;
      })
      .join('');

    return `
      ${pageTopHtml}
      ${tabsHtml}
      ${renderCategorySection(
        'Banco Hierárquico: Continente · País · Província',
        `
          <table class="data-table">
            <thead>
              <tr><th>Continente</th><th class="num">Países</th><th class="num">Províncias</th><th class="num">População</th></tr>
            </thead>
            <tbody>${contStats}</tbody>
          </table>
        `,
        { sub: `${state.provinces.filter((p) => p && p.inTheater !== false).length} províncias no mapa` }
      )}
    `;
  }

  if (sub === 'cronica') {
    const eventsHtml = [...state.chronicle]
      .reverse()
      .slice(0, 30)
      .map(
        (ev) => `
        <div class="list-item">
          <div class="list-main">
            <span class="list-title">${esc(ev.title)}</span>
            <span class="list-sub">${esc(ev.detail)}</span>
          </div>
          <span class="meta-line tabular">${String(ev.month).padStart(2, '0')}/${ev.year}</span>
        </div>
      `
      )
      .join('');

    return `
      ${pageTopHtml}
      ${tabsHtml}
      ${renderCategorySection(
        `Crônica Histórica (${state.eraStart}–${state.year})`,
        `<div class="list-stack">${eventsHtml || '<p class="meta-line">Sem registros históricos ainda.</p>'}</div>`,
        { sub: 'Últimos 30 eventos' }
      )}
    `;
  }

  const saveSlotsHtml = slots
    .map(
      (s) => `
      <div class="list-item">
        <div class="list-main">
          <span class="list-title">${esc(s.label)}</span>
          <span class="list-sub tabular">${String(s.month).padStart(2, '0')}/${s.year} · ${esc(state.countries[s.playerCountryId]?.baseName || s.playerCountryId)}</span>
        </div>
        <div class="action-row">
          <button class="btn btn-sm btn-primary" data-action="load-slot" data-slot="${esc(s.slotId)}">Carregar</button>
          <button class="btn btn-sm btn-danger" data-action="delete-slot" data-slot="${esc(s.slotId)}">Apagar</button>
        </div>
      </div>
    `
    )
    .join('');

  const actionsHtml = `
    <div class="action-row">
      <button class="btn btn-primary" data-action="save-now">Salvar em IndexedDB</button>
      <button class="btn" data-action="open-era-modal">Nova Campanha (1900–2026)</button>
      <button class="btn" data-action="export-json">Exportar JSON</button>
      <label class="btn" style="display:inline-flex;align-items:center;">
        Importar JSON
        <input id="inp-import-json" type="file" accept="application/json" style="display:none;" />
      </label>
    </div>
  `;

  return `
    ${pageTopHtml}
    ${tabsHtml}
    ${renderCategorySection('Ações de Backup e Campanha', actionsHtml)}
    ${renderCategorySection(
      'Jogos Salvos Offline (IndexedDB)',
      `<div class="list-stack">${saveSlotsHtml || '<p class="meta-line">Nenhum salvamento manual ainda. O progresso atual também é salvo automaticamente.</p>'}</div>`
    )}
  `;
}

export function renderCampaignModal(state) {
  const eraOptions = ERA_BOOKMARKS.map(
    (b) => `<option value="${b.year}" ${b.year === state.eraStart ? 'selected' : ''}>${esc(b.label)} — ${esc(b.desc)}</option>`
  ).join('');

  const countryOptions = Object.values(state.countries)
    .sort((a, b) => a.baseName.localeCompare(b.baseName, 'pt-BR'))
    .map(
      (c) =>
        `<option value="${c.id}" ${c.id === state.playerCountryId ? 'selected' : ''}>${esc(c.baseName)} (${c.continentId})</option>`
    )
    .join('');

  return `
    <p class="meta-line">Escolha qualquer marco histórico entre 1900 e 2026 e o país que deseja liderar. Todo o mapa, governos e economia serão reindexados localmente.</p>
    <div style="display:flex;flex-direction:column;gap:8px;">
      <label for="sel-new-era" class="block-title" style="margin:0;">Ano Inicial (1900–2026)</label>
      <select id="sel-new-era" class="select-control">${eraOptions}</select>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      <label for="sel-new-country" class="block-title" style="margin:0;">País / Império</label>
      <select id="sel-new-country" class="select-control">${countryOptions}</select>
    </div>
    <div class="action-row" style="justify-content:flex-end;">
      <button id="btn-start-campaign" class="btn btn-primary" type="button">Iniciar Campanha</button>
    </div>
  `;
}

function buildCampaignPreviewSvg(campaign) {
  const cellW = 4;
  const cellH = 4;
  const inCells = new Set();
  const outCells = new Set();
  for (let i = 0; i < ALL_PROVINCES.length; i++) {
    const p = ALL_PROVINCES[i];
    if (!p?.center) continue;
    const cx = Math.floor((((p.center[0] + 180) / 360) * 320) / cellW) * cellW;
    const cy = Math.floor((((90 - p.center[1]) / 180) * 140) / cellH) * cellH;
    const key = `${cx},${cy}`;
    if (isProvinceInCampaign(p, campaign)) {
      inCells.add(key);
      outCells.delete(key);
    } else if (!inCells.has(key)) {
      outCells.add(key);
    }
  }

  let outPath = '';
  for (const k of outCells) {
    const sep = k.indexOf(',');
    const x = k.slice(0, sep);
    const y = k.slice(sep + 1);
    outPath += `M${x},${y}h${cellW - 1}v${cellH - 1}h-${cellW - 1}z`;
  }
  let inPath = '';
  for (const k of inCells) {
    const sep = k.indexOf(',');
    const x = k.slice(0, sep);
    const y = k.slice(sep + 1);
    inPath += `M${x},${y}h${cellW - 0.6}v${cellH - 0.6}h-${cellW - 0.6}z`;
  }

  let boxHtml = '';
  if (campaign.scope === 'theater' && Array.isArray(campaign.bounds)) {
    const [minLon, minLat, maxLon, maxLat] = campaign.bounds;
    const rx = ((minLon + 180) / 360) * 320;
    const ry = ((90 - maxLat) / 180) * 140;
    const rw = ((maxLon - minLon) / 360) * 320;
    const rh = ((maxLat - minLat) / 180) * 140;
    boxHtml = `<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" fill="rgba(212,164,74,0.14)" stroke="#d4a44a" stroke-width="1.3" rx="2" />`;
  }

  const inFill = campaign.scope === 'theater' ? '#e5b869' : '#7dd3fc';
  return `<svg class="camp-preview-svg" viewBox="0 0 320 140" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <rect width="320" height="140" fill="#0b1624" />
    ${outPath ? `<path d="${outPath}" fill="#263649" opacity="0.7" />` : ''}
    ${inPath ? `<path d="${inPath}" fill="${inFill}" opacity="0.92" />` : ''}
    ${boxHtml}
  </svg>`;
}

function fmtSaveDateTime(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

export function renderCampaignStartScreen(
  selectedCampaignId = 'grand_1900',
  selectedCountryId = null,
  savedState = null,
  options = {}
) {
  const mode = options.mode || 'new';
  const activeSaveMeta = options.activeSaveMeta || null;
  const saveSlots = Array.isArray(options.saveSlots) ? options.saveSlots : [];
  const hasAnySave = Boolean(activeSaveMeta) || saveSlots.length > 0;
  const totalSavesCount = (activeSaveMeta ? 1 : 0) + saveSlots.length;
  const canReturn = Boolean(savedState?.countries?.[savedState.playerCountryId]);

  const backToMapBtn = canReturn
    ? `<button id="btn-close-campaign-screen" class="btn" type="button">Voltar ao Mapa</button>`
    : '';

  // === MODO 1: TELA INICIAL (Escolha explícita entre Nova Campanha ou Carregar Campanha Existente) ===
  if (mode === 'choice') {
    const activeQuickMeta = activeSaveMeta
      ? `${esc(activeSaveMeta.playerCountryName)} · ${String(activeSaveMeta.day || 1).padStart(2, '0')}/${String(activeSaveMeta.month || 1).padStart(2, '0')}/${activeSaveMeta.year}`
      : null;

    return `
      <header class="camp-header">
        <div>
          <h1 class="camp-brand-title">HEGEMONIA</h1>
          <p class="camp-brand-sub">Estratégia geopolítica e econômica offline (1900–2026).</p>
        </div>
        <div class="camp-launch-actions">
          ${backToMapBtn}
        </div>
      </header>

      <section class="camp-launch-panel" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px;margin-top:24px;">
        <div style="display:flex;flex-direction:column;justify-content:space-between;gap:16px;padding:18px;border:1px solid var(--border-hair);border-radius:12px;background:rgba(15,25,38,0.68);">
          <div>
            <div class="camp-card-top" style="justify-content:flex-start;gap:8px;margin-bottom:8px;">
              <span class="camp-badge is-global">Novo Jogo</span>
            </div>
            <h2 style="margin:0;font-size:20px;color:#f4e3bc;">Nova Campanha</h2>
            <p class="meta-line" style="margin:8px 0 0;font-size:13px;line-height:1.5;">
              Escolha uma campanha global ou teatro regional, defina o ano inicial (1900–2026) e selecione a nação que deseja governar do zero.
            </p>
          </div>
          <div class="camp-launch-actions" style="justify-content:flex-start;">
            <button type="button" class="btn btn-primary" data-action="camp-mode-new">
              Criar Nova Campanha
            </button>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;justify-content:space-between;gap:16px;padding:18px;border:1px solid var(--border-hair);border-radius:12px;background:rgba(15,25,38,0.68);">
          <div>
            <div class="camp-card-top" style="justify-content:flex-start;gap:8px;margin-bottom:8px;">
              <span class="camp-badge is-theater">${hasAnySave ? `${totalSavesCount} save(s)` : 'Sem saves'}</span>
            </div>
            <h2 style="margin:0;font-size:20px;color:#f4e3bc;">Carregar Campanha</h2>
            <p class="meta-line" style="margin:8px 0 0;font-size:13px;line-height:1.5;">
              ${
                activeQuickMeta
                  ? `Última sessão salva: <strong>${activeQuickMeta}</strong> (${esc(activeSaveMeta.campaignTitle)}).`
                  : hasAnySave
                    ? `Você possui ${saveSlots.length} salvamento(s) manual(is) disponível(is) neste navegador.`
                    : 'Nenhuma campanha salva foi encontrada ainda. Crie uma nova campanha para começar.'
              }
            </p>
          </div>
          <div class="camp-launch-actions" style="justify-content:flex-start;flex-wrap:wrap;">
            ${
              activeSaveMeta
                ? `<button type="button" class="btn btn-primary" data-action="camp-load-active">Continuar Última Sessão</button>`
                : ''
            }
            <button type="button" class="btn ${!activeSaveMeta && hasAnySave ? 'btn-primary' : ''}" data-action="camp-mode-load" ${!hasAnySave ? 'disabled' : ''}>
              ${hasAnySave ? 'Escolher Salvamento' : 'Nenhum Save Disponível'}
            </button>
          </div>
        </div>
      </section>
    `;
  }

  // === MODO 2: LISTA DE CAMPANHAS SALVAS ===
  if (mode === 'load') {
    const activeCardHtml = activeSaveMeta
      ? `
        <div class="prov-kv-row" style="padding:14px;border:1px solid rgba(212,164,74,0.45);border-radius:10px;background:rgba(212,164,74,0.08);gap:12px;flex-wrap:wrap;align-items:center;">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <span class="swatch" style="background:${esc(activeSaveMeta.playerColor)};width:12px;height:12px;flex-shrink:0;"></span>
            <div>
              <div style="font-weight:700;color:#f4e3bc;">${esc(activeSaveMeta.campaignTitle)} <span class="camp-badge is-global" style="margin-left:6px;">Auto-save</span></div>
              <div class="meta-line tabular">
                ${esc(activeSaveMeta.playerCountryName)} · ${String(activeSaveMeta.day || 1).padStart(2, '0')}/${String(activeSaveMeta.month || 1).padStart(2, '0')}/${activeSaveMeta.year} · Salvo em ${esc(fmtSaveDateTime(activeSaveMeta.lastSavedAt))}
              </div>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-shrink:0;">
            <button type="button" class="btn btn-primary" data-action="camp-load-active">Carregar</button>
          </div>
        </div>
      `
      : '';

    const slotsHtml = saveSlots.length > 0
      ? saveSlots.map((s) => {
          const cObj = COUNTRY_MAP[s.playerCountryId];
          const cName = s.playerCountryName || cObj?.name || s.playerCountryId || '—';
          const cColor = s.playerColor || cObj?.color || '#60a5fa';
          return `
            <div class="prov-kv-row" style="padding:12px 14px;border:1px solid var(--border-hair);border-radius:10px;background:rgba(15,25,38,0.68);gap:12px;flex-wrap:wrap;align-items:center;">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                <span class="swatch" style="background:${esc(cColor)};width:11px;height:11px;flex-shrink:0;"></span>
                <div>
                  <div style="font-weight:600;color:var(--text-primary);">${esc(s.label || s.campaignTitle || 'Campanha Salva')}</div>
                  <div class="meta-line tabular">
                    ${esc(cName)} · ${String(s.day || 1).padStart(2, '0')}/${String(s.month || 1).padStart(2, '0')}/${s.year} · ${esc(fmtSaveDateTime(s.savedAt))}
                  </div>
                </div>
              </div>
              <div style="display:flex;gap:8px;flex-shrink:0;">
                <button type="button" class="btn btn-sm btn-primary" data-action="camp-load-slot" data-slot="${esc(s.slotId)}">Carregar</button>
                <button type="button" class="btn btn-sm btn-danger" data-action="camp-delete-slot" data-slot="${esc(s.slotId)}">Excluir</button>
              </div>
            </div>
          `;
        }).join('')
      : `<div class="meta-line" style="padding:12px 0;">Nenhum salvamento manual criado ainda. Você pode criar slots manuais dentro do jogo na aba Arquivo.</div>`;

    return `
      <header class="camp-header">
        <div>
          <h1 class="camp-brand-title">CARREGAR CAMPANHA</h1>
          <p class="camp-brand-sub">Escolha uma campanha existente armazenada localmente neste dispositivo.</p>
        </div>
        <div class="camp-launch-actions">
          <button type="button" class="btn" data-action="camp-mode-choice">← Voltar</button>
          <button type="button" class="btn btn-primary" data-action="camp-mode-new">Nova Campanha</button>
          ${backToMapBtn}
        </div>
      </header>

      <section style="display:flex;flex-direction:column;gap:12px;margin-top:8px;">
        <h2 class="camp-section-title">Última Sessão Salva</h2>
        ${activeCardHtml || '<div class="meta-line">Nenhuma sessão automática encontrada.</div>'}
      </section>

      <section style="display:flex;flex-direction:column;gap:10px;margin-top:12px;">
        <h2 class="camp-section-title">Salvamentos Manuais (${saveSlots.length})</h2>
        ${slotsHtml}
      </section>
    `;
  }

  // === MODO 3: CRIAR NOVA CAMPANHA (Seletor completo de era/teatro/nação) ===
  const activeCamp = getCampaignById(selectedCampaignId);
  const eraKey = getEraKeyForYear(activeCamp.startYear);

  // Calcula nações realmente presentes no teatro/época
  const counts = {};
  for (const p of ALL_PROVINCES) {
    if (!isProvinceInCampaign(p, activeCamp)) continue;
    const oid = p.owners?.[eraKey] || p.modernCountryId;
    counts[oid] = (counts[oid] || 0) + 1;
  }

  const featuredSet = new Set(activeCamp.featuredCountries || []);
  const playableCountries = Object.entries(counts)
    .filter(([cid, cnt]) => cnt > 0 && COUNTRY_MAP[cid])
    .map(([cid, cnt]) => {
      const c = COUNTRY_MAP[cid];
      const prof = getCountryEraProfile(c, activeCamp.startYear);
      return { id: cid, name: prof.name, baseName: c.name, continentId: c.continentId, count: cnt, featured: featuredSet.has(cid) };
    })
    .sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.count - a.count || a.name.localeCompare(b.name, 'pt-BR');
    });

  const validCountryId = playableCountries.some((c) => c.id === selectedCountryId)
    ? selectedCountryId
    : playableCountries.some((c) => c.id === activeCamp.defaultCountry)
      ? activeCamp.defaultCountry
      : playableCountries[0]?.id || 'BR';

  const countryOptions = playableCountries
    .map(
      (c) =>
        `<option value="${c.id}" ${c.id === validCountryId ? 'selected' : ''}>${esc(c.name)} · ${c.count} prov.${c.featured ? ' ★' : ''}</option>`
    )
    .join('');

  const unlockedUnits = UNIT_TYPES.filter((u) => (u.unlockYear || 1900) <= activeCamp.startYear).length;
  const maxFac = getMaxFactoryLevelForYear('steel', activeCamp.startYear, false);
  const maxInfra = getMaxInfraForYear(activeCamp.startYear, false);
  const maxFort = getMaxFortLevelForYear(activeCamp.startYear);

  const renderCard = (c) => `
    <button type="button" class="campaign-card ${c.id === activeCamp.id ? 'is-selected' : ''}" data-action="select-campaign" data-campaign="${c.id}">
      <div class="camp-card-top">
        <span class="camp-badge ${c.scope === 'theater' ? 'is-theater' : 'is-global'}">${esc(c.scopeLabel)}</span>
        <span class="camp-card-year tabular">${c.startYear}${c.endYear ? `–${c.endYear}` : '+'}</span>
      </div>
      <div class="camp-preview-box">${buildCampaignPreviewSvg(c)}</div>
      <div class="camp-card-title">${esc(c.title)}</div>
      <div class="camp-card-sub">${esc(c.subtitle)}</div>
    </button>
  `;

  const globalCards = CAMPAIGNS.filter((c) => c.scope === 'global').map(renderCard).join('');
  const theaterCards = CAMPAIGNS.filter((c) => c.scope === 'theater').map(renderCard).join('');

  return `
    <header class="camp-header">
      <div>
        <h1 class="camp-brand-title">NOVA CAMPANHA</h1>
        <p class="camp-brand-sub">Escolha uma campanha global longa ou um teatro regional recortado (estilo Supremacy 1914).</p>
      </div>
      <div class="camp-launch-actions">
        <button type="button" class="btn" data-action="camp-mode-choice">← Voltar</button>
        ${hasAnySave ? `<button type="button" class="btn" data-action="camp-mode-load">Carregar Salvo (${totalSavesCount})</button>` : ''}
        ${backToMapBtn}
      </div>
    </header>

    <section>
      <h2 class="camp-section-title">Campanhas Globais · Mapa-múndi Completo</h2>
      <div class="campaign-grid">${globalCards}</div>
    </section>

    <section>
      <h2 class="camp-section-title">Teatros Regionais · Mapa Recortado por Conflito</h2>
      <div class="campaign-grid">${theaterCards}</div>
    </section>

    <section class="camp-launch-panel">
      <div>
        <div class="camp-card-top" style="justify-content:flex-start;gap:8px;margin-bottom:4px;">
          <span class="camp-badge ${activeCamp.scope === 'theater' ? 'is-theater' : 'is-global'}">${esc(activeCamp.scopeLabel)}</span>
          <span class="meta-line tabular">${esc(activeCamp.eraLabel)}</span>
        </div>
        <h3 style="margin:0;font-size:18px;color:#f4e3bc;">${esc(activeCamp.title)}</h3>
        <p class="meta-line" style="margin:6px 0 0;font-size:13px;line-height:1.45;">${esc(activeCamp.description)}</p>
        <ul class="camp-highlights">
          ${activeCamp.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}
        </ul>
        <div class="camp-era-specs">
          <div class="camp-era-chip"><span>Fábricas (Máx.)</span><strong>Nv. ${maxFac}/6</strong></div>
          <div class="camp-era-chip"><span>Infraestrutura</span><strong>Nv. ${maxInfra}/5</strong></div>
          <div class="camp-era-chip"><span>Fortificações</span><strong>Nv. ${maxFort}/5</strong></div>
          <div class="camp-era-chip"><span>Unidades da Época</span><strong>${unlockedUnits}/${UNIT_TYPES.length} tipos</strong></div>
        </div>
      </div>

      <div class="camp-launch-controls">
        <div>
          <label for="sel-camp-country" class="block-title" style="margin:0 0 6px;">País / Império (${playableCountries.length} ativos)</label>
          <select id="sel-camp-country" class="select-control">${countryOptions}</select>
        </div>
        <div class="meta-line" style="line-height:1.4;">
          Todas as fábricas, infraestruturas, fortes e forças militares iniciam alinhados ao ano <strong>${activeCamp.startYear}</strong> e evoluem conforme o tempo avança.
        </div>
        <div class="camp-launch-actions" style="justify-content:flex-end;margin-top:4px;">
          ${backToMapBtn}
          <button id="btn-launch-campaign" class="btn btn-primary" type="button" data-campaign="${activeCamp.id}">
            Iniciar ${esc(activeCamp.title)}
          </button>
        </div>
      </div>
    </section>
  `;
}

export function renderMapLegendPanel(mapConfig) {
  const modeId = normalizeModeId(mapConfig.activeMode);
  const mode = MAP_MODE_MAP[modeId] || MAP_MODE_MAP.political;
  const setting = mapConfig.modeSettings[modeId] || { paletteId: mode.palettes[0].id, subFilter: 'ALL' };
  const legendItems = getLegendItems(modeId, mapConfig);
  const subFilters = getSubFilterOptions(modeId);
  const layers = mapConfig.layers;
  const ik = layers.iconKinds;

  const paletteOpts = mode.palettes
    .map((p) => `<option value="${esc(p.id)}" ${p.id === setting.paletteId ? 'selected' : ''}>${esc(p.label)}</option>`)
    .join('');

  const filterOpts = subFilters
    .map((f) => `<option value="${esc(f.id)}" ${f.id === setting.subFilter ? 'selected' : ''}>${esc(f.label)}</option>`)
    .join('');

  const modeOpts = MAP_MODES
    .map((m) => `<option value="${esc(m.id)}" ${m.id === modeId ? 'selected' : ''}>${esc(m.label)}</option>`)
    .join('');

  const swatchesHtml = legendItems
    .map(
      (item) => `
      <div class="legend-item">
        <span class="swatch" style="background:${esc(item.color)}"></span>
        <span title="${esc(item.label)}">${esc(item.label)}</span>
      </div>
    `
    )
    .join('');

  return `
    <div>
      <label for="sel-map-mode" class="meta-line">Modo de mapa</label>
      <select id="sel-map-mode" class="select-control" style="min-height:36px;font-size:12px;margin-top:6px;">${modeOpts}</select>
      <strong style="display:block;font-size:13px;margin-top:9px;">${esc(mode.label)}</strong>
      <div class="meta-line">${esc(mode.desc)}</div>
    </div>

    <div class="legend-swatches">${swatchesHtml}</div>

    <div class="divider"></div>

    <div style="display:flex;flex-direction:column;gap:6px;">
      <label for="sel-map-palette" class="meta-line">Paleta de cores</label>
      <select id="sel-map-palette" class="select-control" style="min-height:36px;font-size:12px;">${paletteOpts}</select>
    </div>

    ${
      subFilters.length > 0
        ? `<div style="display:flex;flex-direction:column;gap:6px;">
            <label for="sel-map-subfilter" class="meta-line">Filtro do modo</label>
            <select id="sel-map-subfilter" class="select-control" style="min-height:36px;font-size:12px;">${filterOpts}</select>
          </div>`
        : ''
    }

    <div class="divider"></div>

    <div>
      <div class="meta-line" style="margin-bottom:4px;">Camadas do mapa</div>
      <div class="layer-checks">
        <label class="layer-check"><input type="checkbox" data-layer="terrainRelief" ${layers.terrainRelief !== false ? 'checked' : ''} /> Relevo e Biomas</label>
        <label class="layer-check"><input type="checkbox" data-layer="nationalBorders" ${layers.nationalBorders ? 'checked' : ''} /> Fronteiras Nacionais</label>
        <label class="layer-check"><input type="checkbox" data-layer="provincialBorders" ${layers.provincialBorders ? 'checked' : ''} /> Divisões Estaduais</label>
        <label class="layer-check"><input type="checkbox" data-layer="fixedRoutes" ${layers.fixedRoutes !== false ? 'checked' : ''} /> Rotas Fixas de Marcha</label>
        <label class="layer-check"><input type="checkbox" data-layer="strategicIcons" ${layers.strategicIcons ? 'checked' : ''} /> Ícones Estratégicos</label>
        <label class="layer-check"><input type="checkbox" data-layer="clusterIcons" ${layers.clusterIcons ? 'checked' : ''} /> Agrupar no Zoom</label>
        <label class="layer-check"><input type="checkbox" data-layer="labels" ${layers.labels ? 'checked' : ''} /> Rótulos</label>
      </div>
    </div>

    <div>
      <div class="meta-line" style="margin-bottom:4px;">Ícones estratégicos</div>
      <div class="layer-checks">
        <label class="layer-check"><input type="checkbox" data-icon-kind="capital" ${ik.capital ? 'checked' : ''} /> Capitais (★)</label>
        <label class="layer-check"><input type="checkbox" data-icon-kind="army" ${ik.army ? 'checked' : ''} /> Unidades Militares</label>
        <label class="layer-check"><input type="checkbox" data-icon-kind="factory" ${ik.factory ? 'checked' : ''} /> Fábricas (⚙)</label>
        <label class="layer-check"><input type="checkbox" data-icon-kind="resource" ${ik.resource ? 'checked' : ''} /> Recursos (⛏)</label>
        <label class="layer-check"><input type="checkbox" data-icon-kind="infra" ${ik.infra ? 'checked' : ''} /> Portos/Ferrovias (⚓)</label>
      </div>
    </div>
  `;
}

const MONTHS_FULL_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

export function renderMenuHubTab(state, uiState = {}) {
  const player = state.countries[state.playerCountryId];
  const gov = GOVERNMENTS[player?.government] || GOVERNMENTS.presidential_republic;
  const activeWarsCount = Array.isArray(state.wars) ? state.wars.length : 0;
  const activeBuildsCount = Array.isArray(state.constructionQueue)
    ? state.constructionQueue.filter((q) => q && q.ownerId === state.playerCountryId).length
    : 0;
  const playerUnitsCount = Array.isArray(state.units)
    ? state.units.filter((u) => u && u.ownerId === state.playerCountryId).length
    : 0;
  const net = (player?.monthlyIncome || 0) - (player?.monthlyExpense || 0);
  const { rankById } = computeGlobalRanking(state);
  const pRank = rankById[player?.id] || { rank: '—', score: 0, tierLabel: 'Nação' };
  const availDecisionsCount = player ? getAvailableDecisions(state, player).filter((d) => !d.active && d.canEnact).length : 0;
  const selProv = uiState.selectedProvIdx !== null && uiState.selectedProvIdx !== undefined ? state.provinces[uiState.selectedProvIdx] : null;
  const saveCount = Array.isArray(uiState.saveSlots) ? uiState.saveSlots.length : 0;

  const categories = [
    {
      title: 'Estado & Diplomacia',
      desc: 'Regime, relações externas e leis',
      ico: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>',
      cards: [
        {
          id: 'government',
          title: 'Governo',
          stat: `#${pRank.rank}`,
          sub: `${gov.short || gov.name} · Gabinete`,
          ico: '<path d="M3 21h18"/><path d="M6 21V9"/><path d="M18 21V9"/><path d="M12 21V9"/><path d="M4 9l8-5 8 5"/>'
        },
        {
          id: 'diplomacy',
          title: 'Diplomacia',
          stat: `${Math.floor(player?.diploPoints || 0)} PD`,
          sub: 'Tratados, alianças e blocos',
          ico: '<circle cx="12" cy="12" r="9"/><path d="M2.5 12h19"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"/>'
        },
        {
          id: 'decisions',
          title: 'Decisões',
          stat: availDecisionsCount > 0 ? `${availDecisionsCount} disp.` : 'Ver',
          sub: 'Decretos com bônus e riscos',
          ico: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'
        },
        {
          id: 'reforms',
          title: 'Reformas',
          stat: '5 áreas',
          sub: 'Leis políticas e sociais',
          ico: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>'
        }
      ]
    },
    {
      title: 'Território & Economia',
      desc: 'Estados, finanças, obras e sociedade',
      ico: '<path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
      cards: [
        {
          id: 'states',
          title: 'Estados',
          stat: `${player?.provinceCount || 0} prov.`,
          sub: `Territórios de ${player?.baseName || state.playerCountryId}`,
          ico: '<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/>'
        },
        {
          id: 'economy',
          title: 'Economia',
          stat: `${net >= 0 ? '+' : ''}${fmtMoney(net)}`,
          sub: 'Fiscal, mercado e produção',
          ico: '<path d="M3 3v18h18"/><path d="M7 14l4-4 4 3 5-6"/>'
        },
        {
          id: 'infrastructure',
          title: 'Infraestrutura',
          stat: activeBuildsCount > 0 ? `${activeBuildsCount} obras` : 'Obras',
          sub: 'Portos, fortes, ferrovias, fábricas',
          ico: '<path d="M2 20h20"/><path d="M4 20v-7l4 3v-3l4 3v-3l4 3v7"/><path d="M16 13V4h4v16"/>'
        },
        {
          id: 'population',
          title: 'População',
          stat: fmtPop(player?.totalPop || 0),
          sub: 'Classes sociais e alfabetização',
          ico: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'
        },
        {
          id: 'climate',
          title: 'Clima',
          stat: MONTHS_FULL_PT[(state.month || 1) - 1]?.slice(0, 3) || 'Est.',
          sub: 'Estações e modificadores locais',
          ico: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'
        }
      ]
    },
    {
      title: 'Forças & Conflitos',
      desc: 'Exércitos, guerras e frente local',
      ico: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/>',
      cards: [
        {
          id: 'wars',
          title: 'Guerras',
          stat: `${activeWarsCount} ativa(s)`,
          sub: 'Conflitos, cercos e tratados',
          ico: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M19 21l2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/>'
        },
        {
          id: 'army',
          title: 'Exército',
          stat: `${playerUnitsCount} unid.`,
          sub: 'Divisões, esquadras e recrutas',
          ico: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'
        },
        {
          id: 'province',
          title: 'Província',
          stat: selProv ? selProv.name.slice(0, 12) : 'Mapa',
          sub: 'Inspeção da província atual',
          ico: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>'
        }
      ]
    },
    {
      title: 'Inteligência & Sistema',
      desc: 'Relatórios, imprensa global e arquivos',
      ico: '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/>',
      cards: [
        {
          id: 'reports',
          title: 'Relatórios',
          stat: `${Object.values(state.countries || {}).filter((c) => (c?.provinceCount || 0) > 0).length} nações`,
          sub: 'Global e individual (países e províncias)',
          ico: '<path d="M3 3v18h18"/><path d="M7 16v-5"/><path d="M12 16V8"/><path d="M17 16v-3"/>'
        },
        {
          id: 'newspaper',
          title: 'Jornal',
          stat: `Ed. ${state.year}`,
          sub: 'Despachos e ranking mundial',
          ico: '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M10 6h8M10 10h8M10 14h4"/>'
        },
        {
          id: 'archive',
          title: 'Arquivo',
          stat: `${saveCount} saves`,
          sub: 'IndexedDB, campanhas e JSON',
          ico: '<path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/>'
        }
      ]
    }
  ];

  const categoriesHtml = categories
    .map(
      (cat, catIndex) => `
      <section class="menu-cat-group menu-cat-${catIndex + 1}">
        <div class="menu-cat-header">
          <div class="menu-cat-title-wrap">
            ${menuIconSvg(cat.ico)}
            <h3 class="menu-cat-title">${esc(cat.title)}</h3>
          </div>
          <span class="menu-cat-desc">${esc(cat.desc)}</span>
        </div>
        <div class="menu-hub-grid">
          ${cat.cards
            .map(
              (c) => `
            <button class="menu-card menu-card-cat-${catIndex + 1}" type="button" data-open-tab="${c.id}">
              <span class="menu-card-ico">${menuIconSvg(c.ico, '')}</span>
              <span class="menu-card-body">
                <span class="menu-card-top">
                  <span class="menu-card-title">${esc(c.title)}</span>
                  <span class="menu-card-stat tabular">${esc(c.stat)}</span>
                </span>
                <span class="menu-card-sub">${esc(c.sub)}</span>
              </span>
            </button>
          `
            )
            .join('')}
        </div>
      </section>
    `
    )
    .join('');

  return `
    ${renderPageTop({
      title: 'Central de Comando',
      role: 'Escolha uma categoria para governar economia, territórios, diplomacia e forças armadas.',
      metaHtml: `${esc(player?.name || '')} · #${pRank.rank} (${esc(pRank.tierLabel)}) · Tesouro ${fmtMoney(player?.treasury || 0)}`,
      info: {
        title: esc(player?.name || 'Resumo da Nação'),
        meta: `${state.year} · #${pRank.rank} Global`,
        label: 'Resumo',
        lines: [
          `Regime::${gov.name}`,
          `Posição Global::#${pRank.rank} (${pRank.score} pts · ${pRank.tierLabel})`,
          `Tesouro::${fmtMoney(player?.treasury || 0)}`,
          `Saldo Fiscal::${net >= 0 ? '+' : ''}${fmtMoney(net)}/mês`,
          `População::${fmtPop(player?.totalPop || 0)} (${player?.provinceCount || 0} estados)`,
          `Forças::${playerUnitsCount} unidades · ${activeWarsCount} guerra(s) ativa(s)`
        ]
      }
    })}
    <div class="menu-cat-stack">${categoriesHtml}</div>
  `;
}

export function renderGovernmentTab(state, uiState = {}) {
  const player = state.countries[state.playerCountryId];
  const gov = GOVERNMENTS[player.government] || GOVERNMENTS.presidential_republic;
  const ideo = IDEOLOGIES.find((i) => i.id === player.ideology) || IDEOLOGIES[0];
  const st = player.strataTotals || { poor: 0, middle: 0, rich: 0, imperialPeople: 0 };
  const tr = player.trends || {};
  const maxFocuses = Math.max(1, Math.min(6, 1 + Math.floor((player.totalPop || 0) / 15000)));
  const focusedProvs = state.provinces.filter((p) => p && p.ownerId === player.id && p.inTheater !== false && p.focus && p.focus.id);
  const validSubs = new Set(['visao', 'gabinete', 'regime']);
  const sub = validSubs.has(uiState.govSubTab) ? uiState.govSubTab : 'visao';

  const { rankById } = computeGlobalRanking(state);
  const rankInfo = rankById[player.id] || { rank: '—', score: 0, tierId: 'independent', tierLabel: 'Nação Independente', breakdown: {} };
  const bd = rankInfo.breakdown || {};
  const infVal = Number(player.infamy || 0);
  const infTier = getInfamyTier(infVal);
  const infPct = Math.min(100, Math.round((infVal / 50) * 100));
  const dpGain = getDiploPointGainPerDay(player, rankInfo);
  const subs = getSubjectsOf(state, player.id);
  const overlord = getOverlordOf(state, player.id);
  const trib = player.tributeStats || { receivedGold: 0, paidGold: 0, receivedGoods: 0, paidGoods: 0 };

  const pageTopHtml = renderPageTop({
    title: 'Governo & Regime',
    role: 'Chefia de Estado, pontuação global, gabinete ministerial e transição institucional.',
    metaHtml: `${esc(player.name)} · ${esc(gov.name)} · ${esc(ideo.name)}`,
    info: {
      title: 'Estrutura Institucional',
      meta: `${esc(gov.name)} · ${esc(ideo.name)}`,
      lines: [
        `Faixa tributária::${Math.round(gov.taxFloor * 100)}%–${Math.round(gov.taxCeil * 100)}%`,
        `Bônus industrial::${Math.round((gov.industryMod - 1) * 100)}%`,
        `Bônus militar::+${Math.round(gov.militaryBonus * 100)}%`,
        `Resistência a reformas::${Math.round(gov.reformResistance * 100)}%`,
        `Estado civilizacional::${player.civilized === false ? `Não Civilizado (${Math.round(player.westernization || 0)}%)` : 'Civilizado'}`
      ]
    }
  });

  const tabsHtml = renderSubTabs(
    'data-gov-sub',
    [
      { id: 'visao', label: 'Visão Geral' },
      { id: 'gabinete', label: `Gabinete & Focos (${focusedProvs.length}/${maxFocuses})` },
      { id: 'regime', label: subs.length > 0 ? `Regime & Império (${subs.length})` : 'Regime & Sucessão' }
    ],
    sub,
    'Subabas de Governo'
  );

  if (sub === 'gabinete') {
    const focusSummaryHtml = focusedProvs.length
      ? focusedProvs
          .map((p) => {
            const def = NATIONAL_FOCUS_MAP[p.focus.id];
            const ev = evaluateProvinceFocus(p, player);
            return `
              <div class="list-item">
                <div class="list-main">
                  <span class="list-title">${esc(p.name)} · ${esc(def?.short || p.focus.id)}</span>
                  <span class="list-sub tabular">Progresso ${(p.focus.progress || 0).toFixed(1)}% · Aceitação ${ev?.acceptance ?? 0}% · ${esc(ev?.statusLabel || '')}</span>
                </div>
                <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
                  ${renderInfoIconBtn(
                    `Foco: ${def?.name || p.focus.id}`,
                    [
                      `Província::${p.name}`,
                      `Progresso::${(p.focus.progress || 0).toFixed(1)}%`,
                      `Aceitação local::${ev?.acceptance ?? 0}%`,
                      `Ritmo::${ev?.speedPerDay > 0 ? `+${ev.speedPerDay.toFixed(2)}%/dia` : '0%/dia'}`,
                      ev?.blockedReason ? `! ${ev.blockedReason}` : `Estado::${ev?.statusLabel || 'Ativo'}`
                    ]
                  )}
                  <button class="btn btn-sm" data-action="focus-prov" data-prov="${p.idx}">Gerir</button>
                </div>
              </div>
            `;
          })
          .join('')
      : '<p class="meta-line">Nenhum foco ativo. Abra qualquer estado seu em <strong>Estados</strong> para definir um foco provincial.</p>';

    const cabinetHtml = `
      <div class="list-stack">
        <div class="list-item">
          <div class="list-main">
            <span class="list-title">Ministério da Economia e Fazenda</span>
            <span class="list-sub">Tributos ${Math.round(gov.taxFloor * 100)}%–${Math.round(gov.taxCeil * 100)}% · Indústria ${Math.round((gov.industryMod - 1) * 100)}%</span>
          </div>
          ${renderInfoIconBtn('Ministério da Economia', [
            `Regime::${gov.name}`,
            `Teto e piso tributário::${Math.round(gov.taxFloor * 100)}%–${Math.round(gov.taxCeil * 100)}%`,
            `Modificador industrial::${Math.round((gov.industryMod - 1) * 100)}%`,
            'Define os limites da política fiscal na aba Economia.'
          ])}
        </div>
        <div class="list-item">
          <div class="list-main">
            <span class="list-title">Ministério da Defesa</span>
            <span class="list-sub">Bônus militar do regime: +${Math.round(gov.militaryBonus * 100)}%</span>
          </div>
          ${renderInfoIconBtn('Ministério da Defesa', [
            `Bônus de combate::+${Math.round(gov.militaryBonus * 100)}%`,
            'Influencia o desempenho militar e o poder bélico da nação.'
          ])}
        </div>
        <div class="list-item">
          <div class="list-main">
            <span class="list-title">Conselho de Estado e Leis</span>
            <span class="list-sub">Resistência a reformas: ${Math.round(gov.reformResistance * 100)}%</span>
          </div>
          ${renderInfoIconBtn('Conselho de Estado', [
            `Resistência institucional::${Math.round(gov.reformResistance * 100)}%`,
            'Regimes autocráticos resistem mais a reformas políticas e sociais.'
          ])}
        </div>
      </div>
    `;

    return `
      ${pageTopHtml}
      ${tabsHtml}
      ${renderCategorySection(`Focos Nacionais (${focusedProvs.length}/${maxFocuses})`, `<div class="list-stack">${focusSummaryHtml}</div>`, {
        actionHtml: '<button type="button" class="btn btn-sm" data-open-tab="states">Abrir Estados</button>',
        info: {
          title: 'Focos Nacionais',
          lines: [
            `Limite atual::${maxFocuses} foco(s) simultâneo(s)`,
            'Como funciona::Focos direcionam o crescimento de classes sociais nas províncias escolhidas.'
          ]
        }
      })}
      ${renderCategorySection('Gabinete e Ministérios', cabinetHtml, { sub: esc(gov.name) })}
    `;
  }

  if (sub === 'regime') {
    const govOptions = Object.values(GOVERNMENTS)
      .filter((g) => g.id !== 'colonial_administration')
      .map((g) => `<option value="${g.id}" ${g.id === player.government ? 'selected' : ''}>${esc(g.name)}</option>`)
      .join('');

    const ideoOptions = IDEOLOGIES.map(
      (i) => `<option value="${i.id}" ${i.id === player.ideology ? 'selected' : ''}>${esc(i.name)}</option>`
    ).join('');

    const regimeFormHtml = `
      <div style="display:flex;flex-direction:column;gap:10px;">
        <select id="sel-gov-change" class="select-control" aria-label="Tipo de governo">${govOptions}</select>
        <select id="sel-ideo-change" class="select-control" aria-label="Ideologia dominante">${ideoOptions}</select>
        <div class="action-row">
          <button class="btn btn-primary" data-action="change-gov">Promulgar Novo Regime (£600)</button>
          <button class="btn" data-open-tab="reforms">Abrir Reformas</button>
          <button class="btn" data-open-tab="decisions">Abrir Decisões</button>
        </div>
      </div>
    `;

    const empireBlockHtml = overlord
      ? renderCategorySection(
          'Estatuto Imperial (Subordinado)',
          `<div class="prov-notice-bar">
            <div class="prov-row-between">
              <span class="prov-notice-title">${esc(SUBJECT_TYPES[player.subjectType]?.label || 'Subordinado')} de ${esc(overlord.name)}</span>
              <button type="button" class="btn btn-sm" data-action="open-country-diplo" data-country="${esc(overlord.id)}">Suserano</button>
            </div>
            <span class="meta-line tabular">Tributos enviados/mês: £${Math.round(trib.paidGold || 0)} · ${(trib.paidGoods || 0).toFixed(1)} unid. insumos</span>
          </div>`
        )
      : subs.length > 0
        ? renderCategorySection(
            `Império e Subordinados (${subs.length})`,
            `<div class="meta-line tabular">Tributos recebidos/mês: +£${Math.round(trib.receivedGold || 0)} · +${(trib.receivedGoods || 0).toFixed(1)} unid. matérias-primas</div>
             <div class="list-stack" style="gap:6px;">
               ${subs
                 .map(
                   (s) => `
                   <div class="list-item">
                     <div class="list-main">
                       <span class="list-title">${esc(s.baseName || s.name)} ${renderTierBadge(s.subjectType || 'vassal')}</span>
                       <span class="meta-line tabular">${esc(SUBJECT_TYPES[s.subjectType]?.label || 'Subordinado')} · ${s.provinceCount} est. · Mil ${s.militaryPower}</span>
                     </div>
                     <button type="button" class="btn btn-sm" data-action="open-country-diplo" data-country="${esc(s.id)}">Gerir</button>
                   </div>
                 `
                 )
                 .join('')}
             </div>`
          )
        : renderCategorySection(
            'Soberania e Império',
            '<p class="meta-line">Sua nação é plenamente soberana e ainda não possui vassalos, protetorados ou colônias.</p>'
          );

    return `
      ${pageTopHtml}
      ${tabsHtml}
      ${renderCategorySection('Transição de Regime (£600)', regimeFormHtml, {
        sub: 'Altera governo e ideologia dominante',
        info: {
          title: 'Transição de Regime',
          lines: [
            'Custo imediato::£600 do Tesouro',
            'Efeitos::Altera faixas tributárias, bônus industriais, resistência a reformas e nome oficial do Estado.'
          ]
        }
      })}
      ${empireBlockHtml}
    `;
  }

  // Visão Geral
  const civBlockHtml =
    player.civilized === false
      ? `
      <div class="prov-notice-bar">
        <div class="prov-row-between">
          <span class="prov-notice-title">Nação Não Civilizada · Ocidentalização ${Math.round(player.westernization || 0)}%</span>
          <button type="button" class="btn btn-sm btn-primary" data-open-tab="decisions">Reformas</button>
        </div>
        <div class="progress-track" style="margin:6px 0 4px;"><div class="progress-fill" style="width:${Math.min(100, player.westernization || 0)}%"></div></div>
        <span class="meta-line">Fábricas limitadas ao Nv. 1, sem indústria pesada nem unidades modernas até atingir 100%.</span>
      </div>
    `
      : '';

  const kpiHtml = `
    <div class="kpi-grid">
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Composição da Pontuação Global',
        [
          `Posição Atual::#${rankInfo.rank} (${esc(rankInfo.tierLabel)})`,
          `Total de Pontos::${rankInfo.score} pts`,
          `Prestígio::+${bd.prestige || 0}`,
          `Indústria::+${bd.industry || 0}`,
          `Poder Militar::+${bd.military || 0}`,
          `Economia (PIB)::+${bd.economy || 0}`,
          `Império (Subordinados)::+${bd.empire || 0}`,
          (bd.infamyPenalty || 0) > 0 ? `- Penalidade por Infâmia::-${bd.infamyPenalty}` : ''
        ],
        'Toque para ver a composição detalhada'
      )}>
        <span class="kpi-label">Ranking Global</span>
        <span class="kpi-val tabular" style="display:flex;align-items:center;gap:6px;">#${rankInfo.rank} ${renderTierBadge(rankInfo.tierId, rankInfo.tierLabel)}</span>
        <span class="meta-line tabular">${esc(rankInfo.tierLabel)} · ${rankInfo.score} pts</span>
      </button>

      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Prestígio e Pontos Diplomáticos',
        [
          `Prestígio Nacional::${player.prestige}`,
          `Pontos Diplomáticos::${Math.floor(player.diploPoints || 0)} / ${player.diploPointsCap || 100} PD`,
          `Regeneração diária::+${dpGain} PD/dia`,
          'Prestígio elevado garante prioridade e preços melhores no mercado internacional.'
        ]
      )}>
        <span class="kpi-label">Prestígio · Pontos Diplo.</span>
        <span class="kpi-val tabular">${player.prestige} · ${Math.floor(player.diploPoints || 0)} PD</span>
        <span class="meta-line tabular">+${dpGain}/d · ${fmtTrend(tr.prestige, { decimals: 2 })}</span>
      </button>

      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Infâmia Internacional',
        [
          `Infâmia Atual::${infVal.toFixed(1)} (${esc(infTier.label)})`,
          '0–14.9::Respeitado (sem sanções)',
          '15–24.9::Suspeito (desconfiança diplomática)',
          '25–34.9::Agressor (ágio nas importações)',
          '35+::! Pária (Casus Belli global de contenção contra você)'
        ]
      )}>
        <span class="kpi-label">Infâmia Internacional</span>
        <span class="kpi-val tabular" style="color:${infTier.color};">${infVal.toFixed(1)} · ${esc(infTier.label)}</span>
        <div class="infamy-bar"><div class="infamy-fill" style="width:${infPct}%;background:${infTier.color};"></div></div>
      </button>

      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Militância e Corte Imperial',
        [
          `Militância Média::${player.avgMilitancy.toFixed(2)} / 10`,
          `Corte Imperial::${st.imperialPeople > 0 ? `${st.imperialPeople} pessoas` : 'República (sem corte)'}`,
          player.avgMilitancy > 6
            ? '- Risco elevado de revoltas! Reduza impostos ou aprove reformas.'
            : '+ Estabilidade interna sob controle.'
        ]
      )}>
        <span class="kpi-label">Militância · Corte</span>
        <span class="kpi-val tabular" style="color:${player.avgMilitancy > 6 ? 'var(--negative)' : 'var(--text-primary)'}">
          ${player.avgMilitancy.toFixed(2)} / 10
        </span>
        <span class="meta-line">${st.imperialPeople > 0 ? `${st.imperialPeople} na corte` : 'República'} ${fmtTrend(tr.avgMilitancy, { decimals: 3, invert: true })}</span>
      </button>
    </div>
  `;

  const quickActionsHtml = `
    <div class="action-row">
      <button type="button" class="btn btn-primary" data-gov-sub="gabinete">Gabinete & Focos (${focusedProvs.length}/${maxFocuses})</button>
      <button type="button" class="btn" data-gov-sub="regime">Alterar Regime</button>
      <button type="button" class="btn" data-open-tab="reforms">Reformas</button>
      <button type="button" class="btn" data-open-tab="decisions">Decisões</button>
    </div>
  `;

  return `
    ${pageTopHtml}
    ${tabsHtml}
    ${civBlockHtml}
    ${renderCategorySection('Indicadores de Estado', kpiHtml, { sub: 'Toque nos cards para detalhamento' })}
    ${renderCategorySection('Ações Institucionais', quickActionsHtml)}
  `;
}

export function renderStatesTab(state, uiState = {}) {
  const player = state.countries[state.playerCountryId];
  const owned = state.provinces
    .filter((p) => p && p.ownerId === player.id && p.inTheater !== false)
    .sort((a, b) => (b.isCapital ? 1 : 0) - (a.isCapital ? 1 : 0) || b.population - a.population);
  const maxFocuses = Math.max(1, Math.min(6, 1 + Math.floor((player.totalPop || 0) / 15000)));
  const activeFocusCount = owned.filter((p) => p.focus && p.focus.id).length;
  const searchNeedle = String(uiState.statesSearch || '').trim().toLowerCase();
  const activeFilter = String(uiState.statesFilter || 'all');

  const filtered = owned.filter((p) => {
    if (activeFilter === 'focus' && !(p.focus && p.focus.id)) return false;
    if (activeFilter === 'factory') {
      const facCount = Object.values(p.factories || {}).reduce((s, v) => s + v, 0);
      if (facCount <= 0) return false;
    }
    if (activeFilter === 'coastal' && !p.coastal) return false;
    if (searchNeedle) {
      const rgo = RESOURCE_MAP[p.rgo];
      const hay = `${p.name || ''} ${p.id || ''} ${rgo?.name || ''} ${p.isCapital ? 'capital' : ''}`.toLowerCase();
      if (!hay.includes(searchNeedle)) return false;
    }
    return true;
  });

  const rows = filtered
    .map((p) => {
      const rgo = RESOURCE_MAP[p.rgo];
      const facCount = Object.values(p.factories || {}).reduce((s, v) => s + v, 0);
      const tr = p.trends || {};
      const econ = p.economy || {};
      const dailyNet = econ.dailyNetBalance ?? (econ.netBalance ?? 0) / 30;
      const focusDef = p.focus?.id ? NATIONAL_FOCUS_MAP[p.focus.id] : null;
      const searchKey = `${p.name || ''} ${p.id || ''} ${rgo?.name || ''} ${p.isCapital ? 'capital' : ''}`.toLowerCase();

      return `
        <div class="list-item state-prov-row" data-state-search-key="${esc(searchKey)}">
          <div class="list-main">
            <span class="list-title">${p.isCapital ? '★ ' : ''}${esc(p.name)}</span>
            <span class="list-sub tabular">
              Pop ${fmtPop(p.population)} ${fmtTrend(tr.population, { decimals: 2, suffix: 'k' })} · ${esc(rgo?.short || p.rgo)} · Saldo ${dailyNet >= 0 ? '+' : ''}£${dailyNet.toFixed(1)}/d
            </span>
            <button type="button" class="info-inline-cue" ${infoAttrs(
              `${p.isCapital ? '★ ' : ''}${p.name}`,
              [
                `População::${fmtPop(p.population)} (${Math.round(p.literacy || 0)}% alf.)`,
                `Saldo diário::${dailyNet >= 0 ? '+' : ''}£${dailyNet.toFixed(2)}`,
                `Recurso natural::${rgo?.name || p.rgo}`,
                `Fábricas::${facCount} nível(is)`,
                `Infraestrutura::Nv. ${p.infraLevel}/5 · Forte Nv. ${p.fortLevel || 0}`,
                `Guarnição local::${p.troops || 0}k tropas`,
                `Clima::${econ.climateName || 'Temperado'} (${econ.seasonName || 'Estação'})`,
                focusDef ? `Foco ativo::${focusDef.name} (${(p.focus.progress || 0).toFixed(0)}%)` : 'Foco ativo::Nenhum'
              ],
              'Resumo provincial completo'
            )}>
              ${infoIconSvg()}
              <span>Infra Nv.${p.infraLevel} · Fáb. ${facCount} · ${p.troops || 0}k${focusDef ? ` · ${esc(focusDef.short)}` : ''}</span>
            </button>
          </div>
          <button class="btn btn-sm" data-action="focus-prov" data-prov="${p.idx}">Inspecionar</button>
        </div>
      `;
    })
    .join('');

  const filterBarHtml = `
    <div style="display:flex;flex-direction:column;gap:8px;">
      <input
        id="inp-states-search"
        class="input-control"
        type="search"
        placeholder="Buscar estado ou recurso..."
        autocomplete="off"
        value="${esc(uiState.statesSearch || '')}"
      />
      <div class="domain-tabs" role="tablist" aria-label="Filtrar estados">
        <button type="button" class="subnav-btn ${activeFilter === 'all' ? 'is-active' : ''}" data-states-filter="all">Todos (${owned.length})</button>
        <button type="button" class="subnav-btn ${activeFilter === 'focus' ? 'is-active' : ''}" data-states-filter="focus">Com Foco (${activeFocusCount})</button>
        <button type="button" class="subnav-btn ${activeFilter === 'factory' ? 'is-active' : ''}" data-states-filter="factory">Industriais</button>
        <button type="button" class="subnav-btn ${activeFilter === 'coastal' ? 'is-active' : ''}" data-states-filter="coastal">Costeiros</button>
      </div>
    </div>
  `;

  return `
    ${renderPageTop({
      title: 'Estados Provinciais',
      role: 'Gerencie e inspecione rapidamente todos os territórios sob sua soberania.',
      metaHtml: `${owned.length} estados · População ${fmtPop(player.totalPop)} · Focos ${activeFocusCount}/${maxFocuses}`,
      info: {
        title: 'Administração de Estados',
        lines: [
          `Estados controlados::${owned.length}`,
          `População total::${fmtPop(player.totalPop)}`,
          `Focos ativos::${activeFocusCount} / ${maxFocuses}`,
          'Toque no resumo de qualquer estado para ver clima, tropas e produção, ou em Inspecionar para abrir a província.'
        ]
      }
    })}
    ${renderCategorySection('Filtros e Busca', filterBarHtml)}
    ${renderCategorySection(`Estados (${filtered.length})`, `<div class="list-stack">${rows || '<p class="meta-line">Nenhum estado encontrado para este filtro.</p>'}</div>`, { sub: 'Toque nos dados para detalhes' })}
  `;
}

export function renderPopulationTab(state, uiState = {}) {
  const player = state.countries[state.playerCountryId];
  const owned = state.provinces.filter((p) => p && p.ownerId === player.id && p.inTheater !== false);
  const validSubs = new Set(['resumo', 'pobre', 'media', 'rica', 'imperial']);
  const sub = validSubs.has(uiState.popSubTab) ? uiState.popSubTab : 'resumo';

  const totals = {
    poor: { farmers: 0, miners: 0, laborers: 0, serfs_slaves: 0, soldiers: 0, total: 0 },
    middle: { clergy: 0, intellectuals: 0, artisans: 0, clerks: 0, total: 0 },
    rich: { aristocrats: 0, bureaucrats: 0, capitalists: 0, total: 0 },
    imperial: { monarch: 0, princes: 0, court: 0, totalPeople: 0 }
  };

  for (const p of owned) {
    const s = p.strata;
    if (!s) continue;
    totals.poor.farmers += s.poor.farmers || 0;
    totals.poor.miners += s.poor.miners || 0;
    totals.poor.laborers += s.poor.laborers || 0;
    totals.poor.serfs_slaves += s.poor.serfs_slaves || 0;
    totals.poor.soldiers += s.poor.soldiers || 0;
    totals.poor.total += s.poor.total || 0;

    totals.middle.clergy += s.middle.clergy || 0;
    totals.middle.intellectuals += s.middle.intellectuals || 0;
    totals.middle.artisans += s.middle.artisans || 0;
    totals.middle.clerks += s.middle.clerks || 0;
    totals.middle.total += s.middle.total || 0;

    totals.rich.aristocrats += s.rich.aristocrats || 0;
    totals.rich.bureaucrats += s.rich.bureaucrats || 0;
    totals.rich.capitalists += s.rich.capitalists || 0;
    totals.rich.total += s.rich.total || 0;

    totals.imperial.monarch += s.imperial.monarch || 0;
    totals.imperial.princes += s.imperial.princes || 0;
    totals.imperial.court += s.imperial.court || 0;
    totals.imperial.totalPeople += s.imperial.totalPeople || 0;
  }

  const tr = player.trends || {};
  const pe = player.popEffects || { adminPct: 70, workforcePct: 70, researchPct: 70, stabilityPct: 78, manpowerK: 0, taxYield: 0 };
  const maxFocuses = Math.max(1, Math.min(6, 1 + Math.floor((player.totalPop || 0) / 15000)));
  const activeFocusCount = owned.filter((p) => p.focus && p.focus.id).length;

  const pageTopHtml = renderPageTop({
    title: 'População & Sociedade',
    role: 'Demografia nacional, eficiência institucional e estratos sociais por classe.',
    metaHtml: `${esc(player.name)} · Total ${fmtPop(player.totalPop)} · Alfabet. ${player.avgLiteracy}%`,
    info: {
      title: 'Resumo Demográfico Nacional',
      meta: esc(player.name),
      lines: [
        `População Total::${fmtPop(player.totalPop)}`,
        `Alfabetização Média::${player.avgLiteracy}%`,
        `Eficiência Administrativa::${pe.adminPct}%`,
        `Ocupação Fabril::${pe.workforcePct}%`,
        `Impulso Educacional::${pe.researchPct}%`,
        `Estabilidade Produtiva::${pe.stabilityPct}%`
      ]
    }
  });

  const tabsHtml = renderSubTabs(
    'data-pop-sub',
    [
      { id: 'resumo', label: 'Resumo' },
      { id: 'pobre', label: 'Classe Pobre' },
      { id: 'media', label: 'Classe Média' },
      { id: 'rica', label: 'Classe Rica' },
      { id: 'imperial', label: 'Imperial' }
    ],
    sub,
    'Subabas de População'
  );

  if (sub === 'pobre') {
    const tableHtml = `
      <table class="data-table">
        <tbody>
          <tr><td>Camponeses</td><td class="num tabular">${fmtPop(totals.poor.farmers)}</td></tr>
          <tr><td>Mineiros</td><td class="num tabular">${fmtPop(totals.poor.miners)}</td></tr>
          <tr><td>Trabalhadores / Operários</td><td class="num tabular">${fmtPop(totals.poor.laborers)}</td></tr>
          <tr><td>Servos / Escravos</td><td class="num tabular">${fmtPop(totals.poor.serfs_slaves)}</td></tr>
          <tr><td>Soldados</td><td class="num tabular">${fmtPop(totals.poor.soldiers)}</td></tr>
        </tbody>
      </table>
    `;
    return `
      ${pageTopHtml}
      ${tabsHtml}
      ${renderCategorySection(`Classe Pobre · ${fmtPop(totals.poor.total)}`, tableHtml, {
        sub: 'Base produtiva e contingente militar',
        info: {
          title: 'Papel da Classe Pobre',
          lines: [
            'Camponeses & Mineiros::Sustentam a extração primária (RGO).',
            'Operários::Ocupam as fábricas industriais.',
            'Soldados::Fornecem reservistas para recrutamento militar.'
          ]
        }
      })}
    `;
  }

  if (sub === 'media') {
    const tableHtml = `
      <table class="data-table">
        <tbody>
          <tr><td>Clérigos</td><td class="num tabular">${fmtPop(totals.middle.clergy)}</td></tr>
          <tr><td>Intelectuais</td><td class="num tabular">${fmtPop(totals.middle.intellectuals)}</td></tr>
          <tr><td>Artesãos</td><td class="num tabular">${fmtPop(totals.middle.artisans)}</td></tr>
          <tr><td>Comerciantes e Técnicos</td><td class="num tabular">${fmtPop(totals.middle.clerks)}</td></tr>
        </tbody>
      </table>
    `;
    return `
      ${pageTopHtml}
      ${tabsHtml}
      ${renderCategorySection(`Classe Média · ${fmtPop(totals.middle.total)}`, tableHtml, {
        sub: 'Técnica, intelectual e manufatureira',
        info: {
          title: 'Papel da Classe Média',
          lines: [
            'Intelectuais & Clérigos::Elevam alfabetização e pesquisa.',
            'Artesãos::Produzem bens antes da industrialização plena.',
            'Técnicos::Aumentam eficiência de fábricas avançadas.'
          ]
        }
      })}
    `;
  }

  if (sub === 'rica') {
    const tableHtml = `
      <table class="data-table">
        <tbody>
          <tr><td>Aristocratas</td><td class="num tabular">${fmtPop(totals.rich.aristocrats)}</td></tr>
          <tr><td>Burocratas</td><td class="num tabular">${fmtPop(totals.rich.bureaucrats)}</td></tr>
          <tr><td>Capitalistas</td><td class="num tabular">${fmtPop(totals.rich.capitalists)}</td></tr>
        </tbody>
      </table>
    `;
    return `
      ${pageTopHtml}
      ${tabsHtml}
      ${renderCategorySection(`Classe Rica · ${fmtPop(totals.rich.total)}`, tableHtml, {
        sub: 'Elite fundiária, estatal e industrial',
        info: {
          title: 'Papel da Classe Rica',
          lines: [
            'Aristocratas::Ampliam rendimento agrícola e extração rural.',
            'Burocratas::Sustentam eficiência administrativa e arrecadação.',
            'Capitalistas::Impulsionam o rendimento e lucro das fábricas.'
          ]
        }
      })}
    `;
  }

  if (sub === 'imperial') {
    const tableHtml = `
      <table class="data-table">
        <tbody>
          <tr><td>Rei / Rainha / Imperador</td><td class="num tabular">${totals.imperial.monarch}</td></tr>
          <tr><td>Príncipes e Princesas</td><td class="num tabular">${totals.imperial.princes}</td></tr>
          <tr><td>Corte Imperial</td><td class="num tabular">${totals.imperial.court}</td></tr>
        </tbody>
      </table>
    `;
    return `
      ${pageTopHtml}
      ${tabsHtml}
      ${renderCategorySection(`Classe Imperial · ${totals.imperial.totalPeople > 0 ? `${totals.imperial.totalPeople} pessoas` : 'República'}`, tableHtml, {
        sub: 'Monarca e Casa Real',
        info: {
          title: 'Corte Imperial',
          lines: [
            totals.imperial.totalPeople > 0
              ? 'Presente em regimes monárquicos, garantindo prestígio e continuidade dinástica.'
              : 'Seu regime atual é republicano; não há corte imperial ativa.'
          ]
        }
      })}
    `;
  }

  // Resumo
  const influenceHtml = `
    <div class="kpi-grid">
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Eficiência Administrativa',
        [
          `Nível atual::${pe.adminPct}%`,
          'Definida pela proporção de Burocratas.',
          'Impacta arrecadação fiscal e combate à corrupção provincial.'
        ]
      )}>
        <span class="kpi-label">Administração</span>
        <span class="kpi-val tabular">${pe.adminPct}%</span>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Ocupação Fabril',
        [
          `Nível atual::${pe.workforcePct}%`,
          'Definida por Operários e Técnicos disponíveis.',
          'Indústrias precisam de força de trabalho para produzir em capacidade máxima.'
        ]
      )}>
        <span class="kpi-label">Ocupação Fabril</span>
        <span class="kpi-val tabular">${pe.workforcePct}%</span>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Impulso Educacional',
        [
          `Nível atual::${pe.researchPct}%`,
          `Alfabetização média::${player.avgLiteracy}%`,
          'Intelectuais aceleram a alfabetização e mobilidade social.'
        ]
      )}>
        <span class="kpi-label">Educação</span>
        <span class="kpi-val tabular">${pe.researchPct}%</span>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Estabilidade e Focos',
        [
          `Estabilidade produtiva::${pe.stabilityPct}%`,
          `Focos ativos::${activeFocusCount}/${maxFocuses}`,
          'Influenciada pela satisfação alimentar e baixa militância.'
        ]
      )}>
        <span class="kpi-label">Estabilidade · Focos</span>
        <span class="kpi-val tabular">${pe.stabilityPct}% · ${activeFocusCount}/${maxFocuses}</span>
      </button>
    </div>
  `;

  const classesHtml = `
    <div class="kpi-grid">
      <button type="button" class="class-jump-card" data-pop-sub="pobre">
        <span class="list-main">
          <span class="kpi-label">1. Classe Pobre</span>
          <span class="kpi-val tabular">${fmtPop(totals.poor.total)}</span>
        </span>
        <span class="meta-line" style="color:var(--accent);font-size:15px;">›</span>
      </button>
      <button type="button" class="class-jump-card" data-pop-sub="media">
        <span class="list-main">
          <span class="kpi-label">2. Classe Média</span>
          <span class="kpi-val tabular">${fmtPop(totals.middle.total)}</span>
        </span>
        <span class="meta-line" style="color:var(--accent);font-size:15px;">›</span>
      </button>
      <button type="button" class="class-jump-card" data-pop-sub="rica">
        <span class="list-main">
          <span class="kpi-label">3. Classe Rica</span>
          <span class="kpi-val tabular">${fmtPop(totals.rich.total)}</span>
        </span>
        <span class="meta-line" style="color:var(--accent);font-size:15px;">›</span>
      </button>
      <button type="button" class="class-jump-card" data-pop-sub="imperial">
        <span class="list-main">
          <span class="kpi-label">4. Classe Imperial</span>
          <span class="kpi-val tabular">${totals.imperial.totalPeople > 0 ? `${totals.imperial.totalPeople} p.` : 'República'}</span>
        </span>
        <span class="meta-line" style="color:var(--accent);font-size:15px;">›</span>
      </button>
    </div>
  `;

  return `
    ${pageTopHtml}
    ${tabsHtml}
    ${renderCategorySection('Tendências Demográficas', `<div class="meta-line tabular">Crescimento ${fmtTrend(tr.totalPop, { decimals: 2, suffix: 'k/d' })} · Alfabetização ${fmtTrend(tr.avgLiteracy, { decimals: 2, suffix: '%/d' })}</div>`)}
    ${renderCategorySection('Influência no Estado', influenceHtml, { sub: 'Toque para explicação' })}
    ${renderCategorySection('Classes Sociais (Submenus)', classesHtml, { sub: 'Toque em uma classe para abrir' })}
  `;
}

function renderRawMaterialsTab(state) {
  const player = state.countries[state.playerCountryId];
  const ts = player.tradeStats || {};
  const tr = player.trends || {};
  const resTr = tr.resources || {};
  const produced = ts.produced || {};
  const consumed = ts.consumed || {};
  const rawList = RESOURCES.filter((r) => r.kind === 'raw');

  const rows = rawList
    .map((r) => {
      const ext = produced[r.id] || 0;
      const con = consumed[r.id] || 0;
      const bal = ext - con;
      const stk = Math.round(player.stockpile[r.id] || 0);
      const rt = resTr[r.id] || {};
      return `
        <tr>
          <td>
            <div>${esc(r.name)}</div>
            <div class="meta-line tabular">Est: ${stk} unid. ${fmtTrend(rt.stkDelta, { decimals: 2, suffix: ' u' })}</div>
          </td>
          <td class="num tabular">
            ${ext.toFixed(1)} u
            <div>${fmtTrend(rt.prodDelta, { decimals: 2 })}</div>
          </td>
          <td class="num tabular">
            ${con.toFixed(1)} u
            <div>${fmtTrend(rt.conDelta, { decimals: 2, invert: true })}</div>
          </td>
          <td class="num tabular" style="color:${bal >= 0 ? 'var(--positive)' : 'var(--negative)'}">
            ${bal >= 0 ? '+' : ''}${bal.toFixed(1)} u
          </td>
        </tr>
      `;
    })
    .join('');

  const kpiHtml = `
    <div class="kpi-grid">
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Valor Extraído / Mês',
        [
          `Produção RGO::${fmtMoney(ts.rgoValue || 0)}/mês`,
          'Origem::Mineração, agricultura e pecuária nas províncias controladas.',
          'Impacto::Excedentes são exportados no mercado global; déficits exigem importação.'
        ]
      )}>
        <span class="kpi-label">Valor Extraído / Mês</span>
        <span class="kpi-val tabular">${fmtMoney(ts.rgoValue || 0)}</span>
        <div>${fmtTrend(tr.rgoValue, { decimals: 1, prefix: '£' })}</div>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Estados Extrativistas',
        [
          `Províncias controladas::${player.provinceCount}`,
          'Clima e infraestrutura::Ferrovias e clima sazonal ampliam ou reduzem a extração local.'
        ]
      )}>
        <span class="kpi-label">Estados Extrativistas</span>
        <span class="kpi-val tabular">${player.provinceCount}</span>
      </button>
    </div>
  `;

  const tableHtml = `
    <table class="data-table">
      <thead>
        <tr><th>Matéria-prima</th><th class="num">Extraído</th><th class="num">Consumido</th><th class="num">Saldo</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;

  return `
    ${renderCategorySection('Síntese Extrativa', kpiHtml, { sub: esc(player.name) })}
    ${renderCategorySection('Extração e Consumo Mensal', tableHtml, {
      sub: `${rawList.length} matérias-primas`,
      info: {
        title: 'Balanço de Matérias-Primas',
        lines: [
          'Extraído::Total produzido pelas províncias no último ciclo mensal.',
          'Consumido::Demanda somada das fábricas, população e forças armadas.',
          'Saldo positivo::Abastece o estoque nacional e gera exportações.'
        ]
      }
    })}
  `;
}

function renderFinalProductsTab(state) {
  const player = state.countries[state.playerCountryId];
  const ts = player.tradeStats || {};
  const tr = player.trends || {};
  const resTr = tr.resources || {};
  const produced = ts.produced || {};
  const consumed = ts.consumed || {};

  const rows = MANUFACTURED_RESOURCES.map((m) => {
    const prod = produced[m.id] || 0;
    const con = consumed[m.id] || 0;
    const bal = prod - con;
    const stk = Math.round(player.stockpile[m.id] || 0);
    const rt = resTr[m.id] || {};
    const inputsDetailed = Object.entries(m.inputs || {})
      .map(([k, q]) => `${RESOURCE_MAP[k]?.name || k}::×${q} unid.`)
    return `
      <tr>
        <td>
          <div>${esc(m.name)}</div>
          <div class="meta-line tabular">Est: ${stk} unid. ${fmtTrend(rt.stkDelta, { decimals: 2, suffix: ' u' })}</div>
          <button type="button" class="info-inline-cue" ${infoAttrs(
            `Cadeia Produtiva · ${m.name}`,
            [
              ...inputsDetailed,
              `Produção mensal::${prod.toFixed(1)} unid.`,
              `Consumo mensal::${con.toFixed(1)} unid.`,
              `Estoque atual::${stk} unid.`
            ],
            'Insumos exigidos por ciclo fabril'
          )}>
            ${infoIconSvg()}<span>Insumos necessários</span>
          </button>
        </td>
        <td class="num tabular">
          ${prod.toFixed(1)} u
          <div>${fmtTrend(rt.prodDelta, { decimals: 2 })}</div>
        </td>
        <td class="num tabular">
          ${con.toFixed(1)} u
          <div>${fmtTrend(rt.conDelta, { decimals: 2, invert: true })}</div>
        </td>
        <td class="num tabular" style="color:${bal >= 0 ? 'var(--positive)' : 'var(--negative)'}">
          ${bal >= 0 ? '+' : ''}${bal.toFixed(1)} u
        </td>
      </tr>
    `;
  }).join('');

  const kpiHtml = `
    <div class="kpi-grid">
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Valor Manufaturado / Mês',
        [
          `Produção fabril::${fmtMoney(ts.industryValue || 0)}/mês`,
          'Origem::Fábricas provinciais e produção artesanal urbana.'
        ]
      )}>
        <span class="kpi-label">Valor Manufaturado / Mês</span>
        <span class="kpi-val tabular">${fmtMoney(ts.industryValue || 0)}</span>
        <div>${fmtTrend(tr.industryValue, { decimals: 1, prefix: '£' })}</div>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Pontuação Industrial',
        [
          `Índice atual::${player.industrialScore}`,
          'Cálculo::Soma ponderada dos níveis fabris e força de trabalho operária.',
          'Uso::Compõe diretamente a posição do país no Ranking Global.'
        ]
      )}>
        <span class="kpi-label">Pontuação Industrial</span>
        <span class="kpi-val tabular">${player.industrialScore}</span>
        <div>${fmtTrend(tr.industrialScore, { decimals: 0 })}</div>
      </button>
    </div>
  `;

  const tableHtml = `
    <table class="data-table">
      <thead>
        <tr><th>Produto Final</th><th class="num">Produzido</th><th class="num">Consumido</th><th class="num">Saldo</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;

  return `
    ${renderCategorySection('Capacidade Industrial', kpiHtml, { sub: 'Toque nos cards para detalhes' })}
    ${renderCategorySection('Manufaturados vs Consumo', tableHtml, {
      sub: `${MANUFACTURED_RESOURCES.length} cadeias produtivas`
    })}
  `;
}

function renderMarketTab(state, uiState) {
  const player = state.countries[state.playerCountryId];
  const gov = GOVERNMENTS[player.government] || GOVERNMENTS.presidential_republic;
  const sub = uiState.marketSubTab === 'external' ? 'external' : 'internal';
  const ts = player.tradeStats || {};
  const tr = player.trends || {};
  const resTr = tr.resources || {};
  const netFiscal = player.monthlyIncome - player.monthlyExpense;

  const switcherHtml = `
    <div class="subnav-switch" role="tablist" aria-label="Tipo de mercado">
      <button class="subnav-btn ${sub === 'internal' ? 'is-active' : ''}" type="button" data-market-sub="internal">Mercado Interno</button>
      <button class="subnav-btn ${sub === 'external' ? 'is-active' : ''}" type="button" data-market-sub="external">Mercado Externo</button>
    </div>
  `;

  if (sub === 'internal') {
    const internalRows = RESOURCES.map((r) => {
      const prod = (ts.produced?.[r.id] || 0).toFixed(1);
      const con = (ts.consumed?.[r.id] || 0).toFixed(1);
      const stk = Math.round(player.stockpile[r.id] || 0);
      const rt = resTr[r.id] || {};
      return `
        <tr>
          <td>${esc(r.short)}</td>
          <td class="num tabular">${prod} u <div>${fmtTrend(rt.prodDelta, { decimals: 2 })}</div></td>
          <td class="num tabular">${con} u <div>${fmtTrend(rt.conDelta, { decimals: 2, invert: true })}</div></td>
          <td class="num tabular">${stk} u <div>${fmtTrend(rt.stkDelta, { decimals: 2 })}</div></td>
        </tr>
      `;
    }).join('');

    const kpiHtml = `
      <div class="kpi-grid">
        <button type="button" class="kpi-box is-interactive" ${infoAttrs(
          'Demanda Interna Mensal',
          [
            `Demanda total::${fmtMoney(ts.demandValue || 0)}`,
            `PIB nacional::${fmtMoney(player.gdp)}`,
            'Representa a procura total de bens pelas classes sociais e indústrias.'
          ]
        )}>
          <span class="kpi-label">Demanda Interna</span>
          <span class="kpi-val tabular">${fmtMoney(ts.demandValue || 0)}</span>
          <div>${fmtTrend(tr.demandValue, { decimals: 1, prefix: '£' })}</div>
        </button>
        <button type="button" class="kpi-box is-interactive" ${infoAttrs(
          'Consumo Efetivo Mensal',
          [
            `Consumo atendido::${fmtMoney(ts.consumptionValue || 0)}`,
            'Parcela da demanda que foi suprida pela produção doméstica ou importações.'
          ]
        )}>
          <span class="kpi-label">Consumo Efetivo</span>
          <span class="kpi-val tabular">${fmtMoney(ts.consumptionValue || 0)}</span>
          <div>${fmtTrend(tr.consumptionValue, { decimals: 1, prefix: '£' })}</div>
        </button>
        <button type="button" class="kpi-box is-interactive" ${infoAttrs(
          'Receita e Despesa Mensal',
          [
            `Receita mensal::+${fmtMoney(player.monthlyIncome)}`,
            `Despesa mensal::-${fmtMoney(player.monthlyExpense)}`,
            'Ajuste alíquotas e alocações abaixo para equilibrar o orçamento.'
          ]
        )}>
          <span class="kpi-label">Receita · Despesa</span>
          <span class="kpi-val tabular">${fmtMoney(player.monthlyIncome)} / ${fmtMoney(player.monthlyExpense)}</span>
        </button>
        <button type="button" class="kpi-box is-interactive" ${infoAttrs(
          'Saldo Fiscal e Tesouro',
          [
            `Saldo mensal::${netFiscal >= 0 ? '+' : ''}${fmtMoney(netFiscal)}`,
            `Tesouro acumulado::${fmtMoney(player.treasury)}`,
            netFiscal >= 0 ? '+ Superávit fiscal.' : '- Déficit fiscal.'
          ]
        )}>
          <span class="kpi-label">Saldo Fiscal · Tesouro</span>
          <span class="kpi-val tabular" style="color:${netFiscal >= 0 ? 'var(--positive)' : 'var(--negative)'}">
            ${netFiscal >= 0 ? '+' : ''}${fmtMoney(netFiscal)} · ${fmtMoney(player.treasury)}
          </span>
          <div>${fmtTrend(tr.treasury, { decimals: 2, prefix: '£', suffix: '/d' })}</div>
        </button>
      </div>
    `;

    const slidersHtml = `
      <div class="slider-grid">
        <div class="slider-field">
          <div class="slider-top">
            <label for="rng-tax">Impostos (${Math.round(gov.taxFloor * 100)}%–${Math.round(gov.taxCeil * 100)}%)</label>
            <span class="tabular">${Math.round(player.taxRate * 100)}%</span>
          </div>
          <input id="rng-tax" type="range" min="${Math.round(gov.taxFloor * 100)}" max="${Math.round(gov.taxCeil * 100)}" value="${Math.round(player.taxRate * 100)}" data-budget="taxRate" />
        </div>
        <div class="slider-field">
          <div class="slider-top">
            <label for="rng-edu">Educação</label>
            <span class="tabular">${Math.round(player.eduSpend * 100)}%</span>
          </div>
          <input id="rng-edu" type="range" min="0" max="100" value="${Math.round(player.eduSpend * 100)}" data-budget="eduSpend" />
        </div>
        <div class="slider-field">
          <div class="slider-top">
            <label for="rng-soc">Saúde e Seguridade</label>
            <span class="tabular">${Math.round(player.socSpend * 100)}%</span>
          </div>
          <input id="rng-soc" type="range" min="0" max="100" value="${Math.round(player.socSpend * 100)}" data-budget="socSpend" />
        </div>
      </div>
    `;

    const tableHtml = `
      <table class="data-table">
        <thead>
          <tr><th>Recurso</th><th class="num">Produzido</th><th class="num">Consumido</th><th class="num">Estoque</th></tr>
        </thead>
        <tbody>${internalRows}</tbody>
      </table>
    `;

    return `
      ${switcherHtml}
      ${renderCategorySection('Contas Domésticas', kpiHtml, { sub: `PIB ${fmtMoney(player.gdp)}` })}
      ${renderCategorySection('Impostos e Alocação Doméstica', slidersHtml, { sub: `Regime ${esc(gov.name)}` })}
      ${renderCategorySection('Fluxo Interno de Mercadorias', tableHtml, { sub: 'Produção, consumo e reserva nacional' })}
    `;
  }

  // External Market
  const marketRows = RESOURCES.map((r) => {
    const m = state.market[r.id];
    const stk = Math.round(player.stockpile[r.id] || 0);
    const rt = resTr[r.id] || {};
    return `
      <tr>
        <td>
          <div>${esc(r.short)}</div>
          <div class="meta-line tabular">Est: ${stk} unid. ${fmtTrend(rt.stkDelta, { decimals: 2, suffix: ' u' })}</div>
        </td>
        <td class="num tabular">
          £${m.price.toFixed(2)}
          <div>${fmtTrend(m.trend, { decimals: 1, suffix: '%' })}</div>
        </td>
        <td class="num">
          <div style="display:inline-flex;gap:4px;">
            <button class="btn btn-sm" data-action="trade-buy" data-res="${r.id}">+25</button>
            <button class="btn btn-sm" data-action="trade-sell" data-res="${r.id}">−25</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  const { ranked, rankById } = computeGlobalRanking(state);
  const pRank = rankById[player.id] || null;
  const mktPriv = getMarketPrestigePrivileges(player, pRank, Math.max(1, ranked.length));
  const impDeltaPct = Math.round((mktPriv.importCostMult - 1) * 100);
  const expDeltaPct = Math.round((mktPriv.exportBonusMult - 1) * 100);
  const infTier = getInfamyTier(player.infamy || 0);

  const extKpiHtml = `
    <div class="kpi-grid">
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Exportações Mensais',
        [
          `Receita externa::+${fmtMoney(ts.exportsValue || 0)}/mês`,
          `Bônus por prestígio::${expDeltaPct >= 0 ? '+' : ''}${expDeltaPct}%`
        ]
      )}>
        <span class="kpi-label">Exportações / Mês</span>
        <span class="kpi-val tabular" style="color:var(--positive);">+${fmtMoney(ts.exportsValue || 0)}</span>
        <div>${fmtTrend(tr.exportsValue, { decimals: 1, prefix: '£' })}</div>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Importações Mensais',
        [
          `Custo externo::-${fmtMoney(ts.importsValue || 0)}/mês`,
          `Variação por prestígio/infâmia::${impDeltaPct >= 0 ? '+' : ''}${impDeltaPct}%`
        ]
      )}>
        <span class="kpi-label">Importações / Mês</span>
        <span class="kpi-val tabular" style="color:var(--negative);">-${fmtMoney(ts.importsValue || 0)}</span>
        <div>${fmtTrend(tr.importsValue, { decimals: 1, prefix: '£', invert: true })}</div>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Balança Comercial',
        [
          `Saldo externo::${(ts.tradeBalance || 0) >= 0 ? '+' : ''}${fmtMoney(ts.tradeBalance || 0)}/mês`,
          (ts.tradeBalance || 0) >= 0 ? '+ Superávit comercial externo.' : '- Déficit comercial externo.'
        ]
      )}>
        <span class="kpi-label">Balança Comercial</span>
        <span class="kpi-val tabular" style="color:${(ts.tradeBalance || 0) >= 0 ? 'var(--positive)' : 'var(--negative)'}">
          ${(ts.tradeBalance || 0) >= 0 ? '+' : ''}${fmtMoney(ts.tradeBalance || 0)}
        </span>
        <div>${fmtTrend(tr.tradeBalance, { decimals: 1, prefix: '£' })}</div>
      </button>
      <button type="button" class="kpi-box is-interactive" ${infoAttrs(
        'Privilégio de Prestígio no Mercado',
        [
          `Ordem de compra global::${mktPriv.priorityPct}% (${esc(mktPriv.label)})`,
          `Desconto/ágio em importações::${impDeltaPct > 0 ? '+' : ''}${impDeltaPct}%`,
          `Bônus em exportações::${expDeltaPct > 0 ? '+' : ''}${expDeltaPct}%`,
          'Países de maior prestígio compram antes quando há escassez mundial.'
        ]
      )}>
        <span class="kpi-label">Privilégio de Prestígio</span>
        <span class="kpi-val tabular">${mktPriv.priorityPct}% · ${esc(mktPriv.label)}</span>
        <span class="meta-line tabular">Imp. ${impDeltaPct > 0 ? '+' : ''}${impDeltaPct}% · Exp. ${expDeltaPct > 0 ? '+' : ''}${expDeltaPct}%</span>
      </button>
    </div>
  `;

  const tariffHtml = `
    <div class="slider-field">
      <div class="slider-top">
        <label for="rng-tariff">Tarifas de Importação / Exportação</label>
        <span class="tabular">${Math.round(player.tariffRate * 100)}%</span>
      </div>
      <input id="rng-tariff" type="range" min="0" max="60" value="${Math.round(player.tariffRate * 100)}" data-budget="tariffRate" />
    </div>
  `;

  const extTableHtml = `
    <table class="data-table">
      <thead>
        <tr><th>Mercadoria</th><th class="num">Cotação Global</th><th class="num">Operação (25 unid.)</th></tr>
      </thead>
      <tbody>${marketRows}</tbody>
    </table>
  `;

  return `
    ${switcherHtml}
    ${
      (player.infamy || 0) >= 25
        ? `<div class="prov-notice-bar"><span class="prov-notice-title" style="color:${infTier.color};">Sanção por Infâmia (${Number(player.infamy).toFixed(1)} · ${esc(infTier.label)})</span><span class="meta-line">Países impõem ágio nas suas importações e reduzem acesso ao mercado global.</span></div>`
        : ''
    }
    ${renderCategorySection('Comércio Exterior', extKpiHtml, { sub: 'Toque nos cards para detalhes' })}
    ${renderCategorySection('Política Tarifária', tariffHtml, { sub: 'Alíquota aduaneira nacional' })}
    ${renderCategorySection('Cotações e Operações Diretas', extTableHtml, { sub: 'Compra/venda imediata de 25 unidades' })}
  `;
}

export function renderNewspaperTab(state, uiState = {}) {
  const monthName = MONTHS_FULL_PT[(state.month || 1) - 1] || 'Janeiro';
  const activeWars = Object.values(state.diplomacy || {}).filter((d) => d.war);
  const { ranked, rankById } = computeGlobalRanking(state);
  const topPowers = ranked.slice(0, 8);
  const sub = uiState.newsSubTab === 'potencias' ? 'potencias' : 'despachos';

  const pageTopHtml = renderPageTop({
    title: 'Gazeta Geopolítica',
    role: 'Despachos internacionais e classificação das maiores potências mundiais',
    metaHtml: `Edição de ${String(state.day || 1).padStart(2, '0')} ${esc(monthName)} ${state.year} · Conflitos ativos: ${activeWars.length}`,
    info: {
      title: 'Sobre a Gazeta',
      lines: [
        'Despachos::Registra guerras, tratados, crises econômicas e marcos históricos globais.',
        'Grandes Potências::Ranking dos 8 países mais influentes em prestígio, indústria, forças e economia.'
      ]
    }
  });

  const subTabsHtml = renderSubTabs(
    'data-news-sub',
    [
      { id: 'despachos', label: `Despachos (${state.chronicle?.length || 0})` },
      { id: 'potencias', label: 'Grandes Potências (Top 8)' }
    ],
    sub,
    'Submenus da Gazeta'
  );

  if (sub === 'potencias') {
    const powersHtml = topPowers
      .map(({ country: c, score }, i) => {
        const ri = rankById[c.id];
        return `
          <tr>
            <td class="tabular">${i + 1}º</td>
            <td>${esc(c.baseName || c.name)} ${renderTierBadge(ri.tierId, ri.tierLabel)}</td>
            <td class="num tabular">${score}</td>
            <td class="num tabular">${c.prestige || 0}</td>
            <td class="num tabular" style="color:${getInfamyTier(c.infamy || 0).color};">${Number(c.infamy || 0).toFixed(0)}</td>
          </tr>
        `;
      })
      .join('');

    return `
      ${pageTopHtml}
      ${subTabsHtml}
      ${renderCategorySection(
        'Maiores Potências do Mundo',
        `<table class="data-table">
          <thead>
            <tr><th>#</th><th>País</th><th class="num">Pts</th><th class="num">Prest.</th><th class="num">Inf.</th></tr>
          </thead>
          <tbody>${powersHtml}</tbody>
        </table>`,
        { sub: 'Ranking global em tempo real' }
      )}
    `;
  }

  const chronicleHtml = [...(state.chronicle || [])]
    .reverse()
    .slice(0, 20)
    .map(
      (ev) => `
      <div class="list-item">
        <div class="list-main">
          <span class="list-title">${esc(ev.title)}</span>
          <span class="list-sub">${esc(ev.detail)}</span>
        </div>
        <span class="meta-line tabular">${String(ev.month).padStart(2, '0')}/${ev.year}</span>
      </div>
    `
    )
    .join('');

  return `
    ${pageTopHtml}
    ${subTabsHtml}
    ${renderCategorySection(
      'Despachos e Relatórios Internacionais',
      `<div class="list-stack">${chronicleHtml || '<p class="meta-line">Sem despachos extraordinários nesta edição.</p>'}</div>`,
      { sub: 'Últimos 20 acontecimentos registrados' }
    )}
  `;
}

export function renderArmyTab(state, uiState = {}) {
  const player = state.countries[state.playerCountryId];
  const gov = GOVERNMENTS[player.government] || GOVERNMENTS.presidential_republic;
  const year = state.year || 1900;
  const owned = state.provinces
    .filter((p) => p && p.ownerId === player.id && p.inTheater !== false)
    .sort((a, b) => (b.isCapital ? 1 : 0) - (a.isCapital ? 1 : 0) || (b.troops || 0) - (a.troops || 0));

  const playerUnits = (state.units || []).filter((u) => u.ownerId === player.id);
  const sub = uiState.armySubTab || 'contingente';
  const domainFilter = uiState.armyDomainFilter || 'all';
  const filteredUnits =
    domainFilter === 'all' ? playerUnits : playerUnits.filter((u) => u.domain === domainFilter);

  const recruitProvIdx =
    owned.some((p) => p.idx === uiState.recruitProvIdx) ? uiState.recruitProvIdx : owned[0]?.idx ?? null;
  const recruitProv = recruitProvIdx !== null ? state.provinces[recruitProvIdx] : null;

  const landCount = playerUnits.filter((u) => u.domain === 'land').length;
  const navalCount = playerUnits.filter((u) => u.domain === 'naval').length;
  const airCount = playerUnits.filter((u) => u.domain === 'air').length;

  const countryResInfo = getCountryReserveInfo(state, player.id);
  const provResInfo = recruitProv ? getProvinceReserveInfo(state, recruitProv.idx) : { availableK: 0, totalReserveK: 0, mobilizedTroops: 0, availableTroops: 0, totalTroops: 0 };
  const activeWars = Object.values(state.diplomacy || {}).filter(
    (d) => d.war && (d.a === player.id || d.b === player.id)
  );
  const supportTargets = playerUnits.filter((candidate) => candidate.domain === 'land' || candidate.domain === 'naval');
  const supportAircraft = playerUnits.filter((candidate) => candidate.domain === 'air');

  const renderSupportOptions = (items, selectedId, emptyLabel) => items.length
    ? items.map((candidate) => `<option value="${esc(candidate.id)}" ${candidate.id === selectedId ? 'selected' : ''}>${esc(candidate.name)} · ${esc(formatUnitStrength(candidate, { compact: true }))}</option>`).join('')
    : `<option value="">${esc(emptyLabel)}</option>`;

  // Destination options for quick dropdown order (own + accessible + war targets)
  const destOptionsList = state.provinces
    .filter((p) => {
      if (!p || p.inTheater === false) return false;
      if (p.ownerId === player.id) return true;
      const rel = state.diplomacy?.[makePairKey(player.id, p.ownerId)];
      return Boolean(rel && (rel.war || rel.militaryAccess || rel.pact === 'alliance' || rel.pact === 'defensive'));
    })
    .sort((a, b) => (a.ownerId === player.id ? 0 : 1) - (b.ownerId === player.id ? 0 : 1) || (a.name || '').localeCompare(b.name || '', 'pt-BR'));

  const milVisionCtx = buildVisionContext(state, player.id);
  const playerBattles = (state.battles || []).filter((b) => isBattleVisible(milVisionCtx, b));
  const activeBattlesHtml = playerBattles
    .map((b) => {
      const atkC = state.countries[b.attacker.leadCountryId];
      const defC = state.countries[b.defender.leadCountryId];
      const domLabel = b.domain === 'naval' ? 'Naval' : b.domain === 'air' ? 'Aérea' : 'Terrestre';
      const atkMor = Math.round(b.attacker.avgMorale ?? 0);
      const defMor = Math.round(b.defender.avgMorale ?? 0);
      const playerUnitInBattle = (state.units || []).find(
        (u) => u.ownerId === player.id && u.battleId === b.id
      );
      return `
        <div class="battle-list-card">
          <div class="battle-list-head">
            <div class="battle-list-title">
              <span>${esc(b.locationName)}</span>
              <span class="unit-status-tag is-combat">Dia ${b.days || 1} · ${domLabel}</span>
              ${b.isOverrun ? '<span class="unit-status-tag is-overrun">Perseguição 0%</span>' : ''}
            </div>
          </div>
          <div class="battle-sides">
            <div class="battle-side ${b.attacker.countryIds.includes(player.id) ? 'is-player' : ''}">
              <div class="battle-side-name">
                <span class="battle-swatch" style="background:${esc(atkC?.color || '#d4a44a')};"></span>
                <span>${esc(atkC?.baseName || b.attacker.leadCountryId)}${b.attacker.countryIds.length > 1 ? ` +${b.attacker.countryIds.length - 1}` : ''}</span>
              </div>
              <div class="battle-side-metrics tabular">
                <span>Total: <strong>${esc(formatUnitStrength({ domain: b.domain, strengthExact: b.attacker.strengthExact }, { compact: true }))}</strong>${(b.attacker.unitCount || 1) > 1 ? ` (${b.attacker.unitCount} un.)` : ''}</span>
                <span class="battle-side-cas">Baixas: -${esc(formatCasualties(b.domain, b.attacker.casualties))}${(b.attacker.lastDayCasualties || 0) > 0 ? ` · -${esc(formatCasualties(b.domain, b.attacker.lastDayCasualties))}/d` : ''}</span>
              </div>
              <div class="unit-stat-row">
                <div class="unit-stat-head"><span>Moral</span><strong style="color:${getUnitMoraleColor(atkMor)};">${atkMor}%</strong></div>
                <div class="unit-stat-track"><div class="unit-stat-fill" style="width:${atkMor}%;background:${getUnitMoraleColor(atkMor)};"></div></div>
              </div>
            </div>
            <div class="battle-side ${b.defender.countryIds.includes(player.id) ? 'is-player' : ''}">
              <div class="battle-side-name">
                <span class="battle-swatch" style="background:${esc(defC?.color || '#60a5fa')};"></span>
                <span>${esc(defC?.baseName || b.defender.leadCountryId)}${b.defender.countryIds.length > 1 ? ` +${b.defender.countryIds.length - 1}` : ''}</span>
              </div>
              <div class="battle-side-metrics tabular">
                <span>Total: <strong>${esc(formatUnitStrength({ domain: b.domain, strengthExact: b.defender.strengthExact }, { compact: true }))}</strong>${(b.defender.unitCount || 1) > 1 ? ` (${b.defender.unitCount} un.)` : ''}</span>
                <span class="battle-side-cas">Baixas: -${esc(formatCasualties(b.domain, b.defender.casualties))}${(b.defender.lastDayCasualties || 0) > 0 ? ` · -${esc(formatCasualties(b.domain, b.defender.lastDayCasualties))}/d` : ''}</span>
              </div>
              <div class="unit-stat-row">
                <div class="unit-stat-head"><span>Moral</span><strong style="color:${getUnitMoraleColor(defMor)};">${defMor}%</strong></div>
                <div class="unit-stat-track"><div class="unit-stat-fill" style="width:${defMor}%;background:${getUnitMoraleColor(defMor)};"></div></div>
              </div>
            </div>
          </div>
          <div class="action-row">
            <button class="btn btn-sm btn-primary" data-action="focus-battle" data-battle="${esc(b.id)}">Ver no Mapa</button>
            ${
              playerUnitInBattle
                ? `<button class="btn btn-sm btn-danger" data-action="retreat-unit" data-unit="${esc(playerUnitInBattle.id)}">Recuar</button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  const unitCardsHtml = filteredUnits
    .map((u) => {
      const dom = UNIT_DOMAINS[u.domain] || UNIT_DOMAINS.land;
      const curProv = state.provinces[u.provIdx];
      const speedKm = getEffectiveUnitSpeed(u.type, year, curProv?.infraLevel || 2);
      const airRange = u.domain === 'air' ? getEffectiveAirRange(u.type, year) : null;
      const visionKm = getUnitVisionRadiusKm(u, year);
      const combatKm = CONTACT_RADIUS_KM[u.domain] || 14;
      const isSelected = Array.isArray(uiState.selectedUnitIds) && uiState.selectedUnitIds.length > 0
        ? uiState.selectedUnitIds.includes(u.id)
        : uiState.selectedUnitId === u.id;
      const morale = Math.round(u.morale ?? 100);
      const morColor = getUnitMoraleColor(morale);
      const strPct = getUnitStrengthPct(u);
      const effPct = Math.round(getMoraleOffenseMult(u.morale ?? 100, u.maxMorale || 100) * 100);
      const recovering = isUnitRecovering(u, state);
      const activeBattle = u.battleId ? (state.battles || []).find((b) => b.id === u.battleId) : null;
      const cardStateClass = u.battleId ? 'is-combat' : u.retreating ? 'is-retreat' : '';
      const statusTag = u.battleId
        ? `<span class="unit-status-tag is-combat">Em Combate</span>`
        : u.evacuating
          ? `<span class="unit-status-tag is-retreat">Retorno Pós-Guerra${u.embarked ? ' · Embarcada' : ''}</span>`
          : u.retreating
            ? `<span class="unit-status-tag is-retreat">Em Retirada</span>`
            : u.embarked
              ? `<span class="unit-status-tag is-naval">Embarcada</span>`
              : morale <= 0
                ? `<span class="unit-status-tag is-retreat">Moral 0%</span>`
                : recovering
                  ? `<span class="unit-status-tag is-recover">Recuperando</span>`
                  : '';
      const pctDone =
        u.moving && u.totalKm > 0 ? Math.max(2, Math.min(99, Math.round(((u.totalKm - (u.remainingKm || 0)) / u.totalKm) * 100))) : 0;

      const filteredDests = destOptionsList
        .filter((dp) => dp.idx !== u.provIdx && (u.domain !== 'naval' || isProvinceNavigableCoastal(dp.idx)))
        .slice(0, 60)
        .map(
          (dp) =>
            `<option value="${dp.idx}">${esc(dp.name || dp.id)}${dp.ownerId !== player.id ? ` [${esc(state.countries[dp.ownerId]?.baseName || dp.ownerId)}]` : ''}${isProvinceNavigableCoastal(dp.idx) ? ' (Porto)' : ''}</option>`
        )
        .join('');

      let actionBlock = '';
      if (u.battleId) {
        actionBlock = `
          <div class="unit-route-box is-combat">
            <div style="display:flex;justify-content:space-between;font-size:12px;gap:6px;">
              <span>Em combate em <strong>${esc(activeBattle?.locationName || curProv?.name || 'Frente')}</strong></span>
              <span class="tabular" style="color:#fca5a5;font-weight:700;">Dia ${activeBattle?.days || 1}</span>
            </div>
            ${u.resumeOrder?.destName ? `<div class="meta-line" style="color:#fde68a;">Ao vencer, continua marcha → ${esc(u.resumeOrder.destName)}</div>` : ''}
            <div class="action-row">
              <button class="btn btn-sm btn-primary" data-action="focus-battle" data-battle="${esc(u.battleId)}">Ver Batalha</button>
              <button class="btn btn-sm btn-danger" data-action="retreat-unit" data-unit="${esc(u.id)}">Recuar</button>
            </div>
          </div>
        `;
      } else if (u.evacuating) {
        actionBlock = `
          <div class="unit-route-box is-retreat">
            <div style="display:flex;justify-content:space-between;font-size:12px;gap:6px;">
              <span>Retorno pós-guerra → <strong>${esc(u.destName || 'Território próprio')}</strong></span>
              <span class="tabular" style="color:#fca5a5;font-weight:700;">${u.etaDays || 1} dia(s) · ${Number(u.remainingKm || 0).toLocaleString('pt-BR')} km</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pctDone}%;background:${u.embarked ? '#38bdf8' : '#f87171'};"></div>
            </div>
            <div class="meta-line" style="color:#bae6fd;">
              ${u.embarked ? 'Navegando em embarcação de transporte de volta ao território próprio.' : 'Marchando de volta ao território próprio após tratado de paz.'}
            </div>
          </div>
        `;
      } else if (u.retreating) {
        actionBlock = `
          <div class="unit-route-box is-retreat">
            <div style="display:flex;justify-content:space-between;font-size:12px;gap:6px;">
              <span>Em retirada → <strong>${esc(u.destName || 'Território próprio')}</strong></span>
              <span class="tabular" style="color:#fca5a5;font-weight:700;">${u.etaDays || 1} dia(s) · ${Number(u.remainingKm || 0).toLocaleString('pt-BR')} km</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pctDone}%;background:#f87171;"></div>
            </div>
            <div class="meta-line" style="color:#fed7aa;">
              Recuo automático até província própria para recompor tropas e moral. Vulnerável se interceptada.
            </div>
          </div>
        `;
      } else if (u.moving) {
        actionBlock = `
          <div class="unit-route-box">
            <div style="display:flex;justify-content:space-between;font-size:12px;">
              <span>Em trânsito: <strong>${esc(u.originName || '')}</strong> → <strong>${esc(u.destName || '')}</strong></span>
              <span class="tabular" style="color:${dom.color};font-weight:700;">${u.etaDays} dia(s) · ${Number(u.remainingKm || 0).toLocaleString('pt-BR')} km</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pctDone}%;background:${dom.color};"></div>
            </div>
            <div class="action-row">
              <button class="btn btn-sm btn-primary" data-action="order-move-map" data-unit="${esc(u.id)}">Redirecionar</button>
              <button class="btn btn-sm btn-danger" data-action="cancel-unit-move" data-unit="${esc(u.id)}">Cancelar Ordem</button>
            </div>
          </div>
        `;
      } else {
        actionBlock = `
          <div class="unit-order-row">
            <button class="btn btn-sm btn-primary" data-action="order-move-map" data-unit="${esc(u.id)}">Mover no Mapa</button>
            <select class="select-control unit-dest-select" id="sel-dest-${esc(u.id)}" aria-label="Destino de ${esc(u.name)}">
              ${filteredDests || '<option value="">Sem destinos válidos</option>'}
            </select>
            <button class="btn btn-sm" data-action="move-unit-select" data-unit="${esc(u.id)}">Enviar</button>
          </div>
        `;
      }

      const uStats = computeUnitStats(u, year);
      const formLabel = formatFormationLabel(u, year);
      const combinedBonus = uStats.combinedBonus || {};
      const hpPct = uStats.maxHp > 0 ? Math.max(0, Math.min(100, Math.round((uStats.hp / uStats.maxHp) * 100))) : 100;
      const canManageForm = !u.battleId && !u.retreating && !u.evacuating;
      const mergePeers = canManageForm
        ? playerUnits.filter(
            (o) =>
              o.id !== u.id &&
              o.domain === u.domain &&
              o.provIdx === u.provIdx &&
              !o.battleId &&
              !o.retreating &&
              !o.evacuating &&
              Boolean(o.embarked) === Boolean(u.embarked)
          )
        : [];
      const mergeIdsStr = mergePeers.length > 0 ? [u.id, ...mergePeers.map((o) => o.id)].join(',') : '';
      const compEntries = Object.entries(u.composition || { [u.type]: u.strengthExact || u.strength }).filter(([, v]) => Number(v || 0) > 0.01);
      const canSplit = canManageForm && (
        compEntries.length > 1 ||
        (u.domain === 'land' ? (u.strengthExact || u.strength) >= Math.max(0.5, getUnitBatchSize(u.type)) : (u.strengthExact || u.strength) >= 2)
      );
      const assignedSupportAir = supportAircraft.filter((candidate) => candidate.supportTargetId === u.id);
      const assignedTarget = u.domain === 'air' && u.supportTargetId
        ? supportTargets.find((candidate) => candidate.id === u.supportTargetId)
        : null;
      const supportBlock = u.domain === 'air'
        ? `<div class="air-support-box ${assignedTarget ? 'is-assigned' : ''}">
            <div class="air-support-title"><strong>✈ Apoio aéreo separado</strong><span class="meta-line">1 aeronave → 1 alvo</span></div>
            <div class="air-support-controls">
              <select class="select-control" id="sel-air-target-${esc(u.id)}" aria-label="Unidade apoiada por ${esc(u.name)}">
                <option value="">Selecionar unidade terrestre/naval</option>
                ${renderSupportOptions(supportTargets, u.supportTargetId, 'Nenhum alvo elegível')}
              </select>
              <button class="btn btn-sm btn-primary" data-action="assign-air-support" data-air="${esc(u.id)}">Alocar</button>
              ${assignedTarget ? `<button class="btn btn-sm btn-danger" data-action="clear-air-support" data-air="${esc(u.id)}">Desalocar</button>` : ''}
            </div>
            <div class="meta-line">${assignedTarget ? `Alocada a ${esc(assignedTarget.name)}. Não é unificada; só fornece CAS/interceptação quando houver alcance.` : 'Escolha uma unidade para direcionar o apoio estratégico desta aeronave.'}</div>
          </div>`
        : `<div class="air-support-box ${assignedSupportAir.length ? 'is-assigned' : ''}">
            <div class="air-support-title"><strong>✈ Suporte aéreo alocado</strong><span class="meta-line">${assignedSupportAir.length} aeronave(s)</span></div>
            <div class="air-support-controls">
              <select class="select-control" id="sel-air-for-${esc(u.id)}" aria-label="Aeronave para apoiar ${esc(u.name)}">
                <option value="">Selecionar aeronave</option>
                ${renderSupportOptions(supportAircraft.filter((candidate) => !candidate.supportTargetId || candidate.supportTargetId === u.id), '', 'Nenhuma aeronave disponível')}
              </select>
              <button class="btn btn-sm" data-action="assign-air-support" data-target="${esc(u.id)}">Alocar aeronave</button>
            </div>
            ${assignedSupportAir.length ? `<div class="meta-line">${assignedSupportAir.map((air) => `${esc(air.name)} · ${esc(formatUnitStrength(air, { compact: true }))}`).join(' · ')}</div>` : '<div class="meta-line">A unidade continua independente; a aeronave atua como suporte, não como fusão de formação.</div>'}
          </div>`;

      return `
        <div class="unit-card ${isSelected ? 'is-selected' : ''} ${cardStateClass}">
          <div class="unit-card-head">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;">
              <span class="unit-svg-box" style="border-color:${dom.color};color:${dom.color};">
                <img class="unit-mini-img" src="${esc(getUnitSpriteAssetUrl(u.type, year))}" alt="${esc(u.name)}" loading="lazy" />
              </span>
              <div class="list-main">
                <span class="list-title">${esc(u.name)} · <span class="tabular">${esc(formatUnitStrength(u, { compact: true }))}</span>${strPct < 100 ? ` <span class="meta-line tabular">(${strPct}%)</span>` : ''} ${statusTag}${combinedBonus.damagePct > 0 ? ` <span class="unit-status-tag is-combined">+${combinedBonus.damagePct}% Dano</span>` : ''}</span>
                <span class="list-sub">
                  <strong style="color:${dom.color};">${esc(dom.label)}</strong> · ${esc(curProv?.name || u.originName || (u.atSea ? 'Alto-mar' : 'Em trânsito'))} · ${speedKm.toLocaleString('pt-BR')} km/d${airRange ? ` · Voo ${airRange.toLocaleString('pt-BR')} km` : ''}
                </span>
                ${formLabel ? `<span class="meta-line unit-form-line">${esc(formLabel)}</span>` : ''}
              </div>
            </div>
            <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
              ${renderInfoIconBtn(
                `${u.name} · Ficha Técnica`,
                [
                  `Tipo / Era::${getUnitDisplayName(u.type, year)} (${getUnitEraSpec(u.type, year).eraLabel})`,
                  `Posição atual::${u.atSea ? u.originName || 'Alto-mar' : curProv?.name || u.originName || 'Em trânsito'}`,
                  `Província de origem::${state.provinces[u.originProvIdx ?? u.provIdx]?.name || '—'}`,
                  `Coordenadas::${fmtCoords([u.lon, u.lat])}`,
                  `Velocidade / Visão::${speedKm.toLocaleString('pt-BR')} km/d · Visão ${visionKm} km · Combate ${combatKm} km`,
                  combinedBonus.damagePct > 0
                    ? `+ Sinergia tática::+${combinedBonus.damagePct}% Dano · +${combinedBonus.efficiencyPct}% Efic.`
                    : ''
                ],
                formLabel || `${dom.label}`
              )}
              <button class="btn btn-sm" data-action="locate-unit" data-unit="${esc(u.id)}">Mapa</button>
            </div>
          </div>

          <div class="unit-combat-stats tabular">
            <span><strong>Dano</strong> ${uStats.attack}</span>
            <span><strong>Defesa</strong> ${uStats.defense}</span>
            <span><strong>Vida</strong> ${uStats.hp}/${uStats.maxHp}</span>
          </div>

          <div class="unit-stat-bars">
            <div class="unit-stat-row">
              <div class="unit-stat-head">
                <span>Vida / Efetivo</span>
                <strong class="tabular">${hpPct}%</strong>
              </div>
              <div class="unit-stat-track">
                <div class="unit-stat-fill" style="width:${hpPct}%;background:${dom.color};"></div>
              </div>
            </div>
            <div class="unit-stat-row">
              <div class="unit-stat-head">
                <span>Moral · Efic. ${Math.round(effPct * (combinedBonus.efficiencyMult || 1))}%</span>
                <strong class="tabular" style="color:${morColor};">${morale}%</strong>
              </div>
              <div class="unit-stat-track">
                <div class="unit-stat-fill" style="width:${morale}%;background:${morColor};"></div>
              </div>
            </div>
          </div>

          ${actionBlock}

          ${supportBlock}

          ${
            canManageForm
              ? `
            <div class="unit-form-actions">
              ${
                mergePeers.length > 0
                  ? `<button class="btn btn-sm" type="button" data-action="merge-units-here" data-unit-ids="${esc(mergeIdsStr)}" title="Unir com ${mergePeers.length} unidade(s) do mesmo domínio nesta província">Unir (+${mergePeers.length})</button>`
                  : ''
              }
              <button class="btn btn-sm" type="button" data-action="split-unit" data-unit="${esc(u.id)}" ${canSplit ? '' : 'disabled'} title="${compEntries.length > 1 ? 'Separar menor subtipo da formação' : 'Dividir efetivo ao meio'}">${compEntries.length > 1 ? 'Desunir Subtipo' : 'Dividir ½'}</button>
              <button class="btn btn-sm btn-danger" type="button" data-action="disband-unit" data-unit="${esc(u.id)}" title="Dissolver e devolver reservistas à província de origem">Dissolver</button>
            </div>
          `
              : ''
          }
        </div>
      `;
    })
    .join('');

  const playerQueue = (state.recruitmentQueue || []).filter((q) => q && q.ownerId === player.id);
  const queueByProv = new Map();
  for (const q of playerQueue) {
    queueByProv.set(q.provIdx, (queueByProv.get(q.provIdx) || 0) + 1);
  }
  const pickerOpen = Boolean(uiState.recruitPickerOpen);
  const pickerSearch = String(uiState.recruitProvSearch || '');
  const pickerNeedle = pickerSearch.trim().toLowerCase();
  const recruitProvHasPort = recruitProv ? isProvinceNavigableCoastal(recruitProv.idx) : false;
  const recruitProvBarracks = recruitProv?.barracksLevel || 0;
  const recruitProvPortLvl = recruitProv?.portLevel || 0;
  const recruitProvQueueCount = recruitProv ? (queueByProv.get(recruitProv.idx) || 0) : 0;

  let pickerMatchCount = 0;
  const recruitPickerOptsHtml = owned
    .map((p) => {
      const hasPort = isProvinceNavigableCoastal(p.idx);
      const pr = getProvinceReserveInfo(state, p.idx);
      const qCount = queueByProv.get(p.idx) || 0;
      const bLvl = p.barracksLevel || 0;
      const pLvl = p.portLevel || 0;
      const searchKey = `${p.name || ''} ${p.id || ''} ${hasPort ? 'porto litoral naval' : ''} ${bLvl > 0 ? 'quartel' : ''} ${p.isCapital ? 'capital' : ''}`.toLowerCase();
      const isHidden = pickerNeedle && !searchKey.includes(pickerNeedle);
      if (!isHidden) pickerMatchCount += 1;
      const isSel = p.idx === recruitProvIdx;
      return `
        <button
          type="button"
          class="custom-picker-opt${isSel ? ' is-selected' : ''}"
          role="option"
          aria-selected="${isSel}"
          data-action="pick-recruit-prov"
          data-prov="${p.idx}"
          data-search="${esc(searchKey)}"
          ${isHidden ? 'hidden' : ''}
        >
          <span class="custom-picker-opt-main">
            ${p.isCapital ? '<span class="custom-picker-star" title="Capital">★</span>' : ''}
            <span class="custom-picker-name">${esc(p.name)}</span>
            ${bLvl > 0 ? `<span class="custom-picker-badge is-barracks">Q${bLvl}</span>` : '<span class="custom-picker-badge is-missing">Sem Q</span>'}
            ${hasPort ? `<span class="custom-picker-badge is-port">${pLvl > 0 ? `P${pLvl}` : 'Porto'}</span>` : ''}
            ${qCount > 0 ? `<span class="custom-picker-badge is-queue">${qCount} recrut.</span>` : ''}
          </span>
          <span class="custom-picker-res tabular">${pr.availableTroops.toLocaleString('pt-BR')} res.</span>
        </button>
      `;
    })
    .join('');

  const recruitmentQueueHtml = playerQueue
    .map((q) => {
      const dom = UNIT_DOMAINS[q.domain] || UNIT_DOMAINS.land;
      const totalDays = Math.max(1, Number(q.totalDays) || 1);
      const remDays = Math.max(0, Number(q.remainingDays) || 0);
      const pct = Math.max(3, Math.min(100, Math.round(((totalDays - remDays) / totalDays) * 100)));
      const qtyTxt = q.domain === 'land'
        ? `+${Math.round(Number(q.totalStrength || 0) * 1000).toLocaleString('pt-BR')} sold.`
        : `+${Math.round(Number(q.totalStrength || 0))} ${q.unitType === 'submarine' ? 'sub.' : q.domain === 'naval' ? 'nav.' : 'av.'}`;
      return `
        <div class="recruit-queue-card${q.paused ? ' is-paused' : ''}">
          <div class="recruit-queue-head">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;">
              <span class="unit-svg-box" style="border-color:${dom.color};color:${dom.color};">
                <img class="unit-mini-img" src="${esc(getUnitSpriteAssetUrl(q.unitType, year))}" alt="${esc(q.unitName)}" loading="lazy" />
              </span>
              <div class="list-main">
                <span class="list-title">
                  ${q.batchCount}× ${esc(q.unitName)}
                  <span class="recruit-queue-qty tabular">${esc(qtyTxt)}</span>
                </span>
                <span class="meta-line">
                  <strong style="color:${dom.color};">${esc(dom.label)}</strong> · ${esc(q.provName)} ·
                  ${q.paused ? '<span class="recruit-queue-paused">Pausado (ocupada)</span>' : `<strong class="tabular">${remDays} d</strong> restante${remDays === 1 ? '' : 's'} (de ${totalDays} d)`}
                </span>
              </div>
            </div>
            <button
              type="button"
              class="btn btn-sm btn-danger"
              data-action="cancel-recruit"
              data-queue="${esc(q.id)}"
              title="Cancelar e estornar 80% do ouro/materiais e liberar reservistas"
            >Cancelar</button>
          </div>
          <div class="recruit-queue-bar" aria-label="Progresso de recrutamento: ${pct}%">
            <div class="recruit-queue-fill${q.paused ? ' is-paused' : ''}" style="width:${pct}%;background:${q.paused ? '#f59e0b' : dom.color};"></div>
          </div>
        </div>
      `;
    })
    .join('');

  const milEra = getMilitaryEra(year);
  const nextUnlock = getNextEraUnlockInfo(year);
  const availableTypes = UNIT_TYPES.filter((ut) => isUnitUnlocked(ut.id, year));
  const lockedTypes = UNIT_TYPES.filter((ut) => !isUnitUnlocked(ut.id, year));

  const renderRecruitRow = (ut, locked) => {
    const dom = UNIT_DOMAINS[ut.domain];
    const spec = getUnitEraSpec(ut.id, locked ? ut.unlockYear : year);
    const navalBlocked = !locked && ut.domain === 'naval' && recruitProv && (!isProvinceNavigableCoastal(recruitProv.idx) || recruitProvPortLvl < 1);
    const barracksBlocked = !locked && ut.domain !== 'naval' && recruitProv && recruitProvBarracks < 1;
    const facilityBlocked = navalBlocked || barracksBlocked;
    const speedKm = getEffectiveUnitSpeed(ut.id, locked ? ut.unlockYear : year, recruitProv?.infraLevel || 2);
    const rangeTxt = ut.domain === 'air' ? ` · Alc. ${getEffectiveAirRange(ut.id, locked ? ut.unlockYear : year)} km` : '';
    const batch = getUnitBatchSize(ut.id);
    const resCostK = getUnitReserveCostK(ut.id, batch);
    const batchTxt = ut.domain === 'land'
      ? `${Math.round(batch * 1000).toLocaleString('pt-BR')} sold.`
      : `${batch}${ut.id === 'submarine' ? ' sub.' : ut.domain === 'naval' ? ' nav.' : ' av.'}`;
    const maxByProv = !locked && recruitProv && !facilityBlocked && resCostK > 0
      ? Math.floor((provResInfo.availableK + 1e-6) / resCostK)
      : 0;
    const facLvlForDays = ut.domain === 'naval' ? Math.max(1, recruitProvPortLvl) : Math.max(1, recruitProvBarracks);
    const estDays = !locked ? getUnitRecruitDays(ut.id, 1, recruitProv?.infraLevel || 2, facLvlForDays) : null;
    const iconColor = locked ? '#64748B' : dom.color;
    return `
      <div class="list-item ${locked ? 'is-era-locked' : ''}" style="flex-direction:column;align-items:stretch;gap:6px;">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <span class="unit-svg-box${locked ? ' is-locked-img' : ''}" style="border-color:${iconColor};color:${iconColor};">
              <img class="unit-mini-img" src="${esc(getUnitSpriteAssetUrl(ut.id, locked ? ut.unlockYear : year))}" alt="${esc(spec.name)}" loading="lazy" />
            </span>
            <div class="list-main">
              <span class="list-title">${esc(spec.name)} <span class="meta-line">· ${esc(dom.label)} · Lote ${batchTxt}${estDays ? ` · ~${estDays} d` : ''}</span></span>
              <span class="meta-line tabular">Dano ${Math.round(spec.attack)} · Def ${Math.round(spec.defense)} · Vida ${ut.hpPerBatch || 100} · ${speedKm} km/d${rangeTxt}</span>
              <span class="meta-line tabular">${locked ? `Desbloqueio em ${ut.unlockYear}` : `£${ut.cost} · ${ut.armaments} unid. Arm. · ${ut.steel} unid. Aço · Res. prov.: ${Math.round(resCostK * 1000).toLocaleString('pt-BR')}`}</span>
            </div>
          </div>
          ${locked ? `<button class="btn btn-sm" disabled>Ano ${ut.unlockYear}</button>` : ''}
        </div>
        ${
          !locked
            ? `
          <div class="recruit-action-strip">
            <button class="btn btn-sm btn-primary" data-action="recruit-unit" data-unit-type="${ut.id}" data-count="1" ${facilityBlocked || maxByProv < 1 ? 'disabled' : ''}>1×</button>
            <button class="btn btn-sm" data-action="recruit-unit" data-unit-type="${ut.id}" data-count="4" ${facilityBlocked || maxByProv < 1 ? 'disabled' : ''} title="Recrutar até 4 lotes nesta província">4×</button>
            <button class="btn btn-sm" data-action="recruit-unit" data-unit-type="${ut.id}" data-count="max" ${facilityBlocked || maxByProv < 1 ? 'disabled' : ''} title="Mobilizar o máximo disponível nesta província (${maxByProv} lote(s))">Máx (${maxByProv})</button>
            <button class="btn btn-sm" data-action="mass-recruit" data-unit-type="${ut.id}" title="Recrutar em massa em cada província com ${ut.domain === 'naval' ? 'Porto' : 'Quartel'}">Em Massa (País)</button>
          </div>
        `
            : ''
        }
      </div>
    `;
  };

  const recruitCardsHtml = availableTypes.map((ut) => renderRecruitRow(ut, false)).join('');
  const lockedCardsHtml = lockedTypes.map((ut) => renderRecruitRow(ut, true)).join('');

  const nextUnlockLine = nextUnlock
    ? ` · Próx. evolução: <strong class="tabular">${nextUnlock.year}</strong> (${esc(nextUnlock.items.map((i) => i.name).slice(0, 2).join(', '))}${nextUnlock.items.length > 2 ? '…' : ''})`
    : ' · Tecnologia militar máxima';

  const tr = player.trends || {};
  const armTrend = tr.resources?.armaments?.stkDelta || 0;

  const pageTopHtml = renderPageTop({
    title: 'Forças Armadas',
    role: 'Comando de tropas, batalhas ativas, recrutamento e orçamento de defesa',
    metaHtml: `${esc(player.name)} · Poder ${player.militaryPower} · T ${landCount} · N ${navalCount} · A ${airCount} · Guerras ${activeWars.length}`,
    info: {
      title: `Era Militar: ${milEra.label} (${year})`,
      lines: [
        `Doutrina atual::${milEra.subtitle}`,
        nextUnlock
          ? `Próxima evolução (${nextUnlock.year})::${nextUnlock.items.map((i) => i.name).slice(0, 3).join(', ')}`
          : '+ Tecnologia militar máxima desbloqueada.',
        `Bônus de regime::+${Math.round(gov.militaryBonus * 100)}% em poder militar`
      ]
    }
  });

  const tabsHtml = renderSubTabs(
    'data-army-sub',
    [
      { id: 'contingente', label: `Contingente (${playerUnits.length})` },
      { id: 'batalhas', label: `Batalhas${playerBattles.length > 0 ? ` (${playerBattles.length})` : ''}` },
      { id: 'recrutamento', label: `Recrutamento${playerQueue.length > 0 ? ` (${playerQueue.length})` : ''}` },
      { id: 'estatisticas', label: 'Orçamento' }
    ],
    sub,
    'Submenus das Forças Armadas'
  );

  if (sub === 'batalhas') {
    return `
      ${pageTopHtml}
      ${tabsHtml}
      ${renderCategorySection(
        'Frentes de Combate Visíveis',
        playerBattles.length > 0
          ? `<div class="list-stack" style="gap:8px;">${activeBattlesHtml}</div>`
          : `<div class="prov-notice-bar"><span class="prov-notice-title">Nenhuma batalha em andamento</span><span class="meta-line">Quando suas forças ou aliados entrarem em contato com tropas inimigas, os confrontos aparecerão aqui.</span></div>`,
        { sub: `${playerBattles.length} combate(s) visível(is) · ${activeWars.length} guerra(s) ativa(s)` }
      )}
    `;
  }

  if (sub === 'recrutamento') {
    const pickerHtml = `
      <div style="display:flex;flex-direction:column;gap:8px;">
        <div class="custom-picker${pickerOpen ? ' is-open' : ''}">
          <button
            type="button"
            class="custom-picker-trigger"
            data-action="toggle-recruit-picker"
            aria-haspopup="listbox"
            aria-expanded="${pickerOpen}"
          >
            <span class="custom-picker-opt-main">
              ${recruitProv?.isCapital ? '<span class="custom-picker-star">★</span>' : ''}
              <span class="custom-picker-name">${esc(recruitProv?.name || 'Selecionar província')}</span>
              ${recruitProvHasPort ? '<span class="custom-picker-badge is-port">Porto</span>' : ''}
              ${recruitProvQueueCount > 0 ? `<span class="custom-picker-badge is-queue">${recruitProvQueueCount} recrut.</span>` : ''}
            </span>
            <span class="custom-picker-right">
              ${recruitProv ? `<span class="custom-picker-res tabular">${provResInfo.availableTroops.toLocaleString('pt-BR')} res.</span>` : ''}
              <svg class="custom-picker-chev" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
          </button>
          ${
            pickerOpen
              ? `
            <div class="custom-picker-drawer" role="listbox" aria-label="Escolher província de mobilização">
              <input
                id="inp-recruit-prov-search"
                class="input-control custom-picker-search"
                type="search"
                placeholder="Buscar província, porto ou capital..."
                autocomplete="off"
                value="${esc(pickerSearch)}"
              />
              <div class="custom-picker-list">
                ${recruitPickerOptsHtml}
                <div class="custom-picker-empty" ${pickerMatchCount > 0 ? 'hidden' : ''}>Nenhuma província encontrada.</div>
              </div>
            </div>
          `
              : ''
          }
        </div>
        ${
          recruitProv
            ? `<div class="meta-line tabular">Reservistas em <strong>${esc(recruitProv.name)}</strong>: <strong>${provResInfo.availableTroops.toLocaleString('pt-BR')}</strong> disp. / ${provResInfo.totalTroops.toLocaleString('pt-BR')} total (${provResInfo.mobilizedTroops.toLocaleString('pt-BR')} mobilizados/na fila)</div>`
            : ''
        }
        ${
          recruitProv && recruitProvBarracks < 1
            ? `<div class="prov-notice-bar is-warn-bar">
                <span class="prov-notice-title">Sem Quartel em ${esc(recruitProv.name)}</span>
                <span class="meta-line">O recrutamento terrestre/aéreo exige um Quartel (Nv. 1+).</span>
                <button type="button" class="btn btn-sm btn-primary" style="margin-top:6px;" data-open-infra="quarteis">Abrir Infraestrutura · Quartéis</button>
              </div>`
            : ''
        }
        ${
          recruitProv && recruitProvHasPort && recruitProvPortLvl < 1
            ? `<div class="prov-notice-bar">
                <span class="prov-notice-title">Sem Porto / Estaleiro em ${esc(recruitProv.name)}</span>
                <span class="meta-line">A produção naval exige um Porto (Nv. 1+).</span>
                <button type="button" class="btn btn-sm" style="margin-top:6px;" data-open-infra="portos">Abrir Infraestrutura · Portos</button>
              </div>`
            : ''
        }
      </div>
    `;

    return `
      ${pageTopHtml}
      ${tabsHtml}
      <div class="era-mil-strip">
        <strong>Era ${esc(milEra.label)} (${year})</strong> · ${esc(milEra.subtitle)}${nextUnlockLine}
      </div>
      ${
        playerQueue.length > 0
          ? renderCategorySection(`Fila de Recrutamento (${playerQueue.length})`, `<div class="recruit-queue-list">${recruitmentQueueHtml}</div>`, {
              sub: 'Formação em andamento'
            })
          : ''
      }
      ${renderCategorySection('Base de Mobilização', pickerHtml, { sub: 'Província de recrutamento' })}
      ${renderCategorySection(
        `Unidades Disponíveis (${availableTypes.length})`,
        `<div class="list-stack">${recruitCardsHtml}</div>
         ${
           lockedCardsHtml
             ? `<details class="compact-disclosure" style="margin-top:10px;">
                  <summary>Bloqueadas por Época (${lockedTypes.length})</summary>
                  <div class="list-stack" style="margin-top:8px;">${lockedCardsHtml}</div>
                </details>`
             : ''
         }`,
        { sub: 'Recrutamento individual ou em massa' }
      )}
    `;
  }

  if (sub === 'estatisticas') {
    const kpiHtml = `
      <div class="kpi-grid">
        <button type="button" class="kpi-box is-interactive" ${infoAttrs(
          'Forças em Campo',
          [
            `Terrestres::${landCount} unidade(s)`,
            `Navais::${navalCount} esquadra(s)`,
            `Aéreas::${airCount} esquadrilha(s)`
          ]
        )}>
          <span class="kpi-label">Forças em Campo (T / N / A)</span>
          <span class="kpi-val tabular">${landCount} · ${navalCount} · ${airCount}</span>
        </button>
        <button type="button" class="kpi-box is-interactive" ${infoAttrs(
          'Reservistas Disponíveis',
          [
            `Disponíveis agora::${countryResInfo.availableTroops.toLocaleString('pt-BR')} homens`,
            `Total de reserva nacional::${countryResInfo.totalTroops.toLocaleString('pt-BR')} homens`,
            `Províncias elegíveis::${countryResInfo.eligibleProvs}`
          ]
        )}>
          <span class="kpi-label">Reservistas Disp. (País)</span>
          <span class="kpi-val tabular">${countryResInfo.availableTroops.toLocaleString('pt-BR')}</span>
          <span class="meta-line tabular">Total ${countryResInfo.totalTroops.toLocaleString('pt-BR')} · ${countryResInfo.eligibleProvs} prov.</span>
        </button>
        <button type="button" class="kpi-box is-interactive" ${infoAttrs(
          'Poder Militar Total',
          [
            `Poder calculado::${player.militaryPower}`,
            `Bônus de regime::+${Math.round(gov.militaryBonus * 100)}%`,
            'Peso::Influencia dissuasão diplomática e Ranking Global.'
          ]
        )}>
          <span class="kpi-label">Poder Militar Total</span>
          <span class="kpi-val tabular">${player.militaryPower}</span>
          <div>${fmtTrend(tr.militaryPower, { decimals: 0 })}</div>
        </button>
        <button type="button" class="kpi-box is-interactive" ${infoAttrs(
          'Estoques Estratégicos',
          [
            `Armamentos::${Math.round(player.stockpile.armaments || 0)} unid.`,
            `Aço::${Math.round(player.stockpile.steel || 0)} unid.`,
            'Consumo::Necessários para recrutar e repor unidades em combate.'
          ]
        )}>
          <span class="kpi-label">Armamentos · Aço</span>
          <span class="kpi-val tabular">${Math.round(player.stockpile.armaments || 0)} · ${Math.round(player.stockpile.steel || 0)} unid.</span>
          <div>${fmtTrend(armTrend, { decimals: 2, suffix: ' u' })}</div>
        </button>
      </div>
    `;

    const budgetHtml = `
      <div class="slider-field">
        <div class="slider-top">
          <label for="rng-mil">Orçamento das Forças Armadas</label>
          <span class="tabular">${Math.round(player.milSpend * 100)}%</span>
        </div>
        <input id="rng-mil" type="range" min="0" max="100" value="${Math.round(player.milSpend * 100)}" data-budget="milSpend" />
      </div>
    `;

    return `
      ${pageTopHtml}
      ${tabsHtml}
      <div class="era-mil-strip">
        <strong>Era ${esc(milEra.label)} (${year})</strong> · ${esc(milEra.subtitle)}${nextUnlockLine}
      </div>
      ${renderCategorySection('Capacidade e Reservas', kpiHtml, { sub: 'Toque nos cards para detalhes' })}
      ${renderCategorySection('Orçamento Militar', budgetHtml, { sub: 'Define prontidão e custo diário das tropas' })}
    `;
  }

  const filterAndCardsHtml = `
    <div class="domain-tabs" role="tablist" aria-label="Filtrar domínio militar">
      <button class="subnav-btn ${domainFilter === 'all' ? 'is-active' : ''}" type="button" data-army-domain="all">Todas (${playerUnits.length})</button>
      <button class="subnav-btn ${domainFilter === 'land' ? 'is-active' : ''}" type="button" data-army-domain="land">Terrestre (${landCount})</button>
      <button class="subnav-btn ${domainFilter === 'naval' ? 'is-active' : ''}" type="button" data-army-domain="naval">Naval (${navalCount})</button>
      <button class="subnav-btn ${domainFilter === 'air' ? 'is-active' : ''}" type="button" data-army-domain="air">Aérea (${airCount})</button>
    </div>
    <div class="list-stack" style="gap:10px;margin-top:10px;">
      ${unitCardsHtml || '<p class="meta-line">Nenhuma unidade ativa neste domínio.</p>'}
    </div>
  `;

  return `
    ${pageTopHtml}
    ${tabsHtml}
    ${
      playerBattles.length > 0
        ? `<div class="action-row"><button type="button" class="btn btn-danger" data-army-sub="batalhas">Ver ${playerBattles.length} batalha(s) ativa(s)</button><button type="button" class="btn" data-army-sub="recrutamento">Recrutar unidades</button></div>`
        : ''
    }
    ${renderCategorySection('Unidades em Operação', filterAndCardsHtml, { sub: 'Toque no ícone ⓘ de cada unidade para ficha completa' })}
  `;
}

export function renderDecisionsTab(state, uiState = {}) {
  const player = state.countries[state.playerCountryId];
  const decisionCatalog = getAvailableDecisions(state, player);
  const activeFilter = uiState.decisionsFilter || 'all';
  const availableCount = decisionCatalog.filter((d) => !d.active && d.canEnact).length;
  const activeCount = decisionCatalog.filter((d) => d.active).length;

  const filtered = decisionCatalog.filter((d) => {
    if (activeFilter === 'available') return !d.active && d.canEnact;
    if (activeFilter === 'active') return d.active;
    return true;
  });

  const rows = filtered
    .map(
      (d) => `
      <div class="list-item" style="flex-direction:column;align-items:stretch;gap:6px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div class="list-main">
            <span class="list-title">${esc(d.title)}</span>
            <span class="meta-line tabular">Custo: £${d.costGold} · ${d.costDp} PD</span>
            <button type="button" class="info-inline-cue" ${infoAttrs(
              d.title,
              [
                d.desc,
                `+ Efeito::${d.buff}`,
                `- Custo/Risco::${d.debuff}`,
                `Status::${d.active ? 'Ativa' : d.canEnact ? 'Pronta para promulgar' : 'Requisitos ou saldo pendentes'}`
              ],
              `Custo: £${d.costGold} · ${d.costDp} PD`
            )}>
              ${infoIconSvg()}<span>Ver efeitos e riscos</span>
            </button>
          </div>
          <button
            class="btn btn-sm ${d.active ? '' : d.canEnact ? 'btn-primary' : ''}"
            type="button"
            data-action="enact-decision"
            data-decision="${esc(d.id)}"
            ${d.active || !d.canEnact ? 'disabled' : ''}
          >
            ${d.active ? 'Ativa' : 'Promulgar'}
          </button>
        </div>
      </div>
    `
    )
    .join('');

  const pageTopHtml = renderPageTop({
    title: 'Decisões Nacionais',
    role: 'Atos estratégicos e diretrizes extraordinárias do Estado',
    metaHtml: `${esc(player.name)} · Tesouro ${fmtMoney(player.treasury || 0)} · ${Math.floor(player.diploPoints || 0)} PD${player.civilized === false ? ` · Ocidentalização ${Math.round(player.westernization || 0)}%` : ''}`,
    info: {
      title: 'Como funcionam as Decisões',
      lines: [
        'Recursos necessários::Tesouro nacional e Pontos Diplomáticos (PD).',
        'Impacto::Concedem modificadores duradouros de prestígio, indústria ou mobilização.',
        'Dica::Toque em "Ver efeitos e riscos" em qualquer decisão para ler os detalhes completos.'
      ]
    }
  });

  const filterHtml = `
    <div class="subnav-switch" role="tablist" aria-label="Filtrar decisões">
      <button type="button" class="subnav-btn ${activeFilter === 'all' ? 'is-active' : ''}" data-decisions-filter="all">Todas (${decisionCatalog.length})</button>
      <button type="button" class="subnav-btn ${activeFilter === 'available' ? 'is-active' : ''}" data-decisions-filter="available">Disponíveis (${availableCount})</button>
      <button type="button" class="subnav-btn ${activeFilter === 'active' ? 'is-active' : ''}" data-decisions-filter="active">Ativas (${activeCount})</button>
    </div>
  `;

  return `
    ${pageTopHtml}
    ${filterHtml}
    ${renderCategorySection(
      'Catálogo de Decisões',
      `<div class="list-stack">${rows || '<p class="meta-line">Nenhuma decisão neste filtro.</p>'}</div>`,
      { sub: `${filtered.length} exibida(s)` }
    )}
  `;
}

export function renderHistoricalEventModal(ev) {
  if (!ev) return '';
  const monthName = MONTHS_FULL_PT[(ev.month || 1) - 1] || 'Janeiro';
  const choicesHtml = (ev.choices || [])
    .map(
      (ch, idx) => `
      <button
        type="button"
        class="event-choice-btn ${idx === 0 ? 'is-primary' : ''}"
        data-action="event-choice"
        data-event-id="${esc(ev.id)}"
        data-choice-id="${esc(ch.id)}"
      >
        <span class="event-choice-label">${esc(ch.label)}</span>
        <span class="event-choice-desc">${esc(ch.desc)}</span>
      </button>
    `
    )
    .join('');

  return `
    <div class="event-modal-body">
      <div class="event-modal-meta tabular">${esc(monthName)} de ${ev.year} · ${esc((ev.category || 'história').toUpperCase())}</div>
      <p class="event-modal-desc">${esc(ev.desc)}</p>
      <div class="event-choices-stack">${choicesHtml}</div>
    </div>
  `;
}

export function renderReformsTab(state) {
  const player = state.countries[state.playerCountryId];

  const reformEffects = {
    suffrage: {
      buff: 'Reduz militância política em até -1.4 · Aumenta legitimidade democrática',
      debuff: 'Aumenta consciência popular e pressão por novas reformas sociais'
    },
    press: {
      buff: 'Acelera alfabetização e promove intelectuais da Classe Média',
      debuff: 'Amplifica desgaste político em guerras prolongadas'
    },
    education: {
      buff: '+14% ganho de alfabetização · Eleva produtividade fabril e tecnológica',
      debuff: 'Eleva gasto público em Educação (+25% por nível)'
    },
    labor: {
      buff: 'Reduz drasticamente militância operária (-1.8) · Elimina trabalho servil',
      debuff: 'Aumenta custo trabalhista e exigência de bens de consumo'
    },
    healthcare: {
      buff: 'Aumenta crescimento populacional e reduz impacto de crises climáticas',
      debuff: 'Eleva gasto recorrente em Saúde e Seguridade (+25% por nível)'
    }
  };

  const renderReformList = (items) =>
    items
      .map((ref) => {
        const lvl = player.reforms[ref.id] || 0;
        const isMax = lvl >= ref.levels.length - 1;
        const cost = Math.round(250 + player.totalPop * ref.costPerPop * 0.04);
        const fx = reformEffects[ref.id] || { buff: 'Estabilidade institucional', debuff: 'Custo fiscal recorrente' };
        return `
          <div class="list-item">
            <div class="list-main">
              <span class="list-title">${esc(ref.name)}</span>
              <span class="list-sub">Atual: ${esc(ref.levels[lvl])}${!isMax ? ` → Próx: ${esc(ref.levels[lvl + 1])}` : ' (Máximo)'}</span>
              <button type="button" class="info-inline-cue" ${infoAttrs(
                `Reforma · ${ref.name}`,
                [
                  `Categoria::${ref.category}`,
                  `Nível atual::${ref.levels[lvl]}`,
                  !isMax ? `Próximo nível::${ref.levels[lvl + 1]} (£${cost})` : '+ Nível máximo atingido.',
                  `+ Benefício::${fx.buff}`,
                  `- Contrapartida::${fx.debuff}`
                ]
              )}>
                ${infoIconSvg()}<span>Ver buffs e debuffs</span>
              </button>
            </div>
            <button class="btn btn-sm btn-primary" data-action="pass-reform" data-reform="${ref.id}" ${isMax ? 'disabled' : ''}>
              ${isMax ? 'Completa' : `Aprovar (£${cost})`}
            </button>
          </div>
        `;
      })
      .join('');

  const politicalReforms = REFORMS.filter((r) => r.category === 'Política');
  const socialReforms = REFORMS.filter((r) => r.category === 'Social');

  const pageTopHtml = renderPageTop({
    title: 'Reformas Institucionais',
    role: 'Evolução política, liberdades civis e seguridade social',
    metaHtml: `${esc(player.name)} · Tesouro ${fmtMoney(player.treasury || 0)} · Militância ${(player.avgMilitancy || 0).toFixed(2)}`,
    info: {
      title: 'Sistema de Reformas',
      lines: [
        'Reformas Políticas::Reduzem militância popular e ampliam liberdades civis.',
        'Reformas Sociais::Aumentam produtividade, alfabetização e crescimento demográfico com custo recorrente.'
      ]
    }
  });

  return `
    ${pageTopHtml}
    ${renderCategorySection('Reformas Políticas', `<div class="list-stack">${renderReformList(politicalReforms)}</div>`, {
      sub: 'Representação e imprensa'
    })}
    ${renderCategorySection('Reformas Sociais', `<div class="list-stack">${renderReformList(socialReforms)}</div>`, {
      sub: 'Ensino, trabalho e saúde pública'
    })}
  `;
}

export function renderClimateTab(state, uiState = {}) {
  const player = state.countries[state.playerCountryId];
  const monthName = MONTHS_FULL_PT[(state.month || 1) - 1] || 'Janeiro';
  const owned = state.provinces.filter((p) => p && p.ownerId === player.id && p.inTheater !== false);
  const sub = uiState.climateSubTab === 'referencia' ? 'referencia' : 'estados';

  const byZone = {};
  for (const p of owned) {
    const cid = p.climate || classifyProvinceClimate(p);
    if (!byZone[cid]) {
      const lat = p.center?.[1] ?? 20;
      const sample = getSeasonalClimateState(cid, lat, state.month || 1);
      byZone[cid] = { count: 0, sample };
    }
    byZone[cid].count += 1;
  }

  const pageTopHtml = renderPageTop({
    title: 'Clima & Estações',
    role: 'Impacto climático sazonal sobre colheitas, logística e aquecimento',
    metaHtml: `${esc(monthName)} ${state.year} · ${esc(player.name)} · ${Object.keys(byZone).length} zona(s) no país`,
    info: {
      title: 'Mecânica Sazonal',
      lines: [
        'Agricultura::Altera a produção de alimentos conforme estação e latitude.',
        'Mineração e Logística::Afeta extração mineral e transporte em invernos severos.',
        'Aquecimento::Aumenta ou reduz a demanda de carvão e madeira pela população.'
      ]
    }
  });

  const subTabsHtml = renderSubTabs(
    'data-climate-sub',
    [
      { id: 'estados', label: `Seus Estados (${Object.keys(byZone).length})` },
      { id: 'referencia', label: 'Referência Global' }
    ],
    sub,
    'Submenus de Clima'
  );

  if (sub === 'referencia') {
    const globalZonesRows = Object.values(CLIMATE_ZONES)
      .map(
        (z) => `
        <tr>
          <td>${esc(z.name)}</td>
          <td class="num tabular">${Math.round(z.agriBase * 100)}%</td>
          <td class="num tabular">${Math.round(z.miningBase * 100)}%</td>
          <td class="num tabular">${Math.round(z.heatBase * 100)}%</td>
        </tr>
      `
      )
      .join('');

    return `
      ${pageTopHtml}
      ${subTabsHtml}
      ${renderCategorySection(
        'Referência Global de Zonas Climáticas',
        `<table class="data-table">
          <thead>
            <tr><th>Zona Climática</th><th class="num">Agro</th><th class="num">Minas</th><th class="num">Aquec.</th></tr>
          </thead>
          <tbody>${globalZonesRows}</tbody>
        </table>`,
        { sub: 'Índices base antes da variação sazonal' }
      )}
    `;
  }

  const ownedZonesHtml = Object.values(byZone)
    .map(({ count, sample }) => {
      const agriPct = Math.round((sample.agriMod - 1) * 100);
      const minePct = Math.round((sample.miningMod - 1) * 100);
      const heatPct = Math.round((sample.heatMod - 1) * 100);
      return `
        <div class="list-item">
          <div class="list-main">
            <span class="list-title">${esc(sample.climateName)} · <span class="meta-line">${esc(sample.seasonName)}</span></span>
            <span class="list-sub tabular">Agro ${agriPct >= 0 ? '+' : ''}${agriPct}% · Minas ${minePct >= 0 ? '+' : ''}${minePct}% · Aquec. ${heatPct >= 0 ? '+' : ''}${heatPct}%</span>
            <button type="button" class="info-inline-cue" ${infoAttrs(
              `${sample.climateName} (${sample.seasonName})`,
              [
                `Estados abrangidos::${count} província(s)`,
                `${agriPct >= 0 ? '+' : '-'} Agricultura::${agriPct >= 0 ? '+' : ''}${agriPct}% na colheita`,
                `${minePct >= 0 ? '+' : '-'} Mineração e Logística::${minePct >= 0 ? '+' : ''}${minePct}% na extração`,
                `${heatPct <= 0 ? '+' : '!'} Consumo de Aquecimento::${heatPct >= 0 ? '+' : ''}${heatPct}% (Carvão/Madeira)`
              ]
            )}>
              ${infoIconSvg()}<span>Ver detalhes sazonais</span>
            </button>
          </div>
          <span class="meta-line tabular">${count} est.</span>
        </div>
      `;
    })
    .join('');

  return `
    ${pageTopHtml}
    ${subTabsHtml}
    ${renderCategorySection(
      'Status Climático nos Seus Estados',
      `<div class="list-stack">${ownedZonesHtml || '<p class="meta-line">Nenhum estado controlado.</p>'}</div>`,
      { sub: `${esc(monthName)} de ${state.year}` }
    )}
  `;
}

export function renderBattleInspector(state, battleId) {
  if (!state || !battleId) return '';
  const b = (state.battles || []).find((x) => x.id === battleId);
  if (!b) return '';

  const playerId = state.playerCountryId;
  const domTitle = b.domain === 'naval' ? 'Batalha Naval' : b.domain === 'air' ? 'Combate Aéreo' : 'Batalha';
  const dom = UNIT_DOMAINS[b.domain] || UNIT_DOMAINS.land;

  const computeSideTotals = (side, otherSide) => {
    const sideIds = new Set(side.unitIds || []);
    const otherIds = new Set(otherSide.unitIds || []);
    const sideCountrySet = new Set(side.countryIds || []);
    const seen = new Set();
    const units = [];
    for (const u of state.units || []) {
      if (!u || seen.has(u.id)) continue;
      const inThisSide = sideIds.has(u.id) || (u.battleId === b.id && !otherIds.has(u.id) && sideCountrySet.has(u.ownerId));
      if (!inThisSide) continue;
      seen.add(u.id);
      units.push(u);
      if (u.ownerId) sideCountrySet.add(u.ownerId);
    }

    const byCountry = new Map();
    let totalStr = 0;
    let moraleWeighted = 0;
    let effWeighted = 0;
    for (const u of units) {
      const str = Math.max(0, Number(u.strengthExact ?? u.strength ?? 0));
      const mor = Math.max(0, Math.min(100, Number(u.morale ?? 0)));
      const weight = Math.max(0.05, str);
      totalStr += str;
      moraleWeighted += mor * weight;
      effWeighted += getMoraleOffenseMult(mor, u.maxMorale || 100) * 100 * weight;

      const cur = byCountry.get(u.ownerId) || { id: u.ownerId, strength: 0, unitCount: 0, moraleWeighted: 0, weight: 0 };
      cur.strength += str;
      cur.unitCount += 1;
      cur.moraleWeighted += mor * weight;
      cur.weight += weight;
      byCountry.set(u.ownerId, cur);
    }

    const casByCountry = side.casualtiesByCountry || {};
    for (const cid of sideCountrySet) {
      if (!byCountry.has(cid) && (casByCountry[cid] || 0) > 0) {
        byCountry.set(cid, { id: cid, strength: 0, unitCount: 0, moraleWeighted: 0, weight: 0 });
      }
    }

    const hasLiveUnits = units.length > 0;
    const strengthExact = hasLiveUnits ? totalStr : Math.max(0, Number(side.strengthExact || 0));
    const unitCount = hasLiveUnits ? units.length : Math.max(0, Number(side.unitCount || 0));
    const weightSum = units.reduce((acc, u) => acc + Math.max(0.05, Number(u.strengthExact ?? u.strength ?? 0)), 0);
    const avgMorale = hasLiveUnits && weightSum > 0 ? moraleWeighted / weightSum : Math.round(side.avgMorale ?? 0);
    const avgEffectiveness = hasLiveUnits && weightSum > 0
      ? effWeighted / weightSum
      : Math.round(side.avgEffectiveness ?? (getMoraleOffenseMult(avgMorale, 100) * 100));

    const coalition = [...byCountry.values()]
      .sort((a, bItem) => {
        if (a.id === side.leadCountryId) return -1;
        if (bItem.id === side.leadCountryId) return 1;
        if ((bItem.unitCount > 0 ? 1 : 0) !== (a.unitCount > 0 ? 1 : 0)) {
          return (bItem.unitCount > 0 ? 1 : 0) - (a.unitCount > 0 ? 1 : 0);
        }
        if (Math.abs(bItem.strength - a.strength) > 0.001) return bItem.strength - a.strength;
        return (casByCountry[bItem.id] || 0) - (casByCountry[a.id] || 0);
      })
      .map((entry) => ({
        id: entry.id,
        strength: entry.strength,
        unitCount: entry.unitCount,
        casualties: Math.max(0, Number(casByCountry[entry.id] || 0)),
        avgMorale: entry.weight > 0 ? Math.round(entry.moraleWeighted / entry.weight) : 0
      }));

    return {
      countryIds: [...sideCountrySet],
      strengthExact,
      unitCount,
      avgMorale,
      avgEffectiveness,
      leadType: units[0]?.type,
      coalition
    };
  };

  const atkSnap = computeSideTotals(b.attacker, b.defender);
  const defSnap = computeSideTotals(b.defender, b.attacker);

  const atkPower = Math.max(0.05, (atkSnap.avgMorale || 0.5) * Math.sqrt(Math.max(0.1, atkSnap.strengthExact || 0)));
  const defPower = Math.max(0.05, (defSnap.avgMorale || 0.5) * Math.sqrt(Math.max(0.1, defSnap.strengthExact || 0)));
  const atkShare = Math.max(8, Math.min(92, Math.round((atkPower / (atkPower + defPower)) * 100)));

  const atkLead = state.countries[b.attacker.leadCountryId];
  const defLead = state.countries[b.defender.leadCountryId];
  const atkColor = atkLead?.color || '#d4a44a';
  const defColor = defLead?.color || '#60a5fa';

  const renderSide = (side, snap, roleLabel) => {
    const lead = state.countries[side.leadCountryId];
    const isPlayer = snap.countryIds.includes(playerId);
    const allyNames = snap.countryIds.map((cid) => state.countries[cid]?.baseName || cid);
    const extras = snap.countryIds.length > 1 ? ` +${snap.countryIds.length - 1}` : '';
    const mor = Math.round(snap.avgMorale ?? 0);
    const eff = Math.round(snap.avgEffectiveness ?? (getMoraleOffenseMult(mor, 100) * 100));
    const morColor = getUnitMoraleColor(mor);
    const remStr = formatUnitStrength({ domain: b.domain, type: snap.leadType, strengthExact: snap.strengthExact });
    const casStr = formatCasualties(b.domain, side.casualties);
    const turnCasStr = (side.lastDayCasualties || 0) > 0 ? formatCasualties(b.domain, side.lastDayCasualties) : null;

    const coalitionRows =
      snap.coalition.length > 1
        ? snap.coalition
            .map((entry) => {
              const c = state.countries[entry.id];
              const cStr = entry.unitCount > 0
                ? formatUnitStrength({ domain: b.domain, type: snap.leadType, strengthExact: entry.strength }, { compact: true })
                : '0 (Ret.)';
              const cCas = entry.casualties > 0 ? ` · -${formatCasualties(b.domain, entry.casualties)}` : '';
              return `
                <div class="battle-unit-row">
                  <span class="battle-coalition-name">
                    <span class="battle-swatch" style="background:${esc(c?.color || '#94a3b8')};width:7px;height:7px;"></span>
                    <span>${esc(c?.baseName || entry.id)}</span>
                  </span>
                  <span class="tabular" style="color:${entry.unitCount > 0 ? getUnitMoraleColor(entry.avgMorale) : '#94a3b8'};flex-shrink:0;">${esc(cStr)}${entry.unitCount > 0 ? ` · ${entry.avgMorale}%` : ''}${esc(cCas)}</span>
                </div>
              `;
            })
            .join('')
        : '';

    return `
      <div class="battle-side ${isPlayer ? 'is-player' : ''}">
        <div class="battle-side-role">
          <span>${roleLabel}${snap.countryIds.length > 1 ? ' · Coalizão' : ''}</span>
          ${isPlayer ? '<span style="color:#f4e3bc;">Você</span>' : ''}
        </div>
        <div class="battle-side-name" title="${esc(allyNames.join(', '))}">
          <span class="battle-swatch" style="background:${esc(lead?.color || '#94a3b8')};"></span>
          <span>${esc(lead?.baseName || side.leadCountryId)}${extras}</span>
        </div>
        <div class="battle-side-metrics tabular">
          <span>Total: <strong>${esc(remStr)}</strong>${snap.countryIds.length > 1 ? ` (${snap.countryIds.length} países)` : ''}</span>
          <span class="battle-side-cas">Baixas: -${esc(casStr)}${turnCasStr ? ` · Turno: -${esc(turnCasStr)}` : ''}</span>
        </div>
        <div class="unit-stat-row">
          <div class="unit-stat-head">
            <span>Moral · Efic. ${eff}%</span>
            <strong class="tabular" style="color:${morColor};">${mor}%</strong>
          </div>
          <div class="unit-stat-track">
            <div class="unit-stat-fill" style="width:${mor}%;background:${morColor};"></div>
          </div>
        </div>
        ${coalitionRows ? `<div class="battle-unit-list">${coalitionRows}</div>` : ''}
      </div>
    `;
  };

  const playerUnits = (state.units || []).filter((u) => u.ownerId === playerId && u.battleId === b.id);
  const swordsSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${dom.color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/><path d="M9.5 17.5L21 6V3h-3L6.5 14.5"/><path d="M11 19l-6-6"/><path d="M8 16l-4 4"/><path d="M5 21l-2-2"/></svg>`;

  return `
    <div class="battle-panel-head">
      <div class="battle-panel-title-wrap">
        <div class="battle-panel-title">
          ${swordsSvg}
          <span>${domTitle} em ${esc(b.locationName)}</span>
          ${b.isOverrun ? '<span class="unit-status-tag is-overrun">Perseguição 0%</span>' : ''}
        </div>
        <div class="battle-panel-sub tabular">
          ${esc(dom.label)} · Dia ${b.days || 1}${b.startedDate ? ` · Início ${esc(b.startedDate)}` : ''}
        </div>
      </div>
      <button class="battle-close-btn" type="button" data-action="close-battle" aria-label="Fechar painel da batalha">×</button>
    </div>

    <div class="battle-tug" aria-hidden="true">
      <div class="battle-tug-atk" style="width:${atkShare}%;background:${esc(atkColor)};"></div>
      <div class="battle-tug-def" style="width:${100 - atkShare}%;background:${esc(defColor)};"></div>
    </div>

    <div class="battle-sides">
      ${renderSide(b.attacker, atkSnap, 'Atacante')}
      ${renderSide(b.defender, defSnap, 'Defensor')}
    </div>

    ${
      b.airSupport && (b.airSupport.attacker?.sorties > 0 || b.airSupport.defender?.sorties > 0)
        ? `<div class="prov-notice-bar" style="margin:6px 10px 0;padding:5px 8px;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11px;">
            <span>✈ Apoio Aéreo (CAS)</span>
            <span class="tabular">
              Atac: <strong>${b.airSupport.attacker?.sorties || 0}</strong> esq. (+${b.airSupport.attacker?.power || 0})
              · Def: <strong>${b.airSupport.defender?.sorties || 0}</strong> esq. (+${b.airSupport.defender?.power || 0})
            </span>
          </div>`
        : ''
    }

    <div class="battle-panel-foot">
      <span class="battle-panel-note">
        ${b.isOverrun ? 'Unidade sem moral sofre perdas severas!' : 'A ofensiva acompanha a moral; em 0% a unidade recua.'}
      </span>
      <div style="display:flex;gap:6px;">
        <button class="btn btn-sm" type="button" data-action="focus-battle" data-battle="${esc(b.id)}">Centralizar</button>
        ${
          playerUnits.length > 0
            ? `<button class="btn btn-sm btn-danger" type="button" data-action="retreat-battle-all" data-battle="${esc(b.id)}" data-unit="${esc(playerUnits[0].id)}">${playerUnits.length > 1 ? `Recuar (${playerUnits.length})` : 'Recuar'}</button>`
            : ''
        }
      </div>
    </div>
  `;
}

export function renderUnitDetailsModal(state, unitId) {
  if (!state || !unitId) return '';
  const u = (state.units || []).find((x) => x && x.id === unitId);
  if (!u) {
    return `<p class="meta-line">Esta unidade não está mais ativa no mapa (foi destruída ou dissolvida).</p>`;
  }

  const year = state.year || 1900;
  const pId = state.playerCountryId;
  const isPlayer = u.ownerId === pId;
  const owner = state.countries?.[u.ownerId];
  const dom = UNIT_DOMAINS[u.domain] || UNIT_DOMAINS.land;
  const stats = computeUnitStats(u, year);
  const combinedBonus = stats.combinedBonus || {};
  const isMixed = isUnitMixedFormation(u);
  const pureCat = getUnitPureCategory(u);
  const curProv = state.provinces?.[u.provIdx];
  const originProv = state.provinces?.[u.originProvIdx ?? u.provIdx];
  const speedKm = getEffectiveUnitSpeed(u.type, year, curProv?.infraLevel || 2);
  const airRange = u.domain === 'air' ? getEffectiveAirRange(u.type, year) : null;
  const visionKm = getUnitVisionRadiusKm(u, year);
  const combatKm = CONTACT_RADIUS_KM[u.domain] || 14;
  const morale = Math.round(u.morale ?? 100);
  const morColor = getUnitMoraleColor(morale);
  const strPct = getUnitStrengthPct(u);
  const hpPct = stats.maxHp > 0 ? Math.max(0, Math.min(100, Math.round((stats.hp / stats.maxHp) * 100))) : 100;
  const effPct = Math.round(getMoraleOffenseMult(u.morale ?? 100, u.maxMorale || 100) * (combinedBonus.efficiencyMult || 1) * 100);
  const eraSpec = getUnitEraSpec(u.type, year);

  // Relação diplomática com o jogador (coerente com os contornos no mapa)
  let relBadge = { label: 'Seu Exército', cls: 'is-player' };
  let avatarBorderColor = dom.color;
  if (!isPlayer) {
    const pairKey = pId < u.ownerId ? `${pId}__${u.ownerId}` : `${u.ownerId}__${pId}`;
    const rel = state.diplomacy?.[pairKey];
    const pObj = state.countries?.[pId];
    const isAlly =
      !rel?.war &&
      (rel?.pact === 'alliance' ||
        rel?.pact === 'defensive' ||
        owner?.overlordId === pId ||
        pObj?.overlordId === u.ownerId);

    if (rel?.war) {
      relBadge = { label: 'Inimigo (Em Guerra)', cls: 'is-enemy' };
      avatarBorderColor = '#EF4444';
    } else if (isAlly) {
      relBadge = { label: owner?.overlordId === pId ? 'Subordinado' : 'Aliado', cls: 'is-ally' };
      avatarBorderColor = '#38BDF8';
    } else {
      let isNeighbor = false;
      const landAdj = getRoutingTopology()?.landAdj;
      const provs = state.provinces || [];
      if (landAdj) {
        for (let i = 0; i < provs.length && !isNeighbor; i++) {
          const p = provs[i];
          if (!p) continue;
          const ctrl = p.occupiedBy || p.ownerId;
          if (ctrl !== pId && p.ownerId !== pId) continue;
          const adj = landAdj[i];
          if (!adj) continue;
          for (const nbIdx of adj) {
            const nb = provs[nbIdx];
            if (!nb) continue;
            if ((nb.occupiedBy || nb.ownerId) === u.ownerId || nb.ownerId === u.ownerId) {
              isNeighbor = true;
              break;
            }
          }
        }
      }
      if (isNeighbor) {
        relBadge = { label: 'País Vizinho', cls: 'is-neighbor' };
        avatarBorderColor = '#F59E0B';
      } else {
        relBadge = { label: 'Neutro', cls: 'is-neutral' };
        avatarBorderColor = owner?.color || '#94A3B8';
      }
    }
  }

  // Status operacional atual
  const activeBattle = u.battleId ? (state.battles || []).find((b) => b.id === u.battleId) : null;
  const isBesieging =
    !u.moving &&
    !u.battleId &&
    !u.retreating &&
    u.domain === 'land' &&
    curProv &&
    curProv.ownerId !== u.ownerId &&
    curProv.occupationAttackerId === u.ownerId &&
    !curProv.occupiedBy;
  const recovering = isUnitRecovering(u, state);

  let statusTag = '<span class="unit-status-tag is-ready">Pronta para Ordens</span>';
  if (u.battleId) statusTag = '<span class="unit-status-tag is-combat">Em Combate</span>';
  else if (u.evacuating) statusTag = '<span class="unit-status-tag is-retreat">Retorno Pós-Guerra</span>';
  else if (u.retreating) statusTag = '<span class="unit-status-tag is-retreat">Em Retirada</span>';
  else if (isBesieging) statusTag = `<span class="unit-status-tag is-siege">Sitiando (${Math.round(curProv.occupationProgress || 0)}%)</span>`;
  else if (u.moving) statusTag = `<span class="unit-status-tag is-moving">${u.embarked ? 'Embarcada em Trânsito' : 'Em Marcha'}</span>`;
  else if (recovering) statusTag = '<span class="unit-status-tag is-recover">Recuperando</span>';

  const compEntries = Object.entries(u.composition || { [u.type]: u.strengthExact || u.strength })
    .filter(([, val]) => Number(val || 0) > 0.01)
    .sort((a, b) => Number(b[1]) - Number(a[1]));
  const totalComp = compEntries.reduce((sum, [, val]) => sum + Number(val || 0), 0) || 1;

  const compRowsHtml = compEntries
    .map(([subType, val]) => {
      const subName = getUnitDisplayName(subType, year);
      const subAmt = formatUnitStrength({ domain: u.domain, type: subType, strengthExact: Number(val) }, { compact: false });
      const pct = Math.max(1, Math.round((Number(val) / totalComp) * 100));
      return `
        <div class="unit-modal-comp-row">
          <div class="unit-modal-comp-left">
            <img class="unit-modal-comp-img" src="${esc(getUnitSpriteAssetUrl(subType, year))}" alt="${esc(subName)}" />
            <span>${esc(subName)}</span>
          </div>
          <div class="unit-modal-comp-right tabular">
            <strong>${esc(subAmt)}</strong>
            <span class="meta-line">(${pct}%)</span>
          </div>
          ${isPlayer && !u.battleId && !u.retreating && !u.evacuating ? `
            <div class="unit-modal-comp-controls">
              <input class="unit-split-amount" id="split-amount-${esc(u.id)}-${esc(subType)}" type="number" min="0.01" step="0.01" placeholder="auto" aria-label="Quantidade manual de ${esc(subName)}" />
              <button type="button" class="btn btn-sm" data-action="split-unit-manual" data-unit="${esc(u.id)}" data-type-id="${esc(subType)}">Manual</button>
            </div>` : ''}
        </div>
      `;
    })
    .join('');

  const pctDone =
    u.moving && u.totalKm > 0
      ? Math.max(2, Math.min(99, Math.round(((u.totalKm - (u.remainingKm || 0)) / u.totalKm) * 100)))
      : 0;

  let routeBlock = '';
  if (u.battleId && activeBattle) {
    routeBlock = `
      <div class="unit-route-box is-combat">
        <div class="prov-row-between" style="font-size:12px;">
          <span>⚔ Combate em <strong>${esc(activeBattle.locationName || curProv?.name || 'Frente')}</strong></span>
          <span class="tabular" style="color:#fca5a5;font-weight:700;">Dia ${activeBattle.days || 1}</span>
        </div>
        ${u.resumeOrder?.destName ? `<div class="meta-line" style="color:#fde68a;">Destino pendente após vitória: ${esc(u.resumeOrder.destName)}</div>` : ''}
      </div>
    `;
  } else if (u.moving || u.retreating || u.evacuating) {
    routeBlock = `
      <div class="unit-route-box ${u.retreating || u.evacuating ? 'is-retreat' : ''}">
        <div class="prov-row-between" style="font-size:12px;">
          <span>${u.retreating ? '↺ Retirada' : u.evacuating ? '⚑ Retorno' : '→ Destino'}: <strong>${esc(u.destName || 'Destino')}</strong></span>
          <span class="tabular" style="color:${dom.color};font-weight:700;">${u.etaDays || 1}d · ${Number(u.remainingKm || 0).toLocaleString('pt-BR')} km</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pctDone}%;background:${u.retreating ? '#f87171' : dom.color};"></div>
        </div>
      </div>
    `;
  }

  const modalSupportTargets = (state.units || []).filter((candidate) => candidate.ownerId === u.ownerId && (candidate.domain === 'land' || candidate.domain === 'naval'));
  const modalSupportAircraft = (state.units || []).filter((candidate) => candidate.ownerId === u.ownerId && candidate.domain === 'air');
  const modalAssignedTarget = u.domain === 'air' && u.supportTargetId
    ? modalSupportTargets.find((candidate) => candidate.id === u.supportTargetId)
    : null;
  const modalAssignedAir = u.domain !== 'air' ? modalSupportAircraft.filter((candidate) => candidate.supportTargetId === u.id) : [];
  const modalAirSupportHtml = isPlayer
    ? `<div class="air-support-box ${modalAssignedTarget || modalAssignedAir.length ? 'is-assigned' : ''}">
        <div class="air-support-title"><strong>✈ Apoio aéreo separado</strong><span class="meta-line">sem unificação de unidades</span></div>
        ${u.domain === 'air'
          ? `<div class="air-support-controls"><select class="select-control" id="modal-air-target-${esc(u.id)}" aria-label="Alvo aéreo"><option value="">Selecionar unidade terrestre/naval</option>${modalSupportTargets.map((candidate) => `<option value="${esc(candidate.id)}" ${candidate.id === u.supportTargetId ? 'selected' : ''}>${esc(candidate.name)}</option>`).join('')}</select><button type="button" class="btn btn-sm btn-primary" data-action="modal-assign-air-support" data-air="${esc(u.id)}">Alocar</button>${modalAssignedTarget ? `<button type="button" class="btn btn-sm btn-danger" data-action="modal-clear-air-support" data-air="${esc(u.id)}">Desalocar</button>` : ''}</div>`
          : `<div class="air-support-controls"><select class="select-control" id="modal-air-for-${esc(u.id)}" aria-label="Aeronave de suporte"><option value="">Selecionar aeronave</option>${modalSupportAircraft.filter((candidate) => !candidate.supportTargetId || candidate.supportTargetId === u.id).map((candidate) => `<option value="${esc(candidate.id)}">${esc(candidate.name)}</option>`).join('')}</select><button type="button" class="btn btn-sm" data-action="modal-assign-air-support" data-target="${esc(u.id)}">Alocar aeronave</button></div>${modalAssignedAir.length ? `<div class="meta-line">${modalAssignedAir.map((air) => esc(air.name)).join(' · ')}</div>` : ''}`}
        <div class="meta-line">${modalAssignedTarget ? `Alocada a ${esc(modalAssignedTarget.name)}; apoio CAS/interceptação dentro do alcance.` : modalAssignedAir.length ? 'Aeronave(s) designada(s) para apoiar esta unidade.' : 'A aeronave permanece uma unidade independente e só presta suporte ao alvo escolhido.'}</div>
      </div>`
    : '';

  const actionsHtml = isPlayer
    ? `
      <button type="button" class="btn btn-sm" data-action="modal-focus-unit" data-unit="${esc(u.id)}">Centralizar</button>
      ${
        !u.battleId && !u.retreating && !u.evacuating
          ? `<button type="button" class="btn btn-sm btn-primary" data-action="modal-move-unit" data-unit="${esc(u.id)}">Ordenar Marcha</button>`
          : ''
      }
      ${
        !isMixed && pureCat && !u.battleId && !u.retreating && !u.evacuating
          ? `<button type="button" class="btn btn-sm" data-action="modal-select-category" data-unit="${esc(u.id)}">Selecionar Toda Categoria</button>`
          : ''
      }
      ${
        u.moving && !u.battleId && !u.retreating
          ? `<button type="button" class="btn btn-sm btn-danger" data-action="modal-stop-unit" data-unit="${esc(u.id)}">Cancelar Marcha</button>`
          : ''
      }
      ${
        u.battleId
          ? `<button type="button" class="btn btn-sm" data-action="modal-focus-battle" data-battle="${esc(u.battleId)}">Ver Batalha</button>
             <button type="button" class="btn btn-sm btn-danger" data-action="modal-retreat-unit" data-unit="${esc(u.id)}">Recuar</button>`
          : ''
      }
      <button type="button" class="btn btn-sm" data-action="modal-open-army" data-unit="${esc(u.id)}">Abrir no Exército</button>
    `
    : `
      <button type="button" class="btn btn-sm btn-primary" data-action="modal-focus-unit" data-unit="${esc(u.id)}">Centralizar</button>
      ${
        u.battleId
          ? `<button type="button" class="btn btn-sm" data-action="modal-focus-battle" data-battle="${esc(u.battleId)}">Ver Batalha</button>`
          : ''
      }
      <button type="button" class="btn btn-sm" data-action="modal-open-diplo" data-country="${esc(u.ownerId)}">Diplomacia (${esc(owner?.baseName || u.ownerId)})</button>
    `;

  return `
    <div class="unit-modal-body">
      <div class="unit-modal-header">
        <span class="unit-modal-avatar" style="border-color:${esc(avatarBorderColor)};">
          <img src="${esc(getUnitSpriteAssetUrl(u.type, year))}" alt="${esc(u.name)}" />
        </span>
        <div class="unit-modal-head-info">
          <div class="unit-modal-title-row">
            <strong>${esc(u.name)}</strong>
            <span class="unit-modal-rel ${relBadge.cls}">${esc(relBadge.label)}</span>
          </div>
          <div class="unit-modal-sub">
            <span class="swatch" style="background:${esc(owner?.color || '#94a3b8')};width:9px;height:9px;"></span>
            <span>${esc(owner?.name || u.ownerId)}</span>
            <span>·</span>
            <strong style="color:${dom.color};">${esc(dom.label)}</strong>
            <span>·</span>
            <span>${esc(eraSpec.eraLabel)}</span>
          </div>
          <div class="unit-modal-badges">
            ${statusTag}
            <span class="unit-status-tag ${isMixed ? 'is-combined' : 'is-pure'}">
              ${isMixed ? 'Formação Mista (não agrupa em 2× clique)' : `Categoria Pura: ${esc(getUnitDisplayName(pureCat || u.type, year))}`}
            </span>
          </div>
        </div>
      </div>

      <div class="unit-combat-stats tabular">
        <span><strong>Efetivo</strong> ${esc(formatUnitStrength(u, { compact: false }))} (${strPct}%)</span>
        <span><strong>Dano</strong> ${stats.attack}</span>
        <span><strong>Defesa</strong> ${stats.defense}</span>
        <span><strong>Vida</strong> ${stats.hp}/${stats.maxHp}</span>
      </div>

      <div class="unit-stat-bars">
        <div class="unit-stat-row">
          <div class="unit-stat-head">
            <span>Integridade / Vida</span>
            <strong class="tabular">${hpPct}%</strong>
          </div>
          <div class="unit-stat-track">
            <div class="unit-stat-fill" style="width:${hpPct}%;background:${dom.color};"></div>
          </div>
        </div>
        <div class="unit-stat-row">
          <div class="unit-stat-head">
            <span>Moral · Eficácia Ofensiva ${effPct}%</span>
            <strong class="tabular" style="color:${morColor};">${morale}%</strong>
          </div>
          <div class="unit-stat-track">
            <div class="unit-stat-fill" style="width:${morale}%;background:${morColor};"></div>
          </div>
        </div>
      </div>

      ${routeBlock}

      <div class="prov-kv-list">
        <div class="prov-kv-row">
          <span class="prov-kv-key">Localização Atual</span>
          <span class="prov-kv-val">${esc(u.atSea ? u.originName || 'Alto-mar' : curProv?.name || u.originName || 'Em trânsito')} · <span class="tabular meta-line">${fmtCoords([u.lon, u.lat])}</span></span>
        </div>
        <div class="prov-kv-row">
          <span class="prov-kv-key">Base / Origem</span>
          <span class="prov-kv-val">${esc(originProv?.name || '—')}</span>
        </div>
        <div class="prov-kv-row">
          <span class="prov-kv-key">Mobilidade e Alcance</span>
          <span class="prov-kv-val tabular">${speedKm.toLocaleString('pt-BR')} km/dia${airRange ? ` · Voo ${airRange.toLocaleString('pt-BR')} km` : ''} · Visão ${visionKm} km · Combate ${combatKm} km</span>
        </div>
        ${
          combinedBonus.damagePct > 0
            ? `<div class="prov-kv-row">
                 <span class="prov-kv-key">Sinergia Tática</span>
                 <span class="prov-kv-val" style="color:#f3cf80;">+${combinedBonus.damagePct}% Dano · +${combinedBonus.efficiencyPct}% Eficácia (${esc(combinedBonus.label)})</span>
               </div>`
            : ''
        }
      </div>

      <div class="unit-modal-comp-box">
        <div class="unit-modal-comp-head">
          <span>Composição exata da Força</span>
          <span class="meta-line">${compEntries.length} tipo(s) · total ${esc(formatUnitStrength({ domain: u.domain, type: u.type, strengthExact: totalComp }, { compact: false }))}</span>
        </div>
        <div class="unit-modal-comp-list">${compRowsHtml}</div>
        ${isPlayer && !u.battleId && !u.retreating && !u.evacuating && compEntries.length > 1 ? `
          <div class="unit-modal-split-help">Divisão automática destaca o menor tipo relativo e preserva o núcleo da formação.</div>
          <button type="button" class="btn btn-sm btn-primary" data-action="split-unit-auto" data-unit="${esc(u.id)}">Dividir automaticamente por tipo</button>` : ''}
      </div>

      ${modalAirSupportHtml}
      <div class="unit-modal-actions">${actionsHtml}</div>
    </div>
  `;
}

export function renderWarsTab(state, uiState = {}) {
  const wars = Array.isArray(state?.wars) ? state.wars : [];
  const history = Array.isArray(state?.warHistory) ? state.warHistory : [];
  const pId = state.playerCountryId;
  const draftMap = uiState.peaceDrafts || {};
  const sub = uiState.warsSubTab === 'historico' ? 'historico' : 'ativas';

  const pageTopHtml = renderPageTop({
    title: 'Guerras & Tratados',
    role: 'Frentes de combate, ocupações territoriais e negociação de paz',
    metaHtml: `${wars.length} guerra(s) ativa(s) · ${history.length} concluída(s)`,
    info: {
      title: 'Regras de Pontuação e Paz',
      lines: [
        'Batalhas::Acumulam pontos fixos no placar da guerra.',
        'Ocupações::Províncias ocupadas somam pontuação gradual (Objetivo de Guerra vale 2.5×).',
        'Vitória Total (100%)::Exige ocupação total e destruição das forças inimigas.',
        'Tratados::Podem ser negociados e aceitos pela IA abaixo de 100% conforme o placar.'
      ]
    }
  });

  const subTabsHtml = renderSubTabs(
    'data-wars-sub',
    [
      { id: 'ativas', label: `Guerras Ativas (${wars.length})` },
      { id: 'historico', label: `Histórico (${history.length})` }
    ],
    sub,
    'Submenus de Guerras'
  );

  if (sub === 'historico') {
    const historyHtml =
      history.length === 0
        ? '<p class="meta-line">Nenhum tratado de paz assinado ainda nesta campanha.</p>'
        : `<div class="list-stack">
            ${history
              .slice(0, 15)
              .map(
                (h) => `
                  <div class="list-item">
                    <div class="list-main">
                      <span class="list-title">${esc(h.name)}${h.isCanonical ? ' (Canônica)' : ''}</span>
                      <span class="list-sub">${esc(state.countries[h.winnerId]?.baseName || h.winnerId)} venceu · ${(h.terms || []).map(esc).join(', ')}${h.cededNames?.length ? ` · Cedidas: ${h.cededNames.map(esc).join(', ')}` : ''}</span>
                    </div>
                    <span class="meta-line tabular">${esc(h.endDate || '')}</span>
                  </div>
                `
              )
              .join('')}
          </div>`;

    return `
      ${pageTopHtml}
      ${subTabsHtml}
      ${renderCategorySection('Tratados e Guerras Recentes', historyHtml, { sub: `${history.length} registro(s)` })}
    `;
  }

  const activeHtml =
    wars.length === 0
      ? `<div class="prov-notice-bar">
           <span class="prov-notice-title">Paz Global Temporária</span>
           <span class="meta-line">Não há guerras ativas neste instante. Conflitos canônicos eclodem conforme a cronologia histórica ou quando nações possuem motivação diplomática real.</span>
         </div>`
      : wars
          .map((w) => {
            const leadAtk = state.countries[w.leadAttackerId];
            const leadDef = state.countries[w.leadDefenderId];
            const atkNames = (w.attackers || []).map((cid) => state.countries[cid]?.baseName || cid).join(', ');
            const defNames = (w.defenders || []).map((cid) => state.countries[cid]?.baseName || cid).join(', ');
            const score = Number(w.warScore || 0);
            const atkBarPct = Math.max(4, Math.min(96, 50 + score * 0.5));
            const atkCol = leadAtk?.color || '#38bdf8';
            const defCol = leadDef?.color || '#ef4444';
            const playerInAtk = w.attackers.includes(pId);
            const playerInDef = w.defenders.includes(pId);
            const playerInWar = playerInAtk || playerInDef;
            const myOcc = playerInAtk ? w.occupiedByAttacker || [] : w.occupiedByDefender || [];

            const occAtkList = (w.occupiedByAttacker || [])
              .map((idx) => state.provinces[idx])
              .filter((p) => p && p.inTheater !== false);
            const occDefList = (w.occupiedByDefender || [])
              .map((idx) => state.provinces[idx])
              .filter((p) => p && p.inTheater !== false);

            const warBattles = (state.battles || []).filter((b) => {
              const ba = b.attacker?.leadCountryId;
              const bd = b.defender?.leadCountryId;
              return (
                (w.attackers.includes(ba) && w.defenders.includes(bd)) ||
                (w.defenders.includes(ba) && w.attackers.includes(bd))
              );
            });

            const warSet = new Set([...w.attackers, ...w.defenders]);
            const activeSieges = (state.provinces || []).filter(
              (p) =>
                p &&
                p.inTheater !== false &&
                !p.occupiedBy &&
                p.occupationProgress > 0 &&
                p.occupationAttackerId &&
                warSet.has(p.ownerId) &&
                warSet.has(p.occupationAttackerId)
            );

            let treatyHtml = '';
            if (playerInWar) {
              const draft = draftMap[w.id] || { terms: ['white_peace'], provIdxs: [] };
              const selectedTerms = Array.isArray(draft.terms) && draft.terms.length ? draft.terms : ['white_peace'];
              const selectedProvs = Array.isArray(draft.provIdxs) ? draft.provIdxs : [];
              const enemyLeadId = playerInAtk ? w.leadDefenderId : w.leadAttackerId;
              const enemyHasSub = Object.values(state.countries).some(
                (c) => c && c.overlordId === enemyLeadId && c.provinceCount > 0
              );

              const evalRes = evaluatePeaceOffer(state, w.id, pId, selectedTerms, selectedProvs);
              const isWhite = selectedTerms.includes('white_peace') && selectedTerms.length === 1;

              const termRows = [
                'white_peace',
                'annex_goal',
                'cede_occupied',
                'reparations',
                'humiliate',
                'protectorate',
                'vassalize',
                ...(enemyHasSub ? ['liberate_subject'] : [])
              ]
                .map((tid) => {
                  const def = PEACE_TERM_DEFS[tid];
                  if (!def) return '';
                  const checked = selectedTerms.includes(tid);
                  return `
                    <label class="peace-term-row ${checked ? 'is-checked' : ''}">
                      <input type="checkbox" data-peace-term="${tid}" data-war="${esc(w.id)}" ${checked ? 'checked' : ''} />
                      <div class="peace-term-copy">
                        <strong>${esc(def.label)}</strong>
                        <span>${esc(def.desc)}${tid === 'annex_goal' && w.warGoal?.label ? ` (${esc(w.warGoal.label)})` : ''}</span>
                      </div>
                      <span class="peace-term-cost tabular">${tid === 'cede_occupied' ? 'var.' : `${def.baseCost} pts`}</span>
                    </label>
                  `;
                })
                .join('');

              const provPickerHtml =
                selectedTerms.includes('cede_occupied') && myOcc.length > 0
                  ? `<div class="peace-prov-picker">
                       <div class="meta-line" style="margin-bottom:4px;">Selecione quais províncias ocupadas deseja anexar no tratado:</div>
                       ${myOcc
                         .map((idx) => {
                           const p = state.provinces[idx];
                           if (!p || p.inTheater === false) return '';
                           const chk = selectedProvs.includes(idx);
                           return `
                             <label class="peace-prov-item ${chk ? 'is-checked' : ''}">
                               <input type="checkbox" data-peace-prov="${idx}" data-war="${esc(w.id)}" ${chk ? 'checked' : ''} />
                               <span>${p.isCapital ? '★ ' : ''}${esc(p.name)}</span>
                               <span class="tabular meta-line">${getProvincePeaceCost(p, w)} pts</span>
                             </label>
                           `;
                         })
                         .join('')}
                     </div>`
                  : selectedTerms.includes('cede_occupied')
                    ? `<div class="meta-line" style="padding:4px 0;">Nenhuma província inimiga totalmente ocupada ainda.</div>`
                    : '';

              treatyHtml = `
                <details class="compact-disclosure" ${wars.length === 1 ? 'open' : ''}>
                  <summary>Negociar Tratado de Paz (Placar: ${evalRes.myScore >= 0 ? '+' : ''}${evalRes.myScore})</summary>
                  <div class="war-treaty-box" style="margin-top:8px;">
                    <div class="peace-terms-list">${termRows}</div>
                    ${provPickerHtml}
                    <div class="peace-eval-bar ${evalRes.accepted ? 'is-accepted' : 'is-rejected'}">
                      <div>
                        <strong>${evalRes.accepted ? '✓ IA Aceita os Termos' : '✕ IA Recusa os Termos'}</strong>
                        <div class="meta-line">${esc(evalRes.reason)}</div>
                      </div>
                      <span class="tabular peace-eval-score">${isWhite ? 'Paz Branca' : `Custo ${evalRes.totalCost} pts`}</span>
                    </div>
                    <div class="action-row">
                      <button type="button" class="btn btn-sm ${evalRes.accepted ? 'btn-primary' : ''}" data-action="propose-peace" data-war="${esc(w.id)}" ${evalRes.accepted ? '' : 'disabled'}>
                        Assinar Tratado de Paz
                      </button>
                      <button type="button" class="btn btn-sm" data-action="reset-peace-draft" data-war="${esc(w.id)}">
                        Restaurar Paz Branca
                      </button>
                    </div>
                  </div>
                </details>
              `;
            }

            const totalOccCount = occAtkList.length + occDefList.length;

            return `
              <article class="war-card ${w.isCanonical ? 'is-canonical' : ''}">
                <div class="war-card-head">
                  <div>
                    <div class="war-title-row">
                      <h3 class="war-title">${esc(w.name)}</h3>
                      ${w.isCanonical ? '<span class="war-tag is-canon">Canônica</span>' : ''}
                      ${playerInWar ? '<span class="war-tag is-player">Sua Guerra</span>' : ''}
                    </div>
                    <div class="meta-line">${esc(w.cbLabel || 'Conflito')} · Início ${String(w.startDate?.day || 1).padStart(2, '0')}/${String(w.startDate?.month || 1).padStart(2, '0')}/${w.startDate?.year || state.year}</div>
                  </div>
                  <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
                    ${renderInfoIconBtn(
                      `${w.name} · Detalhes`,
                      [
                        w.description || '',
                        `Objetivo (2.5×)::${w.warGoal?.label || 'Superioridade Militar'}`,
                        `Batalhas (fixo)::${w.battlesScore >= 0 ? '+' : ''}${w.battlesScore || 0}`,
                        `Ocupações (gradual)::${w.occupationScore >= 0 ? '+' : ''}${w.occupationScore || 0}`,
                        `Bloqueio::${w.blockadeScore >= 0 ? '+' : ''}${w.blockadeScore || 0}`,
                        w.totalVictoryStatus
                          ? `Forças vivas::Atac. ${w.totalVictoryStatus.atkLivingUnits} unid. · Def. ${w.totalVictoryStatus.defLivingUnits} unid.`
                          : ''
                      ]
                    )}
                    <div class="war-score-big tabular" style="color:${score > 0 ? atkCol : score < 0 ? defCol : 'var(--text-primary)'}">
                      ${score > 0 ? '+' : ''}${score}
                    </div>
                  </div>
                </div>

                <div class="war-sides-row">
                  <div class="war-side">
                    <span class="kpi-label">Atacantes</span>
                    <strong>${esc(atkNames)}</strong>
                    <span class="meta-line tabular">Baixas: ${Math.round(w.attackerCasualties || 0)} · Vitórias: ${w.battlesWonAttacker || 0}</span>
                  </div>
                  <div class="war-side" style="text-align:right;">
                    <span class="kpi-label">Defensores</span>
                    <strong>${esc(defNames)}</strong>
                    <span class="meta-line tabular">Baixas: ${Math.round(w.defenderCasualties || 0)} · Vitórias: ${w.battlesWonDefender || 0}</span>
                  </div>
                </div>

                <div class="war-tug-wrap">
                  <div class="war-tug-bar">
                    <div style="width:${atkBarPct}%;background:${esc(atkCol)};"></div>
                    <div style="width:${100 - atkBarPct}%;background:${esc(defCol)};"></div>
                  </div>
                </div>

                <div class="prov-kv-list">
                  <div class="prov-kv-row">
                    <span class="prov-kv-key">Objetivo (2.5×)</span>
                    <span class="prov-kv-val">${esc(w.warGoal?.label || 'Superioridade Militar')}${w._occStats?.goalHeldByAtk ? ' · ★ Atacante' : w._occStats?.goalHeldByDef ? ' · ★ Defensor' : ''}</span>
                  </div>
                  <div class="prov-kv-row">
                    <span class="prov-kv-key">Composição do Placar</span>
                    <span class="prov-kv-val tabular">
                      Ocup. ${w.occupationScore >= 0 ? '+' : ''}${w.occupationScore || 0}
                      · Bat. ${w.battlesScore >= 0 ? '+' : ''}${w.battlesScore || 0}
                      · Bloq. ${w.blockadeScore >= 0 ? '+' : ''}${w.blockadeScore || 0}
                      ${w.scoreBreakdown?.capitalHeldBy ? ` · ★ Cap. (${w.scoreBreakdown.capitalHeldBy === 'attacker' ? 'Atac.' : 'Def.'})` : ''}
                    </span>
                  </div>
                  <div class="prov-kv-row">
                    <span class="prov-kv-key">Ocupações</span>
                    <span class="prov-kv-val tabular">${occAtkList.length}/${w.totalVictoryStatus?.defProvsTotal ?? '?'} atac. · ${occDefList.length}/${w.totalVictoryStatus?.atkProvsTotal ?? '?'} def.</span>
                  </div>
                </div>

                ${
                  warBattles.length > 0
                    ? `<details class="compact-disclosure" open>
                         <summary>Batalhas em curso (${warBattles.length})</summary>
                         <div class="war-occ-row" style="margin-top:8px;">
                           ${warBattles
                             .slice(0, 6)
                             .map(
                               (b) =>
                                 `<button type="button" class="war-loc-btn is-battle" data-action="focus-battle" data-battle="${esc(b.id)}">⚔ ${esc(b.locationName)} (Dia ${b.days || 1})</button>`
                             )
                             .join('')}
                         </div>
                       </details>`
                    : ''
                }

                ${
                  activeSieges.length > 0
                    ? `<details class="compact-disclosure">
                         <summary>Cercos ativos (${activeSieges.length})</summary>
                         <div class="war-occ-row" style="margin-top:8px;">
                           ${activeSieges
                             .slice(0, 6)
                             .map(
                               (p) =>
                                 `<button type="button" class="war-loc-btn is-siege" data-action="focus-prov" data-prov="${p.idx}">⏳ ${esc(p.name)} · Cerco ${Math.round(p.occupationProgress)}%</button>`
                             )
                             .join('')}
                         </div>
                       </details>`
                    : ''
                }

                ${
                  totalOccCount > 0
                    ? `<details class="compact-disclosure">
                         <summary>Províncias ocupadas (${totalOccCount})</summary>
                         <div class="war-occ-row" style="margin-top:8px;">
                           ${[...occAtkList, ...occDefList]
                             .slice(0, 8)
                             .map(
                               (p) =>
                                 `<button type="button" class="war-loc-btn" data-action="focus-prov" data-prov="${p.idx}">⚑ ${esc(p.name)} (${esc(p.occupiedBy)})</button>`
                             )
                             .join('')}
                         </div>
                       </details>`
                    : ''
                }

                ${
                  Array.isArray(w.battleHistory) && w.battleHistory.length > 0
                    ? `<details class="compact-disclosure">
                         <summary>Batalhas registradas (${w.battleHistory.length})</summary>
                         <div class="war-occ-row" style="margin-top:8px;">
                           ${w.battleHistory
                             .slice(0, 4)
                             .map(
                               (bh) =>
                                 `<span class="meta-line tabular" style="background:rgba(15,23,36,0.65);border:1px solid var(--border-hair);padding:2px 6px;border-radius:4px;">⚔ ${esc(bh.locationName)} (${esc(state.countries[bh.winnerId]?.baseName || bh.winnerId)}${bh.scoreDelta ? ` +${bh.scoreDelta} pts` : ''})</span>`
                             )
                             .join('')}
                         </div>
                       </details>`
                    : ''
                }

                ${treatyHtml}
              </article>
            `;
          })
          .join('');

  return `
    ${pageTopHtml}
    ${subTabsHtml}
    ${renderCategorySection('Conflitos em Andamento', `<div class="war-cards-stack">${activeHtml}</div>`, {
      sub: wars.length > 0 ? `${wars.length} guerra(s) ativa(s)` : 'Sem conflitos ativos'
    })}
  `;
}

export function renderReportsTab(state, uiState = {}) {
  const player = state.countries[state.playerCountryId];
  const sub = ['global_paises', 'global_provincias', 'individual'].includes(uiState.reportsSubTab)
    ? uiState.reportsSubTab
    : 'global_paises';
  const search = (uiState.reportsSearch || '').trim().toLowerCase();
  const contFilter = uiState.reportsContinent || 'ALL';
  const provScope = uiState.reportsProvScope || 'all';
  const terrainFilter = uiState.reportsTerrain || 'ALL';
  const { ranked, rankById } = computeGlobalRanking(state);
  const activeProvs = (state.provinces || []).filter((p) => p && p.inTheater !== false);
  const playerRank = rankById[player?.id] || { rank: '—', score: 0, tierLabel: 'Nação' };

  const pageTopHtml = renderPageTop({
    title: 'Relatórios',
    role: 'Panorama global e individual de nações e províncias. Eficiências e saldos completos são exclusivos do seu país.',
    metaHtml: `${ranked.length} nações ativas · ${activeProvs.length} províncias no teatro · #${playerRank.rank} (${esc(player?.baseName || state.playerCountryId)})`,
    info: {
      title: 'Política de Inteligência dos Relatórios',
      meta: `${esc(player?.name || state.playerCountryId)} · Ano ${state.year}`,
      lines: [
        `Seu país (${esc(player?.baseName || state.playerCountryId)})::Acesso completo a eficiências (Adm/Fabril/Pesquisa/Estabilidade), receitas, despesas, PIB e balanços provinciais.`,
        'Nações estrangeiras::Acesso público a posição global, regime, extensão territorial, prestígio, infâmia e faixa populacional estimada.',
        'Províncias estrangeiras::Dados geográficos, bioma/relevo e commodity primária públicos; eficiência e balanço interno bloqueados.'
      ]
    }
  });

  const subTabsHtml = renderSubTabs(
    'data-reports-sub',
    [
      { id: 'global_paises', label: `Global · Países (${ranked.length})` },
      { id: 'global_provincias', label: `Global · Províncias (${activeProvs.length})` },
      { id: 'individual', label: 'Relatório Individual' }
    ],
    sub,
    'Submenus de relatórios'
  );

  let bodyHtml = '';

  if (sub === 'global_paises') {
    const filteredCountries = ranked.filter((row) => {
      const c = row.country;
      if (!c) return false;
      if (contFilter !== 'ALL' && c.continentId !== contFilter) return false;
      if (search && !c.name.toLowerCase().includes(search) && !c.baseName.toLowerCase().includes(search) && !c.id.toLowerCase().includes(search)) {
        return false;
      }
      return true;
    });

    const pPe = player?.popEffects || { adminPct: 0, workforcePct: 0, researchPct: 0, stabilityPct: 0 };
    const pNet = (player?.monthlyIncome || 0) - (player?.monthlyExpense || 0);

    const kpiHtml = `
      <div class="prov-kpi-strip">
        <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
          'Posição Global do Seu País',
          [
            `Classificação::#${playerRank.rank} (${playerRank.tierLabel})`,
            `Pontuação::${playerRank.score} pts`,
            `Províncias::${player?.provinceCount || 0} estados`
          ]
        )}>
          <span class="kpi-label">Seu Ranking</span>
          <span class="prov-stat-val tabular">#${playerRank.rank} · ${playerRank.score} pts</span>
          <span class="meta-line">${esc(playerRank.tierLabel)}</span>
        </button>
        <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
          'Eficiências do Seu Estado',
          [
            `Administração::${pPe.adminPct}%`,
            `Força Fabril::${pPe.workforcePct}%`,
            `Pesquisa::${pPe.researchPct}%`,
            `Estabilidade::${pPe.stabilityPct}%`
          ]
        )}>
          <span class="kpi-label">Suas Eficiências</span>
          <span class="prov-stat-val tabular">${pPe.adminPct}% · ${pPe.workforcePct}%</span>
          <span class="meta-line tabular">Pesq. ${pPe.researchPct}% · Estab. ${pPe.stabilityPct}%</span>
        </button>
        <div class="prov-stat-cell">
          <span class="kpi-label">Seu PIB · Saldo/mês</span>
          <span class="prov-stat-val tabular">${fmtMoney(player?.gdp || 0)}</span>
          <span class="meta-line tabular" style="color:${pNet >= 0 ? 'var(--positive)' : 'var(--negative)'}">${pNet >= 0 ? '+' : ''}${fmtMoney(pNet)}/mês</span>
        </div>
        <div class="prov-stat-cell">
          <span class="kpi-label">Cobertura Global</span>
          <span class="prov-stat-val tabular">${filteredCountries.length} nações</span>
          <span class="meta-line">🔒 Dados internos de NPCs ocultos</span>
        </div>
      </div>
    `;

    const contBtns = [
      { id: 'ALL', label: 'Todos' },
      ...Object.values(CONTINENT_MAP).map((c) => ({ id: c.id, label: c.name }))
    ]
      .map(
        (f) => `<button type="button" class="btn btn-sm ${contFilter === f.id ? 'btn-primary' : ''}" data-report-continent="${f.id}">${esc(f.label)}</button>`
      )
      .join('');

    const rowsHtml = filteredCountries.length === 0
      ? `<p class="meta-line">Nenhuma nação encontrada para o filtro atual.</p>`
      : filteredCountries
          .map((row) => {
            const c = row.country;
            const isOwn = hasStrictOwnCountryIntel(state, state.playerCountryId, c.id);
            const gov = GOVERNMENTS[c.government] || GOVERNMENTS.presidential_republic;
            const pe = c.popEffects || {};
            const net = (c.monthlyIncome || 0) - (c.monthlyExpense || 0);
            return `
              <div class="report-row ${isOwn ? 'is-own-row' : ''}">
                <div class="report-row-main">
                  <div class="report-row-title">
                    <span class="tabular" style="color:var(--accent);font-weight:700;">#${row.rank}</span>
                    <span class="country-flag country-flag--compact" aria-hidden="true">${getCountryFlag(c, state.year)}</span>
                    <strong>${esc(c.name)}</strong>
                    ${isOwn ? `<span class="report-own-pill">★ Seu País</span>` : ''}
                    ${renderTierBadge(row.tierId, row.tierLabel)}
                  </div>
                  <div class="meta-line tabular">
                    ${esc(gov.short || gov.name)} · ${c.provinceCount} prov. · Prest. ${c.prestige || 0} · Infâmia ${Number(c.infamy || 0).toFixed(1)} · Pop. ${
                      isOwn ? fmtPop(c.totalPop || 0) : `${formatApproxPopRange(c.totalPop)} (est.)`
                    }
                  </div>
                  ${
                    isOwn
                      ? `<div class="report-metrics-line tabular">
                           <span>PIB <strong>${fmtMoney(c.gdp || 0)}</strong></span>
                           <span>Saldo <strong style="color:${net >= 0 ? 'var(--positive)' : 'var(--negative)'}">${net >= 0 ? '+' : ''}${fmtMoney(net)}/mês</strong></span>
                           <span>Adm <strong>${pe.adminPct || 0}%</strong></span>
                           <span>Fab <strong>${pe.workforcePct || 0}%</strong></span>
                           <span>Pesq <strong>${pe.researchPct || 0}%</strong></span>
                           <span>Estab <strong>${pe.stabilityPct || 0}%</strong></span>
                         </div>`
                      : `<div class="report-locked-inline">🔒 Eficiências, PIB e orçamento restritos ao país soberano</div>`
                  }
                </div>
                <div class="report-row-actions">
                  <button type="button" class="btn btn-sm btn-primary" data-action="open-country-report" data-country="${esc(c.id)}">Individual</button>
                  <button type="button" class="btn btn-sm" data-action="focus-country" data-country="${esc(c.id)}">Mapa</button>
                </div>
              </div>
            `;
          })
          .join('');

    bodyHtml = `
      <div class="prov-section" role="tabpanel" aria-label="Relatório global de países">
        ${kpiHtml}
        <div class="reports-filter-box">
          <input id="inp-reports-search" type="search" class="select-control" value="${esc(uiState.reportsSearch || '')}" placeholder="Buscar país ou sigla..." aria-label="Buscar país no relatório" />
          <div class="action-row">${contBtns}</div>
        </div>
        ${renderCategorySection('Comparativo Global das Nações', `<div class="reports-list">${rowsHtml}</div>`, {
          sub: `${filteredCountries.length} nação(ões) · Completo apenas para ${esc(player?.baseName || state.playerCountryId)}`
        })}
      </div>
    `;
  } else if (sub === 'global_provincias') {
    const filteredProvs = activeProvs
      .filter((p) => {
        const isOwn = hasStrictOwnProvinceIntel(state, state.playerCountryId, p);
        if (provScope === 'own' && !isOwn) return false;
        if (provScope === 'foreign' && isOwn) return false;
        if (terrainFilter !== 'ALL' && (p.terrain || 'plains') !== terrainFilter) return false;
        if (search) {
          const owner = state.countries[p.ownerId];
          const hay = `${p.name} ${p.id} ${owner?.name || ''} ${owner?.baseName || ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aOwn = a.ownerId === state.playerCountryId ? 1 : 0;
        const bOwn = b.ownerId === state.playerCountryId ? 1 : 0;
        if (aOwn !== bOwn) return bOwn - aOwn;
        return (b.population || 0) - (a.population || 0);
      });

    const scopeBtns = [
      { id: 'all', label: 'Todas' },
      { id: 'own', label: `Suas (${player?.provinceCount || 0})` },
      { id: 'foreign', label: 'Estrangeiras' }
    ]
      .map(
        (s) => `<button type="button" class="btn btn-sm ${provScope === s.id ? 'btn-primary' : ''}" data-report-scope="${s.id}">${esc(s.label)}</button>`
      )
      .join('');

    const terrainBtns = [
      { id: 'ALL', label: 'Todos Relevo' },
      { id: 'mountain', label: 'Montanhas' },
      { id: 'hills', label: 'Colinas' },
      { id: 'forest', label: 'Florestas' },
      { id: 'jungle', label: 'Selvas' },
      { id: 'savanna', label: 'Savana/Cerrado' },
      { id: 'steppe', label: 'Estepe' },
      { id: 'desert', label: 'Desertos' },
      { id: 'tundra', label: 'Tundra/Gelo' },
      { id: 'marsh', label: 'Pântanos' },
      { id: 'urban', label: 'Urbanas' },
      { id: 'plains', label: 'Planícies' }
    ]
      .map(
        (t) => `<button type="button" class="btn btn-sm ${terrainFilter === t.id ? 'btn-primary' : ''}" data-report-terrain="${t.id}">${esc(t.label)}</button>`
      )
      .join('');

    const visibleSlice = filteredProvs.slice(0, 60);
    const provRowsHtml = visibleSlice.length === 0
      ? `<p class="meta-line">Nenhuma província encontrada para os filtros selecionados.</p>`
      : visibleSlice
          .map((p) => {
            const isOwn = hasStrictOwnProvinceIntel(state, state.playerCountryId, p);
            const owner = state.countries[p.ownerId];
            const tInfo = getTerrainInfo(p.terrain);
            const rgo = RESOURCE_MAP[p.rgo];
            const econ = p.economy || {};
            const pe = p.popEffects || {};
            const netD = econ.dailyNetBalance ?? (econ.netBalance ?? 0) / 30;
            return `
              <div class="report-row ${isOwn ? 'is-own-row' : ''}">
                <div class="report-row-main">
                  <div class="report-row-title">
                    <span class="swatch" style="background:${esc(owner?.color || '#64748B')};width:9px;height:9px;"></span>
                    <strong>${p.isCapital ? '★ ' : ''}${esc(p.name)}</strong>
                    ${isOwn ? `<span class="report-own-pill">Sua</span>` : ''}
                    <span class="meta-line">${esc(owner?.baseName || p.ownerId)}</span>
                  </div>
                  <div class="meta-line tabular">
                    ${esc(tInfo.label)} · ${esc(rgo?.name || p.rgo)} · Infra ${p.infraLevel}/5 · Pop. ${
                      isOwn ? fmtPop(p.population || 0) : formatApproxPopRange(p.population)
                    }
                  </div>
                  ${
                    isOwn
                      ? `<div class="report-metrics-line tabular">
                           <span>RGO <strong>${(econ.dailyRgoOutput ?? (econ.rgoOutput ?? 0) / 30).toFixed(2)}/d</strong></span>
                           <span>Saldo <strong style="color:${netD >= 0 ? 'var(--positive)' : 'var(--negative)'}">${netD >= 0 ? '+' : ''}£${netD.toFixed(2)}/d</strong></span>
                           <span>Adm <strong>${pe.adminPct || 0}%</strong></span>
                           <span>Fab <strong>${pe.workforcePct || 0}%</strong></span>
                           <span>Estab <strong>${pe.stabilityPct || 0}%</strong></span>
                         </div>`
                      : `<div class="report-locked-inline">🔒 Eficiências, produção exata e saldo restritos ao soberano</div>`
                  }
                </div>
                <div class="report-row-actions">
                  <button type="button" class="btn btn-sm" data-action="focus-prov" data-prov="${p.idx}">Inspecionar</button>
                </div>
              </div>
            `;
          })
          .join('');

    bodyHtml = `
      <div class="prov-section" role="tabpanel" aria-label="Relatório global de províncias">
        <div class="reports-filter-box">
          <input id="inp-reports-search" type="search" class="select-control" value="${esc(uiState.reportsSearch || '')}" placeholder="Buscar província ou país..." aria-label="Buscar província no relatório" />
          <div class="action-row">${scopeBtns}</div>
          <div class="action-row">${terrainBtns}</div>
        </div>
        ${renderCategorySection(
          'Inventário Global de Províncias',
          `<div class="reports-list">${provRowsHtml}</div>`,
          {
            sub: `Exibindo ${visibleSlice.length} de ${filteredProvs.length} províncias · Dados completos só para suas províncias`
          }
        )}
      </div>
    `;
  } else {
    const targetId = state.countries[uiState.reportCountryId]?.provinceCount > 0 ? uiState.reportCountryId : state.playerCountryId;
    const target = state.countries[targetId] || player;
    const isOwn = hasStrictOwnCountryIntel(state, state.playerCountryId, target.id);
    const tRank = rankById[target.id] || { rank: '—', score: 0, tierLabel: 'Nação' };
    const gov = GOVERNMENTS[target.government] || GOVERNMENTS.presidential_republic;
    const ideo = IDEOLOGIES.find((i) => i.id === target.ideology);
    const cont = CONTINENT_MAP[target.continentId];
    const targetProvs = activeProvs.filter((p) => p.ownerId === target.id).sort((a, b) => (b.population || 0) - (a.population || 0));

    const countryOpts = ranked
      .map(
        (r) => `<option value="${esc(r.country.id)}" ${r.country.id === target.id ? 'selected' : ''}>#${r.rank} · ${esc(r.country.name)}${r.country.id === state.playerCountryId ? ' (Seu País ★)' : ''}</option>`
      )
      .join('');

    const selectorHtml = `
      <div class="reports-selector-row">
        <select id="sel-report-country" class="select-control" aria-label="Selecionar nação para relatório individual">${countryOpts}</select>
        ${
          !isOwn
            ? `<button type="button" class="btn btn-sm btn-primary" data-action="open-country-report" data-country="${esc(state.playerCountryId)}">Meu País</button>`
            : ''
        }
      </div>
    `;

    if (isOwn) {
      const pe = target.popEffects || { adminPct: 0, workforcePct: 0, researchPct: 0, stabilityPct: 0 };
      const ts = target.tradeStats || {};
      const netM = (target.monthlyIncome || 0) - (target.monthlyExpense || 0);
      const netD = (target.dailyIncome || 0) - (target.dailyExpense || 0);

      // Agrupamento causal por terreno/bioma
      const byTerrain = new Map();
      for (const p of targetProvs) {
        const key = p.terrain || 'plains';
        if (!byTerrain.has(key)) {
          byTerrain.set(key, { key, count: 0, pop: 0, adminSum: 0, workSum: 0, netSum: 0 });
        }
        const b = byTerrain.get(key);
        const pPop = Math.max(1, p.population || 1);
        b.count += 1;
        b.pop += p.population || 0;
        b.adminSum += (p.popEffects?.adminPct || 0) * pPop;
        b.workSum += (p.popEffects?.workforcePct || 0) * pPop;
        b.netSum += p.economy?.dailyNetBalance ?? (p.economy?.netBalance ?? 0) / 30;
      }

      const terrainRowsHtml = Array.from(byTerrain.values())
        .sort((a, b) => b.pop - a.pop)
        .map((b) => {
          const tInfo = getTerrainInfo(b.key);
          const avgAdm = Math.round(b.adminSum / Math.max(1, b.pop));
          const avgFab = Math.round(b.workSum / Math.max(1, b.pop));
          return `
            <div class="prov-kv-row">
              <span class="prov-kv-key">${esc(tInfo.label)} (${b.count} prov.) · ${fmtPop(b.pop)}</span>
              <span class="prov-kv-val tabular">Adm ${avgAdm}% · Fab ${avgFab}% · ${b.netSum >= 0 ? '+' : ''}£${b.netSum.toFixed(1)}/d</span>
            </div>
          `;
        })
        .join('');

      const ownProvAuditHtml = targetProvs
        .map((p) => {
          const tInfo = getTerrainInfo(p.terrain);
          const rgo = RESOURCE_MAP[p.rgo];
          const pPe = p.popEffects || {};
          const econ = p.economy || {};
          const pNetD = econ.dailyNetBalance ?? (econ.netBalance ?? 0) / 30;
          return `
            <div class="report-row is-own-row">
              <div class="report-row-main">
                <div class="report-row-title">
                  <strong>${p.isCapital ? '★ ' : ''}${esc(p.name)}</strong>
                  <span class="meta-line">${esc(tInfo.label)} · ${esc(rgo?.name || p.rgo)} · Nv. ${p.infraLevel}/5</span>
                </div>
                <div class="report-metrics-line tabular">
                  <span>Pop <strong>${fmtPop(p.population || 0)}</strong></span>
                  <span>RGO <strong>${(econ.dailyRgoOutput ?? (econ.rgoOutput ?? 0) / 30).toFixed(2)}/d</strong></span>
                  <span>Saldo <strong style="color:${pNetD >= 0 ? 'var(--positive)' : 'var(--negative)'}">${pNetD >= 0 ? '+' : ''}£${pNetD.toFixed(2)}/d</strong></span>
                  <span>Adm <strong>${pPe.adminPct || 0}%</strong></span>
                  <span>Fab <strong>${pPe.workforcePct || 0}%</strong></span>
                  <span>Pesq <strong>${pPe.researchPct || 0}%</strong></span>
                  <span>Estab <strong>${pPe.stabilityPct || 0}%</strong></span>
                </div>
              </div>
              <div class="report-row-actions">
                <button type="button" class="btn btn-sm" data-action="focus-prov" data-prov="${p.idx}">Abrir</button>
              </div>
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div class="prov-section" role="tabpanel" aria-label="Relatório individual do país">
          ${selectorHtml}
          <div class="diplo-hero" style="border-left:5px solid ${esc(target.color)};">
            <div class="diplo-hero-top">
              <div>
                <div class="list-title">${esc(target.name)} <span class="report-own-pill">★ Acesso Integral</span></div>
                <div class="meta-line">${esc(gov.name)}${ideo ? ` · ${esc(ideo.name)}` : ''} · ${esc(cont?.name || target.continentId)} · ${targetProvs.length} províncias</div>
              </div>
              <span class="rank-badge tabular">#${tRank.rank}</span>
            </div>
          </div>

          <div class="prov-kpi-strip">
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'Eficiência Administrativa',
              [
                `Valor atual::${pe.adminPct}%`,
                'Calculada a partir da proporção real de burocratas, alfabetização, infraestrutura e modificação topográfica das suas províncias.'
              ]
            )}>
              <span class="kpi-label">Eficiência Adm.</span>
              <span class="prov-stat-val tabular">${pe.adminPct}%</span>
              <span class="meta-line">Arrecadação & gestão</span>
            </button>
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'Eficiência de Força Fabril',
              [
                `Valor atual::${pe.workforcePct}%`,
                'Determinada pela cobertura de operários/caixeiros sobre o total de fábricas ativas e relevo produtivo.'
              ]
            )}>
              <span class="kpi-label">Força Fabril</span>
              <span class="prov-stat-val tabular">${pe.workforcePct}%</span>
              <span class="meta-line">Cobertura industrial</span>
            </button>
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'Eficiência de Pesquisa',
              [
                `Valor atual::${pe.researchPct}%`,
                'Impulsionada por intelectuais, clero educador e taxa média ponderada de alfabetização.'
              ]
            )}>
              <span class="kpi-label">Pesquisa</span>
              <span class="prov-stat-val tabular">${pe.researchPct}%</span>
              <span class="meta-line tabular">Alfabetização ${target.avgLiteracy || 0}%</span>
            </button>
            <button type="button" class="prov-stat-cell is-interactive" ${infoAttrs(
              'Estabilidade Produtiva',
              [
                `Valor atual::${pe.stabilityPct}%`,
                `Militância média::${Number(target.avgMilitancy || 0).toFixed(2)}`,
                'Reflete militância local, ocupações militares e atrito geográfico.'
              ]
            )}>
              <span class="kpi-label">Estabilidade</span>
              <span class="prov-stat-val tabular">${pe.stabilityPct}%</span>
              <span class="meta-line tabular">Militância ${Number(target.avgMilitancy || 0).toFixed(2)}</span>
            </button>
          </div>

          ${renderCategorySection(
            'Contabilidade & Macroeconomia Nacional',
            `<div class="prov-kv-list">
              <div class="prov-kv-row"><span class="prov-kv-key">Tesouro & Saldo Diário</span><span class="prov-kv-val tabular">${fmtMoney(target.treasury || 0)} (${netD >= 0 ? '+' : ''}£${netD.toFixed(2)}/d)</span></div>
              <div class="prov-kv-row"><span class="prov-kv-key">Receita / Despesa Mensal</span><span class="prov-kv-val tabular">${fmtMoney(target.monthlyIncome || 0)} / ${fmtMoney(target.monthlyExpense || 0)} (${netM >= 0 ? '+' : ''}${fmtMoney(netM)})</span></div>
              <div class="prov-kv-row"><span class="prov-kv-key">PIB & Produção (RGO + Ind.)</span><span class="prov-kv-val tabular">${fmtMoney(target.gdp || 0)} · RGO ${fmtMoney(ts.rgoValue || 0)} + Ind. ${fmtMoney(ts.industryValue || 0)}</span></div>
              <div class="prov-kv-row"><span class="prov-kv-key">Balança Comercial</span><span class="prov-kv-val tabular">Exp ${fmtMoney(ts.exportsValue || 0)} · Imp ${fmtMoney(ts.importsValue || 0)} (${(ts.tradeBalance || 0) >= 0 ? '+' : ''}${fmtMoney(ts.tradeBalance || 0)})</span></div>
              <div class="prov-kv-row"><span class="prov-kv-key">Força Militar & Reservistas</span><span class="prov-kv-val tabular">${target.militaryPower || 0} pts · ${fmtPop(target.popEffects?.manpowerK || 0)}</span></div>
            </div>`
          )}

          ${renderCategorySection(
            'Desempenho por Relevo & Bioma',
            `<div class="prov-kv-list">${terrainRowsHtml}</div>`,
            { sub: 'Agregação ponderada por população' }
          )}

          ${renderCategorySection(
            `Auditoria Provincial (${targetProvs.length})`,
            `<div class="reports-list">${ownProvAuditHtml}</div>`,
            { sub: 'Eficiências e balanço diário de cada província própria' }
          )}
        </div>
      `;
    } else {
      const visionCtx = buildVisionContext(state, state.playerCountryId);
      const milIntel = getMaskedMilitaryIntel(state, state.playerCountryId, target.id, visionCtx);
      const rel = state.diplomacy?.[makePairKey(state.playerCountryId, target.id)];
      const relSum = summarizeRelation(rel, state.playerCountryId);

      const foreignProvHtml = targetProvs
        .map((p) => {
          const tInfo = getTerrainInfo(p.terrain);
          const rgo = RESOURCE_MAP[p.rgo];
          return `
            <div class="report-row">
              <div class="report-row-main">
                <div class="report-row-title">
                  <strong>${p.isCapital ? '★ ' : ''}${esc(p.name)}</strong>
                  <span class="meta-line">${esc(tInfo.label)} · ${esc(rgo?.name || p.rgo)}</span>
                </div>
                <div class="meta-line tabular">Pop. est. ${formatApproxPopRange(p.population)} · Infra ${p.infraLevel}/5 · 🔒 Interno restrito</div>
              </div>
              <div class="report-row-actions">
                <button type="button" class="btn btn-sm" data-action="focus-prov" data-prov="${p.idx}">Mapa</button>
              </div>
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div class="prov-section" role="tabpanel" aria-label="Relatório individual estrangeiro restrito">
          ${selectorHtml}
          <div class="reports-lock-banner">
            <strong>🔒 Acesso Restrito ao País Soberano</strong>
            <span>Eficiências internas, orçamento, reservas, estoques e balanços provinciais de <strong>${esc(target.name)}</strong> são confidenciais. Apenas indicadores diplomáticos e geográficos públicos são exibidos.</span>
          </div>

          <div class="diplo-hero" style="border-left:5px solid ${esc(target.color)};">
            <div class="diplo-hero-top">
              <div>
                <div class="list-title">${esc(target.name)} ${renderTierBadge(tRank.tierId, tRank.tierLabel)}</div>
                <div class="meta-line">${esc(gov.name)}${ideo ? ` · ${esc(ideo.name)}` : ''} · ${esc(cont?.name || target.continentId)} · ${targetProvs.length} províncias</div>
              </div>
              <span class="rank-badge tabular">#${tRank.rank}</span>
            </div>
            <div class="action-row" style="margin-top:8px;">
              <button type="button" class="btn btn-sm btn-primary" data-action="open-diplo-target" data-country="${esc(target.id)}">Abrir Diplomacia</button>
              <button type="button" class="btn btn-sm" data-action="focus-country" data-country="${esc(target.id)}">Localizar no Mapa</button>
            </div>
          </div>

          <div class="prov-kpi-strip">
            <div class="prov-stat-cell">
              <span class="kpi-label">Posição & Prestígio</span>
              <span class="prov-stat-val tabular">#${tRank.rank} · ${target.prestige || 0}</span>
              <span class="meta-line">Infâmia ${Number(target.infamy || 0).toFixed(1)}</span>
            </div>
            <div class="prov-stat-cell">
              <span class="kpi-label">População (Faixa)</span>
              <span class="prov-stat-val tabular">${formatApproxPopRange(target.totalPop)}</span>
              <span class="meta-line">Censo exato restrito</span>
            </div>
            <div class="prov-stat-cell">
              <span class="kpi-label">Militar (Inteligência)</span>
              <span class="prov-stat-val tabular">${esc(milIntel.label)}</span>
              <span class="meta-line">${esc(milIntel.tierLabel)}</span>
            </div>
            <div class="prov-stat-cell">
              <span class="kpi-label">Eficiências & Orçamento</span>
              <span class="prov-stat-val">🔒 Restrito</span>
              <span class="meta-line">Relação: ${esc(relSum.label)}</span>
            </div>
          </div>

          ${renderCategorySection(
            `Territórios Públicos (${targetProvs.length})`,
            `<div class="reports-list">${foreignProvHtml}</div>`,
            { sub: 'Geografia visível; estatísticas econômicas internas bloqueadas' }
          )}
        </div>
      `;
    }
  }

  return `
    ${pageTopHtml}
    ${subTabsHtml}
    ${bodyHtml}
  `;
}
