import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { audit, cardIssues, readWithin, sha256 } from './intake.mjs';
import { inspectCard, inspectGlb } from './formats.mjs';
import { fingerprint } from './versions.mjs';

test('檔案指紋用 SHA-256 核對', () => {
  assert.equal(sha256(Buffer.from('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('未登錄版別不會進入收件', async () => {
  const result = await audit({ entries: [] }, {
    schema: 1, sourceKind: 'synthetic', version: { id: 'missing', fingerprint: '0'.repeat(64) }, attempts: [],
  }, async () => { throw Error('版本錯誤時不應讀檔'); });
  assert.equal(result.issues[0].code, 'VERSION_MISMATCH');
});

// 合成的非美術三角形，供容器與實體位元組解析測試使用。
function glb() {
  const doc = {
    asset: { version: '2.0' }, scenes: [{ nodes: [0] }],
    nodes: [{ name: 'capybara', children: [1] }, { name: 'body', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, material: 0, indices: 2 }] }],
    materials: [{ pbrMetallicRoughness: {} }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 36 },
      { buffer: 0, byteOffset: 72, byteLength: 6 },
    ],
    buffers: [{ byteLength: 78 }],
  };
  const data = JSON.stringify(doc);
  const padded = Buffer.from(data.padEnd(Math.ceil(data.length / 4) * 4));
  const bin = Buffer.alloc(80);
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0.3, 0.2, 0.4, 0.7, 0.8, 0.9, 0.2, 0.4, 0.6]
    .forEach((n, i) => bin.writeFloatLE(n, i * 4));
  [0, 1, 2].forEach((n, i) => bin.writeUInt16LE(n, 72 + i * 2));
  const bytes = Buffer.alloc(28 + padded.length + bin.length);
  bytes.write('glTF');
  bytes.writeUInt32LE(2, 4);
  bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(padded.length, 12);
  bytes.writeUInt32LE(0x4e4f534a, 16);
  padded.copy(bytes, 20);
  bytes.writeUInt32LE(bin.length, 20 + padded.length);
  bytes.writeUInt32LE(0x004e4942, 24 + padded.length);
  bin.copy(bytes, 28 + padded.length);
  return bytes;
}

const input = { seed: 0x12345678, pose: '坐姿', coat: '黃金' };
const name = 'capybara-12345678.glb';
const files = { 'docs/index.html': '1'.repeat(64) };
const version = { id: 'synthetic-docs', fingerprint: fingerprint(files) };
const matrix = { entries: [{ ...version, files }] };
const makeReceipt = (bytes = glb()) => ({
  schema: 1, sourceKind: 'synthetic', version: { ...version },
  attempts: [{ id: 'unit-glb', input: { ...input }, kind: 'glb', trial: 'single', downloads: [{ name, file: name, sha256: sha256(bytes) }] }],
});
const glbReference = {
  schema: 1, version,
  records: [{ key: JSON.stringify([input.seed, input.pose, input.coat]), kind: 'glb', ...inspectGlb(glb()) }],
};
const issueCodes = report => report.issues.map(issue => issue.code);

test('合成 GLB 可收件，解析 JSON／BIN／索引與包圍盒', async () => {
  const bytes = glb();
  const result = await audit(matrix, makeReceipt(), async () => bytes, glbReference);
  assert.equal(result.accepted, true);
  assert.equal(result.samples[0].triangles, 1);
  assert.equal(result.samples[0].binBytes, 80);
  assert.deepEqual(result.samples[0].localPositionBounds, { min: [0, 0, 0], max: [1, 1, 0] });
});

test('僅用正確副檔名包裝的錯包會拒收', async () => {
  const bytes = Buffer.from('fake glb');
  const result = await audit(matrix, makeReceipt(bytes), async () => bytes, glbReference);
  assert.deepEqual(issueCodes(result), ['BAD_GLB']);
});

test('檢查物理副檔名', async () => {
  const receipt = makeReceipt();
  receipt.attempts[0].downloads[0].file += '.txt';
  const result = await audit(matrix, receipt, async () => { throw Error('副檔名錯誤時應略過讀檔'); }, glbReference);
  assert.deepEqual(issueCodes(result), ['BAD_EXTENSION']);
});

test('錯的同名內容會被 SHA-256 和幾何摘要抓到', async () => {
  const bytes = glb();
  const binStart = bytes.length - 80;
  bytes.writeFloatLE(0.5, binStart);
  const result = await audit(matrix, makeReceipt(), async () => bytes, glbReference);
  assert.deepEqual(issueCodes(result), ['DIGEST_MISMATCH', 'MODEL_CONTENT']);
});

test('模型頂點與色盤能獨立比較，越界三角形失敗', () => {
  const good = inspectGlb(glb());
  const recolored = glb();
  recolored.writeFloatLE(0.75, recolored.length - 80 + 36);
  const bad = inspectGlb(recolored);
  assert.equal(good.geometrySha256, bad.geometrySha256);
  assert.notEqual(good.paletteSha256, bad.paletteSha256);
  recolored.writeUInt16LE(3, recolored.length - 80 + 72);
  assert.throws(() => inspectGlb(recolored), /索引超出/);
});

