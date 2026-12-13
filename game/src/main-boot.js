// Boot: size the canvas, run the frame loop, pace the enemy AI one
// readable action at a time, and wire the modules together.
// ?seed=N makes a campaign reproducible; ?shot=NAME stages a screenshot.

import { W, H } from './config-terrain-and-classes.js';
import { makeRng, clamp } from './seeded-random.js';
import { activeUnit, createGame, startCampaign, updateEffects } from './battle-state-and-rules.js';
import { aiStep } from './enemy-ai.js';
import { drawBoard } from './render-board-and-units.js';
import {
  drawBottomBar, drawButtons, drawForecast, drawLog, drawOverlays,
  drawTopBar, drawTurnOrder, drawUnitCard,
} from './render-panels-and-overlays.js';
import { attachInput, confirmTile, selectMode } from './input-mouse-and-keys.js';
import { setupShot } from './screenshot-scenes.js';
import { playSfx } from './sound-synth.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261213;
const shot = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const g = createGame(makeRng(seed));
g.sfx = (name) => playSfx(g, name);
if (shot) {
  startCampaign(g);
  setupShot(g, shot);
}
attachInput(canvas, g);

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

// The painted backdrop behind the letterboxed stage.
function drawBackdrop() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, g.map.theme.sky);
  grad.addColorStop(1, '#0d1117');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,190,100,0.05)';
  for (let i = 0; i < 26; i++) {
    const x = (i * 173) % W;
    const y = (i * 97 + Math.sin(g.time * 0.7 + i) * 6) % H;
    ctx.beginPath();
    ctx.arc(x, y, 1.6 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
}

let last = performance.now();
let frames = 0;
let lastStatus = '';

function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!shot) {
    g.time += dt;
    updateEffects(g, dt);
    // Pace enemy turns: one action every ~0.85s so the player can read
    // the log and see who hit whom.
    const active = activeUnit(g);
    if (g.screen === 'battle' && active && active.team === 'enemy') {
      g.aiTimer -= dt;
      if (g.aiTimer <= 0) {
        aiStep(g);
        g.aiTimer = 0.85;
      }
    }
  } else {
    g.time += dt * 0.25; // gentle water/ember life in staged scenes
  }

  const scale = Math.min(canvas.width / W, canvas.height / H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
  drawBackdrop();
  drawTopBar(ctx, g);
  drawTurnOrder(ctx, g);
  drawBoard(ctx, g);
  drawUnitCard(ctx, g);
  drawForecast(ctx, g);
  drawButtons(ctx, g);
  drawLog(ctx, g);
  drawBottomBar(ctx, g);
  drawOverlays(ctx, g);

  const active = activeUnit(g);
  const line = `${g.screen}, ${g.map.title}, round ${g.round}` +
    (active ? `, ${active.name} to act` : '');
  if (line !== lastStatus) { lastStatus = line; status.textContent = line; }

  frames++;
  if (shot && frames === 14) window.__shotReady = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A handle for playtests and curious consoles.
window.__ashen = { game: g, confirmTile, selectMode, startCampaign, aiStep };
