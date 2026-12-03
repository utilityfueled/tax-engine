import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { calculateOhioOrdinarySeniorRetiree } from "@/engine/state/oh-ordinary-senior-retiree-calculation";
import type { GuidedFlowState } from "./guided-interview-flow";
import { readOhioSeniorRetireeDistrict } from "./guided-ohio-senior-retiree-district";
import { readConfirmedSingleSeniorRetireeFacts, readConfirmedSingleSeniorRetireeOriginals } from "./guided-single-senior-retiree";

export interface OhioSeniorRetireeIncomeTaxDraft {
  pensionOnAccountOfRetirement: boolean | null;
  priorLumpSumRetirementCredit: boolean | null;
  priorLumpSumDistributionCredit: boolean | null;
  otherOhioAdjustmentsOrCredits: boolean | null;
  onlyUnreimbursedSsaMedicare: boolean | null;
  confirmation?: string;
}

/** Spec: state/oh-ordinary-senior-retiree-calculation.yaml. */
function prepareIncomeTax(state: GuidedFlowState, draft: OhioSeniorRetireeIncomeTaxDraft,
  district: ReturnType<typeof readOhioSeniorRetireeDistrict>, federal: ReturnType<typeof readConfirmedSingleSeniorRetireeFacts>) {
  const districtConfirmation = state.sectionData["state-return"]?.ohioSeniorRetireeDistrict?.confirmation;
  if (!districtConfirmation || !district) {
    throw new Error("Confirm your 2025 Ohio earned-income school district first.");
  }
  if (!federal) throw new Error("Confirm your current pension and Social Security statements.");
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
  // Existing zero-deduction returns keep their saved Ohio confirmation.
  // A positive deduction requires reconfirming the full premium payment facts.
  const version = result.lines.medicalDeduction.gt(0) ?
    "2025-ohio-senior-retiree-income-tax-v2" : "2025-ohio-senior-retiree-income-tax-v1";
  const confirmation = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([
    version, districtConfirmation, federal.confirmation, input,
  ]))));
  return { result, confirmation, district };
}

export async function confirmOhioSeniorRetireeIncomeTax(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cacheWorkspaceId: string | null, draft: OhioSeniorRetireeIncomeTaxDraft): Promise<OhioSeniorRetireeIncomeTaxDraft> {
  const district = readOhioSeniorRetireeDistrict(state, workspace);
  if (!district) throw new Error("Confirm your 2025 Ohio earned-income school district first.");
  const federal = await readConfirmedSingleSeniorRetireeOriginals(state, workspace, cacheWorkspaceId);
  const { confirmation } = prepareIncomeTax(state, draft, district, federal);
  return { ...draft, confirmation };
}

function checkedIncomeTax(state: GuidedFlowState, district: ReturnType<typeof readOhioSeniorRetireeDistrict>,
  federal: ReturnType<typeof readConfirmedSingleSeniorRetireeFacts>) {
  const draft = state.sectionData["state-return"]?.ohioSeniorRetireeDistrict?.incomeTax;
  if (!draft?.confirmation) throw new Error("Confirm the current Ohio income tax calculation.");
  const prepared = prepareIncomeTax(state, draft, district, federal);
  if (prepared.confirmation !== draft.confirmation) throw new Error("Reconfirm your current Ohio income tax calculation.");
  return prepared;
}

export function readSavedOhioSeniorRetireeIncomeTax(state: GuidedFlowState) {
  const federal = readConfirmedSingleSeniorRetireeFacts(state);
  if (!federal) throw new Error("Confirm your current pension and Social Security statements.");
  return { ...checkedIncomeTax(state, readOhioSeniorRetireeDistrict(state), federal), federal };
}

export async function readOhioSeniorRetireeIncomeTaxDetails(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cacheWorkspaceId: string | null) {
  const federal = await readConfirmedSingleSeniorRetireeOriginals(state, workspace, cacheWorkspaceId);
  return { ...checkedIncomeTax(state, readOhioSeniorRetireeDistrict(state, workspace), federal), federal };
}

export async function readOhioSeniorRetireeIncomeTax(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cacheWorkspaceId: string | null) {
  try {
    return (await readOhioSeniorRetireeIncomeTaxDetails(state, workspace, cacheWorkspaceId)).result;
  } catch {
    return null;
  }
}
