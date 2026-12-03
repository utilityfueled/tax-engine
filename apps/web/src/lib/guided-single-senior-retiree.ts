import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { calculateOrdinarySeniorRetiree } from "@/engine/forms/ordinary-single-senior-retiree";
import type { OrdinarySeniorWorksheet } from "@/engine/forms/ordinary-w2-senior";
import { currentLocalCivilDate } from "@/utils/civil-date";
import type { z } from "zod";
import { readGuidedEmployerPension, readPARetireePensionStateBoxes, type GuidedEmployerPension } from "./guided-employer-pension";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import { meaningful } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { readRetirementBenefit, type GuidedRetirementEvidence } from "./guided-retirement-benefits";
import { ssaPaperDocuments } from "./ordinary-ssa-original";
import { countUploadedDocuments } from "./workspace-status-copy";

export interface GuidedSeniorRetireeDraft {
  pension?: GuidedEmployerPension;
  retirement?: GuidedRetirementEvidence;
  ssaDocumentId?: string;
  ssaSha256?: string;
  paperConfirmed?: boolean | null;
  homeConfirmed?: boolean | null;
  electionFund?: boolean | null;
  confirmation?: string;
}

export function hasGuidedSingleSeniorRetiree(state: GuidedFlowState) {
  const { filingStatus, incomeTypes, lifeEvents } = state.segmentation;
  return state.taxYear === 2025 && filingStatus === "single" && incomeTypes.length === 2 &&
    incomeTypes.includes("retirement") && incomeTypes.includes("social-security") &&
    lifeEvents.every(event => event === "additional-deductions");
}

const allowedSources = new Set(["taxpayer", "standardDeductionFacts", "deductionElection", "form1099R", "formSSA1099",
  "socialSecurityFacts", "schedule1A", "stateResidency", "pennsylvania", "ohioResidency", "ohioSchoolDistrict", "stateTaxAdjustments"]);

function collectRetiree(state: GuidedFlowState, draft: GuidedSeniorRetireeDraft) {
  const personal = state.sectionData["personal-info"], facts = personal?.standardDeductionFacts;
  const input = buildTaxInputFromGuidedData(state);
  if (!hasGuidedSingleSeniorRetiree(state) || !personal || !input || input.deductionElection !== "standard" ||
      input.w2s.length || personal.dependentCount !== "0" || personal.employmentValidSsnIssuedByDueDate !== true ||
      facts?.primaryBlind !== false || facts.primaryCanBeClaimedAsDependent !== false || facts.primaryDeceased !== false ||
      facts.primaryDeathDate?.trim() || facts.nonresidentAlien !== false || facts.dualStatusAlien !== false || facts.shortTaxYear !== false ||
      Object.entries(input).some(([key, value]) => !allowedSources.has(key) && meaningful(value))) {
    throw new Error("Check About You, your standard deduction, and that your only income is this pension and Social Security.");
  }
  const pension = readGuidedEmployerPension(state, draft.pension, input.form1099R);
  const retirement = readRetirementBenefit(state, draft.retirement, input.formSSA1099);
  if (!input.schedule1A) throw new Error("Complete the enhanced senior deduction in Additional Deductions.");
  const schedule1A = input.schedule1A as z.input<typeof OrdinarySeniorWorksheet>;
  const observedThrough = currentLocalCivilDate();
  const sources: Parameters<typeof calculateOrdinarySeniorRetiree>[0] = {
    taxpayer: { ...input.taxpayer, stateResidency: input.taxpayer.stateResidency ?? undefined }, pension, retirement, schedule1A, observedThrough,
    standardFacts: { primaryBlind: false, primaryCanBeClaimedAsDependent: false, primaryDeathDate: null,
      nonresidentAlien: false, dualStatusAlien: false, shortTaxYear: false },
  };
  return { sources, personal, retirement };
}

function ssaFacts(retirement: ReturnType<typeof collectRetiree>["retirement"]) {
  const { statement, evidence } = retirement;
  return { taxYear: 2025, recipient: statement.recipient, ssn: evidence.recipientSsn,
    benefitsPaid: statement.benefitsPaid, benefitsRepaid: statement.benefitsRepaid, netBenefits: statement.netBenefits,
    federalWithheld: statement.federalWithheld, medicarePremiums: evidence.medicarePremiums };
}

export function workspaceMatchesSeniorRetireeOriginal(workspace: Pick<ReturnWorkspaceRecord, "documents"> & {
  returnSummary: Pick<ReturnWorkspaceRecord["returnSummary"], "targetTaxYear">;
}, ssaDocumentId: string | undefined) {
  return workspace.returnSummary.targetTaxYear === 2025 && countUploadedDocuments(workspace.documents) === 1 &&
    ssaPaperDocuments(workspace, 2025).some(document => document.id === ssaDocumentId);
}

