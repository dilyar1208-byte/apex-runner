// The screenshot scenes behind ?shot=start|race|drift|finish. Each one plays the real rules forward
// from a fresh race, steered by a simple autopilot that follows the racing line and drifts the
// corner, so the frame is what a real race looks like and the same seed always gives the same
// frame. Then it paints twice and sets window.__shotReady.
import { FIELD, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** A pilot that follows the racing line, brakes for corners and slides the tight ones. */
function autopilot(race, track) {
  const player = race.state.player;
  const lookahead = 5.2 * (0.7 + Math.min(1, player.speed / 380) * 0.6);
  const ahead = ((player.progress + lookahead * 26) % track.length + track.length) % track.length;
  const index = track.indexAt(ahead);
  const curvature = track.curvature[index];
  const targetX = track.centre.xs[index];
  const targetY = track.centre.ys[index];
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const wanted = Math.atan2(dy, dx);
  let error = wanted - player.angle;
  while (error > Math.PI) error -= Math.PI * 2;
  while (error < -Math.PI) error += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, error * 2.1));
  // Corner at the same lateral grip the rivals use, so the shots show a real race, not a crawl.
  const radius = 1 / Math.max(1e-5, Math.abs(curvature));
  const cornerSpeed = Math.sqrt(128 * radius);
  const safe = Math.max(95, Math.min(186, cornerSpeed));
  const throttle = player.speed < safe ? 1 : 0;
  const brake = player.speed > safe * 1.06 ? Math.min(1, (player.speed - safe) / 90) : 0;
  return { throttle, brake, steer, handbrake: false, boost: throttle > 0.5 && Math.abs(curvature) < 0.0016 };
}

/** Play the race forward for a fixed number of seconds, then hold the frame. */
function runFor(game, seconds, options) {
  const { race, track, effects } = game;
  const opts = options ?? {};
  let elapsed = 0;
  const control = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
  while (elapsed < seconds) {
    const live = autopilot(race, track);
    control.throttle = live.throttle;
    control.brake = live.brake;
    control.steer = live.steer;
    control.handbrake = live.handbrake;
    control.boost = live.boost;
    race.step(STEP, control, false);
    effects.fromCar(race.state.player, STEP);
    effects.update(STEP);
    elapsed += STEP;
    if (opts.stopAtFinish && race.state.player.finished) break;
  }
  return elapsed;
}

/** Put the player at a named point on the circuit, facing along it, at a given speed. */
function teleport(game, along, offset, speed) {
  const { race, track } = game;
  const player = race.state.player;
  const at = track.at(along);
  player.x = at.x + at.nx * offset;
  player.y = at.y + at.ny * offset;
  player.angle = Math.atan2(at.ty, at.tx);
  const heading = player.angle;
  player.vx = Math.cos(heading) * speed;
  player.vy = Math.sin(heading) * speed;
  player.speed = speed;
  player.progress = ((along % track.length) + track.length) % track.length;
  game.renderer?.follow?.(player, 0, true);
}

export function stageShot(kind, game) {
  const { race, track } = game;
  race.state.track = track;

  if (kind === 'start') {
    // The grid, the countdown, the whole field in the frame: the start that feels like a start.
    race.reset();
    game.screen = SCREEN_TITLE;
    game.renderer?.follow?.(race.state.player, 0, true);
    paint(game, 2);
    return;
  }

  game.screen = SCREEN_PLAY;
  race.reset();
  // The player starts at the back; let the field run a little so it is a race, not a grid.
  if (kind === 'race') {
    // Run until the player is in a fight for the lead, then hold there: the cover should show the
    // race at its best, not the moment the player is last.
    let guard = 0;
    while (guard < 60 * 40) {
      runFor(game, 0.5);
      guard += 30;
      if (race.state.player.place <= 2 && race.state.time > 6) break;
    }
    game.renderer?.follow?.(race.state.player, 0, true);
    paint(game, 2);
    return;
  }

  if (kind === 'drift') {
    // Set the scene on the hairpin, already sliding, with the field close behind.
    runFor(game, 8);
    const hairpin = track.length * 0.145;
    teleport(game, hairpin, -18, 300);
    const player = race.state.player;
    player.steer = 0.9;
    for (let index = 0; index < race.state.rivals.length; index += 1) {
      const rival = race.state.rivals[index];
      const at = track.at(hairpin - 46 - index * 34);
      rival.x = at.x + at.nx * (26 - index * 18);
      rival.y = at.y + at.ny * (26 - index * 18);
      rival.angle = Math.atan2(at.ty, at.tx);
      rival.vx = Math.cos(rival.angle) * 250;
      rival.vy = Math.sin(rival.angle) * 250;
      rival.speed = 250;
    }
    const hold = { throttle: 1, brake: 0, steer: 1, handbrake: true, boost: false };
    for (let index = 0; index < 34; index += 1) {
      race.step(STEP, hold, false);
      game.effects.fromCar(race.state.player, STEP);
      game.effects.update(STEP);
    }
    game.renderer?.follow?.(race.state.player, 0, true);
    paint(game, 2);
    return;
  }

  if (kind === 'finish') {
    // Run the whole race out, then hold on the result: a finish line that means something.
    race.reset();
    let guard = 0;
    while (!race.state.player.finished && guard < 60 * 260) {
      const live = autopilot(race, track);
      race.step(STEP, live, false);
      game.effects.fromCar(race.state.player, STEP);
      game.effects.update(STEP);
      guard += 1;
    }
    // Let the moment of crossing play out, then show the result panel.
    for (let index = 0; index < 90; index += 1) {
      race.step(STEP, { throttle: 0, brake: 1, steer: 0 }, false);
      game.effects.update(STEP);
    }
    game.screen = SCREEN_OVER;
    paint(game, 2);
    return;
  }

  paint(game, 2);
}

/** Paint a few frames so the camera has settled, then tell the screenshot tool it is ready. */
function paint(game, frames) {
  for (let index = 0; index < frames; index += 1) {
    game.renderer?.draw?.({
      race: game.race.state,
      player: game.race.state.player,
      screen: game.screen,
      best: game.best,
      skids: game.effects.skids,
      smoke: game.effects.smoke,
      dt: 0,
    });
  }
  window.__shotReady = true;
}
