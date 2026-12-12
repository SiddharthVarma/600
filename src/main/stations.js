// The ground stations satellites are commanded through: where each is ([latitude, longitude]) and the region whose
// users it serves. Each satellite has its own station (its id, round the list); while that one's offline, the terminal
// reroutes through the nearest station that isn't (terminal.js), and the shareholders hear from the region (wire.js).
export const STATIONS = {
  SVALBARD: { at: [78.2, 15.4], region: 'the Arctic' },
  INUVIK: { at: [68.4, -133.7], region: 'northern Canada' },
  KOCHI: { at: [9.9, 76.3], region: 'southern India' },
  DUBLIN: { at: [53.3, -6.3], region: 'Ireland' },
  TENERIFE: { at: [28.3, -16.5], region: 'the Canary Islands' },
  BEIJING: { at: [39.9, 116.4], region: 'northern China' },
  GOONHILLY: { at: [50.05, -5.2], region: 'the UK' },
  ADELAIDE: { at: [-34.9, 138.6], region: 'South Australia' },
  PERTH: { at: [-31.95, 115.9], region: 'Western Australia' },
  TIRANE: { at: [41.3, 19.8], region: 'the Balkans' },
  PUNE: { at: [18.5, 73.9], region: 'western India' },
  PALESTINE: { at: [31.5, 34.45], region: 'the eastern Mediterranean' },
  MALTA: { at: [35.9, 14.5], region: 'the Mediterranean' },
  HOUSTON: { at: [29.8, -95.4], region: 'Texas' },
  SEATTLE: { at: [47.6, -122.3], region: 'the Pacific Northwest' },
  SANTIAGO: { at: [-33.4, -70.7], region: 'Chile' },
  'SAO PAULO': { at: [-23.5, -46.6], region: 'Brazil' },
  ABUJA: { at: [9.1, 7.5], region: 'Nigeria' },
  'DAR ES SALAAM': { at: [-6.8, 39.3], region: 'East Africa' },
  DURBAN: { at: [-29.9, 31.0], region: 'South Africa' },
};
export const UPLINK_STATIONS = Object.keys(STATIONS);

// the angle between two places on the globe (great circle), enough to rank which is closest
function apart([la1, lo1], [la2, lo2]) {
  const r = Math.PI / 180,
    h = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(h));
}
// the closest station to `name` that isn't in `offline`
export function nearestStation(name, offline) {
  const at = STATIONS[name].at;
  return UPLINK_STATIONS.filter(n => n !== name && !offline.has(n)).reduce((best, n) =>
    apart(at, STATIONS[n].at) < apart(at, STATIONS[best].at) ? n : best,
  );
}
