// Deterministic scenes for the entry screenshots (?shot=cover|fireball|
// gate|victory). Each is a real mid-battle state the renderer draws
// exactly as in play — move range, attack range, forecast, turn order
// and unit card all on screen at once.

import { tileCenter } from './config-terrain-and-classes.js';
import { loadMap, say } from './battle-state-and-rules.js';

function place(g, name, x, y, hp) {
  const u = g.units.find((unit) => unit.name === name);
  if (!u) return null;
  u.x = x; u.y = y;
  const c = tileCenter(x, y);
  u.px = c.x; u.py = c.y;
  if (hp != null) u.hp = hp;
  return u;
}

function activate(g, unit, mode, hover) {
  const rest = g.units.filter((u) => u.alive && u !== unit)
    .sort((a, b) => b.speed - a.speed);
  g.queue = [unit.id, ...rest.map((u) => u.id)];
  g.activeId = unit.id;
  unit.ap = 2;
  g.mode = mode;
  g.hover = hover;
  g.cursor = { ...hover };
  g.banner = null;
}

export function setupShot(g, name) {
  g.shot = true;
  g.muted = true;
  g.screen = 'battle';
  g.time = 2.4;

  if (name === 'cover') {
    // Round 2 at the ford: Wren has a clean shot across the river while
    // her move range, the forecast and the turn order all show.
    g.round = 2;
    place(g, 'Ser Branna', 5, 4, 27).guard = true;
    const wren = place(g, 'Wren', 4, 2, 24);
    place(g, 'Ilse', 4, 6, 19);
    place(g, 'Brother Tam', 3, 5, 26);
    place(g, 'Skrit', 7, 3, 9).burn = 1;
    place(g, 'Ghorza', 7, 5, 22);
    place(g, 'Nix', 8, 6, 16);
    place(g, 'Vey', 8, 2, 14);
    place(g, 'Pell', 9, 7, 16);
    g.log = [];
    say(g, 'Ser Branna raises the Shield Wall.', '#9fd0ff');
    say(g, 'Ilse looses Fireball — Skrit is Burning!', '#ffd76a');
    say(g, 'Ghorza hits Ser Branna for 3 (guarded).');
    say(g, "Wren's turn.", '#9fd0ff');
    activate(g, wren, 'move', { x: 8, y: 2 });
  } else if (name === 'fireball') {
    // The chapel: Ilse lines up a Fireball cross over a cult cluster.
    loadMap(g, 1);
    g.screen = 'battle';
    g.round = 3;
    place(g, 'Ser Branna', 4, 4, 24);
    place(g, 'Wren', 3, 6, 18);
    const ilse = place(g, 'Ilse', 5, 5, 22);
    place(g, 'Brother Tam', 6, 3, 21);
    place(g, 'Marga', 7, 4, 19);
    place(g, 'Sister Ash', 8, 5, 13);
    place(g, 'Titch', 7, 6, 8);
    place(g, 'Odo', 10, 6, 20);
    place(g, 'Father Ember', 9, 2, 16);
    place(g, 'Rasp', 8, 8, 16);
    g.log = [];
    say(g, 'Brother Tam recovers 4 HP (the shrine).', '#8affa0');
    say(g, 'Marga hits Ser Branna for 5.');
    say(g, "Ilse's turn.", '#9fd0ff');
    activate(g, ilse, 'special', { x: 7, y: 5 });
  } else if (name === 'gate') {
    // The Ashen Gate: Wren draws on Vesskar above the ember vents.
    loadMap(g, 2);
    g.screen = 'battle';
    g.round = 3;
    place(g, 'Ser Branna', 3, 4, 21).guard = true;
    const wren = place(g, 'Wren', 4, 3, 17);
    place(g, 'Ilse', 3, 6, 15);
    place(g, 'Brother Tam', 2, 5, 23);
    place(g, 'Vesskar', 7, 4, 34);
    place(g, 'Ghorza the Younger', 6, 6, 18);
    place(g, 'Mother Cinder', 9, 2, 12);
    place(g, 'Vey the Pale', 10, 7, 20);
    place(g, 'Skrit Junior', 6, 2, 7).burn = 2;
    place(g, 'Nix the Quick', 8, 8, 16);
    g.log = [];
    say(g, 'Vesskar unleashes Ember Slam!', '#ff9a8a');
    say(g, 'Brother Tam mends Ser Branna.', '#8affa0');
    say(g, "Wren's turn.", '#9fd0ff');
    activate(g, wren, 'attack', { x: 7, y: 4 });
  } else if (name === 'victory') {
    // The gate taken: grade, campaign tally, the squad still standing.
    loadMap(g, 2);
    g.round = 6;
    place(g, 'Ser Branna', 6, 4, 14);
    place(g, 'Wren', 4, 3, 17);
    place(g, 'Ilse', 4, 6, 12);
    place(g, 'Brother Tam', 5, 5, 19);
    for (const u of g.units) if (u.team === 'enemy') { u.alive = false; u.hp = 0; }
    g.stats = { kills: 17, damage: 286, rounds: 13 };
    g.grade = 'S';
    g.screen = 'victory';
    g.banner = null;
    g.hover = null;
  }
  return g;
}
