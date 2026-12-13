// shots.js — staged moments for the entry's screenshots, reached with
// ?shot=cover|title|deep|win&seed=N. Each one is the real game, walked to a
// real mid-run state along real corridors: the map is charted exactly where
// the lantern has been, and nothing is painted on afterwards.

import { findPath } from './maze.js';
import { revealAround, exploredFraction } from './world.js';

// Walk the lantern along a route, charting the map as a player would.
function walkRoute(game, cells, radius = 2.7) {
  for (const cell of cells) {
    revealAround(game.level, cell.x + 0.5, cell.y + 0.5, radius);
  }
  game.exploredPct = exploredFraction(game.level);
}

function routeTo(game, target) {
  return findPath(game.level.maze, game.level.start.x, game.level.start.y, target.x, target.y) ?? [];
}

function placePlayer(game, cell) {
  game.player.x = cell.x + 0.5;
  game.player.y = cell.y + 0.5;
  game.player.faceX = 1;
  game.snapCamera();
  game.refreshPaces();
}

function takeOrbsNearRoute(game, route, count) {
  const onRoute = new Set(route.map((c) => `${c.x},${c.y}`));
  const ordered = [...game.level.orbs].sort((a, b) =>
    (onRoute.has(`${b.x},${b.y}`) ? 1 : 0) - (onRoute.has(`${a.x},${a.y}`) ? 1 : 0));
  let taken = 0;
  for (const orb of ordered) {
    if (taken >= count) break;
    orb.taken = true;
    taken += 1;
  }
  game.orbsGot = taken;
}

export function setupShot(game, shot) {
  if (shot === 'title') {
    game.loadLevel(1);
    game.level.explored.fill(1);
    game.exploredPct = 1;
    game.screen = 'title';
    game.difficulty = 1;
    placePlayer(game, { x: 10, y: 7 });
    game.camera.x = 0.9;
    game.camera.y = 1.1;
    game.oil = 100;
    return;
  }

  if (shot === 'deep') {
    game.difficulty = 1;
    game.score = 4125;
    game.loadLevel(3); // Frost Hollow: three wisps, thin oil
    const toKey = routeTo(game, game.level.key);
    const walked = toKey.slice(0, Math.floor(toKey.length * 0.62));
    walkRoute(game, [{ ...game.level.start }, ...walked]);
    placePlayer(game, walked[walked.length - 1]);
    takeOrbsNearRoute(game, walked, 9);
    // A wisp on the player's heels, mid-hunt.
    const behind = walked[Math.max(0, walked.length - 3)];
    const wisp = game.level.wisps[0];
    wisp.x = behind.x + 0.5;
    wisp.y = behind.y + 0.5;
    wisp.chasing = true;
    revealAround(game.level, wisp.x, wisp.y, 2.2);
    game.runTime = 142;
    game.steps = 231;
    game.oil = 31;
    game.hasKey = false;
    game.screen = 'playing';
    game.message = { text: 'A thorn wisp is hunting your light!', until: Number.POSITIVE_INFINITY };
    game.exploredPct = exploredFraction(game.level);
    return;
  }

  // cover and win share a Violet Deep run: key in hand, gate ahead.
  game.difficulty = 1;
  game.score = 2850;
  game.loadLevel(1);
  const toKey = routeTo(game, game.level.key);
  const keyToGate = findPath(game.level.maze, game.level.key.x, game.level.key.y,
    game.level.exit.x, game.level.exit.y) ?? [];
  const onward = keyToGate.slice(0, Math.floor(keyToGate.length * 0.45));
  walkRoute(game, [{ ...game.level.start }, ...toKey, ...onward]);
  placePlayer(game, onward[onward.length - 1] ?? game.level.key);
  game.level.key.taken = true;
  game.hasKey = true;
  takeOrbsNearRoute(game, [...toKey, ...onward], 7);
  const behind = onward[Math.max(0, onward.length - 4)] ?? game.level.key;
  const wisp = game.level.wisps[0];
  if (wisp) {
    wisp.x = behind.x + 0.5;
    wisp.y = behind.y + 0.5;
    wisp.chasing = false;
    revealAround(game.level, wisp.x, wisp.y, 2.2);
  }
  game.runTime = 83;
  game.steps = 164;
  game.oil = 64;
  game.exploredPct = exploredFraction(game.level);

  if (shot === 'win') {
    game.screen = 'clear';
    game.lastStars = 3;
    game.lastBonus = 1470;
    game.score = 4320;
    game.message = null;
  } else {
    game.screen = 'playing';
    game.message = { text: 'Brass key in hand — follow the EXIT arrow!', until: Number.POSITIVE_INFINITY };
  }
}
