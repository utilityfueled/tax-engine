"""Generate the stage timing overlay for an exact, audited checkout."""

import argparse
import difflib
import hashlib
import json
from pathlib import Path
import re
import subprocess


RUNNER = "scripts/browser-request-budgets.json"
ENGINE = "src/engine/state"
TEST = "apps/web/tests/oh-school-district-part-year-native.spec.ts"
HELPER = f"{ENGINE}/oh-school-stage-profile.diagnostic.ts"
STAGE_IMPORT = "import { measureOhioSchoolStage } from './oh-school-stage-profile.diagnostic';\n"
ORIGINAL_SHA256 = {
    f"{ENGINE}/oh-source-adapter-invocation.ts": "1af31eb16f3ce72b9d2d788b4c17a66a0c55e664b384a8c93afda96dc19b3426",
    f"{ENGINE}/oh-input-adapter.ts": "39abbcd8893292141f922d28de658c8bc9ed86ac8d554a066b9ca68defabb9ab",
    f"{ENGINE}/oh-residency-source.ts": "1b05e74dd22463e449d26b58a7aca31540bc3631b4f9cc2e4a4aa195d7d1cf79",
    TEST: "f4c4cd74b6572208f3f36b1125f35274179cc25c6135d93a3d3dab8ec05145eb",
}

MEASURE = """type Counters = { calls: number; elapsedMs: number };
type Recorder = { depth: number; totals: [Counters, Counters, Counters]; publish: (finished?: boolean) => void };

// Diagnostic build only. The synthetic browser case installs the recorder after blank-header validation.
export function measureOhioSchoolStage<T>(stage: 0 | 1 | 2, run: () => T): T {
  const host = globalThis as unknown as {
    window?: { __taxOhioStageProfile?: Recorder };
    performance?: { now(): number };
  };
  const recorder = host.window?.__taxOhioStageProfile;
  const clock = host.performance;
  if (!recorder || !clock || recorder.depth !== stage) return run();
  recorder.depth++;
  const startedAt = clock.now();
  try {
    return run();
  } finally {
    const counters = recorder.totals[stage];
    counters.elapsedMs += clock.now() - startedAt;
    counters.calls++;
    recorder.depth--;
    // Preserve partial measurements if Playwright closes the page at the original deadline.
    if (stage === 0 && counters.calls % 4 === 0) recorder.publish();
  }
}
"""

PROFILE_TEST = """  const profilePrefix = 'tax-engine-ohio-stage-profile-v1 ';
  page.on('console', message => {
    if (message.type() !== 'debug') return;
    const text = message.text();
    if (!text.startsWith(profilePrefix) || text.length > 256) return;
    try {
      const counters: unknown = JSON.parse(text.slice(profilePrefix.length));
      if (!Array.isArray(counters) || counters.length !== 7
        || counters.some(value => typeof value !== 'number' || !Number.isFinite(value) || value < 0)
        || [1, 3, 5].some(index => !Number.isSafeInteger(counters[index]) || counters[index] > 1000)
        || ![0, 1].includes(counters[0])) return;
      process.stdout.write(profilePrefix + JSON.stringify(counters) + '\\n');
    } catch { /* Ignore malformed debug messages. */ }
  });
  await page.evaluate(prefix => {
    const totals = Array.from({ length: 3 }, () => ({ calls: 0, elapsedMs: 0 }));
    const recorder = {
      depth: 0,
      totals,
      publish: (finished = false) => {
        const metrics = totals.flatMap(row => [row.calls, Number(row.elapsedMs.toFixed(3))]);
        console.debug(prefix + JSON.stringify([Number(finished), ...metrics]));
      },
    };
    (window as Window & { __taxOhioStageProfile?: typeof recorder }).__taxOhioStageProfile = recorder;
  }, profilePrefix);
"""

PROFILE_STOP = """  await page.evaluate(() => {
    const target = window as Window & { __taxOhioStageProfile?: { publish: (finished: boolean) => void } };
    target.__taxOhioStageProfile?.publish(true);
    delete target.__taxOhioStageProfile;
  });
"""


def git(repo, *args):
    return subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True).stdout


def digest(data):
    return hashlib.sha256(data).hexdigest()


def replace_once(source, before, after):
    if source.count(before) != 1:
        raise ValueError(f"Expected exactly one source anchor: {before[:90]!r}")
    changed = source.replace(before, after, 1)
    if changed.count(after) != 1 or changed.replace(after, before, 1) != source:
        raise ValueError("The inverse overlay did not recover the original source")
    return changed


