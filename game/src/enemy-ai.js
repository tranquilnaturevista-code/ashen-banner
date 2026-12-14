// Enemy AI: every foe scores every reachable tile and every shot from
// it — expected damage, kills, cover, height, ember danger, counterattack
// risk and distance to the nearest hero — then takes the best plan.
// Archers keep their distance; the warlord walks at your weakest hero.

import { manhattan } from './config-terrain-and-classes.js';
import {
  activeUnit, attackTargets, doAttack, doMove, doSpecial, endTurn,
  forecast, living, reachableTiles, specialKind, specialRange, specialReady,
  terrainAt, terrainChar,
} from './battle-state-and-rules.js';

function tileScore(g, unit, x, y) {
  const t = terrainAt(g, x, y);
  let score = t.cover * 0.06 + t.def * 1.6;
  if (terrainChar(g, x, y) === 'h') score += 2.2;
  if (terrainChar(g, x, y) === 'e') score -= 7;
  // A shrine is only worth holding while actually wounded; a
  // healthy foe camping it is a foe not fighting.
  if (terrainChar(g, x, y) === 's') score += unit.hp < unit.maxHp - 3 ? 3.2 : 0.6;
  if (terrainChar(g, x, y) === 'g') score += 1.4; // gate stones: hold the fort
  const heroes = living(g, 'hero');
  const nearest = Math.min(...heroes.map((h) => Math.abs(h.x - x) + Math.abs(h.y - y)));
  // Melee wants contact; ranged wants a firing lane, not a hug.
  if (unit.maxR > 1) score -= Math.abs(nearest - 3) * 1.1;
  else score -= nearest * 1.35;
  // Standing next to three heroes is how goblins die.
  const adjacent = heroes.filter((h) => Math.abs(h.x - x) + Math.abs(h.y - y) === 1).length;
  if (unit.cls !== 'orc' && unit.cls !== 'warlord') score -= Math.max(0, adjacent - 1) * 3;
  // Flank setup: ending opposite an ally across a hero means the
  // next melee swing (mine or theirs) lands flanked for +2.
  if (unit.maxR === 1) {
    for (const h of heroes) {
      if (Math.abs(h.x - x) + Math.abs(h.y - y) !== 1) continue;
      const ox = h.x + (h.x - x), oy = h.y + (h.y - y);
      if (living(g, 'enemy').some((e) => e !== unit && e.x === ox && e.y === oy)) score += 3.4;
    }
  }
  // Do not gift Ilse or Wren a cluster: while a hero AoE special is
  // ready, standing shoulder-to-shoulder with another foe is bait.
  const aoeReady = heroes.some((h) => (h.cls === 'mage' || h.cls === 'archer') && specialReady(g, h));
  if (aoeReady) {
    const packed = living(g, 'enemy').filter((e) => e !== unit &&
      Math.abs(e.x - x) + Math.abs(e.y - y) <= 1).length;
    score -= packed * 2.6;
  }
  // A badly hurt foe values cover and distance over one more swing,
  // unless it is the warlord, who would rather die on the stones.
  if (unit.cls !== 'warlord' && unit.hp <= unit.maxHp * 0.3) {
    score += t.cover * 0.05 + Math.min(nearest, 4) * 0.7;
  }
  return score;
}

function shotScore(g, unit, target) {
  const f = forecast(g, unit, target);
  let score = (f.hit / 100) * f.dmg * 2.2;
  if (f.kills) score += 26;
  score += (1 - target.hp / target.maxHp) * 7; // finish the wounded
  if (target.hp <= 8) score += 4; // one good hit from falling, whatever the fraction
  if (f.flank) score += 2.5; // the +2 is already in dmg; reward setting it up
  if (f.height) score += 1.2;
  // Support first — but a cleric whose Mend is spent is less urgent
  // than one about to undo our last two turns of work.
  if (target.cls === 'cleric') score += specialReady(g, target) ? 5 : 2.5;
  if (target.cls === 'mage') score += 3.5;
  // Guarded and braced heroes soak the swing; prefer a softer mark
  // unless this shot kills anyway.
  if (!f.kills) score -= (f.guarded + f.braced) * 0.8;
  if (f.counter) {
    score -= (f.counter.hit / 100) * f.counter.dmg * 1.1;
    if (f.counter.dmg >= unit.hp && !f.kills) score -= 14; // no suicidal trades
  }
  return score;
}

