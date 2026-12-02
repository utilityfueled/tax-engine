// @vitest-environment jsdom
/** Spec: spec/federal/ordinary-w2-paper-refund.yaml. */
import React, { act } from "react";
import { expect, it, vi } from "vitest";
import { PrivateW2RefundElection } from "@/components/private-w2-refund-election";
import { PrivateFederalPaperCopy } from "@/components/private-federal-paper-copy";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { mountGuidedPanel } from "./guided-panel-dom";

it("clears bank entries on preparation and requires reconfirmation after editing", async () => {
  const prepare = vi.fn(), edit = vi.fn();
  const element = <PrivateW2RefundElection year={2025} refundAmount="425" pending={false} onPrepare={prepare} onEdit={edit} />;
  const panel = await mountGuidedPanel(element);
  const checkbox = () => {
    const box = panel.container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!box) throw new Error("Missing refund confirmation");
    return box;
  };
  try {
    await panel.change("Routing number", "021000021");
    await panel.change("Account number", "0012-a");
    await panel.change("Account type", "savings");
    await act(async () => checkbox().click());
    await panel.change("Account number", "0012-b");
    expect(checkbox().checked).toBe(false);
    await panel.click("Prepare federal paper copies");
    expect(prepare).not.toHaveBeenCalled();
    await act(async () => checkbox().click());
    await panel.click("Prepare federal paper copies");
    expect(prepare).toHaveBeenCalledWith({ taxYear: 2025, refundAmount: "425", routingNumber: "021000021",
      accountNumber: "0012-b", accountType: "savings", confirmed: true });
    expect(panel.control("Account number").value).toBe("");
    expect(panel.control("Routing number").value).toBe("");
    expect(checkbox().checked).toBe(false);
    expect(edit).toHaveBeenCalled();
    expect(JSON.stringify(localStorage)).not.toContain("0012-");
    expect(JSON.stringify(sessionStorage)).not.toContain("021000021");
  } finally {
    await panel.dispose();
  }
});

it("shows the transient deposit election for a confirmed wage overpayment in the private download panel", async () => {
  function candidate(workspaceId: string, withheld: string) {
    const state = ordinaryW2Interview(2026);
    const entry = state.sectionData["income-w2"]?.entries[0];
    if (!entry) throw new Error("Missing synthetic W-2");
    entry.federalWithheld = withheld;
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(2026));
    const workspace = createWorkspaceRecord(workspaceId);
    workspace.returnSummary.targetTaxYear = 2026;
    return <PrivateFederalPaperCopy state={state} workspace={workspace} cacheWorkspaceId={workspace.id} />;
  }
  const panel = await mountGuidedPanel(candidate("refund-first", "2500"));
  try {
    expect(panel.container.textContent).toContain("Direct deposit of your full $477 refund");
    await panel.change("Account number", "0012-a");
    await panel.render(candidate("refund-second", "2500"));
    expect(panel.control("Account number").value).toBe("");
    await panel.render(candidate("balance", "2000"));
    expect(panel.container.textContent).not.toContain("Routing number");
    expect(panel.container.textContent).toContain("Prepare federal paper copies");
  } finally {
    await panel.dispose();
  }
});
