// world.js — the five hollows of Wicklight Hollow: level shapes, palettes,
// difficulties, and building one level (maze, gate, key, dewlight, wisps)
// from a seed. Movement and collision for a round lantern-bearer live here.

import { growMaze, distancesFrom, findPath, isDeadEnd, pickFarCell, cellIndex } from './maze.js';
import { makeRandom } from './random.js';

export const VIEW = { width: 1280, height: 720 };
export const PLAY_WIDTH = 896; // the maze view; the rest is the side panel
export const CELL = 56; // pixels per maze cell in the play view

export const DIFFICULTIES = [
  { id: 'wanderer', name: 'Wanderer', blurb: 'Slow oil, sleepy wisps', drain: 0.42, wispSpeed: 0.82, scoreMult: 1 },
  { id: 'keeper', name: 'Keeper', blurb: 'The hollow as intended', drain: 0.6, wispSpeed: 1, scoreMult: 1.5 },
  { id: 'stormwatch', name: 'Stormwatch', blurb: 'Thin oil, hungry wisps', drain: 0.8, wispSpeed: 1.18, scoreMult: 2.25 },
];

// Five hollows, each larger, loopier and better guarded than the last, and
// each with its own hour of the night.
export const LEVELS = [
  {
    name: 'Mossgate', cols: 17, rows: 13, wisps: 0, orbs: 10, braid: 0.25, par: 75,
    theme: {
      sky: '#0a1a12', floor: '#1d3320', floorAlt: '#22402a', path: '#2c4a2e',
      hedge: '#2f6b3a', hedgeTop: '#4c9a52', hedgeDark: '#1c4526',
      accent: '#ffd76a', glow: '#ffe9a8', fog: '#060f0a', mapFloor: '#86b57e', mapFloorAlt: '#759e6e',
    },
  },
  {
    name: 'Violet Deep', cols: 21, rows: 15, wisps: 1, orbs: 13, braid: 0.35, par: 105,
    theme: {
      sky: '#140f24', floor: '#241a3d', floorAlt: '#2c2149', path: '#372a58',
      hedge: '#4a3577', hedgeTop: '#7a5bb5', hedgeDark: '#2e2050',
      accent: '#ffb3e2', glow: '#ffe3f4', fog: '#0b0716', mapFloor: '#a58bd8', mapFloorAlt: '#9378c6',
    },
  },
  {
    name: 'Ember Rows', cols: 25, rows: 17, wisps: 2, orbs: 16, braid: 0.42, par: 135,
    theme: {
      sky: '#1c0f0a', floor: '#38200f', floorAlt: '#452914', path: '#54331a',
      hedge: '#7a3b1e', hedgeTop: '#c46a35', hedgeDark: '#4d2411',
      accent: '#ffd76a', glow: '#fff0c0', fog: '#120805', mapFloor: '#d99a5c', mapFloorAlt: '#c58547',
    },
  },
  {
    name: 'Frost Hollow', cols: 29, rows: 19, wisps: 3, orbs: 19, braid: 0.5, par: 165,
    theme: {
      sky: '#08161f', floor: '#14303f', floorAlt: '#1a3c4e', path: '#214c61',
      hedge: '#2a6b84', hedgeTop: '#57b6cf', hedgeDark: '#174254',
      accent: '#aef2ff', glow: '#e8fbff', fog: '#050e14', mapFloor: '#7fc3d9', mapFloorAlt: '#68aec6',
    },
  },
  {
    name: 'Dawn Thicket', cols: 33, rows: 21, wisps: 4, orbs: 22, braid: 0.55, par: 200,
    theme: {
      sky: '#1a1408', floor: '#3a2f14', floorAlt: '#473a1a', path: '#58491f',
      hedge: '#7d6420', hedgeTop: '#c9a63f', hedgeDark: '#50400f',
      accent: '#fff3b0', glow: '#fffbe0', fog: '#100c04', mapFloor: '#dec06a', mapFloorAlt: '#c9a94f',
    },
  },
];

