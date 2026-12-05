// @vitest-environment jsdom
/** Spec: spec/federal/ordinary-w2-paper-1040.yaml. */
import { createHash } from "node:crypto";
import React, { act, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { FederalOrdinaryPaperSourceDetails } from "@/components/guided-interview/federal-ordinary-paper-source-details";
import { ohioPrivateBankGuided } from "../../fixtures/oh-private-bank-interest-guided";
import { ohioPrivateTwoW2Guided } from "../../fixtures/oh-private-two-w2-guided";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import { ensureWorkspace } from "@/lib/workspace-storage";
import * as ordinarySources from "@/lib/guided-federal-ordinary-paper-sources";
import { workspaceMatchesOrdinaryW2Original } from "@/lib/ordinary-w2-workspace-original";
import { loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { getCachedWorkspaceDocumentFile, pensionCopyBDocumentId, storePensionCopyB } from "@/lib/workspace-document-file-cache";
import * as pensionOriginal from "@/lib/ordinary-pension-copy-b";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { completeInterestSource, completeRetirementSource } from "../../guided-interview/complete-facts";
import { unemploymentSource } from "../../fixtures/guided-government-uc-original";
import { fictionalGuidedEmptyEicHistory } from "../../fixtures/guided-eic-history";
import { refundableJointInterview } from "../../fixtures/ordinary-joint-refundable";
import { jointWageInterview } from "../../fixtures/ordinary-joint-wages";
import { jointBankInterestInterview } from "../../fixtures/ordinary-joint-bank-interest";
import { confirmJointWagePaperDraft } from "@/lib/guided-joint-wage-paper";
import { confirmTwoEmployerPaperDraft } from "@/lib/guided-two-employer-paper";
import { completeDividendEntry } from "../../guided-interview/complete-facts";
import { confirmedQualifiedDividend2026 } from "../../fixtures/qualified-dividend-2026";
import { mountGuidedPanel } from "./guided-panel-dom";
import { twoWageCouple } from "./joint-student-aotc-fixture";
import { homeowner, homeownerOriginalDocument } from "./ordinary-w2-homeowner-fixture";

vi.mock("@/lib/workspace-document-file-cache", async load => ({
  ...await load<typeof import("@/lib/workspace-document-file-cache")>(),
  getCachedWorkspaceDocumentFile: vi.fn(),
  storePensionCopyB: vi.fn(),
}));

const { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalOrdinaryPaperReturn } = ordinarySources;

const original: WorkspaceDocumentRecord = {
  id: "uploaded-original", taxYear: 2025, name: "employee.pdf", size: 1, uploadedAt: "2025-01-01",
  kind: "w2", coverage: "supported", label: "W-2", notes: "", matchedFixtureId: null, seededFactIds: [],
};

/** Spec: spec/federal/ordinary-joint-student-aotc.yaml. */
it("requires the saved 1098-T bytes in both Review and the Advanced estimate", async () => {
  const {state, draft} = twoWageCouple(2026);
  const workspace = ensureWorkspace(localStorage, "saved-2026-joint-tuition");
  workspace.returnSummary.targetTaxYear = 2026;
  const cacheWorkspaceId = "saved-2026-joint-tuition-cache";
  const document = { ...original, id: "joint-tuition-original", taxYear: 2026, name: "tuition-2026.pdf", kind: "unknown" as const };
  workspace.documents = [document];
  const originalBytes = new TextEncoder().encode("previously checked tuition statement bytes");
  const file = (bytes: Uint8Array<ArrayBuffer>) => Object.assign(new File([bytes], document.name), {
    arrayBuffer: async () => bytes.buffer,
  });
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, {
    ...draft, tuitionCopyDocumentId: document.id, tuitionPrintedBox5: "500",
    tuitionAttachment: { documentId: document.id, sha256: createHash("sha256").update(originalBytes).digest("hex") },
  }, workspace, "estimate");
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  const cached = vi.mocked(getCachedWorkspaceDocumentFile);
  const reopen = async (screen: "review" | "advanced", check: (text: string) => void, privatePaperRehearsal = false) => {
    const reopened = loadGuidedFlowState(localStorage, workspace.id);
    if (!reopened) throw new Error("Expected saved tuition return");
    const panel = await mountGuidedPanel(screen === "review" ? (
      <FederalOrdinaryPaperSourceDetails state={reopened} workspace={workspace} documentCacheWorkspaceId={cacheWorkspaceId}
        onStateChange={() => {}} privatePaperRehearsal={privatePaperRehearsal} />
    ) : (
      <OrdinaryW2FilingSummary state={reopened} workspace={workspace} cacheWorkspaceId={cacheWorkspaceId}
        privatePaperRehearsal={privatePaperRehearsal} />
    ));
    try {
      await vi.waitFor(async () => {
        await act(async () => {});
        check(panel.container.textContent ?? "");
      });
    } finally { await panel.dispose(); }
  };

  try {
    cached.mockResolvedValue(file(originalBytes));
    await reopen("review", verified => expect(verified).toContain("Federal estimate details confirmed."));
    await reopen("advanced", verified => {
      expect(verified).toContain("Overpayment · line 34$2457");
      expect(verified).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
    });
    for (const unavailable of [null, file(new TextEncoder().encode("changed bytes under the same ID"))]) {
      cached.mockClear();
      cached.mockResolvedValue(unavailable);
      await reopen("review", held => {
        expect(held).toContain("Restore the confirmed original Form 1098-T in this browser");
        expect(held).not.toContain("Federal estimate details confirmed.");
      });
      await reopen("advanced", held => {
        expect(cached).toHaveBeenCalledTimes(2);
        expect(held).toContain("Restore the confirmed original Form 1098-T in this browser");
        expect(held).not.toContain("Overpayment · line 34");
      });
    }
    expect(cached).toHaveBeenCalledWith(cacheWorkspaceId, document.id);
    cached.mockClear();
    await reopen("advanced", paper => expect(paper).not.toContain("Overpayment · line 34"), true);
    expect(cached).not.toHaveBeenCalled();
    workspace.documents = [];
    state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft, workspace, "estimate");
    expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
    await reopen("review", separatePapers => expect(separatePapers).toContain("Federal estimate details confirmed."));
    await reopen("advanced", separatePapers => expect(separatePapers).toContain("Overpayment · line 34$2457"));
    expect(cached).not.toHaveBeenCalled();
  } finally { cached.mockReset(); }
});

/** Spec: spec/federal/ordinary-w2-social-security.yaml#uploaded-ssa-1099-in-the-2026-stock-estimate. */
it("rechecks the confirmed SSA-1099 bytes before showing a reopened stock 2026 estimate", async () => {
  const workspace = ensureWorkspace(localStorage, "saved-2026-w2-ssa");
  workspace.returnSummary.targetTaxYear = 2026;
  const cacheWorkspaceId = "private-saved-2026-w2-ssa";
  const document = { ...original, id: "ssa-original", taxYear: 2026, name: "benefits-2026.pdf", kind: "ssa-1099" as const };
  workspace.documents = [document];
  const state = ordinaryW2Interview(2026);
  state.segmentation.incomeTypes.push("social-security");
  Object.assign(state.sectionData["personal-info"] ?? {}, { dateOfBirth: "1963-01-15" });
  state.sectionData["income-social-security"] = {
    netBenefits: "", federalWithheld: "", residentTreatmentConfirmed: true, puertoRicoIncomeExclusion: "0",
    americanSamoaIncomeExclusion: "0", sourceFactsConfirmed: true,
    entries: [{ sourceType: "ssa-1099", sourceTaxYear: "2026", accountReference: "SSA retirement annual statement",
      beneficiaryRole: "primary", recipient: "Jordan A Example", beneficiaryTaxIdLast4: "3333",
      benefitsPaid: "20000", benefitsRepaid: "0", netBenefits: "20000", federalWithheld: "500",
      priorYearBenefits: false, sourceFactsConfirmed: true }],
  };
  const draft = { ...ordinaryW2PaperFacts(2026), ordinaryReturnConfirmed: null,
    socialSecurity: { retirementOnlyConfirmed: true, recipientSsn: "111-22-3333", medicarePremiums: "0", noOtherItemsConfirmed: true } };
  const initialBytes = new TextEncoder().encode("previously verified SSA statement bytes");
  const originalFile = (bytes: Uint8Array<ArrayBuffer>) => Object.assign(new File([bytes], document.name), {
    arrayBuffer: async () => bytes.buffer,
  });
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...draft, ssaCopyDocumentId: document.id,
    ssaAttachment: { documentId: document.id, sha256: createHash("sha256").update(initialBytes).digest("hex") },
  }, undefined, workspace);
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  const cached = vi.mocked(getCachedWorkspaceDocumentFile);
  const reopen = async (privatePaperRehearsal = false) => {
    const reopened = loadGuidedFlowState(localStorage, workspace.id);
    if (!reopened) throw new Error("Expected saved Guided return");
    const panel = await mountGuidedPanel(<OrdinaryW2FilingSummary state={reopened} workspace={workspace}
      cacheWorkspaceId={cacheWorkspaceId} privatePaperRehearsal={privatePaperRehearsal} />);
    try { return panel.container.textContent ?? ""; }
    finally { await panel.dispose(); }
  };

  try {
    cached.mockResolvedValue(originalFile(initialBytes));
    const stock = await reopen();
    expect(stock).toContain("Social Security benefits · line 6a$20000");
    expect(stock).toContain("Taxable benefits · line 6b$13850");
    expect(stock).toContain("Benefit withholding · line 25b$500");
    expect(stock).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
    for (const unavailable of [null, originalFile(new TextEncoder().encode("different file under the same ID"))]) {
      cached.mockResolvedValue(unavailable);
      const held = await reopen();
      expect(held).not.toContain("Taxable benefits · line 6b");
      expect(held).toContain("Restore the confirmed original SSA-1099 in this browser");
    }
    expect(cached).toHaveBeenCalledWith(cacheWorkspaceId, document.id);
    cached.mockClear();
    expect(await reopen(true)).toContain("Paper assembly after approval");
    expect(cached).not.toHaveBeenCalled();
    workspace.documents = [];
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft, undefined, workspace);
    expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
    expect(await reopen()).toContain("Taxable benefits · line 6b$13850");
    expect(cached).not.toHaveBeenCalled();
  } finally {
    cached.mockReset();
  }
});

