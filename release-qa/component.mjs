import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Script, createContext } from 'node:vm';
import { setTimeout } from 'node:timers/promises';
import { inspectGlb } from './formats.mjs';
import { fingerprint, sha256 } from './versions.mjs';

// 僅對這兩份已登錄的最小化檔開放對應符號，檔案變動須重新對照。
const maps = {
  docs: {
    bundleSha: '1682294fb9bcb03df7f1205357827f53f880a440d2ff57759b560322ad8b55ad',
    cut: ',Nh=document.getElementById(`scene`)', builder: 'au', seed: 'Cu', meta: 'Su', coats: 'ou', glb: 'Th', compose: 'Hm',
  },
  dist: {
    bundleSha: 'c8effae88df5cab9d539e54a122357eff33aa5f256f0b344b5052b10ce23ae87',
    cut: ',kh=document.getElementById(`scene`)', builder: 'iu', seed: 'Su', meta: 'xu', coats: 'au', glb: 'wh', compose: 'Vm',
  },
};
const [, , matrixFile, lane, output] = process.argv;
const map = maps[lane];
if (!map || !matrixFile || !output) throw Error('用法：node component.mjs <versions.json> <docs|dist> <工單 evidence 內的新目錄>');
const matrix = JSON.parse(await readFile(matrixFile, 'utf8'));
const version = matrix.entries.find(entry => entry.id === lane);
const bundle = Object.keys(version.files).find(path => path.endsWith('.js'));
const fileEvidence = {};
let raw;
for (const [path, expected] of Object.entries(version.files)) {
  const bytes = await readFile(join(matrix.root, path));
  const digest = sha256(bytes);
  if (digest !== expected) throw Error(`版別檔指紋已改變 ${path}`);
  fileEvidence[path] = digest;
  if (path === bundle) raw = bytes;
}
if (sha256(raw) !== map.bundleSha || version.files[bundle] !== map.bundleSha ||
    version.fingerprint !== fingerprint(version.files)) throw Error('元件擷取只適用於已核對的建置指紋');
const js = raw.toString('utf8'), cut = js.indexOf(map.cut);
if (cut < 0 || cut !== js.lastIndexOf(map.cut)) throw Error('找不到唯一 WebGL 啟動起點');
let intercepted, capturedBlob, errorLog = [];
class FileReader {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(result => { this.result = result; this.onloadend(); });
  }
}
const context = createContext({
  ArrayBuffer, Float32Array, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
  Uint8ClampedArray, DataView, TextEncoder, TextDecoder, FileReader, Blob, performance,
  URL: { createObjectURL(blob) { capturedBlob = blob; return 'blob:g204-component'; }, revokeObjectURL() {} },
  setTimeout() {},
  console: { ...console, error: (...args) => errorLog.push(args.map(String).join(' ')) },
  document: { createElement(tag) {
    if (tag === 'link') return { relList: { supports: key => key === 'modulepreload' } };
    if (tag === 'a') return { click() { intercepted = { name: this.download, blob: capturedBlob }; } };
    throw Error(`元件測試不提供 ${tag} 元素`);
  } },
});
new Script(`${js.slice(0, cut)};globalThis.QA={Builder:${map.builder},seed:${map.seed},meta:${map.meta},coats:${map.coats},glb:${map.glb},compose:${map.compose}};`, {
  filename: bundle,
}).runInContext(context, { timeout: 12000 });

const out = resolve(output);
await mkdir(out);
const seed = 0x12345678;
const attempts = [], records = [], labels = {}, glbBytes = [];
const groups = [
  { id: 'base', variant: 'sit', pose: '坐姿', preset: 'golden', coat: '黃金' },
  { id: 'retry', variant: 'sit', pose: '坐姿', preset: 'golden', coat: '黃金' },
  { id: 'changed-pose', variant: 'loaf', pose: '麵包趴', preset: 'golden', coat: '黃金' },
  { id: 'changed-coat', variant: 'sit', pose: '坐姿', preset: 'sakura', coat: '櫻花' },
];

// 記錄原函式傳給 fillText 的參數，這個介面無畫布、無像素輸出。
function traceCard(state) {
  const text = [];
  const payload = {
    fillText(label, x, y) { text.push({ label, x, y }); },
    createLinearGradient() { return { addColorStop() {} }; },
  };
  const ctx = new Proxy(payload, { get: (target, key) => target[key] ?? (() => {}) });
  context.QA.compose({ width: 1000, height: 1400, getContext: () => ctx }, null, state, state.meta.no % 4);
  return text;
}

