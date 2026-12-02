// Neon Apex: Midnight Circuit — boot, race state machine and the one loop.
// The race core (createRace / stepRace) is shared by the live game and by the
// deterministic screenshot scenes in shots.js, so a screenshot is always the
// real game played forward, never a staged picture.
//
// ?seed=N fixes the rival jitter. ?shot=start|play|end stages that scene.

import { STEP, LAPS, RIVALS, PALETTE, BEST_KEY } from './config.js';
import { createRandom, randRange } from './random.js';
import { TRACK, gridSlot, pointAt } from './track.js';
import { createCar, stepCar, separateCars, speedOf } from './car.js';
import { aiInput } from './ai.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_MUTE } from './input.js';
import { createAudio } from './audio.js';
import {
  createRenderer, SCREEN_TITLE, SCREEN_COUNT, SCREEN_RACE, SCREEN_PAUSED, SCREEN_FINISH,
  START_BUTTON, AGAIN_BUTTON,
} from './render.js';
import { stageShot } from './shots.js';

const RIVAL_NAMES = ['Vex', 'Mira', 'Kaito', 'Sable', 'Rook'];
const MAX_FRAME = 0.25;

export function createRace(seed) {
  const rng = createRandom(seed);
  const cars = [];
  // Player starts P3: two rivals ahead to chase, three behind to defend from.
  // Skills sit in a tight band (0.915-0.985): the order still shuffles on
  // mistakes and boost, but raw pace alone never strings the field out.
  const order = ['Vex', 'Mira', 'YOU', 'Kaito', 'Sable', 'Rook'];
  const skills = { Vex: 0.985, Mira: 0.968, Kaito: 0.95, Sable: 0.932, Rook: 0.915 };
  const numbers = { Vex: 13, Mira: 4, Kaito: 27, Sable: 8, Rook: 51 };
  order.forEach((name, i) => {
    const slot = gridSlot(i);
    const isPlayer = name === 'YOU';
    cars.push(createCar({
      name: isPlayer ? 'You' : name,
      color: isPlayer ? PALETTE.player : PALETTE.rivals[RIVAL_NAMES.indexOf(name)],
      isPlayer,
      x: slot.x, y: slot.y, angle: slot.angle, s: slot.s, index: slot.index,
      back: TRACK.total - slot.s,
      skill: isPlayer ? 1 : skills[name],
      variant: isPlayer ? 0 : RIVAL_NAMES.indexOf(name) + 1,
      number: isPlayer ? 7 : numbers[name],
      latBias: isPlayer ? 0 : randRange(rng, -18, 18),
      wobblePhase: randRange(rng, 0, Math.PI * 2),
    }));
  });
  const player = cars.find((c) => c.isPlayer);
  const start = pointAt(0);
  return {
    seed, rng, cars, player,
    screen: SCREEN_TITLE,
    time: 0, raceTime: 0, countT: 3.4, lastCountShown: 4,
    position: 3, standings: [...cars],
    skids: [], particles: [],
    camera: { x: start.x, y: start.y - 60, zoom: 0.52 },
    flash: '', flashT: 0,
    bestTotal: 0,
    events: [],
  };
}

export function computeStandings(state) {
  const sorted = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  state.standings = sorted;
  state.position = sorted.indexOf(state.player) + 1;
  return sorted;
}

function spawnParticles(state, car, dt) {
  if (car.drifting && speedOf(car) > 120) {
    const back = 20;
    state.particles.push({
      x: car.x - Math.cos(car.angle) * back + (state.rng() - 0.5) * 10,
      y: car.y - Math.sin(car.angle) * back + (state.rng() - 0.5) * 10,
      vx: -car.vx * 0.12, vy: -car.vy * 0.12,
      r: 5 + state.rng() * 7, life: 0.55, maxLife: 0.55, color: '#cfd8ff',
    });
    // Skid marks from the rear tyres.
    const rx = -Math.sin(car.angle), ry = Math.cos(car.angle);
    for (const side of [-8, 8]) {
      const x2 = car.x - Math.cos(car.angle) * 16 + rx * side;
      const y2 = car.y - Math.sin(car.angle) * 16 + ry * side;
      state.skids.push({ x1: x2 - car.vx * dt, y1: y2 - car.vy * dt, x2, y2 });
    }
    if (state.skids.length > 2600) state.skids.splice(0, state.skids.length - 2600);
  }
  if (car.boosting) {
    state.particles.push({
      x: car.x - Math.cos(car.angle) * 26, y: car.y - Math.sin(car.angle) * 26,
      vx: -car.vx * 0.3, vy: -car.vy * 0.3,
      r: 3 + state.rng() * 4, life: 0.3, maxLife: 0.3, color: '#22e6ff',
    });
  }
}

