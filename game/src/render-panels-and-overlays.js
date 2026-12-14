// Everything drawn around the board: the title bar, the initiative
// rail on the left, and on the right the inspected unit's card, the
// forecast panel, the action buttons and the battle log — plus the
// full-stage overlays (map banner, title, boon choice, victory /
// defeat, help) and the prompt bar along the bottom.
//
// This module only reads game state; it never mutates it. The one
// piece of geometry it shares with input is upgradeCardRects(),
// imported by input-mouse-and-keys.js so a boon card is clickable
// exactly where it is painted. Layout constants (stage size, panel
// columns) come from config-terrain-and-classes.js; combat numbers
// come from forecast() in battle-state-and-rules.js, so the panel
// can never promise damage the rules would not deal.
// Re-authored in full for the final polish pass; behaviour unchanged.

import {
  W, H, LEFT_X, LEFT_W, RIGHT_X, RIGHT_W, CLASS_OF, actionButtons,
} from './config-terrain-and-classes.js';
import {
  activeUnit, attackTargets, forecast, living, specialKind, specialRange,
  specialReady, terrainAt, unitAt,
} from './battle-state-and-rules.js';
import { drawUnitFigure } from './render-board-and-units.js';

// Palette, named by job rather than by hue.
const GOLD = '#e8b64c';
const PALE_GOLD = '#ffe9a8';
const PARCHMENT = '#f2ead8';
const FADED = '#c9bfa5';
const MUTED = '#9aa4b2';
const BODY = '#d8d2c4';
const GOOD = '#8affa0';
const WARN = '#ffd76a';
const BAD = '#ff9a8a';
const PANEL_FILL = 'rgba(16,20,26,0.92)';
const PANEL_EDGE = 'rgba(232,182,76,0.45)';

const SERIF = 'Georgia, serif';
const SANS = 'system-ui, sans-serif';
const font = (size, family = SANS, weight = '') =>
  `${weight ? `${weight} ` : ''}${size}px ${family}`;

// Rounded-rectangle path (fill/stroke left to the caller).
function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// The standard framed panel every side column is built from.
function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL_FILL;
  rounded(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

// Greedy word wrap: draws at most maxLines lines starting at (x, y)
// with lineH spacing, honouring the caller's current textAlign, and
// returns how many lines were actually drawn.
function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = String(text).split(' ');
  let line = '';
  let drawn = 0;
  const flush = () => {
    ctx.fillText(line, x, y + drawn * lineHeight);
    drawn += 1;
  };
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      flush();
      if (drawn >= maxLines) return drawn;
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line && drawn < maxLines) flush();
  return drawn;
}

// HP fraction -> bar colour, shared by the rail and the unit card:
// healthy green, hurt gold, nearly dead red.
const hpColour = (fraction) =>
  fraction > 0.55 ? '#6fce62' : fraction > 0.28 ? GOLD : '#e04a3a';

// A dark trough with a coloured fill; zero HP draws the trough only
// (a zero-width rounded rect would still paint its end caps).
function hpBar(ctx, x, y, w, h, unit, radius) {
  const fraction = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  rounded(ctx, x, y, w, h, radius);
  ctx.fill();
  if (fraction > 0) {
    ctx.fillStyle = hpColour(fraction);
    rounded(ctx, x, y, w * fraction, h, radius);
    ctx.fill();
  }
  return fraction;
}

// A unit portrait with animation state neutralised, so panels show
// a clean figure even while the board copy lunges or flashes.
function portrait(ctx, unit, cx, cy, scale, time = 0) {
  drawUnitFigure(ctx, { ...unit, lunge: 0, flash: 0 }, cx, cy, scale, time);
}

const manhattanTo = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// ---------------------------------------------------------------- top bar

