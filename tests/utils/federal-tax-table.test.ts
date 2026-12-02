// Spec: spec/federal/tax-table.yaml; fixtures are independently extracted published IRS rows.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { getConstants, getBaseYearConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { calculateRegularIncomeTax, regularIncomeTaxSource } from "@/utils/tax-math.js";
import Decimal from "decimal.js";
import { d } from "@/utils/decimal.js";

const statuses = ["single", "married_filing_jointly", "married_filing_separately", "head_of_household"] as const;

function checkPrintedRows(fixture: string, constants: Parameters<typeof calculateRegularIncomeTax>[2]) {
  const rows = JSON.parse(readFileSync(new URL(`../fixtures/tax-tables/${fixture}.json`, import.meta.url), "utf8")) as number[][];
  expect(rows).toHaveLength(2062);
  for (const [start, end, ...printedTaxes] of rows) {
    for (const [column, status] of statuses.entries()) {
      const expected = String(printedTaxes[column]);
      // Compare both ends of each integer-dollar interval with the source cell.
      expect(calculateRegularIncomeTax(d(start), status, constants).toString(), `${fixture} ${status} ${start}`).toBe(expected);
      expect(calculateRegularIncomeTax(d(end).minus(1), status, constants).toString()).toBe(expected);
    }
    expect(calculateRegularIncomeTax(d(start), "qualifying_surviving_spouse", constants).toString()).toBe(String(printedTaxes[1]));
  }
}

describe("Federal tax tables", () => {
  it("runs the annual PDF reconciliation controls", () => {
    const script = fileURLToPath(new URL("../scripts/test_verify_federal_tax_table.py", import.meta.url));
    execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", [script, "-q"], { stdio: "pipe" });
  });

  it("matches each printed computation worksheet band for all five filing statuses", () => {
    type Band = [lower: string, upper: string | null, multiplier: string, subtraction: string];
    const sections = ["A", "B", "C", "D"] as const;
    const fixture = new URL("../fixtures/tax-tables/computation-worksheets.json", import.meta.url);
    const years: Record<string, Record<typeof sections[number], Band[]>> = JSON.parse(readFileSync(fixture, "utf8"));
    for (const year of [2025, 2026]) {
      const constants = year === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS;
      for (const [index, section] of sections.entries()) {
        const filers = section === "B" ? ["married_filing_jointly", "qualifying_surviving_spouse"] as const : [statuses[index]];
        const bands = years[year][section];
        expect(bands).toHaveLength(year === 2026 && section === "B" ? 6 : 5);
        for (const [n, [low, high, rate, subtraction]] of bands.entries()) {
          const first = d(low).plus(n === 0 ? 0 : 1);
          const last = high === null ? first.plus("1000000") : d(high);
          const incomes = [first, first.plus(1), first.plus(last).div(2).floor(), last.minus(1), last];
          for (const income of incomes) {
            const expected = income.times(rate).minus(subtraction).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
            for (const filer of filers) {
              expect(calculateRegularIncomeTax(income, filer, constants).toFixed(), `${year} ${filer} ${income}`).toBe(expected.toFixed());
            }
          }
        }
      }
    }
  });

  it("matches every published IRS row for all four final years", () => {
    for (const year of [2022, 2023, 2024, 2025]) {
      const constants = year === 2025 ? getConstants(year) : getBaseYearConstants(year);
      checkPrintedRows(String(year), constants);
    }
  });
  it("uses printed intervals and changes to the computation worksheet at one hundred thousand", () => {
    const c = getConstants(2025);
    expect(calculateRegularIncomeTax(d("25300"), "married_filing_jointly", c).toString()).toBe("2562");
    expect(calculateRegularIncomeTax(d("99999"), "single", c).toString()).toBe("16909");
    expect(calculateRegularIncomeTax(d("100000"), "single", c).toString()).toBe("16914");
    expect(calculateRegularIncomeTax(d("14.49"), "single", c).toString()).toBe("1");
    expect(calculateRegularIncomeTax(d("14.50"), "single", c).toString()).toBe("2");
    expect(calculateRegularIncomeTax(d("-1"), "single", c).toString()).toBe("0");
    expect(() => calculateRegularIncomeTax(d("Infinity"), "single", c)).toThrow(/finite/);
    expect(() => calculateRegularIncomeTax(d("100"), "single", {...c, taxYear: 2027})).toThrow(/year/);
  });
  it("matches every final 2026 IRS row while keeping annual filing qualification blocked", () => {
    checkPrintedRows("2026", FEDERAL_2026_CONSTANTS);
    expect(regularIncomeTaxSource(getConstants(2025))).toBe("final-year-tax-table");
    expect(regularIncomeTaxSource(FEDERAL_2026_CONSTANTS)).toBe("final-year-tax-table");
    expect(() => getConstants(2026)).toThrow();
  });

  it("uses the published joint example and switches to the 2026 worksheet at one hundred thousand", () => {
    const c = FEDERAL_2026_CONSTANTS;
    expect(calculateRegularIncomeTax(d("25299.49"), "married_filing_jointly", c).toString()).toBe("2537");
    expect(calculateRegularIncomeTax(d("25299.50"), "married_filing_jointly", c).toString()).toBe("2543");
    expect(calculateRegularIncomeTax(d("25300"), "married_filing_jointly", c).toString()).toBe("2543");
    expect(calculateRegularIncomeTax(d("99999.49"), "married_filing_jointly", c).toString()).toBe("11501");
    expect(calculateRegularIncomeTax(d("99999.50"), "married_filing_jointly", c).toString()).toBe("11504");
  });
});
