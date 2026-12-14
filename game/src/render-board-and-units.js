// Painting the battlefield: themed terrain tiles with deterministic
// decoration, move/attack/special overlays that never hide the board,
// and a distinct hand-drawn silhouette for every unit class.
// Re-authored in full for the final polish pass; behaviour unchanged.

import { BOARD_X, BOARD_Y, COLS, ROWS, TILE, CLASS_OF, tileCenter } from './config-terrain-and-classes.js';
import {
  activeUnit, attackTargets, reachableTiles, specialKind, specialRange,
  terrainChar, threatTiles, unitAt,
} from './battle-state-and-rules.js';
import { tileHash } from './seeded-random.js';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function tileRect(x, y, inset = 0) {
  return [BOARD_X + x * TILE + inset, BOARD_Y + y * TILE + inset, TILE - inset * 2, TILE - inset * 2];
}

function drawTerrain(ctx, g, x, y) {
  const [tx, ty] = tileRect(x, y);
  const ch = terrainChar(g, x, y);
  const theme = g.map.theme;
  ctx.fillStyle = (x + y) % 2 ? theme.ground : theme.groundAlt;
  ctx.fillRect(tx, ty, TILE, TILE);
  const h1 = tileHash(x, y, 1), h2 = tileHash(x, y, 2), h3 = tileHash(x, y, 3);

  // Scattered ground detail so no two tiles read the same.
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.beginPath();
  ctx.ellipse(tx + 10 + h1 * 36, ty + 12 + h2 * 32, 7 + h3 * 8, 3.5, h1 * 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    const gx = tx + 8 + tileHash(x, y, 10 + i) * 40;
    const gy = ty + 40 + tileHash(x, y, 20 + i) * 10;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.quadraticCurveTo(gx + 2, gy - 6, gx + 5, gy - 8);
    ctx.stroke();
  }

  if (ch === 'w' || ch === 'b') {
    const grad = ctx.createLinearGradient(tx, ty, tx, ty + TILE);
    grad.addColorStop(0, '#2e6b8a');
    grad.addColorStop(1, '#1d4a66');
    ctx.fillStyle = grad;
    ctx.fillRect(tx, ty, TILE, TILE);
    ctx.strokeStyle = 'rgba(190,230,255,0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const wy = ty + 12 + i * 16 + Math.sin(g.time * 1.6 + x + i * 2) * 1.6;
      ctx.beginPath();
      ctx.moveTo(tx + 6, wy);
      ctx.quadraticCurveTo(tx + 18, wy - 4, tx + 30, wy);
      ctx.quadraticCurveTo(tx + 42, wy + 4, tx + 50, wy);
      ctx.stroke();
    }
    if (ch === 'b') {
      ctx.fillStyle = '#8a6238';
      ctx.fillRect(tx, ty + 8, TILE, TILE - 16);
      ctx.fillStyle = '#a1763f';
      for (let i = 0; i < 5; i++) ctx.fillRect(tx + 3 + i * 11, ty + 10, 8, TILE - 20);
      ctx.strokeStyle = '#5e3f1e';
      ctx.lineWidth = 2;
      ctx.strokeRect(tx + 1, ty + 9, TILE - 2, TILE - 18);
      ctx.fillStyle = '#6e4c26';
      ctx.fillRect(tx, ty + 6, TILE, 5);
      ctx.fillRect(tx, ty + TILE - 11, TILE, 5);
    }
  } else if (ch === 'f') {
    for (let i = 0; i < 3; i++) {
      const cx = tx + 14 + tileHash(x, y, 30 + i) * 28;
      const cy = ty + 34 + tileHash(x, y, 40 + i) * 14;
      const s = 0.8 + tileHash(x, y, 50 + i) * 0.5;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(cx, cy + 4, 13 * s, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a3220';
      ctx.fillRect(cx - 2, cy - 8 * s, 4, 10 * s);
      for (let layer = 0; layer < 3; layer++) {
        const w = (22 - layer * 5) * s, top = cy - (14 + layer * 9) * s;
        ctx.fillStyle = ['#274d2c', '#2f5d34', '#3a703f'][layer];
        ctx.beginPath();
        ctx.moveTo(cx - w / 2, top + 13 * s);
        ctx.lineTo(cx, top);
        ctx.lineTo(cx + w / 2, top + 13 * s);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,170,80,0.8)';
      ctx.beginPath(); ctx.arc(cx + 5 * s, cy - 16 * s, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  } else if (ch === 'h') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(tx + 28, ty + 42, 24, 8, 0, 0, Math.PI * 2); ctx.fill();
    const grad = ctx.createLinearGradient(tx, ty + 8, tx, ty + TILE);
    grad.addColorStop(0, '#9a8a68');
    grad.addColorStop(1, '#6e5f45');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(tx + 4, ty + 48);
    ctx.quadraticCurveTo(tx + 28, ty + 6, tx + 52, ty + 48);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,200,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx + 18, ty + 30);
    ctx.quadraticCurveTo(tx + 28, ty + 14, tx + 38, ty + 30);
    ctx.stroke();
    ctx.fillStyle = '#e8dcc0';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('▲', tx + 28, ty + 52);
  } else if (ch === '#') {
    ctx.fillStyle = '#3a3a44';
    ctx.fillRect(tx + 3, ty + 8, TILE - 6, TILE - 12);
    ctx.fillStyle = '#4c4c5a';
    ctx.fillRect(tx + 3, ty + 8, TILE - 6, 12);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.6;
    for (let row = 0; row < 3; row++) {
      ctx.beginPath();
      ctx.moveTo(tx + 3, ty + 20 + row * 12);
      ctx.lineTo(tx + TILE - 3, ty + 20 + row * 12);
      ctx.stroke();
      for (let col = 0; col < 3; col++) {
        const vx = tx + 14 + col * 15 + (row % 2) * 7;
        ctx.beginPath(); ctx.moveTo(vx, ty + 8 + row * 12); ctx.lineTo(vx, ty + 20 + row * 12); ctx.stroke();
      }
    }
    ctx.fillStyle = '#5c5c6e';
    ctx.fillRect(tx + 6, ty + 3, 12, 8);
    ctx.fillRect(tx + 34, ty + 4, 14, 7);
  } else if (ch === 'e') {
    ctx.fillStyle = '#33201a';
    ctx.fillRect(tx, ty, TILE, TILE);
    const pulse = 0.65 + Math.sin(g.time * 3 + x * 1.7 + y) * 0.25;
    ctx.strokeStyle = `rgba(255,${Math.floor(110 * pulse + 60)},40,${pulse})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(tx + 8, ty + 44);
    ctx.lineTo(tx + 20 + h1 * 8, ty + 28);
    ctx.lineTo(tx + 16, ty + 14);
    ctx.moveTo(tx + 20 + h1 * 8, ty + 28);
    ctx.lineTo(tx + 38, ty + 34 + h2 * 8);
    ctx.lineTo(tx + 46, ty + 20);
    ctx.stroke();
    ctx.fillStyle = `rgba(255,160,60,${pulse})`;
    ctx.beginPath(); ctx.arc(tx + 20 + h1 * 8, ty + 28, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.font = '13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('🔥', tx + 44, ty + 50);
  } else if (ch === 's') {
    const glow = ctx.createRadialGradient(tx + 28, ty + 28, 2, tx + 28, ty + 28, 30);
    glow.addColorStop(0, 'rgba(255,240,180,0.5)');
    glow.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(tx, ty, TILE, TILE);
    ctx.fillStyle = '#cfc4a4';
    ctx.fillRect(tx + 22, ty + 18, 12, 24);
    ctx.fillRect(tx + 16, ty + 12, 24, 8);
    ctx.fillStyle = '#8a7c58';
    ctx.fillRect(tx + 14, ty + 42, 28, 6);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(tx + 28, ty + 16, 3.6 + Math.sin(g.time * 2.4) * 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.font = 'bold 10px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3c4';
    ctx.fillText('+4', tx + 28, ty + 54);
  } else if (ch === 'g') {
    ctx.fillStyle = '#5a4a3a';
    ctx.fillRect(tx + 2, ty + 2, TILE - 4, TILE - 4);
    ctx.fillStyle = '#6e5a44';
    ctx.fillRect(tx + 6, ty + 6, TILE - 12, TILE - 12);
    ctx.strokeStyle = '#e8b64c';
    ctx.lineWidth = 2;
    ctx.strokeRect(tx + 6, ty + 6, TILE - 12, TILE - 12);
    ctx.fillStyle = '#8a2f24';
    ctx.beginPath();
    ctx.moveTo(tx + 28, ty + 12);
    ctx.lineTo(tx + 40, ty + 20);
    ctx.lineTo(tx + 28, ty + 34);
    ctx.lineTo(tx + 16, ty + 20);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8b64c';
    ctx.beginPath(); ctx.arc(tx + 28, ty + 21, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(10,12,10,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(tx + 0.5, ty + 0.5, TILE - 1, TILE - 1);
}

function brackets(ctx, x, y, color, inset = 3, len = 13, width = 3) {
  const [tx, ty] = tileRect(x, y, inset);
  const s = TILE - inset * 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  for (const [cx, cy, dx, dy] of [[tx, ty, 1, 1], [tx + s, ty, -1, 1], [tx, ty + s, 1, -1], [tx + s, ty + s, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * len, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * len);
    ctx.stroke();
  }
}

function drawOverlays(ctx, g) {
  const u = activeUnit(g);
  if (g.screen !== 'battle' || !u) return;
  const pulse = 0.5 + Math.sin(g.time * 4) * 0.18;

  // Threat wash (T): every tile the horde can strike next turn,
  // painted under the move/attack overlays so planning colours
  // still read on top; the corner triangle keeps it legible even
  // where the blue move wash covers the red.
  if (g.showThreat) {
    const danger = threatTiles(g);
    for (const key of danger) {
      const [x, y] = key.split(',').map(Number);
      const [tx, ty] = tileRect(x, y, 1);
      ctx.fillStyle = 'rgba(224,74,58,0.16)';
      rr(ctx, tx, ty, TILE - 2, TILE - 2, 6); ctx.fill();
      ctx.fillStyle = 'rgba(255,120,90,0.85)';
      ctx.beginPath();
      ctx.moveTo(tx + TILE - 14, ty + 2);
      ctx.lineTo(tx + TILE - 2, ty + 2);
      ctx.lineTo(tx + TILE - 2, ty + 14);
      ctx.closePath(); ctx.fill();
    }
  }
  // Move/attack planning overlays belong to the acting hero only;
  // the threat wash above stays up through the enemy phase.
  if (u.team !== 'hero') return;

  if (g.mode === 'move') {
    const reach = reachableTiles(g, u);
    for (const node of reach.values()) {
      if (node.x === u.x && node.y === u.y) continue;
      const [tx, ty] = tileRect(node.x, node.y, 2);
      ctx.fillStyle = 'rgba(90,170,255,0.22)';
      rr(ctx, tx, ty, TILE - 4, TILE - 4, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(150,210,255,0.75)';
      ctx.lineWidth = 1.4; ctx.stroke();
      // Gold crossed blades: a foe would be in weapon range from this
      // tile, so the move keeps an attack for the second action.
      const keepsShot = u.ap >= 2 && g.units.some((t) => t.alive && t.team !== u.team &&
        Math.abs(node.x - t.x) + Math.abs(node.y - t.y) >= u.minR &&
        Math.abs(node.x - t.x) + Math.abs(node.y - t.y) <= u.maxR);
      if (keepsShot) {
        ctx.fillStyle = 'rgba(36,26,8,0.82)';
        ctx.beginPath(); ctx.arc(tx + TILE - 13, ty + 11, 9, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 1.4; ctx.stroke();
        // Crossed blades drawn by hand: the glyph is missing or
        // hair-thin in some desktop fonts and read as a plain X.
        const bx = tx + TILE - 13, by = ty + 11;
        ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx - 4.5, by + 4.5); ctx.lineTo(bx + 4.5, by - 4.5);
        ctx.moveTo(bx + 4.5, by + 4.5); ctx.lineTo(bx - 4.5, by - 4.5);
        ctx.stroke();
        ctx.fillStyle = '#ffe9a8';
        for (const [gx, gy] of [[-5, 5], [5, 5]]) {
          ctx.beginPath(); ctx.arc(bx + gx, by + gy, 1.6, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    // Path preview to the hovered / cursor tile.
    const target = g.hover || g.cursor;
    const node = reach.get(`${target.x},${target.y}`);
    if (node && node.path.length) {
      ctx.strokeStyle = '#ffe9a8';
      ctx.lineWidth = 3.4;
      ctx.setLineDash([2, 7]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      const start = tileCenter(u.x, u.y);
      ctx.moveTo(start.x, start.y);
      for (const step of node.path) {
        const c = tileCenter(step.x, step.y);
        ctx.lineTo(c.x, c.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const end = tileCenter(target.x, target.y);
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(end.x, end.y, 5, 0, Math.PI * 2); ctx.fill();
    }
  }

  if (g.mode === 'attack' || g.mode === 'special') {
    const isSpecial = g.mode === 'special';
    const [lo, hi] = isSpecial ? specialRange(u) : [u.minR, u.maxR];
    const kind = isSpecial ? specialKind(u) : 'enemy';
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
      const d = Math.abs(u.x - x) + Math.abs(u.y - y);
      if (d < lo || d > hi) continue;
      const [tx, ty] = tileRect(x, y, 2);
      ctx.fillStyle = isSpecial ? 'rgba(255,150,60,0.20)' : 'rgba(255,80,70,0.18)';
      rr(ctx, tx, ty, TILE - 4, TILE - 4, 7); ctx.fill();
    }
    const targets = kind === 'ally'
      ? g.units.filter((t) => t.alive && t.team === 'hero' && Math.abs(u.x - t.x) + Math.abs(u.y - t.y) <= hi)
      : isSpecial && kind === 'tile'
        ? []
        : attackTargets(g, u).filter((t) => {
            const d = Math.abs(u.x - t.x) + Math.abs(u.y - t.y);
            return d >= lo && d <= hi;
          });
    for (const t of targets) {
      brackets(ctx, t.x, t.y, kind === 'ally' ? '#8affa0' : `rgba(255,90,80,${0.65 + pulse * 0.5})`, 2, 15, 3.6);
    }
    // AoE cross preview under the cursor for tile specials.
    if (isSpecial && kind === 'tile') {
      const target = g.hover || g.cursor;
      const d = Math.abs(u.x - target.x) + Math.abs(u.y - target.y);
      if (d >= lo && d <= hi) {
        for (const [x, y] of [[target.x, target.y], [target.x + 1, target.y], [target.x - 1, target.y], [target.x, target.y + 1], [target.x, target.y - 1]]) {
          if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
          const [tx, ty] = tileRect(x, y, 1);
          ctx.fillStyle = 'rgba(255,120,40,0.45)';
          rr(ctx, tx, ty, TILE - 2, TILE - 2, 8); ctx.fill();
          ctx.strokeStyle = '#ffb84c';
          ctx.lineWidth = 2; ctx.stroke();
        }
        const victim = unitAt(g, target.x, target.y);
        if (victim) brackets(ctx, target.x, target.y, '#ffffff', 0, 16, 3);
      }
    }
  }

  brackets(ctx, u.x, u.y, '#ffe9a8', 1, 16, 3.6);
  const cur = g.hover || g.cursor;
  if (cur && (cur.x !== u.x || cur.y !== u.y)) brackets(ctx, cur.x, cur.y, 'rgba(255,255,255,0.9)', 5, 11, 2.4);
}

// One figure, drawn at (cx, cy) with feet near cy+20*scale. Heroes face
// right, enemies left. Also used for turn-order and unit-card portraits.
export function drawUnitFigure(ctx, unit, cx, cy, scale = 1, time = 0) {
  const c = CLASS_OF(unit);
  const dir = unit.team === 'hero' ? 1 : -1;
  const bob = Math.sin(time * 2.2 + unit.id * 1.7) * 1.4 * scale;
  const lunge = unit.lunge > 0 ? Math.sin((0.22 - unit.lunge) / 0.22 * Math.PI) * 9 * dir * scale : 0;
  ctx.save();
  ctx.translate(cx + lunge, cy + bob);
  ctx.scale(scale * dir, scale);

  // Shadow + team ring.
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(0, 21, 17, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = unit.team === 'hero' ? '#6ab4ff' : '#ff6a5a';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.ellipse(0, 20, 18, 6.5, 0, 0, Math.PI * 2); ctx.stroke();

  const skin = unit.team === 'hero' ? '#e8b48c' : unit.cls === 'goblin' || unit.cls === 'orc' ? '#7a9a52' : '#c9a184';
  const flash = unit.flash > 0;

  // Cloak / robe body: a tapered silhouette per class bulk.
  const bulk = unit.cls === 'orc' || unit.cls === 'warlord' ? 1.3 : unit.cls === 'goblin' ? 0.78 : 1;
  ctx.fillStyle = flash ? '#ffffff' : c.dark;
  ctx.beginPath();
  ctx.moveTo(-11 * bulk, 20);
  ctx.quadraticCurveTo(-13 * bulk, -2, -6 * bulk, -10);
  ctx.lineTo(7 * bulk, -10);
  ctx.quadraticCurveTo(13 * bulk, 2, 11 * bulk, 20);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = flash ? '#ffffff' : c.color;
  ctx.beginPath();
  ctx.moveTo(-8 * bulk, 19);
  ctx.quadraticCurveTo(-9 * bulk, 0, -4, -9);
  ctx.lineTo(6, -9);
  ctx.quadraticCurveTo(10 * bulk, 3, 8 * bulk, 19);
  ctx.closePath(); ctx.fill();
  // Belt + chest emblem.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-8 * bulk, 7, 16 * bulk, 3.4);
  ctx.fillStyle = unit.team === 'hero' ? '#ffe9a8' : '#2b1410';
  ctx.beginPath(); ctx.arc(1, 1, 3.2, 0, Math.PI * 2); ctx.fill();

  // Head.
  ctx.fillStyle = flash ? '#ffffff' : skin;
  ctx.beginPath(); ctx.arc(1, -16, 7.4 * (unit.cls === 'goblin' ? 1.15 : 1), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#201812';
  ctx.beginPath(); ctx.arc(4.4, -17, 1.35, 0, Math.PI * 2); ctx.fill(); // eye

  if (unit.cls === 'knight') {
    ctx.fillStyle = '#c8ccd4';
    ctx.beginPath(); ctx.arc(1, -17, 8.4, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(-7.4, -17, 16.8, 3);
    ctx.fillStyle = '#e8b64c'; // plume
    ctx.beginPath();
    ctx.moveTo(-2, -25); ctx.quadraticCurveTo(6, -31, 12, -24); ctx.quadraticCurveTo(4, -23, -2, -21);
    ctx.closePath(); ctx.fill();
    // Shield.
    ctx.fillStyle = '#8a5a1d';
    ctx.beginPath();
    ctx.moveTo(9, -6); ctx.lineTo(19, -3); ctx.lineTo(18, 10); ctx.quadraticCurveTo(14, 17, 10, 12);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8b64c';
    ctx.beginPath(); ctx.arc(14, 3, 3.4, 0, Math.PI * 2); ctx.fill();
    // Sword.
    ctx.strokeStyle = '#e8ecf2'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-9, 2); ctx.lineTo(-18, -12); ctx.stroke();
    ctx.strokeStyle = '#8a5a1d'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-12, -4); ctx.lineTo(-6, -8); ctx.stroke();
  } else if (unit.cls === 'archer' || unit.cls === 'darkarcher') {
    ctx.fillStyle = c.dark; // hood
    ctx.beginPath();
    ctx.moveTo(-7, -12); ctx.quadraticCurveTo(-4, -26, 5, -25); ctx.quadraticCurveTo(11, -20, 8, -11);
    ctx.quadraticCurveTo(2, -16, -7, -12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6e4c26'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(13, -4, 15, -1.25, 1.25); ctx.stroke(); // bow
    ctx.strokeStyle = 'rgba(240,240,230,0.85)'; ctx.lineWidth = 1.2;
    const bx = 13 + Math.cos(1.25) * 15, by = Math.sin(1.25) * 15;
    ctx.beginPath(); ctx.moveTo(bx, -4 - by); ctx.lineTo(bx, -4 + by); ctx.stroke();
    ctx.strokeStyle = '#d8c9a0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(2, -4); ctx.lineTo(20, -4); ctx.stroke(); // arrow
  } else if (unit.cls === 'mage' || unit.cls === 'cultist') {
    ctx.fillStyle = c.dark; // tall hat
    ctx.beginPath();
    ctx.moveTo(-8, -20); ctx.lineTo(3, -38); ctx.lineTo(9, -20); ctx.closePath(); ctx.fill();
    ctx.fillRect(-10, -21, 21, 3.4);
    ctx.fillStyle = '#ffb84c';
    ctx.beginPath(); ctx.arc(3, -38, 2.6, 0, Math.PI * 2); ctx.fill();
    // Staff with ember orb.
    ctx.strokeStyle = '#5e3f1e'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(12, 18); ctx.lineTo(15, -20); ctx.stroke();
    const glow = ctx.createRadialGradient(15, -24, 1, 15, -24, 11);
    glow.addColorStop(0, 'rgba(255,200,110,0.95)');
    glow.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(15, -24, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff9a3c';
    ctx.beginPath(); ctx.arc(15, -24, 4, 0, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'cleric') {
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.4; // halo
    ctx.beginPath(); ctx.ellipse(1, -27, 7, 2.6, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#e8e0cc';
    ctx.beginPath(); ctx.arc(1, -19, 7.6, Math.PI, Math.PI * 2); ctx.fill(); // hood
    ctx.strokeStyle = '#8a7c58'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(11, 14); ctx.lineTo(15, -8); ctx.stroke(); // mace
    ctx.fillStyle = '#e8b64c';
    ctx.beginPath(); ctx.arc(15, -11, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(-2, -4, 5, 13); ctx.fillRect(-5, 0, 11, 4); // dawn cross
  } else if (unit.cls === 'goblin') {
    ctx.fillStyle = skin; // long ears
    ctx.beginPath(); ctx.moveTo(-5, -18); ctx.lineTo(-16, -23); ctx.lineTo(-6, -13); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, -19); ctx.lineTo(15, -26); ctx.lineTo(8, -13); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#d8dce4'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(9, 4); ctx.lineTo(18, -4); ctx.stroke(); // dagger
    ctx.fillStyle = '#a8e063';
    ctx.beginPath(); ctx.arc(18, -4, 2, 0, Math.PI * 2); ctx.fill(); // venom
  } else if (unit.cls === 'orc' || unit.cls === 'warlord') {
    ctx.fillStyle = '#e8e0cc'; // tusks
    ctx.beginPath(); ctx.moveTo(5, -11); ctx.lineTo(8, -16); ctx.lineTo(9, -11); ctx.closePath(); ctx.fill();
    if (unit.cls === 'warlord') {
      ctx.strokeStyle = '#2b1410'; ctx.lineWidth = 4; ctx.lineCap = 'round'; // horns
      ctx.beginPath(); ctx.moveTo(-4, -22); ctx.quadraticCurveTo(-13, -30, -11, -38); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, -22); ctx.quadraticCurveTo(15, -29, 14, -37); ctx.stroke();
      ctx.fillStyle = '#701c12'; // war banner on his back
      ctx.fillRect(-16, -34, 3, 30);
      ctx.beginPath();
      ctx.moveTo(-13, -34); ctx.lineTo(2, -29); ctx.lineTo(-13, -22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffb84c';
      ctx.beginPath(); ctx.arc(-8, -28, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    // Great axe.
    ctx.strokeStyle = '#5e3f1e'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(10, 14); ctx.lineTo(18, -16); ctx.stroke();
    ctx.fillStyle = '#b8bcc6';
    ctx.beginPath();
    ctx.moveTo(18, -18); ctx.quadraticCurveTo(28, -12, 25, -2); ctx.quadraticCurveTo(20, -6, 17, -6);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawUnitOnBoard(ctx, g, unit) {
  if (!unit.alive) return;
  const active = unit.id === g.activeId && g.screen === 'battle';
  if (active) {
    const pulse = 0.55 + Math.sin(g.time * 4) * 0.2;
    ctx.fillStyle = `rgba(255,220,120,${pulse * 0.35})`;
    ctx.beginPath(); ctx.ellipse(unit.px, unit.py + 18, 26, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    const ay = unit.py - 52 + Math.sin(g.time * 4) * 3;
    ctx.moveTo(unit.px - 7, ay); ctx.lineTo(unit.px + 7, ay); ctx.lineTo(unit.px, ay + 9);
    ctx.closePath(); ctx.fill();
  }
  drawUnitFigure(ctx, unit, unit.px, unit.py - 2, unit.cls === 'warlord' ? 1.18 : 1, g.time);
  // HP bar + numbers.
  const w = 42, x = unit.px - w / 2, y = unit.py - 44;
  ctx.fillStyle = 'rgba(8,10,12,0.78)';
  rr(ctx, x - 1, y - 1, w + 2, 9, 3); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.55 ? '#6fce62' : frac > 0.28 ? '#e8b64c' : '#e04a3a';
  if (frac > 0) { rr(ctx, x, y, w * frac, 7, 3); ctx.fill(); }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${unit.hp}`, unit.px, y + 7);
  // Status + AP pips.
  if (unit.burn > 0) {
    ctx.font = '12px Georgia, serif';
    ctx.fillText('🔥', unit.px + 24, y + 6);
  }
  if (unit.guard) {
    ctx.font = '12px Georgia, serif';
    ctx.fillText('🛡', unit.px - 24, y + 6);
  }
  if (unit.braced) {
    // Set feet: a pale chevron under the figure, distinct from
    // Shield Wall's shield so the two defences never blur.
    ctx.strokeStyle = 'rgba(159,208,255,0.95)';
    ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(unit.px - 10, unit.py + 24);
    ctx.lineTo(unit.px, unit.py + 18);
    ctx.lineTo(unit.px + 10, unit.py + 24);
    ctx.stroke();
  }
  if (unit.cls === 'warlord') {
    // The objective wears its own banner marker, so "defeat
    // Vesskar" is findable at a glance on a crowded gate.
    ctx.fillStyle = '#e04a3a';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText('⚑', unit.px + 22, unit.py - 30 + Math.sin(g.time * 3) * 2);
  }
  if (frac <= 0.28) {
    // A slow red pulse on the ring of anyone one hit from falling.
    ctx.strokeStyle = `rgba(255,90,70,${0.45 + Math.sin(g.time * 5) * 0.3})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(unit.px, unit.py + 18, 24, 9, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (active) {
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = i < unit.ap ? '#6ab4ff' : 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(unit.px - 8 + i * 16, unit.py + 30, 4.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
}

export function drawBoard(ctx, g) {
  // Frame + drop shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  rr(ctx, BOARD_X - 8, BOARD_Y - 4, COLS * TILE + 16, ROWS * TILE + 16, 14); ctx.fill();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrain(ctx, g, x, y);
  drawOverlays(ctx, g);
  const sorted = [...g.units].sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnitOnBoard(ctx, g, u);
  // Projectiles.
  for (const p of g.projectiles) {
    const x = p.x + (p.tx - p.x) * p.t;
    const y = p.y + (p.ty - p.y) * p.t - Math.sin(p.t * Math.PI) * 34;
    if (p.kind === 'fire') {
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 14);
      glow.addColorStop(0, 'rgba(255,210,120,0.95)');
      glow.addColorStop(1, 'rgba(255,110,30,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = '#f2e3b3';
      ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - 9, y + 3); ctx.lineTo(x + 7, y - 2); ctx.stroke();
    }
  }
  // Particles + floaters.
  for (const p of g.particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const f of g.floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.15);
    ctx.font = 'bold 19px Georgia, serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(232,182,76,0.65)';
  ctx.lineWidth = 2.4;
  rr(ctx, BOARD_X - 5, BOARD_Y - 5, COLS * TILE + 10, ROWS * TILE + 10, 10); ctx.stroke();
}
