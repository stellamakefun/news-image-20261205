// THE WORLD TODAY — front page for Saturday 5 December 2026.
// Pure Node 22 stdlib: own canvas, own 5x7 bitmap font, own PNG encoder.
// No network, no randomness: two runs write identical bytes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;

// ---- colours ----
const PAPER: RGB = [248, 245, 236];
const INK: RGB = [17, 17, 17];
const RED: RGB = [163, 22, 33];
const GREY: RGB = [90, 88, 82];
const SKY: RGB = [38, 52, 84];
const SKY2: RGB = [58, 74, 110];
const FLAME: RGB = [232, 126, 32];
const FLAME2: RGB = [244, 196, 66];
const SMOKE: RGB = [120, 120, 118];
const BUILD: RGB = [28, 30, 38];
const RULE: RGB = [17, 17, 17];

type RGB = [number, number, number];

// ---- CRC32 (PNG chunks) ----
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}

function encodePNG(w: number, h: number, rgb: Buffer): Buffer {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0; // filter: none
    rgb.copy(raw, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- canvas ----
class Page {
  buf: Buffer;
  constructor() {
    this.buf = Buffer.alloc(W * H * 3);
    this.fill(0, 0, W, H, PAPER);
  }
  px(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 3;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }
  fill(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(W, x + w);
    const y1 = Math.min(H, y + h);
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        const i = (yy * W + xx) * 3;
        this.buf[i] = c[0];
        this.buf[i + 1] = c[1];
        this.buf[i + 2] = c[2];
      }
    }
  }
  hline(x: number, y: number, w: number, c: RGB, t = 1): void {
    this.fill(x, y, w, t, c);
  }
  disc(cx: number, cy: number, r: number, c: RGB): void {
    for (let yy = cy - r; yy <= cy + r; yy++) {
      for (let xx = cx - r; xx <= cx + r; xx++) {
        const dx = xx - cx;
        const dy = yy - cy;
        if (dx * dx + dy * dy <= r * r) this.px(xx, yy, c);
      }
    }
  }
}

// ---- 5x7 bitmap font: each glyph is 7 rows of 5 bits ----
const FONT: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ';': ['00000', '01100', '01100', '00000', '01100', '00100', '01000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '"': ['01010', '01010', '00000', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '+': ['00000', '00100', '00100', '01110', '00100', '00100', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  $: ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
  '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
};

// ---- text ----
function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}

