// Player input: mouse for tiles, buttons and boon cards; keyboard
// for everything (WASD/arrows move a cursor, Enter confirms, 1/2/3
// pick an action, E ends the turn and braces, T toggles the horde
// threat wash, H help, M sound, R restart).
//
// This module owns no rules. It translates gestures into calls on
// battle-state-and-rules (doMove / doAttack / doSpecial / endTurn /
// chooseUpgrade / startCampaign) and keeps two pieces of view state
// fresh for the renderer: g.hover (tile under the pointer) and
// g.hoverCard (boon card under the pointer, -1 for none). Every
// entry point re-checks that a hero is actually acting, so clicks
// during the enemy phase or on overlay screens are harmless.

import {
  W, H, BOARD_X, BOARD_Y, TILE, COLS, ROWS, actionButtons,
} from './config-terrain-and-classes.js';
import {
  activeUnit, attackTargets, chooseUpgrade, doAttack, doMove, doSpecial,
  endTurn, specialKind, specialReady, startCampaign, unitAt,
} from './battle-state-and-rules.js';
import { upgradeCardRects } from './render-panels-and-overlays.js';

// The hero whose turn it is, or null when input should be ignored
// (title/boon/end screens, or the horde is acting).
function actingHero(g) {
  if (g.screen !== 'battle') return null;
  const unit = activeUnit(g);
  return unit && unit.team === 'hero' ? unit : null;
}

// Switch the pending action. Refuses choices that cannot do
// anything — Attack with nobody in weapon range, a special still
// cooling down or with no legal target — so the button row and the
// number keys never strand the player in a dead mode. A 'self'
// special (Shield Wall) needs no target tile, so choosing it fires
// it immediately; 'end' is the End-turn button wearing a mode's
// clothes and simply ends the turn.
export function selectMode(g, mode) {
  const unit = actingHero(g);
  if (!unit) return;
  if (mode === 'end') {
    endTurn(g);
    return;
  }
  if (mode === 'attack' && attackTargets(g, unit).length === 0) return;
  if (mode === 'special') {
    if (!specialReady(g, unit)) return;
    if (specialKind(unit) === 'self') {
      doSpecial(g, unit, null);
      return;
    }
  }
  g.mode = mode;
  g.sfx?.('select');
}

// Confirm a board tile in the current mode (mouse click, or Enter
// on the keyboard cursor). Returns whether an action was spent.
//
// Forgiving reads, on purpose:
//  - In move mode, clicking a foe who is already in weapon range
//    attacks them instead of trying to walk onto their tile —
//    that is plainly what the player meant.
//  - In attack/special mode, clicking empty ground drops back to
//    move mode rather than wasting the action point.
export function confirmTile(g, tile) {
  const unit = actingHero(g);
  if (!unit || !tile) return false;
  g.cursor = { ...tile };

  if (g.mode === 'move') {
    const occupant = unitAt(g, tile.x, tile.y);
    const foeInReach = occupant
      && occupant.team === 'enemy'
      && attackTargets(g, unit).includes(occupant);
    return foeInReach ? doAttack(g, unit, occupant) : doMove(g, unit, tile);
  }

  if (g.mode === 'attack') {
    const occupant = unitAt(g, tile.x, tile.y);
    if (occupant && occupant.team === 'enemy') return doAttack(g, unit, occupant);
    g.mode = 'move';
    return false;
  }

  if (g.mode === 'special') {
    // Tile specials (Volley / Fireball) take the tile itself; ally
    // and enemy specials take whoever stands on it.
    if (specialKind(unit) === 'tile') return doSpecial(g, unit, tile);
    const target = unitAt(g, tile.x, tile.y);
    if (target) return doSpecial(g, unit, target);
    g.mode = 'move';
    return false;
  }

  return false;
}

// The canvas is letterboxed: the 1280x720 logical stage is scaled
// to fit and centred, with painted backdrop in the margins. Undo
// that transform so a pointer event lands in stage coordinates —
// the same coordinates the renderer and button rects use.
function stagePoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / W, rect.height / H);
  const marginX = (rect.width - W * scale) / 2;
  const marginY = (rect.height - H * scale) / 2;
  return {
    x: (event.clientX - rect.left - marginX) / scale,
    y: (event.clientY - rect.top - marginY) / scale,
  };
}

// Board tile under a stage point, or null off the grid.
function tileUnder(point) {
  const x = Math.floor((point.x - BOARD_X) / TILE);
  const y = Math.floor((point.y - BOARD_Y) / TILE);
  const inside = x >= 0 && y >= 0 && x < COLS && y < ROWS;
  return inside ? { x, y } : null;
}

