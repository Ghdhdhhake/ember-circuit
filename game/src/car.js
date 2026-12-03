// One car on the track, player or rival: where it is, how it moves, and the
// arcade physics that make it feel like a car — engine along the nose,
// steering that bites less the faster you go, and sideways slide that the
// surface damps away, slowly on grass, barely at all with the handbrake.
import { CAR_RADIUS, PHYSICS, RUNOFF, TRACK_HALF_WIDTH } from './config.js';

/** Fresh car state at the grid slot `slot` (0 is pole), facing the start. */
export function createCar(def, slot, track) {
  const start = track.pointAt(0);
  const back = 58 * slot;
  const side = slot % 2 === 0 ? -46 : 46;
  const x = start.x - Math.cos(start.angle) * back - Math.sin(start.angle) * side;
  const y = start.y - Math.sin(start.angle) * back + Math.cos(start.angle) * side;
  return {
    def,
    name: def.name,
    color: def.color,
    dark: def.dark,
    x,
    y,
    angle: start.angle,
    vx: 0,
    vy: 0,
    speed: 0,
    progress: -back,
    // The grid sits behind the start line, so the nearest sample is near
    // the loop's end, not at index 0: start the search there, or the car
    // tracks the wrong end of the track and drives off it.
    sample: track.indexAt(-back),
    offTrack: false,
    drifting: false,
    lap: 0,
    finished: false,
    finishTime: 0,
    lastLapMs: 0,
    lapStartMs: 0,
    lateralOffset: 0,
    topSpeed: def.topSpeed ?? 540,
    accelFactor: def.accelFactor ?? 1,
    gripFactor: def.gripFactor ?? 1,
  };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * Advance one car a fixed step. `input` is { throttle 0..1, brake 0..1,
 * steer -1..1, handbrake }. Returns nothing; the car is mutated.
 */
export function stepCar(car, input, dt, track) {
  const near = track.nearest(car.x, car.y, car.sample);
  car.sample = near.index;
  car.offTrack = near.distance > track.halfWidth;
  const onGrass = car.offTrack;

  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  let forwardSpeed = car.vx * forwardX + car.vy * forwardY;
  let lateralX = car.vx - forwardSpeed * forwardX;
  let lateralY = car.vy - forwardSpeed * forwardY;

  // Engine and brakes work along the nose. Grass caps the top speed and
  // starves the throttle; reverse is a slow crawl, not a second gear.
  const top = car.topSpeed * (onGrass ? PHYSICS.grassTopFactor : 1);
  if (input.throttle > 0 && forwardSpeed < top) {
    forwardSpeed += PHYSICS.accel * car.accelFactor * (onGrass ? PHYSICS.offTrackAccelFactor : 1) * input.throttle * dt;
    if (forwardSpeed > top) forwardSpeed = top;
  }
  if (input.brake > 0) {
    if (forwardSpeed > 0.5) forwardSpeed -= PHYSICS.brake * input.brake * dt;
    else forwardSpeed -= PHYSICS.accel * 0.4 * input.brake * dt;
    if (forwardSpeed < -PHYSICS.reverseTop) forwardSpeed = -PHYSICS.reverseTop;
  }
  // Drag grows with speed, so every car settles at its own top end.
  forwardSpeed -= forwardSpeed * Math.abs(forwardSpeed) * PHYSICS.drag * dt;

  // Steering turns the nose; it bites hardest at middling speed and almost
  // nothing when parked, and a handbrake turn swings it round faster.
  const steerAngle = (PHYSICS.maxSteer / (1 + Math.abs(forwardSpeed) / PHYSICS.steerSpeed)) * (input.handbrake ? 1.5 : 1);
  const turn = input.steer * (forwardSpeed / PHYSICS.wheelbase) * Math.tan(steerAngle);
  car.angle = wrapAngle(car.angle + turn * dt * (forwardSpeed >= 0 ? 1 : -1));

  // Rebuild the velocity from the new nose direction, then let the surface
  // damp the sideways slide away: that decay is the whole drift feeling.
  const newForwardX = Math.cos(car.angle);
  const newForwardY = Math.sin(car.angle);
  const grip = (onGrass ? PHYSICS.gripGrass : PHYSICS.gripTarmac) * car.gripFactor * (input.handbrake ? PHYSICS.gripHandbrake : 1);
  const decay = Math.exp(-grip * dt);
  lateralX *= decay;
  lateralY *= decay;
  car.vx = newForwardX * forwardSpeed + lateralX;
  car.vy = newForwardY * forwardSpeed + lateralY;
  car.speed = Math.hypot(car.vx, car.vy);
  car.drifting = Math.hypot(lateralX, lateralY) > 60 && car.speed > 180;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // The soft barrier: past the runoff the grass gives way to a push back
  // onto the track and a speed cut, so a car can never get lost.
  const after = track.nearest(car.x, car.y, car.sample);
  car.sample = after.index;
  if (after.distance > track.halfWidth + RUNOFF) {
    const backX = track.xs[after.index] - car.x;
    const backY = track.ys[after.index] - car.y;
    const len = Math.hypot(backX, backY) || 1;
    const pull = after.distance - (track.halfWidth + RUNOFF);
    car.x += (backX / len) * pull;
    car.y += (backY / len) * pull;
    car.vx *= 0.55;
    car.vy *= 0.55;
    car.speed *= 0.55;
  }

  // Progress along the loop, from the sample index, wrapped so a car never
  // jumps a lap by teleporting across the start line.
  const idx = car.sample;
  const prev = car._prevSample ?? idx;
  let delta = idx - prev;
  if (delta > track.count / 2) delta -= track.count;
  if (delta < -track.count / 2) delta += track.count;
  car._prevSample = idx;
  car.progress += delta * (track.length / track.count);
  car.lateralOffset = after.lateral;
}

/** Push two overlapping cars apart and trade a little of their speed. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR_RADIUS * 2;
  if (d >= min || d === 0) return false;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const along = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (along < 0) {
    const impulse = -along * 0.4;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
  }
  return true;
}