/** Spec: spec/federal/guided-ordinary-unemployment-paper.yaml#uploaded-form-1099-g-in-the-2026-stock-estimate. */
it("rechecks the confirmed Form 1099-G bytes before showing a reopened stock 2026 estimate", async () => {
  const workspace = ensureWorkspace(localStorage, "saved-2026-w2-unemployment");
  workspace.returnSummary.targetTaxYear = 2026;
  const cacheWorkspaceId = "private-saved-2026-w2-unemployment";
  const document = { ...original, id: "government-original", taxYear: 2026, name: "benefits-2026.pdf", kind: "1099-g" as const };
  workspace.documents = [document];
  const state = ordinaryW2Interview(2026);
  state.sectionData.review = { qof2026Disclosure: false };
  state.segmentation.incomeTypes.push("unemployment");
  const record = { ...unemploymentSource, sourceTaxYear: "2026", sourceFormRevision: "2026-12",
    compensation: "2500.49", federalWithheld: "249.50", familyLeaveBenefits: "0" };
  state.sectionData["income-unemployment"] = { compensation: record.compensation, federalWithheld: record.federalWithheld, entries: [record] };
  const draft = { ...ordinaryW2PaperFacts(2026), ordinaryReturnConfirmed: null, governmentReturnConfirmed: true };
  const originalBytes = new TextEncoder().encode("previously verified unemployment statement bytes");
  const makeFile = (bytes: Uint8Array<ArrayBuffer>) => Object.assign(new File([bytes], document.name), {
    arrayBuffer: async () => bytes.buffer,
  });
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...draft, governmentCopyDocumentId: document.id,
    governmentAttachment: { documentId: document.id, sha256: createHash("sha256").update(originalBytes).digest("hex") },
  }, undefined, workspace);
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  const cached = vi.mocked(getCachedWorkspaceDocumentFile);
  const reopen = async (privatePaperRehearsal = false, browserCache: string | null = cacheWorkspaceId) => {
    const reopened = loadGuidedFlowState(localStorage, workspace.id);
    if (!reopened) throw new Error("Expected saved unemployment return");
    const panel = await mountGuidedPanel(<OrdinaryW2FilingSummary state={reopened} workspace={workspace}
      cacheWorkspaceId={browserCache} privatePaperRehearsal={privatePaperRehearsal} />);
    try { return panel.container.textContent ?? ""; }
    finally { await panel.dispose(); }
  };
  const unemployment = "Unemployment compensation · Schedule 1 line 7 and Form 1040 line 8";
  const hold = "Restore the confirmed original Form 1099-G in this browser";
  try {
    cached.mockResolvedValue(makeFile(originalBytes));
    const stock = await reopen();
    expect(stock).toContain(`${unemployment}$2500`);
    expect(stock).toContain("Form 1099-G withholding · line 25b$250");
    expect(stock).toContain("Tax · line 16$2323");
    expect(stock).toContain("Amount due · line 37$73");
    expect(stock).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
    const noBrowserCache = await reopen(false, null);
    expect.soft(noBrowserCache).not.toContain(unemployment);
    expect.soft(noBrowserCache).toContain(hold);
    for (const unavailable of [null, makeFile(new TextEncoder().encode("changed under the same document ID"))]) {
      cached.mockResolvedValue(unavailable);
      const held = await reopen();
      expect.soft(held).not.toContain(unemployment);
      expect.soft(held).toContain(hold);
    }
    expect(cached).toHaveBeenCalledWith(cacheWorkspaceId, document.id);
    cached.mockClear();
    expect(await reopen(true)).toContain("Paper assembly after approval");
    expect(cached).not.toHaveBeenCalled();
    workspace.documents = [];
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft, undefined, workspace);
    expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
    expect(await reopen()).toContain(`${unemployment}$2500`);
    expect(cached).not.toHaveBeenCalled();
  } finally {
    cached.mockReset();
  }
});

/** Spec: spec/federal/ordinary-w2-qualified-dividend-paper.yaml#uploaded-form-1099-div-in-the-2026-stock-estimate. */
it.each(["0", "120.50"])("rechecks a selected 2026 Form 1099-DIV with Box 4 %s before showing estimate amounts", async federalWithheld => {
  const workspace = ensureWorkspace(localStorage, `saved-2026-wage-dividend-${federalWithheld}`);
  const cacheWorkspaceId = "saved-wage-dividend-private-cache";
  workspace.returnSummary.targetTaxYear = 2026;
  const dividendDocument: WorkspaceDocumentRecord = {
    ...original, id: "uploaded-dividend", taxYear: 2026, name: "1099-DIV.pdf",
    kind: "1099-div", coverage: "needs-review", label: "Dividend statement",
  };
  workspace.documents = [{ ...original, taxYear: 2026 }, dividendDocument];
  const state = ordinaryW2Interview(2026);
  state.segmentation.incomeTypes.push("investments");
  state.sectionData.review = { qof2026Disclosure: false };
  const lot = confirmedQualifiedDividend2026("600");
  const entry = {
    ...completeDividendEntry, ...lot, sourceTaxYear: "2026", ordinaryDividends: "1000",
    qualifiedDividends: "600", federalWithheld, payer: "Synthetic Domestic Corporation",
    directQualifiedDividendFacts2026: { ...lot.directQualifiedDividendFacts2026, sourceTaxYear: "2026", positionEnded: false },
  };
  state.sectionData["income-investments"] = { interestEntries: [], dividendEntries: [entry], brokerageEntries: [] };
  const originalBytes = new TextEncoder().encode("previously verified original dividend statement");
  const asFile = (bytes: Uint8Array<ArrayBuffer>) => Object.assign(new File([bytes], dividendDocument.name), {
    arrayBuffer: async () => bytes.buffer,
  });
  const draft = {
    ...ordinaryW2PaperFacts(2026), ordinaryReturnConfirmed: null, dividendHoldingConfirmed: true,
    dividendReturnConfirmed: true, dividendStatementReference: lot.originalStatementReference,
    copyBDelivery: "uploaded-original" as const, copyBDocumentId: original.id, sourceReference: `workspace-copy-b:${original.id}`,
    dividendCopyDocumentId: dividendDocument.id,
    dividendAttachment: { documentId: dividendDocument.id, sha256: createHash("sha256").update(originalBytes).digest("hex") },
    ...(federalWithheld === "0" ? {} : { dividendWithholdingRecipientLastFour: "3333" }),
  };
  const wageProof = { documentId: original.id, sha256: "0".repeat(64) };
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft, wageProof, workspace);
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  const cached = vi.mocked(getCachedWorkspaceDocumentFile);
  async function reopen(browserCache: string | null = cacheWorkspaceId) {
    const saved = loadGuidedFlowState(localStorage, workspace.id);
    if (!saved) throw new Error("Expected the saved wages and dividends return");
    const panel = await mountGuidedPanel(<OrdinaryW2FilingSummary state={saved} workspace={workspace} cacheWorkspaceId={browserCache} />);
    try { return panel.container.textContent ?? ""; }
    finally { await panel.dispose(); }
  }
  const dividendLine = "Ordinary dividends · line 3b$1000";
  const hold = "Restore the confirmed original Form 1099-DIV in this browser";
  try {
    cached.mockResolvedValue(asFile(originalBytes));
    expect(await reopen()).toContain(dividendLine);
    for (const file of [null, asFile(new TextEncoder().encode("different bytes under the same document ID"))]) {
      cached.mockResolvedValue(file);
      const result = await reopen();
      expect.soft(result).not.toContain(dividendLine);
      expect.soft(result).toContain(hold);
    }
    expect(await reopen(null)).toContain(hold);
    expect(cached).toHaveBeenCalledWith(cacheWorkspaceId, dividendDocument.id);
  } finally {
    cached.mockReset();
  }
});

