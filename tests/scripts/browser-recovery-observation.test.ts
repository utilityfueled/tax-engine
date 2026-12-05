import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'vitest';
import { recoveryBrowserObservation } from '../../scripts/browser-recovery-observation.mjs';
import { arm64WorkerUnavailableReason, findArm64SchoolWindowRegistration, readArm64WorkerJobBudget, requireArm64WorkerTime,
    runArm64SchoolWorkerPair, selectArm64SchoolWindow, workerArguments } from '../../scripts/browser-cpu-diagnostics/arm64-school-worker-pair.mjs';

const sourceSha = 'a'.repeat(40);
const candidateImageId = `sha256:${'b'.repeat(64)}`;
const firstId = `${'1'.repeat(20)}-${'2'.repeat(20)}`;
const secondId = `${'3'.repeat(20)}-${'4'.repeat(20)}`;
const privateText = 'RAW_TEST_INPUT_MUST_STAY_PRIVATE';

test('reports only fixed optional comparison failure reasons', () => {
    assert.equal(arm64WorkerUnavailableReason(new Error('Insufficient time for optional browser comparison')), 'job-budget');
    assert.equal(arm64WorkerUnavailableReason(new Error('Original browser result read timed out')), 'proof-timeout');
    assert.equal(arm64WorkerUnavailableReason(new Error('Original school window changed')), 'window-identity');
    assert.equal(arm64WorkerUnavailableReason(new Error('Collected school case order changed')), 'collection-order');
    assert.equal(arm64WorkerUnavailableReason(new Error('School replay case order changed')), 'replay-order');
    assert.equal(arm64WorkerUnavailableReason(new Error(privateText)), 'unverified');
    assert.equal(arm64WorkerUnavailableReason({ message: privateText }), 'unverified');
});

test('uses the recorded native job start and rejects stale or late metadata', async () => {
    const started = Date.parse('2026-11-27T19:22:46Z');
    const env = { GITHUB_RUN_ID: '46014076098', GITHUB_RUN_ATTEMPT: '2', GITHUB_SHA: sourceSha };
    const original = { id: 140634639448, run_id: 46014076098, run_attempt: 2, head_sha: sourceSha,
        name: 'recovery', status: 'in_progress', started_at: new Date(started).toISOString(), completed_at: null };
    const signal = new AbortController().signal;
    const read = (now: number, jobs = [original], total = jobs.length, runEnv = env) => readArm64WorkerJobBudget(runEnv, signal, {
        now: () => now,
        fetchResponse: async (url: string, request: RequestInit) => {
            assert.equal(url, 'https://api.github.com/repos/utilityfueled/tax-engine/actions/runs/46014076098/attempts/2/jobs?per_page=100');
            assert.equal(request.redirect, 'error');
            assert.equal(new Headers(request.headers).has('Authorization'), false);
            return Response.json({ total_count: total, jobs });
        },
    });
    const lastStart = started + 90 * 60_000 - (5.5 * 60_000 + 15_000);
    assert.equal(await read(lastStart), started + 90 * 60_000);
    await assert.rejects(read(lastStart + 1));
    assert.equal(await read(started + 60 * 60_000), started + 90 * 60_000);
    await assert.rejects(read(lastStart, [{ ...original, run_attempt: 1 }]));
    await assert.rejects(read(lastStart, [{ ...original, run_id: 46014076099 }]));
    await assert.rejects(read(lastStart, [{ ...original, head_sha: 'e'.repeat(40) }]));
    await assert.rejects(read(lastStart, [{ ...original, name: 'some other job' }]));
    await assert.rejects(read(lastStart, [{ ...original, started_at: new Date(lastStart + 1).toISOString() }]));
    await assert.rejects(read(lastStart, [{ ...original, status: 'completed' }]));
    await assert.rejects(read(lastStart, [original, { ...original, id: original.id + 1 }]));
    await assert.rejects(read(lastStart, [original], 2));
    await assert.rejects(read(lastStart, [original], 1, { ...env, GITHUB_RUN_ATTEMPT: '' }));
    await assert.rejects(readArm64WorkerJobBudget(env, signal, { fetchResponse: async () => new Response(null, { status: 503 }) }));
});

