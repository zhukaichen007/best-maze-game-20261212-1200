// main.js — Wicklight Hollow's game loop and rules: carry a lantern through
// five procedural hedge mazes, chart the map as you go, find each brass key,
// dodge the thorn wisps, and reach the golden gate before the oil runs out.
// The run is timed, every step is counted, and dewlight buys you light.

import { buildLevel, moveCircle, revealAround, exploredFraction, stepWisp, LEVELS, DIFFICULTIES, VIEW, PLAY_WIDTH, CELL } from './world.js';
import { distancesFrom, cellIndex } from './maze.js';
import { makeRandom } from './random.js';
import { Input } from './input.js';
import { LanternAudio } from './audio.js';
import { Particles } from './particles.js';
import { drawGame, buttonsFor, formatTime } from './render.js';
import { setupShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number.parseInt(params.get('seed') ?? '', 10)
  || Math.floor(Math.random() * 900000000) + 1;
const shot = params.get('shot');

const input = new Input(canvas, VIEW);
const audio = new LanternAudio();

const game = {
  screen: 'title',
  difficulty: 1,
  level: null,
  player: { x: 0.5, y: 0.5, faceX: 1, moving: false, walkPhase: 0, invuln: 0 },
  camera: { x: 0, y: 0 },
  particles: new Particles(),
  oil: 100,
  runTime: 0,
  steps: 0,
  orbsGot: 0,
  hasKey: false,
  score: 0,
  scoreAtLevelStart: 0,
  exploredPct: 0,
  pacesToExit: null,
  message: null,
  hoverButton: null,
  lightScale: 1,
  lastStars: 0,
  lastBonus: 0,
  totalTime: 0,
  totalSteps: 0,
  totalOrbs: 0,
  totalStars: 0,
  bestScore: 0,
  toScreen: (x, y) => [x * CELL, y * CELL],
};

try {
  game.bestScore = Number.parseInt(localStorage.getItem('wicklight-best') ?? '0', 10) || 0;
} catch { game.bestScore = 0; }

let simTime = 0;
let lastCell = { x: 0, y: 0 };
let bumpCooldown = 0;
let lockedCooldown = 0;
let lowOilCooldown = 0;
let wispNearCooldown = 0;
let paceTimer = 0;
let playerDist = null;
let emberTimer = 0;
let shake = 0;
const wispRng = makeRandom(seed ^ 0x51ab);

function say(text, seconds = 3.2) {
  game.message = { text, until: simTime + seconds };
  statusEl.textContent = text;
}

game.snapCamera = () => {
  const camW = PLAY_WIDTH / CELL;
  const camH = VIEW.height / CELL;
  game.camera.x = clamp(game.player.x - camW / 2, 0, Math.max(0, game.level.maze.cols - camW));
  game.camera.y = clamp(game.player.y - camH / 2, 0, Math.max(0, game.level.maze.rows - camH));
};

game.refreshPaces = () => {
  const cell = { x: Math.floor(game.player.x), y: Math.floor(game.player.y) };
  playerDist = distancesFrom(game.level.maze, cell.x, cell.y);
  const d = playerDist[cellIndex(game.level.maze, game.level.exit.x, game.level.exit.y)];
  game.pacesToExit = d >= 0 ? d : null;
};

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

game.loadLevel = (index) => {
  game.level = buildLevel(index, seed);
  game.player.x = game.level.start.x + 0.5;
  game.player.y = game.level.start.y + 0.5;
  game.player.faceX = 1;
  game.player.invuln = 0;
  game.player.moving = false;
  lastCell = { ...game.level.start };
  game.oil = 100;
  game.runTime = 0;
  game.steps = 0;
  game.orbsGot = 0;
  game.hasKey = false;
  game.scoreAtLevelStart = game.score;
  game.lightScale = 1;
  revealAround(game.level, game.player.x, game.player.y, 2.7);
  game.exploredPct = exploredFraction(game.level);
  game.particles.items = [];
  game.particles.seedFireflies(game.level.maze.cols, game.level.maze.rows, makeRandom(seed + index));
  game.snapCamera();
  game.refreshPaces();
};

function startCampaign() {
  game.score = 0;
  game.totalTime = 0;
  game.totalSteps = 0;
  game.totalOrbs = 0;
  game.totalStars = 0;
  game.loadLevel(0);
  game.screen = 'playing';
  say('Find the brass key, then the golden EXIT gate.', 4);
  statusEl.textContent = 'Wicklight Hollow started. Find the brass key, then the exit gate.';
}

function restartLevel() {
  game.score = game.scoreAtLevelStart;
  const index = game.level.index;
  game.loadLevel(index);
  game.screen = 'playing';
  say(`${game.level.spec.name} again — the map is blank, the oil is full.`, 3);
}

function toTitle() {
  game.loadLevel(1);
  game.level.explored.fill(1);
  game.exploredPct = 1;
  game.player.x = 10.5;
  game.player.y = 7.5;
  game.camera.x = 0.9;
  game.camera.y = 1.1;
  game.oil = 100;
  game.screen = 'title';
}

function clearLevel() {
  const spec = game.level.spec;
  const mult = DIFFICULTIES[game.difficulty].scoreMult;
  const timeBonus = Math.max(0, Math.round((spec.par - game.runTime) * 8));
  game.lastBonus = Math.round((600 + game.oil * 6 + timeBonus) * mult);
  game.score += game.lastBonus;
  const orbFrac = game.level.orbs.length ? game.orbsGot / game.level.orbs.length : 1;
  game.lastStars = 1
    + (game.runTime <= spec.par * 1.15 ? 1 : 0)
    + (orbFrac >= 0.55 && game.oil >= 25 ? 1 : 0);
  game.totalTime += game.runTime;
  game.totalSteps += game.steps;
  game.totalOrbs += game.orbsGot;
  game.totalStars += game.lastStars;
  game.particles.burst(game.level.exit.x + 0.5, game.level.exit.y + 0.5,
    { count: 46, color: '#ffd76a', speed: 2.6, life: 1.1, size: 0.06 });
  if (game.level.index >= LEVELS.length - 1) {
    game.screen = 'dawn';
    audio.dawnWin();
    if (game.score > game.bestScore) {
      game.bestScore = game.score;
      try { localStorage.setItem('wicklight-best', String(game.bestScore)); } catch { /* private mode */ }
    }
    statusEl.textContent = `Dawn. All five hollows cleared in ${formatTime(game.totalTime)}. Score ${game.score}.`;
  } else {
    game.screen = 'clear';
    audio.levelClear();
    statusEl.textContent = `${spec.name} cleared in ${formatTime(game.runTime)}, ${game.steps} steps.`;
  }
}

function goDark() {
  game.oil = 0;
  game.screen = 'dark';
  audio.darkOut();
  statusEl.textContent = 'The lantern went out. Retry the hollow.';
}

function handleButton(id) {
  audio.wake();
  audio.click();
  if (id.startsWith('diff-')) {
    game.difficulty = Number.parseInt(id.slice(5), 10);
  } else if (id === 'start' || id === 'again') {
    startCampaign();
  } else if (id === 'resume') {
    game.screen = 'playing';
  } else if (id === 'restart' || id === 'retry') {
    restartLevel();
  } else if (id === 'title') {
    toTitle();
  } else if (id === 'next') {
    const next = game.level.index + 1;
    game.loadLevel(next);
    game.screen = 'playing';
    say(`${game.level.spec.name} — ${game.level.wisps.length} thorn wisp${game.level.wisps.length === 1 ? '' : 's'} patrol${game.level.wisps.length === 1 ? 's' : ''} here.`, 3.6);
  }
}

function handleKeys() {
  if (input.takePress('KeyM')) {
    audio.wake();
    say(audio.toggleMute() ? 'Sound off.' : 'Sound on.', 1.6);
  }
  if (game.screen === 'title') {
    if (input.takePress('Digit1')) game.difficulty = 0;
    if (input.takePress('Digit2')) game.difficulty = 1;
    if (input.takePress('Digit3')) game.difficulty = 2;
    if (input.takeAnyPress(['Enter', 'Space'])) { audio.wake(); startCampaign(); }
  } else if (game.screen === 'playing') {
    if (input.takeAnyPress(['KeyP', 'Escape'])) game.screen = 'paused';
    else if (input.takePress('KeyR')) restartLevel();
  } else if (game.screen === 'paused') {
    if (input.takeAnyPress(['KeyP', 'Escape', 'Enter', 'Space'])) game.screen = 'playing';
    else if (input.takePress('KeyR')) restartLevel();
  } else if (game.screen === 'clear') {
    if (input.takeAnyPress(['Enter', 'Space'])) handleButton('next');
  } else if (game.screen === 'dark') {
    if (input.takeAnyPress(['Enter', 'Space', 'KeyR'])) restartLevel();
  } else if (game.screen === 'dawn') {
    if (input.takeAnyPress(['Enter', 'Space'])) startCampaign();
  }
}

function handlePointer() {
  const { x, y } = input.pointer;
  game.hoverButton = null;
  for (const b of buttonsFor(game)) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      game.hoverButton = b.id;
      break;
    }
  }
  canvas.style.cursor = game.hoverButton ? 'pointer' : 'crosshair';
  if (input.takeClick() && game.hoverButton) handleButton(game.hoverButton);
}