export function drawTopBar(ctx, g) {
  const gradient = ctx.createLinearGradient(0, 0, 0, 58);
  gradient.addColorStop(0, '#232b36');
  gradient.addColorStop(1, '#141a21');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, 58);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 57, W, 2);

  // Game name, left.
  ctx.textAlign = 'left';
  ctx.fillStyle = PALE_GOLD;
  ctx.font = font(27, SERIF, 'bold');
  ctx.fillText('⚑ ASHEN BANNER', 18, 38);

  // Map title and objective, centred over the board.
  ctx.textAlign = 'center';
  ctx.fillStyle = PARCHMENT;
  ctx.font = font(21, SERIF, 'bold');
  ctx.fillText(g.map.title, W / 2, 27);
  ctx.fillStyle = FADED;
  ctx.font = font(15);
  ctx.fillText(`Objective: ${g.map.objective}`, W / 2, 48);

  // Round and surviving headcount, right.
  ctx.textAlign = 'right';
  ctx.fillStyle = PARCHMENT;
  ctx.font = font(18, SERIF, 'bold');
  ctx.fillText(`Round ${g.round}`, W - 18, 27);
  ctx.font = font(14);
  ctx.fillStyle = FADED;
  ctx.fillText(
    `Heroes ${living(g, 'hero').length}/4   ·   Foes ${living(g, 'enemy').length} left`,
    W - 18, 48,
  );
}

// ------------------------------------------------------------- turn order

// The initiative rail: who acts this round in queue order, then —
// dimmed — who is still to come, so the player can plan around the
// horde's next moves. Capped at ten rows, which covers every map.
export function drawTurnOrder(ctx, g) {
  panel(ctx, LEFT_X, 72, LEFT_W, 560);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALE_GOLD;
  ctx.font = font(16, SERIF, 'bold');
  ctx.fillText('TURN ORDER', LEFT_X + 14, 98);
  ctx.fillStyle = MUTED;
  ctx.font = font(12);
  ctx.fillText('by speed — fastest first', LEFT_X + 14, 115);

  const queued = g.queue
    .map((id) => g.units.find((u) => u.id === id))
    .filter((u) => u && u.alive);
  const waiting = g.units
    .filter((u) => u.alive && !queued.includes(u))
    .sort((a, b) => b.speed - a.speed);
  const rows = [
    ...queued.map((u) => ({ u, queued: true })),
    ...waiting.map((u) => ({ u, queued: false })),
  ].slice(0, 10);

  rows.forEach(({ u, queued: inQueue }, i) => {
    const y = 126 + i * 47;
    const isActive = u.id === g.activeId;

    // Row wash: gold for the acting unit, blue/red by team otherwise.
    ctx.fillStyle = isActive
      ? 'rgba(232,182,76,0.24)'
      : u.team === 'hero' ? 'rgba(90,150,230,0.10)' : 'rgba(230,90,80,0.10)';
    rounded(ctx, LEFT_X + 8, y, LEFT_W - 16, 42, 8);
    ctx.fill();
    if (isActive) {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = PALE_GOLD;
      ctx.font = font(15, SERIF, 'bold');
      ctx.fillText('▶', LEFT_X + 12, y + 27);
    }

    ctx.globalAlpha = inQueue ? 1 : 0.45;
    portrait(ctx, u, LEFT_X + 42, y + 16, 0.52);
    ctx.fillStyle = PARCHMENT;
    ctx.font = font(13.5, SANS, 'bold');
    const shownName = u.name.length > 15 ? `${u.name.slice(0, 14)}…` : u.name;
    ctx.fillText(shownName, LEFT_X + 66, y + 18);
    ctx.fillStyle = '#aab4c2';
    ctx.font = font(11.5);
    ctx.fillText(CLASS_OF(u).label, LEFT_X + 66, y + 33);

    // Status glyphs (Burning / Guarded / special cooldown) sit in
    // the fixed gap before the mini HP bar, right-aligned, so a
    // long class label like "Cinder Goblin" can never run under it.
    const status = `${u.burn ? '🔥' : ''}${u.guard ? '🛡' : ''}${u.braced ? '⌃' : ''}${u.cd ? `✦${u.cd}` : ''}`;
    if (status) {
      ctx.font = font(10.5);
      ctx.textAlign = 'right';
      ctx.fillText(status, LEFT_X + 146, y + 33);
      ctx.textAlign = 'left';
    }

    hpBar(ctx, LEFT_X + 150, y + 24, 44, 7, u, 3);
    ctx.fillStyle = BODY;
    ctx.font = font(11, SANS, 'bold');
    ctx.textAlign = 'right';
    ctx.fillText(`${u.hp}`, LEFT_X + LEFT_W - 12, y + 18);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  });

  ctx.fillStyle = MUTED;
  ctx.font = font(12);
  wrapText(ctx, 'Blue ring = heroes, red = horde. 2 actions each turn.',
    LEFT_X + 14, 612, LEFT_W - 28, 16, 2);
}

