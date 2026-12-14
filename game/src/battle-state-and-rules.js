// Battle state and rules: initiative queue, movement (Dijkstra over
// terrain costs), hit/damage forecasts with cover, height and flanking,
// counterattacks, specials, status effects, win/lose and the campaign.
// Re-authored in full for the final polish pass; behaviour unchanged.
//
// The one rule everything else hangs on: each activation is 2 AP,
// and every action (move, attack, special) costs exactly 1 AP.
// Ending a turn with AP unspent braces the unit (see endTurn), so
// "do less" is a real defensive choice, not a wasted turn.
//
// Module map:
//   createGame / startCampaign / loadMap — build state, place units
//   beginTurn / endTurn / spendAp        — the activation loop
//   reachableTiles / threatTiles         — movement + danger map
//   forecast / strike                    — combat maths + resolution
//   doMove / doAttack / doSpecial        — the three AP actions
//   checkEnd / chooseUpgrade             — win, lose, campaign flow
//   updateEffects                        — per-frame animation state

import { COLS, ROWS, TERRAIN, HERO_CLASSES, ENEMY_CLASSES, CLASS_OF, UPGRADE_POOL, BRACE_DEF, inBoard, manhattan, tileCenter } from './config-terrain-and-classes.js';
import { MAPS, HERO_ROSTER } from './maps-and-campaign.js';
import { clamp } from './seeded-random.js';

// Monotonic unit ids; never reused within a page load, so the
// initiative queue and activeId can never point at a stale unit.
let nextId = 1;

export function createGame(rng) {
  const g = {
    rng, screen: 'title', mapIdx: 0, map: MAPS[0], round: 1,
    units: [], queue: [], activeId: null, mode: 'move',
    cursor: { x: 1, y: 4 }, hover: null, help: false, muted: false,
    log: [], floaters: [], particles: [], projectiles: [],
    banner: null, time: 0, aiTimer: 0, shot: false, showThreat: false,
    bonuses: { atk: 0, def: 0, move: 0, hit: 0, cd: 0, maxHp: 0, brace: 0 },
    carriedHp: null, upgradeOptions: [], stats: { kills: 0, damage: 0, rounds: 0, heals: 0 },
    grade: '', sfx: null,
  };
  loadMap(g, 0);
  return g;
}

export function startCampaign(g) {
  g.bonuses = { atk: 0, def: 0, move: 0, hit: 0, cd: 0, maxHp: 0, brace: 0 };
  g.carriedHp = null;
  g.stats = { kills: 0, damage: 0, rounds: 0, heals: 0 };
  loadMap(g, 0);
  g.screen = 'battle';
}

// Build one unit from its class table. Campaign bonuses apply to
// heroes only; enemies always field their printed stats, so a boon
// can never accidentally buff the horde through a shared code path.
function makeUnit(team, cls, name, x, y, bonuses) {
  const c = team === 'hero' ? HERO_CLASSES[cls] : ENEMY_CLASSES[cls];
  const maxHp = c.hp + (team === 'hero' ? bonuses.maxHp : 0);
  const c0 = tileCenter(x, y);
  return {
    id: nextId++, team, cls, name, x, y, px: c0.x, py: c0.y,
    hp: maxHp, maxHp,
    atk: c.atk + (team === 'hero' ? bonuses.atk : 0),
    def: c.def + (team === 'hero' ? bonuses.def : 0),
    move: c.move + (team === 'hero' ? bonuses.move : 0),
    minR: c.minR, maxR: c.maxR, speed: c.speed,
    ap: 0, cd: 0, burn: 0, guard: false, braced: false, alive: true, flash: 0, lunge: 0,
  };
}

