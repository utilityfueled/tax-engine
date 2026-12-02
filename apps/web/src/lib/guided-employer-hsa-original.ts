import { d } from "@/utils/decimal";
import { isStartedW2 } from "./guided-w2-facts";
import { parseGuidedCurrency } from "./guided-currency";
import type { GuidedFlowState } from "./guided-interview-flow";
import type { W2Box12Entry } from "./uploaded-document-detection";

export function hasGuidedEmployerHsa(state: GuidedFlowState) {
  return state.segmentation.lifeEvents.includes("hsa-contributions") || Boolean(state.sectionData.adjustments?.hsaAccounts?.length);
}

export function reconcileHsaPayrollOriginal(entries: readonly W2Box12Entry[] | null, payroll?: string, worksheet?: string) {
  const employer = entries?.filter(entry => entry.code === "W");
  if (!employer || employer.length > 1 || entries?.some(entry => !["W","DD"].includes(entry.code)) ||
      !payroll?.trim() || !worksheet?.trim() || !parseGuidedCurrency(payroll).eq(employer[0]?.amount ?? "0") ||
      !parseGuidedCurrency(worksheet).eq(employer[0]?.amount ?? "0")) {
    throw new Error("Match all four Box 12 entries on the original Copy B with Code W on your W-2 and employer HSA worksheet. Keep personal deposits separate.");
  }
}

export function assertGuidedHsaCopyB(state: GuidedFlowState, actual: {box12Entries: readonly W2Box12Entry[] | null}) {
  const {box12Entries} = actual;
  if (hasGuidedEmployerHsa(state)) {
    const wage = state.sectionData["income-w2"]?.entries.filter(isStartedW2)[0];
    reconcileHsaPayrollOriginal(box12Entries, wage?.box12CodeW, state.sectionData.adjustments?.hsaAccounts?.[0]?.employerW2Contributions);
  } else if (!box12Entries || box12Entries.some(entry => entry.code === "W" && d(entry.amount).gt(0))) {
    throw new Error("Review Box 12 on your original W-2 and complete the HSA worksheet for any reported Code W contributions.");
  }
}