// -------------------------------------------------------------- unit card

// Whose card to show: the hovered unit if there is one, else the
// unit currently acting.
export function inspectedUnit(g) {
  const hovered = g.hover ? unitAt(g, g.hover.x, g.hover.y) : null;
  return hovered || activeUnit(g);
}

function statChip(ctx, x, y, label, value) {
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  rounded(ctx, x, y, 58, 40, 8);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = MUTED;
  ctx.font = font(10.5, SANS, 'bold');
  ctx.fillText(label, x + 29, y + 15);
  ctx.fillStyle = PARCHMENT;
  ctx.font = font(17, SERIF, 'bold');
  ctx.fillText(String(value), x + 29, y + 34);
  ctx.textAlign = 'left';
}

export function drawUnitCard(ctx, g) {
  panel(ctx, RIGHT_X, 72, RIGHT_W, 168);
  const u = inspectedUnit(g);
  if (!u) return;
  const cls = CLASS_OF(u);
  const isActive = u.id === g.activeId;

  // Portrait well, tinted by team.
  ctx.fillStyle = u.team === 'hero' ? 'rgba(90,150,230,0.16)' : 'rgba(230,90,80,0.16)';
  rounded(ctx, RIGHT_X + 12, 84, 76, 92, 10);
  ctx.fill();
  portrait(ctx, u, RIGHT_X + 50, 128, 1.05, g.time);

  ctx.textAlign = 'left';
  ctx.fillStyle = PALE_GOLD;
  ctx.font = font(21, SERIF, 'bold');
  ctx.fillText(u.name, RIGHT_X + 100, 106);
  ctx.fillStyle = FADED;
  ctx.font = font(14);
  const subtitle = `${cls.label}${isActive ? '  ·  acting now' : ''}`
    + `${u.burn ? '  ·  🔥 Burning' : ''}${u.guard ? '  ·  🛡 Guarded' : ''}${u.braced ? '  ·  ⌃ Braced' : ''}`;
  ctx.fillText(subtitle, RIGHT_X + 100, 126);

  hpBar(ctx, RIGHT_X + 100, 136, 216, 17, u, 6);
  ctx.fillStyle = '#ffffff';
  ctx.font = font(12.5, SANS, 'bold');
  ctx.textAlign = 'center';
  ctx.fillText(`HP ${u.hp} / ${u.maxHp}`, RIGHT_X + 208, 149);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#aab4c2';
  ctx.font = font(12.5, SERIF, 'italic');
  wrapText(ctx, cls.blurb, RIGHT_X + 100, 170, 218, 16, 1);

  const range = u.minR === u.maxR ? `${u.maxR}` : `${u.minR}–${u.maxR}`;
  const chips = [
    ['ATK', u.atk], ['DEF', u.def], ['MOVE', u.move],
    ['RANGE', range], ['SPEED', u.speed],
  ];
  chips.forEach(([label, value], i) => {
    statChip(ctx, RIGHT_X + 16 + i * 64, 188, label, value);
  });
}

// --------------------------------------------------------------- forecast

// One forecast segment for the blast preview: name, hit chance,
// damage, and the victim's HP afterwards (or that it kills).
function blastSegment(g, caster, victim, dmgMod) {
  const f = forecast(g, caster, victim, dmgMod);
  const after = Math.max(0, victim.hp - f.dmg);
  return `${victim.name} ${f.hit}% ${f.dmg}dmg ${victim.hp}→${after}HP${f.kills ? ' KILLS' : ''}`;
}

