// The race itself: the grid, the countdown, laps, positions, timing, skid
// marks and dust. It owns no drawing and no input — it takes a step and a
// set of controls and reports what happened, so the screenshots can run the
// exact same race headlessly.
import { CARS, COUNTDOWN_SECONDS, LAPS, RIVAL_COUNT, RIVALS, STEP } from './config.js';
import { createCar, collideCars, stepCar } from './car.js';
import { driveCar, rivalOffset } from './ai.js';
import { createTrack } from './track.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_COUNT = 4;
export const EVENT_GO = 8;
export const EVENT_HIT = 16;

/** A fresh race: the player starts at the back of a six-car grid. */
export function createRace(seed, carIndex) {
  const random = { next: null };
  // A private generator for this race, so the grid and the rivals' lanes
  // are fixed by the seed and nothing else.
  let state = seed >>> 0;
  const rng = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let v = state;
    v = Math.imul(v ^ (v >>> 15), v | 1);
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
  random.next = rng;
  random.range = (min, max) => min + rng() * (max - min);

  const track = createTrack();
  const playerDef = CARS[carIndex];
  const player = createCar(playerDef, RIVAL_COUNT, track);
  const rivals = RIVALS.map((def, i) => {
    const car = createCar({ ...def, topSpeed: 548 * def.skill, accelFactor: 1, gripFactor: 1 }, i, track);
    car.laneOffset = rivalOffset(i, random);
    car.skill = def.skill;
    return car;
  });
  const race = {
    track,
    random,
    player,
    rivals,
    cars: [player, ...rivals],
    screen: SCREEN_TITLE,
    carIndex,
    countdown: 0,
    countdownBeat: COUNTDOWN_SECONDS + 1,
    raceMs: 0,
    playerLap: 1,
    playerLastLapMs: 0,
    playerBestLapMs: 0,
    lapStartMs: 0,
    position: RIVAL_COUNT + 1,
    message: '',
    messageUntilMs: 0,
    skids: [],
    dust: [],
    standings: null,
    bestTotalMs: 0,
  };
  return race;
}

function rankCars(race) {
  const finished = race.cars.filter((c) => c.finished).sort((a, b) => a.finishTime - b.finishTime);
  const racing = race.cars.filter((c) => !c.finished).sort((a, b) => b.progress - a.progress);
  return [...finished, ...racing];
}

function showMessage(race, text, ms) {
  race.message = text;
  race.messageUntilMs = race.raceMs + ms;
}

function crossLapLines(race, car, nowMs) {
  const mark = Math.floor(car.progress / race.track.length);
  if (car._lapMark === undefined) car._lapMark = mark;
  if (mark <= car._lapMark) return 0;
  let events = 0;
  // Marks count whole laps past the start line: crossing mark 0 is just the
  // start of lap 1, not a completed lap; mark LAPS is the finish.
  for (let m = car._lapMark + 1; m <= mark; m += 1) {
    if (m === 0) continue;
    const lapMs = nowMs - car.lapStartMs;
    car.lastLapMs = lapMs;
    car.lapStartMs = nowMs;
    if (car === race.player) {
      race.playerLastLapMs = lapMs;
      if (!race.playerBestLapMs || lapMs < race.playerBestLapMs) race.playerBestLapMs = lapMs;
      events |= EVENT_LAP;
      if (m === LAPS) {
        car.finished = true;
        car.finishTime = nowMs;
        events |= EVENT_FINISH;
      } else if (m === LAPS - 1) {
        showMessage(race, 'FINAL LAP', 2600);
      }
    } else if (m >= LAPS) {
      car.finished = true;
      car.finishTime = nowMs;
    }
  }
  car._lapMark = mark;
  return events;
}

