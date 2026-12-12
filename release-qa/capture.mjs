import { spawn } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fingerprint, sha256 } from './versions.mjs';

function openBrowser(executable, profile, engineOptions) {
  const browser = spawn(executable, [
    '--headless', '--remote-debugging-pipe', '--no-first-run', '--disable-background-networking',
    '--disable-component-update', '--disable-extensions', '--disable-sync', '--no-default-browser-check', '--disable-crash-reporter',
    '--host-resolver-rules=MAP * ~NOTFOUND',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    ...engineOptions,
    `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true,
    env: { ...process.env, TEMP: profile, TMP: profile } });
  let diagnostics = '';
  let terminalError;
  let serial = 0;
  const pending = new Map();
  const handlers = new Map();
  let incoming = Buffer.alloc(0);
  browser.stderr.on('data', data => { diagnostics = (diagnostics + data).slice(-4000); });
  const failed = error => {
    terminalError = error;
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  };
  browser.on('error', failed);
  browser.on('exit', code => failed(Error(`Chromium 離開 ${code}\n${diagnostics}`)));
  browser.stdio[3].on('error', failed);
  browser.stdio[4].on('data', chunk => {
    incoming = Buffer.concat([incoming, chunk]);
    for (let end; (end = incoming.indexOf(0)) !== -1;) {
      const message = JSON.parse(incoming.subarray(0, end));
      incoming = incoming.subarray(end + 1);
      if (message.id) {
        const entry = pending.get(message.id);
        if (entry) {
          if (message.error) entry.reject(Error(message.error.message));
          else entry.resolve(message.result);
          pending.delete(message.id);
        }
      } else handlers.get(message.method)?.(message.params, message.sessionId);
    }
  });
  return {
    on: (method, handler) => handlers.set(method, handler),
    send(method, params = {}, sessionId) {
      if (terminalError) return Promise.reject(terminalError);
      const id = ++serial;
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { pending.delete(id); reject(Error(`${method} 逾時\n${diagnostics}`)); }, 25000);
        pending.set(id, {
          resolve: value => { clearTimeout(timeout); resolve(value); },
          reject: error => { clearTimeout(timeout); reject(error); },
        });
        browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
      });
    },
    close: () => browser.kill(),
  };
}

function observePage({ frozen, noModel }) {
  const qa = window.__deliveryQa = { cardText: [], saves: [], missing: [] };
  if (frozen) {
    const now = performance.now;
    performance.now = () => 0;
    requestAnimationFrame = () => 1;
    qa.restoreClock = () => { performance.now = now; };
  }
  if (noModel) {
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
      if (kind.startsWith('webgl') && (noModel === 'main' || this.id !== 'scene')) {
        qa.missing.push({ kind, id: this.id });
        return null;
      }
      return context.call(this, kind, ...options);
    };
  }
  // 只接管「隨機遇見」本次呼叫的第一個亂數，保留原本的 seed 重建和按鈕處理器。
  const random = Math.random;
  Math.random = function () {
    if (qa.armed) {
      qa.armed = false;
      return (qa.seed + 0.5) / 0xFFFFFFFF;
    }
    return random();
  };
  addEventListener('click', event => {
    if (event.target.id === 'btnRandom' && Number.isInteger(qa.seed)) qa.armed = true;
    if (['btnCard', 'btnCardTheme'].includes(event.target.id)) qa.cardText.length = 0;
  }, true);
  const fillText = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (label, x, y, ...rest) {
    if (this.canvas.id === 'cardCanvas') qa.cardText.push({ label, x, y });
    return fillText.call(this, label, x, y, ...rest);
  };
  const toBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (...args) {
    if (this.id === 'cardCanvas') qa.saves.push(structuredClone(qa.cardText));
    return toBlob.apply(this, args);
  };
}

const [, , matrixFile, lane, executable, output, ...engineOptions] = process.argv;
if (!['docs', 'dist'].includes(lane) || !matrixFile || !executable || !output) {
  throw Error('用法：node capture.mjs <versions.json> <docs|dist> <Chromium 執行檔> <工單 evidence 內的新目錄>');
}
const matrix = JSON.parse(await readFile(matrixFile, 'utf8'));
const version = matrix.entries.find(entry => entry.id === lane);
if (fingerprint(version.files) !== version.fingerprint) throw Error('版別矩陣損毀');
const routes = new Map();
const mime = { html: 'text/html; charset=utf-8', js: 'application/javascript', css: 'text/css' };
for (const [path, expected] of Object.entries(version.files)) {
  const bytes = await readFile(join(matrix.root, path));
  if (sha256(bytes) !== expected) throw Error(`版別檔指紋已改變 ${path}`);
  const ext = path.split('.').at(-1);
  if (mime[ext]) routes.set('/' + path.slice(lane.length + 1), { path, bytes, type: mime[ext], sha256: expected });
}
const out = resolve(output);
await mkdir(out);
const profile = join(out, 'browser-runtime');
await mkdir(profile);
const permittedEngineOptions = ['--in-process-gpu', '--no-sandbox'];
if (engineOptions.some(option => !permittedEngineOptions.includes(option))) throw Error('瀏覽器選項無效');
const client = openBrowser(executable, profile, engineOptions);
const active = new Map();
const events = [];
const transferFrames = new Map();
client.on('Browser.downloadWillBegin', data => {
  const record = { ...data, startedAt: new Date().toISOString(), state: 'inProgress', group: transferFrames.get(data.frameId) };
  active.set(data.guid, record);
  events.push(record);
});
client.on('Browser.downloadProgress', ({ filePath: _absolutePath, ...data }) => Object.assign(active.get(data.guid) ?? {}, data));
const pages = new Map();
client.on('Runtime.exceptionThrown', (data, id) => pages.get(id)?.errors.push(data.exceptionDetails.exception?.description ?? data.exceptionDetails.text));
client.on('Runtime.consoleAPICalled', (data, id) => {
  if (['error', 'warning'].includes(data.type)) pages.get(id)?.console.push(data.args.map(arg => arg.value ?? arg.description).join(' '));
});
const callbackProblems = [];
client.on('Fetch.requestPaused', (event, session) => {
  const url = new URL(event.request.url);
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  const data = url.hostname === 'g204.invalid' ? routes.get(path) : null;
  const proof = pages.get(session)?.requests;
  const allowed = data && !(pages.get(session)?.missingBundle && path.endsWith('.js'));
  proof?.push({ path: data?.path ?? path, sha256: allowed ? data.sha256 : null, status: allowed ? 200 : 404 });
  client.send('Fetch.fulfillRequest', {
    requestId: event.requestId, responseCode: allowed ? 200 : 404,
    responseHeaders: [{ name: 'Content-Type', value: allowed ? data.type : 'text/plain' }],
    body: allowed ? data.bytes.toString('base64') : '',
  }, session).catch(err => callbackProblems.push(err.message));
});

async function wait(predicate, label, timeout = 8000) {
  const until = Date.now() + timeout;
  do {
    const value = await predicate();
    if (value) return value;
    await delay(60);
  } while (Date.now() < until);
  throw Error(`等候逾時 ${label}`);
}

async function makePage(name, { mobile = false, frozen = true, noModel = '', missingBundle = false } = {}) {
  const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
  const page = { name, mobile, frozen, noModel, missingBundle, requests: [], errors: [], console: [] };
  pages.set(sessionId, page);
  const send = (method, params) => client.send(method, params, sessionId);
  const evaluate = async (fn, ...args) => {
    const reply = await send('Runtime.evaluate', {
      expression: `(${fn})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true,
    });
    if (reply.exceptionDetails) throw Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    return reply.result.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://g204.invalid/*' }] });
  await send('Emulation.setDeviceMetricsOverride', { mobile, width: mobile ? 390 : 1365, height: mobile ? 844 : 900, deviceScaleFactor: mobile ? 2 : 1 });
  if (mobile) {
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36',
      platform: 'Android',
    });
  }
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${observePage})(${JSON.stringify({ frozen, noModel })})` });
  const { frameId } = await send('Page.navigate', { url: 'http://g204.invalid/index.html' });
  page.frameId = frameId;
  await wait(() => evaluate(() => location.href === 'http://g204.invalid/index.html' &&
    document.readyState === 'complete' && !!document.querySelector('#btnGlb')), '入口與按鈕載入');
  if (frozen) await evaluate(() => window.__deliveryQa.restoreClock());
  const point = async (selector, label) => evaluate((selector, label) => {
    const element = [...document.querySelectorAll(selector)].find(node => !label || node.textContent.trim() === label);
    if (!element) throw Error(`缺少按鈕 ${selector} ${label}`);
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const { x, y, width, height } = element.getBoundingClientRect();
    const cx = Math.round(x + width / 2), cy = Math.round(y + height / 2);
    if (!element.contains(document.elementFromPoint(cx, cy))) throw Error(`按鈕受遮擋 ${selector} ${label} @${cx},${cy}`);
    return { x: cx, y: cy };
  }, selector, label ?? '');
  const click = async (selector, label) => {
    const coords = await point(selector, label);
    if (mobile) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [coords] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...coords, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...coords, button: 'left', clickCount: 1 });
    }
  };
  const key = async (key, virtualKey) => {
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: virtualKey });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: virtualKey });
  };
  return { page, evaluate, click, key, send, frameId, close: () => client.send('Target.closeTarget', { targetId }) };
}

const attempts = [];
async function collect(page, id, kind, input, action, { expected = 1, trial = 'single' } = {}) {
  const downloadDir = join(out, id);
  await mkdir(downloadDir);
  const nativeDir = join(downloadDir, 'native');
  await mkdir(nativeDir);
  transferFrames.set(page.frameId, id);
  await client.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: nativeDir, eventsEnabled: true });
  const saveStart = await page.evaluate(() => window.__deliveryQa.saves.length);
  if (input) input = await readInput(page, input);
  await action();
  const records = () => events.filter(event => event.group === id);
  if (expected) await wait(() => records().filter(record => record.state === 'completed').length >= expected, id, 16000);
  // 靜候事件佇列，涵蓋同一操作觸發的第二筆下載。
  await delay(trial === 'rapid-repeat' ? 1300 : expected ? 350 : 1300);
  if (records().some(record => record.state === 'inProgress')) {
    await wait(() => records().every(record => record.state !== 'inProgress'), `${id} 落檔完成`, 16000);
  }
  const cardTexts = await page.evaluate(start => window.__deliveryQa.saves.slice(start), saveStart);
  const downloads = [];
  for (const [index, record] of records().entries()) {
    if (record.state !== 'completed') continue;
    if (!/^[a-f0-9-]{36}$/i.test(record.guid) || !/^capy(?:bara)?-[\w-]+\.(?:glb|png)$/.test(record.suggestedFilename)) {
      throw Error(`瀏覽器下載識別或檔名異常 ${id}`);
    }
    const nativeFile = `${id}/native/${record.guid}`;
    const file = `${id}/${record.guid}/${record.suggestedFilename}`;
    const path = join(out, file);
    await mkdir(join(downloadDir, record.guid));
    await copyFile(join(out, nativeFile), path, constants.COPYFILE_EXCL);
    const bytes = await readFile(path);
    Object.assign(record, { file, nativeFile, sha256: sha256(bytes), bytes: bytes.length });
    downloads.push({
      name: record.suggestedFilename, file, sha256: record.sha256,
      bytes: bytes.length, guid: record.guid, cardText: kind === 'card' ? cardTexts[index] : undefined,
    });
  }
  attempts.push({ id, kind, trial, page: page.page.name, input, downloads, events: records(), cardSaves: cardTexts.length });
  return attempts.at(-1);
}

const seed = 0x12345678;
const inputs = {
  A: { seed, pose: '坐姿', coat: '黃金' },
  P: { seed, pose: '麵包趴', coat: '黃金' },
  C: { seed, pose: '坐姿', coat: '櫻花' },
};
const observations = {};
const errorRecords = [];
const versionInfo = await client.send('Browser.getVersion').catch(error => {
  client.close();
  throw error;
});
const modal = page => page.evaluate(() => !document.querySelector('#cardModal').classList.contains('hidden'));
const controls = page => page.evaluate(() => ({
    seed: document.querySelector('#metaSeed').textContent,
    pose: document.querySelector('#poseGrid .on')?.textContent.trim(),
    coat: document.querySelector('#coatGrid .on')?.textContent.trim(),
    pattern: document.querySelector('#patternType').value,
    colors: ['baseColor', 'patternColor', 'bellyColor', 'eyeColor'].map(id => document.getElementById(id).value),
    eyeColor2: document.getElementById('eyeColor2').value,
    fuzz: document.getElementById('fuzzToggle').checked,
    heterochromia: document.getElementById('heteroToggle').checked,
    motion: document.getElementById('btnMotion').classList.contains('on'),
    accessory: document.querySelector('#accGrid .on')?.textContent.trim(),
    sliders: Object.fromEntries(['shapeSliders', 'coatSliders', 'eyeSliders'].map(id => [id, Object.fromEntries(
      [...document.querySelectorAll(`#${id} input[data-slider]`)].map(input => [input.dataset.slider, input.value]),
    )])),
    number: document.querySelector('#metaNo').textContent, rarity: document.querySelector('#metaRarity').textContent,
}));
async function readInput(page, input) {
  const seen = await controls(page);
  if (seen.seed !== `seed ${input.seed.toString(16).padStart(8, '0')}` || seen.pose !== input.pose || seen.coat !== input.coat) {
    throw Error(`畫面輸入未同步 ${JSON.stringify(seen)}`);
  }
  return { ...input, observed: seen };
}
async function setInput(page, input) {
  await page.evaluate(seed => { window.__deliveryQa.seed = seed; }, input.seed);
  await page.click('#btnRandom');
  await page.click('#poseGrid button', input.pose);
  await page.click('#coatGrid button', input.coat);
  return readInput(page, input);
}
async function pair(page, key, input) {
  const state = await setInput(page, input);
  await collect(page, `${key}-glb`, 'glb', state, () => page.click('#btnGlb'));
  await page.click('#btnCard');
  if (!await modal(page)) throw Error('收藏卡未開啟');
  if (key === 'mobile-a') {
    const shot = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(join(out, 'mobile-card-viewport.png'), Buffer.from(shot.data, 'base64'), { flag: 'wx' });
  }
  await collect(page, `${key}-card`, 'card', state, () => page.click('#btnCardSave'));
  await page.click('#btnCardClose');
  if (await modal(page)) throw Error('收藏卡未關閉');
  return state;
}
async function scenario(name, run) {
  try { await run(); } catch (error) { errorRecords.push({ name, error: error.stack }); }
}

