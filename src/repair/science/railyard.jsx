import { useEffect, useRef, useState } from 'react';
import { DOWNLINK_TIME, SCIENCE, blit, brackets, drawDownlink, hudText, report } from './common.js';
import { ScienceLayout, ScienceResult } from './layout.jsx';
import { BH, BW, ZOOM_TIME, drawZoom, makeBuffer, placeText } from './scenes.js';

// Railyard count: a freight yard seen from above, six short mixed trains on six tracks. The player taps every wagon
// loaded with the commodity asked for (coal, iron ore, copper or plutonium flasks, picked when the request opens) among
// empties of the same kind and other cargo, then downlinks. One train pulls out partway through and another pulls in,
// so a wagon left too long can roll out of the frame. The count goes out as a report for commodity traders.
// No timer; a wrong count costs nothing.
const SCALE = 4,
  L = 10, // a wagon's length in scene pixels (about 15 m)
  LOCO = 14,
  GAP = 1,
  TRACKS = [20, 37, 54, 71, 88, 105];
const PARAMS = new URLSearchParams(location.search),
  SKIP = PARAMS.has('dive') ? 1.25 : 0;
const earth = new Image();
earth.src = '600_earth_assets/earth.png';

const hash = (a, b, s) => {
  let n = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 982451653);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1)),
  pick = a => a[ri(0, a.length - 1)];
