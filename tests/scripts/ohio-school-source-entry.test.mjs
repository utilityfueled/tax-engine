import assert from 'node:assert/strict';
import test from 'node:test';
import { captureSchoolSourceEntry, projectSourceEntry, sourceEntryCaseId } from '../../scripts/browser-cpu-diagnostics/ohio-stage-profile/source-entry.mjs';
import { verifiedWindowReceipt } from '../../scripts/browser-cpu-diagnostics/ohio-stage-profile/window.mjs';

const prefix = 'tax-engine-ohio-source-entry-v1 ';
const begin = 'OH_SCHOOL_PY_PHASE school-entry begin 0';
const end = 'OH_SCHOOL_PY_PHASE school-entry end 2100';
const sample = prefix + '[1,"156.0.8015.3",1424,465,50,24]';
const row = (lines, status = 'passed', id = sourceEntryCaseId) => ({
  id,
  results: [{ status, duration: 23_000, stdout: lines.map(text => ({ text: text + '\n' })) }],
});

test('projects only bounded source-entry numbers for the exact target', () => {
  const receipt = projectSourceEntry([row(['ignored fixture content', begin, end, sample])]);
  assert.deepEqual(receipt, {
    id: sourceEntryCaseId, status: 'passed', durationMs: 23_000, phase: 'completed', phaseElapsedMs: 2100,
    renderer: { chromium: '156.0.8015.3', taskMs: 1424, scriptMs: 465, styleMs: 50, layoutMs: 24 },
  });
  assert.throws(() => projectSourceEntry([row([begin, end, sample]), row([sample], 'passed', 'other')]));
  assert.throws(() => projectSourceEntry([row([begin, end])]));
  assert.throws(() => projectSourceEntry([row([begin, end, sample, sample])]));
  assert.throws(() => projectSourceEntry([row([begin, end, prefix + '[1,"raw values",1100,500,100,10]'])]));
  assert.throws(() => projectSourceEntry([row([begin, end, prefix + '[1,"156.0.8015.3",70000,500,100,10]'])]));
  assert.throws(() => projectSourceEntry([row([end, sample])]));
});

test('distinguishes an unobserved, interrupted, or subsequently failed journey', () => {
  assert.equal(projectSourceEntry([row([], 'timedOut')]).phase, 'not-reached');
  assert.deepEqual(projectSourceEntry([row([begin], 'timedOut')]), {
    id: sourceEntryCaseId, status: 'timedOut', durationMs: 23_000, phase: 'started', phaseElapsedMs: null, renderer: null,
  });
  assert.equal(projectSourceEntry([row([begin, prefix + '[0,"156.0.8015.3",200,80,10,20]'], 'failed')]).renderer.taskMs, 200);
  assert.equal(projectSourceEntry([row([begin, end, sample], 'timedOut')]).phase, 'completed');
});

test('samples the real action boundaries and preserves the original thrown error', async () => {
  const timeline = [];
  const keys = ['TaskDuration', 'ScriptDuration', 'RecalcStyleDuration', 'LayoutDuration'];
  let metricCalls = 0;
  const client = {
    async send(method) {
      timeline.push(method);
      if (method === 'Performance.getMetrics') {
        return { metrics: keys.map((name, i) => ({ name, value: [2, 0.4, 0.1, 0.2][i] * metricCalls })) };
      }
    },
    async detach() { timeline.push('detach'); },
  };
  const page = {
    url: () => 'http://127.0.0.1:3099/returns/synthetic',
    context: () => ({
      async newCDPSession() { return client; },
      browser: () => ({ version: () => '156.0.8015.3' }),
    }),
  };
  const error = new Error('original attempted action');
  const capture = () => captureSchoolSourceEntry(page, async () => {
    timeline.push('original action');
    metricCalls++;
    throw error;
  }, line => timeline.push(line));
  await assert.rejects(capture, error);
  assert.deepEqual(timeline, [
    'Performance.enable', 'Performance.getMetrics', 'original action',
    'Performance.getMetrics', 'detach', prefix + '[0,"156.0.8015.3",2000,400,100,200]',
  ]);
  client.send = async () => { throw Error('No CDP session'); };
  timeline.length = 0;
  await assert.rejects(capture, error);
  assert.deepEqual(timeline, ['original action', 'detach']);
});

test('binds the measurement to a reconciled, clean managed production window', () => {
  const school = 'oh-school-district-part-year-native.spec.ts';
  const selected = Array.from({ length: 131 }, (_, i) => ({
    key: JSON.stringify(['chromium', i < 4 ? school : 'other.spec.ts', [String(i)]]),
    id: i === 0 ? sourceEntryCaseId : String(i),
    timeout: 30_000,
    expectedStatus: 'passed',
  }));
  const specs = selected.map(({ key, id, timeout, expectedStatus }, i) => {
    const [projectName, file, [title]] = JSON.parse(key);
    return { file, id, title, tests: [{ projectName, timeout, expectedStatus, results: row(i === 0 ? [begin, end, sample] : []).results }] };
  });
  const bounds = { 'filled-return': 20, provider: 0, 'business-expense-analysis': 0, 'self-employment-income-analysis': 0 };
  const selection = { selected, bounds, targetIds: selected.slice(0, 4).map(row => row.id) };
  const audit = { files: { [school]: {}, 'other.spec.ts': {} } };
  const hash = 'a'.repeat(64);
  const binding = {
    qualification: 'NONQUALIFYING_DIAGNOSTIC', mode: 'source-entry', source: 'a'.repeat(40),
    tree: 'b'.repeat(40), patchSha256: hash, paths: { [school]: { before: 'b'.repeat(64), after: hash } },
  };
  const raw = {
    plan: { external: false, selected, batches: [{ keys: selected.map(row => row.key), bounds }] },
    summary: { error: null, batchesCompleted: 1, cleanup: true, caseCount: 131, failed: 0, skipped: 0 },
    sourceBuild: {
      source: { [school]: hash }, build: { immutable: { 'apps/web/.next/BUILD_ID': hash, 'apps/web/.next/static/chunks/app.js': hash } },
      externalImageId: null, externalProof: null, ownedServerPid: 42,
    },
    cleanup: { ownedServerPid: 42, external: false, closed: true },
    exit: { exit: 0, signal: null, captureFailed: false },
    report: { errors: [], config: { workers: 2, projects: [{ retries: 0, repeatEach: 1 }] }, suites: [{ title: school, specs }] },
  };
  const collect = report => verifiedWindowReceipt(selection, binding, audit, report, 'source-entry');
  const receipt = collect(raw);
  assert.equal(receipt.qualification, 'NONQUALIFYING_DIAGNOSTIC');
  assert.equal(receipt.windowCaseCount, 131);
  assert.equal(receipt.sourceEntry.id, sourceEntryCaseId);
  assert(!JSON.stringify(receipt).includes('ownedServerPid'));
  for (const change of [
    replay => { replay.report.config.workers = 1; },
    replay => { replay.report.config.projects[0].retries = 1; },
    replay => { replay.report.suites[0].specs[0].tests[0].timeout = 60_000; },
    replay => { replay.report.suites[0].specs.pop(); },
    replay => { replay.report.suites[0].specs[0].id = 'wrong-target'; },
    replay => { replay.sourceBuild.source[school] = 'wrong-overlay'; },
    replay => { replay.cleanup.closed = false; },
  ]) {
    const replay = globalThis.structuredClone(raw);
    change(replay);
    assert.throws(() => collect(replay));
  }
});
