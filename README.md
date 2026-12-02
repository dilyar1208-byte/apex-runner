# Apex Runner

A four-lap circuit racer that runs in a desktop browser from its own files: no build step, no
library, no network request. Arrow keys or W A S D drive, Space is the handbrake, Enter starts.

[![made for make.fun](https://make.fun/badge/made-for-makefun.svg)](https://make.fun/b?utm_source=readme&utm_medium=badge)
[![bounties](https://make.fun/badge/bounties.svg)](https://make.fun/bounties?utm_source=readme&utm_medium=badge)

## What it is

A top-down circuit sprint against three rivals, four laps, seen from a camera that rides with the
car and turns with its nose. The physics is a kart model: the nose turns at a rate the steering and
the speed allow, and the velocity follows the nose only as fast as the tyres can pull it round. The
gap between the two is the slip angle, so holding the throttle through a corner walks the tail out,
the handbrake breaks grip outright, and the smoke and tyre marks are the car telling you it is
sliding. The boost bar fills while you grip and empties while you spend it.

The circuit is built from a smooth periodic radius function rather than hand-placed points, which is
what keeps every corner drivable: the tightest radius is about 91 px against a 66 px half-width, so
the inner edge never folds into itself. The rivals drive a racing line pulled toward the inside of
each corner, brake for the corner they are about to enter, lift when a car is in the way, and each
has its own pace, braking point and wobble drawn from the seed.

## The files

- `game/src/config.js` — every tuning number and colour, in one place.
- `game/src/track.js` — the circuit's geometry: the radius function, the sampled centre line, the
  edges, the curvature table, and the lookups the rest of the game reads.
- `game/src/car.js` — the car's physics: steering, engine, grip, the slip angle that makes a drift.
- `game/src/ai.js` — a rival's driver: its line, its braking point, its habits.
- `game/src/race.js` — the race: the grid, laps, places, the finish, the run-off.
- `game/src/effects.js` — tyre marks and smoke, pooled at boot.
- `game/src/render.js` — drawing only: the track, the cars, the effects, the HUD, the camera.
- `game/src/input.js` — keyboard input, held keys and queued one-shot presses.
- `game/src/shots.js` — the staged scenes behind `?shot=`, played by a real autopilot.
- `game/src/main.js` — boot and the one fixed-step loop.
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to `/output` and writes the
  dossier with the vendored `buildDossier`.

## Running it

```bash
node serve.ts            # game/ on http://localhost:8080
node main.ts             # writes ./out/game, ./out/screenshots and ./out/dossier.json
```

`?seed=N` fixes the rivals' habits. `?shot=start|race|drift|finish` stages a scene and sets
`window.__shotReady` once it has painted, which is how the screenshots in `screenshots/` are taken.
