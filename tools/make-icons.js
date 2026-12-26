// アプリアイコン(PNG)を依存ライブラリなしで生成する: node tools/make-icons.js
const fs = require('fs'), zlib = require('zlib'), path = require('path');

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const ell = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const tri = (a, b, c) => (x, y) => {
  const s = (p, q, r) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
  const d1 = s([x, y], a, b), d2 = s([x, y], b, c), d3 = s([x, y], c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};
const arc = (cx, cy, r, w, from, to) => (x, y) => { const d = Math.hypot(x - cx, y - cy); const a = Math.atan2(y - cy, x - cx); return Math.abs(d - r) <= w / 2 && a >= from && a <= to; };

// 1000x1000 の座標系で描く
const FUR = '#FF9F43', CREAM = '#FFF4E0', INK = '#3A2A20';
const shapes = [
  [ell(500, 610, 330, 290), FUR],
  [tri([230, 470], [190, 120], [460, 330]), FUR], [tri([260, 430], [235, 200], [410, 340]), '#FFB4B4'],
  [tri([770, 470], [810, 120], [540, 330]), FUR], [tri([740, 430], [765, 200], [590, 340]), '#FFB4B4'],
  [ell(500, 600, 330, 285), FUR],
  [ell(500, 720, 190, 140), CREAM],
  [ell(370, 560, 46, 58), INK], [ell(388, 536, 17, 17), '#FFFFFF'],
  [ell(630, 560, 46, 58), INK], [ell(648, 536, 17, 17), '#FFFFFF'],
  [ell(280, 700, 52, 52), '#FFA0A8'], [ell(720, 700, 52, 52), '#FFA0A8'],
  [ell(500, 660, 42, 30), INK],
  [arc(500, 690, 70, 18, 0.35, 2.8), INK],
  [ell(500, 300, 10, 50), '#4CAF50'], [ell(430, 250, 70, 32), '#6BCB77'], [ell(570, 250, 70, 32), '#8BDB8F'],
];
function bgAt(x, y) { // 空色→クリームのグラデーション
  const t = y / 1000, a = hex('#8FD3FF'), b = hex('#FFF1C9');
  return a.map((v, i) => Math.round(v + (b[i] - v) * t));
}
function render(size, maskable) {
  const buf = Buffer.alloc(size * size * 4), ss = 3;
  const scale = maskable ? 0.78 : 0.92, off = (1 - scale) / 2 * 1000;
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let acc = [0, 0, 0];
    for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
      const X = (px + (sx + 0.5) / ss) / size * 1000, Y = (py + (sy + 0.5) / ss) / size * 1000;
      const x = (X - off) / scale, y = (Y - off) / scale + 30;
      let col = bgAt(X, Y);
      for (const [f, c] of shapes) if (f(x, y)) col = hex(c);
      acc = acc.map((v, i) => v + col[i]);
    }
    const i = (py * size + px) * 4;
    buf[i] = acc[0] / (ss * ss); buf[i + 1] = acc[1] / (ss * ss); buf[i + 2] = acc[2] / (ss * ss); buf[i + 3] = 255;
  }
  return png(size, size, buf);
}
const out = path.join(__dirname, '..', 'icons');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon-512.png'), render(512));
fs.writeFileSync(path.join(out, 'icon-192.png'), render(192));
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), render(180));
fs.writeFileSync(path.join(out, 'icon-maskable-512.png'), render(512, true));
console.log('icons written');
