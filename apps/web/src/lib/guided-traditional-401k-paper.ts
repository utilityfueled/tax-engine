import Decimal from "decimal.js";
import { Traditional401kWorkpaperSchema } from "@/engine/forms/ordinary-w2-traditional-401k";
import type { GuidedFlowState } from "./guided-interview-flow";

export interface GuidedTraditional401kDraft {
  plan?: "" | "traditional-non-simple-401k" | "non-simple-401k-with-designated-roth" | "other";
  planSourceReference?: string;
  totalElectiveDeferrals?: string;
  onlyPlanConfirmed?: boolean | null;
  noExcessOrCorrectiveDistributionsConfirmed?: boolean | null;
}

export function isSingleWagePlanReturn(state: GuidedFlowState, wageCount: number) {
  return state.segmentation.filingStatus === "single" && wageCount === 1 && state.segmentation.incomeTypes.length === 1
    && state.segmentation.incomeTypes[0] === "w2-wages" && state.segmentation.lifeEvents.length === 0;
}

export function readTraditional401kPlan(state: GuidedFlowState, wageCount: number, codeD: string, codeAA: string, draft?: GuidedTraditional401kDraft) {
  const roth = new Decimal(codeAA);
  const total = new Decimal(codeD).plus(roth);
  if (!draft && total.isZero()) return undefined;
  const recorded = draft?.totalElectiveDeferrals?.trim() ?? "";
  const checked = Traditional401kWorkpaperSchema.safeParse({ ...draft, totalElectiveDeferrals: recorded.replaceAll(",", "") });
  if (!isSingleWagePlanReturn(state, wageCount) || !checked.success || !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/u.test(recorded)) {
    throw new Error("Review the plan type, annual deferrals and corrections on the employer plan record.");
  }
  const amount = new Decimal(checked.data.totalElectiveDeferrals);
  if (amount.lte(0) || !amount.eq(total) || roth.gt(0) !== (checked.data.plan === "non-simple-401k-with-designated-roth")) {
    throw new Error("Match the plan type and total employee deferrals to Box 12 codes D and AA on your W-2.");
  }
  return { ...checked.data, totalElectiveDeferrals: amount.toFixed(2) };
}
