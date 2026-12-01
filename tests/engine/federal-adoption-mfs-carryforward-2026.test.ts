// Spec: spec/federal/form-8839-mfs-carryforward-2026.yaml.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateFederalTax, parseInput } from "@/index.js";
import { calculateForm8839 } from "@/engine/forms/form-8839.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { d } from "@/utils/decimal.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

vi.mock("@/models/constants.js", async importOriginal => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

const filedDate = "2026-04-10";
const source = {
  priorTaxYear: 2025,
  priorFilingStatus: "single",
  priorReturnReference: "Fictional filed adoption return and worksheet",
  priorReturnFiledOn: filedDate,
  priorTaxpayerTin: "123456789",
  priorChildTin: "678901234",
  filedChildLine3: "0",
  filedChildLine6: "17280",
  filedForm8839Line14: "12280",
  filedForm8839Line18: "10000",
  correctedWorksheetLine20: "2280",
  correctedWorksheetLine23: "2280",
  filedReturnAndCorrectedWorksheetConfirmed: true,
  noPre2025CarryforwardConfirmed: true,
  noCurrentAdoptionCreditOrBenefitsConfirmed: true,
};

const historicalChild = {
  childName: "Alex Example", childFirstName: "Alex", childLastName: "Example", childBirthYear: 2020,
  childIdentifyingNumber: "678-90-1234", isSpecialNeeds: false, isForeignAdoption: false,
  adoptionBecameFinal: true, adoptionFinalizedYear: 2025, expensesByYear: [] as { year: number; amount: string }[],
  qualifiedExpenses: "0", employerBenefits: "0", priorYearCreditsClaimed: "17280", priorYearExclusionsClaimed: "0",
};

function fixture(wages = "310000", year = 2026, filingStatus: TaxYearInput["taxpayer"]["filingStatus"] = "married_filing_separately") {
  const socialSecurityWages = d(wages).lessThan("184500") ? d(wages) : d("184500");
  return {
    ...simpleW2Fixture,
    taxpayer: {
      ...simpleW2Fixture.taxpayer, taxYear: year, filingStatus,
      ...(filingStatus === "married_filing_separately" ? { spouse: {
        firstName: "Sam", lastName: "Example", ssn: "234-56-7890", dateOfBirth: "1992-02-15",
      } } : {}),
    },
    w2s: [{
      ...simpleW2Fixture.w2s[0], accountHolder: "primary", taxYear: year, wages, box12CodeT: "0", federalWithheld: "0",
      socialSecurityWages: socialSecurityWages.toFixed(), socialSecurityWithheld: socialSecurityWages.times(".062").toFixed(2),
      medicareWages: wages, medicareWithheld: d(wages).times(".0145").plus(d(wages).gt("200000") ? d(wages).minus("200000").times(".009") : 0).toFixed(2),
    }],
    form2210: {
      calendarYearTaxpayer: true, residentReturn: true, farmerOrFisher: false, disasterReliefClaimed: false, waiverRequested: false,
      calculationMethod: "regular", withholdingMethod: "equal-installments", priorYearTaxStatus: "no-tax-liability",
      priorYearFullYear: true, priorYearResidentAllYear: true, priorYearTaxForForm2210: "0", priorYearTaxComputationConfirmed: true,
    },
    form8839: {
      eligibilityConfirmed: true, possessionIncomeExclusion: "0", children: [historicalChild], mfsCarryforward2026: { ...source },
    },
  };
}

function replay(input: unknown, asOfDate?: string) {
  return calculateFederalTax(parseInput(JSON.parse(JSON.stringify(input))), { asOfDate });
}

describe("Public federal 2026 MFS adoption carryforward", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 1, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("uses the actual 2025 credit on a 2026 separate return without applying the current MAGI phaseout", () => {
    const input = fixture();
    const result = replay(input, filedDate);
    expect(result.agi.toFixed()).toBe("310000");
    expect(result.form8839?.phaseOutFraction.toFixed()).toBe("1");
    expect(result.form8839?.adoptionCredit.toFixed()).toBe("0");
    expect(result.form8839?.childResults[0].priorYearCreditsClaimed.toFixed()).toBe("17280");
    expect(result.form8839?.allowableExclusion.toFixed()).toBe("0");
    expect(result.form8839?.nonrefundableAdoptionCredit.toFixed()).toBe("2280");
    expect(result.form8839?.carryforwardRemaining.toFixed()).toBe("0");
    expect(result.allLines.find(row => row.form === "1040" && row.line === "30")?.value.toFixed()).toBe("0");
    expect(result.schedule3?.adoptionCredit.toFixed()).toBe("2280");
    expect(replay(input).form8839?.nonrefundableAdoptionCredit.toFixed()).toBe("2280");
    expect(JSON.stringify(result.form8839?.lines)).not.toContain(source.priorReturnReference);
  });

  it("limits the credit to tax and preserves the original carryforward vintage", () => {
    // $26,025 wages − $16,100 standard deduction = $9,925 taxable income.
    // The $9,900–$9,950 MFS tax-table row yields $993.
    const partial = replay(fixture("26025"));
    expect(partial.form8839?.nonrefundableAdoptionCredit.toFixed()).toBe("993");
    expect(partial.form8839?.carryforwardByYear.map(row => [row.originTaxYear, row.amount.toFixed()])).toEqual([[2025, "1287"]]);
    expect(partial.totalTax.toFixed()).toBe("0");
    const exhausted = replay(fixture("0"));
    expect(exhausted.form8839?.nonrefundableAdoptionCredit.toFixed()).toBe("0");
    expect(exhausted.form8839?.carryforwardByYear.map(row => [row.originTaxYear, row.amount.toFixed()])).toEqual([[2025, "2280"]]);
    expect(exhausted.form8839?.refundableAdoptionCredit.toFixed()).toBe("0");
  });

  it("requires a known tax limit even in the direct worksheet", () => {
    const input = parseInput(fixture());
    if (!input.form8839) throw new Error("Synthetic original adoption proof missing");
    const params = {
      taxYear: 2026, eligibilityConfirmed: true, filingStatus: input.taxpayer.filingStatus, asOfDate: filedDate,
      sourceTaxpayer: input.taxpayer, children: input.form8839.children, mfsCarryforward2026: input.form8839.mfsCarryforward2026,
      foreignEarnedIncomeExclusion: d(0), foreignHousingExclusion: d(0), agi: d(310000), constants: FEDERAL_2026_CONSTANTS.adoptionCredit,
    };
    expect(() => calculateForm8839(params)).toThrow(/actual tax-liability limit/i);
    const zeroLimit = calculateForm8839({ ...params, taxLiabilityLimit: d(0) });
    expect(zeroLimit.nonrefundableAdoptionCredit.toFixed()).toBe("0");
    expect(zeroLimit.carryforwardRemaining.toFixed()).toBe("2280");
    const futureFiled = parseInput({ ...fixture(), form8839: { ...fixture().form8839,
      mfsCarryforward2026: { ...source, priorReturnFiledOn: "2026-12-02" },
    } }).form8839?.mfsCarryforward2026;
    expect(() => calculateForm8839({ ...params, asOfDate: "2026-12-02", taxLiabilityLimit: d(1), mfsCarryforward2026: futureFiled }))
      .toThrow(/filed.*observation date/i);
  });

  it("holds conflicting filing history and current adoption claims", () => {
    for (const patch of [
      { priorTaxYear: 2024 }, { priorFilingStatus: "married_filing_jointly" }, { priorTaxpayerTin: "234567890" },
      { priorChildTin: "345678901" }, { priorReturnFiledOn: "2026-12-02" }, { priorReturnFiledOn: "2025-12-31" },
      { filedReturnAndCorrectedWorksheetConfirmed: false }, { noPre2025CarryforwardConfirmed: false },
      { noCurrentAdoptionCreditOrBenefitsConfirmed: false }, { filedForm8839Line18: "10001" },
      { correctedWorksheetLine20: "2280.01" }, { correctedWorksheetLine23: "2281" },
      { filedForm8839Line14: "12281", correctedWorksheetLine20: "2281", correctedWorksheetLine23: "2281" },
      { filedForm8839Line18: "12280", correctedWorksheetLine20: "0", correctedWorksheetLine23: "0" },
      { filedChildLine3: "1" }, { filedChildLine6: "17279" }, { filedChildLine6: "17281" },
    ]) {
      const input = fixture();
      input.form8839.mfsCarryforward2026 = { ...source, ...patch };
      expect.soft(() => replay(input)).toThrow(/adoption|8839|mfsCarryforward2026/i);
    }
    expect.soft(() => replay(fixture(), "2026-04-09")).toThrow(/filed.*observation date/i);
    expect.soft(() => replay(fixture("85000", 2025))).toThrow(/2026.*separate return/i);
    expect.soft(() => replay(fixture("85000", 2026, "single"))).toThrow(/2026.*separate return/i);
    const birthInFinalityYear = fixture();
    birthInFinalityYear.form8839.children = [{ ...historicalChild, childBirthYear: 2025 }];
    expect(replay(birthInFinalityYear).form8839?.nonrefundableAdoptionCredit.toFixed()).toBe("2280");
    birthInFinalityYear.form8839.children = [{ ...historicalChild, childBirthYear: 2026 }];
    expect.soft(() => replay(birthInFinalityYear)).toThrow(/finality year.*birth year/i);
    const inconsistentPriorUsage = fixture();
    inconsistentPriorUsage.form8839.children = [{ ...historicalChild, priorYearCreditsClaimed: "0" }];
    expect.soft(() => replay(inconsistentPriorUsage)).toThrow(/historical child.*credit/i);
    const competingExpense = fixture();
    competingExpense.form8839.children = [{ ...historicalChild, expensesByYear: [{ year: 2026, amount: "1" }] }];
    expect.soft(() => replay(competingExpense)).toThrow(/historical child.*current/i);
    const competingBenefits = fixture();
    competingBenefits.w2s[0].box12CodeT = "1";
    expect.soft(() => replay(competingBenefits)).toThrow(/W-2 adoption benefits/i);
    const offsettingBenefits = fixture("85000");
    offsettingBenefits.w2s[0].box12CodeT = "1";
    offsettingBenefits.w2s.push({ ...offsettingBenefits.w2s[0], employer: { name: "Another fictional employer", ein: "31-2345678" },
      wages: "0", socialSecurityWages: "0", socialSecurityWithheld: "0", medicareWages: "0", medicareWithheld: "0", box12CodeT: "-1" });
    expect.soft(() => replay(offsettingBenefits)).toThrow(/W-2 adoption benefits/i);
    const knownNo = fixture("85000");
    const ordinary = { ...knownNo, form8839: { ...knownNo.form8839, mfsCarryforward2026: undefined } };
    expect(replay(ordinary).form8839?.nonrefundableAdoptionCredit.toFixed()).toBe("0");
    const unverified = { ...ordinary, form8839: { ...ordinary.form8839, carryforwards: [{ originTaxYear: 2025, amount: "2280" }], carryforwardReconciled2025: true } };
    expect.soft(() => replay(unverified)).toThrow(/carryforward.*original filing/i);
  });
});