export function loadMap(g, idx) {
  g.mapIdx = idx;
  g.map = MAPS[idx];
  g.round = 1;
  g.units = [];
  HERO_ROSTER.forEach((h, i) => {
    const [x, y] = g.map.heroes[i];
    const u = makeUnit('hero', h.cls, h.name, x, y, g.bonuses);
    if (g.carriedHp && g.carriedHp[h.cls] != null) {
      // Wounds carry between maps; the fallen are dragged back at 40%.
      u.hp = clamp(Math.round(g.carriedHp[h.cls]), Math.ceil(u.maxHp * 0.4), u.maxHp);
    }
    g.units.push(u);
  });
  for (const e of g.map.enemies) g.units.push(makeUnit('enemy', e.cls, e.name, e.x, e.y, g.bonuses));
  g.log = [];
  g.floaters = []; g.particles = []; g.projectiles = [];
  say(g, `${g.map.title} — ${g.map.objective}.`, '#e8b64c');
  buildQueue(g);
  beginTurn(g, true);
}

// Initiative: fastest first; ties go to heroes, then to whoever was
// placed first (lower id), so the order is fully deterministic.
function buildQueue(g) {
  g.queue = g.units.filter((u) => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.team === b.team ? a.id - b.id : a.team === 'hero' ? -1 : 1))
    .map((u) => u.id);
}

export const activeUnit = (g) => g.units.find((u) => u.id === g.activeId) || null;
export const unitAt = (g, x, y) => g.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const terrainAt = (g, x, y) => TERRAIN[g.map.terrain[y][x]];
export const terrainChar = (g, x, y) => g.map.terrain[y][x];
export const living = (g, team) => g.units.filter((u) => u.alive && u.team === team);

// Combat log, capped so a long battle never grows it without bound.
export function say(g, text, color = '#d8d2c4') {
  g.log.push({ text, color });
  if (g.log.length > 40) g.log.shift();
}

// Floating combat text above a tile (damage, MISS, BRACED, ...).
export function floater(g, x, y, text, color) {
  const c = tileCenter(x, y);
  g.floaters.push({ x: c.x, y: c.y - 34, text, color, t: 0 });
}

// A radial particle burst; the deterministic angle/speed spread
// keeps it lively without needing the game rng (pure cosmetics).
export function burst(g, x, y, color, n = 14, speed = 90) {
  const c = tileCenter(x, y);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (i % 3) * 0.4;
    g.particles.push({
      x: c.x, y: c.y - 8, vx: Math.cos(a) * speed * (0.4 + (i % 5) / 6),
      vy: Math.sin(a) * speed * 0.6 - 40, t: 0, life: 0.55 + (i % 4) * 0.12,
      color, size: 2 + (i % 3),
    });
  }
}

function beginTurn(g, first = false) {
  // Skip the fallen; an empty queue means a fresh round.
  while (g.queue.length && !g.units.find((u) => u.id === g.queue[0])?.alive) g.queue.shift();
  if (!g.queue.length) {
    g.round++;
    g.stats.rounds++;
    buildQueue(g);
    g.banner = { text: `Round ${g.round}`, sub: g.map.objective, t: 0 };
    say(g, `— Round ${g.round} —`, '#e8b64c');
  }
  const u = g.units.find((x) => x.id === g.queue[0]);
  g.activeId = u ? u.id : null;
  g.mode = 'move';
  g.aiTimer = 0.55;
  if (!u) return;
  u.ap = 2;
  u.guard = false;
  u.braced = false; // the brace held through the enemy turns; now act
  if (u.cd > 0) u.cd--;
  g.cursor = { x: u.x, y: u.y };
  if (!first) say(g, `${u.name}'s turn.`, u.team === 'hero' ? '#9fd0ff' : '#ff9a8a');
  // Start-of-turn terrain and status.
  const t = terrainChar(g, u.x, u.y);
  if (t === 'e') hurt(g, u, 3, 'ember vent', true);
  if (t === 's' && u.alive && u.hp < u.maxHp) heal(g, u, 4, 'the shrine');
  if (u.burn > 0 && u.alive) {
    u.burn--;
    hurt(g, u, 3, 'burning', true);
  }
  checkEnd(g);
  // Ember or burning can fell a unit before it acts: pass the turn on.
  if (!u.alive && g.screen === 'battle') {
    g.queue.shift();
    beginTurn(g);
  }
}

