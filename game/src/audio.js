// audio.js — every sound in EMBER & TIDE is synthesised live with WebAudio:
// card snaps, blade clashes, spell chimes and a slow courtly drone.
// No audio files, no network, works fully offline.
let ctx = null;
let muted = false;
let droneNodes = null;

export function setMuted(value) { muted = value; if (muted) stopDrone(); }
export function isMuted() { return muted; }

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, gain = 0.08, delay = 0) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const buffer = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1800;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  draw() { noiseBurst(0.12, 0.05); tone(660, 0.08, 'triangle', 0.04); },
  play() { noiseBurst(0.08, 0.09); tone(320, 0.16, 'triangle', 0.1, 520); },
  spell() { tone(880, 0.3, 'sine', 0.09, 1320); tone(1174, 0.35, 'sine', 0.06, 1760, 0.07); },
  attack() { noiseBurst(0.14, 0.12); tone(180, 0.18, 'sawtooth', 0.07, 70); },
  hurt() { tone(140, 0.22, 'square', 0.06, 80); },
  heal() { tone(523, 0.3, 'sine', 0.07); tone(659, 0.35, 'sine', 0.07, null, 0.1); tone(784, 0.4, 'sine', 0.06, null, 0.2); },
  death() { tone(300, 0.45, 'sawtooth', 0.06, 50); noiseBurst(0.3, 0.06); },
  coin() { tone(988, 0.12, 'square', 0.05); tone(1319, 0.25, 'square', 0.05, null, 0.09); },
  victory() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'triangle', 0.1, null, i * 0.14)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.55, 'triangle', 0.09, null, i * 0.18)); },
  click() { tone(740, 0.05, 'triangle', 0.04); },
  error() { tone(160, 0.15, 'square', 0.05, 120); },
};

export function startDrone() {
  if (muted || droneNodes) return;
  const ac = ensureCtx();
  if (!ac) return;
  const g = ac.createGain();
  g.gain.value = 0.018;
  const o1 = ac.createOscillator(); o1.type = 'sine'; o1.frequency.value = 110;
  const o2 = ac.createOscillator(); o2.type = 'sine'; o2.frequency.value = 164.8;
  const o3 = ac.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 220;
  const g3 = ac.createGain(); g3.gain.value = 0.35;
  o1.connect(g); o2.connect(g); o3.connect(g3).connect(g);
  g.connect(ac.destination);
  o1.start(); o2.start(); o3.start();
  droneNodes = { g, oscs: [o1, o2, o3] };
}

export function stopDrone() {
  if (!droneNodes) return;
  try {
    droneNodes.g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
    const nodes = droneNodes;
    setTimeout(() => nodes.oscs.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } }), 500);
  } catch { /* context closed */ }
  droneNodes = null;
}