const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = ri(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const plural = (n, [one, many]) => `${n} ${n === 1 ? one : many}`;
const BOX = [
  [46, 92, 160],
  [170, 56, 44],
  [214, 214, 206],
  [120, 124, 128],
  [36, 60, 110],
];

// what's in the yard: about ten loaded wagons of the commodity spread across six short trains, the rest empties of the
// same kind and other cargo. Plutonium flasks run on their own short trains, an engine at each end.
function compose(kind) {
  const W = (k, loaded = true, extra = {}) => ({ kind: k, loaded, seed: ri(1, 1e6), ...extra }),
    box = () => W('box', true, { c: pick(BOX) }),
    loco = { loco: true };
  if (kind === 'plut') {
    const flasks = (n, empty) => [loco, ...Array.from({ length: n }, (_, i) => W('plut', i < n - empty)), loco],
      plain = (n, make) => [...Array.from({ length: n }, make), loco];
    return [
      { cars: flasks(3, 0) },
      { cars: flasks(3, 1) },
      { cars: plain(7, () => W('coal')) },
      { cars: plain(8, box), departs: true },
      { cars: plain(7, () => W('tank')) },
      { cars: flasks(2, 0), arrives: true },
    ];
  }
  const other = kind === 'coal' ? 'iron' : 'coal',
    empty = () => (kind === 'copper' ? W('flat', false) : W(kind, false)),
    others =
      kind === 'copper'
        ? [empty, empty, box, () => W('tank'), () => W('coal'), () => W('covered')]
        : [empty, empty, empty, () => W(other), () => W(other, false), () => W(kind === 'coal' ? 'oil' : 'tank'), () => W('covered'), box];
  const sizes = Array.from({ length: 6 }, () => ri(5, 8)),
    share = Array(6).fill(0);
  for (let n = ri(9, 11), i = 0; i < n; i++) {
    const k = ri(0, 5);
    if (share[k] < sizes[k] - 1) share[k]++;
    else i--;
  }
  return sizes.map((n, i) => ({
    cars: [...shuffle([...Array.from({ length: share[i] }, () => W(kind)), ...Array.from({ length: n - share[i] }, () => pick(others)())]), loco],
    departs: i === 2,
    arrives: i === 5,
  }));
}

function makeYard(kind) {
  const B = makeBuffer(),
    { fb, base, put, setBase } = B;
  // the ground: dusty earth, a service road, six tracks with crossovers, a shed, trees and a stockpile
  for (let y = 0; y < BH; y++)
    for (let x = 0; x < BW; x++) {
      const k = 0.88 + hash(x, y, 7) * 0.16 + hash(x >> 3, y >> 3, 3) * 0.06;
      setBase(x, y, [118 * k, 106 * k, 82 * k]);
    }
  for (let y = 3; y <= 9; y++) for (let x = 0; x < BW; x++) setBase(x, y, y === 6 && x % 8 < 4 ? [150, 146, 130] : [64 + hash(x, y, 1) * 8, 64, 62]);
  const track = (x, y) => {
    for (let dy = -3; dy <= 3; dy++) setBase(x, y + dy, [92 + hash(x, y + dy, 2) * 18, 88 + hash(x, y + dy, 2) * 16, 82]);
    if (x % 3 === 0) for (let dy = -3; dy <= 3; dy++) setBase(x, y + dy, [74, 58, 42]);
    setBase(x, y - 2, [176, 176, 170]);
    setBase(x, y + 2, [176, 176, 170]);
  };
  TRACKS.forEach(y => {
    for (let x = 0; x < BW; x++) track(x, y);
  });
  const cross = (x0, ya, yb) => {
    for (let i = 0; i <= yb - ya; i++) for (let w = 0; w < 2; w++) track(x0 + i + w, ya + i);
  };
  cross(4, TRACKS[0], TRACKS[1]);
  cross(4, TRACKS[2], TRACKS[3]);
  cross(4, TRACKS[4], TRACKS[5]);
  cross(214, TRACKS[1], TRACKS[2]);
  cross(214, TRACKS[3], TRACKS[4]);
  for (let y = 116; y <= 142; y++) for (let x = 10; x <= 70; x++) setBase(x, y, x % 3 === 0 ? [150, 154, 156] : [176, 180, 182]);
  for (let x = 10; x <= 70; x++) setBase(x, 143, [70, 66, 58]);
  // the stockpile is whatever bulk this yard handles; copper and flask yards have a second shed
  if (kind === 'coal' || kind === 'iron') {
    const pile = kind === 'coal' ? [[18, 18, 20], [50, 50, 54]] : [[92, 40, 28], [126, 60, 42]];
    for (let y = 114; y < BH; y++)
      for (let x = 140; x < 232; x++) {
        const dx = (x - 186) / 44,
          dy = (y - 134) / 16,
          r = dx * dx + dy * dy;
        if (r < 1) setBase(x, y, hash(x, y, 9) < 0.15 ? pile[1] : pile[0].map(v => v + (1 - r) * 16));
      }
  } else for (let y = 118; y <= 144; y++) for (let x = 156; x <= 226; x++) setBase(x, y, y % 3 === 0 ? [118, 112, 104] : [140, 134, 126]);
  for (let i = 0; i < 14; i++) {
    const tx = ri(80, 132),
      ty = ri(118, 146);
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 5) setBase(tx + dx, ty + dy, dx + dy < 0 ? [92, 104, 56] : [58, 70, 38]);
  }

  const tracks = shuffle(TRACKS.slice()),
    lenOf = c => (c.loco ? LOCO : L);
  const trains = compose(kind).map((tr, i) => {
    const len = tr.cars.reduce((s, c) => s + lenOf(c) + GAP, -GAP),
      x = tr.arrives ? -len - 20 : ri(26, Math.max(26, 214 - len));
    return { ...tr, y: tracks[i], x, len, stopAt: tr.arrives ? ri(26, 214 - len) : null, v: tr.arrives ? 9 : 0, go: tr.departs ? 4 + Math.random() * 5 : null };
  });
  // every wagon with where it is right now
  const cars = () => {
    const out = [];
    trains.forEach(tr => {
      let x = Math.round(tr.x);
      tr.cars.forEach(c => {
        out.push({ c, x, y: tr.y, len: lenOf(c) });
        x += lenOf(c) + GAP;
      });
    });
    return out;
  };

  const rect = (x, y, w, h, c, a) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c, a);
  };
  const heap = (x, y, s, fill, lump, hi) => {
    rect(x + 1, y - 2, L - 2, 5, fill);
    for (let i = 1; i < L - 1; i++)
      for (let j = -2; j <= 2; j++) {
        const h = hash(i * 7, j, s);
        if (h < 0.28) put(x + i, y + j, lump);
        else if (j === -1 && h > 0.8) put(x + i, y + j, hi);
      }
  };
  function drawCar({ c, x, y, len }) {
    rect(x + 1, y + 4, len, 1, [20, 16, 10], 0.45);
    if (c.loco) {
      rect(x, y - 3, LOCO, 7, [212, 160, 40]);
      rect(x + 3, y - 1, 7, 3, [70, 70, 72]);
      for (let i = 3; i < 10; i += 2) rect(x + i, y - 1, 1, 3, [110, 110, 112]);
      rect(x + LOCO - 2, y - 2, 2, 5, [30, 42, 52]);
      rect(x, y - 3, LOCO, 1, [240, 200, 90]);
      return;
    }
    rect(x, y - 3, L, 7, [46, 44, 42]);
    const k = c.kind;
    if (k === 'coal' || k === 'iron') {
      if (c.loaded)
        k === 'coal'
          ? heap(x, y, c.seed, [20, 20, 23], [52, 52, 56], [72, 72, 76])
          : heap(x, y, c.seed, [104, 44, 32], [132, 62, 44], [150, 78, 56]); // hematite: a dark rusty red-brown
      else {
        rect(x + 1, y - 2, L - 2, 5, k === 'coal' ? [58, 54, 50] : [64, 42, 36]);
        for (let i = 3; i < L - 1; i += 3) rect(x + i, y - 2, 1, 5, k === 'coal' ? [96, 92, 86] : [96, 70, 58]);
      }
    } else if (k === 'copper' || k === 'plut' || k === 'flat') {
      rect(x, y - 3, L, 7, [90, 79, 69]);
      for (let i = 0; i < L; i += 3) {
        put(x + i, y - 3, [60, 54, 48]);
        put(x + i, y + 3, [60, 54, 48]);
      }
      if (k === 'copper' && c.loaded)
        for (let b = 0; b < 3; b++) {
          rect(x + 1 + b * 3, y - 2, 2, 5, [196, 110, 60]);
          rect(x + 1 + b * 3, y - 2, 2, 1, [232, 152, 92]);
        }
      if (k === 'plut' && c.loaded) {
        rect(x + 1, y - 2, L - 2, 5, [72, 196, 114]);
        for (let i = 2; i < L - 2; i += 2) rect(x + i, y - 2, 1, 5, [38, 132, 72]);
        rect(x + 1, y - 1, L - 2, 1, [140, 236, 170]);
      } else if (k === 'plut') {
        rect(x + 2, y - 2, 1, 5, [40, 38, 36]);
        rect(x + L - 3, y - 2, 1, 5, [40, 38, 36]);
      }
    } else if (k === 'box') {
      rect(x, y - 3, L, 7, c.c);
      rect(x, y - 3, L, 1, c.c.map(v => Math.min(255, v + 30)));
      for (let i = 2; i < L; i += 2) rect(x + i, y - 2, 1, 5, c.c.map(v => v * 0.8));
    } else if (k === 'tank' || k === 'oil') {
      const body = k === 'oil' ? [34, 34, 38] : [214, 214, 206];
      rect(x + 1, y - 2, L - 2, 5, body);
      rect(x, y - 1, L, 3, body);
      rect(x + 1, y - 1, L - 2, 1, k === 'oil' ? [96, 96, 104] : [244, 244, 238]);
      rect(x + 4, y, 2, 1, k === 'oil' ? [70, 70, 76] : [150, 150, 146]);
    } else if (k === 'covered') {
      rect(x, y - 3, L, 7, [154, 154, 150]);
      for (let i = 2; i < L - 1; i += 3) rect(x + i, y - 1, 2, 3, [110, 110, 106]);
    }
    put(x + L, y, [30, 30, 30]); // the coupler
  }

  return {
    ...B,
    trains,
    cars,
    isTarget: c => c.kind === kind && c.loaded,
    // trains move only while the player is looking: one pulls in and stops, another pulls out, slowly
    step(dt, t) {
      trains.forEach(tr => {
        if (tr.arrives && tr.stopAt != null) {
          const left = tr.stopAt - tr.x;
          tr.v = Math.max(0, Math.min(9, left * 0.25));
          tr.x += tr.v * dt;
          if (left < 0.2) {
            tr.x = tr.stopAt;
            tr.stopAt = null;
          }
        }
        if (tr.go != null && t > tr.go) {
          tr.v = Math.min(5, tr.v + 0.3 * dt);
          tr.x += tr.v * dt;
        }
      });
    },
    frame() {
      fb.set(base);
      cars().forEach(drawCar);
    },
  };
}

