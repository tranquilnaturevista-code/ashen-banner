/*
 * Ashen Banner — panduan membaca papan pertempuran
 *
 * Berkas ini hanya menggambar; ia tidak memutuskan aturan.
 * Semua angka gerak, jarak senjata, dan kerusakan sudah
 * dihitung di modul logika sebelum frame ini dipanggil.
 * Tugas renderer adalah membuat hasil hitungan itu
 * terbaca dalam sekali pandang, bahkan saat pemain
 * baru kembali ke tab setelah jeda panjang.
 *
 * Warna terrain adalah bahasa pertama papan.
 * Dataran abu terang berarti tanah terbuka: unit boleh
 * berhenti di sana dan tidak menerima bonus pertahanan.
 * Hijau hutan yang lebih gelap menandakan petak hutan;
 * pepohonan kecil di sudut petak bukan hiasan semata,
 * melainkan pengingat bahwa tembakan yang melewati
 * hutan kehilangan sebagian ketajamannya.
 * Bukit digambar cokelat kekuningan dengan garis kontur
 * pendek, karena unit di ketinggian melihat lebih jauh
 * dan lebih sulit dipukul dari bawah.
 * Air berwarna biru kusam dan tidak pernah menerima
 * ring unit; jika sebuah petak biru tampak kosong,
 * itu memang disengaja, bukan bug penempatan.
 * Dinding dan reruntuhan memakai abu batu paling gelap
 * dengan tepi retak, supaya garis pandang yang terhalang
 * terasa masuk akal sebelum pemain membaca tooltip.
 * Jalan setapak yang lebih pucat hanya penunjuk arah
 * visual menuju gerbang; ia tidak memberi bonus gerak.
 *
 * Overlay taktis digambar di atas terrain tetapi
 * selalu di bawah sprite unit, agar kaki unit tidak
 * pernah tertutup warna petak.
 * Overlay gerak berwarna biru muda transparan pada
 * petak yang dapat dicapai dengan AP tersisa.
 * Petak yang hanya dapat dilewati, tetapi tidak dapat
 * ditinggali karena ada kawan di sana, memakai biru
 * yang lebih pucat dan tanpa titik tengah.
 * Overlay ancaman horde berwarna merah bata tipis;
 * ia menunjukkan petak yang dapat dipukul musuh pada
 * giliran berikutnya, bukan petak yang pasti diserang.
 * Jika overlay biru dan merah bertumpuk, hasilnya
 * cenderung ungu kotor — itulah petak berisiko yang
 * tetap mungkin dipilih untuk serangan nekat.
 * Overlay target berwarna kuning pucat hanya muncul
 * pada musuh yang berada dalam jarak senjata saat ini.
 * Target yang terhalang hutan tetap ditampilkan, tetapi
 * dengan garis tepi putus-putus, sebagai isyarat bahwa
 * peluang kena sudah dikurangi oleh penutup.
 * Overlay kemampuan khusus memakai warna toska dan
 * bentuk berlian kecil di tengah petak, supaya pemain
 * tidak mengira petak itu sekadar petak gerak biasa.
 * Untuk kemampuan area, petak pusat berlian penuh,
 * sedangkan petak tepi hanya diberi titik toska kecil.
 *
 * Ring di bawah unit menunjukkan kubu dan keadaan.
 * Ring emas berarti unit pemain yang sedang aktif.
 * Ring putih tipis berarti unit pemain lain yang masih
 * mempunyai AP dan dapat dipilih berikutnya.
 * Ring abu redup berarti unit pemain sudah kehabisan AP;
 * sprite-nya juga sedikit diturunkan saturasinya.
 * Ring merah gelap dipakai untuk horde, sedangkan
 * pemimpin horde mendapat ring ganda agar mudah dilacak
 * di tengah kerumunan sprite yang mirip.
 * Ring yang berdenyut hanya untuk unit yang baru saja
 * menerima kerusakan pada animasi terakhir; denyut itu
 * berhenti sendiri dan tidak mengubah giliran.
 *
 * Bilah HP berada tepat di atas kepala sprite.
 * Hijau berarti sehat, kuning berarti terluka, dan
 * merah berarti satu pukulan lagi mungkin tumbang.
 * Bilah itu tidak pernah memakai angka, karena angka
 * persis tersedia di panel samping saat unit dipilih.
 * Titik AP digambar sebagai lingkaran kecil di kanan
 * bawah sprite; titik penuh berarti AP tersedia,
 * titik kosong berarti AP sudah dibelanjakan.
 * Ikon status kecil di kiri atas sprite menandai
 * efek seperti terbakar, terikat, atau terinspirasi.
 * Jika dua status aktif bersamaan, ikon kedua bergeser
 * ke kanan agar tidak menutupi bilah HP.
 *
 * Urutan gambar mengikuti prinsip painter sederhana:
 * terrain dulu, lalu dekorasi petak, lalu overlay,
 * kemudian bayangan unit, sprite, ring, bilah HP,
 * dan terakhir ikon status serta penanda target.
 * Urutan ini penting saat sprite tinggi tumpang tindih
 * dengan petak di belakangnya; unit baris bawah selalu
 * digambar sesudah unit baris atas.
 *
 * Untuk screenshot scene, panggil renderer dengan
 * keadaan permainan yang sudah stabil, bukan di tengah
 * animasi langkah, lalu tunggu satu frame penuh.
 * Sembunyikan kursor dan panel debug sebelum menangkap,
 * pilih unit aktif agar ring emas terlihat, dan biarkan
 * overlay ancaman menyala bila tujuannya menunjukkan
 * ketegangan taktis, bukan sekadar keindahan papan.
 */
// Ashen Banner — board and unit rendering.
//
// This module paints the 12x10 battlefield in the middle of the stage:
// terrain tiles with their decorations, the tactical overlays that make
// a turn readable (reachable tiles, weapon range, the horde's threat
// wash, blast crosses, hover and cursor), every living unit as a small
// token figure, and the transient combat dressing (projectiles,
// particles, floating damage text) that the rules layer queues up.
//
// It only reads game state. The one export the side panels borrow is
// drawUnitFigure(), which paints a single unit centred on a point so
// the turn-order rail and the unit card can reuse the exact same
// silhouette the board shows — what you see in the rail is what stands
// on the tile.