function updatePlaying(dt) {
  const diff = DIFFICULTIES[game.difficulty];
  game.runTime += dt;

  // Intent: keys first, else hold the mouse and walk toward the pointer.
  let dir = input.keyDirection();
  if (dir.dx === 0 && dir.dy === 0 && input.pointer.down && input.pointer.x < PLAY_WIDTH) {
    const tx = game.camera.x + input.pointer.x / CELL;
    const ty = game.camera.y + input.pointer.y / CELL;
    const dx = tx - game.player.x;
    const dy = ty - game.player.y;
    const len = Math.hypot(dx, dy);
    if (len > 0.28) dir = { dx: dx / len, dy: dy / len };
  }
  const sprinting = input.sprintHeld && (dir.dx !== 0 || dir.dy !== 0);
  const speed = sprinting ? 4.7 : 3.15;
  game.player.moving = dir.dx !== 0 || dir.dy !== 0;
  if (game.player.moving) {
    if (Math.abs(dir.dx) > 0.2) game.player.faceX = Math.sign(dir.dx);
    game.player.walkPhase += dt * (sprinting ? 13 : 9.5);
    const result = moveCircle(game.level, game.player, dir.dx * speed * dt, dir.dy * speed * dt, 0.3);
    if (result.bumped && bumpCooldown <= 0
      && Math.abs(result.movedX) + Math.abs(result.movedY) < speed * dt * 0.35) {
      audio.bump();
      bumpCooldown = 0.35;
      shake = Math.max(shake, 0.05);
    }
  }
  bumpCooldown -= dt;
  lockedCooldown -= dt;
  game.player.invuln = Math.max(0, game.player.invuln - dt);

  // Steps are counted cell by cell; each new cell is a footstep.
  const cell = { x: Math.floor(game.player.x), y: Math.floor(game.player.y) };
  if (cell.x !== lastCell.x || cell.y !== lastCell.y) {
    game.steps += Math.abs(cell.x - lastCell.x) + Math.abs(cell.y - lastCell.y);
    lastCell = cell;
    audio.footstep(sprinting);
    paceTimer = 0;
  }

  // The map fills as you go.
  if (revealAround(game.level, game.player.x, game.player.y, 2.7) > 0) {
    game.exploredPct = exploredFraction(game.level);
  }

  // Oil burns with time, faster at a sprint; the light shrinks as it thins.
  game.oil -= diff.drain * dt * (sprinting ? 1.9 : 1);
  game.lightScale = 0.62 + 0.38 * clamp(game.oil / 55, 0, 1);
  if (game.oil < 22) {
    lowOilCooldown -= dt;
    if (lowOilCooldown <= 0) {
      audio.lowOil();
      lowOilCooldown = 4;
      say('Oil low — gather dewlight or hurry!', 2.4);
    }
  }
  if (game.oil <= 0) {
    goDark();
    return;
  }

  // Dewlight: light and score for the wrong turns.
  for (const orb of game.level.orbs) {
    if (orb.taken) continue;
    if (Math.hypot(orb.x + 0.5 - game.player.x, orb.y + 0.5 - game.player.y) < 0.55) {
      orb.taken = true;
      game.orbsGot += 1;
      game.oil = Math.min(100, game.oil + 6);
      game.score += Math.round(100 * diff.scoreMult);
      audio.orb();
      game.particles.burst(orb.x + 0.5, orb.y + 0.5,
        { count: 14, color: '#aef2ff', speed: 1.5, life: 0.6, size: 0.045 });
      if (game.orbsGot === 1) say('Dewlight: +6 oil. Dead ends hide more.', 2.8);
    }
  }

  // The brass key.
  if (!game.level.key.taken
    && Math.hypot(game.level.key.x + 0.5 - game.player.x,
      game.level.key.y + 0.5 - game.player.y) < 0.62) {
    game.level.key.taken = true;
    game.hasKey = true;
    game.score += Math.round(250 * diff.scoreMult);
    audio.key();
    audio.resetOrbChain();
    game.particles.burst(game.level.key.x + 0.5, game.level.key.y + 0.5,
      { count: 26, color: '#ffd76a', speed: 2, life: 0.9, size: 0.055 });
    say('Brass key! Now follow the EXIT arrow to the gate.', 3.6);
  }

  // The golden gate.
  const gateDist = Math.hypot(game.level.exit.x + 0.5 - game.player.x,
    game.level.exit.y + 0.5 - game.player.y);
  if (!game.level.gateOpen && gateDist < 1.25) {
    if (game.hasKey) {
      game.level.gateOpen = true;
      audio.gateOpen();
      game.particles.burst(game.level.exit.x + 0.5, game.level.exit.y + 0.5,
        { count: 34, color: '#ffe9a8', speed: 2.4, life: 1, size: 0.06 });
      say('The gate swings open — step into the dawn!', 3);
    } else if (lockedCooldown <= 0) {
      audio.lockedGate();
      lockedCooldown = 2.2;
      say('Locked. The brass key is hiding in a dead end.', 3);
    }
  }
  if (game.level.gateOpen && gateDist < 0.45) {
    clearLevel();
    return;
  }

  // Thorn wisps patrol, hunt, and snuff your oil.
  paceTimer -= dt;
  if (paceTimer <= 0) {
    game.refreshPaces();
    paceTimer = 0.35;
  }
  const wispSpeed = (2.02 + game.level.index * 0.17) * diff.wispSpeed;
  for (const wisp of game.level.wisps) {
    stepWisp(game.level, wisp, cell, playerDist, dt, wispSpeed, wispRng);
    const d = Math.hypot(wisp.x - game.player.x, wisp.y - game.player.y);
    if (wisp.chasing && d < 3.2 && wispNearCooldown <= 0) {
      audio.wispNear();
      wispNearCooldown = 2.6;
    }
    if (d < 0.62 && game.player.invuln <= 0) {
      game.oil -= 11;
      game.player.invuln = 1.6;
      wisp.stun = 1.3;
      wisp.path = [];
      shake = 0.16;
      audio.wispSting();
      audio.resetOrbChain();
      const away = Math.atan2(game.player.y - wisp.y, game.player.x - wisp.x);
      moveCircle(game.level, game.player, Math.cos(away) * 0.75, Math.sin(away) * 0.75, 0.3);
      game.particles.burst(game.player.x, game.player.y,
        { count: 22, color: '#ff7a7a', speed: 2.2, life: 0.7, size: 0.05 });
      say('A thorn wisp snuffed your oil! −11', 2.6);
      if (game.oil <= 0) {
        goDark();
        return;
      }
    }
  }
  wispNearCooldown -= dt;

  // Lantern embers and a camera that follows with a little lag.
  emberTimer -= dt;
  if (emberTimer <= 0) {
    game.particles.ember(game.player.x + 0.28, game.player.y - 0.1);
    emberTimer = 0.14;
  }
  const camW = PLAY_WIDTH / CELL;
  const camH = VIEW.height / CELL;
  const targetX = clamp(game.player.x - camW / 2, 0, Math.max(0, game.level.maze.cols - camW));
  const targetY = clamp(game.player.y - camH / 2, 0, Math.max(0, game.level.maze.rows - camH));
  const ease = 1 - Math.exp(-6 * dt);
  game.camera.x += (targetX - game.camera.x) * ease;
  game.camera.y += (targetY - game.camera.y) * ease;
}

