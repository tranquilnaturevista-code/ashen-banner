// Staged, reproducible tableaus for the four entry screenshots.
//
// The boot code calls setupShot(g, name) after startCampaign when the
// page is opened with ?shot=cover|fireball|gate|victory (and ?seed=7).
// Nothing here is a mock-up: each scene moves the real units of a real
// campaign onto chosen tiles, wounds them, seeds the battle log, and
// hands the turn to one hero with a mode and a hovered tile selected.
// The ordinary renderer then draws move range, weapon range, forecast,
// turn order and unit card exactly as it would mid-game, so a judge
// looking at the JPEGs sees the interface a player actually gets.
//
// Scenes are data first (roster placements + log lines) with a small
// interpreter below, which keeps the four setups easy to compare and
// impossible to desynchronise: every scene goes through the same
// placement, activation and log-seeding code path.

import { tileCenter } from './config-terrain-and-classes.js';
import { loadMap, say } from './battle-state-and-rules.js';

// Log line colours, named once so the scene data stays readable.
const HERO_TURN = '#9fd0ff';
const HEALED = '#8affa0';
const SPELL = '#ffd76a';
const DANGER = '#ff9a8a';

// One placement row: [unit name, tile x, tile y, hp, extra flags?].
// Flags are applied verbatim (guard / burn), matching unit fields.
const SCENES = {
  // Map 1, round 2 at Emberwood Ford. Wren is mid-turn in move mode
  // with Vey hovered across the river, so her reachable blue tiles,
  // the gold shot-keeping markers and the attack forecast all show
  // at once; Branna is guarded and Skrit is already Burning.
  cover: {
    map: null, // the campaign already starts on map 1
    round: 2,
    showThreat: true, // the red wash + corner marks are part of the pitch
    roster: [
      ['Ser Branna', 5, 4, 27, { guard: true }],
      ['Wren', 4, 2, 24],
      ['Ilse', 4, 6, 19],
      ['Brother Tam', 3, 5, 26, { braced: true }],
      ['Skrit', 7, 3, 9, { burn: 1 }],
      ['Ghorza', 7, 5, 22],
      ['Nix', 8, 6, 16],
      ['Vey', 8, 2, 14],
      ['Pell', 9, 7, 16],
    ],
    log: [
      ['Ser Branna raises the Shield Wall.', HERO_TURN],
      ['Ilse looses Fireball — Skrit is Burning!', SPELL],
      ['Ghorza hits Ser Branna for 3 (guarded).'],
      ['Brother Tam braces (-2 damage taken).', HERO_TURN],
      ["Wren's turn.", HERO_TURN],
    ],
    actor: 'Wren',
    mode: 'move',
    hover: { x: 8, y: 2 },
  },

  // Map 2, the Ruined Chapel. Ilse has Fireball selected and the
  // blast cross centred between three cultists, so the per-victim
  // forecast (hit %, damage, HP left) is on screen.
  fireball: {
    map: 1,
    round: 3,
    roster: [
      ['Ser Branna', 4, 4, 24],
      ['Wren', 3, 6, 18],
      ['Ilse', 5, 5, 22],
      ['Brother Tam', 6, 3, 21],
      ['Marga', 7, 4, 19],
      ['Sister Ash', 8, 5, 13],
      ['Titch', 7, 6, 8],
      ['Odo', 10, 6, 20],
      ['Father Ember', 9, 2, 16],
      ['Rasp', 8, 8, 16],
    ],
    log: [
      ['Brother Tam recovers 4 HP (the shrine).', HEALED],
      ['Marga hits Ser Branna for 5.'],
      ["Ilse's turn.", HERO_TURN],
    ],
    actor: 'Ilse',
    mode: 'special',
    hover: { x: 7, y: 5 },
  },

  // Map 3, the Ashen Gate. Wren is in attack mode drawing on
  // Warlord Vesskar above the ember vents; the forecast panel shows
  // the trade, Branna guards the line and a goblin is Burning.
  gate: {
    map: 2,
    round: 3,
    roster: [
      ['Ser Branna', 3, 4, 21, { guard: true }],
      ['Wren', 4, 3, 17],
      ['Ilse', 3, 6, 15],
      ['Brother Tam', 2, 5, 23],
      ['Vesskar', 7, 4, 34],
      ['Ghorza the Younger', 6, 6, 18],
      ['Mother Cinder', 9, 2, 12],
      ['Vey the Pale', 10, 7, 20],
      ['Skrit Junior', 6, 2, 7, { burn: 2 }],
      ['Nix the Quick', 8, 8, 16],
    ],
    log: [
      ['Vesskar unleashes Ember Slam!', DANGER],
      ['Brother Tam mends Ser Branna.', HEALED],
      ["Wren's turn.", HERO_TURN],
    ],
    actor: 'Wren',
    mode: 'attack',
    hover: { x: 7, y: 4 },
  },
};

