// Drawing only: the track, the cars, the effects and the HUD in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop colour.
// The camera follows the player and rotates so the car always points up the screen.
import { FIELD, FONT, MONO, PALETTE, TRACK } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function cachedLabel(prefix, suffix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next + (suffix ?? '');
    }
    return text;
  };
}

/** Seconds as m:ss.mmm, the way a lap time is read. */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = seconds - minutes * 60;
  const secs = Math.floor(rest);
  const millis = Math.floor((rest - secs) * 1000);
  return String(minutes) + ':' + String(secs).padStart(2, '0') + '.' + String(millis).padStart(3, '0');
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, width: 0, height: 0 };
  const lapLabel = cachedLabel('');
  const placeLabel = cachedLabel('');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.width = width;
    view.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, colour, align, weight) {
    const key = size + (weight ?? '');
    if (!fonts.has(key)) fonts.set(key, (weight ? weight + ' ' : '') + size + 'px ' + FONT);
    context.font = fonts.get(key);
    context.fillStyle = colour;
    context.textAlign = align ?? 'left';
    context.fillText(value, x, y);
  }

  function mono(value, x, y, size, colour, align) {
    const key = 'm' + size;
    if (!fonts.has(key)) fonts.set(key, size + 'px ' + MONO);
    context.font = fonts.get(key);
    context.fillStyle = colour;
    context.textAlign = align ?? 'left';
    context.fillText(value, x, y);
  }

  // ---- the track ----

  /** Lay the road surface down as one filled ribbon between the two edges. */
  function drawRoad(track) {
    const { inner, outer, total } = track;
    context.beginPath();
    context.moveTo(inner[0], inner[1]);
    for (let index = 1; index < total; index += 1) context.lineTo(inner[index * 2], inner[index * 2 + 1]);
    for (let index = total - 1; index >= 0; index -= 1) context.lineTo(outer[index * 2], outer[index * 2 + 1]);
    context.closePath();
    context.fillStyle = PALETTE.asphalt;
    context.fill();
  }

  /** The run-off: grass either side, and the gravel trap where a car is most likely to go off. */
  function drawRunOff(track) {
    context.save();
    context.beginPath();
    const { inner, outer, total } = track;
    context.moveTo(inner[0], inner[1]);
    for (let index = 1; index < total; index += 1) context.lineTo(inner[index * 2], inner[index * 2 + 1]);
    for (let index = total - 1; index >= 0; index -= 1) context.lineTo(outer[index * 2], outer[index * 2 + 1]);
    context.closePath();
    context.lineWidth = TRACK.runOff * 2;
    context.strokeStyle = PALETTE.grass;
    context.lineJoin = 'round';
    context.stroke();
    context.restore();
  }

  /** Kerbs: red and white blocks along both edges, in the corners only, as a real circuit has. */
  function drawKerbs(track, time) {
    const { inner, outer, total, curvature } = track;
    const size = 7;
    for (let index = 0; index < total; index += 2) {
      const sharp = Math.abs(curvature[index]) > 0.0016;
      if (!sharp) continue;
      const band = Math.floor(index / 2) % 2 === 0 ? PALETTE.kerbA : PALETTE.kerbB;
      context.fillStyle = band;
      for (const edge of [inner, outer]) {
        context.beginPath();
        context.arc(edge[index * 2], edge[index * 2 + 1], size, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  /** The white edge lines, just inside the kerbs. */
  function drawEdgeLines(track) {
    for (const edge of [track.inner, track.outer]) {
      context.beginPath();
      context.moveTo(edge[0], edge[1]);
      for (let index = 1; index < track.total; index += 1) context.lineTo(edge[index * 2], edge[index * 2 + 1]);
      context.closePath();
      context.lineWidth = 3;
      context.strokeStyle = PALETTE.edgeLine;
      context.globalAlpha = 0.55;
      context.stroke();
      context.globalAlpha = 1;
    }
  }

  /** The dashed centre line, scrolled with the race clock so the road reads as moving. */
  function drawCentreDashes(track, time) {
    const { centre, total, length } = track;
    const dashes = 92;
    context.lineWidth = 3;
    context.strokeStyle = PALETTE.edgeLine;
    context.globalAlpha = 0.16;
    context.setLineDash([16, 22]);
    context.lineDashOffset = -time * 60;
    context.beginPath();
    context.moveTo(centre.xs[0], centre.ys[0]);
    for (let index = 1; index < total; index += 1) context.lineTo(centre.xs[index], centre.ys[index]);
    context.closePath();
    context.stroke();
    context.setLineDash([]);
    context.lineDashOffset = 0;
    context.globalAlpha = 1;
  }

  /** The start and finish line: a chequered band across the road at the start of the lap. */
  function drawStartLine(track) {
    const at = track.at(0);
    const nx = at.nx;
    const ny = at.ny;
    const tx = at.tx;
    const ty = at.ty;
    const half = track.halfWidth;
    const squares = 12;
    const depth = 22;
    for (let row = 0; row < 2; row += 1) {
      for (let column = 0; column < squares; column += 1) {
        const light = (row + column) % 2 === 0;
        context.fillStyle = light ? '#f4f7fb' : '#1b1f2a';
        const along0 = -depth / 2 + row * (depth / 2);
        const offset0 = -half + (column / squares) * half * 2;
        const offset1 = -half + ((column + 1) / squares) * half * 2;
        context.beginPath();
        context.moveTo(at.x + nx * offset0 + tx * along0, at.y + ny * offset0 + ty * along0);
        context.lineTo(at.x + nx * offset1 + tx * along0, at.y + ny * offset1 + ty * along0);
        context.lineTo(at.x + nx * offset1 + tx * (along0 + depth / 2), at.y + ny * offset1 + ty * (along0 + depth / 2));
        context.lineTo(at.x + nx * offset0 + tx * (along0 + depth / 2), at.y + ny * offset0 + ty * (along0 + depth / 2));
        context.closePath();
        context.fill();
      }
    }
  }

  /**
   * Corner boards: numbered signs on the grass at the entry to each corner, the way a real circuit
   * marks its turns. They are what makes the track read as a circuit with named corners rather
   * than a loop of road, and they are placed from the curvature table, not by hand.
   */
  function drawMarkers(track) {
    const corners = findCorners(track);
    for (let index = 0; index < corners.length; index += 1) {
      const corner = corners[index];
      const at = track.at(corner.along);
      const side = corner.sign > 0 ? -1 : 1;
      const x = at.x + at.nx * (track.halfWidth + 30) * side;
      const y = at.y + at.ny * (track.halfWidth + 30) * side;
      context.save();
      context.translate(x, y);
      // The board: a rounded plate with the number on it, angled with the road.
      context.rotate(Math.atan2(at.ty, at.tx));
      context.fillStyle = 'rgba(16,20,27,0.9)';
      roundRect(-15, -11, 30, 22, 4);
      context.fill();
      context.strokeStyle = PALETTE.edgeLine;
      context.lineWidth = 1.6;
      roundRect(-15, -11, 30, 22, 4);
      context.stroke();
      context.fillStyle = PALETTE.gold;
      context.font = 'bold 14px ' + FONT;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(index + 1), 0, 1);
      context.restore();
    }
  }

  /** The corners of the circuit, found from where the curvature is sharp, one board each. */
  function findCorners(track) {
    const corners = [];
    const threshold = 0.0055;
    let inCorner = false;
    let startIndex = 0;
    for (let index = 0; index < track.total; index += 1) {
      const sharp = Math.abs(track.curvature[index]) > threshold;
      if (sharp && !inCorner) {
        inCorner = true;
        startIndex = index;
      } else if (!sharp && inCorner) {
        inCorner = false;
        const span = index - startIndex;
        if (span > 6) {
          corners.push({
            along: track.centre.distance[Math.floor((startIndex + index) / 2)],
            sign: track.curvature[Math.floor((startIndex + index) / 2)],
          });
        }
      }
    }
    return corners.slice(0, 8);
  }

  /**
   * The finish gantry: two posts and a banner over the start line, so the line the lap is counted
   * at is a thing in the world, not only a painted band. It is drawn from the track's own geometry.
   */
  function drawGantry(track) {
    const at = track.at(0);
    const span = track.halfWidth + 26;
    const height = 96;
    for (const side of [-1, 1]) {
      const x = at.x + at.nx * span * side;
      const y = at.y + at.ny * span * side;
      context.fillStyle = 'rgba(10,13,19,0.9)';
      context.beginPath();
      context.arc(x, y, 9, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = PALETTE.edgeLine;
      context.lineWidth = 2;
      context.stroke();
    }
    // The banner, held between the posts, drawn as a chequered bar.
    const left = { x: at.x + at.nx * span, y: at.y + at.ny * span };
    const right = { x: at.x - at.nx * span, y: at.y - at.ny * span };
    const squares = 14;
    for (let index = 0; index < squares; index += 1) {
      const t0 = index / squares;
      const t1 = (index + 1) / squares;
      context.fillStyle = index % 2 === 0 ? '#f4f7fb' : '#1b1f2a';
      context.beginPath();
      context.moveTo(left.x + (right.x - left.x) * t0, left.y + (right.y - left.y) * t0);
      context.lineTo(left.x + (right.x - left.x) * t1, left.y + (right.y - left.y) * t1);
      context.lineTo(left.x + (right.x - left.x) * t1 + at.tx * 14, left.y + (right.y - left.y) * t1 + at.ty * 14);
      context.lineTo(left.x + (right.x - left.x) * t0 + at.tx * 14, left.y + (right.y - left.y) * t0 + at.ty * 14);
      context.closePath();
      context.fill();
    }
    // A corner label on the grass, so the track's shape is named as well as drawn.
    const label = track.at(track.length * 0.5);
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.restore();
  }

  // ---- the cars ----

  /** One car: a rounded body, a darker cabin, a nose stripe and a rear wing, all in its colour. */
  function drawCar(car, colour, isPlayer, time) {
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    // The shadow under the body, offset so the car sits on the road.
    context.fillStyle = 'rgba(0,0,0,0.36)';
    context.beginPath();
    context.ellipse(3, 4, 39, 21, 0, 0, Math.PI * 2);
    context.fill();
    // The body.
    context.fillStyle = colour;
    roundRect(-36, -19, 72, 38, 9);
    context.fill();
    // The nose, lighter, so the front of the car reads at a glance.
    context.fillStyle = 'rgba(255,255,255,0.24)';
    roundRect(12, -15, 22, 30, 6);
    context.fill();
    // The cabin.
    context.fillStyle = 'rgba(12,16,22,0.84)';
    roundRect(-14, -12, 25, 24, 6);
    context.fill();
    // The rear wing.
    context.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(-39, -21, 7, 42, 3);
    context.fill();
    // The wheels, turned with the steering.
    context.fillStyle = '#0c0f14';
    const steer = Math.max(-0.5, Math.min(0.5, car.steer * 0.42));
    for (const [wx, wy, turn] of [[20, -19, steer], [20, 19, steer], [-20, -19, 0], [-20, 19, 0]]) {
      context.save();
      context.translate(wx, wy);
      context.rotate(turn);
      roundRect(-9, -5.5, 18, 11, 4);
      context.fill();
      context.restore();
    }
    // The player's car carries a bright outline, so it is never lost in the pack.
    if (isPlayer) {
      context.strokeStyle = 'rgba(255,255,255,0.9)';
      context.lineWidth = 2.2;
      roundRect(-36, -19, 72, 38, 9);
      context.stroke();
    }
    context.restore();
  }

  function roundRect(x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.lineTo(x + width - radius, y);
    context.quadraticCurveTo(x + width, y, x + width, y + radius);
    context.lineTo(x + width, y + height - radius);
    context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    context.lineTo(x + radius, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - radius);
    context.lineTo(x, y + radius);
    context.quadraticCurveTo(x, y, x + radius, y);
    context.closePath();
  }

  // ---- effects ----

  function drawSkids(skids) {
    context.strokeStyle = 'rgba(14,16,22,0.5)';
    context.lineWidth = 5;
    context.lineCap = 'round';
    for (let index = 0; index < skids.length; index += 1) {
      const mark = skids[index];
      if (!mark.active) continue;
      context.globalAlpha = Math.min(1, mark.life);
      context.beginPath();
      context.moveTo(mark.x1, mark.y1);
      context.lineTo(mark.x2, mark.y2);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  /**
   * Speed lines: streaks of the road running past the camera, drawn only at speed. They are the
   * one cue that says how fast the car is going without a number, which is what the frame of a
   * racing game has to say on its own.
   */
  function drawSpeedLines(car, time) {
    const intensity = Math.max(0, Math.min(1, (car.speed - 150) / 100));
    if (intensity <= 0.01) return;
    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);
    context.strokeStyle = 'rgba(255,255,255,' + (0.04 + intensity * 0.09).toFixed(3) + ')';
    context.lineWidth = 2.2;
    // Two tight bands either side of the car, streaming backwards along its own heading, so the
    // streaks read as the road rushing past and never as marks floating in the grass.
    for (let index = 0; index < 14; index += 1) {
      const across = (index % 2 === 0 ? 1 : -1) * (26 + (index % 5) * 11);
      const along = -40 - ((time * (300 + (index % 5) * 40) + index * 137) % 150);
      const x1 = car.x + cos * along - sin * across;
      const y1 = car.y + sin * along + cos * across;
      const length = 22 + intensity * 38;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x1 - cos * length, y1 - sin * length);
      context.stroke();
    }
  }

  function drawSmoke(smoke) {
    for (let index = 0; index < smoke.length; index += 1) {
      const puff = smoke[index];
      if (!puff.active) continue;
      context.globalAlpha = Math.min(0.5, puff.life * 0.5);
      context.fillStyle = puff.hot ? '#f2c94c' : '#c8cfda';
      context.beginPath();
      context.arc(puff.x, puff.y, puff.size * (1.6 - puff.life), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  // ---- the camera ----

  const camera = { x: FIELD.width / 2, y: FIELD.height / 2, angle: 0, zoom: 1, shake: 0 };

  /** Point the camera at a car, easing toward it so the frame never snaps. */
  function follow(car, dt, immediate) {
    // Point the frame up the car's heading, not up its velocity: a drift then reads as the car
    // sliding sideways in frame, which is the whole point of showing one.
    const targetAngle = -car.angle - Math.PI / 2;
    // Pulled back enough that a corner, the car and the next braking point all sit in frame.
    const speedZoom = 0.96 - Math.min(0.12, car.speed / 3400);
    if (immediate) {
      camera.x = car.x;
      camera.y = car.y;
      camera.angle = targetAngle;
      camera.zoom = speedZoom;
      return;
    }
    const ease = Math.min(1, dt * 7.5);
    camera.x += (car.x - camera.x) * ease;
    camera.y += (car.y - camera.y) * ease;
    let delta = targetAngle - camera.angle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    camera.angle += delta * Math.min(1, dt * 5.5);
    camera.zoom += (speedZoom - camera.zoom) * Math.min(1, dt * 3);
    camera.shake = Math.max(0, camera.shake - dt * 2.6);
  }

  function applyCamera() {
    const scale = view.scale * camera.zoom;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, view.width, view.height);
    const shakeX = (Math.random() - 0.5) * camera.shake * 14;
    const shakeY = (Math.random() - 0.5) * camera.shake * 14;
    context.translate(view.width / 2 + shakeX, view.height / 2 + shakeY);
    context.scale(scale, scale);
    context.rotate(-camera.angle);
    context.translate(-camera.x, -camera.y);
  }

  // ---- the HUD ----

  const HUD = { pad: 26 };

  function drawHud(race, player, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    const width = view.width;
    const height = view.height;
    const pad = HUD.pad;
    const s = Math.max(1.05, Math.min(1.7, view.scale * 1.9));

    // Lap counter, top left.
    const lap = Math.min(race.laps, player.lap + 1);
    panel(pad, pad, 250 * s, 116 * s);
    mono('LAP', pad + 20 * s, pad + 30 * s, 18 * s, PALETTE.muted, 'left');
    mono(lapLabel(lap) + ' / ' + race.laps, pad + 20 * s, pad + 82 * s, 50 * s, PALETTE.text, 'left');
    mono('BEST ' + formatTime(player.bestLap), pad + 20 * s, pad + 106 * s, 16 * s, PALETTE.muted, 'left');

    // Position, top right.
    const placeWidth = 214 * s;
    panel(width - pad - placeWidth, pad, placeWidth, 116 * s);
    mono('PLACE', width - pad - 20 * s, pad + 30 * s, 18 * s, PALETTE.muted, 'right');
    mono(placeLabel(player.place) + ' / ' + (race.rivals.length + 1), width - pad - 20 * s, pad + 82 * s, 50 * s, PALETTE.text, 'right');

    // Speed, bottom right: a dial and a big number, so speed reads at a glance.
    const dial = { x: width - pad - 92 * s, y: height - pad - 92 * s, r: 74 * s };
    speedDial(dial, player);
    mono(String(Math.round(player.speed * 0.62)), dial.x, dial.y + 16 * s, 46 * s, PALETTE.text, 'center');
    mono('KM/H', dial.x, dial.y + 40 * s, 13 * s, PALETTE.muted, 'center');

    // The boost bar, under the dial.
    const bar = { x: dial.x - 60 * s, y: dial.y + 58 * s, w: 120 * s, h: 10 * s };
    context.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(bar.x, bar.y, bar.w, bar.h, 5 * s);
    context.fill();
    context.fillStyle = player.boost > 0.15 ? PALETTE.accent : PALETTE.danger;
    roundRect(bar.x, bar.y, bar.w * player.boost, bar.h, 5 * s);
    context.fill();
    mono('BOOST', bar.x + bar.w / 2, bar.y + 30 * s, 12 * s, PALETTE.muted, 'center');

    // The minimap, bottom left: the circuit's shape and where the field is on it.
    minimap(pad, height - pad - 128 * s, 158 * s, 128 * s, race);

    // The race clock, top centre.
    mono(formatTime(race.time), width / 2, pad + 40 * s, 30 * s, PALETTE.text, 'center');
    mono('LAST ' + formatTime(race.lastLap), width / 2, pad + 64 * s, 13 * s, PALETTE.muted, 'center');

    // The drift readout, under the speed: it only appears while the car is sideways.
    if (player.drifting) {
      const alpha = Math.min(1, player.slip / 120);
      context.globalAlpha = 0.45 + alpha * 0.55;
      mono('DRIFT', dial.x, dial.y - 62 * s, 22 * s, PALETTE.gold, 'center');
      context.globalAlpha = 1;
    }
  }

  function panel(x, y, width, height) {
    context.fillStyle = 'rgba(18,22,30,0.82)';
    roundRect(x, y, width, height, 12);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.10)';
    context.lineWidth = 1.4;
    roundRect(x, y, width, height, 12);
    context.stroke();
  }

  function speedDial(dial, player) {
    const start = Math.PI * 0.75;
    const end = Math.PI * 2.25;
    const value = Math.min(1, player.speed / 520);
    context.lineWidth = 9;
    context.strokeStyle = 'rgba(255,255,255,0.10)';
    context.beginPath();
    context.arc(dial.x, dial.y, dial.r, start, end);
    context.stroke();
    context.strokeStyle = player.boosting ? PALETTE.accent : PALETTE.gold;
    context.beginPath();
    context.arc(dial.x, dial.y, dial.r, start, start + (end - start) * value);
    context.stroke();
    context.fillStyle = 'rgba(16,20,27,0.86)';
    context.beginPath();
    context.arc(dial.x, dial.y, dial.r - 12, 0, Math.PI * 2);
    context.fill();
  }

  function minimap(x, y, width, height, race) {
    context.fillStyle = 'rgba(18,22,30,0.82)';
    roundRect(x, y, width, height, 12);
    context.fill();
    const track = race.track;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const { xs, ys, total } = track.centre;
    for (let index = 0; index < total; index += 1) {
      if (xs[index] < minX) minX = xs[index];
      if (xs[index] > maxX) maxX = xs[index];
      if (ys[index] < minY) minY = ys[index];
      if (ys[index] > maxY) maxY = ys[index];
    }
    const inset = 16;
    const scale = Math.min((width - inset * 2) / (maxX - minX), (height - inset * 2) / (maxY - minY));
    const ox = x + (width - (maxX - minX) * scale) / 2 - minX * scale;
    const oy = y + (height - (maxY - minY) * scale) / 2 - minY * scale;
    context.beginPath();
    context.moveTo(xs[0] * scale + ox, ys[0] * scale + oy);
    for (let index = 1; index < total; index += 1) context.lineTo(xs[index] * scale + ox, ys[index] * scale + oy);
    context.closePath();
    context.lineWidth = 3;
    context.strokeStyle = 'rgba(255,255,255,0.30)';
    context.stroke();
    for (let index = 0; index < race.field.length; index += 1) {
      const car = race.field[index];
      const isPlayer = car === race.player;
      context.fillStyle = isPlayer ? '#ffffff' : car.colour ?? PALETTE.danger;
      context.beginPath();
      context.arc(car.x * scale + ox, car.y * scale + oy, isPlayer ? 4.2 : 3.2, 0, Math.PI * 2);
      context.fill();
    }
  }

  // ---- screens ----

  function drawTitle(race, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    const width = view.width;
    const height = view.height;
    // A solid scrim behind the title block, not a gradient: the words have to read over a moving
    // circuit, and a half-transparent wash lets the track through them.
    context.fillStyle = 'rgba(8,10,15,0.72)';
    context.fillRect(0, 0, width, height);
    context.fillStyle = 'rgba(8,10,15,0.92)';
    const blockWidth = Math.min(width * 0.78, 820);
    roundRect((width - blockWidth) / 2, height * 0.13, blockWidth, height * 0.42, 22);
    context.fill();
    const s = Math.max(0.7, Math.min(1.4, view.scale * 1.6));
    const cx = width / 2;
    const top = height * 0.24;
    context.textBaseline = 'alphabetic';
    text('APEX RUNNER', cx, top, 82 * s, PALETTE.text, 'center', '700');
    mono('A FOUR-LAP CIRCUIT SPRINT', cx, top + 40 * s, 17 * s, PALETTE.accent, 'center');
    const lines = [
      'Arrow keys or W A S D to drive   ·   Space to handbrake-drift',
      'Brake before the corner, not in it: the tyres only hold so much',
      'Drift to refill the boost bar, then spend it on the straight',
    ];
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], cx, top + 100 * s + index * 30 * s, 19 * s, PALETTE.muted, 'center');
    }
    if (Number.isFinite(best)) {
      mono('BEST LAP ' + formatTime(best), cx, top + 214 * s, 20 * s, PALETTE.gold, 'center');
    } else {
      mono('FOUR LAPS  ·  THREE RIVALS  ·  ONE LINE', cx, top + 214 * s, 18 * s, PALETTE.gold, 'center');
    }
    const pulse = 0.55 + 0.45 * Math.sin(performance.now() / 320);
    context.globalAlpha = pulse;
    text('PRESS ENTER TO RACE', cx, height * 0.86, 26 * s, PALETTE.gold, 'center', '600');
    context.globalAlpha = 1;
  }

  function drawCountdown(race) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    const cx = view.width / 2;
    const cy = view.height * 0.42;
    const s = Math.max(0.8, Math.min(1.6, view.scale * 1.8));
    const left = Math.ceil(race.countdown);
    const frac = race.countdown - Math.floor(race.countdown);
    if (left > 0) {
      context.globalAlpha = 0.35 + 0.65 * frac;
      text(String(left), cx, cy, 132 * s, PALETTE.text, 'center', '700');
      context.globalAlpha = 1;
    } else {
      text('GO', cx, cy, 132 * s, PALETTE.go, 'center', '700');
    }
  }

  function drawPaused() {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = 'rgba(8,10,15,0.66)';
    context.fillRect(0, 0, view.width, view.height);
    const s = Math.max(0.8, Math.min(1.4, view.scale * 1.6));
    text('PAUSED', view.width / 2, view.height * 0.44, 64 * s, PALETTE.text, 'center', '700');
    text('P to resume', view.width / 2, view.height * 0.54, 22 * s, PALETTE.muted, 'center');
  }

  function drawResult(race, player, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = 'rgba(8,10,15,0.78)';
    context.fillRect(0, 0, view.width, view.height);
    const s = Math.max(0.7, Math.min(1.3, view.scale * 1.5));
    const cx = view.width / 2;
    const top = view.height * 0.2;
    const placed = player.place;
    const headline = placed === 1 ? 'WINNER' : placed <= 3 ? 'PODIUM' : 'FINISHED';
    text(headline, cx, top + 40 * s, 58 * s, placed === 1 ? PALETTE.gold : PALETTE.text, 'center', '700');
    mono('P' + placed + ' OF ' + (race.rivals.length + 1), cx, top + 78 * s, 22 * s, PALETTE.accent, 'center');
    const rows = [
      ['RACE TIME', formatTime(player.finishTime || race.time)],
      ['BEST LAP', formatTime(player.bestLap)],
      ['LAST LAP', formatTime(race.lastLap)],
    ];
    for (let index = 0; index < rows.length; index += 1) {
      mono(rows[index][0], cx - 30 * s, top + 140 * s + index * 34 * s, 17 * s, PALETTE.muted, 'right');
      mono(rows[index][1], cx + 30 * s, top + 140 * s + index * 34 * s, 17 * s, PALETTE.text, 'left');
    }
    const pulse = 0.55 + 0.45 * Math.sin(performance.now() / 320);
    context.globalAlpha = pulse;
    text('ENTER to race again', cx, view.height * 0.84, 24 * s, PALETTE.gold, 'center', '600');
    context.globalAlpha = 1;
  }

  /** Paint one frame: the world from the camera, then the HUD or a screen's panel. */
  function draw(scene) {
    const { race, player, screen, best, skids, smoke, dt } = scene;
    follow(player, dt, false);
    applyCamera();
    context.save();
    drawRunOff(race.track);
    drawRoad(race.track);
    drawKerbs(race.track, race.time);
    drawEdgeLines(race.track);
    drawCentreDashes(race.track, race.time);
    drawStartLine(race.track);
    drawMarkers(race.track);
    drawGantry(race.track);
    drawSkids(skids);
    drawSpeedLines(player, race.time);
    for (let index = 0; index < race.rivals.length; index += 1) {
      const car = race.rivals[index];
      if (car.finished && race.phase === 'finish') continue;
      drawCar(car, car.colour, false, race.time);
    }
    drawCar(player, '#4fc3f7', true, race.time);
    drawSmoke(smoke);
    context.restore();

    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER) {
      drawHud(race, player, best);
      if (race.phase === 'countdown') drawCountdown(race);
    }
    if (screen === SCREEN_TITLE) drawTitle(race, best);
    if (screen === SCREEN_PAUSED) drawPaused();
    if (screen === SCREEN_OVER) drawResult(race, player, best);
  }

  resize();
  window.addEventListener('resize', resize);

  return { draw, resize, camera, follow };
}
