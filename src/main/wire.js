import { activeEvent } from './events/core.js';
import { satellites } from './constellation.js';
import { groundUp } from './ground.js';
import { noisy } from './noise.js';
import { pacingStage } from './pacing.js';
import { state } from './state.js';
import { STATIONS } from './stations.js';

// NEWS: a news crawl along the bottom edge. Real headlines (LATEST), the next launches (COMING UP) and the day's closing
// prices (MARKETS) come from api/feed (functions/sixhundred/api/feed.js); between them, SHAREHOLDERS comment on how
// the satellites and ground stations are doing. It appears once SUDO hands over, steps aside during celestial events,
// pauses under the pointer, and folds to its tab on a click (remembered). Headlines go unseen ones first, each resting
// after a few showings in this browser until the rest have had theirs; launches, prices and shareholders keep coming
// round. When a ground station goes offline, the shareholders pass on its region's complaints; when a hosted payload
// request is left waiting, its requester speaks up (MILITARY COMMS, ASTRO DEPT; science.js). The feed is fetched
// again every 10 minutes, so new headlines arrive without a reload. With no feed at all it stays hidden.
const FEED_EVERY = 600000, // ms between feed refreshes; the server caches each source for longer anyway
  SPEED = 40, // px per second
  SHOWINGS = 3,
  PER_MARKETS = 5, // stocks per MARKETS item, rotating through the list
  // how often each kind turns up: about one in four each for prices and launches, headlines most of the rest,
  // shareholders least (though they speak up at once when the fleet's state changes, or on a launch)
  WEIGHTS = { news: 5, markets: 3.8, launch: 3.8, holders: 1 },
  CURRENCY = { USD: '$', EUR: '€', CAD: 'C$' };
// The creature in the news: made-up headlines, shown as LATEST like the real ones. In the minute and a half before it
// attacks (creature.js), the warnings, the last landing just before it; as it arrives, the crawl glitches for a few
// seconds before stepping aside; once it's gone, the aftermath.
const OMENS = [
    'Sleep clinics report surge in identical nightmares',
    'Children\'s drawings of "the thing in the sky" baffle teachers',
    'Astronomers say several stars appear "in the wrong place"',
  ],
  AFTERMATH = [
    'New cults spring up worldwide after night-sky sightings',
    'Space agencies deny alien involvement, blame lost satellites on faulty hardware',
  ],
  GLITCH_FOR = 3000;

const wire = document.createElement('div');
wire.className = 'wire';
wire.hidden = true;
wire.innerHTML = '<button class="wire-tab" aria-expanded="true"><i></i>NEWS <b>◂</b></button><div class="wire-lane"><div class="wire-run"></div></div>';
document.body.append(wire);
const tab = wire.querySelector('.wire-tab'),
  lane = wire.querySelector('.wire-lane'),
  run = wire.querySelector('.wire-run');

let feed = {},
  ready = false, // the feed has something to show
  seen = remembered('sixhundred.wireSeen', {}), // headline url → times shown
  lastKind = null,
  launchTurn = 0,
  marketTurn = 0,
  x = 0,
  last = 0,
  paused = false,
  band = null, // the shareholders' current mood, to notice when it changes
  recovered = false, // back to full strength after a dip, not yet remarked on
  liftoff = false, // a launch has gone up, not yet remarked on
  stationDown = null, // a ground station that has just gone offline, not yet remarked on
  holdersNext = false,
  strange = [], // the creature's made-up headlines waiting their turn: { at, title }
  calls = [], // requesters' lines waiting their turn: { tag, cls, text, still }
  creature = false, // the creature's attack is under way
  glitchUntil = 0;

