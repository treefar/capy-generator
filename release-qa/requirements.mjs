const seed = 0x12345678;
export const inputs = {
  A: { seed, pose: '坐姿', coat: '黃金' },
  P: { seed, pose: '麵包趴', coat: '黃金' },
  C: { seed, pose: '坐姿', coat: '櫻花' },
};
export const hex = /^[a-f0-9]{64}$/;
export const keyFor = ({ seed, pose, coat }) => JSON.stringify([seed, pose, coat]);
export const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const browserPages = ['desktop', 'repeat', 'mobile', 'no-webgl', 'no-card-webgl', 'missing-bundle'];
const kinds = ['glb', 'card'];
const paired = (id, input, page, trial = 'single') => kinds.map(kind => ({ id: `${id}-${kind}`, input, page, kind, trial }));
export const desktopBaseline = [
  ...paired('desktop-a', 'A', 'desktop'), ...paired('desktop-retry', 'A', 'desktop'),
  ...paired('desktop-pose', 'P', 'desktop'), ...paired('desktop-coat', 'C', 'desktop'),
];
const component = [['base', 'A'], ['retry', 'A'], ['changed-pose', 'P'], ['changed-coat', 'C']]
  .map(([id, input]) => ({ id, input, kind: 'glb', trial: 'single' }));
const unsupported = (id, page, kind) => ({ id, page, kind, trial: 'unsupported' });
const normalBrowser = [
  ...desktopBaseline, ...paired('desktop-restore', 'A', 'desktop'), ...paired('mobile-a', 'A', 'mobile'),
  { id: 'cancel-card', input: 'A', page: 'desktop', kind: 'card', trial: 'cancel' },
  unsupported('no-webgl', 'no-webgl', 'card'), unsupported('no-webgl-glb', 'no-webgl', 'glb'),
  unsupported('no-card-webgl', 'no-card-webgl', 'card'),
  unsupported('missing-bundle', 'missing-bundle', 'card'), unsupported('missing-bundle-glb', 'missing-bundle', 'glb'),
];
const repeat = paired('repeat', 'A', 'repeat', 'rapid-repeat');
const stale = { id: 'stale-card', input: 'P', page: 'desktop', kind: 'card', trial: 'stale-probe' };

export function requiredOperations(receipt, scope, flag) {
  if (receipt.sourceKind === 'bundle-component') return component;
  if (scope === 'reference') return desktopBaseline;
  if (scope === 'normal') return normalBrowser;
  const probe = receipt.observations?.keyboardUnderlay;
  const clicked = probe?.underlayFocused === true;
  const changed = clicked && probe.modalStayedOpen === true && probe.before?.pose === inputs.A.pose && probe.after?.pose === inputs.P.pose;
  if (!probe?.tabPath?.length || probe.before?.pose !== inputs.A.pose || !probe.after?.pose ||
      probe.status !== (changed ? 'pose-changed' : 'not-reproduced')) {
    flag('STALE_PROBE_EVIDENCE', '缺少切換前後的畫面姿勢，或舊卡探測狀態與實際切換不符', stale.id);
  }
  return [...normalBrowser, ...repeat, ...(changed ? [stale] : [])];
}

const color = /^#[0-9a-f]{6}$/i;
const sliderFields = {
  shapeSliders: ['headRatio', 'chubby', 'bodyLen', 'legLen', 'earSize', 'snoutLen'],
  coatSliders: ['patternAmt', 'patternScale', 'bellyAmt'],
  eyeSliders: ['pupil', 'lid'],
};
export function hasObservedInput(input) {
  const seen = input?.observed;
  return seen && Number.isInteger(input.seed) && seen.seed === `seed ${input.seed.toString(16).padStart(8, '0')}` &&
    seen.pose === input.pose && seen.coat === input.coat && typeof seen.pattern === 'string' && !!seen.pattern &&
    Array.isArray(seen.colors) && seen.colors.length === 4 && seen.colors.every(value => color.test(value)) &&
    color.test(seen.eyeColor2) && typeof seen.fuzz === 'boolean' && typeof seen.heterochromia === 'boolean' &&
    seen.motion === false && typeof seen.accessory === 'string' && !!seen.accessory &&
    Object.entries(sliderFields).every(([id, fields]) => fields.every(field => {
      const value = seen.sliders?.[id]?.[field];
      return typeof value === 'string' && value !== '' && Number(value) >= 0 && Number(value) <= 1;
    })) && typeof seen.number === 'string' && !!seen.number && ['R', 'SR', 'AR'].includes(seen.rarity);
}

