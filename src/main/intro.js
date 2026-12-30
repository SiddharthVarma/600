import { spawnAnomaly } from './anomalies.js';
import { alertElFor, alertElForEvent } from './alerts.js';
import { H, W, ringProgress, satellites } from './constellation.js';
import { activeEvent } from './events/core.js';
import { glyph } from './glyphs.js';
import { groundOpen, groundReady, triggerGround } from './ground.js';
import { startPacing } from './pacing.js';
import { panel } from './panel.js';
import { pushScience, scienceWaiting, teaseOverdue } from './science.js';
import { state } from './state.js';

// SUDO, the satellite's sarcastic onboard computer, walks the player through their first fault: the ticket, its
// terminal, the repair, then the first science request and the first ground station incident. It watches what the player does rather than blocking anything;
// while it runs, random faults, science requests and celestial events wait, and the tutorial fault's countdown is
// frozen until its repair is open. It opens every visit (skip ends it); the corner "?" replays it.
const PHONE = matchMedia('(max-width: 600px) and (pointer: coarse)'),
  NUDGE_AFTER = 15000, // long enough to read, look around and work it out before SUDO points
  TYPE_SPEED = 45, // characters per second
  GROUND_AFTER = 3000, // the pause between closing the first science window and the first ground incident
  GROUND_SEEN = 'sixhundred.groundSeen',
  GROUND_LINE =
    'Satellites are useless without the ground stations they downlink with. One of ours just broke. Click GROUND ISSUE. Pay to fix it now, or that station goes offline and costs double to fix later. Short on credits? Complete more hosted payload requests.';
