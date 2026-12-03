/** Spec: spec/state/pa-ordinary-retiree-refund-paper.yaml#saved-applicant-issuance. */
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { calculatePAOrdinaryReturn } from "@/engine/state/pa-ordinary-return.js";
import { matchesPublishedPASchoolDistrict } from "@/engine/state/pa-school-district-catalog.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import type { PAOrdinaryReturnFacts } from "@/models/pa-ordinary-return-facts.js";
import { fillPennsylvaniaRetireePA40 } from "@/pdf/ordinary-retiree-paper-pa40.js";
import type { OrdinaryPennsylvaniaPaperIdentity } from "@/pdf/ordinary-w2-paper-pa40.js";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date.js";
import { parseGuidedCurrency } from "./guided-currency";
import { hasPARetireePensionStateBoxes, readPARetireePensionStateBoxes } from "./guided-employer-pension";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { hasGuidedSingleSeniorRetiree, readConfirmedSingleSeniorRetireeOriginals } from "./guided-single-senior-retiree";
import { buildGuidedStateOriginals } from "./guided-state-engine-inputs";

export function hasPennsylvaniaRetireeRefundApplicant(state: GuidedFlowState) {
  if (!hasGuidedSingleSeniorRetiree(state) || !hasPARetireePensionStateBoxes(state)) return false;
  const withholding = state.sectionData["income-retirement"]?.entries[0]?.stateWithheld?.trim().replaceAll(",", "") ?? "";
  return /^\d{1,12}(?:\.\d{1,2})?$/u.test(withholding) && parseGuidedCurrency(withholding).gt(0);
}

export function pennsylvaniaRetireeRefundHold(facts: PAOrdinaryReturnFacts | undefined, today: string) {
  const timing = facts?.timing;
  if (!facts || !timing || timing.kind !== "expected" || timing.returnKind !== "original" || timing.asOfDate !== today ||
    !isActualDate(timing.date) || timing.date < today || timing.date >= "2028-01-01" || timing.filingExtension !== "none" ||
    timing.paymentExtension !== "none" || timing.remainingTaxPayment.status !== "no_remaining_tax") {
    return "Confirm current Pennsylvania records and an expected original filing date from today through December 31, 2027.";
  }
  const claim = facts.voluntaryRetireeRefund;
  if (facts.sourceFactsConfirmed !== true || !claim?.recordsReference.trim() || claim.reviewedThrough !== today ||
    claim.noOtherFilingRequirement !== true || claim.noPriorClaimOrReturn !== true || claim.noWithholdingCorrection !== true) {
    return "Confirm today's voluntary Pennsylvania refund records, prior claim history and that the original withholding has no correction.";
  }
  if (facts.useTax.status !== "none") return "Confirm there is no Pennsylvania use tax to prepare this refund-only copy.";
  return null;
}

/** Reopen the current confirmed original attachments and render a separate private PA-40. */
export async function prepareSavedPennsylvaniaRetireeRefundPaper(args: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string;
  template: Uint8Array;
  paper: OrdinaryPennsylvaniaPaperIdentity;
}) {
  const { state, workspace, cacheWorkspaceId, template, paper } = args;
  if (!hasPennsylvaniaRetireeRefundApplicant(state) || workspace.returnSummary.targetTaxYear !== 2025) {
    throw new Error("Confirm the 2025 Pennsylvania pension and Social Security return.");
  }
  const today = currentLocalCivilDate();
  const stateReturn = state.sectionData["state-return"];
  const hold = pennsylvaniaRetireeRefundHold(stateReturn?.paOrdinaryReturnFacts, today);
  if (hold) throw new Error(hold);
  const residence = stateReturn?.paResidencySources?.residency;
  if (residence?.status !== "resident" || residence.dec31PrincipalResidenceState !== "PA" ||
    !matchesPublishedPASchoolDistrict(residence.schoolDistrictCode, residence.schoolDistrictName)) {
    throw new Error("Confirm your full-year Pennsylvania residency and published December 31 school district and code.");
  }
  const pensionBoxes = readPARetireePensionStateBoxes(state, state.federalOrdinaryPaperDraft?.seniorRetiree?.pension);
  if (!pensionBoxes) throw new Error("Match the Pennsylvania withholding and payer boxes on your original pension Copy B.");
  const federal = await readConfirmedSingleSeniorRetireeOriginals(state, workspace, cacheWorkspaceId);
  const raw = buildTaxInputFromGuidedData(state);
  if (!raw) throw new Error("Complete the saved Pennsylvania return and original sources.");
  // A separate local income tax return has no bearing on the PA-40 refund.
  const paState = stateReturn?.paLocalEITSources
    ? { ...state, sectionData: { ...state.sectionData, "state-return": { ...stateReturn, paLocalEITSources: undefined } } } : state;
  const input = buildGuidedStateOriginals(TaxYearInputSchema.parse(raw), paState);
  const facts = input.paOrdinaryReturnFacts, completion = input.paOrdinaryReturnCompletionSources;
  if (!facts?.paperName || !completion) throw new Error("Confirm the current Pennsylvania tax records and paper identity.");
  const officialHold = pennsylvaniaRetireeRefundHold(facts, today);
  if (officialHold) throw new Error(officialHold);
  const payment = input.paResidencySources?.retirementSources?.statements[0]?.qualification.distributionDate;
  const pensionEvidence = federal.sources.pension.evidence;
  if (!("firstPaymentDate" in pensionEvidence) || payment !== pensionEvidence.firstPaymentDate) {
    throw new Error("Match the first Pennsylvania pension payment date to the confirmed federal statement.");
  }
  const result = calculatePAOrdinaryReturn(input, facts, completion);
  const { address } = input.taxpayer;
  const { firstName, lastName, middleInitial, ssn } = facts.paperName;
  const pa40 = await fillPennsylvaniaRetireePA40({ result, template, pensionStateWithholding: pensionBoxes.withheld,
    identity: { ...paper, firstName, lastName, middleInitial, ssn, ...address, schoolDistrictName: residence.schoolDistrictName } });
  if (currentLocalCivilDate() !== today) throw new Error("Confirm the current Pennsylvania refund records again for today's date.");
  return { pa40, pensionCopyB: federal.pensionCopyB, refund: result.refundDisposition.refund.toFixed(0) };
}
