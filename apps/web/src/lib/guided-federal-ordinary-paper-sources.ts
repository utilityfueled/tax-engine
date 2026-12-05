import type { MarketplaceOriginal2026 } from "./federal-marketplace-statement-original";
import type { StudentLoanOriginal2026 } from "./federal-student-loan-original";
import { marketplaceRecords, type MarketplacePaperDraft } from "@/models/ordinary-marketplace-paper";
import { calculateOrdinaryMarketplaceReturn, digestOrdinaryMarketplaceSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedEducationPaper, readGuidedEducationPaper } from "./guided-llc-paper";
import type { TuitionDraft } from "@/models/ordinary-lifetime-learning";
import type { GuidedTuitionBox5Remainder } from "./guided-joint-aotc-original";
import { calculateOrdinaryEducationReturn, digestOrdinaryLlcSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { isCanonicalHostedDocumentId } from "./hosted-document-identity";
import { EmployerHsaFacts, type PersonalHsaDepositDraft } from "@/engine/forms/ordinary-employer-hsa";
import { calculateOrdinaryW2WithEmployerHsa, digestOrdinaryEmployerHsaSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedEmployerPension, readGuidedEmployerPension, type GuidedEmployerPension } from "./guided-employer-pension";
import { digestOrdinaryEmployerPensionSources, calculateOrdinaryW2WithEmployerPension } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import type { OrdinaryWithholdingReviewDraft } from "@/engine/forms/ordinary-w2-withholding-safe-harbor";
import { canSelectHomeownerOriginal, hasGuidedHomeowner, readGuidedHomeowner, readHomeownerOriginalAttachment, type GuidedHomeownerEvidence } from "./guided-homeowner-paper";
import { calculateOrdinaryW2WithHomeowner, digestOrdinaryHomeownerSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedOrdinaryCashGift, readGuidedOrdinaryCashGift, type GuidedCashGiftEvidence } from "./guided-ordinary-cash-gift";
import { calculateOrdinaryW2WithCashGift, digestOrdinaryCashGiftSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {hasGuidedRetirementBenefits, readRetirementBenefit, type GuidedRetirementEvidence} from "./guided-retirement-benefits";
import {calculateOrdinaryW2WithRetirementBenefits, digestOrdinaryRetirementSources} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { SideBusinessProof, SideBusinessRecords } from "@/engine/forms/ordinary-w2-side-business";
import { calculateOrdinaryW2WithSideBusiness, digestOrdinarySideBusinessSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import type { z } from "zod";
import { DependentStudentEvidence } from "@/engine/forms/ordinary-dependent-student";
import { hasGuidedDependentStudentFacts, type GuidedDependentStudentDraft } from "./guided-dependent-student";
import { readSingleWageMinimumTax, type GuidedMinimumTaxDraft } from "./guided-w2-minimum-tax";
import { CapitalDistributionExceptionSchema } from "@/models/ordinary-qualified-dividend";
import { hasGuidedCoveredStockSale, readCoveredStockSale, type CoveredStockSaleDraft } from "./guided-covered-stock-sale";
import { calculateOrdinaryW2WithStockSale, digestCoveredStockSaleSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedQualifiedDividendPaperFacts, hasJointQualifiedDividendPaperFacts, readJointQualifiedDividendPaperSource, readQualifiedDividendPaperSource, separateDividendPaperSourceDigest } from "./guided-qualified-dividend-paper";
import { calculateOrdinaryW2WithQualifiedDividends, digestQualifiedDividendSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { BankCdPenaltyReportingSchema, BankInterestCopyBSchema, DomesticScheduleBAnswersSchema, TreasuryInterestReportingSchema, bankStatementPayerCount, exceedsScheduleBIncomeThreshold, taxableStatementInterest } from "@/models/ordinary-bank-interest";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { hasJointBankInterestPaperFacts, hasGuidedBankInterestPaperFacts, hasGuidedCombinedInvestmentPaperFacts, readBankInterestPaperSource } from "./guided-bank-interest-paper";
import { hasGuidedUnemploymentPaperFacts, readUnemploymentPaperSource } from "./guided-unemployment-paper";
import { ordinaryPlanPayrollFields } from "@/engine/forms/ordinary-w2-traditional-401k";
import { canConfirmJointEmployeePlans, readTraditional401kPlan, type GuidedTraditional401kDraft, type GuidedTwoTraditional401kPlansDraft } from "./guided-traditional-401k-paper";
import { hasGuidedSeniorPaperFacts, readGuidedSeniorProof, type GuidedSeniorEvidenceDraft } from "./guided-senior-paper";
import { calculateOrdinaryW2WithSeniorDeduction, digestOrdinarySeniorSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedOvertimePaperFacts, readGuidedOvertimeProof, type GuidedOvertimePayrollDraft } from "./guided-overtime-paper";
import { calculateOrdinaryW2WithOvertime, digestOrdinaryOvertimeSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedChildlessEicPaperFacts, readGuidedChildlessEicPaperSources, type GuidedChildlessEicPaperDraft } from "./guided-childless-eic-paper";
import { calculateOrdinaryW2WithChildlessEic, digestOrdinaryChildlessEicSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedSaverCreditPaperFacts, type GuidedOrdinarySaverCreditDraft } from "./guided-single-w2-saver-credit";
import { calculateOrdinaryW2Form1040WithSaverCredit } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import Decimal from "decimal.js";
import { calculateOrdinaryW2WithStudentLoan, digestOrdinaryStudentLoanSources, calculateOrdinaryW2Form1040, calculateOrdinaryW2WithUnemployment, digestOrdinaryUnemploymentSources, calculateOrdinaryW2WithBankInterest, digestBankInterestForm1040Sources, calculateOrdinaryW2Form1040WithEducatorExpense, digestOrdinaryW2EducatorForm1040Sources, digestOrdinaryW2Form1040Sources, type OrdinaryW2Form1040Sources, type OrdinaryW2Form1040Workpaper } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { TaxpayerSchema, W2Schema } from "@/models/inputs";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { workspaceMatchesOrdinaryW2Original, workspaceMatchesHomeownerOriginals } from "./ordinary-w2-workspace-original";
import { hasGuidedEmployerHsa } from "./guided-employer-hsa-original";
import { parseGuidedCurrency } from "./guided-currency";
import { buildDependents, buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { guidedSourceValuesSnapshot } from "./guided-source-confirmation";
import { withoutPrivateShortAccountingPeriod } from "./guided-standard-deduction-facts";
import { combineGivenNameWithMiddleInitial, hasTaxId, isActualBirthDate, normalizeMiddleInitial } from "./guided-taxpayer-identity";
import { isStartedW2, w2FactErrors, W2_SOURCE_BOX12_FIELDS } from "./guided-w2-facts";

export { hasGuidedEmployerHsa };

export type FederalOrdinaryW2CopyBDelivery = "uploaded-original" | "separate-paper";

export interface GuidedFederalOrdinaryPaperDraft {
  seniorRetiree?: import("./guided-single-senior-retiree").GuidedSeniorRetireeDraft;
  socialSecurityOnly?: import("./saved-social-security-only-paper").GuidedSocialSecurityOnlyPaperDraft;
  copyBDelivery: FederalOrdinaryW2CopyBDelivery | "";
  paperStatutoryEmployee?: boolean | null;
  copyBDocumentId: string;
  sourceReference: string;
  employeeFirstName: string;
  employeeMiddleInitial: string;
  employeeLastName: string;
  employeeSsn: string;
  copyBConfirmed: boolean | null;
  occupation: string;
  usMainHomeMoreThanHalfYear: boolean | null;
  workAuthorizedAtFiling: boolean | null;
  digitalAssetAnswer: boolean | null;
  presidentialElectionFund: boolean | null;
  thirdPartyDesignee: boolean | null;
  ipPinAssigned: boolean | null;
  ipPinAtPrint?: boolean;
  selfPrepared: boolean | null;
  ordinaryReturnConfirmed: boolean | null;
  hasQualifyingEicChild?: boolean | null;
  blindnessEvidence?: "total" | "statement-kept";
  withholdingReview?: OrdinaryWithholdingReviewDraft;
  governmentReturnConfirmed?: boolean | null;
  traditional401k?: GuidedTraditional401kDraft;
  twoTraditional401kPlans?: GuidedTwoTraditional401kPlansDraft;
  minimumTax?: GuidedMinimumTaxDraft;
  dependentStudent?: GuidedDependentStudentDraft;
  seniorEvidence?: GuidedSeniorEvidenceDraft;
  overtimePayroll?: GuidedOvertimePayrollDraft;
  childlessEic?: GuidedChildlessEicPaperDraft;
  marketplacePaper?: MarketplacePaperDraft;
  marketplaceAttachment?: MarketplaceOriginal2026;
  tuition?: TuitionDraft;
  tuitionCopyDocumentId?: string;
  tuitionPrintedBox5?: string;
  tuitionBox5Remainder?: GuidedTuitionBox5Remainder;
  tuitionAttachment?: FederalOrdinaryW2Attachment;
  saverCredit?: GuidedOrdinarySaverCreditDraft;
  noOtherItemsExceptSaverCreditConfirmed?: boolean | null;
  household?: import("./guided-head-household-child").HeadHouseholdDraft;
  jointWages?: import("./guided-joint-wage-paper").JointWageDraft;
  secondW2?: GuidedW2OriginalDraft;
  twoEmployersConfirmed?: boolean | null;
  pension?: GuidedEmployerPension;
  homeowner?: GuidedHomeownerEvidence;
  homeownerCopyDocumentId?: string;
  homeownerAttachment?: FederalOrdinaryW2Attachment;
  cashGift?: GuidedCashGiftEvidence;
  socialSecurity?: GuidedRetirementEvidence;
  capitalDistributionException?: {
    capitalRecordsReference?: string;
    statementRecipientLastFour?: string;
    onlyGainFromThisDomesticFundConfirmed?: boolean | null;
    noCapitalLossOrCarryoverConfirmed?: boolean | null;
    noQofDeferralConfirmed?: boolean | null;
  };
  coveredStockSale?: CoveredStockSaleDraft;
  dividendStatementReference?: string;
  dividendWithholdingRecipientLastFour?: string;
  dividendSeparatePaper?: { sourceSha256: string; confirmed: boolean } | null;
  dividendHoldingConfirmed?: boolean | null;
  combinedFundBankRecipientLastFour?: string;
  combinedInvestmentReturnConfirmed?: boolean | null;
  dividendReturnConfirmed?: boolean | null;
  bankStatementReference?: string;
  bankWithholdingRecipientLastFour?: string;
  ssaCopyDocumentId?: string;
  ssaAttachment?: FederalOrdinaryW2Attachment;
  governmentCopyDocumentId?: string;
  governmentAttachment?: FederalOrdinaryW2Attachment;
  dividendCopyDocumentId?: string;
  dividendAttachment?: FederalOrdinaryW2Attachment;
  coveredStockSaleCopyDocumentId?: string;
  coveredStockSaleAttachment?: FederalOrdinaryW2Attachment;
  bankCopyDocumentId?: string;
  bankAttachment?: FederalOrdinaryW2Attachment;
  secondBankStatementReference?: string;
  twoBankStatementsConfirmed?: boolean | null;
  cdPenalty?: { recipientTinLastFour?: string; bankTimeDepositConfirmed?: boolean | null };
  treasuryInterest?: {
    reportingHistoryReference?: string; recipientTinLastFour?: string;
    noPreviouslyReportedInterest?: boolean | null; entireBox3TaxableThisYear?: boolean | null;
  };
  bankInterestReturnConfirmed?: boolean | null;
  noScheduleBTriggersConfirmed?: boolean | null;
  sideBusiness?: Partial<Record<keyof z.input<typeof SideBusinessProof>,string | boolean | null>>;
  personalHsaDeposit?: PersonalHsaDepositDraft;
  hsaReturnConfirmed?: boolean | null;
  studentLoanReturnConfirmed?: boolean | null;
  studentLoanAttachment?: StudentLoanOriginal2026;
  educatorWorksheetReference?: string;
  educatorReturnConfirmed?: boolean | null;
  attachment?: FederalOrdinaryW2Attachment;
  confirmation?: string;
}

export type GuidedW2OriginalDraft = Pick<GuidedFederalOrdinaryPaperDraft,
  "copyBDelivery" | "copyBDocumentId" | "sourceReference" | "employeeFirstName" | "employeeMiddleInitial"
  | "employeeLastName" | "employeeSsn" | "copyBConfirmed" | "paperStatutoryEmployee" | "attachment">;

export interface FederalOrdinaryW2Attachment {
  documentId: string;
  sha256: string;
}

export function emptyGuidedFederalOrdinaryPaperDraft(): GuidedFederalOrdinaryPaperDraft {
  return {
    copyBDelivery: "", copyBDocumentId: "", sourceReference: "",
    employeeFirstName: "", employeeMiddleInitial: "", employeeLastName: "", employeeSsn: "", copyBConfirmed: null,
    occupation: "", usMainHomeMoreThanHalfYear: null, workAuthorizedAtFiling: null, digitalAssetAnswer: null,
    presidentialElectionFund: null, thirdPartyDesignee: null, ipPinAssigned: null, selfPrepared: null, ordinaryReturnConfirmed: null,
  };
}

const domesticStates = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));
const ordinaryInputKeys = new Set([
  "taxpayer", "w2s", "standardDeductionFacts", "deductionElection", "eic", "childTaxCredit",
  "stateResidency", "pennsylvania", "ohioResidency", "ohioSchoolDistrict", "stateTaxAdjustments",
]);
const specialBoxes = [
  "socialSecurityTips", "allocatedTips", "box10DependentCareBenefits", ...W2_SOURCE_BOX12_FIELDS,
  "box12CodeP", "box12CodeQ", "box12CodeTP", "box12CodeTT",
] as const;
const payrollAmounts = ["wages", "federalWithheld", "socialSecurityWages", "socialSecurityWithheld", "medicareWages", "medicareWithheld"] as const;

export function meaningful(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(meaningful);
  if (value == null || value === false || value === "") return false;
  if (typeof value === "object") return Object.values(value).some(meaningful);
  if (typeof value === "number") return value !== 0;
  return typeof value !== "string" || !/^[+-]?0+(?:\.0+)?$/.test(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/gu, " ") : "";
}

function sameName(left: string, right: string): boolean {
  return left.normalize("NFKC").toUpperCase() === right.normalize("NFKC").toUpperCase();
}

export function hasGuidedSideBusinessPaperFacts(state: GuidedFlowState) {
  const types = state.segmentation.incomeTypes;
  return state.segmentation.filingStatus === "single" && !state.segmentation.lifeEvents.length && types.length === 2 &&
    types.includes("w2-wages") && types.includes("self-employment");
}

export function canCollectGuidedFederalOrdinaryPaperSources(state: GuidedFlowState): boolean {
  if (hasJointQualifiedDividendPaperFacts(state)) return true;
  if (hasJointBankInterestPaperFacts(state)) return state.taxYear === 2025 || state.taxYear === 2026;
  return (state.taxYear === 2025 || state.taxYear === 2026) && (state.segmentation.filingStatus === "single"
    || (["mfj","hoh"].includes(state.segmentation.filingStatus ?? "") && state.segmentation.incomeTypes.length === 1 && !state.segmentation.lifeEvents.length))
    && ((state.segmentation.incomeTypes.length === 1 && state.segmentation.incomeTypes[0] === "w2-wages")
      || hasGuidedEmployerPension(state) || hasGuidedRetirementBenefits(state) || hasGuidedSideBusinessPaperFacts(state) || hasGuidedCoveredStockSale(state) || hasGuidedQualifiedDividendPaperFacts(state) || hasGuidedBankInterestPaperFacts(state) || hasGuidedUnemploymentPaperFacts(state));
}

export function guidedFederalOrdinaryMainHome(state: GuidedFlowState): boolean | null {
  const claimant = state.sectionData["personal-info"]?.eicClaimantEligibility;
  if (!claimant?.sourceFactsConfirmed || claimant.sourceTaxYear?.trim() !== String(state.taxYear)) return null;
  const answer = claimant.primaryChildless?.mainHomeInUnitedStatesMoreThanHalfYear;
  return typeof answer === "boolean" ? answer : null;
}

export function federalOrdinaryW2CopyBDocuments(workspace: ReturnWorkspaceRecord, year: number | null | undefined) {
  return workspace.documents.filter(document => !document.id.startsWith("guided:") && !document.matchedFixtureId
    && document.taxYear === year && document.kind === "w2"
    && (/\.pdf$/i.test(document.name) || (document.size > 0 && isCanonicalHostedDocumentId(document.id)
      && /^Document [1-9]\d*$/u.test(document.name))));
}

/** Reuses the browser's existing original-document reader, without any provider or server request. */
export async function inspectGuidedFederalOrdinaryW2Attachment(
  state: GuidedFlowState, workspace: ReturnWorkspaceRecord, cacheWorkspaceId: string | null, documentId: string,
): Promise<FederalOrdinaryW2Attachment> {
  if (!cacheWorkspaceId || !federalOrdinaryW2CopyBDocuments(workspace, state.taxYear).some(document => document.id === documentId)) {
    throw new Error("Select the original W-2 Copy B PDF for this tax year or keep the separate paper copy.");
  }
  const { readSingleW2CopyB } = await import("./verified-federal-w2-original");
  const file = await readSingleW2CopyB(state, cacheWorkspaceId, documentId);
  if (!file) throw new Error("The original Copy B PDF is missing from this browser. Reattach it or keep the separate paper copy.");
  return { documentId, sha256: bytesToHex(sha256(new Uint8Array(await file.arrayBuffer()))) };
}

function documentDelivery(draft: GuidedFederalOrdinaryPaperDraft) {
  if (draft.copyBDelivery === "separate-paper") {
    if (draft.copyBDocumentId || draft.attachment) throw new Error("Clear the selected PDF before choosing a separate paper Copy B.");
    if (draft.paperStatutoryEmployee !== false) {
      throw new Error("Check the statutory employee box in Box 13 of this W-2. A statutory employee reports these wages on Schedule C.");
    }
    return { copyBDelivery: "separate-paper" as const, paperStatutoryEmployee: false as const };
  }
  if (draft.copyBDelivery === "uploaded-original" && draft.copyBDocumentId.trim()
    && draft.attachment?.documentId === draft.copyBDocumentId && /^[a-f0-9]{64}$/.test(draft.attachment.sha256)) {
    return { copyBDelivery: "uploaded-original" as const, copyBDocumentId: draft.attachment.documentId,
      copyBDocumentSha256: draft.attachment.sha256 };
  }
  throw new Error("Select and check the original Copy B PDF, or choose the separate paper Copy B you will attach.");
}

export function hasGuidedStudentLoanPaperFacts(state: GuidedFlowState): boolean {
  return state.segmentation.lifeEvents.includes("student-loans") || Boolean(state.sectionData.adjustments?.studentLoanFacts);
}

export function hasGuidedEducatorPaperFacts(state: GuidedFlowState): boolean {
  return state.segmentation.lifeEvents.includes("educator-expenses")
    || Boolean(state.sectionData.adjustments?.educatorExpenseSources?.length);
}

function collect(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft, employerIndex?: 0 | 1, joint = false, headOfHousehold = false) {
  if (state.sectionData["state-return"]?.ohio2026SchoolSources?.bankObservation) {
    throw new Error("Enter the annual Form 1099-INT and remove the year-to-date Ohio savings observation before preparing federal paper copies.");
  }
  const taxYear = state.taxYear;
  if ((taxYear !== 2025 && taxYear !== 2026) || !canCollectGuidedFederalOrdinaryPaperSources(state) || (joint ? state.segmentation.filingStatus !== "mfj" : state.segmentation.filingStatus !== (headOfHousehold ? "hoh" : "single"))) {
    throw new Error("This paper source check supports a single filer with one ordinary W-2.");
  }
  const personal = state.sectionData["personal-info"];
  const homeownerMode = hasGuidedHomeowner(state);
  const studentClaim = hasGuidedDependentStudentFacts(state);
  if (!studentClaim && draft.dependentStudent) throw new Error("Reconcile the student records with About You.");
  const seniorClaim = hasGuidedSeniorPaperFacts(state);
  const standard = personal?.standardDeductionFacts;
  const family = (joint || headOfHousehold) && personal?.dependentCount === "1" || joint && personal?.dependentCount === "2";
  if (!personal || (!family && personal.dependentCount !== "0") || (personal.dependents?.length ?? 0) !== Number(personal.dependentCount)
    || (!family && taxYear === 2026 && personal.dependentCountConfirmedForYear !== 2026)
    || typeof standard?.primaryBlind !== "boolean" || standard.primaryCanBeClaimedAsDependent !== studentClaim
    || standard.primaryDeceased !== false || standard.nonresidentAlien !== false || standard.dualStatusAlien !== false
    || standard.shortTaxYear !== false || standard.primaryDeathDate?.trim()
    || !isActualBirthDate(personal.dateOfBirth, taxYear) || (personal.dateOfBirth <= `${taxYear - 64}-01-01`) !== seniorClaim
    || personal.dateOfBirth > `${taxYear - 18}-12-31` || state.sectionData.deductions?.method !== (homeownerMode ? "itemized" : "standard")) {
    throw new Error("Check About You and deductions for the taxpayer’s age, dependent status and standard deduction eligibility.");
  }
  const firstName = text(personal.firstName);
  const lastName = text(personal.lastName);
  const middleInitial = combineGivenNameWithMiddleInitial(firstName, personal.middleName).slice(firstName.length).trim();
  const ssn = text(personal.ssn).replaceAll("-", "");
  const street = text(personal.addressLine1);
  const apt = text(personal.addressLine2);
  const city = text(personal.city);
  const addressState = text(personal.state).toUpperCase();
  const zip = text(personal.zip);
  if (!firstName || !lastName || !hasTaxId(personal.ssn) || /^(?:666|9)|^\d{3}00|0000$|^000/.test(ssn)
    || !street || !city || !domesticStates.has(addressState)
    || !/^\d{5}(?:-\d{4})?$/.test(zip)) throw new Error("Complete your legal name, SSN and U.S. mailing address in About You.");

  const originals = state.sectionData["income-w2"]?.entries.filter(isStartedW2) ?? [];
  const expectedCount = headOfHousehold ? 1 : joint ? originals.length : employerIndex === undefined ? 1 : 2;
  const original = originals[employerIndex ?? 0];
  if (!original || (employerIndex === undefined && draft.secondW2) || originals.length !== expectedCount || original.sourceTaxYear?.trim() !== String(taxYear)
    || Object.keys(w2FactErrors(originals, joint ? "mfj" : headOfHousehold ? "hoh" : "single", taxYear)).length) {
    throw new Error("Review one original same-year W-2, including the federal boxes and any detected values, in W-2 Income.");
  }
  const input = buildTaxInputFromGuidedData(state);
  const marketplaceData = state.sectionData.credits?.premiumTaxCredit;
  const marketplace = (marketplaceData || draft.marketplacePaper) ? marketplaceRecords.parse({
    original: draft.marketplacePaper, sourceReference: marketplaceData?.sourceReference, policy: input?.form1095A?.[0], facts: input?.form8962,
  }) : undefined;
  if (marketplace && (!input || input.form1095A?.length !== 1 || joint || headOfHousehold || employerIndex !== undefined || seniorClaim || studentClaim ||
      personal.standardDeductionFacts?.primaryBlind || draft.blindnessEvidence || draft.traditional401k || draft.minimumTax || draft.childlessEic || draft.saverCredit ||
      Object.entries(input).some(([key, value]) => !["form1095A", "form8962"].includes(key) && !ordinaryInputKeys.has(key) && meaningful(value)))) {
    throw new Error("Confirm one W-2 and one full-year Marketplace policy as the only additional federal item.");
  }
  const tuition = hasGuidedEducationPaper(state) ? readGuidedEducationPaper(state, draft.tuition, draft.jointWages?.spouseMiddleInitial) : undefined;
  const jointEducationPayroll = employerIndex === 0 && originals.length === 1 ||
    taxYear === 2026 && employerIndex !== undefined && originals.length === 2;
  if ((draft.tuition && !tuition) || (tuition && (!input?.educationExpenses || headOfHousehold || (joint ? !jointEducationPayroll || !tuition.jointStudent : employerIndex !== undefined) ||
      Object.entries(input).some(([key, value]) => key !== "educationExpenses" && !ordinaryInputKeys.has(key) && meaningful(value)) ||
      seniorClaim || studentClaim || draft.traditional401k || draft.minimumTax || draft.childlessEic || draft.saverCredit))) {
    throw new Error("Confirm each original W-2 and the education credit as the only additional federal item.");
  }
  const pension = hasGuidedEmployerPension(state) ? readGuidedEmployerPension(state, draft.pension, input?.form1099R) : undefined;
  if ((draft.pension && !pension) || (pension && (employerIndex !== undefined || seniorClaim || studentClaim || draft.minimumTax || draft.traditional401k || draft.saverCredit || draft.childlessEic || draft.overtimePayroll))) {
    throw new Error("Review the single regular pension and W-2 originals separately from other retirement or credit claims.");
  }
  const homeowner = homeownerMode ? readGuidedHomeowner(state, draft.homeowner, input) : undefined;
  const originalHomeowner = readHomeownerOriginalAttachment(state, draft);
  if (draft.homeowner && !homeowner || homeowner && (employerIndex !== undefined || seniorClaim || studentClaim || draft.minimumTax ||
      draft.traditional401k || draft.saverCredit || draft.childlessEic || draft.cashGift || draft.overtimePayroll)) {
    throw new Error("Reconcile the home, borrower and W-2 for this itemized return.");
  }
  const cashGift = hasGuidedOrdinaryCashGift(state) ? readGuidedOrdinaryCashGift(state, draft.cashGift, input?.donations) : undefined;
  if (draft.cashGift && !cashGift || cashGift && (employerIndex !== undefined || seniorClaim || studentClaim || draft.minimumTax ||
      draft.traditional401k || draft.saverCredit || draft.childlessEic || draft.overtimePayroll)) {
    throw new Error("Reconcile the cash gift with the single wage return and its current deduction records.");
  }
  const dependentStudent = studentClaim ? DependentStudentEvidence.safeParse(draft.dependentStudent) : undefined;
  if (dependentStudent && (!dependentStudent.success || !input?.standardDeductionFacts?.dependentEarnedIncome ||
      input.eic?.primaryIsFullTimeStudent === false || input.eic?.claimantEligibility?.primaryQualifyingChildOfAnotherTaxpayer === false)) {
    throw new Error("Check the dependent earned-income worksheet, student status, and parental claim records.");
  }
  const businessMode = hasGuidedSideBusinessPaperFacts(state);
  const businessEntry = state.sectionData["income-self-employment"];
  const businessProof = businessMode ? SideBusinessProof.parse(draft.sideBusiness) : undefined;
  if (!businessMode && draft.sideBusiness) throw new Error("Reconcile business records with the selected income and filing status.");
  if (businessMode && (input?.form1099Nec?.length !== 1 || !input.scheduleC || businessEntry?.businessFacts?.incomeReconciled !== true ||
      businessEntry.businessFacts.expensesReconciled !== true || businessEntry.businessFacts.singleBusinessConfirmed !== true ||
      businessEntry.necEntries[0]?.stateTaxReporting !== "none" || !/^0+(?:\.0+)?$/.test(businessEntry.manualGrossReceipts))) {
    throw new Error("Reconcile the original 1099-NEC, cash ledger and expenses for one business.");
  }
  const business = businessMode && input?.scheduleC ? SideBusinessRecords.parse(JSON.parse(JSON.stringify({business:input.scheduleC,nec:input.form1099Nec[0]}))) : undefined;
  const hsaMode = hasGuidedEmployerHsa(state);
  if (!hsaMode && draft.personalHsaDeposit) throw new Error("Reconcile the personal HSA deposit with the selected HSA account.");
  const hsaAccounts = state.sectionData.adjustments?.hsaAccounts;
  const employerHsa = hsaMode && hsaAccounts?.length === 1 ? EmployerHsaFacts.parse({...hsaAccounts[0], ...(draft.personalHsaDeposit ? {personalDeposit: draft.personalHsaDeposit} : {})}) : undefined;
  if (hsaMode && (!employerHsa || !input?.form8889ByOwner?.primary || !input.form5329HsaByOwner?.primary ||
      draft.hsaReturnConfirmed !== true || state.segmentation.lifeEvents.some(event => event !== "hsa-contributions") ||
      state.segmentation.incomeTypes.length !== 1 || state.segmentation.incomeTypes[0] !== "w2-wages" ||
      joint || headOfHousehold || employerIndex !== undefined || seniorClaim || studentClaim || draft.minimumTax ||
      draft.traditional401k || draft.saverCredit || draft.overtimePayroll || draft.childlessEic)) {
    throw new Error("Confirm the W-2 payroll contribution, monthly HSA eligibility and the original HSA account activity.");
  }
  const studentLoan = hasGuidedStudentLoanPaperFacts(state);
  const loan = input?.form1098E?.length === 1 && input.studentLoanInterestFacts
    ? {facts: input.studentLoanInterestFacts, form: input.form1098E[0]} : undefined;
  if (studentLoan && (!loan || draft.studentLoanReturnConfirmed !== true || state.segmentation.incomeTypes.length !== 1
      || state.segmentation.filingStatus !== "single" || state.segmentation.lifeEvents.some(event => event !== "student-loans")
      || seniorClaim || studentClaim || employerIndex !== undefined || joint || headOfHousehold)) {
    throw new Error("Review one actual borrower statement, the student loan worksheet and the federal paper answers.");
  }
  const retirement = hasGuidedRetirementBenefits(state) ? readRetirementBenefit(state,draft.socialSecurity,input?.formSSA1099) : undefined;
  if (!retirement && draft.socialSecurity) throw new Error("Reconcile the benefit statement with the selected income.");
  const educator = hasGuidedEducatorPaperFacts(state);
  const stockMode = hasGuidedCoveredStockSale(state);
  if (draft.coveredStockSale && !stockMode) throw new Error("Reconcile the saved Form 1099-B answers with the selected income.");
  const stockSale = stockMode ? readCoveredStockSale(state, draft.coveredStockSale, taxYear, draft.sourceReference) : undefined;
  const stockCopy = draft.coveredStockSaleAttachment;
  if ((draft.coveredStockSaleCopyDocumentId || stockCopy) &&
      (taxYear !== 2026 || !stockSale || !stockCopy || draft.coveredStockSaleCopyDocumentId !== stockCopy.documentId ||
        stockCopy.documentId === draft.copyBDocumentId || !/^[a-f0-9]{64}$/u.test(stockCopy.sha256))) {
    throw new Error("Confirm the original Form 1099-B for this covered sale.");
  }
  if (stockSale && (input?.form1099B?.length !== 1 || input.form1099B[0].transactions.length !== 1 ||
      studentClaim || seniorClaim || employerIndex !== undefined || draft.minimumTax || draft.traditional401k ||
      hasGuidedQualifiedDividendPaperFacts(state))) {
    throw new Error("Check the other federal sources. This Schedule D return covers one W-2 and one covered stock sale.");
  }
  const combinedInvestments = hasGuidedCombinedInvestmentPaperFacts(state);
  const jointDividend = joint && hasJointQualifiedDividendPaperFacts(state)
    ? readJointQualifiedDividendPaperSource(state, draft, input?.form1099Div) : undefined;
  const dividend = !joint && hasGuidedQualifiedDividendPaperFacts(state)
    ? readQualifiedDividendPaperSource(state, draft, input?.form1099Div, taxYear, combinedInvestments) : undefined;
  const hasFundGain = dividend && new Decimal(dividend.totalCapitalGainDistributions).gt(0);
  const combinedEstimateOriginals = taxYear === 2026 && combinedInvestments && !hasFundGain;
  const combinedBankRecipientRequired = combinedInvestments && (hasFundGain || new Decimal(input?.form1099Int?.[0]?.federalWithheld ?? 0).gt(0));
  if (Boolean(draft.capitalDistributionException) !== Boolean(hasFundGain)
      || (hasFundGain && taxYear === 2026 && state.sectionData.review?.qof2026Disclosure !== false)
      || (!combinedBankRecipientRequired && draft.combinedFundBankRecipientLastFour?.trim())) {
    throw new Error("Reconcile the capital gain distribution and your capital records with the annual return.");
  }
  const capitalDistributionException = hasFundGain ? CapitalDistributionExceptionSchema.parse(draft.capitalDistributionException) : undefined;
  const bankInterest = combinedInvestments || hasGuidedBankInterestPaperFacts(state)
    ? readBankInterestPaperSource(state, draft, input?.form1099Int, taxYear) : undefined;
  const secondBankInterest = bankInterest && input?.form1099Int?.length === 2
    ? readBankInterestPaperSource(state, draft, input.form1099Int, taxYear, 1) : undefined;
  if (bankInterest && secondBankInterest && !bankStatementPayerCount(bankInterest, secondBankInterest)) {
    throw new Error("Match the payer name and EIN on each original. For two statements from one bank, enter different printed account endings in Interest income.");
  }
  const dividendSelected = Boolean(draft.dividendCopyDocumentId || draft.dividendAttachment);
  if (dividendSelected && (!(jointDividend || (dividend && (!combinedInvestments || combinedEstimateOriginals) && employerIndex === undefined)) || !draft.dividendCopyDocumentId
    || draft.dividendCopyDocumentId !== draft.dividendAttachment?.documentId || !/^[a-f0-9]{64}$/u.test(draft.dividendAttachment.sha256))) {
    throw new Error("Select and verify the original Form 1099-DIV for this dividend return.");
  }
  const ssaSelected = Boolean(draft.ssaCopyDocumentId || draft.ssaAttachment);
  if (ssaSelected && (!retirement || employerIndex !== undefined || !draft.ssaCopyDocumentId ||
    draft.ssaCopyDocumentId !== draft.ssaAttachment?.documentId || !/^[a-f0-9]{64}$/u.test(draft.ssaAttachment.sha256))) {
    throw new Error("Select and verify the original SSA-1099 for this retirement return.");
  }
  const singleBankSelected = employerIndex === undefined && Boolean(draft.bankCopyDocumentId || draft.bankAttachment);
  if (singleBankSelected && (secondBankInterest || (combinedInvestments && !combinedEstimateOriginals) || !BankInterestCopyBSchema.safeParse(bankInterest).success ||
      !draft.bankAttachment || draft.bankCopyDocumentId !== draft.bankAttachment.documentId || !draft.bankCopyDocumentId ||
      !/^[a-f0-9]{64}$/u.test(draft.bankAttachment.sha256))) {
    throw new Error("Select and verify the original bank Form 1099-INT for this single domestic interest return.");
  }
  const adjustment = input?.adjustments;
  const government = hasGuidedUnemploymentPaperFacts(state)
    ? readUnemploymentPaperSource(state, draft, input?.form1099G) : undefined;
  const governmentSelected = Boolean(draft.governmentCopyDocumentId || draft.governmentAttachment);
  if (governmentSelected && (!government || employerIndex !== undefined || !draft.governmentAttachment ||
    !draft.governmentCopyDocumentId || draft.governmentCopyDocumentId !== draft.governmentAttachment.documentId ||
    !/^[a-f0-9]{64}$/u.test(draft.governmentAttachment.sha256))) {
    throw new Error("Select and verify the original Form 1099-G for this unemployment return.");
  }
  const senior = seniorClaim ? readGuidedSeniorProof(input?.schedule1A, draft.seniorEvidence) : undefined;
  if (draft.seniorEvidence && !senior) throw new Error("Reconcile your senior deduction records with the current return.");
  const overtime = hasGuidedOvertimePaperFacts(state)
    ? readGuidedOvertimeProof(input?.schedule1A, taxYear, draft.sourceReference ?? "", draft.overtimePayroll) : undefined;
  if (draft.overtimePayroll && !overtime) throw new Error("Reconcile your overtime evidence with the current annual deduction worksheet.");
  const eic = hasGuidedChildlessEicPaperFacts(state) ? readGuidedChildlessEicPaperSources(input?.eic, draft.childlessEic) : undefined;
  if (draft.childlessEic && !eic) throw new Error("Review the saved EIC records against the current income and filing status.");
  const educatorSources = adjustment?.educatorExpenseSources;
  if (educator && (educatorSources?.length !== 1 || educatorSources[0].sourceFactsConfirmed !== true
      || educatorSources[0].accountHolder !== "primary" || educatorSources[0].taxYear !== taxYear
      || educatorSources[0].savingsBondReductionMethod || !text(draft.educatorWorksheetReference)
      || text(draft.educatorWorksheetReference) === text(draft.sourceReference) || draft.educatorReturnConfirmed !== true
      || Object.entries(adjustment ?? {}).some(([key, value]) => key !== "educatorExpenseSources" && meaningful(value)))) {
    throw new Error("Confirm one current educator worksheet, its original receipts and the other federal paper answers.");
  }
  const daycare = headOfHousehold && Boolean(draft.household?.daycare) || joint && Boolean(draft.jointWages?.daycare);
  const employeeDaycare = headOfHousehold && daycare && input?.dependentCare?.receivedBenefits === true && Boolean(input.dependentCareBenefits);
  if (!input || input.w2s?.length !== expectedCount || Object.entries(input).some(([key, value]) =>
      !ordinaryInputKeys.has(key) && !(marketplace && (key === "form1095A" || key === "form8962")) && !(tuition && key === "educationExpenses") && !(employerHsa && (key === "form8889ByOwner" || key === "form5329HsaByOwner")) && !(pension && key === "form1099R") && !(homeowner && ["scheduleA","form1098","mortgageInterestWorksheet"].includes(key)) && !(cashGift && key === "donations") && !(retirement && (key === "formSSA1099" || key === "socialSecurityFacts")) && !(businessMode && ["form1099Nec","scheduleC"].includes(key)) && !(studentLoan && (key === "form1098E" || key === "studentLoanInterestFacts")) && !((senior || overtime) && key === "schedule1A") && !(educator && key === "adjustments") && !((dividend || jointDividend) && (key === "form1099Div" || key === "scheduleBPartThree")) && !((bankInterest || joint && hasJointBankInterestPaperFacts(state)) && (key === "form1099Int" || key === "scheduleBPartThree"))
      && !(stockSale && key === "form1099B") && !(daycare && key === "dependentCare") && !(employeeDaycare && key === "dependentCareBenefits")
      && !(government && key === "form1099G") && meaningful(value))
    || Object.values(input.childTaxCredit ?? {}).some(meaningful)
    || Object.entries(input.eic ?? {}).some(([key, value]) => !["claimantEligibility", "primaryIsFullTimeStudent"].includes(key) && !((eic || headOfHousehold && draft.household?.refundableChild || joint && draft.jointWages?.refundableChild) && key === "disallowanceSources") && meaningful(value))) {
    throw new Error("Reconcile the guided federal sources. This path supports wages, withholding and the standard deduction only.");
  }
  const { stateLocalSources: _stateLocalSources, ...federalW2 } = input.w2s[employerIndex ?? 0];
  const record = W2Schema.parse({ ...federalW2, accountHolder: joint ? federalW2.accountHolder : "primary" });
  const minimumTax = readSingleWageMinimumTax(state, originals.length, record.wages, draft.minimumTax);
  const otherEmployer = employerIndex !== undefined && !joint && !headOfHousehold &&
    !ordinaryPlanPayrollFields.some(field => meaningful(record[field]));
  const jointPlans = draft.jointWages?.retirementPlans;
  if ((joint && draft.traditional401k) || (jointPlans && !canConfirmJointEmployeePlans(state))) {
    throw new Error("Review each spouse’s retirement records against the current joint wage-only return.");
  }
  const planDraft = joint && (record.accountHolder === "primary" || record.accountHolder === "spouse")
    ? jointPlans?.[record.accountHolder] : otherEmployer ? undefined : draft.traditional401k;
  const twoPlans = employerIndex !== undefined && !joint && !headOfHousehold && Boolean(draft.twoTraditional401kPlans);
  if (draft.twoTraditional401kPlans && !twoPlans) throw new Error("Review both plans in the two-employer wage return.");
  const traditional401k = twoPlans ? undefined : readTraditional401kPlan(state, originals.length, record, draft.sourceReference ?? "", planDraft);
  const eligibleCredit = Boolean(traditional401k) && hasGuidedSaverCreditPaperFacts(state);
  if (eligibleCredit && (!draft.saverCredit || draft.noOtherItemsExceptSaverCreditConfirmed !== true || input.eic?.primaryIsFullTimeStudent === true)) {
    throw new Error("Complete the retirement savings credit questions, including your student status and distribution records.");
  }
  if (!eligibleCredit && draft.saverCredit) throw new Error("Review the saved retirement savings credit details against the current wages and contributions.");
  // Spec: federal/guided-ordinary-w2-paper-sources.yaml#copy-b-separate-box-8.
  if (taxYear === 2026 && draft.copyBDelivery === "separate-paper") {
    if (record.allocatedTips === undefined) {
      throw new Error("Check Box 8 on your original W-2 Copy B. Enter 0 if the box is blank.");
    }
    if (!new Decimal(record.allocatedTips).isZero()) {
      throw new Error("Review the allocated tips in Box 8 with your tip records to determine what to report on Form 4137.");
    }
  }
  if (record.treasuryTippedOccupationCodes?.length || specialBoxes.some(key => !(employeeDaycare && key === "box10DependentCareBenefits") && !(employerHsa && key === "box12CodeW") && !(overtime && key === "box12CodeTT") && !(traditional401k && ordinaryPlanPayrollFields.some(field => field === key)) && !(twoPlans && key === "box12CodeD") && meaningful(record[key]))) {
    throw new Error("Use a separate return path for W-2 tips, benefits or other reportable payroll adjustments.");
  }
  if (record.employer.ein.replaceAll("-", "") === "000000000" || new Decimal(record.wages).lte(0)
    || payrollAmounts.some(key => parseGuidedCurrency(original[key]).decimalPlaces() > 2)) {
    throw new Error("Enter the actual employer EIN and original amounts in dollars and cents in W-2 Income.");
  }

  const employeeFirstName = text(draft.employeeFirstName);
  const employeeLastName = text(draft.employeeLastName);
  const employeeMiddleInitial = normalizeMiddleInitial(text(draft.employeeMiddleInitial));
  const employeeSsn = text(draft.employeeSsn).replaceAll("-", "");
  const sourceReference = text(draft.sourceReference);
  const recipient = joint && record.accountHolder === "spouse" ? personal.spouse : personal;
  const recipientMiddle = joint && record.accountHolder === "spouse" ? normalizeMiddleInitial(text(draft.jointWages?.spouseMiddleInitial)) : middleInitial;
  if (!recipient || !sourceReference || draft.copyBConfirmed !== true || !hasTaxId(draft.employeeSsn)
    || employeeSsn !== text(recipient.ssn).replaceAll("-", "") || !sameName(text(recipient.firstName), employeeFirstName) || !sameName(text(recipient.lastName), employeeLastName)
    || employeeMiddleInitial !== recipientMiddle) {
    throw new Error("Use employee Boxes a and e from the actual Copy B and check that they match the taxpayer before confirming.");
  }

  const delivery = documentDelivery(draft);
  const occupation = text(draft.occupation);
  const existingMainHome = guidedFederalOrdinaryMainHome(state);
  const usMainHomeMoreThanHalfYear = existingMainHome ?? draft.usMainHomeMoreThanHalfYear;
  const privatePinAtPrint = draft.ipPinAssigned === true && draft.ipPinAtPrint === true && !joint && !headOfHousehold
    && employerIndex === undefined && !traditional401k && !minimumTax && canChoosePrivatePrimaryIpPin(state);
  const ordinaryWageOnly = employerIndex === undefined && !tuition && !employerHsa && !pension && !homeowner
    && !cashGift && !retirement && !senior && !overtime && !eic && !eligibleCredit && !businessMode
    && !studentLoan && !educator && !bankInterest && !dividend && !stockSale && !government;
  const blindnessEvidence = draft.blindnessEvidence;
  if ((standard.primaryBlind && (!ordinaryWageOnly || seniorClaim || studentClaim || traditional401k || minimumTax
      || (blindnessEvidence !== "total" && blindnessEvidence !== "statement-kept")))
    || (!standard.primaryBlind && blindnessEvidence !== undefined)) {
    throw new Error("Confirm year-end blindness in About You and keep any required certified statement for this wage return.");
  }
  if (ordinaryWageOnly && draft.hasQualifyingEicChild !== false) {
    throw new Error(draft.hasQualifyingEicChild
      ? "Review the earned income credit with your qualifying child before preparing this return."
      : "Answer whether you have a qualifying child for the earned income credit.");
  }
  if (!occupation || typeof usMainHomeMoreThanHalfYear !== "boolean"
    || (existingMainHome !== null && draft.usMainHomeMoreThanHalfYear !== null && draft.usMainHomeMoreThanHalfYear !== existingMainHome)
    || (taxYear === 2026 && draft.workAuthorizedAtFiling !== true)
    || draft.digitalAssetAnswer !== false || typeof draft.presidentialElectionFund !== "boolean"
    || draft.thirdPartyDesignee !== false || (draft.ipPinAssigned !== false && !privatePinAtPrint) || draft.selfPrepared !== true || (ordinaryWageOnly && !marketplace && draft.ordinaryReturnConfirmed !== true)) {
    throw new Error("Answer each paper question. An IP PIN, a designee, a paid preparer, digital assets or different work status needs another path.");
  }

  return {
    ...(blindnessEvidence ? { blindnessEvidence } : {}),
    ...(dependentStudent?.success ? { dependentStudent: dependentStudent.data, dependentEarnedIncome: input.standardDeductionFacts!.dependentEarnedIncome } : {}),
    ...(marketplace ? { marketplace } : {}),
    ...(marketplace && taxYear === 2026 && draft.marketplaceAttachment ? { originalMarketplace: draft.marketplaceAttachment } : {}),
    ...(tuition ? { tuition } : {}),
    ...(senior ? { senior } : {}),
    ...(overtime ? { overtime } : {}),
    ...(retirement ? {retirement} : {}),
    ...(eic ? { eic } : {}),
    ...(pension ? { pension } : {}),
    ...(homeowner ? { homeowner } : {}),
    ...(originalHomeowner && { originalHomeowner }),
    ...(cashGift ? { cashGift } : {}),
    ...(government ? { government } : {}),
    ...(governmentSelected && draft.governmentAttachment ? { originalGovernmentCopy: draft.governmentAttachment } : {}),
    ...(traditional401k ? { traditional401k } : {}),
    ...(minimumTax ? { minimumTax } : {}),
    ...(eligibleCredit ? { saverCredit: draft.saverCredit } : {}),
    ...(stockSale ? { stockSale, ...(draft.coveredStockSale?.deductibleLossConfirmed === true ? { deductibleLossConfirmed: true as const } : {}) } : {}),
    ...(stockCopy && { originalCoveredStockSaleCopy: stockCopy }),
    ...(dividend ? { dividend } : {}),
    ...(jointDividend ? { jointDividend } : {}),
    ...(dividend && new Decimal(dividend.federalWithheld).gt(0) ? { dividendWithholdingRecipientLastFour: draft.dividendWithholdingRecipientLastFour } : {}),
    ...(capitalDistributionException ? {capitalDistributionException} : {}),
    ...(combinedBankRecipientRequired ? {combinedFundBankRecipientLastFour:draft.combinedFundBankRecipientLastFour} : {}),
    ...(bankInterest ? { bankInterest } : {}),
    ...(dividendSelected && draft.dividendAttachment ? {originalDividendCopy:draft.dividendAttachment} : {}),
    ...(ssaSelected && draft.ssaAttachment ? { originalSsa: draft.ssaAttachment } : {}),
    ...(singleBankSelected && draft.bankAttachment ? { originalBank: draft.bankAttachment } : {}),
    ...(secondBankInterest ? { secondBankInterest } : {}),
    ...(business && businessProof ? {sideBusiness:{records:business,proof:businessProof}} : {}),
    ...(employerHsa ? {employerHsa} : {}),
    ...(studentLoan && loan ? { studentLoan: loan } : {}),
    ...(educator && educatorSources?.length === 1 ? { educatorWorksheet: educatorSources[0] } : {}),
    taxYear, firstName, middleInitial, lastName, ssn, street, ...(apt ? { apt } : {}), city, state: addressState, zip,
    occupation, usMainHomeMoreThanHalfYear, ...(taxYear === 2026 ? { workAuthorizedAtFiling: true as const } : {}),
    digitalAssetAnswer: false as const, presidentialElectionFund: draft.presidentialElectionFund,
    thirdPartyDesignee: false as const, ipPinAssigned: draft.ipPinAssigned, ...(draft.ipPinAssigned && { ipPinAtPrint: true as const }), selfPrepared: true as const,
    originalW2: {
      ...delivery, sourceTaxYear: taxYear, sourceReference, copyBConfirmed: true as const,
      employeeFirstName, employeeMiddleInitial, employeeLastName, employeeSsn,
      originalEmployee: { firstName: combineGivenNameWithMiddleInitial(employeeFirstName, employeeMiddleInitial), lastName: employeeLastName, ssn: employeeSsn },
      employerEin: record.employer.ein.replaceAll("-", ""), employerName: record.employer.name,
      box1Wages: new Decimal(record.wages).toFixed(), box2FederalWithholding: new Decimal(record.federalWithheld).toFixed(),
      record,
    },
  } as const;
}

export type GuidedFederalOrdinaryPaperSources = ReturnType<typeof collect>;

function binding(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft, sources: GuidedFederalOrdinaryPaperSources) {
  const { confirmation: _confirmation, ...facts } = draft;
  const { "state-return": _stateReturn, ...federalSections } = state.sectionData;
  const retirement = federalSections["income-retirement"];
  if (sources.pension && retirement) {
    // Session replay resolves the legacy IRA-box flag to false on a confirmed annual original.
    federalSections["income-retirement"] = { ...retirement, entries: retirement.entries.map(entry => ({
      ...entry, requiresIraConfirmation: entry.requiresIraConfirmation ?? false,
    })) };
  }
  const snapshot = guidedSourceValuesSnapshot({ sources, facts, federalSections });
  return bytesToHex(sha256(new TextEncoder().encode(snapshot)));
}

function requireSeparateDividendCopy(state: GuidedFlowState, sources: GuidedFederalOrdinaryPaperSources,
  draft: GuidedFederalOrdinaryPaperDraft) {
  if (sources.dividend && new Decimal(sources.dividend.federalWithheld).gt(0) && !sources.originalDividendCopy
      && (draft.dividendSeparatePaper?.confirmed !== true ||
        draft.dividendSeparatePaper.sourceSha256 !== separateDividendPaperSourceDigest(state, draft))) {
    throw new Error("Confirm that you have the original Form 1099-DIV Copy B to attach, or select its uploaded PDF.");
  }
}

export function confirmGuidedFederalOrdinaryPaperDraft(
  state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft, attachment?: FederalOrdinaryW2Attachment, workspace?: ReturnWorkspaceRecord,
  mode: "paper" | "estimate" = "paper",
): GuidedFederalOrdinaryPaperDraft {
  const currentlyBlind = state.sectionData["personal-info"]?.standardDeductionFacts?.primaryBlind === true;
  const current = { ...draft, attachment, blindnessEvidence: currentlyBlind ? draft.blindnessEvidence : undefined };
  const sources = collect(state, current);
  requireSeparateDividendCopy(state, sources, current);
  if (sources.originalHomeowner && (mode !== "estimate" || !workspace) ||
      mode === "estimate" && sources.homeowner && workspace && !workspaceMatchesHomeownerOriginals(workspace, sources)) {
    throw new Error("Match the W-2 and any uploaded original Form 1098 in this workspace for the homeowner estimate.");
  }
  if (workspace && sources.government && !workspaceMatchesOrdinaryW2Original(workspace, sources, true)) {
    throw new Error("Match each uploaded document to the original W-2 or Form 1099-G.");
  }
  if (workspace && sources.dividend && !sources.bankInterest && !workspaceMatchesOrdinaryW2Original(workspace, sources, true)) {
    throw new Error("Match each uploaded document to its original W-2 or Form 1099-DIV.");
  }
  if (workspace && sources.dividend && sources.bankInterest && (sources.originalBank || sources.originalDividendCopy) &&
      !workspaceMatchesOrdinaryW2Original(workspace, sources, true)) {
    throw new Error("Match each uploaded document to its original W-2, Form 1099-INT or Form 1099-DIV.");
  }
  if (workspace && sources.retirement && !workspaceMatchesOrdinaryW2Original(workspace, sources)) throw new Error("Match each uploaded document to the original W-2 or SSA-1099.");
  if (workspace && sources.bankInterest && !sources.dividend && !workspaceMatchesOrdinaryW2Original(workspace, sources)) {
    throw new Error("Match each uploaded document to its original W-2 or bank statement before confirming.");
  }
  if (workspace && sources.stockSale && sources.taxYear === 2026 && !workspaceMatchesOrdinaryW2Original(workspace, sources)) {
    throw new Error("Match each uploaded document to its original W-2 or Form 1099-B before confirming.");
  }
  if (sources.marketplace) {
    if (workspace && !workspaceMatchesOrdinaryW2Original(workspace,sources)) throw new Error("Match the uploaded W-2 and separately held Marketplace original.");
    const candidate = marketplaceInputs(state,sources,sources.marketplace);
    calculateOrdinaryMarketplaceReturn(candidate.sources,candidate.workpaper,currentLocalCivilDate());
  } else if (sources.tuition) {
    const candidate = llcInputs(state, sources, sources.tuition);
    calculateOrdinaryEducationReturn(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  } else if (sources.employerHsa) {
    const candidate = employerHsaInputs(state,sources,sources.employerHsa);
    calculateOrdinaryW2WithEmployerHsa(candidate.sources,candidate.workpaper,currentLocalCivilDate());
  } else if (sources.pension) {
    const candidate = employerPensionInputs(state, sources, sources.pension);
    calculateOrdinaryW2WithEmployerPension(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  } else if (sources.homeowner) {
    const candidate = homeownerInputs(state, sources, sources.homeowner);
    calculateOrdinaryW2WithHomeowner(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  } else if (sources.cashGift) {
    const candidate = cashGiftInputs(state, sources, sources.cashGift);
    calculateOrdinaryW2WithCashGift(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  } else if (sources.retirement) {
    const candidate = retirementInputs(state,sources,sources.retirement);
    calculateOrdinaryW2WithRetirementBenefits(candidate.sources,candidate.workpaper,currentLocalCivilDate());
  } else if (sources.senior) {
    const candidate = seniorInputs(state, sources, sources.senior);
    calculateOrdinaryW2WithSeniorDeduction(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  } else if (sources.overtime) {
    const candidate = overtimeInputs(state, sources, sources.overtime);
    calculateOrdinaryW2WithOvertime(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  } else if (sources.eic) {
    const candidate = childlessEicInputs(state, sources, sources.eic);
    calculateOrdinaryW2WithChildlessEic(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  } else if (sources.saverCredit) {
    const candidate = saverInputs(state, sources, sources.saverCredit);
    calculateOrdinaryW2Form1040WithSaverCredit(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  } else if ((sources.traditional401k && !sources.bankInterest) || sources.dependentStudent) {
    const candidate = payrollInputs(state, sources);
    calculateOrdinaryW2Form1040(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  }
  if (sources.government) {
    const candidate = unemploymentInputs(state, sources, sources.government);
    calculateOrdinaryW2WithUnemployment(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  }
  if (sources.stockSale) {
    const candidate = stockSaleInputs(state, sources, sources.stockSale);
    calculateOrdinaryW2WithStockSale(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  }
  if (sources.dividend) {
    const candidate = dividendInputs(state, sources, sources.dividend, current.bankStatementReference);
    calculateOrdinaryW2WithQualifiedDividends(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  }
  if (sources.bankInterest && !sources.dividend) {
    const candidate = bankInputs(state, sources, current);
    calculateOrdinaryW2WithBankInterest(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  }
  if (sources.sideBusiness) {
    const candidate = sideBusinessInputs(state,sources,sources.sideBusiness);
    calculateOrdinaryW2WithSideBusiness(candidate.sources,candidate.workpaper,currentLocalCivilDate());
  }
  if (sources.studentLoan) {
    const candidate = studentLoanInputs(state, sources, sources.studentLoan);
    calculateOrdinaryW2WithStudentLoan(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  }
  if (sources.educatorWorksheet) {
    const candidate = educatorInputs(state, sources, current.educatorWorksheetReference);
    calculateOrdinaryW2Form1040WithEducatorExpense(candidate.sources, candidate.workpaper, currentLocalCivilDate());
  }
  return { ...current, confirmation: binding(state, current, sources) };
}

export function readConfirmedGuidedFederalPaperSources(state: GuidedFlowState | null | undefined): GuidedFederalOrdinaryPaperSources | null {
  const draft = state?.federalOrdinaryPaperDraft;
  if (!state || !draft?.confirmation) return null;
  try {
    const sources = collect(state, draft);
    if (sources.originalMarketplace && sources.originalMarketplace.identifierVerified !== true) return null;
    requireSeparateDividendCopy(state, sources, draft);
    return binding(state, draft, sources) === draft.confirmation ? sources : null;
  } catch {
    return null;
  }
}

function hasAdditionalFederalPaperFacts(state: GuidedFlowState) {
  return Boolean(state.sectionData.credits?.premiumTaxCredit) || hasGuidedEducationPaper(state) || hasGuidedEmployerHsa(state) || hasGuidedEmployerPension(state) || hasGuidedHomeowner(state) || hasGuidedOrdinaryCashGift(state) || hasGuidedRetirementBenefits(state) || hasGuidedSideBusinessPaperFacts(state) || hasGuidedStudentLoanPaperFacts(state) || hasGuidedSeniorPaperFacts(state) || hasGuidedOvertimePaperFacts(state) || hasGuidedEducatorPaperFacts(state) || hasGuidedCoveredStockSale(state) || hasGuidedQualifiedDividendPaperFacts(state) || hasGuidedBankInterestPaperFacts(state) || hasGuidedUnemploymentPaperFacts(state) || hasGuidedSaverCreditPaperFacts(state) || hasGuidedChildlessEicPaperFacts(state);
}

function hasSingleOrdinaryW2PaperFacts(state: GuidedFlowState): boolean {
  const wages = state.sectionData["income-w2"]?.entries.filter(isStartedW2);
  return state.segmentation.filingStatus === "single" && wages?.length === 1 && !hasAdditionalFederalPaperFacts(state)
    && !hasGuidedDependentStudentFacts(state) && !state.federalOrdinaryPaperDraft?.traditional401k && !state.federalOrdinaryPaperDraft?.minimumTax;
}

export function canChoosePrivatePrimaryIpPin(state: GuidedFlowState): boolean {
  return hasSingleOrdinaryW2PaperFacts(state);
}

export const ordinaryW2OriginalHold = "Restore the confirmed original W-2 Copy B in this browser or confirm the current statement again.";

export function confirmedOrdinaryW2EstimateOriginal(state: GuidedFlowState) {
  const draft = state.federalOrdinaryPaperDraft;
  return state.taxYear === 2026 && draft?.confirmation && draft.copyBDelivery === "uploaded-original" &&
    (hasSingleOrdinaryW2PaperFacts(state) || canSelectHomeownerOriginal(state) || hasGuidedEmployerPension(state))
    ? draft.attachment : undefined;
}

export function readGuidedFederalOrdinaryPaperSources(state: GuidedFlowState | null | undefined, privateFederalFilingCopy = false) {
  if (!state || hasAdditionalFederalPaperFacts(state) || (!privateFederalFilingCopy && state.federalOrdinaryPaperDraft?.ipPinAssigned)) return null;
  const sources = readConfirmedGuidedFederalPaperSources(state);
  return sources?.blindnessEvidence && !privateFederalFilingCopy ? null : sources;
}

function payrollInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, joint?: { spouseMiddleInitial: string }) {
  const personal = state.sectionData["personal-info"];
  const primary = personal?.standardDeductionFacts;
  const { originalEmployee, sourceReference, sourceTaxYear, record } = paper.originalW2;
  const sources: OrdinaryW2Form1040Sources = {
    taxpayer: TaxpayerSchema.parse({
      taxYear: paper.taxYear,
      filingStatus: joint ? "married_filing_jointly" : state.segmentation.filingStatus === "hoh" ? "head_of_household" : "single",
      ...(joint && personal?.spouse ? { spouse: { firstName: combineGivenNameWithMiddleInitial(personal.spouse.firstName, joint.spouseMiddleInitial),
        lastName: personal.spouse.lastName, ssn: personal.spouse.ssn, dateOfBirth: personal.spouse.dateOfBirth,
        usResidencyMonths: Number(personal.spouse.usResidencyMonths), employmentValidSsnIssuedByDueDate: personal.spouse.employmentValidSsnIssuedByDueDate ?? undefined,
      } } : {}),
      primary: {
        firstName: combineGivenNameWithMiddleInitial(paper.firstName, paper.middleInitial), lastName: paper.lastName, ssn: paper.ssn,
        dateOfBirth: personal?.dateOfBirth, usResidencyMonths: Number(personal?.usResidencyMonths),
        employmentValidSsnIssuedByDueDate: personal?.employmentValidSsnIssuedByDueDate ?? undefined,
        tinIssuedByDueDate: personal?.tinIssuedByDueDate ?? undefined,
      },
      address: { street: paper.street, apt: paper.apt, city: paper.city, state: paper.state, zip: paper.zip },
      dependents: joint || state.segmentation.filingStatus === "hoh" ? buildDependents(personal?.dependentCount, personal?.dependents) : [],
    }),
    standardDeductionFacts: {
      ...(paper.dependentStudent ? { dependentEarnedIncome: paper.dependentEarnedIncome } : {}),
      primaryBlind: primary?.primaryBlind ?? undefined, primaryCanBeClaimedAsDependent: primary?.primaryCanBeClaimedAsDependent ?? undefined,
      nonresidentAlien: primary?.nonresidentAlien ?? undefined, dualStatusAlien: primary?.dualStatusAlien ?? undefined,
      shortTaxYear: primary?.shortTaxYear ?? undefined, primaryDeathDate: null,
    },
    w2: record,
  };
  const workpaper: OrdinaryW2Form1040Workpaper = {
    ...(paper.dependentStudent ? { dependentStudent: paper.dependentStudent } : {}),
    ...(paper.blindnessEvidence ? { blindnessEvidence: paper.blindnessEvidence } : {}),
    ...(paper.traditional401k ? { traditional401k: paper.traditional401k } : {}),
    ...(paper.minimumTax ? { minimumTax: paper.minimumTax } : {}),
    taxYear: paper.taxYear, canonicalInputSha256: joint || state.segmentation.filingStatus === "hoh" ? "" : digestOrdinaryW2Form1040Sources(sources),
    originalW2: { originalEmployee, sourceReference, sourceTaxYear, record },
    settlementWorkpaperReference: sourceReference,
    reconciledCurrentYearOriginalsConfirmed: true, onlyOrdinaryWagesAndWithholdingConfirmed: true,
    noQualifyingEicChildConfirmed: true, noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true, noSection1062ElectionOrTransferConfirmed: true,
    // The source confirmation establishes that no credits are claimed; the calculator independently excludes EIC eligibility.
    coveredCredits: { eic: "0", actc: "0", americanOpportunity: "0", adoption: "0" },
    fullRefundRequested: false,
  };
  return { paper, sources, workpaper };
}

export function collectHeadHouseholdOriginal(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft) {
  return payrollInputs(state, collect(state, draft, 0, false, true));
}

export function collectJointWageOriginal(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft, index: 0 | 1, spouseMiddleInitial: string) {
  const paper = collect(state, draft, index, true);
  return payrollInputs(state, paper, { spouseMiddleInitial });
}

/** Reconcile each employer against the complete two-statement interview before combining. */
export function collectTwoEmployerOriginal(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft, employerIndex: 0 | 1) {
  if ((!hasGuidedBankInterestPaperFacts(state) && (state.segmentation.incomeTypes.length !== 1 || state.segmentation.incomeTypes[0] !== "w2-wages"))
    || state.segmentation.lifeEvents.length || hasGuidedEducatorPaperFacts(state) || draft.twoEmployersConfirmed !== true) {
    throw new Error("Confirm both employers and the current federal income sources.");
  }
  return payrollInputs(state, collect(state, draft, employerIndex));
}

/** Keep the wage-only entry point restricted to its confirmed original sources. */
export function prepareGuidedFederalOrdinaryPaperReturn(state: GuidedFlowState | null | undefined) {
  const paper = readGuidedFederalOrdinaryPaperSources(state, true);
  if (!state || !paper) return null;
  try {
    const candidate = payrollInputs(state, paper);
    const review = state.federalOrdinaryPaperDraft?.withholdingReview;
    return { ...candidate, ...(review && !state.sectionData.payments?.estimatedTaxFacts ? { withholdingReview: {
      ...review, taxYear: paper.taxYear, sourceDigest: candidate.workpaper.canonicalInputSha256,
    } } : {}) };
  } catch {
    return null;
  }
}

function employerPensionInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources,
  pension: NonNullable<GuidedFederalOrdinaryPaperSources["pension"]>) {
  const payroll = payrollInputs(state, paper);
  const sources = { ...payroll.sources, pensionStatement: pension.statement };
  const { onlyOrdinaryWagesAndWithholdingConfirmed: _payroll, noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _other, ...work } = payroll.workpaper;
  return { paper, sources, workpaper: { ...work, canonicalInputSha256: digestOrdinaryEmployerPensionSources(sources), pensionEvidence: pension.evidence } };
}

export function prepareGuidedEmployerPensionReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.pension ? employerPensionInputs(state,paper,paper.pension) : null;
}

function homeownerInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources,
  home: NonNullable<GuidedFederalOrdinaryPaperSources["homeowner"]>) {
  const payroll = payrollInputs(state, paper);
  const sources = { ...payroll.sources, homeowner: home.records };
  const { noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _other, ...verified } = payroll.workpaper;
  return { paper, sources, workpaper: { ...verified, canonicalInputSha256: digestOrdinaryHomeownerSources(sources), homeownerEvidence: home.evidence } };
}

export function prepareGuidedFederalHomeownerReturn(state: GuidedFlowState, mode: "paper" | "estimate" = "paper") {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.homeowner && (!paper.originalHomeowner || mode === "estimate") ? homeownerInputs(state, paper, paper.homeowner) : null;
}

function cashGiftInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources,
  gift: NonNullable<GuidedFederalOrdinaryPaperSources["cashGift"]>) {
  const payroll = payrollInputs(state, paper);
  const sources = { ...payroll.sources, cashGift: gift.gift };
  const { noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _other, ...verified } = payroll.workpaper;
  return { paper, sources, workpaper: { ...verified, canonicalInputSha256: digestOrdinaryCashGiftSources(sources), cashGiftEvidence: gift.evidence } };
}

export function prepareGuidedFederalCashGiftReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.cashGift ? cashGiftInputs(state, paper, paper.cashGift) : null;
}

function retirementInputs(state:GuidedFlowState,paper:GuidedFederalOrdinaryPaperSources,retirement:NonNullable<GuidedFederalOrdinaryPaperSources["retirement"]>) {
  const payroll = payrollInputs(state,paper);
  const sources = {...payroll.sources,retirementStatement:retirement.statement,...(paper.senior && {seniorWorksheet:paper.senior.worksheet})};
  const {onlyOrdinaryWagesAndWithholdingConfirmed:_wages, noOtherTaxDeductionsCreditsOrPaymentsConfirmed:_other, ...verified}=payroll.workpaper;
  return {paper,sources,workpaper:{...verified,canonicalInputSha256:digestOrdinaryRetirementSources(sources),
    retirementEvidence:retirement.evidence,...(paper.senior && {seniorEvidence:paper.senior.evidence})}};
}
export function prepareGuidedFederalSocialSecurityReturn(state:GuidedFlowState) {
  const paper=readConfirmedGuidedFederalPaperSources(state);
  return paper?.retirement ? retirementInputs(state,paper,paper.retirement) : null;
}

function seniorInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, senior: NonNullable<GuidedFederalOrdinaryPaperSources["senior"]>) {
  const payroll = payrollInputs(state, paper);
  const sources = { ...payroll.sources, seniorWorksheet: senior.worksheet };
  const { noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _other, ...originals } = payroll.workpaper;
  return { paper, sources, workpaper: { ...originals, canonicalInputSha256: digestOrdinarySeniorSources(sources), seniorEvidence: senior.evidence } };
}

export function prepareGuidedFederalSeniorReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.senior && !paper.retirement ? seniorInputs(state, paper, paper.senior) : null;
}

function overtimeInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, overtime: NonNullable<GuidedFederalOrdinaryPaperSources["overtime"]>) {
  const payroll = payrollInputs(state, paper);
  const sources = { ...payroll.sources, overtimeWorksheet: overtime.worksheet };
  const { noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _other, ...originals } = payroll.workpaper;
  return { paper, sources, workpaper: { ...originals, canonicalInputSha256: digestOrdinaryOvertimeSources(sources), overtimePayroll: overtime.payroll } };
}

export function prepareGuidedFederalOvertimeReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.overtime ? overtimeInputs(state, paper, paper.overtime) : null;
}

function childlessEicInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, eic: NonNullable<GuidedFederalOrdinaryPaperSources["eic"]>) {
  const payroll = payrollInputs(state, paper);
  const sources = { ...payroll.sources, eic };
  const { noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _other, coveredCredits: _zeroCredits, ...originals } = payroll.workpaper;
  return { paper, sources, workpaper: { ...originals, canonicalInputSha256: digestOrdinaryChildlessEicSources(sources), onlyCreditIsChildlessEicConfirmed: true as const } };
}

export function prepareGuidedFederalChildlessEicReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.eic && paper.eic.disallowanceSources.preparationAsOfDate === currentLocalCivilDate() ? childlessEicInputs(state, paper, paper.eic) : null;
}

function saverInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, saverCredit: GuidedOrdinarySaverCreditDraft) {
  const { sources, workpaper } = payrollInputs(state, paper);
  const { noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _noCredits, ...payroll } = workpaper;
  return { paper, sources, workpaper: { ...payroll, noOtherItemsExceptSaverCreditConfirmed: true as const, saverCredit } };
}

export function prepareGuidedFederalSaverCreditReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  if (!paper?.saverCredit || currentLocalCivilDate() <= (paper.saverCredit.distributionRecordsThrough ?? "")) return null;
  return saverInputs(state, paper, paper.saverCredit);
}

function unemploymentInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, government: NonNullable<GuidedFederalOrdinaryPaperSources["government"]>) {
  const payroll = payrollInputs(state, paper);
  const sources = { ...payroll.sources, unemployment: government.record };
  const { onlyOrdinaryWagesAndWithholdingConfirmed: _wagesOnly, ...originals } = payroll.workpaper;
  const workpaper = { ...originals, canonicalInputSha256: digestOrdinaryUnemploymentSources(sources),
    onlyWagesAndGovernmentUnemploymentConfirmed: true as const,
    originalGovernment: { sourceReference: government.reference, taxpayerSsn: paper.ssn, record: government.record } };
  return { paper, sources, workpaper };
}

export function prepareGuidedFederalUnemploymentReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.government ? unemploymentInputs(state, paper, paper.government) : null;
}

function stockSaleInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, stockSale: NonNullable<GuidedFederalOrdinaryPaperSources["stockSale"]>) {
  const payroll = payrollInputs(state, paper);
  const sources = { ...payroll.sources, stockSale };
  const { onlyOrdinaryWagesAndWithholdingConfirmed: _wagesOnly, ...originals } = payroll.workpaper;
  const workpaper = { ...originals, canonicalInputSha256: digestCoveredStockSaleSources(sources), originalStockSale: stockSale,
    ...(paper.deductibleLossConfirmed ? { deductibleLossConfirmed: true } : {}),
    onlyWagesAndCoveredSaleConfirmed: true as const, noCapitalLossCarryoverConfirmed: true as const, noQofElectionConfirmed: true as const };
  return { sources, workpaper, paper };
}

export function prepareGuidedCoveredStockSaleReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.stockSale ? stockSaleInputs(state, paper, paper.stockSale) : null;
}

function dividendInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, dividend: NonNullable<GuidedFederalOrdinaryPaperSources["dividend"]>, bankReference?: string) {
  const payroll = payrollInputs(state, paper);
  const bank = paper.bankInterest;
  const scheduleBPartThree = exceedsScheduleBIncomeThreshold(dividend.ordinaryDividends) || (bank && exceedsScheduleBIncomeThreshold(bank.interestIncome))
    ? DomesticScheduleBAnswersSchema.parse(state.sectionData.review?.scheduleBPartThreeByYear?.[paper.taxYear]) : undefined;
  const sources = { ...payroll.sources, dividend, ...(bank ? {bankInterest:bank} : {}), ...(scheduleBPartThree ? {scheduleBPartThree} : {}) };
  const {onlyOrdinaryWagesAndWithholdingConfirmed: _wagesOnly, ...originals} = payroll.workpaper;
  const workpaper = {...originals, canonicalInputSha256: digestQualifiedDividendSources(sources),
    ...(bank ? {onlyDomesticInterestDividendsAndWagesConfirmed:true as const, noOtherScheduleBTriggersConfirmed:true as const,
      originalInterest:{sourceReference:bankReference?.trim(), taxpayerSsn:paper.ssn, record:bank}} : {onlyDomesticDividendsAndWagesConfirmed:true as const}),
    ...(paper.capitalDistributionException ? {capitalDistributionException: paper.capitalDistributionException} : {}),
    ...(paper.combinedFundBankRecipientLastFour ? {combinedFundBankRecipientLastFour:paper.combinedFundBankRecipientLastFour} : {}),
    ...(new Decimal(dividend.qualifiedDividends).gt(0) ? {holdingPeriodAndNoRelatedPaymentsConfirmed:true as const} : {}),
    ...(paper.dividendWithholdingRecipientLastFour ? {dividendWithholdingRecipientLastFour: paper.dividendWithholdingRecipientLastFour} : {}),
    originalDividend: {sourceReference: dividend.originalStatementReference, taxpayerSsn: paper.ssn, record: dividend}};
  return {sources, workpaper, paper};
}

export function prepareGuidedFederalQualifiedDividendReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.dividend ? dividendInputs(state, paper, paper.dividend, state.federalOrdinaryPaperDraft?.bankStatementReference) : null;
}

function bankInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, draft?: GuidedFederalOrdinaryPaperDraft) {
  const reference = draft?.bankStatementReference;
  if (!paper.bankInterest || !reference?.trim()) throw new Error("Review the original bank statement.");
  const payroll = payrollInputs(state, paper);
  const totalInterest = taxableStatementInterest(paper.bankInterest).plus(paper.secondBankInterest?.interestIncome ?? "0");
  const scheduleBPartThree = exceedsScheduleBIncomeThreshold(totalInterest.toFixed())
    ? DomesticScheduleBAnswersSchema.parse(state.sectionData.review?.scheduleBPartThreeByYear?.[paper.taxYear]) : undefined;
  const sources = { ...payroll.sources, bankInterest: paper.bankInterest,
    ...(paper.secondBankInterest ? {secondBankInterest: paper.secondBankInterest} : {}), ...(scheduleBPartThree ? {scheduleBPartThree} : {}) };
  const { onlyOrdinaryWagesAndWithholdingConfirmed: _wagesOnly, ...originals } = payroll.workpaper;
  const workpaper = {
    ...originals, canonicalInputSha256: digestBankInterestForm1040Sources(sources),
    onlyWagesAndDomesticBankInterestConfirmed: true as const,
    ...(new Decimal(paper.bankInterest.earlyWithdrawalPenalty).gt(0)
      ? { cdPenalty: BankCdPenaltyReportingSchema.parse(draft?.cdPenalty) } : {}),
    ...(new Decimal(paper.bankInterest.usSavingsBondInterest).gt(0)
      ? { treasuryInterest: TreasuryInterestReportingSchema.parse(draft?.treasuryInterest) } : {}),
    ...(scheduleBPartThree ? {noOtherScheduleBTriggersConfirmed: true as const} : {noScheduleBTriggersConfirmed: true as const}),
    ...(new Decimal(paper.bankInterest.federalWithheld).gt(0) ? { bankWithholdingRecipientLastFour: draft?.bankWithholdingRecipientLastFour } : {}),
    originalInterest: { sourceReference: reference.trim(), taxpayerSsn: paper.ssn, record: paper.bankInterest },
    ...(paper.secondBankInterest ? { secondOriginalInterest: { sourceReference: draft?.secondBankStatementReference?.trim(),
      taxpayerSsn: paper.ssn, record: paper.secondBankInterest }, twoBankStatementsConfirmed: draft?.twoBankStatementsConfirmed } : {}),
  };
  return { sources, workpaper, paper };
}

