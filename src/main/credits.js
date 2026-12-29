import { satellites, updateNetwork } from './constellation.js';
import { dive, diving } from './dive.js';
import { releaseHeldEvent, windowsBlocked } from './events/core.js';
import { krakenLive } from './events/creature.js';
import { fadeCloseModal, launcher, preload, reveal } from './launcher.js';
import { noisy } from './noise.js';
import { noteLaunch } from './progress.js';
import { state } from './state.js';

// Credits: what the hosted-payload customers pay for their data, spent on launches that replace lost satellites. A
// launch costs the same however many it carries, up to a rideshare's worth, so waiting for more losses is better value.
const PAY_FULL = 5,
  PAY_PARTIAL = 2,
  LAUNCH_COST = 25,
  RIDESHARE = 4;

// pixel art as an inline svg, one character per pixel ('.' is empty)
const pixelArt = (cls, rows, shades) =>
  `<svg class="${cls}" viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">${rows
    .flatMap((row, y) => [...row].map((c, x) => (shades[c] ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${shades[c]}"/>` : '')))
    .join('')}</svg>`;
// a small pixel-art gold coin: o rim, h highlight, g gold, d shade
const PIXELS = ['..oooo..', '.ohhggo.', 'ohggggdo', 'ohgddgdo', 'ohgddgdo', 'oggggddo', '.oddddo.', '..oooo..'],
  SHADES = { o: '#7a4f0e', h: '#fff1b8', g: '#ffd166', d: '#d99a2b' };
export const COIN = pixelArt('coin', PIXELS, SHADES);
// while the creature is here, the coin by the count is its eye: o lid, w white, p iris, k slit pupil. The iris, centred
// at column cx and row cy, moves about inside the white (cut off by the lids); shut is a blink. Each drawn once, kept.
const ALMOND = ['....ooooo....', '..oowwwwwoo..', '.owwwwwwwwwo.', 'owwwwwwwwwwwo', '.owwwwwwwwwo.', '..oowwwwwoo..', '....ooooo....'],
  IRIS = ['.ppp.', 'ppkpp', 'ppkpp', 'ppkpp', '.ppp.'],
  SHUT = ['.............', '.............', '.............', 'ooooooooooooo', '..ooooooooo..', '.............', '.............'],
  EYE_SHADES = { o: '#8a4cc0', w: '#f4e2ee', p: '#9b4fd6', k: '#12051c' },
  eyes = {};
const eye = (cx, cy) =>
  (eyes[cx + ',' + cy] ??= pixelArt(
    'coin eye',
    cx == null
      ? SHUT
      : ALMOND.map((row, y) =>
          [...row].map((c, x) => (c === 'w' && IRIS[y - cy + 2]?.[x - cx + 2] > '.' ? IRIS[y - cy + 2][x - cx + 2] : c)).join(''),
        ),
    EYE_SHADES,
  ));

let credits = 0;
const purse = document.getElementById('credits'),
  launchBtn = document.getElementById('launch');
purse.innerHTML = `${COIN}<span>0</span>`;
launchBtn.innerHTML = `LAUNCH · ${LAUNCH_COST} ${COIN}`;
const amount = purse.lastChild;

// full marks pay in full, finding at least something pays a little. A job with no score (tracking, transits) only
// reaches its downlink once it's done, so it always pays in full.
export function payFor({ found, total, wrong = 0 }) {
  if (found == null) return PAY_FULL;
  return found === total && !wrong ? PAY_FULL : found > 0 ? PAY_PARTIAL : 0;
}
export function earn(n) {
  n = Number(n) || 0;
  if (!n) return;
  credits += n;
  render();
  const gain = document.createElement('span');
  gain.className = 'gain';
  gain.textContent = `+${n}`;
  purse.append(gain);
  setTimeout(() => gain.remove(), 1600);
}
export const balance = () => credits;
// paying for a ground station fix: the cost floats off the coin count
export function spend(n) {
  credits -= n;
  render();
  const loss = document.createElement('span');
  loss.className = 'gain spend';
  loss.textContent = `-${n}`;
  purse.append(loss);
  setTimeout(() => loss.remove(), 1600);
}
export function resetCredits() {
  credits = 0;
  render();
}

// the launch button shows once there's money for it and something to replace; it waits out celestial events, the
// creature, SUDO's walkthrough and a launch already under way
const lostSats = () => satellites.filter(s => s.lost),
  L = launcher('launchFrame', 'launchModal');
function render() {
  amount.textContent = credits;
  launchBtn.hidden = credits < LAUNCH_COST || !lostSats().length;
  launchBtn.disabled = windowsBlocked() || state.intro || state.launch;
}
// LAUNCH dives down to the pad at Vandenberg and opens launch control there, with as many lost satellites as one rocket
// carries. Nothing is spent until they're deployed, so closing it early costs nothing.
const PAD = { to: 'earth', lat: 34.63, lon: -120.61 };
launchBtn.onclick = () => {
  render();
  if (launchBtn.hidden || launchBtn.disabled || diving()) return;
  state.launch = true;
  render();
  // the rocket carries as many as were lost when it was ordered, and brings back exactly that many
  L.count = Math.min(RIDESHARE, lostSats().length);
  preload(L, `react.html?type=launch&count=${L.count}&dive=1`);
  dive(PAD, () => reveal(L));
};
export function closeLaunch() {
  if (!L.shown) return;
  L.shown = false;
  fadeCloseModal('launchModal', 'launchFrame');
  state.launch = false;
  render();
  releaseHeldEvent();
}
// messages from launch control: once the satellites are deployed, pay, and they climb out from the Earth to the empty
// slots (the same rise as a satellite rejoining its orbit) behind the window
export function launchMessage(data) {
  if (data.type === 'launch-complete' && L.shown) {
    noteLaunch();
    credits -= LAUNCH_COST;
    lostSats()
      .slice(0, L.count)
      .forEach(s =>
        Object.assign(s, {
          lost: false,
          burst: false,
          taken: false,
          heldAt: null,
          driftFrom: null,
          anomaly: false,
          anomalyType: null,
          countdown: 0,
          flarePending: false,
          rejoining: true,
          rejoinProgress: 0,
        }),
      );
    updateNetwork();
    render();
    // the news ticker cheers (an event rather than an import, so the ticker stays out of the credits' way)
    dispatchEvent(new Event('sixhundred:liftoff'));
  }
  if (data.type === 'launch-close') closeLaunch();
}
document.getElementById('launchClose').onclick = closeLaunch;
render();
// losses and events change from all over the game, so the button checks in twice a second
setInterval(render, 500);

// While the creature attacks, the coin by the count is its eye: it follows the mouse (with no mouse, on a phone, it
// looks about on its own), and now and then blinks. LAUNCH, if
// it's showing, turns its purple and breaks up like the news crawl (noise.js), round and round: LAUNCH, breaking up
// into LUNCH, LUNCH, breaking up back into LAUNCH. Its coin goes; both come back once it's gone.
const LUNCH = [
  { from: 'LAUNCH', to: 'LAUNCH', ms: [1200, 2200] },
  { from: 'LAUNCH', to: 'LUNCH', ms: [600, 900], noise: true },
  { from: 'LUNCH', to: 'LUNCH', ms: [800, 1400] },
  { from: 'LUNCH', to: 'LAUNCH', ms: [600, 900], noise: true },
];
const coin = purse.firstElementChild,
  pick = a => a[Math.floor(Math.random() * a.length)],
  between = ([a, b]) => a + Math.random() * (b - a);
let mouse = null,
  shown = null, // the eye drawn now, or null while it's the coin
  wander = [6, 3],
  wanderUntil = 0,
  shutUntil = 0,
  nextBlink = 0,
  possessed = false,
  step = 0,
  stepFrom = 0,
  stepFor = 0;
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') mouse = [e.clientX, e.clientY];
});
// where the iris goes to look at the mouse: up to two pixels either side, one up or down, further the further away it is
function aim() {
  const r = purse.firstElementChild.getBoundingClientRect(),
    toward = (d, reach) => Math.max(-1, Math.min(1, d / reach));
  return [6 + Math.round(toward(mouse[0] - r.left - r.width / 2, 250) * 2), 3 + Math.round(toward(mouse[1] - r.top - r.height / 2, 150))];
}
setInterval(() => {
  const attack = krakenLive(),
    t = performance.now();
  if (attack) {
    if (t >= nextBlink) [shutUntil, nextBlink] = [t + 140, t + between([3000, 8000])];
    if (t >= wanderUntil) [wander, wanderUntil] = [[pick([4, 6, 6, 8]), 3], t + between([700, 1900])];
    const art = t < shutUntil ? eye() : eye(...(mouse ? aim() : wander));
    if (art !== shown) purse.firstElementChild.outerHTML = shown = art;
  } else if (shown) {
    purse.firstElementChild.replaceWith(coin);
    shown = null;
  }
  if (!attack || launchBtn.hidden) {
    if (possessed) launchBtn.innerHTML = `LAUNCH · ${LAUNCH_COST} ${COIN}`;
    launchBtn.classList.remove('possessed');
    possessed = false;
    return;
  }
  if (!possessed) [possessed, step, stepFrom, stepFor] = [true, 0, t, 1500];
  launchBtn.classList.add('possessed');
  if (t - stepFrom >= stepFor) {
    step = (step + 1) % LUNCH.length;
    [stepFrom, stepFor] = [t, between(LUNCH[step].ms)];
  }
  // in the noise, more letters go to blocks towards the middle, and the word underneath changes halfway through
  const s = LUNCH[step],
    k = (t - stepFrom) / stepFor,
    p = s.noise ? 0.15 + 0.55 * (1 - Math.abs(2 * k - 1)) : 0;
  launchBtn.innerHTML = `<span><span class="word">${noisy(k < 0.5 ? s.from : s.to, p)}</span> · <span class="cost">${noisy(String(LAUNCH_COST), p * 0.6)}</span></span>`;
}, 90);