import {
  BOARD_X, BOARD_Y, TILE, COLS, ROWS, CLASS_OF, tileCenter, inBoard,
} from './config-terrain-and-classes.js';
import {
  activeUnit, reachableTiles, attackTargets, threatTiles,
  specialKind, specialRange, unitAt,
} from './battle-state-and-rules.js';

// ---------------------------------------------------------------- helpers

const tileLeft = (x) => BOARD_X + x * TILE;
const tileTop = (y) => BOARD_Y + y * TILE;

// Small deterministic hash so meadow speckles and stone cracks land in
// the same place every frame (Math.random would make the ground crawl).
function hash2(x, y, salt = 0) {
  let n = (x + 1) * 374761393 + (y + 1) * 668265263 + salt * 2246822519;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

// Corner brackets around a tile — the "this one can be struck" mark.
// `inset` shrinks the bracket box inside the tile, `arm` is how far
// each corner stroke runs along the edge.
function brackets(ctx, x, y, inset, arm) {
  const x0 = tileLeft(x) + inset;
  const y0 = tileTop(y) + inset;
  const x1 = tileLeft(x) + TILE - inset;
  const y1 = tileTop(y) + TILE - inset;
  ctx.beginPath();
  for (const [cx, cy, dx, dy] of [
    [x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1],
  ]) {
    ctx.moveTo(cx + dx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * arm);
  }
  ctx.stroke();
}

const hpFraction = (unit) => Math.max(0, Math.min(1, unit.hp / unit.maxHp));
const hpColour = (f) => (f > 0.55 ? '#6fce62' : f > 0.28 ? '#e8b64c' : '#e04a3a');

// ------------------------------------------------------------ unit figure

// One glyph per class, drawn on the chest so a unit is identifiable
// at rail size (scale ~0.5) without reading its name.
const CLASS_GLYPH = {
  knight: '♞', archer: '➶', mage: '✦', cleric: '✚',
  goblin: '†', orc: '⚒', darkarcher: '➶', cultist: '♨', warlord: '⚑',
};

// Skin / hide tones per class; heroes read warm, the horde reads sickly.
const SKIN = {
  knight: '#e8c39a', archer: '#d9a877', mage: '#e8c39a', cleric: '#c98d5f',
  goblin: '#9ab86a', orc: '#7d9a5c', darkarcher: '#b8a0b0',
  cultist: '#d9a877', warlord: '#8aa86a',
};

// Paint one unit figure centred on (cx, cy). The figure is about
// 46 units tall at scale 1 (it stands inside a 56px tile with room for
// the HP bar below) and bobs gently with `time`; a fresh lunge shoves
// it toward the enemy side and a hit flash whites it out. Facing is
// implied by team: heroes advance east, the horde west.
export function drawUnitFigure(ctx, unit, cx, cy, scale = 1, time = 0) {
  const cls = CLASS_OF(unit);
  if (!cls) return;
  const facing = unit.team === 'hero' ? 1 : -1;
  const bob = Math.sin(time * 3.1 + (unit.id || 0) * 1.7) * 1.6;
  const lunge = unit.lunge > 0 ? Math.min(1, unit.lunge / 0.22) * 7 : 0;
  const big = unit.cls === 'warlord' ? 1.22 : unit.cls === 'orc' ? 1.1 : 1;

  ctx.save();
  ctx.translate(cx + facing * lunge * scale, cy + bob * scale);
  ctx.scale(scale * big, scale * big);

  // Ground token: a dark disc ringed in team colour. This is the
  // primary friend/foe read, so it stays visible under every cloak.
  ellipse(ctx, 0, 17, 17, 6.5);
  ctx.fillStyle = 'rgba(10,12,16,0.55)';
  ctx.fill();
  ctx.strokeStyle = unit.team === 'hero' ? '#5aa2e6' : '#e65a4e';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ellipse(ctx, 0, 17, 12.5, 4.4);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Cloak / torso: a tapered shape in class colour with a darker hem,
  // wide enough to carry the glyph.
  ctx.beginPath();
  ctx.moveTo(-10, 16);
  ctx.quadraticCurveTo(-11, -2, -6.5, -9);
  ctx.lineTo(6.5, -9);
  ctx.quadraticCurveTo(11, -2, 10, 16);
  ctx.closePath();
  ctx.fillStyle = cls.color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-10, 16);
  ctx.quadraticCurveTo(0, 11.5, 10, 16);
  ctx.lineTo(10, 12.5);
  ctx.quadraticCurveTo(0, 8.5, -10, 12.5);
  ctx.closePath();
  ctx.fillStyle = cls.dark;
  ctx.fill();

  // Belt sash across the torso, angled toward the facing side.
  ctx.strokeStyle = cls.dark;
  ctx.lineWidth = 3;
  line(ctx, -7, 6, 7, 1);

  // Head, with hood / helm / horns depending on class.
  circle(ctx, 0, -15, 7);
  ctx.fillStyle = SKIN[unit.cls] || '#e8c39a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Eyes: two dark dots shifted toward the facing side.
  ctx.fillStyle = '#1c1410';
  circle(ctx, facing * 2.6 - 2.2, -15, 1.05); ctx.fill();
  circle(ctx, facing * 2.6 + 2.2, -15, 1.05); ctx.fill();

  if (unit.cls === 'knight') {
    // Steel helm dome + plume.
    ctx.beginPath();
    ctx.arc(0, -16, 7.4, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = '#c8ccd4';
    ctx.fill();
    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-1, -23);
    ctx.quadraticCurveTo(-facing * 8, -27, -facing * 10, -19);
    ctx.quadraticCurveTo(-facing * 4, -21, 1, -22);
    ctx.closePath();
    ctx.fillStyle = '#c23b2e';
    ctx.fill();
  } else if (unit.cls === 'mage' || unit.cls === 'cultist' || unit.cls === 'darkarcher') {
    // Pointed hood in the dark class colour.
    ctx.beginPath();
    ctx.moveTo(-8, -12);
    ctx.quadraticCurveTo(-6, -24, facing * 3, -29);
    ctx.quadraticCurveTo(7, -22, 8, -12);
    ctx.quadraticCurveTo(0, -17, -8, -12);
    ctx.closePath();
    ctx.fillStyle = cls.dark;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  } else if (unit.cls === 'goblin') {
    // Long pointed ears.
    ctx.fillStyle = SKIN.goblin;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 5, -18);
      ctx.lineTo(side * 14, -22);
      ctx.lineTo(side * 6, -12);
      ctx.closePath();
      ctx.fill();
    }
    // Ragged topknot.
    ctx.strokeStyle = '#3a2c1c';
    ctx.lineWidth = 2;
    line(ctx, 0, -21, -2, -26);
    line(ctx, 1, -21, 3, -25);
  } else if (unit.cls === 'warlord' || unit.cls === 'orc') {
    // Horned helm: the bigger the horns, the bigger the problem.
    const reach = unit.cls === 'warlord' ? 15 : 11;
    ctx.strokeStyle = '#e6ddc8';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 5, -19);
      ctx.quadraticCurveTo(side * reach, -24, side * (reach + 1), -15);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(0, -16.5, 7.2, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = '#4a4038';
    ctx.fill();
  } else if (unit.cls === 'cleric') {
    // Circlet with a sun disc.
    ctx.strokeStyle = '#e8b64c';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, -16, 7.2, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    circle(ctx, 0, -23.5, 2.6);
    ctx.fillStyle = '#ffd76a';
    ctx.fill();
  } else {
    // Archer: simple cap + hair tail.
    ctx.beginPath();
    ctx.arc(0, -16, 7.3, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = cls.dark;
    ctx.fill();
    ctx.strokeStyle = '#5a3d22';
    ctx.lineWidth = 2.4;
    line(ctx, -facing * 6, -17, -facing * 9, -8);
  }

  drawWeapon(ctx, unit, cls, facing);

  // Class glyph on the chest, dark on the class colour.
  ctx.fillStyle = 'rgba(20,14,8,0.78)';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(CLASS_GLYPH[unit.cls] || '?', 0, -1);
  ctx.textBaseline = 'alphabetic';

  // Hit flash: a white silhouette wash that decays with unit.flash.
  if (unit.flash > 0) {
    ctx.globalAlpha = Math.min(0.75, unit.flash * 2.6);
    ellipse(ctx, 0, -4, 13, 24);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

// The held weapon, drawn on the facing side so silhouettes differ by
// job: sword-and-shield, bow, staff, mace, dagger, axe, flame brand.
function drawWeapon(ctx, unit, cls, facing) {
  const hx = facing * 11; // hand position
  ctx.lineCap = 'round';
  switch (unit.cls) {
    case 'knight': {
      // Shield on the off side, sword raised on the facing side.
      ctx.beginPath();
      ctx.moveTo(-facing * 9, -6);
      ctx.lineTo(-facing * 17, -4);
      ctx.lineTo(-facing * 16, 8);
      ctx.quadraticCurveTo(-facing * 13, 13, -facing * 9, 10);
      ctx.closePath();
      ctx.fillStyle = '#8a93a4';
      ctx.fill();
      ctx.strokeStyle = '#e8b64c';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.strokeStyle = '#dfe5ee';
      ctx.lineWidth = 2.6;
      line(ctx, hx, 2, hx + facing * 5, -13);
      ctx.strokeStyle = '#e8b64c';
      ctx.lineWidth = 2;
      line(ctx, hx - facing * 3, -2, hx + facing * 3, -4);
      break;
    }
    case 'archer':
    case 'darkarcher': {
      // Bow: an arc opening toward the enemy, string pulled taut.
      ctx.strokeStyle = '#6e4a26';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(hx - facing * 2, -4, 13, -Math.PI * 0.42, Math.PI * 0.42, facing < 0);
      ctx.stroke();
      const topX = hx - facing * 2 + Math.cos(-Math.PI * 0.42) * 13 * facing;
      const botX = hx - facing * 2 + Math.cos(Math.PI * 0.42) * 13 * facing;
      ctx.strokeStyle = 'rgba(240,235,220,0.85)';
      ctx.lineWidth = 1;
      line(ctx, topX, -4 - 11.3, botX, -4 + 11.3);
      // Nocked arrow pointing at the foe.
      ctx.strokeStyle = '#e8dcc0';
      ctx.lineWidth = 1.6;
      line(ctx, hx - facing * 4, -4, hx + facing * 9, -4);
      ctx.fillStyle = '#dfe5ee';
      ctx.beginPath();
      ctx.moveTo(hx + facing * 13, -4);
      ctx.lineTo(hx + facing * 8, -6.4);
      ctx.lineTo(hx + facing * 8, -1.6);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'mage':
    case 'cultist': {
      // Staff with a burning orb; cultists get a meaner flame.
      ctx.strokeStyle = '#5a3d22';
      ctx.lineWidth = 2.6;
      line(ctx, hx, 14, hx + facing * 2, -16);
      const orbX = hx + facing * 2.4;
      const glow = ctx.createRadialGradient(orbX, -19, 1, orbX, -19, 10);
      glow.addColorStop(0, 'rgba(255,214,120,0.95)');
      glow.addColorStop(0.45, 'rgba(255,140,50,0.75)');
      glow.addColorStop(1, 'rgba(255,90,30,0)');
      circle(ctx, orbX, -19, 10);
      ctx.fillStyle = glow;
      ctx.fill();
      circle(ctx, orbX, -19, 3.4);
      ctx.fillStyle = '#ffe9a8';
      ctx.fill();
      break;
    }
    case 'cleric': {
      // Mace with a sun head.
      ctx.strokeStyle = '#6e4a26';
      ctx.lineWidth = 2.6;
      line(ctx, hx, 8, hx + facing * 4, -8);
      circle(ctx, hx + facing * 5, -11, 4.6);
      ctx.fillStyle = '#e8b64c';
      ctx.fill();
      ctx.strokeStyle = '#9a7f3a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      break;
    }
    case 'goblin': {
      // Short venom dagger, held low.
      ctx.strokeStyle = '#dfe5ee';
      ctx.lineWidth = 2.2;
      line(ctx, hx, 4, hx + facing * 8, -2);
      circle(ctx, hx + facing * 9, -2.6, 1.7);
      ctx.fillStyle = '#8aff6a';
      ctx.fill();
      break;
    }
    case 'orc':
    case 'warlord': {
      // Broad axe; the warlord's is banner-red and oversized.
      ctx.strokeStyle = '#5a3d22';
      ctx.lineWidth = 3;
      line(ctx, hx, 10, hx + facing * 4, -14);
      ctx.beginPath();
      ctx.moveTo(hx + facing * 4, -16);
      ctx.quadraticCurveTo(hx + facing * 15, -13, hx + facing * 13, -3);
      ctx.quadraticCurveTo(hx + facing * 8, -7, hx + facing * 4, -6);
      ctx.closePath();
      ctx.fillStyle = unit.cls === 'warlord' ? '#c23b2e' : '#9aa4b2';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      break;
    }
    default:
      break;
  }
  ctx.lineCap = 'butt';
  void cls;
}

// ------------------------------------------------------------ terrain art

// Base fill per terrain char. Meadow alternates the map theme's two
// ground tones in a checker; special terrain gets its own material
// colour so the tactical geography reads before any decoration.
function tileBase(ctx, g, x, y, ch) {
  const theme = g.map.theme || {};
  let fill;
  switch (ch) {
    case 'f': fill = (x + y) % 2 ? '#2f4a2e' : '#355434'; break;
    case 'h': fill = (x + y) % 2 ? '#7a6a4a' : '#84744f'; break;
    case 'w': fill = '#2a5a7a'; break;
    case 'b': fill = '#6e5638'; break;
    case '#': fill = '#4c4c58'; break;
    case 'e': fill = '#3a2a26'; break;
    case 's': fill = (x + y) % 2 ? '#5c6650' : '#646f57'; break;
    case 'g': fill = (x + y) % 2 ? '#5e5248' : '#665a4e'; break;
    default: fill = (x + y) % 2 ? (theme.groundAlt || '#46663f') : (theme.ground || '#3d5a3a');
  }
  ctx.fillStyle = fill;
  ctx.fillRect(tileLeft(x), tileTop(y), TILE, TILE);
}

// One pine: trunk, three stacked canopy triangles, ember-lit rim on
// the east side so the forest feels like the Emberwood, not a park.
function pine(ctx, cx, baseY, s) {
  ctx.fillStyle = '#4a3220';
  ctx.fillRect(cx - 1.6 * s, baseY - 6 * s, 3.2 * s, 6 * s);
  const layers = [[13, 0], [10, 9], [6.5, 17]];
  for (const [halfW, lift] of layers) {
    ctx.beginPath();
    ctx.moveTo(cx - halfW * s, baseY - (4 + lift) * s);
    ctx.lineTo(cx, baseY - (17 + lift) * s);
    ctx.lineTo(cx + halfW * s, baseY - (4 + lift) * s);
    ctx.closePath();
    ctx.fillStyle = lift === 17 ? '#3f7040' : '#2e5a34';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,150,70,0.35)';
    ctx.lineWidth = 1;
    line(ctx, cx, baseY - (17 + lift) * s, cx + halfW * s, baseY - (4 + lift) * s);
  }
}

function decorateTile(ctx, g, x, y, ch) {
  const x0 = tileLeft(x);
  const y0 = tileTop(y);
  const c = tileCenter(x, y);
  const t = g.time || 0;

  switch (ch) {
    case '.': {
      // Meadow: grass tufts and the odd pale stone, hash-placed.
      ctx.strokeStyle = 'rgba(190,230,160,0.35)';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 4; i++) {
        const gx = x0 + 8 + hash2(x, y, i) * (TILE - 16);
        const gy = y0 + 10 + hash2(y, x, i + 9) * (TILE - 18);
        line(ctx, gx, gy, gx - 2, gy - 5);
        line(ctx, gx + 2, gy, gx + 3.5, gy - 5.5);
      }
      if (hash2(x, y, 31) > 0.72) {
        ellipse(ctx, x0 + 14 + hash2(x, y, 32) * 28, y0 + 38, 5, 3);
        ctx.fillStyle = 'rgba(200,200,190,0.35)';
        ctx.fill();
      }
      break;
    }
    case 'f': {
      // Emberwood: three pines, offset per tile so the wood is ragged.
      const jx = (hash2(x, y, 3) - 0.5) * 8;
      pine(ctx, c.x - 14 + jx, y0 + TILE - 8, 0.92);
      pine(ctx, c.x + 13 - jx, y0 + TILE - 6, 1.05);
      pine(ctx, c.x + jx, y0 + TILE - 16, 0.78);
      // Fallen ember leaves at the roots.
      ctx.fillStyle = 'rgba(255,150,70,0.5)';
      for (let i = 0; i < 3; i++) {
        circle(ctx, x0 + 10 + hash2(x, y, 40 + i) * 36, y0 + TILE - 6 - hash2(y, x, 40 + i) * 8, 1.6);
        ctx.fill();
      }
      break;
    }
    case 'h': {
      // High ground: a stepped mound with contour arcs and a cairn.
      ctx.fillStyle = 'rgba(255,240,200,0.16)';
      ellipse(ctx, c.x, c.y + 12, 24, 13);
      ctx.fill();
      ellipse(ctx, c.x, c.y + 7, 17, 9.5);
      ctx.fillStyle = 'rgba(255,240,200,0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,45,25,0.55)';
      ctx.lineWidth = 1.4;
      for (const r of [21, 14]) {
        ctx.beginPath();
        ctx.ellipse(c.x, c.y + 11, r, r * 0.5, 0, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
      }
      // Cairn stones at the summit.
      ctx.fillStyle = '#8d8578';
      ellipse(ctx, c.x, c.y - 3, 6, 3.4); ctx.fill();
      ellipse(ctx, c.x, c.y - 7.5, 4.2, 2.6); ctx.fill();
      ellipse(ctx, c.x, c.y - 11, 2.6, 1.9); ctx.fill();
      break;
    }
    case 'w': {
      // River: depth gradient plus drifting wave strokes. The phase
      // comes from g.time so the water moves even in staged shots.
      const grad = ctx.createLinearGradient(x0, y0, x0 + TILE, y0);
      grad.addColorStop(0, '#24506e');
      grad.addColorStop(0.5, '#2f6a8f');
      grad.addColorStop(1, '#24506e');
      ctx.fillStyle = grad;
      ctx.fillRect(x0, y0, TILE, TILE);
      ctx.strokeStyle = 'rgba(190,230,255,0.55)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const wy = y0 + 12 + i * 17 + Math.sin(t * 1.7 + x * 1.3 + y + i * 2.1) * 2.4;
        const wx = x0 + 8 + ((hash2(x, y, 50 + i) * 22 + t * 9) % 26);
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.quadraticCurveTo(wx + 6, wy - 3.4, wx + 12, wy);
        ctx.quadraticCurveTo(wx + 18, wy + 3.4, wx + 24, wy);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
      break;
    }
    case 'b': {
      // Bridge: horizontal planks over the river, rails north/south.
      ctx.fillStyle = '#2a5a7a';
      ctx.fillRect(x0, y0, TILE, 7);
      ctx.fillRect(x0, y0 + TILE - 7, TILE, 7);
      for (let i = 0; i < 5; i++) {
        const px = x0 + 3 + i * 11;
        ctx.fillStyle = i % 2 ? '#8a6c44' : '#7d6240';
        ctx.fillRect(px, y0 + 6, 9.5, TILE - 12);
        ctx.strokeStyle = 'rgba(40,26,14,0.6)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px, y0 + 6, 9.5, TILE - 12);
      }
      ctx.fillStyle = '#5a4028';
      ctx.fillRect(x0, y0 + 4, TILE, 4.5);
      ctx.fillRect(x0, y0 + TILE - 8.5, TILE, 4.5);
      for (const px of [x0 + 6, c.x, x0 + TILE - 6]) {
        circle(ctx, px, y0 + 6.2, 2.6); ctx.fillStyle = '#4a3220'; ctx.fill();
        circle(ctx, px, y0 + TILE - 6.2, 2.6); ctx.fill();
      }
      break;
    }
    case '#': {
      // Ruin wall: coursed stone blocks, a broken top edge, moss.
      const rows = 4;
      for (let r = 0; r < rows; r++) {
        const by = y0 + 4 + r * 13;
        const offset = r % 2 ? -13 : 0;
        for (let bx = x0 + offset; bx < x0 + TILE; bx += 26) {
          const shade = 0.9 + hash2(x + bx, y + r, 60) * 0.25;
          ctx.fillStyle = `rgb(${Math.round(104 * shade)},${Math.round(104 * shade)},${Math.round(118 * shade)})`;
          ctx.fillRect(Math.max(x0 + 2, bx + 1), by, Math.min(24, x0 + TILE - bx - 3), 11.5);
        }
      }
      ctx.strokeStyle = 'rgba(20,20,28,0.65)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x0 + 2, y0 + 3, TILE - 4, TILE - 6);
      // Cracks + moss in the joints.
      ctx.strokeStyle = 'rgba(25,25,32,0.7)';
      line(ctx, c.x - 8, y0 + 8, c.x - 3, y0 + 22);
      line(ctx, c.x - 3, y0 + 22, c.x - 9, y0 + 34);
      ctx.fillStyle = 'rgba(110,160,90,0.5)';
      ellipse(ctx, x0 + 12, y0 + TILE - 9, 8, 3.4); ctx.fill();
      ellipse(ctx, x0 + TILE - 14, y0 + 12, 6.5, 3); ctx.fill();
      break;
    }
    case 'e': {
      // Ember vent: cracked black crust, glowing fissures that
      // breathe with time, sparks drifting up.
      const pulse = 0.65 + Math.sin(t * 2.6 + x * 2.2 + y * 1.4) * 0.35;
      const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, 27);
      glow.addColorStop(0, `rgba(255,170,60,${0.75 * pulse})`);
      glow.addColorStop(0.55, `rgba(230,90,30,${0.42 * pulse})`);
      glow.addColorStop(1, 'rgba(180,50,20,0)');
      circle(ctx, c.x, c.y, 27);
      ctx.fillStyle = glow;
      ctx.fill();
      ctx.strokeStyle = `rgba(255,190,90,${0.55 + 0.4 * pulse})`;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      line(ctx, x0 + 8, c.y + 10, c.x - 4, c.y - 2);
      line(ctx, c.x - 4, c.y - 2, c.x + 8, c.y + 6);
      line(ctx, c.x + 8, c.y + 6, x0 + TILE - 7, c.y - 6);
      line(ctx, c.x - 2, c.y - 2, c.x + 3, y0 + 9);
      ctx.lineCap = 'butt';
      ctx.fillStyle = '#ffd76a';
      for (let i = 0; i < 4; i++) {
        const rise = ((t * 14 + hash2(x, y, 70 + i) * 40) % 34);
        circle(ctx, c.x - 12 + hash2(y, x, 70 + i) * 24, c.y + 12 - rise, 1.5);
        ctx.globalAlpha = 1 - rise / 40;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      // Charred rim stones.
      ctx.fillStyle = '#241c1a';
      ellipse(ctx, x0 + 11, y0 + 11, 6, 4); ctx.fill();
      ellipse(ctx, x0 + TILE - 10, y0 + TILE - 10, 7, 4.4); ctx.fill();
      break;
    }
    case 's': {
      // Wayside shrine: stone circle, a little roofed niche, warm
      // candle glow — the healing tile should look like sanctuary.
      ctx.strokeStyle = 'rgba(240,230,200,0.5)';
      ctx.lineWidth = 1.6;
      ellipse(ctx, c.x, c.y + 13, 21, 8.5);
      ctx.stroke();
      ctx.fillStyle = '#9a958a';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        ellipse(ctx, c.x + Math.cos(a) * 20, c.y + 13 + Math.sin(a) * 8, 3.4, 2.4);
        ctx.fill();
      }
      // Niche: two pillars, lintel, pitched cap.
      ctx.fillStyle = '#b0aa9c';
      ctx.fillRect(c.x - 11, c.y - 12, 5, 24);
      ctx.fillRect(c.x + 6, c.y - 12, 5, 24);
      ctx.fillRect(c.x - 14, c.y - 16, 28, 5);
      ctx.beginPath();
      ctx.moveTo(c.x - 16, c.y - 16);
      ctx.lineTo(c.x, c.y - 25);
      ctx.lineTo(c.x + 16, c.y - 16);
      ctx.closePath();
      ctx.fillStyle = '#7a5a44';
      ctx.fill();
      // Candle flame inside.
      const flicker = Math.sin(t * 7 + x * 3) * 1.1;
      const glow = ctx.createRadialGradient(c.x, c.y, 1, c.x, c.y, 13);
      glow.addColorStop(0, 'rgba(255,220,150,0.9)');
      glow.addColorStop(1, 'rgba(255,180,80,0)');
      circle(ctx, c.x, c.y, 13);
      ctx.fillStyle = glow;
      ctx.fill();
      ellipse(ctx, c.x + flicker * 0.4, c.y - 1, 2.2, 3.8);
      ctx.fillStyle = '#ffe9a8';
      ctx.fill();
      break;
    }
    case 'g': {
      // Gate stones: dressed paving, corner pillars, a carved rune
      // diamond — fortified ground, and it should look the part.
      ctx.strokeStyle = 'rgba(30,24,18,0.55)';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(x0 + 5, y0 + 5, TILE - 10, TILE - 10);
      line(ctx, c.x, y0 + 5, c.x, y0 + TILE - 5);
      line(ctx, x0 + 5, c.y, x0 + TILE - 5, c.y);
      ctx.fillStyle = '#7d7264';
      for (const [px, py] of [[x0 + 7, y0 + 7], [x0 + TILE - 7, y0 + 7], [x0 + 7, y0 + TILE - 7], [x0 + TILE - 7, y0 + TILE - 7]]) {
        ctx.fillRect(px - 3.4, py - 3.4, 6.8, 6.8);
        ctx.strokeStyle = 'rgba(30,24,18,0.6)';
        ctx.strokeRect(px - 3.4, py - 3.4, 6.8, 6.8);
      }
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - 10);
      ctx.lineTo(c.x + 8, c.y);
      ctx.lineTo(c.x, c.y + 10);
      ctx.lineTo(c.x - 8, c.y);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(232,182,76,0.75)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      circle(ctx, c.x, c.y, 2.2);
      ctx.fillStyle = 'rgba(232,182,76,0.85)';
      ctx.fill();
      break;
    }
    default:
      break;
  }
}