function withoutInvestmentOriginals(draft: GuidedFederalOrdinaryPaperDraft): GuidedFederalOrdinaryPaperDraft {
  return { ...draft, bankCopyDocumentId: undefined, bankAttachment: undefined,
    dividendCopyDocumentId: undefined, dividendAttachment: undefined };
}

export async function inspectSingleEmployerBankOriginal(state: GuidedFlowState, workspace: ReturnWorkspaceRecord, cache: string | null,
  draft: GuidedFederalOrdinaryPaperDraft) {
  const id = draft.bankCopyDocumentId;
  if (!id) return undefined;
  const { bankPaperDocuments, checkBankCopy } = await import("./guided-two-employer-paper");
  if (!bankPaperDocuments(workspace, state.taxYear).some(doc => doc.id === id)) throw new Error("Select the bank Form 1099-INT for this year.");
  const paper = collect(state, withoutInvestmentOriginals(draft));
  const bank = BankInterestCopyBSchema.safeParse(paper.bankInterest);
  if (!bank.success || paper.secondBankInterest || (paper.dividend && (paper.taxYear !== 2026 || paper.capitalDistributionException))) {
    throw new Error("Select one domestic Form 1099-INT showing Box 1 interest and any Box 4 withholding.");
  }
  return checkBankCopy(cache, id, { paper, sources: { bankInterest: bank.data } });
}

export function prepareGuidedFederalBankInterestReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  if (!paper?.bankInterest || paper.dividend) return null;
  return bankInputs(state, paper, state.federalOrdinaryPaperDraft);
}

function sideBusinessInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, business: NonNullable<GuidedFederalOrdinaryPaperSources["sideBusiness"]>) {
  const payroll = payrollInputs(state,paper);
  const sources = {...payroll.sources, sideBusiness:business.records};
  const {onlyOrdinaryWagesAndWithholdingConfirmed:_wages, noOtherTaxDeductionsCreditsOrPaymentsConfirmed:_items, ...verified} = payroll.workpaper;
  return {sources, paper, workpaper:{...verified,canonicalInputSha256:digestOrdinarySideBusinessSources(sources),sideBusiness:business.proof}};
}
export function prepareGuidedFederalSideBusinessReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.sideBusiness ? sideBusinessInputs(state,paper,paper.sideBusiness) : null;
}

function studentLoanInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, loan: NonNullable<GuidedFederalOrdinaryPaperSources["studentLoan"]>) {
  const payroll = payrollInputs(state, paper);
  const sources = { ...payroll.sources, studentLoan: loan };
  const { onlyOrdinaryWagesAndWithholdingConfirmed: _wagesOnly, noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _otherItems, ...originals } = payroll.workpaper;
  const workpaper = { ...originals, onlyWagesAndStudentLoanConfirmed: true as const,
    canonicalInputSha256: digestOrdinaryStudentLoanSources(sources),
    originalStudentLoan: { taxpayerSsn: paper.ssn, record: loan } };
  return { sources, workpaper, paper };
}

export function prepareGuidedFederalStudentLoanReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.studentLoan ? studentLoanInputs(state, paper, paper.studentLoan) : null;
}

function educatorInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, worksheetReference: string | undefined) {
  if (!paper.educatorWorksheet || !text(worksheetReference)) throw new Error("Review the educator worksheet and receipts.");
  const { savingsBondReductionMethod: _bondMethod, ...educatorExpenseSource } = paper.educatorWorksheet;
  const payroll = payrollInputs(state, paper);
  const sources = { ...payroll.sources, educatorExpenseSource };
  const { onlyOrdinaryWagesAndWithholdingConfirmed: _wagesOnly, ...originals } = payroll.workpaper;
  const workpaper = {
    ...originals, canonicalInputSha256: digestOrdinaryW2EducatorForm1040Sources(sources),
    onlyOrdinaryWagesWithholdingAndEducatorExpenseConfirmed: true as const,
    originalEducatorExpense: { sourceReference: text(worksheetReference), taxpayerSsn: paper.ssn, record: educatorExpenseSource },
  };
  return { sources, workpaper, paper };
}

export function prepareGuidedFederalEducatorPaperReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  if (!paper?.educatorWorksheet) return null;
  try {
    return educatorInputs(state, paper, state.federalOrdinaryPaperDraft?.educatorWorksheetReference);
  } catch {
    return null;
  }
}

