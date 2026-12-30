import { satellites } from './constellation.js';
import { COIN, earn, payFor } from './credits.js';
import { dive, diving } from './dive.js';
import { activeEvent, releaseHeldEvent, screenAttack, windowsBlocked } from './events/core.js';
import { spectraSeen, state, teaseSeen } from './state.js';
import { fadeCloseModal, launcher, preload, reveal } from './launcher.js';
import { noisy } from './noise.js';
import { noteScience } from './progress.js';
import { touchScroll } from '../shared/touchscroll.js';

const PHONE = matchMedia('(max-width: 600px) and (pointer: coarse)');

// Science requests: universities' hosted-payload proposals that arrive now and then. They wait, folded into one card in
// the bottom left, until the player opens them; each opens its own window (a survey or a tracking job) and is done once
// its data is downlinked. They pay in credits (see credits.js); nothing is lost by ignoring them or getting one wrong.
// area: where on Earth the request is ([latitudes], [longitudes]); the camera dives at a spot picked inside it, and the
// window shows that same spot. Aircraft bases come in three climates, each with its own area. The space ones look away.
const REQUESTS = {
  penguins: {
    what: 'Penguin Colony Tracking',
    uni: 'British Antarctic Survey',
    to: 'earth',
    area: [
      [-78, -65],
      [-180, 180],
    ],
  }, // the Antarctic coast
  whales: {
    what: 'Whale Population Tracking',
    uni: 'British Antarctic Survey',
    to: 'earth',
    area: [
      [-52, -42],
      [-50, 10],
    ],
  }, // the South Atlantic
  wildfire: {
    what: 'Wildfire Hotspot Tracking',
    uni: 'Brazilian Fire Research Center',
    to: 'earth',
    area: [
      [-14, -2],
      [-70, -50],
    ],
  }, // the Amazon
  interstellar: { what: 'Interstellar Object Tracking', uni: 'Instituto de Astrofísica de Canarias', to: 'space' },
  flamingos: {
    what: 'Flamingo Flock Tracking',
    uni: 'University of Nairobi',
    to: 'earth',
    area: [
      [-3, 1],
      [35.5, 36.5],
    ],
  }, // the Rift Valley lakes
  aircraft: {
    what: 'Aircraft Recognition',
    uni: 'Ministry of Defence',
    to: 'earth',
    areas: {
      temperate: [
        [46, 54],
        [0, 20],
      ],
      desert: [
        [20, 30],
        [40, 56],
      ],
      arctic: [
        [64, 70],
        [10, 30],
      ],
    },
  },
  oil: {
    what: 'Oil Spill Tracking',
    uni: 'University College Dublin',
    to: 'earth',
    area: [
      [25.5, 29],
      [-89.5, -86],
    ],
  }, // the Gulf of Mexico
  darkships: {
    what: 'Dark Ship Tracking',
    uni: 'Global Fishing Watch',
    to: 'earth',
    area: [
      [-5, 2],
      [-95, -82],
    ],
  }, // off the Galápagos
  // each commodity has its own yard; the window shows the one picked
  railyard: {
    what: 'Railyard Count',
    uni: 'London Metal Exchange',
    to: 'earth',
    areas: {
      coal: [
        [41.11, 41.15],
        [-100.87, -100.77],
      ], // Bailey Yard, Nebraska
      iron: [
        [-20.34, -20.3],
        [118.55, 118.62],
      ], // Port Hedland
      copper: [
        [-23.66, -23.62],
        [-70.41, -70.38],
      ], // Antofagasta
      plut: [
        [54.41, 54.43],
        [-3.51, -3.49],
      ], // Sellafield
    },
  },
  supernova: { what: 'Supernova Search', uni: 'University of Surrey', to: 'space' },
  exoplanet: { what: 'Exoplanet Transit Search', uni: 'University of Hawaiʻi', to: 'space' },
  // a follow-up on a planet the transit search found: offered only once there is one
  atmosphere: { what: 'Exoplanet Atmosphere', uni: 'University of Hawaiʻi', to: 'space' },
  galaxies: { what: 'Galaxy Classification', uni: 'Instituto de Astrofísica de Canarias', to: 'space' },
};
const MAX_WAITING = 3;
// Some requesters speak up on the news crawl (wire.js) while their request waits unopened: the first line CALL_AFTER s
// in, the next CALL_AGAIN s after that. The wait only counts while the request could be opened. {planet} is the planet
// being followed up.
const CALL_AFTER = 20,
  CALL_AGAIN = 60,
  CALLS = {
    aircraft: {
      tag: 'MILITARY COMMS',
      cls: 'military',
      lines: ["Sergeant John G here. These jets aren't going to count themselves!", 'ARGH! Get me those airplane counts, STAT!'],
    },
    supernova: {
      tag: 'ASTRO DEPT',
      cls: 'astro',
      lines: [
        'PhD students at Surrey are asking for help finding their supernova. Their ESA grants depend on it.',
        "Spotted the supernova on behalf of Surrey's Astro dept yet? The students are stressing.",
      ],
    },
    exoplanet: {
      tag: 'ASTRO DEPT',
      cls: 'astro',
      lines: ['Astronomers in Hawaiʻi are waiting on our data to find their next planet.', 'Hawaiʻi is still waiting on that light curve.'],
    },
    atmosphere: {
      tag: 'ASTRO DEPT',
      cls: 'astro',
      lines: ['Hawaiʻi wants to know what the air is like on {planet}.', "Still no word on {planet}'s atmosphere."],
    },
    interstellar: {
      tag: 'ASTRO DEPT',
      cls: 'astro',
      lines: ['The IAC is tracking something passing through the solar system and needs our eyes on it.'],
    },
    galaxies: { tag: 'ASTRO DEPT', cls: 'astro', lines: ['The IAC has a fresh batch of galaxies to sort.'] },
  },
  // a galaxy request with the creature's glimpse still to be seen says so as soon as it arrives, and SUDO (intro.js)
  // follows up once it's waited TEASE_NUDGE s
  TEASE_CALL = 'The IAC wants a second opinion on their latest deep field. One of the galaxies looks… wrong.',
  TEASE_NUDGE = 60;
