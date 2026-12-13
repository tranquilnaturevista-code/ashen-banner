// All sound is synthesised with WebAudio — no audio files, no network.
// Short plucks and thuds for moves, shots, hits, heals and fanfares.

let ctx = null;

function ensure() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.08, slide = 0, delay = 0) {
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, gain = 0.06, delay = 0) {
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const amp = ac.createGain();
  amp.gain.value = gain;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

export function playSfx(g, name) {
  if (g.muted || g.shot) return;
  switch (name) {
    case 'move': tone(220, 0.09, 'triangle', 0.04, 60); break;
    case 'swing': noise(0.12, 0.05); tone(340, 0.1, 'sawtooth', 0.02, -180); break;
    case 'shoot': tone(880, 0.16, 'sine', 0.05, -520); noise(0.08, 0.03); break;
    case 'hit': noise(0.14, 0.09); tone(120, 0.16, 'triangle', 0.09, -50); break;
    case 'miss': tone(520, 0.14, 'sine', 0.04, 240); break;
    case 'boom': noise(0.4, 0.14); tone(70, 0.42, 'sine', 0.13, -30); break;
    case 'heal': tone(523, 0.18, 'sine', 0.06); tone(784, 0.24, 'sine', 0.06, 0, 0.1); break;
    case 'guard': tone(196, 0.2, 'square', 0.04); tone(294, 0.24, 'square', 0.035, 0, 0.08); break;
    case 'fall': tone(300, 0.4, 'triangle', 0.08, -220); noise(0.2, 0.05, 0.05); break;
    case 'victory': [392, 523, 659, 784].forEach((f, i) => tone(f, 0.34, 'triangle', 0.08, 0, i * 0.13)); break;
    case 'defeat': [330, 262, 196, 147].forEach((f, i) => tone(f, 0.42, 'triangle', 0.08, 0, i * 0.16)); break;
    case 'select': tone(660, 0.07, 'sine', 0.035); break;
    default: break;
  }
}