// Tile-special preview: while Volley/Fireball is being placed, list
// everyone the cross would catch with the exact numbers the blast
// will roll. Returns true when it handled the panel.
function drawBlastPreview(ctx, g, active) {
  if (!active || active.team !== 'hero' || g.mode !== 'special'
    || specialKind(active) !== 'tile' || !g.hover) return false;

  const [lo, hi] = specialRange(active);
  const distance = manhattanTo(active, g.hover);
  ctx.fillText(`✦ ${CLASS_OF(active).special} — blast preview`, RIGHT_X + 14, 274);
  ctx.fillStyle = BODY;
  ctx.font = font(13.5);

  if (distance < lo || distance > hi) {
    ctx.fillText(`Out of range (${lo}–${hi}). Pick a highlighted tile.`, RIGHT_X + 14, 298);
    return true;
  }

  const victims = g.units.filter((u) => u.alive && u.team === 'enemy'
    && manhattanTo(u, g.hover) <= 1);
  // Same damage modifier doSpecial applies: Fireball ATK-1, Volley ATK-2.
  const dmgMod = active.cls === 'mage' ? -1 : -2;
  ctx.font = font(12.5);
  wrapText(ctx, victims.length
    ? victims.map((v) => blastSegment(g, active, v, dmgMod)).join('  |  ')
    : 'Catches nobody — pick a tile beside a foe.',
  RIGHT_X + 14, 298, RIGHT_W - 28, 17, 2);
  ctx.fillStyle = MUTED;
  wrapText(ctx, active.cls === 'mage'
    ? 'Survivors catch Burning (−3 at their turn). No counter.'
    : 'No counterattack from anyone caught in the volley.',
  RIGHT_X + 14, 334, RIGHT_W - 28, 16, 1);
  return true;
}

// Single-target forecast: the acting unit against the hovered foe,
// including modifiers and the counterattack — with a loud warning
// when the counter would kill the attacker. Out-of-range foes get
// the range maths and the terrain they stand on instead.
function drawDuelForecast(ctx, g, active, hovered) {
  const distance = manhattanTo(active, hovered);
  const inRange = distance >= active.minR && distance <= active.maxR;
  ctx.fillText(inRange
    ? `⚔ Forecast — ${active.name} → ${hovered.name}`
    : `⚔ ${hovered.name} is out of range`, RIGHT_X + 14, 274);
  ctx.font = font(14);

  if (!inRange) {
    ctx.fillStyle = BODY;
    ctx.fillText(
      `${active.name} strikes at range ${active.minR}–${active.maxR}; ${hovered.name} is ${distance} away.`,
      RIGHT_X + 14, 300,
    );
    ctx.fillStyle = MUTED;
    const terrain = terrainAt(g, hovered.x, hovered.y);
    wrapText(ctx, `${hovered.name} stands on ${terrain.name.toLowerCase()}. ${terrain.blurb}`,
      RIGHT_X + 14, 322, RIGHT_W - 28, 16, 1);
    return;
  }

  const f = forecast(g, active, hovered);
  const foeAfter = Math.max(0, hovered.hp - f.dmg);
  ctx.fillStyle = f.kills ? GOOD : WARN;
  ctx.font = font(17, SERIF, 'bold');
  ctx.fillText(
    `${f.hit}% to hit · ${f.dmg} damage · ${hovered.name} ${hovered.hp}→${foeAfter} HP${f.kills ? ' · KILLS' : ''}`,
    RIGHT_X + 14, 300,
  );

  const notes = [];
  if (f.cover) notes.push(`cover -${f.cover}%`);
  if (f.flank) notes.push('flanked +2 dmg');
  if (f.height) notes.push('high ground +1');
  if (hovered.guard) notes.push('guarded -4');
  if (f.braced) notes.push(`braced -${f.braced}`);
  if (hovered.burn) notes.push('burning: -3 at its turn');
  ctx.fillStyle = BODY;
  ctx.font = font(13);
  ctx.fillText(notes.length ? notes.join('  ·  ') : 'clean shot, no modifiers', RIGHT_X + 14, 320);

  // Counterattack line: green when safe, red when it trades back,
  // and an explicit lethal warning when the trade kills the hero.
  const counterKills = Boolean(f.counter) && !f.kills && f.counter.dmg >= active.hp;
  ctx.fillStyle = counterKills ? '#ff6a5a' : f.counter && !f.kills ? BAD : GOOD;
  ctx.font = counterKills ? font(13.5, SANS, 'bold') : font(13);
  let counterLine;
  if (f.kills) {
    counterLine = 'No counterattack — the killing blow ends it';
  } else if (f.counter) {
    const heroAfter = Math.max(0, active.hp - f.counter.dmg);
    counterLine = `Counter: ${f.counter.hit}% for ${f.counter.dmg} · `
      + `${active.name} ${active.hp}→${heroAfter} HP`
      + `${counterKills ? ' — LETHAL, do not trade!' : ''}`;
  } else {
    counterLine = 'No counterattack — safe shot';
  }
  ctx.fillText(counterLine, RIGHT_X + 14, 338);
}

