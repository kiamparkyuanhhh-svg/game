// ── Canvas setup ──────────────────────────────────────────
const canvas = document.getElementById('rc');
const ctx = canvas.getContext('2d');
const W = 560, H = 380;
canvas.width = W; canvas.height = H;

const LANES = 4;
const LANE_W = W / LANES;
const HIT_Y = H - 60;
const NOTE_R = 20;
const KEYS = ['d', 'f', 'j', 'k'];
const LANE_COLORS      = ['#7F77DD', '#1D9E75', '#D85A30', '#D4537E'];
const LANE_COLORS_DIM  = ['#AFA9EC', '#5DCAA5', '#F0997B', '#ED93B1'];

// ── State ─────────────────────────────────────────────────
let notes, score, combo, maxCombo, totalHits, totalNotes;
let timeLeft, countdownTimer;
let running, paused, raf;
let particles;
let difficulty, frame, patternTimer;
let hitFeedback, hitTimer, pressedLanes;

const PATTERNS = [
  [0],[1],[2],[3],
  [0],[1],[2],[3],
  [0,2],[1,3],[0,1],[2,3],[0,3],[1,2]
];

// ── HUD elements ──────────────────────────────────────────
const timerEl   = document.getElementById('tv');
const scoreEl   = document.getElementById('sv');
const comboEl   = document.getElementById('cv');
const maxComboEl= document.getElementById('mcv');
const accEl     = document.getElementById('av');
const overlay   = document.getElementById('overlay');
const comboDisp = document.getElementById('combo-display');

// ── Helpers ───────────────────────────────────────────────
function laneX(l) { return l * LANE_W + LANE_W / 2; }

function spawnNote(lane, speed) {
  notes.push({ lane, y: -NOTE_R, speed: speed || (1.2 + difficulty * 0.1), active: true });
}

function spawnPattern() {
  const p = PATTERNS[Math.floor(Math.random() * PATTERNS.length)];
  const spd = 1.2 + difficulty * 0.1;
  p.forEach(l => spawnNote(l, spd));
}

function addParticles(lane, color, perfect) {
  const x = laneX(lane), y = HIT_Y;
  const n = perfect ? 14 : 7;
  for (let i = 0; i < n; i++) {
    const ang = (Math.PI * 2 / n) * i + Math.random() * 0.3;
    particles.push({
      x, y,
      vx: Math.cos(ang) * (2 + Math.random() * 3),
      vy: Math.sin(ang) * (2 + Math.random() * 3),
      life: 1, color
    });
  }
}

// ── Hit detection ─────────────────────────────────────────
function tryHit(lane) {
  let best = null, bestDist = 999;
  notes.forEach(n => {
    if (!n.active || n.lane !== lane) return;
    const d = Math.abs(n.y - HIT_Y);
    if (d < bestDist) { bestDist = d; best = n; }
  });
  if (!best) { missLane(lane); return; }
  if (bestDist < 22) {
    best.active = false;
    score += 100 * (combo > 5 ? 2 : 1);
    combo++; maxCombo = Math.max(maxCombo, combo);
    totalHits++; totalNotes++;
    hitFeedback[lane] = 'PERFECT'; hitTimer[lane] = 40;
    addParticles(lane, LANE_COLORS[lane], true);
    flashLane(lane, 'perfect');
  } else if (bestDist < 44) {
    best.active = false;
    score += 50;
    combo++; maxCombo = Math.max(maxCombo, combo);
    totalHits++; totalNotes++;
    hitFeedback[lane] = 'GOOD'; hitTimer[lane] = 35;
    addParticles(lane, LANE_COLORS_DIM[lane], false);
    flashLane(lane, 'good');
  } else {
    missLane(lane);
  }
  updateHUD();
}

function missLane(lane) {
  combo = 0; totalNotes++;
  hitFeedback[lane] = 'MISS'; hitTimer[lane] = 30;
  flashLane(lane, 'miss');
  updateHUD();
}

