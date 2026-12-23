import { useEffect, useRef, useState } from 'react';
import { LabLayout, Status } from '../shared/layout.jsx';
import { svgPoint } from '../shared/util.js';

// Orbit decay, seen side-on: the Earth's curve along the bottom, the sunk satellite low down, and its home orbit a row
// of satellites drifting across the top with a gap in it, its slot. Drag back from the satellite to aim the burn (an
// arrow shows where it will push and how hard) and let go to fire; it arcs up. Into the gap and it's back in its slot;
// into a neighbour, back down into the atmosphere or off the edge, and the next go starts afresh.
// Positions are in the view's own units (480 × 300, y down).
const W = 480,
  H = 300,
  REST = { x: 84, y: 196 }, // where the satellite sits
  EARTH = { x: W / 2, y: 1060, r: 800 }, // the Earth: its centre (far below the view) and radius
  BELT = 74, // the home orbit, at its highest (mid-view); it curves round the Earth, falling away to either side
  AIR = 238, // the top of the atmosphere, at its highest
  G = 154, // the Earth's pull, per second²
  K = 6.2, // pull → speed
  MAXP = 62, // the longest pull
  GRAB = 34, // how near the satellite a drag has to start
  SPACING = 72, // between satellites in the row
  BELT_V = 32, // the row's drift, per second
  GAP = 19, // either side of the slot's centre
  BUMP = 9, // closer than this to a neighbour is a hit
  STEPS = 4, // flight steps per frame
  RESET = 1.1, // seconds a miss stays up before the next go
  SETTLE = 1.4, // seconds riding in the slot before the repair completes
  FADE = 0.7, // seconds the streak behind it takes to fade
  BANDS = 7; // the streak is drawn in this many pieces, newest brightest and widest
const LIME = '#c9ff4d',
  RED = '#ff5964',
  ORANGE = '#ffb347',
  GREY = '#8d9a92';
const SAY = { bump: 'HIT A NEIGHBOUR', burn: 'TOO LOW · BURNED UP', lost: 'WHOOPS', caught: 'IN THE SLOT' };
// the home orbit at x: its height there, and its tilt (degrees) so things on it lie along it
const ORBIT_R = EARTH.y - BELT,
  beltY = x => EARTH.y - Math.sqrt(ORBIT_R ** 2 - (x - EARTH.x) ** 2),
  tilt = x => (Math.asin((x - EARTH.x) / ORBIT_R) * 180) / Math.PI;

