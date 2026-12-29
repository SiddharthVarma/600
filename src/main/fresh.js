// Picking what comes next so it feels random without streaks: each choice's chance goes with how many picks ago it last
// came up, squared, so the one just had is rare and one long missing is likely, but nothing is ever ruled out or due.
// One not had yet counts as unseen picks ago. like gives some choices extra weight (a change of scene, say).
export function fresh(unseen) {
  let n = 0;
  const last = {};
  return {
    latest: null,
    pick(choices, like = () => 1) {
      const w = choices.map(k => (last[k] == null ? unseen : n - last[k] + 1) ** 2 * like(k));
      let r = Math.random() * w.reduce((a, b) => a + b, 0);
      return choices.find((_, i) => (r -= w[i]) < 0) ?? choices.at(-1);
    },
    saw(k) {
      last[k] = ++n;
      this.latest = k;
    },
  };
}