for (const { id, variant, pose, preset, coat } of groups) {
  const state = { params: context.QA.seed(seed), meta: context.QA.meta(seed) };
  const builder = new context.QA.Builder();
  state.params.pose = variant;
  builder.build(state.params, 'high');
  const definition = context.QA.coats.find(coat => coat.id === preset);
  const { base, pattern, belly, patternType, patternAmt, patternScale, bellyAmt, eye } = definition;
  Object.assign(state.params.coat, { presetId: preset, base, pattern, belly, patternType, patternAmt, patternScale, bellyAmt });
  state.params.eyes.color = eye;
  builder.recolor(state.params);
  labels[id] = traceCard(state);
  if (!labels[id].some(({ label, y }) => y === 1148 && label === `毛色｜${coat}`) ||
      !labels[id].some(({ label, y }) => y === 1194 && label.endsWith(`姿勢：${pose}`))) throw Error(`卡片摘要未更新 ${id}`);

  intercepted = null;
  errorLog = [];
  context.QA.glb(builder, seed);
  for (let i = 0; !intercepted && !errorLog.length && i < 100; i++) await setTimeout(25);
  if (!intercepted || intercepted.blob.type !== 'model/gltf-binary' || intercepted.name !== 'capybara-12345678.glb') {
    throw Error(`建置匯出器無法交付 GLB ${id} ${errorLog.join(' ')}`);
  }
  const bytes = Buffer.from(await intercepted.blob.arrayBuffer());
  glbBytes.push(bytes);
  const digest = sha256(bytes);
  const summary = inspectGlb(bytes);
  await mkdir(join(out, id));
  const path = `${id}/${intercepted.name}`;
  await writeFile(join(out, path), bytes, { flag: 'wx' });
  attempts.push({ id, kind: 'glb', trial: 'single', input: { seed, pose, coat }, downloads: [
    { name: intercepted.name, file: path, sha256: digest, bytes: bytes.length },
  ] });
  records.push({ id, key: JSON.stringify([seed, pose, coat]), kind: 'glb', file: path, sha256: digest, ...summary });
}
const [base, retry, changedPose, changedCoat] = records;
function withoutExtrasUuids(bytes) {
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.subarray(20, end));
  for (const node of doc.nodes) if (node.extras) {
    node.extras = JSON.parse(JSON.stringify(node.extras).replaceAll(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, 'uuid',
    ));
  }
  return { json: JSON.stringify(doc), bin: sha256(bytes.subarray(end + 8)) };
}
const first = withoutExtrasUuids(glbBytes[0]), again = withoutExtrasUuids(glbBytes[1]);
const retryComparison = {
  wholeFileEqual: base.sha256 === retry.sha256, binEqual: first.bin === again.bin,
  jsonEqualAfterExtrasUuidNormalization: first.json === again.json,
  geometryEqual: base.geometrySha256 === retry.geometrySha256, paletteEqual: base.paletteSha256 === retry.paletteSha256,
};
if (!retryComparison.binEqual || !retryComparison.jsonEqualAfterExtrasUuidNormalization ||
    !retryComparison.geometryEqual || !retryComparison.paletteEqual ||
    base.geometrySha256 === changedPose.geometrySha256 || base.geometrySha256 !== changedCoat.geometrySha256 ||
    base.paletteSha256 === changedCoat.paletteSha256 || JSON.stringify(labels.base) !== JSON.stringify(labels.retry) ||
    JSON.stringify(labels.base) === JSON.stringify(labels['changed-pose']) || JSON.stringify(labels.base) === JSON.stringify(labels['changed-coat'])) {
  throw Error('建置元件的同輸入重試或姿勢／毛色對照失敗');
}
const receipt = {
  schema: 1, sourceKind: 'bundle-component', version: { id: lane, fingerprint: version.fingerprint },
  fileEvidence,
  environment: { node: process.version, bundle, bundleSha256: map.bundleSha, preWebGlLength: cut, virtualAnchorDownloads: true },
  attempts, observations: { retryComparison, cardTextOnly: labels }, errors: [],
};
const receiptBytes = JSON.stringify(receipt, null, 2) + '\n';
await writeFile(join(out, 'receipt.json'), receiptBytes, { flag: 'wx' });
await writeFile(join(out, 'reference.json'), JSON.stringify({
  schema: 1, sourceKind: receipt.sourceKind, version: receipt.version, receiptSha256: sha256(receiptBytes), records: records.filter(record => record.id !== 'retry'),
}, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ lane, sourceKind: receipt.sourceKind, glbFiles: records.length, cardTextTraces: Object.keys(labels).length }, null, 2));
