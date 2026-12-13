// render.js — drawing Wicklight Hollow: hedge walls with leafy tops, a
// lantern's pool of light, fog that lifts as the map fills, the side panel
// with the run's time and count, and every screen around the maze.

import { VIEW, PLAY_WIDTH, CELL, DIFFICULTIES } from './world.js';
import { cellHash } from './random.js';
import { cellIndex } from './maze.js';

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function text(ctx, str, x, y, { font = `16px ${SANS}`, color = '#f3ead2', align = 'left', alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
  ctx.restore();
}

// Clickable regions per screen; main.js hit-tests the same list, so what
// is drawn is exactly what can be clicked.
export function buttonsFor(game) {
  const cx = VIEW.width / 2;
  if (game.screen === 'title') {
    return [
      ...DIFFICULTIES.map((d, i) => ({
        id: `diff-${i}`, x: cx - 330 + i * 225, y: 468, w: 210, h: 74,
        label: d.name, sub: d.blurb, selected: game.difficulty === i,
      })),
      { id: 'start', x: cx - 170, y: 566, w: 340, h: 62, label: 'LIGHT THE LANTERN', primary: true },
    ];
  }
  if (game.screen === 'paused') {
    return [
      { id: 'resume', x: cx - 150, y: 330, w: 300, h: 56, label: 'KEEP WALKING', primary: true },
      { id: 'restart', x: cx - 150, y: 402, w: 300, h: 52, label: 'RESTART HOLLOW' },
      { id: 'title', x: cx - 150, y: 470, w: 300, h: 52, label: 'BACK TO TITLE' },
    ];
  }
  if (game.screen === 'clear') {
    return [{ id: 'next', x: cx - 170, y: 528, w: 340, h: 60, label: 'NEXT HOLLOW →', primary: true }];
  }
  if (game.screen === 'dark') {
    return [
      { id: 'retry', x: cx - 150, y: 452, w: 300, h: 58, label: 'RELIGHT & RETRY', primary: true },
      { id: 'title', x: cx - 150, y: 526, w: 300, h: 50, label: 'BACK TO TITLE' },
    ];
  }
  if (game.screen === 'dawn') {
    return [
      { id: 'again', x: cx - 170, y: 540, w: 340, h: 60, label: 'WALK IT AGAIN', primary: true },
      { id: 'title', x: cx - 130, y: 616, w: 260, h: 46, label: 'BACK TO TITLE' },
    ];
  }
  return [];
}

function drawButtons(ctx, game, time) {
  for (const b of buttonsFor(game)) {
    const hover = game.hoverButton === b.id;
    ctx.save();
    ctx.shadowColor = b.primary ? 'rgba(255,183,71,0.55)' : 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = hover ? 26 : 14;
    roundRect(ctx, b.x, b.y, b.w, b.h, 14);
    const grad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (b.primary) {
      grad.addColorStop(0, hover ? '#ffcf7d' : '#f7b955');
      grad.addColorStop(1, hover ? '#e8942f' : '#d97f22');
    } else if (b.selected) {
      grad.addColorStop(0, '#3d6b4a');
      grad.addColorStop(1, '#274a33');
    } else {
      grad.addColorStop(0, 'rgba(24,42,32,0.92)');
      grad.addColorStop(1, 'rgba(14,28,20,0.92)');
    }
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = b.selected ? 3 : 1.5;
    ctx.strokeStyle = b.primary ? '#ffe9a8' : b.selected ? '#ffd76a' : 'rgba(243,234,210,0.35)';
    ctx.stroke();
    const labelY = b.sub ? b.y + b.h / 2 - 13 : b.y + b.h / 2 + 1;
    text(ctx, b.label, b.x + b.w / 2, labelY, {
      font: `700 ${b.primary ? 21 : 18}px ${SANS}`,
      color: b.primary ? '#3a2205' : '#f7efda',
      align: 'center',
    });
    if (b.sub) {
      text(ctx, b.sub, b.x + b.w / 2, b.y + b.h / 2 + 16, {
        font: `13px ${SANS}`, color: 'rgba(243,234,210,0.75)', align: 'center',
      });
    }
    ctx.restore();
  }
  void time;
}

// --- the maze itself -------------------------------------------------------

function segmentExplored(level, seg) {
  const { maze } = level;
  const probes = seg.x1 === seg.x2
    ? [[seg.x1 - 1, seg.y1], [seg.x1, seg.y1]]
    : [[seg.x1, seg.y1 - 1], [seg.x1, seg.y1]];
  return probes.some(([x, y]) => x >= 0 && y >= 0 && x < maze.cols && y < maze.rows
    && level.explored[cellIndex(maze, x, y)]);
}

function drawMaze(ctx, game, time) {
  const { level, camera, player } = game;
  const { maze, spec } = level;
  const theme = spec.theme;
  const toScreen = (x, y) => [(x - camera.x) * CELL, (y - camera.y) * CELL];
  game.toScreen = toScreen;

  ctx.save();
  const viewW = game.screen === 'title' ? VIEW.width : PLAY_WIDTH;
  ctx.beginPath();
  ctx.rect(0, 0, viewW, VIEW.height);
  ctx.clip();

  // Night beyond the hedge, then the floor of every cell you have found.
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  sky.addColorStop(0, theme.sky);
  sky.addColorStop(1, theme.fog);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, viewW, VIEW.height);

  const x0 = Math.max(0, Math.floor(camera.x));
  const x1 = Math.min(maze.cols - 1, Math.ceil(camera.x + viewW / CELL));
  const y0 = Math.max(0, Math.floor(camera.y));
  const y1 = Math.min(maze.rows - 1, Math.ceil(camera.y + VIEW.height / CELL));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const [sx, sy] = toScreen(x, y);
      if (!level.explored[cellIndex(maze, x, y)]) {
        ctx.fillStyle = theme.fog;
        ctx.fillRect(sx, sy, CELL + 1, CELL + 1);
        // A whisper of stars in the unmapped dark.
        if (cellHash(x, y, 7) > 0.82) {
          ctx.fillStyle = 'rgba(255,244,200,0.35)';
          ctx.beginPath();
          ctx.arc(sx + cellHash(x, y, 8) * CELL, sy + cellHash(x, y, 9) * CELL, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
        continue;
      }
      ctx.fillStyle = (x + y) % 2 === 0 ? theme.floor : theme.floorAlt;
      ctx.fillRect(sx, sy, CELL + 1, CELL + 1);
      // Mossy path stones and grass tufts, stable per cell.
      const h1 = cellHash(x, y, 1);
      const h2 = cellHash(x, y, 2);
      ctx.fillStyle = theme.path;
      ctx.beginPath();
      ctx.ellipse(sx + 12 + h1 * 32, sy + 14 + h2 * 30, 9 + h2 * 6, 5 + h1 * 4, h1 * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = theme.hedgeTop;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.55;
      for (let i = 0; i < 3; i += 1) {
        const gx = sx + 8 + cellHash(x, y, 10 + i) * 40;
        const gy = sy + 40 + cellHash(x, y, 20 + i) * 12;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.quadraticCurveTo(gx + 2, gy - 8, gx + 5, gy - 11);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  drawGate(ctx, game, time, toScreen);
  drawKeyAndOrbs(ctx, game, time, toScreen);

  // Hedges: a dark body, a leafy lit top, and speckled leaves. Drawn over
  // the floor so corridors read instantly.
  ctx.lineCap = 'round';
  for (const pass of [0, 1, 2]) {
    for (const seg of level.segments) {
      if (!segmentExplored(level, seg)) continue;
      const [ax, ay] = toScreen(seg.x1, seg.y1);
      const [bx, by] = toScreen(seg.x2, seg.y2);
      if (Math.max(ax, bx) < -CELL || Math.min(ax, bx) > viewW + CELL) continue;
      if (Math.max(ay, by) < -CELL || Math.min(ay, by) > VIEW.height + CELL) continue;
      ctx.beginPath();
      if (pass === 0) {
        ctx.strokeStyle = theme.hedgeDark;
        ctx.lineWidth = 19;
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      } else if (pass === 1) {
        ctx.strokeStyle = theme.hedge;
        ctx.lineWidth = 14;
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      } else {
        ctx.strokeStyle = theme.hedgeTop;
        ctx.lineWidth = 6;
        ctx.moveTo(ax, ay - 3.5);
        ctx.lineTo(bx, by - 3.5);
      }
      ctx.stroke();
      if (pass === 2) {
        // Leaves and the odd pale blossom along the hedge top.
        for (let i = 0; i < 4; i += 1) {
          const t = (i + 0.5) / 4;
          const lx = ax + (bx - ax) * t + (cellHash(seg.x1 * 3 + i, seg.y1 * 5, 31) - 0.5) * 9;
          const ly = ay + (by - ay) * t - 4 + (cellHash(seg.x1, seg.y1 * 7 + i, 32) - 0.5) * 7;
          ctx.fillStyle = cellHash(seg.x1 + i, seg.y1, 33) > 0.86 ? '#ffe9f2' : theme.hedgeTop;
          ctx.beginPath();
          ctx.arc(lx, ly, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  for (const wisp of level.wisps) drawWisp(ctx, game, wisp, time, toScreen);
  drawPlayer(ctx, game, time, toScreen);
  game.particles.draw(ctx, toScreen, time, (x, y) => {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    return cx >= 0 && cy >= 0 && cx < maze.cols && cy < maze.rows
      && level.explored[cellIndex(maze, cx, cy)] === 1;
  });

  // The lantern's pool of light, and memory-dim corridors beyond it.
  const [px, py] = toScreen(player.x, player.y);
  const lightR = CELL * (4.5 + Math.sin(time * 7.3) * 0.06) * game.lightScale;
  const darkness = ctx.createRadialGradient(px, py, lightR * 0.32, px, py, lightR * 1.55);
  darkness.addColorStop(0, 'rgba(4,10,7,0)');
  darkness.addColorStop(0.55, 'rgba(4,10,7,0.10)');
  darkness.addColorStop(1, 'rgba(3,8,6,0.52)');
  ctx.fillStyle = darkness;
  ctx.fillRect(0, 0, viewW, VIEW.height);
  const warm = ctx.createRadialGradient(px, py, 0, px, py, lightR);
  warm.addColorStop(0, 'rgba(255,205,110,0.20)');
  warm.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, viewW, VIEW.height);

  if (game.screen === 'playing' && game.oil < 22) {
    const pulse = 0.10 + 0.08 * Math.sin(time * 5);
    const warn = ctx.createRadialGradient(px, py, lightR * 0.7, px, py, PLAY_WIDTH * 0.72);
    warn.addColorStop(0, 'rgba(160,30,20,0)');
    warn.addColorStop(1, `rgba(160,30,20,${pulse})`);
    ctx.fillStyle = warn;
    ctx.fillRect(0, 0, PLAY_WIDTH, VIEW.height);
  }

  drawExitArrow(ctx, game, time);
  ctx.restore();
}

// When the gate is off-screen, a golden arrow at the edge of the view keeps
// the way out marked; the key earns no such help until you have seen it.
function drawExitArrow(ctx, game, time) {
  if (game.screen !== 'playing' && game.screen !== 'paused') return;
  const { level, camera, player } = game;
  const gx = level.exit.x + 0.5;
  const gy = level.exit.y + 0.5;
  const sx = (gx - camera.x) * CELL;
  const sy = (gy - camera.y) * CELL;
  if (sx > 30 && sx < PLAY_WIDTH - 30 && sy > 30 && sy < VIEW.height - 30) return;
  const [px, py] = [(player.x - camera.x) * CELL, (player.y - camera.y) * CELL];
  const angle = Math.atan2(sy - py, sx - px);
  const ex = Math.max(46, Math.min(PLAY_WIDTH - 46, px + Math.cos(angle) * 330));
  const ey = Math.max(46, Math.min(VIEW.height - 46, py + Math.sin(angle) * 270));
  const bob = Math.sin(time * 3.2) * 4;
  ctx.save();
  ctx.translate(ex + Math.cos(angle) * bob, ey + Math.sin(angle) * bob);
  ctx.rotate(angle);
  ctx.shadowColor = 'rgba(255,183,71,0.8)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(-8, -13);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-8, 13);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, 'EXIT', ex, ey + 30, {
    font: `700 13px ${SANS}`, color: '#ffd76a', align: 'center',
  });
}

function drawGate(ctx, game, time, toScreen) {
  const { level } = game;
  const theme = level.spec.theme;
  if (!level.explored[cellIndex(level.maze, level.exit.x, level.exit.y)]
    && game.screen === 'playing') {
    // A beam of dawn light marks the way out even through unmapped dark.
    const [bx, by] = toScreen(level.exit.x + 0.5, level.exit.y + 0.5);
    if (bx > -80 && bx < PLAY_WIDTH + 80 && by > -80 && by < VIEW.height + 80) {
      const beam = ctx.createLinearGradient(bx, by - 190, bx, by);
      beam.addColorStop(0, 'rgba(255,215,106,0)');
      beam.addColorStop(1, 'rgba(255,215,106,0.30)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(bx - 7, by);
      ctx.lineTo(bx - 26, by - 190);
      ctx.lineTo(bx + 26, by - 190);
      ctx.lineTo(bx + 7, by);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }
  const [cx, cy] = toScreen(level.exit.x + 0.5, level.exit.y + 0.5);
  const open = level.gateOpen;
  ctx.save();
  // Dawn spilling through.
  const spill = ctx.createRadialGradient(cx, cy, 2, cx, cy, 74);
  spill.addColorStop(0, open ? 'rgba(255,236,170,0.85)' : 'rgba(255,215,106,0.34)');
  spill.addColorStop(1, 'rgba(255,215,106,0)');
  ctx.fillStyle = spill;
  ctx.beginPath();
  ctx.arc(cx, cy, 74, 0, Math.PI * 2);
  ctx.fill();
  // Stone posts and a golden arch.
  ctx.fillStyle = '#5a5148';
  roundRect(ctx, cx - 27, cy - 22, 11, 44, 4);
  ctx.fill();
  roundRect(ctx, cx + 16, cy - 22, 11, 44, 4);
  ctx.fill();
  ctx.strokeStyle = '#e8b64c';
  ctx.lineWidth = 6;
  ctx.shadowColor = 'rgba(255,183,71,0.75)';
  ctx.shadowBlur = 13;
  ctx.beginPath();
  ctx.arc(cx, cy - 18, 22, Math.PI, 0);
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (!open) {
    // Barred doors with a brass lock.
    ctx.fillStyle = 'rgba(58,38,16,0.92)';
    roundRect(ctx, cx - 17, cy - 34, 34, 56, 16);
    ctx.fill();
    ctx.strokeStyle = '#c9973f';
    ctx.lineWidth = 2.4;
    for (const off of [-11, -4, 4, 11]) {
      ctx.beginPath();
      ctx.moveTo(cx + off, cy - 30);
      ctx.lineTo(cx + off, cy + 20);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5a3c08';
    ctx.beginPath();
    ctx.arc(cx, cy - 4, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - 1.4, cy - 4, 2.8, 6);
  } else {
    ctx.fillStyle = 'rgba(255,244,200,0.9)';
    roundRect(ctx, cx - 15, cy - 32, 30, 54, 15);
    ctx.fill();
    for (let i = 0; i < 5; i += 1) {
      const a = -Math.PI / 2 + (i - 2) * 0.42 + Math.sin(time * 2 + i) * 0.05;
      ctx.strokeStyle = 'rgba(255,215,106,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 6);
      ctx.lineTo(cx + Math.cos(a) * 58, cy - 6 + Math.sin(a) * 58);
      ctx.stroke();
    }
  }
  // The sign every lost walker wants to see.
  roundRect(ctx, cx - 30, cy - 62, 60, 22, 7);
  ctx.fillStyle = 'rgba(20,14,4,0.88)';
  ctx.fill();
  ctx.strokeStyle = '#e8b64c';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, 'EXIT', cx, cy - 50, { font: `700 14px ${SANS}`, color: '#ffd76a', align: 'center' });
  void theme;
  ctx.restore();
}

function drawKeyAndOrbs(ctx, game, time, toScreen) {
  const { level } = game;
  for (const orb of level.orbs) {
    if (orb.taken) continue;
    if (!level.explored[cellIndex(level.maze, orb.x, orb.y)]) continue;
    const [sx, sy] = toScreen(orb.x + 0.5, orb.y + 0.5 + Math.sin(time * 2.6 + orb.phase) * 0.07);
    ctx.save();
    ctx.shadowColor = '#8fe8ff';
    ctx.shadowBlur = 17;
    const drop = ctx.createRadialGradient(sx - 3, sy - 4, 1, sx, sy, 11);
    drop.addColorStop(0, '#ffffff');
    drop.addColorStop(0.45, '#aef2ff');
    drop.addColorStop(1, '#2f9ec4');
    ctx.fillStyle = drop;
    ctx.beginPath();
    ctx.arc(sx, sy, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(sx - 3, sy - 3.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  if (!level.key.taken && level.explored[cellIndex(level.maze, level.key.x, level.key.y)]) {
    const [sx, sy] = toScreen(level.key.x + 0.5, level.key.y + 0.5 + Math.sin(time * 2.2) * 0.06);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.6 + Math.sin(time * 1.8) * 0.14);
    ctx.shadowColor = 'rgba(255,183,71,0.9)';
    ctx.shadowBlur = 18;
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(-9, 0, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-2, 0);
    ctx.lineTo(17, 0);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(11, 8);
    ctx.moveTo(17, 0);
    ctx.lineTo(17, 10);
    ctx.stroke();
    ctx.restore();
    text(ctx, 'BRASS KEY', sx, sy - 26, {
      font: `700 11px ${SANS}`, color: '#ffd76a', align: 'center',
    });
  }
}

function drawWisp(ctx, game, wisp, time, toScreen) {
  const cell = { x: Math.floor(wisp.x), y: Math.floor(wisp.y) };
  if (!game.level.explored[cellIndex(game.level.maze, cell.x, cell.y)]) return;
  const [sx, sy] = toScreen(wisp.x, wisp.y + Math.sin(time * 3.4 + wisp.phase) * 0.05);
  ctx.save();
  ctx.translate(sx, sy);
  const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
  aura.addColorStop(0, wisp.chasing ? 'rgba(255,80,90,0.34)' : 'rgba(150,90,255,0.26)');
  aura.addColorStop(1, 'rgba(80,40,160,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  // A ball of thorns, slowly turning.
  ctx.rotate(time * 0.7 + wisp.phase);
  ctx.fillStyle = '#241233';
  ctx.strokeStyle = '#4a2a72';
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.16) * 13, Math.sin(a - 0.16) * 13);
    ctx.lineTo(Math.cos(a) * 24, Math.sin(a) * 24);
    ctx.lineTo(Math.cos(a + 0.16) * 13, Math.sin(a + 0.16) * 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fillStyle = '#31184a';
  ctx.fill();
  ctx.rotate(-time * 0.7 - wisp.phase);
  // Eyes that find you.
  const look = Math.atan2(game.player.y - wisp.y, game.player.x - wisp.x);
  for (const off of [-6, 6]) {
    const ex = off + Math.cos(look) * 2.5;
    const ey = -2 + Math.sin(look) * 2.5;
    ctx.fillStyle = wisp.chasing ? '#ff5a5a' : '#ffb3e2';
    ctx.shadowColor = wisp.chasing ? '#ff5a5a' : '#ff8fd0';
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.arc(ex, ey, wisp.chasing ? 3.4 : 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  if (wisp.chasing) {
    text(ctx, '!', 0, -34 + Math.sin(time * 6) * 2, {
      font: `700 20px ${SANS}`, color: '#ff7a7a', align: 'center',
    });
  }
  ctx.restore();
}

function drawPlayer(ctx, game, time, toScreen) {
  const { player } = game;
  if (player.invuln > 0 && Math.floor(time * 14) % 2 === 0 && game.screen === 'playing') return;
  const bob = player.moving ? Math.abs(Math.sin(player.walkPhase)) * 3.2 : Math.sin(time * 2) * 1.1;
  const [sx, sy] = toScreen(player.x, player.y);
  ctx.save();
  ctx.translate(sx, sy);
  // Shadow, cloak, hood, face, scarf — a small keeper of the light.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 17, 15, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(0, -bob);
  const sway = player.moving ? Math.sin(player.walkPhase) * 0.06 : 0;
  ctx.rotate(sway);
  const cloak = ctx.createLinearGradient(0, -18, 0, 20);
  cloak.addColorStop(0, '#2e8f86');
  cloak.addColorStop(1, '#17544f');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -19);
  ctx.quadraticCurveTo(14, -12, 13, 6);
  ctx.quadraticCurveTo(12, 17, 6, 18);
  ctx.lineTo(-6, 18);
  ctx.quadraticCurveTo(-12, 17, -13, 6);
  ctx.quadraticCurveTo(-14, -12, 0, -19);
  ctx.fill();
  ctx.strokeStyle = 'rgba(8,40,38,0.8)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Hood and face, turned a little toward the walk.
  ctx.fillStyle = '#1d6b64';
  ctx.beginPath();
  ctx.arc(player.faceX * 2.5, -13, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd9b3';
  ctx.beginPath();
  ctx.arc(player.faceX * 3.5, -11.5, 7.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b2118';
  for (const off of [-2.8, 2.8]) {
    ctx.beginPath();
    ctx.arc(player.faceX * 4.5 + off, -12, 1.15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#a86a4a';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(player.faceX * 4.5, -8.6, 2.4, 0.25, Math.PI - 0.25);
  ctx.stroke();
  // Coral scarf.
  ctx.fillStyle = '#ff7a66';
  roundRect(ctx, -8, -4.5, 16, 5.5, 2.7);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-7, 0);
  ctx.quadraticCurveTo(-13 - player.faceX * 4, 7 + Math.sin(time * 5) * 1.6, -9, 13);
  ctx.quadraticCurveTo(-5, 8, -3, 1);
  ctx.closePath();
  ctx.fill();
  // The lantern, held out toward the dark.
  const lx = 15 + player.faceX * 3;
  const ly = 4 + Math.sin(time * 4.2) * 1.4 + (player.moving ? Math.sin(player.walkPhase * 2) * 1.2 : 0);
  ctx.strokeStyle = '#8a6a35';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(8, 2);
  ctx.quadraticCurveTo(13, -3, lx, ly - 9);
  ctx.stroke();
  const flame = ctx.createRadialGradient(lx, ly, 0, lx, ly, 21);
  flame.addColorStop(0, 'rgba(255,240,190,0.95)');
  flame.addColorStop(0.4, 'rgba(255,190,90,0.5)');
  flame.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.arc(lx, ly, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a3517';
  roundRect(ctx, lx - 5.5, ly - 9, 11, 4, 2);
  ctx.fill();
  roundRect(ctx, lx - 5.5, ly + 6, 11, 3.6, 2);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  roundRect(ctx, lx - 4.2, ly - 5.4, 8.4, 11.4, 3);
  ctx.fill();
  ctx.fillStyle = '#ff9d3c';
  ctx.beginPath();
  ctx.ellipse(lx, ly + 0.6 + Math.sin(time * 11) * 0.7, 2.5, 4.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// --- side panel: the timed, counted run and the map that fills ------------

function drawMinimap(ctx, game, time, x, y, size) {
  const { level, player } = game;
  const { maze } = level;
  const theme = level.spec.theme;
  const cw = size / maze.cols;
  const ch = (size * maze.rows / maze.cols) / maze.rows;
  const mapH = ch * maze.rows;
  ctx.save();
  roundRect(ctx, x - 8, y - 8, size + 16, mapH + 16, 12);
  ctx.fillStyle = 'rgba(6,14,10,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,106,0.4)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(x, y, size, mapH);
  ctx.clip();
  ctx.fillStyle = theme.fog;
  ctx.fillRect(x, y, size, mapH);
  // Explored ground in ink; unmapped hollow stays dark. This is the map
  // filling as you go.
  for (let cy = 0; cy < maze.rows; cy += 1) {
    for (let cx = 0; cx < maze.cols; cx += 1) {
      if (!level.explored[cellIndex(maze, cx, cy)]) continue;
      ctx.fillStyle = (cx + cy) % 2 === 0 ? theme.mapFloor : theme.mapFloorAlt;
      ctx.fillRect(x + cx * cw, y + cy * ch, cw + 0.6, ch + 0.6);
    }
  }
  ctx.strokeStyle = theme.hedgeDark;
  ctx.lineWidth = Math.max(1.3, cw * 0.26);
  ctx.lineCap = 'round';
  for (const seg of level.segments) {
    if (!segmentExplored(level, seg)) continue;
    ctx.beginPath();
    ctx.moveTo(x + seg.x1 * cw, y + seg.y1 * ch);
    ctx.lineTo(x + seg.x2 * cw, y + seg.y2 * ch);
    ctx.stroke();
  }
  // Dewlight still waiting, the key once seen, wisps you have mapped.
  ctx.fillStyle = '#aef2ff';
  for (const orb of level.orbs) {
    if (orb.taken || !level.explored[cellIndex(maze, orb.x, orb.y)]) continue;
    ctx.beginPath();
    ctx.arc(x + (orb.x + 0.5) * cw, y + (orb.y + 0.5) * ch, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!level.key.taken && level.explored[cellIndex(maze, level.key.x, level.key.y)]) {
    const kx = x + (level.key.x + 0.5) * cw;
    const ky = y + (level.key.y + 0.5) * ch;
    ctx.fillStyle = '#ffd76a';
    ctx.shadowColor = '#ffd76a';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(kx, ky, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    text(ctx, 'KEY', kx, ky - 11, { font: `700 9px ${SANS}`, color: '#ffd76a', align: 'center' });
  }
  for (const wisp of level.wisps) {
    const cell = { x: Math.floor(wisp.x), y: Math.floor(wisp.y) };
    if (!level.explored[cellIndex(maze, cell.x, cell.y)]) continue;
    ctx.fillStyle = wisp.chasing ? '#ff5a5a' : '#c99aff';
    ctx.beginPath();
    ctx.arc(x + wisp.x * cw, y + wisp.y * ch, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // The gate is marked from the first step: a golden arch labelled EXIT.
  const gx = x + (level.exit.x + 0.5) * cw;
  const gy = y + (level.exit.y + 0.5) * ch;
  ctx.save();
  ctx.shadowColor = '#ffd76a';
  ctx.shadowBlur = 12 + Math.sin(time * 3.4) * 4;
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(gx, gy + 3, 7, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(gx - 7, gy + 3);
  ctx.lineTo(gx - 7, gy + 9);
  ctx.moveTo(gx + 7, gy + 3);
  ctx.lineTo(gx + 7, gy + 9);
  ctx.stroke();
  ctx.restore();
  text(ctx, 'EXIT', Math.max(x + 16, Math.min(x + size - 16, gx)), Math.max(y + 9, gy - 13), { font: `700 10px ${SANS}`, color: '#ffd76a', align: 'center' });
  // You, a pulsing lantern dot.
  const px = x + player.x * cw;
  const py = y + player.y * ch;
  ctx.save();
  ctx.shadowColor = '#ffe9a8';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath();
  ctx.arc(px, py, 4.6 + Math.sin(time * 4) * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,246,216,0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(px, py, 8 + (time % 1.4) * 7, 0, Math.PI * 2);
  ctx.globalAlpha = Math.max(0, 0.55 - (time % 1.4) * 0.4);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
  return mapH;
}

function statBlock(ctx, label, value, x, y, color = '#f7efda', valueSize = 30) {
  text(ctx, label, x, y, { font: `700 12px ${SANS}`, color: 'rgba(243,234,210,0.62)' });
  text(ctx, value, x, y + 26, { font: `700 ${valueSize}px ${MONO}`, color });
}

function drawPanel(ctx, game, time) {
  const x = PLAY_WIDTH;
  const w = VIEW.width - PLAY_WIDTH;
  const theme = game.level.spec.theme;
  ctx.save();
  const panel = ctx.createLinearGradient(x, 0, x + w, VIEW.height);
  panel.addColorStop(0, '#10231a');
  panel.addColorStop(1, '#0a1811');
  ctx.fillStyle = panel;
  ctx.fillRect(x, 0, w, VIEW.height);
  ctx.fillStyle = 'rgba(255,215,106,0.5)';
  ctx.fillRect(x, 0, 2, VIEW.height);

  text(ctx, 'WICKLIGHT HOLLOW', x + 24, 30, { font: `700 19px ${SERIF}`, color: '#ffd76a' });
  text(ctx, `Hollow ${game.level.index + 1} of 5 · ${game.level.spec.name}`, x + 24, 55, {
    font: `14px ${SANS}`, color: 'rgba(243,234,210,0.8)',
  });
  text(ctx, DIFFICULTIES[game.difficulty].name, x + w - 24, 30, {
    font: `700 13px ${SANS}`, color: theme.accent, align: 'right',
  });

  // The run, timed and counted.
  statBlock(ctx, 'TIME', formatTime(game.runTime), x + 24, 92);
  statBlock(ctx, 'STEPS', String(game.steps), x + 150, 92);
  statBlock(ctx, 'SCORE', String(game.score), x + 258, 92, '#ffd76a', 26);

  // Lantern oil: the clock that can kill you.
  const oilFrac = Math.max(0, game.oil / 100);
  text(ctx, game.oil < 22 && game.screen === 'playing' ? '⚠ LANTERN OIL' : 'LANTERN OIL', x + 24, 158, {
    font: `700 12px ${SANS}`, color: game.oil < 22 ? '#ff9a8a' : 'rgba(243,234,210,0.62)',
  });
  roundRect(ctx, x + 24, 170, w - 48, 17, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fill();
  if (oilFrac > 0) {
    const oilGrad = ctx.createLinearGradient(x + 24, 0, x + w - 24, 0);
    oilGrad.addColorStop(0, oilFrac < 0.22 ? '#e2483a' : '#f7b955');
    oilGrad.addColorStop(1, oilFrac < 0.22 ? '#ff7a5c' : '#ffd76a');
    roundRect(ctx, x + 24, 170, (w - 48) * oilFrac, 17, 8);
    ctx.fillStyle = oilGrad;
    ctx.fill();
  }
  text(ctx, `${Math.ceil(game.oil)}`, x + w - 24, 158, {
    font: `700 13px ${MONO}`, color: '#ffd76a', align: 'right',
  });

  // Key and dewlight status.
  const keyLabel = game.hasKey ? '🗝  BRASS KEY — gate will open' : '🗝  No key yet — the gate is locked';
  text(ctx, keyLabel, x + 24, 208, {
    font: `700 14.5px ${SANS}`, color: game.hasKey ? '#ffd76a' : 'rgba(243,234,210,0.78)',
  });
  text(ctx, `✦ Dewlight  ${game.orbsGot} / ${game.level.orbs.length}   (+oil, +score)`, x + 24, 232, {
    font: `14px ${SANS}`, color: '#aef2ff',
  });

  // The map that fills as you go.
  const pct = Math.round(game.exploredPct * 100);
  text(ctx, 'MAP', x + 24, 262, { font: `700 12px ${SANS}`, color: 'rgba(243,234,210,0.62)' });
  text(ctx, `${pct}% charted`, x + w - 24, 262, {
    font: `700 12.5px ${MONO}`, color: theme.accent, align: 'right',
  });
  const mapH = drawMinimap(ctx, game, time, x + 24, 278, w - 48);

  // Compass to the gate, by true corridor distance.
  const cy = 278 + mapH + 34;
  const angle = Math.atan2(game.level.exit.y + 0.5 - game.player.y,
    game.level.exit.x + 0.5 - game.player.x);
  ctx.save();
  ctx.translate(x + 44, cy);
  ctx.strokeStyle = 'rgba(255,215,106,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 19, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(angle);
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(-6, -6.5);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-6, 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  const paces = game.pacesToExit;
  text(ctx, paces === null ? 'EXIT — beyond the dark' : `EXIT · ${paces} paces by corridor`, x + 76, cy - 9, {
    font: `700 15px ${SANS}`, color: '#ffd76a',
  });
  text(ctx, game.hasKey ? 'The gate will open for you.' : 'Find the brass key first.', x + 76, cy + 13, {
    font: `13px ${SANS}`, color: 'rgba(243,234,210,0.72)',
  });

  text(ctx, 'WASD / arrows or hold mouse · Shift sprint', x + 24, VIEW.height - 40, {
    font: `12.5px ${SANS}`, color: 'rgba(243,234,210,0.55)',
  });
  text(ctx, 'P pause · R restart · M mute', x + 24, VIEW.height - 18, {
    font: `12.5px ${SANS}`, color: 'rgba(243,234,210,0.55)',
  });
  ctx.restore();
}

// --- screens around the maze ----------------------------------------------

function dimScreen(ctx, alpha = 0.62) {
  ctx.fillStyle = `rgba(4,12,8,${alpha})`;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

function panelCard(ctx, x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 34;
  roundRect(ctx, x, y, w, h, 22);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, 'rgba(22,44,32,0.97)');
  grad.addColorStop(1, 'rgba(12,28,19,0.97)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,215,106,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawTitle(ctx, game, time) {
  dimScreen(ctx, 0.5);
  const cx = VIEW.width / 2;
  // Lantern glow behind the name.
  const glow = ctx.createRadialGradient(cx, 168, 10, cx, 168, 430);
  glow.addColorStop(0, 'rgba(255,205,110,0.30)');
  glow.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, VIEW.width, 480);
  text(ctx, '✦  a lantern maze  ✦', cx, 74, {
    font: `italic 19px ${SERIF}`, color: '#ffe9a8', align: 'center',
  });
  ctx.save();
  ctx.shadowColor = 'rgba(255,183,71,0.65)';
  ctx.shadowBlur = 30;
  text(ctx, 'WICKLIGHT HOLLOW', cx, 138, {
    font: `700 74px ${SERIF}`, color: '#fff3cf', align: 'center',
  });
  ctx.restore();
  text(ctx, 'Five hedge mazes between you and the dawn. Carry the light, chart the map,', cx, 196, {
    font: `19px ${SANS}`, color: '#f3ead2', align: 'center',
  });
  text(ctx, 'steal the brass key from its dead end — and mind the thorn wisps.', cx, 224, {
    font: `19px ${SANS}`, color: '#f3ead2', align: 'center',
  });

  const how = [
    ['🗺', 'The map fills as you walk', 'Unmapped hollow is dark; charted corridors stay in ink.'],
    ['🗝', 'Key first, then the golden gate', 'The EXIT is marked — but it only opens for the brass key.'],
    ['🪔', 'Oil is your clock', 'Dewlight orbs refill it. Wisps and sprinting burn it.'],
  ];
  how.forEach(([icon, head, sub], i) => {
    const bx = cx - 492 + i * 336;
    panelCard(ctx, bx, 262, 316, 118);
    text(ctx, icon, bx + 34, 296, { font: '30px sans-serif', align: 'center' });
    text(ctx, head, bx + 62, 296, { font: `700 16.5px ${SANS}`, color: '#ffd76a' });
    // Wrap the sub-line by hand to two short lines.
    const words = sub.split(' ');
    let line = '';
    let ly = 330;
    for (const word of words) {
      if ((line + word).length > 34) {
        text(ctx, line.trim(), bx + 24, ly, { font: `13.5px ${SANS}`, color: 'rgba(243,234,210,0.85)' });
        ly += 20;
        line = '';
      }
      line += `${word} `;
    }
    if (line.trim()) {
      text(ctx, line.trim(), bx + 24, ly, { font: `13.5px ${SANS}`, color: 'rgba(243,234,210,0.85)' });
    }
  });

  text(ctx, 'CHOOSE YOUR NIGHT', cx, 440, {
    font: `700 13px ${SANS}`, color: 'rgba(243,234,210,0.7)', align: 'center',
  });
  drawButtons(ctx, game, time);
  text(ctx, 'WASD / arrows or hold the mouse to walk · Shift to sprint · P pause · M mute', cx, 664, {
    font: `14.5px ${SANS}`, color: 'rgba(243,234,210,0.78)', align: 'center',
  });
  text(ctx, 'Best score this visit: ' + game.bestScore, cx, 692, {
    font: `13px ${MONO}`, color: 'rgba(255,215,106,0.75)', align: 'center',
  });
}

function drawPaused(ctx, game, time) {
  dimScreen(ctx, 0.58);
  const cx = VIEW.width / 2;
  panelCard(ctx, cx - 230, 168, 460, 392);
  text(ctx, 'The lantern rests', cx, 228, { font: `700 38px ${SERIF}`, color: '#fff3cf', align: 'center' });
  text(ctx, `${game.level.spec.name} · ${formatTime(game.runTime)} · ${game.steps} steps`, cx, 272, {
    font: `16px ${MONO}`, color: 'rgba(243,234,210,0.85)', align: 'center',
  });
  drawButtons(ctx, game, time);
}

function starsRow(ctx, stars, cx, y) {
  for (let i = 0; i < 3; i += 1) {
    ctx.save();
    ctx.translate(cx + (i - 1) * 64, y);
    ctx.shadowColor = i < stars ? 'rgba(255,215,106,0.9)' : 'transparent';
    ctx.shadowBlur = i < stars ? 18 : 0;
    ctx.fillStyle = i < stars ? '#ffd76a' : 'rgba(243,234,210,0.22)';
    ctx.beginPath();
    for (let p = 0; p < 10; p += 1) {
      const r = p % 2 === 0 ? 26 : 11;
      const a = -Math.PI / 2 + (p / 10) * Math.PI * 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (p === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function statRows(ctx, rows, cx, y) {
  rows.forEach(([label, value], i) => {
    const ry = y + i * 34;
    text(ctx, label, cx - 170, ry, { font: `15px ${SANS}`, color: 'rgba(243,234,210,0.75)' });
    text(ctx, value, cx + 170, ry, { font: `700 17px ${MONO}`, color: '#f7efda', align: 'right' });
  });
}

function drawClear(ctx, game, time) {
  dimScreen(ctx, 0.42);
  const cx = VIEW.width / 2;
  panelCard(ctx, cx - 270, 96, 540, 528);
  text(ctx, '✦  GATE OPEN  ✦', cx, 142, { font: `700 15px ${SANS}`, color: '#ffd76a', align: 'center' });
  text(ctx, `${game.level.spec.name} cleared!`, cx, 188, {
    font: `700 42px ${SERIF}`, color: '#fff3cf', align: 'center',
  });
  starsRow(ctx, game.lastStars, cx, 246);
  statRows(ctx, [
    ['Time', formatTime(game.runTime)],
    ['Steps', String(game.steps)],
    ['Dewlight gathered', `${game.orbsGot} / ${game.level.orbs.length}`],
    ['Map charted', `${Math.round(game.exploredPct * 100)}%`],
    ['Oil to spare', `${Math.ceil(game.oil)}`],
    ['Hollow bonus', `+${game.lastBonus}`],
    ['Score', String(game.score)],
  ], cx, 302);
  drawButtons(ctx, game, time);
}

function drawDark(ctx, game, time) {
  dimScreen(ctx, 0.72);
  const cx = VIEW.width / 2;
  panelCard(ctx, cx - 270, 150, 540, 452);
  text(ctx, '🪔', cx, 216, { font: '44px sans-serif', align: 'center' });
  text(ctx, 'The light went out', cx, 278, { font: `700 42px ${SERIF}`, color: '#fff3cf', align: 'center' });
  text(ctx, `The ${game.level.spec.name} keeps its secret — this time.`, cx, 322, {
    font: `16.5px ${SANS}`, color: 'rgba(243,234,210,0.88)', align: 'center',
  });
  statRows(ctx, [
    ['Time in the hollow', formatTime(game.runTime)],
    ['Steps taken', String(game.steps)],
    ['Map charted', `${Math.round(game.exploredPct * 100)}%`],
  ], cx, 366);
  drawButtons(ctx, game, time);
}

function drawDawn(ctx, game, time) {
  // Dawn breaking over the last hedge.
  const dawn = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  dawn.addColorStop(0, 'rgba(255,170,90,0.30)');
  dawn.addColorStop(0.55, 'rgba(255,215,106,0.16)');
  dawn.addColorStop(1, 'rgba(20,40,26,0.30)');
  ctx.fillStyle = dawn;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const cx = VIEW.width / 2;
  panelCard(ctx, cx - 290, 84, 580, 600);
  text(ctx, '☀  DAWN  ☀', cx, 132, { font: `700 16px ${SANS}`, color: '#ffd76a', align: 'center' });
  text(ctx, 'You walked the hollow home', cx, 182, {
    font: `700 40px ${SERIF}`, color: '#fff3cf', align: 'center',
  });
  text(ctx, 'All five mazes charted, every gate opened by its own key.', cx, 222, {
    font: `16px ${SANS}`, color: 'rgba(243,234,210,0.9)', align: 'center',
  });
  starsRow(ctx, game.totalStars > 11 ? 3 : game.totalStars > 7 ? 2 : 1, cx, 276);
  statRows(ctx, [
    ['Total time', formatTime(game.totalTime)],
    ['Total steps', String(game.totalSteps)],
    ['Dewlight gathered', String(game.totalOrbs)],
    ['Stars', `${game.totalStars} / 15`],
    ['Final score', String(game.score)],
  ], cx, 332);
  drawButtons(ctx, game, time);
}

function drawToast(ctx, game, time) {
  if (!game.message || time > game.message.until) return;
  const fade = Math.min(1, (game.message.until - time) / 0.5);
  ctx.save();
  ctx.globalAlpha = fade;
  const w = Math.max(300, game.message.text.length * 9.6 + 48);
  roundRect(ctx, PLAY_WIDTH / 2 - w / 2, 26, w, 46, 23);
  ctx.fillStyle = 'rgba(10,24,16,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,106,0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, game.message.text, PLAY_WIDTH / 2, 50, {
    font: `700 17px ${SANS}`, color: '#ffe9a8', align: 'center',
  });
  ctx.restore();
}

export function drawGame(ctx, game, time) {
  ctx.fillStyle = '#0a1410';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawMaze(ctx, game, time);
  if (game.screen !== 'title') drawPanel(ctx, game, time);
  if (game.screen === 'playing' || game.screen === 'paused') drawToast(ctx, game, time);
  if (game.screen === 'title') drawTitle(ctx, game, time);
  else if (game.screen === 'paused') drawPaused(ctx, game, time);
  else if (game.screen === 'clear') drawClear(ctx, game, time);
  else if (game.screen === 'dark') drawDark(ctx, game, time);
  else if (game.screen === 'dawn') drawDawn(ctx, game, time);
}
