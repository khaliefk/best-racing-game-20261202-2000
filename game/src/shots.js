// Deterministic screenshot scenes behind ?shot=start|play|end (&seed=N).
// Each scene plays the real race forward with the autopilot driving the player
// car, so the frame is what a real race looks like and the same seed always
// gives the same frame. The play scene stops mid-corner in a drift with rivals
// alongside — the cover has to sell the racing at a glance.

import { STEP, LAPS } from './config.js';
import { TRACK } from './track.js';
import { autopilotInput } from './ai.js';
import { createRace, stepRace, updateCamera } from './main.js';
import { SCREEN_TITLE, SCREEN_RACE, SCREEN_FINISH, SCREEN_COUNT } from './render.js';

function drive(state, seconds, stopWhen) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepRace(state, STEP, autopilotInput(state.player, state.raceTime, state.cars));
    if (stopWhen && stopWhen(state)) break;
  }
}

export function stageShot(name, state) {
  const fresh = createRace(state.seed);
  Object.assign(state, fresh);

  if (name === 'play' || name === 'drift') {
    // Scan the first ~45 s of real racing for the strongest honest action
    // frame — player mid-drift at speed, a rival close but not overlapping,
    // smoke in the air — then re-run the same seed to exactly that step.
    const scan = createRace(state.seed);
    scan.screen = SCREEN_RACE;
    scan.raceTime = 0;
    for (const car of scan.cars) car.lapStart = 0;
    let bestStep = -1, bestScore = -1;
    for (let i = 0; i < 60 * 45 && !scan.player.finished; i++) {
      stepRace(scan, STEP, autopilotInput(scan.player, scan.raceTime, scan.cars));
      if (i < 60 * 8) continue;
      const p = scan.player;
      const speed = Math.hypot(p.vx, p.vy);
      let nearest = Infinity;
      for (const c of scan.cars) if (c !== p) nearest = Math.min(nearest, Math.hypot(c.x - p.x, c.y - p.y));
      let score = 0;
      if (p.drifting) score += 40;
      if (p.boosting) score += 15;
      score += Math.min(30, speed / 14);
      if (nearest > 90 && nearest < 380) score += 25;
      else if (nearest <= 90) score -= 30;
      score += Math.min(15, scan.particles.length);
      if (scan.position <= 3) score += 8;
      if (p.lap >= 2) score += 5;
      if (score > bestScore) { bestScore = score; bestStep = i; }
    }
    state.screen = SCREEN_RACE;
    state.raceTime = 0;
    for (const car of state.cars) car.lapStart = 0;
    for (let i = 0; i <= bestStep; i++) stepRace(state, STEP, autopilotInput(state.player, state.raceTime, state.cars));
    state.flash = '';
    state.flashT = 0;
    return state;
  }

  if (name === 'grid') {
    // The starting grid under the countdown: all six cars, the chequered
    // start/finish line ahead of them, HUD live.
    state.screen = SCREEN_COUNT;
    state.countT = 2.4;
    state.time = 1;
    for (let i = 0; i < 120; i++) updateCamera(state, STEP, true);
    return state;
  }

  if (name === 'end') {
    state.screen = SCREEN_RACE;
    state.raceTime = 0;
    for (const car of state.cars) car.lapStart = 0;
    // A full three-lap race, autopilot at the wheel, until the player finishes.
    drive(state, 600, (s) => s.player.finished);
    state.screen = SCREEN_FINISH;
    state.flash = '';
    state.flashT = 0;
    return state;
  }

  // start (and anything unknown): the title over the starting grid.
  state.screen = SCREEN_TITLE;
  state.time = 2;
  for (let i = 0; i < 90; i++) updateCamera(state, STEP, true);
  return state;
}

export { LAPS, TRACK };