// Wall segments in cell units, gathered once per level: every north and west
// wall, plus the outer east and south edges. Collision and hedge drawing
// both read this list, so what you see is exactly what stops you.
export function wallSegments(maze) {
  const segments = [];
  for (const cell of maze.cells) {
    if (cell.n) segments.push({ x1: cell.x, y1: cell.y, x2: cell.x + 1, y2: cell.y });
    if (cell.w) segments.push({ x1: cell.x, y1: cell.y, x2: cell.x, y2: cell.y + 1 });
    if (cell.x === maze.cols - 1 && cell.e) {
      segments.push({ x1: cell.x + 1, y1: cell.y, x2: cell.x + 1, y2: cell.y + 1 });
    }
    if (cell.y === maze.rows - 1 && cell.s) {
      segments.push({ x1: cell.x, y1: cell.y + 1, x2: cell.x + 1, y2: cell.y + 1 });
    }
  }
  return segments;
}

function distanceToSegment(px, py, seg) {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - seg.x1) * dx + (py - seg.y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = seg.x1 + t * dx;
  const cy = seg.y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

// Move a circle through the maze one axis at a time, so sliding along a
// hedge feels like brushing past it instead of sticking to it. Returns how
// much of the intended move survived, and whether a wall was struck.
export function moveCircle(level, pos, dx, dy, radius) {
  let bumped = false;
  const tryAxis = (nx, ny) => {
    for (const seg of level.segments) {
      if (Math.abs(seg.x1 - nx) > 1.6 && Math.abs(seg.x2 - nx) > 1.6) continue;
      if (Math.abs(seg.y1 - ny) > 1.6 && Math.abs(seg.y2 - ny) > 1.6) continue;
      if (distanceToSegment(nx, ny, seg) < radius) return false;
    }
    // The locked gate is a round obstacle in its cell until the key turns.
    if (!level.gateOpen) {
      const gx = level.exit.x + 0.5;
      const gy = level.exit.y + 0.5;
      if (Math.hypot(nx - gx, ny - gy) < radius + 0.34) return false;
    }
    return true;
  };
  let movedX = 0;
  let movedY = 0;
  if (dx !== 0) {
    if (tryAxis(pos.x + dx, pos.y)) { pos.x += dx; movedX = dx; } else bumped = true;
  }
  if (dy !== 0) {
    if (tryAxis(pos.x, pos.y + dy)) { pos.y += dy; movedY = dy; } else bumped = true;
  }
  return { movedX, movedY, bumped };
}

export function buildLevel(levelIndex, seed) {
  const spec = LEVELS[levelIndex];
  const rng = makeRandom(seed * 7919 + levelIndex * 104729 + 17);
  const maze = growMaze(spec.cols, spec.rows, rng, spec.braid);
  const start = { x: 0, y: spec.rows - 1 };
  const dist = distancesFrom(maze, start.x, start.y);

  // The golden gate sits at the far end of the hollow by true walking
  // distance, never merely far on the page.
  const exit = pickFarCell(maze, dist, rng, (cell, d) => d > (spec.cols + spec.rows) * 0.8)
    ?? { x: spec.cols - 1, y: 0 };

  // The brass key hides in a dead end worth detouring for: far from the
  // start, and not simply next to the gate.
  const distToExit = distancesFrom(maze, exit.x, exit.y);
  const key = pickFarCell(maze, dist, rng, (cell, d) => {
    const toExit = distToExit[cellIndex(maze, cell.x, cell.y)];
    return isDeadEnd(maze, cell.x, cell.y) && d > 8 && toExit > 6
      && !(cell.x === start.x && cell.y === start.y);
  }) ?? pickFarCell(maze, dist, rng, (cell, d) => d > 10
    && !(cell.x === exit.x && cell.y === exit.y));

  // Dewlight orbs reward the wrong turns: dead ends first, then anywhere
  // a few paces from the start, the key and the gate.
  const taken = new Set([
    cellIndex(maze, start.x, start.y),
    cellIndex(maze, exit.x, exit.y),
    cellIndex(maze, key.x, key.y),
  ]);
  const orbCells = [];
  const shuffled = rng.shuffle([...maze.cells]);
  for (const pass of [0, 1]) {
    for (const cell of shuffled) {
      if (orbCells.length >= spec.orbs) break;
      const i = cellIndex(maze, cell.x, cell.y);
      if (taken.has(i) || dist[i] < 4) continue;
      if (pass === 0 && !isDeadEnd(maze, cell.x, cell.y)) continue;
      taken.add(i);
      orbCells.push({ x: cell.x, y: cell.y, taken: false, phase: rng.range(0, Math.PI * 2) });
    }
  }

  // Thorn wisps wake far from the start and patrol from there.
  const wisps = [];
  for (let i = 0; i < spec.wisps; i += 1) {
    const home = pickFarCell(maze, dist, rng, (cell, d) => d > 12
      && wisps.every((w) => Math.abs(w.home.x - cell.x) + Math.abs(w.home.y - cell.y) > 7))
      ?? { x: spec.cols - 1, y: spec.rows - 1 };
    wisps.push({
      home,
      x: home.x + 0.5,
      y: home.y + 0.5,
      path: [],
      repathIn: rng.range(0, 0.4),
      phase: rng.range(0, Math.PI * 2),
      chasing: false,
      stun: 0,
    });
  }

  return {
    index: levelIndex,
    spec,
    maze,
    segments: wallSegments(maze),
    start,
    exit,
    key: { ...key, taken: false },
    orbs: orbCells,
    wisps,
    explored: new Uint8Array(spec.cols * spec.rows),
    gateOpen: false,
    seed,
  };
}

// Reveal the cells around a position: the map fills as you go, and what you
// have seen stays on the map in dimmer ink. Returns how many cells are new.
export function revealAround(level, px, py, radius) {
  const { maze } = level;
  let fresh = 0;
  const x0 = Math.max(0, Math.floor(px - radius - 1));
  const x1 = Math.min(maze.cols - 1, Math.ceil(px + radius + 1));
  const y0 = Math.max(0, Math.floor(py - radius - 1));
  const y1 = Math.min(maze.rows - 1, Math.ceil(py + radius + 1));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      if (Math.hypot(x + 0.5 - px, y + 0.5 - py) <= radius) {
        const i = cellIndex(maze, x, y);
        if (!level.explored[i]) {
          level.explored[i] = 1;
          fresh += 1;
        }
      }
    }
  }
  return fresh;
}