function savedWagePensionReturn(key: string, year: 2025 | 2026 = 2026) {
  const workspace = ensureWorkspace(localStorage, key);
  const cacheWorkspaceId = `${key}-cache`;
  const makeFile = (contents: string, name: string) => {
    const bytes = new TextEncoder().encode(contents);
    return Object.assign(new File([bytes], name), { arrayBuffer: async () => bytes.buffer });
  };
  const wageFile = makeFile("Previously verified W-2 Copy B bytes", original.name);
  const pensionFile = makeFile("Previously verified Form 1099-R Copy B bytes", "pension.pdf");
  const changedWageFile = makeFile("previously verified W-2 Copy B bytes", wageFile.name);
  const changedPensionFile = makeFile("previously verified Form 1099-R Copy B bytes", pensionFile.name);
  const wage = { ...original, taxYear: year, size: wageFile.size };
  const state = ordinaryW2Interview(year);
  workspace.returnSummary.targetTaxYear = year;
  workspace.documents = [wage];
  state.sectionData.review = { qof2026Disclosure: false };
  state.segmentation.incomeTypes.push("retirement");
  Object.assign(state.sectionData["personal-info"] ?? {}, { dateOfBirth: "1963-01-14" });
  Object.assign(state.sectionData["income-w2"]!.entries[0], {
    wages: "35000", federalWithheld: "2200", socialSecurityWages: "35000", socialSecurityWithheld: "2170",
    medicareWages: "35000", medicareWithheld: "507.50",
  });
  const pension = { ...completeRetirementSource, sourceTaxYear: String(year), payer: "Sample Pension Plan",
    payerTin: "12-3456789", accountReference: "PEN-4490", grossDistribution: "10000",
    taxableAmount: "10000", federalWithheld: "1000" };
  state.sectionData["income-retirement"] = { entries: [pension] };
  const draft = { ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null,
    copyBDelivery: "uploaded-original" as const, copyBDocumentId: wage.id, sourceReference: `workspace-copy-b:${wage.id}`,
    pension: { recipientName: "Jordan A Example", recipientTinLast4: "3333", sourceReference: "Sample Pension Plan statement 4490",
      firstPaymentDate: `${year}-01-31`, lastPaymentDate: `${year}-10-31`, ownPeriodicEmployerPensionConfirmed: true,
      noAfterTaxInvestmentOrRolloverConfirmed: true, otherBoxesAndItemsConfirmed: true, copyBDelivery: "separate-paper" as const } };
  const copyBSha256 = createHash("sha256").update("Previously verified Form 1099-R Copy B bytes").digest("hex");
  const pensionDocumentId = pensionCopyBDocumentId(copyBSha256);
  const wageAttachment = {
    documentId: wage.id, sha256: createHash("sha256").update("Previously verified W-2 Copy B bytes").digest("hex"),
  };
  const localPension = { ...draft.pension, copyBDelivery: "local-copy-b" as const, copyBSha256 };
  const files = new Map([[wage.id, wageFile], [pensionDocumentId, pensionFile]]);
  const save = (pensionDraft: NonNullable<Parameters<typeof confirmGuidedFederalOrdinaryPaperDraft>[1]["pension"]> = localPension) => {
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(
      state, { ...draft, pension: pensionDraft }, wageAttachment, workspace, year === 2026 ? "estimate" : "paper",
    );
    expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  };
  const reopen = async ({ privatePaperRehearsal = false, browserCache = cacheWorkspaceId, screen = "advanced" }: {
    privatePaperRehearsal?: boolean; browserCache?: string | null; screen?: "review" | "advanced";
  } = {}) => {
    const reopened = loadGuidedFlowState(localStorage, workspace.id);
    if (!reopened) throw new Error("Expected saved wage and pension return");
    const panel = await mountGuidedPanel(screen === "review" ? (
      <FederalOrdinaryPaperSourceDetails state={reopened} workspace={workspace}
        documentCacheWorkspaceId={browserCache} onStateChange={() => {}} privatePaperRehearsal={privatePaperRehearsal} />
    ) : <OrdinaryW2FilingSummary state={reopened} workspace={workspace}
      cacheWorkspaceId={browserCache} privatePaperRehearsal={privatePaperRehearsal} />);
    try { return panel.container.textContent ?? ""; }
    finally { await panel.dispose(); }
  };
  const cache = vi.mocked(getCachedWorkspaceDocumentFile);
  cache.mockImplementation(async (cacheId, documentId) => cacheId === cacheWorkspaceId ? files.get(documentId) ?? null : null);
  return { cache, cacheWorkspaceId, changedPensionFile, changedWageFile, draft, files, pension, pensionDocumentId, reopen, save, wage, wageFile, workspace };
}

/** Spec: spec/federal/ordinary-w2-employer-pension.yaml#uploaded-form-1099-r-copy-b-in-the-2026-stock-estimate. */
it("rechecks the confirmed Form 1099-R Copy B bytes before showing a reopened stock 2026 estimate", async () => {
  const fixture = savedWagePensionReturn("saved-2026-wage-pension");
  const { cache, cacheWorkspaceId, pensionDocumentId, reopen, save } = fixture;
  const pensionLine = "Taxable pension · line 5b$10000";
  const hold = "Restore the confirmed original Form 1099-R Copy B in this browser";
  try {
    save();
    const positive = await reopen();
    expect(positive).toContain(pensionLine);
    expect(positive).toContain("Pension withholding · line 25b$1000");
    expect(positive).toContain("Total withholding · line 25d$3200");
    expect(positive).toContain("Tax · line 16$3223");
    expect(positive).toContain("Amount due · line 37$23");
    expect(positive).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
    fixture.files.delete(pensionDocumentId);
    const missing = await reopen();
    expect.soft(missing).not.toContain(pensionLine);
    expect.soft(missing).toContain(hold);
    fixture.files.set(pensionDocumentId, fixture.changedPensionFile);
    const changed = await reopen();
    expect.soft(changed).not.toContain(pensionLine);
    expect.soft(changed).toContain(hold);
    const noCache = await reopen({ browserCache: null });
    expect.soft(noCache).not.toContain(pensionLine);
    expect.soft(noCache).toMatch(/Restore the confirmed original (W-2|Form 1099-R) Copy B/);
    expect.soft(cache).toHaveBeenCalledWith(cacheWorkspaceId, pensionDocumentId);
    cache.mockClear();
    expect(await reopen({ privatePaperRehearsal: true })).toContain("Paper assembly after approval");
    expect(await reopen({ privatePaperRehearsal: true })).toContain(pensionLine);
    expect(cache).not.toHaveBeenCalled();

    save(fixture.draft.pension);
    expect(await reopen()).toContain("Pension withholding · line 25b$1000");
    expect(await reopen()).toContain(pensionLine);
    expect(cache).not.toHaveBeenCalledWith(cacheWorkspaceId, pensionDocumentId);

    fixture.pension.federalWithheld = "0";
    save({ ...fixture.draft.pension, copyBDelivery: "not-required" });
    expect(await reopen()).toContain("Pension withholding · line 25b$0");
    expect(await reopen()).toContain(pensionLine);
    expect(cache).not.toHaveBeenCalledWith(cacheWorkspaceId, pensionDocumentId);

    cache.mockClear();
    const previous = savedWagePensionReturn("saved-2025-wage-pension", 2025);
    previous.save();
    const priorYear = await previous.reopen();
    expect(priorYear).toContain(pensionLine);
    expect(priorYear).toContain("Amount due · line 37$75");
    expect(cache).not.toHaveBeenCalled();
  } finally {
    cache.mockReset();
  }
});

/** Spec: spec/federal/ordinary-w2-employer-pension.yaml#uploaded-w-2-copy-b-in-the-2026-wage-and-pension-estimate. */
it("rechecks the uploaded W-2 and each required pension original after reopening", async () => {
  const fixture = savedWagePensionReturn("saved-2026-wages-and-pension-originals");
  const { cache, cacheWorkspaceId, pensionDocumentId, reopen, save, wage, wageFile } = fixture;
  const amount = "Amount due · line 37$23";
  const wageHold = "Restore the confirmed original W-2 Copy B in this browser";
  const pensionHold = "Restore the confirmed original Form 1099-R Copy B in this browser";
  const pensionMatched = "Original pension Copy B matched in this browser.";
  const reviewConfirmed = "Federal estimate details confirmed.";
  try {
    save();
    expect(await reopen()).toContain(amount);
    expect.soft(cache).toHaveBeenCalledWith(cacheWorkspaceId, wage.id);
    expect.soft(cache).toHaveBeenCalledWith(cacheWorkspaceId, pensionDocumentId);
    const confirmedReview = await reopen({ screen: "review" });
    expect(confirmedReview).toContain(reviewConfirmed);
    expect(confirmedReview).toContain(pensionMatched);

    fixture.files.delete(wage.id);
    const missingWage = await reopen();
    expect.soft(missingWage).toContain(wageHold);
    expect.soft(missingWage).not.toContain(amount);
    const missingWageReview = await reopen({ screen: "review" });
    expect.soft(missingWageReview).toContain(wageHold);
    expect.soft(missingWageReview).not.toContain(reviewConfirmed);

    expect(fixture.changedWageFile.size).toBe(wageFile.size);
    fixture.files.set(wage.id, fixture.changedWageFile);
    const changedWage = await reopen();
    expect.soft(changedWage).toContain(wageHold);
    expect.soft(changedWage).not.toContain(amount);
    const changedWageReview = await reopen({ screen: "review" });
    expect.soft(changedWageReview).toContain(wageHold);
    expect.soft(changedWageReview).not.toContain(reviewConfirmed);

    fixture.files.set(wage.id, wageFile);
    fixture.files.delete(pensionDocumentId);
    const missingPension = await reopen();
    expect.soft(missingPension).toContain(pensionHold);
    expect.soft(missingPension).not.toContain(amount);
    const missingPensionReview = await reopen({ screen: "review" });
    expect.soft(missingPensionReview).toContain(pensionHold);
    expect.soft(missingPensionReview).not.toContain(reviewConfirmed);
    expect.soft(missingPensionReview).not.toContain(pensionMatched);

    save(fixture.draft.pension);
    expect(await reopen()).toContain(amount);
    fixture.files.delete(wage.id);
    expect.soft(await reopen()).toContain(wageHold);

    fixture.pension.federalWithheld = "0";
    save({ ...fixture.draft.pension, copyBDelivery: "not-required" });
    expect.soft(await reopen()).toContain(wageHold);
    fixture.files.set(wage.id, wageFile);
    expect(await reopen()).toContain("Pension withholding · line 25b$0");
  } finally {
    cache.mockReset();
  }
});

