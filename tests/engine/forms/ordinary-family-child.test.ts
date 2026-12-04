/** Specs: spec/federal/form-1040-ordinary-family-child.yaml. */
import { expect, it } from "vitest";
import Decimal from "decimal.js";
import { calculateJointOrdinaryWageForm1040, calculateJointFamilyForm1040, digestJointFamilySources, digestRefundableJointFamilySources } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";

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

const reviewedOn = "2026-12-02";

function refundableHousehold(year: 2025 | 2026, wages = "55000") {
  const { sources, work } = household(year, wages);
  const { taxpayer, w2s } = sources;
  taxpayer.dependents[0].monthsLivedWithYou = 9;
  Object.assign(w2s[0], {
    federalWithheld: "1000",
    socialSecurityWithheld: new Decimal(wages).times("0.062").toFixed(2),
    medicareWithheld: new Decimal(wages).times("0.0145").toFixed(2),
  });
  const refundableChild = {
    claimantEligibility: {
      sourceTaxYear: year, sourceReference: "Both spouses' eligibility records", sourceFactsConfirmed: true,
      primaryNonresidentAlienDuringYear: false, primaryQualifyingChildOfAnotherTaxpayer: false,
      spouseNonresidentAlienDuringYear: false, spouseQualifyingChildOfAnotherTaxpayer: false,
    },
    disallowanceSources: {
      sourceTaxYear: year, sourceReference: "Complete IRS history", sourceFactsConfirmed: true,
      claimStatus: "preparing", preparationAsOfDate: reviewedOn, reviewedThroughDate: reviewedOn,
      filers: (["primary", "spouse"] as const).map(owner => {
        const { firstName, lastName, ssn } = taxpayer[owner];
        return { owner, originalTaxpayer: { firstName, lastName, ssn }, sourceReference: `IRS record for ${owner}`,
          sourceFactsConfirmed: true, allHistoryIncluded: true, denials: [], laterAllowances: [] };
      }),
    },
    answers: {
      incomeSourceReference: "Wage and financial records", residenceReference: "Custody and school records",
      continuousUsStayFrom: `${year}-01-01`, continuousUsStayThrough: `${year}-09-30`, residenceMonths: "9",
      continuousOnlyUsStayConfirmed: true, unmarriedLivingChildConfirmed: true, childTimelySsnConfirmed: true,
      onlyChildAndSoleClaimantConfirmed: true, noInvestmentIncomeConfirmed: true, noForeignIncomeOrForm2555Confirmed: true,
      ordinaryEligibleWagesOnlyConfirmed: true,
      ...(year === 2026 ? { originalReturnConfirmed: true, receiveBenefitConfirmed: true, usCitizenConfirmed: true, spouseUsCitizenConfirmed: true } : {}),
    },
  };
  const canonical = { ...sources, refundableChild };
  const { ordinaryWagesAndChildCreditOnly: _ordinary, coveredCredits: _zero, ...originals } = work;
  const workpaper = { ...originals, noIncomeSpouse: "spouse", onlyWagesAndRefundableFamilyCreditsConfirmed: true,
    canonicalInputSha256: digestRefundableJointFamilySources(canonical) };
  return { sources: canonical, workpaper };
}

