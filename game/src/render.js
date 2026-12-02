// All drawing: the night circuit (grass, kerbs, asphalt, neon edges, chequered
// start line, boost pads), skid marks and drift smoke, the cars, and every
// screen — title, countdown, HUD, pause and the finish standings. The camera
// follows the player with lookahead; the minimap always shows the whole circuit
// so the track is recognisable at a glance.

import { PALETTE, FONT, VIEW, LAPS, WORLD, CAR } from './config.js';
import { TRACK, TRACK_HALF_WIDTH, BOOST_PADS, startLine } from './track.js';
import { speedOf } from './car.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNT = 'count';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISH = 'finish';

export const START_BUTTON = { x: VIEW.width / 2 - 150, y: 478, w: 300, h: 62 };
export const AGAIN_BUTTON = { x: VIEW.width / 2 - 150, y: 548, w: 300, h: 56 };

export function fmtTime(t) {
  if (!t || t <= 0) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Static grass speckle, generated once (deterministic pattern, no RNG state).
const SPECKLES = [];
for (let i = 0; i < 900; i++) {
  SPECKLES.push({ x: (i * 173.3) % WORLD.width, y: (i * 311.7) % WORLD.height, r: 2 + (i % 5), light: i % 3 === 0 });
}
// Floodlight poles around the circuit for night depth.
const LIGHTS = [];
for (let i = 0; i < TRACK.samples.length; i += 60) {
  const s = TRACK.samples[i];
  LIGHTS.push({ x: s.x + s.nx * (TRACK_HALF_WIDTH + 60), y: s.y + s.ny * (TRACK_HALF_WIDTH + 60) });
}

function drawTrack(ctx) {
  const { samples, count } = TRACK;
  // Kerb band: alternating red/white blocks just outside the asphalt.
  ctx.lineCap = 'butt';
  for (let i = 0; i < count; i += 4) {
    const a = samples[i], b = samples[(i + 4) % count];
    ctx.strokeStyle = (Math.floor(i / 8) % 2 === 0) ? PALETTE.kerbRed : PALETTE.kerbWhite;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 22;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // Asphalt.
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let i = 1; i <= count; i++) { const s = samples[i % count]; ctx.lineTo(s.x, s.y); }
  ctx.stroke();
  // Subtle asphalt sheen down the middle.
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = TRACK_HALF_WIDTH * 1.1;
  ctx.stroke();
  // Neon edge lines.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = side < 0 ? PALETTE.neonCyan : PALETTE.neonPink;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= count; i += 3) {
      const s = samples[i % count];
      const x = s.x + s.nx * side * (TRACK_HALF_WIDTH - 3);
      const y = s.y + s.ny * side * (TRACK_HALF_WIDTH - 3);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Centre dashes.
  ctx.strokeStyle = 'rgba(238,242,255,0.35)';
  ctx.lineWidth = 5;
  ctx.setLineDash([26, 30]);
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let i = 1; i <= count; i++) { const s = samples[i % count]; ctx.lineTo(s.x, s.y); }
  ctx.stroke();
  ctx.setLineDash([]);
  // Boost pads: glowing chevrons pointing along travel.
  for (const pad of BOOST_PADS) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(Math.atan2(pad.ty, pad.tx));
    ctx.fillStyle = 'rgba(34,230,255,0.20)';
    rr(ctx, -30, -26, 60, 52, 8); ctx.fill();
    ctx.strokeStyle = PALETTE.neonCyan; ctx.lineWidth = 3;
    ctx.beginPath();
    for (const off of [-14, 2]) { ctx.moveTo(off, -16); ctx.lineTo(off + 14, 0); ctx.lineTo(off, 16); }
    ctx.stroke();
    ctx.restore();
  }
  // Chequered start/finish line across the full road width.
  const sl = startLine();
  ctx.save();
  ctx.translate(sl.x, sl.y);
  ctx.rotate(Math.atan2(sl.ty, sl.tx));
  const cols = 8, rows = 2, cw = (TRACK_HALF_WIDTH * 2) / cols, ch = 13;
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    ctx.fillStyle = (c + r) % 2 === 0 ? '#f4f6fb' : '#14161f';
    ctx.fillRect(-ch, -TRACK_HALF_WIDTH + c * cw, ch * 2, cw);
  }
  ctx.restore();
}

