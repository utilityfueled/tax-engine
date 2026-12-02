import { digestHeadOfHouseholdChildSources } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";

export function household(taxYear: 2025 | 2026, wages = "70000") {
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
