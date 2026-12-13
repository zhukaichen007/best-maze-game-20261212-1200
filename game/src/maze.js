// maze.js — growing the hollow: a procedural hedge maze per level, plus the
// path-finding the wisps, the compass and the placement rules all share.
//
// A maze is a grid of cells. Each cell knows its four walls; carving removes
// the wall on both sides, so the grid can never disagree with itself.

export const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

// Recursive-backtracker carve, then braid: knock a few extra walls down so
// the hollow has loops. A loop is a choice — flee a wisp the long way round,
// or gamble on the short cut you half-remember.
export function growMaze(cols, rows, rng, braidChance) {
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      cells.push({ x, y, n: true, e: true, s: true, w: true, visited: false });
    }
  }
  const maze = { cols, rows, cells };
  const stack = [cells[0]];
  cells[0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = current.x + d.dx;
      const ny = current.y + d.dy;
      return inBounds(maze, nx, ny) && !cells[cellIndex(maze, nx, ny)].visited;
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = rng.pick(options);
    const next = cells[cellIndex(maze, current.x + dir.dx, current.y + dir.dy)];
    current[dir.wall] = false;
    next[dir.opposite] = false;
    next.visited = true;
    stack.push(next);
  }
  // Braid: open some dead ends into loops.
  for (const cell of cells) {
    const wallCount = ['n', 'e', 's', 'w'].filter((w) => cell[w]).length;
    if (wallCount === 3 && rng.chance(braidChance)) {
      const closed = DIRS.filter((d) => cell[d.wall]
        && inBounds(maze, cell.x + d.dx, cell.y + d.dy));
      if (closed.length > 0) {
        const dir = rng.pick(closed);
        const other = cells[cellIndex(maze, cell.x + dir.dx, cell.y + dir.dy)];
        cell[dir.wall] = false;
        other[dir.opposite] = false;
      }
    }
  }
  return maze;
}

export function openNeighbours(maze, x, y) {
  const cell = maze.cells[cellIndex(maze, x, y)];
  const out = [];
  for (const d of DIRS) {
    if (!cell[d.wall] && inBounds(maze, x + d.dx, y + d.dy)) {
      out.push({ x: x + d.dx, y: y + d.dy });
    }
  }
  return out;
}

// Breadth-first distances from one cell to everywhere reachable. Used to put
// the gate at the far end of the hollow, the key somewhere worth detouring
// for, and to tell the compass how many paces the way out really is.
export function distancesFrom(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: sx, y: sy }];
  dist[cellIndex(maze, sx, sy)] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const { x, y } = queue[head];
    for (const nb of openNeighbours(maze, x, y)) {
      const i = cellIndex(maze, nb.x, nb.y);
      if (dist[i] === -1) {
        dist[i] = dist[cellIndex(maze, x, y)] + 1;
        queue.push(nb);
      }
    }
  }
  return dist;
}

// The shortest cell-by-cell route between two cells, start excluded.
export function findPath(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [];
  const cameFrom = new Int32Array(maze.cols * maze.rows).fill(-2);
  cameFrom[cellIndex(maze, sx, sy)] = -1;
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head += 1) {
    const { x, y } = queue[head];
    if (x === tx && y === ty) break;
    for (const nb of openNeighbours(maze, x, y)) {
      const i = cellIndex(maze, nb.x, nb.y);
      if (cameFrom[i] === -2) {
        cameFrom[i] = cellIndex(maze, x, y);
        queue.push(nb);
      }
    }
  }
  if (cameFrom[cellIndex(maze, tx, ty)] === -2) return null;
  const path = [];
  let at = cellIndex(maze, tx, ty);
  while (at !== -1) {
    path.push({ x: at % maze.cols, y: Math.floor(at / maze.cols) });
    at = cameFrom[at];
  }
  path.reverse();
  path.shift(); // drop the start cell
  return path;
}

export function isDeadEnd(maze, x, y) {
  const cell = maze.cells[cellIndex(maze, x, y)];
  return ['n', 'e', 's', 'w'].filter((w) => cell[w]).length === 3;
}

// Pick a cell satisfying `accept`, preferring far ones: score a shuffled
// sample by distance and keep the best, so placement feels deliberate
// without always landing on the single farthest cell.
export function pickFarCell(maze, dist, rng, accept) {
  const candidates = [];
  for (const cell of maze.cells) {
    if (accept(cell, dist[cellIndex(maze, cell.x, cell.y)])) candidates.push(cell);
  }
  if (candidates.length === 0) return null;
  rng.shuffle(candidates);
  let best = candidates[0];
  let bestScore = -1;
  for (const cell of candidates.slice(0, 24)) {
    const score = dist[cellIndex(maze, cell.x, cell.y)] + rng.range(0, 6);
    if (score > bestScore) {
      bestScore = score;
      best = cell;
    }
  }
  return { x: best.x, y: best.y };
}
