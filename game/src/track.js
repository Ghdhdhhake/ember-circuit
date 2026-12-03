// The circuit: a closed loop drawn once from control points, sampled into a
// dense, evenly spaced centreline. Everything else — the racing line, lap
// counting, the minimap, the AI's steering — reads off this one table.
//
// The shape is a lakeside loop with a memory: a long start straight, a fast
// right-hander, a tight hairpin at the far end, then a pair of S-curves back
// along the water. Control points are world coordinates, y pointing down.
import { TRACK_HALF_WIDTH } from './config.js';

const CONTROL = [
  [620, 420],
  [1450, 360],
  [2250, 390],
  [2920, 520],
  [3220, 920],
  [3120, 1420],
  [2720, 1760],
  [2120, 1660],
  [1720, 1920],
  [1120, 2010],
  [620, 1860],
  [360, 1420],
  [310, 900],
  [420, 600],
];

// Distance between resampled centreline points, in world units.
const SPACING = 4;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Walk the spline finely, then keep points SPACING apart along its length. */
function resample() {
  const fine = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let step = 0; step < 24; step += 1) fine.push(catmullRom(p0, p1, p2, p3, step / 24));
  }
  // Emit a point every SPACING units, interpolating along each fine segment
  // and carrying the remainder, so the spacing is exact, not "about a step".
  const points = [fine[0]];
  let prev = fine[0];
  let carried = 0;
  for (let i = 1; i < fine.length; i += 1) {
    const cur = fine[i];
    let seg = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    let sx = prev[0];
    let sy = prev[1];
    while (carried + seg >= SPACING) {
      const need = SPACING - carried;
      const t = need / seg;
      sx += (cur[0] - sx) * t;
      sy += (cur[1] - sy) * t;
      points.push([sx, sy]);
      seg -= need;
      carried = 0;
    }
    carried += seg;
    prev = cur;
  }
  return points;
}

/**
 * Build the track table: for every centreline sample its position, tangent
 * angle, curvature (radians per unit, signed), and cumulative distance.
 * Also the world bounds, for the title screen's whole-track camera.
 */
export function createTrack() {
  const pts = resample();
  const count = pts.length;
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  const angles = new Float64Array(count);
  const curves = new Float64Array(count);
  const dist = new Float64Array(count + 1);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const [x, y] = pts[i];
    xs[i] = x;
    ys[i] = y;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  for (let i = 0; i < count; i += 1) {
    const next = pts[(i + 1) % count];
    const prev = pts[(i - 1 + count) % count];
    angles[i] = Math.atan2(next[1] - prev[1], next[0] - prev[0]);
    const ahead = pts[(i + 10) % count];
    const behind = pts[(i - 10 + count) % count];
    const a1 = Math.atan2(ahead[1] - pts[i][1], ahead[0] - pts[i][0]);
    const a0 = Math.atan2(pts[i][1] - behind[1], pts[i][0] - behind[0]);
    let turn = a1 - a0;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    curves[i] = turn / (20 * SPACING);
  }
  for (let i = 0; i < count; i += 1) {
    const next = pts[(i + 1) % count];
    dist[i + 1] = dist[i] + Math.hypot(next[0] - pts[i][0], next[1] - pts[i][1]);
  }
  return {
    count,
    xs,
    ys,
    angles,
    curves,
    dist,
    length: dist[count],
    halfWidth: TRACK_HALF_WIDTH,
    bounds: { minX, minY, maxX, maxY },
    /** Index of the sample at `progress` units along the loop. */
    indexAt(progress) {
      const wrapped = ((progress % this.length) + this.length) % this.length;
      return Math.min(count - 1, Math.floor(wrapped / SPACING));
    },
    /** Position and tangent at `progress` units along the loop. */
    pointAt(progress) {
      const i = this.indexAt(progress);
      return { x: xs[i], y: ys[i], angle: angles[i], curve: curves[i], index: i };
    },
    /**
     * Nearest sample to (x, y), searched around `hint` so a car moving at
     * speed never snaps across the loop. Returns the index and the signed
     * distance off the centreline (positive is left of travel).
     */
    nearest(x, y, hint) {
      const window = 60;
      let best = hint;
      let bestD2 = Infinity;
      for (let k = -window; k <= window; k += 1) {
        const i = (hint + k + count) % count;
        const dx = xs[i] - x;
        const dy = ys[i] - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
      const dx = x - xs[best];
      const dy = y - ys[best];
      const a = angles[best];
      const lateral = -dx * Math.sin(a) + dy * Math.cos(a);
      return { index: best, distance: Math.sqrt(bestD2), lateral };
    },
  };
}
