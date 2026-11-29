// Spec: spec/federal/vehicle-refinancing.yaml
import { expect, it, vi } from "vitest";
import { calculateFederalTax } from "@/index.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";
import { vehicleRefinancingFixture } from "../fixtures/vehicle-refinancing.js";

// The incomplete production 2026 rule pack remains gated.
vi.mock("@/models/constants.js", async importOriginal => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return {
    ...original,
    getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year),
  };
});

it("requires observed 2026 vehicle refinance source dates in the public federal return", () => {
  const loan = vehicleRefinancingFixture(2026);
  const original = loan.refinancingSources.originalLoan;
  const replacement = loan.refinancingSources.refinancings[0];
  if (!replacement) throw new Error("Missing synthetic refinance");
  const input = (year = 2026) => TaxYearInputSchema.parse({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: year },
    schedule1A: {
      sourceTaxYear: year, sourceReference: "Original purchase and refinancing records",
      sourceFactsConfirmed: true, allSourcesIncluded: true,
      primarySsnEligible: true, excludedPuertoRicoIncome: "0", form4563Exclusion: "0",
      employeeTips: [], businessTips: [], overtime: [], seniorOwners: [],
      vehicleLoans: [{ ...loan, sourceTaxYear: year, refinancingSources: { ...loan.refinancingSources, sourceTaxYear: year } }],
    },
  });

  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12));
  try {
    const observed = input();
    expect(calculateFederalTax(observed, { asOfDate: "2026-06-01" }).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("1000");
    expect.soft(() => calculateFederalTax(observed, { asOfDate: "2026-05-31" })).toThrow(/actual replacement loan origination date.*as-of/i);
    expect.soft(() => calculateFederalTax(observed, { asOfDate: "2026-11-30" })).toThrow(/valid calculation as-of date/i);
    expect.soft(() => calculateFederalTax(observed, { asOfDate: "2026-02-30" })).toThrow(/valid calculation as-of date/i);

    replacement.originationDate = "2026-11-29";
    expect(calculateFederalTax(input()).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("1000");
    replacement.originationDate = "2026-11-30";
    expect.soft(() => calculateFederalTax(input())).toThrow(/actual replacement loan origination date.*as-of/i);
    loan.acquiredDate = "2026-11-30";
    expect.soft(() => calculateFederalTax(input())).toThrow(/actual vehicle acquisition date.*as-of/i);
    loan.acquiredDate = "2026-11-29";
    loan.loanOriginationDate = original.originationDate = "2026-11-30";
    expect.soft(() => calculateFederalTax(input())).toThrow(/actual original loan origination date.*as-of/i);

    loan.acquiredDate = "2025-01-02";
    loan.loanOriginationDate = original.originationDate = "2025-01-01";
    replacement.originationDate = "2026-11-29";
    loan.interestPaid = original.interestPaid = replacement.interestPaid = "0";
    expect(calculateFederalTax(input()).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("0");
    replacement.originationDate = "2025-06-01";
    expect(calculateFederalTax(input(2025), { asOfDate: "2025-01-02" }).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("0");
  } finally {
    vi.useRealTimers();
  }
});
