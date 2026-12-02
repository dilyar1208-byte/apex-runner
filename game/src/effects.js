// Tyre marks and smoke, pooled once at boot so a frame allocates nothing. The world only says
// where a car is sliding; this decides what that leaves behind.
import { POOL } from './config.js';

export function createEffects() {
  const skids = [];
  for (let index = 0; index < POOL.skid; index += 1) {
    skids.push({ active: false, x1: 0, y1: 0, x2: 0, y2: 0, life: 0 });
  }
  const smoke = [];
  for (let index = 0; index < POOL.smoke; index += 1) {
    smoke.push({ active: false, x: 0, y: 0, size: 0, life: 0, hot: false, vx: 0, vy: 0 });
  }
  let skidCursor = 0;
  let smokeCursor = 0;
  let lastX = 0;
  let lastY = 0;
  let primed = false;

  function pushSkid(x1, y1, x2, y2) {
    const mark = skids[skidCursor];
    skidCursor = (skidCursor + 1) % skids.length;
    mark.active = true;
    mark.x1 = x1;
    mark.y1 = y1;
    mark.x2 = x2;
    mark.y2 = y2;
    mark.life = 1;
  }

  function pushSmoke(x, y, hot, speed) {
    const puff = smoke[smokeCursor];
    smokeCursor = (smokeCursor + 1) % smoke.length;
    puff.active = true;
    puff.x = x;
    puff.y = y;
    puff.size = 6 + Math.random() * 9;
    puff.life = 1;
    puff.hot = hot;
    puff.vx = (Math.random() - 0.5) * 40 - speed * 0.06;
    puff.vy = (Math.random() - 0.5) * 40;
  }

  /** Lay marks behind the driven wheels while a car slides, and puff smoke where the tyres bite. */
  function fromCar(car, dt) {
    const sliding = car.drifting || (car.handbrake && car.speed > 80);
    if (!primed) {
      lastX = car.x;
      lastY = car.y;
      primed = true;
      return;
    }
    if (sliding) {
      const cos = Math.cos(car.angle);
      const sin = Math.sin(car.angle);
      for (const side of [-11, 11]) {
        const wx = car.x - cos * 13 - sin * side;
        const wy = car.y - sin * 13 + cos * side;
        const px = lastX - Math.cos(car.angle) * 13 - Math.sin(car.angle) * side;
        const py = lastY - Math.sin(car.angle) * 13 + Math.cos(car.angle) * side;
        if (Math.hypot(wx - px, wy - py) > 3) pushSkid(px, py, wx, wy);
      }
      // Smoke from the driven wheels, heavier the harder the car is sliding.
      if (Math.random() < Math.min(0.95, car.slip / 105)) {
        pushSmoke(car.x - Math.cos(car.angle) * 18, car.y - Math.sin(car.angle) * 18, false, car.speed);
      }
    }
    if (car.wall > 0.2 && Math.random() < 0.7) {
      pushSmoke(car.x, car.y, true, car.speed);
    }
    lastX = car.x;
    lastY = car.y;
  }

  function update(dt) {
    for (let index = 0; index < skids.length; index += 1) {
      const mark = skids[index];
      if (!mark.active) continue;
      mark.life -= dt * 0.08;
      if (mark.life <= 0) mark.active = false;
    }
    for (let index = 0; index < smoke.length; index += 1) {
      const puff = smoke[index];
      if (!puff.active) continue;
      puff.life -= dt * 0.9;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.size += dt * 9;
      if (puff.life <= 0) puff.active = false;
    }
  }

  function clear() {
    for (let index = 0; index < skids.length; index += 1) skids[index].active = false;
    for (let index = 0; index < smoke.length; index += 1) smoke[index].active = false;
    primed = false;
  }

  return { skids, smoke, fromCar, update, clear };
}