const el = document.getElementById('science'),
  L = launcher('scienceFrame', 'scienceModal');
let waiting = [],
  planet = null, // the last planet the transit search found, still to have its atmosphere read: { name, depth }
  expanded = false,
  opened = null,
  note = null,
  noteTimer = 0,
  lastAsked = null; // the kind of the last request offered, so the next is a different one

const hostSat = () => {
  const up = satellites.filter(s => !s.lost);
  return up[Math.floor(Math.random() * up.length)];
};
// during an attack on the main screen (the creature, an alien wave) or while the aliens have SUDO, the requests are away
const sendAway = () => screenAttack() || state.arcFocus;
export function pushScience(kind, force = false) {
  // none while SUDO's walkthrough runs, nor while it's pointing at the first request (so there's only the one it means),
  // nor while the requests are away, nor in the quiet spell after
  if ((state.intro || state.sudoScience || sendAway() || performance.now() < quietUntil) && !force) return;
  // a new kind of request each time, while there's room; galaxy classification first, while the creature's glimpse in
  // it is still to be seen
  const free = Object.keys(REQUESTS).filter(k => !waiting.some(r => r.kind === k) && (k !== 'atmosphere' || planet));
  if (!REQUESTS[kind] && state.teaseDue && !teaseSeen() && free.includes('galaxies')) kind = 'galaxies';
  // a planet just found is followed up next: its atmosphere
  else if (!REQUESTS[kind] && free.includes('atmosphere')) kind = 'atmosphere';
  // between the first strange atmosphere and the second, the transit search leads, to find a planet to study
  else if (!REQUESTS[kind] && state.teaseDue && spectraSeen() === 1 && free.includes('exoplanet')) kind = 'exoplanet';
  // otherwise any kind, evenly, except the one just offered (unless it's the only one left)
  const fresh = free.filter(k => k !== lastAsked),
    from = fresh.length ? fresh : free;
  kind = REQUESTS[kind] ? kind : from[Math.floor(Math.random() * from.length)];
  if (!kind || waiting.length >= MAX_WAITING || waiting.some(r => r.kind === kind)) return;
  if (kind === 'atmosphere' && !planet) return;
  lastAsked = kind;
  const r = { kind, ...REQUESTS[kind], sat: hostSat(), planet: kind === 'atmosphere' ? planet : null, waited: 0, said: 0 };
  waiting.push(r);
  if (kind === 'galaxies' && !teaseSeen()) {
    r.teased = true;
    call(r, CALLS.galaxies, TEASE_CALL);
  }
  render(true);
}
// whether a request of this kind is in the stack, waiting to be opened
export const scienceWaiting = kind => waiting.some(r => r.kind === kind);
// the creature's galaxy request, never opened, and left a while
export const teaseOverdue = () => waiting.some(r => r.teased && !r.opened && r.waited >= TEASE_NUDGE);
// a line for the crawl, dropped if the request has been opened or done by the time its turn comes
function call(r, { tag, cls }, line) {
  const text = line.replaceAll('{planet}', r.planet?.name),
    still = () => waiting.includes(r) && !r.opened;
  dispatchEvent(new CustomEvent('sixhundred:call', { detail: { tag, cls, text, still } }));
}
// the stack can be opened: not during SUDO's walkthrough or an emergency, nor with a window open or the dive under way
const openable = () =>
  !state.intro &&
  !state.sudoScience &&
  !state.science &&
  !state.launch &&
  !windowsBlocked() &&
  !diving() &&
  !document.querySelector('.repair-modal.show');
