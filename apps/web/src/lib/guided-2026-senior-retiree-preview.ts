/** Spec: spec/federal/ordinary-single-senior-retiree-paper.yaml#provisional_guided_2026 */
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { figureOrdinarySeniorRetireeAmounts } from "@/engine/forms/ordinary-single-senior-retiree-amounts";
import { calculateSocialSecurityBenefitsWorksheet } from "@/engine/forms/social-security-benefits-worksheet";
import { TAX_CONSTANTS } from "@/models/constants";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed";
import type { TaxYearInput } from "@/models/inputs";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date";
import { d, roundDollar } from "@/utils/decimal";
import { parseGuidedCurrency } from "./guided-currency";
import type { GuidedPreviewMetrics } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { socialSecurityEntries, isStartedSocialSecurity } from "./guided-social-security-facts";
import { countUploadedDocuments, isGuidedSyntheticDocument } from "./workspace-status-copy";

const allowedSources = new Set(["taxpayer", "deductionElection", "standardDeductionFacts", "form1099R", "formSSA1099",
  "socialSecurityFacts", "schedule1A", "childTaxCredit"]);

function reference(value: string | undefined): string {
  return value?.trim().replace(/\s+/gu, " ").toLowerCase() ?? "";
}

function isSourceAmount(value: string | undefined): value is string {
  return typeof value === "string" && /^\d{1,12}(?:\.\d{1,2})?$/u.test(value);
}

export const provisionalRetirementDocumentHold = "Review the uploaded tax documents before viewing this provisional estimate.";

export function hasConflictingProvisionalRetirementDocuments(documents: readonly WorkspaceDocumentRecord[]): boolean {
  const originals = documents.filter(document => !isGuidedSyntheticDocument(document) && document.matchedFixtureId == null &&
    document.kind !== "training-scenario" && (document.taxYear == null || document.taxYear === 2026));
  return originals.some(document => document.taxYear == null || (document.kind !== "1099-r" && document.kind !== "ssa-1099")) ||
    countUploadedDocuments(originals.filter(document => document.kind === "1099-r")) > 1 ||
    countUploadedDocuments(originals.filter(document => document.kind === "ssa-1099")) > 1;
}

export function hasGuided2026SeniorRetireeIncome(state: GuidedFlowState): boolean {
  const { filingStatus, incomeTypes, lifeEvents } = state.segmentation;
  return state.taxYear === 2026 && TAX_CONSTANTS[2026] === undefined && filingStatus === "single" && incomeTypes.length === 2 &&
    incomeTypes.includes("retirement") && incomeTypes.includes("social-security") && lifeEvents.every(event => event === "additional-deductions");
}

