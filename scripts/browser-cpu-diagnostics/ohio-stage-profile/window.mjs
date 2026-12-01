import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { auditCollection, planBatches, reconcile, rowsFromReport, verifyAudit } from '../../run-browser-tests.mjs';
import { projectSourceEntry, sourceEntryCaseId } from './source-entry.mjs';

const school = 'oh-school-district-part-year-native.spec.ts';
const prefix = 'tax-engine-ohio-stage-profile-v1 ';
const qualification = 'NONQUALIFYING_DIAGNOSTIC';
const caseCount = 131;
const schoolCaseCount = 4;
// Sorted test IDs and effective deadlines from native run 46014076098, artifact 15228734483.
const windowSha256 = '2bb7371be0486a1416d99c48a571e166128d42cc4492c1cbf1d71186d287bcee';
const expectedBounds = { 'filled-return': 20, provider: 0, 'business-expense-analysis': 0, 'self-employment-income-analysis': 0 };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const identity = ({ key, id, timeout, expectedStatus }) => ({ key, id, timeout, expectedStatus });

export function selectWindow(collection, audit) {
  const rows = rowsFromReport(collection);
  auditCollection(rows, audit);
  const batches = planBatches(rows, audit).filter(batch => batch.rows.some(row => row.file === school));
  assert.equal(batches.length, 1, 'School window absent or ambiguous');
  const [{ bounds, rows: selected }] = batches;
  const targets = selected.filter(row => row.file === school);
  const members = selected.map(row => row.id + ':' + (audit.files[row.file].bodyTimeoutMs ?? row.timeout) + '\n');
  assert.equal(selected.length, caseCount, 'Original window size changed');
  assert.equal(sha(members.sort().join('')), windowSha256, 'Original window membership or inherited deadlines changed');
  assert(selected.every(row => row.timeout === 30_000 && row.expectedStatus === 'passed'));
  assert.equal(targets.length, schoolCaseCount);
  assert.deepEqual(bounds, expectedBounds);

  const filePatterns = [...new Set(selected.map(row => row.file))]
    .map(file => '(^|/)' + file.replace(/[.*+?^$\x7b\x7d()|[\]\\]/gu, '\\$&') + '$');
  return { filePatterns, selected: selected.map(identity), bounds, targetIds: targets.map(row => row.id) };
}

export function stageCounters(line) {
  assert(line.startsWith(prefix) && line.length <= 256);
  const values = JSON.parse(line.slice(prefix.length));
  assert(Array.isArray(values) && values.length === 7);
  assert(values.every(value => Number.isFinite(value) && value >= 0));
  const [finished, adapterCalls, adapterMs, residencyCalls, residencyMs, schoolCalls, schoolMs] = values;
  assert(finished === 0 || finished === 1);
  assert([adapterCalls, residencyCalls, schoolCalls].every(n => Number.isSafeInteger(n) && n <= 1000));
  assert(adapterCalls >= residencyCalls && residencyCalls >= schoolCalls);
  assert(adapterMs <= 60_000 && adapterMs + 0.001 >= residencyMs && residencyMs + 0.001 >= schoolMs);
  const difference = (total, nested) => Math.max(0, Math.round((total - nested) * 1000) / 1000);
  return {
    coverage: finished ? 'complete' : 'partial',
    adapterCalls, residencyCalls, schoolCalls, adapterInclusiveMs: adapterMs,
    adapterExclusiveMs: difference(adapterMs, residencyMs),
    residencyExclusiveMs: difference(residencyMs, schoolMs),
    schoolMs,
  };
}

export function projectCase(row, instrumented) {
  const [attempt] = row.results;
  assert(/^[a-f0-9]{20}-[a-f0-9]{20}$/u.test(row.id));
  assert(['passed', 'failed', 'timedOut'].includes(attempt.status));
  assert(Number.isSafeInteger(attempt.duration) && attempt.duration >= 0);
  const lines = (attempt.stdout ?? []).map(entry => typeof entry.text === 'string' ? entry.text : '').join('').split('\n');
  const headerStarted = lines.includes('OH_SCHOOL_PY_PHASE header-entry begin 0');
  const headerEnd = lines.find(line => /^OH_SCHOOL_PY_PHASE header-entry end \d{1,6}$/u.test(line));
  assert(attempt.status !== 'passed' || (headerStarted && headerEnd), 'Passing school case has no complete header timing');
  const measurements = lines.filter(line => line.startsWith(prefix));
  assert(instrumented || measurements.length === 0);
  const stage = measurements.length ? stageCounters(measurements.at(-1)) : null;
  assert(!stage || headerStarted);
  assert(stage?.coverage !== 'complete' || headerEnd);
  assert(!instrumented || !headerEnd || attempt.status === 'timedOut' || stage?.coverage === 'complete',
    'Completed instrumented header has no stage receipt');
  assert(!instrumented || attempt.status !== 'passed' || stage.adapterCalls > 0,
    'Passing instrumented case recorded no adapter calls');
  return {
    id: row.id, status: attempt.status, durationMs: attempt.duration,
    headerEntryStarted: headerStarted, headerEntryMs: headerEnd ? Number(headerEnd.split(' ').at(-1)) : null,
    stage,
  };
}

