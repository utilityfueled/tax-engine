import assert from 'node:assert/strict';
import { URL } from 'node:url';

export const sourceEntryCaseId = 'dea52e293800d48dc676-850bc71ea1c1aa50f182';
const prefix = 'tax-engine-ohio-source-entry-v1 ';
const phaseBegin = 'OH_SCHOOL_PY_PHASE school-entry begin 0';
const phaseEnd = /^OH_SCHOOL_PY_PHASE school-entry end (\d{1,6})$/u;
const metricNames = ['TaskDuration', 'ScriptDuration', 'RecalcStyleDuration', 'LayoutDuration'];
const chromiumVersion = /^\d{1,4}(?:\.\d{1,5}){3}$/u;

function parseSample(values) {
  assert(Array.isArray(values) && values.length === 6);
  const [completed, chromium, taskMs, scriptMs, styleMs, layoutMs] = values;
  assert(completed === 0 || completed === 1);
  assert(typeof chromium === 'string' && chromiumVersion.test(chromium));
  assert([taskMs, scriptMs, styleMs, layoutMs].every(v => Number.isFinite(v) && v >= 0 && v <= 60_000));
  assert(completed === 0 || (taskMs > 0 && scriptMs > 0));
  return { completed: Boolean(completed), renderer: { chromium, taskMs, scriptMs, styleMs, layoutMs } };
}

const readMetrics = async session => {
  const { metrics } = await session.send('Performance.getMetrics');
  const counters = metricNames.map(name => metrics.find(metric => metric.name === name)?.value);
  assert(counters.every(Number.isFinite));
  return counters;
};

// In the generated test overlay only. App edits always run once and retain their original result or error.
export async function captureSchoolSourceEntry(page, edit, emit = line => process.stdout.write(line + '\n')) {
  let session, baseline;
  try {
    assert.equal(new URL(page.url()).origin, 'http://127.0.0.1:3099');
    session = await page.context().newCDPSession(page);
    await session.send('Performance.enable', { timeDomain: 'timeTicks' });
    baseline = await readMetrics(session);
  } catch {
    // Project missing measurement independently of the journey result.
  }

  let completed = false;
  let values;
  try {
    const result = await edit();
    completed = true;
    return result;
  } finally {
    try {
      if (baseline) {
        const final = await readMetrics(session);
        const duration = final.map((n, i) => Number(((n - baseline[i]) * 1000).toFixed(3)));
        values = [Number(completed), page.context().browser()?.version(), ...duration];
        parseSample(values);
      }
    } catch {
      values = undefined;
    } finally {
      await session?.detach().catch(() => {});
    }
    if (values) {
      try { emit(prefix + JSON.stringify(values)); } catch { /* The journey result is independent of recording. */ }
    }
  }
}

export function projectSourceEntry(rows) {
  const targets = rows.filter(row => row.id === sourceEntryCaseId);
  assert.equal(targets.length, 1, 'Source-entry target is absent or ambiguous');
  let receipt;
  for (const row of rows) {
    const [attempt] = row.results;
    const lines = (attempt.stdout ?? []).map(entry => typeof entry.text === 'string' ? entry.text : '').join('').split('\n');
    const samples = lines.filter(line => line.startsWith(prefix));
    if (row !== targets[0]) {
      assert.equal(samples.length, 0, 'Source-entry evidence came from an unbound case');
      continue;
    }
    assert(samples.length <= 1);
    assert(!samples.length || samples[0].length <= 256);
    const begins = lines.filter(line => line === phaseBegin);
    const ends = lines.flatMap(line => phaseEnd.exec(line)?.[1] ?? []);
    assert(begins.length <= 1 && ends.length <= begins.length);
    const elapsedMs = ends.length ? Number(ends[0]) : null;
    assert(elapsedMs === null || elapsedMs <= 60_000);
    const sample = samples.length ? parseSample(JSON.parse(samples[0].slice(prefix.length))) : null;
    assert(!sample || (begins.length === 1 && sample.completed === (elapsedMs !== null)));
    assert(['passed', 'failed', 'timedOut'].includes(attempt.status));
    assert(Number.isSafeInteger(attempt.duration) && attempt.duration >= 0);
    assert(attempt.status !== 'passed' || sample?.completed, 'Passing source-entry target has no complete renderer receipt');
    receipt = {
      id: row.id, status: attempt.status, durationMs: attempt.duration,
      phase: elapsedMs !== null ? 'completed' : begins.length ? 'started' : 'not-reached',
      phaseElapsedMs: elapsedMs, renderer: sample?.renderer ?? null,
    };
  }
  return receipt;
}