// a little satellite: a body and two panels
function Sat({ x, y, fill, glow, scale = 1, rot = 0 }) {
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rot}) scale(${scale})`}
      style={glow ? { filter: `drop-shadow(0 0 5px ${fill})` } : undefined}
    >
      <rect x="-3" y="-3" width="6" height="6" fill={fill} />
      <rect x="-10" y="-1.5" width="6" height="3" fill={fill} opacity=".75" />
      <rect x="4" y="-1.5" width="6" height="3" fill={fill} opacity=".75" />
    </g>
  );
}

export function Orbit() {
  // the game runs in a ref, stepped every frame; the frame count only makes React redraw
  const g = useRef(null);
  if (!g.current)
    g.current = {
      phase: 'aim', // aim → fly → (missed → aim) | caught → done
      slot: 140 + Math.random() * 220, // the gap's centre
      sat: { ...REST },
      v: null,
      pull: null, // while aiming: from where the drag started to the pointer
      trail: [], // where it's been lately, for the streak: { x, y, at }
      clock: 0, // seconds since the game opened
      out: null, // how the go ended
      hit: null, // the neighbour hit, as its distance from the slot (the row moves)
      t: 0, // seconds in this phase
      fired: 0, // seconds left of the engine's flame
    };
  const s = g.current;
  const [, setFrame] = useState(0);
  const [stars] = useState(() =>
    Array.from({ length: 40 }, () => [Math.random() * W, Math.random() * 220, Math.random() < 0.2 ? 1.2 : 0.7]),
  );

  // the row, either side of the gap, as far as the view goes
  const neighbours = () => {
    const out = [];
    for (let k = -9; k <= 9; k++) if (k) out.push(s.slot + k * SPACING);
    return out.filter(x => x > -20 && x < W + 20);
  };
  function step(dt) {
    s.slot += BELT_V * dt;
    if (s.slot > W + 60) s.slot -= SPACING * 8;
    s.t += dt;
    s.clock += dt;
    s.fired = Math.max(0, s.fired - dt);
    s.trail = s.trail.filter(p => s.clock - p.at < FADE);
    if (s.phase === 'fly') {
      for (let i = 0; i < STEPS; i++) {
        const d = dt / STEPS;
        s.v.y += G * d;
        s.sat.x += s.v.x * d;
        s.sat.y += s.v.y * d;
        const hit = neighbours().find(x => Math.hypot(s.sat.x - x, s.sat.y - beltY(x)) < BUMP);
        let out = null;
        if (Math.abs(s.sat.y - beltY(s.sat.x)) < 7 && Math.abs(s.sat.x - s.slot) < GAP) out = 'caught';
        else if (hit != null) {
          out = 'bump';
          s.hit = hit - s.slot;
        } else if (s.sat.y > AIR && s.v.y > 0) out = 'burn';
        else if (s.sat.x > W + 10 || s.sat.x < -10) out = 'lost';
        if (out) {
          s.out = out;
          s.phase = out === 'caught' ? 'caught' : 'missed';
          s.t = 0;
          break;
        }
      }
      s.trail.push({ ...s.sat, at: s.clock });
    } else if (s.phase === 'missed' && s.t > RESET) {
      s.trail = [];
      s.sat = { ...REST };
      s.out = s.hit = null;
      s.phase = 'aim';
    } else if (s.phase === 'caught' || s.phase === 'done') {
      s.sat = { x: s.slot, y: beltY(s.slot) };
      if (s.phase === 'caught' && s.t > SETTLE) {
        s.phase = 'done';
        if (window.parent !== window) window.parent.postMessage({ type: 'repair-complete' }, '*');
      }
    }
  }
  useEffect(() => {
    // timed from the first frame's own timestamp: a frame's timestamp is when the frame began, which can be just before
    // performance.now() was read here, and a step backwards lit the engine's flame before any burn
    let raf, last;
    const loop = now => {
      if (last == null) last = now;
      step(Math.min(0.05, (now - last) / 1000));
      last = now;
      setFrame(n => (n + 1) % 1e6);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const down = e => {
    if (s.phase !== 'aim') return;
    const [x, y] = svgPoint(e);
    if (Math.hypot(x - REST.x, y - REST.y) > GRAB) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    s.grab = { x, y };
    s.pull = { x: 0, y: 0 };
  };
  const move = e => {
    if (!s.pull) return;
    const [x, y] = svgPoint(e);
    let px = x - s.grab.x,
      py = y - s.grab.y;
    const d = Math.hypot(px, py);
    if (d > MAXP) {
      px *= MAXP / d;
      py *= MAXP / d;
    }
    s.pull = { x: px, y: py };
  };
  const release = () => {
    if (!s.pull) return;
    const p = s.pull;
    s.pull = null;
    if (Math.hypot(p.x, p.y) < 6) return;
    s.v = { x: -p.x * K, y: -p.y * K };
    s.sat = { ...REST };
    s.trail = [{ ...REST, at: s.clock }];
    s.t = 0;
    s.fired = 0.35;
    s.phase = 'fly';
  };

  const caught = s.phase === 'caught' || s.phase === 'done';
  const pullLen = s.pull ? Math.hypot(s.pull.x, s.pull.y) : 0;
  // aiming: the drag (dotted), the burn's direction and size (the arrow), and the engine glowing at the back
  let aim = null;
  if (pullLen >= 6) {
    const ux = -s.pull.x / pullLen,
      uy = -s.pull.y / pullLen,
      L = 10 + pullLen * 1.1,
      tip = { x: REST.x + ux * L, y: REST.y + uy * L };
    aim = (
      <>
        <line
          x1={REST.x}
          y1={REST.y}
          x2={REST.x + s.pull.x}
          y2={REST.y + s.pull.y}
          stroke="#5c6b64"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
        <line x1={REST.x + ux * 8} y1={REST.y + uy * 8} x2={tip.x} y2={tip.y} stroke={LIME} strokeWidth="2" />
        <polygon
          points={`${tip.x + ux * 6},${tip.y + uy * 6} ${tip.x - uy * 4},${tip.y + ux * 4} ${tip.x + uy * 4},${tip.y - ux * 4}`}
          fill={LIME}
        />
        <circle cx={REST.x - ux * 7} cy={REST.y - uy * 7} r={2 + L / 18} fill={ORANGE} opacity={0.35 + L / 200} />
      </>
    );
  }
  // the streak: the recent path cut into pieces by age, each overlapping the next by a point so the line is unbroken,
  // older pieces fainter and thinner
  const streak = [];
  for (let b = 0; b < BANDS; b++) {
    const age = p => s.clock - p.at,
      from = s.trail.findIndex(p => age(p) < FADE * (1 - b / BANDS)),
      to = s.trail.findIndex(p => age(p) < FADE * (1 - (b + 1) / BANDS)),
      piece = s.trail.slice(from, to < 0 ? s.trail.length : to + 1),
      a = (b + 1) / BANDS;
    if (from >= 0 && piece.length > 1) streak.push({ points: piece.map(p => `${p.x},${p.y}`).join(' '), a });
  }
  const caption = s.out
    ? SAY[s.out]
    : s.phase === 'aim'
      ? s.pull
        ? 'LET GO TO FIRE'
        : 'DRAG BACK FROM THE SATELLITE TO AIM THE BURN'
      : '';

  const view = (
    <svg
      className="orbit-view"
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      height="100%"
      style={{ display: 'block', touchAction: 'none', cursor: s.phase === 'aim' ? (s.pull ? 'grabbing' : 'grab') : 'default' }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {stars.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill="#3d4743" />
      ))}
      {/* the Earth's curve, and the top of its atmosphere */}
      <circle cx={EARTH.x} cy={EARTH.y} r={EARTH.r} fill="#14264d" stroke="#3f6fd1" strokeWidth="2" />
      <circle cx={EARTH.x} cy={EARTH.y} r={EARTH.r + 22} fill="rgba(255,89,100,.06)" stroke={RED} strokeWidth="1" strokeDasharray="2 5" />
      <text x={W - 12} y="250" textAnchor="end" fontSize="8" fill={RED} opacity=".8">
        ATMOSPHERE
      </text>
      {/* the home orbit, round the Earth: the row, the one hit in red, and the gap */}
      <path
        d={`M 0 ${beltY(0)} A ${ORBIT_R} ${ORBIT_R} 0 0 1 ${W} ${beltY(W)}`}
        fill="none"
        stroke="#3b4540"
        strokeWidth="1.5"
        strokeDasharray="1 5"
      />
      <text x="10" y={beltY(10) - 10} fontSize="8" fill="#7f8c84" transform={`rotate(${tilt(10)} 10 ${beltY(10) - 10})`}>
        HOME ORBIT
      </text>
      {neighbours().map(x => (
        <Sat
          key={Math.round(x - s.slot)}
          x={x}
          y={beltY(x)}
          rot={tilt(x)}
          fill={s.out === 'bump' && Math.abs(x - s.slot - s.hit) < 1 ? RED : GREY}
        />
      ))}
      {!caught && (
        <g transform={`translate(${s.slot} ${beltY(s.slot)}) rotate(${tilt(s.slot)})`}>
          <line x1={-GAP} y1="-9" x2={-GAP} y2="9" stroke={LIME} strokeWidth="2" />
          <line x1={GAP} y1="-9" x2={GAP} y2="9" stroke={LIME} strokeWidth="2" />
          <text y="-14" textAnchor="middle" fontSize="8" fill={LIME}>
            SLOT
          </text>
        </g>
      )}
      {/* the streak behind it */}
      {streak.map(({ points, a }, i) => (
        <polyline
          key={i}
          points={points}
          fill="none"
          stroke={s.phase === 'missed' ? RED : LIME}
          strokeWidth={0.6 + 2.4 * a}
          strokeLinejoin="round"
          opacity={0.85 * a}
        />
      ))}
      {aim}
      {/* the burn as it's let go: a short flame behind it */}
      {s.fired > 0 && (
        <line
          x1={s.sat.x}
          y1={s.sat.y}
          x2={s.sat.x - s.v.x * 0.03}
          y2={s.sat.y - s.v.y * 0.03}
          stroke={ORANGE}
          strokeWidth={3 * (s.fired / 0.35) + 1}
          strokeLinecap="round"
          opacity=".9"
        />
      )}
      <Sat
        x={s.sat.x}
        y={s.sat.y}
        rot={caught ? tilt(s.sat.x) : 0}
        fill={s.phase === 'missed' ? RED : s.phase === 'aim' ? '#eef4eb' : LIME}
        glow={s.phase !== 'aim'}
        scale={1.15}
      />
      <text
        className="orbit-caption"
        x={W / 2}
        y="26"
        textAnchor="middle"
        fontSize="10"
        fill={s.phase === 'missed' ? RED : caught ? LIME : '#89948d'}
      >
        {caption}
      </text>
    </svg>
  );
  return (
    <LabLayout
      title="ORBITAL BURN"
      signal="ORBIT DECAYING · GET IT BACK IN ITS SLOT"
      view={view}
      boxed
      brief="Drag back from the satellite to aim, and let go to fire. Climb into the gap in the row above."
      about="Even in orbit there's a trace of air. It slowly drags satellites lower, so every so often they fire their thrusters to climb back up. Operators call it station-keeping."
      aboutLabel="About this fault"
      result={caught && <Status tone="ok">BACK IN ITS SLOT · ORBIT RAISED</Status>}
    />
  );
}