export function tryGuided2026SeniorRetireePreview(state: GuidedFlowState, input: TaxYearInput): GuidedPreviewMetrics | null {
  const { taxpayer, standardDeductionFacts: standard, schedule1A } = input;
  if (!hasGuided2026SeniorRetireeIncome(state) || taxpayer.taxYear !== 2026 || input.deductionElection !== "standard" ||
      Object.entries(input).some(([key, value]) => !allowedSources.has(key) && value != null &&
        !(Array.isArray(value) && value.length === 0))) return null;

  const childFacts = input.childTaxCredit;
  if (childFacts?.bonaFidePuertoRicoResident || [childFacts?.puertoRicoExcludedIncome, childFacts?.form4563ExcludedIncome,
    childFacts?.possessionIncomeExclusion, childFacts?.nonTaxableCombatPayElection].some(amount => !d(amount).isZero())) return null;

  const facts = state.sectionData["personal-info"]?.standardDeductionFacts;
  const primary = taxpayer.primary;
  if (taxpayer.filingStatus !== "single" || taxpayer.spouse || taxpayer.dependents.length !== 0 ||
      state.sectionData["personal-info"]?.dependentCount !== "0" ||
      !isActualDate(primary.dateOfBirth) || primary.dateOfBirth > "1962-01-01" ||
      !/^\d{9}$/u.test(primary.ssn.replaceAll("-", "")) || primary.employmentValidSsnIssuedByDueDate !== true ||
      facts?.primaryDeceased !== false || facts.primaryDeathDate?.trim() || standard?.primaryDeathDate !== null ||
      standard.primaryBlind !== false || standard.primaryCanBeClaimedAsDependent !== false || standard.nonresidentAlien !== false ||
      standard.dualStatusAlien !== false || standard.shortTaxYear !== false || standard.residentJointElection === true) return null;

  const pensionEntries = state.sectionData["income-retirement"]?.entries;
  const benefitData = state.sectionData["income-social-security"];
  const benefitEntries = socialSecurityEntries(benefitData).filter(isStartedSocialSecurity);
  const pension = input.form1099R?.[0];
  const benefits = input.formSSA1099?.[0];
  const pensionOriginal = pensionEntries?.[0];
  const benefitsOriginal = benefitEntries[0];
  if (pensionEntries?.length !== 1 || input.form1099R?.length !== 1 || !pension || !pensionOriginal ||
      pensionOriginal.sourceFactsConfirmed !== true || pensionOriginal.taxableAmountConfirmed !== true ||
      pensionOriginal.additionalWorksheetRequired !== false || pensionOriginal.otherRetirementWorksheetRequired === true ||
      pensionOriginal.eligibleGovernmental457bPlan !== false || !d(pension.eligibleGovernmental457bTransferredFromQualifiedPlanTaxableAmount).isZero() ||
      pension.taxYear !== 2026 || pension.accountHolder !== "primary" || pension.distributionCode !== "7" || pension.iraSepSimple !== false ||
      pension.taxableAmountNotDetermined !== false || pension.trumpAccount !== false ||
      !isSourceAmount(pension.taxableAmount) || !isSourceAmount(pension.grossDistribution) || !isSourceAmount(pension.federalWithheld) ||
      !d(pension.taxableAmount).gt(0) || !d(pension.taxableAmount).eq(pension.grossDistribution) ||
      d(pension.federalWithheld).gt(pension.grossDistribution) ||
      [pension.employeeContributions, pension.capitalGainIncluded, pension.retiredPublicSafetyOfficerInsurancePremiums,
        pension.excessContributionEarnings].some(amount => !d(amount).isZero()) ||
      pension.qcdSource || pension.qualifiedLumpSumReporting || pension.simplifiedMethodCostInPlan !== undefined ||
      pension.militaryPensionOrSurvivorBenefit || pension.qualifiedJointSurvivorAnnuity) return null;

  if (benefitEntries.length !== 1 || input.formSSA1099?.length !== 1 || !benefits || !benefitData ||
      benefitsOriginal.sourceFactsConfirmed !== true || benefitsOriginal.sourceType !== "ssa-1099" ||
      benefitsOriginal.priorYearBenefits !== false || !parseGuidedCurrency(benefitsOriginal.benefitsRepaid).isZero() ||
      benefitsOriginal.sourceTaxYear !== "2026" || benefitsOriginal.beneficiaryRole !== "primary" ||
      reference(benefits.recipient) !== reference(`${primary.firstName} ${primary.lastName}`) ||
      !isSourceAmount(benefits.netBenefits) || !isSourceAmount(benefits.federalWithheld) ||
      !d(benefits.netBenefits).gt(0) || d(benefits.federalWithheld).gt(benefits.netBenefits) ||
      benefitData.residentTreatmentConfirmed !== true || input.socialSecurityFacts?.sourceFactsConfirmed !== true ||
      !d(input.socialSecurityFacts.puertoRicoIncomeExclusion).isZero() ||
      !d(input.socialSecurityFacts.americanSamoaIncomeExclusion).isZero()) return null;

  if (schedule1A?.sourceTaxYear !== 2026 || schedule1A.sourceFactsConfirmed !== true || schedule1A.allSourcesIncluded !== true ||
      schedule1A.primarySsnEligible !== true || schedule1A.seniorOwners.length !== 1 || schedule1A.seniorOwners[0] !== "primary" ||
      schedule1A.employeeTips.length || schedule1A.businessTips.length || schedule1A.overtime.length || schedule1A.vehicleLoans.length ||
      !d(schedule1A.excludedPuertoRicoIncome).isZero() || !d(schedule1A.form4563Exclusion).isZero()) return null;

  const references = [pension.accountReference, benefitsOriginal.accountReference, schedule1A.sourceReference].map(reference);
  if (references.includes("") || new Set(references).size !== references.length) return null;

  const observedThrough = benefitData.ordinary2026ObservedThrough;
  if (!observedThrough || !isActualDate(observedThrough) || !observedThrough.startsWith("2026-") || observedThrough > currentLocalCivilDate()) {
    throw new Error("Enter the date through which you checked both actual retirement records in Social Security Benefits.");
  }
  const reportedPension = roundDollar(d(pension.taxableAmount));
  const worksheet = calculateSocialSecurityBenefitsWorksheet({ taxYear: 2026, filingStatus: "single",
    benefitsReceived: roundDollar(d(benefits.netBenefits)), otherIncome: reportedPension, taxExemptInterest: d(0) });
  const result = figureOrdinarySeniorRetireeAmounts({ taxpayer, constants: FEDERAL_2026_CONSTANTS, standardDeductionFacts: standard,
    schedule1A, reportedPension, worksheetTaxableBenefits: worksheet.taxableBenefits,
    pensionWithholding: pension.federalWithheld, benefitsWithholding: benefits.federalWithheld });
  return { provisionalFederal: { observedThrough }, totalIncome: result.agi.toFixed(), agi: result.agi.toFixed(),
    taxableIncome: result.taxable.toFixed(), totalTax: result.tax.toFixed(), totalPayments: result.withholding.toFixed(),
    refund: result.refund.toFixed(), amountOwed: result.due.toFixed(), state: null };
}
