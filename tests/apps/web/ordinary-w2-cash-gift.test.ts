/** Spec: spec/federal/ordinary-w2-cash-gift.yaml */
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { emptyDonationEntry, parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalCashGiftReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { prepareSavedCashGiftPacket } from "@/lib/saved-cash-gift-paper";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";

function giftReturn(year: 2025 | 2026, amount = "1200") {
  const state = ordinaryW2Interview(year);
  const deductions = state.sectionData.deductions!;
  deductions.donationEntries = [{ ...emptyDonationEntry, type: "cash", organization: "Example Community Food Bank",
    date: year + "-09-18", amount, cashAmountBasis: "net-contribution", recipientCategory: "fifty-percent",
    qualifiedOrganization: true, supportingOrganization: false, donorAdvisedFund: false }];
  deductions.charitableContributions = amount;
  const w2 = state.sectionData["income-w2"]!.entries[0];
  Object.assign(w2, { wages: "35000", federalWithheld: "1500", socialSecurityWages: "35000", socialSecurityWithheld: "2170",
    medicareWages: "35000", medicareWithheld: "507.50" });
  const draft = { ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null,
    cashGift: { donorName: "Jordan A Example", sourceReference: "Food Bank payment receipt 120", onlyGiftAndNoOtherItemsConfirmed: true,
      paymentAndEligibilityConfirmed: true, contemporaneousAcknowledgmentConfirmed: true } };
  return { state, draft };
}

it("prints a confirmed cash gift under the applicable annual standard deduction rules", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = giftReturn(year);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    const restored = parseGuidedFlowState(JSON.stringify(state))!;
    const confirmed = prepareGuidedFederalCashGiftReturn(restored);
    expect(confirmed).toBeTruthy();
    const workspace = createWorkspaceRecord("cash-gift");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedCashGiftPacket({ state: restored, workspace, cacheWorkspaceId: null,
      template: await readFile('forms/blank/' + year + '/f1040.pdf'), observedThrough: "2026-12-02" });
    const [page] = await printedRows(packet.form1040, [2]);
    const historical = year === 2025;
    expect(printed1040Amount(page, "11b")).toBe("35000");
    expect(printed1040Amount(page, "12e")).toBe(historical ? "15750" : "16100");
    if (!historical) {
      expect(printed1040Amount(page, "12f")).toBe("1000");
      expect(printed1040Amount(page, "13a")).toBe("");
    }
    expect(printed1040Amount(page, "14")).toBe(historical ? "15750" : "17100");
    expect(printed1040Amount(page, "15")).toBe(historical ? "19250" : "17900");
    expect(printed1040Amount(page, "16")).toBe(historical ? "2075" : "1903");
    expect(printed1040Amount(page, "33")).toBe("1500");
    expect(printed1040Amount(page, "37")).toBe(historical ? "575" : "403");
  }
});

it("requires one eligible, current payment by the taxpayer and invalidates the saved confirmation after a source edit", () => {
  const { state, draft } = giftReturn(2026);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  for (const patch of [{ type: "property" }, { date: "2025-10-02" }, { date: "2026-12-31" }, { date: "2026-02-30" },
    { cashBenefitValue: "5" }, { cashStateLocalTaxCredit: "2" }, { amount: "100" }, { organization: "" }, { recipientCategory: "private-nonoperating" }, { qualifiedOrganization: false },
    { qualifiedOrganization: null }, { donorAdvisedFund: true }, { supportingOrganization: true }, { supportingOrganization: null }]) {
    const changed = structuredClone(state);
    Object.assign(changed.sectionData.deductions!.donationEntries![0], patch);
    expect(prepareGuidedFederalCashGiftReturn(changed)).toBeNull();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(changed, draft)).toThrow();
  }
  const copied = structuredClone(state);
  copied.sectionData.deductions!.donationEntries!.push(structuredClone(copied.sectionData.deductions!.donationEntries![0]));
  copied.sectionData.deductions!.charitableContributions = "2400";
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(copied, draft)).toThrow();
  for (const patch of [{ donorName: "Other Donor" }, { sourceReference: draft.sourceReference },
    { onlyGiftAndNoOtherItemsConfirmed: false }, { paymentAndEligibilityConfirmed: false }, { contemporaneousAcknowledgmentConfirmed: false }]) {
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, cashGift: { ...draft.cashGift, ...patch } })).toThrow();
  }
});

it("applies the acknowledgment threshold to the actual payment and rounds after limiting the cash gift", async () => {
  const { calculateOrdinaryW2WithCashGift } = await import("@/engine/forms/form-1040-ordinary-w2-candidate");
  for (const [amount, acknowledgment, expected] of [["249.99", false, "250"], ["250", true, "250"],
    ["999.49", true, "999"], ["999.50", true, "1000"], ["1001", true, "1000"]] as const) {
    const { state, draft } = giftReturn(2026, amount);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,
      { ...draft, cashGift: { ...draft.cashGift, contemporaneousAcknowledgmentConfirmed: acknowledgment } });
    const input = prepareGuidedFederalCashGiftReturn(state)!;
    expect(calculateOrdinaryW2WithCashGift(input.sources, input.workpaper, "2026-12-02").lines["12f"]).toBe(expected);
    expect(() => calculateOrdinaryW2WithCashGift({ ...input.sources, cashGift: { ...input.sources.cashGift, amount: "100" } },
      input.workpaper, "2026-12-02")).toThrow();
  }
});
