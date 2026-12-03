/** Spec: spec/federal/ordinary-social-security-only-2026-preview.yaml */
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { calculateOrdinarySocialSecurityOnly2026Preview } from "@/engine/forms/ordinary-social-security-only-2026-preview";
import { TAX_CONSTANTS } from "@/models/constants";
import type { TaxYearInput } from "@/models/inputs";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { d } from "@/utils/decimal";
import { parseGuidedCurrency } from "./guided-currency";
import type { GuidedPreviewMetrics } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { hasEnteredAmount } from "./guided-required-facts";
import { isStartedSocialSecurity, socialSecurityEntries } from "./guided-social-security-facts";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";

const allowedSources = new Set(["taxpayer", "deductionElection", "standardDeductionFacts", "formSSA1099", "socialSecurityFacts", "childTaxCredit", "schedule1A"]);
const owners = ["primary", "spouse"] as const;
const normalize = (value: string) => value.trim().replace(/\s+/gu, " ").toLowerCase();
const actualMoney = (amount: string | undefined) => hasEnteredAmount(amount) ? parseGuidedCurrency(amount).toFixed() : undefined;

export function hasGuided2026SocialSecurityOnlyIncome(state: GuidedFlowState): boolean {
  const { filingStatus, incomeTypes, lifeEvents } = state.segmentation;
  return state.taxYear === 2026 && TAX_CONSTANTS[2026] === undefined && (filingStatus === "single" || filingStatus === "mfj") &&
    incomeTypes.length === 1 && incomeTypes[0] === "social-security" && lifeEvents.every(event => event === "additional-deductions");
}

export function hasConflictingSocialSecurityOnlyDocuments(state: GuidedFlowState, documents: readonly WorkspaceDocumentRecord[]): boolean {
  const expected = new Set(socialSecurityEntries(state.sectionData["income-social-security"]).filter(isStartedSocialSecurity)
    .map(entry => normalize(entry.accountReference ?? "")).filter(Boolean));
  const seen = new Set<string>();
  for (const document of documents) {
    if (isGuidedSyntheticDocument(document) || document.matchedFixtureId != null || document.kind === "training-scenario" ||
        (document.taxYear != null && document.taxYear !== 2026)) continue;
    const filename = normalize(document.name);
    if (document.kind !== "ssa-1099" || document.taxYear !== 2026 || !expected.has(filename) || seen.has(filename)) return true;
    seen.add(filename);
  }
  return false;
}

export function tryGuided2026SocialSecurityOnlyPreview(state: GuidedFlowState, input: TaxYearInput): GuidedPreviewMetrics | null {
  if (!hasGuided2026SocialSecurityOnlyIncome(state) || input.taxpayer.taxYear !== 2026 || input.deductionElection !== "standard" ||
      Object.entries(input).some(([key, value]) => !allowedSources.has(key) && value != null && !(Array.isArray(value) && !value.length))) return null;
  const child = input.childTaxCredit;
  const schedule = input.schedule1A;
  const benefit = state.sectionData["income-social-security"];
  const coverage = benefit?.ssaOnly2026;
  if (child?.bonaFidePuertoRicoResident || [child?.puertoRicoExcludedIncome, child?.form4563ExcludedIncome,
    child?.possessionIncomeExclusion, child?.nonTaxableCombatPayElection].some(value => !d(value).isZero()) ||
      (schedule && (schedule.employeeTips.length || schedule.businessTips.length || schedule.overtime.length || schedule.vehicleLoans.length ||
        !d(schedule.excludedPuertoRicoIncome).isZero() || !d(schedule.form4563Exclusion).isZero())) ||
      benefit?.residentTreatmentConfirmed !== true || input.socialSecurityFacts?.sourceFactsConfirmed !== true ||
      !d(input.socialSecurityFacts.puertoRicoIncomeExclusion).isZero() || !d(input.socialSecurityFacts.americanSamoaIncomeExclusion).isZero() ||
      benefit.lumpSumMethod || benefit.earlierYears?.length || hasEnteredAmount(benefit.currentYearExclusionsAdjustments)) return null;
  const entries = socialSecurityEntries(benefit).filter(isStartedSocialSecurity);
  if (!entries.length || entries.length !== input.formSSA1099?.length || entries.some(entry => entry.sourceType !== "ssa-1099" ||
    (hasEnteredAmount(entry.priorYearBenefitsAmount) && !parseGuidedCurrency(entry.priorYearBenefitsAmount).isZero()))) return null;
  if (!coverage?.observedThrough || !coverage.scope || coverage.onlySocialSecurityConfirmed !== true) {
    throw new Error("In Social Security Benefits, confirm your only income and enter the date and period covered by your records.");
  }
  const sources: unknown[] = entries.map(entry => ({ kind: entry.sourceType, owner: entry.beneficiaryRole,
    sourceTaxYear: entry.sourceTaxYear === "2026" ? 2026 : undefined, accountReference: entry.accountReference,
    recipient: entry.recipient, beneficiaryTaxIdLast4: entry.beneficiaryTaxIdLast4, benefitsPaid: actualMoney(entry.benefitsPaid),
    benefitsRepaid: actualMoney(entry.benefitsRepaid), netBenefits: actualMoney(entry.netBenefits), federalWithheld: actualMoney(entry.federalWithheld),
    earlierYearBenefits: entry.priorYearBenefits, sourceFactsConfirmed: entry.sourceFactsConfirmed }));
  if (state.segmentation.filingStatus === "mfj") {
    for (const owner of owners) {
      const confirmed = coverage.noBenefits?.[owner] === true;
      if (confirmed) sources.push({ kind: "no-benefits", owner, confirmed });
    }
  }
  let result: ReturnType<typeof calculateOrdinarySocialSecurityOnly2026Preview>;
  try {
    result = calculateOrdinarySocialSecurityOnly2026Preview({ taxpayer: input.taxpayer, standardDeductionFacts: input.standardDeductionFacts,
      onlySocialSecurityAndStandardDeductionConfirmed: coverage.onlySocialSecurityConfirmed, sources,
      scope: coverage.scope, observedThrough: coverage.observedThrough, asOfDate: currentLocalCivilDate() });
  } catch {
    throw new Error("Review the actual beneficiary, Social Security boxes and withholding for each taxpayer, and reconfirm the period covered.");
  }
  const amount = result.amounts;
  return { provisionalFederal: { observedThrough: result.observedThrough, socialSecurityOnly: {
      scope: result.scope, filingReview: result.filingReview, exactWithholding: amount.exactWithholding.toFixed(2),
    } }, totalIncome: amount.totalIncome.toFixed(), agi: amount.agi.toFixed(), taxableIncome: amount.taxableIncome.toFixed(),
    totalTax: amount.tax.toFixed(), totalPayments: amount.withholding.toFixed(), refund: amount.refund.toFixed(),
    amountOwed: amount.balanceDue.toFixed(), state: null };
}