test('binds the worker comparison to the original audited school window', () => {
    const school = 'oh-school-district-part-year-native.spec.ts';
    const other = 'another-window-case.spec.ts';
    const rows = Array.from({ length: 131 }, (_, i) => ({
        id: `${i.toString(16).padStart(20, '0')}-${'1'.repeat(20)}`,
        file: i === 0 ? school : other,
        timeout: 30000,
        expectedStatus: 'passed',
    }));
    const audit = { files: { [school]: {}, [other]: { bodyTimeoutMs: 180000 } } };
    const batch = { rows, bounds: { 'filled-return': 4 } };
    const cases = rows.map((row, i) => ({ id: row.id, deadlineMs: i === 0 ? 30000 : 180000,
        status: i === 0 ? 'timedOut' : 'passed', failureClue: i === 0 ? { category: 'timeout' } : undefined }));
    const summary = { status: 'FAIL', cleanup: true, batchesCompleted: 8, caseCount: 138, failed: 1, skipped: 0 };
    const observation = { summary, batches: [...Array.from({ length: 7 }, (_, i) => ({ batch: i + 1, cases: [] })), { batch: 8, cases }] };
    const batches = [...Array.from({ length: 7 }, () => ({ rows: [{}], bounds: {} })), batch];
    const digest = createHash('sha256').update(cases.map(row => `${row.id}:${row.deadlineMs}\n`).join('')).digest('hex');
    const registration = { caseCount:131, caseDeadlineDigest:digest };
    assert.equal(selectArm64SchoolWindow(observation, batches, audit, registration), batch);
    assert.throws(() => selectArm64SchoolWindow(observation, batches, audit));
    assert.throws(() => selectArm64SchoolWindow({ ...observation, summary: { ...summary, cleanup: false } }, batches, audit, registration));
    assert.throws(() => selectArm64SchoolWindow(observation, batches, { files: { [school]: {}, [other]: {} } }, registration));
    assert.throws(() => selectArm64SchoolWindow(observation, [...batches.slice(0, 7), { ...batch, rows: rows.slice(1) }], audit, registration));
    assert.throws(() => selectArm64SchoolWindow(observation, [...batches.slice(0, 7), { ...batch, rows: [{ ...rows[0], id: secondId }, ...rows.slice(1)] }], audit, registration));
});

test('binds the registered 19-case school window to exact tuples and collection order', () => {
    // Case IDs in native run 47483018614 observation order.
    const ids = [
        '1c6b3c0da1a0cee28bb0-b18fd5b3cbf9cf54a7d3', '1c6b3c0da1a0cee28bb0-413dd8bf0f3f19bfdebc',
        '1c6b3c0da1a0cee28bb0-661a9801074b0ae1fd61', '1c6b3c0da1a0cee28bb0-b9cc83516ffaa9de7d41',
        '221e3fbf79e2cd98ec20-da1a1866b03e3a302fc0', '4711347b927998f329ab-102cfaf7f68f950d1197',
        '4711347b927998f329ab-98c5dfdc643fdcce8f2f', 'dea52e293800d48dc676-850bc71ea1c1aa50f182',
        'dea52e293800d48dc676-f185a68e4f050a27095f', 'dea52e293800d48dc676-4634c520e2768358b2cd',
        'dea52e293800d48dc676-35a1043fbf28043ab222', '08576fdc90adff2e2c1d-ee47d03c4a97a7a6f387',
        '08576fdc90adff2e2c1d-10f136cc7ba24c5ccb3d', 'ce1c85becc2bac385063-50ff410acbfbb342dd87',
        'ce1c85becc2bac385063-16fe14f00f9f08185951', '14acbef6b31b2abdb6e1-a8afe720b3fa29393ee0',
        '14acbef6b31b2abdb6e1-62fac39b9238bdba751a', 'c3afecff2f383d453b37-2a17d9040f1dd3960115',
        'c3afecff2f383d453b37-cdf5b571793778375949',
    ];
    const school = 'oh-school-district-part-year-native.spec.ts';
    const other = 'other.spec.ts';
    const rows = ids.map(id => ({ id, file:id.startsWith('dea52e') ? school : other, expectedStatus:'passed', timeout:30000 }));
    const cases = rows.map(({ id, file }) => ({ id, deadlineMs:30000,
        ...(file === school ? { failureClue:{ category:'timeout' } } : {}),
    }));
    const summary = { status:'FAIL', cleanup:true, batchesCompleted:8, caseCount:26 };
    const makeObservation = (members = cases) => ({ summary,
        batches:[...Array.from({ length:7 }, (_, i) => ({ batch:i+1, cases:[] })), { batch:8, cases:members }] });
    const batch = { rows };
    const makeBatches = (selection = batch) => [...Array.from({ length:7 }, () => ({ rows:[{}] })), selection];
    const audit = { files:{ [school]:{}, [other]:{} } };
    const registration = findArm64SchoolWindowRegistration(makeObservation());
    assert.equal(registration.caseCount, 19);
    assert.equal(registration.diagnosticMs, 24 * 60_000);
    assert.equal(selectArm64SchoolWindow(makeObservation(), makeBatches(), audit), batch);
    assert.throws(() => findArm64SchoolWindowRegistration(makeObservation([...cases].reverse())), /order/);
    assert.throws(() => findArm64SchoolWindowRegistration(makeObservation([{ ...cases[0], deadlineMs:30001 }, ...cases.slice(1)])), /identities or deadlines/);
    assert.throws(() => findArm64SchoolWindowRegistration(makeObservation([{ ...cases[0], id:secondId }, ...cases.slice(1)])), /identities or deadlines/);
    assert.throws(() => findArm64SchoolWindowRegistration(makeObservation(cases.slice(1))), /window changed/);
    assert.throws(() => selectArm64SchoolWindow(makeObservation(), makeBatches({ rows:[...rows].reverse() }), audit), /order/);
    assert.throws(() => selectArm64SchoolWindow(makeObservation(), makeBatches(), { files:{ [school]:{ bodyTimeoutMs:30001 }, [other]:{} } }), /identities or deadlines/);
    assert.throws(() => selectArm64SchoolWindow(makeObservation(cases.map(row => ({ ...row, failureClue:undefined }))), makeBatches(), audit), /No school deadline/);
});

