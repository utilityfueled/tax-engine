import type { GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { isStartedUnemployment } from "./guided-unemployment-facts";

export function hasGuidedUnemploymentPaperFacts(state: GuidedFlowState) {
  const types = state.segmentation.incomeTypes;
  return types.length === 2 && types.includes("w2-wages") && types.includes("unemployment");
}

export function readUnemploymentPaperSource(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft, canonical: unknown[] | undefined) {
  const data = state.sectionData["income-unemployment"];
  const entries = data?.entries?.filter(isStartedUnemployment);
  const source = entries?.[0], record = canonical?.[0];
  const reference = source?.accountReference?.trim();
  const ssn = state.sectionData["personal-info"]?.ssn?.replaceAll("-", "");
  if (!source || entries?.length !== 1 || !record || typeof record !== "object" || canonical?.length !== 1 || !reference || reference === draft.sourceReference.trim()
    || data?.cashFarm || data?.taxRefund || data?.refundRecoveries || state.segmentation.lifeEvents.length
    || source.accountHolder !== "primary" || source.recipientTaxIdLast4 !== ssn?.slice(-4)
    || source.sourceFactsConfirmed !== true || draft.governmentReturnConfirmed !== true || source.stateTaxReporting !== "none") {
    throw new Error("Check the payer, recipient and amounts on your one government Form 1099-G, then confirm your federal paper sources.");
  }
  return { reference, record: Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined)) };
}
