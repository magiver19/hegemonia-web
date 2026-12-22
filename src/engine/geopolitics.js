// Motor Geopolítico Interligado — Hegemonia (1900–2026)
// Conecta de forma coerente:
// 1. Hierarquia histórica das nações (Superpotência, Grande Potência, Potência Secundária,
//    Independente, Não Civilizada, Vassalo, Protetorado e Colônia)
// 2. Ranking global composto (Prestígio + Indústria + Militar + PIB + Rede Imperial)
// 3. Sistema de Prestígio → Pontos Diplomáticos (PD) + Prioridade no Mercado Internacional
// 4. Ações Diplomáticas com duração em DIAS (fila ativa e progresso diário)
// 5. Sistema de Infâmia (thresholds, sanções, coalizões de contenção anti-guerra desenfreada)
// 6. Vassalos, Protetorados e Colônias (tributos diários de ouro e recursos estratégicos)
// 7. Ocidentalização / Modernização para nações não civilizadas
// 8. Cronologia de guerras (Casus Belli da época) e Eventos Históricos com liberdade de escolha

import { RESOURCES } from '../data/resources.js';
import { GOVERNMENTS } from '../data/governments.js';
import { HISTORICAL_EVENTS, HISTORICAL_EVENT_MAP, CANONICAL_WAR_CHAINS } from '../data/historical-events.js';
import { createOrGetWar, ensureStateWars, applyPeaceTreaty } from './war-engine.js';

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

export const SUBJECT_TYPES = {
  colony: {
    id: 'colony',
    label: 'Colônia',
    short: 'COL',
    goldTributeRate: 0.22,
    resourceTributeRate: 0.28,
    milShare: 0.08,
    overlordScoreFlat: 18,
    overlordPowerShare: 0.14,
    allowOwnDiplo: false,
    badgeColor: '#c47e3e'
  },
  protectorate: {
    id: 'protectorate',
    label: 'Protetorado',
    short: 'PROT',
    goldTributeRate: 0.12,
    resourceTributeRate: 0.15,
    milShare: 0.10,
    overlordScoreFlat: 12,
    overlordPowerShare: 0.11,
    allowOwnDiplo: true,
    badgeColor: '#5b8cc4'
  },
  vassal: {
    id: 'vassal',
    label: 'Vassalo',
    short: 'VASS',
    goldTributeRate: 0.16,
    resourceTributeRate: 0.10,
    milShare: 0.18,
    overlordScoreFlat: 10,
    overlordPowerShare: 0.12,
    allowOwnDiplo: false,
    badgeColor: '#9b72c4'
  }
};

export const STATUS_TIERS = {
  superpower: { id: 'superpower', label: 'Superpotência', short: 'SP', color: '#f5d061' },
  great_power: { id: 'great_power', label: 'Grande Potência', short: 'GP', color: '#d4a44a' },
  secondary_power: { id: 'secondary_power', label: 'Potência Secundária', short: 'PS', color: '#6ea8dc' },
  independent: { id: 'independent', label: 'Nação Independente', short: 'IND', color: '#9eb3c7' },
  uncivilized: { id: 'uncivilized', label: 'Não Civilizada', short: 'NC', color: '#b87d52' },
  colony: { id: 'colony', label: 'Colônia', short: 'COL', color: '#c47e3e' },
  protectorate: { id: 'protectorate', label: 'Protetorado', short: 'PROT', color: '#5b8cc4' },
  vassal: { id: 'vassal', label: 'Vassalo', short: 'VASS', color: '#9b72c4' }
};

// Sementes históricas de 1900 (e eras seguintes) para garantir que cada nação ocupe seu lugar real!
const HISTORICAL_UNCIV_1900 = {
  CN: 32, // Império Qing (grande, porém ainda não industrializado/ocidentalizado)
  TR: 68, // Império Otomano (reformas Tanzimat em curso, porém ainda semi-civilizado)
  IR: 22, // Pérsia Qajar
  TH: 42, // Reino do Sião (modernizando rapidamente sob Rama V)
  ET: 24, // Império Etíope (vitorioso em Adwa, iniciando modernização)
  MA: 18, // Sultanato do Marrocos
  AFG: 12, // Emirado do Afeganistão
  SA: 10, // Emirados Árabes
  KR: 28, // Império da Coreia
  NP: 14, // Nepal
  BT: 8,  // Butão
  MN: 8,  // Mongólia
  LR: 30, // Libéria
  HT: 42, // Haiti
  MH: 14, FM: 14, PW: 14,
  EG: 36, IN: 34, CD: 10, ZA: 48
};

// Relações históricas de suserania (overlord -> subordinado) por época
const HISTORICAL_SUBJECTS = {
  1900: [
    { id: 'CA', overlordId: 'UK', type: 'protectorate' },
    { id: 'AU', overlordId: 'UK', type: 'colony' },
    { id: 'NZ', overlordId: 'UK', type: 'protectorate' },
    { id: 'NP', overlordId: 'UK', type: 'protectorate' },
    { id: 'BT', overlordId: 'UK', type: 'protectorate' },
    { id: 'CU', overlordId: 'US', type: 'protectorate' },
    { id: 'BG', overlordId: 'TR', type: 'vassal' },
    { id: 'MN', overlordId: 'CN', type: 'vassal' },
    { id: 'MC', overlordId: 'FR', type: 'protectorate' },
    { id: 'AD', overlordId: 'FR', type: 'protectorate' },
    { id: 'SM', overlordId: 'IT', type: 'protectorate' },
    { id: 'LI', overlordId: 'AH', type: 'protectorate' },
    { id: 'MH', overlordId: 'DE', type: 'colony' },
    { id: 'FM', overlordId: 'DE', type: 'colony' },
    { id: 'PW', overlordId: 'DE', type: 'colony' }
  ],
  1919: [
    { id: 'CA', overlordId: 'UK', type: 'protectorate' },
    { id: 'AU', overlordId: 'UK', type: 'protectorate' },
    { id: 'NZ', overlordId: 'UK', type: 'protectorate' },
    { id: 'IN', overlordId: 'UK', type: 'colony' },
    { id: 'ZA', overlordId: 'UK', type: 'protectorate' },
    { id: 'EG', overlordId: 'UK', type: 'protectorate' },
    { id: 'NP', overlordId: 'UK', type: 'protectorate' },
    { id: 'BT', overlordId: 'UK', type: 'protectorate' },
    { id: 'KR', overlordId: 'JP', type: 'colony' },
    { id: 'CD', overlordId: 'BE', type: 'colony' },
    { id: 'MA', overlordId: 'FR', type: 'protectorate' },
    { id: 'CU', overlordId: 'US', type: 'protectorate' },
    { id: 'MC', overlordId: 'FR', type: 'protectorate' },
    { id: 'AD', overlordId: 'FR', type: 'protectorate' },
    { id: 'SM', overlordId: 'IT', type: 'protectorate' },
    { id: 'LI', overlordId: 'CH', type: 'protectorate' }
  ],
  1936: [
    { id: 'CA', overlordId: 'UK', type: 'protectorate' },
    { id: 'AU', overlordId: 'UK', type: 'protectorate' },
    { id: 'NZ', overlordId: 'UK', type: 'protectorate' },
    { id: 'IN', overlordId: 'UK', type: 'colony' },
    { id: 'ZA', overlordId: 'UK', type: 'protectorate' },
    { id: 'EG', overlordId: 'UK', type: 'protectorate' },
    { id: 'NP', overlordId: 'UK', type: 'protectorate' },
    { id: 'BT', overlordId: 'UK', type: 'protectorate' },
    { id: 'KR', overlordId: 'JP', type: 'colony' },
    { id: 'ET', overlordId: 'IT', type: 'colony' },
    { id: 'CD', overlordId: 'BE', type: 'colony' },
    { id: 'MA', overlordId: 'FR', type: 'protectorate' },
    { id: 'MC', overlordId: 'FR', type: 'protectorate' },
    { id: 'AD', overlordId: 'FR', type: 'protectorate' },
    { id: 'SM', overlordId: 'IT', type: 'protectorate' }
  ],
  1950: [
    { id: 'DDR', overlordId: 'RU', type: 'vassal' },
    { id: 'PL', overlordId: 'RU', type: 'vassal' },
    { id: 'CZ', overlordId: 'RU', type: 'vassal' },
    { id: 'HU', overlordId: 'RU', type: 'vassal' },
    { id: 'RO', overlordId: 'RU', type: 'vassal' },
    { id: 'BG', overlordId: 'RU', type: 'vassal' },
    { id: 'CD', overlordId: 'BE', type: 'colony' },
    { id: 'MA', overlordId: 'FR', type: 'protectorate' },
    { id: 'MC', overlordId: 'FR', type: 'protectorate' },
    { id: 'AD', overlordId: 'FR', type: 'protectorate' },
    { id: 'BT', overlordId: 'IN', type: 'protectorate' }
  ],
  1991: [
    { id: 'MC', overlordId: 'FR', type: 'protectorate' },
    { id: 'AD', overlordId: 'FR', type: 'protectorate' },
    { id: 'SM', overlordId: 'IT', type: 'protectorate' },
    { id: 'LI', overlordId: 'CH', type: 'protectorate' }
  ],
  2026: [
    { id: 'MC', overlordId: 'FR', type: 'protectorate' },
    { id: 'AD', overlordId: 'FR', type: 'protectorate' },
    { id: 'SM', overlordId: 'IT', type: 'protectorate' },
    { id: 'LI', overlordId: 'CH', type: 'protectorate' }
  ]
};

// Bônus históricos de prestígio inicial para refletir a hierarquia real da época
const HISTORICAL_PRESTIGE_BASE = {
  1900: { UK: 260, FR: 185, DE: 215, RU: 175, US: 205, AH: 155, IT: 128, JP: 125, ES: 72, NL: 68, BE: 60, PT: 46, SE: 44, TR: 52, BR: 44, AR: 42, MX: 32, CH: 38, DK: 34, NO: 30, CN: 26, IR: 12, TH: 16, ET: 18, KR: 10 },
  1919: { US: 280, UK: 245, FR: 210, JP: 175, IT: 148, DE: 138, RU: 128, BR: 62, AR: 56, NL: 58, BE: 52, ES: 50, MX: 36, CN: 34 },
  1936: { US: 270, UK: 235, DE: 225, RU: 215, FR: 190, JP: 182, IT: 155, BR: 66, AR: 56, CN: 42, ES: 40, MX: 38 },
  1950: { US: 340, RU: 295, UK: 205, FR: 170, CN: 135, DE: 125, JP: 118, IN: 108, BR: 78, IT: 92, CA: 78, AU: 68, MX: 42 },
  1991: { US: 420, JP: 280, DE: 265, FR: 225, UK: 215, RU: 210, CN: 195, IT: 175, BR: 95, IN: 98, CA: 102, AU: 86, MX: 52 },
  2026: { US: 440, CN: 390, DE: 255, JP: 240, IN: 235, UK: 225, FR: 220, RU: 205, BR: 132, KR: 168, IT: 160, CA: 125, AU: 115, MX: 68 }
};