export function versionProof(receipt, version, scope, flag) {
  if (receipt.sourceKind === 'bundle-component') {
    if (!receipt.fileEvidence || !equal(Object.entries(receipt.fileEvidence).sort(), Object.entries(version.files).sort())) {
      flag('VERSION_REQUESTS', '元件收件缺少完整入口、相依檔與版別指紋的讀檔證據');
    }
    return;
  }
  const paths = Object.entries(version.files).filter(([path]) => /\.(html|js|css)$/.test(path));
  const names = scope === 'reference' ? ['desktop'] : scope === 'normal' ? browserPages.filter(name => name !== 'repeat') : browserPages;
  const pages = Array.isArray(receipt.pages) ? receipt.pages : [];
  if (!receipt.environment?.browser?.product || !hex.test(receipt.environment.toolSha256) || !Array.isArray(receipt.errors)) {
    flag('VERSION_REQUESTS', '缺少瀏覽器版本、取證程式指紋或執行狀態');
  }
  const frames = new Set();
  for (const name of names) {
    const matches = pages.filter(page => page?.name === name);
    const [page] = matches;
    const requests = Array.isArray(page?.requests) ? page.requests : [];
    if (matches.length !== 1 || typeof page.frameId !== 'string' || !page.frameId || frames.has(page.frameId) ||
        page.mobile !== (name === 'mobile') || paths.length < 3 || !paths.every(([path, sha256]) => {
          const blocked = name === 'missing-bundle' && path.endsWith('.js');
          const matching = requests.filter(request => request?.path === path);
          return matching.length && matching.every(request => (
            request.status === (blocked ? 404 : 200) && request.sha256 === (blocked ? null : sha256)
          ));
        })) flag('VERSION_REQUESTS', `缺少 ${name} 的同版入口及相依請求，或狀態／雜湊不符`, name);
    frames.add(page?.frameId);
  }
  if (scope === 'reference') return;
  const o = receipt.observations;
  const cancelIndex = receipt.attempts.findIndex(attempt => attempt?.id === 'cancel-card');
  const first = receipt.attempts.findIndex(attempt => attempt?.id === 'desktop-a-card');
  const retry = receipt.attempts.findIndex(attempt => attempt?.id === 'desktop-retry-glb');
  if (o?.cancelCard?.opened !== true || o.cancelCard.closed !== true || !['Escape', 'close-button'].includes(o.cancelCard.method) ||
      first < 0 || cancelIndex <= first || retry <= cancelIndex) {
    flag('CANCEL_EVIDENCE', '缺少先開卡、再取消、其後重試的取證', 'cancel-card');
  }
  if (!(o?.mobile?.touchPoints > 0) || o.mobile.downloadAttribute !== true) {
    flag('MOBILE_EVIDENCE', '缺少觸控環境與下載介面證據', 'mobile');
  }
  for (const name of browserPages.slice(3)) {
    const fault = o?.[name];
    const denied = Array.isArray(fault?.deniedContexts) ? fault.deniedContexts : [];
    const proven = name === 'missing-bundle' ? fault?.poseOptions === 0 : denied.some(context =>
      context.kind?.startsWith('webgl') && (name === 'no-webgl' ? context.id === 'scene' : context.id !== 'scene'));
    if (fault?.documentReady !== 'complete' || fault.modalOpen !== false || fault.downloads !== 0 || !proven) {
      flag('UNSUPPORTED_EVIDENCE', `缺少 ${name} 的故障注入和零下載證據`, name);
    }
  }
}

export function checkReference(reference, receipt, version, flag) {
  if (reference?.schema !== 1 || !Array.isArray(reference.records) ||
      reference.version?.id !== version.id || reference.version?.fingerprint !== version.fingerprint) {
    flag('REFERENCE_MISSING', '缺少這一版的基準摘要');
    return;
  }
  if (reference.sourceKind !== receipt.sourceKind) {
    flag('REFERENCE_MISSING', '基準來源與收件範圍不同');
    return;
  }
  const isComponent = receipt.sourceKind === 'bundle-component';
  const formats = isComponent ? ['glb'] : kinds;
  if (!hex.test(reference.receiptSha256) || reference.records.length !== 3 * formats.length ||
      !Object.values(inputs).every(input => formats.every(kind => reference.records.some(record => (
        record?.key === keyFor(input) && record.kind === kind && hex.test(record.sha256) &&
        (isComponent || hasObservedInput({ ...input, observed: record.observed })) &&
        (kind === 'glb' ? hex.test(record.geometrySha256) && hex.test(record.paletteSha256) :
          hex.test(record.summarySha256) && hex.test(record.portraitSha256) &&
          Array.isArray(record.swatches) && record.swatches.length === 4 && record.swatches.every(value => color.test(value)))
      ))))) flag('REFERENCE_INCOMPLETE', '同版基準缺少三組輸入、必要成品摘要或來源指紋');
}

export function browserTransfers(attempt, page, used, flag) {
  const events = Array.isArray(attempt.events) ? attempt.events : [];
  if (!Array.isArray(attempt.events) || !page?.frameId || new Set(events.map(record => record?.guid)).size !== events.length ||
      events.some(record => !record || !/^[a-f0-9-]{36}$/i.test(record.guid) || !Number.isFinite(Date.parse(record.startedAt)) ||
        record.frameId !== page.frameId || record.group !== attempt.id || !['completed', 'canceled'].includes(record.state))) {
    flag('DOWNLOAD_EVIDENCE', '缺少本次操作的瀏覽器事件或事件識別不符', attempt.id);
    return;
  }
  const completed = events.filter(record => record.state === 'completed');
  if (completed.length !== attempt.downloads.length || events.some(event => used.has(event.guid)) ||
      attempt.downloads.some(file => !file || !completed.some(event => event.guid === file.guid &&
        event.file === `${attempt.id}/${event.guid}/${event.suggestedFilename}` &&
        event.nativeFile === `${attempt.id}/native/${event.guid}` && event.file === file.file &&
        event.suggestedFilename === file.name && event.sha256 === file.sha256 && event.bytes === file.bytes)) ||
      new Set(attempt.downloads.map(file => file?.guid)).size !== attempt.downloads.length) {
    flag('DOWNLOAD_EVIDENCE', '每筆完成事件須有獨立原檔及成品路徑、雜湊和位元組數', attempt.id);
  }
  for (const event of events) used.add(event.guid);
}
