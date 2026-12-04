/** Spec: federal/ordinary-joint-qualified-dividend-paper.yaml. */
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import {
  confirmJointWagePaperDraft, inspectJointDividendOriginal,
} from "@/lib/guided-joint-wage-paper";
import { canCollectGuidedFederalOrdinaryPaperSources } from "@/lib/guided-federal-ordinary-paper-sources";
import { inspectTwoEmployerOriginal } from "@/lib/guided-two-employer-paper";
import { prepareSavedJointWagePacket } from "@/lib/saved-joint-wage-paper";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { confirmWorkspaceDocumentTaxYear } from "@/lib/workspace-storage";
import { memoryIndexedDb } from "../../fixtures/memory-indexeddb";
import { originalDividendStatement } from "../../fixtures/ordinary-dividend-original";
import { jointWageInterview } from "../../fixtures/ordinary-joint-wages";
import { ingestOriginals, type Adapter } from "../../fixtures/state-cohort-recovery";
import { completeDividendEntry } from "../../guided-interview/complete-facts";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";
import { blankTemplate, drawOriginalW2, enterGuidedW2, saveAndReopen } from "./pa-private-paper-sources";

const payroll = {
  employer: "Synthetic Employer", ein: "13-3456789", employerAddress: "1 Fictional Payroll Way", street: "1 Fictional Home St",
  cityLine: "Fictional City", box1: "126900.00", box2: "12000.00", box4: "7867.80", box6: "1840.05",
  state: "PA", stateId: "FICTIONAL-ID", box16: "126900.00", box17: "3895.83",
};

function fixture(year: 2025 | 2026, accountHolder: "primary" | "spouse", withholding = "120.50", ordinaryDividends = "1600") {
  const { state, draft } = jointWageInterview(year);
  state.segmentation.incomeTypes.push("investments");
  const wages = state.sectionData["income-w2"];
  assert.ok(wages);
  wages.entries.pop();
  state.sectionData["income-investments"] = {
    interestEntries: [], brokerageEntries: [],
    dividendEntries: [{ ...completeDividendEntry, sourceTaxYear: String(year), payer: "Domestic Corporation",
      payerTin: "12-3456789", accountReference: "2187", ordinaryDividends, qualifiedDividends: "600",
      federalWithheld: withholding, accountHolder }],
  };
  if (ordinaryDividends === "1600") {
    state.sectionData.review = { scheduleBPartThreeByYear: { [year]: { hasForeignAccounts: false, hasForeignTrust: false } } };
  }
  return { state, draft: { ...draft, ordinaryReturnConfirmed: undefined, secondW2: undefined,
    jointWages: { ...draft.jointWages, onlyWagesConfirmed: undefined, noOtherDividendScheduleBTriggersConfirmed: true }, dividendStatementReference: "Annual dividend statement",
    dividendHoldingConfirmed: true, dividendReturnConfirmed: true, dividendWithholdingRecipientLastFour: withholding === "0" ? undefined : accountHolder === "primary" ? "3333" : "7888",
  } };
}

