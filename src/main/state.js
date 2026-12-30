// The few values several modules both read and change: the satellite open in the side panel, and the
// satellites under a crosshair (one, or a whole event group) with when that crosshair appeared.
// intro: while SUDO's first-shift walkthrough runs, random anomalies, science requests and celestial events wait.
// science / launch: a science window (or its dive) or the launch window is open; a celestial event that comes due waits
// for it to close.
// faultsAfter: no new everyday fault before this time (performance.now()), e.g. a breather after the creature leaves.
// eventsAfter: likewise for celestial events: none before this time.
// sudoScience: SUDO is introducing the first science request, so no other request arrives until it's been opened.
// sudoSpectrum: an exoplanet spectrum just showed something strange ('freon' or 'element'); SUDO remarks on it.
// teaseDue: the first celestial event is over, so hosted payload requests now offer galaxy classification (where the
// creature first shows itself) until it's been seen. krakenAwaitsTease: the creature came due before that, and waits.
export const state = {
  selected: null,
  highlighted: [],
  highlightAt: 0,
  intro: false,
  science: false,
  launch: false,
  faultsAfter: 0,
  eventsAfter: 0,
  sudoScience: false,
  teaseDue: false,
  krakenAwaitsTease: false,
  sudoSpectrum: null,
  arc: false, // the alien arc (aliens.js) is under way: no other big event until it's over
  arcFocus: false, // the arc's hack and wave 1, and wave 2 to the end: science requests go away, as during a wave
  offlineStations: new Set(), // ground stations offline right now (ground.js), which the terminal routes around
};
// The creature's first appearance is a glimpse inside a galaxy classification request, and the attack never comes
// before it. Seen once in this browser, it's done (the science window, on the same origin, records it). With no
// storage there's no record to wait on, so the creature isn't held back.
// How many strange spectra the exoplanet atmosphere request has found in this browser: the first shows Freon, the
// second an unknown element (the science window records them). The UFOs are to wait for both. With no storage, counted
// as done.
export function spectraSeen() {
  try {
    return Number(localStorage.getItem('sixhundred.spectraSeen')) || 0;
  } catch {
    return 2;
  }
}
export function teaseSeen() {
  try {
    return !!localStorage.getItem('sixhundred.thingSeen');
  } catch {
    return true;
  }
}
