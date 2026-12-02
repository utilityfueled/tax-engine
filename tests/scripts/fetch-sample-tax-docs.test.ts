import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

const script = fileURLToPath(new URL("../../scripts/fetch-sample-tax-docs.ts", import.meta.url));
const loader = import.meta.resolve("tsx");
let root: string;
let samples: string;

function fixture(id: string) {
  const bytes = Buffer.from(`%PDF-test-${id}`);
  return { id, downloadUrl: `data:application/pdf;base64,${bytes.toString("base64")}`,
    sha256: createHash("sha256").update(bytes).digest("hex") };
}

function fetchSamples(...ids: string[]) {
  execFileSync(process.execPath, ["--import", loader, script, ...ids], { cwd: root, stdio: "pipe" });
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "tax-engine-w2-fixtures-"));
  samples = path.join(root, "sample-documents");
  mkdirSync(samples);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("fetches just the requested annual forms from a clean checkout, and all registered samples by default", () => {
  writeFileSync(path.join(samples, "registry.json"), JSON.stringify([fixture("w2"), fixture("interest")]));
  fetchSamples("w2");
  expect(readdirSync(path.join(samples, "downloads"))).toEqual(["w2.pdf"]);
  fetchSamples();
  expect(readdirSync(path.join(samples, "downloads")).sort()).toEqual(["interest.pdf", "w2.pdf"]);
});

it("rejects unknown selections and preserves the existing original when its source differs", () => {
  writeFileSync(path.join(samples, "registry.json"), JSON.stringify([fixture("w2")]));
  expect(() => fetchSamples("w2", "unknown")).toThrow(/Unknown sample document/);
  fetchSamples("w2");
  const original = path.join(samples, "downloads", "w2.pdf");
  writeFileSync(path.join(samples, "registry.json"), JSON.stringify([{ ...fixture("w2"), sha256: "0".repeat(64) }]));
  expect(() => fetchSamples("w2")).toThrow(/verified annual revision/);
  expect(readFileSync(original, "utf8")).toBe("%PDF-test-w2");
});
