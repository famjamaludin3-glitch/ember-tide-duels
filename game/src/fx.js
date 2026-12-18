// fx.js — drifting embers and rising tide-motes on a background canvas,
// plus floating damage numbers and screen shake for the duel table.
let canvas = null;
let particles = [];
let raf = null;

export function startEmberField(el) {
  canvas = el;
  const ctx = canvas.getContext('2d');
  const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
  resize();
  window.addEventListener('resize', resize);
  particles = Array.from({ length: 90 }, () => spawn(true));
  const tick = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of particles) {
      p.y -= p.speed;
      p.x += Math.sin(p.phase) * 0.35;
      p.phase += 0.012;
      if (p.y < -12) Object.assign(p, spawn(false));
      const twinkle = 0.55 + 0.45 * Math.sin(p.phase * 3);
      ctx.globalAlpha = p.alpha * twinkle;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(tick);
  };
  tick();
}

function spawn(anywhere) {
  const w = canvas ? canvas.width : 1280;
  const h = canvas ? canvas.height : 720;
  const ember = Math.random() < 0.62;
  return {
    x: Math.random() * w,
    y: anywhere ? Math.random() * h : h + 10,
    r: 1 + Math.random() * 2.6,
    speed: 0.25 + Math.random() * 0.85,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.25 + Math.random() * 0.6,
    color: ember ? '#ffb37a' : '#7ad7e8',
  };
}

export function burst(x, y, color = '#ffd27a', count = 16) {
  for (let i = 0; i < count; i++) {
    particles.push({
      x, y, r: 1.5 + Math.random() * 2.5,
      speed: 0.8 + Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.9, color,
    });
  }
  if (particles.length > 260) particles.splice(0, particles.length - 260);
}

export function stopEmberField() {
  if (raf) cancelAnimationFrame(raf);
  raf = null;
}

export function floatText(host, text, cls = '') {
  const el = document.createElement('div');
  el.className = `float-text ${cls}`;
  el.textContent = text;
  host.appendChild(el);
  setTimeout(() => el.remove(), 1150);
}

export function shake(el) {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
  setTimeout(() => el.classList.remove('shake'), 450);
}