/** Rebuild the grid and start the countdown from the title screen. */
export function startRace(race) {
  const track = race.track;
  const player = createCar(CARS[race.carIndex], RIVAL_COUNT, track);
  Object.assign(race.player, player);
  race.rivals = RIVALS.map((def, i) => {
    const car = createCar({ ...def, topSpeed: 548 * def.skill, accelFactor: 1, gripFactor: 1 }, i, track);
    car.laneOffset = rivalOffset(i, race.random);
    car.skill = def.skill;
    return car;
  });
  race.cars = [race.player, ...race.rivals];
  race.screen = SCREEN_COUNTDOWN;
  race.countdown = COUNTDOWN_SECONDS;
  race.countdownBeat = COUNTDOWN_SECONDS + 1;
  race.raceMs = 0;
  race.lapStartMs = 0;
  race.playerLap = 1;
  race.playerLastLapMs = 0;
  race.playerBestLapMs = 0;
  race.position = RIVAL_COUNT + 1;
  race.message = '';
  race.messageUntilMs = 0;
  race.skids = [];
  race.dust = [];
  race.standings = null;
  for (const car of race.cars) {
    car.lapStartMs = 0;
    car._lapMark = Math.floor(car.progress / race.track.length);
    car._prevSample = car.sample;
    car.finished = false;
    car.finishTime = 0;
  }
}

/**
 * Advance the race one fixed step. `input` is the player's controls (or the
 * autopilot's). Returns an event bitmask for sounds and announcements.
 */
export function stepRace(race, input, dt) {
  let events = 0;
  if (race.screen === SCREEN_COUNTDOWN) {
    race.countdown -= dt;
    const beat = Math.ceil(race.countdown);
    if (beat !== race.countdownBeat) {
      race.countdownBeat = beat;
      events |= EVENT_COUNT;
    }
    if (race.countdown <= 0) {
      race.screen = SCREEN_PLAY;
      events |= EVENT_GO;
    }
    return events;
  }
  if (race.screen !== SCREEN_PLAY) return events;

  race.raceMs += dt * 1000;
  const leader = rankCars(race)[0].progress;
  const playerInput = race.player.finished
    ? { throttle: 0, brake: 0.4, steer: 0, handbrake: false }
    : input;
  stepCar(race.player, playerInput, dt, race.track);
  for (const rival of race.rivals) {
    if (rival.finished) {
      stepCar(rival, { throttle: 0, brake: 0.5, steer: 0, handbrake: false }, dt, race.track);
    } else {
      stepCar(rival, driveCar(rival, race.track, rival.laneOffset, rival.skill, leader), dt, race.track);
    }
  }
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) {
      if (collideCars(race.cars[i], race.cars[j])) events |= EVENT_HIT;
    }
  }
  for (const car of race.cars) events |= crossLapLines(race, car, race.raceMs);
  race.playerLap = Math.min(LAPS, Math.max(1, Math.floor(race.player.progress / race.track.length) + 1));
  race.position = rankCars(race).indexOf(race.player) + 1;
  if (race.player.finished && !race.standings) {
    race.standings = rankCars(race).map((car) => ({
      name: car.name,
      color: car.color,
      isPlayer: car === race.player,
      finished: car.finished,
      timeMs: car.finished ? car.finishTime : 0,
      gapProgress: car.finished ? 0 : race.player.progress - car.progress,
    }));
    race.screen = SCREEN_RESULTS;
  }

  // Skid marks where a car is sliding, dust where it is off the asphalt.
  for (const car of race.cars) {
    if (car.drifting) {
      race.skids.push({ x: car.x, y: car.y, angle: car.angle, life: 1 });
    }
    if (car.offTrack && car.speed > 120 && race.random.next() < 0.5) {
      race.dust.push({ x: car.x, y: car.y, vx: race.random.range(-30, 30), vy: race.random.range(-30, 30), life: 1 });
    }
  }
  if (race.skids.length > 420) race.skids.splice(0, race.skids.length - 420);
  if (race.dust.length > 120) race.dust.splice(0, race.dust.length - 120);
  for (const s of race.skids) s.life -= dt * 0.12;
  for (const d of race.dust) {
    d.life -= dt * 1.4;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
  }
  race.skids = race.skids.filter((s) => s.life > 0);
  race.dust = race.dust.filter((d) => d.life > 0);
  if (race.raceMs > race.messageUntilMs) race.message = '';
  return events;
}

export { STEP };