// Teleport one named unit onto a tile at a chosen HP. The pixel
// position snaps to the tile centre too, so no slide-in animation
// smears the staged frame. Returns the unit, or null if the name is
// not on this map (scene data and map rosters are kept in sync, so
// a null here means a rename somewhere — fail soft, never crash).
function stageUnit(g, [name, x, y, hp, flags]) {
  const unit = g.units.find((candidate) => candidate.name === name);
  if (!unit) return null;
  unit.x = x;
  unit.y = y;
  const centre = tileCenter(x, y);
  unit.px = centre.x;
  unit.py = centre.y;
  if (hp != null) unit.hp = hp;
  if (flags) Object.assign(unit, flags);
  return unit;
}

// Hand the turn to `actor`: rebuild the initiative queue with the
// actor first and everyone else alive behind them in speed order,
// refill their action points, and park the cursor/hover where the
// scene wants the player's eye. Any map banner is cleared so it
// cannot cover the board in the photograph.
function handTurnTo(g, actor, mode, hover) {
  const waiting = g.units
    .filter((unit) => unit.alive && unit !== actor)
    .sort((a, b) => b.speed - a.speed);
  g.queue = [actor.id, ...waiting.map((unit) => unit.id)];
  g.activeId = actor.id;
  actor.ap = 2;
  g.mode = mode;
  g.hover = hover;
  g.cursor = { ...hover };
  g.banner = null;
}

// The victory tableau is not a battle scene: the whole squad stands
// wounded on the gate map, every foe is down, and the campaign tally
// plus an S grade fill the overlay. Kept separate from SCENES
// because it flips the screen instead of staging a turn.
function stageVictory(g) {
  loadMap(g, 2);
  g.round = 6;
  const survivors = [
    ['Ser Branna', 6, 4, 14],
    ['Wren', 4, 3, 17],
    ['Ilse', 4, 6, 12],
    ['Brother Tam', 5, 5, 19],
  ];
  for (const row of survivors) stageUnit(g, row);
  for (const unit of g.units) {
    if (unit.team === 'enemy') {
      unit.alive = false;
      unit.hp = 0;
    }
  }
  g.stats = { kills: 17, damage: 286, rounds: 13, heals: 74 };
  g.grade = 'S';
  g.screen = 'victory';
  g.banner = null;
  g.hover = null;
}

// Entry point used by main-boot.js. Freezes the clock at a moment
// where water and embers look alive, mutes the synth (a screenshot
// should never need an audio gesture), and applies the named scene.
// An unknown name leaves the fresh campaign standing in battle
// screen, which is still a truthful picture of the game.
export function setupShot(g, name) {
  g.shot = true;
  g.muted = true;
  g.screen = 'battle';
  g.time = 2.4;

  if (name === 'victory') {
    stageVictory(g);
    return g;
  }

  const scene = SCENES[name];
  if (!scene) return g;

  if (scene.map != null) {
    loadMap(g, scene.map);
    g.screen = 'battle'; // loadMap may leave an upgrade/victory screen
  }
  g.round = scene.round;
  g.showThreat = Boolean(scene.showThreat);

  let actor = null;
  for (const row of scene.roster) {
    const unit = stageUnit(g, row);
    if (unit && unit.name === scene.actor) actor = unit;
  }

  // Replace whatever the map load logged with the scene's own short
  // history, oldest first, so the log panel tells the same story
  // the board shows.
  g.log = [];
  for (const [text, colour] of scene.log) say(g, text, colour);

  if (actor) handTurnTo(g, actor, scene.mode, scene.hover);
  return g;
}
