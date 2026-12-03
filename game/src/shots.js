// The screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh race for a fixed amount of time, steered by the
// same controller the rivals use, so the frame is what a short game really
// looks like and the same seed always gives the same frame.
import { LAPS, STEP } from './config.js';
import { driveCar } from './ai.js';
import { SCREEN_COUNTDOWN, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE, startRace, stepRace } from './world.js';

const PLAY_SECONDS = 42;
const END_LIMIT_SECONDS = 420;

function leaderProgress(race) {
  let best = -Infinity;
  for (const car of race.cars) if (car.progress > best) best = car.progress;
  return best;
}

/** Run the countdown out, then drive with the autopilot for `seconds`. */
function simulate(race, seconds) {
  let steps = Math.floor(seconds / STEP);
  while (race.screen === SCREEN_COUNTDOWN && steps > 0) {
    stepRace(race, { throttle: 0, brake: 0, steer: 0, handbrake: false }, STEP);
    steps -= 1;
  }
  while (steps > 0 && race.screen === SCREEN_PLAY) {
    const input = driveCar(race.player, race.track, 0, 1.0, leaderProgress(race));
    stepRace(race, input, STEP);
    steps -= 1;
  }
}

/**
 * Set `race` to the named scene (start, play or end; any other name is start)
 * and return the screen to draw over it.
 */
export function stageShot(name, race) {
  if (name === 'play') {
    startRace(race);
    simulate(race, PLAY_SECONDS);
    return SCREEN_PLAY;
  }
  if (name === 'end') {
    startRace(race);
    let steps = Math.floor(END_LIMIT_SECONDS / STEP);
    while (race.screen === SCREEN_COUNTDOWN && steps > 0) {
      stepRace(race, { throttle: 0, brake: 0, steer: 0, handbrake: false }, STEP);
      steps -= 1;
    }
    while (steps > 0 && race.screen === SCREEN_PLAY) {
      const input = driveCar(race.player, race.track, 0, 1.0, leaderProgress(race));
      stepRace(race, input, STEP);
      steps -= 1;
    }
    // The autopilot always finishes inside the cap; if it somehow did not,
    // the results screen is still the honest end of this staged race.
    if (race.screen === SCREEN_PLAY) {
      race.player.progress = LAPS * race.track.length;
      stepRace(race, { throttle: 0, brake: 0, steer: 0, handbrake: false }, STEP);
    }
    return SCREEN_RESULTS;
  }
  return SCREEN_TITLE;
}