async function uploadAndSelect(adapter: Adapter, withholding = "120.50", ordinary = "1600") {
  const owner = adapter === "self-host" ? "spouse" : "primary";
  const { state, draft } = fixture(2025, owner, withholding, ordinary);
  expect(canCollectGuidedFederalOrdinaryPaperSources(state)).toBe(true);
  enterGuidedW2(state, 0, payroll);
  const w2 = await drawOriginalW2(payroll, "annual-copy-b.pdf");
  const original = await originalDividendStatement({
    year: "2025", "1a": ordinary + ".00", "4": withholding === "0" ? "" : withholding, name: owner === "spouse" ? "Casey J. River" : "Jordan A Example",
    ssn: owner === "spouse" ? "XXX-XX-7888" : "XXX-XX-3333",
  });
  const result = await ingestOriginals("joint-dividend-" + adapter, 2025, [w2, { file: original }], adapter);
  const w2Document = result.workspace.documents.find(doc => doc.kind === "w2");
  const dividendDocument = result.workspace.documents.find(doc => doc.kind === "1099-div");
  assert.ok(w2Document && dividendDocument);
  const workspace = confirmWorkspaceDocumentTaxYear(result.workspace, dividendDocument.id, 2025);
  const cache = result.cacheWorkspaceId;
  const checked = await inspectTwoEmployerOriginal(state, workspace, cache, {
    ...draft, copyBDelivery: "uploaded-original", copyBDocumentId: w2Document.id,
  }, 0);
  const selected = {
    ...draft, ...checked, dividendCopyDocumentId: dividendDocument.id,
  };
  const dividendAttachment = await inspectJointDividendOriginal(state, workspace, cache, selected);
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, { ...selected, dividendAttachment });
  return {
    state, workspace, w2, original, selected, dividendDocument,
    request: {
      workspace, cacheWorkspaceId: cache, template: await blankTemplate("f1040"), scheduleBTemplate: await blankTemplate("f1040sb"),
      observedThrough: "2026-12-03", refundElection: { taxYear: 2025 as const, refundAmount: ordinary === "1500" ? "888" : withholding === "120.50" ? "982" : "861", routingNumber: "021000021",
        accountNumber: "01344987", accountType: "checking" as const, confirmed: true as const },
    },
    cleanup: () => deleteCachedWorkspaceDocumentFiles(cache, [w2Document.id, dividendDocument.id]),
  };
}

it("reopens a verified joint source pair and prints the qualified dividend rate boundary", async () => {
  for (const adapter of ["self-host", "hosted"] as const) {
    const browserCache = memoryIndexedDb();
    vi.stubGlobal("indexedDB", browserCache.indexedDB);
    vi.stubGlobal("IDBKeyRange", browserCache.IDBKeyRange);
    try {
      const cohort = await uploadAndSelect(adapter);
      const state = saveAndReopen(cohort.workspace.id, cohort.state);
      const summary = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, { state, workspace: cohort.workspace }));
      expect(summary).toContain("Attach the original W-2 Copy B, Form 1099-DIV Copy B and Schedule B.");
      const packet = await prepareSavedJointWagePacket({ ...cohort.request, state });
      assert.ok("dividendCopy" in packet && packet.dividendWorksheet && packet.scheduleB);
      expect(packet.dividendCopy).toEqual(new Uint8Array(await cohort.original.arrayBuffer()));
      expect(packet.employeeCopyBs).toEqual([cohort.w2.contents]);
      const [front, back] = await printedRows(packet.form1040, [1, 2]);
      expect(front.some(item => item.str === "Jordan A")).toBe(true);
      expect(front.some(item => item.str === "Casey J")).toBe(true);
      const qualified = front.find(item => item.transform[4] >= 252 && item.transform[4] < 324 &&
        item.transform[5] >= 198 && item.transform[5] < 210 && item.str === "600");
      expect(qualified?.str).toBe("600");
      expect(printed1040Amount(front, "1a")).toBe("126900");
      expect(printed1040Amount(front, "3b")).toBe("1600");
      const amounts25aB = [504, 492].map(y => back.find(item => item.transform[4] >= 410 && item.transform[4] < 482 &&
        item.transform[5] >= y && item.transform[5] < y + 12 && /^\d+$/u.test(item.str))?.str);
      expect(amounts25aB).toEqual(["12000", "121"]);
      for (const [line, value] of [["15", "97000"], ["16", "11139"], ["25d", "12121"], ["35a", "982"]]) {
        expect(printed1040Amount(back, line)).toBe(value);
      }
      const [schedule] = await printedRows(packet.scheduleB, [1]);
      expect(schedule.some(item => item.str === "Domestic Corporation")).toBe(true);
      expect(schedule.filter(item => item.str === "1600")).toHaveLength(2);
      const [worksheet] = await printedRows(packet.dividendWorksheet, [1]);
      for (const [row, value] of [[9, "300"], [11, "300"], [18, "45"], [22, "11094"], [25, "11139"]] as const) {
        const y = 662 - (row - 1) * 23;
        expect(worksheet.find(item => item.transform[4] >= 513 && item.transform[5] >= y &&
          item.transform[5] < y + 12 && item.str === value)?.str).toBe(value);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  }
});

