import { H, W, ctx, point, satellites, updateNetwork } from '../constellation.js';
import { storyQuiet, storySay } from '../intro.js';
import { pacingStage } from '../pacing.js';
import { arcSaved, endgameReady, isTesting, saveArc, setTesting } from '../progress.js';
import { state } from '../state.js';
import { storyNews } from '../wire.js';
import { EVENT_TYPES, activeEvent, eventIncoming, holdForFaults, resolveEvent, startEvent } from './core.js';

// The endgame: the aliens whose air the player has been reading come for the constellation. It's an arc of beats with
// normal play in between (faults, science requests and ground incidents carry on in the breaks; no other big event
// comes until it's over): odd news and a shimmer at the screen's right edge, John G's call, the aliens hacking SUDO and
// the terminal to play their transmission, then three waves. The cube, their ship, is there from the first wave, mostly
// past the right edge, showing a little more each wave. Wave 1: it fires missiles at satellites; click them to
// intercept. (Waves 2 and 3, the call, the hack and the ending come in later steps.)
// It starts once the player has done everything (progress.js), at a quiet moment after the visit's opening; a visit
// that ends mid-arc picks up at the next wave. ?endgame (or ?endgame=wave1, a beat) and triggerEndgame() start a test
// run that saves nothing.
const PHONE = matchMedia('(max-width: 600px) and (pointer: coarse)');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a),
  pick = a => a[Math.floor(Math.random() * a.length)];

// ---------------------------------------------------------------- the cube
// Where it sits for each beat: x of its near edge (from the right of the screen), how solid it looks, how much it
// flickers (cloaking). It eases between them.
const CUBE = {
  hidden: { at: () => W + 80, a: 0, f: 0 },
  shimmer: { at: () => W - 10, a: 0.25, f: 1 },
  sliver: { at: () => W - 80, a: 0.8, f: 0.5 },
  peek: { at: () => W - 190, a: 0.92, f: 0.2 },
  full: { at: () => W * 0.8, a: 1, f: 0 },
};
const cube = { state: 'hidden', x: null, alpha: 0, last: 0 };
export const reveal = k => (cube.state = k);
// its front face: greebles, panel seams, blinking lights and bumper stickers, drawn in its own 600 × 600 space
const SHADES = ['#24272d', '#2d3138', '#17191d', '#353941', '#1e2126'],
  GREEBLE = Array.from({ length: 220 }, () => [rnd(0, 590), rnd(0, 590), rnd(6, 60), rnd(4, 30), pick(SHADES)]),
  LIGHTS = Array.from({ length: 140 }, () => [rnd(0, 596), rnd(0, 596), pick(['#ff5964', '#ffb347', '#ff5964'])]),
  STICKERS = [
    ['MY OTHER CAR IS A DEATH STAR', '#eeeeea', '#222'],
    ['HONK IF YOU WANT PROBING', '#f2c14e', '#222'],
    ['I ♥ EARTH (FOR DINNER)', '#ff5964', '#fff'],
  ];
