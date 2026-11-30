import { activeFaults, scheduleAnomaly, trySpawnAnomaly } from './anomalies.js';
import { activeEvent, eventDue, eventHeld, eventIncoming, eventRepeats, eventsResting } from './events/core.js';
import { scheduleKraken, triggerKraken } from './events/creature.js';
import { scheduleDebris, triggerDebris } from './events/debris.js';
import { scheduleFlare, triggerFlare } from './events/flare.js';
import { scheduleGRB, triggerGRB } from './events/grb.js';
import { groundOpen, groundReady, groundShown, startGround, triggerGround } from './ground.js';
import { pushScience } from './science.js';
import { state } from './state.js';

// Pacing: how a visit ramps up, so there's time to read, enjoy and do, and something new keeps turning up. Once SUDO
// hands over (or is skipped):
//   opening  faults one at a time until two have come and gone (SUDO's guided fault came before, and isn't counted)
//   ground   SUDO's walkthrough has brought the first ground station incident by now; if it was skipped, it comes here,
//            on a quiet screen so it's seen. The next stage waits until it's fixed or the station has gone offline.
//            Incidents come on their own after that
//   event    then the first celestial event: a random flare, gamma-ray burst or debris field, never the creature
//   calm     90–120 s of quiet once it's over, with a fresh science request: no faults
//   warm     about six minutes of single faults with 45–75 s gaps; celestial events every 2–3 minutes, and the
//            creature can turn up a minute or two in
//   busy     up to two faults at once, a new one every 20–40 s; events on their own schedules
// An event never lands on top of a fault ticket: one that comes due waits for the open faults to clear. Each is
// followed by a quiet spell with no other event, and the same kind never comes twice in a row (core.js).
// Science requests run on their own schedule throughout.
const EVENTS = { flare: triggerFlare, grb: triggerGRB, debris: triggerDebris };
const between = (a, b) => a + Math.random() * (b - a),
  now = () => performance.now() / 1000,
  eventBusy = () => !!activeEvent || eventIncoming || eventHeld() || eventDue();
let stage = null,
  until = 0, // the next fault (or the first event) comes no sooner than this
  warmEnd = 0,
  nextEvent = 0,
  tries = [], // events still to try for the first one: one may not be possible right then (a flare needs sunlit satellites)
  ended = 0;
const live = new Set(); // faults under way, to notice when one ends

function tick() {
  // count faults as they end, fixed or lost; the next one waits a little after each
  const faults = activeFaults(),
    t = now();
  live.forEach(s => {
    if (faults.includes(s)) return;
    live.delete(s);
    ended++;
    until = Math.max(until, t + (stage === 'warm' ? between(45, 75) : between(15, 20)));
  });
  faults.forEach(s => live.add(s));
  if (stage === 'opening') {
    if (ended >= 2) {
      stage = 'ground';
      until = t + 10;
    } else if (!faults.length && t >= until) trySpawnAnomaly(1);
  } else if (stage === 'ground') {
    if (!groundShown()) {
      if (t >= until && groundReady()) triggerGround();
    } else if (!groundOpen()) {
      stage = 'event';
      until = t + 10;
      tries = Object.values(EVENTS).sort(() => Math.random() - 0.5);
      startGround();
    }
  } else if (stage === 'event') {
    if (eventBusy()) stage = 'eventLive';
    else if (t >= until) {
      if (tries.length) tries.pop()();
      else startCalm(t); // none could start: move on
    }
  } else if (stage === 'eventLive') {
    if (!eventBusy()) startCalm(t);
  } else if (stage === 'calm') {
    if (t >= until) {
      stage = 'warm';
      warmEnd = t + 360;
      nextEvent = t + between(120, 180);
      until = t + 5;
      setTimeout(
        () => {
          triggerKraken();
          scheduleKraken();
        },
        between(60, 120) * 1000,
      );
    }
  } else if (stage === 'warm') {
    if (t >= warmEnd) return goBusy();
    if (!faults.length && t >= until) trySpawnAnomaly(1);
    // an event that comes due during the quiet spell after the creature waits for it to end, rather than being skipped
    const kinds = Object.keys(EVENTS).filter(k => !eventRepeats(k));
    if (t >= nextEvent && !eventBusy() && !eventsResting()) {
      EVENTS[kinds[Math.floor(Math.random() * kinds.length)]]();
      nextEvent = t + between(120, 180);
    }
  }
}
function startCalm(t) {
  stage = 'calm';
  until = t + between(90, 120);
  // from here, requests lead with galaxy classification until the creature's glimpse in it has been seen
  state.teaseDue = true;
  pushScience();
}
function goBusy() {
  stage = 'busy';
  scheduleAnomaly();
  scheduleGRB();
  scheduleFlare();
  scheduleDebris();
}
setInterval(tick, 1000);
// SUDO hands over (or is skipped): start the opening. Once a visit; replaying the walkthrough doesn't restart it.
export function startPacing() {
  if (stage) return;
  stage = 'opening';
  until = now() + 10;
}
export const pacingStage = () => stage;
