import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { calculateOhioOrdinarySeniorRetiree } from "@/engine/state/oh-ordinary-senior-retiree-calculation";
import type { GuidedFlowState } from "./guided-interview-flow";
import { readOhioSeniorRetireeDistrict } from "./guided-ohio-senior-retiree-district";
import { readConfirmedSingleSeniorRetireeOriginals } from "./guided-single-senior-retiree";

export interface OhioSeniorRetireeIncomeTaxDraft {
  pensionOnAccountOfRetirement: boolean | null;
  priorLumpSumRetirementCredit: boolean | null;
  priorLumpSumDistributionCredit: boolean | null;
  otherOhioAdjustmentsOrCredits: boolean | null;
  onlyUnreimbursedSsaMedicare: boolean | null;
  confirmation?: string;
}

/** Spec: state/oh-ordinary-senior-retiree-calculation.yaml. */
async function prepareIncomeTax(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cacheWorkspaceId: string | null, draft: OhioSeniorRetireeIncomeTaxDraft) {
  const districtConfirmation = state.sectionData["state-return"]?.ohioSeniorRetireeDistrict?.confirmation;
  if (!districtConfirmation || !readOhioSeniorRetireeDistrict(state, workspace)) {
    throw new Error("Confirm your 2025 Ohio earned-income school district first.");
  }
  const federal = await readConfirmedSingleSeniorRetireeOriginals(state, workspace, cacheWorkspaceId);
  const federalLines = federal.result.form1040.lines;
  const input = {
    taxYear: state.taxYear,
    dateOfBirth: federal.sources.taxpayer.primary.dateOfBirth,
    federalPension: federalLines["5b"],
    federalTaxableSocialSecurity: federalLines["6b"],
    federalAgi: federalLines["11a"],
    medicarePremiums: federal.sources.retirement.evidence.medicarePremiums,
    pensionOnAccountOfRetirement: draft.pensionOnAccountOfRetirement,
    priorLumpSumRetirementCredit: draft.priorLumpSumRetirementCredit,
    priorLumpSumDistributionCredit: draft.priorLumpSumDistributionCredit,
    otherOhioAdjustmentsOrCredits: draft.otherOhioAdjustmentsOrCredits,
    onlyUnreimbursedSsaMedicare: draft.onlyUnreimbursedSsaMedicare,
  };
  const result = calculateOhioOrdinarySeniorRetiree(input);
  const confirmation = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([
    "2025-ohio-senior-retiree-income-tax-v1", districtConfirmation, federal.confirmation, input,
  ]))));
  return { result, confirmation };
}

export async function confirmOhioSeniorRetireeIncomeTax(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cacheWorkspaceId: string | null, draft: OhioSeniorRetireeIncomeTaxDraft): Promise<OhioSeniorRetireeIncomeTaxDraft> {
  const { confirmation } = await prepareIncomeTax(state, workspace, cacheWorkspaceId, draft);
  return { ...draft, confirmation };
}

export async function readOhioSeniorRetireeIncomeTax(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cacheWorkspaceId: string | null) {
  const draft = state.sectionData["state-return"]?.ohioSeniorRetireeDistrict?.incomeTax;
  if (!draft?.confirmation) return null;
  try {
    const { result, confirmation } = await prepareIncomeTax(state, workspace, cacheWorkspaceId, draft);
    return confirmation === draft.confirmation ? result : null;
  } catch {
    return null;
  }
}
