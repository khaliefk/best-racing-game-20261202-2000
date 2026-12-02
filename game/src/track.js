// The Midnight Circuit: a closed top-down track built from a Catmull-Rom spline
// through hand-placed control points. Everything the race needs — nearest point,
// racing-line target, curvature, boost pads, start grid — is derived from the
// sampled centerline, so the drawing and the rules can never disagree.

export const TRACK_HALF_WIDTH = 78;

// Control points (world px). Start/finish sits on the bottom straight, cars run
// counter-clockwise: bottom straight -> sweeping right-hander -> back straight ->
// hairpin -> esses -> final corner home. The shape reads from one screenshot.
const CONTROL = [
  [420, 1460], [900, 1520], [1420, 1500], [1880, 1400], [2180, 1200],
  [2240, 920], [2050, 680], [1720, 560], [1400, 620], [1150, 480],
  [880, 380], [560, 420], [360, 640], [330, 950], [360, 1220],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildCenterline() {
  const pts = [];
  const n = CONTROL.length;
  const per = 48;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i], p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) pts.push(catmull(p0, p1, p2, p3, j / per));
  }
  // Cumulative arc length + tangents + curvature.
  const N = pts.length;
  const cum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const total = cum[N];
  const samples = pts.map((p, i) => {
    const prev = pts[(i - 1 + N) % N], next = pts[(i + 1) % N];
    let tx = next[0] - prev[0], ty = next[1] - prev[1];
    const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m;
    return { x: p[0], y: p[1], tx, ty, nx: -ty, ny: tx, s: cum[i], curve: 0 };
  });
  for (let i = 0; i < N; i++) {
    const a = samples[(i - 6 + N) % N], b = samples[(i + 6) % N];
    const dot = Math.max(-1, Math.min(1, a.tx * b.tx + a.ty * b.ty));
    samples[i].curve = Math.acos(dot); // radians of heading change across the window
  }
  // Rotate the loop so s=0 (start/finish) sits mid-way down the bottom straight,
  // with the whole grid behind it on clean asphalt — not inside the last corner.
  let startIdx = 0, bestD = Infinity;
  for (let i = 0; i < N; i++) {
    const dx = samples[i].x - 1150, dy = samples[i].y - 1505;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; startIdx = i; }
  }
  const rotated = samples.slice(startIdx).concat(samples.slice(0, startIdx));
  let acc = 0;
  for (let i = 0; i < N; i++) {
    rotated[i].s = acc;
    const a = rotated[i], b = rotated[(i + 1) % N];
    acc += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return { samples: rotated, total: acc, count: N };
}

export const TRACK = buildCenterline();

// Boost pads sit on corner exits (fractions of lap length), offset across the road.
export const BOOST_PADS = [
  { frac: 0.06, lat: -30 }, { frac: 0.30, lat: 34 }, { frac: 0.52, lat: -26 },
  { frac: 0.71, lat: 30 }, { frac: 0.88, lat: -20 },
].map((p) => {
  const at = pointAt(p.frac * TRACK.total);
  return { x: at.x + at.nx * p.lat, y: at.y + at.ny * p.lat, tx: at.tx, ty: at.ty, s: p.frac * TRACK.total, r: 34 };
});

/** Centerline point at arc distance s (wraps). Interpolates between samples. */
export function pointAt(s) {
  const L = TRACK.total;
  let w = ((s % L) + L) % L;
  const { samples, count } = TRACK;
  // Binary search on cumulative s.
  let lo = 0, hi = count - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (samples[mid].s <= w) lo = mid; else hi = mid - 1; }
  const a = samples[lo], b = samples[(lo + 1) % count];
  const seg = ((b.s - a.s) + L) % L || 1;
  const t = Math.min(1, (w - a.s) / seg);
  let tx = a.tx + (b.tx - a.tx) * t, ty = a.ty + (b.ty - a.ty) * t;
  const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, tx, ty, nx: -ty, ny: tx, s: w, curve: a.curve + (b.curve - a.curve) * t, index: lo };
}

/**
 * Nearest centerline sample to (x,y), searching a window around hintIndex so a
 * car mid-corner never snaps to a distant straight. Returns arc position s,
 * signed lateral offset (positive = left of travel), distance, and the sample.
 */
export function nearestOnTrack(x, y, hintIndex) {
  const { samples, count } = TRACK;
  let best = 0, bestD = Infinity;
  const W = 90;
  for (let k = -W; k <= W; k++) {
    const i = (((hintIndex + k) % count) + count) % count;
    const dx = x - samples[i].x, dy = y - samples[i].y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  const sm = samples[best];
  const dx = x - sm.x, dy = y - sm.y;
  const lat = dx * sm.nx + dy * sm.ny;
  const along = dx * sm.tx + dy * sm.ty;
  return { index: best, s: sm.s + along, lat, dist: Math.sqrt(bestD), sample: sm };
}

export function isOnTrack(lat) { return Math.abs(lat) <= TRACK_HALF_WIDTH; }

/** Signed shortest arc delta from sPrev to sNow (handles start-line wrap). */
export function arcDelta(sPrev, sNow) {
  const L = TRACK.total;
  let d = sNow - sPrev;
  if (d > L / 2) d -= L; else if (d < -L / 2) d += L;
  return d;
}

/** Grid slot i (0 = pole) behind the start line: two columns, staggered rows. */
export function gridSlot(i) {
  const row = Math.floor(i / 2);
  const col = i % 2 === 0 ? -34 : 34;
  const back = 60 + row * 64 + (i % 2) * 26;
  const at = pointAt(TRACK.total - back);
  return { x: at.x + at.nx * col, y: at.y + at.ny * col, angle: Math.atan2(at.ty, at.tx), s: TRACK.total - back, index: at.index };
}

/** Start/finish line geometry for drawing: center + normal at s=0. */
export function startLine() {
  const at = pointAt(0);
  return { x: at.x, y: at.y, tx: at.tx, ty: at.ty, nx: at.nx, ny: at.ny };
}
