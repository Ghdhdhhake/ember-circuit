// Ember Circuit: every number the game tunes from lives here, so a balance
// change is one edit and the physics, AI and renderer all agree on it.
export const STEP = 1 / 60;
export const VIEW_W = 1280;
export const VIEW_H = 800;

// The race: laps to win, rivals on the grid, and the countdown's beat.
export const LAPS = 3;
export const RIVAL_COUNT = 5;
export const COUNTDOWN_SECONDS = 3;

// The track: half-width of asphalt, and how far past the edge a car may run
// onto the grass before the soft barrier pushes it back.
export const TRACK_HALF_WIDTH = 92;
export const RUNOFF = 150;

// Car bodies are drawn 46 long and 24 wide; collisions use this radius.
export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;
export const CAR_RADIUS = 24;

// Physics, in world units per second. A car is a velocity vector: the engine
// pushes along the nose, steering turns the nose, and sideways slide is
// damped hard on tarmac and weakly on grass, which is what makes a drift.
export const PHYSICS = {
  accel: 430,
  brake: 760,
  reverseTop: 140,
  // Steering is a bicycle model: the nose turns at speed / wheelbase times
  // the front-wheel angle, and the fastest wheel angle shrinks with speed,
  // so a hairpin still turns at 300 and a straight stays calm at 500.
  wheelbase: 48,
  maxSteer: 0.6,
  steerSpeed: 260,
  gripTarmac: 7.5,
  gripGrass: 2.6,
  gripHandbrake: 1.4,
  drag: 0.00045,
  grassTopFactor: 0.52,
  offTrackAccelFactor: 0.45,
};

// Three cars that play differently: pick one on the title screen.
export const CARS = [
  {
    id: 'comet',
    name: 'COMET',
    blurb: 'Balanced all-rounder.',
    color: '#19b8a6',
    dark: '#0e7d72',
    topSpeed: 540,
    accelFactor: 1.0,
    gripFactor: 1.0,
  },
  {
    id: 'falcon',
    name: 'FALCON',
    blurb: 'Fastest straights, loosest corners.',
    color: '#f5a623',
    dark: '#b97a10',
    topSpeed: 595,
    accelFactor: 0.9,
    gripFactor: 0.82,
  },
  {
    id: 'bulwark',
    name: 'BULWARK',
    blurb: 'Grips hard, forgives mistakes.',
    color: '#8b6fd8',
    dark: '#6246a8',
    topSpeed: 495,
    accelFactor: 1.12,
    gripFactor: 1.18,
  },
];

// The five rivals: name, colour and a skill factor that scales their top
// speed, so the field is never a parade and never a blowout.
export const RIVALS = [
  { name: 'PIP', color: '#e5484d', dark: '#a92c30', skill: 1.0 },
  { name: 'NOVA', color: '#3e8ef7', dark: '#245cb0', skill: 0.985 },
  { name: 'ROOK', color: '#f2e14c', dark: '#b3a51f', skill: 0.97 },
  { name: 'MIRA', color: '#f27bb1', dark: '#b04a7e', skill: 0.955 },
  { name: 'ASH', color: '#9aa5b1', dark: '#6b7683', skill: 0.94 },
];

// How far ahead, in seconds of travel, each kind of driver looks when it
// picks a steering target, and how much rubber-banding keeps the field
// close: a rival far ahead eases off, one far behind finds a little more.
export const AI = {
  lookaheadSeconds: 0.55,
  lookaheadMin: 70,
  cornerBrake: 0.9,
  rubberBandDistance: 420,
  rubberBandFactor: 0.035,
};

// Speed shown on the dial: world units per second times this is km/h.
export const KMH = 0.55;

export const BEST_KEY = 'ember-circuit-best-ms';
