// Ashen Banner — layout, terrain and unit classes.
// One logical 1280x720 stage: turn order on the left, the 12x10 grid in
// the middle, the active unit's card and forecast on the right.

export const W = 1280;
export const H = 720;
export const COLS = 12;
export const ROWS = 10;
export const TILE = 56;
export const BOARD_X = 240;
export const BOARD_Y = 72;
export const LEFT_X = 16;
export const LEFT_W = 208;
export const RIGHT_X = 928;
export const RIGHT_W = 336;

export const tileCenter = (x, y) => ({
  x: BOARD_X + x * TILE + TILE / 2,
  y: BOARD_Y + y * TILE + TILE / 2,
});
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Terrain: moveCost Infinity = impassable. cover cuts the hit chance of
// attackers and adds defence; hill grants height to whoever stands on it.
export const TERRAIN = {
  '.': { name: 'Meadow', moveCost: 1, cover: 0, def: 0, blurb: 'Open ground.' },
  f: { name: 'Emberwood', moveCost: 2, cover: 20, def: 1, blurb: 'Cover: -20% to be hit, +1 DEF. Costs 2 to enter.' },
  h: { name: 'High ground', moveCost: 2, cover: 0, def: 1, blurb: 'Height: +1 ATK, +10% hit, +1 DEF. Costs 2 to enter.' },
  w: { name: 'River', moveCost: Infinity, cover: 0, def: 0, blurb: 'Impassable. Cross at the bridge.' },
  b: { name: 'Bridge', moveCost: 1, cover: 0, def: 0, blurb: 'A narrow crossing — hold it or rush it.' },
  '#': { name: 'Ruin wall', moveCost: Infinity, cover: 0, def: 0, blurb: 'Impassable stone. Blocks the direct road.' },
  e: { name: 'Ember vent', moveCost: 2, cover: 0, def: 0, blurb: 'Burns for 3 at the start of your turn.' },
  s: { name: 'Wayside shrine', moveCost: 1, cover: 10, def: 1, blurb: 'Heals 4 at the start of your turn. Cover +10%.' },
  g: { name: 'Gate stones', moveCost: 1, cover: 20, def: 2, blurb: 'Fortified: -20% to be hit, +2 DEF.' },
};

// Hero classes: four silhouettes, four jobs. move = movement points per
// Move action; range is Manhattan distance; specialCd in own turns.
export const HERO_CLASSES = {
  knight: {
    label: 'Knight', hp: 36, atk: 12, def: 4, move: 4, minR: 1, maxR: 1, speed: 5,
    color: '#e8b64c', dark: '#8a5a1d', special: 'Shield Wall', specialCd: 3,
    specialBlurb: 'Guard yourself and adjacent allies: -4 damage taken until your next turn.',
    blurb: 'The wall the banner stands behind.',
  },
  archer: {
    label: 'Archer', hp: 24, atk: 10, def: 2, move: 5, minR: 2, maxR: 4, speed: 8,
    color: '#7ec850', dark: '#3c6b24', special: 'Volley', specialCd: 3,
    specialBlurb: 'Rain arrows on a tile and its neighbours (range 2-4) for ATK-2. No counter.',
    blurb: 'Kills from the treeline, folds up close.',
  },
  mage: {
    label: 'Ember Mage', hp: 22, atk: 12, def: 1, move: 4, minR: 1, maxR: 3, speed: 6,
    color: '#b478e8', dark: '#5e348c', special: 'Fireball', specialCd: 3,
    specialBlurb: 'Explode a tile and its neighbours (range 1-3): ATK-1 and Burning. No counter.',
    blurb: 'Glass, fire, and very good positioning.',
  },
  cleric: {
    label: 'Cleric', hp: 26, atk: 8, def: 2, move: 4, minR: 1, maxR: 2, speed: 7,
    color: '#f2e3b3', dark: '#9a7f3a', special: 'Mend', specialCd: 2,
    specialBlurb: 'Heal an ally (or yourself) within 3 for 14 HP.',
    blurb: 'Keeps the banner standing.',
  },
};

export const ENEMY_CLASSES = {
  goblin: {
    label: 'Cinder Goblin', hp: 16, atk: 8, def: 1, move: 6, minR: 1, maxR: 1, speed: 8,
    color: '#c65b4e', dark: '#6e2a22', special: 'Venom Stab', specialCd: 3,
    specialBlurb: 'Stab and leave Burning venom.', blurb: 'Fast, spiteful, flanks for fun.',
  },
  orc: {
    label: 'Ash Orc', hp: 27, atk: 11, def: 3, move: 4, minR: 1, maxR: 1, speed: 4,
    color: '#a04a3a', dark: '#57241b', special: 'Cleave', specialCd: 3,
    specialBlurb: 'Hit every adjacent hero.', blurb: 'A door with an axe.',
  },
  darkarcher: {
    label: 'Gloam Archer', hp: 20, atk: 9, def: 1, move: 5, minR: 2, maxR: 4, speed: 8,
    color: '#8a5a7a', dark: '#46263c', special: 'Volley', specialCd: 3,
    specialBlurb: 'Rain arrows on a tile and its neighbours.', blurb: 'Shoots from the dark treeline.',
  },
  cultist: {
    label: 'Ember Cultist', hp: 18, atk: 11, def: 1, move: 4, minR: 1, maxR: 3, speed: 6,
    color: '#d97b3f', dark: '#7a3c17', special: 'Hex', specialCd: 3,
    specialBlurb: 'Hex a hero: damage and Burning.', blurb: 'Prays to the vent-fire.',
  },
  warlord: {
    label: 'Warlord Vesskar', hp: 46, atk: 14, def: 4, move: 4, minR: 1, maxR: 1, speed: 6,
    color: '#e04a3a', dark: '#701c12', special: 'Ember Slam', specialCd: 3,
    specialBlurb: 'Slam the ground: every adjacent hero burns.', blurb: 'Break him and the horde breaks.',
  },
};

export const CLASS_OF = (unit) =>
  unit.team === 'hero' ? HERO_CLASSES[unit.cls] : ENEMY_CLASSES[unit.cls];

// Bracing: ending a turn with an action unspent sets your feet.
// A braced unit takes this much less damage (and deals a weaker
// counter) until its next turn — the reward for not overextending,
// and the reason "End turn" is a real decision, not a surrender.
export const BRACE_DEF = 2;

// Action buttons on the right panel (shared by renderer and input).
export function actionButtons() {
  const labels = [
    ['move', '1  Move'],
    ['attack', '2  Attack'],
    ['special', '3  Special'],
    ['end', 'E  End / Brace'],
  ];
  return labels.map(([id, label], i) => ({
    id, label,
    x: RIGHT_X + 16 + (i % 2) * 154,
    y: 356 + Math.floor(i / 2) * 52,
    w: 146, h: 44,
  }));
}

export const UPGRADE_POOL = [
  { id: 'blades', name: 'Sharpened Blades', blurb: 'Every hero +2 ATK for the rest of the campaign.' },
  { id: 'plate', name: 'Riveted Plate', blurb: 'Every hero +1 DEF and +6 max HP (healed now).' },
  { id: 'boots', name: 'Wayfarer Boots', blurb: 'Every hero +1 movement point.' },
  { id: 'banner', name: 'Banner of Dawn', blurb: 'Every hero +10% hit chance; specials cool down 1 turn faster.' },
  { id: 'vigor', name: 'Second Wind', blurb: 'Heal the whole squad to full before the next map.' },
  { id: 'aegis', name: 'Aegis Drill', blurb: 'Bracing now turns aside 4 damage instead of 2, for every hero.' },
];
