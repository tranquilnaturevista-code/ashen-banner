// Mouse and keyboard: click tiles and buttons, or drive the cursor with
// WASD/arrows and Enter. 1/2/3 pick an action, E ends the turn.

import { W, H, BOARD_X, BOARD_Y, TILE, COLS, ROWS, actionButtons } from './config-terrain-and-classes.js';
import {
  activeUnit, attackTargets, chooseUpgrade, doAttack, doMove, doSpecial,
  endTurn, specialKind, specialReady, startCampaign, unitAt,
} from './battle-state-and-rules.js';
import { upgradeCardRects } from './render-panels-and-overlays.js';

export function selectMode(g, mode) {
  const u = activeUnit(g);
  if (g.screen !== 'battle' || !u || u.team !== 'hero') return;
  if (mode === 'end') { endTurn(g); return; }
  if (mode === 'attack' && !attackTargets(g, u).length) return;
  if (mode === 'special') {
    if (!specialReady(g, u)) return;
    if (specialKind(u) === 'self') { doSpecial(g, u, null); return; }
  }
  g.mode = mode;
  g.sfx?.('select');
}

export function confirmTile(g, tile) {
  const u = activeUnit(g);
  if (g.screen !== 'battle' || !u || u.team !== 'hero' || !tile) return false;
  g.cursor = { ...tile };
  if (g.mode === 'move') {
    // Clicking a foe in range while in move mode attacks it — the
    // forgiving read of what the player meant.
    const foe = unitAt(g, tile.x, tile.y);
    if (foe && foe.team === 'enemy' && attackTargets(g, u).includes(foe)) {
      return doAttack(g, u, foe);
    }
    return doMove(g, u, tile);
  }
  if (g.mode === 'attack') {
    const foe = unitAt(g, tile.x, tile.y);
    if (foe && foe.team === 'enemy') return doAttack(g, u, foe);
    g.mode = 'move';
    return false;
  }
  if (g.mode === 'special') {
    const kind = specialKind(u);
    if (kind === 'tile') return doSpecial(g, u, tile);
    const target = unitAt(g, tile.x, tile.y);
    if (target) return doSpecial(g, u, target);
    g.mode = 'move';
    return false;
  }
  return false;
}

function toLogical(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / W, rect.height / H);
  const ox = (rect.width - W * scale) / 2;
  const oy = (rect.height - H * scale) / 2;
  return {
    x: (event.clientX - rect.left - ox) / scale,
    y: (event.clientY - rect.top - oy) / scale,
  };
}

function tileAtPoint(p) {
  const x = Math.floor((p.x - BOARD_X) / TILE);
  const y = Math.floor((p.y - BOARD_Y) / TILE);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

export function attachInput(canvas, g) {
  canvas.addEventListener('mousemove', (event) => {
    const p = toLogical(canvas, event);
    g.hover = tileAtPoint(p);
    if (g.hover) g.cursor = { ...g.hover };
    g.hoverCard = upgradeCardRects().findIndex(
      (r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
    canvas.style.cursor = g.hover || g.screen !== 'battle' ? 'pointer' : 'default';
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener('mousedown', (event) => {
    if (event.button === 2) { g.mode = 'move'; return; }
    const p = toLogical(canvas, event);
    if (g.help) { g.help = false; return; }
    if (g.screen === 'title') { startCampaign(g); g.sfx?.('victory'); return; }
    if (g.screen === 'victory' || g.screen === 'defeat') { startCampaign(g); return; }
    if (g.screen === 'upgrade') {
      const i = upgradeCardRects().findIndex(
        (r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
      if (i >= 0 && g.upgradeOptions[i]) chooseUpgrade(g, g.upgradeOptions[i]);
      return;
    }
    for (const b of actionButtons()) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        selectMode(g, b.id);
        return;
      }
    }
    const tile = tileAtPoint(p);
    if (tile) confirmTile(g, tile);
  });

  addEventListener('keydown', (event) => {
    const code = event.code;
    if (code === 'KeyH') { g.help = !g.help; return; }
    if (code === 'KeyM') { g.muted = !g.muted; return; }
    if (code === 'Escape') { g.help = false; g.mode = 'move'; return; }
    if (g.help) return;
    if (g.screen === 'title' && (code === 'Enter' || code === 'Space')) {
      startCampaign(g); g.sfx?.('victory'); return;
    }
    if ((g.screen === 'victory' || g.screen === 'defeat') && (code === 'KeyR' || code === 'Enter')) {
      startCampaign(g); return;
    }
    if (g.screen === 'upgrade') {
      const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(code);
      if (i >= 0 && g.upgradeOptions[i]) chooseUpgrade(g, g.upgradeOptions[i]);
      return;
    }
    if (code === 'KeyR') { startCampaign(g); return; }
    if (code === 'Digit1') selectMode(g, 'move');
    else if (code === 'Digit2') selectMode(g, 'attack');
    else if (code === 'Digit3') selectMode(g, 'special');
    else if (code === 'KeyE' || code === 'Space') { event.preventDefault(); selectMode(g, 'end'); }
    else if (code === 'Enter') confirmTile(g, g.cursor);
    else {
      const dirs = {
        ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
        ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
      };
      const d = dirs[code];
      if (d) {
        event.preventDefault();
        g.cursor = {
          x: Math.max(0, Math.min(COLS - 1, g.cursor.x + d[0])),
          y: Math.max(0, Math.min(ROWS - 1, g.cursor.y + d[1])),
        };
        g.hover = { ...g.cursor };
      }
    }
  });
}
