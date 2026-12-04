/** Specs: spec/federal/form-1040-head-household-child.yaml and spec/federal/ordinary-head-household-refundable-child.yaml. */
import { expect, it } from "vitest";
import Decimal from "decimal.js";
import { calculateHeadOfHouseholdChildForm1040, digestHeadOfHouseholdChildSources, digestRefundableHeadHouseholdSources } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";

import { household } from "../../fixtures/ordinary-head-household-child";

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

const observedThrough = "2026-12-02";

function refundableHousehold(year: 2025 | 2026, wages = "30000") {
  const scenario = household(year, wages);
  Object.assign(scenario.sources.w2s[0], { federalWithheld: "1000", socialSecurityWithheld: new Decimal(wages).times("0.062").toFixed(2),
    medicareWithheld: new Decimal(wages).times("0.0145").toFixed(2) });
  scenario.sources.taxpayer.dependents[0].monthsLivedWithYou = 9;
  const original = scenario.sources.taxpayer.primary;
  const answers = {
    incomeSourceReference: "Wage, investment and custody records", residenceReference: "School and apartment records",
    continuousUsStayFrom: `${year}-01-01`, continuousUsStayThrough: `${year}-09-30`, residenceMonths: "9",
    continuousOnlyUsStayConfirmed: true, unmarriedLivingChildConfirmed: true, childTimelySsnConfirmed: true,
    onlyChildAndSoleClaimantConfirmed: true, noInvestmentIncomeConfirmed: true, noForeignIncomeOrForm2555Confirmed: true,
    ordinaryEligibleWagesOnlyConfirmed: true,
    ...(year === 2026 ? { originalReturnConfirmed: true, receiveBenefitConfirmed: true, usCitizenConfirmed: true } : {}),
  };
  const refundableChild = {
    claimantEligibility: { sourceTaxYear: year, sourceReference: "Parent eligibility records", sourceFactsConfirmed: true, primaryNonresidentAlienDuringYear:false, primaryQualifyingChildOfAnotherTaxpayer:false },
    disallowanceSources: { sourceTaxYear: year, sourceReference:"IRS complete history",sourceFactsConfirmed:true,claimStatus:"preparing",preparationAsOfDate:observedThrough,reviewedThroughDate:observedThrough,
      filers:[{owner:"primary",originalTaxpayer:{firstName:original.firstName,lastName:original.lastName,ssn:original.ssn},sourceReference:"Parent IRS record",sourceFactsConfirmed:true,allHistoryIncluded:true,denials:[],laterAllowances:[]}] },
    answers,
  };
  const sources = { ...scenario.sources, refundableChild };
  const { ordinaryWagesAndChildCreditOnly: _legacy, coveredCredits: _zero, ...originals } = scenario.work;
  const workpaper = { ...originals, onlyWagesAndRefundableFamilyCreditsConfirmed:true, canonicalInputSha256:digestRefundableHeadHouseholdSources(sources) };
  return { sources, workpaper, original, refundableChild };
}

