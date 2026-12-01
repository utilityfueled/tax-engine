import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { calculateFederalTax } from "@/engine/public-federal-return.js";
import { loadCalculationInput } from "@/ingest/loader.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";
import { refundInput } from "../fixtures/taxable-state-refund-recoveries.js";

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

  it("includes original government payments in directory CLI estimates", () => {
    writeInput("taxpayer.json", simpleW2Fixture.taxpayer);
    writeInput("w2s.json", simpleW2Fixture.w2s);
    writeInput("1099-g.json", [
      { payer: "First state", unemploymentCompensation: "12000.25", federalWithheld: "1000.10" },
      { payer: "Second state", unemploymentCompensation: "500.25", federalWithheld: "50.15" },
    ]);
    const input = loadCalculationInput(dir);
    expect(input.form1099G.map(form => form.unemploymentCompensation)).toEqual(["12000.25", "500.25"]);
    expect(calculateFederalTax(input).totalWithholding.toFixed(2)).toBe("13800.25");
    const run = spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", dir], { encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toMatch(/Total Income:\s+\$97501\b/);
    writeInput("1099-g.json", null);
    expect(() => loadCalculationInput(dir)).toThrow(/form1099G/);
  });

  it("uses the actual refund history and deduction records from a directory", () => {
    const fixture = refundInput();
    writeInput("taxpayer.json", fixture.taxpayer);
    writeInput("w2s.json", fixture.w2s);
    writeInput("standard-deduction-facts.json", fixture.standardDeductionFacts);
    writeInput("1099-g.json", fixture.form1099G);
    writeInput("schedule-a.json", fixture.scheduleA);
    writeInput("taxable-state-refund-recoveries.json", fixture.taxableStateRefundRecoveries);
    expect(() => calculateFederalTax(loadCalculationInput(dir))).toThrow(/current-year original payment/);
    writeInput("adjustments.json", fixture.adjustments);
    const loaded = loadCalculationInput(dir);
    expect(loaded.taxableStateRefundRecoveries).toEqual(fixture.taxableStateRefundRecoveries);
    expect(loaded.scheduleA).toEqual(fixture.scheduleA);
    // Three of four equal payments were made in the prior year: $300 of the $400 refund.
    expect(calculateFederalTax(loaded).agi.toFixed()).toBe("50300");
  });

  it("uses the prior return worksheet for a government refund directory", () => {
    const fixture = refundInput();
    writeInput("taxpayer.json", fixture.taxpayer);
    writeInput("w2s.json", fixture.w2s);
    writeInput("1099-g.json", fixture.form1099G.map(form => ({
      ...form, refundPaymentBasis: undefined, refundExpenseTaxYear: 2024,
    })));
    expect(() => calculateFederalTax(loadCalculationInput(dir))).toThrow(/history|worksheet/i);
    const history = { priorTaxYear: 2024, priorYearFilingStatus: "single",
      priorYearItemized: false, priorYearItemizedTotal: "0", priorYearStandardDeduction: "14600",
      priorYearStateLocalTaxesPaid: "4000", priorYearPropertyTaxesPaid: "0" };
    writeInput("taxable-refund-worksheet.json", history);
    expect(calculateFederalTax(loadCalculationInput(dir)).agi.toFixed()).toBe("50000");
    writeInput("taxable-refund-worksheet.json", { ...history, priorYearItemized: true, priorYearItemizedTotal: "20000" });
    expect(calculateFederalTax(loadCalculationInput(dir)).agi.toFixed()).toBe("50400");
  });
});
