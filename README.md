[![best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200) [![rank](https://make.fun/badge/best-maze-game-20261212-1200/zhukaichen007/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200) [![reward](https://make.fun/badge/best-maze-game-20261212-1200/zhukaichen007/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

# Wicklight Hollow — a lantern maze

Five hedge mazes stand between you and the dawn. You are the keeper of a
small lantern: chart each hollow as you walk it, steal the brass key from
its dead end, and reach the golden EXIT gate before your oil burns down.

- **The map fills as you go:** unmapped hollow is star-specked dark; every
  corridor your lantern has touched stays on the side-panel map in ink,
  with dewlight, the key (once seen), wisps and the marked EXIT gate on it.
  A compass counts the true corridor paces to the gate.
- **Key first, then the gate:** the way out is marked from the first step —
  a beam of dawn light, an edge arrow, a golden arch on the map — but it
  only opens for the brass key, and the key always hides in a dead end
  worth detouring for.
- **Oil is your clock:** the run is timed and every step is counted, and
  the lantern burns the whole while. Dewlight orbs in the wrong turns
  refill it; sprinting and thorn wisps burn it. Let it reach zero and the
  hollow keeps its secret.
- **Five hollows, five hours of night:** Mossgate, Violet Deep, Ember
  Rows, Frost Hollow and Dawn Thicket — each larger, loopier and better
  guarded than the last, grown fresh from a seed every run. Thorn wisps
  patrol the corridors and hunt your light when it strays close.
- **Feel:** a flickering pool of lantern light that shrinks as the oil
  thins, fireflies over the hedges, footsteps on moss, dewlight chimes
  that climb a pentatonic ladder, a night-pad under it all, star ratings
  and a dawn worth walking to. Three difficulties: Wanderer, Keeper and
  Stormwatch.

## How to run it

Serve `game/` with any static HTTP server and open `game/index.html`
in desktop Chrome. No build step, no network request.

```sh
node serve.ts
# open http://localhost:8080
```

Add `?seed=N` to replay or share an exact set of hollows.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrow keys | Walk |
| Hold mouse | Walk toward the pointer |
| Shift | Sprint (burns oil faster) |
| 1 / 2 / 3 or click | Pick a difficulty on the title screen |
| Enter / Space or click | Start, next hollow, retry |
| P / Esc | Pause |
| R | Restart the hollow |
| M | Mute |
