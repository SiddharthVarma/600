import { glyph } from '../glyphs.js';
import { john, webcam } from '../johng.js';

// The alien arc's screens (aliens.js runs them): John G's video calls, the aliens' transmission, wave 2's counter-hack,
// the ram run and the ending. Each returns a promise that settles when it's over. Copy is placeholder until approved.
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ASSETS = import.meta.env.BASE_URL;
const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
function el(cls, html = '') {
  const d = document.createElement('div');
  d.className = cls;
  d.innerHTML = html;
  document.body.appendChild(d);
  return d;
}
// type text into a node, a character every ms; resolves once it's all out
async function type(node, text, ms = 32) {
  for (let i = 1; i <= text.length; i++) {
    node.textContent = text.slice(0, i);
    await sleep(ms);
  }
}

// ---------------------------------------------------------------- John G's video call
// The call rises from the bottom right: a buzzing banner with his face and ANSWER (it picks up by itself after a few
// seconds), then the call window, the game still showing beside it. Each line types out; shouted lines (loud) flush him
// red and shake the window.
export async function callJohn(lines) {
  const ring = el(
    'jg-ring',
    '<canvas width="40" height="40"></canvas><div class="jg-who"><div class="jg-tag"><i></i>INCOMING VIDEO CALL · MILITARY COMMS</div>' +
      '<div class="jg-name">SGT. JOHN G</div></div><button class="jg-answer">ANSWER</button>',
  );
  const thumb = ring.querySelector('canvas').getContext('2d');
  thumb.translate(-60, -8);
  john(thumb);
  requestAnimationFrame(() => ring.classList.add('show'));
  await new Promise(r => {
    const go = () => {
      clearTimeout(auto);
      r();
    };
    const auto = setTimeout(go, 4500);
    ring.querySelector('.jg-answer').onclick = go;
  });
  ring.classList.remove('show');
  setTimeout(() => ring.remove(), 600);
  const call = el(
    'jg-call',
    '<div class="jg-bar"><span><i></i>MILITARY COMMS · SGT. JOHN G</span><span class="jg-clock">00:00</span></div>' +
      '<canvas width="160" height="100"></canvas><div class="jg-cap"></div>',
  );
  const cv = call.querySelector('canvas').getContext('2d'),
    cap = call.querySelector('.jg-cap'),
    clock = call.querySelector('.jg-clock'),
    t0 = performance.now();
  let talking = false,
    loud = false,
    red = 0,
    raf;
  const frame = t => {
    red += ((loud ? 1 : 0) - red) * 0.06;
    const mouth = !talking ? 0 : Math.floor(t / (loud ? 90 : 125)) % 2 ? (loud ? 2 : 1) : 0;
    john(cv, { mouth, red, blink: t % 3700 < 120, t, dy: talking ? Math.round(Math.sin(t / 110)) : 0 });
    webcam(cv);
    clock.textContent = `00:${String(Math.floor((t - t0) / 1000) % 60).padStart(2, '0')}`;
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  requestAnimationFrame(() => call.classList.add('show'));
  await sleep(700);
  for (const line of lines) {
    loud = !!line.loud;
    cap.classList.toggle('loud', loud);
    if (loud) {
      call.classList.remove('shake');
      void call.offsetWidth;
      call.classList.add('shake');
    }
    talking = true;
    await type(cap, line.s);
    talking = false;
    await sleep(loud ? 1400 : 1100);
  }
  cap.textContent = '';
  await sleep(400);
  call.classList.remove('show');
  await sleep(600);
  cancelAnimationFrame(raf);
  call.remove();
}

// ---------------------------------------------------------------- the transmission
// transmission.mp4, full screen: the alien in its lab (the approved frame), with a slow push in, jitter, scanlines,
// static, now and then a tear, and its mouth moving while it talks. Subtitles type out under it.
export async function transmission(lines) {
  const box = el(
    'tx',
    '<div class="tx-player"><div class="tx-bar"><span>▶ TRANSMISSION.MP4</span><span class="tx-time"></span></div>' +
      `<div class="tx-frame"><img src="${ASSETS}600_alien_assets/transmission.png" alt=""><canvas width="359" height="199"></canvas></div>` +
      '<div class="tx-sub"></div><div class="tx-prog"><i></i></div></div>',
  );
  const img = box.querySelector('img'),
    fx = box.querySelector('canvas'),
    g = fx.getContext('2d'),
    sub = box.querySelector('.tx-sub'),
    prog = box.querySelector('.tx-prog i'),
    time = box.querySelector('.tx-time'),
    t0 = performance.now();
  let talking = false,
    raf;
  const frame = t => {
    const s = Math.floor((t - t0) / 1000) % 20;
    time.textContent = `SOURCE: UNKNOWN · 00:${String(s).padStart(2, '0')} / 00:19`;
    img.style.transform = `scale(${1.02 + 0.02 * Math.sin(t / 3300)}) translateX(${Math.random() < 0.06 ? Math.random() * 8 - 4 : 0}px)`;
    g.clearRect(0, 0, fx.width, fx.height);
    // the mouth, over the painted line (half way across, 58.5% down the frame)
    if (talking) {
      g.fillStyle = '#1a1414';
      g.fillRect(fx.width * 0.487, fx.height * 0.585, fx.width * 0.032, Math.abs(Math.sin(t / 70)) * 3.2);
    }
    g.fillStyle = 'rgba(0,0,0,.16)';
    for (let y = 0; y < fx.height; y += 2) g.fillRect(0, y, fx.width, 1);
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,89,100' : '255,255,255'},${Math.random() * 0.12})`;
      g.fillRect(Math.random() * fx.width, Math.random() * fx.height, 1, 1);
    }
    if (Math.random() < 0.05) {
      g.fillStyle = 'rgba(255,89,100,.18)';
      g.fillRect(0, Math.random() * fx.height, fx.width, 1 + Math.random() * 3);
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  requestAnimationFrame(() => box.classList.add('show'));
  await sleep(600);
  for (const [i, line] of lines.entries()) {
    talking = true;
    await type(sub, `"${line}"`, 38);
    talking = false;
    prog.style.width = ((i + 1) / lines.length) * 100 + '%';
    await sleep(1100);
  }
  await sleep(500);
  box.classList.remove('show');
  await sleep(500);
  cancelAnimationFrame(raf);
  box.remove();
}

// ---------------------------------------------------------------- wave 2: the counter-hack
// Their self-destruct order is on its way to the armed satellites through the backdoor their video left in SUDO, and
// SUDO goes back out the same way into their ship's computer. First it dumps their memory: pieces of their cipher key
// (one of their symbols = one of our digits) flicker past in the scrolling junk; click them to save them to the key
// table. Then their admin login shows the password in their symbols: decode it with the key and type the code. A wrong
// code trips their alarm and their countdown jumps forward. SUDO talks the player through it from a strip along the
// bottom of the window. Resolves 'won' (the order is cancelled and SUDO copies their files: the schematic) or 'lost'
// (the countdown ran out; SUDO had copied the files already).
const HACK_TIME = 75, // seconds on their countdown
  WRONG_CODE = 8, // seconds a wrong code knocks off it
  DUMP_ROWS = 46,
  DUMP_ROW = 24, // px
  DUMP_SPEED = 34, // px per second
  KEY = 10, // key pieces in the dump: their symbol for every digit, 0–9
  SCHEMATIC_HOLD = 10000, // ms the window stays up with their whole schematic showing, to take it in
  GOT = ['Got it.', 'Another one.', 'Good. More.', 'Saved.', "Keep going, there's more in there."]; // SUDO, as pieces come in
// their symbol for one of our digits, 0–9
function symbol(d) {
  const im = new Image();
  im.src = glyph(4321 + d * 1543);
  return im;
}
// the window switches on like an old monitor: a bright red line across the middle stretches tall into the window, under
// flickering scanlines
const SWITCH_ON = 650; // ms
function switchOn(box) {
  const at = 'translate(-50%, -50%)',
    scan = document.createElement('div');
  box.classList.add('show');
  box.animate(
    [
      { transform: `${at} scale(0, .004)`, filter: 'brightness(4)' },
      { transform: `${at} scale(1, .004)`, filter: 'brightness(4)', offset: 0.35 },
      { transform: `${at} scale(1, 1.04)`, filter: 'brightness(1.8)', offset: 0.75 },
      { transform: `${at} scale(1, 1)`, filter: 'brightness(1)' },
    ],
    { duration: SWITCH_ON, easing: 'cubic-bezier(.2,.8,.2,1)' },
  );
  scan.className = 'ch-scan';
  box.append(scan);
  scan
    .animate([{ opacity: 1 }, { opacity: 0.6, offset: 0.3 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], {
      duration: SWITCH_ON * 1.4,
      easing: 'ease-out',
    })
    .finished.then(() => scan.remove());
}
export function counterHack(armed) {
  return new Promise(resolve => {
    const box = el(
      'ch',
      `<div class="ch-bar"><span><b>SUDO</b> → ??? · COUNTER-HACK · <span class="ch-armed">${armed} SATELLITES ARMED</span></span>` +
        '<span class="ch-count"><small>SELF-DESTRUCT IN</small><span class="ch-clock"></span></span></div>' +
        '<div class="ch-time"><i></i></div><div class="ch-cols"><div>' +
        '<div class="ch-lbl"><span class="ch-main">THEIR MEMORY · DUMPING</span></div><div class="ch-dump"><div class="ch-col"></div></div>' +
        '<div class="ch-login"><div class="ch-t">ADMIN LOGIN · PASSWORD</div><div class="ch-pw"></div><div class="ch-pad"></div></div></div>' +
        `<div><div class="ch-lbl"><span>THEIR CIPHER KEY</span><span class="ch-keyn">0/${KEY}</span></div><div class="ch-keys"></div>` +
        '<div class="ch-lbl"><span>THEIR FILES</span><span class="ch-pct">LOCKED</span></div><canvas width="280" height="220"></canvas>' +
        '</div></div><div class="ch-sudo"><b>SUDO</b><span class="ch-say"></span></div>',
    );
    const q = s => box.querySelector(s),
      canvas = q('canvas');
    switchOn(box);
    // the password: 4 different digits; the key pieces in the dump are all 10, at random rows among the junk
    const pass = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4),
      pieces = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
      pieceRows = shuffle(Array.from({ length: DUMP_ROWS - 14 }, (_, i) => i + 9))
        .slice(0, KEY)
        .sort((a, b) => a - b),
      found = [];
    let deadline = performance.now() + SWITCH_ON + HACK_TIME * 1000, // the clock starts once the window's on
      phase = 'dump',
      over = false,
      y = 300,
      last = null,
      raf = 0,
      entry = [],
      sayGen = 0,
      lastGot = null;
    // SUDO's lines, typed into the strip
    const say = async text => {
      const my = ++sayGen;
      for (let i = 1; i <= text.length; i++) {
        if (my !== sayGen) return;
        q('.ch-say').textContent = text.slice(0, i);
        await sleep(22);
      }
    };
    const drawKeys = () => {
      q('.ch-keys').replaceChildren(
        ...Array.from({ length: KEY }, (_, i) => {
          const k = document.createElement('div');
          k.className = 'ch-key' + (found[i] != null ? ' got' : '');
          if (found[i] != null) k.append(symbol(found[i]), `${found[i]}`);
          else k.textContent = '?';
          return k;
        }),
      );
      q('.ch-keyn').textContent = `${found.length}/${KEY}`;
    };
    // half 1: the dump, a column of rows that scrolls up through the box
    for (let i = 0; i < DUMP_ROWS; i++) {
      const row = document.createElement('div'),
        junk = n => {
          for (let k = 0; k < n; k++) row.append(symbol(Math.floor(Math.random() * 10)));
        },
        p = pieceRows.indexOf(i);
      row.className = 'ch-row';
      row.innerHTML = `<span class="ch-ad">0x${(0x7f3a00 + i * 16).toString(16).toUpperCase()}</span>`;
      if (p < 0) junk(14);
      else {
        const d = pieces[p],
          f = document.createElement('span');
        f.className = 'ch-frag';
        f.append(symbol(d), ` = ${d}`);
        junk(3);
        row.append(f);
        junk(3);
        f.onclick = () => {
          if (f.classList.contains('got') || over) return;
          f.classList.add('got');
          found.push(d);
          drawKeys();
          if (found.length === KEY) say("That's the full key. Their login's coming up.");
          else if (found.length === 1) say("That's a key. Keep them coming.");
          else {
            const lines = GOT.filter(l => l !== lastGot);
            say((lastGot = lines[Math.floor(Math.random() * lines.length)]));
          }
        };
      }
      q('.ch-col').append(row);
    }
    // half 2: their login, and a keypad
    const showLogin = () => {
      phase = 'login';
      box.classList.add('at-login');
      q('.ch-main').textContent = 'THEIR SYSTEM · LOGIN';
      q('.ch-pw').replaceChildren(
        ...pass.map(d => {
          const c = document.createElement('div');
          c.className = 'ch-c';
          c.append(symbol(d));
          c.insertAdjacentHTML('beforeend', '<div class="ch-d"></div>');
          return c;
        }),
      );
      q('.ch-pad').replaceChildren(
        ...[1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, '↵'].map(k => {
          const b = document.createElement('button');
          b.textContent = k;
          if (k === '↵') b.className = 'go';
          b.onclick = () => press(k);
          return b;
        }),
      );
      const missing = pass.filter(d => !found.includes(d)).length;
      say(
        missing
          ? `Got their login. The password's in their symbols. We're missing ${missing} of the key, so you'll have to guess.`
          : "Got their login. The password's in their symbols. Use the key.",
      );
    };
    const showEntry = () => box.querySelectorAll('.ch-d').forEach((s, i) => (s.textContent = entry[i] ?? ''));
    const press = k => {
      if (over) return;
      if (k === '↵') return check();
      if (k === '⌫') entry.pop();
      else if (entry.length < 4) entry.push(k);
      showEntry();
    };
    const check = () => {
      if (entry.length < 4) return;
      if (entry.join('') === pass.join('')) return win();
      deadline -= WRONG_CODE * 1000;
      box.classList.remove('shake');
      void box.offsetWidth;
      box.classList.add('shake');
      entry = [];
      showEntry();
      say('Wrong. That tripped their alarm. The countdown jumped.');
    };
    const close = (how, ms) =>
      setTimeout(() => {
        box.classList.remove('show');
        cancelAnimationFrame(raf);
        setTimeout(() => box.remove(), 400);
        resolve(how);
      }, ms);
    const win = async () => {
      over = true;
      q('.ch-armed').textContent = `ORDER CANCELLED · ${armed} SAFE`;
      await say("I'm in… I've reverted their kill order. Our satellites are safe.");
      await sleep(900);
      say(
        "I'm copying everything I can find from their memory dumps. Wait… that's their ship. Four weak points, vents straight to the core.",
      );
      for (let k = 0; k <= 20; k++) {
        schematic(canvas, k / 20, q('.ch-pct'));
        await sleep(160);
      }
      q('.ch-pct').textContent = '4 WEAK POINTS';
      close('won', SCHEMATIC_HOLD);
    };
    const lose = () => {
      over = true;
      q('.ch-armed').textContent = `ORDER EXECUTED · ${armed} LOST`;
      say("Too slow. We lost them. But I'd already copied their files.");
      schematic(canvas, 1, q('.ch-pct'));
      q('.ch-pct').textContent = '4 WEAK POINTS';
      close('lost', SCHEMATIC_HOLD);
    };
    const loop = t => {
      const dt = Math.min(0.05, (t - (last ?? t)) / 1000),
        left = Math.min(HACK_TIME, Math.max(0, (deadline - performance.now()) / 1000));
      last = t;
      if (!over) {
        const s = Math.ceil(left);
        q('.ch-clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        q('.ch-clock').classList.toggle('low', left < 15);
        q('.ch-time i').style.width = (left / HACK_TIME) * 100 + '%';
        if (left <= 0) lose();
      }
      if (phase === 'dump' && !over) {
        y -= DUMP_SPEED * dt;
        q('.ch-col').style.transform = `translateY(${y}px)`;
        // the dump's done once the whole key is saved, or the last piece has scrolled past
        if (found.length === KEY || y + pieceRows[KEY - 1] * DUMP_ROW < -DUMP_ROW) {
          phase = 'wait';
          setTimeout(showLogin, 900);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    drawKeys();
    schematic(canvas, 0, q('.ch-pct'));
    raf = requestAnimationFrame(loop);
    (async () => {
      await say('If they can get in through me, I can get out through them. Counter-hack started.');
      await sleep(600);
      say("I'm in their memory. They keep their cipher key in here. Grab every piece you see.");
    })();
  });
}
// their ship as a blueprint, more of it as it downloads (n, 0 to 1): the hull, turrets and core, vents, then the 4 weak
// points circled
export function schematic(c, n, pct) {
  const g = c.getContext('2d');
  if (pct) pct.textContent = n <= 0 ? 'LOCKED' : Math.round(n * 100) + '%';
  g.fillStyle = '#07121f';
  g.fillRect(0, 0, 280, 220);
  g.strokeStyle = 'rgba(85,182,255,.12)';
  g.lineWidth = 1;
  for (let i = 0; i < 280; i += 14) g.strokeRect(i, 0, 0, 220);
  for (let i = 0; i < 220; i += 14) g.strokeRect(0, i, 280, 0);
  g.strokeStyle = '#55b6ff';
  g.lineWidth = 1.5;
  g.font = '9px monospace';
  g.fillStyle = '#55b6ff';
  const P = [
    [70, 70],
    [170, 40],
    [230, 80],
    [130, 112],
    [70, 170],
    [130, 212],
    [230, 180],
  ];
  const line = (a, b) => {
    g.beginPath();
    g.moveTo(...P[a]);
    g.lineTo(...P[b]);
    g.stroke();
  };
  if (n > 0.15) {
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 4],
      [3, 5],
      [2, 6],
      [4, 5],
      [5, 6],
    ].forEach(([a, b]) => line(a, b));
    g.fillText('HULL', 12, 20);
  }
  if (n > 0.45) {
    g.fillText('TURRETS · 24', 12, 34);
    g.fillText('REACTOR CORE', 160, 210);
  }
  if (n > 0.7) {
    g.strokeStyle = 'rgba(85,182,255,.6)';
    for (let i = 1; i < 4; i++) {
      g.beginPath();
      g.moveTo(70, 70 + i * 25);
      g.lineTo(130, 112 + i * 25);
      g.stroke();
    }
    g.fillText('VENTS · 4', 12, 48);
  }
  if (n >= 1) {
    g.strokeStyle = g.fillStyle = '#ff5964';
    [
      [86, 108],
      [116, 128],
      [92, 158],
      [118, 178],
    ].forEach(([x, y], i) => {
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.stroke();
      g.fillText('WEAK ' + (i + 1), x + 11, y + 3);
    });
    g.fillText('VENTS OPEN TO THE CORE', 12, 62);
  }
  if (n < 1) {
    g.fillStyle = 'rgba(197,140,255,.5)';
    g.fillText('ENCRYPTED', 200, 20);
  }
}

// ---------------------------------------------------------------- wave 3: the ram run
// The chase-cam run (public/ramrun.html, seamless) full screen: fly 4 satellites into the cube's 4 weak points. The
// rest of the page steps aside, and the main screen's camera (aliens.js) does the way in and out: after a second's
// lock on the satellite, zoomIn carries the camera into it, and the ram run opens in a circle from where its own
// satellite sits; once all 4 are down, atShip puts the camera in close on the ship as the run closes in a circle onto
// it, and zoomOut pulls back. Resolves with how many satellites were lost on the way.
const RAM_SAT = '50% 74.7%',
  RAM_SHIP = '52% 40%';
const iris = (f, at, from, to, ms, easing) =>
  f.animate([{ clipPath: `circle(${from} at ${at})` }, { clipPath: `circle(${to} at ${at})` }], { duration: ms, easing, fill: 'forwards' })
    .finished;
export function ramRun({ zoomIn, atShip, zoomOut }) {
  return new Promise(resolve => {
    const f = document.createElement('iframe');
    f.className = 'ram-frame';
    f.src = `${ASSETS}ramrun.html?seamless`;
    f.title = 'Ram run';
    f.style.clipPath = `circle(0px at ${RAM_SAT})`;
    document.body.appendChild(f);
    document.body.classList.add('ram-zoom');
    const loaded = new Promise(r => f.addEventListener('load', r, { once: true }));
    (async () => {
      await sleep(1000);
      const zoom = zoomIn();
      await sleep(1150);
      await loaded;
      await iris(f, RAM_SAT, '0px', '150vmax', 650, 'cubic-bezier(.55,0,.85,.35)');
      await zoom;
      f.contentWindow.postMessage({ type: 'ram-go' }, '*');
      f.contentWindow.focus();
    })();
    const done = async e => {
      if (e.source !== f.contentWindow || e.data?.type !== 'ram-done') return;
      removeEventListener('message', done);
      atShip();
      await iris(f, RAM_SHIP, '150vmax', '0px', 700, 'cubic-bezier(.2,.6,.4,1)');
      f.remove();
      await zoomOut();
      document.body.classList.remove('ram-zoom');
      resolve(e.data.lost || 0);
    };
    addEventListener('message', done);
  });
}

// ---------------------------------------------------------------- the ending
// Earth Saved!, the satellites still flying, the credits and KEEP PLAYING (resolves when it's pressed)
export function ending(stats) {
  return new Promise(resolve => {
    const box = el(
      'end',
      '<div><h1>EARTH SAVED!</h1><div class="end-stats"></div><div class="end-credits">' +
        '<b>SIX HUNDRED</b><br>made by <b>Siddharth Varma</b><br>happy flying!</div>' +
        '<button class="end-keep">KEEP PLAYING</button></div>',
    );
    box.querySelector('.end-stats').innerHTML = stats.join('<br>');
    requestAnimationFrame(() => box.classList.add('show'));
    box.querySelector('.end-keep').onclick = () => {
      box.classList.remove('show');
      setTimeout(() => box.remove(), 700);
      resolve();
    };
  });
}
