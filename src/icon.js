// The website's own icon, until the owner chooses a picture: the first letter of its name, in its colours.
import { wordsOn } from '../public/admin/model.js';
import { LETTERS } from './letters.js';

const SIZE = 192;
const TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc = bytes => (bytes.reduce((sum, byte) => TABLE[(sum ^ byte) & 255] ^ (sum >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
const number = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255];

/** One piece of a PNG: how long it is, its name, what it holds and a sum to check it. */
function piece(name, data) {
  const named = [...name].map(char => char.charCodeAt(0)).concat(data);
  return [...number(data.length), ...named, ...number(crc(named))];
}

/** Which drawing suits this name. An accent is left off: É is E. */
export const letterOf = name => {
  const first = name.normalize('NFKD').match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() ?? '';
  return Object.hasOwn(LETTERS, first) ? first : '';
};

/** A PNG, because Google doesn't show an SVG and an iPhone can't use one. */
export function letterIcon({ name, colours }) {
  const parts = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const under = parts(colours.accent);
  const over = parts(wordsOn(colours.accent, colours));
  const shades = Array.from({ length: 16 }, (_, n) => under.map((from, i) => Math.round(from + (over[i] - from) * n / 15))).flat();
  const drawing = Array.from(atob(LETTERS[letterOf(name)]), char => char.charCodeAt(0));
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...piece('IHDR', [...number(SIZE), ...number(SIZE), 4, 3, 0, 0, 0]), ...piece('PLTE', shades), ...piece('IDAT', drawing), ...piece('IEND', [])]);
}
