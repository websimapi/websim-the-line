/* ...existing code... */
import { Controls } from './controls.js';

/* Canvas setup */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
let dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
function resize() {
  dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  canvas.width = Math.floor(canvas.clientWidth * dpr);
  canvas.height = Math.floor(canvas.clientHeight * dpr);
}
window.addEventListener('resize', resize, { passive: true });
resize();

/* UI elements */
const overlay = document.getElementById('overlay');
const gameOverEl = document.getElementById('gameOver');
const playBtn = document.getElementById('playBtn');
const retryBtn = document.getElementById('retryBtn');
const scoreEl = document.getElementById('score');
const finalScoreEl = document.getElementById('finalScore');
const pauseBtn = document.getElementById('pauseBtn');

/* Game state */
let running = false;
let paused = false;
let tPrev = performance.now();
let distance = 0; // meters
let player = { x: 0, v: 0 };
let controls = null;

const camera = {
  center: 0,    // world position
  width: 40,    // meters visible in width
};
function pixelsPerMeter() {
  return (canvas.width) / camera.width;
}

/* Track generation: alternating safe and danger segments along the line */
const dangerSegments = []; // { start, end }
let lastGenX = 0;
function genAhead(toX) {
  while (lastGenX < toX) {
    // Random safe gap
    const safeLen = randRange(6, 18);
    lastGenX += safeLen;
    // Random danger segment
    const dangerLen = randRange(4, 12);
    dangerSegments.push({ start: lastGenX, end: lastGenX + dangerLen });
    lastGenX += dangerLen;
  }
}
function resetWorld() {
  dangerSegments.length = 0;
  lastGenX = 0;
  genAhead(200);
}

/* Helpers */
function randRange(min, max) {
  return min + Math.random() * (max - min);
}
function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

/* Input + flow */
function start() {
  distance = 0;
  player.x = 0;
  player.v = 0;
  camera.center = 0;
  paused = false;
  running = true;
  overlay.classList.add('hidden');
  gameOverEl.classList.add('hidden');
  resetWorld();
  controls?.destroy();
  controls = new Controls();
}
function end() {
  running = false;
  finalScoreEl.textContent = Math.floor(distance).toString();
  gameOverEl.classList.remove('hidden');
}
playBtn.addEventListener('click', start);
retryBtn.addEventListener('click', start);
pauseBtn.addEventListener('click', () => {
  paused = !paused;
  pauseBtn.textContent = paused ? 'Resume' : 'Pause';
  pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
});

/* Pause on tab hide */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) paused = true;
});

/* Main loop */
function loop(tNow) {
  const dt = Math.min(0.033, (tNow - tPrev) / 1000);
  tPrev = tNow;
  if (running && !paused) update(dt);
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* Tuning */
const baseScroll = 6;   // m/s
const accelScroll = 0.002; // per meter
const moveSpeed = 22;   // m/s
const friction = 8;     // damping on player velocity

function update(dt) {
  // Auto scroll increases with distance
  const scroll = baseScroll + distance * accelScroll;
  camera.center += scroll * dt;
  genAhead(camera.center + camera.width * 2);

  // Controls
  const axis = controls ? controls.getAxis(dt) : 0;
  player.v += axis * moveSpeed * dt;
  // Friction
  player.v *= Math.max(0, 1 - friction * dt);
  player.x += player.v * dt;

  // Keep player within camera view
  const half = camera.width * 0.45;
  player.x = clamp(player.x, camera.center - half, camera.center + half);

  // Score is how far the camera has gone
  distance = camera.center;
  scoreEl.textContent = Math.floor(distance).toString();

  // Collision: if player's x lies within any danger segment overlapping view
  const hit = isInDanger(player.x);
  if (hit) end();
}

function isInDanger(x) {
  // Since segments are sorted by generation, we can early exit
  for (let i = 0; i < dangerSegments.length; i++) {
    const seg = dangerSegments[i];
    if (seg.end < x) continue;
    if (seg.start > x) break;
    if (x >= seg.start && x <= seg.end) return true;
  }
  return false;
}

/* Render */
function render() {
  // Clear
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const ppm = pixelsPerMeter();
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;

  // Line
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = Math.max(2, 3 * dpr);
  ctx.beginPath();
  ctx.moveTo(0, cy);
  ctx.lineTo(canvas.width, cy);
  ctx.stroke();

  // Render danger segments within viewport
  const viewStart = camera.center - camera.width / 2;
  const viewEnd = camera.center + camera.width / 2;
  ctx.lineWidth = Math.max(4, 5 * dpr);
  ctx.strokeStyle = '#ff3b30';
  for (let i = 0; i < dangerSegments.length; i++) {
    const seg = dangerSegments[i];
    if (seg.end < viewStart) continue;
    if (seg.start > viewEnd) break;
    const x1 = cx + (seg.start - camera.center) * ppm;
    const x2 = cx + (seg.end - camera.center) * ppm;
    ctx.beginPath();
    ctx.moveTo(x1, cy);
    ctx.lineTo(x2, cy);
    ctx.stroke();
  }

  // Player dot
  const px = cx + (player.x - camera.center) * ppm;
  const radius = Math.max(6, 8 * dpr);
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.arc(px, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle motion trail
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.arc(px - Math.sign(player.v) * 10, cy, radius * 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/* Accessibility: allow Enter to start on overlay focused */
overlay.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') start();
});
/* ...existing code... */