function update(dt) {
  simTime += dt;
  if (input.anyGesture) audio.wake();
  handleKeys();
  handlePointer();
  if (game.screen === 'playing') {
    updatePlaying(dt);
  } else if (game.screen === 'title') {
    // A slow drift over the charted hollow behind the title.
    game.camera.x = 0.9 + Math.sin(simTime * 0.07) * 0.8;
    game.camera.y = 1.1 + Math.cos(simTime * 0.05) * 0.7;
    game.lightScale = 1.5;
  }
  game.particles.update(dt, simTime);
  shake = Math.max(0, shake - dt * 0.5);
  input.endFrame();
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - (frame.last ?? now)) / 1000);
  frame.last = now;
  if (!shot) update(dt);
  const scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0a1410';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate((canvas.width - VIEW.width * scale) / 2, (canvas.height - VIEW.height * scale) / 2);
  ctx.scale(scale, scale);
  if (shake > 0) {
    ctx.translate((Math.random() - 0.5) * shake * 60, (Math.random() - 0.5) * shake * 60);
  }
  drawGame(ctx, game, shot ? 12.34 : simTime);
}

// Boot: title over a charted hollow, or a staged screenshot moment.
toTitle();
if (shot) setupShot(game, shot);

// A small read-only window for play-testing: where the lantern is, what the
// run counts, and the maze walls as bit masks (n=1, e=2, s=4, w=8).
window.__mazeState = () => ({
  screen: game.screen,
  level: game.level.index,
  levelName: game.level.spec.name,
  cols: game.level.maze.cols,
  rows: game.level.maze.rows,
  walls: game.level.maze.cells.map((c) => (c.n ? 1 : 0) | (c.e ? 2 : 0) | (c.s ? 4 : 0) | (c.w ? 8 : 0)),
  player: { x: game.player.x, y: game.player.y, cellX: Math.floor(game.player.x), cellY: Math.floor(game.player.y) },
  exit: { ...game.level.exit },
  key: { x: game.level.key.x, y: game.level.key.y, taken: game.level.key.taken },
  hasKey: game.hasKey,
  gateOpen: game.level.gateOpen,
  oil: game.oil,
  runTime: game.runTime,
  steps: game.steps,
  orbsGot: game.orbsGot,
  orbsTotal: game.level.orbs.length,
  exploredPct: game.exploredPct,
  pacesToExit: game.pacesToExit,
  score: game.score,
  wisps: game.level.wisps.map((w) => ({ x: w.x, y: w.y, chasing: w.chasing })),
});
window.__gameReady = true;
requestAnimationFrame(frame);
