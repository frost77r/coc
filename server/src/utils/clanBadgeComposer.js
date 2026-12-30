'use strict';
/**
 * 零依赖纯 Node.js 部落冲突徽章 PNG 分层合成与缓存器。
 *
 * 素材根目录：/opt/coc-api/assets/clan-badges/（可通过 CLAN_BADGE_ASSETS_DIR 覆盖）
 * 输出缓存：  /opt/coc-api/public/icons/clan-badges/b_<hex>_lv<n>.png
 * 访问路径：  https://api.frost77r.cn/icons/clan-badges/b_<hex>_lv<n>.png
 *
 * badgeId 编码（对照 alliance_badge_layers.csv 0基行号实测确认）：
 *   bgRow  = badgeId & 0xFF          (80..91 -> Background1..12, 112 -> Background13)
 *   midRow = (badgeId >> 8) & 0xFF   (0..78 -> Layer1..79, 79 -> Middle_empty, 111 -> Layer80)
 *   fgRow  = (badgeId >>> 24) & 0xFF (92..110 -> Foreground1..6a; 外框档位按 clanLevel 选 Border1..8)
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ASSETS_DIR = process.env.CLAN_BADGE_ASSETS_DIR
  ? path.resolve(process.env.CLAN_BADGE_ASSETS_DIR)
  : path.resolve(__dirname, '../../assets/clan-badges');
const OUT_DIR = path.resolve(__dirname, '../../public/icons/clan-badges');
const PUBLIC_BASE = (process.env.PUBLIC_API_BASE || 'https://api.frost77r.cn').replace(/\/+$/, '');

// 5x7 清晰像素数字字模（用于 Lv21+ 动态绘制在 Hexagon8 正中央，2x 放大 + 2px 黑色描边）
const FONT_5X7 = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
};

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngRgba(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) {
    throw new Error(`非 PNG 文件: ${filePath}`);
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let palette = null;
  let trns = null;
  const idatChunks = [];

  let pos = 8;
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  if (!width || !height || bitDepth !== 8) {
    throw new Error(`不支持的 PNG 位深/尺寸 (${width}x${height} depth=${bitDepth})`);
  }

  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 3 ? 1 : colorType === 4 ? 2 : 0;
  if (!bpp) throw new Error(`不支持的 PNG colorType=${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const recon = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y++) {
    const ftype = raw[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[srcOff + x];
      const a = x >= bpp ? recon[dstOff + x - bpp] : 0;
      const b = y > 0 ? recon[dstOff - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? recon[dstOff - stride + x - bpp] : 0;
      let out;
      if (ftype === 0) out = val;
      else if (ftype === 1) out = (val + a) & 0xff;
      else if (ftype === 2) out = (val + b) & 0xff;
      else if (ftype === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (ftype === 4) out = (val + paeth(a, b, c)) & 0xff;
      else throw new Error(`未知 PNG filter=${ftype}`);
      recon[dstOff + x] = out;
    }
  }

  if (colorType === 6) return { width, height, data: recon };

  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (colorType === 2) {
      rgba[o] = recon[i * 3];
      rgba[o + 1] = recon[i * 3 + 1];
      rgba[o + 2] = recon[i * 3 + 2];
      rgba[o + 3] = 255;
    } else if (colorType === 3 && palette) {
      const idx = recon[i];
      rgba[o] = palette[idx * 3] || 0;
      rgba[o + 1] = palette[idx * 3 + 1] || 0;
      rgba[o + 2] = palette[idx * 3 + 2] || 0;
      rgba[o + 3] = (trns && idx < trns.length) ? trns[idx] : 255;
    } else if (colorType === 4) {
      const g = recon[i * 2];
      rgba[o] = g;
      rgba[o + 1] = g;
      rgba[o + 2] = g;
      rgba[o + 3] = recon[i * 2 + 1];
    }
  }
  return { width, height, data: rgba };
}

function encodePngRgba(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });

  const makeChunk = (typeStr, dataBuf) => {
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(dataBuf.length, 0);
    const typeBuf = Buffer.from(typeStr, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, dataBuf])), 0);
    return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendOver(dst, src) {
  const len = Math.min(dst.length, src.length);
  for (let i = 0; i < len; i += 4) {
    const sa = src[i + 3] / 255;
    if (sa <= 0) continue;
    if (sa >= 1) {
      dst[i] = src[i];
      dst[i + 1] = src[i + 1];
      dst[i + 2] = src[i + 2];
      dst[i + 3] = 255;
      continue;
    }
    const da = dst[i + 3] / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 0) continue;
    dst[i] = Math.round((src[i] * sa + dst[i] * da * (1 - sa)) / outA);
    dst[i + 1] = Math.round((src[i + 1] * sa + dst[i + 1] * da * (1 - sa)) / outA);
    dst[i + 2] = Math.round((src[i + 2] * sa + dst[i + 2] * da * (1 - sa)) / outA);
    dst[i + 3] = Math.round(outA * 255);
  }
}

function findOpaqueCenter(rgba, width, height) {
  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > 120) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return { cx: Math.floor(width / 2), cy: Math.floor(height * 0.25) };
  return { cx: Math.round((minX + maxX) / 2), cy: Math.round((minY + maxY) / 2) };
}

function setPixel(rgba, w, h, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const o = (y * w + x) * 4;
  rgba[o] = r;
  rgba[o + 1] = g;
  rgba[o + 2] = b;
  rgba[o + 3] = a;
}

function drawOutlinedNumber(rgba, w, h, numStr, cx, cy) {
  const scale = numStr.length >= 3 ? 2 : 3;
  const charW = 5 * scale;
  const charH = 7 * scale;
  const gap = scale;
  const totalW = numStr.length * charW + Math.max(0, numStr.length - 1) * gap;
  const startX = Math.round(cx - totalW / 2);
  const startY = Math.round(cy - charH / 2);

  // 先画黑色 2px 描边
  const stroke = 2;
  for (let ci = 0; ci < numStr.length; ci++) {
    const glyph = FONT_5X7[numStr[ci]];
    if (!glyph) continue;
    const gx0 = startX + ci * (charW + gap);
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (glyph[gy][gx] !== '1') continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const px = gx0 + gx * scale + sx;
            const py = startY + gy * scale + sy;
            for (let dy = -stroke; dy <= stroke; dy++) {
              for (let dx = -stroke; dx <= stroke; dx++) {
                if (dx * dx + dy * dy <= stroke * stroke + 1) {
                  setPixel(rgba, w, h, px + dx, py + dy, 20, 20, 20, 255);
                }
              }
            }
          }
        }
      }
    }
  }
  // 再画纯白数字主体
  for (let ci = 0; ci < numStr.length; ci++) {
    const glyph = FONT_5X7[numStr[ci]];
    if (!glyph) continue;
    const gx0 = startX + ci * (charW + gap);
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (glyph[gy][gx] !== '1') continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            setPixel(rgba, w, h, gx0 + gx * scale + sx, startY + gy * scale + sy, 255, 255, 255, 255);
          }
        }
      }
    }
  }
}

function levelToBorderTier(level) {
  const lv = Number(level) || 1;
  if (lv <= 4) return 1;
  if (lv <= 9) return 2;
  if (lv <= 11) return 3;
  if (lv <= 13) return 4;
  if (lv <= 15) return 5;
  if (lv <= 17) return 6;
  if (lv <= 19) return 7;
  return 8;
}

/**
 * 将内存 32 位 badgeId 解码为 Wiki 分层素材编号：
 *   bgNum  : 1..13 (bg/Background<n>.png)
 *   fgNum  : 1..80 或 0 表示无图案 (fg/Layer<n>.png)
 *   tier   : 1..8  (border/Border<t>.png + hexagon/Hexagon<t>.png)
 */
