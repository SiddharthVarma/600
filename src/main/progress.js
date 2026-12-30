// What this browser has done, kept across visits, for the endgame: every kind of science request and every kind of
// fault completed, a few launches, a few ground incidents fixed. Once all of that is in, the alien arc can start
// (events/aliens.js). It also remembers how far through the arc the player got, so a visit that ends mid-arc picks up at
// the next wave, and whether the arc is over for good.
// A test run (the ?endgame backdoor, or triggerEndgame() from the console) saves nothing, so it can be run again and
// again without touching real progress.
const KEY = 'sixhundred.progress';
// keep in step with science.js (REQUESTS) and anomalies.js (FAULTS)
const EARTH = ['penguins', 'whales', 'wildfire', 'flamingos', 'aircraft', 'oil', 'darkships', 'railyard'],
  SPACE = ['interstellar', 'supernova', 'exoplanet', 'atmosphere', 'galaxies'],
  SCIENCE = [...EARTH, ...SPACE],
  FAULTS = ['thermal', 'wheel', 'power', 'process', 'orbit', 'solar', 'startracker', 'contact'],
  LAUNCHES = 2,
  GROUND_FIXES = 3;
let testing = false;
export const setTesting = on => (testing = on);
export const isTesting = () => testing;

function read() {
  try {
    return { science: [], faults: [], launches: 0, ground: 0, arc: null, done: false, ...JSON.parse(localStorage.getItem(KEY)) };
  } catch {
    return { science: [], faults: [], launches: 0, ground: 0, arc: null, done: false };
  }
}
function write(p) {
  if (testing) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // no storage: progress isn't kept, and the arc never comes on its own (the backdoor still works)
  }
}
const add = (list, item) => (list.includes(item) ? list : [...list, item]);
export function noteScience(kind) {
  const p = read();
  write({ ...p, science: add(p.science, kind) });
}
export function noteFault(type) {
  const p = read();
  if (FAULTS.includes(type)) write({ ...p, faults: add(p.faults, type) });
}
export function noteLaunch() {
  const p = read();
  write({ ...p, launches: p.launches + 1 });
}
export function noteGroundFix() {
  const p = read();
  write({ ...p, ground: p.ground + 1 });
}
// ready for the arc: everything done, and the arc not already finished
export function endgameReady() {
  const p = read();
  const all = (need, have) => need.every(k => have.includes(k));
  return !p.done && all(SCIENCE, p.science) && all(FAULTS, p.faults) && p.launches >= LAUNCHES && p.ground >= GROUND_FIXES;
}
// the beat to pick up at, if a visit ended mid-arc (null: not started)
export const arcSaved = () => read().arc;
export function saveArc(beat) {
  const p = read();
  write({ ...p, arc: beat });
}
export function finishArc() {
  const p = read();
  write({ ...p, arc: null, done: true });
}
// for the console: what's still missing
export function progressReport() {
  const p = read();
  return {
    science: SCIENCE.filter(k => !p.science.includes(k)),
    faults: FAULTS.filter(k => !p.faults.includes(k)),
    launches: `${p.launches}/${LAUNCHES}`,
    ground: `${p.ground}/${GROUND_FIXES}`,
    arc: p.arc,
    done: p.done,
    ready: endgameReady(),
  };
}
