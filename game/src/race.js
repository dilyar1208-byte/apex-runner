// The race: the field, the clock, laps, places and the finish. It owns the cars and the track,
// reads the controls handed to it and advances one fixed step. Rules only: no drawing.
import { CAR, RACE, RIVAL, RIVAL_COLOURS } from './config.js';
import { createCar, placeCar, stepCar } from './car.js';
import { createDriver, driveRival } from './ai.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISH = 'finish';

/** The starting grid: staggered back from the line, the player at the back of the field. */
const GRID = [
  { along: -70, offset: -34 },
  { along: -70, offset: 34 },
  { along: -140, offset: -34 },
  { along: -140, offset: 34 },
];

export function createRace(track, random) {
  const player = createCar(0, 0, 0);
  const rivals = [];
  for (let index = 0; index < RACE.rivals; index += 1) {
    const car = createCar(0, 0, 0);
    car.colour = RIVAL_COLOURS[index % RIVAL_COLOURS.length];
    car.driver = createDriver(random, index);
    rivals.push(car);
  }
  const state = {
    phase: PHASE_COUNTDOWN,
    countdown: RACE.countdown,
    time: 0,
    laps: RACE.laps,
    player,
    rivals,
    field: [player, ...rivals],
    finishedCount: 0,
    finishOrder: [],
    bestLap: Infinity,
    lastLap: 0,
    messages: [],
    events: 0,
  };

  function reset() {
    state.phase = PHASE_COUNTDOWN;
    state.countdown = RACE.countdown;
    state.time = 0;
    state.finishedCount = 0;
    state.finishOrder.length = 0;
    state.bestLap = Infinity;
    state.lastLap = 0;
    state.messages.length = 0;
    state.events = 0;
    // The player starts last, on the inside of the final row.
    const order = [rivals[0], rivals[1], rivals[2], player];
    for (let index = 0; index < order.length; index += 1) {
      const car = order[index];
      const spot = GRID[index];
      const at = track.at(spot.along);
      placeCar(car, at.x + at.nx * spot.offset, at.y + at.ny * spot.offset, Math.atan2(at.ty, at.tx));
      car.progress = spot.along < 0 ? track.length + spot.along : spot.along;
      car.lastAlong = car.progress;
      car.gridIndex = index;
      car.lapCounted = true;
      car.lapStart = 0;
      car.offset = spot.offset;
    }
    // Places start from the grid order and are re-ranked on the first step of the race.
    for (let index = 0; index < order.length; index += 1) order[index].place = index + 1;
  }

  /** Where a car sits on the track this step: which sample, how far along and how far off-centre. */
  function locate(car) {
    const found = track.nearest(car.x, car.y);
    car.lastAlong = car.progress;
    // Lap detection: crossing the start line forwards. The window stops a wobble on the line counting twice.
    const crossed = car.progress > track.length * 0.82 && found.along < track.length * 0.18;
    if (crossed && !car.finished) {
      // The grid sits behind the line, so the first crossing starts the clock rather than ending a lap.
      if (car.lap === 0) {
        car.lap = 1;
        car.lapStart = state.time;
      } else {
        const lapTime = state.time - car.lapStart;
        car.bestLap = Math.min(car.bestLap, lapTime);
        if (car === player) state.lastLap = lapTime;
        car.lap += 1;
        car.lapStart = state.time;
      }
      if (car.lap >= state.laps) {
        car.finished = true;
        car.finishTime = state.time;
        car.place = state.finishedCount + 1;
        state.finishedCount += 1;
        state.finishOrder.push(car);
        if (car === player) state.events |= 4;
      }
    }
    car.progress = found.along;
    car.offset = found.offset;
    return found;
  }

  /** Which surface a car is on: asphalt, grass or gravel, as a grip multiplier. */
  function surfaceAt(offset) {
    const gap = Math.abs(offset) - track.halfWidth;
    if (gap <= 0) return 1;
    if (gap <= 10) return 0.9;
    if (gap <= 46) return 0.62;
    return 0.44;
  }

  /** Keep a car inside the run-off: past it, it is pushed back and loses speed. */
  function contain(car) {
    const limit = track.halfWidth + 46;
    // Read the offset from the track itself, never from a value an earlier step may not have set.
    const found = track.nearest(car.x, car.y);
    const offset = found.offset;
    car.offset = offset;
    if (Math.abs(offset) <= limit) {
      car.wall = Math.max(0, car.wall - 0.2);
      return;
    }
    const sign = offset >= 0 ? 1 : -1;
    const push = Math.abs(offset) - limit;
    car.x -= track.centre.normal[found.index * 2] * sign * push;
    car.y -= track.centre.normal[found.index * 2 + 1] * sign * push;
    car.vx *= 0.9;
    car.vy *= 0.9;
    car.wall = Math.min(1, push / 12);
  }

  /** Re-order the field by laps and progress; places drive the HUD and the finish. */
  function rank() {
    const sorted = state.field.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a.lap !== b.lap) return b.lap - a.lap;
      return b.progress - a.progress;
    });
    for (let index = 0; index < sorted.length; index += 1) sorted[index].place = index + 1;
    state.order = sorted;
    return sorted;
  }

  /**
   * One fixed step. `control` is the player's input; `harmless` (the title screen's backdrop) runs
   * the field with nobody steering and no lap counting.
   */
  function step(dt, control, harmless) {
    state.events = 0;
    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown -= dt;
      if (state.countdown <= 0) state.phase = PHASE_RACE;
    }
    const racing = state.phase !== PHASE_COUNTDOWN;
    if (racing) state.time += dt;
    if (!harmless) rank();

    const line = track.line;
    for (let index = 0; index < state.field.length; index += 1) {
      const car = state.field[index];
      if (car.finished) continue;
      let input;
      if (car === player) {
        input = racing ? control : { throttle: 0, brake: 1, steer: 0, handbrake: false, boost: false };
      } else {
        input = racing ? driveRival(car.driver, car, track, line, state.field, state.time, dt) : { throttle: 0, brake: 1, steer: 0, handbrake: false, boost: false };
        if (!racing) input = { throttle: 0, brake: 1, steer: 0, handbrake: false, boost: false };
      }
      const surface = surfaceAt(car.offset ?? 0);
      stepCar(car, input, surface, dt);
      if (racing) locate(car);
      contain(car);
      if (car.wall > 0) state.events |= 2;
    }

    if (harmless) return state.events;

    const order = rank();
    if (state.phase === PHASE_RACE && player.finished) {
      state.phase = PHASE_FINISH;
    }
    if (state.phase === PHASE_FINISH) {
      // Let the field keep running for a moment, then the race is over.
      state.countdown += dt;
      if (state.countdown > RACE.finishHold) state.events |= 8;
    }
    return state.events;
  }

  reset();
  return { state, reset, step, rank };
}