// The walkthrough: the first fault (welcome to done or failed), the first science request, then the first ground
// station incident a few seconds after its window closes, and goodbye.
const STEPS = {
  welcome: {
    line: "Hey! Welcome to your first night shift in mission control. 600 very expensive satellites flying in low Earth orbit, and one sleepy controller (you!) to take care of the fleet. Nothing's on fire yet.",
    next: 'ticket',
  },
  ticket: {
    line: 'Oop. Something IS on fire. Click the SCID-UI alert – red ticket, top left.',
    nudge: "We don't have all day! The red one. Top left. I'll wait.",
  },
  terminal: {
    line: 'The STATUS line says SOLAR ARRAY MISALIGNED. Click the procedure in the terminal to run a fix.',
    nudge: 'Misaligned array... try align_array.py?',
  },
  playing: {},
  aborted: { line: 'You closed it? Run the procedure before the timer runs out, or we lose that scid.' },
  failed: { line: "Aaaaand it's gone. Don't worry, there are 599 more.", next: 'science' },
  done: { line: 'Nice. One down, 599 to go.', next: 'science' },
  science: {
    line: 'Not everything on board is on fire. Private organizations rent space on our satellites. These are optional. Nobody gets fired for ignoring requests to track penguin colonies.',
    next: 'hide',
  },
  sciencePlaying: {},
  groundWait: {},
  ground: { line: GROUND_LINE },
  groundPlaying: {},
  bye: { line: "Bigger things turn up later. You'll see... Good luck!", next: 'finish' },
};
const say = s => (PHONE.matches ? s.replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap') : s);

let bubble = null,
  textEl = null,
  nextBtn = null,
  step = null,
  since = 0,
  nudged = false,
  sat = null,
  spot = null,
  poll = 0,
  typing = 0,
  opening = 0;
const repairOpen = () => document.getElementById('repairModal').classList.contains('show'),
  scienceOpen = () => document.getElementById('scienceModal').classList.contains('show') || !!document.querySelector('.dive.on');
const satOpen = () => state.selected === sat && panel.classList.contains('open'),
  groundBtn = () => document.getElementById('groundBtn');

let full = '';
function show(line) {
  clearInterval(typing);
  full = say(line);
  let n = 0;
  textEl.textContent = '';
  bubble.classList.add('on');
  typing = setInterval(() => {
    n = Math.min(full.length, n + 2);
    textEl.textContent = full.slice(0, n);
    if (n >= full.length) typing = clearInterval(typing);
  }, 2000 / TYPE_SPEED);
}
// NEXT: finishes a line that's still typing; otherwise moves on
function next() {
  if (typing) {
    typing = clearInterval(typing);
    textEl.textContent = full;
    return;
  }
  const n = STEPS[step].next;
  if (n === 'finish') finish();
  else if (n === 'hide') bubble.classList.remove('on');
  else if (n) go(n);
}
function spotlight(el) {
  if (spot === el) return;
  if (spot) spot.classList.remove('sudo-spot');
  spot = el;
  if (spot) spot.classList.add('sudo-spot');
}
function go(name) {
  if (!bubble) return; // the walkthrough has already ended
  step = name;
  since = performance.now();
  nudged = false;
  spotlight(null);
  const s = STEPS[name];
  if (s.line) show(s.line);
  else bubble.classList.remove('on');
  nextBtn.hidden = !s.next;
  nextBtn.textContent = s.next === 'finish' ? 'GOT IT' : 'NEXT';
  ({
    ticket: () => {
      // a fault the player can't miss: mid-screen, clear of the tickets and the side panel. Solar alignment reads at a
      // glance, and its countdown waits until they've opened the repair.
      const now = performance.now(),
        pool = satellites.filter(
          s =>
            !s.lost && !s.anomaly && ringProgress(s.ring, now) > 0 && s.sx > W * 0.3 && s.sx < W * 0.62 && s.sy > H * 0.3 && s.sy < H * 0.7,
        );
      sat = pool[Math.floor(Math.random() * pool.length)] || satellites.find(s => !s.lost && !s.anomaly);
      spawnAnomaly(sat, 'solar');
      sat.frozen = true;
    },
    playing: () => (sat.frozen = false),
    aborted: () => (sat.frozen = true),
    science: () => {
      // the game carries on from here, while SUDO waits for the first science window to be opened and closed, then
      // brings the first ground incident, then says goodbye. Until the penguin request is opened, it's the only one.
      pushScience('penguins', true);
      state.sudoScience = true;
      release();
    },
    sciencePlaying: () => (state.sudoScience = false),
    // SUDO has explained the ground button here, so its one-off tip (below) needn't
    ground: () => remember(GROUND_SEEN),
  })[name]?.();
}
// where the bubble sits: next to whatever it's talking about
function place() {
  const b = bubble,
    bw = b.offsetWidth,
    bh = b.offsetHeight,
    clampX = x => Math.max(12, Math.min(innerWidth - bw - 12, x)),
    clampY = y => Math.max(12, Math.min(innerHeight - bh - 12, y));
  let x = innerWidth / 2 - bw / 2,
    y = innerHeight - bh - 64;
  if (PHONE.matches) {
    // phones: along the bottom, or the top when the bottom is busy (the science card, the side panel's terminal)
    x = 12;
    y = step === 'science' || step === 'terminal' || step === 'aborted' ? 74 : innerHeight - bh - 16;
  } else if (step === 'ground' && spot) {
    // under the button, right-aligned to it, where the tickets will drop down
    const r = spot.getBoundingClientRect();
    x = r.right - bw;
    y = r.bottom + 14;
  } else if ((step === 'ticket' || step === 'science') && spot) {
    const r = spot.getBoundingClientRect();
    x = r.right + 16;
    y = step === 'science' ? r.bottom - bh : r.top;
  } else if (step === 'terminal' || step === 'aborted') {
    x = innerWidth - panel.offsetWidth - bw - 18;
    y = document.getElementById('term').getBoundingClientRect().top;
  }
  b.style.left = clampX(x) + 'px';
  b.style.top = clampY(y) + 'px';
}
function tick() {
  if (!step) return; // nothing said yet
  const waited = performance.now() - since,
    s = STEPS[step];
  if (s.nudge && !nudged && waited > NUDGE_AFTER) {
    nudged = true;
    show(s.nudge);
  }
  if (step === 'ticket') {
    spotlight(alertElFor(sat) || null);
    // the ticket opens its terminal straight away
    if (satOpen()) go('terminal');
  } else if (step === 'terminal' || step === 'aborted') {
    spotlight(document.getElementById('term'));
    // however it went, even if the repair opened and closed between two checks
    if (sat.lost) go('failed');
    else if (!sat.anomaly) go('done');
    else if (repairOpen()) go('playing');
  } else if (step === 'playing') {
    if (!repairOpen()) go(sat.lost ? 'failed' : sat.anomaly ? 'aborted' : 'done');
  } else if (step === 'science') {
    spotlight(document.getElementById('science'));
    if (scienceOpen()) go('sciencePlaying');
  } else if (step === 'sciencePlaying') {
    if (!scienceOpen()) go('groundWait');
  } else if (step === 'groundWait') {
    // pacing may have brought one already, if the science request waited a long time to be opened
    if (groundOpen()) go('ground');
    else if (waited > GROUND_AFTER && groundReady()) {
      triggerGround();
      go('ground');
    }
  } else if (step === 'ground') {
    spotlight(groundBtn());
    if (groundBtn().classList.contains('on')) go('groundPlaying');
    else if (!groundOpen()) go('bye');
  } else if (step === 'groundPlaying') {
    // fixed, gone offline, or the tickets folded away
    if (!groundOpen() || !groundBtn().classList.contains('on')) go('bye');
  }
  if (bubble.classList.contains('on')) place();
}

// the corner "?" that replays the walkthrough; hidden while SUDO is talking
const help = document.getElementById('sudoHelp');
export function startIntro(delay = 1800) {
  state.intro = true;
  step = null;
  sat = null;
  help.hidden = true;
  bubble = document.createElement('div');
  bubble.className = 'sudo';
  bubble.innerHTML =
    '<div class="sudo-head"><span>SUDO · ONBOARD COMPUTER</span><button class="sudo-skip">skip</button></div><div class="sudo-text"></div><div class="sudo-foot"><button class="sudo-next">NEXT</button></div>';
  textEl = bubble.querySelector('.sudo-text');
  nextBtn = bubble.querySelector('.sudo-next');
  nextBtn.onclick = next;
  bubble.querySelector('.sudo-skip').onclick = finish;
  document.body.appendChild(bubble);
  poll = setInterval(tick, 250);
  opening = setTimeout(() => go('welcome'), delay);
}
// hand the game back: pacing.js takes it from here
function release() {
  state.intro = false;
  if (sat) sat.frozen = false;
  startPacing();
}
function finish() {
  clearTimeout(opening);
  clearInterval(poll);
  clearInterval(typing);
  release();
  state.sudoScience = false;
  spotlight(null);
  bubble?.remove();
  bubble = null;
  help.hidden = false;
}
// play it again on demand, right where the game is: no reload, nothing reset
export function replayIntro() {
  if (bubble) return;
  startIntro(300);
}

// SUDO's word on the buttons by the credits, once per browser each: LAUNCH the first time it lights up (enough credits
// and a satellite to replace), GROUND ISSUE the first time a ground station needs fixing. Each waits for the walkthrough
// to be over and for no window to be open, points at its button, and goes once the button's been pressed or has gone.
// btn: looked up when needed, since ground.js adds its button after this module has run.
const HINTS = [
  {
    seen: 'sixhundred.launchSeen',
    line: "All that penguin counting finally paid off. 25 credits buys a rocket launch. Click LAUNCH up top to replace the satellites you've lost, up to four per rideshare.",
    btn: () => document.getElementById('launch'),
    done: b => b.hidden || state.launch,
  },
  // for when the walkthrough was skipped before it got to the ground station
  {
    seen: GROUND_SEEN,
    line: GROUND_LINE,
    btn: groundBtn,
    done: b => b.hidden || b.classList.contains('on'),
  },
];
let hint = null;
function hintSeen(h) {
  try {
    return !!localStorage.getItem(h.seen);
  } catch {
    return false;
  }
}
function remember(key) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // no storage: it may show again next visit
  }
}
function closeHint() {
  if (!hint) return;
  clearInterval(hint.typing);
  hint.el.remove();
  hint.btn.classList.remove('sudo-spot');
  hint = null;
}
const hintPoll = setInterval(() => {
  if (hint) {
    if (hint.done(hint.btn)) closeHint();
    return;
  }
  const left = HINTS.filter(h => !hintSeen(h));
  if (!left.length) return clearInterval(hintPoll);
  const busy = bubble || state.intro || document.querySelector('.repair-modal.show') || document.querySelector('.dive.on');
  const h = !busy && left.find(h => h.btn() && !h.btn().hidden && !h.btn().disabled && !h.done(h.btn()));
  if (!h) return;
  remember(h.seen);
  const btn = h.btn(),
    el = document.createElement('div');
  el.className = 'sudo on';
  el.innerHTML =
    '<div class="sudo-head"><span>SUDO · ONBOARD COMPUTER</span></div><div class="sudo-text"></div><div class="sudo-foot"><button class="sudo-next">GOT IT</button></div>';
  document.body.appendChild(el);
  const text = el.querySelector('.sudo-text'),
    line = say(h.line),
    r = btn.getBoundingClientRect();
  el.querySelector('.sudo-next').onclick = closeHint;
  el.style.left = (PHONE.matches ? 12 : Math.max(12, r.right - el.offsetWidth)) + 'px';
  el.style.top = r.bottom + 14 + 'px';
  btn.classList.add('sudo-spot');
  let n = 0;
  hint = {
    el,
    btn,
    done: h.done,
    typing: setInterval(() => {
      n = Math.min(line.length, n + 2);
      text.textContent = line.slice(0, n);
      if (n >= line.length) clearInterval(hint.typing);
    }, 2000 / TYPE_SPEED),
  };
}, 500);