export function endTurn(g) {
  const u = activeUnit(g);
  if (u) {
    // Ending early is bracing: unspent actions become footing.
    // A unit that spent both actions gets nothing — it committed.
    if (u.alive && u.ap > 0 && g.screen === 'battle') {
      u.braced = true;
      floater(g, u.x, u.y, 'BRACED', '#9fd0ff');
      say(g, `${u.name} braces (-${braceDef(g, u)} damage taken until next turn).`, '#9fd0ff');
      g.sfx?.('guard');
    }
    u.ap = 0;
  }
  g.queue.shift();
  if (g.screen === 'battle') beginTurn(g);
}

// How much damage this unit's brace turns aside. Heroes can deepen
// it with the Aegis Drill boon; the horde braces at the base rate.
export function braceDef(g, unit) {
  return unit.braced ? BRACE_DEF + (unit.team === 'hero' ? g.bonuses.brace : 0) : 0;
}

// Spend 1 AP after an action. Two ways the turn can already be over:
// a counterattack felled the actor, or that was their second action.
// Otherwise drop into attack mode when a target is in range, so the
// natural move-then-strike flow needs no extra click.
function spendAp(g, u) {
  u.ap--;
  // A counterattack can fell the attacker mid-action: end their turn.
  if (!u.alive && g.screen === 'battle' && activeUnit(g) === u) { endTurn(g); return; }
  if (u.ap <= 0 && g.screen === 'battle' && activeUnit(g) === u) endTurn(g);
  else g.mode = u.ap > 0 && attackTargets(g, u).length ? 'attack' : 'move';
}

// Dijkstra over terrain costs; occupied tiles block, allies can be
// passed through but not stopped on, enemies block entirely.
// Returns a Map keyed "x,y" of {x, y, cost, path} — the path is
// kept for the move-preview dotted line. The board is tiny, so a
// sorted-array frontier is plenty and keeps the code obvious.
export function reachableTiles(g, unit) {
  const key = (x, y) => `${x},${y}`;
  const best = new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [] }]]);
  const frontier = [{ x: unit.x, y: unit.y, cost: 0, path: [] }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBoard(x, y)) continue;
      const step = terrainAt(g, x, y).moveCost;
      if (!isFinite(step)) continue;
      const occ = unitAt(g, x, y);
      if (occ && occ.team !== unit.team) continue;
      const cost = cur.cost + step;
      if (cost > unit.move) continue;
      const prev = best.get(key(x, y));
      if (prev && prev.cost <= cost) continue;
      const node = { x, y, cost, path: [...cur.path, { x, y }] };
      best.set(key(x, y), node);
      frontier.push(node);
    }
  }
  // Passing through an ally is fine; ending the move on one is not.
  for (const [k, node] of best) {
    const occ = unitAt(g, node.x, node.y);
    if (occ && occ !== unit) best.delete(k);
  }
  return best;
}

export function attackTargets(g, unit) {
  return g.units.filter((u) => u.alive && u.team !== unit.team &&
    manhattan(unit, u) >= unit.minR && manhattan(unit, u) <= unit.maxR);
}

// Every tile the horde could strike on its next activation: each
// foe's reachable tiles, widened by its weapon range. This is the
// honest danger map behind the T overlay — it assumes one move
// then one attack, which is exactly how the AI spends its 2 AP,
// so a hero ending a turn outside the wash cannot be hit next turn
// (specials aside). Keys are "x,y" for O(1) lookup while painting.
export function threatTiles(g) {
  const danger = new Set();
  for (const foe of living(g, 'enemy')) {
    for (const node of reachableTiles(g, foe).values()) {
      for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
        const d = Math.abs(node.x - x) + Math.abs(node.y - y);
        if (d >= foe.minR && d <= foe.maxR) danger.add(`${x},${y}`);
      }
    }
  }
  return danger;
}

