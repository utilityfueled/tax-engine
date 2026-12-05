import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const source = "a".repeat(40);
const imageId = `sha256:${"b".repeat(64)}`;
const fixtureDirs: string[] = [];

function match(severity = "High", id = "FICTIONAL-1") {
  return {
    vulnerability: { id, namespace: "synthetic", severity },
    artifact: { name: "example", version: "1", type: "deb", purl: "pkg:deb/example@1" },
  };
}

function evidence(matches = [match()], ignoredMatches: ReturnType<typeof match>[] = []) {
  const directory = mkdtempSync(join(tmpdir(), "advisory-review-test-"));
  fixtureDirs.push(directory);
  const bindingPath = join(directory, "binding.json");
  const scanPath = join(directory, "scan.json");
  const worksheetPath = join(directory, "worksheet.json");
  const scan = JSON.stringify({
    descriptor: { name: "grype" },
    source: { type: "image", target: {
      userInput: imageId, os: "linux", architecture: "arm64",
      labels: { "org.opencontainers.image.revision": source },
    } },
    matches,
    ignoredMatches,
  });
  writeFileSync(scanPath, scan);
  const binding = {
    imageId, source, platform: "linux/arm64", scanVerified: true, archiveImportVerified: true,
    sha256: { "container-vulnerabilities.json": createHash("sha256").update(scan).digest("hex") },
  };
  writeFileSync(bindingPath, JSON.stringify(binding));
  const run = (...args: string[]) =>
    spawnSync("python3", ["scripts/review-runtime-advisories.py", bindingPath, scanPath, ...args], { encoding: "utf8" });
  return { binding, bindingPath, run, scan, scanPath, worksheetPath };
}

function currentReview(expiresOn = "9999-01-01") {
  return { owner: "Example release owner", reviewedBy: "Example reviewer", exposureEvidence: "Synthetic review record", expiresOn };
}

afterEach(() => {
  for (const directory of fixtureDirs.splice(0)) rmSync(directory, { force: true, recursive: true });
});

describe("manual review of bound runtime advisories", () => {
  it("keeps all findings, including scanner-ignored and repeated matches", () => {
    const { run, worksheetPath } = evidence([match(), match()], [match("Low", "FICTIONAL-2")]);
    const draft = run();
    expect(draft.status).toBe(0);
    const worksheet = JSON.parse(draft.stdout);
    expect(Object.values(worksheet.findings)).toEqual(expect.arrayContaining([
      expect.objectContaining({ advisory: "FICTIONAL-1", matchingRecords: 2, scannerIgnored: false, review: null }),
      expect.objectContaining({ advisory: "FICTIONAL-2", matchingRecords: 1, scannerIgnored: true, review: null }),
    ]));
    writeFileSync(worksheetPath, draft.stdout);
    const pending = run("--check", worksheetPath);
    expect(pending.status).toBe(1);
    expect(JSON.parse(pending.stdout)).toMatchObject({ findingCount: 2, missingReviews: 2, advisoryCheckPassed: false });
  });

  it("requires current, complete owner and reviewer records", () => {
    const { run, worksheetPath } = evidence();
    const worksheet = JSON.parse(run().stdout);
    const [key] = Object.keys(worksheet.findings);
    const checkReview = (review: object) => {
      worksheet.findings[key].review = review;
      writeFileSync(worksheetPath, JSON.stringify(worksheet));
      const result = run("--check", worksheetPath);
      return { status: result.status, ...JSON.parse(result.stdout) };
    };
    expect(checkReview(currentReview("2000-01-01"))).toMatchObject({ status: 1, expiredReviews: 1 });
    expect(checkReview({ ...currentReview(), reviewedBy: "" })).toMatchObject({ status: 1, incompleteReviews: 1 });
    expect(checkReview(currentReview())).toMatchObject({ status: 0, reviewRecordsComplete: true, advisoryCheckPassed: true });
  });

  it("rejects lost findings, changed scan bytes and a different image identity", () => {
    const { binding, bindingPath, run, scan, scanPath, worksheetPath } = evidence();
    const worksheet = JSON.parse(run().stdout);
    writeFileSync(worksheetPath, JSON.stringify({ ...worksheet, findings: {} }));
    expect(run("--check", worksheetPath).stderr).toContain("omits or adds findings");
    const [key] = Object.keys(worksheet.findings);
    worksheet.findings[key].severity = "Low";
    writeFileSync(worksheetPath, JSON.stringify(worksheet));
    expect(run("--check", worksheetPath).stderr).toContain("changed source finding metadata");
    writeFileSync(scanPath, scan + "\n");
    expect(run().stderr).toContain("Scan bytes differ");
    writeFileSync(scanPath, scan);
    writeFileSync(bindingPath, JSON.stringify({ ...binding, imageId: `sha256:${"c".repeat(64)}` }));
    expect(run().stderr).toContain("Scan image, platform or source differs");
  });

  it("preserves the critical finding hold even with a current review", () => {
    const { run, worksheetPath } = evidence([match("Critical")]);
    const worksheet = JSON.parse(run().stdout);
    const [key] = Object.keys(worksheet.findings);
    worksheet.findings[key].review = currentReview();
    writeFileSync(worksheetPath, JSON.stringify(worksheet));
    const result = run("--check", worksheetPath);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({ criticalFindings: 1, reviewRecordsComplete: true, advisoryCheckPassed: false });
  });
});