/** Spec: spec/federal/ordinary-w2-employer-pension.yaml#replacement-pension-copy-b-in-federal-review. */
it("requires a fresh confirmation after a pending pension Copy B replacement", async () => {
  const fixture = savedWagePensionReturn("saved-2026-pension-replacement");
  const { cacheWorkspaceId, changedPensionFile: replacement, workspace } = fixture;
  fixture.save();
  const initial = loadGuidedFlowState(localStorage, workspace.id);
  if (!initial?.federalOrdinaryPaperDraft?.attachment) throw new Error("Expected original confirmations in the saved return.");
  const wageProof = initial.federalOrdinaryPaperDraft.attachment;
  let current = initial;
  const oldConfirmation = Promise.withResolvers<Uint8Array>();
  const inspection = Promise.withResolvers<string>();
  const storage = Promise.withResolvers<void>();
  const replacementDigest = createHash("sha256").update(new Uint8Array(await replacement.arrayBuffer())).digest("hex");
  const readPension = vi.spyOn(pensionOriginal, "readConfirmedPensionCopyB")
    .mockReturnValueOnce(oldConfirmation.promise).mockResolvedValue(Uint8Array.of(1));
  const inspectPension = vi.spyOn(pensionOriginal, "inspectEmployerPensionCopyB").mockReturnValue(inspection.promise);
  const inspectWage = vi.spyOn(ordinarySources, "inspectGuidedFederalOrdinaryW2Attachment").mockResolvedValue(wageProof);
  const store = vi.mocked(storePensionCopyB).mockImplementation(async (_cache, digest, file) => {
    await storage.promise;
    fixture.files.set(pensionCopyBDocumentId(digest), file);
  });
  function Review() {
    const [state, setState] = useState(initial!);
    return <FederalOrdinaryPaperSourceDetails state={state} workspace={workspace} documentCacheWorkspaceId={cacheWorkspaceId}
      onStateChange={next => { current = next; setState(next); }} />;
  }
  const panel = await mountGuidedPanel(<Review />);
  const confirmed = "Federal estimate details confirmed.";
  const action = "Confirm federal estimate details";
  async function selectPensionFile(file: File) {
    const input = panel.container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("Expected the pension PDF picker.");
    await act(async () => {
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  try {
    expect(panel.container.textContent).toContain(confirmed);
    await panel.click(action);
    await vi.waitFor(() => expect(readPension).toHaveBeenCalledOnce());

    // A file selection can already be queued when the earlier confirmation disables its fieldset.
    await selectPensionFile(replacement);
    await vi.waitFor(() => expect(inspectPension).toHaveBeenCalledOnce());
    expect.soft(current.federalOrdinaryPaperDraft?.pension?.copyBSha256).toBeUndefined();
    expect.soft(current.federalOrdinaryPaperDraft?.confirmation).toBeUndefined();
    expect.soft(panel.container.textContent).not.toContain(confirmed);

    await act(async () => { oldConfirmation.resolve(Uint8Array.of(1)); });
    expect.soft(inspectWage).not.toHaveBeenCalled();
    expect.soft(current.federalOrdinaryPaperDraft?.confirmation).toBeUndefined();
    await panel.click(action);
    expect.soft(readPension).toHaveBeenCalledOnce();

    await act(async () => { inspection.resolve(replacementDigest); });
    await vi.waitFor(() => expect(store).toHaveBeenCalledExactlyOnceWith(cacheWorkspaceId, replacementDigest, replacement));
    await panel.click(action);
    expect.soft(readPension).toHaveBeenCalledOnce();
    expect.soft(current.federalOrdinaryPaperDraft?.pension?.copyBSha256).toBeUndefined();

    await act(async () => { storage.resolve(); });
    expect(current.federalOrdinaryPaperDraft?.pension?.copyBSha256).toBe(replacementDigest);
    expect(current.federalOrdinaryPaperDraft?.confirmation).toBeUndefined();
    await panel.click(action);
    expect(readPension).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ copyBSha256: replacementDigest }), cacheWorkspaceId);
    expect(panel.container.textContent).toContain(confirmed);

    inspectPension.mockRejectedValueOnce(new Error("The replacement does not match the pension statement."));
    await selectPensionFile(replacement);
    await vi.waitFor(() => expect(panel.container.querySelector('[role="alert"]')?.textContent)
      .toContain("The replacement does not match the pension statement."));
    expect(current.federalOrdinaryPaperDraft?.pension?.copyBSha256).toBeUndefined();
    expect(current.federalOrdinaryPaperDraft?.confirmation).toBeUndefined();
  } finally {
    oldConfirmation.resolve(Uint8Array.of(1));
    inspection.resolve(replacementDigest);
    storage.resolve();
    await panel.dispose();
    fixture.cache.mockReset();
    store.mockReset();
    readPension.mockRestore();
    inspectPension.mockRestore();
    inspectWage.mockRestore();
  }
});

/** Spec: spec/federal/ordinary-bank-paper-original.yaml#uploaded-form-1099-int-in-the-2026-stock-estimate. */
it("rechecks the confirmed Form 1099-INT bytes before showing a reopened stock 2026 estimate", async () => {
  const workspace = ensureWorkspace(localStorage, "saved-2026-bank-interest");
  const cacheWorkspaceId = "private-saved-2026-bank-interest";
  workspace.returnSummary.targetTaxYear = 2026;
  const wage = { ...original, taxYear: 2026 };
  const bank = { ...wage, id: "bank-original", kind: "1099-int" as const, name: "bank.pdf" };
  workspace.documents = [wage, bank];
  const state = ordinaryW2Interview(2026);
  state.sectionData.review = { qof2026Disclosure: false };
  state.segmentation.incomeTypes.push("investments");
  state.sectionData["income-investments"] = { interestEntries: [{ ...completeInterestSource, sourceTaxYear: "2026",
    payer: "Fictional Domestic Bank", payerTin: "12-3814267", accountReference: "2187",
    interestIncome: "250.49", federalWithheld: "0" }], brokerageEntries: [], dividendEntries: [] };
  const draft = { ...ordinaryW2PaperFacts(2026), ordinaryReturnConfirmed: null,
    copyBDelivery: "uploaded-original" as const, copyBDocumentId: wage.id,
    sourceReference: `workspace-copy-b:${wage.id}`, bankInterestReturnConfirmed: true,
    bankStatementReference: "Domestic savings statement", noScheduleBTriggersConfirmed: true };
  const wageProof = { documentId: wage.id, sha256: "0".repeat(64) };
  const originalBytes = new TextEncoder().encode("previously verified bank statement bytes");
  const makeFile = (bytes: Uint8Array<ArrayBuffer>) => Object.assign(new File([bytes], bank.name), {
    arrayBuffer: async () => bytes.buffer,
  });
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft,
    bankCopyDocumentId: bank.id,
    bankAttachment: { documentId: bank.id, sha256: createHash("sha256").update(originalBytes).digest("hex") },
  }, wageProof, workspace);
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  const cache = vi.mocked(getCachedWorkspaceDocumentFile);
  const reopen = async (browserCache: string | null = cacheWorkspaceId) => {
    const reopened = loadGuidedFlowState(localStorage, workspace.id);
    if (!reopened) throw new Error("Expected saved bank interest return");
    const panel = await mountGuidedPanel(<OrdinaryW2FilingSummary state={reopened} workspace={workspace}
      cacheWorkspaceId={browserCache} />);
    try { return panel.container.textContent ?? ""; }
    finally { await panel.dispose(); }
  };
  const interest = "Taxable interest · line 2b$250";
  const hold = "Restore the confirmed original Form 1099-INT in this browser";
  try {
    cache.mockResolvedValue(makeFile(originalBytes));
    const confirmed = await reopen();
    expect(confirmed).toContain(interest);
    expect(confirmed).toContain("Tax · line 16$2053");
    expect(confirmed).toContain("Amount due · line 37$53");
    expect(confirmed).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
    for (const missing of [null, makeFile(new TextEncoder().encode("changed under the same document ID"))]) {
      cache.mockResolvedValue(missing);
      const held = await reopen();
      expect.soft(held).not.toContain(interest);
      expect.soft(held).toContain(hold);
    }
    expect(await reopen(null)).toContain(hold);
    expect(cache).toHaveBeenCalledWith(cacheWorkspaceId, bank.id);
    cache.mockClear();
    workspace.documents = [wage];
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft, wageProof, workspace);
    expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
    expect(await reopen()).toContain(interest);
    expect(cache).not.toHaveBeenCalled();
  } finally {
    cache.mockReset();
  }
});

it("rechecks the uploaded bank original on joint and two-employer stock estimates", async () => {
  const cache = vi.mocked(getCachedWorkspaceDocumentFile);
  const bytes = new TextEncoder().encode("verified Form 1099-INT for an existing two-wage return");
  const bank = { ...original, id: "bank", kind: "1099-int" as const, taxYear: 2026, name: "bank.pdf" };
  const bankAttachment = { documentId: bank.id, sha256: createHash("sha256").update(bytes).digest("hex") };
  try {
    for (const household of ["joint", "two-employer"] as const) {
      const { state, draft } = jointBankInterestInterview(2026, { interest: "250.49", owner: "primary" });
      const workspace = ensureWorkspace(localStorage, `stock-bank-${household}`);
      workspace.returnSummary.targetTaxYear = 2026;
      workspace.documents = [bank];
      const selected = { ...draft, bankCopyDocumentId: bank.id, bankAttachment };
      if (household === "joint") {
        state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, selected, workspace, "estimate");
      } else {
        state.segmentation.filingStatus = "single";
        const person = state.sectionData["personal-info"]!;
        person.spouse = undefined;
        person.livedWithSpouseAtAnyTimeDuringYear = undefined;
        state.sectionData["income-w2"]!.entries[1].accountHolder = "primary";
        state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, { ...selected,
          jointWages: undefined, ordinaryReturnConfirmed: null, bankInterestReturnConfirmed: true, twoEmployersConfirmed: true,
          bankStatementReference: "Domestic interest original", noScheduleBTriggersConfirmed: true,
          secondW2: { ...draft.secondW2, employeeFirstName: draft.employeeFirstName,
            employeeMiddleInitial: draft.employeeMiddleInitial, employeeLastName: draft.employeeLastName,
            employeeSsn: draft.employeeSsn },
        }, workspace);
      }
      expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
      const reopen = async () => {
        const reopened = loadGuidedFlowState(localStorage, workspace.id);
        if (!reopened) throw new Error("Expected saved multi-wage interest return");
        const panel = await mountGuidedPanel(<OrdinaryW2FilingSummary state={reopened} workspace={workspace}
          cacheWorkspaceId={workspace.id} />);
        try { return panel.container.textContent ?? ""; }
        finally { await panel.dispose(); }
      };
      cache.mockResolvedValue(Object.assign(new File([bytes], bank.name), { arrayBuffer: async () => bytes.buffer }));
      expect(await reopen()).toContain("Taxable interest · line 2b$250");
      cache.mockResolvedValue(null);
      const held = await reopen();
      expect(held).toContain("Restore the confirmed original Form 1099-INT in this browser");
      expect(held).not.toContain("Taxable interest · line 2b");
    }
  } finally {
    cache.mockReset();
  }
});