// Base histórica de desenvolvimento industrial/tecnológico (não congela o jogador: é somada ao esforço real de fábricas, prestígio e guerras)
const HISTORICAL_TECH_BASE = {
  1900: { UK: 95, DE: 92, US: 88, FR: 76, AH: 58, RU: 52, IT: 46, JP: 52, BE: 42, NL: 36, CH: 38, SE: 32, ES: 26, CA: 28, AU: 24 },
  1919: { US: 120, UK: 105, DE: 88, FR: 86, JP: 82, IT: 64, RU: 58, BE: 46, NL: 44, CH: 42, SE: 38, CA: 38, AU: 32 },
  1936: { US: 130, DE: 118, UK: 110, RU: 106, FR: 90, JP: 96, IT: 72, CA: 42, AU: 36, NL: 44, SE: 42, CH: 46 },
  1950: { US: 185, RU: 155, UK: 105, FR: 88, DE: 82, JP: 76, CN: 52, IN: 42, IT: 56, CA: 52, AU: 44, SE: 46 },
  1991: { US: 220, JP: 165, DE: 155, FR: 122, UK: 116, RU: 118, CN: 102, IT: 94, KR: 82, CA: 68, AU: 58, IN: 56, BR: 44 },
  2026: { US: 245, CN: 215, DE: 145, JP: 136, IN: 115, UK: 124, FR: 120, RU: 112, KR: 118, IT: 88, CA: 76, AU: 68, BR: 60 }
};

function closestEraKey(year) {
  if (year >= 2015) return 2026;
  if (year >= 1985) return 1991;
  if (year >= 1946) return 1950;
  if (year >= 1928) return 1936;
  if (year >= 1918) return 1919;
  return 1900;
}

export function getInfamyTier(infamy = 0) {
  const v = Number(infamy || 0);
  if (v >= 35) return { id: 'pariah', label: 'Pária Internacional', color: '#ef4444', marketMult: 1.28, relationPenalty: -45, prestigeDecay: 0.14 };
  if (v >= 25) return { id: 'aggressor', label: 'Agressor', color: '#f97316', marketMult: 1.14, relationPenalty: -20, prestigeDecay: 0.05 };
  if (v >= 15) return { id: 'suspicious', label: 'Suspeito', color: '#eab308', marketMult: 1.05, relationPenalty: -8, prestigeDecay: 0.01 };
  return { id: 'respectable', label: 'Respeitável', color: '#34b37a', marketMult: 1.0, relationPenalty: 0, prestigeDecay: 0 };
}

// Catálogo de Casus Belli estritamente coerente com a cronologia da época!
export function getEraCasusBelliCatalog(year = 1900) {
  if (year <= 1913) {
    return [
      { id: 'territorial_claim', label: 'Reivindicação Territorial', days: 18, dpCost: 14, infamy: 5.5, prestige: 6, desc: 'Disputa fronteiriça clássica da Belle Époque.' },
      { id: 'colonial_protectorate', label: 'Estabelecer Protetorado / Colônia', days: 22, dpCost: 18, infamy: 6.5, prestige: 10, desc: 'Subjuga nação não civilizada ou menor como subordinada.', requiresUncivOrWeaker: true },
      { id: 'imperial_vassal', label: 'Submissão Vassala', days: 25, dpCost: 22, infamy: 8.5, prestige: 12, desc: 'Impõe tributo e lealdade militar sobre rival enfraquecido.' },
      { id: 'containment', label: 'Guerra de Contenção', days: 12, dpCost: 10, infamy: 1.0, prestige: 14, desc: 'Contém um Pária Internacional (infâmia ≥ 35).', requiresPariah: true }
    ];
  }
  if (year <= 1918) {
    return [
      { id: 'great_war_hegemony', label: 'Hegemonia da Grande Guerra', days: 14, dpCost: 15, infamy: 7.0, prestige: 16, desc: 'Mobilização imperial total contra potências rivais.' },
      { id: 'liberate_subject', label: 'Libertar Vassalo / Colônia', days: 16, dpCost: 14, infamy: 2.5, prestige: 12, desc: 'Quebra o domínio de um império inimigo sobre subordinados.' },
      { id: 'territorial_claim', label: 'Anexação de Fronteira', days: 16, dpCost: 14, infamy: 6.0, prestige: 8, desc: 'Disputa territorial em frente de atrito.' },
      { id: 'containment', label: 'Guerra de Contenção', days: 10, dpCost: 10, infamy: 1.0, prestige: 15, desc: 'Punição internacional contra Pária (infâmia ≥ 35).', requiresPariah: true }
    ];
  }
  if (year <= 1945) {
    return [
      { id: 'revisionist_claim', label: 'Revisão de Fronteiras', days: 18, dpCost: 16, infamy: 7.5, prestige: 10, desc: 'Reclama territórios históricos perdidos em tratados.' },
      { id: 'ideological_crusade', label: 'Guerra Ideológica / Total', days: 22, dpCost: 20, infamy: 10.5, prestige: 18, desc: 'Confronto total para derrubar ou subjugar o regime rival.' },
      { id: 'imperial_vassal', label: 'Protetorado / Estado-Tampão', days: 24, dpCost: 20, infamy: 8.5, prestige: 12, desc: 'Converte o alvo em Estado satélite subordinado.' },
      { id: 'containment', label: 'Coalizão de Contenção', days: 10, dpCost: 10, infamy: 0.5, prestige: 18, desc: 'Resposta coletiva contra nação agressora (infâmia ≥ 35).', requiresPariah: true }
    ];
  }
  if (year <= 1990) {
    return [
      { id: 'coldwar_containment', label: 'Contenção da Guerra Fria', days: 20, dpCost: 18, infamy: 5.5, prestige: 14, desc: 'Impede expansão ideológica em zona estratégica.' },
      { id: 'decolonize', label: 'Apoiar Descolonização / Independência', days: 16, dpCost: 15, infamy: 1.5, prestige: 16, desc: 'Pressiona pela libertação de colônias e protetorados.' },
      { id: 'proxy_vassal', label: 'Esfera Satélite Regional', days: 24, dpCost: 22, infamy: 7.5, prestige: 10, desc: 'Atrai ou força governo alinhado como vassalo/protetorado.' },
      { id: 'containment', label: 'Mandato de Contenção (ONU)', days: 12, dpCost: 12, infamy: 0.5, prestige: 18, desc: 'Ação autorizada contra Pária Internacional (infâmia ≥ 35).', requiresPariah: true }
    ];
  }
  return [
    { id: 'strategic_intervention', label: 'Intervenção Estratégica', days: 24, dpCost: 22, infamy: 6.5, prestige: 12, desc: 'Operação de influência em cenário multipolar.' },
    { id: 'liberate_subject', label: 'Garantia de Soberania / Autonomia', days: 16, dpCost: 14, infamy: 1.5, prestige: 16, desc: 'Defende autonomia de territórios subordinados.' },
    { id: 'containment', label: 'Resolução de Contenção Global', days: 14, dpCost: 12, infamy: 0.5, prestige: 20, desc: 'Ação multilateral contra Pária (infâmia ≥ 35).', requiresPariah: true }
  ];
}

// Definições centrais das Ações Diplomáticas (custo em PD, ouro, DURAÇÃO EM DIAS e infâmia!)
export const DIPLO_ACTION_DEFS = {
  improve:           { label: 'Melhorar Relações',     dpCost: 6,  goldCost: 150, durationDays: 10, infamy: 0,    prestige: 1 },
  send_gift:         { label: 'Missão de Prestígio',   dpCost: 10, goldCost: 350, durationDays: 7,  infamy: 0,    prestige: 3 },
  subsidy:           { label: 'Subsidiar Economia',    dpCost: 8,  goldCost: 500, durationDays: 5,  infamy: -0.5, prestige: 2 },
  insult:            { label: 'Insulto Diplomático',   dpCost: 4,  goldCost: 0,   durationDays: 0,  infamy: 1.0,  prestige: 0 },
  recall_ambassador: { label: 'Chamar Embaixador',     dpCost: 3,  goldCost: 0,   durationDays: 0,  infamy: 0.4,  prestige: 0 },
  denounce:          { label: 'Denunciar Nação',       dpCost: 8,  goldCost: 100, durationDays: 6,  infamy: 0.5,  prestige: 2 },
  embargo:           { label: 'Embargo Econômico',     dpCost: 6,  goldCost: 0,   durationDays: 0,  infamy: 0.8,  prestige: 0 },
  trade:             { label: 'Acordo Comercial',      dpCost: 8,  goldCost: 0,   durationDays: 7,  infamy: 0,    prestige: 1 },
  non_aggression:    { label: 'Pacto Não Agressão',    dpCost: 10, goldCost: 0,   durationDays: 10, infamy: -0.5, prestige: 2 },
  defensive:         { label: 'Pacto Defensivo',       dpCost: 14, goldCost: 0,   durationDays: 14, infamy: 0,    prestige: 3 },
  alliance:          { label: 'Aliança Militar',       dpCost: 18, goldCost: 0,   durationDays: 14, infamy: 0,    prestige: 5 },
  military_access:   { label: 'Acesso Militar',        dpCost: 8,  goldCost: 0,   durationDays: 5,  infamy: 0,    prestige: 0 },
  research_pact:     { label: 'Cooperação Científica', dpCost: 12, goldCost: 400, durationDays: 12, infamy: 0,    prestige: 2 },
  guarantee:         { label: 'Garantir Independência',dpCost: 10, goldCost: 200, durationDays: 7,  infamy: -0.5, prestige: 4 },
  sphere:            { label: 'Esfera de Influência',  dpCost: 16, goldCost: 500, durationDays: 18, infamy: 1.5,  prestige: 6 },
  invest_influence:  { label: 'Investir Influência',   dpCost: 10, goldCost: 260, durationDays: 8,  infamy: 0.4,  prestige: 2 },
  discredit_rival:   { label: 'Desacreditar Rival',    dpCost: 12, goldCost: 220, durationDays: 10, infamy: 0.8,  prestige: 2 },
  expel_advisors:    { label: 'Expulsar Assessores',   dpCost: 16, goldCost: 340, durationDays: 12, infamy: 1.2,  prestige: 3 },
  demand_protectorate: { label: 'Exigir Protetorado',  dpCost: 22, goldCost: 450, durationDays: 21, infamy: 6.0,  prestige: 10 },
  demand_vassal:     { label: 'Exigir Vassalagem',     dpCost: 26, goldCost: 600, durationDays: 24, infamy: 8.5,  prestige: 12 },
  colonize_subject:  { label: 'Estabelecer Colônia',   dpCost: 28, goldCost: 750, durationDays: 28, infamy: 10.5, prestige: 14 },
  integrate_subject: { label: 'Anexar Subordinado',    dpCost: 34, goldCost: 900, durationDays: 45, infamy: 9.0,  prestige: 15 },
  release_subject:   { label: 'Conceder Independência',dpCost: 6,  goldCost: 0,   durationDays: 0,  infamy: -6.0, prestige: 6 },
  demand_independence: { label: 'Exigir Independência',dpCost: 18, goldCost: 0,   durationDays: 14, infamy: 1.5,  prestige: 10 },
  fund_rebels:       { label: 'Financiar Oposição',    dpCost: 12, goldCost: 450, durationDays: 12, infamy: 2.5,  prestige: 0 },
  justify_war:       { label: 'Justificar Guerra',     dpCost: 14, goldCost: 250, durationDays: 18, infamy: 5.5,  prestige: 0 },
  revoke_claim:      { label: 'Retirar Reivindicação', dpCost: 0,  goldCost: 0,   durationDays: 0,  infamy: -2.0, prestige: 0 },
  war:               { label: 'Declarar Guerra',       dpCost: 6,  goldCost: 0,   durationDays: 0,  infamy: 0,    prestige: 0 },
  peace:             { label: 'Paz Branca',            dpCost: 4,  goldCost: 0,   durationDays: 0,  infamy: 0,    prestige: 0 },
  war_reparations:   { label: 'Reparações de Guerra',  dpCost: 6,  goldCost: 0,   durationDays: 0,  infamy: 0,    prestige: 6 },
  demand_province:   { label: 'Anexar Província',      dpCost: 8,  goldCost: 0,   durationDays: 0,  infamy: 4.5,  prestige: 8 },
  peace_vassal:      { label: 'Subjugar em Tratado',   dpCost: 10, goldCost: 0,   durationDays: 0,  infamy: 7.0,  prestige: 12 },
  peace_liberate:    { label: 'Libertar Subordinado',  dpCost: 6,  goldCost: 0,   durationDays: 0,  infamy: -3.5, prestige: 12 }
};

