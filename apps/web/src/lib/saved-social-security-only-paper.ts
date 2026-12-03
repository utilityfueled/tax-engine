/** Spec: spec/federal/ordinary-social-security-only-refund.yaml */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { calculateOrdinarySocialSecurityOnlyRefund } from "@/engine/forms/ordinary-social-security-only-refund";
import type { OrdinaryW2RefundElection, RefundWithoutBank } from "@/pdf/ordinary-w2-refund-election";
import { d } from "@/utils/decimal";
import { meaningful } from "./guided-federal-ordinary-paper-sources";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { readRetirementBenefit, type GuidedRetirementEvidence } from "./guided-retirement-benefits";
import { normalizeMiddleInitial } from "./guided-taxpayer-identity";
import { ssaPaperDocuments } from "./ordinary-ssa-original";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";

export interface GuidedSocialSecurityOnlyPaperDraft {
  retirement?: GuidedRetirementEvidence;
  ssaDocumentId?: string;
  ssaSha256?: string;
  checkedAllSourcesThrough?: string;
  firstOriginalConfirmed?: boolean | null;
  occupation?: string;
  paperConfirmed?: boolean | null;
  homeConfirmed?: boolean | null;
  electionFund?: boolean | null;
  confirmation?: string;
}

export function hasGuidedSocialSecurityOnlyPaper(state: GuidedFlowState) {
  const { filingStatus, incomeTypes, lifeEvents } = state.segmentation;
  return state.taxYear === 2025 && filingStatus === "single" && incomeTypes.length === 1 &&
    incomeTypes[0] === "social-security" && lifeEvents.every(event => event === "additional-deductions");
}

function matchesSoleOriginal(workspace: ReturnWorkspaceRecord, documentId: string | undefined) {
  if (!documentId || workspace.returnSummary.targetTaxYear !== 2025) return false;
  const currentOrUnresolved = workspace.documents.filter(doc => !isGuidedSyntheticDocument(doc) &&
    doc.matchedFixtureId == null && doc.kind !== "training-scenario" && (doc.taxYear == null || doc.taxYear >= 2025));
  return currentOrUnresolved.length === 1 && currentOrUnresolved[0].id === documentId &&
    ssaPaperDocuments(workspace, 2025).some(doc => doc.id === documentId);
}

const included = new Set(["taxpayer", "deductionElection", "standardDeductionFacts", "formSSA1099", "socialSecurityFacts",
  "schedule1A", "stateResidency", "pennsylvania", "ohioResidency", "ohioSchoolDistrict", "stateTaxAdjustments"]);

function collect(state: GuidedFlowState, draft: GuidedSocialSecurityOnlyPaperDraft) {
  const personal = state.sectionData["personal-info"], facts = personal?.standardDeductionFacts;
  const input = hasGuidedSocialSecurityOnlyPaper(state) ? buildTaxInputFromGuidedData(state) : null;
  if (!input || !personal || personal.usResidencyMonths !== "12" || personal.dependentCount !== "0" ||
      state.sectionData.deductions?.method !== "standard" || input.deductionElection !== "standard" ||
      typeof facts?.primaryBlind !== "boolean" || facts.primaryCanBeClaimedAsDependent !== false ||
      facts.primaryDeceased !== false || facts.primaryDeathDate?.trim() || facts.nonresidentAlien !== false ||
      facts.dualStatusAlien !== false || facts.shortTaxYear !== false ||
      Object.entries(input).some(([key, value]) => !included.has(key) && meaningful(value))) {
    throw new Error("Check About You, one 2025 Social Security benefit as your only income, and the standard deduction.");
  }
  const schedule = input.schedule1A;
  if (schedule && (schedule.employeeTips.length || schedule.businessTips.length || schedule.overtime.length ||
      schedule.vehicleLoans.length || !d(schedule.excludedPuertoRicoIncome).isZero() || !d(schedule.form4563Exclusion).isZero() ||
      schedule.seniorOwners.some(owner => owner !== "primary"))) {
    throw new Error("Review the actual standard deduction and any eligible enhanced senior deduction.");
  }
  if (draft.checkedAllSourcesThrough !== "2025-12-31") {
    throw new Error("Confirm that you checked all 2025 tax records through December 31, 2025.");
  }
  if (draft.firstOriginalConfirmed !== true) throw new Error("Confirm this is your first original 2025 federal return.");
  if (draft.paperConfirmed !== true || typeof draft.homeConfirmed !== "boolean" || typeof draft.electionFund !== "boolean" ||
      !draft.occupation?.trim()) throw new Error("Confirm your occupation and Form 1040 paper return answers.");
  const retirement = readRetirementBenefit(state, draft.retirement, input.formSSA1099);
  const { taxpayer } = input;
  const sources = {
    taxpayer: { ...taxpayer, stateResidency: taxpayer.stateResidency ?? undefined },
    retirement, checkedAllSourcesThrough: draft.checkedAllSourcesThrough,
    standardFacts: { primaryBlind: facts.primaryBlind, primaryCanBeClaimedAsDependent: false, primaryDeathDate: null,
      nonresidentAlien: false, dualStatusAlien: false, shortTaxYear: false },
  };
  const initial = personal.middleName?.trim().normalize("NFC").match(/\p{L}\p{M}*/u)?.[0];
  const paper = {
    taxYear: 2025, ...taxpayer.address, firstName: personal.firstName.trim(),
    middleInitial: initial ? normalizeMiddleInitial(initial) : undefined, lastName: personal.lastName.trim(),
    ssn: personal.ssn.replaceAll("-", ""), occupation: draft.occupation.trim(),
    usMainHomeMoreThanHalfYear: draft.homeConfirmed, digitalAssetAnswer: false, presidentialElectionFund: draft.electionFund,
    thirdPartyDesignee: false, ipPinAssigned: false, selfPrepared: true,
  };
  return { paper, sources, result: calculateOrdinarySocialSecurityOnlyRefund(sources) };
}

