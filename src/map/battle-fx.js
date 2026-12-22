// Animação em tempo real de trocas de tiro, balas traçantes, projéteis parabólicos,
// torpedos, mísseis, clarões de boca, explosões, fumaça e respingos d'água (100% offline).

import { getUnitEraSpec } from '../data/units.js';

function hash01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function getWeaponStyle(unit, year) {
  const spec = getUnitEraSpec(unit?.type, year || 1900);
  const v = spec.spriteVariant;
  if (unit.domain === 'naval') {
    if (v === 'sub_diesel' || v === 'sub_nuclear') return 'torpedo';
    if (v === 'missile_frigate') return 'missile_naval';
    if (v === 'aircraft_carrier' || v === 'supercarrier') return 'air_strike';
    return 'naval_shell';
  }
  if (unit.domain === 'air') {
    if (v === 'zeppelin' || v === 'biplane_bomber' || v === 'quad_bomber' || v === 'jet_bomber' || v === 'stealth_bomber') {
      return 'bomb_run';
    }
    if (v === 'jet_fighter' || v === 'gen4_fighter' || v === 'stealth_fighter') {
      return 'air_missile';
    }
    return 'air_mg';
  }
  if (v === 'mlrs') return 'rocket_salvo';
  if (v === 'field_gun' || v === 'spg_artillery') return 'artillery_arc';
  if (v === 'tank_ww1' || v === 'tank_ww2' || v === 'tank_coldwar' || v === 'tank_modern') return 'tank_shell';
  if (v === 'recon_ifv' || v === 'scout_car') return 'autocannon';
  if (v === 'line_infantry' || v === 'cavalry') return 'musket_rifle';
  return 'rifle_burst';
}

function getCadenceInfo(style, moraleRatio) {
  // Moral baixa reduz a cadência de tiro (0% moral = fogo esporádico em pânico)
  const moraleFactor = moraleRatio <= 0.01 ? 0.25 : 0.45 + 0.55 * moraleRatio;
  switch (style) {
    case 'rifle_burst':
      return { cycleMs: 680 / moraleFactor, count: Math.max(2, Math.round(5 * moraleFactor)), travelFrac: 0.42 };
    case 'musket_rifle':
      return { cycleMs: 920 / moraleFactor, count: Math.max(1, Math.round(4 * moraleFactor)), travelFrac: 0.46 };
    case 'autocannon':
      return { cycleMs: 560 / moraleFactor, count: Math.max(2, Math.round(4 * moraleFactor)), travelFrac: 0.38 };
    case 'air_mg':
      return { cycleMs: 460 / moraleFactor, count: Math.max(2, Math.round(5 * moraleFactor)), travelFrac: 0.36 };
    case 'tank_shell':
      return { cycleMs: 1250 / moraleFactor, count: 1, travelFrac: 0.44 };
    case 'naval_shell':
      return { cycleMs: 1350 / moraleFactor, count: Math.max(1, Math.round(2 * moraleFactor)), travelFrac: 0.58 };
    case 'artillery_arc':
      return { cycleMs: 1550 / moraleFactor, count: 1, travelFrac: 0.68 };
    case 'rocket_salvo':
      return { cycleMs: 1250 / moraleFactor, count: Math.max(1, Math.round(3 * moraleFactor)), travelFrac: 0.62 };
    case 'torpedo':
      return { cycleMs: 1950 / moraleFactor, count: 1, travelFrac: 0.78 };
    case 'missile_naval':
    case 'air_missile':
      return { cycleMs: 1450 / moraleFactor, count: 1, travelFrac: 0.56 };
    case 'bomb_run':
    case 'air_strike':
      return { cycleMs: 1650 / moraleFactor, count: Math.max(1, Math.round(2 * moraleFactor)), travelFrac: 0.62 };
    default:
      return { cycleMs: 850, count: 3, travelFrac: 0.45 };
  }
}

