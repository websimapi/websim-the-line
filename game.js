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
const lanes = 3;
let activeLane = 1;
let centerLane = 1;
let laneCooldown = 0;
let holdDir = 0, holdTime = 0;

const camera = {
  center: 0,    // world position
  width: 40,    // meters visible in width
};
function pixelsPerMeter() {
  return (canvas.width) / camera.width;
}

/* Track generation: alternating safe and danger segments along the line */
const dangerSegments = Array.from({ length: lanes }, () => []); // per lane
let lastGenX = 0;
function genAhead(toX) {
  while (lastGenX < toX) {
    for (let l = 0; l < lanes; l++) {
      const safeLen = randRange(6, 18);
      const dangerLen = randRange(4, 12);
      lastGenX += safeLen;
      dangerSegments[l].push({ start: lastGenX, end: lastGenX + dangerLen });
      lastGenX += dangerLen;
    }
  }
}
function resetWorld() {
  for (let l = 0; l < lanes; l++) dangerSegments[l].length = 0;
  lastGenX = 0; activeLane = 1; centerLane = 1;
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
const baseMoveAccel = 40;   // base horizontal acceleration (m/s^2)
const accelRampRate = 120;  // extra accel gained per second holding (m/s^3)
const maxHoldAccel = 260;   // cap for total accel (m/s^2)
const friction = 7;         // damping on player velocity
const laneShiftSpeed = 6; // slower interpolation toward active lane
const laneChangeCooldown = 0.35; // seconds between lane changes
const maxSpeed = 50;       // cap horizontal speed (m/s)
const camFollowRate = 8;   // how quickly camera centers on the player (1/s)
const screenAnchor = 0.3;  // fraction of canvas width where the player is drawn (left-biased)
const lineSpeedBase = 6;  // base forward world speed (m/s)
const lineSpeedFactor = 0.6; // extra world speed from player's forward velocity

function update(dt) {
  // Camera/world advance is applied to the player so camera can lock to them
  const forwardBoost = lineSpeedBase + Math.max(0, player.v) * lineSpeedFactor;
  genAhead(camera.center + camera.width * 2);

  // Controls
  const axes = controls ? controls.getAxes(dt) : { x: 0, y: 0 };
  const dir = Math.sign(axes.x), mag = Math.abs(axes.x);
  if (dir !== 0) {
    holdTime = (dir === holdDir) ? holdTime + dt : 0; holdDir = dir;
    const eff = Math.min(baseMoveAccel + accelRampRate * holdTime, maxHoldAccel);
    player.v += dir * eff * mag * dt;
  } else { holdTime = 0; holdDir = 0; }
  player.v *= Math.max(0, 1 - friction * dt);
  player.v = clamp(player.v, -maxSpeed, maxSpeed);
  // Advance player by line speed + their own velocity; camera locks to player
  player.x += (forwardBoost + player.v) * dt;
  // camera.center = player.x;
  const follow = Math.min(1, camFollowRate * dt);
  camera.center += (player.x - camera.center) * follow;
  const ppm = pixelsPerMeter(), cx = canvas.width * screenAnchor, margin = Math.max(12 * dpr, 16);
  const minCenter = player.x - (margin - cx) / ppm;
  const maxCenter = player.x - ((canvas.width - margin) - cx) / ppm;
  camera.center = clamp(camera.center, minCenter, maxCenter);

  // Lane switching with cooldown
  laneCooldown = Math.max(0, laneCooldown - dt);
  centerLane += (activeLane - centerLane) * Math.min(1, laneShiftSpeed * dt);
  if (laneCooldown <= 0 && axes.y > 0.6) { activeLane = Math.max(0, activeLane - 1); laneCooldown = laneChangeCooldown; }
  else if (laneCooldown <= 0 && axes.y < -0.6) { activeLane = Math.min(lanes - 1, activeLane + 1); laneCooldown = laneChangeCooldown; }

  // Score: always increases with world forward speed
  distance += forwardBoost * dt;
  scoreEl.textContent = Math.floor(distance).toString();

  // Collision: if player's x lies within any danger segment overlapping view
  const hit = isInDanger(player.x);
  if (hit) end();
}

function isInDanger(x) {
  const segs = dangerSegments[activeLane];
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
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
  const cx = canvas.width * screenAnchor;
  const cy = canvas.height / 2;
  const gap = Math.min(60 * dpr, canvas.height / 6);

  // Draw lanes
  for (let l = 0; l < lanes; l++) {
    const ly = cy + (l - centerLane) * gap;
    ctx.strokeStyle = l === activeLane ? '#000000' : '#00000022';
    ctx.lineWidth = Math.max(2, 3 * dpr);
    ctx.beginPath();
    ctx.moveTo(0, ly);
    ctx.lineTo(canvas.width, ly);
    ctx.stroke();
  }

  // Render danger segments for visible lanes
  const viewStart = camera.center - camera.width / 2;
  const viewEnd = camera.center + camera.width / 2;
  ctx.lineWidth = Math.max(4, 5 * dpr);
  for (let l = 0; l < lanes; l++) {
    const ly = cy + (l - centerLane) * gap;
    ctx.strokeStyle = l === activeLane ? '#ff3b30' : '#ff3b3022';
    const segs = dangerSegments[l];
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (seg.end < viewStart) continue;
      if (seg.start > viewEnd) break;
      const x1 = cx + (seg.start - camera.center) * ppm;
      const x2 = cx + (seg.end - camera.center) * ppm;
      ctx.beginPath();
      ctx.moveTo(x1, ly);
      ctx.lineTo(x2, ly);
      ctx.stroke();
    }
  }

  // Player on active lane
  const px = cx + (player.x - camera.center) * ppm;
  const py = cy + (activeLane - centerLane) * gap;
  const radius = Math.max(6, 8 * dpr);
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.arc(px, py, radius, 0, Math.PI * 2);
  ctx.fill();

  // Trail
  ctx.globalAlpha = 0.08;
  ctx.beginPath();
  ctx.arc(px - Math.sign(player.v) * 10, py, radius * 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/* Accessibility: allow Enter to start on overlay focused */
overlay.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') start();
});
/* ...existing code... */