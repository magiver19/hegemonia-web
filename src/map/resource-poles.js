import { getRoutingTopology } from '../engine/unit-routing.js';
import { ALL_PROVINCES, getEraKeyForYear } from '../data/provinces/index.js';
import { getRegionalHistoricalResource } from '../data/resource-history.js';

const indexCache = new WeakMap();
const industrialCache = new WeakMap();
const ERA_KEYS = [1900, 1919, 1936, 1950, 1991, 2026];

function selectHistoricalValue(value, year) {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) return value;
  const numericKeys = Object.keys(value)
    .map(Number)
    .filter((key) => Number.isFinite(key))
    .sort((a, b) => a - b);
  if (!numericKeys.length) return value;
  const chosen = numericKeys.filter((key) => key <= year).pop() ?? numericKeys[0];
  return value[chosen] ?? value[String(chosen)];
}

/** Recurso efetivo da província na data atual, com fallback para saves antigos. */
export function getActiveResourceId(prov, year = 1900) {
  const regional = getRegionalHistoricalResource(prov, year);
  if (regional) return regional;
  const source = prov?.historicalResources ?? prov?.resourceByEra ?? prov?.rgoByEra ?? prov?.rgoHistory ?? prov?.historicalRgo;
  const selected = selectHistoricalValue(source, year);
  if (typeof selected === 'string') return selected;
  if (selected && typeof selected === 'object') {
    const nested = selected.rgo ?? selected.resourceId ?? selected.id;
    if (typeof nested === 'string') return nested;
  }
  const byYear = selectHistoricalValue(prov?.rgoByYear, year);
  return typeof byYear === 'string' ? byYear : (prov?.rgo || null);
}

export function getHistoricalOwnerId(prov, year = 1900, idx = -1) {
  const owners = prov?.owners ?? prov?.historicalOwners ?? (idx >= 0 ? ALL_PROVINCES[idx]?.owners : null);
  const eraKey = getEraKeyForYear(Number.isFinite(year) ? year : 1900);
  return owners?.[eraKey] || prov?.ownerId || prov?.modernCountryId || '';
}