/** Spec: spec/federal/ordinary-w2-combined-interest-dividend.yaml. */
it("rechecks each uploaded original before confirming Review or showing a combined 2026 investment estimate", async () => {
  const workspace = ensureWorkspace(localStorage, "saved-2026-combined-investment-estimate");
  workspace.returnSummary.targetTaxYear = 2026;
  const cacheWorkspaceId = "private-combined-investment-cache";
  const wage = { ...original, taxYear: 2026 };
  const bank = { ...wage, id: "bank-original", kind: "1099-int" as const, name: "bank.pdf" };
  const dividend = { ...wage, id: "dividend-original", kind: "1099-div" as const, name: "dividend.pdf" };
  workspace.documents = [wage, bank, dividend];
  const state = ordinaryW2Interview(2026);
  state.segmentation.incomeTypes.push("investments");
  state.sectionData.review = { qof2026Disclosure: false };
  state.sectionData["income-investments"] = {
    interestEntries: [{ ...completeInterestSource, sourceTaxYear: "2026", payer: "Domestic Savings",
      payerTin: "12-3456711", accountReference: "Savings 7812", interestIncome: "250" }],
    dividendEntries: [{ ...completeDividendEntry, sourceTaxYear: "2026", payer: "Domestic Investment Co",
      payerTin: "12-3456722", accountReference: "Shares 5097", ordinaryDividends: "1000", qualifiedDividends: "0" }],
    brokerageEntries: [],
  };
  const originals = [bank, dividend].map(document => {
    const bytes = new TextEncoder().encode(`Previously verified original ${document.kind} statement`);
    return {
      document, file: Object.assign(new File([bytes], document.name), { arrayBuffer: async () => bytes.buffer }),
      attachment: { documentId: document.id, sha256: createHash("sha256").update(bytes).digest("hex") },
    };
  });
  const [bankOriginal, dividendOriginal] = originals;
  const separateStatements = {
    ...ordinaryW2PaperFacts(2026), ordinaryReturnConfirmed: null, combinedInvestmentReturnConfirmed: true,
    copyBDelivery: "uploaded-original" as const, copyBDocumentId: wage.id, sourceReference: `workspace-copy-b:${wage.id}`,
    bankStatementReference: "Domestic savings statement", dividendStatementReference: "Domestic dividend statement",
    noScheduleBTriggersConfirmed: true,
  };
  const wageAttachment = { documentId: wage.id, sha256: "0".repeat(64) };
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...separateStatements,
    bankCopyDocumentId: bank.id, bankAttachment: bankOriginal.attachment,
    dividendCopyDocumentId: dividend.id, dividendAttachment: dividendOriginal.attachment,
  }, wageAttachment, workspace);
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  const renderSources = (guidedState: typeof state) => renderToStaticMarkup(
    <FederalOrdinaryPaperSourceDetails state={guidedState} workspace={workspace} onStateChange={() => {}} />,
  );
  const offered = renderSources(state);
  expect(offered).toContain("Original bank Form 1099-INT PDF");
  expect(offered).toContain("Original Form 1099-DIV PDF");
  const gains = structuredClone(state);
  const gainStatement = gains.sectionData["income-investments"]?.dividendEntries[0];
  if (!gainStatement) throw new Error("Expected the dividend statement");
  gainStatement.capitalGainDistributions = "10";
  const fundGainSources = renderSources(gains);
  expect(fundGainSources).not.toContain("Original bank Form 1099-INT PDF");
  expect(fundGainSources).not.toContain("Original Form 1099-DIV PDF");

  async function expectReopenedDisplay(check: (text: string) => void) {
    const saved = loadGuidedFlowState(localStorage, workspace.id);
    if (!saved) throw new Error("Expected the saved investment estimate");
    expect(saved.federalOrdinaryPaperDraft).toMatchObject({ bankAttachment: bankOriginal.attachment, dividendAttachment: dividendOriginal.attachment });
    const panel = await mountGuidedPanel(<OrdinaryW2FilingSummary state={saved} workspace={workspace} cacheWorkspaceId={cacheWorkspaceId} />);
    try {
      await vi.waitFor(async () => {
        await act(async () => {});
        expect(cache).toHaveBeenCalledWith(cacheWorkspaceId, bank.id);
        expect(cache).toHaveBeenCalledWith(cacheWorkspaceId, dividend.id);
        check(panel.container.textContent ?? "");
      });
    } finally { await panel.dispose(); }
  }

  const reviewConfirmed = "Federal estimate details confirmed.";
  async function expectReopenedReview(expectedStatus: string) {
    const saved = loadGuidedFlowState(localStorage, workspace.id);
    if (!saved) throw new Error("Expected the saved investment estimate");
    const panel = await mountGuidedPanel(<FederalOrdinaryPaperSourceDetails state={saved} workspace={workspace}
      documentCacheWorkspaceId={cacheWorkspaceId} onStateChange={() => {}} />);
    try {
      await vi.waitFor(async () => {
        await act(async () => {});
        const text = panel.container.textContent ?? "";
        expect(text).toContain(expectedStatus);
        if (expectedStatus !== reviewConfirmed) expect(text).not.toContain(reviewConfirmed);
      });
    } finally { await panel.dispose(); }
  }

  const cache = vi.mocked(getCachedWorkspaceDocumentFile);
  const changedBytes = new TextEncoder().encode("A different statement under the saved document ID");
  const changedDividend = Object.assign(new File([changedBytes], dividend.name), { arrayBuffer: async () => changedBytes.buffer });
  const interestLine = "Taxable interest · line 2b$250";
  const dividendLine = "Ordinary dividends · line 3b$1000";
  try {
    cache.mockImplementation(async (_workspaceId, documentId) => originals.find(({ document }) => document.id === documentId)?.file ?? null);
    await expectReopenedDisplay(valid => {
      expect(valid).toContain(interestLine);
      expect(valid).toContain(dividendLine);
    });
    await expectReopenedReview(reviewConfirmed);
    for (const [unavailable, formName, file] of [[bank, "1099-INT", null], [dividend, "1099-DIV", changedDividend]] as const) {
      cache.mockClear();
      cache.mockImplementation(async (_workspaceId, documentId) => documentId === unavailable.id
        ? file : originals.find(({ document }) => document.id === documentId)?.file ?? null);
      await expectReopenedDisplay(held => {
        expect(held).not.toContain(interestLine);
        expect(held).not.toContain(dividendLine);
        expect(held).toContain(`Restore the confirmed original Form ${formName} in this browser`);
      });
      await expectReopenedReview(`Restore the confirmed original Form ${formName} in this browser`);
    }
    cache.mockClear();
    workspace.documents = [wage];
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, separateStatements, wageAttachment, workspace);
    expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
    await expectReopenedReview(reviewConfirmed);
    expect(cache).not.toHaveBeenCalled();
  } finally {
    cache.mockReset();
  }
});

it("guides the taxpayer to confirm the bank document year before offering the original", () => {
  for (const state of [ohioPrivateTwoW2Guided({ interest: "1500.01" }), ohioPrivateBankGuided("5000", "60")]) {
    const workspace = ensureWorkspace(localStorage, "bank-upload-year-help");
    const bank = { ...original, id: "bank-upload", kind: "unknown" as const, name: "Annual statement.pdf", taxYear: undefined };
    workspace.documents = [bank];
    const render = () => renderToStaticMarkup(<FederalOrdinaryPaperSourceDetails state={state} workspace={workspace} onStateChange={() => {}} />);
    expect(render()).toContain("Confirm document year");
    expect(render()).not.toContain("Original bank Form 1099-INT PDF");
    workspace.documents = [{ ...bank, taxYear: 2025 }];
    expect(render()).not.toContain("Confirm document year");
    expect(render()).toContain("Original bank Form 1099-INT PDF");
  }
});