export function getSubjectsOf(state, overlordId) {
  return Object.values(state?.countries || {}).filter(
    (c) => c && c.provinceCount > 0 && c.overlordId === overlordId
  );
}

export function getOverlordOf(state, countryId) {
  const c = state?.countries?.[countryId];
  if (!c || !c.overlordId) return null;
  const ov = state.countries[c.overlordId];
  return ov && ov.provinceCount > 0 ? ov : null;
}

// Aplica ou corrige toda a ordem geopolítica histórica (funciona tanto em novo jogo quanto em migração de save!)
export function applyHistoricalOrderToState(state, { isMigration = false } = {}) {
  if (!state || !state.countries) return;
  const year = state.year || 1900;
  const eraKey = closestEraKey(year);
  const prestigeMap = HISTORICAL_PRESTIGE_BASE[eraKey] || HISTORICAL_PRESTIGE_BASE[1900];
  const techMap = HISTORICAL_TECH_BASE[eraKey] || HISTORICAL_TECH_BASE[1900];
  const subjectsList = HISTORICAL_SUBJECTS[eraKey] || [];
  const subjectById = Object.fromEntries(subjectsList.map((s) => [s.id, s]));

  if (!Array.isArray(state.pendingDiploActions)) state.pendingDiploActions = [];
  if (!Array.isArray(state.pendingEvents)) state.pendingEvents = [];
  if (!Array.isArray(state.firedEvents)) state.firedEvents = [];
  if (!Array.isArray(state.activeCoalitions)) state.activeCoalitions = [];
  if (!state.canonicalChains || typeof state.canonicalChains !== 'object') state.canonicalChains = {};
  if (!state.sphereInfluence || typeof state.sphereInfluence !== 'object') state.sphereInfluence = {};

  // Passo 1: Civilização, Ocidentalização, Prestígio histórico, Infâmia, PD, Decisões
  for (const c of Object.values(state.countries)) {
    if (!c) continue;
    const isLegacyColonyGov = c.government === 'colonial_administration';
    const subDef = subjectById[c.id];

    if (!isMigration || typeof c.civilized !== 'boolean') {
      if (year >= 1955) {
        c.civilized = true;
        c.westernization = 100;
      } else if (HISTORICAL_UNCIV_1900[c.id] !== undefined && year < 1945) {
        const eraGain = Math.max(0, (year - 1900) * 1.15);
        const w = Math.min(100, Math.round(HISTORICAL_UNCIV_1900[c.id] + eraGain));
        c.westernization = w;
        c.civilized = w >= 100;
      } else if (isLegacyColonyGov) {
        c.civilized = false;
        c.westernization = Math.min(95, 30 + Math.round((year - 1900) * 0.9));
      } else {
        c.civilized = true;
        c.westernization = 100;
      }
    }

    if (!isMigration || typeof c.infamy !== 'number') c.infamy = 0;
    if (!isMigration || typeof c.warExhaustion !== 'number') c.warExhaustion = 0;
    if (!isMigration || typeof c.diploPoints !== 'number') {
      c.diploPoints = c.civilized ? 45 : 22;
    }
    if (!isMigration || typeof c.diploPointsCap !== 'number') {
      c.diploPointsCap = c.civilized ? 100 : 50;
    }
    if (!c.activeDecisions || typeof c.activeDecisions !== 'object') {
      c.activeDecisions = {};
    }
    if (!c.tributeStats) {
      c.tributeStats = { receivedGold: 0, paidGold: 0, receivedGoods: 0, paidGoods: 0, subjectsCount: 0 };
    }

    // Subordinação histórica (apenas se suserano existir e tiver províncias)
    if (!isMigration || c.overlordId === undefined) {
      if (subDef && state.countries[subDef.overlordId]?.provinceCount > 0 && c.id !== subDef.overlordId) {
        c.overlordId = subDef.overlordId;
        c.subjectType = subDef.type;
      } else {
        c.overlordId = null;
        c.subjectType = null;
      }
    }

    // Prestígio e base tecnológica coerentes com a época
    if (!isMigration && techMap[c.id] !== undefined) {
      c.techBase = techMap[c.id];
    } else if (typeof c.techBase !== 'number') {
      c.techBase = techMap[c.id] || 0;
    }

    if (!isMigration && prestigeMap[c.id] !== undefined) {
      c.prestige = prestigeMap[c.id];
      c.prestigeExact = prestigeMap[c.id];
    } else if (typeof c.prestige !== 'number' || Number.isNaN(c.prestige)) {
      c.prestige = Math.max(5, Math.round(10 + (c.provinceCount || 0) * 1.5));
      c.prestigeExact = c.prestige;
    } else if (isMigration && prestigeMap[c.id] !== undefined && c.prestige < prestigeMap[c.id] * 0.6) {
      c.prestige = Math.max(c.prestige, prestigeMap[c.id]);
      c.prestigeExact = c.prestige;
    }

    // Se for migração em save já avançado, não disparar eventos antigos do passado como modais
    if (isMigration) {
      for (const ev of HISTORICAL_EVENTS) {
        if (ev.year < year || (ev.year === year && ev.month < (state.month || 1))) {
          if (!state.firedEvents.includes(ev.id)) state.firedEvents.push(ev.id);
        }
      }
    }
  }

  // Garante coerência inicial das relações entre suserano e subordinado
  if (state.diplomacy) {
    for (const c of Object.values(state.countries)) {
      if (!c.overlordId) continue;
      const a = c.overlordId < c.id ? c.overlordId : c.id;
      const b = c.overlordId < c.id ? c.id : c.overlordId;
      const key = `${a}__${b}`;
      if (!state.diplomacy[key]) {
        state.diplomacy[key] = {
          pairKey: key,
          a,
          b,
          relation: c.subjectType === 'colony' ? 60 : c.subjectType === 'protectorate' ? 85 : 55,
          pact: 'alliance',
          trade: true,
          war: false,
          embargo: false,
          warScore: 0,
          militaryAccess: true,
          researchPact: false,
          guaranteedBy: c.overlordId,
          sphereOwnerId: c.overlordId,
          justifiedBy: null
        };
      } else {
        state.diplomacy[key].trade = true;
        state.diplomacy[key].militaryAccess = true;
        state.diplomacy[key].guaranteedBy = c.overlordId;
        state.diplomacy[key].sphereOwnerId = c.overlordId;
        if (!state.diplomacy[key].war) state.diplomacy[key].pact = 'alliance';
      }
    }
  }

  ensureStateWars(state);
  recomputeGlobalRankingOnState(state);
}

// Calcula ranking global composto e coerente (usado em Workers e na UI!)
export function computeGlobalRanking(state) {
  const countries = Object.values(state?.countries || {}).filter((c) => c && c.provinceCount > 0);
  const subjectsMap = {};
  for (const c of countries) {
    if (c.overlordId && state.countries[c.overlordId]?.provinceCount > 0) {
      if (!subjectsMap[c.overlordId]) subjectsMap[c.overlordId] = [];
      subjectsMap[c.overlordId].push(c);
    }
  }

  const rawEntries = countries.map((c) => {
    const subs = subjectsMap[c.id] || [];
    let subjectBonus = 0;
    for (const s of subs) {
      const def = SUBJECT_TYPES[s.subjectType] || SUBJECT_TYPES.vassal;
      subjectBonus += def.overlordScoreFlat + ((s.industrialScore || 0) + (s.militaryPower || 0)) * def.overlordPowerShare;
    }

    const prestigeScore = Math.round((c.prestige || 0) * 1.25);
    const techBonus = c.civilized === false ? 0 : Math.round((c.techBase || 0) * 1.35);
    const industryScore = Math.round((c.industrialScore || 0) * 1.45) + techBonus;
    const militaryScore = Math.round((c.militaryPower || 0) * 1.15);
    // PIB com curva sub-linear para não inflar artificialmente países agrários apenas por número de províncias no mapa
    const economyScore = Math.round(Math.pow(Math.max(0, c.gdp || 0), 0.62) * 0.42);
    const empireScore = Math.round(subjectBonus);
    const infamyTier = getInfamyTier(c.infamy || 0);
    const infamyPenalty = Math.round(Math.max(0, (c.infamy || 0) - 20) * 2.2);

    const rawTotal = prestigeScore + industryScore + militaryScore + economyScore + empireScore - infamyPenalty;
    const isCiv = c.civilized !== false;
    const isSub = Boolean(c.overlordId && state.countries[c.overlordId]?.provinceCount > 0);

    // Nações não civilizadas têm pontuação efetiva contida até se modernizarem!
    const civMult = isCiv ? 1.0 : 0.42 + ((c.westernization || 0) / 100) * 0.3;
    const subMult = isSub ? 0.72 : 1.0;
    const score = Math.max(1, Math.round(rawTotal * civMult * subMult));

    return {
      country: c,
      score,
      breakdown: {
        prestige: prestigeScore,
        industry: industryScore,
        military: militaryScore,
        economy: economyScore,
        empire: empireScore,
        infamyPenalty,
        civMult: r2(civMult),
        subjectsCount: subs.length
      },
      isCiv,
      isSub,
      infamyTier
    };
  });

  // Ordenação: Civilizadas soberanas competem pelos títulos de Superpotência / Grande Potência
  rawEntries.sort((a, b) => b.score - a.score);

  const civSovereign = rawEntries.filter((e) => e.isCiv && !e.isSub);
  const year = state?.year || 1900;
  const rankById = {};

  rawEntries.forEach((entry, idx) => {
    const c = entry.country;
    const sovIdx = civSovereign.findIndex((e) => e.country.id === c.id);
    let tierId = 'independent';

    if (entry.isSub) {
      tierId = c.subjectType || 'vassal';
    } else if (!entry.isCiv) {
      tierId = 'uncivilized';
    } else if (sovIdx >= 0 && sovIdx < 2 && ((year >= 1945 && civSovereign.length >= 2) || (entry.score >= (civSovereign[3]?.score || 0) * 1.25))) {
      tierId = 'superpower';
    } else if (sovIdx >= 0 && sovIdx < 8) {
      tierId = 'great_power';
    } else if (sovIdx >= 8 && sovIdx < 16) {
      tierId = 'secondary_power';
    } else {
      tierId = 'independent';
    }

    const tier = STATUS_TIERS[tierId] || STATUS_TIERS.independent;
    rankById[c.id] = {
      rank: idx + 1,
      score: entry.score,
      breakdown: entry.breakdown,
      tierId,
      tierLabel: tier.label,
      tierShort: tier.short,
      tierColor: tier.color,
      isSuperpower: tierId === 'superpower',
      isGreatPower: tierId === 'superpower' || tierId === 'great_power',
      isSecondary: tierId === 'secondary_power',
      isUncivilized: !entry.isCiv && !entry.isSub,
      isSubject: entry.isSub,
      overlordId: entry.isSub ? c.overlordId : null,
      subjectsCount: entry.breakdown.subjectsCount,
      infamyTier: entry.infamyTier
    };
  });

  return { ranked: rawEntries, rankById };
}

