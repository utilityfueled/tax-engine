/** Specs: spec/federal/form-1040-joint-two-children.yaml. */
import { expect, it } from "vitest";
import { calculateJointTwoChildForm1040, digestJointTwoChildSources } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";

function household(taxYear: 2025 | 2026, wages = "90000") {
  const child = { firstName: "Avery", lastName: "Example", ssn: "345-67-8910", dateOfBirth: "2017-04-07", relationship: "child",
    monthsLivedWithYou: 12, qualifiesForCTC: true, qualifiesForODC: false, qualifiesForEIC: true, ctcSsnEligible: true };
  const adult = { lastName: "Example", dateOfBirth: "1986-05-18", employmentValidSsnIssuedByDueDate: true };
  const primary = { ...adult, firstName: "Jordan", ssn: "123-45-6789" };
  const spouse = { ...adult, firstName: "Casey", ssn: "234-56-7890" };
  const taxpayer = { taxYear, filingStatus: "married_filing_jointly", primary, spouse, dependents: [child,{ ...child, firstName: "Morgan", ssn: "456-78-9012", dateOfBirth: "2022-01-12" }],
    address: { street: "24 Sample Lane", city: "Harrisburg", state: "PA", zip: "17101" } };
  const w2 = { taxYear, accountHolder: "primary", employer: { name: "Example Company", ein: "12-3456789" },
    wages, federalWithheld: "4000", socialSecurityWages: wages, socialSecurityWithheld: "3000", medicareWages: wages, medicareWithheld: "850" };
  const standardDeductionFacts = { primaryBlind: false, primaryCanBeClaimedAsDependent: false, primaryDeathDate: null,
    spouseBlind: false, spouseCanBeClaimedAsDependent: false, spouseDeathDate: null, dualStatusAlien: false, nonresidentAlien: false, shortTaxYear: false };
  const sources = { taxpayer, standardDeductionFacts, w2s: [w2] };
  const childRecord = { sourceTaxYear: taxYear, sourceReference: "Annual household records", firstName: child.firstName, lastName: child.lastName,
    ssn: child.ssn, dateOfBirth: child.dateOfBirth, relationship: "Daughter", sharedUsHomeConfirmed: true, dependencyTestsConfirmed: true,
    noForm8862Required: true, fullTimeStudent: false, permanentlyDisabled: false };
  const work = { taxYear, canonicalInputSha256: digestJointTwoChildSources(sources), bothSpousesAgreeToFile: true, ordinaryWagesAndChildCreditOnly: true, childRecord, secondChildRecord: { ...childRecord, firstName: "Morgan", ssn: "456-78-9012", dateOfBirth: "2022-01-12", relationship: "Son" },
    originalW2s: [{ sourceTaxYear: taxYear, sourceReference: "Annual wage original", originalEmployee: { firstName: primary.firstName, lastName: primary.lastName, ssn: primary.ssn }, record: w2 }],
    settlementWorkpaperReference: "Original settlement", reconciledCurrentYearOriginalsConfirmed: true, noSection1062ElectionOrTransferConfirmed: true,
    coveredCredits: { eic: "0", actc: "0", americanOpportunity: "0", adoption: "0" }, fullRefundRequested: true };
  return { sources, work };
}

it("transfers the two-child Schedule 8812 credit", () => {
  for (const year of [2025,2026] as const) {
    const { sources, work } = household(year);
    const { form1040, schedule8812 } = calculateJointTwoChildForm1040(sources, work, "2026-12-02");
    expect(form1040.lines).toMatchObject({ "1a": "90000", "15": year === 2025 ? "58500" : "57800", "16": year === 2025 ? "6546" : "6443",
      "19":"4400", "21":"4400", "22":year === 2025 ? "2146":"2043", "35a":year === 2025 ? "1854":"1957" });
    expect(schedule8812.lines.find(row => row.line === "4")?.value.toFixed()).toBe("2");
  }
});
it("reconciles both child originals and the two-child EIC boundary", () => {
  const { sources, work } = household(2025);
  expect(() => calculateJointTwoChildForm1040(sources, { ...work, secondChildRecord: work.childRecord }, "2026-12-02")).toThrow();
  expect(() => calculateJointTwoChildForm1040(sources, { ...work, secondChildRecord: { ...work.secondChildRecord, sharedUsHomeConfirmed: false } }, "2026-12-02")).toThrow();
  const duplicate = { ...sources, taxpayer: { ...sources.taxpayer, dependents: [sources.taxpayer.dependents[0], sources.taxpayer.dependents[0]] } };
  expect(() => calculateJointTwoChildForm1040(duplicate, { ...work, canonicalInputSha256: digestJointTwoChildSources(duplicate), secondChildRecord: work.childRecord }, "2026-12-02")).toThrow();
  const low = household(2026, "65898");
  expect(() => calculateJointTwoChildForm1040(low.sources, low.work, "2026-12-02")).toThrow(/EIC/);
});
