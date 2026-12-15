'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { deflateSync } = require('node:zlib');
const manifest = require('../data/icon-manifest.json');

const { values } = parseArgs({ options: {
  output: { type: 'string', default: path.join(__dirname, '../public/icons') },
  'default-badge': { type: 'string' },
} });
const colors = {
  heroes: [190, 125, 44], equipment: [92, 76, 171], troops: [45, 128, 90],
  spells: [50, 143, 178], sieges: [166, 87, 48], pets: [174, 89, 137],
  townhalls: [182, 116, 50], building: [87, 107, 125], icons: [89, 113, 139],
};

// PNG 块由长度、类型、数据和 CRC-32 组成，无需外部图片处理工具。
function chunk(type, data) {
  const block = Buffer.alloc(data.length + 12);
  block.writeUInt32BE(data.length);
  block.write(type, 4, 'ascii');
  data.copy(block, 8);
  let crc = 0xffffffff;
  for (const byte of block.subarray(4, -4)) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  block.writeUInt32BE((crc ^ 0xffffffff) >>> 0, block.length - 4);
  return block;
}

function placeholder(rgb, size = 160) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6; // RGBA
  const background = Buffer.from([...rgb, 255]);
  const block = Buffer.from([...rgb.map(n => n + 32), 255]);
  const inset = Math.floor(size / 5);
  const stride = size * 4 + 1; // 每行开头保留一个 0，表示无滤波
  const pixels = Buffer.alloc(size * stride);
  for (let y = 0; y < size; y++) {
    const start = y * stride + 1;
    pixels.fill(background, start, start + size * 4);
    if (y >= inset && y < size - inset) {
      pixels.fill(block, start + inset * 4, start + (size - inset) * 4);
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

function writeMissing(file, image) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, image, { flag: 'wx' });
    return true;
  } catch (err) {
    if (err.code === 'EEXIST' && fs.lstatSync(file).isFile()) return false;
    throw err;
  }
}

let created = 0;
const seen = new Set();
for (const [category, entries] of Object.entries(manifest)) {
  if (typeof entries !== 'object') continue;
  const image = placeholder(colors[category] || [96, 105, 115]);
  for (const relative of Object.values(entries)) {
    if (!relative) continue;
    if (!/^[\w-]+\/[\w-]+\.png$/.test(relative) || seen.has(relative)) {
      throw new Error(`非法或重复的图标路径: ${relative}`);
    }
    seen.add(relative);
    if (writeMissing(path.join(values.output, relative), image)) created++;
  }
}
console.log(`图标共 ${seen.size} 张，新增 ${created} 张，保留 ${seen.size - created} 张`);
if (values['default-badge']) writeMissing(values['default-badge'], placeholder([91, 101, 113], 64));
