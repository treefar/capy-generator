import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { audit, readWithin } from './intake.mjs';

const matrix = JSON.parse(await readFile(new URL('./versions.json', import.meta.url)));
const fixtureRoot = process.env.CAPY_QA_ROUNDTRIP_FIXTURES;
const realRoot = process.env.CAPY_QA_BROWSER_FIXTURES;
const load = async path => JSON.parse(await readFile(path, 'utf8'));
const codes = report => report.issues.map(issue => issue.code);

for (const lane of ['docs', 'dist']) {
  test(`${lane}：缺整筆操作、只有取消及空基準一律拒收`, { skip: !(fixtureRoot || realRoot) }, async () => {
    const folder = resolve(fixtureRoot || realRoot, `${lane}-component`);
    const receipt = await load(join(folder, 'receipt.json'));
    const reference = await load(join(folder, 'reference.json'));
    const read = file => readWithin(folder, file);
    const browserReference = { ...reference, sourceKind: 'current-rerun', records: [] };
    const cancelOnly = {
      schema: 1, sourceKind: 'current-rerun', version: receipt.version,
      attempts: [{ id: 'cancel-card', kind: 'card', trial: 'cancel', downloads: [], events: [] }],
    };
    const cases = [
      ['缺整筆', { ...receipt, attempts: [receipt.attempts[0]] }, reference, 'REQUIRED_ATTEMPT'],
      ['只取消', cancelOnly, browserReference, 'REQUIRED_ATTEMPT'],
      ['獨立檢查空基準', receipt, { ...reference, records: [] }, 'REFERENCE_INCOMPLETE'],
      ['缺版別證據', cancelOnly, browserReference, 'VERSION_REQUESTS'],
    ];
    const failures = [];
    for (const [label, candidate, baseline, issue] of cases) {
      const result = await audit(matrix, candidate, read, baseline);
      if (result.accepted || !codes(result).includes(issue)) {
        failures.push(`${label} accepted=${result.accepted} codes=${codes(result).join(',')} expected=${issue}`);
      }
    }
    assert.deepEqual(failures, []);
  });

  test(`${lane}：完整元件收件四件及卡片文字`, { skip: !realRoot }, async () => {
    const folder = resolve(realRoot, `${lane}-component`);
    const receipt = await load(join(folder, 'receipt.json'));
    const reference = await load(join(folder, 'reference.json'));
    const read = file => readWithin(folder, file);
    const result = await audit(matrix, receipt, read, reference);
    assert.deepEqual(result.issues, []);
    assert.equal(result.samples.length, 4);
    assert.equal(Object.keys(receipt.observations.cardTextOnly).length, 4);
  });

  test(`${lane}：正常往返全收，重送實物保留兩筆事件和落檔`, { skip: !realRoot }, async () => {
    const folder = resolve(realRoot, `${lane}-browser`);
    const receipt = await load(join(folder, 'receipt.json'));
    const reference = await load(join(folder, 'reference.json'));
    const read = file => readWithin(folder, file);
    const normal = await audit(matrix, receipt, read, reference, { scope: 'normal' });
    assert.deepEqual(normal.issues, []);
    assert.equal(normal.samples.length, 12);
    for (const kind of ['glb', 'card']) {
      const a = receipt.attempts.find(attempt => attempt.id === `desktop-a-${kind}`);
      const mobile = receipt.attempts.find(attempt => attempt.id === `mobile-a-${kind}`);
      assert.deepEqual(mobile.input, a.input);
      const repeat = receipt.attempts.find(attempt => attempt.id === `repeat-${kind}`);
      assert.equal(new Set(repeat.events.map(event => event.guid)).size, 2);
      assert.equal(new Set(repeat.events.map(event => event.nativeFile)).size, 2);
      assert.equal(new Set(repeat.downloads.map(file => file.file)).size, 2);
    }
    const full = await audit(matrix, receipt, read, reference);
    assert.deepEqual(full.issues.filter(issue => issue.code === 'RESUBMITTED').map(issue => issue.attempt), ['repeat-glb', 'repeat-card']);
    assert.deepEqual(full.issues.filter(issue => issue.code === 'DOWNLOAD_EVIDENCE'), []);
    const probe = receipt.observations.keyboardUnderlay;
    if (probe.status === 'not-reproduced') assert.equal(receipt.attempts.some(a => a.id === 'stale-card'), false);
    else assert.notEqual(probe.before.pose, probe.after.pose);

    const missingPage = { ...receipt, pages: receipt.pages.filter(page => page.name !== 'mobile') };
    const omitted = { ...receipt, attempts: receipt.attempts.filter(op => op.id !== 'desktop-retry-card') };
    const incomplete = { ...reference, records: reference.records.slice(0, -1) };
    assert.ok(codes(await audit(matrix, missingPage, read, reference)).includes('VERSION_REQUESTS'));
    assert.ok(codes(await audit(matrix, omitted, read, reference)).includes('REQUIRED_ATTEMPT'));
    assert.ok(codes(await audit(matrix, receipt, read, incomplete)).includes('REFERENCE_INCOMPLETE'));

    const altered = structuredClone(receipt);
    const op = altered.attempts.find(op => op.id === 'repeat-card');
    op.events[1].nativeFile = op.events[0].nativeFile;
    const alteredResult = await audit(matrix, altered, read, reference);
    assert.ok(alteredResult.issues.some(issue => issue.code === 'DOWNLOAD_EVIDENCE' && issue.attempt === 'repeat-card'));
    assert.ok(alteredResult.issues.some(issue => issue.code === 'RESUBMITTED' && issue.attempt === 'repeat-card'));
  });
}
