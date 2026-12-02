// Neon Apex: Midnight Circuit — every tuning number and colour in one place.
// The world is a fixed 2600x1800 night circuit; the camera follows the player car.

export const WORLD = { width: 2600, height: 1800 };
export const STEP = 1 / 60;
export const LAPS = 3;
export const RIVALS = 5;

export const CAR = {
  length: 44,
  width: 22,
  accel: 330,        // px/s^2
  brake: 520,
  reverseMax: 120,
  maxSpeed: 470,     // px/s on asphalt
  boostMax: 640,
  offroadMax: 190,
  grip: 7.5,         // lateral velocity kill rate (1/s)
  driftGrip: 1.6,
  steerRate: 2.9,    // rad/s at full lock, scaled by speed factor
  drag: 0.55,
  offroadDrag: 1.9,
};

export const BOOST = {
  driftChargeRate: 42,  // meter per second while drifting hard
  drainRate: 55,        // meter per second while boosting
  padCharge: 45,
  max: 100,
};

export const PALETTE = {
  night: '#05070f',
  grass: '#0a1f1a',
  grassAlt: '#0d2820',
  asphalt: '#232733',
  asphaltEdge: '#2e3448',
  neonCyan: '#22e6ff',
  neonPink: '#ff2e9a',
  neonAmber: '#ffb52e',
  kerbRed: '#e63950',
  kerbWhite: '#f4f6fb',
  text: '#eef2ff',
  muted: '#93a0c4',
  panel: 'rgba(8,12,28,0.82)',
  player: '#22e6ff',
  rivals: ['#ff2e9a', '#ffb52e', '#7CFC6B', '#b18cff', '#ff6b4a'],
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'neon-apex.best';
export const VIEW = { width: 1280, height: 720 };