// Flanking: an ally of the attacker stands on the opposite side.
export function isFlanking(g, att, def) {
  const dx = Math.sign(def.x - att.x), dy = Math.sign(def.y - att.y);
  if (Math.abs(def.x - att.x) + Math.abs(def.y - att.y) !== 1) return false;
  const ox = def.x + dx, oy = def.y + dy;
  const ally = inBoard(ox, oy) ? unitAt(g, ox, oy) : null;
  return !!(ally && ally.team === att.team);
}

// The honest forecast shown before committing: hit chance and
// damage after cover, height, flanking, guard and brace, plus the
// counterattack the defender would answer with (at 70% strength).
// strike() resolves with exactly these numbers — no hidden rolls.
export function forecast(g, att, def, dmgMod = 0) {
  const cover = terrainAt(g, def.x, def.y).cover;
  const height = terrainChar(g, att.x, att.y) === 'h' ? 1 : 0;
  const flank = isFlanking(g, att, def);
  const hit = clamp(90 - cover + height * 10 + (flank ? 10 : 0) +
    (att.team === 'hero' ? g.bonuses.hit : 0), 35, 100);
  const dmg = Math.max(1, att.atk + dmgMod + height + (flank ? 2 : 0) -
    def.def - terrainAt(g, def.x, def.y).def - (def.guard ? 4 : 0) - braceDef(g, def));
  let counter = null;
  const d = manhattan(att, def);
  if (d >= def.minR && d <= def.maxR) {
    const cCover = terrainAt(g, att.x, att.y).cover;
    counter = {
      hit: clamp(85 - cCover, 35, 100),
      dmg: Math.max(1, Math.ceil((def.atk - att.def - terrainAt(g, att.x, att.y).def - (att.guard ? 4 : 0) - braceDef(g, att)) * 0.7)),
    };
  }
  return {
    hit, dmg, counter, flank, cover, height: !!height, kills: dmg >= def.hp,
    braced: braceDef(g, def), guarded: def.guard ? 4 : 0,
  };
}

// Apply damage and everything that comes with it: flash, floater,
// particles, the fall (stats, sound). `silent` skips the log line
// for start-of-turn ticks that already read clearly as floaters.
function hurt(g, u, amount, source, silent = false) {
  if (!u.alive) return;
  u.hp -= amount;
  u.flash = 0.25;
  floater(g, u.x, u.y, `-${amount}`, u.team === 'hero' ? '#ff8a7a' : '#ffd76a');
  burst(g, u.x, u.y, u.team === 'hero' ? '#ff8a7a' : '#ffb84c', 10, 70);
  if (!silent) say(g, `${u.name} takes ${amount} (${source}).`);
  if (u.hp <= 0) {
    u.hp = 0;
    u.alive = false;
    burst(g, u.x, u.y, CLASS_OF(u).color, 26, 130);
    floater(g, u.x, u.y, 'FALLEN', '#ffffff');
    say(g, `${u.name} falls!`, '#ffffff');
    if (u.team === 'enemy') g.stats.kills++;
    g.sfx?.('fall');
  }
}

function heal(g, u, amount, source) {
  const real = Math.min(amount, u.maxHp - u.hp);
  if (real <= 0) return;
  u.hp += real;
  if (u.team === 'hero') g.stats.heals += real;
  floater(g, u.x, u.y, `+${real}`, '#8affa0');
  burst(g, u.x, u.y, '#8affa0', 10, 50);
  say(g, `${u.name} recovers ${real} HP (${source}).`, '#8affa0');
}