/** Advance the whole race one fixed step. playerInput drives the player car. */
export function stepRace(state, dt, playerInput) {
  state.time += dt;
  state.flashT = Math.max(0, state.flashT - dt);
  const events = state.events;
  events.length = 0;

  if (state.screen === SCREEN_COUNT) {
    state.countT -= dt;
    const shown = Math.ceil(state.countT);
    if (shown !== state.lastCountShown && shown >= 0) {
      state.lastCountShown = shown;
      events.push({ type: 'count', final: shown <= 0 });
    }
    if (state.countT <= 0) {
      state.screen = SCREEN_RACE;
      state.raceTime = 0;
      for (const car of state.cars) car.lapStart = 0;
    }
    updateCamera(state, dt, true);
    return events;
  }
  if (state.screen !== SCREEN_RACE && state.screen !== SCREEN_FINISH) return events;

  state.raceTime += dt;
  for (const car of state.cars) {
    const input = car.isPlayer ? playerInput : aiInput(car, state.player, state.raceTime, randRange(state.rng, -4, 4), state.cars);
    stepCar(car, input, dt, state.raceTime, events);
    spawnParticles(state, car, dt);
    if (!car.finished && car.progress >= LAPS * TRACK.total) {
      car.finished = true;
      car.finishTime = state.raceTime;
      events.push({ type: 'carfinish', car });
    }
  }
  separateCars(state.cars);
  computeStandings(state);

  // Particles age out.
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 9;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  for (const ev of events) {
    if (ev.car !== state.player) continue;
    if (ev.type === 'lap') {
      const lap = state.player.lap;
      state.flash = lap >= LAPS ? 'FINAL LAP!' : `LAP ${lap}!`;
      state.flashT = 1.6;
    } else if (ev.type === 'pad') { state.flash = 'BOOST PAD +45'; state.flashT = 1.0; }
    else if (ev.type === 'checkpoint') { state.flash = 'CHECKPOINT'; state.flashT = 0.8; }
  }
  if (state.player.finished && state.screen === SCREEN_RACE) {
    state.screen = SCREEN_FINISH;
    events.push({ type: 'playerfinish' });
  }
  updateCamera(state, dt, false);
  return events;
}

export function updateCamera(state, dt, titleView) {
  const p = state.player;
  let tx, ty, tz;
  if (state.screen === SCREEN_TITLE) {
    // Wide over the grid and start straight: the circuit reads behind the title.
    const start = pointAt(0);
    tx = start.x + 160; ty = start.y - 190; tz = 0.55;
  } else if (titleView) {
    // Countdown: settle onto the player's car on the grid.
    tx = p.x; ty = p.y; tz = 1.12;
  } else {
    tx = p.x + p.vx * 0.32; ty = p.y + p.vy * 0.32;
    tz = p.boosting ? 1.14 : 1.25;
  }
  const k = Math.min(1, dt * 3.2);
  state.camera.x += (tx - state.camera.x) * k;
  state.camera.y += (ty - state.camera.y) * k;
  state.camera.zoom += (tz - state.camera.zoom) * Math.min(1, dt * 2);
}

function readBest() {
  try { return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0; } catch { return 0; }
}
function saveBest(v) {
  try { window.localStorage.setItem(BEST_KEY, String(v)); } catch { /* storage may be off */ }
}

