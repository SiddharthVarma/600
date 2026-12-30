// The aliens' symbols: 7×7 pixel glyphs, mirrored left to right, drawn from a seed (the same seed always gives the same
// symbol) and returned as an image URL. Wave 2's cipher key uses them for their digits; hacked SUDO's lines flicker
// with them.
const drawn = {};
export function glyph(seed, col = '#d7b8ff') {
  const key = seed + col;
  if (drawn[key]) return drawn[key];
  let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647,
    c = document.createElement('canvas');
  c.width = c.height = 7;
  const g = c.getContext('2d');
  g.fillStyle = col;
  for (let y = 0; y < 7; y++)
    for (let x = 0; x < 4; x++)
      if (r() < 0.5 || (x === 3 && r() < 0.5)) {
        g.fillRect(x, y, 1, 1);
        g.fillRect(6 - x, y, 1, 1);
      }
  return (drawn[key] = c.toDataURL());
}