it("holds an unexpected original and keeps 2026 outside this paper cohort", async () => {
  expect(canCollectGuidedFederalOrdinaryPaperSources(fixture(2026, "spouse").state)).toBe(false);
  const cohort = await uploadAndSelect("self-host");
  try {
    const reopened = saveAndReopen(cohort.workspace.id, cohort.state);
    for (const taxYear of [2025, null]) {
      const workspace = { ...cohort.workspace, documents: [...cohort.workspace.documents,
        { ...cohort.dividendDocument, id: "unexpected-original", taxYear, kind: "1099-int" as const }] };
      await expect(prepareSavedJointWagePacket({ ...cohort.request, state: reopened, workspace })).rejects.toThrow(/original/i);
    }
    const wrongRecipient = await originalDividendStatement({ year: "2025", "1a": "1600.00" });
    await cacheWorkspaceDocumentFiles(cohort.request.cacheWorkspaceId, [{ documentId: cohort.dividendDocument.id, file: wrongRecipient }]);
    await expect(inspectJointDividendOriginal(cohort.state, cohort.workspace, cohort.request.cacheWorkspaceId, cohort.selected))
      .rejects.toThrow(/recipient/i);
    await expect(prepareSavedJointWagePacket({ ...cohort.request, state: reopened })).rejects.toThrow(/changed/i);
  } finally {
    await cohort.cleanup();
  }
});

it("attaches positive Box 4 even when it prints zero and keeps exact-zero originals for the taxpayer", async () => {
  for (const withholding of ["0.01", "0"]) {
    const cohort = await uploadAndSelect("self-host", withholding);
    try {
      const state = saveAndReopen(cohort.workspace.id, cohort.state);
      const packet = await prepareSavedJointWagePacket({ ...cohort.request, state });
      const originalBytes = new Uint8Array(await cohort.original.arrayBuffer());
      const summary = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, { state, workspace: cohort.workspace }));
      assert.ok("dividendCopy" in packet || "dividendRecordCopy" in packet);
      if (withholding === "0") {
        expect(packet).toMatchObject({ dividendRecordCopy: originalBytes });
        expect(summary).toContain("Keep Form 1099-DIV and the tax worksheet with your records.");
      } else {
        expect(packet).toMatchObject({ dividendCopy: originalBytes });
        expect(summary).toContain("Attach the original W-2 Copy B, Form 1099-DIV Copy B and Schedule B.");
      }
      const [back] = await printedRows(packet.form1040, [2]);
      expect(printed1040Amount(back, "25d")).toBe("12000");
      expect(printed1040Amount(back, "35a")).toBe("861");
    } finally {
      await cohort.cleanup();
    }
  }
});

it("requires joint domestic answers even when the dividends do not require Schedule B", async () => {
  const cohort = await uploadAndSelect("self-host", "0", "1500");
  try {
    const state = saveAndReopen(cohort.workspace.id, cohort.state);
    const draft = state.federalOrdinaryPaperDraft;
    assert.ok(draft?.jointWages);
    const jointWages = draft.jointWages;
    const args = { ...cohort.request, state, scheduleBTemplate: undefined };
    const packet = await prepareSavedJointWagePacket(args);
    expect("scheduleB" in packet && packet.scheduleB).toBeUndefined();
    const [front] = await printedRows(packet.form1040, [1]);
    expect(printed1040Amount(front, "3b")).toBe("1500");

    for (const answer of [undefined, false]) {
      expect(() => confirmJointWagePaperDraft(state, { ...draft,
        jointWages: { ...jointWages, noOtherDividendScheduleBTriggersConfirmed: answer },
      })).toThrow(/foreign|Schedule B|nominee/i);
    }

    for (const answers of [
      { hasForeignAccounts: true, hasForeignTrust: false },
      { hasForeignAccounts: false, hasForeignTrust: true },
      { hasForeignAccounts: false, hasForeignTrust: undefined },
    ]) {
      const changed = { ...state, sectionData: { ...state.sectionData, review: {
        scheduleBPartThreeByYear: { 2025: answers },
      } } };
      expect(() => confirmJointWagePaperDraft(changed, draft)).toThrow();
    }
  } finally {
    await cohort.cleanup();
  }
});
