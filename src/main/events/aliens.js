import { H, W, camera, ctx, orbitUnit, point, satellites, updateNetwork } from '../constellation.js';
import { storyQuiet, storySay } from '../intro.js';
import { pacingStage } from '../pacing.js';
import { panel } from '../panel.js';
import { arcSaved, endgameReady, finishArc, isTesting, saveArc, setTesting } from '../progress.js';
import { state } from '../state.js';
import { termInbox } from '../terminal.js';
import { storyGlitch, storyNews } from '../wire.js';
import { callJohn, counterHack, ending, ramRun, transmission } from './aliensui.js';
import { EVENT_TYPES, activeEvent, eventIncoming, holdForFaults, resolveEvent, setEventIncoming, startEvent } from './core.js';

// The endgame: the aliens whose air the player has been reading come for the constellation. An arc of beats with normal
// play in between (science requests and ground incidents carry on in the breaks; no new faults, and no other big event,
// come until it's over):
//   hints   odd news on the crawl, a shimmer at the screen's right edge, SUDO noticing it
//   call    John G's video call: SETI has spotted something coming through the Oort cloud
//   hack    the aliens take SUDO over (red, GUEST ACCESS), the crawl breaks up, the ops computer opens their
//           transmission by itself: "so you've been spying on us"
//   wave1   the cube, their ship, a sliver at the edge, fires missiles at satellites: click them to intercept
//   break1  2–3 minutes of normal play (time to launch replacements), the news reacting
//   wave2   it peeks further in and sends a self-destruct order to 120 satellites through the backdoor its video left
//           in SUDO; SUDO hacks back the same way (aliensui.js): grab their cipher key from their memory, crack their
//           login to cancel the order, or lose the 120; SUDO copies their schematic either way
//   break2  the schematic shows 4 weak points, vents to its core: we'll have to fly satellites into it
//   wave3   it comes fully in and fires its heaviest barrage; then the ram run: 4 satellites into its 4 weak points
//   win     it comes apart; John G calls to say well done
//   end     EARTH SAVED, credits, KEEP PLAYING
// The cube is there from wave 1, mostly past the right edge, showing a little more each wave. A wave is an event like
// any other (it waits for a quiet moment; meanwhile fault timers pause and the science stack glitches away).
// It starts once the player has done everything (progress.js), at a quiet moment after the visit's opening; a visit
// that ends mid-arc picks up at the next wave, after a word from John G. ?endgame (or ?endgame=wave2, any beat) and
// triggerEndgame() start a test run that saves nothing. Copy is placeholder until the user approves the wording.
const PHONE = matchMedia('(max-width: 600px) and (pointer: coarse)');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a),
  pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const RAMS = 4, // satellites flown into the weak points: never let the missiles take the constellation below this
  ARMED = 120; // satellites wave 2's self-destruct order goes to
const up = () => satellites.filter(s => !s.lost);

