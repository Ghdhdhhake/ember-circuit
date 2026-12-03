// The drivers that are not you: five rivals who follow the racing line, brake
// for corners they can see coming, and keep the field close by easing off
// when they pull away and finding a little more when they fall behind. The
// same controller steers the player's car in the screenshot scenes.
import { AI } from './config.js';

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * Drive `car` toward a point ahead on the centreline. `offset` slides the
 * target off the line so rivals spread across the track instead of queuing.
 * `skill` scales the top speed; `leaderProgress` is the race leader's, for
 * the rubber band. Returns { throttle, brake, steer, handbrake }.
 */
export function driveCar(car, track, offset, skill, leaderProgress) {
  const speed = Math.max(0, car.speed);
  const look = AI.lookaheadMin + speed * AI.lookaheadSeconds;
  const target = track.pointAt(car.progress + look);
  const side = Math.cos(target.angle);
  const sideY = Math.sin(target.angle);
  // Left of travel is (-sin a, cos a); offset slides the target sideways.
  const tx = target.x - sideY * offset;
  const ty = target.y + side * offset;
  const want = Math.atan2(ty - car.y, tx - car.x);
  const diff = wrapAngle(want - car.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.2));

  // How fast the road ahead allows: scan the curvature in front and brake
  // before the corner, not in it — the same rule a good player learns. A
  // corner of radius R allows about sqrt(900 / curvature) before the grip
  // gives up, so the hairpin is a braking zone and the sweeper is flat.
  let worst = 0;
  const scan = Math.floor(look * 1.6);
  for (let d = 0; d < scan; d += 24) {
    const c = Math.abs(track.pointAt(car.progress + d).curve);
    if (c > worst) worst = c;
  }
  let cornerTop = car.topSpeed;
  if (worst > 0.0004) cornerTop = Math.min(cornerTop, Math.sqrt(900 / worst));
  let top = Math.min(car.topSpeed, cornerTop) * skill;
  const gap = leaderProgress - car.progress;
  if (gap > AI.rubberBandDistance) top *= 1 + AI.rubberBandFactor;
  else if (gap < -AI.rubberBandDistance) top *= 1 - AI.rubberBandFactor;

  const forward = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
  let throttle = 0;
  let brake = 0;
  if (forward < top) throttle = 1;
  if (forward > top * AI.cornerBrake && worst > 0.0006) brake = 1;
  if (forward < -10) {
    throttle = 1;
    brake = 0;
  }
  return { throttle, brake, steer, handbrake: false };
}

/** Each rival's lane offset across the track, fixed per race from the seed. */
export function rivalOffset(index, random) {
  const lanes = [-52, -26, 0, 26, 52];
  const base = lanes[index % lanes.length];
  return base + random.range(-10, 10);
}
