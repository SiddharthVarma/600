import { activeEvent } from './events/core.js';
import { satellites } from './constellation.js';
import { groundUp } from './ground.js';
import { pacingStage } from './pacing.js';
import { state } from './state.js';

// NEWS: a news crawl along the bottom edge. Real headlines (LATEST), the next launches (COMING UP) and the day's closing
// prices (MARKETS) come from api/feed (functions/sixhundred/api/feed.js); between them, SHAREHOLDERS comment on how
// the satellites and ground stations are doing. It appears once SUDO hands over, steps aside during celestial events,
// pauses under the pointer, and folds to its tab on a click (remembered). Headlines go unseen ones first, each resting
// after a few showings in this browser until the rest have had theirs; launches, prices and shareholders keep coming
// round. The feed is fetched again every 10 minutes, so new headlines arrive without a reload. With no feed at all it
// stays hidden.
const FEED_EVERY = 600000, // ms between feed refreshes; the server caches each source for longer anyway
  SPEED = 40, // px per second
  SHOWINGS = 3,
  PER_MARKETS = 5, // stocks per MARKETS item, rotating through the list
  // how often each kind turns up: about one in four each for prices and launches, headlines most of the rest,
  // shareholders least (though they speak up at once when the fleet's state changes, or on a launch)
  WEIGHTS = { news: 5, markets: 3.8, launch: 3.8, holders: 1 },
  CURRENCY = { USD: '$', EUR: '€', CAD: 'C$' };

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
  holdersNext = false;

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

// shown once SUDO has handed over and the feed has something; out of the way while a celestial event plays out.
// When the shareholders' mood changes, they speak next.
setInterval(() => {
  const on = ready && !!pacingStage() && !state.intro;
  wire.hidden = !on;
  document.body.classList.toggle('wire-on', on);
  wire.classList.toggle('quiet', !!activeEvent);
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
  if (!wire.hidden && !paused && !wire.classList.contains('folded') && !wire.classList.contains('quiet')) {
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