/** Only the existing review PDF needs a whole guided-state request. */
export function guidedFlowForReviewPdfRequest(state: GuidedFlowState | null): GuidedFlowState | null {
  if (!state) return null;
  const { federalOrdinaryPaperDraft: _privatePaper, ...review } = state;
  const sections = { ...review.sectionData, "personal-info": withoutPrivateShortAccountingPeriod(review.sectionData["personal-info"]) };
  const socialSecurity = sections["income-social-security"];
  if (socialSecurity?.ssaOnly2026?.original) {
    const { original: _privateOriginal, ...coverage } = socialSecurity.ssaOnly2026;
    sections["income-social-security"] = { ...socialSecurity, ssaOnly2026: coverage };
  }
  const stateReturn = sections["state-return"];
  if (stateReturn?.ohio2026SchoolSources) {
    // The federal review PDF has no use for the private school sources or prior confirmation snapshots.
    const { ohio2026SchoolSources: _privateSchool, ...otherStateFacts } = stateReturn;
    sections["state-return"] = otherStateFacts;
  }
  const reciprocal = stateReturn?.ohioReciprocalWages;
  if (reciprocal?.completed2026Original) {
    const { completed2026Original: _privateOriginal, ...facts } = reciprocal;
    const projectedStateReturn = sections["state-return"];
    if (projectedStateReturn) sections["state-return"] = { ...projectedStateReturn, ohioReciprocalWages: facts };
  }
  return { ...review, sectionData: sections };
}

