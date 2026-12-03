/** Spec: spec/federal/guided-ordinary-w2-saver-credit.yaml. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterEach, expect, it, vi } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, guidedFlowForReviewPdfRequest, prepareGuidedFederalOrdinaryPaperReturn, prepareGuidedFederalSaverCreditReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedSaverCreditPaperPacket } from "@/lib/saved-saver-credit-paper-packet";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { calculateOrdinaryW2Form1040WithSaverCredit } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { printedRows } from "../../pdf/printed-page-text";

function saver(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  const w2 = state.sectionData["income-w2"]?.entries[0];
  assert.ok(w2);
  Object.assign(w2, { wages: "35000", federalWithheld: "2000", socialSecurityWages: "36000", socialSecurityWithheld: "2232",
    medicareWages: "36000", medicareWithheld: "522", box12CodeD: "1000" });
  const traditional401k = { plan: "traditional-non-simple-401k" as const, planSourceReference: "Employer annual traditional plan report",
    totalElectiveDeferrals: "1000", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true };
  const saverCredit = { sourceReference: "Annual retirement statements and eligibility records", notFullTimeStudentConfirmed: true,
    noOtherRetirementOrAbleContributionsConfirmed: true, noAgiRestorationsConfirmed: true, noCountableRecentDistributionsConfirmed: true,
    ordinaryUnextendedDueDateConfirmed: true, distributionRecordsFrom: `${year-2}-01-01`, distributionRecordsThrough: `${year+1}-04-14` };
  return { state, draft: { ...ordinaryW2PaperFacts(year), traditional401k, saverCredit, noOtherItemsExceptSaverCreditConfirmed: true, ordinaryReturnConfirmed: null } };
}
afterEach(() => vi.useRealTimers());

it("requires complete observed distribution records and fresh original credit facts", () => {
  const { state, draft } = saver(2026);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow(/distribution|due date/i);
  vi.setSystemTime(new Date("2027-04-15T12:00:00Z"));
  for (const change of [{ notFullTimeStudentConfirmed: false }, { noCountableRecentDistributionsConfirmed: null },
    { noAgiRestorationsConfirmed: false }, { distributionRecordsFrom: "2024-01-02" }, { distributionRecordsThrough: "2027-04-13" },
    { ordinaryUnextendedDueDateConfirmed: false }, { noOtherRetirementOrAbleContributionsConfirmed: false }, { sourceReference: "" }]) {
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, saverCredit: { ...draft.saverCredit, ...change } })).toThrow();
  }
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  expect(guidedFlowForReviewPdfRequest(state)).not.toHaveProperty("federalOrdinaryPaperDraft");
  expect(prepareGuidedFederalSaverCreditReturn(state)).toBeTruthy();
  vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  expect(prepareGuidedFederalSaverCreditReturn(state)).toBeNull();
  vi.setSystemTime(new Date("2027-04-15T12:00:00Z"));
  const w2 = state.sectionData["income-w2"]?.entries[0];
  assert.ok(w2); w2.box12CodeD = "999";
  expect(prepareGuidedFederalSaverCreditReturn(state)).toBeNull();
});

it("prints the reopened credit return and its attachments with the confirmed refund election", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  for (const year of [2025, 2026] as const) {
    const observedThrough = year === 2025 ? "2026-12-02" : "2027-04-15";
    vi.setSystemTime(new Date(observedThrough+"T12:00:00Z"));
    const { state, draft } = saver(year);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    const reopened = parseGuidedFlowState(JSON.stringify(state)); assert.ok(reopened);
    const workspace = createWorkspaceRecord("saver-credit"); workspace.returnSummary.targetTaxYear = year;
    const [template, schedule3Template, form8880Template] = await Promise.all(["f1040", "f1040s3", "f8880"].map(f => readFile(`forms/blank/${year}/${f}.pdf`)));
    const request = { state: reopened, workspace, cacheWorkspaceId: null, template, schedule3Template, form8880Template, observedThrough };
    await expect(prepareSavedSaverCreditPaperPacket(request)).rejects.toThrow(/refund|deposit/i);
    const refundAmount = year === 2025 ? "25" : "77";
    const packet = await prepareSavedSaverCreditPaperPacket({ ...request, refundElection: {
      taxYear: year, refundAmount, accountType: "checking", routingNumber: "021000021", accountNumber: "0001234500", confirmed: true } });
    expect(packet.lines).toMatchObject({ "1a": "35000", "20": "100", "34": refundAmount, "35a": refundAmount });
    const [page] = await printedRows(packet.form1040, [2]);
    const credit = page.filter(({ str, transform: [,,,, x, y] }) => str === "100" && x >= 504 && y >= (year === 2025 ? 576 : 564) && y < (year === 2025 ? 588 : 576));
    expect(credit).toHaveLength(1);
    for (const bytes of [packet.form8880, packet.schedule3, packet.creditLimitWorksheet]) expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(JSON.stringify(reopened)).not.toContain("0001234500");
  }
});

it("counts designated Roth deferrals once for the retirement savings credit", () => {
  const { state, draft } = saver(2025);
  const entry = state.sectionData["income-w2"]?.entries[0];
  assert.ok(entry);
  Object.assign(entry, { box12CodeD: "250.49", box12CodeAA: "749.51", socialSecurityWages: "35250.49",
    socialSecurityWithheld: "2185.53", medicareWages: "35250.49", medicareWithheld: "511.13" });
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...draft, traditional401k: { ...draft.traditional401k, plan: "non-simple-401k-with-designated-roth" },
  });
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const prepared = prepareGuidedFederalSaverCreditReturn(reopened);
  assert.ok(prepared);
  const actual = calculateOrdinaryW2Form1040WithSaverCredit(prepared.sources, prepared.workpaper, "2026-12-02");
  expect(actual.form1040.lines).toMatchObject({ "1a": "35000", "20": "100", "34": "25" });
  Object.assign(entry, { wages: "20000", box12CodeD: "0", box12CodeAA: "23500", socialSecurityWages: "20000",
    socialSecurityWithheld: "1240", medicareWages: "20000", medicareWithheld: "290" });
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: {
    ...draft.traditional401k, plan: "non-simple-401k-with-designated-roth", totalElectiveDeferrals: "23500",
  } })).toThrow(/deferral|wages/i);
});

it("reopens a saver credit only when the original W-2 carries the claimed contribution", async () => {
  const year = 2025;
  const observedThrough = "2026-12-02";
  const [template, schedule3Template, form8880Template] = await Promise.all(["f1040", "f1040s3", "f8880"]
    .map(name => readFile(`forms/blank/${year}/${name}.pdf`)));
  const refundElection = {taxYear: year, refundAmount: "25", accountType: "checking" as const,
    routingNumber: "021000021", accountNumber: "0001234500", confirmed: true as const};
  for (const contribution of ["1000.00", "999.99", ""]) {
    const { state, draft } = saver(year);
    const bytes = await ordinaryW2CopyB(year, {wages: "35000.00", federalWithheld: "2000.00",
      socialSecurityWages: "36000.00", socialSecurityWithheld: "2232.00", medicareWages: "36000.00", medicareWithheld: "522.00",
      box12: contribution ? [["D", contribution]] : []});
    const file = new File([bytes], "employee-w2.pdf", {type: "application/pdf"});
    const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("saver-original"), await prepareUploadableFiles([file]));
    workspace.returnSummary.targetTaxYear = year;
    const documentId = workspace.documents[0].id;
    await cacheWorkspaceDocumentFiles(workspace.id, [{documentId, file}]);
    try {
      // Earlier confirmations stored the exact original hash without checking the amount printed beside Code D.
      state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {...draft,
        copyBDelivery: "uploaded-original", sourceReference: "workspace-copy-b:" + documentId, copyBDocumentId: documentId},
        {documentId, sha256: createHash("sha256").update(bytes).digest("hex")});
      const reopened = parseGuidedFlowState(JSON.stringify(state));
      assert.ok(reopened);
      const packet = prepareSavedSaverCreditPaperPacket({state: reopened, workspace, cacheWorkspaceId: workspace.id,
        template, schedule3Template, form8880Template, observedThrough, refundElection});
      if (contribution === "1000.00") {
        expect((await packet).lines).toMatchObject({"20": "100", "35a": "25"});
      } else {
        await expect(packet).rejects.toThrow(/Box 12 Code D/);
      }
    } finally {
      await deleteCachedWorkspaceDocumentFiles(workspace.id);
    }
  }
});

it("counts a 403(b) employee's pre-tax and Roth contributions once on Form 8880", () => {
  const { state, draft } = saver(2025);
  const entry = state.sectionData["income-w2"]?.entries[0];
  assert.ok(entry);
  Object.assign(entry, { box12CodeD: "", box12CodeE: "250.49", box12CodeBB: "749.51", socialSecurityWages: "35250.49",
    socialSecurityWithheld: "2185.53", medicareWages: "35250.49", medicareWithheld: "511.13" });
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...draft, traditional401k: { ...draft.traditional401k, plan: "403b-with-designated-roth", annualAdditionsWithinLimitConfirmed: true },
  });
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const prepared = prepareGuidedFederalSaverCreditReturn(reopened);
  assert.ok(prepared);
  const packet = calculateOrdinaryW2Form1040WithSaverCredit(prepared.sources, prepared.workpaper, "2026-12-03");
  expect(packet.form1040.lines).toMatchObject({ "1a": "35000", "20": "100", "34": "25" });
});

it("counts just the governmental employee's confirmed Roth-only deferrals on Form 8880", () => {
  const { state, draft } = saver(2025);
  const entry = state.sectionData["income-w2"]?.entries[0];
  assert.ok(entry);
  Object.assign(entry, { box12CodeD: "", box12CodeEE: "1000", socialSecurityWages: "35000",
    socialSecurityWithheld: "2170", medicareWages: "35000", medicareWithheld: "507.50" });
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...draft, traditional401k: { ...draft.traditional401k, plan: "governmental-457b-roth-only", ordinaryRoth457ContributionsConfirmed: true },
  });
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const prepared = prepareGuidedFederalSaverCreditReturn(reopened);
  assert.ok(prepared);
  const packet = calculateOrdinaryW2Form1040WithSaverCredit(prepared.sources, prepared.workpaper, "2026-12-03");
  expect(packet.form1040.lines).toMatchObject({ "1a": "35000", "20": "100", "34": "25" });
});