it.each(["review", "advanced"] as const)("checks the uploaded W-2 bytes when reopening the ordinary 2026 estimate in %s", async screen => {
  const state = ordinaryW2Interview(2026);
  const workspace = ensureWorkspace(localStorage, `saved-ordinary-2026-original-check-${screen}`);
  workspace.returnSummary.targetTaxYear = 2026;
  const cacheWorkspaceId = "saved-ordinary-2026-original-check-files";
  const uploaded = { ...original, taxYear: 2026 };
  workspace.documents = [uploaded];
  const bytes = new TextEncoder().encode("verified ordinary W-2 source bytes");
  const file = (contents: Uint8Array<ArrayBuffer>) => Object.assign(new File([contents], uploaded.name), {
    arrayBuffer: async () => contents.buffer,
  });
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...ordinaryW2PaperFacts(2026), copyBDelivery: "uploaded-original", copyBDocumentId: uploaded.id,
  }, { documentId: uploaded.id, sha256: createHash("sha256").update(bytes).digest("hex") }, workspace);
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  const cached = vi.mocked(getCachedWorkspaceDocumentFile);
  const reopen = async (check: (text: string) => void) => {
    const reopened = loadGuidedFlowState(localStorage, workspace.id);
    if (!reopened) throw new Error("Expected the saved single W-2 estimate");
    const panel = await mountGuidedPanel(screen === "review" ? (
      <FederalOrdinaryPaperSourceDetails state={reopened} workspace={workspace}
        documentCacheWorkspaceId={cacheWorkspaceId} onStateChange={() => {}} />
    ) : <OrdinaryW2FilingSummary state={reopened} workspace={workspace} cacheWorkspaceId={cacheWorkspaceId} />);
    try {
      await vi.waitFor(async () => {
        await act(async () => {});
        check(panel.container.textContent ?? "");
      });
    } finally { await panel.dispose(); }
  };
  const confirmed = "Federal estimate details confirmed.";
  const due = "Amount due · line 37$23";
  const hold = "Restore the confirmed original W-2 Copy B in this browser or confirm the current statement again.";
  try {
    for (const unavailable of [null, file(new TextEncoder().encode("changed ordinary W-2 content"))]) {
      cached.mockClear();
      cached.mockResolvedValue(unavailable);
      await reopen(text => {
        expect(text).toContain(hold);
        expect(cached).toHaveBeenCalledExactlyOnceWith(cacheWorkspaceId, uploaded.id);
        expect(text).not.toContain(screen === "review" ? confirmed : due);
      });
    }
    cached.mockResolvedValue(file(bytes));
    await reopen(text => {
      if (screen === "review") {
        expect(text).toContain(confirmed);
      } else {
        expect(text).toContain("Wages · line 1a$35000");
        expect(text).toContain("W-2 withholding · line 25a$2000");
        expect(text).toContain("Tax · line 16$2023");
        expect(text).toContain(due);
      }
    });
    expect(cached).toHaveBeenCalledWith(cacheWorkspaceId, uploaded.id);
  } finally { cached.mockReset(); }
});

/** Spec: spec/federal/form-1040-two-ordinary-w2-paper.yaml. */
async function checkReopenedTwoEmployerOriginals(screens: ("review" | "advanced")[], withBank: boolean, checkBank = false) {
  const state = ordinaryW2Interview(2026);
  const wages = state.sectionData["income-w2"];
  if (!wages) throw new Error("Expected the ordinary wage fixture");
  const source = wages.entries[0];
  wages.entries = [
    { ...source, employerName: "Cedar Bakery", employerEin: "12-3456789", wages: "15000.25", federalWithheld: "899.25",
      socialSecurityWages: "15000.25", medicareWages: "15000.25", socialSecurityWithheld: "930.02", medicareWithheld: "217.50" },
    { ...source, employerName: "Oak Storage", employerEin: "23-4567890", wages: "20000.25", federalWithheld: "1100.25",
      socialSecurityWages: "20000.25", medicareWages: "20000.25", socialSecurityWithheld: "1240.02", medicareWithheld: "290.00" },
  ];
  const workspace = ensureWorkspace(localStorage, "saved-2026-two-employer-estimate");
  workspace.returnSummary.targetTaxYear = 2026;
  const cacheId = "saved-2026-two-employer-files";
  const base = ordinaryW2PaperFacts(2026);
  const bankBytes = new TextEncoder().encode("verified domestic Box 1 original bytes");
  const bank = { ...original, id: "bank", kind: "1099-int" as const, taxYear: 2026, name: "bank.pdf", size: bankBytes.length };
  const bankAttachment = { documentId: bank.id, sha256: createHash("sha256").update(bankBytes).digest("hex") };
  const cachedFile = (name: string, bytes: Uint8Array<ArrayBuffer>) =>
    Object.assign(new File([bytes], name), { arrayBuffer: async () => bytes.buffer });
  const bankFile = cachedFile(bank.name, bankBytes);
  if (withBank) {
    state.segmentation.incomeTypes.push("investments");
    state.sectionData.review = { qof2026Disclosure: false };
    state.sectionData["income-investments"] = { interestEntries: [{ ...completeInterestSource, sourceTaxYear: "2026",
      interestIncome: "250.49" }], brokerageEntries: [], dividendEntries: [] };
  }
  const w2s = ["Cedar", "Oak"].map(employer => {
    const bytes = new TextEncoder().encode(employer + " verified original bytes");
    const document = { ...original, id: employer, taxYear: 2026, name: employer + ".pdf", size: bytes.length };
    const replacement = bytes.slice();
    replacement[0] ^= 1;
    const personal = {
      employeeFirstName: base.employeeFirstName, employeeMiddleInitial: base.employeeMiddleInitial,
      employeeLastName: base.employeeLastName, employeeSsn: base.employeeSsn,
      copyBConfirmed: true, paperStatutoryEmployee: false,
    };
    const paper = { ...personal, copyBDelivery: "separate-paper" as const, copyBDocumentId: "", sourceReference: employer + " paper W-2" };
    const attached = { ...personal, copyBDelivery: "uploaded-original" as const, copyBDocumentId: document.id, sourceReference: document.name,
      attachment: { documentId: document.id, sha256: createHash("sha256").update(bytes).digest("hex") } };
    return { document, originalFile: cachedFile(document.name, bytes), wrongFile: cachedFile(document.name, replacement), paper, attached };
  });
  const [first, second] = w2s;
  const savedFiles = new Map(w2s.map(({ document, originalFile }) => [document.id, originalFile]));
  if (withBank) savedFiles.set(bank.id, bankFile);
  const cached = vi.mocked(getCachedWorkspaceDocumentFile);
  const save = (firstUploaded: boolean, secondUploaded: boolean, bankUploaded = withBank) => {
    workspace.documents = [firstUploaded ? first.document : null, secondUploaded ? second.document : null, bankUploaded ? bank : null]
      .filter(document => document !== null);
    state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, {
      ...base, ...(firstUploaded ? first.attached : first.paper),
      secondW2: secondUploaded ? second.attached : second.paper, twoEmployersConfirmed: true,
      ...(withBank && { ordinaryReturnConfirmed: null, bankInterestReturnConfirmed: true, noScheduleBTriggersConfirmed: true,
        bankStatementReference: "Annual domestic bank original" }),
      ...(bankUploaded && { bankCopyDocumentId: bank.id, bankAttachment }),
    }, workspace);
    expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  };
  const confirmed = "Federal estimate details confirmed.";
  const wageHold = "Restore the confirmed original W-2 Copy B in this browser";
  const bankHold = "Restore the confirmed original Form 1099-INT in this browser";
  const reopen = async (hold?: string) => {
    for (const screen of screens) {
      const reopened = loadGuidedFlowState(localStorage, workspace.id);
      if (!reopened) throw new Error("Expected the saved two-employer estimate");
      const panel = await mountGuidedPanel(screen === "review" ? (
        <FederalOrdinaryPaperSourceDetails state={reopened} workspace={workspace} documentCacheWorkspaceId={cacheId}
          onStateChange={() => {}} />
      ) : <OrdinaryW2FilingSummary state={reopened} workspace={workspace} cacheWorkspaceId={cacheId} />);
      try {
        await vi.waitFor(async () => {
          await act(async () => {});
          const text = panel.container.textContent ?? "";
          if (hold) {
            expect(text).toContain(hold);
            expect(text).not.toContain(confirmed);
            expect(text).not.toContain("Tax · line 16");
            expect(text).not.toContain("Amount due · line 37");
          } else if (screen === "review") {
            expect(text).toContain(confirmed);
          } else {
            expect(text).toContain(withBank ? "Tax · line 16$2053" : "Tax · line 16$2023");
            expect(text).toContain(withBank ? "Amount due · line 37$53" : "Amount due · line 37$23");
            if (withBank) expect(text).toContain("Taxable interest · line 2b$250");
            expect(text).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
          }
        });
      } finally { await panel.dispose(); }
    }
  };

  const checkReplacement = async (id: string, originalFile: File, wrongFile: File, hold: string) => {
    expect(wrongFile.size).toBe(originalFile.size);
    savedFiles.delete(id);
    await reopen(hold);
    savedFiles.set(id, wrongFile);
    await reopen(hold);
    savedFiles.set(id, originalFile);
    await reopen();
  };
  try {
    cached.mockImplementation(async (scope, id) => scope === cacheId ? savedFiles.get(id) ?? null : null);
    save(true, true);
    await reopen();
    if (checkBank) {
      const replacement = bankBytes.slice();
      replacement[0] ^= 1;
      await checkReplacement(bank.id, bankFile, cachedFile(bank.name, replacement), bankHold);
    } else {
      for (const { document, originalFile, wrongFile } of w2s) {
        await checkReplacement(document.id, originalFile, wrongFile, wageHold);
      }
      save(false, true);
      cached.mockClear();
      await reopen();
      expect(cached.mock.calls.filter(([, id]) => id !== bank.id)).toEqual(screens.map(() => [cacheId, second.document.id]));
    }
    save(false, false, false);
    cached.mockClear();
    await reopen();
    expect(cached).not.toHaveBeenCalled();
  } finally { cached.mockReset(); }
}

it("rechecks each uploaded Copy B when reopening the 2026 two-employer estimate", async () => {
  await checkReopenedTwoEmployerOriginals(["review", "advanced"], false);
});
it("rechecks each uploaded Copy B when reopening the 2026 two-employer estimate with bank interest in Review", async () => {
  await checkReopenedTwoEmployerOriginals(["review"], true);
});
it("rechecks each uploaded Copy B when reopening the 2026 two-employer estimate with bank interest in Advanced", async () => {
  await checkReopenedTwoEmployerOriginals(["advanced"], true);
});
it("rechecks the uploaded Form 1099-INT in Review when reopening the 2026 two-employer estimate", async () => {
  await checkReopenedTwoEmployerOriginals(["review"], true, true);
});

