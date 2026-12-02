// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, race, paused and result.
//
// ?seed=N fixes the rivals' habits. ?shot=start|race|drift|finish (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { createTrack } from './track.js';
import { createRace, PHASE_COUNTDOWN, PHASE_FINISH } from './race.js';
import { createEffects } from './effects.js';
import { ACTION_CAMERA, ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const input = createInput();
const effects = createEffects();

const track = createTrack();
const random = createRandom(seed);
const race = createRace(track, random);
track.line = track.racingLine(160);

const game = {
  screen: SCREEN_TITLE,
  best: readBest(),
  track,
  race,
  player: race.state.player,
  effects,
  renderer,
  seed,
  announce(value) {
    if (status) status.textContent = value;
  },
};

function readBest() {
  try {
    const stored = Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '');
    return Number.isFinite(stored) ? stored : Infinity;
  } catch {
    return Infinity;
  }
}

function writeBest(value) {
  if (!(value < game.best)) return;
  game.best = value;
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // A browser that refuses storage still plays; only the record is lost.
  }
}

function startRace() {
  race.reset();
  effects.clear();
  renderer.follow(race.state.player, 0, true);
  game.screen = SCREEN_PLAY;
  game.announce('Race started: three laps');
}

/** Take the race's events for this step and turn them into effects and the screen change. */
function react(events) {
  if (events & 8) {
    game.screen = SCREEN_OVER;
    const player = race.state.player;
    if (Number.isFinite(player.bestLap)) writeBest(player.bestLap);
    game.announce('Race over: place ' + player.place);
  }
}

let accumulator = 0;
let previous = 0;
let paused = false;

function frame(now) {
  const seconds = now / 1000;
  const dt = Math.min(MAX_FRAME, previous === 0 ? 0 : seconds - previous);
  previous = seconds;

  const actions = input.take();
  if (actions & ACTION_CONFIRM) {
    if (game.screen === SCREEN_TITLE || game.screen === SCREEN_OVER) startRace();
  }
  if (actions & ACTION_PAUSE) {
    if (game.screen === SCREEN_PLAY) {
      paused = !paused;
      game.screen = paused ? SCREEN_PAUSED : SCREEN_PLAY;
    } else if (game.screen === SCREEN_PAUSED) {
      paused = false;
      game.screen = SCREEN_PLAY;
    }
  }
  if (actions & ACTION_CAMERA) renderer.camera.zoom = renderer.camera.zoom > 1 ? 1 : 1.12;

  if (game.screen === SCREEN_PLAY) {
    accumulator += dt;
    const control = input.control();
    let steps = 0;
    while (accumulator >= STEP && steps < 6) {
      const events = race.step(STEP, control, false);
      effects.fromCar(race.state.player, STEP);
      effects.update(STEP);
      accumulator -= STEP;
      steps += 1;
      react(events);
      if (game.screen !== SCREEN_PLAY) break;
    }
  } else if (game.screen === SCREEN_TITLE) {
    // The title's backdrop: the field rolls round the circuit with nobody steering it.
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 6) {
      race.step(STEP, { throttle: 0, brake: 0, steer: 0 }, true);
      accumulator -= STEP;
      steps += 1;
    }
  }

  renderer.draw({
    race: race.state,
    player: race.state.player,
    screen: game.screen,
    best: game.best,
    skids: effects.skids,
    smoke: effects.smoke,
    dt,
  });

  window.requestAnimationFrame(frame);
}

race.state.track = track;

if (shot) {
  // A staged scene: run the real rules forward, paint it, and let the screenshot tool know.
  stageShot(shot, game);
} else {
  renderer.follow(race.state.player, 0, true);
  window.requestAnimationFrame(frame);
}

window.__game = game;
