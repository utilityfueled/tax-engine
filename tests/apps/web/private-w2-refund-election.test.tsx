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

it("discards bank details when the worker elects to credit the full overpayment", async () => {
  const credit = vi.fn(), deposit = vi.fn(), edit = vi.fn();
  const panel = await mountGuidedPanel(<PrivateW2RefundElection year={2025} refundAmount="425"
    pending={false} onPrepare={deposit} onCredit={credit} onEdit={edit} />);
  try {
    await panel.change("Account number", "0012-test");
    const toggle = Array.from(panel.container.querySelectorAll("label"))
      .find(label => label.textContent?.includes("Apply my full overpayment to my 2026 estimated tax"))
      ?.querySelector("input");
    if (!toggle) throw new Error("Missing estimated tax choice");
    await act(async () => toggle.click());
    expect(panel.container.textContent).toContain("Once you file, you cannot change this election");
    expect(panel.container.textContent).not.toContain("Account number");
    await panel.click("Prepare Form 1040 with the estimated tax credit");
    expect(credit).toHaveBeenCalledExactlyOnceWith({taxYear: 2025, estimatedTaxYear: 2026, amount: "425", confirmed: true});
    expect(deposit).not.toHaveBeenCalled();
    await act(async () => toggle.click());
    expect(panel.control("Account number").value).toBe("");
    expect(edit).toHaveBeenCalledTimes(3);
  } finally {
    await panel.dispose();
  }
});

it("requires reconfirmation after changing how much of a refund goes to estimated tax", async () => {
  const prepare = vi.fn();
  const panel = await mountGuidedPanel(<PrivateW2RefundElection year={2025} refundAmount="425" pending={false}
    onPrepare={prepare} onCredit={vi.fn()} onEdit={vi.fn()} />);
  try {
    await panel.change("Amount to apply to 2026 estimated tax (optional)", "100");
    await panel.change("Routing number", "021000021");
    await panel.change("Account number", "0012-b");
    await panel.change("Account type", "savings");
    const confirmation = [...panel.container.querySelectorAll("label")]
      .find(label => label.textContent?.includes("I checked both bank numbers"))?.querySelector("input");
    if (!confirmation) throw new Error("Deposit confirmation missing");
    await act(async () => confirmation.click());
    await panel.change("Amount to apply to 2026 estimated tax (optional)", "200");
    expect(confirmation.checked).toBe(false);
    expect(panel.container.textContent).toContain("deposit $225");
    await act(async () => confirmation.click());
    await panel.click("Prepare federal paper copies");
    expect(prepare).toHaveBeenCalledExactlyOnceWith(
      { taxYear: 2025, refundAmount: "225", routingNumber: "021000021", accountNumber: "0012-b", accountType: "savings", confirmed: true },
      { taxYear: 2025, estimatedTaxYear: 2026, amount: "200", confirmed: true, refundRemainder: true },
    );
    expect(panel.control("Account number").value).toBe("");
  } finally { await panel.dispose(); }
});

it("lets a worker omit bank details after starting a deposit", async () => {
  const onWithoutBank = vi.fn(), onPrepare = vi.fn(), onEdit = vi.fn();
  const panel = await mountGuidedPanel(<PrivateW2RefundElection year={2026} refundAmount="477"
    pending={false} onPrepare={onPrepare} onWithoutBank={onWithoutBank} onEdit={onEdit} />);
  try {
    await panel.change("Account number", "0000123");
    const choice = Array.from(panel.container.querySelectorAll("label")).find(label =>
      label.textContent?.includes("Request my full refund without providing bank details"))?.querySelector("input");
    if (!choice) throw new Error("Missing refund choice");
    await act(async () => choice.click());
    expect(panel.container.textContent).toContain("CP53E");
    expect(panel.container.textContent).not.toContain("Routing number");
    await panel.click("Prepare Form 1040 without bank details");
    expect(onWithoutBank).toHaveBeenCalledWith({ taxYear: 2026, refundAmount: "477", confirmed: true });
    expect(onPrepare).not.toHaveBeenCalled();
    await act(async () => choice.click());
    expect(panel.control("Account number").value).toBe("");
    expect(onEdit).toHaveBeenCalled();
  } finally { await panel.dispose(); }
});
