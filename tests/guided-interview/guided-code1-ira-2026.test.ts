// Spec: spec/federal/form-5329-guided-code1-ira-2026.yaml.
import assert from "node:assert/strict";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { calculateFederalTax } from "@/engine/federal";
import { calculateFederalTax as calculatePublicFederalTax, parseInput } from "@/index.js";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import type { RetirementEntryData } from "@/lib/guided-interview-flow";
import { TaxYearInputSchema } from "@/models/inputs";
import { guidedFirstHomeWorksheet } from "../fixtures/guided-first-home";
import { completeRetirementSource, startCompleteInterview } from "./complete-facts";

vi.mock("@/models/constants.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

beforeEach(() => vi.setSystemTime(new Date(2026, 7, 1, 12)));
afterEach(() => vi.useRealTimers());

const ownerBirthDate = "1967-02-01";
const receipt = { singlePaymentConfirmed: true, ownerBirthDate, distributionDate: "2026-07-31" };
const original: RetirementEntryData = {
  ...completeRetirementSource, sourceTaxYear: "2026", distributionCode: "1", isIraSepSimple: true,
  grossDistribution: "6000", taxableAmount: "6000", code1IraAgeSource: receipt,
};

function project(entries: RetirementEntryData[]) {
  const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["retirement"], lifeEvents: [], stateCode: null });
  state.taxYear = 2026;
  const personal = state.sectionData["personal-info"];
  assert.ok(personal);
  personal.dateOfBirth = ownerBirthDate;
  state.sectionData["income-retirement"] = { entries };
  return buildTaxInputFromGuidedData(state);
}

it("projects the 2026 IRA receipt and applies the exact age boundary through Form 5329", () => {
  for (const [distributionDate, exception, partI] of [
    ["2026-07-31", undefined, ["6000", "0", "6000", "600"]],
    ["2026-08-01", "12", ["6000", "6000", "0", "0"]],
  ] as const) {
    const projected = project([{ ...original, code1IraAgeSource: { ...receipt, distributionDate } }]);
    expect(projected?.form1099R[0]).toMatchObject({ distributionCode: "1", distributionDate, taxYear: 2026 });
    expect(projected?.form5329FirstHomeSource).toBeUndefined();
    const result = calculateFederalTax(TaxYearInputSchema.parse(projected));
    expect(result.iraDistributionsTaxable.toFixed()).toBe("6000");
    const form = result.form5329;
    assert.ok(form);
    expect(form.line2ExceptionNumber).toBe(exception);
    expect([form.line1, form.line2, form.line3, form.line4].map(amount => amount.toFixed())).toEqual(partI);
  }
});

it("requires an observed ordinary Code 1 receipt on serialized public replay", () => {
  const projectReceipt = (distributionDate: string) => {
    const input = project([{ ...original, code1IraAgeSource: { ...receipt, distributionDate } }]);
    assert.ok(input);
    return input;
  };
  const replay = (input: ReturnType<typeof projectReceipt>, asOfDate?: string) =>
    calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(input))), asOfDate === undefined ? undefined : { asOfDate });
  const replaceStatement = (input: ReturnType<typeof projectReceipt>, changes: Partial<typeof input.form1099R[number]>) =>
    ({ ...input, form1099R: input.form1099R.map(form => ({ ...form, ...changes })) });
  const atAge = projectReceipt("2026-08-01"), beforeAge = projectReceipt("2026-07-31");
  const observed = replay(atAge, "2026-08-01");
  expect(observed.iraDistributionsTaxable.toFixed()).toBe("6000");
  expect(observed.form5329?.line2ExceptionNumber).toBe("12");
  expect(observed.form5329?.line2.toFixed()).toBe("6000");
  expect(observed.form5329?.line4.toFixed()).toBe("0");
  const earlier = replay(beforeAge, "2026-07-31");
  expect(earlier.iraDistributionsTaxable.toFixed()).toBe("6000");
  expect(earlier.form5329?.line2.toFixed()).toBe("0");
  expect(earlier.form5329?.line4.toFixed()).toBe("600");

  const future = replaceStatement(atAge, { distributionDate: "2026-08-02" });
  expect.soft(() => replay(atAge, "2026-07-31")).toThrow(/Code 1 IRA receipt.*on or before.*as-of date/i);
  expect.soft(() => replay(future, "2026-08-01")).toThrow(/Code 1 IRA receipt.*on or before.*as-of date/i);
  for (const asOfDate of ["2026-02-30", "2026-08-02"]) {
    expect.soft(() => replay(atAge, asOfDate)).toThrow(/Code 1 IRA.*valid.*as-of date.*on or before today/i);
  }
  for (const distributionDate of ["2025-07-31", "2026-02-30"]) {
    expect.soft(() => replay(replaceStatement(atAge, { distributionDate }), "2026-08-01")).toThrow(/Code 1 IRA receipt.*valid.*2026/i);
  }
  expect(() => replay(replaceStatement(atAge, { taxYear: 2025 }), "2026-08-01")).toThrow(/Form 1099-R IRA source year must match the 2026 return/i);

  expect(replay(future).form5329?.line4.toFixed()).toBe("0");
  expect(replay(replaceStatement(atAge, { distributionDate: undefined }), "2026-08-01").form5329?.line4.toFixed()).toBe("600");
  const historical = replaceStatement({ ...beforeAge, taxpayer: { ...beforeAge.taxpayer, taxYear: 2025 } }, { taxYear: 2025, distributionDate: "2025-07-31" });
  expect(replay(historical, "2025-07-30").form5329?.line4.toFixed()).toBe("600");
});

it("holds an invalid or stale 2026 receipt and preserves the separate first-home boundary", () => {
  expect(project([original])).not.toBeNull();
  for (const change of [
    { distributionDate: "2025-07-31" }, { distributionDate: "2026-02-30" },
    { distributionDate: undefined }, { ownerBirthDate: "1967-02-02" }, { singlePaymentConfirmed: false },
  ]) {
    expect(project([{ ...original, code1IraAgeSource: { ...receipt, ...change } }])).toBeNull();
  }
  expect(project([{ ...original, additionalWorksheetRequired: true }])).toBeNull();
  expect(project([{ ...original, trumpAccount: true }])).toBeNull();
  expect(project([{ ...original, excessContributionEarnings: "1" }])).toBeNull();
  expect(project([original, { ...completeRetirementSource, sourceTaxYear: "2026", accountReference: "separate" }])).toBeNull();
  expect(project([{ ...original, code1IraFirstHomeSource: guidedFirstHomeWorksheet }])).toBeNull();
});