test('requires the selected school window budget after reading the local proof', () => {
    const jobDeadline = Date.parse('2026-12-05T06:56:01Z');
    const actualDiagnosticStart = Date.parse('2026-12-05T06:24:32Z');
    assert.doesNotThrow(() => requireArm64WorkerTime(jobDeadline, 24 * 60_000, actualDiagnosticStart));
    assert.throws(() => requireArm64WorkerTime(jobDeadline, 29.5 * 60_000, actualDiagnosticStart), /Insufficient time/);
    for (const duration of [24 * 60_000, 29.5 * 60_000]) {
        const lastStart = jobDeadline - duration - 5.5 * 60_000;
        assert.doesNotThrow(() => requireArm64WorkerTime(jobDeadline, duration, lastStart));
        assert.throws(() => requireArm64WorkerTime(jobDeadline, duration, lastStart + 1), /Insufficient time/);
    }
});

test('reconciles both worker legs after separate natural windows with unchanged case limits', async () => {
    const file = 'oh-school-district-part-year-native.spec.ts';
    const name = 'synthetic phase case';
    const row = { key: JSON.stringify(['chromium', file, [name]]), file, id: firstId, timeout: 30000, expectedStatus: 'passed' };
    const audit = { files: { [file]: { bodyTimeoutMs: 180000 } } };
    assert.deepEqual(workerArguments(1, '/tmp/list').slice(2), workerArguments(2, '/tmp/list').slice(2));
    assert.throws(() => workerArguments(3, '/tmp/list'));

    let clock = 0;
    const executions: number[][] = [];
    const run = (workers: number, reportedWorkers = workers) => {
        executions.push([workers, clock]);
        clock += 290;
        return { exit: 0, report: { config: { workers: reportedWorkers, projects: [{ retries: 0, repeatEach: 1 }] }, errors: [],
            suites: [{ title: file, specs: [{ file, title: name, id: firstId, tests: [{ projectName: 'chromium',
                timeout: 180000, expectedStatus: 'passed', results: [{ status: 'passed', duration: 290, retry: 0,
                    stdout: [{ text: privateText }] }] }] }] }] } };
    };
    const io = { now: () => ({ mono: clock, wall: clock }), sleep: (ms: number) => { clock += ms; },
        identity: () => {}, alive: () => true, cleanup: () => true, run };
    const batch = { rows: [row], bounds: { 'filled-return': 0 } };
    const legs = await runArm64SchoolWorkerPair(batch, audit, io);
    assert.deepEqual(executions, [[2, 61000], [1, 122290]]);
    assert.deepEqual(legs.map(leg => [leg.workers, leg.cases[0].deadlineMs]), [[2, 180000], [1, 180000]]);
    assert.equal(JSON.stringify(legs).includes(privateText), false);
    await assert.rejects(runArm64SchoolWorkerPair(batch, audit, { ...io, run: (workers: number) => run(workers, 2) }), /Incomplete/);
    await assert.rejects(runArm64SchoolWorkerPair(batch, audit, { ...io, cleanup: () => false }), /Incomplete/);
});

