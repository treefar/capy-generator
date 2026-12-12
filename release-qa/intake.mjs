import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspectCard, inspectGlb } from './formats.mjs';
import { fingerprint, sha256 } from './versions.mjs';
import { browserTransfers, checkReference, equal, hasObservedInput, hex, inputs, keyFor, requiredOperations, versionProof } from './requirements.mjs';

export { sha256 };
const sourceKinds = new Set(['current-rerun', 'bundle-component', 'supplied', 'synthetic']);
const trials = new Set(['single', 'cancel', 'unsupported', 'rapid-repeat', 'stale-probe']);
const validInput = input => input && Number.isInteger(input.seed) && input.seed >= 0 && input.seed <= 0xffffffff &&
  typeof input.pose === 'string' && input.pose.length > 0 && typeof input.coat === 'string' && input.coat.length > 0;
const seedHex = seed => seed.toString(16).padStart(8, '0');

function hashInt(seed, salt) {
  let h = (seed ^ salt ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function identity(seed) {
  const no = String((hashInt(seed, 202) % 9999) + 1).padStart(4, '0');
  const rarityIndex = hashInt(seed, 101) % 100;
  const rarity = rarityIndex < 70 ? 'R' : rarityIndex < 95 ? 'SR' : 'AR';
  return { no, rarity, glb: `capybara-${seedHex(seed)}.glb`, card: `capy-${no}-${rarity}.png` };
}

export function cardIssues(summary, input, cardText, reference) {
  const issues = [];
  if (summary.transparentPixels || summary.translucentPixels) {
    issues.push(['CARD_ALPHA', '成品卡片應為完整不透明背景']);
  }
  const expected = identity(input.seed);
  const labels = Array.isArray(cardText) ? cardText : [];
  const labelAt = y => labels.find(label => label?.x === 94 && label.y === y && typeof label.label === 'string')?.label;
  const metaLabel = labels.find(label => label?.x === 92 && label.y === 150)?.label;
  if (labels.length && (metaLabel !== `CAPY #${expected.no}` ||
      !labels.some(label => label?.label === expected.rarity && label.y === 139) ||
      labelAt(1148) !== `毛色｜${input.coat}` || !labelAt(1194)?.endsWith(`姿勢：${input.pose}`) ||
      !labelAt(1336)?.startsWith(`seed ${seedHex(input.seed)} · `))) {
    issues.push(['CARD_STALE', '送出時的卡片文字與當前種子、姿勢、毛色、編號或稀有度不同']);
  }
  if (Array.isArray(input.observed?.colors) &&
      !equal(summary.swatches, input.observed.colors.map(color => String(color).toLowerCase()))) {
    issues.push(['CARD_STALE', 'PNG 色票和匯出前控制項不同']);
  }
  if (reference && (summary.summarySha256 !== reference.summarySha256 || summary.portraitSha256 !== reference.portraitSha256 ||
      !equal(summary.swatches, reference.swatches))) {
    issues.push(['CARD_STALE', 'PNG 摘要區、肖像區或色票與版別基準不同']);
  }
  return issues;
}

export async function readWithin(folder, file) {
  if (typeof file !== 'string' || isAbsolute(file) || /[:\\]/.test(file) ||
      file.split('/').some(part => !part || part === '.' || part === '..')) throw Error('收件路徑必須是安全的相對路徑');
  const base = await realpath(folder);
  const resolved = await realpath(resolve(base, file));
  const difference = relative(base, resolved);
  if (isAbsolute(difference) || difference === '..' || difference.startsWith('..' + sep)) throw Error('檔案連結導向收件目錄外');
  const info = await stat(resolved);
  if (!info.isFile() || info.size > 32 * 1024 * 1024) throw Error('收件檔案必須是小於 32 MiB 的一般檔案');
  return readFile(resolved);
}

export async function audit(matrix, receipt, read, reference, { scope = 'full' } = {}) {
  const issues = [], samples = [];
  const flag = (code, message, attempt, file) => issues.push({ code, message, attempt, file });
  const report = () => ({
    accepted: issues.length === 0, scope, sourceKind: receipt?.sourceKind ?? null, version: receipt?.version ?? null, issues, samples,
  });
  if (receipt?.schema !== 1 || !sourceKinds.has(receipt.sourceKind) || !Array.isArray(receipt.attempts)) {
    flag('RECEIPT_SCHEMA', '收件紀錄格式或來源類別無效');
    return report();
  }
  const version = matrix?.entries?.find(entry => entry.id === receipt.version?.id);
  if (!version?.files || !hex.test(version.fingerprint) || version.fingerprint !== fingerprint(version.files) || version.fingerprint !== receipt.version?.fingerprint) {
    flag('VERSION_MISMATCH', '入口或相依檔版本指紋未登錄或不符');
    return report();
  }
  const buildingReference = scope === 'reference';
  const browser = receipt.sourceKind === 'current-rerun';
  const component = receipt.sourceKind === 'bundle-component';
  const strict = ['docs', 'dist'].includes(version.id);
  if ((strict && !browser && !component) || (!strict && receipt.sourceKind !== 'synthetic') ||
      (scope !== 'full' && !browser)) {
    flag('RECEIPT_SCOPE', '正式版別只收有當版證據的元件或瀏覽器重跑');
    return report();
  }
  if (strict && !buildingReference) checkReference(reference, receipt, version, flag);
  if (!strict && (reference?.schema !== 1 || !Array.isArray(reference?.records) ||
      reference.version?.id !== version.id || reference.version?.fingerprint !== version.fingerprint)) {
    flag('REFERENCE_MISSING', '缺少這一版的基準摘要');
  }
  if (browser && reference?.sourceKind === 'bundle-component') {
    flag('BROWSER_REFERENCE_MISSING', '元件基準只驗收元件重跑，需要另取同版瀏覽器基準');
  }
  if (browser && receipt.errors?.length) {
    flag('CAPTURE_INCOMPLETE', '瀏覽器取證有執行錯誤');
  }
  if (strict) versionProof(receipt, version, scope, flag);
  if (receipt.attempts.length === 0) flag('NO_ATTEMPTS', '缺少收件操作');
  const required = new Map(strict ? requiredOperations(receipt, scope, flag).map(op => [op.id, op]) : []);
  for (const id of required.keys()) {
    if (!receipt.attempts.some(attempt => attempt?.id === id)) flag('REQUIRED_ATTEMPT', '缺少具名的必要操作', id);
  }
  const seen = new Set(), usedEvents = new Set(), usedFiles = new Set();
  for (const attempt of receipt.attempts) {
    const { id, kind, trial, input, downloads, events } = attempt ?? {};
    if (typeof id !== 'string' || !id || seen.has(id) || !['glb', 'card'].includes(kind) || !trials.has(trial) || !Array.isArray(downloads)) {
      flag('ATTEMPT_SCHEMA', '操作識別、類型或下載清單無效', id);
      continue;
    }
    seen.add(id);
    const operation = required.get(id);
    if (strict && !operation) {
      if (scope === 'full') flag('UNEXPECTED_ATTEMPT', '操作不屬於此稽核範圍或舊卡情境未重現', id);
      continue;
    }
    if (operation && (kind !== operation.kind || trial !== operation.trial || attempt.page !== operation.page ||
        (operation.input ? !validInput(input) || keyFor(input) !== keyFor(inputs[operation.input]) : input != null))) {
      flag('REQUIRED_ATTEMPT', '必要操作的格式、步驟、頁面或輸入不符', id);
    }
    const expectsNone = trial === 'cancel' || trial === 'unsupported';
    const eventCount = Array.isArray(events) ? new Set(events.map(event => event?.guid)).size : downloads.length;
    const cardSaves = Number(attempt.cardSaves) || 0;
    if (browser) {
      const page = Array.isArray(receipt.pages) ? receipt.pages.find(page => page?.name === attempt.page) : null;
      browserTransfers(attempt, page, usedEvents, flag);
      if (operation?.input && !hasObservedInput(input)) flag('INPUT_OBSERVATION', '缺少匯出前實際控制項與畫面值', id);
      if (kind === 'card' && (!Number.isInteger(attempt.cardSaves) ||
          attempt.cardSaves !== eventCount || (!expectsNone && downloads.some(file => !file?.cardText?.length)))) {
        flag('DOWNLOAD_EVIDENCE', '缺少卡片儲存動作與逐筆繪字證據', id);
      }
    }
    if (expectsNone) {
      if (Math.max(eventCount, downloads.length, cardSaves) !== 0) flag('UNEXPECTED_DOWNLOAD', '取消或缺支援情境仍觸發下載', id);
      continue;
    }
    if (Math.max(eventCount, downloads.length, cardSaves) > 1) flag('RESUBMITTED', '單次交付操作觸發多次匯出', id);
    if (downloads.length === 0) flag('MISSING_FILE', '操作沒有交付可讀的檔案', id);
    if (!validInput(input)) {
      flag('INPUT_MISSING', '需要合法的種子、姿勢及毛色輸入紀錄', id);
      continue;
    }
    if (component) {
      const labels = receipt.observations?.cardTextOnly?.[id];
      if (!Array.isArray(labels) || !labels.length) flag('CARD_TEXT_MISSING', '元件操作缺少卡片繪字紀錄', id);
      for (const [code, message] of cardIssues({}, input, labels)) flag(code, message, id);
    }
    const expected = identity(input.seed);
    const known = Array.isArray(reference?.records) ? reference.records.find(record => record?.key === keyFor(input) && record.kind === kind) : null;
    if (!buildingReference && !known) flag('INPUT_BASELINE_MISSING', '缺少此輸入組合與匯出格式的基準', id);
    if (browser && known && !equal(input.observed, known.observed)) {
      flag('INPUT_OBSERVATION', '匯出當下的完整控制項和同版基準不同', id);
    }
    for (const file of downloads) {
      const ending = kind === 'glb' ? '.glb' : '.png';
      if (!file || typeof file.name !== 'string' || typeof file.file !== 'string' ||
          extname(file.name) !== ending || extname(file.file) !== ending) {
        flag('BAD_EXTENSION', `需要 ${ending} 檔名及實體副檔名`, id, file?.file);
        continue;
      }
      const stem = expected[kind].slice(0, -ending.length);
      const storedName = basename(file.file);
      const nativeCollision = new RegExp(`^${stem} \\(\\d+\\)\\${ending}$`).test(storedName);
      if (file.name !== expected[kind] || (storedName !== expected[kind] && !(eventCount > 1 && nativeCollision))) {
        flag('BAD_FILENAME', `檔名應為 ${expected[kind]}`, id, file.file);
      }
      if (strict && usedFiles.has(file.file)) flag('DOWNLOAD_EVIDENCE', '不同操作共用同一份成品路徑', id, file.file);
      usedFiles.add(file.file);
      let bytes;
      try { bytes = await read(file.file); } catch (error) {
        flag(error.code === 'ENOENT' ? 'MISSING_FILE' : 'UNREADABLE_FILE', error.message, id, file.file);
        continue;
      }
      const digest = sha256(bytes);
      if (!hex.test(file.sha256) || digest !== file.sha256) flag('DIGEST_MISMATCH', '檔案 SHA-256 與收件紀錄不同', id, file.file);
      if (strict && bytes.length !== file.bytes) flag('DIGEST_MISMATCH', '實際位元組數與收件紀錄不同', id, file.file);
      if (browser) {
        const nativeFile = `${id}/native/${file.guid}`;
        try {
          if (sha256(await read(nativeFile)) !== digest) flag('DOWNLOAD_EVIDENCE', '瀏覽器原檔與交付成品指紋不同', id, nativeFile);
        } catch (error) {
          flag('DOWNLOAD_EVIDENCE', `無法讀取瀏覽器原檔 ${error.message}`, id, nativeFile);
        }
      }
      let summary;
      try { summary = (kind === 'glb' ? inspectGlb : inspectCard)(bytes); } catch (error) {
        flag(kind === 'glb' ? 'BAD_GLB' : 'BAD_PNG', error.message, id, file.file);
        continue;
      }
      const sample = { id, kind, input: keyFor(input), observed: input.observed, file: file.file, sha256: digest, ...summary };
      samples.push(sample);
      if (kind === 'glb') {
        if (known && (summary.geometrySha256 !== known.geometrySha256 || summary.paletteSha256 !== known.paletteSha256)) {
          flag('MODEL_CONTENT', 'GLB 幾何或色盤與版別基準不同', id, file.file);
        }
        continue;
      }
      for (const [code, message] of cardIssues(summary, input, file.cardText, known)) flag(code, message, id, file.file);
    }
  }
  return report();
}

export async function createReference(matrix, receipt, read, receiptSha256) {
  if (receipt?.sourceKind !== 'current-rerun' || !hex.test(receiptSha256)) throw Error('基準須使用附收件 SHA-256 的當版瀏覽器重跑');
  const assessment = await audit(matrix, receipt, read, undefined, { scope: 'reference' });
  if (!assessment.accepted || assessment.samples.length !== 8) throw Error(`基準失敗或少於八件：${JSON.stringify(assessment.issues)}`);
  const samples = assessment.samples;
  const one = (prefix, type) => samples.find(sample => sample.id === `desktop-${prefix}-${type}`);
  const a = one('a', 'glb'), retry = one('retry', 'glb'), pose = one('pose', 'glb'), coat = one('coat', 'glb');
  const cardA = one('a', 'card'), cardRetry = one('retry', 'card'), cardPose = one('pose', 'card'), cardCoat = one('coat', 'card');
  if (a.input !== retry.input || !equal(a.observed, retry.observed) ||
      ![a, retry, pose, coat].every((model, index) => equal(model.observed, [cardA, cardRetry, cardPose, cardCoat][index].observed)) ||
      a.geometrySha256 !== retry.geometrySha256 || a.paletteSha256 !== retry.paletteSha256 ||
      cardA.summarySha256 !== cardRetry.summarySha256 || cardA.portraitSha256 !== cardRetry.portraitSha256 ||
      a.geometrySha256 === pose.geometrySha256 || a.geometrySha256 !== coat.geometrySha256 || a.paletteSha256 === coat.paletteSha256 ||
      cardA.summarySha256 === cardPose.summarySha256 || cardA.summarySha256 === cardCoat.summarySha256 ||
      cardA.portraitSha256 === cardPose.portraitSha256 || equal(cardA.swatches, cardCoat.swatches)) {
    throw Error('重試一致性或姿勢／毛色實際變化檢查失敗');
  }
  return {
    schema: 1, sourceKind: receipt.sourceKind, version: receipt.version, receiptSha256, environment: receipt.environment,
    records: samples.filter(sample => !sample.id.includes('-retry-')).map(({ input, ...sample }) => ({ key: input, ...sample })),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [, , command, matrixFile, receiptFile, referenceFile] = process.argv;
    if (!['audit', 'audit-normal', 'reference'].includes(command) || !matrixFile || !receiptFile || (command !== 'reference' && !referenceFile)) {
      throw Error('用法：node intake.mjs <audit|audit-normal|reference> <versions.json> <receipt.json> [reference.json]');
    }
    const matrix = JSON.parse(await readFile(matrixFile, 'utf8'));
    const raw = await readFile(receiptFile);
    const receipt = JSON.parse(raw);
    const read = file => readWithin(dirname(resolve(receiptFile)), file);
    if (command === 'reference') {
      console.log(JSON.stringify(await createReference(matrix, receipt, read, sha256(raw)), null, 2));
    } else {
      const reference = JSON.parse(await readFile(referenceFile, 'utf8'));
      const report = await audit(matrix, receipt, read, reference, { scope: command === 'audit-normal' ? 'normal' : 'full' });
      console.log(JSON.stringify(report, null, 2));
      if (!report.accepted) process.exitCode = 1;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
