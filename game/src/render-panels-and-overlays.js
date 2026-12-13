// The frame around the board: title bar, initiative turn order, the
// active unit's card, damage forecast, action buttons, battle log, and
// the title / boon / victory / defeat / help overlays.

import {
  W, H, LEFT_X, LEFT_W, RIGHT_X, RIGHT_W, CLASS_OF, actionButtons,
} from './config-terrain-and-classes.js';
import {
  activeUnit, attackTargets, forecast, living, specialKind, specialRange,
  specialReady, terrainAt, unitAt,
} from './battle-state-and-rules.js';
import { drawUnitFigure } from './render-board-and-units.js';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(16,20,26,0.92)';
  rr(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(232,182,76,0.45)';
  ctx.lineWidth = 1.6; ctx.stroke();
}

function wrap(ctx, text, x, y, maxW, lineH, maxLines = 3) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y + lines * lineH);
      lines++;
      if (lines >= maxLines) return lines;
      line = word;
    } else line = test;
  }
  if (line && lines < maxLines) { ctx.fillText(line, x, y + lines * lineH); lines++; }
  return lines;
}

export function drawTopBar(ctx, g) {
  const grad = ctx.createLinearGradient(0, 0, 0, 58);
  grad.addColorStop(0, '#232b36');
  grad.addColorStop(1, '#141a21');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, 58);
  ctx.fillStyle = '#e8b64c';
  ctx.fillRect(0, 57, W, 2);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 27px Georgia, serif';
  ctx.fillText('⚑ ASHEN BANNER', 18, 38);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillText(g.map.title, W / 2, 27);
  ctx.fillStyle = '#c9bfa5';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(`Objective: ${g.map.objective}`, W / 2, 48);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText(`Round ${g.round}`, W - 18, 27);
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = '#c9bfa5';
  ctx.fillText(`Heroes ${living(g, 'hero').length}/4   ·   Foes ${living(g, 'enemy').length} left`, W - 18, 48);
}