// One silhouette per driver, so the pack reads at a glance: spoiler shape,
// stripe layout, rear tyre width and the roof number all differ. Index 0 is
// the player — the tallest wing, twin stripes and the widest rear tyres.
const CAR_VARIANTS = [
  { spoiler: 'gt', stripe: 'twin', rearTyre: 1.3, scoop: true },
  { spoiler: 'twin', stripe: 'center', rearTyre: 1.1, scoop: false },
  { spoiler: 'duck', stripe: 'offset', rearTyre: 1.0, scoop: false },
  { spoiler: 'fin', stripe: 'chevron', rearTyre: 1.05, scoop: false },
  { spoiler: 'low', stripe: 'twinThin', rearTyre: 0.95, scoop: false },
  { spoiler: 'wide', stripe: 'centerWide', rearTyre: 1.15, scoop: true },
];

function drawCar(ctx, car, time) {
  const v = CAR_VARIANTS[car.variant ?? 0] ?? CAR_VARIANTS[0];
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  ctx.scale(CAR.length / 44, CAR.width / 22);
  // Headlight glow on the asphalt ahead (night race).
  const grad = ctx.createRadialGradient(30, 0, 4, 66, 0, 92);
  grad.addColorStop(0, 'rgba(255,240,190,0.20)');
  grad.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.ellipse(58, 0, 92, 44, 0, 0, Math.PI * 2); ctx.fill();
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  rr(ctx, -20, -8, 46, 24, 8); ctx.fill();
  // Wheels (front pair turns with steering; rear width is per-variant).
  ctx.fillStyle = '#0b0d14';
  for (const [wx, wy, front] of [[13, -13, 1], [13, 9, 1], [-17, -13, 0], [-17, 9, 0]]) {
    const w = front ? 6 : 6 * v.rearTyre;
    ctx.save(); ctx.translate(wx, wy + 2); if (front) ctx.rotate(car.steerVis);
    rr(ctx, -5, -w / 2, 10, w, 2); ctx.fill(); ctx.restore();
  }
  // Body.
  ctx.fillStyle = car.color;
  rr(ctx, -22, -11, 44, 22, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  rr(ctx, -22, -11, 44, 8, 7); ctx.fill();
  // Racing stripes, laid out per variant.
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  if (v.stripe === 'twin') { ctx.fillRect(-20, -6, 36, 3.4); ctx.fillRect(-20, 2.6, 36, 3.4); }
  else if (v.stripe === 'twinThin') { ctx.fillRect(-20, -4.5, 34, 2); ctx.fillRect(-20, 2.5, 34, 2); }
  else if (v.stripe === 'offset') ctx.fillRect(-20, -7, 34, 4);
  else if (v.stripe === 'centerWide') ctx.fillRect(-20, -4, 34, 8);
  else if (v.stripe === 'chevron') {
    ctx.beginPath();
    ctx.moveTo(14, -7); ctx.lineTo(4, 0); ctx.lineTo(14, 7); ctx.lineTo(10, 7); ctx.lineTo(1, 0); ctx.lineTo(10, -7);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(-20, -1.6, 18, 3.2);
  } else ctx.fillRect(-20, -2.5, 34, 5);
  // Nose.
  ctx.fillStyle = 'rgba(10,12,22,0.85)';
  ctx.beginPath(); ctx.moveTo(22, -6); ctx.lineTo(15, 0); ctx.lineTo(22, 6); ctx.closePath(); ctx.fill();
  // Cabin, roof scoop and the roof number.
  ctx.fillStyle = '#101527';
  rr(ctx, -9, -8, 17, 16, 5); ctx.fill();
  ctx.fillStyle = 'rgba(140,220,255,0.55)';
  rr(ctx, 2, -7, 5, 14, 2); ctx.fill();
  if (v.scoop) { ctx.fillStyle = '#101527'; rr(ctx, -4, -3, 7, 6, 2); ctx.fill(); }
  if (car.number) {
    ctx.fillStyle = '#f4f6fb';
    ctx.font = `800 9px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(car.number), -3, 3.2);
  }
  // Spoiler, shaped per variant.
  ctx.fillStyle = '#101527';
  if (v.spoiler === 'gt') {
    ctx.fillRect(-25, -9, 3, 3); ctx.fillRect(-25, 6, 3, 3);
    rr(ctx, -28, -15, 5, 30, 2); ctx.fill();
    ctx.fillStyle = PALETTE.neonCyan; ctx.fillRect(-28, -15, 5, 3); ctx.fillRect(-28, 12, 5, 3);
  } else if (v.spoiler === 'twin') {
    rr(ctx, -25, -13, 4, 10, 2); ctx.fill(); rr(ctx, -25, 3, 4, 10, 2); ctx.fill();
  } else if (v.spoiler === 'duck') {
    ctx.beginPath(); ctx.moveTo(-22, -11); ctx.lineTo(-27, -8); ctx.lineTo(-27, 8); ctx.lineTo(-22, 11); ctx.closePath(); ctx.fill();
  } else if (v.spoiler === 'fin') {
    rr(ctx, -25, -11, 4, 22, 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-24, -2.4); ctx.lineTo(-24, 2.4); ctx.closePath(); ctx.fill();
  } else if (v.spoiler === 'wide') {
    rr(ctx, -26, -16, 6, 32, 2); ctx.fill();
    ctx.fillStyle = car.color; ctx.fillRect(-26, -2, 6, 4);
  } else {
    rr(ctx, -24, -11, 3, 22, 2); ctx.fill();
  }
  // Boost flames.
  if (car.boosting) {
    const fx0 = v.spoiler === 'gt' ? -29 : -25;
    const flick = 10 + Math.sin(time * 40 + car.x) * 5;
    ctx.fillStyle = PALETTE.neonCyan;
    ctx.beginPath(); ctx.moveTo(fx0, -6); ctx.lineTo(fx0 - flick - 16, 0); ctx.lineTo(fx0, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#dffaff';
    ctx.beginPath(); ctx.moveTo(fx0, -3); ctx.lineTo(fx0 - flick, 0); ctx.lineTo(fx0, 3); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Player marker.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 34 + Math.sin(time * 4) * 2);
    ctx.fillStyle = PALETTE.neonCyan;
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(-7, -4); ctx.lineTo(7, -4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawMinimap(ctx, state) {
  const w = 196, h = 136, x = VIEW.width - w - 16, y = 16;
  ctx.fillStyle = PALETTE.panel;
  rr(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(120,140,220,0.35)'; ctx.lineWidth = 1; ctx.stroke();
  const sx = (w - 24) / WORLD.width, sy = (h - 24) / WORLD.height;
  const px = (wx) => x + 12 + wx * sx, py = (wy) => y + 12 + wy * sy;
  ctx.strokeStyle = '#8fa3e8'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
  ctx.beginPath();
  const { samples, count } = TRACK;
  ctx.moveTo(px(samples[0].x), py(samples[0].y));
  for (let i = 4; i <= count; i += 4) { const s = samples[i % count]; ctx.lineTo(px(s.x), py(s.y)); }
  ctx.stroke();
  const sl = startLine();
  ctx.fillStyle = '#fff';
  ctx.fillRect(px(sl.x) - 3, py(sl.y) - 3, 6, 6);
  for (const car of state.cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath(); ctx.arc(px(car.x), py(car.y), car.isPlayer ? 4.5 : 3.2, 0, Math.PI * 2); ctx.fill();
    if (car.isPlayer) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
  }
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 10px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('MIDNIGHT CIRCUIT', x + 12, y + h - 6);
}

function drawHUD(ctx, state) {
  const p = state.player;
  const kmh = Math.round(speedOf(p) * 0.52);
  // Top-left: lap + position, big.
  ctx.fillStyle = PALETTE.panel;
  rr(ctx, 16, 16, 236, 96, 12); ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.muted; ctx.font = `700 13px ${FONT}`;
  ctx.fillText('LAP', 32, 42);
  ctx.fillStyle = PALETTE.text; ctx.font = `800 40px ${FONT}`;
  ctx.fillText(`${Math.min(p.lap, LAPS)}/${LAPS}`, 32, 84);
  ctx.fillStyle = PALETTE.muted; ctx.font = `700 13px ${FONT}`;
  ctx.fillText('POS', 150, 42);
  ctx.fillStyle = PALETTE.neonAmber; ctx.font = `800 40px ${FONT}`;
  ctx.fillText(`P${state.position}`, 148, 84);
  ctx.fillStyle = PALETTE.muted; ctx.font = `600 12px ${FONT}`;
  ctx.fillText(`of ${state.cars.length}`, 150, 104);
  // Top-centre: times.
  ctx.fillStyle = PALETTE.panel;
  rr(ctx, VIEW.width / 2 - 170, 16, 340, 62, 12); ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.text; ctx.font = `800 26px ${FONT}`;
  ctx.fillText(fmtTime(state.raceTime), VIEW.width / 2, 48);
  ctx.fillStyle = PALETTE.muted; ctx.font = `600 12px ${FONT}`;
  const lapNow = state.raceTime - p.lapStart;
  ctx.fillText(`LAP ${fmtTime(lapNow)}   BEST ${fmtTime(p.bestLap)}   LAST ${fmtTime(p.lastLap)}`, VIEW.width / 2, 68);
  // Bottom-right: speed + boost.
  const bx = VIEW.width - 276, by = VIEW.height - 132;
  ctx.fillStyle = PALETTE.panel;
  rr(ctx, bx, by, 260, 116, 12); ctx.fill();
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.text; ctx.font = `800 52px ${FONT}`;
  ctx.fillText(String(kmh), bx + 196, by + 58);
  ctx.fillStyle = PALETTE.muted; ctx.font = `700 15px ${FONT}`;
  ctx.fillText('km/h', bx + 246, by + 58);
  // RPM bar.
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  rr(ctx, bx + 16, by + 68, 228, 9, 4); ctx.fill();
  ctx.fillStyle = kmh > 200 ? PALETTE.kerbRed : PALETTE.neonAmber;
  rr(ctx, bx + 16, by + 68, 228 * Math.min(1, kmh / 250), 9, 4); ctx.fill();
  // Boost bar.
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  rr(ctx, bx + 16, by + 86, 228, 13, 5); ctx.fill();
  ctx.fillStyle = p.boosting ? '#dffaff' : PALETTE.neonCyan;
  rr(ctx, bx + 16, by + 86, 228 * (p.boost / 100), 13, 5); ctx.fill();
  ctx.textAlign = 'left'; ctx.fillStyle = PALETTE.muted; ctx.font = `700 11px ${FONT}`;
  ctx.fillText(p.boosting ? 'BOOSTING!' : 'BOOST — drift to charge, SHIFT to spend', bx + 16, by + 112);
  // Drift popup.
  if (p.drifting) {
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.neonPink; ctx.font = `800 26px ${FONT}`;
    ctx.fillText('DRIFT +BOOST', VIEW.width / 2, VIEW.height - 44);
  }
  if (state.flash && state.flashT > 0) {
    ctx.textAlign = 'center';
    ctx.globalAlpha = Math.min(1, state.flashT);
    ctx.fillStyle = PALETTE.neonAmber; ctx.font = `800 34px ${FONT}`;
    ctx.fillText(state.flash, VIEW.width / 2, 150);
    ctx.globalAlpha = 1;
  }
  // Controls hint, bottom-left.
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(147,160,196,0.9)'; ctx.font = `600 12px ${FONT}`;
  ctx.fillText('WASD drive · SPACE drift · SHIFT boost · P pause · R restart', 16, VIEW.height - 14);
  drawMinimap(ctx, state);
  // Countdown: a panel under the clock, clear of the grid cars at centre.
  if (state.screen === SCREEN_COUNT) {
    const n = Math.ceil(state.countT);
    const cx = VIEW.width / 2;
    ctx.fillStyle = 'rgba(5,8,20,0.78)';
    rr(ctx, cx - 238, 92, 476, 148, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(120,140,220,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.muted; ctx.font = `700 13px ${FONT}`;
    ctx.fillText(n <= 0 ? 'GO GO GO' : 'GET READY', cx, 118);
    ctx.fillStyle = n <= 0 ? PALETTE.neonCyan : PALETTE.text;
    ctx.font = `900 84px ${FONT}`;
    ctx.fillText(n <= 0 ? 'GO!' : String(n), cx, 196);
    ctx.font = `700 15px ${FONT}`; ctx.fillStyle = PALETTE.muted;
    ctx.fillText('3 laps · drift corners to charge BOOST · hit the cyan pads', cx, 226);
  }
}

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(4,6,16,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.neonCyan; ctx.font = `900 64px ${FONT}`;
  ctx.fillText('NEON APEX', VIEW.width / 2, 150);
  ctx.fillStyle = PALETTE.neonPink; ctx.font = `800 30px ${FONT}`;
  ctx.fillText('M I D N I G H T   C I R C U I T', VIEW.width / 2, 192);
  ctx.fillStyle = PALETTE.text; ctx.font = `600 17px ${FONT}`;
  ctx.fillText('Three laps under the floodlights. Drift the corners to charge your boost,', VIEW.width / 2, 238);
  ctx.fillText('spend it on the straights, and beat five rivals to the chequered line.', VIEW.width / 2, 262);
  // Controls panel.
  ctx.fillStyle = PALETTE.panel;
  rr(ctx, VIEW.width / 2 - 300, 292, 600, 158, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(120,140,220,0.4)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'left'; ctx.font = `600 16px ${FONT}`;
  const rows = [
    ['W / ↑', 'accelerate'], ['S / ↓', 'brake / reverse'],
    ['A D / ← →', 'steer'], ['SPACE', 'drift (charges BOOST)'],
    ['SHIFT', 'boost'], ['P pause · R restart · M mute', ''],
  ];
  rows.forEach((r, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = VIEW.width / 2 - 272 + col * 300, y = 330 + row * 40;
    ctx.fillStyle = PALETTE.neonAmber; ctx.font = `800 15px ${FONT}`;
    ctx.fillText(r[0], x, y);
    ctx.fillStyle = PALETTE.text; ctx.font = `600 14px ${FONT}`;
    ctx.fillText(r[1], x + 118, y);
  });
  // Start button.
  const b = START_BUTTON;
  ctx.fillStyle = PALETTE.neonCyan;
  rr(ctx, b.x, b.y, b.w, b.h, 14); ctx.fill();
  ctx.fillStyle = '#04222b'; ctx.textAlign = 'center'; ctx.font = `900 28px ${FONT}`;
  ctx.fillText('START RACE', b.x + b.w / 2, b.y + 41);
  ctx.fillStyle = PALETTE.muted; ctx.font = `600 13px ${FONT}`;
  ctx.fillText(state.bestTotal ? `Your best total: ${fmtTime(state.bestTotal)} · or press ENTER` : 'Click START or press ENTER', VIEW.width / 2, b.y + b.h + 28);
}

function drawFinish(ctx, state) {
  ctx.fillStyle = 'rgba(4,6,16,0.66)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const p = state.player;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.neonAmber; ctx.font = `900 54px ${FONT}`;
  ctx.fillText(state.position === 1 ? 'VICTORY!' : `FINISHED P${state.position}`, VIEW.width / 2, 120);
  ctx.fillStyle = PALETTE.text; ctx.font = `700 20px ${FONT}`;
  ctx.fillText(`Total ${fmtTime(p.finishTime)} · Best lap ${fmtTime(p.bestLap)}`, VIEW.width / 2, 156);
  // Standings.
  const sx = VIEW.width / 2 - 230, sy = 186;
  ctx.fillStyle = PALETTE.panel;
  rr(ctx, sx, sy, 460, 44 + state.standings.length * 38, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(120,140,220,0.4)'; ctx.stroke();
  ctx.textAlign = 'left'; ctx.font = `700 14px ${FONT}`; ctx.fillStyle = PALETTE.muted;
  ctx.fillText('FINAL STANDINGS', sx + 24, sy + 28);
  state.standings.forEach((car, i) => {
    const y = sy + 62 + i * 38;
    ctx.fillStyle = car.color;
    rr(ctx, sx + 24, y - 15, 26, 14, 4); ctx.fill();
    ctx.fillStyle = car.isPlayer ? PALETTE.neonCyan : PALETTE.text;
    ctx.font = `${car.isPlayer ? '800' : '600'} 17px ${FONT}`;
    ctx.fillText(`P${i + 1}  ${car.name}${car.isPlayer ? ' (you)' : ''}`, sx + 64, y);
    ctx.textAlign = 'right';
    ctx.fillText(car.finished ? fmtTime(car.finishTime) : `+${Math.max(0, Math.round((state.player.progress - car.progress) / 46))}m`, sx + 436, y);
    ctx.textAlign = 'left';
  });
  const b = AGAIN_BUTTON;
  ctx.fillStyle = PALETTE.neonCyan;
  rr(ctx, b.x, b.y, b.w, b.h, 14); ctx.fill();
  ctx.fillStyle = '#04222b'; ctx.textAlign = 'center'; ctx.font = `900 24px ${FONT}`;
  ctx.fillText('RACE AGAIN (R)', b.x + b.w / 2, b.y + 37);
  ctx.fillStyle = PALETTE.muted; ctx.font = `600 13px ${FONT}`;
  ctx.fillText(`Seed ${state.seed} · every restart rolls a new grid`, b.x + b.w / 2, b.y + b.h + 24);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  function draw(state) {
    // Fit the 1280x720 logical view into the window, letterboxed.
    const scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    const ox = (canvas.width - VIEW.width * scale) / 2;
    const oy = (canvas.height - VIEW.height * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.night;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, VIEW.width, VIEW.height); ctx.clip();

    // World space: camera centred on the player (or the title overview).
    const cam = state.camera;
    ctx.translate(VIEW.width / 2, VIEW.height / 2);
    ctx.scale(cam.zoom, cam.zoom);
    const shakeX = state.player.shake > 0 ? Math.sin(state.time * 70) * state.player.shake * 5 : 0;
    const shakeY = state.player.shake > 0 ? Math.cos(state.time * 63) * state.player.shake * 5 : 0;
    ctx.translate(-cam.x + shakeX, -cam.y + shakeY);

    // Grass + speckle + floodlight pools.
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(cam.x - VIEW.width, cam.y - VIEW.height, VIEW.width * 2, VIEW.height * 2);
    ctx.fillStyle = PALETTE.grassAlt;
    for (const s of SPECKLES) { if (s.light) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r + 4, 0, Math.PI * 2); ctx.fill(); } }
    for (const l of LIGHTS) {
      const g = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, 150);
      g.addColorStop(0, 'rgba(255,230,170,0.10)'); g.addColorStop(1, 'rgba(255,230,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(l.x, l.y, 150, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(l.x, l.y, 3.5, 0, Math.PI * 2); ctx.fill();
    }

    drawTrack(ctx);

    // Skid marks.
    ctx.strokeStyle = 'rgba(8,8,12,0.55)';
    ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const s of state.skids) { ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); }
    ctx.stroke();

    // Drift smoke / boost sparks.
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife) * 0.5;
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Cars (rivals first, player last so it is never hidden).
    const ordered = [...state.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const car of ordered) drawCar(ctx, car, state.time);

    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, VIEW.width, VIEW.height); ctx.clip();

    // Boost speed lines at the screen edges.
    if (state.player.boosting && state.screen === SCREEN_RACE) {
      ctx.strokeStyle = 'rgba(34,230,255,0.35)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 10; i++) {
        const y = ((i * 137 + state.time * 900) % VIEW.height);
        const len = 60 + (i % 4) * 30;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(len, y); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(VIEW.width, y); ctx.lineTo(VIEW.width - len, y); ctx.stroke();
      }
    }

    if (state.screen === SCREEN_TITLE) drawTitle(ctx, state);
    else if (state.screen === SCREEN_FINISH) drawFinish(ctx, state);
    else {
      drawHUD(ctx, state);
      if (state.screen === SCREEN_PAUSED) {
        ctx.fillStyle = 'rgba(4,6,16,0.6)';
        ctx.fillRect(0, 0, VIEW.width, VIEW.height);
        ctx.textAlign = 'center'; ctx.fillStyle = PALETTE.text; ctx.font = `900 52px ${FONT}`;
        ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2 - 10);
        ctx.font = `600 17px ${FONT}`; ctx.fillStyle = PALETTE.muted;
        ctx.fillText('P or ESC to resume · R to restart', VIEW.width / 2, VIEW.height / 2 + 28);
      }
    }
    ctx.restore();
  }
  return { draw, canvas };
}