def byte_diff(name, before, after):
    old = f"a/{name}" if before is not None else "/dev/null"
    mode = "" if before is not None else "new file mode 100644\n"
    lines = difflib.unified_diff(
        [] if before is None else before.decode().splitlines(keepends=True),
        after.decode().splitlines(keepends=True), fromfile=old, tofile=f"b/{name}",
    )
    return f"diff --git a/{name} b/{name}\n{mode}" + "".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True, type=Path)
    parser.add_argument("--revision", required=True)
    parser.add_argument("--output-dir", required=True, type=Path)
    args = parser.parse_args()
    repo = args.repo.resolve(strict=True)
    if not re.fullmatch(r"[a-f0-9]{40}", args.revision):
        parser.error("Provide the exact 40-character Git source revision")
    revision = git(repo, "rev-parse", "--verify", f"{args.revision}^{{commit}}").decode().strip()
    tree = git(repo, "rev-parse", f"{revision}^{{tree}}").decode().strip()
    source = {}
    changes = {}

    def load(name):
        source[name] = git(repo, "show", f"{revision}:{name}")
        if name in ORIGINAL_SHA256 and digest(source[name]) != ORIGINAL_SHA256[name]:
            raise ValueError(f"Profile source changed and needs review: {name}")
        return source[name].decode()

    invocation = f"{ENGINE}/oh-source-adapter-invocation.ts"
    adapter = f"{ENGINE}/oh-input-adapter.ts"
    residency = f"{ENGINE}/oh-residency-source.ts"

    original = " const adapted=buildOhioResidentReturnInput(input,federal,undefined,options.currentFederal);"
    changes[invocation] = (STAGE_IMPORT + replace_once(load(invocation), original, """
 const adapted = ownsOhioPendingFederalResult(input, federal, options.currentFederal)
   ? measureOhioSchoolStage(0, () => buildOhioResidentReturnInput(input, federal, undefined, options.currentFederal))
   : buildOhioResidentReturnInput(input, federal, undefined, options.currentFederal);""".lstrip("\n"))).encode()

    original = "    const verified=buildOhioResidencySource(taxInput,federalResult,adapted,residency,currentFederal,schoolSourceHandoff);"
    changes[adapter] = (STAGE_IMPORT + replace_once(load(adapter), original, """
    const verified=measureOhioSchoolStage(1, () =>
      buildOhioResidencySource(taxInput,federalResult,adapted,residency,currentFederal,schoolSourceHandoff));""".lstrip("\n"))).encode()

    original = "        schoolDistrictSource = buildOhioSchoolDistrictSource(input, result, ohio, currentFederal, schoolSourceHandoff);"
    changes[residency] = (STAGE_IMPORT + replace_once(load(residency), original, """
        schoolDistrictSource = measureOhioSchoolStage(2, () =>
            buildOhioSchoolDistrictSource(input, result, ohio, currentFederal, schoolSourceHandoff));""".lstrip("\n"))).encode()

    original = "  const finishFirstHeaderConfirmation=observeSchoolPhases?"
    test = replace_once(
        load(TEST), "  await observeRendererScheduler(page.context().browser(), async () => {",
        PROFILE_TEST + "  await observeRendererScheduler(page.context().browser(), async () => {",
    )
    changes[TEST] = replace_once(test, original, PROFILE_STOP + original).encode()
    changes[HELPER] = MEASURE.encode()

    audit = json.loads(load(RUNNER))
    for name, content in changes.items():
        if name in source:
            if audit["sourceHashes"].get(name) != digest(source[name]):
                raise ValueError(f"{name} is out of sync with the baseline browser audit")
        elif name in audit["sourceHashes"] or git(repo, "ls-tree", revision, "--", name):
            raise ValueError(f"Diagnostic helper path already exists: {name}")
        audit["sourceHashes"][name] = digest(content)
    audit["sourceHashes"] = dict(sorted(audit["sourceHashes"].items()))
    changes[RUNNER] = (json.dumps(audit, ensure_ascii=False, indent=2) + "\n").encode()
    patch = "".join(byte_diff(name, source.get(name), after) for name, after in changes.items()).encode()
    binding = {
        "qualification": "NONQUALIFYING_DIAGNOSTIC",
        "source": revision,
        "tree": tree,
        "patchSha256": digest(patch),
        "paths": {
            name: {"before": digest(source[name]) if name in source else None, "after": digest(after)}
            for name, after in changes.items()
        },
        "timing": "Renderer elapsed intervals; scheduling time can be included",
        "workers": 2,
        "retries": 0,
        "targetDeadlineMs": 30000,
    }
    out = args.output_dir.resolve(strict=True)
    for name, content in [("overlay.patch", patch), ("overlay-binding.json", (json.dumps(binding, indent=2) + "\n").encode())]:
        with (out / name).open("xb") as handle:
            handle.write(content)
    print(f"{revision} {digest(patch)}")


if __name__ == "__main__":
    main()