test('收件清單提到的檔案遺失時拒收', async () => {
  const result = await audit(matrix, makeReceipt(), async () => {
    throw Object.assign(Error('不存在'), { code: 'ENOENT' });
  }, glbReference);
  assert.deepEqual(issueCodes(result), ['MISSING_FILE']);
});

test('相同版名和不同相依指紋時拒收', async () => {
  const receipt = makeReceipt();
  receipt.version.fingerprint = '0'.repeat(64);
  const result = await audit(matrix, receipt, async () => glb(), glbReference);
  assert.deepEqual(issueCodes(result), ['VERSION_MISMATCH']);
});

test('單次交付有兩筆下載事件即能查出重送', async () => {
  const receipt = makeReceipt();
  receipt.attempts[0].events = [{ guid: '1', state: 'completed' }, { guid: '2', state: 'canceled' }];
  const result = await audit(matrix, receipt, async () => glb(), glbReference);
  assert.deepEqual(issueCodes(result), ['RESUBMITTED']);
});

test('取消應為零事件、零成品', async () => {
  const receipt = makeReceipt();
  Object.assign(receipt.attempts[0], { trial: 'cancel', downloads: [] });
  assert.equal((await audit(matrix, receipt, async () => glb(), glbReference)).accepted, true);
  receipt.attempts[0].events = [{ guid: '1' }];
  assert.deepEqual(issueCodes(await audit(matrix, receipt, async () => glb(), glbReference)), ['UNEXPECTED_DOWNLOAD']);
});

test('PNG 拒收假內容及截斷資料', () => {
  assert.throws(() => inspectCard(glb()), /魔術字/);
  assert.throws(() => inspectCard(Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')), /截斷/);
});

test('卡片摘要合成測例可識別舊肖像、色票或不透明度異常', () => {
  // 只提供解析器會回傳的摘要欄位，未製作影像。
  const reference = { summarySha256: 'a'.repeat(64), portraitSha256: 'b'.repeat(64), swatches: ['#d9a441'] };
  const sample = { ...reference, transparentPixels: 0, translucentPixels: 0 };
  const labels = [
    { label: 'CAPY #0150', x: 92, y: 150 }, { label: 'SR', x: 850, y: 139 },
    { label: '毛色｜黃金', x: 94, y: 1148 },
    { label: '花紋：背部漸層　姿勢：坐姿', x: 94, y: 1194 },
    { label: 'seed 12345678 · 2026-12-12 · 彩紙', x: 94, y: 1336 },
  ];
  assert.deepEqual(cardIssues(sample, input, labels, reference), []);
  assert.equal(cardIssues({ ...sample, portraitSha256: 'c'.repeat(64) }, input, labels, reference)[0][0], 'CARD_STALE');
  assert.equal(cardIssues(sample, { ...input, pose: '麵包趴' }, labels, reference)[0][0], 'CARD_STALE');
  assert.equal(cardIssues({ ...sample, swatches: ['#000000'] }, input, labels, reference)[0][0], 'CARD_STALE');
  assert.equal(cardIssues({ ...sample, translucentPixels: 1 }, input, labels, reference)[0][0], 'CARD_ALPHA');
});

test('檔案路徑禁用相對跳脫與 Windows ADS', async () => {
  await assert.rejects(readWithin('.', '../outside.glb'), /安全的相對路徑/);
  await assert.rejects(readWithin('.', 'a.png:other'), /安全的相對路徑/);
});

const actual = process.env.CAPY_QA_ACTUAL_RECEIPT;
test('同版實物可收件，換用上一張實圖即使重填指紋仍查出舊卡', { skip: !actual }, async () => {
  const receiptPath = resolve(actual);
  const actualMatrix = JSON.parse(await readFile(new URL('./versions.json', import.meta.url)));
  const reference = JSON.parse(await readFile(process.env.CAPY_QA_ACTUAL_REFERENCE, 'utf8'));
  const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
  const read = file => readWithin(dirname(receiptPath), file);
  const positive = await audit(actualMatrix, receipt, read, reference, { scope: 'normal' });
  assert.deepEqual(positive.issues, []);
  const a = receipt.attempts.find(attempt => attempt.id === 'desktop-a-card').downloads[0];
  const changedPose = receipt.attempts.find(attempt => attempt.id === 'desktop-pose-card');
  const swapped = changedPose.downloads[0];
  const event = changedPose.events[0];
  Object.assign(swapped, { sha256: a.sha256, bytes: a.bytes });
  Object.assign(event, { sha256: a.sha256, bytes: a.bytes });
  // 保留原操作和新卡繪字，重算兩筆檔案指紋後仍須靠實圖摘要抓到換包。
  const substituted = file => read(file === swapped.file || file === event.nativeFile ? a.file : file);
  const negative = await audit(actualMatrix, receipt, substituted, reference, { scope: 'normal' });
  assert.deepEqual(issueCodes(negative), ['CARD_STALE']);
});
