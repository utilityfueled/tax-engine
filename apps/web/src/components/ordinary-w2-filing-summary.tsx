"use client";

import { calculateGuidedJointReturn, hasHouseholdWagePaperFacts, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { hasTwoEmployerPaperFacts, prepareGuidedTwoEmployerPaperReturn, workspaceMatchesTwoW2Originals } from "@/lib/guided-two-employer-paper";
import { hasGuidedBankInterestPaperFacts } from "@/lib/guided-bank-interest-paper";
import { hasGuidedUnemploymentPaperFacts } from "@/lib/guided-unemployment-paper";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { workspaceMatchesOrdinaryW2Original } from "@/lib/ordinary-w2-workspace-original";
import { useMemo } from "react";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import {
  prepareGuidedFederalUnemploymentReturn, canCollectGuidedFederalOrdinaryPaperSources,
  prepareGuidedFederalBankInterestReturn, prepareGuidedFederalOrdinaryPaperReturn, hasGuidedEducatorPaperFacts, prepareGuidedFederalEducatorPaperReturn,
} from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithUnemployment, calculateTwoOrdinaryW2Form1040, calculateOrdinaryW2WithBankInterest, calculateOrdinaryW2Form1040, calculateOrdinaryW2Form1040WithEducatorExpense } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { currentLocalCivilDate } from "@/utils/civil-date.js";

export function OrdinaryW2FilingSummary({ state, workspace }: { state: GuidedFlowState; workspace: ReturnWorkspaceRecord }) {
  const summary = useMemo(() => {
    if (!canCollectGuidedFederalOrdinaryPaperSources(state)) return null;
    const joint = hasHouseholdWagePaperFacts(state);
    if (joint || hasTwoEmployerPaperFacts(state)) {
      const inputs = joint ? prepareGuidedJointWageReturn(state) : prepareGuidedTwoEmployerPaperReturn(state);
      if (!inputs || !workspaceMatchesTwoW2Originals(workspace, inputs.paper)) {
        return { message: joint ? "Confirm each spouse’s filing choices and the W-2 originals in the guided interview." : "Confirm both employers’ W-2 originals and the federal paper return details in the guided interview." };
      }
      try {
        const result = (joint ? calculateGuidedJointReturn : calculateTwoOrdinaryW2Form1040)(inputs.sources, inputs.workpaper, currentLocalCivilDate());
        return { result, joint: state.segmentation.filingStatus === "mfj", headHousehold: state.segmentation.filingStatus === "hoh", two: true, delivery: inputs.paper.originalW2s.some(w2 => w2.copyBDelivery === "separate-paper") ? "separate-paper" : "uploaded-original" };
      } catch {
        return { message: "Review both original W-2s and the federal paper return details." };
      }
    }
    const educator = hasGuidedEducatorPaperFacts(state);
    const bank = hasGuidedBankInterestPaperFacts(state);
    const government = hasGuidedUnemploymentPaperFacts(state);
    const inputs = government ? prepareGuidedFederalUnemploymentReturn(state) : bank ? prepareGuidedFederalBankInterestReturn(state) : educator ? prepareGuidedFederalEducatorPaperReturn(state) : prepareGuidedFederalOrdinaryPaperReturn(state);
    if (!inputs) return { message: government ? "Confirm your W-2, government Form 1099-G and federal paper return details in the guided interview." : bank ? "Confirm your W-2, bank Form 1099-INT and federal paper return details in the guided interview." : educator
      ? "Confirm your W-2, educator worksheet and federal paper return details in the guided interview."
      : "Confirm your W-2 and federal paper return details in the guided interview." };
    if (!workspaceMatchesOrdinaryW2Original(workspace, inputs.paper)) {
      return { message: "Reconcile the documents in this workspace with the single W-2 you confirmed." };
    }
    try {
      const observedThrough = currentLocalCivilDate();
      const result = government ? calculateOrdinaryW2WithUnemployment(inputs.sources, inputs.workpaper, observedThrough).form1040
        : bank ? calculateOrdinaryW2WithBankInterest(inputs.sources, inputs.workpaper, observedThrough) : educator ? calculateOrdinaryW2Form1040WithEducatorExpense(inputs.sources, inputs.workpaper, observedThrough).form1040
        : calculateOrdinaryW2Form1040(inputs.sources, inputs.workpaper, observedThrough);
      return { result, educator, bank, government, delivery: inputs.paper.originalW2.copyBDelivery };
    } catch {
      return { message: "Your confirmed facts require a calculation beyond the single-W-2 paper return." };
    }
  }, [state, workspace]);
  if (!summary) return null;
  const lines = summary.result?.lines;
  const annualHold = state.taxYear === 2026;
  return (
    <section aria-label="Federal paper filing copy">
      <h3>Federal Form 1040</h3>
      {lines ? (
        <>
          <p>{annualHold ? "Estimated amounts using the draft 2026 IRS tax table." : "Amounts using the final 2025 IRS tax table."}</p>
          <dl className="fact-list">
            <div><dt>Wages · line 1a</dt><dd>${lines["1a"]}</dd></div>
            {summary.government && <div><dt>Unemployment compensation · Schedule 1 line 7 and Form 1040 line 8</dt><dd>${lines["8"]}</dd></div>}
            {summary.bank && <>
              <div><dt>Taxable bank interest · line 2b</dt><dd>${lines["2b"]}</dd></div>
              <div><dt>Adjusted gross income · line 11b</dt><dd>${lines["11b"]}</dd></div>
            </>}
            {summary.educator && <div><dt>Educator expenses · Schedule 1 line 26 and Form 1040 line 10</dt><dd>${lines["10"]}</dd></div>}
            {lines["19"] && <div><dt>Child tax credit · Schedule 8812 and line 19</dt><dd>${lines["19"]}</dd></div>}
            <div><dt>Tax · line 16</dt><dd>${lines["16"]}</dd></div>
            <div><dt>Federal withholding · line 25a</dt><dd>${lines["25a"]}</dd></div>
            {summary.government && <>
              <div><dt>Form 1099-G withholding · line 25b</dt><dd>${lines["25b"]}</dd></div>
              <div><dt>Total withholding · line 25d</dt><dd>${lines["25d"]}</dd></div>
            </>}
            {lines["34"] ? <div><dt>Overpayment · line 34</dt><dd>${lines["34"]}</dd></div>
              : <div><dt>Amount due · line 37</dt><dd>${lines["37"] ?? "0"}</dd></div>}
          </dl>
          <p>{summary.headHousehold ? "Sign and date Form 1040 and attach Schedule 8812 and your W-2 Copy B." : summary.joint ? "Both spouses must sign and date the printed Form 1040. Attach each employee Copy B." : summary.two ? "Keep both employers’ confirmed W-2 Copy B originals to attach to your signed return." : summary.delivery === "separate-paper" ? "Keep your paper W-2 Copy B to attach to your signed return." : "Keep the confirmed W-2 Copy B with your return."}</p>
        </>
      ) : <p>{summary.message}</p>}
      <p>{annualHold
        ? "A filing copy is unavailable until the final 2026 IRS Form 1040 instructions and tax table have been verified and this return has passed independent filing review."
        : "A filing copy is unavailable until this return has passed independent filing review."}</p>
    </section>
  );
}