it("reconciles the reopened return to the original W-2 before showing its tax and settlement", () => {
  for (const year of [2025, 2026] as const) {
    const state = ordinaryW2Interview(year);
    const workspace = ensureWorkspace(localStorage, `saved-paper-${year}`);
    workspace.returnSummary.targetTaxYear = year;
    const render = (privatePaperRehearsal = false) => renderToStaticMarkup(
      <OrdinaryW2FilingSummary state={loadGuidedFlowState(localStorage, workspace.id) ?? state} workspace={workspace}
        privatePaperRehearsal={privatePaperRehearsal} />,
    );
    expect(render()).toContain("Confirm your W-2");
    const directory = "https://www.irs.gov/filing/where-to-file-paper-tax-returns-with-or-without-a-payment";
    expect(render()).not.toContain(directory);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(year));
    expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
    const html = render();
    const summary = new DOMParser().parseFromString(html, "text/html");
    const mailingLink = summary.querySelector('a[rel~="noreferrer"]');
    if (year === 2025) {
      expect(summary.querySelector('[aria-label="Federal paper filing copy"]')).not.toBeNull();
      expect(html).toContain("Sign and date Form 1040. Attach your paper W-2 Copy B to the front of the return.");
      expect(mailingLink?.getAttribute("href")).toBe(directory);
      expect(mailingLink?.parentElement?.textContent).toContain("whether you enclose a payment");
    } else {
      expect(summary.querySelector('[aria-label="Federal Form 1040 estimate"]')).not.toBeNull();
      expect(html).toContain("Keep your original tax documents with your records.");
      expect(html).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
      expect(summary.querySelector("details")).toBeNull();
      expect(summary.body.textContent).not.toContain("Sign and date Form 1040");
      expect(html).not.toContain(directory);
      const rehearsal = new DOMParser().parseFromString(render(true), "text/html");
      expect(rehearsal.body.textContent).toContain("final 2026 Form 1040 instructions");
      const assembly = rehearsal.querySelector("details");
      expect(assembly?.hasAttribute("open")).toBe(false);
      expect(assembly?.querySelector("summary")?.textContent).toBe("Paper assembly after approval");
      expect(assembly?.textContent).toContain("Sign and date Form 1040. Attach your paper W-2 Copy B to the front of the return.");
      expect(rehearsal.querySelector(`a[href="${directory}"]`)).toBeNull();
    }
    for (const amount of ["35000", "2000", ...(year === 2025 ? ["2075", "75"] : ["2023", "23"])]) {
      expect(html).toContain(`<dd>$${amount}</dd>`);
    }
    expect(html).toContain(`<dt>Standard deduction · line 12e</dt><dd>$${year === 2025 ? "15750" : "16100"}</dd>`);
    expect(html).toContain(`<dt>Taxable income · line 15</dt><dd>$${year === 2025 ? "19250" : "18900"}</dd>`);
    expect(html.match(/line 12e<\/dt>/g)).toHaveLength(1);
    expect(html).toContain(`final ${year} IRS tax table`);
    if (year === 2025) expect(html).toContain("filing copy is unavailable");
    expect(html).not.toContain("111223333");
    const prepared = prepareGuidedFederalOrdinaryPaperReturn(state);
    if (!prepared) throw new Error("Expected confirmed federal inputs");
    const uploaded = { ...original, taxYear: year };
    const attached = { ...prepared.paper, originalW2: { ...prepared.paper.originalW2, copyBDelivery: "uploaded-original" as const,
      copyBDocumentId: uploaded.id, copyBDocumentSha256: "0".repeat(64) } };
    workspace.documents = [uploaded];
    expect(render()).toContain("Reconcile the documents");
    expect(render()).not.toContain("<dd>");
    expect(workspaceMatchesOrdinaryW2Original(workspace, attached)).toBe(true);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
      ...ordinaryW2PaperFacts(year), copyBDelivery: "uploaded-original", copyBDocumentId: uploaded.id,
    }, { documentId: uploaded.id, sha256: "0".repeat(64) });
    expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
    const attachedHtml = render();
    if (year === 2025) {
      expect(attachedHtml).toContain("Sign and date Form 1040. Print your uploaded W-2 Copy B and attach it to the front of the return.");
    } else {
      expect(attachedHtml).toContain("Restore the confirmed original W-2 Copy B in this browser");
      expect(attachedHtml).not.toContain("Amount due · line 37");
      expect(attachedHtml).not.toContain("Print your uploaded W-2 Copy B");
      const attachedSummary = new DOMParser().parseFromString(render(true), "text/html");
      expect(attachedSummary.querySelector("details:not([open])")?.textContent).toContain("Sign and date Form 1040. Print your uploaded W-2 Copy B and attach it to the front of the return.");
    }
    workspace.documents = [uploaded, { ...uploaded, id: "second-wage-statement" }];
    expect(workspaceMatchesOrdinaryW2Original(workspace, attached)).toBe(false);
  }
});

it("shows zero due in the reopened 2026 estimate when withholding covers the exact tax", () => {
  const state = ordinaryW2Interview(2026);
  const entry = state.sectionData["income-w2"]?.entries[0];
  if (!entry) throw new Error("Expected the existing ordinary W-2 fixture");
  entry.federalWithheld = "2023.00";
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(2026));

  const workspace = ensureWorkspace(localStorage, "saved-paper-2026-zero");
  workspace.returnSummary.targetTaxYear = 2026;
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  const reopened = loadGuidedFlowState(localStorage, workspace.id);
  if (!reopened) throw new Error("Expected the saved 2026 return");
  const html = renderToStaticMarkup(<OrdinaryW2FilingSummary state={reopened} workspace={workspace} />);
  const page = new DOMParser().parseFromString(html, "text/html");
  const summary = page.querySelector('[aria-label="Federal Form 1040 estimate"]');
  const rows = Array.from(summary?.querySelectorAll("dl > div") ?? [], row => [
    row.querySelector("dt")?.textContent,
    row.querySelector("dd")?.textContent,
  ]);
  expect(rows).toContainEqual(["Tax · line 16", "$2023"]);
  expect(rows).toContainEqual(["W-2 withholding · line 25a", "$2023"]);
  expect(rows).toContainEqual(["Amount due · line 37", "$0"]);
  expect(rows.some(([label]) => label === "Overpayment · line 34")).toBe(false);
});

it("shows the head-of-household estimate when the child tax credit is fully used", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const reviewedOn = "2027-03-02";
    vi.setSystemTime(new Date(reviewedOn + "T17:00:00Z"));
    const state = ordinaryW2Interview(2026);
    state.segmentation.filingStatus = "hoh";
    const person = state.sectionData["personal-info"]!;
    person.dependentCount = "1";
    person.dependentCountConfirmedForYear = undefined;
    person.employmentValidSsnIssuedByDueDate = true;
    person.dependents = [{
      firstName: "Avery", lastName: "Example", ssn: "345-67-8910", dateOfBirth: "2017-04-07",
      relationship: "child", monthsLivedWithYou: "9", qualifiesForCTC: true, ctcSsnEligible: true,
      qualifiesForEIC: true, qualifiesForODC: false,
    }];
    person.eicClaimantEligibility = {
      sourceTaxYear: "2026", sourceReference: "Parent eligibility records", sourceFactsConfirmed: true,
      primaryNonresidentAlienDuringYear: false, primaryQualifyingChildOfAnotherTaxpayer: false,
    };
    const history = fictionalGuidedEmptyEicHistory(person, "hoh", 2026);
    history.reviewedThroughDate = history.preparationAsOfDate = reviewedOn;
    person.eicDisallowanceHistory = history;
    Object.assign(state.sectionData["income-w2"]!.entries[0], {
      wages: "48000", federalWithheld: "1000", socialSecurityWages: "48000", socialSecurityWithheld: "2976",
      medicareWages: "48000", medicareWithheld: "696",
    });
    const draft = {
      ...ordinaryW2PaperFacts(2026),
      hasQualifyingEicChild: true,
      household: {
        sourceReference: "Annual household cost ledger", totalCost: "30000", paidByTaxpayer: "22000",
        unmarriedAtYearEnd: true,
        child: {
          sourceReference: "Family records", relationship: "Daughter" as const, sharedUsHomeConfirmed: true,
          dependencyTestsConfirmed: true, noForm8862Required: true, fullTimeStudent: false, permanentlyDisabled: false,
        },
        refundableChild: {
          incomeSourceReference: "W-2 and account records", residenceReference: "School attendance and lease",
          continuousUsStayFrom: "2026-01-01", continuousUsStayThrough: "2026-09-30", residenceMonths: "9",
          continuousOnlyUsStayConfirmed: true, unmarriedLivingChildConfirmed: true, childTimelySsnConfirmed: true,
          onlyChildAndSoleClaimantConfirmed: true, noInvestmentIncomeConfirmed: true, noForeignIncomeOrForm2555Confirmed: true,
          ordinaryEligibleWagesOnlyConfirmed: true, onlyWagesAndRefundableFamilyCreditsConfirmed: true,
          originalReturnConfirmed: true, receiveBenefitConfirmed: true, usCitizenConfirmed: true,
        },
      },
    };
    const workspace = ensureWorkspace(localStorage, "hoh-eic-only-estimate");
    workspace.returnSummary.targetTaxYear = 2026;
    state.federalOrdinaryPaperDraft = draft;
    const unconfirmed = renderToStaticMarkup(<OrdinaryW2FilingSummary state={state} workspace={workspace} />);
    expect(unconfirmed).toContain("Confirm your original W-2 and your household and child details");
    const panel = await mountGuidedPanel(<FederalOrdinaryPaperSourceDetails state={state} workspace={workspace}
      onStateChange={next => { expect(saveGuidedFlowState(localStorage, workspace.id, next)).toBe(true); }} />);
    try {
      await panel.click("Confirm federal estimate details");
      expect(panel.container.querySelector("[role=alert]")?.textContent).toBeUndefined();
    } finally {
      await panel.dispose();
    }
    const reopened = loadGuidedFlowState(localStorage, workspace.id)!;
    const render = (privatePaperRehearsal = false) => new DOMParser().parseFromString(renderToStaticMarkup(
      <OrdinaryW2FilingSummary state={reopened} workspace={workspace} privatePaperRehearsal={privatePaperRehearsal} />,
    ), "text/html");
    const summary = render();
    expect(summary.querySelector('[aria-label="Federal Form 1040 estimate"]')).not.toBeNull();
    const values = Object.fromEntries([...summary.querySelectorAll("dt")].map(
      term => [term.textContent, term.nextElementSibling?.textContent],
    ));
    expect(values).toMatchObject({
      "Nonrefundable child tax credit · Schedule 8812 and line 19": "$2200",
      "Earned income credit (refundable) · line 27a": "$570",
      "Overpayment · line 34": "$1259",
    });
    expect(summary.body.textContent).not.toContain("Additional child tax credit");
    expect(summary.querySelector("details")).toBeNull();
    expect(render(true).body.textContent).not.toContain("$1259");
  } finally {
    vi.useRealTimers();
  }
});

