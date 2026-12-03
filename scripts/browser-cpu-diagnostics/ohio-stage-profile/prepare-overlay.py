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
SOURCE_ENTRY_HELPER = "apps/web/tests/helpers/oh-school-source-entry.diagnostic.mjs"
STAGE_IMPORT = "import { measureOhioSchoolStage } from './oh-school-stage-profile.diagnostic';\n"
ORIGINAL_SHA256 = {
    f"{ENGINE}/oh-source-adapter-invocation.ts": "ce6db4a1f376def134ed17acb1a28dfa7413efeefbef72d328b7ef81b5c56b76",
    f"{ENGINE}/oh-input-adapter.ts": "310da93a650f38ba6a70d6747a09a37935b9939739ca64b8033ea5a47c5c4f15",
    f"{ENGINE}/oh-residency-source.ts": "cb9d106a21121458a705371812153ca81e825e24a3ed086b8576307722cfaa82",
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

SOURCE_ENTRY_ORIGINAL = """  const observeSchoolPhases=process.env.TAX_BROWSER_SCHOOL_PHASES==='1';
  const finishSchoolEntry=observeSchoolPhases?beginPhase('school-entry'):undefined;
  const schoolEntry=observeSchoolPhases?observeSchoolEntry():undefined;
  await enterSchool(page,packet,schoolEntry?.run);finishSchoolEntry?.();schoolEntry?.finish();"""

SOURCE_ENTRY_TEST = """  const measureSourceEntry=info.testId===sourceEntryCaseId;
  const observeSchoolPhases=process.env.TAX_BROWSER_SCHOOL_PHASES==='1';
  const enterSchoolSource=async()=>{
    const observeEntry=measureSourceEntry||observeSchoolPhases;
    const finishSchoolEntry=observeEntry?beginPhase('school-entry'):undefined;
    const schoolEntry=observeEntry?observeSchoolEntry():undefined;
    await enterSchool(page,packet,schoolEntry?.run);finishSchoolEntry?.();schoolEntry?.finish();
  };
  if(measureSourceEntry)await captureSchoolSourceEntry(page,enterSchoolSource);
  else await enterSchoolSource();"""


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


def stage_changes(load):
    changes = {}
    invocation = f"{ENGINE}/oh-source-adapter-invocation.ts"
    adapter = f"{ENGINE}/oh-input-adapter.ts"
    residency = f"{ENGINE}/oh-residency-source.ts"

    original = " const adapted=buildOhioResidentReturnInput(input,federal,undefined,options.currentFederal);"
    changes[invocation] = (STAGE_IMPORT + replace_once(load(invocation), original, """
 const adapted = ownsOhioPendingFederalResult(input, federal, options.currentFederal)
   ? measureOhioSchoolStage(0, () => buildOhioResidentReturnInput(input, federal, undefined, options.currentFederal))
   : buildOhioResidentReturnInput(input, federal, undefined, options.currentFederal);""".lstrip("\n"))).encode()

    original = "    const verified=buildOhioResidencySource(taxInput,sourceFederal,adapted,residency,currentFederal,schoolSourceHandoff);"
    changes[adapter] = (STAGE_IMPORT + replace_once(load(adapter), original, """
    const verified=measureOhioSchoolStage(1, () =>
      buildOhioResidencySource(taxInput,sourceFederal,adapted,residency,currentFederal,schoolSourceHandoff));""".lstrip("\n"))).encode()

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
    return changes


def source_entry_changes(load):
    spec = replace_once(load(TEST), SOURCE_ENTRY_ORIGINAL, SOURCE_ENTRY_TEST)
    anchor = "import {observeRendererScheduler} from './helpers/renderer-scheduler.mjs';\n"
    spec = replace_once(spec, anchor, anchor + (
        "import {captureSchoolSourceEntry,sourceEntryCaseId} from './helpers/oh-school-source-entry.diagnostic.mjs';\n"
    ))
    return {
        TEST: spec.encode(),
        SOURCE_ENTRY_HELPER: Path(__file__).with_name("source-entry.mjs").read_bytes(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True, type=Path)
    parser.add_argument("--revision", required=True)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--mode", choices=("stage", "source-entry"), default="stage")
    args = parser.parse_args()
    repo = args.repo.resolve(strict=True)
    if not re.fullmatch(r"[a-f0-9]{40}", args.revision):
        parser.error("Provide the exact 40-character Git source revision")
    revision = git(repo, "rev-parse", "--verify", f"{args.revision}^{{commit}}").decode().strip()
    tree = git(repo, "rev-parse", f"{revision}^{{tree}}").decode().strip()
    source = {}

    def load(name):
        source[name] = git(repo, "show", f"{revision}:{name}")
        if name in ORIGINAL_SHA256 and digest(source[name]) != ORIGINAL_SHA256[name]:
            raise ValueError(f"Profile source changed and needs review: {name}")
        return source[name].decode()

    changes = source_entry_changes(load) if args.mode == "source-entry" else stage_changes(load)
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
    if args.mode == "source-entry":
        binding.update(mode=args.mode, timing="Chromium main-renderer Performance counters during school source entry")
    out = args.output_dir.resolve(strict=True)
    for name, content in [("overlay.patch", patch), ("overlay-binding.json", (json.dumps(binding, indent=2) + "\n").encode())]:
        with (out / name).open("xb") as handle:
            handle.write(content)
    print(f"{revision} {digest(patch)}")


if __name__ == "__main__":
    main()