const geom = () => {
  const s = H * 0.78,
    a = W * 0.34;
  return { x0: cube.x, y0: H * 0.2, s, a, b: a * 0.5 };
};
// a point on the front face, (u, v) in its 600 × 600 space, on screen
const onFace = (u, v) => {
  const { x0, y0, s, a, b } = geom();
  return [x0 + (u / 600) * a, y0 - (u / 600) * b + (v / 600) * s];
};
// behind everything, like the flare's sun
export function drawCube(t) {
  const C = CUBE[cube.state],
    dt = Math.min(0.05, (t - (cube.last || t)) / 1000);
  cube.last = t;
  if (cube.x == null) cube.x = C.at();
  cube.x += (C.at() - cube.x) * Math.min(1, dt * 1.5);
  cube.alpha += (C.a - cube.alpha) * Math.min(1, dt * 1.8);
  let al = cube.alpha;
  if (C.f) al *= 1 - C.f * 0.5 * (Math.sin(t * 0.023) * 0.5 + 0.5) * (Math.sin(t * 0.0031) > 0.3 ? 1 : 0.2);
  if (al <= 0.01 || cube.x > W + 40) return;
  const { x0, y0, s, a, b } = geom();
  ctx.save();
  ctx.globalAlpha = al;
  const glow = ctx.createRadialGradient(x0 + a * 0.4, y0 + s * 0.4, 0, x0 + a * 0.4, y0 + s * 0.4, W * 0.5);
  glow.addColorStop(0, 'rgba(110,30,30,.35)');
  glow.addColorStop(1, 'rgba(110,30,30,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  // the top face, going back up and to the right
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0 + a, y0 - b);
  ctx.lineTo(x0 + a * 1.5, y0 - b * 2.3);
  ctx.lineTo(x0 + a * 0.5, y0 - b * 1.3);
  ctx.closePath();
  ctx.fillStyle = '#2b2f36';
  ctx.fill();
  ctx.transform(a / 600, -b / 600, 0, s / 600, x0, y0);
  ctx.fillStyle = '#1b1e23';
  ctx.fillRect(0, 0, 600, 600);
  for (const [gx, gy, gw, gh, c] of GREEBLE) {
    ctx.fillStyle = c;
    ctx.fillRect(gx, gy, gw, gh);
  }
  ctx.fillStyle = '#0d0e10';
  for (let k = 1; k < 6; k++) {
    ctx.fillRect(0, k * 100, 600, 2);
    ctx.fillRect(k * 100, 0, 2, 600);
  }
  const blink = Math.floor(t / 500);
  for (const [lx, ly, c] of LIGHTS)
    if ((lx * 7 + ly + blink) % 9 > 1) {
      ctx.fillStyle = c;
      ctx.fillRect(lx, ly, 3, 3);
    }
  ctx.font = '600 15px monospace';
  STICKERS.forEach(([txt, bg, fg], i) => {
    const w = ctx.measureText(txt).width + 18;
    ctx.fillStyle = bg;
    ctx.fillRect(40 + i * 40, 470 + i * 34, w, 22);
    ctx.fillStyle = fg;
    ctx.fillText(txt, 49 + i * 40, 486 + i * 34);
  });
  ctx.restore();
  // half cloaked: thin red tears across its visible edge now and then
  if (C.f > 0.3 && Math.random() < 0.3) {
    ctx.fillStyle = 'rgba(255,89,100,.25)';
    ctx.fillRect(x0 - 4, rnd(0, H), W - x0 + 4, rnd(1, 3));
  }
}

// ---------------------------------------------------------------- missiles
// Each flies a curve from the cube to a satellite, re-aimed as the satellite moves, and weaves in its last stretch so
// it can't just be clicked where it's about to be. Click one to intercept it; one that arrives destroys its satellite.
const FLIGHT = [3500, 4500], // ms
  HIT_R = () => (PHONE.matches ? 28 : 18); // how near a click has to be
let missiles = [],
  sparks = [],
  intercepted = 0;
