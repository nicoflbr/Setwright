// QR code (byte mode, error correction M, versions 1 to 10) after ISO/IEC 18004, without any library.
const ECC_BYTES = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];  // error correction bytes per block
const ECC_BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
function multiply(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; }
function divisor(degree) {
  const r = new Array(degree).fill(0); r[degree - 1] = 1; let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) { r[j] = multiply(r[j], root); if (j + 1 < degree) r[j] ^= r[j + 1]; }
    root = multiply(root, 0x02);
  }
  return r;
}
function remainder(data, poly) {
  const r = new Array(poly.length).fill(0);
  for (const b of data) { const f = b ^ r.shift(); r.push(0); poly.forEach((d, i) => { r[i] ^= multiply(d, f); }); }
  return r;
}
function rawModules(v) {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; }
  return n;
}
const dataBytes = v => Math.floor(rawModules(v) / 8) - ECC_BYTES[v] * ECC_BLOCKS[v];
function alignment(v) {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6];
  for (let p = v * 4 + 17 - 7; r.length < n; p -= step) r.splice(1, 0, p);
  return r;
}
export function encode(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1;
  while (v <= 10 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > dataBytes(v) * 8) v++;
  if (v > 10) throw new Error("The link is too long for a QR code.");
  // Bit stream: mode 0100, length, data, terminator, padding
  const bits = [], add = (w, n) => { for (let i = n - 1; i >= 0; i--) bits.push((w >>> i) & 1); };
  add(4, 4); add(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => add(b, 8));
  const capacity = dataBytes(v) * 8;
  add(0, Math.min(4, capacity - bits.length)); add(0, (8 - bits.length % 8) % 8);
  for (let f = 0xec; bits.length < capacity; f ^= 0xec ^ 0x11) add(f, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  // Blocks with error correction, interleaved
  const nb = ECC_BLOCKS[v], ecc = ECC_BYTES[v], raw = Math.floor(rawModules(v) / 8);
  const short = nb - raw % nb, shortLength = Math.floor(raw / nb), div = divisor(ecc), blocks = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const d = data.slice(k, k + shortLength - ecc + (i < short ? 0 : 1)); k += d.length;
    const e = remainder(d, div); if (i < short) d.push(0); blocks.push(d.concat(e));
  }
  const stream = [];
  for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLength - ecc || j >= short) stream.push(b[i]); });
  // Matrix with function patterns
  const n = v * 4 + 17, m = Array.from({length: n}, () => new Array(n).fill(false)), fn = Array.from({length: n}, () => new Array(n).fill(false));
  const set = (x, y, on) => { m[y][x] = on; fn[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [fx, fy] of [[3, 3], [n - 4, 3], [3, n - 4]])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = fx + dx, y = fy + dy, distance = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, distance !== 2 && distance !== 4);
    }
  const pos = alignment(v), last = pos.length - 1;
  pos.forEach((ax, i) => pos.forEach((ay, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const format = mask => {  // error correction M = 00
    let r = mask; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((mask << 10) | r) ^ 0x5412, bit = i => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0);
  if (v >= 7) {
    let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) { const bit = ((b >>> i) & 1) === 1, a = n - 11 + i % 3, c = Math.floor(i / 3); set(a, c, bit); set(c, a, bit); }
  }
  // Data in zigzag order
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let s = 0; s < n; s++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - s : s;
      if (!fn[y][x] && i < stream.length * 8) { m[y][x] = ((stream[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
    }
  }
  const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  const applyMask = k => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && MASKS[k](x, y)) m[y][x] = !m[y][x]; };
  const penalty = () => {  // simplified rating: long runs, 2×2 blocks, balance of light and dark
    let p = 0, dark = 0;
    for (let a = 0; a < n; a++) for (const horizontal of [true, false]) {
      let run = 1;
      for (let b = 1; b <= n; b++) {
        const same = b < n && (horizontal ? m[a][b] === m[a][b - 1] : m[b][a] === m[b - 1][a]);
        if (same) run++; else { if (run >= 5) p += run - 2; run = 1; }
      }
    }
    for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
    m.forEach(z => z.forEach(c => { if (c) dark++; }));
    return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  };
  let best = 0, lowest = Infinity;
  for (let k = 0; k < 8; k++) { applyMask(k); format(k); const p = penalty(); if (p < lowest) { lowest = p; best = k; } applyMask(k); }
  applyMask(best); format(best);
  return m;
}
export function qrCanvas(text, size = 8) {
  const m = encode(text), margin = 4, n = m.length, c = document.createElement("canvas");
  c.width = c.height = (n + 2 * margin) * size;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#000";
  m.forEach((z, y) => z.forEach((on, x) => { if (on) g.fillRect((x + margin) * size, (y + margin) * size, size, size); }));
  return c;
}