setInterval(() => {
  if (!openable()) return;
  waiting.forEach(r => {
    r.waited++;
    const c = CALLS[r.kind],
      due = c && !r.teased && !r.opened && r.said < c.lines.length && r.waited >= CALL_AFTER + r.said * CALL_AGAIN;
    if (due) call(r, c, c.lines[r.said++]);
  });
}, 1000);
export function scheduleScience() {
  setTimeout(
    () => {
      pushScience();
      scheduleScience();
    },
    30000 + Math.random() * 30000,
  );
}
function openRequest(r) {
  if (diving() || windowsBlocked()) return;
  if (!r.sat || r.sat.lost) r.sat = hostSat();
  opened = r;
  r.opened = true; // its requester goes quiet
  expanded = false;
  state.science = true; // from the dive on, celestial events wait for this window to close
  render();
  // pick the place: a spot inside the request's area (for aircraft, first which kind of base), shared by the dive and
  // the window so they always agree
  const where = { to: r.to };
  let place = '';
  if (r.to === 'earth') {
    const kinds = r.areas && Object.keys(r.areas),
      biome = kinds && kinds[Math.floor(Math.random() * kinds.length)],
      [lat, lon] = biome ? r.areas[biome] : r.area;
    where.lat = lat[0] + Math.random() * (lat[1] - lat[0]);
    where.lon = lon[0] + Math.random() * (lon[1] - lon[0]);
    place = `&lat=${where.lat.toFixed(2)}&lon=${where.lon.toFixed(2)}` + (biome ? `&biome=${biome}` : '');
  }
  // the atmosphere follow-up studies the planet that was found
  if (r.planet) place += `&planet=${encodeURIComponent(r.planet.name)}&depth=${r.planet.depth}&teq=${r.planet.teq}`;
  // the window loads hidden during the dive and opens once the screen is covered; ?dive tells it to start in the clouds
  preload(L, `react.html?type=${r.kind}&sat=${r.sat.id}&dive=1${place}`);
  dive(where, () => reveal(L));
}
export function closeScience() {
  if (!L.shown) return;
  L.shown = false;
  opened = null;
  fadeCloseModal('scienceModal', 'scienceFrame');
  // back at mission control: any celestial event that came due meanwhile starts now
  state.science = false;
  releaseHeldEvent();
}
// messages from the science window
export function scienceMessage(data) {
  if (data.type === 'science-complete' && opened) {
    noteScience(opened.kind);
    waiting = waiting.filter(r => r !== opened);
    const pay = payFor(data);
    earn(pay);
    note = { text: `DATA RECEIVED · ${opened.uni.toUpperCase()}`, pay };
    // something strange in an exoplanet's spectrum: SUDO has a word about it once the window's closed
    if (data.special) state.sudoSpectrum = data.special;
    // a planet found is followed up with its atmosphere; once that's read, it's done with
    if (data.planet) planet = data.planet;
    if (opened.kind === 'atmosphere' && opened.planet === planet) planet = null;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      note = null;
      render();
    }, 6000);
    render();
  }
  if (data.type === 'science-close') closeScience();
}
export function resetScience() {
  waiting = [];
  planet = null;
  expanded = false;
  note = null;
  closeScience();
  state.science = false;
  render();
}

// The creature arriving (or an alien wave, in red): the requests turn its purple and break up like the news crawl
// (noise.js), more each moment,
// then fade away. Nothing is lost: once it's gone they fade back in, the noise settling out of them. Their waits and
// their requesters' lines are paused meanwhile anyway, since nothing opens during an attack. No new request comes for
// QUIET_AFTER ms once it's gone, the same spell faults get (core.js).
const AWAY_FOR = 1500,
  QUIET_AFTER = 30000;