test('rejects reordered cases in the registered school replay', async () => {
    const file = 'oh-school-district-part-year-native.spec.ts';
    const rows = [firstId, secondId].map((id, index) => ({ id, file, timeout:30000, expectedStatus:'passed',
        title:`case ${index}`, key:JSON.stringify(['chromium', file, [`case ${index}`]]) }));
    const orderedDigest = createHash('sha256').update(rows.map(({ id }) => `${id}:30000\n`).join('')).digest('hex');
    const batch = { rows };
    const audit = { files:{ [file]:{} } };
    let clock = 0;
    const run = (workers: number, reverse = false) => {
        const specs = rows.map(({ id, title }) => ({ id, title, file, tests:[{ projectName:'chromium',
            timeout:30000, expectedStatus:'passed', results:[{ status:'passed', duration:1, retry:0 }] }] }));
        if (reverse) specs.reverse();
        return { exit:0, report:{ config:{ workers, projects:[{ retries:0, repeatEach:1 }] }, errors:[], suites:[{ title:file, specs }] } };
    };
    const io = { now:() => ({ mono:clock, wall:clock }), sleep:(ms: number) => { clock += ms; },
        identity:() => {}, alive:() => true, cleanup:() => true, run };
    const positive = await runArm64SchoolWorkerPair(batch, audit, io, orderedDigest);
    assert.deepEqual(positive.map(leg => leg.cases.map((row: { id: string }) => row.id)), [[firstId, secondId], [firstId, secondId]]);
    for (const reversedWorker of [2, 1]) {
        await assert.rejects(runArm64SchoolWorkerPair(batch, audit, {
            ...io, run:(workers:number) => run(workers, workers === reversedWorker),
        }, orderedDigest), /order/);
    }
});

async function fixture(t: TestContext) {
  const directory = await mkdtemp(path.join(tmpdir(), 'recovery-browser-observation-'));
  t.onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const save = (name: string, value: unknown) => writeFile(path.join(directory, name), JSON.stringify(value));
  const saveBoundReceipt = async (receipt: unknown) => {
    await save('batch-1-receipt.json', receipt);
    await save('batch-1-identity.json', {
      batch: 1, sourceSha, candidateImageId,
      receiptSha256: createHash('sha256').update(JSON.stringify(receipt)).digest('hex'),
    });
  };
  const row = (id: string, status: string) => ({
    id, timeout: 30000, file: privateText, titles: [privateText],
    results: [{
      status, retry: 0, duration: status === 'timedOut' ? 30007 : 110,
      stdout: [privateText], stderr: [privateText], attachments: [privateText],
      errors: [{ message: privateText, stack: privateText }],
    }],
  });
  const receipt = {
    batch: 1, start: { wall: 127000, mono: 9.2 }, close: { wall: 160000, mono: 33009.9 },
    result: { failed: 1, skipped: 0, rows: [row(firstId, 'passed'), row(secondId, 'timedOut')] },
  };
  const summary = { status: 'FAIL', cleanup: true, batchesCompleted: 1, caseCount: 2, failed: 1, skipped: 0, error: privateText };
  await save('source-build.json', {
    externalImageId: candidateImageId,
    externalProof: ['c'.repeat(64), candidateImageId, 'true', sourceSha],
    source: { hiddenSource: privateText },
  });
  await save('summary.json', summary);
  await saveBoundReceipt(receipt);
  const read = (overrides: { sourceSha?: string; candidateImageId?: string; expectedContainerId?: string } = {}) =>
    recoveryBrowserObservation({ directory, sourceSha, candidateImageId, ...overrides });
  return { read, save, saveBoundReceipt, summary, receipt, directory };
}