// Default panel content: the terrain under the cursor and what the
// acting hero's special does (with its cooldown, when waiting).
function drawTerrainNote(ctx, g, active) {
  const tile = g.hover || g.cursor;
  const terrain = terrainAt(g, tile.x, tile.y);
  ctx.fillText(`⌖ ${terrain.name}`, RIGHT_X + 14, 274);
  ctx.fillStyle = BODY;
  ctx.font = font(13.5);
  wrapText(ctx, terrain.blurb, RIGHT_X + 14, 296, RIGHT_W - 28, 17, 2);
  if (active && active.team === 'hero') {
    const cls = CLASS_OF(active);
    ctx.fillStyle = MUTED;
    ctx.font = font(13);
    wrapText(ctx,
      `✦ ${cls.special}${active.cd ? ` (ready in ${active.cd})` : ''}: ${cls.specialBlurb}`,
      RIGHT_X + 14, 334, RIGHT_W - 28, 16, 1);
  }
}

export function drawForecast(ctx, g) {
  panel(ctx, RIGHT_X, 250, RIGHT_W, 96);
  const active = activeUnit(g);
  const hovered = g.hover ? unitAt(g, g.hover.x, g.hover.y) : null;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALE_GOLD;
  ctx.font = font(15, SERIF, 'bold');

  if (drawBlastPreview(ctx, g, active)) return;
  if (active && hovered && hovered.team !== active.team && g.screen === 'battle') {
    drawDuelForecast(ctx, g, active, hovered);
    return;
  }
  drawTerrainNote(ctx, g, active);
}

// ---------------------------------------------------------------- buttons

// The four action buttons, each with a live sub-caption (targets in
// range, special name/cooldown, movement, AP left). A button is lit
// only when choosing it would do something right now — the same
// conditions selectMode enforces — and the pending mode glows gold.
export function drawButtons(ctx, g) {
  const active = activeUnit(g);
  const heroTurn = g.screen === 'battle' && active && active.team === 'hero';

  for (const button of actionButtons()) {
    let enabled = heroTurn;
    let sub = '';
    if (button.id === 'attack') {
      const targets = heroTurn ? attackTargets(g, active).length : 0;
      enabled = heroTurn && targets > 0;
      sub = heroTurn ? `${targets} in range` : '';
    } else if (button.id === 'special') {
      enabled = heroTurn && specialReady(g, active);
      sub = active
        ? (active.cd > 0
          ? `${CLASS_OF(active).special} · ${active.cd} turns`
          : CLASS_OF(active).special)
        : '';
    } else if (button.id === 'move') {
      sub = heroTurn ? `${active.move} movement` : '';
    } else if (button.id === 'end') {
      // Ending with AP unspent braces: say so on the button itself,
      // where the decision is actually made.
      sub = heroTurn ? (active.ap > 0 ? `${active.ap} AP → brace` : 'no AP left') : '';
    }
    const selected = heroTurn && g.mode === button.id;

    ctx.fillStyle = selected
      ? 'rgba(232,182,76,0.34)'
      : enabled ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.03)';
    rounded(ctx, button.x, button.y, button.w, button.h, 9);
    ctx.fill();
    ctx.strokeStyle = selected
      ? GOLD
      : enabled ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = selected ? 2.4 : 1.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = enabled ? PARCHMENT : '#6b7482';
    ctx.font = font(16, SERIF, 'bold');
    ctx.fillText(button.label, button.x + button.w / 2, button.y + 21);
    ctx.fillStyle = enabled ? FADED : '#565e6a';
    ctx.font = font(11.5);
    ctx.fillText(sub, button.x + button.w / 2, button.y + 37);
  }
  ctx.textAlign = 'left';
}