function factoryLevelTotal(prov) {
  return Object.values(prov?.factories || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
}

function poleScore(prov) {
  const factories = factoryLevelTotal(prov);
  const infra = Number(prov?.infraLevel || 0);
  const population = Number(prov?.population || 0);
  const output = Number(prov?.economy?.rgoOutput || 0);
  return factories * 10000 + infra * 300 + Math.log10(Math.max(1, population)) * 18 + output;
}

function makeCacheKey(provinces, year) {
  return `${year}|${provinces.map((p, idx) => `${idx}:${getHistoricalOwnerId(p, year, idx)}:${getActiveResourceId(p, year) || ''}:${factoryLevelTotal(p)}:${p?.infraLevel || 0}:${p?.population || 0}:${p?.economy?.rgoOutput || 0}`).join('|')}`;
}

function buildIndex(provinces, year) {
  const landAdj = getRoutingTopology()?.landAdj || [];
  const visited = new Uint8Array(provinces.length);
  const components = [];

  for (let start = 0; start < provinces.length; start++) {
    const seed = provinces[start];
    const seedResource = getActiveResourceId(seed, year);
    const seedOwner = getHistoricalOwnerId(seed, year, start);
    if (!seed || !seedResource || seed.inTheater === false || visited[start]) continue;
    const queue = [start];
    const members = [];
    visited[start] = 1;

    while (queue.length) {
      const idx = queue.pop();
      const prov = provinces[idx];
      if (!prov || getHistoricalOwnerId(prov, year, idx) !== seedOwner || getActiveResourceId(prov, year) !== seedResource || prov.inTheater === false) continue;
      members.push(idx);
      for (const next of landAdj[idx] || []) {
        if (visited[next]) continue;
        const candidate = provinces[next];
        if (candidate?.inTheater !== false && getHistoricalOwnerId(candidate, year, next) === seedOwner && getActiveResourceId(candidate, year) === seedResource) {
          visited[next] = 1;
          queue.push(next);
        }
      }
    }
    if (members.length) components.push(members);
  }

  const result = new Map();
  for (const component of components) {
    // A conectividade completa serve apenas para descobrir a mancha de recurso.
    // A hierarquia visual/econômica é local: polo + vizinhos imediatos, nunca
    // uma cadeia inteira de províncias que deixa o polo distante do satélite.
    const remaining = new Set(component);
    while (remaining.size) {
      let poleIdx = [...remaining][0];
      for (const idx of remaining) if (poleScore(provinces[idx]) > poleScore(provinces[poleIdx])) poleIdx = idx;
      const members = [poleIdx];
      for (const next of landAdj[poleIdx] || []) if (remaining.has(next)) members.push(next);
      for (const idx of members) remaining.delete(idx);
      const ordered = members.slice().sort((a, b) => a === poleIdx ? -1 : b === poleIdx ? 1 : String(provinces[a]?.name || '').localeCompare(String(provinces[b]?.name || ''), 'pt-BR'));
      const totalOutput = members.reduce((sum, idx) => sum + Number(provinces[idx]?.economy?.rgoOutput || 0), 0);
      for (const idx of members) {
        const isPole = idx === poleIdx;
        const output = Number(provinces[idx]?.economy?.rgoOutput || 0);
        result.set(idx, {
          role: isPole ? 'pole' : 'satellite', poleIdx, memberIdxs: ordered, memberCount: members.length,
          satelliteCount: Math.max(0, members.length - 1), totalOutput,
          outputShare: totalOutput > 0 ? output / totalOutput : 0,
          historicalOwnerId: getHistoricalOwnerId(provinces[idx], year, idx),
          resourceId: getActiveResourceId(provinces[idx], year),
          absorptionLabel: isPole ? 'Alta absorção industrial' : 'Extração subsequente',
          extractionLabel: isPole ? 'Extração concentrada' : 'Extração complementar'
        });
      }
    }
  }
  return result;
}

export function getResourcePoleIndex(provinces, year = 1900) {
  if (!Array.isArray(provinces)) return new Map();
  const cached = indexCache.get(provinces);
  const key = makeCacheKey(provinces, year);
  if (cached?.key === key) return cached.index;
  const index = buildIndex(provinces, year);
  indexCache.set(provinces, { key, index });
  return index;
}

export function getResourcePoleInfo(provinces, provIdx, year = 1900) {
  return getResourcePoleIndex(provinces, year).get(provIdx) || null;
}

export function getIndustrialPoleIndex(provinces) {
  if (!Array.isArray(provinces)) return new Map();
  const key = provinces.map((p, idx) => `${idx}:${p?.ownerId || ''}:${factoryLevelTotal(p)}`).join('|');
  const cached = industrialCache.get(provinces);
  if (cached?.key === key) return cached.index;
  const landAdj = getRoutingTopology()?.landAdj || [];
  const visited = new Uint8Array(provinces.length);
  const result = new Map();
  for (let start = 0; start < provinces.length; start++) {
    if (visited[start] || factoryLevelTotal(provinces[start]) <= 0) continue;
    const ownerId = provinces[start]?.ownerId;
    const queue = [start]; const members = []; visited[start] = 1;
    while (queue.length) {
      const idx = queue.pop(); const prov = provinces[idx];
      if (!prov || prov.ownerId !== ownerId || factoryLevelTotal(prov) <= 0) continue;
      members.push(idx);
      for (const next of landAdj[idx] || []) if (!visited[next] && provinces[next]?.ownerId === ownerId && factoryLevelTotal(provinces[next]) > 0) { visited[next] = 1; queue.push(next); }
    }
    if (!members.length) continue;
    let poleIdx = members[0];
    for (const idx of members.slice(1)) if (poleScore(provinces[idx]) > poleScore(provinces[poleIdx])) poleIdx = idx;
    const ordered = members.slice().sort((a, b) => a === poleIdx ? -1 : b === poleIdx ? 1 : String(provinces[a]?.name || '').localeCompare(String(provinces[b]?.name || ''), 'pt-BR'));
    for (const idx of members) result.set(idx, { role: idx === poleIdx ? 'pole' : 'satellite', poleIdx, memberIdxs: ordered, memberCount: members.length });
  }
  industrialCache.set(provinces, { key, index: result });
  return result;
}

export function getIndustrialPoleInfo(provinces, provIdx) { return getIndustrialPoleIndex(provinces).get(provIdx) || null; }