// Resolve one attack with the forecast numbers: projectile + sound,
// hit roll, damage, then the defender's counter if it still stands
// and the strike allows one (specials pass noCounter). Returns
// whether the blow landed, which AoE/burn riders key off.
function strike(g, att, def, dmgMod = 0, label = 'attacks', noCounter = false) {
  const f = forecast(g, att, def, dmgMod);
  att.lunge = 0.22;
  const a = tileCenter(att.x, att.y), b = tileCenter(def.x, def.y);
  if (manhattan(att, def) > 1) {
    g.projectiles.push({
      x: a.x, y: a.y - 18, tx: b.x, ty: b.y - 14, t: 0,
      color: att.cls === 'mage' || att.cls === 'cultist' ? '#ff9a3c' : '#f2e3b3',
      kind: att.cls === 'mage' || att.cls === 'cultist' ? 'fire' : 'arrow',
    });
  }
  g.sfx?.(manhattan(att, def) > 1 ? 'shoot' : 'swing');
  if (g.rng() * 100 >= f.hit) {
    floater(g, def.x, def.y, 'MISS', '#cfd6e4');
    say(g, `${att.name} ${label} ${def.name} — miss! (${f.hit}%${f.cover ? `, cover -${f.cover}%` : ''})`);
    g.sfx?.('miss');
    return false;
  }
  say(g, `${att.name} ${label} ${def.name} for ${f.dmg}${f.flank ? ' (flanked!)' : ''}${f.height ? ' (high ground)' : ''}.`);
  if (att.team === 'hero') g.stats.damage += f.dmg;
  hurt(g, def, f.dmg, label);
  g.sfx?.('hit');
  if (!noCounter && def.alive && f.counter && g.screen === 'battle') {
    if (g.rng() * 100 < f.counter.hit) {
      say(g, `${def.name} counters for ${f.counter.dmg}.`);
      hurt(g, att, f.counter.dmg, 'counter');
    } else {
      floater(g, att.x, att.y, 'COUNTER MISS', '#cfd6e4');
      say(g, `${def.name}'s counter misses (${f.counter.hit}%).`);
    }
  }
  return true;
}

// The three AP actions. Each validates first and returns false
// without spending anything when the order is illegal, so input
// handling can simply try and fall through on a refusal.
export function doMove(g, unit, tile) {
  const reach = reachableTiles(g, unit);
  const node = reach.get(`${tile.x},${tile.y}`);
  if (!node || (tile.x === unit.x && tile.y === unit.y)) return false;
  unit.x = tile.x; unit.y = tile.y;
  say(g, `${unit.name} moves to ${terrainAt(g, tile.x, tile.y).name.toLowerCase()}.`);
  g.sfx?.('move');
  spendAp(g, unit);
  return true;
}

export function doAttack(g, att, def) {
  if (!attackTargets(g, att).includes(def)) return false;
  strike(g, att, def);
  checkEnd(g);
  if (g.screen === 'battle') spendAp(g, att);
  return true;
}

// What a special wants clicked: itself, an ally, an enemy, or a tile.
export function specialKind(unit) {
  if (unit.cls === 'knight' || unit.cls === 'orc' || unit.cls === 'warlord') return 'self';
  if (unit.cls === 'cleric') return 'ally';
  if (unit.cls === 'archer' || unit.cls === 'darkarcher' || unit.cls === 'mage') return 'tile';
  return 'enemy'; // goblin venom, cultist hex
}

export function specialRange(unit) {
  if (unit.cls === 'archer' || unit.cls === 'darkarcher') return [2, 4];
  if (unit.cls === 'mage' || unit.cls === 'cultist') return [1, 3];
  if (unit.cls === 'cleric') return [0, 3];
  return [1, 1];
}