test('projects bound case timing without copying Playwright payloads', async t => {
  const { read, summary } = await fixture(t);
  const report = await read();
  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes(privateText), false);
  assert.equal(serialized.includes('127000'), false);
  assert.equal(report.qualification, 'DIAGNOSTIC_ONLY');
  assert.equal(report.sourceSha, sourceSha);
  assert.equal(report.candidateImageId, candidateImageId);
  assert.equal(report.summarySha256, createHash('sha256').update(JSON.stringify(summary)).digest('hex'));
  assert.equal(report.summary.status, 'FAIL');
  assert.equal(report.batches[0].durationMs, 33001);
  assert.deepEqual(report.batches[0].cases, [
    { id: firstId, status: 'passed', durationMs: 110, retry: 0, failureCategory: null, deadlineMs: 30000 },
    { id: secondId, status: 'timedOut', durationMs: 30007, retry: 0, failureCategory: 'timeout', failureClue: { category: 'timeout', location: null }, deadlineMs: 30000 },
  ]);
});

test('projects only valid concurrency from bound ARM64 receipts', async t => {
  const { read, saveBoundReceipt, receipt } = await fixture(t);
  for (const workers of [1, 2]) {
    await saveBoundReceipt({ ...receipt, workers });
    const report = await read();
    assert.equal(report.batches[0].workers, workers);
    assert.equal(report.qualification, 'DIAGNOSTIC_ONLY');
  }
  await saveBoundReceipt({ ...receipt, workers: 4 });
  await assert.rejects(read(), /concurrency/);
});

test('retains fixed school phases in a bound native recovery receipt', async t => {
  const { read, saveBoundReceipt, receipt } = await fixture(t);
  const [ordinary, school] = receipt.result.rows;
  const markedSchool = {
    ...school, file: 'oh-school-district-part-year-native.spec.ts', results: [{
      ...school.results[0], stdout: [
        { text: 'OH_SCHOOL_PY_PHASE school-entry begin 0\n' },
        { text: `ignored ${privateText}\n` },
        { text: 'OH_SCHOOL_PY_PHASE school-entry end 3480\n' },
        { text: 'OH_SCHOOL_PY_PHASE school-first-confirmation begin 0\n' },
        { text: 'OH_SCHOOL_PY_PHASE school-first-confirmation end 90\n' },
        { text: 'OH_SCHOOL_PY_PHASE header-entry begin 0\n' },
        { text: 'OH_SCHOOL_PY_PHASE header-entry end 460\n' },
        { text: 'OH_SCHOOL_PY_PHASE header-first-confirmation begin 0\n' },
        { text: 'OH_SCHOOL_PY_PHASE header-first-confirmation end 90\n' },
        { text: 'OH_SCHOOL_PY_PHASE saved-reopen begin 0\n' },
        { text: 'OH_SCHOOL_PY_PHASE saved-reopen end 1600\n' },
        { text: 'OH_SCHOOL_PY_PHASE review-download begin 0\n' },
        { text: 'OH_SCHOOL_PY_PHASE review-download end 1900\n' },
        { text: 'OH_SCHOOL_PY_PHASE pdf-inspection begin 0\n' },
      ],
    }],
  };
  await saveBoundReceipt({ ...receipt, result: { ...receipt.result, rows: [ordinary, markedSchool] } });
  const report = await read();
  assert.deepEqual(report.summary, { status: 'FAIL', cleanup: true, batchesCompleted: 1, caseCount: 2, failed: 1, skipped: 0 });
  assert.equal('schoolPhases' in report.batches[0].cases[0], false);
  assert.deepEqual(report.batches[0].cases[1].schoolPhases, {
    'school-entry': { status: 'completed', durationMs: 3480 },
    'school-first-confirmation': { status: 'completed', durationMs: 90 },
    'header-entry': { status: 'completed', durationMs: 460 },
    'header-first-confirmation': { status: 'completed', durationMs: 90 },
    'saved-reopen': { status: 'completed', durationMs: 1600 },
    'review-download': { status: 'completed', durationMs: 1900 },
    'pdf-inspection': { status: 'started' },
    'filing-rejection': { status: 'unavailable' },
  });
  assert.doesNotMatch(JSON.stringify(report), /OH_SCHOOL_PY_PHASE/u);
  assert.equal(JSON.stringify(report).includes(privateText), false);
});

