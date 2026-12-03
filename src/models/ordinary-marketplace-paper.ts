import Decimal from "decimal.js";
import { z } from "zod";
import { Form1095ASchema, Form8962Schema } from "./inputs.js";

const label = z.string().trim().min(1);
const ssn = z.string().trim().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4}|\d{4}|(?:[*x]{3}-?[*x]{2}-?)\d{4})$/iu)
  .transform(value => value.replace(/[-*x]/giu, ""));
const dollars = z.string().trim().regex(/^\d{1,12}(?:\.\d{1,2})?$/u);
export const marketplaceOriginal = z.strictObject({
  recipientName: label, recipientSsn: ssn, enrolleeName: label, enrolleeSsn: ssn, policyNumber: label,
  annualPremium: dollars, annualBenchmark: dollars, annualAdvance: dollars, confirmed: z.literal(true),
});
export type MarketplacePaperDraft = Partial<Omit<z.input<typeof marketplaceOriginal>, "confirmed">> & { confirmed?: boolean | null };
export const marketplaceRecords = z.strictObject({
  sourceReference: label, original: marketplaceOriginal, policy: Form1095ASchema, facts: Form8962Schema,
});
export function reconcileMarketplaceOriginal(records: z.output<typeof marketplaceRecords>, year: number, taxpayer: {firstName:string;lastName:string;ssn:string}, agi:string) {
  const { original, policy, facts } = records;
  const sameName = (a:string, b:string) => a.trim().replace(/\s+/gu," ").toUpperCase() === b.trim().replace(/\s+/gu," ").toUpperCase();
  const fullName = [taxpayer.firstName, taxpayer.lastName].join(" ");
  const id = taxpayer.ssn.replaceAll("-","");
  const matchesSsn = (reported: string) => reported.length === 4 ? id.endsWith(reported) : id === reported;
  const people = policy.coveredIndividuals;
  if (policy.taxYear !== year || policy.statementStatus !== "original" || !policy.sourceFactsComplete || policy.policyNumber !== original.policyNumber ||
    !sameName(original.recipientName, fullName) || !sameName(original.enrolleeName, fullName) || !matchesSsn(original.recipientSsn) || !matchesSsn(original.enrolleeSsn) ||
    (policy.recipientName !== undefined && !sameName(policy.recipientName, fullName)) || (policy.recipientSsn !== undefined && policy.recipientSsn.replaceAll("-","") !== id) ||
    (people !== undefined && (people.length !== 1 || !sameName(people[0].name ?? "", fullName) || people[0].ssn?.replaceAll("-","") !== id || people[0].firstMonth !== 1 || people[0].lastMonth !== 12))) {
    throw new Error("Match the original Form 1095-A policy, year, recipient and sole full-year enrollee to this taxpayer.");
  }
  const rows = facts.monthlyReconciliation;
  if (facts.taxFamilySize !== 1 || facts.canBeClaimedAsDependent !== false || facts.belowPovertyException !== "none" || facts.householdFactsConfirmed !== true ||
    facts.coverageFactsConfirmed !== true || facts.allocationRequired !== false || facts.alternativeMarriageCalculationElected !== false ||
    facts.selfEmployedHealthInsuranceCoordinationRequired !== false || facts.qsehraAffected !== false || facts.lawfulPresenceReconciliationRequired !== false ||
    facts.sharedPolicyAllocations || facts.marriageSources || facts.marriedFilingSeparatelyExceptionConfirmed || facts.requiredFilingDependentsModifiedAGI === undefined ||
    !new Decimal(facts.requiredFilingDependentsModifiedAGI).isZero() || (facts.taxpayerModifiedAGI !== undefined && !new Decimal(facts.taxpayerModifiedAGI).eq(agi)) ||
    policy.monthlyPremiums.length !== 12 || rows?.length !== 12) throw new Error("Confirm a single taxpayer with one full-year ordinary Marketplace policy and no other household income.");
  let premium = new Decimal(0), benchmark = new Decimal(0), advance = new Decimal(0);
  for (const month of policy.monthlyPremiums) {
    const row = rows.find(value => value.month === month.month);
    if (!row?.coverageEligible || row.incomeBasedSepEnrollment || row.zeroReportedPremiumPayment || row.qsehraAffordable || row.qsehraMonthlyPermittedBenefit !== undefined ||
      month.slcsp === null || ![month.enrolleePremium, month.slcsp, month.advancePremiumTaxCredit].every(value => new Decimal(value).decimalPlaces() <= 2) ||
      !new Decimal(month.enrolleePremium).gt(0) || !new Decimal(month.slcsp).gt(0) || !new Decimal(month.enrolleePremium).eq(row.enrolleePremium) ||
      !new Decimal(month.slcsp).eq(row.slcsp) || !new Decimal(month.advancePremiumTaxCredit).eq(row.advancePremiumTaxCredit)) {
      throw new Error("Match each eligible month to its original enrollment premium, benchmark and advance credit.");
    }
    premium = premium.plus(month.enrolleePremium);
    benchmark = benchmark.plus(month.slcsp);
    advance = advance.plus(month.advancePremiumTaxCredit);
  }
  if (!premium.eq(original.annualPremium) || !benchmark.eq(original.annualBenchmark) || !advance.eq(original.annualAdvance)) throw new Error("Reconcile Form 1095-A line 33 columns A, B and C to all twelve statement months.");
}