// SUDO beside the science stack, never over a window or another of SUDO's lines:
// - on the galaxy request with the creature's glimpse in it (the creature waits for that to be seen, see creature.js):
//   the IAC mentions it on the news crawl as it arrives (science.js); if it's still unopened a minute on, SUDO points
//   at it. Once a visit; gone once the request is opened, or on GOT IT.
// - on a strange exoplanet spectrum (Freon, then an unknown element): a word once the window's closed, until GOT IT.
const TEASE_LINE =
    'Hate to interrupt, but the IAC wanted a second opinion on some galaxies. Their astronomers say one of them looks… wrong. Click their Galaxy Classification request.',
  SPECTRUM_LINES = {
    freon: "Hang on… that's Freon. You only get that from factories. Who's building factories out there?",
    element: 'No element we know of absorbs there. I checked twice.',
  };
const scienceCard = document.getElementById('science');
let nudge = null,
  teaseNudged = false;
function closeNudge() {
  if (!nudge) return;
  clearInterval(nudge.timer);
  nudge.el.remove();
  scienceCard.classList.remove('sudo-spot');
  nudge = null;
}
// beside the science stack, its bottom edge level with the stack's; on phones, at the top, clear of it
function placeNudge() {
  const b = nudge.el,
    r = scienceCard.getBoundingClientRect(),
    x = PHONE.matches ? 12 : r.right + 16,
    y = PHONE.matches ? 74 : r.bottom - b.offsetHeight;
  b.style.left = Math.max(12, Math.min(innerWidth - b.offsetWidth - 12, x)) + 'px';
  b.style.top = Math.max(12, Math.min(innerHeight - b.offsetHeight - 12, y)) + 'px';
}
function openNudge(kind, line) {
  nudge = { kind, el: asideBubble(true) };
  nudge.el.querySelector('.sudo-next').onclick = closeNudge;
  nudge.timer = typeInto(nudge.el.querySelector('.sudo-text'), say(line));
  if (kind === 'tease') scienceCard.classList.add('sudo-spot');
  placeNudge();
}
setInterval(() => {
  if (nudge) {
    // an emergency takes over SUDO; the line comes back once it's over
    if (activeEvent) {
      if (nudge.kind === 'tease') teaseNudged = false;
      else state.sudoSpectrum = nudge.kind;
      closeNudge();
    } else if (nudge.kind === 'tease' && (scienceOpen() || !scienceWaiting('galaxies'))) closeNudge();
    else placeNudge();
    return;
  }
  if (bubble || hint || aside || activeEvent || state.intro || document.querySelector('.repair-modal.show, .dive.on')) return;
  if (state.sudoSpectrum) {
    const kind = state.sudoSpectrum;
    state.sudoSpectrum = null;
    if (SPECTRUM_LINES[kind]) openNudge(kind, SPECTRUM_LINES[kind]);
    return;
  }
  if (teaseNudged || !teaseOverdue()) return;
  teaseNudged = true;
  openNudge('tease', TEASE_LINE);
}, 500);