it("reconciles one child's earned income and additional child tax credits", () => {
  for (const year of [2025, 2026] as const) {
    const { sources, workpaper, original, refundableChild } = refundableHousehold(year);
    const calculate = () => calculateHeadOfHouseholdChildForm1040(sources,workpaper,observedThrough);
    const result=calculate();
    expect(result.form1040.lines).toMatchObject({"16":year===2025?"638":"588","19":year===2025?"638":"588","22":"0",
      "27a":year===2025?"3261":"3447","28":year===2025?"1562":"1612","35a":year===2025?"5823":"6059"});
    expect(result.schedule8812.lines.find(row => row.line === "20")?.value.toFixed()).toBe("4125");
    expect(result.familyCredits?.months).toBe(9);
    expect(result.familyCredits?.schedule3A?.form1040Line32c?.toFixed()).toBe(year === 2026 ? "5059" : undefined);
    if (year === 2026) {
      const lines = result.familyCredits!.schedule3A!.lines;
      expect(lines.find(row => row.line === "1a")?.value.toFixed()).toBe("5059");
      expect(lines.find(row => row.line === "1b")?.value.toFixed()).toBe("0");
    }
    for (const evidence of [
      { ...refundableChild, claimantEligibility: { ...refundableChild.claimantEligibility, primaryQualifyingChildOfAnotherTaxpayer: true } },
      { ...refundableChild, disallowanceSources: { ...refundableChild.disallowanceSources, reviewedThroughDate: "2026-11-30" } },
      { ...refundableChild, disallowanceSources: { ...refundableChild.disallowanceSources, filers: [{...refundableChild.disallowanceSources.filers[0], originalTaxpayer: { ...original, ssn: "234-56-7890" }}] } },
    ]) {
      const changed = { ...sources, refundableChild: evidence };
      expect(() => calculateHeadOfHouseholdChildForm1040(changed, { ...workpaper, canonicalInputSha256: digestRefundableHeadHouseholdSources(changed) }, observedThrough)).toThrow();
    }
    for (const patch of [{ continuousUsStayThrough: `${year}-09-29` }, { noForeignIncomeOrForm2555Confirmed: false }, { noInvestmentIncomeConfirmed: false }, ...(year === 2026 ? [{ receiveBenefitConfirmed: undefined }] : []), {residenceMonths:"6"}, {continuousUsStayThrough:`${year}-05-31`}, {childTimelySsnConfirmed:false}, {onlyChildAndSoleClaimantConfirmed:false}]) {
      const changed={...sources,refundableChild:{...refundableChild,answers:{...refundableChild.answers,...patch}}};
      expect(()=>calculateHeadOfHouseholdChildForm1040(changed,{...workpaper,canonicalInputSha256:digestRefundableHeadHouseholdSources(changed)},observedThrough)).toThrow();
    }
  }
});


it("allows EIC without ACTC only for the 2026 head-of-household estimate", () => {
  const { sources, workpaper } = refundableHousehold(2026, "48000");
  const project = () => calculateHeadOfHouseholdChildForm1040(sources, workpaper, observedThrough, "estimate");
  // Published IRS rows: 2026 Pub. 1040 HOH $23,850–$23,900 and Pub. 596 one-child nonjoint $48,000–$48,050.
  const regularTax = new Decimal("2511");
  const nonrefundableCtc = new Decimal("2200");
  const eic = new Decimal("570");
  const withholding = new Decimal("1000");
  const assessed = regularTax.minus(nonrefundableCtc);
  const payments = withholding.plus(eic);
  expect(project().form1040.lines).toMatchObject({
    "15": new Decimal("48000").minus("24150").toFixed(),
    "16": regularTax.toFixed(), "19": nonrefundableCtc.toFixed(), "24c": assessed.toFixed(),
    "25a": withholding.toFixed(), "27a": eic.toFixed(), "28": "0",
    "32a": eic.toFixed(), "32b": "0", "32c": eic.toFixed(), "33": payments.toFixed(),
    "34": payments.minus(assessed).toFixed(), "35a": payments.minus(assessed).toFixed(),
  });
  expect(() => calculateHeadOfHouseholdChildForm1040(sources, workpaper, observedThrough)).toThrow(/both refundable credits/);

  const prior = refundableHousehold(2025, "48000");
  expect(() => calculateHeadOfHouseholdChildForm1040(prior.sources, prior.workpaper, observedThrough, "estimate")).toThrow(/both refundable credits/);

  const zeroEic = refundableHousehold(2026, "51593");
  expect(() => calculateHeadOfHouseholdChildForm1040(zeroEic.sources, zeroEic.workpaper, observedThrough, "estimate")).toThrow();

  const unusedCtc = refundableHousehold(2026, "2000");
  expect(() => calculateHeadOfHouseholdChildForm1040(unusedCtc.sources, unusedCtc.workpaper, observedThrough, "estimate"))
    .toThrow(/both refundable credits/);

  const staleHistory = {
    ...sources,
    refundableChild: {
      ...sources.refundableChild,
      disallowanceSources: { ...sources.refundableChild.disallowanceSources, reviewedThroughDate: "2026-11-30" },
    },
  };
  expect(() => calculateHeadOfHouseholdChildForm1040(staleHistory, {
    ...workpaper, canonicalInputSha256: digestRefundableHeadHouseholdSources(staleHistory),
  }, observedThrough, "estimate")).toThrow(/IRS credit history/);
});