// --------------------------------------------------------- tactical paint

function washTile(ctx, x, y, fill, inset = 1.5) {
  ctx.fillStyle = fill;
  ctx.fillRect(tileLeft(x) + inset, tileTop(y) + inset, TILE - inset * 2, TILE - inset * 2);
}

// Would standing on (x, y) leave this unit with a legal shot? Used
// for the gold ⚔ "keeps a shot" markers on reachable tiles — the
// single most useful piece of move planning the board can offer.
function keepsShot(g, unit, x, y) {
  return g.units.some((foe) => foe.alive && foe.team !== unit.team &&
    Math.abs(foe.x - x) + Math.abs(foe.y - y) >= unit.minR &&
    Math.abs(foe.x - x) + Math.abs(foe.y - y) <= unit.maxR);
}

// All the coloured information layered over the terrain, in the order
// a player reads it: danger first (threat wash), then the current
// action's legal tiles, then target brackets, then hover/cursor.
function drawOverlays(ctx, g) {
  const active = activeUnit(g);
  const heroActing = g.screen === 'battle' && active && active.team === 'hero';
  const pulse = 0.72 + Math.sin((g.time || 0) * 4.2) * 0.28;

  // Horde threat wash (T): every tile a foe could strike next turn.
  // Drawn under the action highlights so both can show at once, with
  // small corner ticks so it survives under a blue reachable tile.
  if (g.showThreat && g.screen === 'battle') {
    for (const key of threatTiles(g)) {
      const [x, y] = key.split(',').map(Number);
      washTile(ctx, x, y, 'rgba(220,60,45,0.20)');
      ctx.strokeStyle = 'rgba(255,110,90,0.55)';
      ctx.lineWidth = 1.6;
      brackets(ctx, x, y, 3, 7);
    }
  }

  if (heroActing && g.mode === 'move') {
    const reach = reachableTiles(g, active);
    for (const node of reach.values()) {
      if (node.x === active.x && node.y === active.y) continue;
      washTile(ctx, node.x, node.y, 'rgba(70,140,235,0.34)');
      const c = tileCenter(node.x, node.y);
      circle(ctx, c.x, c.y, 3.2);
      ctx.fillStyle = 'rgba(210,232,255,0.9)';
      ctx.fill();
      if (keepsShot(g, active, node.x, node.y)) {
        ctx.fillStyle = '#ffd76a';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('⚔', tileLeft(node.x) + TILE - 4, tileTop(node.y) + 15);
      }
    }
    // Dotted path preview to the hovered reachable tile.
    const target = g.hover && reach.get(`${g.hover.x},${g.hover.y}`);
    if (target && target.path.length) {
      ctx.strokeStyle = 'rgba(255,233,168,0.95)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.setLineDash([0.1, 8]);
      ctx.beginPath();
      const start = tileCenter(active.x, active.y);
      ctx.moveTo(start.x, start.y);
      for (const step of target.path) {
        const c = tileCenter(step.x, step.y);
        ctx.lineTo(c.x, c.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = 'butt';
    }
  }

  if (heroActing && g.mode === 'attack') {
    // Weapon-range diamond in red, strikeable foes bracketed.
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < ROWS; y++) {
        const d = Math.abs(x - active.x) + Math.abs(y - active.y);
        if (d >= active.minR && d <= active.maxR) {
          washTile(ctx, x, y, 'rgba(225,70,55,0.26)');
        }
      }
    }
    ctx.strokeStyle = `rgba(255,120,90,${pulse})`;
    ctx.lineWidth = 3;
    for (const foe of attackTargets(g, active)) brackets(ctx, foe.x, foe.y, 4, 13);
  }

  if (heroActing && g.mode === 'special') {
    const kind = specialKind(active);
    const [lo, hi] = specialRange(active);
    if (kind === 'tile') {
      // Legal blast centres in violet; the hovered cross in fire.
      for (let x = 0; x < COLS; x++) {
        for (let y = 0; y < ROWS; y++) {
          const d = Math.abs(x - active.x) + Math.abs(y - active.y);
          if (d >= lo && d <= hi) washTile(ctx, x, y, 'rgba(180,120,232,0.28)');
        }
      }
      if (g.hover) {
        const d = Math.abs(g.hover.x - active.x) + Math.abs(g.hover.y - active.y);
        const legal = d >= lo && d <= hi;
        for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = g.hover.x + dx;
          const y = g.hover.y + dy;
          if (!inBoard(x, y)) continue;
          washTile(ctx, x, y, legal ? 'rgba(255,140,50,0.48)' : 'rgba(120,120,130,0.35)', 2.5);
          const victim = unitAt(g, x, y);
          if (legal && victim && victim.team === 'enemy') {
            ctx.strokeStyle = `rgba(255,200,90,${pulse})`;
            ctx.lineWidth = 3;
            brackets(ctx, x, y, 4, 13);
          }
        }
      }
    } else if (kind === 'ally' || kind === 'enemy') {
      // Mend targets glow green, hex/venom targets burn orange.
      const wantTeam = kind === 'ally' ? active.team : (active.team === 'hero' ? 'enemy' : 'hero');
      for (const u of g.units) {
        if (!u.alive || u.team !== wantTeam) continue;
        const d = Math.abs(u.x - active.x) + Math.abs(u.y - active.y);
        if (d < lo || d > hi) continue;
        if (kind === 'ally' && u.hp >= u.maxHp) continue;
        washTile(ctx, u.x, u.y, kind === 'ally' ? 'rgba(90,220,130,0.30)' : 'rgba(255,140,50,0.32)');
        ctx.strokeStyle = kind === 'ally' ? `rgba(140,255,170,${pulse})` : `rgba(255,190,90,${pulse})`;
        ctx.lineWidth = 3;
        brackets(ctx, u.x, u.y, 4, 13);
      }
    } else {
      // Self special (Shield Wall / whirl): the unit and its ring.
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = active.x + dx;
        const y = active.y + dy;
        if (inBoard(x, y)) washTile(ctx, x, y, 'rgba(120,180,255,0.30)');
      }
    }
  }

  // Active unit: pulsing gold ring on its tile, whatever the mode.
  if (active && active.alive && g.screen === 'battle') {
    const c = tileCenter(active.x, active.y);
    ellipse(ctx, c.x, c.y + 17, 23 + pulse * 2.5, 9 + pulse);
    ctx.strokeStyle = `rgba(255,215,106,${0.55 + pulse * 0.4})`;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }

  // Keyboard cursor (gold corners) under the mouse hover (white box),
  // so both input schemes stay legible when they disagree.
  if (g.cursor && g.screen === 'battle') {
    ctx.strokeStyle = 'rgba(255,215,106,0.85)';
    ctx.lineWidth = 2.2;
    brackets(ctx, g.cursor.x, g.cursor.y, 2, 11);
  }
  if (g.hover && g.screen === 'battle') {
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 2;
    ctx.strokeRect(tileLeft(g.hover.x) + 1.5, tileTop(g.hover.y) + 1.5, TILE - 3, TILE - 3);
  }
}