// ---------------------------------------------------------------- the cube
// A true 2:1 pixel isometric cube (every edge the same length on screen), turned so its panelled face is toward the
// Earth; its other side runs off the right of the screen. It only ever peeks in from the right, never over the rings.
// For each beat: how much of the panelled face's width shows (fully in, enough for all 4 weak points), how solid it
// looks, how much it flickers (cloaking). x is its left edge, eased between them.
const CUBE = {
  hidden: { show: 0, a: 0, f: 0 }, // (off the right edge)
  shimmer: { show: 0.02, a: 0.25, f: 1 },
  sliver: { show: 0.1, a: 0.8, f: 0.5 },
  peek: { show: 0.28, a: 0.92, f: 0.2 },
  full: { show: 0.6, a: 1, f: 0 },
};
// just past the outer ring: the cube's left edge never comes in further than this
const ringEdge = () => W / 2 + orbitUnit() * (0.15 + 9 * 0.038) + 30;
// its edge length on screen: from the window's height, and no bigger than lets it show enough, fully in, beside the rings
const cubeSize = () => Math.max(H * 0.16, Math.min(H * 0.42, (W - 12 - ringEdge()) / (CUBE.full.show * 0.894)));
const cubeAt = k => Math.max(ringEdge(), W - 12 - CUBE[k].show * cubeSize() * 0.894);
const cube = { state: 'hidden', x: null, alpha: 0, last: 0, weak: false, hit: 0, dying: 0 };
const reveal = k => (cube.state = k);
// its front face: greebles, panel seams, blinking lights and bumper stickers, drawn in its own 600 × 600 space; once
// the schematic has given them away, its 4 weak points too
const SHADES = ['#24272d', '#2d3138', '#17191d', '#353941', '#1e2126'],
  SHADES_DARK = ['#15171b', '#1a1c21', '#101114', '#1d2025'],
  SHADES_TOP = ['#30343b', '#3a3f47', '#262a30', '#41464f'],
  GREEBLE = Array.from({ length: 220 }, () => [rnd(0, 590), rnd(0, 590), rnd(6, 60), rnd(4, 30), pick(SHADES)]),
  LIGHTS = Array.from({ length: 140 }, () => [rnd(0, 596), rnd(0, 596), pick(['#ff5964', '#ffb347', '#ff5964'])]),
  // its dark side: the same, in shadow
  GREEBLE_DARK = Array.from({ length: 160 }, () => [rnd(0, 590), rnd(0, 590), rnd(6, 60), rnd(4, 30), pick(SHADES_DARK)]),
  LIGHTS_DARK = Array.from({ length: 60 }, () => [rnd(0, 596), rnd(0, 596), pick(['#ff5964', '#ffb347'])]),
  // its top: the same, catching more light
  GREEBLE_TOP = Array.from({ length: 160 }, () => [rnd(0, 590), rnd(0, 590), rnd(6, 60), rnd(4, 30), pick(SHADES_TOP)]),
  LIGHTS_TOP = Array.from({ length: 50 }, () => [rnd(0, 596), rnd(0, 596), pick(['#ff5964', '#ffb347'])]),
  STICKERS = [
    ['MY OTHER CAR IS A DEATH STAR', '#eeeeea', '#222'],
    ['HONK IF YOU WANT PROBING', '#f2c14e', '#222'],
    ['I ♥ EARTH (FOR DINNER)', '#ff5964', '#fff'],
  ],
  // (in the part of the face that shows, fully in)
  WEAK = [
    [100, 150],
    [270, 200],
    [130, 370],
    [290, 420],
  ];
const FIRE = ['#ffd166', '#ff8a3d', '#ff5964', '#fff1b8', '#9aa0a8'];
// L: its height (a little more than its other edges: it's a bit taller than it is wide); (x0, y0): the top of its left
// edge, where the panelled face starts; the panelled face runs right and down (ux, uy) to the near corner, the dark side
// right and up from there, the top back up from both
const geom = () => {
  const E = cubeSize(),
    tall = E * 1.3;
  return { x0: cube.x, y0: H * 0.5 - tall * 0.5, L: tall, ux: E * 0.894, uy: E * 0.447 };
};
// a point on the panelled face, (u, v) in its 600 × 600 space, on screen
const onFace = (u, v) => {
  const { x0, y0, L, ux, uy } = geom();
  return [x0 + (u / 600) * ux, y0 + (u / 600) * uy + (v / 600) * L];
};
function weakPoint(c, wx, wy, i, t) {
  if (cube.hit > i) {
    c.fillStyle = '#060606';
    c.fillRect(wx - 30, wy - 30, 60, 60);
    return;
  }
  for (let k = 0; k < 8; k++) {
    c.fillStyle = k % 2 ? '#f2c14e' : '#111';
    c.fillRect(wx - 34 + k * 8.5, wy - 34, 8.5, 6);
    c.fillRect(wx - 34 + k * 8.5, wy + 28, 8.5, 6);
  }
  const p = 0.6 + 0.4 * Math.sin(t / 200 + i);
  c.fillStyle = `rgba(255,140,60,${0.5 * p})`;
  c.fillRect(wx - 30, wy - 28, 60, 56);
  c.fillStyle = `rgba(255,220,140,${p})`;
  c.fillRect(wx - 16, wy - 14, 32, 28);
  c.fillStyle = '#3a1a10';
  for (let k = 0; k < 4; k++) c.fillRect(wx - 16, wy - 12 + k * 7, 32, 2);
}
// a face of the cube, drawn into c in its own 600 × 600 space: panels, seams and blinking lights; the panelled face also
// has its stickers and, once the schematic has given them away, its weak points
const FACES = {
  dark: [GREEBLE_DARK, LIGHTS_DARK, '#121418'],
  top: [GREEBLE_TOP, LIGHTS_TOP, '#2b2f36'],
  hero: [GREEBLE, LIGHTS, '#1b1e23'],
};
function paintFace(c, k, t) {
  const [greeble, lights, fill] = FACES[k],
    blink = Math.floor(t / 500);
  c.fillStyle = fill;
  c.fillRect(0, 0, 600, 600);
  for (const [gx, gy, gw, gh, col] of greeble) {
    c.fillStyle = col;
    c.fillRect(gx, gy, gw, gh);
  }
  c.fillStyle = '#0d0e10';
  for (let i = 1; i < 6; i++) {
    c.fillRect(0, i * 100, 600, 2);
    c.fillRect(i * 100, 0, 2, 600);
  }
  for (const [lx, ly, col] of lights)
    if ((lx * 7 + ly + blink) % 9 > 1) {
      c.fillStyle = col;
      c.fillRect(lx, ly, 3, 3);
    }
  if (k !== 'hero') return;
  c.font = '600 15px monospace';
  STICKERS.forEach(([txt, bg, fg], i) => {
    const w = c.measureText(txt).width + 18;
    c.fillStyle = bg;
    c.fillRect(20 + i * 24, 480 + i * 34, w, 22);
    c.fillStyle = fg;
    c.fillText(txt, 29 + i * 24, 496 + i * 34);
  });
  if (cube.weak) WEAK.forEach(([wx, wy], i) => weakPoint(c, wx, wy, i, t));
}
// each face on screen: an origin and its two axes
function faces() {
  const { x0, y0, L, ux, uy } = geom();
  return {
    dark: { o: [x0 + ux, y0 + uy], a: [ux, -uy], b: [0, L] },
    top: { o: [x0, y0], a: [ux, uy], b: [ux, -uy] },
    hero: { o: [x0, y0], a: [ux, uy], b: [0, L] },
  };
}
const onto = (f, c = ctx) => c.transform(f.a[0] / 600, f.a[1] / 600, f.b[0] / 600, f.b[1] / 600, f.o[0], f.o[1]);
const faceAt = (f, u, v) => [f.o[0] + (f.a[0] * u + f.b[0] * v) / 600, f.o[1] + (f.a[1] * u + f.b[1] * v) / 600];

