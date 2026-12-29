import { ctx } from './constellation.js';
import { activeEvent, eventTicketBody, openEventTicket, windowsBlocked } from './events/core.js';
import { openSat } from './panel.js';
import { state } from './state.js';

// SCID-UI alerts: an anomaly alert stays until the anomaly is resolved or the satellite is lost; the rest fade on their own.
// Clicking a fault's alert opens that satellite's uplink, with a crosshair on it on the rings.
const ALERT_LABELS = {
  thermal: 'THERMAL FAULT',
  power: 'POWER INSTABILITY',
  solar: 'SOLAR ARRAY MISALIGNED',
  wheel: 'REACTION WHEEL FAULT',
  process: 'CPU OVERLOAD',
  orbit: 'ORBITAL DECAY',
  startracker: 'STAR TRACKER LOST LOCK',
  contact: 'MISSED CONTACT WINDOW',
};
const alertsEl = document.getElementById('alerts'),
  MAX_ALERTS = 4;
let alerts = [];
export const satTag = s => `SAT ${String(s.id).padStart(3, '0')}`;
const countdownText = s => (s.anomalyType === 'orbit' ? `Impact in ${s.countdown}s` : `Lost in ${s.countdown}s if unresolved`);
// Phones show alerts as one-line pills: the title plus a short tag on the right (seconds left, or the event countdown).
// Only two show at once (emergencies always show); the rest fold behind a "+N more" pill. On a laptop the tag and the
// pill are hidden by CSS and the fold class has no effect, so the laptop layout is unchanged.
function shortText(a) {
  if (a.event) {
    if (a.event.phase === 'running') return 'LIVE';
    if (a.event.kind === 'kraken' || a.event.kind === 'aliens') return '';
    return `${Math.floor(a.event.left / 60)}:${String(a.event.left % 60).padStart(2, '0')}`;
  }
  return a.sticky && a.sat ? `${a.sat.countdown}s` : '';
}
const moreEl = document.createElement('button');
moreEl.className = 'alerts-more';
moreEl.onclick = () => {
  alertsEl.classList.toggle('expanded');
  foldForPhones();
};
alertsEl.appendChild(moreEl);
function foldForPhones() {
  let shown = 0,
    folded = 0;
  alerts.forEach(a => {
    const fold = !a.emergency && shown++ >= 2;
    a.el.classList.toggle('folded', fold);
    if (fold) folded++;
  });
  if (!folded) alertsEl.classList.remove('expanded');
  moreEl.textContent = alertsEl.classList.contains('expanded') ? 'show less' : `+${folded} more`;
  moreEl.classList.toggle('show', folded > 0);
}
// stack: repeats of one kind (the creature's TAKEN tickets) fold into a single ticket, newest on top with a count badge
export function pushAlert({ sat = null, event = null, title, body, crit = false, sticky = false, emergency = false, stack = null }) {
  const held = stack && alerts.find(x => x.stack === stack);
  if (held) return restack(held, sat, title, body);
  const el = document.createElement('div');
  el.className = 'alert' + (crit ? ' crit' : '') + (emergency ? ' emergency' : '');
  // a problem ticket can't be dismissed: it leaves only when the satellite is fixed or lost
  el.innerHTML =
    (sticky ? '' : '<button class="alert-x" aria-label="Dismiss">×</button>') +
    '<div class="alert-head"><span class="alert-icon">🛰️</span><span class="alert-app">SCID-UI ALERTS' +
    (emergency ? ' · EMERGENCY' : '') +
    '</span><span class="alert-time">now</span></div><div class="alert-title"></div><div class="alert-body"></div><span class="alert-short"></span>';
  el.querySelector('.alert-title').textContent = title;
  el.querySelector('.alert-body').textContent = body;
  const a = { sat, event, type: sat?.anomalyType, sticky, emergency, stack, n: 1, el, born: Date.now() };
  el.querySelector('.alert-short').textContent = shortText(a);
  el.onclick = e => {
    if (e.target.closest('.alert-x')) dismissAlert(a);
    else if (a.event) openEventTicket(a.event);
    else if (a.sat && !windowsBlocked()) openSat(a.sat);
  };
  alertsEl.prepend(el);
  alerts.unshift(a);
  if (!sticky) a.timer = setTimeout(() => dismissAlert(a), 6000);
  while (alerts.length > MAX_ALERTS) dismissAlert([...alerts].reverse().find(x => !x.sticky) || alerts[alerts.length - 1]); // drop the oldest passing alert first
  foldForPhones();
}
function restack(a, sat, title, body) {
  a.n++;
  a.sat = sat;
  a.born = Date.now();
  a.el.querySelector('.alert-title').textContent = `${title} · +${a.n - 1} more`;
  a.el.querySelector('.alert-body').textContent = body;
  if (!a.badge) {
    a.badge = document.createElement('span');
    a.badge.className = 'alert-badge';
    a.el.append(a.badge);
  }
  a.badge.textContent = a.n;
  a.el.classList.add('stacked');
  a.el.classList.toggle('two', a.n === 2);
  // each new one keeps the stack up for its full six seconds
  clearTimeout(a.timer);
  a.timer = setTimeout(() => dismissAlert(a), 6000);
}
function dismissAlert(a) {
  if (!alerts.includes(a)) return;
  alerts = alerts.filter(x => x !== a);
  clearTimeout(a.timer);
  a.el.classList.add('out');
  setTimeout(() => a.el.remove(), 300);
  foldForPhones();
}
export function clearAlerts() {
  alerts.slice().forEach(dismissAlert);
}
export function pushAnomalyAlert(s) {
  pushAlert({
    sat: s,
    title: `${satTag(s)} · ${ALERT_LABELS[s.anomalyType] || 'ANOMALY'}`,
    body: countdownText(s),
    crit: true,
    sticky: true,
  });
}
export function updateAlerts() {
  alerts.slice().forEach(a => {
    if (a.event) {
      if (activeEvent !== a.event) {
        dismissAlert(a);
        return;
      }
      a.el.querySelector('.alert-body').textContent = eventTicketBody(a.event);
    } else if (a.sticky) {
      if (!a.sat.anomaly || a.sat.anomalyType !== a.type || a.sat.countdown <= 0) {
        dismissAlert(a);
        return;
      }
      a.el.querySelector('.alert-body').textContent = countdownText(a.sat);
    }
    a.el.querySelector('.alert-short').textContent = shortText(a);
    const mins = Math.floor((Date.now() - a.born) / 60000);
    a.el.querySelector('.alert-time').textContent = mins >= 3 ? 'a while ago' : mins ? `${mins}m ago` : 'now';
  });
}
// the ticket element showing a satellite's fault, if there is one
export const alertElFor = s => alerts.find(a => a.sat === s)?.el;
// and the EMERGENCY ticket for a celestial event
export const alertElForEvent = ev => alerts.find(a => a.event === ev)?.el;
export function drawHighlight(t) {
  state.highlighted = state.highlighted.filter(s => !s.lost);
  state.highlighted.forEach(s => s.sx != null && drawCrosshair(s, t));
}
function drawCrosshair(s, t) {
  const x = s.sx,
    y = s.sy,
    r = 16 + Math.sin(t * 0.006) * 1.5,
    k = 6,
    age = Math.max(0, t - state.highlightAt),
    rgb = s.anomalyType === 'kraken' ? '176,108,224' : s.anomaly ? '255,77,77' : '230,231,228'; // red while faulty, white once recovered
  ctx.strokeStyle = `rgb(${rgb})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); // corner-bracket target around the satellite
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].forEach(([dx, dy]) => {
    ctx.moveTo(x + dx * r, y + dy * (r - k));
    ctx.lineTo(x + dx * r, y + dy * r);
    ctx.lineTo(x + dx * (r - k), y + dy * r);
  });
  ctx.stroke();
  ctx.lineWidth = 1;
  if (age < 900) {
    ctx.beginPath();
    ctx.arc(x, y, 14 + age * 0.07, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${rgb},${1 - age / 900})`;
    ctx.stroke();
  } // one ripple to draw the eye
}