export function Railyard() {
  const yard = SCIENCE.railyard;
  const [kind] = useState(() => (yard.kinds[PARAMS.get('biome')] ? PARAMS.get('biome') : pick(Object.keys(yard.kinds))));
  const info = { ...yard, ...yard.kinds[kind] };
  const [coords] = useState(() => (PARAMS.has('lat') ? placeText(+PARAMS.get('lat'), +PARAMS.get('lon')) : info.coords()));
  const canvasRef = useRef(null);
  const [scene] = useState(() => makeYard(kind));
  const [phase, setPhase] = useState('zoom'); // zoom → look → downlink → done
  const [tagged, setTagged] = useState(() => new Set());
  const [result, setResult] = useState(null);
  const hover = useRef(null);
  const live = useRef({});
  live.current = { phase, tagged, result };
  const sentAt = useRef(0);

  useEffect(() => {
    const ctx = canvasRef.current.getContext('2d'),
      buf = document.createElement('canvas');
    buf.width = BW;
    buf.height = BH;
    const t0 = performance.now() / 1000 - SKIP;
    let raf,
      last = t0 + SKIP,
      lookStart = null,
      reported = false;
    const bracket = (x, y, w, h, col, lw = 3) => {
      const a = 7;
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (const [cx, cy, sx, sy] of [
        [x, y, 1, 1],
        [x + w, y, -1, 1],
        [x, y + h, 1, -1],
        [x + w, y + h, -1, -1],
      ]) {
        ctx.moveTo(cx, cy + sy * a);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + sx * a, cy);
      }
      ctx.stroke();
    };
    const loop = () => {
      const now = performance.now() / 1000,
        t = now - t0,
        dt = Math.min(0.1, now - last),
        { phase, tagged, result } = live.current;
      last = now;
      if (phase === 'zoom') {
        blit(ctx, buf, drawZoom(ctx, SCALE, earth, info.earthAt, scene, t));
        hudText(ctx, 'ACQUIRING · ' + coords, 'left', 'top');
        if (t >= ZOOM_TIME) setPhase('look');
      } else {
        if (phase === 'look') {
          lookStart ??= now;
          scene.step(dt, now - lookStart);
        }
        scene.frame();
        blit(ctx, buf, scene.img);
        scene.cars().forEach(o => {
          if (o.c.loco) return;
          const X = o.x * SCALE - 3,
            Y = (o.y - 4) * SCALE - 1,
            w = L * SCALE + 6,
            h = 9 * SCALE + 2;
          if (phase === 'done' && result) {
            // what you found (green), what you missed (red), and tags on the wrong wagon (red ×)
            const tg = tagged.has(o.c),
              target = result.targets.has(o.c);
            if (tg && target) bracket(X, Y, w, h, '#c9ff4d');
            else if (tg) {
              bracket(X, Y, w, h, '#ff5964');
              ctx.beginPath();
              ctx.moveTo(X + 12, Y + 10);
              ctx.lineTo(X + w - 12, Y + h - 10);
              ctx.moveTo(X + w - 12, Y + 10);
              ctx.lineTo(X + 12, Y + h - 10);
              ctx.stroke();
            } else if (target) bracket(X, Y, w, h, '#ff5964');
          } else if (tagged.has(o.c)) bracket(X, Y, w, h, 'rgba(85,182,255,.95)');
          else if (phase === 'look' && hover.current === o.c) bracket(X, Y, w, h, 'rgba(238,244,235,.5)', 2);
        });
        brackets(ctx);
        hudText(ctx, 'VISIBLE', 'left', 'top');
        hudText(ctx, coords, 'right', 'top');
        hudText(ctx, '1.5 m/px', 'left', 'bottom', 'rgba(201,255,77,.6)');
        if (phase === 'downlink') {
          const d = now - sentAt.current;
          drawDownlink(ctx, d);
          if (d >= DOWNLINK_TIME && !reported) {
            reported = true;
            report({ type: 'science-complete', kind: 'railyard', found: result.found, total: result.total, wrong: result.wrong });
            setPhase('done');
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [scene, info.earthAt, coords]);

  const carAt = e => {
    const r = e.currentTarget.getBoundingClientRect(),
      x = ((e.clientX - r.left) / r.width) * BW,
      y = ((e.clientY - r.top) / r.height) * BH,
      o = scene.cars().find(o => !o.c.loco && x >= o.x - 0.5 && x <= o.x + L + 0.5 && Math.abs(y - o.y) <= 4.5);
    return o ? o.c : null;
  };
  const tap = e => {
    if (phase !== 'look') return;
    const c = carAt(e);
    if (!c) return;
    // tapping a tagged wagon again untags it
    const next = new Set(tagged);
    next.has(c) ? next.delete(c) : next.add(c);
    setTagged(next);
  };
  const downlink = () => {
    // what was there to find: every loaded wagon of the commodity still in the frame, and any tagged before it left
    const inFrame = o => o.x + L > 0 && o.x < BW,
      targets = new Set(scene.cars().filter(o => scene.isTarget(o.c) && (inFrame(o) || tagged.has(o.c))).map(o => o.c)),
      found = [...tagged].filter(c => targets.has(c)).length,
      wrong = tagged.size - found;
    // the report goes out with whatever was tagged, mistakes and all, against last week's count
    const sent = tagged.size,
      lastWeek = Math.max(1, Math.round(targets.size * (0.7 + Math.random() * 0.6))),
      change = Math.round((sent / lastWeek - 1) * 100),
      trend = change > 0 ? `up ${change}% on last week` : change < 0 ? `down ${-change}% on last week` : 'the same as last week',
      line =
        kind === 'plut'
          ? `${plural(sent, ['plutonium flask', 'plutonium flasks'])} in the yard, ${trend}`
          : `${sent} wagon${sent === 1 ? '' : 's'} of ${info.commodity}, about ${(sent * info.tonnes).toLocaleString('en-GB')} t, ${trend}`;
    setResult({ targets, found, wrong, total: targets.size, line });
    hover.current = null;
    sentAt.current = performance.now() / 1000;
    setPhase('downlink');
  };
  const perfect = result && result.found === result.total && !result.wrong;

  return (
    <ScienceLayout
      info={info}
      view={
        <canvas
          ref={canvasRef}
          width={BW * SCALE}
          height={BH * SCALE}
          onPointerDown={tap}
          onPointerMove={e => (hover.current = phase === 'look' ? carAt(e) : null)}
          onPointerLeave={() => (hover.current = null)}
          style={{ cursor: phase === 'look' ? 'crosshair' : 'default', touchAction: 'none' }}
        />
      }
      right={
        phase === 'done' ? (
          <button className="action" onClick={() => report({ type: 'science-close' })}>
            DONE
          </button>
        ) : (
          <button className="action" disabled={phase !== 'look' || !tagged.size} onClick={downlink}>
            DOWNLINK
          </button>
        )
      }
      result={
        phase === 'done' && (
          <ScienceResult ok={perfect}>
            {info.uni} received your report ·{' '}
            {perfect ? `all ${plural(result.total, info.noun)} found` : `you found ${result.found} of ${plural(result.total, info.noun)}`}
            {result.wrong > 0 && ` · ${result.wrong} ${result.wrong === 1 ? 'tag was on the wrong wagon' : 'tags were on the wrong wagons'}`}
            {` · ${result.line}`}
          </ScienceResult>
        )
      }
    />
  );
}