// Best (tile, target) plan from the unit's current position, or null.
function bestPlan(g, unit) {
  let best = null;
  const reach = reachableTiles(g, unit);
  for (const node of reach.values()) {
    const ghost = { ...unit, x: node.x, y: node.y };
    const base = tileScore(g, unit, node.x, node.y) - node.cost * 0.15;
    // A plan that only moves (closing distance / taking cover).
    if (!best || base > best.score) best = { score: base, tile: node, target: null };
    for (const hero of living(g, 'hero')) {
      const d = manhattan(ghost, hero);
      if (d < unit.minR || d > unit.maxR) continue;
      const score = base + shotScore(g, ghost, hero) + 6;
      if (!best || score > best.score) best = { score, tile: node, target: hero };
    }
  }
  return best;
}

function trySpecial(g, unit) {
  if (!specialReady(g, unit)) return false;
  const kind = specialKind(unit);
  if (kind === 'self') {
    const adjacent = living(g, 'hero').filter((h) => manhattan(unit, h) === 1);
    if (adjacent.length >= 2 || (adjacent.length === 1 && adjacent[0].hp <= unit.atk)) {
      return doSpecial(g, unit, null);
    }
    return false;
  }
  if (kind === 'tile') {
    const [lo, hi] = specialRange(unit);
    let bestTile = null, bestValue = 1.9; // only for a real cluster
    for (let x = 0; x < 12; x++) for (let y = 0; y < 10; y++) {
      const d = Math.abs(unit.x - x) + Math.abs(unit.y - y);
      if (d < lo || d > hi) continue;
      // Value the blast by who is in it: wounded heroes and the
      // support pair count for more than a fresh knight.
      const value = living(g, 'hero')
        .filter((h) => Math.abs(h.x - x) + Math.abs(h.y - y) <= 1)
        .reduce((sum, h) => sum + 1 + (1 - h.hp / h.maxHp)
          + (h.cls === 'cleric' || h.cls === 'mage' ? 0.4 : 0), 0);
      if (value > bestValue) { bestValue = value; bestTile = { x, y }; }
    }
    return bestTile ? doSpecial(g, unit, bestTile) : false;
  }
  // Single-target specials (venom, hex): use on the healthiest in range.
  const [lo, hi] = specialRange(unit);
  const targets = living(g, 'hero')
    .filter((h) => manhattan(unit, h) >= lo && manhattan(unit, h) <= hi && h.burn === 0)
    .sort((a, b) => b.hp - a.hp);
  return targets.length ? doSpecial(g, unit, targets[0]) : false;
}

// One AI action per call; the boot loop paces calls so turns read clearly.
export function aiStep(g) {
  const unit = activeUnit(g);
  if (!unit || unit.team !== 'enemy' || g.screen !== 'battle') return;
  if (unit.ap <= 0) { endTurn(g); return; }

  // Shoot first if already in range and the shot is good; this also
  // covers the second action after a move.
  const targets = attackTargets(g, unit);
  if (targets.length) {
    if (trySpecial(g, unit)) return;
    const best = targets.sort((a, b) => shotScore(g, unit, b) - shotScore(g, unit, a))[0];
    if (unit.maxR === 1 || unit.ap === 1 || shotScore(g, unit, best) > 9) {
      doAttack(g, unit, best);
      return;
    }
  }

  // A cornered archer or cultist breaks contact instead of dying
  // in melee: fall back to the reachable tile farthest from heroes
  // that still keeps cover, then brace with the action left over.
  if (unit.maxR > 1 && unit.hp <= unit.maxHp * 0.35 &&
      living(g, 'hero').some((h) => manhattan(unit, h) === 1)) {
    let retreat = null, retreatScore = -Infinity;
    for (const node of reachableTiles(g, unit).values()) {
      if (node.x === unit.x && node.y === unit.y) continue;
      const nearest = Math.min(...living(g, 'hero')
        .map((h) => Math.abs(h.x - node.x) + Math.abs(h.y - node.y)));
      const score = nearest * 2 + tileScore(g, unit, node.x, node.y);
      if (score > retreatScore) { retreatScore = score; retreat = node; }
    }
    if (retreat) { doMove(g, unit, retreat); return; }
  }

  const plan = bestPlan(g, unit);
  if (!plan) { endTurn(g); return; }
  const moved = plan.tile.x !== unit.x || plan.tile.y !== unit.y;
  if (moved) {
    doMove(g, unit, plan.tile);
    return;
  }
  // Already on the best tile: shoot if we can, else wait.
  if (plan.target && attackTargets(g, unit).includes(plan.target)) {
    doAttack(g, unit, plan.target);
    return;
  }
  if (trySpecial(g, unit)) return;
  endTurn(g);
}