function remembered(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function remember(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
function fold(folded) {
  wire.classList.toggle('folded', folded);
  tab.setAttribute('aria-expanded', String(!folded));
  tab.querySelector('b').textContent = folded ? '▸' : '◂';
}
fold(remembered('sixhundred.wireFolded', false));
tab.addEventListener('click', () => {
  const folded = !wire.classList.contains('folded');
  fold(folded);
  remember('sixhundred.wireFolded', folded);
});
lane.addEventListener('pointerenter', () => (paused = true));
lane.addEventListener('pointerleave', () => (paused = false));

async function loadFeed() {
  try {
    const r = await fetch('api/feed');
    if (r.ok) feed = await r.json();
  } catch {}
  ready = !!(feed.news?.length || feed.launches?.length || feed.stocks?.length);
}
loadFeed();
setInterval(loadFeed, FEED_EVERY);

// items are built from elements and textContent, never innerHTML: headlines come from outside
const span = (text, cls) => {
  const s = document.createElement('span');
  if (cls) s.className = cls;
  s.textContent = text;
  return s;
};
function item(tag, cls, ...parts) {
  const el = document.createElement('span');
  el.className = 'wire-item';
  el.append(span(tag, `wire-tag ${cls}`), ...parts);
  return el;
}
const make = {
  news() {
    // once every headline has had its showings (a slow news day), they come round again, least shown first
    const all = feed.news || [],
      unretired = all.filter(a => (seen[a.url] || 0) < SHOWINGS),
      fresh = unretired.length ? unretired : all;
    if (!fresh.length) return null;
    const a = fresh.reduce((m, b) => ((seen[b.url] || 0) < (seen[m.url] || 0) ? b : m));
    seen[a.url] = (seen[a.url] || 0) + 1;
    remember('sixhundred.wireSeen', seen);
    const link = document.createElement('a');
    link.className = 'wire-link';
    link.textContent = a.title;
    if (/^https?:\/\//.test(a.url)) {
      link.href = a.url;
      link.target = '_blank';
      link.rel = 'noopener';
    }
    return item('LATEST', 'latest', span(a.site.toUpperCase(), 'wire-src'), link, span(ago(a.at), 'wire-muted'));
  },
  launch() {
    const soon = (feed.launches || []).filter(l => Date.parse(l.at) > Date.now());
    if (!soon.length) return null;
    const l = soon[launchTurn++ % soon.length];
    return item('COMING UP', 'coming', span(l.name), span(`launches ${until(l.at)}`, 'wire-muted'));
  },
  markets() {
    const all = feed.stocks || [];
    if (!all.length) return null;
    const start = (marketTurn++ * PER_MARKETS) % all.length,
      group = [...all, ...all].slice(start, start + Math.min(PER_MARKETS, all.length)),
      el = item('MARKETS', 'markets');
    for (const s of group) {
      const up = s.change >= 0;
      el.append(span(s.symbol, 'wire-src'), span(`${CURRENCY[s.currency] ?? ''}${s.close.toFixed(2)}${s.currency === 'GBp' ? 'p' : ''}`), span(`${up ? '▲' : '▼'}${Math.abs(s.change).toFixed(1)}%`, up ? 'wire-up' : 'wire-down'));
    }
    const day = group.map(s => s.date).sort().pop();
    el.append(span(`AT CLOSE ${new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).toUpperCase()}`, 'wire-muted'));
    return el;
  },
  holders() {
    if (liftoff) {
      liftoff = false;
      return item('SHAREHOLDERS', 'holders', span('Liftoff!!! Woohoo!'));
    }
    // only while that station is still offline: fixed before its turn came, it goes unsaid
    const down = stationDown;
    stationDown = null;
    if (down && state.offlineStations.has(down)) return outage(down);
    const line = situation().line;
    recovered = false;
    return item('SHAREHOLDERS', 'holders', span(line));
  },
};
function ago(iso) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return min < 60 ? 'just now' : min < 1440 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} d ago`;
}
function until(iso) {
  const min = Math.round((Date.parse(iso) - Date.now()) / 60000);
  return min < 60 ? `in ${Math.max(1, min)} min` : min < 2880 ? `in ${Math.round(min / 60)} h` : `in ${Math.round(min / 1440)} d`;
}
// what the shareholders make of the satellite count and the ground stations
function situation() {
  const n = satellites.length,
    up = satellites.filter(s => !s.lost).length,
    lost = n - up,
    [gUp, gN] = groundUp(),
    dark = gN - gUp,
    satsN = `${lost} satellite${lost === 1 ? '' : 's'}`,
    stationsN = `${dark} station${dark === 1 ? '' : 's'}`,
    stations = `${stationsN} down`,
    both = dark ? `${satsN} and ${stationsN} down` : `${satsN} down`;
  if (!lost && !dark)
    return { key: 'full', line: recovered ? "Phew, thought we'd enter Chapter 11." : `${n} of ${n} up, all ${gN} stations online. Keep up the good work.` };
  if (up / n < 0.95) return { key: 'bad', line: `${both}. The board would like a word.` };
  if (!lost) return { key: 'ground', line: `${stations}... Can we get our field engineers on this?` };
  return { key: 'few', line: 'A few satellites down... No need to panic...' };
}
// each item is drawn at random by WEIGHTS, never the same kind twice in a row except headlines; a kind with nothing to
// show (no launches in the feed, say) is passed over
function nextItem() {
  if (story.length) return story.shift();
  const due = strange.find(s => Date.now() >= s.at);
  if (due) {
    strange = strange.filter(s => s !== due);
    lastKind = 'news';
    return item('LATEST', 'latest', span(due.title), span('just now', 'wire-muted'));
  }
  calls = calls.filter(c => c.still());
  // never two requesters' lines in a row
  if (calls.length && lastKind !== 'call') {
    const c = calls.shift();
    lastKind = 'call';
    return item(c.tag, c.cls, span(c.text));
  }
  if (holdersNext) {
    holdersNext = false;
    lastKind = 'holders';
    return make.holders();
  }
  let kinds = Object.keys(WEIGHTS).filter(k => k === 'news' || k !== lastKind);
  while (kinds.length) {
    let r = Math.random() * kinds.reduce((t, k) => t + WEIGHTS[k], 0);
    const kind = kinds.find(k => (r -= WEIGHTS[k]) < 0) ?? kinds[kinds.length - 1],
      el = make[kind]();
    if (el) {
      lastKind = kind;
      return el;
    }
    kinds = kinds.filter(k => k !== kind);
  }
  return make.holders();
}

// a launch (credits.js) gets a cheer first; the new count is remarked on the next time the shareholders come round
addEventListener('sixhundred:liftoff', () => {
  liftoff = true;
  holdersNext = true;
});
// a ground station gone offline (ground.js): its region's users are heard from at once, slotted in just after the item
// coming on screen now (the ones further along are still out of sight, so nothing visibly jumps). With the crawl
// stopped (folded, or out of the way of an event), they're next once it rolls again. Either way, if the station is
// fixed before the line comes into view, it goes unsaid (frame).
function outage(name) {
  const el = item('SHAREHOLDERS', 'holders', span(`Users in ${STATIONS[name].region} are experiencing connection issues.`));
  el.dataset.station = name;
  return el;
}
const rolling = () => !wire.hidden && lane.clientWidth > 0 && !wire.classList.contains('folded') && !wire.classList.contains('quiet');
addEventListener('sixhundred:station-down', e => {
  if (!rolling()) {
    stationDown = e.detail;
    holdersNext = true;
    return;
  }
  const edge = lane.getBoundingClientRect().right,
    coming = [...run.children].find(c => c.getBoundingClientRect().right > edge);
  if (coming) coming.after(outage(e.detail));
  else run.append(outage(e.detail));
});
// The alien arc's news (aliens.js), under its own tag (UNCONFIRMED, MILITARY COMMS…): slotted in straight away the
// same way, or first in line once the crawl is rolling again.
let story = [];
export function storyNews(tag, cls, text) {
  const el = item(tag, cls, span(text));
  if (!rolling()) return story.push(el);
  const edge = lane.getBoundingClientRect().right,
    coming = [...run.children].find(c => c.getBoundingClientRect().right > edge);
  if (coming) coming.after(el);
  else run.append(el);
}

// The aliens' hack (aliens.js): while it lasts the crawl turns the hacked red and its text breaks up, new items too;
// off, everything puts itself back.
let hackNoise = 0;
export function storyGlitch(on) {
  clearInterval(hackNoise);
  wire.classList.toggle('glitch', on);
  wire.classList.toggle('alien', on);
  const leaves = () => [...run.querySelectorAll('span, a')].filter(n => !n.childElementCount);
  if (on)
    hackNoise = setInterval(() => {
      for (const n of leaves()) {
        n.dataset.was ??= n.textContent;
        n.textContent = noisy(n.dataset.was, 0.35);
      }
    }, 90);
  else
    for (const n of leaves())
      if (n.dataset.was != null) {
        n.textContent = n.dataset.was;
        delete n.dataset.was;
      }
}

// a requester's line (science.js) is next
addEventListener('sixhundred:call', e => calls.push(e.detail));

// the creature's headlines join the crawl from `from` ms on, `gap` ms apart
const queueStrange = (titles, from, gap) => titles.forEach((title, i) => strange.push({ at: Date.now() + from + i * gap, title }));
addEventListener('sixhundred:creature-stirs', () => queueStrange(OMENS, 0, 20000));
// as it arrives, the text on the crawl turns to noise, more of it each moment, then puts itself back once out of sight
function glitch() {
  const nodes = [...run.querySelectorAll('span, a')].filter(n => !n.childElementCount),
    was = nodes.map(n => n.textContent),
    t0 = Date.now();
  wire.classList.add('glitch');
  const timer = setInterval(() => {
    const p = 0.1 + (0.5 * (Date.now() - t0)) / GLITCH_FOR;
    nodes.forEach((n, i) => (n.textContent = noisy(was[i], p)));
  }, 90);
  setTimeout(() => {
    clearInterval(timer);
    nodes.forEach((n, i) => (n.textContent = was[i]));
    wire.classList.remove('glitch');
  }, GLITCH_FOR + 600);
}

// shown once SUDO has handed over and the feed has something; out of the way while a celestial event plays out.
// When the shareholders' mood changes, they speak next.
setInterval(() => {
  const on = ready && !!pacingStage() && !state.intro;
  wire.hidden = !on;
  document.body.classList.toggle('wire-on', on);
  const attack = activeEvent?.kind === 'kraken';
  if (attack && !creature) {
    glitchUntil = Date.now() + GLITCH_FOR;
    if (!wire.hidden) glitch();
  }
  if (!attack && creature) queueStrange(AFTERMATH, 30000, 60000);
  creature = attack;
  wire.classList.toggle('quiet', !!activeEvent && Date.now() >= glitchUntil);
  const key = situation().key;
  if (band && key !== band) {
    holdersNext = true;
    if (key === 'full') recovered = true;
  }
  band = key;
}, 1000);

// the crawl: items join on the right as the run needs them and leave once they've scrolled off the left
function frame(t) {
  const dt = Math.min(0.1, (t - last) / 1000);
  last = t;
  // the lane must have width on screen: on phones the crawl is hidden by CSS, and a hidden lane measures 0 wide, so
  // filling it would never end (and froze the page)
  if (rolling() && !paused) {
    const edge = lane.getBoundingClientRect().right;
    for (const c of run.querySelectorAll('[data-station]'))
      if (!state.offlineStations.has(c.dataset.station) && c.getBoundingClientRect().left > edge) c.remove();
    while (x + run.offsetWidth < lane.clientWidth + 200) run.append(nextItem());
    x -= SPEED * dt;
    const first = run.firstElementChild;
    if (first && x + first.offsetWidth < 0) {
      x += first.offsetWidth;
      first.remove();
    }
    run.style.transform = `translateX(${x}px)`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