// -------------------------------------------------------------- unit paint

// HP bar + status pips for one unit standing on the board. The bar
// sits under the token; status glyphs float above the head; a unit
// one solid hit from falling gets a warning-red ring.
function drawUnitVitals(ctx, g, unit) {
  const cx = unit.px;
  const baseY = unit.py + 21;
  const f = hpFraction(unit);

  if (f <= 0.28 && unit.alive) {
    const pulse = 0.6 + Math.sin((g.time || 0) * 5 + unit.id) * 0.4;
    ellipse(ctx, cx, unit.py + 17, 20.5, 8);
    ctx.strokeStyle = `rgba(255,70,50,${pulse})`;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  // Bar trough, fill, and the numeric HP so nobody has to squint.
  const w = 42;
  const h = 7;
  ctx.fillStyle = 'rgba(8,10,14,0.78)';
  ctx.beginPath();
  ctx.roundRect(cx - w / 2 - 1, baseY - 1, w + 2, h + 2, 3.5);
  ctx.fill();
  if (f > 0) {
    ctx.fillStyle = hpColour(f);
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, baseY, Math.max(4, w * f), h, 3);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 8.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${unit.hp}`, cx, baseY + 6.2);

  // Status glyphs above the head: burning, guarded, braced, and the
  // special cooldown counting down. Only what is true gets drawn.
  const marks = [];
  if (unit.burn > 0) marks.push('🔥');
  if (unit.guard) marks.push('🛡');
  if (unit.braced) marks.push('⌃');
  if (unit.cd > 0) marks.push(`✦${unit.cd}`);
  if (marks.length) {
    ctx.font = '11px system-ui, sans-serif';
    const label = marks.join(' ');
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(8,10,14,0.62)';
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2 - 4, unit.py - 44, tw + 8, 15, 7);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(label, cx, unit.py - 32.5);
  }

  // Action-point pips for whoever is acting: two gold dots that
  // empty as actions are spent.
  if (unit.id === g.activeId && g.screen === 'battle') {
    for (let i = 0; i < 2; i++) {
      circle(ctx, cx - 7 + i * 14, unit.py - 50, 4);
      ctx.fillStyle = i < unit.ap ? '#ffd76a' : 'rgba(255,255,255,0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

function drawUnits(ctx, g) {
  // Painter's order by pixel row so a unit stepping south overlaps
  // the one behind it, never the other way round.
  const standing = g.units.filter((u) => u.alive).sort((a, b) => a.py - b.py);
  for (const unit of standing) {
    // Soft contact shadow, wider than the token disc.
    ellipse(ctx, unit.px, unit.py + 19, 21, 7.5);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fill();
    drawUnitFigure(ctx, unit, unit.px, unit.py, 1, g.time || 0);
    drawUnitVitals(ctx, g, unit);
  }
}

// ------------------------------------------------------------ combat fx

function drawProjectiles(ctx, g) {
  for (const p of g.projectiles || []) {
    const t = Math.max(0, Math.min(1, p.t));
    const x = p.x + (p.tx - p.x) * t;
    // Parabolic arc: ranged shots lob, they do not slide.
    const y = p.y + (p.ty - p.y) * t - Math.sin(t * Math.PI) * 34;
    if (p.kind === 'fire') {
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 15);
      glow.addColorStop(0, 'rgba(255,230,160,0.95)');
      glow.addColorStop(0.5, 'rgba(255,140,50,0.7)');
      glow.addColorStop(1, 'rgba(255,90,30,0)');
      circle(ctx, x, y, 15);
      ctx.fillStyle = glow;
      ctx.fill();
      circle(ctx, x, y, 4);
      ctx.fillStyle = '#fff3c8';
      ctx.fill();
    } else {
      // Arrow aligned to its velocity, fletching at the tail.
      const vx = p.tx - p.x;
      const vy = (p.ty - p.y) - Math.cos(t * Math.PI) * Math.PI * 34;
      const angle = Math.atan2(vy, vx);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeStyle = '#f2e3b3';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      line(ctx, -11, 0, 9, 0);
      ctx.fillStyle = '#dfe5ee';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(8, -3);
      ctx.lineTo(8, 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#c65b4e';
      ctx.lineWidth = 2;
      line(ctx, -11, 0, -15, -3.6);
      line(ctx, -11, 0, -15, 3.6);
      ctx.restore();
      ctx.lineCap = 'butt';
    }
  }
}

function drawParticlesAndFloaters(ctx, g) {
  for (const p of g.particles || []) {
    const lifeLeft = Math.max(0, 1 - p.t / p.life);
    ctx.globalAlpha = lifeLeft;
    circle(ctx, p.x, p.y, p.size * (0.5 + lifeLeft * 0.5));
    ctx.fillStyle = p.color;
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Floating combat text: bold, dark-outlined, fading as it rises.
  ctx.textAlign = 'center';
  for (const f of g.floaters || []) {
    const alpha = Math.max(0, 1 - f.t / 1.15);
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 16px Georgia, serif';
    ctx.strokeStyle = 'rgba(10,8,6,0.85)';
    ctx.lineWidth = 3.4;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ board

// The whole battlefield: framed slab, terrain, overlays, units, fx.
// Coordinate letters/numbers sit in the frame so log lines and
// forecasts could name a tile if they ever wanted to.
export function drawBoard(ctx, g) {
  const bw = COLS * TILE;
  const bh = ROWS * TILE;

  // Slab: drop shadow, dark frame, theme-accent inner edge.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(BOARD_X - 9, BOARD_Y - 5, bw + 18, bh + 20, 14);
  ctx.fill();
  ctx.fillStyle = '#141a21';
  ctx.beginPath();
  ctx.roundRect(BOARD_X - 11, BOARD_Y - 11, bw + 22, bh + 22, 14);
  ctx.fill();
  ctx.strokeStyle = (g.map.theme && g.map.theme.accent) || '#e8b64c';
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Coordinate labels in the frame.
  ctx.fillStyle = 'rgba(216,210,196,0.55)';
  ctx.font = 'bold 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let x = 0; x < COLS; x++) {
    ctx.fillText(String.fromCharCode(65 + x), tileLeft(x) + TILE / 2, BOARD_Y - 3.5);
  }
  ctx.textAlign = 'right';
  for (let y = 0; y < ROWS; y++) {
    ctx.fillText(String(y + 1), BOARD_X - 3.5, tileTop(y) + TILE / 2 + 3.5);
  }
  ctx.textAlign = 'left';

  // Terrain, clipped to the grid so decorations cannot spill.
  ctx.save();
  ctx.beginPath();
  ctx.rect(BOARD_X, BOARD_Y, bw, bh);
  ctx.clip();
  for (let y = 0; y < ROWS; y++) {
    const row = g.map.terrain[y] || '';
    for (let x = 0; x < COLS; x++) {
      const ch = row[x] || '.';
      tileBase(ctx, g, x, y, ch);
      decorateTile(ctx, g, x, y, ch);
    }
  }

  // Grid lines: faint dark seams, stronger every tile edge is noise.
  ctx.strokeStyle = 'rgba(10,12,16,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 1; x < COLS; x++) {
    ctx.moveTo(tileLeft(x) + 0.5, BOARD_Y);
    ctx.lineTo(tileLeft(x) + 0.5, BOARD_Y + bh);
  }
  for (let y = 1; y < ROWS; y++) {
    ctx.moveTo(BOARD_X, tileTop(y) + 0.5);
    ctx.lineTo(BOARD_X + bw, tileTop(y) + 0.5);
  }
  ctx.stroke();

  drawOverlays(ctx, g);
  drawUnits(ctx, g);
  drawProjectiles(ctx, g);
  drawParticlesAndFloaters(ctx, g);

  // Inner vignette so the eye settles on the middle of the field.
  const vignette = ctx.createRadialGradient(
    BOARD_X + bw / 2, BOARD_Y + bh / 2, bh * 0.42,
    BOARD_X + bw / 2, BOARD_Y + bh / 2, bh * 0.86,
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.20)');
  ctx.fillStyle = vignette;
  ctx.fillRect(BOARD_X, BOARD_Y, bw, bh);
  ctx.restore();
}