export function recomputeGlobalRankingOnState(state) {
  const { ranked, rankById } = computeGlobalRanking(state);
  const total = Math.max(1, ranked.length);
  for (const [id, info] of Object.entries(rankById)) {
    const c = state.countries[id];
    if (!c) continue;
    c.rank = info.rank;
    c.rankScore = info.score;
    c.rankTier = info.tierId;
    c.rankTierLabel = info.tierLabel;
    c.rankBreakdown = info.breakdown;
    c.isGreatPower = Boolean(info.isGreatPower);
    const priv = getMarketPrestigePrivileges(c, info, total);
    c.marketPriority = priv.priorityPct;
    c.diploPointsCap = Math.round(
      (c.civilized === false ? 55 : 90) +
      (info.isSuperpower ? 80 : info.isGreatPower ? 45 : info.isSecondary ? 20 : 0) +
      Math.min(60, (c.prestige || 0) * 0.16)
    );
  }
  return { ranked, rankById };
}

export function buildRankByIdFromState(state) {
  const rankById = {};
  const countries = state?.countries;
  if (!countries) return null;
  for (const id in countries) {
    const c = countries[id];
    if (!c || c.provinceCount <= 0) continue;
    if (!c.rankTier || !Number.isFinite(c.rank)) return null;
    const tierId = c.rankTier;
    const tier = STATUS_TIERS[tierId] || STATUS_TIERS.independent;
    rankById[id] = {
      rank: c.rank,
      score: c.rankScore || 0,
      breakdown: c.rankBreakdown,
      tierId,
      tierLabel: tier.label,
      tierShort: tier.short,
      tierColor: tier.color,
      isSuperpower: tierId === 'superpower',
      isGreatPower: tierId === 'superpower' || tierId === 'great_power',
      isSecondary: tierId === 'secondary_power',
      isUncivilized: c.civilized === false && !c.overlordId,
      isSubject: Boolean(c.overlordId),
      overlordId: c.overlordId || null,
      subjectsCount: c.rankBreakdown?.subjectsCount ?? c.tributeStats?.subjectsCount ?? 0,
      infamyTier: getInfamyTier(c.infamy || 0)
    };
  }
  return rankById;
}

// Prestígio → Regalias no Mercado Internacional de Insumos!
export function getMarketPrestigePrivileges(country, rankInfo = null, totalActive = 66) {
  const prestige = country?.prestige || 0;
  const rank = rankInfo?.rank || country?.rank || Math.ceil(totalActive / 2);
  const isCiv = country?.civilized !== false;
  const infamyTier = getInfamyTier(country?.infamy || 0);

  // Quanto maior o prestígio/ranking, menor o custo de importação e maior prioridade de compra
  const rankShare = 1 - Math.min(1, (rank - 1) / Math.max(1, totalActive - 1));
  const prestigeBonus = Math.min(0.22, prestige / 1400);
  let importCostMult = 1.12 - rankShare * 0.18 - prestigeBonus;
  let exportBonusMult = 0.94 + rankShare * 0.14 + prestigeBonus * 0.65;
  let accessBonus = (rankShare - 0.35) * 0.18 + prestigeBonus * 0.45;

  if (!isCiv) {
    importCostMult += 0.12;
    exportBonusMult -= 0.08;
    accessBonus -= 0.12;
  }

  // Infâmia encarece e restringe o acesso ao mercado internacional!
  importCostMult *= infamyTier.marketMult;
  if (infamyTier.id === 'pariah') {
    exportBonusMult *= 0.82;
    accessBonus -= 0.18;
  } else if (infamyTier.id === 'aggressor') {
    exportBonusMult *= 0.92;
    accessBonus -= 0.08;
  }

  const priorityPct = Math.max(15, Math.min(100, Math.round((rankShare * 0.65 + Math.min(1, prestige / 320) * 0.35) * (isCiv ? 100 : 62) * (infamyTier.id === 'pariah' ? 0.65 : 1))));

  let label = 'Acesso Padrão';
  if (infamyTier.id === 'pariah') label = 'Sancionado (Pária)';
  else if (!isCiv) label = 'Acesso Restrito (Não Civil.)';
  else if (priorityPct >= 85) label = 'Prioridade Imperial (-Custo)';
  else if (priorityPct >= 65) label = 'Preferência Comercial';

  return {
    priorityPct,
    importCostMult: r3(Math.max(0.76, Math.min(1.55, importCostMult))),
    exportBonusMult: r3(Math.max(0.72, Math.min(1.28, exportBonusMult))),
    accessBonus: r3(accessBonus),
    label
  };
}

// Ganho diário de Pontos Diplomáticos baseado em Prestígio Internacional + Categoria + Subordinados
export function getDiploPointGainPerDay(country, rankInfo = null) {
  const prestige = country?.prestige || 0;
  const isCiv = country?.civilized !== false;
  const tierId = rankInfo?.tierId || country?.rankTier || 'independent';
  let base = isCiv ? 0.55 : 0.25;
  if (tierId === 'superpower') base += 0.9;
  else if (tierId === 'great_power') base += 0.55;
  else if (tierId === 'secondary_power') base += 0.25;
  const fromPrestige = Math.min(1.6, prestige / 180);
  const infamyDrag = (country?.infamy || 0) >= 35 ? -0.35 : (country?.infamy || 0) >= 25 ? -0.15 : 0;
  const subPenalty = country?.overlordId ? -0.2 : 0;
  return r2(Math.max(0.15, base + fromPrestige + infamyDrag + subPenalty));
}

// Extração diária de recursos & impostos de Colônias, Protetorados e Vassalos para seu suserano!
export function applySubjectTributesDaily(simState, dayScale = 1 / 30, { dryRun = false } = {}) {
  if (!simState?.countries) return;
  for (const c of Object.values(simState.countries)) {
    if (!c) continue;
    c.tributeStats = { receivedGold: 0, paidGold: 0, receivedGoods: 0, paidGoods: 0, subjectsCount: 0 };
  }

  for (const sub of Object.values(simState.countries)) {
    if (!sub || !sub.overlordId || sub.provinceCount <= 0) continue;
    const overlord = simState.countries[sub.overlordId];
    if (!overlord || overlord.provinceCount <= 0 || overlord.id === sub.id) {
      sub.overlordId = null;
      sub.subjectType = null;
      continue;
    }

    const def = SUBJECT_TYPES[sub.subjectType] || SUBJECT_TYPES.vassal;
    overlord.tributeStats.subjectsCount += 1;

    // 1. Tributo em Ouro (calculado sobre a renda mensal estimada do subordinado)
    const subIncomeBase = Math.max(0, sub.monthlyIncome || 0);
    const goldDaily = r2(subIncomeBase * def.goldTributeRate * dayScale);
    if (goldDaily > 0) {
      if (!dryRun) {
        sub.treasuryExact = Math.max(-2000, (sub.treasuryExact ?? sub.treasury) - goldDaily);
        sub.treasury = Math.round(sub.treasuryExact);
        overlord.treasuryExact = (overlord.treasuryExact ?? overlord.treasury) + goldDaily;
        overlord.treasury = Math.round(overlord.treasuryExact);
      }
      sub.tributeStats.paidGold = Math.round(sub.tributeStats.paidGold + goldDaily / dayScale);
      overlord.tributeStats.receivedGold = Math.round(overlord.tributeStats.receivedGold + goldDaily / dayScale);
    }

    // 2. Extração de Matérias-Primas Estratégicas produzidas pelo subordinado
    const prodMap = sub.tradeStats?.produced || {};
    let monthlyGoodsTotal = 0;
    for (const r of RESOURCES) {
      if (r.kind !== 'raw') continue;
      const prodMonthly = prodMap[r.id] || 0;
      if (prodMonthly <= 0.1) continue;
      const transferDaily = prodMonthly * def.resourceTributeRate * dayScale;
      const avail = sub.stockpile[r.id] || 0;
      const actual = Math.min(avail * 0.45, transferDaily);
      if (actual > 0.005) {
        if (!dryRun) {
          sub.stockpile[r.id] = avail - actual;
          overlord.stockpile[r.id] = (overlord.stockpile[r.id] || 0) + actual;
        }
        monthlyGoodsTotal += actual / dayScale;
      }
    }
    sub.tributeStats.paidGoods = r1(monthlyGoodsTotal);
    overlord.tributeStats.receivedGoods = r1(overlord.tributeStats.receivedGoods + monthlyGoodsTotal);
  }
}

// Catálogo real de Decisões Estratégicas (funcionais com buffs, debuffs, custo e efeito!)
export function getAvailableDecisions(state, country) {
  const isUnciv = country?.civilized === false;
  const active = country?.activeDecisions || {};
  const list = [];

  if (isUnciv) {
    list.push({
      id: 'westernize_reform',
      title: 'Reforma de Modernização (Ocidentalização)',
      desc: 'Importa técnicos, imprensa, ferrovias e doutrina militar moderna para transformar o país em Nação Civilizada.',
      costGold: 420,
      costDp: 12,
      buff: '+18% Ocidentalização · +5 Prestígio · Ao atingir 100%, torna-se Civilizada!',
      debuff: '+0.45 Militância Conservadora temporária',
      active: false,
      canEnact: (country.treasury || 0) >= 420 && (country.diploPoints || 0) >= 12
    });
  }

  list.push(
    {
      id: 'ind_plan',
      title: 'Plano Nacional de Industrialização',
      desc: 'Direciona crédito estatal e ferrovias para polos manufatureiros.',
      costGold: 550,
      costDp: 8,
      buff: '+18 Indústria · +8 Prestígio · +12% Fábricas (bônus contínuo)',
      debuff: '+0.20 Militância Rural',
      active: Boolean(active.ind_plan),
      canEnact: !active.ind_plan && (country.treasury || 0) >= 550 && (country.diploPoints || 0) >= 8
    },
    {
      id: 'literacy_drive',
      title: 'Campanha de Alfabetização de Massa',
      desc: 'Mobiliza intelectuais e professores para escolas provinciais.',
      costGold: 380,
      costDp: 6,
      buff: '+1.8% Alfabetização · +5 Prestígio · +5% Ocidentalização (se não civil.)',
      debuff: 'Custo imediato do Tesouro',
      active: Boolean(active.literacy_drive),
      canEnact: !active.literacy_drive && (country.treasury || 0) >= 380 && (country.diploPoints || 0) >= 6
    },
    {
      id: 'mil_draft',
      title: 'Alistamento Militar Geral',
      desc: 'Expande a reserva territorial e fortalece guarnições fronteiriças.',
      costGold: 450,
      costDp: 10,
      buff: '+16 Poder Militar · +4 Prestígio',
      debuff: '+2.0 Infâmia · +0.35 Militância Geral',
      active: Boolean(active.mil_draft),
      canEnact: !active.mil_draft && (country.treasury || 0) >= 450 && (country.diploPoints || 0) >= 10
    },
    {
      id: 'free_ports',
      title: 'Abertura Comercial e Portos Livres',
      desc: 'Reduz barreiras alfandegárias e atrai capitais estrangeiros.',
      costGold: 300,
      costDp: 10,
      buff: '+8 Prestígio · +10 PD · -2.0 Infâmia · +6% Ocidentalização (se não civil.)',
      debuff: 'Reduz tarifas em 4%',
      active: Boolean(active.free_ports),
      canEnact: !active.free_ports && (country.treasury || 0) >= 300 && (country.diploPoints || 0) >= 10
    },
    {
      id: 'grand_expo',
      title: 'Exposição Universal de Prestígio',
      desc: 'Sedia pavilhões internacionais celebrando ciência, indústria e cultura.',
      costGold: 700,
      costDp: 14,
      buff: '+26 Prestígio · +12 PD · -2.5 Infâmia',
      debuff: 'Investimento alto do Tesouro',
      active: false,
      canEnact: (country.treasury || 0) >= 700 && (country.diploPoints || 0) >= 14
    }
  );

  return list;
}

