// A rival's driver: it aims at a point on the racing line a little way ahead, slows for the
// corner the line is about to enter, and drifts wide when it is pushed. It is a racer, not a
// follower: its line is its own, its braking point shifts a little every corner, and it defends.
import { RIVAL } from './config.js';

/**
 * A driver's own habits, drawn once from the seed: how hard it pushes, how late it brakes, how
 * much it wanders off the ideal line. Two rivals with the same car still drive differently.
 */
export function createDriver(random, index) {
  return {
    index,
    pace: 0.985 + random() * 0.035,
    braking: 0.86 + random() * 0.26,
    wobble: 0.5 + random() * 1.4,
    phase: random() * Math.PI * 2,
    aggression: 0.4 + random() * 0.6,
    target: 0,
    wobbleTime: 0,
  };
}

/**
 * The control a driver asks of its car this step. `line` is the racing line sampled round the
 * loop; `track` gives the geometry; `car` is what it is driving; `rivals` are the other cars, so
 * it can lift when one is in the way; `time` is the race clock, for the slow wobble.
 */
export function driveRival(driver, car, track, line, rivals, time, dt) {
  driver.wobbleTime += dt;
  const lookahead = RIVAL.lookahead * (0.7 + Math.min(1, car.speed / 380) * 0.6);
  const ahead = ((car.progress + lookahead * 26) % track.length + track.length) % track.length;
  const index = track.indexAt(ahead);
  const curvature = track.curvature[index];

  // The wobble: a slow drift across the track, so the line is never identical twice.
  const wobble = Math.sin(driver.wobbleTime * 0.7 + driver.phase) * driver.wobble;
  const targetX = track.centre.xs[index] + track.centre.normal[index * 2] * wobble;
  const targetY = track.centre.ys[index] + track.centre.normal[index * 2 + 1] * wobble;

  const dx = targetX - car.x;
  const dy = targetY - car.y;
  const wanted = Math.atan2(dy, dx);
  let error = wanted - car.angle;
  while (error > Math.PI) error -= Math.PI * 2;
  while (error < -Math.PI) error += Math.PI * 2;

  // Aim a touch past the point when the car is already turning into it, so it does not saw at the wheel.
  const steer = Math.max(-1, Math.min(1, error * 1.9));

  // Brake for the corner ahead. A corner of radius r can be taken at about sqrt(a_lat * r), where
  // the lateral grip a_lat is a property of the car; sharper corners therefore mean slower.
  const radius = 1 / Math.max(1e-5, Math.abs(curvature));
  const cornerSpeed = Math.sqrt(RIVAL.lateralGrip * radius);
  // A driver is not a machine: a slow drift in how hard it commits, so it runs wide sometimes and
  // gets a corner right the next time. Without this every rival laps to the hundredth and the race
  // is decided before it starts.
  const nerves = 1 + Math.sin(driver.wobbleTime * 0.45 + driver.phase * 2.1) * 0.05;
  const safe = Math.max(150, Math.min(RIVAL.maxSpeed * driver.pace, cornerSpeed * driver.braking * nerves));
  let throttle = car.speed < safe ? 1 : 0;
  let brake = car.speed > safe * 1.06 ? Math.min(1, (car.speed - safe) / 90) : 0;

  // Traffic: lift when a car is close ahead and slightly slower, and pull toward its outside.
  let blocked = 0;
  for (let index2 = 0; index2 < rivals.length; index2 += 1) {
    const other = rivals[index2];
    if (other === car) continue;
    const gap = other.progress - car.progress;
    const wrapped = ((gap % track.length) + track.length) % track.length;
    if (wrapped > 0 && wrapped < 62 && other.speed < car.speed * 0.99) blocked = Math.max(blocked, 1 - wrapped / 62);
  }
  if (blocked > 0) {
    throttle *= 1 - blocked * 0.55;
    brake = Math.max(brake, blocked * 0.35);
  }

  // Off the road: point back at the line and take it easy.
  if (car.offTrack) {
    throttle = 0.55;
    brake = 0;
  }

  return {
    throttle,
    brake,
    steer: steer * (1 - blocked * 0.15 * driver.aggression),
    handbrake: false,
    boost: false,
  };
}