function decodeBadgeId(badgeId, clanLevel) {
  const id = Number(badgeId) >>> 0;
  const bgRow = id & 0xff;
  const midRow = (id >>> 8) & 0xff;

  let bgNum = 1;
  if (bgRow >= 80 && bgRow <= 91) bgNum = bgRow - 79; // 80->1 .. 91->12
  else if (bgRow === 112) bgNum = 13;
  else if (bgRow >= 1 && bgRow <= 13) bgNum = bgRow;

  let fgNum = 0;
  if (midRow >= 0 && midRow <= 78) fgNum = midRow + 1; // 0->Layer1 .. 78->Layer79
  else if (midRow === 111) fgNum = 80; // Pattern55 -> Layer80
  // midRow === 79 为 Middle_empty，不叠加 fg

  const level = Math.max(1, Math.min(99, Math.round(Number(clanLevel) || 1)));
  const tier = levelToBorderTier(level);
  return { bgNum, fgNum, tier, level, hex: id.toString(16).padStart(8, '0') };
}

const layerCache = new Map();
function loadLayer(relPath) {
  if (layerCache.has(relPath)) return layerCache.get(relPath);
  const full = path.join(ASSETS_DIR, relPath);
  if (!fs.existsSync(full)) return null;
  const decoded = decodePngRgba(full);
  layerCache.set(relPath, decoded);
  return decoded;
}

/**
 * 合成并磁盘缓存透明底部落徽章 PNG，返回可公开访问的 HTTPS URL；素材目录不存在时静默返回空字符串。
 */
function ensureClanBadgeUrl(badgeId, clanLevel) {
  const id = Number(badgeId);
  if (!Number.isFinite(id) || id <= 0) return '';
  if (!fs.existsSync(path.join(ASSETS_DIR, 'bg'))) return '';

  const info = decodeBadgeId(id, clanLevel);
  const fileName = `b_${info.hex}_lv${info.level}.png`;
  const outPath = path.join(OUT_DIR, fileName);
  const publicUrl = `${PUBLIC_BASE}/icons/clan-badges/${fileName}`;
  if (fs.existsSync(outPath)) return publicUrl;

  try {
    const border = loadLayer(`border/Border${info.tier}.png`);
    const bg = loadLayer(`bg/Background${info.bgNum}.png`);
    if (!border || !bg) return '';
    const w = border.width;
    const h = border.height;
    const canvas = Buffer.alloc(w * h * 4);

    blendOver(canvas, border.data);
    blendOver(canvas, bg.data);
    if (info.fgNum > 0) {
      const fg = loadLayer(`fg/Layer${info.fgNum}.png`);
      if (fg && fg.width === w && fg.height === h) blendOver(canvas, fg.data);
    }
    const hex = loadLayer(`hexagon/Hexagon${info.tier}.png`);
    if (hex && hex.width === w && hex.height === h) {
      blendOver(canvas, hex.data);
      if (info.level <= 20) {
        const lvl = loadLayer(`level/Level${info.level}.png`);
        if (lvl && lvl.width === w && lvl.height === h) blendOver(canvas, lvl.data);
      } else {
        const center = findOpaqueCenter(hex.data, w, h);
        drawOutlinedNumber(canvas, w, h, String(info.level), center.cx, center.cy);
      }
    }

    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(outPath, encodePngRgba(w, h, canvas));
    return publicUrl;
  } catch (e) {
    console.warn('[clanBadgeComposer] compose failed:', e.message);
    return '';
  }
}

module.exports = {
  decodeBadgeId,
  decodePngRgba,
  encodePngRgba,
  ensureClanBadgeUrl,
};