export function enactStrategicDecision(state, decisionId, pushEvent) {
  const player = state.countries[state.playerCountryId];
  if (!player) return { ok: false, message: 'País inválido.' };
  const def = getAvailableDecisions(state, player).find((d) => d.id === decisionId);
  if (!def) return { ok: false, message: 'Decisão indisponível.' };
  if (def.active) return { ok: false, message: 'Esta decisão já está promulgada.' };
  if ((player.treasury || 0) < def.costGold) return { ok: false, message: `Tesouro insuficiente (£${def.costGold}).` };
  if ((player.diploPoints || 0) < def.costDp) return { ok: false, message: `Pontos Diplomáticos insuficientes (${def.costDp} PD).` };

  player.treasury -= def.costGold;
  player.treasuryExact = (player.treasuryExact ?? player.treasury) - def.costGold;
  player.diploPoints = Math.max(0, (player.diploPoints || 0) - def.costDp);
  if (!player.activeDecisions) player.activeDecisions = {};

  if (decisionId === 'westernize_reform') {
    player.westernization = Math.min(100, (player.westernization || 0) + 18);
    player.prestige = (player.prestige || 0) + 5;
    player.prestigeExact = (player.prestigeExact ?? player.prestige) + 5;
    for (const p of state.provinces) {
      if (p.ownerId === player.id) p.militancy = Math.min(10, Number((p.militancy + 0.45).toFixed(2)));
    }
    if (player.westernization >= 100 && !player.civilized) {
      player.civilized = true;
      player.prestige += 25;
      player.prestigeExact = player.prestige;
      pushEvent('era', `Civilização Alcançada: ${player.name}!`, `Após profundas reformas, ${player.name} é reconhecida entre as nações civilizadas do mundo.`);
      return { ok: true, message: `Parabéns! ${player.name} agora é uma Nação Civilizada!` };
    }
    pushEvent('politics', `Reforma Modernizadora em ${player.name}`, `Ocidentalização avançou para ${player.westernization}%.`);
    return { ok: true, message: `Ocidentalização avançou para ${player.westernization}%!` };
  }

  if (decisionId === 'ind_plan') {
    player.activeDecisions.ind_plan = true;
    player.industrialScore = (player.industrialScore || 0) + 18;
    player.prestige = (player.prestige || 0) + 8;
    player.prestigeExact = (player.prestigeExact ?? player.prestige) + 8;
    for (const p of state.provinces) {
      if (p.ownerId === player.id) p.militancy = Math.min(10, Number((p.militancy + 0.2).toFixed(2)));
    }
  } else if (decisionId === 'literacy_drive') {
    player.activeDecisions.literacy_drive = true;
    player.prestige = (player.prestige || 0) + 5;
    player.prestigeExact = (player.prestigeExact ?? player.prestige) + 5;
    for (const p of state.provinces) {
      if (p.ownerId === player.id) p.literacy = Math.min(99, Number((p.literacy + 1.8).toFixed(2)));
    }
    if (!player.civilized) {
      player.westernization = Math.min(100, (player.westernization || 0) + 5);
      if (player.westernization >= 100) player.civilized = true;
    }
  } else if (decisionId === 'mil_draft') {
    player.activeDecisions.mil_draft = true;
    player.militaryPower = (player.militaryPower || 0) + 16;
    player.infamy = Number(((player.infamy || 0) + 2.0).toFixed(2));
    player.prestige = (player.prestige || 0) + 4;
    player.prestigeExact = (player.prestigeExact ?? player.prestige) + 4;
    for (const p of state.provinces) {
      if (p.ownerId === player.id) p.militancy = Math.min(10, Number((p.militancy + 0.35).toFixed(2)));
    }
  } else if (decisionId === 'free_ports') {
    player.activeDecisions.free_ports = true;
    player.tariffRate = Math.max(0, Number(((player.tariffRate || 0.12) - 0.04).toFixed(2)));
    player.prestige = (player.prestige || 0) + 8;
    player.prestigeExact = (player.prestigeExact ?? player.prestige) + 8;
    player.diploPoints = Math.min(player.diploPointsCap || 150, (player.diploPoints || 0) + 10);
    player.infamy = Math.max(0, Number(((player.infamy || 0) - 2.0).toFixed(2)));
    if (!player.civilized) {
      player.westernization = Math.min(100, (player.westernization || 0) + 6);
      if (player.westernization >= 100) player.civilized = true;
    }
  } else if (decisionId === 'grand_expo') {
    player.prestige = (player.prestige || 0) + 26;
    player.prestigeExact = (player.prestigeExact ?? player.prestige) + 26;
    player.diploPoints = Math.min(player.diploPointsCap || 150, (player.diploPoints || 0) + 12);
    player.infamy = Math.max(0, Number(((player.infamy || 0) - 2.5).toFixed(2)));
  }

  recomputeGlobalRankingOnState(state);
  pushEvent('politics', `Decisão Promulgada: ${def.title}`, `${player.name} aplicou nova diretriz estratégica nacional.`);
  return { ok: true, message: `Decisão "${def.title}" promulgada!` };
}

// Avança diariamente: PD, Prestígio, Infâmia, Exaustão de Guerra, Ocidentalização, Missões Diplomáticas, Coalizões e Eventos!
export function stepGeopoliticsDaily(state, getRel, evictDisallowedUnits, pushEvent, opts = {}) {
  if (!state?.countries) return null;
  let rankRes = null;
  let rankById = opts.skipRanking ? buildRankByIdFromState(state) : null;
  if (!rankById) {
    rankRes = recomputeGlobalRankingOnState(state);
    rankById = rankRes.rankById;
  }
  const year = state.year || 1900;

  // Coleta países em guerra uma única vez O(D) em vez de O(C * D)
  const atWarCountries = new Set();
  const diplo = state.diplomacy || {};
  for (const k in diplo) {
    const r = diplo[k];
    if (r && r.war) {
      if (r.a) atWarCountries.add(r.a);
      if (r.b) atWarCountries.add(r.b);
    }
  }

  // 1. Pontos Diplomáticos, Prestígio dinâmico, Infâmia e Ocidentalização
  for (const c of Object.values(state.countries)) {
    if (!c || c.provinceCount <= 0) continue;
    const info = rankById[c.id];
    const isAtWar = atWarCountries.has(c.id);

    // PD diário baseado em prestígio internacional + ranking
    const dpGain = getDiploPointGainPerDay(c, info);
    c.diploPoints = r2(Math.min(c.diploPointsCap || 100, Math.max(0, (c.diploPoints || 0) + dpGain)));
    c.diploGainPerDay = dpGain;

    // Decaimento de Infâmia (mais rápido em paz, mais lento em guerra)
    const infDecay = isAtWar ? 0.015 : (info?.isGreatPower ? 0.065 : 0.055);
    c.infamy = r2(Math.max(0, (c.infamy || 0) - infDecay));

    // Exaustão de guerra
    if (isAtWar) {
      c.warExhaustion = r2(Math.min(100, (c.warExhaustion || 0) + 0.14));
    } else {
      c.warExhaustion = r2(Math.max(0, (c.warExhaustion || 0) - 0.35));
    }

    // Prestígio dinâmico: grandes potências precisam manter economia/indústria para não decair!
    const infTier = getInfamyTier(c.infamy);
    const rankPrestigeTarget = info?.isSuperpower ? 180 : info?.isGreatPower ? 105 : info?.isSecondary ? 48 : 16;
    const prestigeExact = c.prestigeExact ?? c.prestige ?? 10;
    let pDelta = 0;
    if (info?.isGreatPower && prestigeExact > rankPrestigeTarget * 1.4 && !isAtWar) {
      pDelta -= 0.04; // manutenção exigente no topo do ranking
    }
    if (c.overlordId) pDelta -= 0.01;
    pDelta -= infTier.prestigeDecay;
    if (info?.subjectsCount > 0) pDelta += Math.min(0.12, info.subjectsCount * 0.025);
    c.prestigeExact = Math.max(1, prestigeExact + pDelta);
    c.prestige = Math.round(c.prestigeExact);

    // Ocidentalização orgânica (lenta para incentivar reformas ativas, acelerada por alfabetização e paz!)
    if (!c.civilized) {
      const litFactor = (c.avgLiteracy || 15) / 100;
      const orgGain = (0.018 + litFactor * 0.05 + (c.overlordId ? 0.025 : 0)) * (isAtWar ? 0.35 : 1);
      c.westernization = r2(Math.min(100, (c.westernization || 0) + orgGain));
      if (c.westernization >= 100) {
        c.civilized = true;
        c.prestige += 20;
        c.prestigeExact = c.prestige;
        pushEvent('era', `${c.name} Ocidentalizou-se!`, `Após décadas de reformas, ${c.name} ingressa no concerto das nações civilizadas.`);
      }
    }
  }

  // 2. Processa fila de ações diplomáticas que duram DIAS!
  if (Array.isArray(state.pendingDiploActions) && state.pendingDiploActions.length > 0) {
    const remaining = [];
    for (const mission of state.pendingDiploActions) {
      if (!mission) continue;
      mission.daysRemaining -= 1;
      mission.progress = Math.min(100, Math.round(((mission.durationDays - Math.max(0, mission.daysRemaining)) / Math.max(1, mission.durationDays)) * 100));
      if (mission.daysRemaining > 0) {
        remaining.push(mission);
        continue;
      }
      completePendingDiploAction(state, mission, getRel, evictDisallowedUnits, pushEvent);
    }
    state.pendingDiploActions = remaining;
  }

  // 3. Reação de contenção contra Pária Internacional (infâmia >= 35) — checagem mensal
  if ((state.day || 1) === 15) {
    for (const c of Object.values(state.countries)) {
      if (!c || c.provinceCount <= 0 || (c.infamy || 0) < 35) continue;
      // Encontra uma Grande Potência civilizada livre para conter o pária
      const enforcer = Object.values(state.countries).find(
        (other) =>
          other &&
          other.id !== c.id &&
          other.id !== c.overlordId &&
          other.provinceCount > 0 &&
          rankById[other.id]?.isGreatPower &&
          other.id !== state.playerCountryId &&
          !getRel(other.id, c.id).war &&
          (other.infamy || 0) < 25
      );
      if (enforcer && Math.random() < 0.16) {
        const rel = getRel(enforcer.id, c.id);
        rel.relation = Math.max(-200, rel.relation - 60);
        rel.justifiedBy = enforcer.id;
        rel.cbType = 'containment';
        rel.cbLabel = 'Guerra de Contenção';
        pushEvent(
          'diplomacy',
          `Alerta de Coalizão contra ${c.name}`,
          `${enforcer.name} preparou Casus Belli de Contenção devido à infâmia elevada (${c.infamy.toFixed(1)}).`
        );
        if (c.infamy >= 42 && Math.random() < 0.35) {
          createOrGetWar(state, enforcer.id, c.id, {
            cbType: 'containment',
            cbLabel: 'Guerra de Contenção',
            name: `Coalizão de Contenção vs ${c.baseName || c.name}`,
            isCanonical: false
          });
          pushEvent('war', `Coalizão de Contenção!`, `${enforcer.name} declarou guerra para conter o expansionismo de ${c.name}.`);
        }
      }
    }
  }

  // 4. Checagem cronológica de Eventos Históricos (1900–2026) e Cadeias Canônicas de Guerra
  if ((state.day || 1) === 1) {
    checkHistoricalEventsForDate(state, year, state.month || 1, getRel, pushEvent);
    checkCanonicalWarChainsForDate(state, year, state.month || 1, getRel, pushEvent);
    stepSphereCompetitionMonthly(state, rankById, getRel, pushEvent);
  }
  return rankRes || { rankById };
}

