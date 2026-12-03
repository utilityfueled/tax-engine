// @vitest-environment jsdom
/** Spec: spec/state/pa-ordinary-retiree-refund-paper.yaml#private-applicant-controls. */
import { act, createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { PennsylvaniaW2PaperCopy } from "@/components/pennsylvania-w2-paper-copy";
import { emptyGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { prepareSavedPennsylvaniaRetireeRefundPaper } from "@/lib/saved-pennsylvania-retiree-refund-paper";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { completeRetirementSource } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";
import { mountGuidedPanel } from "./guided-panel-dom";

vi.mock("@/lib/saved-pennsylvania-retiree-refund-paper", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/saved-pennsylvania-retiree-refund-paper")>(),
  prepareSavedPennsylvaniaRetireeRefundPaper: vi.fn(),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("prepares and clears the private PA-40 and payer Copy B through the retiree controls", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-04-01T12:00:00"));
  const prepare = vi.mocked(prepareSavedPennsylvaniaRetireeRefundPaper);
  const packet = { pa40: new Uint8Array([1]), pensionCopyB: new Uint8Array([2]), refund: "100" };
  const firstPreparation = Promise.withResolvers<typeof packet>();
  prepare.mockReturnValueOnce(firstPreparation.promise).mockResolvedValue(packet);
  const fetchBlank = vi.fn().mockResolvedValue(new Response(new Uint8Array([3])));
  vi.stubGlobal("fetch", fetchBlank);
  const create = vi.fn().mockReturnValueOnce("blob:pa40").mockReturnValueOnce("blob:copy-b");
  const revoke = vi.fn();
  class PaperURL extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  }
  vi.stubGlobal("URL", PaperURL);
  const state = ordinaryW2Interview(2025);
  Object.assign(state.segmentation, { stateCode: "PA", incomeTypes: ["retirement", "social-security"] });
  state.sectionData["income-retirement"] = { entries: [{ ...completeRetirementSource, stateTaxReporting: "single", state: "PA", stateWithheld: "100.23" }] };
  const facts = emptyGuidedPAOrdinaryReturnFacts();
  facts.sourceFactsConfirmed = true;
  Object.assign(facts.timing, { kind: "expected", returnKind: "original", asOfDate: "2026-04-01", date: "2026-04-01",
    filingExtension: "none", paymentExtension: "none", remainingTaxPayment: { status: "no_remaining_tax", sourceReference: "Test records" } });
  facts.useTax.status = "none";
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paOrdinaryReturnFacts: facts };
  const workspace = createWorkspaceRecord("pa-retiree-refund-ui");
  workspace.returnSummary.targetTaxYear = 2025;
  const templateURL = "/api/private/template?form=pa-40";
  const props = { workspace, cacheWorkspaceId: workspace.id, templateURL };
  const panel = await mountGuidedPanel(createElement(PennsylvaniaW2PaperCopy, { ...props, state }));
  try {
    expect(panel.container.querySelector('[role="status"]')?.textContent).toMatch(/voluntary Pennsylvania refund records/i);
    expect(panel.container.querySelector("button")).toBeNull();
    const ready = structuredClone(state);
    const readyFacts = ready.sectionData["state-return"]?.paOrdinaryReturnFacts;
    if (!readyFacts) throw new Error("Expected current PA facts");
    readyFacts.voluntaryRetireeRefund = { recordsReference: "Refund claim history", reviewedThrough: "2026-04-01",
      noOtherFilingRequirement: true, noPriorClaimOrReturn: true, noWithholdingCorrection: true };
    await panel.render(createElement(PennsylvaniaW2PaperCopy, { ...props, state: ready }));
    const confirm = panel.container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!confirm) throw new Error("Expected confirmation control");
    await act(async () => confirm.click());
    await panel.click("Prepare PA-40 and 1099-R");
    expect(fetchBlank).toHaveBeenCalledExactlyOnceWith(templateURL, { cache: "no-store" });
    expect(prepare).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      state: ready, workspace, cacheWorkspaceId: workspace.id, template: new Uint8Array([3]),
      paper: expect.objectContaining({ paperIdentityConfirmed: true }),
    }));
    const refreshed = structuredClone(workspace);
    await panel.render(createElement(PennsylvaniaW2PaperCopy, { ...props, state: structuredClone(ready), workspace: refreshed }));
    expect(panel.container.querySelector("a")).toBeNull();
    expect(panel.container.textContent).toMatch(/Preparing Pennsylvania papers/);
    await act(async () => firstPreparation.resolve(packet));
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(prepare.mock.calls[1]?.[0].workspace).toBe(refreshed);
    expect(Array.from(panel.container.querySelectorAll("a"), link => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Download PA-40", "blob:pa40"], ["Download original 1099-R", "blob:copy-b"],
    ]);
    expect(panel.container.textContent).toMatch(/attach the original Form 1099-R Copy B/);
    expect(panel.container.textContent).toMatch(/line 30: \$100/);
    vi.setSystemTime(new Date("2026-04-02T00:01:00"));
    const download = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => { panel.container.querySelector("a")?.dispatchEvent(download); });
    expect(download.defaultPrevented).toBe(true);
    expect(panel.container.querySelector("a")).toBeNull();
    expect(revoke.mock.calls).toEqual([["blob:pa40"], ["blob:copy-b"]]);
    for (const [stateCode, withholding] of [["PA", "0"], ["OH", "100.23"], ["PA", "100.234"]]) {
      const ineligible = structuredClone(ready);
      const pension = ineligible.sectionData["income-retirement"]?.entries[0];
      if (!pension) throw new Error("Expected the pension entry");
      Object.assign(pension, { state: stateCode, stateWithheld: withholding });
      await panel.render(createElement(PennsylvaniaW2PaperCopy, { ...props, state: ineligible }));
      expect(panel.container.querySelector('[aria-label="Private Pennsylvania paper return"]')).toBeNull();
    }
  } finally {
    await panel.dispose();
  }
});