function flashLane(lane, cls) {
  const el = document.getElementById('lb' + lane);
  el.className = 'lane-btn ' + cls;
  setTimeout(() => {
    el.className = 'lane-btn' + (pressedLanes[lane] ? ' pressed' : '');
  }, 300);
}

function updateHUD() {
  if (timerEl && timeLeft !== undefined) {
    const m = Math.floor(timeLeft / 60);
    const s = String(timeLeft % 60).padStart(2, '0');
    timerEl.textContent = m + ':' + s;
    timerEl.style.color = timeLeft <= 10 ? '#E24B4A' : timeLeft <= 20 ? '#EF9F27' : '#aaa9ff';
  }
  scoreEl.textContent   = score;
  comboEl.textContent   = combo;
  maxComboEl.textContent= maxCombo;
  accEl.textContent     = totalNotes ? Math.round(totalHits / totalNotes * 100) + '%' : '—';
  if (combo >= 5) {
    comboDisp.textContent = combo + 'x 连击！';
    comboDisp.style.color = combo >= 20 ? '#D85A30' : combo >= 10 ? '#7F77DD' : 'rgba(255,255,255,0.45)';
  } else {
    comboDisp.textContent = '';
  }
}

// ── Drawing ───────────────────────────────────────────────
function drawFrame() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0a0a10';
  ctx.fillRect(0, 0, W, H);

  // Lane dividers
  for (let i = 1; i < LANES; i++) {
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(i * LANE_W, 0); ctx.lineTo(i * LANE_W, H); ctx.stroke();
  }

  // Lane guide lines
  for (let i = 0; i < LANES; i++) {
    ctx.strokeStyle = LANE_COLORS_DIM[i] + '33';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 8]);
    ctx.beginPath(); ctx.moveTo(laneX(i), 0); ctx.lineTo(laneX(i), HIT_Y - NOTE_R - 4); ctx.stroke();
    ctx.setLineDash([]);
  }

  // Hit line
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, HIT_Y); ctx.lineTo(W, HIT_Y); ctx.stroke();

  // Hit zone rings
  for (let i = 0; i < LANES; i++) {
    const px = laneX(i);
    ctx.beginPath();
    ctx.arc(px, HIT_Y, NOTE_R + 5, 0, Math.PI * 2);
    ctx.strokeStyle = pressedLanes[i] ? LANE_COLORS[i] : LANE_COLORS[i] + '33';
    ctx.lineWidth = pressedLanes[i] ? 2.5 : 1;
    ctx.stroke();
  }

  // Notes
  notes.forEach(n => {
    if (!n.active) return;
    const x = laneX(n.lane);
    ctx.beginPath();
    ctx.arc(x, n.y, NOTE_R, 0, Math.PI * 2);
    ctx.fillStyle = LANE_COLORS[n.lane];
    ctx.fill();
    // Shine
    ctx.beginPath();
    ctx.arc(x - 6, n.y - 6, 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fill();
  });

  // Particles
  particles = particles.filter(p => p.life > 0);
  particles.forEach(p => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4 * p.life, 0, Math.PI * 2);
    ctx.fillStyle = p.color + Math.floor(p.life * 255).toString(16).padStart(2, '0');
    ctx.fill();
    p.x += p.vx; p.y += p.vy; p.vy += 0.15; p.life -= 0.045;
  });

  // Hit feedback text
  for (let i = 0; i < LANES; i++) {
    if (hitTimer[i] > 0) {
      ctx.font = '500 13px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      const alpha = Math.min(1, hitTimer[i] / 15);
      const yOff = HIT_Y - 40 - (40 - hitTimer[i]) * 0.8;
      ctx.fillStyle = hitFeedback[i] === 'PERFECT' ? `rgba(29,158,117,${alpha})` :
                      hitFeedback[i] === 'GOOD'    ? `rgba(239,159,39,${alpha})` :
                                                     `rgba(226,75,74,${alpha})`;
      ctx.fillText(hitFeedback[i], laneX(i), yOff);
      hitTimer[i]--;
    }
  }

  // Pause overlay
  if (paused) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = '500 26px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('已暂停 — 按 P 继续', W / 2, H / 2);
  }
}

