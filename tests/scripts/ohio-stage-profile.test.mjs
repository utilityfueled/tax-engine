import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import test from 'node:test';
import { pairReceipt, projectCase, stageCounters } from '../../scripts/browser-cpu-diagnostics/ohio-stage-profile/window.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const generator = join(root, 'scripts/browser-cpu-diagnostics/ohio-stage-profile/prepare-overlay.py');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const prefix = 'tax-engine-ohio-stage-profile-v1 ';
const start = 'OH_SCHOOL_PY_PHASE header-entry begin 0';
const end = 'OH_SCHOOL_PY_PHASE header-entry end 432';
const id = 'dea52e293800d48dc676-850bc71ea1c1aa50f182';

test('generates and reverses the stage overlay from the exact current Git blobs', async t => {
  await checkGeneratedOverlay(t, 'stage', 6);
});

test('generates and reverses the source-entry overlay from the exact current Git blobs', async t => {
  await checkGeneratedOverlay(t, 'source-entry', 3);
});

async function checkGeneratedOverlay(t, mode, length) {
  const temp = await mkdtemp(join(tmpdir(), 'test-ohio-stage-profile-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  const source = git('rev-parse', 'HEAD').toString().trim();
  execFileSync('python3', [generator, '--repo', root, '--revision', source, '--output-dir', temp, '--mode', mode]);
  const binding = JSON.parse(await readFile(join(temp, 'overlay-binding.json'), 'utf8'));
  const patch = join(temp, 'overlay.patch');
  assert.equal(binding.source, source);
  assert.equal(binding.tree, git('rev-parse', 'HEAD^{tree}').toString().trim());
  assert.equal(binding.patchSha256, sha(await readFile(patch)));
  assert.equal(binding.qualification, 'NONQUALIFYING_DIAGNOSTIC');
  assert.equal(binding.mode, mode === 'source-entry' ? mode : undefined);
  assert.equal(Object.keys(binding.paths).length, length);

  const baseline = join(temp, 'baseline');
  for (const [name, { before }] of Object.entries(binding.paths)) {
    if (!before) continue;
    const path = join(baseline, name);
    const bytes = git('show', source + ':' + name);
    assert.equal(sha(bytes), before);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  const apply = (...flags) => execFileSync('git', ['apply', ...flags, patch], {
    cwd: baseline, env: { ...process.env, GIT_CEILING_DIRECTORIES: temp }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  apply('--check');
  apply();
  for (const [name, { after }] of Object.entries(binding.paths)) {
    assert.equal(sha(await readFile(join(baseline, name))), after);
  }
  apply('--reverse');
  for (const [name, { before }] of Object.entries(binding.paths)) {
    const path = join(baseline, name);
    if (before === null) await assert.rejects(readFile(path), { code: 'ENOENT' });
    else assert.equal(sha(await readFile(path)), before);
  }
}

test('retains only bounded elapsed stage counters, including a timeout sample', () => {
  const raw = row([
    'unrelated renderer output and fixture values',
    start,
    prefix + '[0,4,31.5,3,22,1,2]',
  ], 'timedOut');
  assert.deepEqual(projectCase(raw, true), {
    id, status: 'timedOut', durationMs: 30_001, headerEntryStarted: true, headerEntryMs: null,
    stage: {
      coverage: 'partial', adapterCalls: 4, residencyCalls: 3, schoolCalls: 1,
      adapterInclusiveMs: 31.5, adapterExclusiveMs: 9.5, residencyExclusiveMs: 20, schoolMs: 2,
    },
  });
  for (const values of ['[0,3,1,4,1,1,1]', '[1,1,2,1,2,1,3]', '[1,1,90000,1,2,1,1]', '[1,1,"raw fixture",1,2,1,1]']) {
    assert.throws(() => stageCounters(prefix + values));
  }
});

test('checks phase completion and limits the baseline to existing timing', () => {
  assert.equal(projectCase(row([start, end, prefix + '[1,4,31.5,3,22,1,2]']), true).stage.coverage, 'complete');
  assert.equal(projectCase(row([start, end]), false).headerEntryMs, 432);
  assert.throws(() => projectCase(row([]), false), /no complete header timing/);
  assert.throws(() => projectCase(row([start]), true), /no complete header timing/);
  assert.equal(projectCase(row([], 'timedOut'), true).headerEntryStarted, false);
  assert.throws(() => projectCase(row([start, end]), true), /no stage receipt/);
  assert.throws(() => projectCase(row([start, end, prefix + '[1,0,0,0,0,0,0]']), true), /no adapter calls/);
  assert.throws(() => projectCase(row([start, end, prefix + '[1,4,31.5,3,22,1,2]']), false));
});

test('pairs only matching source hashes and case IDs', () => {
  const binding = {
    qualification: 'NONQUALIFYING_DIAGNOSTIC', source: 'a'.repeat(40), tree: 'b'.repeat(40), patchSha256: 'c'.repeat(64),
  };
  const baseline = { variant: 'baseline', unmodifiedSourceSha256: 'd'.repeat(64), cases: [{ id }] };
  const instrumented = { ...baseline, variant: 'instrumented' };
  const receipt = pairReceipt(binding, baseline, instrumented);
  assert.equal(receipt.qualification, binding.qualification);
  assert.equal(receipt.targetDeadlineMs, 30_000);
  assert.equal(receipt.windowCaseCount, 131);
  assert.throws(() => pairReceipt(binding, baseline, { ...instrumented, unmodifiedSourceSha256: 'e'.repeat(64) }));
  assert.throws(() => pairReceipt(binding, baseline, { ...instrumented, cases: [{ id: 'unmatched' }] }));
});

function row(lines, status = 'passed') {
  return { id, results: [{ status, duration: 30_001, stdout: lines.map(text => ({ text: text + '\n' })) }] };
}
