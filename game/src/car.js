// Arcade car physics: velocity is split into forward/lateral parts in the car's
// own frame. Grip kills lateral velocity; drifting (handbrake) lowers grip and
// lets the nose rotate, which is how boost is earned. Off the asphalt the car
// drags, shakes, and cannot reach full speed. Edge contact scrubs speed.

import { CAR, BOOST } from './config.js';
import { nearestOnTrack, isOnTrack, arcDelta, TRACK_HALF_WIDTH, BOOST_PADS, TRACK } from './track.js';

export function createCar(opts) {
  return {
    name: opts.name,
    color: opts.color,
    isPlayer: !!opts.isPlayer,
    x: opts.x, y: opts.y, angle: opts.angle,
    vx: 0, vy: 0,
    steerVis: 0,
    trackIndex: opts.index ?? 0,
    s: opts.s ?? 0, lat: 0, onTrack: true,
    progress: -(opts.back ?? 0), // unwrapped metres along the lap, grid starts negative
    lap: 1, lapStart: 0, lastLap: 0, bestLap: 0, finished: false, finishTime: 0,
    checkpoint: false,
    boost: 25, boosting: false, drifting: false, driftTime: 0,
    padCooldown: 0,
    shake: 0,
    skill: opts.skill ?? 1,
    variant: opts.variant ?? 0,
    number: opts.number ?? 0,
    latBias: opts.latBias ?? 0,
    wobblePhase: opts.wobblePhase ?? 0,
  };
}