export function ensureSphereState(state) {
  if (!state) return {};
  if (!state.sphereInfluence || typeof state.sphereInfluence !== 'object') {
    state.sphereInfluence = {};
  }
  return state.sphereInfluence;
}

export function getSphereTierLabel(val = 0) {
  const v = Number(val || 0);
  if (v >= 100) return 'Esfera';
  if (v >= 65) return 'Amigável';
  if (v >= 35) return 'Cordial';
  return 'Neutro';
}

export function getSphereStandings(state, minorId) {
  const map = state?.sphereInfluence?.[minorId];
  if (!map || typeof map !== 'object') return [];
  return Object.entries(map)
    .filter(([gpId, val]) => val > 0.5 && state.countries?.[gpId]?.provinceCount > 0)
    .map(([gpId, val]) => ({
      gpId,
      name: state.countries[gpId].baseName || state.countries[gpId].name || gpId,
      color: state.countries[gpId].color || '#888',
      value: Math.round(val),
      tier: getSphereTierLabel(val)
    }))
    .sort((a, b) => b.value - a.value);
}

export function applySphereInfluenceChange(state, minorId, gpId, delta, getRel, pushEvent) {
  const spheres = ensureSphereState(state);
  const minor = state?.countries?.[minorId];
  const gp = state?.countries?.[gpId];
  if (!minor || !gp || minorId === gpId || minor.provinceCount <= 0 || gp.provinceCount <= 0) return 0;
  if (!spheres[minorId]) spheres[minorId] = {};
  const prev = Number(spheres[minorId][gpId] || 0);
  const next = Math.max(0, Math.min(100, Number((prev + delta).toFixed(1))));
  if (next <= 0.1) delete spheres[minorId][gpId];
  else spheres[minorId][gpId] = next;

  const rel = getRel(gpId, minorId);
  const prevOwner = rel.sphereOwnerId || null;
  if (next >= 100 && prevOwner !== gpId) {
    // Check if another GP currently owns this minor's sphere
    let oustedId = prevOwner;
    if (!oustedId) {
      for (const [otherId, val] of Object.entries(spheres[minorId])) {
        if (otherId !== gpId && val >= 99) {
          oustedId = otherId;
          break;
        }
      }
    }
    // Clear rival's sphere link across diplomacy if ousted
    if (oustedId && oustedId !== gpId && state.countries?.[oustedId]) {
      const rivalRel = getRel(oustedId, minorId);
      if (rivalRel.sphereOwnerId === oustedId) rivalRel.sphereOwnerId = null;
      spheres[minorId][oustedId] = Math.max(20, (spheres[minorId][oustedId] || 100) - 45);
      const clashRel = getRel(gpId, oustedId);
      clashRel.relation = Math.max(-200, clashRel.relation - 28);
      if (!clashRel.justifiedBy && Math.random() < 0.35) {
        clashRel.justifiedBy = oustedId;
        clashRel.cbType = 'territorial_claim';
        clashRel.cbLabel = 'Disputa de Esfera de Influência';
      }
      if (pushEvent) {
        pushEvent(
          'diplomacy',
          `Disputa de Esfera: ${minor.baseName || minor.name}`,
          `${gp.baseName || gp.name} retirou ${minor.baseName || minor.name} da esfera de ${state.countries[oustedId].baseName || oustedId}, gerando tensão diplomática.`
        );
      }
    } else if (pushEvent) {
      pushEvent(
        'diplomacy',
        `Nova Esfera: ${minor.baseName || minor.name}`,
        `${gp.baseName || gp.name} consolidou influência dominante sobre ${minor.baseName || minor.name}.`
      );
    }
    rel.sphereOwnerId = gpId;
    rel.trade = true;
    rel.relation = Math.min(200, rel.relation + 22);
    gp.prestigeExact = (gp.prestigeExact ?? gp.prestige ?? 10) + 6;
    gp.prestige = Math.round(gp.prestigeExact);
  }
  return next;
}

export function stepSphereCompetitionMonthly(state, rankById, getRel, pushEvent) {
  if (!state?.countries || !rankById) return;
  const spheres = ensureSphereState(state);
  const countries = Object.values(state.countries).filter((c) => c && c.provinceCount > 0);
  const gps = countries.filter(
    (c) => (rankById[c.id]?.isSuperpower || rankById[c.id]?.isGreatPower) && c.id !== state.playerCountryId
  );
  const minors = countries.filter(
    (c) => !rankById[c.id]?.isSuperpower && !rankById[c.id]?.isGreatPower && !c.overlordId
  );
  if (gps.length === 0 || minors.length === 0) return;

  // Seed initial spheres from existing diplomatic sphereOwnerId
  for (const m of minors) {
    if (!spheres[m.id]) spheres[m.id] = {};
    for (const gp of gps) {
      const r = getRel(gp.id, m.id);
      if (r.sphereOwnerId === gp.id && !spheres[m.id][gp.id]) {
        spheres[m.id][gp.id] = 100;
      }
    }
  }

  // Up to 6 GP sphere moves per month for lively tug-of-war competition without lag
  const moves = Math.min(6, Math.max(2, Math.floor(gps.length * 0.75)));
  for (let i = 0; i < moves; i++) {
    const gp = gps[Math.floor(Math.random() * gps.length)];
    if (!gp || (gp.diploPoints || 0) < 10) continue;
    // Prefer minors that already have a rival influence or share region/borders
    const contested = minors.filter((m) => {
      const r = getRel(gp.id, m.id);
      if (r.war) return false;
      const st = spheres[m.id] || {};
      const myVal = st[gp.id] || 0;
      const rivalMax = Math.max(0, ...Object.entries(st).filter(([id]) => id !== gp.id).map(([, v]) => v));
      return myVal < 100 && (rivalMax >= 30 || m.continent === gp.continent || r.relation >= 20);
    });
    const pool = contested.length > 0 ? contested : minors;
    const target = pool[Math.floor(Math.random() * pool.length)];
    if (!target || target.id === gp.id) continue;
    const st = spheres[target.id] || {};
    const rivals = Object.entries(st).filter(([id, v]) => id !== gp.id && v >= 35).sort((a, b) => b[1] - a[1]);
    const myVal = st[gp.id] || 0;

    if (rivals.length > 0 && myVal >= 25 && Math.random() < 0.42) {
      // Discredit top rival competing over the same minor
      const rivalId = rivals[0][0];
      spheres[target.id][rivalId] = Math.max(0, rivals[0][1] - (12 + Math.floor(Math.random() * 10)));
      gp.diploPoints = Math.max(0, (gp.diploPoints || 0) - 8);
      const rGp = getRel(gp.id, rivalId);
      rGp.relation = Math.max(-200, rGp.relation - 6);
    } else {
      // Invest influence in the minor nation
      const gain = rankById[gp.id]?.isSuperpower ? 18 : 13;
      gp.diploPoints = Math.max(0, (gp.diploPoints || 0) - 6);
      applySphereInfluenceChange(state, target.id, gp.id, gain, getRel, pushEvent);
    }
  }
}

export function stepAiSelfInterestDiplomacy(state, getRel, evictDisallowedUnits, pushEvent) {
  if (!state?.countries) return;
  const alive = Object.values(state.countries).filter(
    (c) => c && c.provinceCount > 0 && c.id !== state.playerCountryId
  );
  if (alive.length < 2) return;

  // Each month, run 4 purposeful diplomatic evaluations (not random noise)
  const sampleCount = Math.min(4, Math.max(2, Math.floor(alive.length / 25)));
  for (let i = 0; i < sampleCount; i++) {
    const actor = alive[Math.floor(Math.random() * alive.length)];
    if (!actor || (actor.diploPoints || 0) < 10) continue;
    const isStrong = (actor.militaryPower || 0) >= 35 || actor.rankTier === 'superpower' || actor.rankTier === 'great_power';
    const peers = alive.filter((c) => c.id !== actor.id && !getRel(actor.id, c.id).war);
    if (peers.length === 0) continue;

    // 1. Seek alliance/rapprochement if threatened or friendly
    const potentialFriend = peers.find((p) => {
      const r = getRel(actor.id, p.id);
      return r.relation >= 45 && r.pact === 'none' && (p.infamy || 0) < 25;
    });
    if (potentialFriend && Math.random() < 0.45) {
      const r = getRel(actor.id, potentialFriend.id);
      if (r.relation >= 95 && !actor.overlordId) {
        r.pact = 'defensive';
        r.trade = true;
        r.relation = Math.min(200, r.relation + 12);
        actor.diploPoints = Math.max(0, (actor.diploPoints || 0) - 10);
      } else {
        r.relation = Math.min(200, r.relation + 18);
        r.trade = true;
        actor.diploPoints = Math.max(0, (actor.diploPoints || 0) - 6);
      }
      continue;
    }

    // 2. Distance / denounce ideological rivals or high-infamy aggressors
    const rival = peers.find((p) => {
      const r = getRel(actor.id, p.id);
      return (p.infamy || 0) >= 22 || r.relation <= -55;
    });
    if (rival) {
      const r = getRel(actor.id, rival.id);
      r.relation = Math.max(-200, r.relation - 16);
      if (isStrong && !r.justifiedBy && (actor.infamy || 0) < 24 && (actor.militaryPower || 0) > (rival.militaryPower || 1) * 1.15 && Math.random() < 0.28) {
        const catalog = getEraCasusBelliCatalog(state.year || 1900);
        const cb = catalog[0];
        r.justifiedBy = actor.id;
        r.cbType = cb.id;
        r.cbLabel = cb.label;
        actor.infamy = Number(((actor.infamy || 0) + Math.min(4.5, cb.infamy * 0.7)).toFixed(2));
        actor.diploPoints = Math.max(0, (actor.diploPoints || 0) - 12);
        if (pushEvent) {
          pushEvent('diplomacy', `Tensão Diplomática: ${actor.baseName || actor.name}`, `${actor.baseName || actor.name} reivindicou Casus Belli contra ${rival.baseName || rival.name}.`);
        }
      }
      continue;
    }

    // 3. Otherwise cautiously improve trade with a same-continent neighbor
    const tradePartner = peers.find((p) => p.continent === actor.continent && !getRel(actor.id, p.id).trade && getRel(actor.id, p.id).relation > -10);
    if (tradePartner && Math.random() < 0.5) {
      const r = getRel(actor.id, tradePartner.id);
      r.relation = Math.min(200, r.relation + 12);
      r.trade = true;
      actor.diploPoints = Math.max(0, (actor.diploPoints || 0) - 6);
    }
  }
}

