/** Spec: spec/federal/guided-ordinary-unemployment-paper.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, guidedFlowForReviewPdfRequest, prepareGuidedFederalOrdinaryPaperReturn, prepareGuidedFederalUnemploymentReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedUnemploymentPaperPacket } from "@/lib/saved-unemployment-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { unemploymentSource } from "../../fixtures/guided-government-uc-original";
import { printedRows } from "../../pdf/printed-page-text";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";

function governmentCase(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  if (year === 2026) state.sectionData.review = { qof2026Disclosure: false };
  state.segmentation.incomeTypes.push("unemployment");
  const record = { ...unemploymentSource, payer: "Example Workforce Department",
    recipientTaxIdLast4: "3333", sourceTaxYear: String(year), sourceFormRevision: year === 2026 ? "2026-12" : "2024-03",
    compensation: "2500.49", federalWithheld: "249.50", ...(year === 2026 ? { familyLeaveBenefits: "0" } : {}) };
  state.sectionData["income-unemployment"] = { compensation: "2500.49", federalWithheld: "249.50", entries: [record] };
  const draft = { ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null, governmentReturnConfirmed: true };
  return { state, draft, record };
}

it("reconciles the current unemployment original before preparing either form", () => {
  const { state, draft, record } = governmentCase(2025);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  const proof = prepareGuidedFederalUnemploymentReturn(state);
  assert.ok(proof);
  expect(proof.workpaper.originalGovernment).toMatchObject({ sourceReference: record.accountReference,
    taxpayerSsn: "111223333", record: { payer: record.payer, payerTin: record.payerTin } });
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  expect(guidedFlowForReviewPdfRequest(state)).not.toHaveProperty("federalOrdinaryPaperDraft");
  for (const change of [{ recipientTaxIdLast4: "4444" }, { payerTin: "" }, { actualReceiptConfirmed: false },
    { sourceFactsConfirmed: false }, { sourceTaxYear: "2026" }, { compensation: "2500.491" },
    { currentYearRepaid: "" }, { rtaaPayments: "0.01" }, { stateTaxReporting: "single" }]) {
    const changed = structuredClone(state);
    const first = changed.sectionData["income-unemployment"]?.entries?.[0];
    assert.ok(first);
    Object.assign(first, change);
    expect(prepareGuidedFederalUnemploymentReturn(changed)).toBeNull();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(changed, draft)).toThrow();
  }
  record.payer = "Different government payer";
  expect(prepareGuidedFederalUnemploymentReturn(state)).toBeNull();
});

it("prepares the identified 1040 and Schedule 1 from a reopened unemployment interview", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = governmentCase(year);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("unemployment");
    workspace.returnSummary.targetTaxYear = year;
    const [template, schedule1Template] = await Promise.all(["f1040", "f1040s1"].map(form => readFile(`forms/blank/${year}/${form}.pdf`)));
    const packet = await prepareSavedUnemploymentPaperPacket({ state: reopened, workspace, cacheWorkspaceId: null,
      template, schedule1Template, observedThrough: "2026-12-02" });
    expect(packet.form1040.byteLength).toBeGreaterThan(1000);
    expect(packet.schedule1.byteLength).toBeGreaterThan(1000);
    expect(packet.lines).toMatchObject({ "1a": "35000", "8": "2500", "16": year === 2025 ? "2375" : "2323",
      "25a": "2000", "25b": "250", "25d": "2250", "33": "2250", "37": year === 2025 ? "125" : "73" });
    const [income, settlement] = await printedRows(packet.form1040, [1, 2]);
    const [benefits] = await printedRows(packet.schedule1, [1]);
    const final = year === 2025;
    for (const [page, amount, x, y] of [[benefits, "2500", 504, 510], [income, "35000", 504, 330],
      [income, "37500", 504, 54], [settlement, final ? "2375" : "2323", 504, final ? 624 : 612],
      [settlement, "2000", 410, final ? 504 : 468], [settlement, "250", 410, final ? 492 : 456],
      [settlement, "2250", 504, final ? 468 : 432], [settlement, final ? "125" : "73", 504, final ? 228 : 198]] as const) {
      expect(page.filter(({ str, transform: [,,,, left, bottom] }) =>
        str === amount && left >= x && left < x + 72 && bottom >= y && bottom < y + 12)).toHaveLength(1);
    }
  }
});
