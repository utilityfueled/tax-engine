import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { calculateFederalTax } from "@/engine/public-federal-return.js";
import { loadCalculationInput } from "@/ingest/loader.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

describe("complete CLI input file", () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "calculation-input-")); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function writeInput(name: string, raw: unknown) {
    const path = join(dir, name);
    writeFileSync(path, JSON.stringify(raw));
    return path;
  }

  it("includes unemployment compensation from the complete input in CLI income", () => {
    const path = writeInput("return.json", {
      ...simpleW2Fixture,
      form1099G: [{ payer: "Example State", unemploymentCompensation: "12500.25" }],
    });
    expect(loadCalculationInput(path).form1099G[0]?.unemploymentCompensation).toBe("12500.25");
    const run = spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", path], { encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("2025 Federal Tax Return Summary");
    expect(run.stdout).toMatch(/Other Income:\s+\$12500\b/);
    expect(run.stdout).toMatch(/Total Income:\s+\$97500\b/);
  });

  it("retains the source year and whole-return gates for a complete input", () => {
    const short = loadCalculationInput(writeInput("short.json", {
      ...simpleW2Fixture, standardDeductionFacts: { shortTaxYear: true },
    }));
    expect(() => calculateFederalTax(short)).toThrow(/annualized tax calculation is unavailable/i);
    const incomplete = loadCalculationInput(writeInput("2026.json", {
      taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 },
    }));
    expect(incomplete.taxpayer.taxYear).toBe(2026);
    expect(() => calculateFederalTax(incomplete)).toThrow(/Tax year 2026 rule pack.*incomplete/i);
  });

  it("rejects unknown source fields and missing or malformed input", () => {
    const misspelled = writeInput("typo.json", { ...simpleW2Fixture, form1099Gs: [] });
    expect(() => loadCalculationInput(misspelled)).toThrow(/form1099Gs/);
    const period = writeInput("period.json", { ...simpleW2Fixture, standardDeductionFacts: { shortTaxyear: true } });
    expect(() => loadCalculationInput(period)).toThrow(/shortTaxyear/);
    expect(() => loadCalculationInput(join(dir, "missing.json"))).toThrow();
    const invalid = join(dir, "invalid.json");
    writeFileSync(invalid, "{");
    expect(() => loadCalculationInput(invalid)).toThrow(SyntaxError);
  });

  it("reads the existing per-form directory through the same entry point", () => {
    writeInput("taxpayer.json", simpleW2Fixture.taxpayer);
    writeInput("w2s.json", simpleW2Fixture.w2s);
    const input = loadCalculationInput(dir);
    expect(input.taxpayer.taxYear).toBe(2025);
    expect(calculateFederalTax(input).totalIncome.toFixed(2)).toBe("85000.00");
  });
});