async function readOriginals(state: GuidedFlowState, draft: GuidedSeniorRetireeDraft,
  workspace: Parameters<typeof workspaceMatchesSeniorRetireeOriginal>[0], cacheWorkspaceId: string | null) {
  const { ssaDocumentId, ssaSha256 } = draft;
  if (!cacheWorkspaceId) throw new Error("Restore both original retirement statements in this browser.");
  if (draft.pension?.copyBDelivery !== "local-copy-b" || !draft.pension.copyBSha256) {
    throw new Error("Attach your original Form 1099-R Copy B PDF again before confirming both statements.");
  }
  if (!ssaDocumentId || !workspaceMatchesSeniorRetireeOriginal(workspace, ssaDocumentId)) {
    throw new Error("Your Documents must contain only the selected 2025 SSA-1099 for this filing copy.");
  }
  const { retirement, sources } = collectRetiree(state, draft);
  const { readConfirmedPensionCopyB } = await import("./ordinary-pension-copy-b");
  const { readSsaOriginal } = await import("./ordinary-ssa-original");
  const [pensionCopyB, ssa] = await Promise.all([
    readConfirmedPensionCopyB(state, draft.pension, cacheWorkspaceId),
    readSsaOriginal(cacheWorkspaceId, ssaDocumentId, ssaFacts(retirement), ssaSha256),
  ]);
  if (!pensionCopyB || sources.pension.evidence.copyBSha256 === ssa.attachment.sha256) {
    throw new Error("Confirm two separate original retirement statements.");
  }
  return { pensionCopyB, ssaOriginal: ssa.bytes, ssaSha256: ssa.attachment.sha256 };
}

function preparation(state: GuidedFlowState, draft: GuidedSeniorRetireeDraft) {
  const { sources, personal } = collectRetiree(state, draft);
  if (draft.paperConfirmed !== true || typeof draft.homeConfirmed !== "boolean" || typeof draft.electionFund !== "boolean" ||
      !draft.ssaSha256 || !draft.ssaDocumentId) {
    throw new Error("Confirm the paper return answers and both original retirement statements.");
  }
  const result = calculateOrdinarySeniorRetiree(sources);
  const address = sources.taxpayer.address;
  const paper = {
    taxYear: 2025, firstName: personal.firstName.trim(), middleInitial: personal.middleName?.trim().slice(0, 1),
    lastName: personal.lastName.trim(), ssn: personal.ssn.replaceAll("-", ""), occupation: "Retired",
    street: address.street, apt: address.apt, city: address.city, state: address.state, zip: address.zip,
    usMainHomeMoreThanHalfYear: draft.homeConfirmed, digitalAssetAnswer: false, presidentialElectionFund: draft.electionFund,
    thirdPartyDesignee: false, ipPinAssigned: false, selfPrepared: true,
  };
  // The date of preparation can change between sessions without changing an original.
  const { observedThrough: _checkedToday, ...originalSources } = sources;
  const paStateBoxes = readPARetireePensionStateBoxes(state, draft.pension);
  const confirmation = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([
    originalSources, paper, draft.ssaDocumentId, draft.ssaSha256, ...(paStateBoxes ? [paStateBoxes] : []),
  ]))));
  return { paper, sources, result, confirmation };
}

export async function confirmSingleSeniorRetiree(state: GuidedFlowState, draft: GuidedSeniorRetireeDraft,
  workspace: Parameters<typeof workspaceMatchesSeniorRetireeOriginal>[0], cacheWorkspaceId: string | null) {
  const { ssaSha256 } = await readOriginals(state, draft, workspace, cacheWorkspaceId);
  const next = { ...draft, ssaSha256 };
  return { ...next, confirmation: preparation(state, next).confirmation };
}

/** Replay saved facts for guided navigation. Paper callers also verify the workspace and original PDFs. */
export function readConfirmedSingleSeniorRetireeFacts(state: GuidedFlowState) {
  const draft = state.federalOrdinaryPaperDraft?.seniorRetiree;
  if (!draft?.confirmation) return null;
  try {
    const prepared = preparation(state, draft);
    return prepared.confirmation === draft.confirmation ? { ...prepared, draft } : null;
  } catch {
    return null;
  }
}

export function readConfirmedSingleSeniorRetiree(state: GuidedFlowState, workspace: ReturnWorkspaceRecord) {
  if (!workspaceMatchesSeniorRetireeOriginal(workspace, state.federalOrdinaryPaperDraft?.seniorRetiree?.ssaDocumentId)) return null;
  return readConfirmedSingleSeniorRetireeFacts(state);
}

export async function readConfirmedSingleSeniorRetireeOriginals(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cacheWorkspaceId: string | null) {
  const prepared = readConfirmedSingleSeniorRetiree(state, workspace);
  if (!prepared) throw new Error("Confirm the current 2025 pension and Social Security statements.");
  const originals = await readOriginals(state, prepared.draft, workspace, cacheWorkspaceId);
  return { ...prepared, ...originals };
}