const insideRect = (point, r) =>
  point.x >= r.x && point.x <= r.x + r.w && point.y >= r.y && point.y <= r.y + r.h;

// Index of the boon card under a stage point, or -1. Shared by the
// hover highlight and the click that chooses the boon.
const cardUnder = (point) => upgradeCardRects().findIndex((r) => insideRect(point, r));

// Cursor steps for both arrow keys and WASD, by event.code so the
// layout of the player's keyboard does not matter.
const CURSOR_STEPS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
};

const clampToBoard = (value, limit) => Math.max(0, Math.min(limit - 1, value));

// Wire every listener. Called once from main-boot.js; the closures
// capture the single game object, which is mutated in place for the
// whole session (campaigns restart inside it, never replace it).
export function attachInput(canvas, g) {
  // Hover drives the forecast panel, the unit card and the boon
  // highlight, so it updates on every mouse move, on every screen.
  canvas.addEventListener('mousemove', (event) => {
    const point = stagePoint(canvas, event);
    g.hover = tileUnder(point);
    if (g.hover) g.cursor = { ...g.hover };
    g.hoverCard = cardUnder(point);
    canvas.style.cursor = g.hover || g.screen !== 'battle' ? 'pointer' : 'default';
  });

  // Right-click is "back to move mode", never the browser menu.
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener('mousedown', (event) => {
    if (event.button === 2) {
      g.mode = 'move';
      return;
    }
    const point = stagePoint(canvas, event);

    // Overlay screens consume the click before the board sees it:
    // help closes, title and end screens start a campaign, and the
    // boon screen takes the card that was clicked (if any).
    if (g.help) {
      g.help = false;
      return;
    }
    if (g.screen === 'title') {
      startCampaign(g);
      g.sfx?.('victory');
      return;
    }
    if (g.screen === 'victory' || g.screen === 'defeat') {
      startCampaign(g);
      return;
    }
    if (g.screen === 'upgrade') {
      const index = cardUnder(point);
      if (index >= 0 && g.upgradeOptions[index]) {
        chooseUpgrade(g, g.upgradeOptions[index]);
      }
      return;
    }

    // Battle screen: action buttons first (they sit off-board, but
    // checking them first keeps the priority obvious), then tiles.
    const button = actionButtons().find((b) => insideRect(point, b));
    if (button) {
      selectMode(g, button.id);
      return;
    }
    const tile = tileUnder(point);
    if (tile) confirmTile(g, tile);
  });

  addEventListener('keydown', (event) => {
    const { code } = event;

    // Global toggles work on every screen, including over help.
    if (code === 'KeyH') {
      g.help = !g.help;
      return;
    }
    if (code === 'KeyM') {
      g.muted = !g.muted;
      return;
    }
    if (code === 'KeyT') {
      // Threat wash is view state only: toggling it never spends
      // an action and works even while the horde is acting, so a
      // player can plan the next hero turn during the enemy phase.
      g.showThreat = !g.showThreat;
      return;
    }
    if (code === 'Escape') {
      g.help = false;
      g.mode = 'move';
      return;
    }
    if (g.help) return; // help swallows the rest until closed

    // Screen-specific keys.
    if (g.screen === 'title' && (code === 'Enter' || code === 'Space')) {
      startCampaign(g);
      g.sfx?.('victory');
      return;
    }
    if ((g.screen === 'victory' || g.screen === 'defeat')
      && (code === 'KeyR' || code === 'Enter')) {
      startCampaign(g);
      return;
    }
    if (g.screen === 'upgrade') {
      const index = ['Digit1', 'Digit2', 'Digit3'].indexOf(code);
      if (index >= 0 && g.upgradeOptions[index]) {
        chooseUpgrade(g, g.upgradeOptions[index]);
      }
      return;
    }

    // Battle keys. R restarts the whole campaign from anywhere in
    // a battle; Space is a second End-turn key (and must not scroll
    // the page or re-trigger a focused button).
    if (code === 'KeyR') {
      startCampaign(g);
      return;
    }
    if (code === 'Digit1') selectMode(g, 'move');
    else if (code === 'Digit2') selectMode(g, 'attack');
    else if (code === 'Digit3') selectMode(g, 'special');
    else if (code === 'KeyE' || code === 'Space') {
      event.preventDefault();
      selectMode(g, 'end');
    } else if (code === 'Enter') {
      confirmTile(g, g.cursor);
    } else if (CURSOR_STEPS[code]) {
      event.preventDefault();
      const [dx, dy] = CURSOR_STEPS[code];
      g.cursor = {
        x: clampToBoard(g.cursor.x + dx, COLS),
        y: clampToBoard(g.cursor.y + dy, ROWS),
      };
      g.hover = { ...g.cursor };
    }
  });
}