export function checkCanonicalWarChainsForDate(state, year, month, getRel, pushEvent) {
  if (!state || !state.countries) return;
  if (!state.canonicalChains || typeof state.canonicalChains !== 'object') {
    state.canonicalChains = {};
  }

  for (const chain of CANONICAL_WAR_CHAINS) {
    if (!chain || !Array.isArray(chain.stages)) continue;
    for (const stage of chain.stages) {
      if (stage.year !== year || stage.month !== month) continue;
      if (state.canonicalChains[stage.id]) continue;
      state.canonicalChains[stage.id] = { fired: true, year, month };

      // Verifica se os protagonistas relevantes existem no mapa atual
      const existingProtags = (chain.protagonists || []).filter((cid) => state.countries[cid]?.provinceCount > 0);
      if (existingProtags.length < 2) continue;

      // Alinha tensões diplomáticas entre protagonistas
      if (stage.effects?.relationPair) {
        const rp = stage.effects.relationPair;
        if (state.countries[rp.a]?.provinceCount > 0 && state.countries[rp.b]?.provinceCount > 0) {
          const r = getRel(rp.a, rp.b);
          r.relation = Math.max(-200, Math.min(200, r.relation + (rp.delta || 0)));
        }
      }
      if (stage.effects?.relationPair2) {
        const rp = stage.effects.relationPair2;
        if (state.countries[rp.a]?.provinceCount > 0 && state.countries[rp.b]?.provinceCount > 0) {
          const r = getRel(rp.a, rp.b);
          r.relation = Math.max(-200, Math.min(200, r.relation + (rp.delta || 0)));
        }
      }

      if (stage.startWar) {
        const sw = stage.startWar;
        const validAtk = (sw.attackers || []).filter((cid) => state.countries[cid]?.provinceCount > 0);
        const validDef = (sw.defenders || []).filter((cid) => state.countries[cid]?.provinceCount > 0);
        if (validAtk.length === 0 || validDef.length === 0) continue;

        const pId = state.playerCountryId;
        const playerInvolved = validAtk.includes(pId) || validDef.includes(pId);
        // Se o jogador é protagonista, apresenta escolha histórica (seguir a guerra ou buscar desescalada!)
        if (playerInvolved) {
          if (!Array.isArray(state.pendingEvents)) state.pendingEvents = [];
          state.pendingEvents.push({
            id: `chain_ev_${stage.id}`,
            year,
            month,
            category: 'war',
            title: stage.title,
            desc: stage.desc,
            choices: [
              {
                id: 'accept_canonical_war',
                label: 'Mobilizar para a Guerra Canônica',
                desc: `Inicia ${sw.name} conforme a cronologia histórica.`
              },
              {
                id: 'resist_canonical_war',
                label: 'Recuar e Tentar Diplomacia de Última Hora',
                desc: 'Evita o gatilho imediato (custo em prestígio e tensão interna).'
              }
            ],
            _canonicalWarPayload: sw
          });
          pushEvent('war', stage.title, 'A crise atingiu o ponto crítico e aguarda sua decisão!');
        } else {
          const w = createOrGetWar(state, validAtk[0], validDef[0], {
            id: sw.id,
            name: sw.name,
            description: sw.description,
            isCanonical: true,
            attackers: validAtk,
            defenders: validDef,
            cbType: sw.cbType,
            cbLabel: sw.cbLabel,
            autoCallOverlords: false
          });
          if (w) {
            pushEvent('war', stage.title, `${sw.name} eclodiu conforme a progressão histórica.`);
          }
        }
      } else {
        pushEvent('diplomacy', stage.title, stage.desc);
      }
    }
  }
}

function completePendingDiploAction(state, mission, getRel, evictDisallowedUnits, pushEvent) {
  const actor = state.countries[mission.actorId];
  const target = state.countries[mission.targetId];
  if (!actor || !target || actor.provinceCount <= 0 || target.provinceCount <= 0) return;

  const rel = getRel(actor.id, target.id);
  const def = DIPLO_ACTION_DEFS[mission.kind];
  if (def?.prestige && mission.kind !== 'justify_war') {
    actor.prestige = (actor.prestige || 0) + def.prestige;
    actor.prestigeExact = (actor.prestigeExact ?? actor.prestige) + def.prestige;
  }

  switch (mission.kind) {
    case 'improve':
      rel.relation = Math.min(200, rel.relation + 30);
      pushEvent('diplomacy', `Missão Concluída: ${target.name}`, `Relações diplomáticas com ${target.name} melhoraram (+30).`);
      break;
    case 'send_gift':
      rel.relation = Math.min(200, rel.relation + 55);
      pushEvent('diplomacy', `Missão de Prestígio Concluída`, `Laços com ${target.name} fortalecidos (+55 relação, +3 prestígio).`);
      break;
    case 'subsidy':
      target.treasury = (target.treasury || 0) + 500;
      target.treasuryExact = (target.treasuryExact ?? target.treasury) + 500;
      rel.relation = Math.min(200, rel.relation + 35);
      pushEvent('diplomacy', `Subsídio Recebido por ${target.name}`, `Transferência concluída (+35 relação).`);
      break;
    case 'denounce':
      rel.relation = Math.max(-200, rel.relation - 60);
      target.prestige = Math.max(0, (target.prestige || 0) - 4);
      target.prestigeExact = Math.max(0, (target.prestigeExact ?? target.prestige) - 4);
      if ((rel.pact === 'alliance' || rel.pact === 'defensive') && rel.relation < 0) {
        rel.pact = 'none';
        evictDisallowedUnits();
      }
      pushEvent('diplomacy', `Denúncia Internacional`, `${actor.name} denunciou formalmente ${target.name} (-4 prestígio ao alvo).`);
      break;
    case 'trade':
      if (!rel.war && !rel.embargo) {
        rel.trade = true;
        rel.relation = Math.min(200, rel.relation + 15);
        pushEvent('diplomacy', `Acordo Comercial Ratificado`, `${actor.name} e ${target.name} abriram rotas alfandegárias.`);
      }
      break;
    case 'non_aggression':
      if (!rel.war) {
        rel.pact = 'non_aggression';
        rel.relation = Math.min(200, rel.relation + 10);
        pushEvent('diplomacy', `Pacto de Não Agressão`, `${actor.name} e ${target.name} firmaram tratado de paz mútua.`);
      }
      break;
    case 'defensive':
      if (!rel.war) {
        rel.pact = 'defensive';
        rel.relation = Math.min(200, rel.relation + 15);
        pushEvent('diplomacy', `Pacto Defensivo`, `${actor.name} e ${target.name} comprometeram-se com defesa mútua.`);
      }
      break;
    case 'alliance':
      if (!rel.war) {
        rel.pact = 'alliance';
        rel.relation = Math.min(200, rel.relation + 20);
        pushEvent('diplomacy', `Aliança Militar Ratificada`, `${actor.name} e ${target.name} selaram aliança formal.`);
      }
      break;
    case 'military_access':
      if (!rel.war) {
        rel.militaryAccess = true;
        pushEvent('diplomacy', `Acesso Militar Concedido`, `Tropas de ${actor.name} podem cruzar ${target.name}.`);
      }
      break;
    case 'research_pact':
      if (!rel.war) {
        rel.researchPact = true;
        rel.relation = Math.min(200, rel.relation + 12);
        pushEvent('diplomacy', `Cooperação Científica`, `${actor.name} e ${target.name} iniciaram intercâmbio tecnológico.`);
      }
      break;
    case 'guarantee':
      if (!rel.war) {
        rel.guaranteedBy = actor.id;
        rel.relation = Math.min(200, rel.relation + 15);
        pushEvent('diplomacy', `Garantia de Independência`, `${actor.name} passou a proteger a soberania de ${target.name}.`);
      }
      break;
    case 'sphere':
      if (!rel.war) {
        applySphereInfluenceChange(state, target.id, actor.id, 100, getRel, pushEvent);
        rel.sphereOwnerId = actor.id;
        rel.trade = true;
        pushEvent('diplomacy', `Esfera de Influência`, `${target.name} ingressou no bloco econômico de ${actor.name}.`);
      }
      break;
    case 'invest_influence':
      if (!rel.war) {
        const nextVal = applySphereInfluenceChange(state, target.id, actor.id, 24, getRel, pushEvent);
        rel.relation = Math.min(200, rel.relation + 10);
        pushEvent('diplomacy', `Influência Ampliada: ${target.name}`, `${actor.name} ampliou influência sobre ${target.name} para ${Math.round(nextVal)}/100.`);
      }
      break;
    case 'discredit_rival': {
      const spheres = ensureSphereState(state);
      const st = spheres[target.id] || {};
      const rivalId = mission.rivalId || Object.entries(st).filter(([id]) => id !== actor.id).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (rivalId && state.countries[rivalId]) {
        st[rivalId] = Math.max(0, (st[rivalId] || 0) - 24);
        const rr = getRel(actor.id, rivalId);
        rr.relation = Math.max(-200, rr.relation - 18);
        pushEvent('diplomacy', `Rival Desacreditado`, `${actor.name} reduziu a influência de ${state.countries[rivalId].name} em ${target.name}.`);
      } else {
        pushEvent('diplomacy', `Ação em ${target.name}`, `Não havia rival ativo com influência significativa em ${target.name}.`);
      }
      break;
    }
    case 'expel_advisors': {
      const spheres = ensureSphereState(state);
      const st = spheres[target.id] || {};
      const rivalId = mission.rivalId || Object.entries(st).filter(([id]) => id !== actor.id).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (rivalId && state.countries[rivalId]) {
        st[rivalId] = Math.max(0, (st[rivalId] || 0) - 42);
        const rivalRel = getRel(rivalId, target.id);
        if (rivalRel.sphereOwnerId === rivalId && st[rivalId] < 80) rivalRel.sphereOwnerId = null;
        const rr = getRel(actor.id, rivalId);
        rr.relation = Math.max(-200, rr.relation - 32);
        pushEvent('diplomacy', `Assessores Expulsos`, `${actor.name} forçou a expulsão da missão de ${state.countries[rivalId].name} de ${target.name}.`);
      }
      break;
    }
    case 'demand_protectorate':
    case 'demand_vassal':
    case 'colonize_subject': {
      const subType = mission.kind === 'demand_protectorate' ? 'protectorate' : mission.kind === 'demand_vassal' ? 'vassal' : 'colony';
      const label = SUBJECT_TYPES[subType].label;
      if (!rel.war && !target.overlordId && target.id !== actor.id) {
        target.overlordId = actor.id;
        target.subjectType = subType;
        rel.pact = 'alliance';
        rel.trade = true;
        rel.militaryAccess = true;
        rel.guaranteedBy = actor.id;
        rel.sphereOwnerId = actor.id;
        rel.relation = Math.max(-40, rel.relation - (subType === 'colony' ? 35 : subType === 'vassal' ? 20 : 10));
        actor.infamy = Number(((actor.infamy || 0) + (def?.infamy || 6)).toFixed(2));
        pushEvent('diplomacy', `Novo ${label}: ${target.name}`, `${target.name} passou à condição de ${label} sob ${actor.name}, enviando tributos e insumos.`);
      }
      break;
    }
    case 'integrate_subject': {
      if (target.overlordId === actor.id && !rel.war) {
        for (const p of state.provinces) {
          if (p.ownerId === target.id) {
            p.ownerId = actor.id;
            p.isCapital = false;
            p.militancy = Math.min(10, p.militancy + 1.8);
          }
        }
        target.overlordId = null;
        target.subjectType = null;
        actor.infamy = Number(((actor.infamy || 0) + (def?.infamy || 9)).toFixed(2));
        evictDisallowedUnits();
        pushEvent('era', `Integração de ${target.name}`, `${actor.name} anexou integralmente o território subordinado de ${target.name}.`);
      }
      break;
    }
    case 'demand_independence': {
      if (actor.overlordId === target.id) {
        const powerRatio = (actor.militaryPower || 1) / Math.max(1, target.militaryPower || 1);
        if (powerRatio >= 0.45 || (target.infamy || 0) >= 30 || (target.warExhaustion || 0) >= 35) {
          actor.overlordId = null;
          actor.subjectType = null;
          actor.prestige = (actor.prestige || 0) + 18;
          actor.prestigeExact = actor.prestige;
          pushEvent('era', `Independência de ${actor.name}!`, `${target.name} reconheceu a soberania plena de ${actor.name}.`);
        } else {
          rel.relation = Math.max(-200, rel.relation - 55);
          actor.overlordId = null;
          actor.subjectType = null;
          createOrGetWar(state, actor.id, target.id, {
            cbType: 'liberate_subject',
            cbLabel: 'Guerra de Independência',
            name: `Guerra de Independência de ${actor.baseName || actor.name}`,
            isCanonical: false,
            autoCallOverlords: false
          });
          pushEvent('war', `Guerra de Independência!`, `${actor.name} rompeu com ${target.name} e mobilizou forças pela liberdade.`);
        }
      }
      break;
    }
    case 'fund_rebels':
      rel.relation = Math.max(-200, rel.relation - 40);
      for (const p of state.provinces) {
        if (p.ownerId === target.id) {
          p.militancy = Math.min(10, Number((p.militancy + 0.95).toFixed(2)));
        }
      }
      actor.infamy = Number(((actor.infamy || 0) + (def?.infamy || 2.5)).toFixed(2));
      pushEvent('politics', `Agitação em ${target.name}`, `Oposição interna apoiada por ${actor.name} inflamou províncias de ${target.name}.`);
      break;
    case 'justify_war': {
      const cbCatalog = getEraCasusBelliCatalog(state.year || 1900);
      const cbDef = cbCatalog.find((x) => x.id === mission.cbType) || cbCatalog[0];
      rel.justifiedBy = actor.id;
      rel.cbType = cbDef.id;
      rel.cbLabel = cbDef.label;
      rel.relation = Math.max(-200, rel.relation - 50);
      actor.infamy = Number(((actor.infamy || 0) + cbDef.infamy).toFixed(2));
      pushEvent('diplomacy', `Casus Belli Pronto: ${cbDef.label}`, `${actor.name} formalizou reivindicação contra ${target.name} (+${cbDef.infamy} infâmia).`);
      break;
    }
    default:
      break;
  }
  recomputeGlobalRankingOnState(state);
}