test('projects only complete school control timings', async t => {
  const { read, saveBoundReceipt, receipt } = await fixture(t);
  const [ordinary, school] = receipt.result.rows;
  const marker = 'OH_SCHOOL_PY_ACTIONS 3 120 2 300 1 100 2 400\n';
  for (const [closed, markers, expected] of [
    [true, [marker], { label: { count: 3, wallMs: 120 }, fill: { count: 2, wallMs: 300 }, select: { count: 1, wallMs: 100 }, tab: { count: 2, wallMs: 400 } }],
    [false, [marker], null],
    [true, [marker, marker], null],
    [true, ['OH_SCHOOL_PY_ACTIONS\n', marker], null],
    [true, [marker, 'OH_SCHOOL_PY_ACTIONS\n'], null],
    [true, [marker.replace('2 400', '1 400')], null],
    [true, [marker.replace('2 400', '2 9000')], null],
    [true, [marker.replace('\n', ` ${privateText}\n`)], null],
  ] as const) {
    const stdout = [
      'OH_SCHOOL_PY_PHASE school-entry begin 0\n',
      ...(closed ? ['OH_SCHOOL_PY_PHASE school-entry end 3480\n'] : []),
      ...markers,
    ].map(text => ({ text }));
    const row = { ...school, file: 'oh-school-district-part-year-native.spec.ts', results: [{ ...school.results[0], stdout }] };
    await saveBoundReceipt({ ...receipt, result: { ...receipt.result, rows: [ordinary, row] } });
    const report = await read();
    const result = report.batches[0].cases[1];
    assert.equal(result.schoolPhases['school-entry'].status, closed ? 'completed' : 'started');
    assert.deepEqual(result.schoolEntryActions ?? null, expected);
    assert.equal(JSON.stringify(report).includes(privateText), false);
  }
});

test('rejects stale and incomplete receipts while preserving a reconciled partial failure', async t => {
  const { read, save, saveBoundReceipt, summary, receipt } = await fixture(t);
  await assert.rejects(read({ sourceSha: 'd'.repeat(40) }), /source or image/);
  await assert.rejects(read({ candidateImageId: `sha256:${'d'.repeat(64)}` }), /source or image/);
  await assert.rejects(read({ expectedContainerId: 'd'.repeat(64) }), /source or image/);
  await save('summary.json', { ...summary, batchesCompleted: 2 });
  await assert.rejects(read());
  await save('summary.json', { ...summary, caseCount: 3 });
  await assert.rejects(read(), /case counts/);
  await save('summary.json', summary);
  await saveBoundReceipt({ ...receipt, result: { ...receipt.result, rows: [receipt.result.rows[0], { ...receipt.result.rows[1], id: firstId }] } });
  await assert.rejects(read(), /duplicate recovery case/i);
  await saveBoundReceipt({ ...receipt, result: { ...receipt.result, rows: receipt.result.rows.map(row => ({ ...row, id: [firstId] })) } });
  await assert.rejects(read(), /case identifier/);
  await saveBoundReceipt({ ...receipt, result: { ...receipt.result, rows: receipt.result.rows.map(row => ({ ...row, results: { 0: row.results[0], length: 1 } })) } });
  await assert.rejects(read(), /case results/);
  await saveBoundReceipt(receipt);
  const report = await read({ expectedContainerId: 'c'.repeat(64) });
  assert.equal(report.summary.batchesCompleted, 1);
  assert.equal(report.summary.failed, 1);
});

test('requires a matching post-batch identity confirmation for every receipt', async t => {
  const { directory, read, save, saveBoundReceipt, receipt } = await fixture(t);
  await unlink(path.join(directory, 'batch-1-identity.json'));
  await assert.rejects(read(), /batch-1-identity/);
  await saveBoundReceipt(receipt);
  await save('batch-1-receipt.json', { ...receipt, close: { ...receipt.close, mono: 33010 } });
  await assert.rejects(read(), /batch identity/);
  await saveBoundReceipt(receipt);
  await save('batch-1-identity.json', {
    batch: 1, sourceSha, candidateImageId: `sha256:${'d'.repeat(64)}`,
    receiptSha256: createHash('sha256').update(JSON.stringify(receipt)).digest('hex'),
  });
  await assert.rejects(read(), /batch identity/);
  await saveBoundReceipt(receipt);
  assert.equal((await read()).summary.status, 'FAIL');
});
