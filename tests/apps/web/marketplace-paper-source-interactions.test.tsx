// @vitest-environment jsdom
// Spec: spec/federal/ordinary-w2-marketplace-2026-original.yaml
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FederalOrdinaryPaperSourceDetails } from "@/components/guided-interview/federal-ordinary-paper-source-details";
import { confirmGuidedFederalOrdinaryPaperDraft, inspectGuided2026MarketplaceOriginal } from "@/lib/guided-federal-ordinary-paper-sources";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { emptyCreditsData } from "@/lib/guided-interview-flow";
import { emptyPremiumTaxCreditFacts } from "@/lib/guided-premium-tax-credit-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";

vi.mock("@/lib/guided-federal-ordinary-paper-sources", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/guided-federal-ordinary-paper-sources")>();
  return { ...actual,
    inspectGuided2026MarketplaceOriginal: vi.fn(),
    confirmGuidedFederalOrdinaryPaperDraft: vi.fn((...[, draft]) => ({ ...draft, confirmation: "verified" })),
  };
});

it("discards a delayed Marketplace confirmation on navigation or workspace change", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const state = ordinaryW2Interview(2026);
  state.sectionData.credits = { ...emptyCreditsData, premiumTaxCredit: emptyPremiumTaxCreditFacts };
  state.federalOrdinaryPaperDraft = ordinaryW2PaperFacts(2026);
  const first = createWorkspaceRecord("marketplace-source-first");
  const second = createWorkspaceRecord("marketplace-source-second");
  const save = vi.fn();
  const inFlight: Array<() => void> = [];
  vi.mocked(inspectGuided2026MarketplaceOriginal).mockImplementation(() => new Promise(resolve =>
    inFlight.push(() => resolve({ documentId:"source", sha256:"a".repeat(64) })),
  ));
  const confirmationButton = () => {
    const button = [...container.querySelectorAll("button")].find(candidate => /Confirm federal estimate details|Checking the originals/.test(candidate.textContent ?? ""));
    if (!button) throw new Error("No confirmation button.");
    return button;
  };
  const review = (workspace: typeof first) => createElement(FederalOrdinaryPaperSourceDetails, {
    state, workspace, documentCacheWorkspaceId: workspace.id, onStateChange: save,
  });
  try {
    await act(async () => root.render(review(first)));
    await act(async () => confirmationButton().click());
    expect(inFlight).toHaveLength(1);
    expect(confirmationButton().textContent).toBe("Checking the originals…");
    await act(async () => root.render(review(second)));
    expect(confirmationButton().textContent).toBe("Confirm federal estimate details");
    await act(async () => confirmationButton().click());
    expect(inFlight).toHaveLength(2);
    await act(async () => inFlight[0]());
    expect(save).not.toHaveBeenCalled();
    expect(confirmationButton().textContent).toBe("Checking the originals…");
    await act(async () => inFlight[1]());
    expect(save).toHaveBeenCalledTimes(1);
    expect(confirmGuidedFederalOrdinaryPaperDraft).toHaveBeenLastCalledWith(
      state, expect.objectContaining({marketplaceAttachment: { documentId:"source", sha256:"a".repeat(64) }}), undefined, second, "estimate",
    );
    await act(async () => confirmationButton().click());
    await act(async () => root.render(null));
    await act(async () => inFlight[2]());
    expect(save).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