// Whether the special button should light up: cooldown ready AND a
// legal, useful target exists. Self-specials (orc/warlord whirl)
// need a foe adjacent; the knight's Shield Wall is always useful.
export function specialReady(g, unit) {
  if (unit.cd > 0) return false;
  const kind = specialKind(unit);
  if (kind === 'self') {
    if (unit.cls === 'knight') return true;
    return g.units.some((u) => u.alive && u.team !== unit.team && manhattan(unit, u) === 1);
  }
  const [lo, hi] = specialRange(unit);
  // Mend is only offered when a wounded ally is actually in reach, so
  // the button never invites spending an action (and the cooldown) on
  // a full-health squad.
  if (kind === 'ally') return g.units.some((u) => u.alive && u.team === unit.team &&
    u.hp < u.maxHp && manhattan(unit, u) <= hi);
  if (kind === 'tile') return true;
  return g.units.some((u) => u.alive && u.team !== unit.team &&
    manhattan(unit, u) >= lo && manhattan(unit, u) <= hi);
}

// Cross-shaped area strike centred on (tx, ty): the centre tile and
// its four neighbours. Only the caster's enemies are hit — friendly
// fire would make the preview dishonest. Each victim rolls its own
// hit; a landed blow can leave Burning when `burn` is set.
function aoe(g, caster, tx, ty, dmgMod, label, burn) {
  burst(g, tx, ty, '#ff9a3c', 30, 150);
  g.sfx?.('boom');
  const victims = g.units.filter((u) => u.alive && u.team !== caster.team &&
    Math.abs(u.x - tx) + Math.abs(u.y - ty) <= 1);
  if (!victims.length) say(g, `${caster.name}'s ${label} hits empty ground.`);
  for (const v of victims) {
    const hit = strike(g, caster, v, dmgMod, label, true);
    if (hit && burn && v.alive) { v.burn = Math.max(v.burn, 2); say(g, `${v.name} is Burning!`, '#ff9a3c'); }
  }
}

export function doSpecial(g, unit, target) {
  if (unit.cd > 0) return false;
  const c = CLASS_OF(unit);
  const kind = specialKind(unit);
  if (kind === 'self') {
    if (unit.cls === 'knight') {
      const guarded = g.units.filter((u) => u.alive && u.team === 'hero' && manhattan(unit, u) <= 1);
      for (const u of guarded) { u.guard = true; floater(g, u.x, u.y, 'GUARDED', '#9fd0ff'); }
      say(g, `${unit.name} raises the Shield Wall over ${guarded.map((u) => u.name).join(', ')}.`, '#9fd0ff');
      g.sfx?.('guard');
    } else {
      say(g, `${unit.name} unleashes ${c.special}!`, '#ff9a8a');
      aoe(g, unit, unit.x, unit.y, -2, c.special, unit.cls === 'warlord');
    }
  } else if (kind === 'ally') {
    if (!target || target.team !== unit.team || manhattan(unit, target) > 3) return false;
    if (target.hp >= target.maxHp) {
      say(g, `${target.name} is already at full health — Mend held.`, '#9aa4b2');
      return false;
    }
    say(g, `${unit.name} mends ${target.name}.`, '#8affa0');
    heal(g, target, 14, 'Mend');
    g.sfx?.('heal');
  } else if (kind === 'tile') {
    const [lo, hi] = specialRange(unit);
    const d = Math.abs(unit.x - target.x) + Math.abs(unit.y - target.y);
    if (d < lo || d > hi) return false;
    say(g, `${unit.name} looses ${c.special}!`, '#ffd76a');
    aoe(g, unit, target.x, target.y, unit.cls === 'mage' ? -1 : -2, c.special, unit.cls === 'mage');
  } else {
    const [lo, hi] = specialRange(unit);
    if (!target || target.team === unit.team) return false;
    const d = manhattan(unit, target);
    if (d < lo || d > hi) return false;
    const hit = strike(g, unit, target, -1, c.special, true);
    if (hit && target.alive) { target.burn = Math.max(target.burn, 2); say(g, `${target.name} is Burning!`, '#ff9a3c'); }
  }
  unit.cd = Math.max(1, c.specialCd - (unit.team === 'hero' ? g.bonuses.cd : 0));
  checkEnd(g);
  if (g.screen === 'battle') spendAp(g, unit);
  return true;
}

