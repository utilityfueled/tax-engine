import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
function run(args: string[]) {
  return execFileSync(process.execPath, ["--import", "tsx", "./scripts/benchmark-model-stack.ts", ...args], { cwd: repoRoot, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
}
describe("evaluation CLI", () => {
  it("checks frozen artifacts without calling a provider", () => {
    expect(run(["--check"])).toContain("provider model eval artifacts are in sync");
  });
  it("reports the empty template as unqualified", () => {
    const result = JSON.parse(run(["--live-summary"]));
    expect(result.entries).toBe(0);
    expect(result.productionPromotion).toBe(false);
    expect(result.groups.every((group: { eligibleForPromotionReview: boolean }) => !group.eligibleForPromotionReview)).toBe(true);
  });
  it("reports dated evidence at the exact requested cutoff", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "provider-eval-cutoff-"));
    const observedAt = "2026-10-25T12:00:01.123456Z";
    try {
      const file = path.join(dir, "run.json");
      writeFileSync(file, JSON.stringify({ version: 2, entries: [{
        profileId: "luna-high", fixtureId: "case-income-w2-zero-withholding", fixtureVersion: 1, repeat: 1,
        elapsedMs: 1123.456, applicationSchemaValid: false, output: null, independentReview: null,
        attempts: [{ profileId: "luna-high", startedAt: "2026-10-25T12:00:00Z", observedAt,
          usage: { inputTokens: 100, outputTokens: 100 } }],
        measurement: { runPurpose: "smoke", planDigest: "", corpusDigest: "", bindingVersion: "", promptVersion: "", schemaVersion: "",
          normalizationStatus: "failed", applicationOutput: null, privacyFailure: false, responseReference: null, reportedModel: "gpt-6-luna" },
      }] }));
      const group = (cutoffArgs: string[]) => {
        const result = JSON.parse(run(["--live-summary", `--live-run-file=${file}`, ...cutoffArgs]));
        expect(result.productionPromotion).toBe(false);
        return result.groups.find((entry: { profileId: string; task: string }) => entry.profileId === "luna-high" && entry.task === "income-extraction");
      };
      expect.soft(group(["--as-of=2026-10-25T07:00:01.123455-05:00"]))
        .toMatchObject({ knownProviderCostUsd: "0", providerCostUsd: null, schemaValidity: null });
      expect(group(["--as-of", observedAt]))
        .toMatchObject({ knownProviderCostUsd: "0.00006", providerCostUsd: "0.00006", schemaValidity: 0 });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("rejects invalid, missing and duplicate report cutoffs", () => {
    expect.soft(() => run(["--live-summary", "--as-of=2026-10-25"])).toThrow(/invalid ISO datetime/i);
    expect.soft(() => run(["--live-summary", "--as-of"])).toThrow(/--as-of requires.*timestamp/i);
    expect.soft(() => run(["--live-summary", "--as-of="])).toThrow(/--as-of requires.*timestamp/i);
    expect.soft(() => run(["--live-summary", "--as-of", "2026-10-25T12:00:00Z", "--as-of=2026-10-25T12:00:01Z"]))
      .toThrow(/--as-of may be specified only once/i);
  });
  it("rejects obsolete hand-scored worksheets", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "provider-eval-"));
    try {
      const file = path.join(dir, "run.json");
      writeFileSync(file, JSON.stringify({ version: 1, entries: [{ modelId: "gpt-5.2", taskQualityScore: 10 }] }));
      expect(() => run(["--live-summary", `--live-run-file=${file}`])).toThrow(/Invalid provider model live-eval file/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
