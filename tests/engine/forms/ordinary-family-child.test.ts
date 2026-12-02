/** Specs: spec/federal/form-1040-ordinary-family-child.yaml. */
import { expect, it } from "vitest";
import { calculateJointOrdinaryWageForm1040, calculateJointFamilyForm1040, digestJointFamilySources } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";

function household(taxYear: 2025 | 2026, wages = "70000") {
  const child = { firstName: "Avery", lastName: "Example", ssn: "345-67-8910", dateOfBirth: "2017-04-07", relationship: "child",
    monthsLivedWithYou: 12, qualifiesForCTC: true, qualifiesForODC: false, qualifiesForEIC: true, ctcSsnEligible: true };
  const adult = { lastName: "Example", dateOfBirth: "1986-05-18", employmentValidSsnIssuedByDueDate: true };
  const primary = { ...adult, firstName: "Jordan", ssn: "123-45-6789" };
  const spouse = { ...adult, firstName: "Casey", ssn: "234-56-7890" };
  const taxpayer = { taxYear, filingStatus: "married_filing_jointly", primary, spouse, dependents: [child],
    address: { street: "24 Sample Lane", city: "Harrisburg", state: "PA", zip: "17101" } };
  const w2 = { taxYear, accountHolder: "primary", employer: { name: "Example Company", ein: "12-3456789" },
    wages, federalWithheld: "4000", socialSecurityWages: wages, socialSecurityWithheld: "3000", medicareWages: wages, medicareWithheld: "850" };
  const standardDeductionFacts = { primaryBlind: false, primaryCanBeClaimedAsDependent: false, primaryDeathDate: null,
    spouseBlind: false, spouseCanBeClaimedAsDependent: false, spouseDeathDate: null, dualStatusAlien: false, nonresidentAlien: false, shortTaxYear: false };
  const sources = { taxpayer, standardDeductionFacts, w2s: [w2] };
  const childRecord = { sourceTaxYear: taxYear, sourceReference: "Annual household records", firstName: child.firstName, lastName: child.lastName,
    ssn: child.ssn, dateOfBirth: child.dateOfBirth, relationship: "Daughter", sharedUsHomeConfirmed: true, dependencyTestsConfirmed: true,
    noForm8862Required: true, fullTimeStudent: false, permanentlyDisabled: false };
  const work = { taxYear, canonicalInputSha256: digestJointFamilySources(sources), bothSpousesAgreeToFile: true, ordinaryWagesAndChildCreditOnly: true, childRecord,
    originalW2s: [{ sourceTaxYear: taxYear, sourceReference: "Annual wage original", originalEmployee: { firstName: primary.firstName, lastName: primary.lastName, ssn: primary.ssn }, record: w2 }],
    settlementWorkpaperReference: "Original settlement", reconciledCurrentYearOriginalsConfirmed: true, noSection1062ElectionOrTransferConfirmed: true,
    coveredCredits: { eic: "0", actc: "0", americanOpportunity: "0", adoption: "0" }, fullRefundRequested: true };
  return { sources, work };
}

it("reconciles the annual child credit and settlement", () => {
  for (const year of [2025, 2026] as const) {
    const { sources, work } = household(year);
    const { form1040, schedule8812 } = calculateJointFamilyForm1040(sources, work, "2026-12-02");
    expect(form1040.lines).toMatchObject({ "1a": "70000", "16": year === 2025 ? "4146" : "4043", "19": "2200", "21": "2200",
      "22": year === 2025 ? "1946" : "1843", "25a": "4000", "33": "4000", "35a": year === 2025 ? "2054" : "2157" });
    expect(schedule8812.nonrefundableCTC.toFixed()).toBe("2200");
    expect(schedule8812.actc.toFixed()).toBe("0");
    expect(() => calculateJointOrdinaryWageForm1040(sources, work, "2026-12-02")).toThrow();
  }
});

it("requires a current qualifying child and excludes possible EIC", () => {
  const { sources, work } = household(2025);
  for (const patch of [{ sharedUsHomeConfirmed: false }, { sourceTaxYear: 2026 }, { ssn: "222-33-4567" }, { dependencyTestsConfirmed: false },
    { dateOfBirth: "2008-01-01" }, { noForm8862Required: false }, { firstName: "Brook" }]) {
    expect(() => calculateJointFamilyForm1040(sources, { ...work, childRecord: { ...work.childRecord, ...patch } }, "2026-12-02")).toThrow();
  }
  const below = household(2025, "57553");
  expect(() => calculateJointFamilyForm1040(below.sources, below.work, "2026-12-02")).toThrow(/EIC/);
});
