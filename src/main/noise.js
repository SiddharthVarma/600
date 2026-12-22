// The creature's noise: as it arrives, text it touches (the news crawl, the science requests, LAUNCH) breaks up into
// blocks. noisy turns about a share p of the letters in s into them, different ones each call; spaces stay.
const NOISE = '░▒▓█';
export const noisy = (s, p) =>
  Array.from(s, c => (c.trim() && Math.random() < p ? NOISE[Math.floor(Math.random() * NOISE.length)] : c)).join('');