export function speedOf(car) { return Math.hypot(car.vx, car.vy); }
export function forwardSpeed(car) {
  return car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/**
 * Advance one car. input: {throttle 0..1, brake 0..1, steer -1..1, drift, boost}.
 * events: shared array collecting {type, car} for audio/HUD (checkpoint, lap, pad...).
 */
export function stepCar(car, input, dt, raceTime, events) {
  const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
  const rx = -fy, ry = fx; // right vector
  let vf = car.vx * fx + car.vy * fy;
  let vr = car.vx * rx + car.vy * ry;

  const near = nearestOnTrack(car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.lat = near.lat;
  car.onTrack = isOnTrack(near.lat);

  // Steering: full lock fades in with speed so the car cannot spin on the spot.
  const speedFactor = clamp(Math.abs(vf) / 140, 0, 1);
  const driftNow = input.drift && Math.abs(vf) > 130 && Math.abs(input.steer) > 0.15;
  car.drifting = driftNow;
  const steerRate = CAR.steerRate * (driftNow ? 1.45 : 1) * speedFactor;
  car.angle += input.steer * steerRate * dt * (vf < 0 ? -1 : 1);
  car.steerVis += ((input.steer * 0.5) - car.steerVis) * Math.min(1, dt * 12);

  // Grip: kill lateral velocity; drift keeps a controlled slide.
  const grip = driftNow ? CAR.driftGrip : CAR.grip;
  vr *= Math.exp(-grip * dt);
  if (driftNow) {
    car.driftTime += dt;
    if (car.isPlayer) car.boost = Math.min(BOOST.max, car.boost + BOOST.driftChargeRate * dt * clamp(Math.abs(vr) / 120, 0.3, 1.4));
  } else car.driftTime = 0;

  // Boost: drains the meter, raises the speed ceiling and shoves the car forward.
  car.boosting = !!(input.boost && car.boost > 1 && vf > 40);
  if (car.boosting) {
    car.boost = Math.max(0, car.boost - BOOST.drainRate * dt);
    vf += 260 * dt;
  }

  // Engine / brake / drag.
  const ceiling = car.onTrack ? (car.boosting ? CAR.boostMax : CAR.maxSpeed) : CAR.offroadMax;
  if (input.throttle > 0) vf += CAR.accel * input.throttle * dt * (vf < ceiling ? 1 : 0.15);
  if (input.brake > 0) {
    if (vf > 12) vf -= CAR.brake * input.brake * dt;
    else vf = Math.max(-CAR.reverseMax, vf - CAR.accel * 0.55 * dt);
  }
  const drag = car.onTrack ? CAR.drag : CAR.offroadDrag;
  vf -= vf * drag * dt * 0.32;
  if (vf > ceiling) vf -= (vf - ceiling) * Math.min(1, dt * 2.2);
  if (driftNow) vf -= vf * 0.35 * dt;

  car.vx = fx * vf + rx * vr;
  car.vy = fy * vf + ry * vr;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Track edge: the neon wall. Push back inside and scrub speed (only once well past the kerb).
  const near2 = nearestOnTrack(car.x, car.y, car.trackIndex);
  car.trackIndex = near2.index;
  const wall = TRACK_HALF_WIDTH + 46;
  if (Math.abs(near2.lat) > wall) {
    const push = Math.abs(near2.lat) - wall;
    const sign = Math.sign(near2.lat);
    car.x -= near2.sample.nx * sign * push;
    car.y -= near2.sample.ny * sign * push;
    car.vx *= 0.62; car.vy *= 0.62;
    car.shake = Math.max(car.shake, 0.25);
    if (events) events.push({ type: 'wall', car });
  }
  car.shake = Math.max(0, car.shake - dt * (car.onTrack ? 3 : 1.2));
  if (!car.onTrack && speedOf(car) > 60) car.shake = Math.max(car.shake, 0.35);

  // Race progress: unwrapped arc distance. The half-lap checkpoint must be
  // passed before the start line counts, so cutting across the infield (the
  // wall makes it hard anyway) can never fake a lap.
  const prevS = car.s;
  car.s = near2.s;
  const d = arcDelta(prevS, car.s);
  if (Math.abs(d) < 60) car.progress += d; // ignore teleports / respawns
  const lapFrac = (((car.progress % TRACK.total) + TRACK.total) % TRACK.total) / TRACK.total;
  if (lapFrac > 0.45 && lapFrac < 0.9 && !car.checkpoint) {
    car.checkpoint = true;
    if (events) events.push({ type: 'checkpoint', car });
  }
  const newLap = Math.floor(car.progress / TRACK.total) + 1;
  if (newLap > car.lap && car.checkpoint && !car.finished) {
    const lapTime = raceTime - car.lapStart;
    car.lastLap = lapTime;
    if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lapStart = raceTime;
    car.checkpoint = false;
    car.lap = newLap;
    if (events) events.push({ type: 'lap', car, lapTime });
  } else if (newLap > car.lap && !car.checkpoint) {
    car.progress -= TRACK.total; // crossed without checkpoint: lap does not count
  }
  car.lap = clamp(Math.floor(car.progress / TRACK.total) + 1, 1, 99);

  // Boost pads.
  car.padCooldown = Math.max(0, car.padCooldown - dt);
  if (car.padCooldown === 0) {
    for (const pad of BOOST_PADS) {
      const dx = car.x - pad.x, dy = car.y - pad.y;
      if (dx * dx + dy * dy < pad.r * pad.r) {
        car.boost = Math.min(BOOST.max, car.boost + BOOST.padCharge);
        car.padCooldown = 2.5;
        if (events) events.push({ type: 'pad', car });
        break;
      }
    }
  }
  return car;
}

/**
 * Car-to-car contact: overlapping cars are pushed apart and only the closing
 * part of their relative velocity is cancelled (a soft equal-mass bump).
 * Tangential speed survives, so two cars running side by side keep racing
 * instead of grinding each other down to a crawl.
 */
export function separateCars(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = 40;
      if (d2 > 0.01 && d2 < min * min) {
        const d = Math.sqrt(d2);
        const push = (min - d) / 2;
        const ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        // Cancel the closing velocity along the contact normal, keep the rest.
        const rvn = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
        if (rvn < 0) {
          const jimp = rvn / 2;
          a.vx += ux * jimp; a.vy += uy * jimp;
          b.vx -= ux * jimp; b.vy -= uy * jimp;
        }
      }
    }
  }
}
