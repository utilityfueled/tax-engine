/** Specs: spec/federal/form-1040-head-household-child.yaml. */
import { expect, it } from "vitest";
import { calculateHeadOfHouseholdChildForm1040, digestHeadOfHouseholdChildSources } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";

function household(taxYear: 2025 | 2026, wages = "70000") {
  const child = { firstName: "Avery", lastName: "Example", ssn: "345-67-8910", dateOfBirth: "2017-04-07", relationship: "child",
    monthsLivedWithYou: 12, qualifiesForCTC: true, qualifiesForODC: false, qualifiesForEIC: true, ctcSsnEligible: true };
  const adult = { lastName: "Example", dateOfBirth: "1986-05-18", employmentValidSsnIssuedByDueDate: true };
  const primary = { ...adult, firstName: "Jordan", ssn: "123-45-6789" };
  const taxpayer = { taxYear, filingStatus: "head_of_household", primary, dependents: [child],
    address: { street: "24 Sample Lane", city: "Harrisburg", state: "PA", zip: "17101" } };
  const w2 = { taxYear, accountHolder: "primary", employer: { name: "Example Company", ein: "12-3456789" },
    wages, federalWithheld: "4000", socialSecurityWages: wages, socialSecurityWithheld: "3000", medicareWages: wages, medicareWithheld: "850" };
  const standardDeductionFacts = { primaryBlind: false, primaryCanBeClaimedAsDependent: false, primaryDeathDate: null,
    dualStatusAlien: false, nonresidentAlien: false, shortTaxYear: false };
  const sources = { taxpayer, standardDeductionFacts, w2s: [w2] };
  const childRecord = { sourceTaxYear: taxYear, sourceReference: "Annual household records", firstName: child.firstName, lastName: child.lastName,
    ssn: child.ssn, dateOfBirth: child.dateOfBirth, relationship: "Daughter", sharedUsHomeConfirmed: true, dependencyTestsConfirmed: true,
    noForm8862Required: true, fullTimeStudent: false, permanentlyDisabled: false };
  const work = { taxYear, canonicalInputSha256: digestHeadOfHouseholdChildSources(sources), homeRecord: { sourceReference: "Household annual costs", unmarriedAtYearEnd: true, totalCost: "20000.00", paidByTaxpayer: "10000.01" }, ordinaryWagesAndChildCreditOnly: true, childRecord,
    originalW2s: [{ sourceTaxYear: taxYear, sourceReference: "Annual wage original", originalEmployee: { firstName: primary.firstName, lastName: primary.lastName, ssn: primary.ssn }, record: w2 }],
    settlementWorkpaperReference: "Original settlement", reconciledCurrentYearOriginalsConfirmed: true, noSection1062ElectionOrTransferConfirmed: true,
    coveredCredits: { eic: "0", actc: "0", americanOpportunity: "0", adoption: "0" }, fullRefundRequested: true };
  return { sources, work };
}

it("uses the head of household deduction, tax table and credit threshold", () => {
  for (const year of [2025, 2026] as const) {
    const { sources, work } = household(year);
    const { form1040, schedule8812 } = calculateHeadOfHouseholdChildForm1040(sources, work, "2026-12-02");
    expect(form1040.lines).toMatchObject({ "12e": year === 2025 ? "23625" : "24150", "15": year === 2025 ? "46375" : "45850",
      "16": year === 2025 ? "5225" : "5151", "19": "2200", "22": year === 2025 ? "3025" : "2951", "35a": year === 2025 ? "975" : "1049" });
    expect(schedule8812.lines.find(line => line.line === "9")?.value.toFixed()).toBe("200000");
  }
});
it("requires more than half the actual eligible household costs", () => {
  const { sources, work } = household(2025);
  for (const patch of [{ paidByTaxpayer: "10000" }, { paidByTaxpayer: "20001" }, { unmarriedAtYearEnd: false }, { sourceReference: "" }]) {
    expect(() => calculateHeadOfHouseholdChildForm1040(sources,{ ...work, homeRecord: { ...work.homeRecord, ...patch } }, "2026-12-02")).toThrow();
  }
  const low = household(2026,"51592");
  expect(() => calculateHeadOfHouseholdChildForm1040(low.sources,low.work,"2026-12-02")).toThrow(/EIC/);
});
