import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { calculateOhioOrdinarySeniorRetireeSettlement } from "@/engine/state/oh-ordinary-senior-retiree-settlement";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { meaningful } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import type { OhioSeniorRetireeDistrictDraft } from "./guided-ohio-senior-retiree-district";
import { readOhioSeniorRetireeIncomeTaxDetails, readSavedOhioSeniorRetireeIncomeTax } from "./guided-ohio-senior-retiree-income-tax";

export interface OhioSeniorRetireeSettlementDraft {
  taxYear: string;
  accountOwnerLast4: string;
  sourceReference: string;
  observationDate: string;
  estimatedPayments: string;
  extensionPayments: string;
  appliedPriorOverpayment: string;
  originalReturnAndNoOtherActivityConfirmed: boolean | null;
  payElectronicallyWithReturn: boolean | null;
  confirmation?: string;
}

/** Spec: state/oh-ordinary-senior-retiree-settlement.yaml. */
function exclusiveDistrict(state: GuidedFlowState) {
  const data = state.sectionData["state-return"];
  const residence = data?.ohioResidency;
  if (!data?.ohioSeniorRetireeDistrict || data.ohioPayments || data.ohioSchoolDistrict || data.ohioReturnHeaderSources ||
    data.ohioInterestAllocation || data.ohioRetirementCredit || data.ohioReciprocalWages || data.ohio2026SchoolSources ||
    data.ohio2026OrdinaryEmployment || data.lastConfirmedOHScheduleAPaymentYear || data.lastConfirmedOHSchoolScheduleAPaymentYear ||
    data.stateEstimatedPayments?.length || meaningful(data.additionalStateWithholding) ||
    data.additionalStateWithholdingEntries?.length || residence?.residentCreditSources || residence?.businessSources ||
    residence?.unemploymentPaymentSource || residence?.unemploymentPaymentSchedule ||
    residence?.owners.some(owner => owner.stateAdditions.length || owner.stateDeductions.length)) {
    throw new Error("Resolve the other Ohio state or local sources before preparing this filing copy.");
  }
  return data.ohioSeniorRetireeDistrict;
}

function prepare(district: OhioSeniorRetireeDistrictDraft, draft: OhioSeniorRetireeSettlementDraft,
  income: ReturnType<typeof readSavedOhioSeniorRetireeIncomeTax>) {
  if (!/^\d{4}$/u.test(draft.accountOwnerLast4) || !income.federal.paper.ssn.endsWith(draft.accountOwnerLast4)) {
    throw new Error("Match the last four digits on the Ohio account records to the verified retirement return.");
  }
  const account = {
    taxYear: draft.taxYear === "2025" ? 2025 : null,
    sourceReference: draft.sourceReference.trim(),
    observationDate: draft.observationDate,
    estimatedPayments: draft.estimatedPayments.trim(),
    extensionPayments: draft.extensionPayments.trim(),
    appliedPriorOverpayment: draft.appliedPriorOverpayment.trim(),
    originalReturnAndNoOtherActivityConfirmed: draft.originalReturnAndNoOtherActivityConfirmed,
    payElectronicallyWithReturn: draft.payElectronicallyWithReturn,
  };
  // The confirmed pension PDF has no state or local withholding and the SSA-1099 has no such boxes.
  // Paper callers replay the source PDFs before applying this saved known-absence result.
  const result = calculateOhioOrdinarySeniorRetireeSettlement(income.result, account, true, currentLocalCivilDate());
  const confirmation = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([
    "2025-ohio-senior-retiree-settlement-v1", income.confirmation, account, draft.accountOwnerLast4,
  ]))));
  return { result, confirmation, filingDate: account.observationDate, county: district.county };
}

export async function confirmOhioSeniorRetireeSettlement(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cacheWorkspaceId: string | null, draft: OhioSeniorRetireeSettlementDraft) {
  const district = exclusiveDistrict(state);
  const income = await readOhioSeniorRetireeIncomeTaxDetails(state, workspace, cacheWorkspaceId);
  const { confirmation } = prepare(district, draft, income);
  return { ...draft, confirmation };
}

function checkedSettlement(district: OhioSeniorRetireeDistrictDraft, income: ReturnType<typeof readSavedOhioSeniorRetireeIncomeTax>) {
  const draft = district.settlement;
  if (!draft?.confirmation) throw new Error("Confirm the Ohio payments and filing day in the guided State Return section.");
  const prepared = prepare(district, draft, income);
  if (draft.confirmation !== prepared.confirmation) throw new Error("Reconfirm the current Ohio payments and filing day.");
  return prepared;
}

/** Guided navigation checks the saved facts. The download path independently re-reads both PDFs. */
export function ohioSeniorRetireeSettlementNavigationErrors(state: GuidedFlowState): Record<string, string> {
  try {
    checkedSettlement(exclusiveDistrict(state), readSavedOhioSeniorRetireeIncomeTax(state));
    return {};
  } catch (error) {
    return { ohioSeniorRetireeSettlement: error instanceof Error ? error.message : "Review the current Ohio retirement payment records." };
  }
}

export async function readOhioSeniorRetireeSettlement(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cacheWorkspaceId: string | null) {
  const district = exclusiveDistrict(state);
  const income = await readOhioSeniorRetireeIncomeTaxDetails(state, workspace, cacheWorkspaceId);
  return { ...checkedSettlement(district, income), income };
}
