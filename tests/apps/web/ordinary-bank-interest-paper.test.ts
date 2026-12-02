/** Spec: spec/federal/form-1040-ordinary-bank-interest.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { calculateOrdinaryW2Form1040, calculateOrdinaryW2WithBankInterest } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalBankInterestReturn, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedBankInterestPaperPacket } from "@/lib/saved-bank-interest-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { completeInterestSource } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { printedRows, type PrintedItem } from "../../pdf/printed-page-text";

function interestCase(year: 2025 | 2026, amount = "250.49") {
  const state = ordinaryW2Interview(year);
  if (year === 2026) state.sectionData.review = { qof2026Disclosure: false };
  state.segmentation.incomeTypes.push("investments");
  const record = { ...completeInterestSource, sourceTaxYear: String(year), interestIncome: amount };
  state.sectionData["income-investments"] = { interestEntries: [record], brokerageEntries: [], dividendEntries: [] };
  const draft = {
    ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null, bankInterestReturnConfirmed: true,
    bankStatementReference: "Example Bank 1099-INT", noScheduleBTriggersConfirmed: true,
  };
  return { state, record, draft };
}

it("binds bank statement facts and holds every unsupported source", () => {
  const { state, record, draft } = interestCase(2025, "1500.00");
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  const prepared = prepareGuidedFederalBankInterestReturn(state);
  assert.ok(prepared);
  const observed = "2026-12-01";
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  expect(() => calculateOrdinaryW2Form1040(prepared.sources, prepared.workpaper, observed)).toThrow();
  expect(calculateOrdinaryW2WithBankInterest(prepared.sources, prepared.workpaper, observed).lines["2b"]).toBe("1500");
  const revisedSources = { ...prepared.sources, bankInterest: { ...prepared.sources.bankInterest, interestIncome: "1499" } };
  expect(() => calculateOrdinaryW2WithBankInterest(revisedSources, prepared.workpaper, observed)).toThrow();
  for (const change of [
    { interestIncome: "1500.01" }, { interestIncome: "0" }, { interestIncome: "251.001" }, { federalWithheld: "1" },
    { earlyWithdrawalPenalty: "1" }, { marketDiscount: "0.01" }, { accountHolder: "spouse" },
    { sourceTaxYear: "2026" }, { foreignCountry: "Canada" }, { foreignTaxPaid: "" }, { stateWithheld: "20" },
  ]) {
    const changed = structuredClone(state);
    const investments = changed.sectionData["income-investments"];
    assert.ok(investments);
    Object.assign(investments.interestEntries[0], change);
    expect(prepareGuidedFederalBankInterestReturn(changed)).toBeNull();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(changed, draft)).toThrow();
  }
  const changed = structuredClone(state);
  changed.sectionData.review = { scheduleBPartThreeByYear: { 2025: { hasForeignAccounts: true, hasForeignTrust: false } } };
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(changed, draft)).toThrow();
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, noScheduleBTriggersConfirmed: null })).toThrow();
  const investments = state.sectionData["income-investments"];
  assert.ok(investments);
  investments.interestEntries.push({ ...record });
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
});

function cell(rows: PrintedItem[], left: number, bottom: number) {
  return rows.filter(({ transform: [,,,, x, y] }) => x >= left && x < 576 && y >= bottom && y < bottom + 11.5)
    .map(item => item.str.trim()).join("");
}

it("prints bank interest on the annual identified Form 1040", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = interestCase(year);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("bank-interest");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedBankInterestPaperPacket({
      state: reopened, workspace, cacheWorkspaceId: null,
      template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-01",
    });
    const final = year === 2025;
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(cell(front, 504, 330)).toBe("35000");
    expect(cell(front, 504, 210)).toBe("250");
    expect(cell(front, 504, 54)).toBe("35250");
    expect(cell(front, 504, 30)).toBe("35250");
    expect(cell(back, 504, final ? 636 : 624)).toBe(final ? "19500" : "19150");
    expect(cell(back, 504, final ? 624 : 612)).toBe(final ? "2105" : "2053");
    expect(cell(back, 504, final ? 312 : 270)).toBe("2000");
    expect(cell(back, 504, final ? 228 : 198)).toBe(final ? "105" : "53");
    expect(packet.authority.annualInstructions).toBe(final ? "final" : "awaiting-final");
  }
});

it("rounds wages and interest separately and requests the full reconciled refund", async () => {
  const { state, draft } = interestCase(2025, "250.50");
  const wages = state.sectionData["income-w2"];
  assert.ok(wages);
  Object.assign(wages.entries[0], {
    wages: "35000.50", socialSecurityWages: "35000.50", medicareWages: "35000.50", federalWithheld: "2500",
  });
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  const workspace = createWorkspaceRecord("bank-interest-refund");
  workspace.returnSummary.targetTaxYear = 2025;
  const input = {
    state, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-01",
    template: await readFile("forms/blank/2025/f1040.pdf"),
  };
  await expect(prepareSavedBankInterestPaperPacket(input)).rejects.toThrow(/refund/);
  const packet = await prepareSavedBankInterestPaperPacket({
    ...input, refundElection: { taxYear: 2025, refundAmount: "395", accountType: "checking", routingNumber: "021000021",
      accountNumber: "000000001", confirmed: true },
  });
  const [front, back] = await printedRows(packet.form1040, [1, 2]);
  expect(cell(front, 504, 330)).toBe("35001");
  expect(cell(front, 504, 210)).toBe("251");
  expect(cell(front, 504, 54)).toBe("35252");
  expect(cell(back, 504, 300)).toBe("395");
  expect(cell(back, 504, 288)).toBe("395");
});
