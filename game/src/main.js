// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens: title,
// countdown, play, paused and results.
//
// ?seed=N fixes the grid and the rivals' lanes. ?shot=start|play|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { BEST_KEY, CARS, STEP } from './config.js';
import { createRace, EVENT_COUNT, EVENT_FINISH, EVENT_GO, EVENT_LAP, SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE, startRace, stepRace } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace(seed, 0);
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts a visit.
  }
}

// The title screen's car cards, in canvas coordinates, so a mouse click on
// one picks that car instead of starting the race.
const CARD_W = 300;
const CARD_H = 190;
const CARD_GAP = 24;
const CARD_Y = 480;
const CARD_X0 = (1280 - (CARD_W * 3 + CARD_GAP * 2)) / 2;

function runShot(name) {
  const screen = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race, screen, race.carIndex, readBest());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let selectedCar = 0;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function pickCar(index) {
    if (index >= 0 && index < CARS.length) {
      selectedCar = index;
      race.carIndex = index;
      announce(`Selected ${CARS[index].name}.`);
    }
  }

  function beginRace() {
    audio.unlock();
    race.carIndex = selectedCar;
    startRace(race);
    screen = SCREEN_COUNTDOWN;
    announce('Countdown. Three, two, one, go.');
  }

  function handleTitleClicks() {
    for (const click of input.takeClicks()) {
      if (click.y >= CARD_Y && click.y <= CARD_Y + CARD_H) {
        for (let i = 0; i < CARS.length; i += 1) {
          const x = CARD_X0 + i * (CARD_W + CARD_GAP);
          if (click.x >= x && click.x <= x + CARD_W) {
            pickCar(i);
            return;
          }
        }
      }
      beginRace();
      return;
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE) {
      if (actions & 16) pickCar(0);
      if (actions & 32) pickCar(1);
      if (actions & 64) pickCar(2);
      if (actions & ACTION_CONFIRM) beginRace();
      handleTitleClicks();
      return;
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_RESULTS)) {
      beginRace();
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    } else if (actions & ACTION_CONFIRM && screen === SCREEN_RESULTS) {
      beginRace();
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    if (screen === SCREEN_PAUSED) return;
    const events = stepRace(race, input.controls(), STEP);
    if (events & EVENT_COUNT) audio.count();
    if (events & EVENT_GO) audio.go();
    if (events & EVENT_LAP) audio.lap();
    if (events & EVENT_FINISH) {
      audio.finish();
      if (race.raceMs < best || best === 0) {
        best = race.raceMs;
        saveBest(best);
      }
      announce(`Finished P${race.position}.`);
    }
    screen = race.screen;
    const racing = screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN;
    audio.update(Math.min(1, race.player.speed / race.player.topSpeed), race.player.drifting, racing);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
      step();
      accumulator -= STEP;
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_PAUSED || screen === SCREEN_RESULTS) accumulator = 0;
    renderer.draw(race, screen, selectedCar, best);
  }

  // Leaving the tab pauses a running game rather than letting rivals race on.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Circuit. Pick a car, then press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