function fire(dur) {
  // outer rings on the right-hand side, nearest the cube; any satellite if none of those are free
  const free = s => !s.lost && !s.anomaly && !s.rejoining,
    near = satellites.filter(s => free(s) && s.ring >= 4 && s.sx > W * 0.5 && s.sx < W && s.sy > 0 && s.sy < H),
    target = pick(near.length ? near : satellites.filter(free));
  if (!target) return;
  missiles.push({
    from: onFace(rnd(6, 30), rnd(80, 540)),
    target,
    t0: performance.now(),
    dur,
    bend: rnd(-0.35, 0.35),
    ph: rnd(0, 6),
    trail: [],
  });
}
const where = s => (s.sx != null ? [s.sx, s.sy] : (({ x, y }) => [x, y])(point(s, performance.now())));
function missileAt(m, t) {
  const k = Math.min(1, (t - m.t0) / m.dur),
    [ex, ey] = where(m.target),
    [fx, fy] = m.from,
    mx = (fx + ex) / 2 - (ey - fy) * m.bend,
    my = (fy + ey) / 2 + (ex - fx) * m.bend;
  let x = (1 - k) ** 2 * fx + 2 * (1 - k) * k * mx + k * k * ex,
    y = (1 - k) ** 2 * fy + 2 * (1 - k) * k * my + k * k * ey;
  // the weave: side to side across its path, from halfway in, settling just before it lands
  const dx = ex - fx,
    dy = ey - fy,
    l = Math.hypot(dx, dy) || 1,
    w = Math.sin(k * 20 + m.ph) * 11 * Math.min(1, Math.max(0, (k - 0.5) / 0.2)) * Math.min(1, (1 - k) / 0.12);
  x += (-dy / l) * w;
  y += (dx / l) * w;
  return [x, y, k];
}
function spark(x, y, n, cols, sp) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, 6.283),
      v = rnd(20, sp);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.4, 1), col: pick(cols) });
  }
}
// for the console: where the missiles are, and how many have been stopped
export const alienDebug = () => ({ beat, intercepted, heads: missiles.map(m => missileAt(m, performance.now()).slice(0, 2)) });
// a click on the rings during a wave: the nearest missile within reach is intercepted
export function alienClick(x, y) {
  if (activeEvent?.kind !== 'aliens') return false;
  const t = performance.now();
  let best = null,
    bd = HIT_R();
  for (const m of missiles) {
    const [mx, my] = missileAt(m, t),
      d = Math.hypot(mx - x, my - y);
    if (d < bd) [best, bd] = [m, d];
  }
  if (best) {
    const [mx, my] = missileAt(best, t);
    spark(mx, my, 18, ['#c9ff4d', '#ffffff', '#ffd166'], 70);
    missiles = missiles.filter(m => m !== best);
    intercepted++;
  }
  return true;
}
// over the rings: trails, glowing heads, red lock rings on their targets, and the sparks of intercepts
export function drawAliens(t) {
  const dt = Math.min(0.05, (t - (drawAliens.last || t)) / 1000);
  drawAliens.last = t;
  missiles = missiles.filter(m => {
    const [x, y, k] = missileAt(m, t);
    m.trail.push([x, y]);
    if (m.trail.length > 26) m.trail.shift();
    if (k < 1) return true;
    if (!m.target.lost) {
      m.target.lost = true; // its burst is drawn with the rings, like any loss
      updateNetwork();
    }
    return false;
  });
  for (const m of missiles) {
    m.trail.forEach(([x, y], i) => {
      ctx.fillStyle = `rgba(160,160,170,${(i / m.trail.length) * 0.5})`;
      ctx.fillRect(x - 1, y - 1, 2, 2);
    });
    const [x, y] = missileAt(m, t),
      g = ctx.createRadialGradient(x, y, 0, x, y, 12);
    g.addColorStop(0, 'rgba(255,180,80,.9)');
    g.addColorStop(1, 'rgba(255,90,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 12, y - 12, 24, 24);
    ctx.fillStyle = '#fff1b8';
    ctx.fillRect(x - 2, y - 2, 4, 4);
    if (!m.target.lost) {
      const [tx, ty] = where(m.target),
        r = 9 + Math.sin(t * 0.01) * 1.5;
      ctx.strokeStyle = '#ff5964';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(tx, ty, r, 0, Math.PI * 2);
      ctx.moveTo(tx - r - 5, ty);
      ctx.lineTo(tx - r + 2, ty);
      ctx.moveTo(tx + r - 2, ty);
      ctx.lineTo(tx + r + 5, ty);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  }
  sparks = sparks.filter(p => (p.life -= dt) > 0);
  sparks.forEach(p => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    ctx.globalAlpha = Math.min(1, p.life * 1.5);
    ctx.fillStyle = p.col;
    ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
  });
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- the arc
// Placeholder copy (from the mocks) until the user approves the wording.
let gen = 0,
  beat = null;
export const arcBeat = () => beat;
// a test run goes four times as fast through the waits
const wait = ms => sleep(ms * (isTesting() ? 0.25 : 1));
const lostCount = () => satellites.filter(s => s.lost).length;
// a wave waits for a quiet moment, like any event: no window open, no other event, and no open fault ticket (holding back
// new faults and ground incidents while it waits for those to clear). A test run doesn't wait for faults.
async function clearForWave(live) {
  for (;;) {
    if (!live()) return false;
    const windowOpen = state.science || state.launch || !!document.querySelector('.repair-modal.show, .dive.on'),
      faults = !isTesting() && satellites.some(s => s.anomaly && !EVENT_TYPES.includes(s.anomalyType));
    if (faults) holdForFaults(() => {});
    if (!activeEvent && !eventIncoming && !windowOpen && !faults && !state.intro) return true;
    await sleep(1000);
  }
}
async function salvos(list, live) {
  for (const [at, n] of list) {
    await sleep(at);
    if (!live()) return;
    for (let i = 0; i < n; i++) setTimeout(() => live() && fire(rnd(...FLIGHT)), i * 240);
  }
  await sleep(1500);
  while (missiles.length && live()) await sleep(300);
}
const BEATS = {
  // odd news, then a shimmer at the edge and SUDO noticing it
  async hints() {
    if (!isTesting()) saveArc('hints');
    storyNews('UNCONFIRMED', 'unconfirmed', 'Amateur astronomers report an object near GEO moving against traffic.');
    await wait(20000);
    reveal('shimmer');
    storySay("Odd. Something's sitting just past the edge of the screen. It isn't in any catalogue.", 8000);
    await wait(30000);
    storyNews('UNCONFIRMED', 'unconfirmed', 'A telescope in Chile picks up a signal. Staff blame the microwave.');
    await wait(25000);
    storyNews('SHAREHOLDERS', 'holders', 'Is that... a cube?');
    await wait(15000);
  },
  // John G's call (next step)
  async call() {},
  // the aliens hack SUDO and play their transmission (next step)
  async hack() {
    if (!isTesting()) saveArc('wave1');
  },
  // wave 1: the cube, a sliver at the edge, fires three salvos
  async wave1(live) {
    if (!(await clearForWave(live))) return;
    reveal('sliver');
    const before = lostCount();
    intercepted = 0;
    startEvent('aliens', [], { title: '??? · HOSTILE CRAFT IN ORBIT', body: 'Missiles inbound · click them to intercept' });
    storySay('Click the missiles before they reach the satellites!', 5000);
    storyNews('UNCONFIRMED', 'unconfirmed', 'Unidentified craft firing on satellites in low Earth orbit.');
    const ev = activeEvent,
      count = setInterval(() => {
        const n = missiles.length;
        ev.body = n ? `${n} missile${n > 1 ? 's' : ''} inbound · click them to intercept` : 'Reloading…';
      }, 300);
    await salvos(
      [
        [2500, 4],
        [6000, 5],
        [6000, 6],
      ],
      live,
    );
    clearInterval(count);
    if (!live() || activeEvent !== ev) return;
    const lost = lostCount() - before;
    ev.log = `HOSTILE CRAFT HOLDING FIRE · ${lost ? `${lost} SATELLITE${lost > 1 ? 'S' : ''} LOST` : 'ALL SATELLITES HELD'}`;
    ev.hint = `${intercepted} missile${intercepted === 1 ? '' : 's'} intercepted · it has pulled back, for now`;
    resolveEvent(new Set());
    reveal('shimmer');
    if (!isTesting()) saveArc('wave2');
  },
  // 2–3 minutes of normal play; the news reacts, and there's time to launch replacements
  async break1() {
    storyNews('UNCONFIRMED', 'unconfirmed', 'Insurers add an "alien activity" clause to satellite policies.');
    storySay("It's stopped firing. For now. If we have the credits, now's the time to replace what we lost.", 8000);
    await wait(40000);
    storyNews('MILITARY COMMS', 'military', 'Sergeant John G here. Keep those birds in the air!');
    await wait(50000);
    storyNews('SHAREHOLDERS', 'holders', 'Whatever that was, put it in the quarterly report.');
    await wait(rnd(30000, 90000));
  },
};
const ORDER = Object.keys(BEATS);
async function runArc(from) {
  const my = ++gen,
    live = () => my === gen;
  state.arc = true;
  for (const b of ORDER.slice(ORDER.indexOf(from))) {
    if (!live()) return;
    beat = b;
    await BEATS[b](live);
  }
  // the rest of the arc comes in later steps; for now it stops here
  if (live()) {
    state.arc = false;
    beat = null;
  }
}

// ---------------------------------------------------------------- starting it
// For real: once everything's done (or a visit ended mid-arc), at a quiet moment once the visit has warmed up
setInterval(() => {
  if (state.arc || isTesting()) return;
  const stage = pacingStage(),
    from = arcSaved() || (endgameReady() ? 'hints' : null);
  if (!from || !ORDER.includes(from) || (stage !== 'warm' && stage !== 'busy')) return;
  if (activeEvent || eventIncoming || state.intro) return;
  runArc(from);
}, 1000);
// The backdoor, for testing on dev or the live site: ?endgame starts the arc as soon as SUDO hands over, ?endgame=wave1
// from that beat; triggerEndgame('wave1') from the console starts it at once. Either way nothing is saved.
export function triggerEndgame(from = 'hints') {
  if (!ORDER.includes(from)) return `beats: ${ORDER.join(', ')}`;
  setTesting(true);
  resetAliens();
  runArc(from);
  return `endgame test run from ${from} (nothing saved)`;
}
const asked = new URLSearchParams(location.search).get('endgame');
if (asked !== null) {
  setTesting(true);
  const go = setInterval(() => {
    if (!pacingStage() || state.intro || activeEvent || eventIncoming) return;
    clearInterval(go);
    triggerEndgame(asked || 'hints');
  }, 500);
}

// Relaunch: the arc stops (a real one picks up again from its saved beat)
export function resetAliens() {
  gen++;
  beat = null;
  state.arc = false;
  missiles = [];
  sparks = [];
  reveal('hidden');
  storyQuiet();
  if (activeEvent?.kind === 'aliens') resolveEvent(new Set());
}