// SUDO on celestial events: the first time each kind turns up in a visit, a line about it beside its EMERGENCY ticket,
// gone once the event's window opens or the event is over. The creature corrupts SUDO instead: purple, glitching and
// with no button, so clicks go through to the tentacles, until the attack ends and it comes back to itself.
const EVENT_LINES = {
  flare:
    'Parker Solar Probe just caught a solar flare. Satellites on the sunny side are losing their radio link. Click the EMERGENCY ticket to reconnect them.',
  grb: 'Fermi just detected a gamma-ray burst. It has flipped bits in the memory of five satellites. Click the EMERGENCY ticket to fix them.',
  debris:
    "NORAD is tracking debris through one of our planes. A rival satellite blew up, but it's about to be our problem. Click the EMERGENCY ticket.",
};
const CORRUPTED = [
    "…I don't have a procedure for th—",
    'T̷H̴E̸ ̵S̷T̶A̸R̴S̵ ̶A̷R̸E̵ ̴W̶R̷O̸N̵G̷',
    '░▒▓ six hundred lights ▓▒░ six hundred morsels',
    'it has seen the constellation. it has seen y̵o̷u̴',
    'h-hit th̸e̷ tentac—',
  ].join('\n'),
  CORRUPTED_HEADS = ['SUDO · ONBOARD COMPUTER', 'S̷U̷D̷O̷ · ????????', '███ · ██████'],
  GLITCH = '░▒▓█',
  RECOVERED = '…Sorry. Where was I...?';
