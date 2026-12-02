// The circuit: a closed Catmull-Rom spline through hand-placed control points, sampled into a
// dense centre line, then offset by half the track width into an inner and an outer edge. Every
// point also carries the distance travelled so far, so progress, lap counting and the minimap all
// read from one table. Geometry only: no drawing, no browser.
import { TRACK } from './config.js';

/**
 * The control points, clockwise from the start line. The shape is the point of the circuit: a long
 * start straight, a tight left hairpin, a fast right sweep, a pair of esses, and a final long
 * right-hander onto the straight again.
 */
/**
 * The circuit's shape, as a radius function of the angle round its centre. Building the loop this
 * way rather than from hand-placed points is what keeps it smooth: the radius is a smooth periodic
 * function, so the curve can never kink or fold back on itself, and every corner has a radius the
 * car can actually take. The harmonics are the shape: a long oval, a hairpin bulge, a tight pair of
 * esses and a fast sweep. Amplitudes stay well under the base radius so the loop never self-crosses.
 */
const SHAPE = {
  cx: 640,
  cy: 400,
  rx: 430,
  ry: 232,
  harmonics: [
    { n: 1, a: 0.12, phase: 0.8 },
    { n: 2, a: 0.16, phase: 2.6 },
    { n: 3, a: 0.08, phase: 0.9 },
  ],
};

/** The loop, as control points sampled from the radius function. */
export const CONTROL_POINTS = (() => {
  const points = [];
  const steps = 48;
  for (let step = 0; step < steps; step += 1) {
    const theta = (step / steps) * Math.PI * 2;
    let scale = 1;
    for (const harmonic of SHAPE.harmonics) scale += harmonic.a * Math.cos(harmonic.n * theta + harmonic.phase);
    points.push([SHAPE.cx + Math.cos(theta) * SHAPE.rx * scale, SHAPE.cy + Math.sin(theta) * SHAPE.ry * scale]);
  }
  return points;
})();

const TENSION = 0.5;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const m1x = TENSION * (p2[0] - p0[0]);
  const m1y = TENSION * (p2[1] - p0[1]);
  const m2x = TENSION * (p3[0] - p1[0]);
  const m2y = TENSION * (p3[1] - p1[1]);
  const a = 2 * t3 - 3 * t2 + 1;
  const b = t3 - 2 * t2 + t;
  const c = -2 * t3 + 3 * t2;
  const d = t3 - t2;
  return [a * p1[0] + b * m1x + c * p2[0] + d * m2x, a * p1[1] + b * m1y + c * p2[1] + d * m2y];
}

/** Sample the spline into a closed centre line with its tangents, normals and arc length. */
function sampleCentreLine(points, perSegment) {
  const count = points.length;
  const xs = [];
  const ys = [];
  for (let index = 0; index < count; index += 1) {
    const p0 = points[(index - 1 + count) % count];
    const p1 = points[index];
    const p2 = points[(index + 1) % count];
    const p3 = points[(index + 2) % count];
    for (let step = 0; step < perSegment; step += 1) {
      const [x, y] = catmull(p0, p1, p2, p3, step / perSegment);
      xs.push(x);
      ys.push(y);
    }
  }
  const total = xs.length;
  const distance = new Float64Array(total + 1);
  for (let index = 0; index < total; index += 1) {
    const next = (index + 1) % total;
    distance[index + 1] = distance[index] + Math.hypot(xs[next] - xs[index], ys[next] - ys[index]);
  }
  const length = distance[total];
  const tangent = new Float64Array(total * 2);
  const normal = new Float64Array(total * 2);
  for (let index = 0; index < total; index += 1) {
    const ahead = (index + 1) % total;
    const behind = (index - 1 + total) % total;
    let tx = xs[ahead] - xs[behind];
    let ty = ys[ahead] - ys[behind];
    const size = Math.hypot(tx, ty) || 1;
    tx /= size;
    ty /= size;
    tangent[index * 2] = tx;
    tangent[index * 2 + 1] = ty;
    normal[index * 2] = -ty;
    normal[index * 2 + 1] = tx;
  }
  return { xs, ys, tangent, normal, distance, length, total };
}

/**
 * Curvature at each sample, as the turn per unit of arc length (signed: positive turns left). It
 * is the angle between the tangent behind the sample and the tangent ahead of it, divided by the
 * arc length between them: a straight is 0, and a hairpin is 1/its radius.
 */
