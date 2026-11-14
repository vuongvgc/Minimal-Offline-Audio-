// Small, dependency-free PNG generator for the app's own geometric mark.
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(name, data) {
  const type = Buffer.from(name);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  return Buffer.concat([len, type, data, crc]);
}
function icon(size, name) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size;
      const head = Math.hypot(u - 0.5, v - 0.5) < 0.31;
      const stem =
        (u > 0.46 && u < 0.495 && v > 0.3 && v < 0.65) ||
        (u > 0.665 && u < 0.7 && v > 0.265 && v < 0.59);
      const bar =
        u > 0.46 && u < 0.7 && v > 0.27 && v < 0.34 - (u - 0.46) * 0.15;
      const note =
        ((u - 0.415) / 0.08) ** 2 + ((v - 0.65) / 0.057) ** 2 < 1 ||
        ((u - 0.62) / 0.08) ** 2 + ((v - 0.59) / 0.057) ** 2 < 1;
      const col = head ? (stem || bar || note ? 247 : 38) : 23;
      const p = y * (size * 4 + 1) + x * 4 + 1;
      raw[p] = col;
      raw[p + 1] = col;
      raw[p + 2] = col;
      raw[p + 3] = 255;
    }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  writeFileSync(
    new URL(`../public/${name}`, import.meta.url),
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}
icon(192, "icon-192.png");
icon(512, "icon-512.png");
icon(512, "maskable-512.png");
