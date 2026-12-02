// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the camera scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Track geometry, in logical pixels. */
export const TRACK = {
  width: 132,
  edge: 9,
  curb: 14,
  samplesPerSegment: 26,
  runOff: 46,
};

/** The player's car: a rear-drive racer that drifts when the throttle outruns the grip. */
export const CAR = {
  length: 72,
  width: 38,
  maxSpeed: 175,
  boostSpeed: 210,
  accel: 165,
  boostAccel: 230,
  brake: 620,
  reverseSpeed: 90,
  reverseAccel: 200,
  coast: 90,
  steer: 2.35,
  steerLow: 1.75,
  grip: 26,
  driftGrip: 2.5,
  handbrakeGrip: 4.2,
  boostDrain: 0.34,
  boostCharge: 0.1,
  boostMax: 1,
  radius: 24,
};

/** A rival's car: a little slower on paper, but it brakes late and keeps its line. */
export const RIVAL = {
  maxSpeed: 176,
  accel: 176,
  brake: 640,
  steer: 2.45,
  grip: 26,
  lookahead: 5,
  cornerCare: 0.94,
  spread: 0.045,
  /** Lateral grip in px/s²: a corner of radius r is taken at about sqrt(lateralGrip * r). */
  lateralGrip: 118,
};

/** Race rules. */
export const RACE = {
  laps: 4,
  rivals: 3,
  countdown: 3.2,
  finishHold: 2.4,
  progressWindow: 0.14,
};

/** How many smoke and spark particles can exist at once; the pool is allocated once, at boot. */
export const POOL = { smoke: 220, spark: 90, skid: 900 };

export const PALETTE = {
  backdrop: '#0b0e14',
  grass: '#1a2a1f',
  grassAlt: '#152219',
  asphalt: '#2b303b',
  asphaltAlt: '#333945',
  kerbA: '#e5534b',
  kerbB: '#eef1f5',
  edgeLine: '#d8dee9',
  sand: '#4a4130',
  panel: '#161b24',
  panelEdge: '#2c3444',
  text: '#eef1f5',
  muted: '#8b93a3',
  accent: '#4fc3f7',
  gold: '#f2c94c',
  danger: '#e5534b',
  go: '#57d977',
};

/** The four rival colours, told apart by hue as much as by silhouette. */
export const RIVAL_COLOURS = ['#e5534b', '#f2c94c', '#a06bf2', '#57d977'];

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const MONO = 'ui-monospace, "Cascadia Mono", "Consolas", monospace';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'apex-runner.best';