// ---------------------------------------------------------------- the cube coming apart
// A chain of explosions across its panelled face while it shudders, each leaving smoke where it went off; then it
// cloaks the way it did when it first turned up, flickering and tearing, and is gone as it slides back. It's drawn
// from its faces, painted once into textures when it starts.
const WRECK_FOR = 4.6, // seconds until it's gone
  CLOAK_AT = 1.8;
let wreck = null;
function startWreck(t) {
  const F = faces(),
    tex = {};
  for (const k of ['dark', 'top', 'hero']) {
    const c = document.createElement('canvas');
    c.width = c.height = 600;
    paintFace(c.getContext('2d'), k, t);
    tex[k] = c;
  }
  // the explosions: where on the panelled face, when, how big
  const booms = Array.from({ length: 10 }, (_, i) => ({
    u: rnd(40, 340),
    v: rnd(40, 560),
    at: i * 0.17 + rnd(-0.05, 0.05),
    r: rnd(33, 55),
  }));
  wreck = { F, tex, booms, smoke: [] };
}
const fireball = (x, y, r, k) => {
  const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(255,250,230,${1 - k})`);
  gr.addColorStop(0.35, `rgba(255,190,90,${0.9 * (1 - k)})`);
  gr.addColorStop(0.7, `rgba(255,90,60,${0.6 * (1 - k)})`);
  gr.addColorStop(1, 'rgba(255,60,60,0)');
  ctx.fillStyle = gr;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
};
// the whole cube from its textures, with something laid over each face (in its own space) if wanted
function wholeCube(over) {
  for (const k of ['dark', 'top', 'hero']) {
    ctx.save();
    onto(wreck.F[k]);
    ctx.drawImage(wreck.tex[k], 0, 0);
    if (over) over(k);
    ctx.restore();
  }
}
function drawWreck(age, dt) {
  const { F } = wreck,
    // shuddering under the explosions; then, cloaking, sliding back and flickering out
    k = Math.min(1, Math.max(0, (age - CLOAK_AT) / (WRECK_FOR - CLOAK_AT - 0.4))),
    dx = 70 * k + (age < CLOAK_AT ? rnd(-3, 3) : 0),
    dy = age < CLOAK_AT ? rnd(-3, 3) : 0,
    al = (1 - k) * (k > 0 && Math.random() < 0.35 ? 0.3 : 1),
    moved = ([x, y]) => [x + dx, y + dy];
  if (al > 0.01) {
    ctx.save();
    ctx.globalAlpha = al;
    ctx.translate(dx, dy);
    wholeCube();
    ctx.restore();
    // thin red tears across it, as when it first turned up
    if (k > 0 && Math.random() < 0.6) {
      const [x, y] = moved(F.hero.o);
      ctx.fillStyle = 'rgba(255,89,100,.3)';
      ctx.fillRect(x - 4, rnd(y, y + F.hero.b[1]), W - x + 4, rnd(1, 3));
    }
  }
  // the explosions, each leaving smoke behind where it went off
  for (const b of wreck.booms) {
    const q = (age - b.at) / 0.6;
    if (q <= 0 || q >= 1) continue;
    const [x, y] = moved(faceAt(F.hero, b.u, b.v));
    if (!b.fired) {
      b.fired = true;
      spark(x, y, Math.round(b.r / 4), FIRE, 160);
      wreck.smoke.push({ x, y, r: b.r * 0.5, life: rnd(2.5, 4), age: 0, vx: rnd(-15, 15), vy: rnd(-15, 5) });
    }
    fireball(x, y, b.r * (0.35 + 0.65 * q), q);
  }
  for (const p of wreck.smoke) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const k = p.age / p.life;
    if (k >= 1) continue;
    const r = p.r * (1 + k * 2),
      gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    gr.addColorStop(0, `rgba(60,58,60,${0.4 * (1 - k)})`);
    gr.addColorStop(1, 'rgba(60,58,60,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
  }
}
// behind everything, like the flare's sun
export function drawCube(t) {
  const C = CUBE[cube.state],
    dt = Math.min(0.05, (t - (cube.last || t)) / 1000);
  cube.last = t;
  const to = cube.state === 'hidden' ? W + 40 : cubeAt(cube.state);
  if (cube.x == null) cube.x = to;
  cube.x += (to - cube.x) * Math.min(1, dt * 1.5);
  cube.alpha += (C.a - cube.alpha) * Math.min(1, dt * 1.8);
  let al = cube.alpha;
  if (C.f) al *= 1 - C.f * 0.5 * (Math.sin(t * 0.023) * 0.5 + 0.5) * (Math.sin(t * 0.0031) > 0.3 ? 1 : 0.2);
  if (al <= 0.01 || cube.x > W + 40) return;
  const { x0, y0, L, ux, uy } = geom(),
    nx = x0 + ux, // the near corner's top
    ny = y0 + uy;
  // its red glow (dying away as it comes apart)
  const age = cube.dying ? (t - cube.dying) / 1000 : 0,
    glow = ctx.createRadialGradient(nx, ny + L * 0.4, 0, nx, ny + L * 0.4, W * 0.5);
  glow.addColorStop(0, `rgba(110,30,30,${0.35 * al * Math.max(0, 1 - age / WRECK_FOR)})`);
  glow.addColorStop(1, 'rgba(110,30,30,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  // coming apart
  if (cube.dying) {
    if (!wreck) startWreck(t);
    drawWreck(age, dt);
    if (age > WRECK_FOR) {
      cube.dying = 0;
      cube.alpha = 0;
      wreck = null;
      reveal('hidden');
    }
    return;
  }
  ctx.save();
  ctx.globalAlpha = al;
  const F = faces();
  for (const k of ['dark', 'top']) {
    ctx.save();
    onto(F[k]);
    paintFace(ctx, k, t);
    ctx.restore();
  }
  // the near edges catch a little light, so it reads as a solid
  ctx.strokeStyle = 'rgba(255,255,255,.08)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(nx, ny);
  ctx.lineTo(nx + ux, ny - uy);
  ctx.moveTo(nx, ny);
  ctx.lineTo(nx, ny + L);
  ctx.stroke();
  ctx.lineWidth = 1;
  // the panelled face, toward the Earth
  onto(F.hero);
  paintFace(ctx, 'hero', t);
  ctx.restore();
  // half cloaked: thin red tears across its visible edge now and then
  if (C.f > 0.3 && Math.random() < 0.3) {
    ctx.fillStyle = 'rgba(255,89,100,.25)';
    ctx.fillRect(x0 - 4, rnd(0, H), W - x0 + 4, rnd(1, 3));
  }
}

// ---------------------------------------------------------------- missiles, and wave 2's flagged satellites
// Each missile flies a curve from the cube to a satellite, re-aimed as the satellite moves, and weaves in its last
// stretch so it can't just be clicked where it's about to be. Click one to intercept it; one that arrives destroys its
// satellite.
const FLIGHT = [3500, 4500], // ms
  HIT_R = () => (PHONE.matches ? 28 : 18); // how near a click has to be
let missiles = [],
  sparks = [],
  intercepted = 0,
  flagged = new Set(), // wave 2: the satellites the uplink is talking to
  beam = false;
function fire(dur) {
  if (up().length - missiles.length <= RAMS) return; // always keep enough to ram it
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
// for the console: the arc's beat, where the missiles are, and how many have been stopped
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
// over the rings: wave 2's beams and flagged satellites, missile trails, glowing heads, red lock rings on their
// targets, and sparks
export function drawAliens(t) {
  const dt = Math.min(0.05, (t - (drawAliens.last || t)) / 1000);
  drawAliens.last = t;
  if (flagged.size) {
    const [bx, by] = onFace(16, 300);
    let i = 0;
    for (const s of flagged) {
      if (s.lost || s.sx == null) continue;
      if (beam && i++ % 6 === 0) {
        ctx.strokeStyle = `rgba(197,140,255,${0.12 + 0.1 * Math.sin(t / 250 + i)})`;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(s.sx, s.sy);
        ctx.stroke();
      }
      ctx.fillStyle = Math.floor(t / 330 + s.id) % 2 ? '#c58cff' : '#ff5964';
      ctx.fillRect(s.sx - 1.5, s.sy - 1.5, 3, 3);
    }
  }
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
  drawRamSat(t);
}

// ---------------------------------------------------------------- wave 3's zoom into the ram run and back
// Clicking the ticket: the satellite nearest the ship gets a blinking lock, the camera zooms in on it until it sits
// where the ram run's satellite sits (and looks like it: gold body, blue panels), and the ram run opens in a circle from
// it (aliensui.js). When the last weak point goes, the ram run closes in a circle onto the ship, and the camera pulls
// back from it as it comes apart.
const RAM_SAT = [0.5, 0.747], // where the ram run's satellite and ship sit, as fractions of the screen
  RAM_SHIP = [0.52, 0.4],
  RAM_ZOOM = 40;
let ramSat = null,
  lockAt = 0;
function drawRamSat(t) {
  const s = ramSat;
  if (!s || s.sx == null) return;
  const x = s.sx,
    y = s.sy,
    z = camera.z;
  ctx.fillStyle = '#2e4c94';
  ctx.fillRect(x - 6, y - 0.6, 12, 1.2);
  ctx.fillStyle = '#9aa0aa';
  ctx.fillRect(x - 2, y - 0.3, 4, 0.6);
  ctx.fillStyle = '#e8bb4a';
  ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  ctx.fillStyle = '#7fd0ff';
  ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
  if (t - lockAt > 1600) return;
  // the lock, the same size on screen however far in we are
  const r = 14 / z,
    on = Math.floor((t - lockAt) / 180) % 2 === 0;
  ctx.strokeStyle = on ? '#ff5964' : 'rgba(255,89,100,.45)';
  ctx.lineWidth = 2 / z;
  for (const [a, b] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x + a * r, y + b * r * 0.5);
    ctx.lineTo(x + a * r, y + b * r);
    ctx.lineTo(x + a * r * 0.5, y + b * r);
    ctx.stroke();
  }
  ctx.lineWidth = 1;
  ctx.fillStyle = '#ff5964';
  ctx.font = `600 ${13 / z}px ${getComputedStyle(document.body).getPropertyValue('--font-ui')}`;
  ctx.fillText(`SAT ${String(s.id).padStart(3, '0')}`, x + 20 / z, y - 14 / z);
}
const look = (P, S, z) => Object.assign(camera, { z, tx: S[0] - P[0] * z, ty: S[1] - P[1] * z });
const tween = (ms, f) =>
  new Promise(r => {
    const t0 = performance.now(),
      step = () => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        f(k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
        if (k < 1) requestAnimationFrame(step);
        else r();
      };
    step();
  });
// in on the locked satellite, carrying it to where the ram run's sits
function zoomIn() {
  const s = ramSat,
    from = [s.sx, s.sy],
    to = [W * RAM_SAT[0], H * RAM_SAT[1]];
  return tween(1700, k =>
    look([s.sx, s.sy], [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k], Math.exp(Math.log(RAM_ZOOM) * k)),
  );
}
// under the closing ram run: in close on the ship, which is coming apart; then back out
let shipAt = null;
function atShip() {
  ramSat = null;
  cube.hit = WEAK.length;
  cube.dying = performance.now();
  shipAt = onFace(300, 330);
  look(shipAt, [W * RAM_SHIP[0], H * RAM_SHIP[1]], 2);
}
function zoomOut() {
  const P = shipAt,
    S0 = [W * RAM_SHIP[0], H * RAM_SHIP[1]];
  return tween(1800, k => look(P, [S0[0] + (P[0] - S0[0]) * k, S0[1] + (P[1] - S0[1]) * k], Math.exp(Math.log(2) * (1 - k)))).then(() =>
    look([0, 0], [0, 0], 1),
  );
}

// ---------------------------------------------------------------- the arc
const JOHN_WARN = [
    { s: 'Sergeant John G here.' },
    { s: 'SETI just called me. SETI never calls me!' },
    { s: 'Their deep space probes have spotted something coming through the Oort cloud.' },
    { s: "Whatever you've been poking at out there, it's coming to poke back." },
    { s: 'Get your birds ready. NOW!', loud: true },
  ],
  JOHN_BACK = [{ s: 'Sergeant John G here.' }, { s: "They're still up there. Get your birds ready." }],
  JOHN_WIN = [
    { s: 'Sergeant John G here.' },
    { s: 'I just watched that thing come apart on six screens.' },
    { s: 'You threw your own satellites at it. That takes guts.' },
    { s: 'Earth owes you one, folks. HOO-RAH!', loud: true },
  ],
  VIDEO = [
    "So. You've been spying on us.",
    'We saw you reading our air.',
    'Last time we checked, you were apes playing in the dirt.',
    'Now you poke at the stars.',
    'We should have destroyed you long ago.',
  ];
let gen = 0,
  beat = null;
export const arcBeat = () => beat;
// a test run goes twice as fast through the waits (SUDO's lines still get their full time)
const wait = ms => sleep(ms * (isTesting() ? 0.5 : 1));
const lostCount = () => satellites.filter(s => s.lost).length;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : word === word.toUpperCase() ? 'S' : 's'}`;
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
// a missile wave's ticket counts what's in the air
function countMissiles(ev) {
  return setInterval(() => {
    const n = missiles.length;
    if (n) ev.body = `${plural(n, 'missile')} inbound · click them to intercept`;
  }, 300);
}
const BEATS = {
  async hints() {
    if (!isTesting()) saveArc('hints');
    storyNews('LATEST', 'latest', 'Amateur astronomers report an object near GEO moving against traffic.');
    await wait(20000);
    reveal('shimmer');
    storySay("Odd. Something's sitting just past the edge of the screen. It isn't in any catalogue.", 8000);
    await wait(30000);
    storyNews('LATEST', 'latest', 'A telescope in Chile picks up a signal. Staff blame the microwave.');
    await wait(25000);
    storyNews('SHAREHOLDERS', 'holders', 'Is that... a cube?');
    await wait(15000);
  },
  async call(live) {
    if (!(await clearForWave(live))) return;
    await callJohn(JOHN_WARN);
    await wait(20000);
  },
  async hack(live) {
    if (!(await clearForWave(live))) return;
    setEventIncoming(true); // nothing new arrives while they have the controls
    state.arcFocus = true; // and the science requests go away, until wave 1's over: one thing to watch
    // each of SUDO's lines gets its full time on screen before the next thing happens
    setTimeout(() => storyGlitch(true), 1500);
    // it stays up to be read, then breaks up as they get in
    await storySay("Incoming file on the ops computer. I didn't ask for a fil—", 6000, { cut: true, corrupt: true });
    // their lines stay up a good while: time to read them and take them in
    await storySay('Hello, little operators.', 5500, { hacked: true });
    await storySay('We left you something.', 5500, { hacked: true });
    // the ops computer opens by itself
    state.selected = null;
    state.highlighted = [];
    // (not in fleet mode, whose status line would be rewritten every second)
    panel.classList.remove('fleet');
    panel.classList.add('open');
    document.getElementById('satName').textContent = 'OPS COMPUTER · INBOX';
    document.getElementById('status').className = 'status degraded';
    document.getElementById('status').textContent = 'STATUS: 1 NEW FILE · SENDER UNKNOWN';
    document.getElementById('log').textContent = '';
    await termInbox();
    await sleep(600);
    await transmission(VIDEO);
    panel.classList.remove('open');
    await storySay('Prepare for invasion.', 9000, { hacked: true });
    storyGlitch(false);
    setEventIncoming(false);
    storySay("I'm back. They were in my systems. And that thing at the edge just moved. Brace!", 7000);
    if (!isTesting()) saveArc('wave1');
    await wait(8000);
  },
  async wave1(live) {
    if (!(await clearForWave(live))) return;
    reveal('sliver');
    const before = lostCount();
    intercepted = 0;
    startEvent('aliens', [], { title: '??? · HOSTILE CRAFT IN ORBIT', body: 'Missiles inbound · click them to intercept' });
    storySay('Click the missiles before they reach the satellites!', 5000);
    storyNews('LATEST', 'latest', 'Unidentified craft firing on satellites in low Earth orbit.');
    const ev = activeEvent,
      count = countMissiles(ev);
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
    ev.log = `HOSTILE CRAFT HOLDING FIRE · ${lost ? `${plural(lost, 'SATELLITE')} LOST` : 'ALL SATELLITES HELD'}`;
    ev.hint = `${plural(intercepted, 'missile')} intercepted · it has pulled back, for now`;
    ev.quiet = true; // no result ticket: SUDO's "It's stopped firing" says it
    resolveEvent(new Set());
    state.arcFocus = false;
    reveal('shimmer');
    if (!isTesting()) saveArc('wave2');
  },
  async break1() {
    storyNews('LATEST', 'latest', 'Insurers add an "alien activity" clause to satellite policies.');
    storySay("It's stopped firing. For now. If we have the credits, now's the time to replace what we lost.", 8000);
    await wait(40000);
    storyNews('MILITARY COMMS', 'military', 'Sergeant John G here. Keep those birds in the air!');
    await wait(50000);
    storyNews('SHAREHOLDERS', 'holders', 'Whatever that was, put it in the quarterly report.');
    await wait(rnd(30000, 90000));
  },
  async wave2(live) {
    if (!(await clearForWave(live))) return;
    state.arcFocus = true; // the science requests stay away from here to the end: break 2 is for the news
    reveal('peek');
    const n = Math.min(ARMED, Math.max(0, up().length - RAMS));
    flagged = new Set(shuffle(up().filter(s => !s.anomaly)).slice(0, n));
    beam = true;
    startEvent('aliens', [], {
      title: '??? · SELF-DESTRUCT ORDER',
      body: `${plural(flagged.size, 'satellite')} set to blow · crack the aliens' login to stop it`,
    });
    const ev = activeEvent;
    storyNews('LATEST', 'latest', 'Satellites seen blinking out of sync over three continents.');
    await storySay(
      `That video left a backdoor in me. They're using it to send a self-destruct order to ${flagged.size} of our satellites.`,
      4500,
    );
    if (!live()) return;
    const how = await counterHack(flagged.size);
    beam = false;
    if (!live() || activeEvent !== ev) return;
    const doomed = [...flagged].filter(s => !s.lost);
    if (how === 'lost')
      doomed.forEach((s, i) =>
        setTimeout(() => {
          s.lost = true;
          updateNetwork();
        }, i * 12),
      );
    flagged = new Set();
    cube.weak = true;
    ev.log = how === 'won' ? 'ORDER CANCELLED · SCHEMATIC COPIED' : `SELF-DESTRUCT · ${plural(doomed.length, 'SATELLITE')} LOST`;
    ev.hint = how === 'won' ? 'their ship has 4 weak points' : 'SUDO copied their files first: 4 weak points';
    ev.quiet = true; // no result ticket: the counter-hack window and SUDO have said it
    resolveEvent(new Set());
    reveal('sliver');
    if (!isTesting()) saveArc('wave3');
  },
  async break2() {
    await wait(9000);
    storyNews('LATEST', 'latest', 'Leaked schematic shows vents straight to the core. Engineers call it "a nice plot device".');
    storySay(
      "Four weak points, vents straight to its core. We don't have missiles that can reach them. We'll have to fly our satellites in.",
      9000,
    );
    await wait(90000);
    storyNews('SHAREHOLDERS', 'holders', "Wait, you're going to crash them into WHAT?");
    await wait(rnd(30000, 90000));
  },
  async wave3(live) {
    if (!(await clearForWave(live))) return;
    state.arcFocus = true;
    cube.weak = true;
    reveal('full');
    intercepted = 0;
    const before = lostCount();
    startEvent('aliens', [], { title: '??? · MOTHERSHIP IN ORBIT', body: 'Heavy fire inbound · click the missiles to intercept' });
    const ev = activeEvent,
      count = countMissiles(ev);
    storySay('Here it comes. Keep them off us, then we go for those weak points.', 6000);
    await salvos(
      [
        [3000, 6],
        [5500, 7],
        [5500, 8],
      ],
      live,
    );
    clearInterval(count);
    if (!live() || activeEvent !== ev) return;
    // its turrets reloading: the window to ram it, opened from the ticket (or straight away after a while)
    ev.body = `Weak points exposed · click here to send ${RAMS} satellites in`;
    storySay(`Its turrets are reloading. Now! Click the ticket and send ${RAMS} satellites into those weak points.`, 12000);
    await new Promise(r => {
      ev.onOpen = r;
      setTimeout(r, 20000);
    });
    ev.onOpen = null;
    storyQuiet();
    // the first to go: the satellite nearest the ship
    const near = onFace(0, 300),
      first = up()
        .filter(s => !s.anomaly && s.sx != null)
        .reduce((a, s) => (Math.hypot(s.sx - near[0], s.sy - near[1]) < Math.hypot(a.sx - near[0], a.sy - near[1]) ? s : a));
    ramSat = first;
    lockAt = performance.now();
    const lostOnRun = await ramRun({ zoomIn, atShip, zoomOut });
    if (!live() || activeEvent !== ev) return;
    // the ones flown in, and any shot down on the way, are gone
    [first, ...up().filter(s => !s.anomaly && s !== first)].slice(0, RAMS + lostOnRun).forEach(s => {
      s.lost = true;
      s.taken = true; // flown away, not blown up here: no burst on the rings
    });
    updateNetwork();
    const lost = lostCount() - before;
    ev.log = 'MOTHERSHIP DESTROYED · ALL FOUR WEAK POINTS';
    ev.hint = `${plural(lost, 'satellite')} lost · ${plural(intercepted, 'missile')} intercepted`;
    resolveEvent(new Set());
    if (!isTesting()) finishArc();
    storyNews('LATEST', 'latest', 'Mothership breaks up over low Earth orbit. Insurers quietly relieved.');
    await sleep(3500);
  },
  async win() {
    await callJohn(JOHN_WIN);
    storyNews('SHAREHOLDERS', 'holders', 'Record quarter. Thanks, aliens.');
  },
  async end() {
    const stats = [`${up().length} of 600 satellites still flying`, 'mothership destroyed · 4 of 4 weak points'];
    await ending([...stats, "the aliens won't be back"]);
    storySay("Back to work, then. The faults won't fix themselves.", 6000);
  },
};
const ORDER = Object.keys(BEATS);
async function runArc(from) {
  const my = ++gen,
    live = () => my === gen;
  state.arc = true;
  state.arcFocus = false;
  // picking up mid-arc on a new visit: a word from John G first, then a little while before the wave
  if (!isTesting() && ['wave1', 'wave2', 'wave3'].includes(from)) {
    if (!(await clearForWave(live))) return;
    reveal(from === 'wave1' ? 'shimmer' : 'sliver');
    cube.weak = from === 'wave3';
    await callJohn(JOHN_BACK);
    await wait(45000);
  }
  // jumping into a test run part way: the scene as it would be by then
  if (isTesting()) {
    const at = ORDER.indexOf(from);
    if (at > ORDER.indexOf('hints')) reveal('shimmer');
    cube.weak = at > ORDER.indexOf('wave2');
    if (cube.weak) reveal('sliver');
    if (at > ORDER.indexOf('wave3')) reveal('hidden');
  }
  for (const b of ORDER.slice(ORDER.indexOf(from))) {
    if (!live()) return;
    beat = b;
    await BEATS[b](live);
  }
  if (live()) {
    state.arc = false;
    state.arcFocus = false;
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
// The backdoor, for testing on dev or the live site: ?endgame starts the arc as soon as SUDO hands over, ?endgame=wave2
// from that beat; triggerEndgame('wave2') from the console starts it at once. Either way nothing is saved.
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
  state.arcFocus = false;
  ramSat = null;
  look([0, 0], [0, 0], 1);
  missiles = [];
  sparks = [];
  flagged = new Set();
  beam = false;
  Object.assign(cube, { weak: false, hit: 0, dying: 0 });
  wreck = null;
  reveal('hidden');
  storyQuiet();
  storyGlitch(false);
  setEventIncoming(false);
  if (activeEvent?.kind === 'aliens') resolveEvent(new Set());
}
