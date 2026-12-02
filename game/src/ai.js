// Rival drivers: each follows a point on the racing line a little ahead of its
// nose, brakes for curvature it can see coming, drifts the tight corners, and
// spends boost on straights. Rubber-banding keeps the whole field in one race:
// a rival behind the player gains up to twelve percent, one ahead eases off by
// up to ten — strong enough that nobody disappears a lap down, never a teleport.

import { pointAt, TRACK } from './track.js';
import { forwardSpeed } from './car.js';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function angleWrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

export function aiInput(car, player, raceTime, rngJitter, others) {
  const vf = forwardSpeed(car);
  // Look ahead further the faster we go; aim slightly inside the corner (apex bias).
  const look = 90 + Math.abs(vf) * 0.55;
  const ahead = pointAt(car.s + look);
  const wobble = Math.sin(raceTime * 0.35 + car.wobblePhase) * 9;
  let latTarget = clamp(car.latBias + wobble - ahead.curve * 60 * Math.sign(car.latBias || 1), -44, 44);
  // Traffic: a car just ahead in our lane means pick a side and go around it
  // (and lift a touch while alongside), never sit in its gearbox.
  let trafficLift = 1;
  if (others) {
    for (const o of others) {
      if (o === car) continue;
      const ds = o.progress - car.progress;
      if (ds > 4 && ds < 110 && Math.abs(o.lat - car.lat) < 34) {
        latTarget = clamp(latTarget + (car.lat >= o.lat ? 30 : -30), -52, 52);
        if (ds < 48) trafficLift = 0.93;
      }
    }
  }
  const tx = ahead.x + ahead.nx * latTarget;
  const ty = ahead.y + ahead.ny * latTarget;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = angleWrap(desired - car.angle);
  const steer = clamp(diff * 2.4, -1, 1);

  // Corner speed from the worst curvature in the next stretch.
  let worst = 0;
  for (let d = 40; d < 340; d += 60) worst = Math.max(worst, pointAt(car.s + d).curve);
  let targetSpeed = 470 * car.skill * clamp(1.15 - worst * 1.15, 0.34, 1);
  // Rubber band vs the player (progress gap in px of track). It stays gentle
  // inside racing distance — a few car lengths change nothing — and only
  // reaches full strength near a lap of gap, so a rival that scrubs a wall
  // rejoins the race instead of trailing off, and a runaway leader is reeled
  // back. Corner speed scales with it too, which is where time comes back.
  if (player && car !== player) {
    const gap = player.progress - car.progress;
    targetSpeed *= clamp(1 + gap / 10000, 0.90, 1.12);
  }
  targetSpeed = targetSpeed * trafficLift + rngJitter;

  const throttle = vf < targetSpeed ? 1 : 0;
  const brake = vf > targetSpeed + 55 ? clamp((vf - targetSpeed) / 160, 0.3, 1) : 0;
  const drift = worst > 0.42 && Math.abs(vf) > 240 && Math.abs(steer) > 0.55;
  const boost = worst < 0.12 && car.boost > 55 && Math.abs(steer) < 0.25 && vf > 200;
  return { throttle, brake, steer, drift, boost };
}

/** The same driver, used as the screenshot autopilot for the player car. */
export function autopilotInput(car, raceTime, others) {
  const ghost = { progress: car.progress };
  const input = aiInput({ ...car, skill: 1.0, latBias: 0 }, ghost, raceTime, 0, others);
  // The autopilot drifts eagerly into every real corner: handbrake on while
  // turning at speed, exactly how a player charges boost.
  let worst = 0;
  for (let d = 30; d < 260; d += 50) worst = Math.max(worst, pointAt(car.s + d).curve);
  if (worst > 0.22 && Math.abs(input.steer) > 0.3 && forwardSpeed(car) > 190) input.drift = true;
  if (car.boost > 40 && Math.abs(input.steer) < 0.3) input.boost = true;
  return input;
}