export function checkHistoricalEventsForDate(state, year, month, getRel, pushEvent) {
  if (!Array.isArray(state.firedEvents)) state.firedEvents = [];
  if (!Array.isArray(state.pendingEvents)) state.pendingEvents = [];

  for (const ev of HISTORICAL_EVENTS) {
    if (ev.year !== year || ev.month !== month) continue;
    if (state.firedEvents.includes(ev.id)) continue;
    state.firedEvents.push(ev.id);

    const pId = state.playerCountryId;
    const isRelevantToPlayer = ev.scope === 'global' || (Array.isArray(ev.relevantCountries) && ev.relevantCountries.includes(pId));

    if (isRelevantToPlayer) {
      state.pendingEvents.push({
        id: ev.id,
        year: ev.year,
        month: ev.month,
        category: ev.category,
        title: ev.title,
        desc: ev.desc,
        choices: ev.choices.map((ch) => ({ id: ch.id, label: ch.label, desc: ch.desc }))
      });
      pushEvent('era', ev.title, 'Evento histórico aguarda sua decisão estratégica.');
    } else {
      // Resolução histórica automática para eventos que não envolvem diretamente o jogador
      const firstChoice = ev.choices[0];
      if (firstChoice) {
        applyEventEffects(state, firstChoice.effects, ev.relevantCountries?.[0] || pId, getRel, pushEvent, true);
      }
      pushEvent('era', ev.title, ev.desc);
    }
  }
}

export function applyEventChoice(state, eventId, choiceId, getRel, pushEvent, evictFn = null) {
  // Trata propostas de tratado de paz iniciadas pela IA
  const pendingIdx = (state.pendingEvents || []).findIndex((pe) => pe.id === eventId);
  const pendingEv = pendingIdx >= 0 ? state.pendingEvents[pendingIdx] : null;
  if (pendingEv && pendingEv._peaceProposalPayload) {
    state.pendingEvents.splice(pendingIdx, 1);
    const pp = pendingEv._peaceProposalPayload;
    if (choiceId === 'accept_npc_peace') {
      const res = applyPeaceTreaty(
        state,
        pp.warId,
        pp.proposerId,
        pp.terms || ['white_peace'],
        pp.provIdxs || [],
        pushEvent,
        evictFn,
        { forceAccept: true }
      );
      recomputeGlobalRankingOnState(state);
      return res;
    }
    const player = state.countries[state.playerCountryId];
    if (player) {
      player.warExhaustion = Math.min(100, Number(((player.warExhaustion || 0) + 3.5).toFixed(1)));
    }
    pushEvent('war', `Paz Recusada`, `${player?.name || 'Seu governo'} rejeitou a proposta de paz e manteve a ofensiva.`);
    return { ok: true, message: 'Proposta de paz recusada — a guerra continua.' };
  }

  // Trata escolhas de cadeias canônicas de guerra apresentadas ao jogador protagonista
  if (pendingEv && pendingEv._canonicalWarPayload) {
    state.pendingEvents.splice(pendingIdx, 1);
    const sw = pendingEv._canonicalWarPayload;
    const player = state.countries[state.playerCountryId];
    if (choiceId === 'accept_canonical_war') {
      const validAtk = (sw.attackers || []).filter((cid) => state.countries[cid]?.provinceCount > 0);
      const validDef = (sw.defenders || []).filter((cid) => state.countries[cid]?.provinceCount > 0);
      if (validAtk.length > 0 && validDef.length > 0) {
        createOrGetWar(state, validAtk[0], validDef[0], {
          id: sw.id,
          name: sw.name,
          description: sw.description,
          isCanonical: true,
          attackers: validAtk,
          defenders: validDef,
          cbType: sw.cbType,
          cbLabel: sw.cbLabel,
          autoCallOverlords: false
        });
      }
      recomputeGlobalRankingOnState(state);
      pushEvent('war', `${sw.name} Iniciada`, `Você escolheu cumprir a mobilização histórica em ${sw.name}.`);
      return { ok: true, message: `${sw.name} iniciada!` };
    }
    if (player) {
      player.prestigeExact = Math.max(1, (player.prestigeExact ?? player.prestige ?? 10) - 10);
      player.prestige = Math.round(player.prestigeExact);
      player.infamy = Number(Math.max(0, (player.infamy || 0) - 2).toFixed(2));
    }
    pushEvent('diplomacy', `Desescalada em ${pendingEv.title}`, `${player?.name || 'Seu governo'} evitou o confronto imediato (-10 prestígio).`);
    return { ok: true, message: 'Você adiou a guerra canônica (-10 prestígio, -2 infâmia).' };
  }

  const ev = HISTORICAL_EVENT_MAP[eventId];
  if (!ev) return { ok: false, message: 'Evento não encontrado.' };
  const choice = ev.choices.find((c) => c.id === choiceId) || ev.choices[0];
  state.pendingEvents = (state.pendingEvents || []).filter((pe) => pe.id !== eventId);

  applyEventEffects(state, choice.effects, state.playerCountryId, getRel, pushEvent, false);
  recomputeGlobalRankingOnState(state);
  pushEvent('era', `${ev.title} — ${choice.label}`, choice.desc);
  return { ok: true, message: `Decisão tomada: ${choice.label}.` };
}

function applyEventEffects(state, fx = {}, actorId, getRel, pushEvent, isAiAuto = false) {
  const actor = state.countries[actorId];
  if (!actor) return;

  if (typeof fx.prestige === 'number') {
    actor.prestige = Math.max(0, (actor.prestige || 0) + fx.prestige);
    actor.prestigeExact = Math.max(0, (actor.prestigeExact ?? actor.prestige) + fx.prestige);
  }
  if (typeof fx.infamy === 'number') {
    actor.infamy = Number(Math.max(0, (actor.infamy || 0) + fx.infamy).toFixed(2));
  }
  if (typeof fx.diploPoints === 'number') {
    actor.diploPoints = Number(Math.min(actor.diploPointsCap || 160, Math.max(0, (actor.diploPoints || 0) + fx.diploPoints)).toFixed(2));
  }
  if (typeof fx.treasury === 'number') {
    actor.treasury = Math.round((actor.treasury || 0) + fx.treasury);
    actor.treasuryExact = (actor.treasuryExact ?? actor.treasury) + fx.treasury;
  }
  if (typeof fx.industrialScore === 'number') {
    actor.industrialScore = Math.max(0, (actor.industrialScore || 0) + fx.industrialScore);
  }
  if (typeof fx.militaryBoost === 'number') {
    actor.militaryPower = Math.max(4, (actor.militaryPower || 0) + fx.militaryBoost);
  }
  if (typeof fx.westernization === 'number' && !actor.civilized) {
    actor.westernization = Math.min(100, Number(((actor.westernization || 0) + fx.westernization).toFixed(1)));
    if (actor.westernization >= 100) {
      actor.civilized = true;
      pushEvent('era', `Civilização Alcançada: ${actor.name}!`, `${actor.name} modernizou-se através do curso histórico.`);
    }
  }
  if (typeof fx.militancyDelta === 'number') {
    for (const p of state.provinces) {
      if (p.ownerId === actor.id) {
        p.militancy = Math.max(0.2, Math.min(10, Number((p.militancy + fx.militancyDelta).toFixed(2))));
      }
    }
  }
  if (fx.marketMult && state.market) {
    for (const [resId, mult] of Object.entries(fx.marketMult)) {
      if (state.market[resId]) {
        state.market[resId].price = Number(Math.max(0.8, state.market[resId].price * mult).toFixed(2));
      }
    }
  }
  if (fx.setGov && state.countries[fx.setGov.id]) {
    const gc = state.countries[fx.setGov.id];
    if (fx.setGov.gov && GOVERNMENTS[fx.setGov.gov]) gc.government = fx.setGov.gov;
    if (fx.setGov.ideology) gc.ideology = fx.setGov.ideology;
    if (fx.setGov.name) gc.name = fx.setGov.name;
  }
  if (fx.setSubject) {
    const sub = state.countries[fx.setSubject.subjectId];
    const ov = state.countries[fx.setSubject.overlordId];
    if (sub && ov && sub.provinceCount > 0 && ov.provinceCount > 0) {
      sub.overlordId = ov.id;
      sub.subjectType = fx.setSubject.subjectType || 'protectorate';
      const rel = getRel(ov.id, sub.id);
      rel.trade = true;
      rel.militaryAccess = true;
      rel.guaranteedBy = ov.id;
      rel.sphereOwnerId = ov.id;
      if (!rel.war) rel.pact = 'alliance';
    }
  }
  if (fx.releaseSubject) {
    const sub = state.countries[fx.releaseSubject.subjectId];
    if (sub && sub.overlordId) {
      sub.overlordId = null;
      sub.subjectType = null;
    }
  }
  if (fx.relationPair) {
    const rel = getRel(fx.relationPair.a, fx.relationPair.b);
    rel.relation = Math.max(-200, Math.min(200, rel.relation + (fx.relationPair.delta || 0)));
    if (fx.relationPair.pact && !rel.war) rel.pact = fx.relationPair.pact;
    if (fx.relationPair.trade && !rel.war) rel.trade = true;
  }
  if (fx.startWarPair && (!isAiAuto || fx.startWarPair.onlyHistorical)) {
    const { a, b } = fx.startWarPair;
    if (state.countries[a]?.provinceCount > 0 && state.countries[b]?.provinceCount > 0) {
      const shouldStart = !fx.startWarPair.onlyIfInvolved || actorId === a || actorId === b;
      if (shouldStart) {
        const w = createOrGetWar(state, a, b, {
          cbType: 'historical_war',
          cbLabel: 'Guerra Histórica',
          isCanonical: Boolean(fx.startWarPair.onlyHistorical),
          autoCallOverlords: true
        });
        if (w) {
          pushEvent('war', `Guerra Eclodiu!`, `${state.countries[a].name} e ${state.countries[b].name} entraram em conflito aberto.`);
        }
      }
    }
  }
}