export function exploredFraction(level) {
  let seen = 0;
  for (const cell of level.explored) seen += cell;
  return seen / level.explored.length;
}

// One wisp's patrol: drift between far corners, but if the lantern is close
// by true corridor distance, hunt it. Wisps pass through their own hedges'
// gaps only — they use the same corridors you do.
export function stepWisp(level, wisp, playerCell, playerDist, dt, speed, rng) {
  if (wisp.stun > 0) {
    wisp.stun -= dt;
    return;
  }
  wisp.repathIn -= dt;
  const wispCell = { x: Math.floor(wisp.x), y: Math.floor(wisp.y) };
  const huntDist = playerDist[cellIndex(level.maze, wispCell.x, wispCell.y)];
  wisp.chasing = huntDist >= 0 && huntDist <= 7;
  if (wisp.repathIn <= 0 || wisp.path.length === 0) {
    wisp.repathIn = wisp.chasing ? 0.35 : 1.2;
    let target;
    if (wisp.chasing) {
      target = playerCell;
    } else {
      const dist = distancesFrom(level.maze, wispCell.x, wispCell.y);
      target = pickFarCell(level.maze, dist, rng, (cell, d) => d >= 6 && d <= 14)
        ?? wisp.home;
    }
    wisp.path = findPath(level.maze, wispCell.x, wispCell.y, target.x, target.y) ?? [];
  }
  if (wisp.path.length === 0) return;
  const next = wisp.path[0];
  const tx = next.x + 0.5;
  const ty = next.y + 0.5;
  const dx = tx - wisp.x;
  const dy = ty - wisp.y;
  const len = Math.hypot(dx, dy);
  const step = speed * (wisp.chasing ? 1.12 : 0.72) * dt;
  if (len <= step) {
    wisp.x = tx;
    wisp.y = ty;
    wisp.path.shift();
  } else {
    wisp.x += (dx / len) * step;
    wisp.y += (dy / len) * step;
  }
}