const glitchChar = () => GLITCH[Math.floor(Math.random() * GLITCH.length)];
const seenEvents = new Set();
let aside = null;
function asideBubble(button) {
  const el = document.createElement('div');
  el.className = 'sudo on';
  el.innerHTML =
    '<div class="sudo-head"><span>SUDO · ONBOARD COMPUTER</span></div><div class="sudo-text"></div>' +
    (button ? '<div class="sudo-foot"><button class="sudo-next">GOT IT</button></div>' : '');
  document.body.appendChild(el);
  return el;
}
function closeAside() {
  if (!aside) return;
  clearInterval(aside.timer);
  clearInterval(aside.flicker);
  clearTimeout(aside.leave);
  aside.el.remove();
  aside = null;
}
// type a line out normally, the way SUDO always does
function typeInto(text, line) {
  let n = 0;
  const timer = setInterval(() => {
    n = Math.min(line.length, n + 2);
    text.textContent = line.slice(0, n);
    if (n >= line.length) clearInterval(timer);
  }, 2000 / TYPE_SPEED);
  return timer;
}
// type it out corrupted: it stutters and backtracks, the newest characters show as noise before they settle, and once
// it's all there, characters keep flickering to noise and back; the header can't settle on what it is either
function typeCorrupted(el) {
  const text = el.querySelector('.sudo-text'),
    head = el.querySelector('.sudo-head span'),
    chars = Array.from(CORRUPTED);
  let n = 0;
  const show = (k, tail) => (text.textContent = chars.slice(0, k).join('') + Array.from({ length: tail }, glitchChar).join(''));
  aside.timer = setInterval(() => {
    if (n < chars.length) {
      n = Math.random() < 0.12 ? Math.max(0, n - 2) : Math.min(chars.length, n + 1 + Math.floor(Math.random() * 2));
      show(n, n < chars.length ? 1 + Math.floor(Math.random() * 3) : 0);
    }
  }, 2000 / TYPE_SPEED);
  aside.flicker = setInterval(() => {
    head.textContent = CORRUPTED_HEADS[Math.random() < 0.6 ? 0 : 1 + Math.floor(Math.random() * 2)];
    if (n < chars.length) return;
    const noisy = chars.slice();
    for (let k = 0; k < 3; k++) {
      const i = Math.floor(Math.random() * noisy.length);
      if (noisy[i].trim()) noisy[i] = glitchChar();
    }
    text.textContent = noisy.join('');
  }, 180);
}
// where it sits: in the left column under the tickets (their width, just below the EMERGENCY one), the one part of the
// screen that's clear of the constellation; on phones, along the bottom
const alertsCol = document.getElementById('alerts');
function placeAside(b = aside.el) {
  let x, y;
  if (PHONE.matches) {
    x = 12;
    y = innerHeight - b.offsetHeight - 16;
  } else {
    const r = alertsCol.getBoundingClientRect();
    b.style.width = r.width + 'px';
    x = r.left;
    y = r.bottom + 12;
  }
  b.style.left = Math.max(12, Math.min(innerWidth - b.offsetWidth - 12, x)) + 'px';
  b.style.top = Math.max(12, Math.min(innerHeight - b.offsetHeight - 12, y)) + 'px';
}
setInterval(() => {
  const ev = activeEvent;
  if (aside) {
    if (aside.kind === 'kraken') {
      // the attack's over: SUDO comes back to itself, says so, and goes
      if (!aside.recovered && !(ev && ev.kind === 'kraken')) {
        aside.recovered = true;
        clearInterval(aside.timer);
        clearInterval(aside.flicker);
        aside.el.classList.remove('sudo-corrupt');
        aside.el.querySelector('.sudo-head span').textContent = CORRUPTED_HEADS[0];
        aside.timer = typeInto(aside.el.querySelector('.sudo-text'), RECOVERED);
        aside.leave = setTimeout(closeAside, 5500); // half a second to type it, then five seconds on screen
      }
    } else if (ev !== aside.ev || ev.phase === 'running') closeAside();
    if (aside) placeAside();
    return;
  }
  // only once the walkthrough is over, and once per kind per visit
  if (!ev || seenEvents.has(ev.kind) || bubble || state.intro) return;
  if (ev.kind === 'kraken') {
    seenEvents.add(ev.kind);
    aside = { kind: ev.kind, ev, el: asideBubble(false) };
    aside.el.classList.add('sudo-corrupt');
    typeCorrupted(aside.el);
  } else {
    const ticket = alertElForEvent(ev);
    if (!ticket || ev.phase !== 'pending' || !EVENT_LINES[ev.kind]) return;
    seenEvents.add(ev.kind);
    aside = { kind: ev.kind, ev, ticket, el: asideBubble(true) };
    aside.el.querySelector('.sudo-next').onclick = closeAside;
    aside.timer = typeInto(aside.el.querySelector('.sudo-text'), say(EVENT_LINES[ev.kind]));
  }
  placeAside();
}, 250);