it("admits positive EIC with fully used CTC only for the 2026 joint estimate", () => {
  const { sources, workpaper } = refundableHousehold(2026);
  const taxableIncome = new Decimal("55000").minus("32200");
  const tax = new Decimal("2283");
  const ctc = new Decimal("2200");
  const eic = new Decimal("613");
  const withholding = new Decimal("1000");
  const assessed = tax.minus(ctc);
  const payments = withholding.plus(eic);
  const overpayment = payments.minus(assessed);
  expect(calculateJointFamilyForm1040(sources, workpaper, reviewedOn, "estimate").form1040.lines).toMatchObject({
    "12e": "32200", "15": taxableIncome.toFixed(), "16": tax.toFixed(), "19": ctc.toFixed(), "24c": assessed.toFixed(),
    "25a": withholding.toFixed(), "27a": eic.toFixed(), "28": "0", "32a": eic.toFixed(), "32b": "0", "32c": eic.toFixed(),
    "33": payments.toFixed(), "34": overpayment.toFixed(), "35a": overpayment.toFixed(),
  });
  expect(() => calculateJointFamilyForm1040(sources, workpaper, reviewedOn)).toThrow(/both refundable credits/);

  const prior = refundableHousehold(2025);
  expect(() => calculateJointFamilyForm1040(prior.sources, prior.workpaper, reviewedOn, "estimate")).toThrow(/both refundable credits/);
  const zeroEic = refundableHousehold(2026, "58863");
  expect(() => calculateJointFamilyForm1040(zeroEic.sources, zeroEic.workpaper, reviewedOn, "estimate")).toThrow();
  const unusedCtc = refundableHousehold(2026, "2000");
  expect(() => calculateJointFamilyForm1040(unusedCtc.sources, unusedCtc.workpaper, reviewedOn, "estimate")).toThrow(/both refundable credits/);
  expect(() => calculateJointFamilyForm1040(sources, { ...workpaper, noIncomeSpouse: "primary" }, reviewedOn, "estimate")).toThrow(/spouse who had no income/);

  const unsupported = {
    ...sources,
    refundableChild: {
      ...sources.refundableChild,
      claimantEligibility: { ...sources.refundableChild.claimantEligibility, spouseQualifyingChildOfAnotherTaxpayer: true },
    },
  };
  expect(() => calculateJointFamilyForm1040(unsupported, {
    ...workpaper, canonicalInputSha256: digestRefundableJointFamilySources(unsupported),
  }, reviewedOn, "estimate")).toThrow();
});

it("reconciles two wage earners with one qualifying child only on the 2026 estimate", () => {
  function bothEarners(year: 2025 | 2026) {
    const { sources, workpaper } = refundableHousehold(year, "20000.24");
    const [primary] = sources.w2s;
    const spouse = {
      ...primary,
      accountHolder: "spouse",
      employer: { name: "Spouse Employer", ein: "23-4567891" },
      wages: "14999.76", federalWithheld: "1000.25",
      socialSecurityWages: "14999.76", socialSecurityWithheld: "929.99",
      medicareWages: "14999.76", medicareWithheld: "217.50",
    };
    primary.federalWithheld = "999.75";
    const joint = { ...sources, w2s: [primary, spouse] };
    const { noIncomeSpouse: _formerConfirmation, ...originals } = workpaper;
    const { firstName, lastName, ssn } = joint.taxpayer.spouse;
    const work = {
      ...originals,
      originalW2s: [...workpaper.originalW2s, {
        sourceTaxYear: year, sourceReference: "Spouse annual wage original", originalEmployee: { firstName, lastName, ssn }, record: spouse,
      }],
    };
    return { joint, work };
  }

  const { joint, work } = bothEarners(2026);
  const binding = digestRefundableJointFamilySources(joint);
  const confirmed = { ...work, canonicalInputSha256: binding };
  const { form1040 } = calculateJointFamilyForm1040(joint, confirmed, reviewedOn, "estimate");
  expect(form1040.lines).toMatchObject({
    "1a": "35000", "12e": "32200", "15": "2800", "16": "281", "19": "281", "24c": "0",
    "25a": "2000", "27a": "3809", "28": "1700", "32a": "5509", "33": "7509", "34": "7509", "35a": "7509",
  });
  expect(() => calculateJointFamilyForm1040(joint, confirmed, reviewedOn)).toThrow(/2026 joint estimate/);
  expect(() => calculateJointFamilyForm1040(joint, { ...confirmed, noIncomeSpouse: "spouse" }, reviewedOn, "estimate")).toThrow(/income/i);

  const [first, second] = confirmed.originalW2s;
  for (const incompatibleOriginals of [[first], [first, { ...second, sourceReference: first.sourceReference }],
    [first, { ...second, originalEmployee: first.originalEmployee }]]) {
    expect(() => calculateJointFamilyForm1040(joint, { ...confirmed, originalW2s: incompatibleOriginals }, reviewedOn, "estimate")).toThrow();
  }
  const duplicateOwner = { ...joint, w2s: [joint.w2s[0], { ...joint.w2s[1], accountHolder: "primary" }] };
  expect(() => calculateJointFamilyForm1040(duplicateOwner, {
    ...confirmed, canonicalInputSha256: digestRefundableJointFamilySources(duplicateOwner),
  }, reviewedOn, "estimate")).toThrow(/distinct W-2/);

  const prior = bothEarners(2025);
  expect(() => calculateJointFamilyForm1040(prior.joint, {
    ...prior.work, canonicalInputSha256: digestRefundableJointFamilySources(prior.joint),
  }, reviewedOn, "estimate")).toThrow(/2026 joint estimate/);
});