export function drawTurnOrder(ctx, g) {
  panel(ctx, LEFT_X, 72, LEFT_W, 560);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText('TURN ORDER', LEFT_X + 14, 98);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('by speed — fastest first', LEFT_X + 14, 115);
  const order = g.queue
    .map((id) => g.units.find((u) => u.id === id))
    .filter((u) => u && u.alive);
  // Show who is coming next round too, dimmed, when the queue runs short.
  const upcoming = g.units.filter((u) => u.alive && !order.includes(u))
    .sort((a, b) => b.speed - a.speed);
  const rows = [...order.map((u) => ({ u, now: true })), ...upcoming.map((u) => ({ u, now: false }))].slice(0, 10);
  rows.forEach(({ u, now }, i) => {
    const y = 126 + i * 47;
    const isActive = u.id === g.activeId;
    ctx.fillStyle = isActive ? 'rgba(232,182,76,0.24)' : u.team === 'hero' ? 'rgba(90,150,230,0.10)' : 'rgba(230,90,80,0.10)';
    rr(ctx, LEFT_X + 8, y, LEFT_W - 16, 42, 8); ctx.fill();
    if (isActive) {
      ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 15px Georgia, serif';
      ctx.fillText('▶', LEFT_X + 12, y + 27);
    }
    ctx.globalAlpha = now ? 1 : 0.45;
    drawUnitFigure(ctx, { ...u, lunge: 0, flash: 0 }, LEFT_X + 42, y + 16, 0.52, 0);
    ctx.fillStyle = '#f2ead8';
    ctx.font = 'bold 13.5px system-ui, sans-serif';
    ctx.fillText(u.name.length > 15 ? `${u.name.slice(0, 14)}…` : u.name, LEFT_X + 66, y + 18);
    ctx.fillStyle = '#aab4c2';
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillText(CLASS_OF(u).label, LEFT_X + 66, y + 33);
    // Status glyphs sit in the fixed gap before the mini HP bar, so a
    // long class label ("Cinder Goblin") can never run under the bar.
    const status = `${u.burn ? '🔥' : ''}${u.guard ? '🛡' : ''}${u.cd ? `✦${u.cd}` : ''}`;
    if (status) {
      ctx.font = '10.5px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(status, LEFT_X + 146, y + 33);
      ctx.textAlign = 'left';
    }
    // Mini HP.
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    rr(ctx, LEFT_X + 150, y + 24, 44, 7, 3); ctx.fill();
    ctx.fillStyle = frac > 0.55 ? '#6fce62' : frac > 0.28 ? '#e8b64c' : '#e04a3a';
    if (frac > 0) { rr(ctx, LEFT_X + 150, y + 24, 44 * frac, 7, 3); ctx.fill(); }
    ctx.fillStyle = '#d8d2c4';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${u.hp}`, LEFT_X + LEFT_W - 12, y + 18);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  });
  ctx.fillStyle = '#9aa4b2';
  ctx.font = '12px system-ui, sans-serif';
  wrap(ctx, 'Blue ring = heroes, red = horde. 2 actions each turn.', LEFT_X + 14, 612, LEFT_W - 28, 16, 2);
}

function statChip(ctx, x, y, label, value) {
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  rr(ctx, x, y, 58, 40, 8); ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9aa4b2';
  ctx.font = 'bold 10.5px system-ui, sans-serif';
  ctx.fillText(label, x + 29, y + 15);
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText(String(value), x + 29, y + 34);
  ctx.textAlign = 'left';
}

export function inspectedUnit(g) {
  const hovered = g.hover ? unitAt(g, g.hover.x, g.hover.y) : null;
  return hovered || activeUnit(g);
}

export function drawUnitCard(ctx, g) {
  panel(ctx, RIGHT_X, 72, RIGHT_W, 168);
  const u = inspectedUnit(g);
  if (!u) return;
  const c = CLASS_OF(u);
  const isActive = u.id === g.activeId;
  ctx.fillStyle = u.team === 'hero' ? 'rgba(90,150,230,0.16)' : 'rgba(230,90,80,0.16)';
  rr(ctx, RIGHT_X + 12, 84, 76, 92, 10); ctx.fill();
  drawUnitFigure(ctx, { ...u, lunge: 0, flash: 0 }, RIGHT_X + 50, 128, 1.05, g.time);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillText(u.name, RIGHT_X + 100, 106);
  ctx.fillStyle = '#c9bfa5';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(`${c.label}${isActive ? '  ·  acting now' : ''}${u.burn ? '  ·  🔥 Burning' : ''}${u.guard ? '  ·  🛡 Guarded' : ''}`, RIGHT_X + 100, 126);
  // HP bar.
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  rr(ctx, RIGHT_X + 100, 136, 216, 17, 6); ctx.fill();
  ctx.fillStyle = frac > 0.55 ? '#6fce62' : frac > 0.28 ? '#e8b64c' : '#e04a3a';
  if (frac > 0) { rr(ctx, RIGHT_X + 100, 136, 216 * frac, 17, 6); ctx.fill(); }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`HP ${u.hp} / ${u.maxHp}`, RIGHT_X + 208, 149);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#aab4c2';
  ctx.font = 'italic 12.5px Georgia, serif';
  wrap(ctx, c.blurb, RIGHT_X + 100, 170, 218, 16, 1);
  const range = u.minR === u.maxR ? `${u.maxR}` : `${u.minR}–${u.maxR}`;
  statChip(ctx, RIGHT_X + 16, 188, 'ATK', u.atk);
  statChip(ctx, RIGHT_X + 80, 188, 'DEF', u.def);
  statChip(ctx, RIGHT_X + 144, 188, 'MOVE', u.move);
  statChip(ctx, RIGHT_X + 208, 188, 'RANGE', range);
  statChip(ctx, RIGHT_X + 272, 188, 'SPEED', u.speed);
}

export function drawForecast(ctx, g) {
  panel(ctx, RIGHT_X, 250, RIGHT_W, 96);
  const active = activeUnit(g);
  const hovered = g.hover ? unitAt(g, g.hover.x, g.hover.y) : null;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 15px Georgia, serif';

  // Tile-special AoE preview.
  if (active && active.team === 'hero' && g.mode === 'special' && specialKind(active) === 'tile' && g.hover) {
    const [lo, hi] = specialRange(active);
    const d = Math.abs(active.x - g.hover.x) + Math.abs(active.y - g.hover.y);
    ctx.fillText(`✦ ${CLASS_OF(active).special} — blast preview`, RIGHT_X + 14, 274);
    ctx.fillStyle = '#d8d2c4';
    ctx.font = '13.5px system-ui, sans-serif';
    if (d < lo || d > hi) {
      ctx.fillText(`Out of range (${lo}–${hi}). Pick a highlighted tile.`, RIGHT_X + 14, 298);
    } else {
      const victims = g.units.filter((u) => u.alive && u.team === 'enemy' &&
        Math.abs(u.x - g.hover.x) + Math.abs(u.y - g.hover.y) <= 1);
      // Per-victim forecast, same numbers the blast will roll with:
      // hit %, damage, HP left, and whether it kills or sets Burning.
      const dmgMod = active.cls === 'mage' ? -1 : -2;
      ctx.font = '12.5px system-ui, sans-serif';
      wrap(ctx, victims.length
        ? victims.map((v) => {
            const f = forecast(g, active, v, dmgMod);
            return `${v.name} ${f.hit}% ${f.dmg}dmg ${v.hp}→${Math.max(0, v.hp - f.dmg)}HP${f.kills ? ' KILLS' : ''}`;
          }).join('  |  ')
        : 'Catches nobody — pick a tile beside a foe.', RIGHT_X + 14, 298, RIGHT_W - 28, 17, 2);
      ctx.fillStyle = '#9aa4b2';
      wrap(ctx, active.cls === 'mage'
        ? 'Survivors catch Burning (−3 at their turn). No counter.'
        : 'No counterattack from anyone caught in the volley.',
        RIGHT_X + 14, 334, RIGHT_W - 28, 16, 1);
    }
    return;
  }

  if (active && hovered && hovered.team !== active.team && g.screen === 'battle') {
    const d = Math.abs(active.x - hovered.x) + Math.abs(active.y - hovered.y);
    const inRange = d >= active.minR && d <= active.maxR;
    ctx.fillText(inRange ? `⚔ Forecast — ${active.name} → ${hovered.name}` : `⚔ ${hovered.name} is out of range`, RIGHT_X + 14, 274);
    ctx.font = '14px system-ui, sans-serif';
    if (inRange) {
      const f = forecast(g, active, hovered);
      ctx.fillStyle = f.kills ? '#8affa0' : '#ffd76a';
      ctx.font = 'bold 17px Georgia, serif';
      ctx.fillText(`${f.hit}% to hit · ${f.dmg} damage · ${hovered.name} ${hovered.hp}→${Math.max(0, hovered.hp - f.dmg)} HP${f.kills ? ' · KILLS' : ''}`, RIGHT_X + 14, 300);
      ctx.fillStyle = '#d8d2c4';
      ctx.font = '13px system-ui, sans-serif';
      const notes = [];
      if (f.cover) notes.push(`cover -${f.cover}%`);
      if (f.flank) notes.push('flanked +2 dmg');
      if (f.height) notes.push('high ground +1');
      if (hovered.guard) notes.push('guarded -4');
      if (hovered.burn) notes.push('burning: -3 at its turn');
      ctx.fillText(notes.length ? notes.join('  ·  ') : 'clean shot, no modifiers', RIGHT_X + 14, 320);
      const counterKills = f.counter && !f.kills && f.counter.dmg >= active.hp;
      ctx.fillStyle = counterKills ? '#ff6a5a' : f.counter && !f.kills ? '#ff9a8a' : '#8affa0';
      ctx.font = counterKills ? 'bold 13.5px system-ui, sans-serif' : '13px system-ui, sans-serif';
      ctx.fillText(f.kills
        ? 'No counterattack — the killing blow ends it'
        : f.counter
          ? `Counter: ${f.counter.hit}% for ${f.counter.dmg} · ${active.name} ${active.hp}→${Math.max(0, active.hp - f.counter.dmg)} HP${counterKills ? ' — LETHAL, do not trade!' : ''}`
          : 'No counterattack — safe shot', RIGHT_X + 14, 338);
    } else {
      ctx.fillStyle = '#d8d2c4';
      ctx.fillText(`${active.name} strikes at range ${active.minR}–${active.maxR}; ${hovered.name} is ${d} away.`, RIGHT_X + 14, 300);
      ctx.fillStyle = '#9aa4b2';
      const t = terrainAt(g, hovered.x, hovered.y);
      wrap(ctx, `${hovered.name} stands on ${t.name.toLowerCase()}. ${t.blurb}`, RIGHT_X + 14, 322, RIGHT_W - 28, 16, 1);
    }
    return;
  }

  // Default: terrain under the cursor + the active special explained.
  const tile = g.hover || g.cursor;
  const t = terrainAt(g, tile.x, tile.y);
  ctx.fillText(`⌖ ${t.name}`, RIGHT_X + 14, 274);
  ctx.fillStyle = '#d8d2c4';
  ctx.font = '13.5px system-ui, sans-serif';
  wrap(ctx, t.blurb, RIGHT_X + 14, 296, RIGHT_W - 28, 17, 2);
  if (active && active.team === 'hero') {
    ctx.fillStyle = '#9aa4b2';
    ctx.font = '13px system-ui, sans-serif';
    const c = CLASS_OF(active);
    wrap(ctx, `✦ ${c.special}${active.cd ? ` (ready in ${active.cd})` : ''}: ${c.specialBlurb}`,
      RIGHT_X + 14, 334, RIGHT_W - 28, 16, 1);
  }
}

export function drawButtons(ctx, g) {
  const active = activeUnit(g);
  const heroTurn = g.screen === 'battle' && active && active.team === 'hero';
  for (const b of actionButtons()) {
    let enabled = heroTurn;
    let sub = '';
    if (b.id === 'attack') {
      enabled = heroTurn && attackTargets(g, active).length > 0;
      sub = heroTurn ? `${attackTargets(g, active).length} in range` : '';
    }
    if (b.id === 'special') {
      enabled = heroTurn && specialReady(g, active);
      sub = active ? (active.cd > 0 ? `${CLASS_OF(active).special} · ${active.cd} turns` : CLASS_OF(active).special) : '';
    }
    if (b.id === 'move') sub = heroTurn ? `${active.move} movement` : '';
    if (b.id === 'end') sub = heroTurn ? `${active.ap} AP left` : '';
    const selected = heroTurn && g.mode === b.id;
    ctx.fillStyle = selected ? 'rgba(232,182,76,0.34)' : enabled ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.03)';
    rr(ctx, b.x, b.y, b.w, b.h, 9); ctx.fill();
    ctx.strokeStyle = selected ? '#e8b64c' : enabled ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = selected ? 2.4 : 1.4; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = enabled ? '#f2ead8' : '#6b7482';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + 21);
    ctx.fillStyle = enabled ? '#c9bfa5' : '#565e6a';
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillText(sub, b.x + b.w / 2, b.y + 37);
  }
  ctx.textAlign = 'left';
}

export function drawLog(ctx, g) {
  panel(ctx, RIGHT_X, 470, RIGHT_W, 162);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 14px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('BATTLE LOG', RIGHT_X + 14, 492);
  ctx.font = '12.5px system-ui, sans-serif';
  const lines = g.log.slice(-7);
  lines.forEach((entry, i) => {
    ctx.fillStyle = entry.color;
    ctx.globalAlpha = 0.55 + (i / Math.max(1, lines.length - 1)) * 0.45;
    const text = entry.text.length > 52 ? `${entry.text.slice(0, 51)}…` : entry.text;
    ctx.fillText(text, RIGHT_X + 14, 514 + i * 17);
  });
  ctx.globalAlpha = 1;
}

export function promptText(g) {
  const active = activeUnit(g);
  if (g.screen === 'title') return 'Press Enter or click to take the field.';
  if (g.screen === 'upgrade') return 'Choose a boon: click a card or press 1–3.';
  if (g.screen === 'victory') return 'Campaign won! Press R to play again.';
  if (g.screen === 'defeat') return 'The banner falls… Press R to try again.';
  if (!active) return '';
  if (active.team === 'enemy') return `${active.name} is moving… watch the horde.`;
  if (g.mode === 'move') return `${active.name} (${active.ap} AP): click a blue tile to move — ⚔ keeps a shot from there.`;
  if (g.mode === 'attack') return `${active.name} (${active.ap} AP): click a bracketed foe to strike. Hover for the forecast.`;
  if (g.mode === 'special') {
    const kind = specialKind(active);
    if (kind === 'tile') return `${active.name}: place the ${CLASS_OF(active).special} — the cross shows who burns.`;
    if (kind === 'ally') return `${active.name}: click an ally to Mend.`;
    if (kind === 'enemy') return `${active.name}: click a foe for ${CLASS_OF(active).special}.`;
    return `${active.name}: ${CLASS_OF(active).special} is ready.`;
  }
  return '';
}

export function drawBottomBar(ctx, g) {
  ctx.fillStyle = 'rgba(16,20,26,0.92)';
  rr(ctx, 16, 644, W - 32, 60, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(232,182,76,0.45)';
  ctx.lineWidth = 1.6; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText(promptText(g), 34, 672);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Mouse or WASD/arrows + Enter · 1 Move · 2 Attack · 3 Special · E End turn · H Help · M Sound · R Restart', 34, 694);
  ctx.textAlign = 'right';
  if (!g.shot) ctx.fillText(g.muted ? '🔇 muted' : '🔊 sound on', W - 34, 694);
  ctx.textAlign = 'left';
}

export function upgradeCardRects() {
  return [0, 1, 2].map((i) => ({ x: 250 + i * 270, y: 300, w: 240, h: 190 }));
}

function dim(ctx, alpha = 0.62) {
  ctx.fillStyle = `rgba(8,10,14,${alpha})`;
  ctx.fillRect(0, 0, W, H);
}

export function drawOverlays(ctx, g) {
  if (g.banner && g.screen === 'battle') {
    const a = Math.min(1, g.banner.t * 3) * Math.min(1, Math.max(0, (3.2 - g.banner.t) * 2));
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(10,13,18,0.72)';
    rr(ctx, W / 2 - 330, 120, 660, 84, 14); ctx.fill();
    ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText(g.banner.text, W / 2, 158);
    ctx.fillStyle = '#d8d2c4';
    ctx.font = '15px system-ui, sans-serif';
    wrap(ctx, g.banner.sub, W / 2, 184, 620, 18, 1);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  if (g.screen === 'title') {
    dim(ctx, 0.55);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 76px Georgia, serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 8;
    ctx.strokeText('ASHEN BANNER', W / 2, 210);
    ctx.fillText('ASHEN BANNER', W / 2, 210);
    ctx.fillStyle = '#f2ead8';
    ctx.font = 'italic 22px Georgia, serif';
    ctx.fillText('Hold the Ashen Gate — a three-map turn-based tactics campaign', W / 2, 248);
    ctx.font = '16.5px system-ui, sans-serif';
    ctx.fillStyle = '#d8d2c4';
    const lines = [
      'Four heroes, one banner, and a horde coming through the ember vents.',
      'Every unit acts in speed order with 2 actions: move, attack, or a special.',
      'Trees and gate stones give cover, high ground hits harder, flanking hurts,',
      'and every shot shows its forecast before you commit. Break Warlord Vesskar.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, W / 2, 300 + i * 26));
    const pulse = 0.75 + Math.sin(g.time * 3) * 0.25;
    ctx.fillStyle = `rgba(232,182,76,${pulse})`;
    rr(ctx, W / 2 - 170, 440, 340, 58, 12); ctx.fill();
    ctx.fillStyle = '#241a08';
    ctx.font = 'bold 23px Georgia, serif';
    ctx.fillText('⚑  TAKE THE FIELD', W / 2, 477);
    ctx.fillStyle = '#c9bfa5';
    ctx.font = '14.5px system-ui, sans-serif';
    ctx.fillText('Mouse + keyboard · H for help · a full campaign takes about ten minutes', W / 2, 536);
    ctx.textAlign = 'left';
  }

  if (g.screen === 'upgrade') {
    dim(ctx, 0.6);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 44px Georgia, serif';
    ctx.fillText('⚑ The road is yours — choose a boon', W / 2, 210);
    ctx.fillStyle = '#d8d2c4';
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText('Your squad mends on the march (wounds partly carry). One boon, kept for the rest of the campaign.', W / 2, 244);
    upgradeCardRects().forEach((r, i) => {
      const opt = g.upgradeOptions[i];
      if (!opt) return;
      const hovered = g.hoverCard === i;
      ctx.fillStyle = hovered ? 'rgba(70,58,32,0.97)' : 'rgba(24,30,38,0.97)';
      rr(ctx, r.x, r.y, r.w, r.h, 14); ctx.fill();
      ctx.strokeStyle = hovered ? '#ffe9a8' : '#e8b64c';
      ctx.lineWidth = hovered ? 3 : 2; ctx.stroke();
      ctx.fillStyle = '#e8b64c';
      ctx.font = 'bold 30px Georgia, serif';
      ctx.fillText(['✦', '◆', '▲'][i], r.x + r.w / 2, r.y + 52);
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 21px Georgia, serif';
      wrap(ctx, opt.name, r.x + r.w / 2, r.y + 92, r.w - 32, 25, 2);
      ctx.fillStyle = '#d8d2c4';
      ctx.font = '14.5px system-ui, sans-serif';
      wrap(ctx, opt.blurb, r.x + r.w / 2, r.y + 140, r.w - 36, 19, 3);
      ctx.fillStyle = '#9aa4b2';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(`press ${i + 1}`, r.x + r.w / 2, r.y + r.h - 14);
    });
    ctx.textAlign = 'left';
  }

  if (g.screen === 'victory' || g.screen === 'defeat') {
    dim(ctx, 0.58);
    ctx.textAlign = 'center';
    const won = g.screen === 'victory';
    ctx.fillStyle = won ? '#ffe9a8' : '#ff9a8a';
    ctx.font = 'bold 58px Georgia, serif';
    ctx.fillText(won ? '⚑ THE GATE IS YOURS' : 'THE BANNER FALLS', W / 2, 240);
    ctx.fillStyle = '#f2ead8';
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillText(won
      ? 'Vesskar is broken and the horde scatters into the ash. The banner still flies.'
      : 'The horde takes the gate. Re-form the line and try the campaign again.', W / 2, 284);
    if (won) {
      ctx.fillStyle = '#e8b64c';
      ctx.font = 'bold 92px Georgia, serif';
      ctx.fillText(g.grade, W / 2, 400);
      ctx.fillStyle = '#c9bfa5';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText('campaign grade', W / 2, 428);
    }
    ctx.fillStyle = '#d8d2c4';
    ctx.font = '16.5px system-ui, sans-serif';
    ctx.fillText(`Foes felled ${g.stats.kills}   ·   Damage dealt ${g.stats.damage}   ·   Rounds fought ${g.stats.rounds + g.round}`, W / 2, 478);
    const pulse = 0.75 + Math.sin(g.time * 3) * 0.25;
    ctx.fillStyle = `rgba(232,182,76,${pulse})`;
    rr(ctx, W / 2 - 160, 510, 320, 54, 12); ctx.fill();
    ctx.fillStyle = '#241a08';
    ctx.font = 'bold 21px Georgia, serif';
    ctx.fillText('↻  PLAY AGAIN (R)', W / 2, 545);
    ctx.textAlign = 'left';
  }

  if (g.help) {
    dim(ctx, 0.72);
    panel(ctx, 300, 96, 680, 528);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 30px Georgia, serif';
    ctx.fillText('How to hold the gate', 336, 146);
    ctx.fillStyle = '#e6dfd0';
    ctx.font = '15.5px system-ui, sans-serif';
    const lines = [
      'TURN ORDER — units act fastest first (left panel). Each gets 2 actions:',
      'move, attack and special in any order, even move twice. E ends early.',
      '',
      'MOVEMENT — blue tiles are reachable; forests and hills cost 2 to enter,',
      'rivers and ruin walls block. ⚔ marks tiles that keep a shot after moving.',
      '',
      'COMBAT — red tiles are weapon range. Hover a foe for the forecast:',
      'hit %, damage, and whether they counter. Cover (trees, gate stones)',
      'cuts hit chance; high ground adds damage; an ally opposite your target',
      'flanks for +2. Archers cannot shoot adjacent foes — keep them back.',
      '',
      'SPECIALS — Shield Wall guards, Volley and Fireball hit a cross of tiles,',
      'Mend heals. They cool down over turns; the button shows the wait.',
      '',
      'TERRAIN — shrines heal, ember vents burn, bridges are chokepoints.',
      'Burning units take 3 at the start of their turn.',
      '',
      'CAMPAIGN — win a map, choose a boon, fight on. Wounds partly carry;',
      'the fallen return at 40%. Defeat Vesskar on the third map to win.',
      '',
      'KEYS — WASD/arrows + Enter, 1/2/3 actions, E end, H help, M sound, R restart.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, 336, 182 + i * 21));
    ctx.fillStyle = '#9aa4b2';
    ctx.fillText('Press H or Esc to close.', 336, 604);
  }
}
