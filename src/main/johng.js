// Sergeant John G (MILITARY COMMS), as he shows on a video call: pixel art at 160 × 100. A grizzled commander: a
// salt-and-pepper buzz cut, three claw scars down the left side of his head (bare lines through the hair, pale on the
// skin, one cutting through his eyebrow), a lean weathered face with a hard jaw, deep-set steel-blue eyes, grey stubble,
// olive fatigues with sergeant's chevrons, dog tags and a headset. Never smiles: shut, his mouth is a flat line turned
// down at the corners.
// mouth: 0 shut, 1 talking, 2 shouting. red: 0..1, how flushed he is (shouting). blink: eyes shut. dx, dy: a jolt.
const SKIN = '#b98263',
  SKIN_D = '#946146',
  SKIN_DD = '#6c4332',
  FLUSH = '#c9523f',
  SCAR = '#c9937d',
  SCAR_D = '#85513f';
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)),
  mix = (a, b, k) => `rgb(${hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * k))})`;

export function john(x, { mouth = 0, red = 0, blink = false, t = 0, dx = 0, dy = 0 } = {}) {
  const R = (a, b, w, h, c) => {
    x.fillStyle = c;
    x.fillRect(a + dx, b + dy, w, h);
  };
  const all = list => list.forEach(r => R(...r));
  const skin = mix(SKIN, FLUSH, red * 0.3),
    skinD = mix(SKIN_D, '#9c4636', red * 0.3);
  // the room behind him: a dim ops room, a wall map with a blinking marker, a flag stand, a strip light
  all([
    [0, 0, 160, 100, '#141b17'],
    [0, 0, 160, 6, '#1b231f'],
    [20, 2, 50, 2, '#4a5a45'],
    [8, 14, 42, 28, '#0f1613'],
    [9, 15, 40, 26, '#16302a'],
    [118, 10, 2, 60, '#3a3a2c'],
    [120, 12, 22, 14, '#58612f'],
    [120, 12, 22, 4, '#6d7a3a'],
    [0, 78, 160, 22, '#101512'],
  ]);
  for (let i = 0; i < 6; i++) R(12 + i * 6, 18 + (i % 3) * 6, 4, 3, '#24493f');
  if (Math.floor(t / 500) % 2) R(36, 24, 2, 2, '#ff5964');
  // shoulders and chest in olive fatigues, the open collar and a T-shirt under it
  all([
    [28, 74, 104, 26, '#4c5a33'],
    [22, 80, 116, 20, '#4c5a33'],
    [22, 86, 10, 14, '#3c4828'],
    [128, 86, 10, 14, '#3c4828'],
    [40, 74, 80, 4, '#566639'],
    [62, 72, 36, 8, '#3a4626'],
    [70, 72, 20, 10, '#5a5f4a'],
  ]);
  // sergeant's stripes on each shoulder: three chevrons
  for (const sx of [38, 122])
    for (let i = 0; i < 3; i++)
      for (let k = 0; k < 6; k++) {
        R(sx - 6 + k, 85 + i * 4 - k * 0.6, 1, 2, '#d8c46a');
        R(sx + 5 - k, 85 + i * 4 - k * 0.6, 1, 2, '#d8c46a');
      }
  // a name tape, and dog tags on a chain
  all([
    [99, 88, 14, 4, '#2f3820'],
    [100, 89, 12, 2, '#9aa070'],
  ]);
  for (let i = 0; i < 6; i++) {
    R(72 + i, 74 + i * 1.2, 1, 1, '#9aa0a2');
    R(88 - i, 74 + i * 1.2, 1, 1, '#9aa0a2');
  }
  all([
    [78, 81, 4, 6, '#b8bec0'],
    [81, 82, 4, 6, '#d3d8d9'],
    [79, 82, 2, 1, '#7c8284'],
  ]);
  // a corded neck; the head long and lean, a hard square jaw, high cheekbones over hollow cheeks; ears close in
  all([
    [66, 58, 28, 18, skinD],
    [68, 58, 24, 16, skin],
    [71, 61, 2, 12, skinD],
    [87, 61, 2, 12, skinD],
    [58, 20, 44, 44, skin],
    [60, 62, 40, 3, skin],
    [64, 65, 32, 2, skinD],
    [62, 63, 2, 2, skinD],
    [96, 63, 2, 2, skinD],
    [58, 20, 3, 42, skinD],
    [99, 20, 3, 42, skinD],
    [61, 47, 4, 9, skinD],
    [95, 47, 4, 9, skinD],
    [55, 35, 3, 12, skinD],
    [102, 35, 3, 12, skinD],
    [56, 37, 1, 8, SKIN_DD],
    [103, 37, 1, 8, SKIN_DD],
  ]);
  // the buzz cut: a short grey cap with dark and light flecks, the hairline a little high at the temples
  all([
    [58, 13, 44, 10, '#7f7c76'],
    [60, 11, 40, 3, '#86837d'],
    [57, 18, 2, 14, '#6f6c67'],
    [101, 18, 2, 14, '#6f6c67'],
    [58, 22, 4, 2, skin],
    [98, 22, 4, 2, skin],
  ]);
  for (let i = 0; i < 70; i++) {
    const a = 58 + ((i * 29) % 44),
      b = 11 + ((i * 17) % 12);
    if (b < 23 || a < 60 || a > 99) R(a, b, 1, 1, i % 3 ? '#4a4844' : '#aaa7a0');
  }
  // the scars
  for (const [x0, y1] of [
    [64, 50],
    [68, 47],
    [72, 34],
  ])
    for (let y = 12; y < y1; y++) {
      const sx = Math.round(x0 - (y - 12) * 0.28);
      if (y < 23) R(sx, y, 1, 1, '#9d7562');
      else {
        R(sx, y, 1, 1, SCAR);
        if (y % 2) R(sx + 1, y, 1, 1, SCAR_D);
      }
    }
  // forehead creases (deeper when he shouts), heavy brows dragged down in the middle, deep-set eyes, crow's feet
  all([
    [72, 26, 20, 1, skinD],
    [74, 29, 16, 1, skinD],
    [62, 33, 14, 3, '#5f5b56'],
    [84, 33, 14, 3, '#5f5b56'],
    [72, 35, 5, 2, '#5f5b56'],
    [83, 35, 5, 2, '#5f5b56'],
    [68, 33, 1, 3, SCAR],
    [62, 36, 14, 7, SKIN_DD],
    [84, 36, 14, 7, SKIN_DD],
    [59, 39, 2, 1, skinD],
    [59, 41, 2, 1, skinD],
    [99, 39, 2, 1, skinD],
    [99, 41, 2, 1, skinD],
  ]);
  if (mouth === 2) R(70, 31, 24, 1, SKIN_DD);
  if (blink)
    all([
      [64, 40, 10, 1, '#3c241c'],
      [86, 40, 10, 1, '#3c241c'],
    ]);
  else
    all([
      [64, 38, 10, 3, '#e6e0d4'],
      [86, 38, 10, 3, '#e6e0d4'],
      [68, 38, 3, 3, '#5e85a3'],
      [89, 38, 3, 3, '#5e85a3'],
      [69, 39, 1, 1, '#13181c'],
      [90, 39, 1, 1, '#13181c'],
      [64, 37, 10, 1, '#3c241c'],
      [86, 37, 10, 1, '#3c241c'],
    ]);
  // a straight, hard nose, and the lines from it to the mouth
  all([
    [78, 37, 4, 13, skinD],
    [79, 37, 2, 12, skin],
    [76, 49, 8, 3, skinD],
    [77, 51, 2, 1, SKIN_DD],
    [81, 51, 2, 1, SKIN_DD],
    [71, 52, 1, 5, SKIN_DD],
    [88, 52, 1, 5, SKIN_DD],
  ]);
  // a flush when he's angry
  if (red > 0.05) {
    x.globalAlpha = red * 0.45;
    all([
      [62, 44, 10, 6, FLUSH],
      [88, 44, 10, 6, FLUSH],
      [70, 24, 20, 6, FLUSH],
    ]);
    x.globalAlpha = 1;
  }
  // salt-and-pepper stubble on the jaw and chin
  for (let i = 0; i < 70; i++) {
    const a = 60 + ((i * 37) % 40),
      b = 53 + ((i * 13) % 13);
    if (b > 59) R(a, b, 1, 1, i % 4 ? '#6d5446' : '#b9b3aa');
  }
  // the mouth: shut, a hard flat line turned down at the corners; talking, a narrow grim opening; shouting, wide open
  if (mouth === 0)
    all([
      [73, 57, 14, 1, '#3e2219'],
      [72, 58, 1, 1, '#3e2219'],
      [87, 58, 1, 1, '#3e2219'],
    ]);
  else if (mouth === 1)
    all([
      [74, 56, 12, 4, '#3e1512'],
      [75, 56, 10, 1, '#b8afa2'],
      [73, 58, 1, 2, '#3e2219'],
      [86, 58, 1, 2, '#3e2219'],
    ]);
  else
    all([
      [70, 54, 20, 10, '#3e1210'],
      [71, 54, 18, 2, '#ddd5c6'],
      [73, 60, 14, 2, '#9c3d36'],
      [70, 54, 1, 10, SKIN_DD],
      [89, 54, 1, 10, SKIN_DD],
    ]);
  // the headset: a band over the hair, an earpiece, a mic boom down to the corner of his mouth
  all([
    [54, 16, 2, 22, '#22272a'],
    [50, 34, 6, 14, '#2b3135'],
    [51, 36, 4, 10, '#3c444a'],
    [55, 47, 4, 2, '#2b3135'],
    [58, 49, 4, 2, '#2b3135'],
    [61, 51, 4, 2, '#2b3135'],
    [64, 53, 3, 2, '#2b3135'],
    [66, 54, 4, 3, '#111'],
  ]);
  // spit, flying, when he really shouts
  if (mouth === 2 && red > 0.6)
    for (let i = 0; i < 5; i++) {
      const k = (t / 333 + i * 0.37) % 1;
      R(80 + (i - 2) * 9 * k, 60 - 8 * k + 20 * k * k, 1, 1, '#e8efe8');
    }
}
// the webcam look over the frame: scanlines and a little static
export function webcam(x) {
  x.fillStyle = 'rgba(0,0,0,.18)';
  for (let y = 0; y < 100; y += 2) x.fillRect(0, y, 160, 1);
  for (let i = 0; i < 60; i++) {
    x.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    x.fillRect(Math.random() * 160, Math.random() * 100, 1, 1);
  }
}
