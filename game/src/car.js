// The car's physics: a rear-drive racer with a velocity vector that does not always point where
// the nose does. Throttle and steering share one grip budget, so holding the throttle through a
// corner slides the tail out; the handbrake breaks grip outright. No drawing, no browser, no
// allocation after createCar.
import { CAR } from './config.js';

/**
 * A car. `x`, `y` is the centre of the body, `angle` its heading in radians (0 points right, and
 * y grows downward, so a positive angle turns clockwise on screen).
 */
export function createCar(x, y, angle) {
  return {
    x,
    y,
    angle,
    vx: 0,
    vy: 0,
    speed: 0,
    slip: 0,
    steer: 0,
    boost: 0.5,
    boosting: false,
    drifting: false,
    handbrake: false,
    offTrack: false,
    wall: 0,
    lap: 0,
    progress: 0,
    lastAlong: 0,
    lapStart: 0,
    bestLap: Infinity,
    finished: false,
    finishTime: 0,
    place: 1,
    engine: 0,
    offset: 0,
  };
}

/** Reset a car onto a spot on the track, facing along it. */
export function placeCar(car, x, y, angle) {
  car.x = x;
  car.y = y;
  car.angle = angle;
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
  car.slip = 0;
  car.steer = 0;
  car.boosting = false;
  car.drifting = false;
  car.handbrake = false;
  car.offTrack = false;
  car.wall = 0;
  car.lap = 0;
  car.progress = 0;
  car.lastAlong = 0;
  car.lapStart = 0;
  car.bestLap = Infinity;
  car.finished = false;
  car.finishTime = 0;
  car.place = 1;
  car.engine = 0;
  car.offset = 0;
}

/**
 * Advance one fixed step. `control` carries throttle (0..1), brake (0..1), steer (-1..1, positive
 * turns right) and handbrake (boolean). `surface` is 1 on the asphalt and less on the grass beside
 * it, which is what makes leaving the road cost a race.
 *
 * The model is the one a kart uses: the nose turns at a rate set by the steering and the speed,
 * and the velocity follows the nose only as fast as the tyres can pull it round. The gap between
 * the two is the slip angle, and it is the drift: visible in the frame, felt in the corner, and
 * paid for in speed.
 */
export function stepCar(car, control, surface, dt) {
  const throttle = Math.max(0, Math.min(1, control.throttle));
  const brake = Math.max(0, Math.min(1, control.brake));
  const steerInput = Math.max(-1, Math.min(1, control.steer));
  car.handbrake = Boolean(control.handbrake);
  car.offTrack = surface < 0.9;

  // The engine: a boost bar that fills while gripping and empties while it is used.
  const wantsBoost = Boolean(control.boost) && car.boost > 0.02 && throttle > 0.1 && !car.drifting;
  car.boosting = wantsBoost;
  if (wantsBoost) car.boost = Math.max(0, car.boost - CAR.boostDrain * dt);
  else if (car.speed > 60) car.boost = Math.min(CAR.boostMax, car.boost + CAR.boostCharge * dt);

  // Steering eases in, and turns less at speed, as a real rack does.
  car.steer += (steerInput - car.steer) * Math.min(1, (steerInput === 0 ? 9 : 13) * dt);

  const speedFactor = Math.min(1, Math.abs(car.speed) / CAR.maxSpeed);
  const turnRate = CAR.steerLow + (CAR.steer - CAR.steerLow) * (1 - speedFactor * 0.55);

  // Longitudinal force along the nose.
  const topSpeed = (car.boosting ? CAR.boostSpeed : CAR.maxSpeed) * surface;
  let accel = 0;
  if (throttle > 0) accel += (car.boosting ? CAR.boostAccel : CAR.accel) * throttle * surface;
  if (brake > 0) accel -= CAR.brake * brake * surface;
  if (throttle === 0 && brake === 0) accel -= Math.sign(car.speed) * CAR.coast * surface;

  // The car's own frame, before the nose moves: forward along it, lateral across it.
  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);
  const speedNow = Math.hypot(car.vx, car.vy);

  // Yaw first: the nose turns, and the velocity does NOT turn with it. That gap is the drift.
  const authority = Math.min(1, speedNow / 110 + 0.15);
  const direction = car.vx * cos + car.vy * sin >= 0 ? 1 : -1;
  const handbrakeYaw = car.handbrake ? 1.45 : 1;
  car.angle += car.steer * turnRate * authority * direction * handbrakeYaw * dt;

  // Now decompose the world velocity in the NEW frame. Turning the nose without turning the
  // velocity leaves a sideways part, which is exactly what the tyres have to pull round.
  const cos2 = Math.cos(car.angle);
  const sin2 = Math.sin(car.angle);
  let forward = car.vx * cos2 + car.vy * sin2;
  let lateral = -car.vx * sin2 + car.vy * cos2;

  // The engine pushes along the new nose.
  forward += accel * dt;
  if (forward > topSpeed) forward = topSpeed + (forward - topSpeed) * Math.max(0, 1 - 8 * dt);
  if (forward < -CAR.reverseSpeed) forward = -CAR.reverseSpeed;

  // Grip: how much of that sideways speed the tyres pull round this step. Less grip means the car
  // keeps travelling where it was going while the nose points into the corner: a slide.
  const gripFactor = car.handbrake ? CAR.handbrakeGrip : CAR.grip;
  lateral *= Math.exp(-gripFactor * surface * dt);

  // Back to world space.
  car.vx = forward * cos2 - lateral * sin2;
  car.vy = forward * sin2 + lateral * cos2;

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.slip = Math.abs(lateral);
  car.drifting = car.slip > 34 && car.speed > 90;
  car.engine = Math.abs(forward);
  return car;
}