export function verifiedWindowReceipt(selection, binding, audit, raw, variant) {
  const { plan, summary, sourceBuild, exit, report } = raw;
  assert.equal(plan.external, false);
  assert.deepEqual(plan.selected, selection.selected);
  assert.deepEqual(plan.batches, [{ keys: selection.selected.map(row => row.key), bounds: selection.bounds }]);
  assert(summary.error === null && summary.batchesCompleted === 1 && summary.cleanup === true);
  assert.equal(summary.caseCount, caseCount);
  assert(!exit.signal && !exit.captureFailed);
  const isSourceEntry = variant === 'source-entry';
  const instrumented = variant !== 'baseline';
  for (const [name, hashes] of Object.entries(binding.paths)) {
    const expected = hashes[instrumented ? 'after' : 'before'];
    assert.equal(sourceBuild.source[name], expected ?? undefined);
  }
  const unmodified = Object.entries(sourceBuild.source).filter(([name]) => !Object.hasOwn(binding.paths, name)).sort();
  const expected = selection.selected.map(row => ({ ...row, file: JSON.parse(row.key)[1] }));
  const result = reconcile(report, expected, audit, exit.exit);
  assert.equal(result.failed, summary.failed);
  assert.equal(result.skipped, summary.skipped);
  const targets = result.rows.filter(row => row.file === school);
  assert.deepEqual(targets.map(row => row.id).sort(), selection.targetIds.toSorted());
  if (isSourceEntry) {
    assert.equal(binding.mode, 'source-entry');
    assert(binding.qualification === qualification && /^[a-f0-9]{40}$/u.test(binding.source)
      && /^[a-f0-9]{40}$/u.test(binding.tree) && /^[a-f0-9]{64}$/u.test(binding.patchSha256));
    assert(selection.targetIds.includes(sourceEntryCaseId));
    assert(sourceBuild.externalImageId === null && sourceBuild.externalProof === null);
    assert(Number.isSafeInteger(sourceBuild.ownedServerPid) && sourceBuild.ownedServerPid > 0);
    assert.deepEqual(raw.cleanup, { ownedServerPid: sourceBuild.ownedServerPid, external: false, closed: true });
    const compiled = sourceBuild.build?.immutable ?? {};
    assert.match(compiled['apps/web/.next/BUILD_ID'] ?? '', /^[a-f0-9]{64}$/u);
    assert(Object.keys(compiled).some(name => /^apps\/web\/\.next\/static\/chunks\/.+\.js$/u.test(name)));
    return {
      qualification, mode: variant, revision: binding.source, tree: binding.tree, overlaySha256: binding.patchSha256,
      managedBuildSha256: sha(JSON.stringify(Object.entries(compiled).sort())),
      platform: process.platform, architecture: process.arch, node: process.versions.node,
      workers: 2, retries: 0, targetDeadlineMs: 30_000, trace: 'retain-on-failure',
      windowCaseCount: caseCount, windowSha256, bounds: expectedBounds,
      failed: result.failed, skipped: result.skipped, cleanup: true,
      timing: 'Main-renderer aggregate counters in milliseconds. Counters can overlap. No function attribution.',
      sourceEntry: projectSourceEntry(result.rows),
    };
  }
  return {
    variant, unmodifiedSourceSha256: sha(JSON.stringify(unmodified)),
    failed: result.failed, skipped: result.skipped,
    cases: targets.map(row => projectCase(row, instrumented)),
  };
}

export function pairReceipt(binding, baseline, instrumented) {
  assert.equal(binding.qualification, qualification);
  assert.match(binding.source, /^[a-f0-9]{40}$/u);
  assert.match(binding.tree, /^[a-f0-9]{40}$/u);
  assert.match(binding.patchSha256, /^[a-f0-9]{64}$/u);
  assert.equal(baseline.variant, 'baseline');
  assert.equal(instrumented.variant, 'instrumented');
  assert.equal(baseline.unmodifiedSourceSha256, instrumented.unmodifiedSourceSha256);
  assert.deepEqual(baseline.cases.map(row => row.id), instrumented.cases.map(row => row.id));
  return {
    qualification, revision: binding.source, tree: binding.tree, overlaySha256: binding.patchSha256,
    platform: process.platform, architecture: process.arch, node: process.versions.node,
    workers: 2, retries: 0, targetDeadlineMs: 30_000, trace: 'retain-on-failure',
    windowCaseCount: caseCount, windowSha256, bounds: expectedBounds,
    timing: 'Renderer elapsed intervals can include scheduling delay. Partial samples are lower bounds.',
    legs: [baseline, instrumented],
  };
}

async function json(file) {
  const stat = await lstat(file);
  assert(stat.isFile() && stat.size <= 64 * 1024 * 1024);
  return JSON.parse(await readFile(file, 'utf8'));
}

async function main([action, ...args]) {
  if (action === 'pair') {
    assert.equal(args.length, 3);
    return pairReceipt(...await Promise.all(args.map(json)));
  }
  const [source, selection, bindingPath, runDir, variant] = args;
  const audit = await json(join(resolve(source), 'scripts/browser-request-budgets.json'));
  await verifyAudit(resolve(source), audit);
  if (action === 'select') return selectWindow(await json(selection), audit);
  assert(action === 'receipt' && ['baseline', 'instrumented', 'source-entry'].includes(variant));
  const [binding, expected, plan, summary, sourceBuild, exit, report] = await Promise.all([
    json(bindingPath), json(selection),
    ...['plan', 'summary', 'source-build', 'batch-1-exit', 'batch-1'].map(name => json(join(runDir, name + '.json'))),
  ]);
  const cleanup = variant === 'source-entry' ? await json(join(runDir, 'cleanup.json')) : undefined;
  return verifiedWindowReceipt(expected, binding, audit, { plan, summary, sourceBuild, exit, report, cleanup }, variant);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const receipt = await main(process.argv.slice(2));
    process.stdout.write(JSON.stringify(receipt, null, 2) + '\n');
  } catch {
    // The CLI never prints unsanitized Playwright reports or renderer output.
    process.stderr.write('Ohio stage profile input or evidence failed verification.\n');
    process.exitCode = 1;
  }
}