let away = false,
  awayTimer = 0,
  quietUntil = 0;
function breakUp(rising) {
  clearInterval(awayTimer);
  const nodes = [...el.querySelectorAll('*')].filter(n => !n.childElementCount && n.textContent.trim()),
    was = nodes.map(n => n.textContent),
    t0 = Date.now();
  el.classList.add('glitch');
  // in the creature's purple, or the aliens' red
  if (rising) el.classList.toggle('alien', activeEvent?.kind === 'aliens' || state.arcFocus);
  awayTimer = setInterval(() => {
    const k = Math.min(1, (Date.now() - t0) / AWAY_FOR),
      p = 0.1 + 0.6 * (rising ? k : 1 - k);
    nodes.forEach((n, i) => (n.textContent = noisy(was[i], p)));
    if (k < 1) return;
    clearInterval(awayTimer);
    nodes.forEach((n, i) => (n.textContent = was[i]));
    if (rising) el.classList.add('away');
    else el.classList.remove('glitch', 'alien');
  }, 90);
  if (!rising) el.classList.remove('away');
}
setInterval(() => {
  if (sendAway() === away) return;
  away = !away;
  if (!away) {
    quietUntil = performance.now() + QUIET_AFTER;
    render();
  }
  breakUp(away);
}, 250);

function card(cls, title, body) {
  const c = document.createElement('div');
  c.className = 'alert science-card ' + cls;
  c.innerHTML =
    '<div class="alert-head"><span class="alert-icon">🔭</span><span class="alert-app">SCID-UI ALERTS · SCIENCE</span><span class="alert-time"></span></div><div class="alert-title"></div><div class="alert-body"></div>';
  c.querySelector('.alert-title').textContent = title;
  c.querySelector('.alert-body').textContent = body;
  return c;
}
function ticket(r, arrived) {
  const c = card('science-ticket' + (arrived ? ' arrived' : ''), 'HOSTED PAYLOAD PROPOSAL ACCEPTED', `${r.what} · ${r.uni}`);
  c.onclick = () => openRequest(r);
  return c;
}
// The fanned-out list only takes the room left below the fault tickets (and at most half the screen), scrolling inside
// if it must, so the two never overlap. The list is anchored at the bottom, so its bottom edge stays put while its
// height is capped. Re-fitted whenever the tickets change or the window resizes.
const alertsEl = document.getElementById('alerts');
function fitList() {
  const list = el.querySelector('.science-list');
  if (!list) return;
  list.style.maxHeight = '';
  const room = list.getBoundingClientRect().bottom - (alertsEl.getBoundingClientRect().bottom + 12);
  list.style.maxHeight = Math.max(84, Math.min(room, innerHeight * 0.5)) + 'px';
}
new ResizeObserver(fitList).observe(alertsEl);
addEventListener('resize', fitList);
function render(arrived = false) {
  el.replaceChildren();
  if (note) {
    const n = document.createElement('div');
    n.className = 'science-note';
    n.textContent = note.text;
    if (note.pay) n.insertAdjacentHTML('beforeend', ` · +${note.pay} ${COIN}`);
    el.append(n);
  }
  const n = waiting.length,
    newest = waiting[n - 1];
  if (!n) return;
  if (n === 1) {
    // a single request is just its ticket: tap it to go
    expanded = false;
    el.append(ticket(newest, arrived));
    return;
  }
  if (expanded) {
    // fanned out: one ticket per request, newest at the top, then a pill to fold them back up
    const list = document.createElement('div');
    list.className = 'science-list';
    [...waiting].reverse().forEach(r => list.append(ticket(r)));
    if (PHONE.matches) touchScroll(list);
    const less = document.createElement('button');
    less.className = 'science-less';
    less.textContent = 'show less';
    less.onclick = () => {
      expanded = false;
      render();
    };
    el.append(list, less);
    fitList();
    return;
  }
  // folded: a stack showing the newest request, with the count in a badge and the others peeking out underneath
  const stack = card(
    'science-stack' + (n === 2 ? ' two' : '') + (arrived ? ' arrived' : ''),
    'SCIENCE REQUESTS',
    `${newest.what} · ${newest.uni} · +${n - 1} more`,
  );
  const badge = document.createElement('span');
  badge.className = 'science-badge';
  badge.textContent = n;
  stack.append(badge);
  stack.onclick = () => {
    expanded = true;
    render();
  };
  el.append(stack);
}
