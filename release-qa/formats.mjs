import { inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { sha256 } from './versions.mjs';

function requireFormat(condition, message) {
  if (!condition) throw Error(message);
}

const widths = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const itemBytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const uint = n => Number.isSafeInteger(n) && n >= 0;

export function inspectGlb(bytes) {
  requireFormat(bytes.length >= 28 && bytes.toString('ascii', 0, 4) === 'glTF', 'GLB 魔術字或長度錯誤');
  requireFormat(bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === bytes.length, 'GLB 版本或總長錯誤');
  let offset = 12;
  function takeChunk(type) {
    requireFormat(offset + 8 <= bytes.length, 'GLB 區塊標頭截斷');
    const size = bytes.readUInt32LE(offset);
    const end = offset + 8 + size;
    requireFormat(bytes.readUInt32LE(offset + 4) === type && size > 0 && size % 4 === 0 && end <= bytes.length, 'GLB 區塊型別、長度或對齊錯誤');
    const block = bytes.subarray(offset + 8, end);
    offset = end;
    return block;
  }
  const json = takeChunk(0x4e4f534a);
  const doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
  const bin = takeChunk(0x004e4942);
  requireFormat(offset === bytes.length && doc.asset?.version === '2.0', 'GLB 區塊數或 glTF 資產版本錯誤');
  const declared = doc.buffers?.[0]?.byteLength;
  requireFormat(doc.buffers?.length === 1 && !('uri' in doc.buffers[0]) && uint(declared) && declared > 0 && bin.length - declared >= 0 && bin.length - declared <= 3, 'GLB 必須內嵌單一有效 BIN');
  requireFormat(bin.subarray(declared).every(byte => byte === 0), 'GLB BIN 填補位元組錯誤');
  const accessorCache = new Map();
  function accessor(index) {
    if (accessorCache.has(index)) return accessorCache.get(index);
    const a = doc.accessors?.[index];
    const view = doc.bufferViews?.[a?.bufferView];
    requireFormat(a && view && view.buffer === 0 && !a.sparse && uint(a.count) && a.count > 0, 'GLB accessor 或 bufferView 不可用');
    const width = widths[a.type], componentSize = itemBytes[a.componentType];
    const viewStart = view.byteOffset ?? 0, start = a.byteOffset ?? 0;
    const tight = width * componentSize;
    const stride = view.byteStride ?? tight;
    const end = start + (a.count - 1) * stride + tight;
    requireFormat(width && componentSize && uint(start) && uint(viewStart) && uint(view.byteLength) &&
      uint(stride) && stride >= tight && stride % componentSize === 0 && (viewStart + start) % componentSize === 0 &&
      end <= view.byteLength && viewStart + view.byteLength <= declared, 'GLB accessor 超出 BIN 範圍或對齊錯誤');
    const packed = Buffer.alloc(a.count * tight);
    for (let i = 0; i < a.count; i++) {
      const cursor = viewStart + start + i * stride;
      bin.copy(packed, i * tight, cursor, cursor + tight);
    }
    const summary = { type: a.type, componentType: a.componentType, count: a.count, normalized: !!a.normalized, sha256: sha256(packed) };
    const result = { a, packed, summary };
    accessorCache.set(index, result);
    return result;
  }

  const roots = doc.scenes?.[doc.scene ?? 0]?.nodes;
  requireFormat(Array.isArray(roots) && roots.some(i => doc.nodes?.[i]?.name === 'capybara'), 'GLB 未找到水豚場景根節點');
  const seen = new Set(), geometry = [], palette = [];
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  let body = false, triangles = 0, vertices = 0;
  function visit(index) {
    const node = doc.nodes?.[index];
    requireFormat(uint(index) && node && !seen.has(index), 'GLB 節點索引失效、重複或循環');
    seen.add(index);
    const transform = {};
    for (const [key, size] of Object.entries({ matrix: 16, translation: 3, rotation: 4, scale: 3 })) {
      if (!(key in node)) continue;
      requireFormat(Array.isArray(node[key]) && node[key].length === size && node[key].every(Number.isFinite), 'GLB 節點變換無效');
      transform[key] = node[key];
    }
    const entry = { name: node.name ?? '', transform, children: node.children ?? [], primitives: [] };
    geometry.push(entry);
    if ('mesh' in node) {
      const primitives = doc.meshes?.[node.mesh]?.primitives;
      requireFormat(Array.isArray(primitives) && primitives.length > 0, 'GLB 網格缺少圖元');
      for (const primitive of primitives) {
        requireFormat((primitive.mode ?? 4) === 4, '水豚 GLB 預期三角形圖元');
        const position = accessor(primitive.attributes?.POSITION);
        const count = position.a.count;
        requireFormat(position.a.type === 'VEC3' && position.a.componentType === 5126, 'GLB POSITION 必須是浮點三維座標');
        for (let i = 0; i < position.packed.length; i += 4) {
          const value = position.packed.readFloatLE(i);
          requireFormat(Number.isFinite(value), 'GLB POSITION 含非有限值');
          const axis = (i / 4) % 3;
          bounds.min[axis] = Math.min(bounds.min[axis], value);
          bounds.max[axis] = Math.max(bounds.max[axis], value);
        }
        const record = { position: position.summary };
        if ('NORMAL' in primitive.attributes) {
          const normal = accessor(primitive.attributes.NORMAL);
          requireFormat(normal.a.type === 'VEC3' && normal.a.componentType === 5126 && normal.a.count === count, 'GLB NORMAL 不符');
          record.normal = normal.summary;
        }
        let indexCount = count;
        if ('indices' in primitive) {
          const indices = accessor(primitive.indices);
          const size = itemBytes[indices.a.componentType];
          requireFormat(indices.a.type === 'SCALAR' && [5121, 5123, 5125].includes(indices.a.componentType), 'GLB 三角形索引格式錯誤');
          for (let i = 0; i < indices.packed.length; i += size) {
            requireFormat(indices.packed.readUIntLE(i, size) < count, 'GLB 三角形索引超出頂點範圍');
          }
          indexCount = indices.a.count;
          record.indices = indices.summary;
        }
        requireFormat(indexCount % 3 === 0, 'GLB 三角形索引數錯誤');
        const material = doc.materials?.[primitive.material]?.pbrMetallicRoughness;
        requireFormat(material && !('baseColorTexture' in material), 'GLB 缺少水豚 PBR 材質或出現未支援的貼圖');
        const rgba = material.baseColorFactor ?? [1, 1, 1, 1];
        requireFormat(Array.isArray(rgba) && rgba.length === 4 && rgba.every(v => Number.isFinite(v) && v >= 0 && v <= 1), 'GLB 材質色值錯誤');
        const colors = { rgba, roughness: material.roughnessFactor ?? 1, metalness: material.metallicFactor ?? 1 };
        if ('COLOR_0' in primitive.attributes) {
          const color = accessor(primitive.attributes.COLOR_0);
          requireFormat(['VEC3', 'VEC4'].includes(color.a.type) && color.a.count === count &&
            (color.a.componentType === 5126 || ([5121, 5123].includes(color.a.componentType) && color.a.normalized)), 'GLB 頂點色格式錯誤');
          if (color.a.componentType === 5126) {
            for (let i = 0; i < color.packed.length; i += 4) {
              const value = color.packed.readFloatLE(i);
              requireFormat(Number.isFinite(value) && value >= 0 && value <= 1, 'GLB 頂點色值錯誤');
            }
          }
          colors.vertex = color.summary;
          if (node.name === 'body') body = true;
        }
        palette.push(colors);
        entry.primitives.push(record);
        vertices += count;
        triangles += indexCount / 3;
      }
    }
    for (const child of entry.children) visit(child);
  }
  roots.forEach(visit);
  requireFormat(body && vertices > 0 && triangles > 0, 'GLB 缺少帶頂點色的水豚本體');
  return {
    version: 2, jsonBytes: json.length, binBytes: bin.length, modelBytes: declared, nodes: seen.size,
    primitives: palette.length, vertices, triangles, localPositionBounds: bounds,
    geometrySha256: sha256(JSON.stringify(geometry)), paletteSha256: sha256(JSON.stringify(palette)),
  };
}

const pngMagic = Buffer.from('89504e470d0a1a0a', 'hex');
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  for (let step = 0; step < 8; step++) index = index & 1 ? 0xedb88320 ^ (index >>> 1) : index >>> 1;
  return index >>> 0;
});
function crc32(data) {
  let crc = 0xffffffff;
  for (const value of data) crc = crcTable[(crc ^ value) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

export function inspectCard(bytes) {
  requireFormat(bytes.subarray(0, 8).equals(pngMagic), 'PNG 魔術字錯誤');
  let position = 8, header, ended = false, idatClosed = false;
  const idat = [];
  while (position < bytes.length && !ended) {
    requireFormat(position + 12 <= bytes.length, 'PNG 區塊截斷');
    const length = bytes.readUInt32BE(position);
    const start = position + 8, end = start + length, next = end + 4;
    requireFormat(next <= bytes.length, 'PNG 區塊超出檔案');
    const type = bytes.toString('ascii', position + 4, start);
    const data = bytes.subarray(start, end);
    requireFormat(/^[A-Za-z]{4}$/.test(type) && crc32(bytes.subarray(position + 4, end)) === bytes.readUInt32BE(end), 'PNG 區塊 CRC 或型別錯誤');
    requireFormat(header || type === 'IHDR', 'PNG 首區塊須為 IHDR');
    if (type === 'IHDR') {
      requireFormat(!header && data.length === 13, 'PNG IHDR 長度或順序錯誤');
      header = data;
    } else if (type === 'IDAT') {
      requireFormat(!idatClosed, 'PNG IDAT 必須連續');
      idat.push(data);
    } else if (type === 'IEND') {
      requireFormat(data.length === 0 && idat.length > 0, 'PNG IEND 錯誤');
      ended = true;
    } else {
      requireFormat(type !== 'tRNS' && (type[0] === type[0].toLowerCase() || type === 'PLTE'), 'PNG 卡片出現未支援的透明度或必要區塊');
      if (idat.length) idatClosed = true;
    }
    position = next;
  }
  requireFormat(ended && position === bytes.length, 'PNG IEND 遺失或有尾端資料');
  const width = header.readUInt32BE(0), height = header.readUInt32BE(4), colorType = header[9];
  requireFormat(width === 1000 && height === 1400, 'PNG 卡圖尺寸須為 1000 × 1400');
  requireFormat(header[8] === 8 && [2, 6].includes(colorType) && header[10] === 0 && header[11] === 0 && header[12] === 0, 'PNG 僅支援非交錯 8 位元 RGB／RGBA');
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const rawLength = (stride + 1) * height;
  const raw = inflateSync(Buffer.concat(idat), { maxOutputLength: rawLength });
  requireFormat(raw.length === rawLength, 'PNG 解壓尺寸錯誤');
  const pixels = Buffer.alloc(stride * height);
  let transparentPixels = 0, translucentPixels = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], row = y * stride;
    requireFormat(filter <= 4, 'PNG 列濾波類型不支援');
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? pixels[row + x - channels] : 0;
      const up = y ? pixels[row + x - stride] : 0;
      const corner = y && x >= channels ? pixels[row + x - stride - channels] : 0;
      const predictions = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >>> 1 : paeth(left, up, corner);
      const value = pixels[row + x] = (raw[y * (stride + 1) + 1 + x] + predictions) & 255;
      if (channels === 4 && x % 4 === 3) {
        if (value === 0) transparentPixels++;
        else if (value < 255) translucentPixels++;
      }
    }
  }
  function rgbHash(rectangles) {
    const hash = createHash('sha256');
    for (const [left, top, right, bottom] of rectangles) {
      const row = Buffer.alloc((right - left) * 3);
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const start = y * stride + x * channels;
          pixels.copy(row, (x - left) * 3, start, start + 3);
        }
        hash.update(row);
      }
    }
    return hash.digest('hex');
  }
  const swatches = [704, 764, 824, 884].map(x => {
    const start = 1136 * stride + x * channels;
    return '#' + pixels.subarray(start, start + 3).toString('hex');
  });
  return {
    width, height, colorType, transparentPixels, translucentPixels, swatches,
    summarySha256: rgbHash([[86, 82, 915, 209], [86, 1100, 915, 1225]]),
    portraitSha256: rgbHash([[110, 248, 890, 1020]]),
    footerSha256: rgbHash([[86, 1308, 915, 1360]]),
  };
}