function employerHsaInputs(state:GuidedFlowState,paper:GuidedFederalOrdinaryPaperSources, employerHsa:NonNullable<GuidedFederalOrdinaryPaperSources["employerHsa"]>) {
  const payroll=payrollInputs(state,paper);
  const sources={...payroll.sources,employerHsa};
  const {onlyOrdinaryWagesAndWithholdingConfirmed:_wagesOnly,...originals}=payroll.workpaper;
  return {paper,sources,workpaper:{...originals,onlyWagesAndEmployerHsaConfirmed:true as const,canonicalInputSha256:digestOrdinaryEmployerHsaSources(sources)}};
}
export function prepareGuidedEmployerHsaReturn(state:GuidedFlowState) {
  const paper=readConfirmedGuidedFederalPaperSources(state);
  return paper?.employerHsa ? employerHsaInputs(state,paper,paper.employerHsa) : null;
}


export function ssaOriginalFacts(paper: GuidedFederalOrdinaryPaperSources) {
  if (!paper.retirement) throw new Error("Confirm the Social Security retirement statement.");
  const {statement,evidence}=paper.retirement;
  return {taxYear:paper.taxYear,recipient:statement.recipient,ssn:evidence.recipientSsn,
    benefitsPaid:statement.benefitsPaid,benefitsRepaid:statement.benefitsRepaid,netBenefits:statement.netBenefits,
    federalWithheld:statement.federalWithheld,medicarePremiums:evidence.medicarePremiums};
}

export async function inspectSelectedSsaOriginal(state:GuidedFlowState,workspace:ReturnWorkspaceRecord,cache:string|null,draft:GuidedFederalOrdinaryPaperDraft) {
  const id=draft.ssaCopyDocumentId;
  if(!id) return undefined;
  const {ssaPaperDocuments,readSsaOriginal}=await import("./ordinary-ssa-original");
  if(!ssaPaperDocuments(workspace,state.taxYear).some(doc=>doc.id===id)) throw new Error("Select the SSA-1099 with the confirmed statement year.");
  const paper=collect(state,{...draft,ssaCopyDocumentId:undefined,ssaAttachment:undefined});
  return (await readSsaOriginal(cache,id,ssaOriginalFacts(paper))).attachment;
}

export function dividendOriginalFacts(paper:GuidedFederalOrdinaryPaperSources) {
  if (!paper.dividend || (paper.bankInterest && (paper.taxYear !== 2026 || paper.capitalDistributionException))) {
    throw new Error("Confirm the W-2 and dividend statement.");
  }
  const employee=paper.originalW2.originalEmployee;
  return {taxYear:paper.taxYear,recipientName:[employee.firstName,employee.lastName].join(" "),recipientSsn:paper.ssn,dividend:paper.dividend};
}

export async function inspectSelectedDividendOriginal(state:GuidedFlowState, workspace:ReturnWorkspaceRecord,
  cache:string|null, draft:GuidedFederalOrdinaryPaperDraft) {
  const id=draft.dividendCopyDocumentId;
  if(!id) return undefined;
  const {dividendPaperDocuments,readDividendOriginal}=await import("./federal-dividend-paper-original");
  if(!dividendPaperDocuments(workspace,state.taxYear).some(doc=>doc.id===id)) throw new Error("Select the Form 1099-DIV with the confirmed calendar year.");
  const paper = collect(state, withoutInvestmentOriginals(draft));
  return (await readDividendOriginal(cache,id,dividendOriginalFacts(paper))).attachment;
}

export async function inspectSelectedCoveredStockSaleOriginal(
  state: GuidedFlowState, workspace: ReturnWorkspaceRecord, cache: string | null, draft: GuidedFederalOrdinaryPaperDraft,
): Promise<FederalOrdinaryW2Attachment | undefined> {
  const id = draft.coveredStockSaleCopyDocumentId;
  if (!id) return undefined;
  const { coveredStockSaleOriginalDocuments, readCoveredStockSaleOriginal } = await import("./federal-covered-stock-sale-paper-original");
  const originals = coveredStockSaleOriginalDocuments(workspace);
  if (originals.length !== 1 || originals[0].id !== id) {
    throw new Error("Select one original Form 1099-B with its 2026 calendar year confirmed.");
  }
  const paper = collect(state, { ...draft, coveredStockSaleCopyDocumentId: undefined, coveredStockSaleAttachment: undefined });
  if (paper.taxYear !== 2026 || !paper.stockSale) throw new Error("Confirm the 2026 covered stock sale first.");
  const employee = paper.originalW2.originalEmployee;
  return (await readCoveredStockSaleOriginal(cache, id, {
    taxYear: 2026, stockSale: paper.stockSale, recipientSsn: paper.ssn,
    recipientName: `${draft.employeeFirstName.trim()} ${employee.lastName}`,
    recipientNameWithMiddle: `${employee.firstName} ${employee.lastName}`,
  })).attachment;
}

export async function inspectGuided2026MarketplaceOriginal(
  state: GuidedFlowState, workspace: ReturnWorkspaceRecord, cache: string | null, draft: GuidedFederalOrdinaryPaperDraft,
): Promise<MarketplaceOriginal2026 | undefined> {
  if (state.taxYear !== 2026 || !state.sectionData.credits?.premiumTaxCredit) return undefined;
  const { marketplaceStatement2026Documents, verifyMarketplaceStatement2026 } = await import("./federal-marketplace-statement-original");
  const originals = marketplaceStatement2026Documents(workspace);
  if (!originals.length) return undefined;
  if (originals.length !== 1) throw new Error("Keep only the original Form 1095-A for this policy and return.");
  const paper = collect(state, draft);
  if (!paper.marketplace) return undefined;
  return verifyMarketplaceStatement2026(cache, originals[0].id, paper.marketplace, paper.ssn);
}

export async function inspectGuided2026StudentLoanOriginal(
  state: GuidedFlowState, workspace: ReturnWorkspaceRecord, cache: string | null, draft: GuidedFederalOrdinaryPaperDraft,
): Promise<StudentLoanOriginal2026 | undefined> {
  if (state.taxYear !== 2026 || !hasGuidedStudentLoanPaperFacts(state)) return undefined;
  const { studentLoanOriginalDocuments, verifyStudentLoanOriginal2026 } = await import("./federal-student-loan-original");
  const originals = studentLoanOriginalDocuments(workspace);
  if (!originals.length) return undefined;
  if (originals.length !== 1 || originals[0].taxYear !== 2026 || originals[0].matchedFixtureId) {
    throw new Error("Keep one original 2026 Form 1098-E Copy B for this estimate.");
  }
  const { studentLoan } = collect(state, draft);
  if (!studentLoan) throw new Error("Confirm the student-loan worksheet against your original Form 1098-E.");
  return verifyStudentLoanOriginal2026(cache, originals[0].id, studentLoan.form);
}

function marketplaceInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, marketplace: NonNullable<GuidedFederalOrdinaryPaperSources["marketplace"]>) {
  const original = payrollInputs(state,paper);
  const {noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _other, ...work} = original.workpaper;
  const sources = {...original.sources, marketplace};
  return {paper, sources, workpaper: {...work, noOtherItemsExceptMarketplaceConfirmed: true as const, canonicalInputSha256: digestOrdinaryMarketplaceSources(sources)}};
}
export function prepareGuidedMarketplaceReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.marketplace ? marketplaceInputs(state,paper,paper.marketplace) : null;
}

function llcInputs(state: GuidedFlowState, paper: GuidedFederalOrdinaryPaperSources, tuition: NonNullable<GuidedFederalOrdinaryPaperSources["tuition"]>) {
  const original = payrollInputs(state, paper);
  const { noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _other, ...work } = original.workpaper;
  const sources = { ...original.sources, tuition };
  const {americanOpportunity:_americanOpportunity,...otherCoveredCredits}=work.coveredCredits;
  return { paper, sources, workpaper: { ...work, ...(tuition.degree ? {noOtherItemsExceptAotcConfirmed:true as const,coveredCredits:otherCoveredCredits} : {noOtherItemsExceptLlcConfirmed: true as const}),
    canonicalInputSha256: digestOrdinaryLlcSources(sources) } };
}

export function prepareGuidedEducationReturn(state: GuidedFlowState) {
  const paper = readConfirmedGuidedFederalPaperSources(state);
  return paper?.tuition ? llcInputs(state, paper, paper.tuition) : null;
}

export function governmentOriginalFacts(paper: GuidedFederalOrdinaryPaperSources) {
  const government = paper.government;
  if (!government || government.record.sourceFormRevision !== (paper.taxYear === 2025 ? "2024-03" : "2026-12")) {
    throw new Error("Confirm the annual government Form 1099-G and the W-2.");
  }
  const source = government.record;
  const employee = paper.originalW2.originalEmployee;
  return {
    taxYear: paper.taxYear, recipientName: [employee.firstName, employee.lastName].join(" "), recipientSsn: paper.ssn,
    payer: String(source.payer), payerTin: String(source.payerTin), accountReference: government.reference,
    benefit: String(source.unemploymentCompensation), withholding: String(source.federalWithheld),
  };
}

export async function inspectSelectedGovernmentOriginal(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cache: string | null, draft: GuidedFederalOrdinaryPaperDraft) {
  const id = draft.governmentCopyDocumentId;
  if (!id) return undefined;
  const { governmentPaperDocuments, readGovernmentOriginal } = await import("./federal-government-paper-original");
  if (!governmentPaperDocuments(workspace, state.taxYear).some(doc => doc.id === id)) {
    throw new Error("Select the Form 1099-G with the confirmed calendar year.");
  }
  const paper = collect(state, { ...draft, governmentCopyDocumentId: undefined, governmentAttachment: undefined });
  return (await readGovernmentOriginal(cache, id, governmentOriginalFacts(paper))).attachment;
}

/** Lifetime Learning-only entry point used by existing callers. */
export function prepareGuidedLlcReturn(state: GuidedFlowState) {
  const confirmed=prepareGuidedEducationReturn(state);
  return confirmed?.paper.tuition?.degree ? null : confirmed;
}