// ── Game loop ─────────────────────────────────────────────
function gameLoop() {
  if (!running) return;
  frame++;

  if (!paused) {
    patternTimer++;
    const interval = Math.max(50, 110 - Math.floor(difficulty) * 5);
    if (patternTimer >= interval) {
      spawnPattern();
      patternTimer = 0;
    }
    if (frame % 500 === 0) difficulty = Math.min(5, difficulty + 0.3);

    notes.forEach(n => {
      if (!n.active) return;
      n.y += n.speed;
      if (n.y > H + NOTE_R) {
        if (n.active) { n.active = false; combo = 0; totalNotes++; updateHUD(); }
      }
    });
    notes = notes.filter(n => n.y < H + NOTE_R + 10);
  }

  drawFrame();
  raf = requestAnimationFrame(gameLoop);
}

// ── Start / restart ───────────────────────────────────────
function endGame() {
  running = false;
  if (raf) cancelAnimationFrame(raf);
  if (countdownTimer) clearInterval(countdownTimer);
  const acc = totalNotes ? Math.round(totalHits / totalNotes * 100) : 0;
  const grade = acc >= 95 ? 'S' : acc >= 80 ? 'A' : acc >= 60 ? 'B' : 'C';
  overlay.innerHTML = `<div class='logo'>时间到！</div><h2>最终得分</h2><p>得分：<strong style='color:#fff'>${score}</strong>&nbsp;&nbsp;最高连击：<strong style='color:#fff'>${maxCombo}</strong><br>准确率：<strong style='color:#fff'>${acc}%</strong>&nbsp;&nbsp;评级：<strong style='color:#aaa9ff;font-size:20px'>${grade}</strong></p><button id='ob2'>再玩一次</button>`;
  overlay.style.display = 'flex';
  document.getElementById('ob2').addEventListener('click', startGame);
}

function startGame() {
  notes = []; score = 0; combo = 0; maxCombo = 0;
  totalHits = 0; totalNotes = 0;
  difficulty = 1; frame = 0; patternTimer = 0; timeLeft = 60;
  particles = [];
  hitFeedback = ['', '', '', ''];
  hitTimer = [0, 0, 0, 0];
  pressedLanes = [false, false, false, false];
  paused = false;
  timeLeft = 60;
  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    if (paused) return;
    timeLeft--;
    updateHUD();
    if (timeLeft <= 0) {
      clearInterval(countdownTimer);
      endGame();
    }
  }, 1000);
  overlay.style.display = 'none';
  running = true;
  updateHUD();
  if (raf) cancelAnimationFrame(raf);
  gameLoop();
}

document.getElementById('ob').addEventListener('click', startGame);

// ── Keyboard events ───────────────────────────────────────

// keydown —打击 + 暂停 + 重开
document.addEventListener('keydown', e => {
  if (e.repeat) return;
  const li = KEYS.indexOf(e.key.toLowerCase());
  if (li >= 0) {
    pressedLanes[li] = true;
    document.getElementById('lb' + li).classList.add('pressed');
    if (running && !paused) tryHit(li);
    e.preventDefault();
  }
  if (e.key.toLowerCase() === 'p' && running) {
    paused = !paused;
    drawFrame();
  }
  if (e.key.toLowerCase() === 'r') { startGame(); }
});

// keyup — 松键视觉反馈
document.addEventListener('keyup', e => {
  const li = KEYS.indexOf(e.key.toLowerCase());
  if (li >= 0) {
    pressedLanes[li] = false;
    const el = document.getElementById('lb' + li);
    if (el.classList.contains('pressed')) el.className = 'lane-btn';
  }
});

// keypress — 回车也可以开始游戏
document.addEventListener('keypress', e => {
  if (e.key === 'Enter' && !running) startGame();
});

// ── Initial draw ──────────────────────────────────────────
notes = []; particles = []; hitFeedback = ['','','','']; hitTimer = [0,0,0,0]; pressedLanes = [false,false,false,false];
drawFrame();