// Calcula um pequeno recuo (kickback) sincronizado com os disparos da própria unidade
export function getUnitCombatRecoilOffset(u, battle, isAtk, time, year = 1900) {
  if (!u || !battle) return 0;
  const moraleRatio = Math.max(0, Math.min(1, (u.morale ?? 100) / Math.max(1, u.maxMorale || 100)));
  const style = getWeaponStyle(u, year);
  const { cycleMs } = getCadenceInfo(style, moraleRatio);
  const seed = hash01(u.id.length * 17 + u.id.charCodeAt(u.id.length - 1)) * cycleMs;
  const localT = ((time + seed) % cycleMs) / cycleMs;
  if (localT > 0.16) return 0;
  const kick = Math.sin((localT / 0.16) * Math.PI);
  const amp =
    style === 'tank_shell' || style === 'naval_shell' || style === 'artillery_arc'
      ? 4.2
      : style === 'rocket_salvo'
        ? 3.0
        : 2.0;
  return (isAtk ? -1 : 1) * kick * amp;
}

function drawMuzzleFlash(ctx, x, y, dirSign, size, age, smoky = false) {
  const alpha = Math.max(0, 1 - age * 1.15);
  if (alpha <= 0.02) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dirSign, 1);

  if (smoky) {
    // Fumaça de pólvora branca/cinza (1900–1918)
    const sr = size * (1.2 + age * 2.4);
    ctx.fillStyle = `rgba(226, 232, 240, ${(alpha * 0.48).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sr * 0.55, -age * 4, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Halo quente sem alocar CanvasGradient por frame
  const hx = size * 0.35;
  ctx.fillStyle = `rgba(239, 68, 68, ${(alpha * 0.24).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(hx, 0, size * 1.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(251, 146, 60, ${(alpha * 0.62).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(hx, 0, size * 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255, 251, 235, ${(alpha * 0.92).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(hx, 0, size * 0.52, 0, Math.PI * 2);
  ctx.fill();

  // Cone estrelado do clarão
  ctx.fillStyle = `rgba(254, 249, 195, ${alpha.toFixed(2)})`;
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.42);
  ctx.lineTo(size * 2.1, 0);
  ctx.lineTo(0, size * 0.42);
  ctx.lineTo(size * 0.55, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawImpactBurst(ctx, x, y, progress, kind = 'bullet') {
  if (progress < 0 || progress > 1) return;
  const inv = 1 - progress;
  ctx.save();
  ctx.translate(x, y);

  if (kind === 'splash') {
    // Coluna vertical branca de respingo oceânico
    const h = Math.sin(progress * Math.PI) * 18;
    const w = 4 + progress * 9;
    ctx.fillStyle = `rgba(224, 242, 254, ${(inv * 0.86).toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(-w * 0.45, 2);
    ctx.quadraticCurveTo(-w * 0.15, -h * 0.7, 0, -h);
    ctx.quadraticCurveTo(w * 0.15, -h * 0.7, w * 0.45, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = `rgba(186, 230, 253, ${(inv * 0.7).toFixed(2)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 2, 5 + progress * 12, 2.2 + progress * 3.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 'explosion') {
    // Fumaça escura + bola de fogo + onda de choque
    const r = 6 + progress * 15;
    ctx.strokeStyle = `rgba(253, 224, 71, ${(inv * 0.72).toFixed(2)})`;
    ctx.lineWidth = 1.8 * inv;
    ctx.beginPath();
    ctx.ellipse(0, 2, r * 1.35, r * 0.55, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = `rgba(30, 41, 59, ${(inv * 0.62).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, -progress * 9, r * 0.85, 0, Math.PI * 2);
    ctx.fill();

    if (progress < 0.7) {
      const fireA = 1 - progress / 0.7;
      const fy = -progress * 4;
      ctx.fillStyle = `rgba(220, 38, 38, ${(fireA * 0.34).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, fy, r * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(249, 115, 22, ${(fireA * 0.72).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, fy, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 251, 235, ${(fireA * 0.92).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, fy, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Estilhaços voando
    ctx.fillStyle = `rgba(254, 240, 138, ${inv.toFixed(2)})`;
    for (let i = 0; i < 5; i++) {
      const ang = -Math.PI * 0.15 - (i / 4) * Math.PI * 0.7;
      const d = progress * (11 + (i % 2) * 6);
      ctx.fillRect(Math.cos(ang) * d - 1, Math.sin(ang) * d - 1, 2.2, 2.2);
    }
  } else if (kind === 'flak') {
    const r = 4 + progress * 9;
    ctx.fillStyle = `rgba(15, 23, 42, ${(inv * 0.7).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    if (progress < 0.35) {
      ctx.fillStyle = `rgba(251, 146, 60, ${((1 - progress / 0.35) * 0.95).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Faíscas rápidas de impacto de bala / ricochete
    const sparks = 4;
    ctx.strokeStyle = `rgba(254, 240, 138, ${inv.toFixed(2)})`;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < sparks; i++) {
      const ang = -Math.PI * 0.8 + (i / (sparks - 1)) * Math.PI * 1.6;
      const d0 = progress * 3;
      const d1 = progress * 9.5 + 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * d0, Math.sin(ang) * d0);
      ctx.lineTo(Math.cos(ang) * d1, Math.sin(ang) * d1);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawBulletTracer(ctx, x0, y0, x1, y1, prog, colorHead, colorTail, width = 2.0, tailLen = 0.24) {
  const tHead = Math.min(1, prog);
  const tTail = Math.max(0, prog - tailLen);
  const hx = x0 + (x1 - x0) * tHead;
  const hy = y0 + (y1 - y0) * tHead;
  const tx = x0 + (x1 - x0) * tTail;
  const ty = y0 + (y1 - y0) * tTail;

  const mx = (tx + hx) * 0.5;
  const my = (ty + hy) * 0.5;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = colorTail === 'rgba(255,251,235,0)' ? 'rgba(255, 251, 235, 0.32)' : 'rgba(251, 146, 60, 0.36)';
  ctx.lineWidth = width * 0.75;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(mx, my);
  ctx.stroke();

  ctx.strokeStyle = colorHead;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(mx, my);
  ctx.lineTo(hx, hy);
  ctx.stroke();

  // Núcleo luminoso na ponta da bala
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(hx, hy, width * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function evalArc(x0, y0, x1, y1, arcH, t) {
  const x = x0 + (x1 - x0) * t;
  const y = y0 + (y1 - y0) * t - 4 * arcH * t * (1 - t);
  return [x, y];
}

function drawArcProjectile(ctx, x0, y0, x1, y1, arcH, prog, isMissile = false, isNaval = false) {
  const tHead = Math.min(1, prog);
  const tTail = Math.max(0, prog - (isMissile ? 0.34 : 0.2));
  const [hx, hy] = evalArc(x0, y0, x1, y1, arcH, tHead);

  ctx.save();
  // Trilha de fumaça branca atrás de mísseis/foguetes ou rastro dourado de obus
  ctx.beginPath();
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const tt = tTail + ((tHead - tTail) * i) / steps;
    const [px, py] = evalArc(x0, y0, x1, y1, arcH, tt);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = isMissile
    ? 'rgba(241, 245, 249, 0.72)'
    : isNaval
      ? 'rgba(253, 224, 71, 0.72)'
      : 'rgba(251, 146, 60, 0.76)';
  ctx.lineWidth = isMissile ? 2.2 : 1.9;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Cabeça incandescente / ogiva
  ctx.fillStyle = isMissile ? '#FB923C' : '#FEF08A';
  ctx.beginPath();
  ctx.arc(hx, hy, isMissile ? 3.2 : 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(hx, hy, isMissile ? 1.5 : 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTorpedoWake(ctx, x0, y0, x1, y1, prog) {
  const tHead = Math.min(1, prog);
  const tTail = Math.max(0, prog - 0.32);
  const hx = x0 + (x1 - x0) * tHead;
  const hy = y0 + (y1 - y0) * tHead;
  const tx = x0 + (x1 - x0) * tTail;
  const ty = y0 + (y1 - y0) * tTail;

  ctx.save();
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
  ctx.lineWidth = 2.6;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(hx, hy, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSingleExchange(ctx, shooter, targets, dirSign, time, year, sideIdx) {
  const u = shooter.unit;
  const moraleRatio = Math.max(0, Math.min(1, (u.morale ?? 100) / Math.max(1, u.maxMorale || 100)));
  const style = getWeaponStyle(u, year);
  const { cycleMs, count, travelFrac } = getCadenceInfo(style, moraleRatio);
  const unitSeed = hash01(u.id.length * 17 + u.id.charCodeAt(u.id.length - 1) + sideIdx * 97);

  // Altura e ponta de disparo proporcionais ao alcance visual aproximado
  const muzzleOffsetY = u.domain === 'air' ? -15 : u.domain === 'naval' ? -10 : -14;
  const mx = shooter.sx + dirSign * (u.domain === 'naval' ? 15 : 11);
  const my = shooter.sy + muzzleOffsetY;

  for (let i = 0; i < count; i++) {
    const subSeed = hash01(unitSeed * 913 + i * 37.3 + sideIdx * 13.7);
    const delay = (i / count) * cycleMs * 0.85 + subSeed * 90;
    const cyclePhase = (time + unitSeed * cycleMs + delay) % cycleMs;
    const uTime = cyclePhase / cycleMs;

    const tgt = targets[Math.floor(subSeed * targets.length) % targets.length];
    const scatterY = (hash01(subSeed * 19 + Math.floor((time + delay) / cycleMs)) - 0.5) * (moraleRatio < 0.35 ? 16 : 9);
    const scatterX = (hash01(subSeed * 43 + Math.floor((time + delay) / cycleMs)) - 0.5) * 6;
    const tx = tgt.sx - dirSign * 4 + scatterX;
    const ty = tgt.sy + (tgt.unit.domain === 'air' ? -14 : tgt.unit.domain === 'naval' ? -6 : -11) + scatterY;

    // Clarão de boca no disparo
    if (uTime < 0.16 && style !== 'torpedo') {
      const fSize =
        style === 'tank_shell' || style === 'naval_shell' || style === 'artillery_arc'
          ? 7.2
          : style === 'rocket_salvo'
            ? 5.8
            : 4.4;
      drawMuzzleFlash(ctx, mx, my, dirSign, fSize, uTime / 0.16, style === 'musket_rifle' || style === 'naval_shell' || style === 'artillery_arc');
    }

    // Projétil em voo
    if (uTime <= travelFrac) {
      const prog = uTime / travelFrac;
      if (style === 'rifle_burst' || style === 'musket_rifle') {
        drawBulletTracer(
          ctx, mx, my, tx, ty, prog,
          style === 'musket_rifle' ? '#FEF08A' : '#FDE047',
          style === 'musket_rifle' ? 'rgba(255,251,235,0)' : 'rgba(251,146,60,0)',
          style === 'musket_rifle' ? 1.8 : 2.1,
          0.28
        );
      } else if (style === 'autocannon' || style === 'air_mg') {
        drawBulletTracer(
          ctx, mx, my, tx, ty, prog,
          '#FEF08A', 'rgba(239,68,68,0)',
          2.2, 0.32
        );
      } else if (style === 'tank_shell') {
        drawBulletTracer(ctx, mx, my, tx, ty, prog, '#FDBA74', 'rgba(249,115,22,0)', 3.2, 0.38);
      } else if (style === 'naval_shell') {
        drawArcProjectile(ctx, mx, my, tx, ty + 4, 18, prog, false, true);
      } else if (style === 'artillery_arc') {
        drawArcProjectile(ctx, mx, my, tx, ty + 4, 24, prog, false, false);
      } else if (style === 'rocket_salvo') {
        drawArcProjectile(ctx, mx, my, tx, ty + 4, 22, prog, true, false);
      } else if (style === 'missile_naval' || style === 'air_missile') {
        drawArcProjectile(ctx, mx, my, tx, ty, 12, prog, true, false);
      } else if (style === 'bomb_run' || style === 'air_strike') {
        drawArcProjectile(ctx, mx, my - 4, tx, ty + 5, -5, prog, false, false);
      } else if (style === 'torpedo') {
        drawTorpedoWake(ctx, shooter.sx + dirSign * 11, shooter.sy - 1, tgt.sx - dirSign * 3, tgt.sy - 1, prog);
      }
    }

    // Impacto / explosão / respingo no alvo ao chegar!
    const impactStart = travelFrac;
    const impactDur = style === 'artillery_arc' || style === 'bomb_run' || style === 'rocket_salvo' || style === 'naval_shell' || style === 'torpedo' || style === 'air_strike'
      ? 0.42
      : 0.22;
    if (uTime >= impactStart && uTime <= impactStart + impactDur) {
      const impP = (uTime - impactStart) / impactDur;
      if (style === 'naval_shell' || style === 'torpedo') {
        drawImpactBurst(ctx, tx, tgt.sy + 1, impP, 'splash');
      } else if (style === 'artillery_arc' || style === 'rocket_salvo' || style === 'bomb_run' || style === 'air_strike' || style === 'missile_naval' || style === 'air_missile' || style === 'tank_shell') {
        drawImpactBurst(ctx, tx, ty, impP, 'explosion');
      } else if (style === 'air_mg' && i === 0) {
        drawImpactBurst(ctx, tx, ty - 6, impP, 'flak');
      } else {
        drawImpactBurst(ctx, tx, ty, impP, 'bullet');
      }
    }
  }
}

/**
 * Desenha toda a troca de fogo animada de uma batalha ativa sobre o mapa.
 * `attackers` e `defenders` são arrays de `{ unit, sx, sy }`.
 */
export function drawAirSupportOrbit(ctx, battle, airUnits, time, scale = 1) {
  if (!battle || !Array.isArray(airUnits) || airUnits.length === 0) return;
  const radius = (30 + Math.min(airUnits.length, 4) * 4) * scale;
  ctx.save();
  ctx.translate(0, -8 * scale);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.28)';
  ctx.lineWidth = 1.2 * scale;
  ctx.setLineDash([4 * scale, 5 * scale]);
  ctx.beginPath();
  ctx.ellipse(0, 0, radius, radius * 0.52, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  airUnits.slice(0, 5).forEach((unit, index) => {
    const phase = ((time / (2600 + index * 320)) + hash01(String(unit.id).length * 31 + index * 17)) % 1;
    const angle = phase * Math.PI * 2 + index * 0.9;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius * 0.52;
    const heading = angle + Math.PI / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(heading);
    ctx.fillStyle = index % 2 === 0 ? '#FDE68A' : '#FBBF24';
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = Math.max(0.7, scale);
    ctx.beginPath();
    ctx.moveTo(7 * scale, 0);
    ctx.lineTo(-5 * scale, -3 * scale);
    ctx.lineTo(-2 * scale, 0);
    ctx.lineTo(-5 * scale, 3 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });
  ctx.restore();
}

export function drawBattleExchangeFX(ctx, battle, attackers, defenders, time, year = 1900) {
  if (!battle || attackers.length === 0 || defenders.length === 0) return;

  // Luz ambiente quente pulsante sutil na terra-de-ninguém entre os lados (sem gradiente alocado)
  const midX = (attackers[0].sx + defenders[0].sx) * 0.5;
  const midY = (attackers[0].sy + defenders[0].sy) * 0.5 - 8;
  const glow = 0.08 + 0.04 * Math.sin(time / 110);
  ctx.save();
  ctx.fillStyle = `rgba(251, 146, 60, ${(glow * 0.45).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(midX, midY + 4, 30, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(251, 146, 60, ${(glow * 0.75).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(midX, midY + 4, 17, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Disparos dos atacantes -> defensores (dirSign = +1)
  for (let i = 0; i < attackers.length; i++) {
    drawSingleExchange(ctx, attackers[i], defenders, 1, time, year, i);
  }
  // Disparos dos defensores -> atacantes (dirSign = -1)
  for (let i = 0; i < defenders.length; i++) {
    drawSingleExchange(ctx, defenders[i], attackers, -1, time, year, 50 + i);
  }
}