// Win/lose after every damaging event. Defeat is checked first: a
// mutual wipe (counterattack felling the last hero as the last foe
// falls) is a defeat — the banner fell. A boss map is won the
// moment the warlord drops, minions or no minions. Between maps
// the squad recovers half its health on top of what it kept, then
// chooses one of three rotating boons; the final map grades the run.
export function checkEnd(g) {
  if (g.screen !== 'battle') return;
  const heroes = living(g, 'hero').length;
  const enemies = living(g, 'enemy').length;
  const bossDown = g.map.win === 'boss' && !g.units.some((u) => u.cls === 'warlord' && u.alive);
  if (heroes === 0) {
    g.screen = 'defeat';
    g.activeId = null;
    g.banner = { text: 'The banner falls', sub: 'Press R to try the campaign again', t: 0 };
    g.sfx?.('defeat');
    return;
  }
  if (enemies === 0 || bossDown) {
    g.carriedHp = {};
    for (const u of g.units) if (u.team === 'hero') g.carriedHp[u.cls] = u.hp + u.maxHp * 0.5;
    if (g.mapIdx >= MAPS.length - 1) {
      g.screen = 'victory';
      g.activeId = living(g, 'hero')[0]?.id ?? null;
      const alive = heroes;
      const score = alive * 30 + Math.max(0, 60 - g.stats.rounds * 2) + g.stats.kills * 2;
      g.grade = score >= 170 ? 'S' : score >= 140 ? 'A' : score >= 110 ? 'B' : 'C';
      g.banner = { text: 'The Ashen Gate is yours!', sub: `Grade ${g.grade} — press R to play again`, t: 0 };
      g.sfx?.('victory');
    } else {
      g.screen = 'upgrade';
      const start = g.mapIdx * 2;
      g.upgradeOptions = [0, 1, 2].map((i) => UPGRADE_POOL[(start + i) % UPGRADE_POOL.length]);
      g.banner = { text: `${g.map.title} — won!`, sub: 'Choose a boon for the road ahead', t: 0 };
      g.sfx?.('victory');
    }
  }
}

export function chooseUpgrade(g, option) {
  if (g.screen !== 'upgrade') return;
  if (option.id === 'blades') g.bonuses.atk += 2;
  if (option.id === 'plate') { g.bonuses.def += 1; g.bonuses.maxHp += 6; }
  if (option.id === 'boots') g.bonuses.move += 1;
  if (option.id === 'banner') { g.bonuses.hit += 10; g.bonuses.cd += 1; }
  if (option.id === 'vigor') g.carriedHp = null;
  if (option.id === 'aegis') g.bonuses.brace += 2;
  say(g, `Boon chosen: ${option.name}.`, '#e8b64c');
  loadMap(g, g.mapIdx + 1);
  g.screen = 'battle';
  g.banner = { text: g.map.title, sub: g.map.intro, t: 0 };
}

// Per-frame animation only: units glide toward their tile, flashes
// and lunges decay, floaters rise, particles fall under light
// gravity, projectiles advance, banners expire. No rules live here.
export function updateEffects(g, dt) {
  for (const u of g.units) {
    const c = tileCenter(u.x, u.y);
    const k = Math.min(1, dt * 9);
    u.px += (c.x - u.px) * k;
    u.py += (c.y - u.py) * k;
    if (u.flash > 0) u.flash -= dt;
    if (u.lunge > 0) u.lunge -= dt;
  }
  for (const f of g.floaters) { f.t += dt; f.y -= dt * 34; }
  g.floaters = g.floaters.filter((f) => f.t < 1.15);
  for (const p of g.particles) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 190 * dt;
  }
  g.particles = g.particles.filter((p) => p.t < p.life);
  for (const p of g.projectiles) p.t += dt * 3.2;
  g.projectiles = g.projectiles.filter((p) => p.t < 1);
  if (g.banner) { g.banner.t += dt; if (g.banner.t > 3.2) g.banner = null; }
}

export { COLS, ROWS };