// SUDO's lines during the alien arc (aliens.js): typed out in the usual bubble, in the same place as its event lines
// (under the tickets; along the bottom on phones). Lines queue: each stays up for at least ms, and never less than it
// takes to type and read (longer lines stay longer), before the next replaces it. Resolves once its line has had its
// time. hacked: the aliens have it, so it's red, says GUEST ACCESS and its letters keep flickering to noise and to their
// symbols.
const readTime = line => 2000 + line.length * 65;
let story = null,
  queue = Promise.resolve(),
  queueGen = 0,
  waiting = 0; // lines queued behind the one showing
function stopStory() {
  clearInterval(story.timer);
  clearInterval(story.follow);
  clearInterval(story.noise);
}
function closeStory() {
  if (!story) return;
  stopStory();
  story.el.remove();
  story = null;
}
export function storySay(line, ms = 6000, opts = {}) {
  const gen = queueGen;
  waiting++;
  // (cut: a line that's interrupted on purpose keeps its short time)
  queue = queue.then(() => {
    waiting--;
    return gen === queueGen && showStory(line, opts.cut ? ms : Math.max(ms, readTime(line)), opts);
  });
  return queue;
}
// a line with a share (p) of its letters swapped, some for noise, some for one of the aliens' symbols
function scrambled(chars, p) {
  return chars.map(c => {
    const r = Math.random();
    if (!c.trim() || r >= p) return c;
    if (r >= p * 0.45) return glitchChar();
    const im = new Image();
    im.src = glyph(1000 + Math.floor(Math.random() * 12) * 977, '#ff5964');
    im.className = 'sudo-glyph';
    return im;
  });
}
// corrupt: the line holds, then for its last CORRUPT_MS it breaks up into noise and their symbols, more and more, and
// turns their red (it's the aliens getting in)
const CORRUPT_MS = 2000;
// The bubble stays put from one line to the next (the next line just types into it); a new one, after a pause, appears
// right where it belongs rather than gliding there from the middle of the screen.
function storyBubble() {
  if (story) {
    stopStory();
    story.el.classList.remove('sudo-hacked');
    story.el.querySelector('.sudo-head span').textContent = 'SUDO · ONBOARD COMPUTER';
    return story.el;
  }
  const el = asideBubble(false);
  el.style.transition = 'none';
  placeAside(el);
  void el.offsetWidth;
  el.style.transition = '';
  return el;
}
async function showStory(line, ms, { hacked = false, corrupt = false } = {}) {
  const el = storyBubble(),
    text = el.querySelector('.sudo-text'),
    chars = Array.from(say(line)),
    t0 = performance.now();
  story = { el, timer: typeInto(text, say(line)) };
  let typed = false;
  const isTyped = () => (typed ||= text.textContent.length >= chars.length);
  if (hacked) {
    el.classList.add('sudo-hacked');
    el.querySelector('.sudo-head span').textContent = 'SUDO · GUEST ACCESS';
    // once it's typed out, a few letters at a time flicker to noise or to one of their symbols
    story.noise = setInterval(() => isTyped() && text.replaceChildren(...scrambled(chars, 0.08)), 140);
  } else if (corrupt)
    story.noise = setInterval(() => {
      const k = (performance.now() - t0 - (ms - CORRUPT_MS)) / CORRUPT_MS;
      if (k <= 0 || !isTyped()) return;
      clearInterval(story.timer);
      el.classList.toggle('sudo-hacked', k > 0.5);
      text.replaceChildren(...scrambled(chars, Math.min(0.85, k)));
    }, 110);
  // the ticket column changes height as tickets come and go, so it keeps following it
  story.follow = setInterval(() => placeAside(el), 250);
  placeAside(el);
  const mine = story;
  await new Promise(r => setTimeout(r, ms));
  // (another line already queued keeps the bubble)
  if (story === mine && !waiting) closeStory();
}
// everything SUDO had still to say is dropped (a relaunch, or the ram run taking the screen)
export function storyQuiet() {
  queueGen++;
  queue = Promise.resolve();
  waiting = 0;
  closeStory();
}