// -------------------------------------------------------------------- log

// The last seven battle-log lines, oldest faintest, newest full
// strength. Long lines are clipped with an ellipsis to the panel.
export function drawLog(ctx, g) {
  panel(ctx, RIGHT_X, 470, RIGHT_W, 162);
  ctx.fillStyle = PALE_GOLD;
  ctx.font = font(14, SERIF, 'bold');
  ctx.textAlign = 'left';
  ctx.fillText('BATTLE LOG', RIGHT_X + 14, 492);
  ctx.font = font(12.5);
  const lines = g.log.slice(-7);
  lines.forEach((entry, i) => {
    ctx.fillStyle = entry.color;
    ctx.globalAlpha = 0.55 + (i / Math.max(1, lines.length - 1)) * 0.45;
    const text = entry.text.length > 52 ? `${entry.text.slice(0, 51)}…` : entry.text;
    ctx.fillText(text, RIGHT_X + 14, 514 + i * 17);
  });
  ctx.globalAlpha = 1;
}

// -------------------------------------------------------------- bottom bar

// The one-line instruction for whatever the player should do next,
// phrased for the current screen, actor and pending mode.
export function promptText(g) {
  const active = activeUnit(g);
  switch (g.screen) {
    case 'title': return 'Press Enter or click to take the field.';
    case 'upgrade': return 'Choose a boon: click a card or press 1–3.';
    case 'victory': return 'Campaign won! Press R to play again.';
    case 'defeat': return 'The banner falls… Press R to try again.';
    default: break;
  }
  if (!active) return '';
  if (active.team === 'enemy') return `${active.name} is moving… watch the horde.`;
  if (g.mode === 'move') {
    return `${active.name} (${active.ap} AP): click a blue tile to move — ⚔ keeps a shot · T shows horde threat.`;
  }
  if (g.mode === 'attack') {
    return `${active.name} (${active.ap} AP): click a bracketed foe to strike. Hover for the forecast.`;
  }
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
  ctx.fillStyle = PANEL_FILL;
  rounded(ctx, 16, 644, W - 32, 60, 12);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = PALE_GOLD;
  ctx.font = font(17, SERIF, 'bold');
  ctx.fillText(promptText(g), 34, 672);
  ctx.fillStyle = MUTED;
  ctx.font = font(13);
  ctx.fillText(
    'Mouse or WASD/arrows + Enter · 1 Move · 2 Attack · 3 Special · E End/Brace · T Threat · H Help · M Sound · R Restart',
    34, 694,
  );

  // Sound state, bottom-right — hidden in staged screenshots.
  ctx.textAlign = 'right';
  if (!g.shot) ctx.fillText(g.muted ? '🔇 muted' : '🔊 sound on', W - 34, 694);
  ctx.textAlign = 'left';
}

// ---------------------------------------------------------------- overlays

// Boon card geometry, exported for input hit-testing.
export function upgradeCardRects() {
  return [0, 1, 2].map((i) => ({ x: 250 + i * 270, y: 300, w: 240, h: 190 }));
}

function dimStage(ctx, alpha = 0.62) {
  ctx.fillStyle = `rgba(8,10,14,${alpha})`;
  ctx.fillRect(0, 0, W, H);
}

