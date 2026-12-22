// Makes a .zip file from small text files, without compressing them. Used for the Obsidian download.
const TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});
const crc = bytes => (bytes.reduce((value, byte) => TABLE[(value ^ byte) & 255] ^ (value >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** numbers([2, 5], [4, 9]) is 5 in 2 bytes then 9 in 4 bytes, smallest byte first. */
const numbers = (...pairs) => pairs.flatMap(([size, value]) => Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 255));

const size = parts => parts.reduce((sum, part) => sum + part.length, 0);

/** files is { 'folder/name.txt': 'words' }. */
export function zip(files) {
  const out = [];
  const index = [];
  const encoder = new TextEncoder();
  for (const [path, text] of Object.entries(files)) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    // Version 2.0, names in UTF-8, not compressed, 1 January 2026.
    const about = numbers([2, 20], [2, 0x0800], [2, 0], [2, 0], [2, (46 << 9) | (1 << 5) | 1], [4, crc(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]);
    index.push(numbers([4, 0x02014b50], [2, 20]), about, numbers([2, 0], [2, 0], [2, 0], [4, 0], [4, size(out)]), name);
    out.push(numbers([4, 0x04034b50]), about, name, data);
  }
  const count = Object.keys(files).length;
  const end = numbers([4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, size(index)], [4, size(out)], [2, 0]);
  return new Blob([...out, ...index, end].map(part => Uint8Array.from(part)), { type: 'application/zip' });
}