function boot() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
  const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
  const canvas = document.getElementById('game');
  const status = document.getElementById('status');
  const renderer = createRenderer(canvas);
  const state = createRace(seed);
  state.bestTotal = readBest();

  if (shot) {
    stageShot(shot, state);
    let painted = 0;
    const paint = () => {
      renderer.draw(state);
      painted += 1;
      if (painted < 3) requestAnimationFrame(paint);
      else window.__shotReady = true;
    };
    requestAnimationFrame(paint);
    return;
  }

  const audio = createAudio();
  let input;
  const inButton = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  input = createInput(canvas, (x, y) => {
    audio.unlock();
    // Canvas backing store may be scaled: convert to logical 1280x720 coords.
    const scale = Math.min(canvas.width / 1280, canvas.height / 720);
    const lx = (x - (canvas.width - 1280 * scale) / 2) / scale;
    const ly = (y - (canvas.height - 720 * scale) / 2) / scale;
    if (state.screen === SCREEN_TITLE && inButton(START_BUTTON, lx, ly)) startRace();
    else if (state.screen === SCREEN_FINISH && inButton(AGAIN_BUTTON, lx, ly)) startRace();
  });

  function announce(msg) { status.textContent = msg; }
  // Every manual restart rolls a fresh seed, so rival jitter and grid
  // behaviour differ race to race. The first start uses the base seed
  // (?seed=N still pins it); ?shot= scenes never reach this path and stay
  // deterministic from the URL seed.
  let raceCount = 0;
  function startRace() {
    const raceSeed = (seed + raceCount) >>> 0;
    raceCount += 1;
    const fresh = createRace(raceSeed);
    Object.assign(state, fresh);
    state.bestTotal = readBest();
    state.screen = SCREEN_COUNT;
    audio.unlock();
    announce('Race starting. Three laps. Drift corners to charge boost.');
  }

  let accumulator = 0;
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) { audio.setMuted(!audio.muted); announce(audio.muted ? 'Muted.' : 'Sound on.'); }
    if ((actions & ACTION_CONFIRM) && (state.screen === SCREEN_TITLE || state.screen === SCREEN_FINISH)) startRace();
    else if ((actions & ACTION_RESTART) && state.screen !== SCREEN_TITLE) startRace();
    else if ((actions & ACTION_PAUSE) && state.screen === SCREEN_RACE) { state.screen = SCREEN_PAUSED; announce('Paused.'); }
    else if ((actions & (ACTION_PAUSE | ACTION_CONFIRM)) && state.screen === SCREEN_PAUSED) { state.screen = SCREEN_RACE; announce('Racing.'); }

    if (state.screen === SCREEN_TITLE) {
      updateCamera(state, STEP, true);
      state.time += STEP;
    } else if (state.screen === SCREEN_COUNT || state.screen === SCREEN_RACE || state.screen === SCREEN_FINISH) {
      while (accumulator >= STEP) {
        const events = stepRace(state, STEP, input.drive());
        for (const ev of events) {
          if (ev.type === 'count') audio.count(ev.final);
          else if (ev.car === state.player && ev.type === 'checkpoint') audio.checkpoint();
          else if (ev.car === state.player && ev.type === 'lap') { audio.lap(); announce(`Lap ${state.player.lap} of ${LAPS}. Position P${state.position}.`); }
          else if (ev.car === state.player && ev.type === 'pad') audio.pad();
          else if (ev.car === state.player && ev.type === 'wall') audio.wall();
          else if (ev.type === 'playerfinish') {
            audio.finish();
            const t = state.player.finishTime;
            if (!state.bestTotal || t < state.bestTotal) { state.bestTotal = t; saveBest(t); }
            announce(`Finished P${state.position}. Total time ${t.toFixed(1)} seconds.`);
          }
        }
        accumulator -= STEP;
        if (state.screen === SCREEN_PAUSED) break;
      }
    } else accumulator = 0;

    const kmh = speedOf(state.player) * 0.52;
    audio.update(kmh, state.player.drifting, state.player.boosting, state.screen === SCREEN_RACE);
    renderer.draw(state);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.screen === SCREEN_RACE) { state.screen = SCREEN_PAUSED; announce('Paused.'); }
  });
  announce('Neon Apex Midnight Circuit. Press Enter or click Start Race.');
  requestAnimationFrame(frame);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') boot();