it("reopens the joint one-earner estimate when the child tax credit is fully used", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2027-03-02T17:00:00Z"));
    const { state, family } = refundableJointInterview(2026, "primary");
    Object.assign(state.sectionData["income-w2"]!.entries[0], {
      wages: "55000", federalWithheld: "1000", socialSecurityWages: "55000", socialSecurityWithheld: "3410",
      medicareWages: "55000", medicareWithheld: "797.50",
    });
    const workspace = ensureWorkspace(localStorage, "joint-one-earner-eic-only-estimate");
    workspace.returnSummary.targetTaxYear = 2026;
    state.federalOrdinaryPaperDraft = family;
    const panel = await mountGuidedPanel(<FederalOrdinaryPaperSourceDetails state={state} workspace={workspace}
      onStateChange={next => { expect(saveGuidedFlowState(localStorage, workspace.id, next)).toBe(true); }} />);
    try {
      await panel.click("Confirm federal estimate details");
      expect(panel.container.querySelector("[role=alert]")?.textContent).toBeUndefined();
    } finally {
      await panel.dispose();
    }
    const reopened = loadGuidedFlowState(localStorage, workspace.id)!;
    const render = (privatePaperRehearsal = false) => new DOMParser().parseFromString(renderToStaticMarkup(
      <OrdinaryW2FilingSummary state={reopened} workspace={workspace} privatePaperRehearsal={privatePaperRehearsal} />,
    ), "text/html");
    const summary = render().querySelector('[aria-label="Federal Form 1040 estimate"]');
    expect(summary).not.toBeNull();
    const values = Object.fromEntries([...summary!.querySelectorAll("dt")].map(
      term => [term.textContent, term.nextElementSibling?.textContent],
    ));
    expect(values).toMatchObject({
      "Nonrefundable child tax credit · Schedule 8812 and line 19": "$2200",
      "Earned income credit (refundable) · line 27a": "$613",
      "Overpayment · line 34": "$1530",
    });
    expect(summary?.textContent).not.toContain("Additional child tax credit");
    expect(summary?.querySelector("details")).toBeNull();
    expect(render(true).body.textContent).not.toContain("$1530");
  } finally {
    vi.useRealTimers();
  }
});

it("reopens the joint estimate with two wage earners and both refundable credits", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2027-03-02T17:00:00Z"));
    const { state, family } = refundableJointInterview(2026, "primary");
    const other = jointWageInterview(2026);
    const wageEntries = state.sectionData["income-w2"]!.entries;
    wageEntries.push({ ...other.state.sectionData["income-w2"]!.entries[1] });
    Object.assign(wageEntries[0], { wages: "20000.24", federalWithheld: "999.75", socialSecurityWages: "20000.24",
      socialSecurityWithheld: "1240.01", medicareWages: "20000.24", medicareWithheld: "290.00" });
    Object.assign(wageEntries[1], { wages: "14999.76", federalWithheld: "1000.25", socialSecurityWages: "14999.76",
      socialSecurityWithheld: "929.99", medicareWages: "14999.76", medicareWithheld: "217.50" });
    const workspace = ensureWorkspace(localStorage, "joint-two-earner-refundable-estimate");
    workspace.returnSummary.targetTaxYear = 2026;
    const jointWages = { ...family.jointWages, noIncomeSpouse: undefined };
    state.federalOrdinaryPaperDraft = { ...family, secondW2: other.draft.secondW2,
      jointWages: { ...jointWages, refundableChild: undefined } };
    const editor = (privatePaperRehearsal = false) => renderToStaticMarkup(<FederalOrdinaryPaperSourceDetails
      state={state} workspace={workspace} privatePaperRehearsal={privatePaperRehearsal} onStateChange={() => {}} />);
    expect(editor()).toContain("Add earned income and additional child tax credit records");
    expect(editor(true)).not.toContain("Add earned income and additional child tax credit records");

    state.federalOrdinaryPaperDraft = { ...state.federalOrdinaryPaperDraft, jointWages };
    const panel = await mountGuidedPanel(<FederalOrdinaryPaperSourceDetails state={state} workspace={workspace}
      onStateChange={next => { expect(saveGuidedFlowState(localStorage, workspace.id, next)).toBe(true); }} />);
    try {
      await panel.click("Confirm federal estimate details");
      expect(panel.container.querySelector("[role=alert]")?.textContent).toBeUndefined();
    } finally {
      await panel.dispose();
    }
    const reopened = loadGuidedFlowState(localStorage, workspace.id)!;
    const render = (privatePaperRehearsal = false) => new DOMParser().parseFromString(renderToStaticMarkup(
      <OrdinaryW2FilingSummary state={reopened} workspace={workspace} privatePaperRehearsal={privatePaperRehearsal} />,
    ), "text/html");
    const estimate = render().querySelector('[aria-label="Federal Form 1040 estimate"]');
    expect(estimate).not.toBeNull();
    const values = Object.fromEntries([...estimate!.querySelectorAll("dt")].map(term => [term.textContent, term.nextElementSibling?.textContent]));
    expect(values).toMatchObject({
      "Wages · line 1a": "$35000", "W-2 withholding · line 25a": "$2000", "Child tax credit · Schedule 8812 and line 19": "$281",
      "Additional child tax credit · line 28": "$1700", "Earned income credit · line 27a": "$3809", "Overpayment · line 34": "$7509",
    });
    expect(estimate?.querySelector("details")).toBeNull();
    expect(render(true).body.textContent).not.toContain("$7509");
    reopened.sectionData["income-w2"]!.entries[1].federalWithheld = "1000.26";
    expect(render().body.textContent).not.toContain("$7509");
  } finally {
    vi.useRealTimers();
  }
});

it.each(["review", "advanced"] as const)("reopens a 2026 homeowner with both original PDFs in %s", async screen => {
  const { state, draft } = homeowner(2026);
  const workspace = ensureWorkspace(localStorage, `mortgage-original-${screen}`);
  workspace.returnSummary.targetTaxYear = 2026;
  const wage = { ...original, taxYear: 2026 };
  workspace.documents = [wage, homeownerOriginalDocument];
  const cache = vi.mocked(getCachedWorkspaceDocumentFile);
  const wages = new TextEncoder().encode("W-2 verified bytes");
  const mortgage = new TextEncoder().encode("1098 verified bytes");
  const proof = (documentId: string, bytes: Uint8Array) => ({ documentId, sha256: createHash("sha256").update(bytes).digest("hex") });
  const file = (bytes: Uint8Array<ArrayBuffer>) => Object.assign(new File([bytes], "synthetic.pdf"), {
    arrayBuffer: async () => bytes.buffer,
  });
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...draft, copyBDelivery: "uploaded-original", copyBDocumentId: wage.id,
    homeownerCopyDocumentId: homeownerOriginalDocument.id, homeownerAttachment: proof(homeownerOriginalDocument.id, mortgage),
  }, proof(wage.id, wages), workspace, "estimate");
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  const open = async (check: (text: string) => void) => {
    const reopened = loadGuidedFlowState(localStorage, workspace.id);
    if (!reopened) throw new Error("Expected the saved homeowner return");
    const panel = await mountGuidedPanel(screen === "review" ? (
      <FederalOrdinaryPaperSourceDetails state={reopened} workspace={workspace}
        documentCacheWorkspaceId={workspace.id} onStateChange={() => {}} />
    ) : <OrdinaryW2FilingSummary state={reopened} workspace={workspace} cacheWorkspaceId={workspace.id} />);
    try {
      await vi.waitFor(async () => {
        await act(async () => {});
        check(panel.container.textContent ?? "");
      });
    } finally { await panel.dispose(); }
  };
  const verified = screen === "review" ? "Federal estimate details confirmed." : "Amount due · line 37$291";
  try {
    cache.mockImplementation(async (_workspace, id) => id === wage.id ? file(wages) : file(mortgage));
    await open(text => expect(text).toContain(verified));
    cache.mockImplementation(async (_workspace, id) => id === wage.id ? file(wages) : null);
    await open(text => {
      expect(text).toContain("Restore the confirmed original Form 1098 in this browser");
      expect(text).not.toContain(verified);
    });
    cache.mockImplementation(async (_workspace, id) => id === wage.id ? file(new TextEncoder().encode("wrong wages")) : file(mortgage));
    await open(text => {
      expect(text).toContain("Restore the confirmed original W-2 Copy B in this browser");
      expect(text).not.toContain(verified);
    });
    cache.mockImplementation(async (_workspace, id) => id === wage.id ? file(wages) : file(mortgage));
    await open(text => expect(text).toContain(verified));
  } finally { cache.mockReset(); }
});