// A pulsing gold call-to-action button, centred at cx.
function callToAction(ctx, g, cx, y, w, h, label) {
  const pulse = 0.75 + Math.sin(g.time * 3) * 0.25;
  ctx.fillStyle = `rgba(232,182,76,${pulse})`;
  rounded(ctx, cx - w / 2, y, w, h, 12);
  ctx.fill();
  ctx.fillStyle = '#241a08';
  ctx.font = font(23, SERIF, 'bold');
  ctx.fillText(label, cx, y + h / 2 + 8);
}

// Transient map/round banner across the top of the board, fading
// in fast and out as its timer runs down.
function drawBanner(ctx, g) {
  const fadeIn = Math.min(1, g.banner.t * 3);
  const fadeOut = Math.min(1, Math.max(0, (3.2 - g.banner.t) * 2));
  ctx.globalAlpha = fadeIn * fadeOut;
  ctx.fillStyle = 'rgba(10,13,18,0.72)';
  rounded(ctx, W / 2 - 330, 120, 660, 84, 14);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = PALE_GOLD;
  ctx.font = font(34, SERIF, 'bold');
  ctx.fillText(g.banner.text, W / 2, 158);
  ctx.fillStyle = BODY;
  ctx.font = font(15);
  wrapText(ctx, g.banner.sub, W / 2, 184, 620, 18, 1);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawTitle(ctx, g) {
  dimStage(ctx, 0.55);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALE_GOLD;
  ctx.font = font(76, SERIF, 'bold');
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.lineWidth = 8;
  ctx.strokeText('ASHEN BANNER', W / 2, 210);
  ctx.fillText('ASHEN BANNER', W / 2, 210);

  ctx.fillStyle = PARCHMENT;
  ctx.font = font(22, SERIF, 'italic');
  ctx.fillText('Hold the Ashen Gate — a three-map turn-based tactics campaign', W / 2, 248);

  ctx.font = font(16.5);
  ctx.fillStyle = BODY;
  const pitch = [
    'Four heroes, one banner, and a horde coming through the ember vents.',
    'Every unit acts in speed order with 2 actions: move, attack, or a special.',
    'Trees and gate stones give cover, high ground hits harder, flanking hurts,',
    'and every shot shows its forecast before you commit. Break Warlord Vesskar.',
  ];
  pitch.forEach((line, i) => ctx.fillText(line, W / 2, 300 + i * 26));

  callToAction(ctx, g, W / 2, 440, 340, 58, '⚑  TAKE THE FIELD');
  ctx.fillStyle = FADED;
  ctx.font = font(14.5);
  ctx.fillText('Mouse + keyboard · H for help · a full campaign takes about ten minutes', W / 2, 536);
  ctx.textAlign = 'left';
}

function drawBoonChoice(ctx, g) {
  dimStage(ctx, 0.6);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALE_GOLD;
  ctx.font = font(44, SERIF, 'bold');
  ctx.fillText('⚑ The road is yours — choose a boon', W / 2, 210);
  ctx.fillStyle = BODY;
  ctx.font = font(17);
  ctx.fillText(
    'Your squad mends on the march (wounds partly carry). One boon, kept for the rest of the campaign.',
    W / 2, 244,
  );

  const glyphs = ['✦', '◆', '▲'];
  upgradeCardRects().forEach((rect, i) => {
    const option = g.upgradeOptions[i];
    if (!option) return;
    const hovered = g.hoverCard === i;
    ctx.fillStyle = hovered ? 'rgba(70,58,32,0.97)' : 'rgba(24,30,38,0.97)';
    rounded(ctx, rect.x, rect.y, rect.w, rect.h, 14);
    ctx.fill();
    ctx.strokeStyle = hovered ? PALE_GOLD : GOLD;
    ctx.lineWidth = hovered ? 3 : 2;
    ctx.stroke();

    const centreX = rect.x + rect.w / 2;
    ctx.fillStyle = GOLD;
    ctx.font = font(30, SERIF, 'bold');
    ctx.fillText(glyphs[i], centreX, rect.y + 52);
    ctx.fillStyle = PALE_GOLD;
    ctx.font = font(21, SERIF, 'bold');
    wrapText(ctx, option.name, centreX, rect.y + 92, rect.w - 32, 25, 2);
    ctx.fillStyle = BODY;
    ctx.font = font(14.5);
    wrapText(ctx, option.blurb, centreX, rect.y + 140, rect.w - 36, 19, 3);
    ctx.fillStyle = MUTED;
    ctx.font = font(13, SANS, 'bold');
    ctx.fillText(`press ${i + 1}`, centreX, rect.y + rect.h - 14);
  });
  ctx.textAlign = 'left';
}

function drawEndScreen(ctx, g) {
  dimStage(ctx, 0.58);
  const won = g.screen === 'victory';
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? PALE_GOLD : BAD;
  ctx.font = font(58, SERIF, 'bold');
  ctx.fillText(won ? '⚑ THE GATE IS YOURS' : 'THE BANNER FALLS', W / 2, 240);

  ctx.fillStyle = PARCHMENT;
  ctx.font = font(19);
  ctx.fillText(won
    ? 'Vesskar is broken and the horde scatters into the ash. The banner still flies.'
    : 'The horde takes the gate. Re-form the line and try the campaign again.', W / 2, 284);

  if (won) {
    ctx.fillStyle = GOLD;
    ctx.font = font(92, SERIF, 'bold');
    ctx.fillText(g.grade, W / 2, 400);
    ctx.fillStyle = FADED;
    ctx.font = font(15);
    ctx.fillText('campaign grade', W / 2, 428);
  }

  ctx.fillStyle = BODY;
  ctx.font = font(16.5);
  ctx.fillText(
    `Foes felled ${g.stats.kills}   ·   Damage dealt ${g.stats.damage}   ·   Healing ${g.stats.heals ?? 0}   ·   Rounds fought ${g.stats.rounds + g.round}`,
    W / 2, 478,
  );

  // Slightly smaller button than the title screen's.
  const pulse = 0.75 + Math.sin(g.time * 3) * 0.25;
  ctx.fillStyle = `rgba(232,182,76,${pulse})`;
  rounded(ctx, W / 2 - 160, 510, 320, 54, 12);
  ctx.fill();
  ctx.fillStyle = '#241a08';
  ctx.font = font(21, SERIF, 'bold');
  ctx.fillText('↻  PLAY AGAIN (R)', W / 2, 545);
  ctx.textAlign = 'left';
}

const HELP_LINES = [
  'TURN ORDER — units act fastest first (left panel). Each gets 2 actions:',
  'move, attack and special in any order. E ends early and BRACES: -2 damage',
  'taken until your next turn. Spending both actions leaves you open.',
  'MOVEMENT — blue tiles are reachable; forests and hills cost 2 to enter,',
  'rivers and ruin walls block. ⚔ keeps a shot; T paints horde threat tiles.',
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
  'KEYS — WASD/arrows + Enter, 1/2/3 actions, E end/brace, T threat, H help,',
  'M sound, R restart. A red ring means one hit from falling — mend or brace.',
];

function drawHelp(ctx) {
  dimStage(ctx, 0.72);
  panel(ctx, 300, 96, 680, 528);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALE_GOLD;
  ctx.font = font(30, SERIF, 'bold');
  ctx.fillText('How to hold the gate', 336, 146);
  ctx.fillStyle = '#e6dfd0';
  ctx.font = font(15.5);
  HELP_LINES.forEach((line, i) => ctx.fillText(line, 336, 178 + i * 19.5));
  ctx.fillStyle = MUTED;
  ctx.fillText('Press H or Esc to close.', 336, 604);
}

// Overlay dispatcher, called last each frame so overlays sit above
// the board and panels. The banner only shows during battle; the
// help sheet can cover any screen.
export function drawOverlays(ctx, g) {
  if (g.banner && g.screen === 'battle') drawBanner(ctx, g);
  if (g.screen === 'title') drawTitle(ctx, g);
  else if (g.screen === 'upgrade') drawBoonChoice(ctx, g);
  else if (g.screen === 'victory' || g.screen === 'defeat') drawEndScreen(ctx, g);
  if (g.help) drawHelp(ctx);
}