function sampleCurvature(centre) {
  const { xs, ys, distance, total } = centre;
  const curvature = new Float64Array(total);
  const span = 5;
  for (let index = 0; index < total; index += 1) {
    const ahead = (index + span) % total;
    const behind = (index - span + total) % total;
    const ax = xs[index] - xs[behind];
    const ay = ys[index] - ys[behind];
    const bx = xs[ahead] - xs[index];
    const by = ys[ahead] - ys[index];
    const angleA = Math.atan2(ay, ax);
    const angleB = Math.atan2(by, bx);
    let turn = angleB - angleA;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const arc = Math.max(1e-6, (Math.hypot(ax, ay) + Math.hypot(bx, by)) / 2);
    curvature[index] = turn / arc;
  }
  return curvature;
}

/** Smooth a series on the closed loop with a small box blur, so curvature has no single-sample spikes. */
function smooth(values, passes) {
  const total = values.length;
  let current = Float64Array.from(values);
  for (let pass = 0; pass < passes; pass += 1) {
    const next = new Float64Array(total);
    for (let index = 0; index < total; index += 1) {
      const a = current[(index - 1 + total) % total];
      const b = current[index];
      const c = current[(index + 1) % total];
      next[index] = (a + b * 2 + c) / 4;
    }
    current = next;
  }
  return current;
}

export function createTrack() {
  const centre = sampleCentreLine(CONTROL_POINTS, TRACK.samplesPerSegment);
  const { xs, ys, normal, distance, length, total } = centre;
  const curvature = smooth(sampleCurvature(centre), 3);

  const half = TRACK.width / 2;
  const inner = new Float64Array(total * 2);
  const outer = new Float64Array(total * 2);
  for (let index = 0; index < total; index += 1) {
    const nx = normal[index * 2];
    const ny = normal[index * 2 + 1];
    inner[index * 2] = xs[index] + nx * half;
    inner[index * 2 + 1] = ys[index] + ny * half;
    outer[index * 2] = xs[index] - nx * half;
    outer[index * 2 + 1] = ys[index] - ny * half;
  }

  /** Distance along the loop from sample `index` to sample `target`, taking the short way round. */
  function ahead(index, target) {
    const total_ = total;
    const from = distance[index];
    const to = distance[target % total_];
    const delta = to - from;
    if (delta >= 0) return delta;
    return delta + length;
  }

  /** The sample index whose arc distance is `along` metres round the loop from the start line. */
  function indexAt(along) {
    const wrapped = ((along % length) + length) % length;
    let low = 0;
    let high = total;
    while (low < high - 1) {
      const mid = (low + high) >> 1;
      if (distance[mid] <= wrapped) low = mid;
      else high = mid;
    }
    return low;
  }

  /** Interpolate the centre line at an arc distance: the point, its tangent and its curvature. */
  function at(along) {
    const wrapped = ((along % length) + length) % length;
    const index = indexAt(wrapped);
    const next = (index + 1) % total;
    const span = distance[index + 1] - distance[index] || 1;
    const t = Math.min(1, Math.max(0, (wrapped - distance[index]) / span));
    const tx = centre.tangent[index * 2];
    const ty = centre.tangent[index * 2 + 1];
    return {
      x: xs[index] + (xs[next] - xs[index]) * t,
      y: ys[index] + (ys[next] - ys[index]) * t,
      tx,
      ty,
      nx: normal[index * 2],
      ny: normal[index * 2 + 1],
      curvature: curvature[index],
    };
  }

  /** The nearest sample to a point, and how far off the centre line it sits (signed, positive inward). */
  function nearest(x, y) {
    let best = 0;
    let bestDistance = Infinity;
    for (let index = 0; index < total; index += 1) {
      const dx = x - xs[index];
      const dy = y - ys[index];
      const squared = dx * dx + dy * dy;
      if (squared < bestDistance) {
        bestDistance = squared;
        best = index;
      }
    }
    const dx = x - xs[best];
    const dy = y - ys[best];
    const offset = dx * normal[best * 2] + dy * normal[best * 2 + 1];
    return { index: best, along: distance[best], offset, distance: Math.sqrt(bestDistance) };
  }

  return {
    centre: { xs, ys, tangent: centre.tangent, normal, distance, total },
    inner,
    outer,
    curvature,
    halfWidth: half,
    length,
    total,
    at,
    nearest,
    indexAt,
    ahead,
    /** A racing line: the centre line pulled toward the inside of each corner, for the rivals. */
    racingLine(sampleCount) {
      const points = [];
      for (let step = 0; step < sampleCount; step += 1) {
        const along = (step / sampleCount) * length;
        const index = indexAt(along);
        const pull = Math.max(-0.7, Math.min(0.7, curvature[index] * 26));
        points.push({
          x: xs[index] + normal[index * 2] * pull * half,
          y: ys[index + 0] + normal[index * 2 + 1] * pull * half,
          along,
        });
      }
      return points;
    },
  };
}