function drawText(p: Page, s: string, x: number, y: number, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of s) {
    const g = FONT[ch] ?? FONT['?']!;
    for (let r = 0; r < 7; r++) {
      const row = g[r]!;
      for (let col = 0; col < 5; col++) {
        if (row[col] === '1') p.fill(cx + col * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += 6 * scale;
  }
}

function drawCentered(p: Page, s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(p, s, cx - Math.floor(textWidth(s, scale) / 2), y, scale, c);
}

/** Word-wrap a paragraph to lines no wider than maxW (in px). */
function wrap(s: string, scale: number, maxW: number): string[] {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const trial = cur === '' ? w : cur + ' ' + w;
    if (textWidth(trial, scale) <= maxW) {
      cur = trial;
    } else {
      if (cur !== '') lines.push(cur);
      cur = w;
    }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

function paragraph(p: Page, s: string, x: number, y: number, scale: number, maxW: number, c: RGB, leading: number): number {
  const lines = wrap(s, scale, maxW);
  for (let i = 0; i < lines.length; i++) drawText(p, lines[i]!, x, y + i * leading, scale, c);
  return y + lines.length * leading;
}

function kicker(p: Page, s: string, x: number, y: number): void {
  drawText(p, s, x, y, 2, RED);
}

// ---- lead illustration: the Sarov centre at night, blast and smoke ----
function leadArt(p: Page, x: number, y: number, w: number, h: number): void {
  p.fill(x, y, w, h, SKY);
  p.fill(x, y + Math.floor(h * 0.55), w, h - Math.floor(h * 0.55), SKY2);
  // stars
  const stars: Array<[number, number]> = [
    [0.08, 0.12], [0.2, 0.07], [0.35, 0.16], [0.5, 0.08], [0.66, 0.14], [0.8, 0.06], [0.92, 0.18], [0.45, 0.22], [0.12, 0.3],
  ];
  for (const [fx, fy] of stars) p.disc(x + Math.floor(fx * w), y + Math.floor(fy * h), 2, [220, 220, 210]);
  // ground
  p.fill(x, y + h - 26, w, 26, [16, 17, 22]);
  // facility silhouettes
  p.fill(x + 30, y + h - 96, 120, 70, BUILD);
  p.fill(x + 170, y + h - 120, 90, 94, BUILD);
  p.fill(x + 280, y + h - 78, 150, 52, BUILD);
  p.fill(x + 450, y + h - 108, 110, 82, BUILD);
  // lit windows
  for (let i = 0; i < 5; i++) p.fill(x + 48 + i * 20, y + h - 82, 8, 8, FLAME2);
  for (let i = 0; i < 4; i++) p.fill(x + 296 + i * 34, y + h - 64, 8, 8, FLAME2);
  // blast: stacked flame discs
  const bx = x + Math.floor(w * 0.62);
  const by = y + h - 70;
  p.disc(bx, by, 52, FLAME);
  p.disc(bx - 8, by - 18, 38, FLAME2);
  p.disc(bx + 14, by - 30, 26, [250, 226, 120]);
  p.disc(bx - 26, by + 6, 24, FLAME2);
  // smoke (kept inside the frame)
  p.disc(bx - 52, by - 58, 20, SMOKE);
  p.disc(bx - 18, by - 76, 20, SMOKE);
  p.disc(bx + 22, by - 70, 18, SMOKE);
  p.disc(bx + 52, by - 52, 14, SMOKE);
  // frame
  p.hline(x, y, w, INK, 2);
  p.hline(x, y + h - 2, w, INK, 2);
  p.fill(x, y, 2, h, INK);
  p.fill(x + w - 2, y, 2, h, INK);
}

// ---- the front page ----
function buildPage(): Page {
  const p = new Page();
  const MX = 36; // margin
  const CW = W - 2 * MX; // 952

  // Masthead
  drawCentered(p, 'THE WORLD TODAY', 512, 28, 7, INK);
  drawCentered(p, 'SATURDAY 5 DECEMBER 2026', 512, 90, 3, INK);
  p.hline(MX, 124, CW, RULE, 3);
  p.hline(MX, 130, CW, RULE, 1);

  // ---- lead story (left) ----
  const LX = MX;
  const LW = 600;
  kicker(p, 'RUSSIA - SAROV', LX, 148);
  drawText(p, 'BLAST AT NUCLEAR', LX, 174, 4, INK);
  drawText(p, 'ARMS CENTRE', LX, 208, 4, INK);
  drawText(p, 'KILLS FIVE', LX, 242, 4, INK);
  leadArt(p, LX, 288, LW, 168);
  paragraph(
    p,
    'AN EXPLOSION AND FIRE AT THE SAROV NUCLEAR WEAPONS RESEARCH CENTRE KILLED FIVE PEOPLE. MOSCOW SAID RADIATION LEVELS WERE NORMAL AND TOLD THE IAEA THE BLAST CAME DURING AN EXPLOSIVES TEST.',
    LX,
    470,
    2,
    LW,
    INK,
    19,
  );

  // vertical divider
  p.fill(652, 148, 2, 418, RULE);

  // ---- right column: Bolton, then Papua ----
  const RX = 668;
  const RW = 320;
  kicker(p, 'UNITED STATES', RX, 148);
  drawText(p, 'BOLTON JAILED', RX, 174, 3, INK);
  drawText(p, 'FOR SIX MONTHS', RX, 200, 3, INK);
  paragraph(
    p,
    'EX-TRUMP ADVISER JOHN BOLTON WAS SENTENCED TO SIX MONTHS IN PRISON FOR MISHANDLING CLASSIFIED MATERIAL, A US COURT RULED.',
    RX,
    232,
    2,
    RW,
    INK,
    19,
  );
  p.hline(RX, 336, RW, GREY, 1);
  kicker(p, 'PAPUA', RX, 352);
  drawText(p, 'PAPUA UNREST', RX, 378, 3, INK);
  drawText(p, 'TOLL RISES TO 62', RX, 404, 3, INK);
  paragraph(
    p,
    'THE DEATH TOLL FROM UNREST IN PAPUA ROSE TO 62 AS THOUSANDS OF PEOPLE WERE EVACUATED FROM THE REGION, OFFICIALS SAID.',
    RX,
    436,
    2,
    RW,
    INK,
    19,
  );

  // ---- middle band: three stories ----
  p.hline(MX, 584, CW, RULE, 2);
  const cols: Array<{ x: number; kick: string; head: string[]; body: string }> = [
    {
      x: MX,
      kick: 'BRITAIN',
      head: ['KING AND TECH', 'CHIEFS SET OUT', 'AI RULES'],
      body: 'KING CHARLES III AND TECH LEADERS UNVEILED PRINCIPLES TO MANAGE THE RISKS OF ARTIFICIAL INTELLIGENCE.',
    },
    {
      x: 360,
      kick: 'EUROPE',
      head: ['EUROPE TARGETS', 'SHADOW OIL', 'FLEET'],
      body: 'ABOUT 40 EUROPEAN COUNTRIES AGREED TOUGHER ACTION AGAINST RUSSIA\'S SHADOW FLEET OF OIL TANKERS.',
    },
    {
      x: 684,
      kick: 'MARKETS',
      head: ['US JOBS FALL AS', 'NVIDIA SLIDES'],
      body: 'US EMPLOYERS CUT 6,000 JOBS IN NOVEMBER AHEAD OF THE FEDERAL RESERVE RATE DECISION. NVIDIA SHARES TUMBLED AS AI WORRIES HIT MARKETS.',
    },
  ];
  for (const c of cols) {
    kicker(p, c.kick, c.x, 600);
    c.head.forEach((line, i) => drawText(p, line, c.x, 626 + i * 26, 3, INK));
    paragraph(p, c.body, c.x, 626 + c.head.length * 26 + 8, 2, 304, INK, 19);
  }

  // ---- bottom band: two stories ----
  p.hline(MX, 800, CW, RULE, 2);
  kicker(p, 'UNITED STATES', MX, 816);
  drawText(p, 'TRUMP: PUTIN', MX, 842, 3, INK);
  drawText(p, 'UNLIKELY AT G20', MX, 868, 3, INK);
  paragraph(
    p,
    'PRESIDENT TRUMP SAID HE DOES NOT EXPECT VLADIMIR PUTIN TO ATTEND THE G20 SUMMIT IN FLORIDA.',
    MX,
    902,
    2,
    466,
    INK,
    19,
  );
  kicker(p, 'NORTH KOREA', 522, 816);
  drawText(p, 'KIM RETURNS', 522, 842, 3, INK);
  drawText(p, 'FROM CHINA VISIT', 522, 868, 3, INK);
  paragraph(
    p,
    'NORTH KOREA\'S KIM JONG UN RETURNED HOME AFTER AN OFFICIAL VISIT TO CHINA.',
    522,
    902,
    2,
    466,
    INK,
    19,
  );

  // Footer
  p.hline(MX, 962, CW, RULE, 2);
  drawCentered(p, 'THE WORLD TODAY - SATURDAY 5 DECEMBER 2026', 512, 976, 2, GREY);
  return p;
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
const png = encodePNG(W, H, buildPage().buf);
writeFileSync(join(outDir, 'entry.png'), png);
console.error(`wrote ${png.length} bytes to ${join(outDir, 'entry.png')}`);