type Applicant = ReturnType<typeof collect>;
function digestConfirmation(applicant: Applicant, documentId: string, digest: string) {
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([applicant.sources, applicant.paper, documentId, digest]))));
}

async function original(applicant: Applicant, documentId: string, cacheWorkspaceId: string | null, digest?: string) {
  const { statement, evidence } = applicant.sources.retirement;
  const { readSsaOriginal } = await import("./ordinary-ssa-original");
  return readSsaOriginal(cacheWorkspaceId, documentId, { taxYear: 2025, recipient: statement.recipient,
    ssn: evidence.recipientSsn, benefitsPaid: statement.benefitsPaid, benefitsRepaid: statement.benefitsRepaid, netBenefits: statement.netBenefits,
    federalWithheld: statement.federalWithheld, medicarePremiums: evidence.medicarePremiums }, digest);
}

export async function confirmSocialSecurityOnlyPaper(state: GuidedFlowState, draft: GuidedSocialSecurityOnlyPaperDraft,
  workspace: ReturnWorkspaceRecord, cacheWorkspaceId: string | null) {
  const applicant = collect(state, draft);
  const { ssaDocumentId } = draft;
  if (!ssaDocumentId || !matchesSoleOriginal(workspace, ssaDocumentId)) {
    throw new Error("Keep only the selected 2025 SSA-1099 among your 2025 or unconfirmed original documents.");
  }
  const { attachment } = await original(applicant, ssaDocumentId, cacheWorkspaceId);
  return { ...draft, ssaSha256: attachment.sha256, confirmation: digestConfirmation(applicant, ssaDocumentId, attachment.sha256) };
}

export function readConfirmedSocialSecurityOnlyPaper(state: GuidedFlowState, workspace: ReturnWorkspaceRecord) {
  const draft = state.federalOrdinaryPaperDraft?.socialSecurityOnly;
  if (!draft?.confirmation || !draft.ssaDocumentId || !draft.ssaSha256 || !matchesSoleOriginal(workspace, draft.ssaDocumentId)) return null;
  try {
    const applicant = collect(state, draft);
    return draft.confirmation === digestConfirmation(applicant, draft.ssaDocumentId, draft.ssaSha256)
      ? { ...applicant, confirmation: draft.confirmation, ssaDocumentId: draft.ssaDocumentId, ssaSha256: draft.ssaSha256 } : null;
  } catch {
    return null;
  }
}

export interface SocialSecurityOnlyPaperReview {
  workspaceId: string;
  sourceConfirmation: string;
  firstOriginalConfirmed: true;
}

export async function prepareSavedSocialSecurityOnlyPaper(args: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string | null;
  template: Uint8Array;
  firstOriginalReview?: SocialSecurityOnlyPaperReview;
  schedule1ATemplate?: Uint8Array;
  refundElection?: OrdinaryW2RefundElection;
  refundWithoutBank?: RefundWithoutBank;
}) {
  const applicant = readConfirmedSocialSecurityOnlyPaper(args.state, args.workspace);
  if (!applicant) throw new Error("Confirm the current 2025 Social Security benefit and first original federal return after your edits.");
  const review = args.firstOriginalReview;
  if (review?.firstOriginalConfirmed !== true || review.workspaceId !== args.workspace.id ||
      review.sourceConfirmation !== applicant.confirmation) {
    throw new Error("Confirm again that you have not filed a 2025 federal return before preparing the copy.");
  }
  if (!args.refundElection && !args.refundWithoutBank) throw new Error("Confirm how you want to claim your full refund.");
  const { bytes } = await original(applicant, applicant.ssaDocumentId, args.cacheWorkspaceId, applicant.ssaSha256);
  const { prepareSocialSecurityOnlyRefundPaperForms } = await import("@/pdf/ordinary-w2-paper-1040");
  const forms = await prepareSocialSecurityOnlyRefundPaperForms({ ...args, paper: applicant.paper, sources: applicant.sources });
  return { ...forms, ssaOriginal: bytes };
}