try {
  await scenario('桌面固定輸入、取消與重試', async () => {
    const page = await makePage('desktop');
    const a = await pair(page, 'desktop-a', inputs.A);
    await collect(page, 'cancel-card', 'card', a, async () => {
      await page.click('#btnCard');
      if (!await modal(page)) throw Error('取消前彈窗未開啟');
      await page.key('Escape', 27);
      observations.escapeClosesCard = !await modal(page);
      if (await modal(page)) await page.click('#btnCardClose');
      if (await modal(page)) throw Error('取消後彈窗仍開啟');
      observations.cancelCard = { opened: true, closed: true, method: observations.escapeClosesCard ? 'Escape' : 'close-button' };
    }, { expected: 0, trial: 'cancel' });
    await pair(page, 'desktop-retry', inputs.A);
    await pair(page, 'desktop-pose', inputs.P);
    await pair(page, 'desktop-coat', inputs.C);
    // 焦點若能離開彈窗，從真實 Tab 序列操作底下的姿勢按鈕。
    await pair(page, 'desktop-restore', inputs.A);
    await page.click('#btnCard');
    let underlayFocused = false;
    const tabPath = [];
    for (let i = 0; i < 30; i++) {
      await page.key('Tab', 9);
      const focus = await page.evaluate(() => ({
        id: document.activeElement.id, parent: document.activeElement.parentElement?.id,
        label: document.activeElement.textContent.trim().slice(0, 32),
      }));
      tabPath.push(focus);
      if (focus.parent === 'poseGrid' && focus.label === inputs.P.pose) { underlayFocused = true; break; }
    }
    const before = await controls(page);
    const probe = observations.keyboardUnderlay = { underlayFocused, tabPath, before, after: before, modalStayedOpen: false, status: 'not-reproduced' };
    if (underlayFocused && await modal(page)) {
      await page.key('Enter', 13);
      probe.after = await controls(page);
      probe.modalStayedOpen = await modal(page);
      if (probe.modalStayedOpen && before.pose === inputs.A.pose && probe.after.pose === inputs.P.pose) {
        probe.status = 'pose-changed';
        await collect(page, 'stale-card', 'card', inputs.P, () => page.click('#btnCardSave'), { trial: 'stale-probe' });
      }
    }
    if (await modal(page)) await page.click('#btnCardClose');
    await page.close();
  });
  await scenario('快速重送', async () => {
    const page = await makePage('repeat');
    const a = await setInput(page, inputs.A);
    await collect(page, 'repeat-glb', 'glb', a, async () => {
      await page.click('#btnGlb');
      await page.click('#btnGlb');
    }, { trial: 'rapid-repeat' });
    await page.click('#btnCard');
    await collect(page, 'repeat-card', 'card', a, async () => {
      await page.click('#btnCardSave');
      await page.click('#btnCardSave');
    }, { trial: 'rapid-repeat' });
    await page.close();
  });
  await scenario('行動觸控', async () => {
    const page = await makePage('mobile', { mobile: true });
    observations.mobile = await page.evaluate(() => ({
      width: innerWidth, height: innerHeight, devicePixelRatio, touchPoints: navigator.maxTouchPoints,
      downloadAttribute: 'download' in HTMLAnchorElement.prototype, motionButtons: document.querySelectorAll('#motionHint button').length,
    }));
    await pair(page, 'mobile-a', inputs.A);
    await page.close();
  });
  for (const [name, fault] of [['no-webgl', { noModel: 'main' }], ['no-card-webgl', { noModel: 'card' }], ['missing-bundle', { missingBundle: true }]]) {
    await scenario(name, async () => {
      const page = await makePage(name, { frozen: false, ...fault });
      const attempt = await collect(page, name, 'card', null, () => page.click('#btnCard'), { trial: 'unsupported', expected: 0 });
      observations[name] = await page.evaluate(() => ({
        documentReady: document.readyState, bodyText: document.body.innerText.slice(0, 180),
        sceneWidth: document.querySelector('#scene').width, poseOptions: document.querySelector('#poseGrid').childElementCount,
        modalOpen: !document.querySelector('#cardModal').classList.contains('hidden'), deniedContexts: window.__deliveryQa.missing,
      }));
      observations[name].downloads = attempt.downloads.length;
      if (name !== 'no-card-webgl') {
        await collect(page, `${name}-glb`, 'glb', null, () => page.click('#btnGlb'), { trial: 'unsupported', expected: 0 });
      }
      await page.close();
    });
  }
} finally {
  const capture = {
    schema: 1, sourceKind: 'current-rerun', version: { id: lane, fingerprint: version.fingerprint },
    environment: { node: process.version, browser: versionInfo, engineOptions, timing: 'zero-first-frame', capturedAt: new Date().toISOString(), toolSha256: sha256(await readFile(process.argv[1])) },
    attempts, observations, pages: [...pages.values()], errors: [...errorRecords, ...callbackProblems],
  };
  await writeFile(join(out, 'receipt.json'), JSON.stringify(capture, null, 2) + '\n', { flag: 'wx' });
  await client.send('Browser.close').catch(() => {});
  client.close();
  console.log(JSON.stringify({ lane, attempts: attempts.map(({ id, downloads }) => [id, downloads.length]), errors: capture.errors }, null, 2));
  if (capture.errors.length) process.exitCode = 2;
}
