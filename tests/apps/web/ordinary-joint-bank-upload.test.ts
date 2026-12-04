/** Spec: federal/ordinary-joint-wages-bank-interest.yaml. */
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PDFDocument } from "pdf-lib";
import { FederalOrdinaryPaperSourceDetails } from "@/components/guided-interview/federal-ordinary-paper-source-details";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { confirmJointWagePaperDraft, inspectJointBankOriginal } from "@/lib/guided-joint-wage-paper";
import { inspectTwoEmployerOriginal } from "@/lib/guided-two-employer-paper";
import { cacheWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { prepareSavedJointWagePacket } from "@/lib/saved-joint-wage-paper";
import { confirmWorkspaceDocumentTaxYear, createWorkspaceRecord, ingestHostedDocumentFiles } from "@/lib/workspace-storage";
import { sanitizeWorkspaceForHostedStorage } from "@/lib/hosted-privacy";
import { hostedDocumentCacheId } from "@/lib/hosted-workspace-browser-state";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { memoryIndexedDb } from "../../fixtures/memory-indexeddb";
import { printedBank } from "../../fixtures/ordinary-bank-copy-b";
import { jointBankInterestInterview } from "../../fixtures/ordinary-joint-bank-interest";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { ingestOriginals, recoveryOwner, type Adapter } from "../../fixtures/state-cohort-recovery";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";
import { saveAndReopen } from "./pa-private-paper-sources";

const year = 2026;
const spouse = { year: "2026", name: "Casey J River", ssn: "234-56-7888" };
const bankOriginal = (recipient = spouse, interest = "1700.50", account = "Savings 9876", withheld = "") =>
  printedBank(interest, "Domestic Savings Bank", "34-5678901", account, withheld, recipient);

beforeEach(() => {
  const cache = memoryIndexedDb();
  vi.stubGlobal("indexedDB", cache.indexedDB);
  vi.stubGlobal("IDBKeyRange", cache.IDBKeyRange);
});
afterEach(() => vi.unstubAllGlobals());

async function uploaded(adapter: Adapter, oneWage = true) {
  const { state, draft } = jointBankInterestInterview(year);
  const entries = state.sectionData["income-w2"]?.entries;
  assert.ok(entries);
  if (oneWage) entries.pop();
  const entry = entries[0];
  Object.assign(entry, { employerEin: "12-3456789", socialSecurityWages: "35000", socialSecurityWithheld: "2170",
    medicareWages: "35000", medicareWithheld: "507.50" });
  const w2 = await ordinaryW2CopyB(year, { wages: "35000.00", federalWithheld: "2000.00",
    socialSecurityWages: "35000.00", socialSecurityWithheld: "2170.00", medicareWages: "35000.00", medicareWithheld: "507.50" });
  const bank = await bankOriginal();
  const workspaceId = "joint-bank-" + adapter;
  const files = [new File([w2], "payroll.pdf", { type: "application/pdf" }), bank];
  const hosted = createWorkspaceRecord(workspaceId, { storageMode: "hosted-postgres" });
  hosted.returnSummary.targetTaxYear = year;
  const hostedCache = hostedDocumentCacheId(recoveryOwner, workspaceId);
  const result = adapter === "hosted" ? {
    workspace: await ingestHostedDocumentFiles(hosted, await prepareUploadableFiles(files), files, hostedCache,
      async next => sanitizeWorkspaceForHostedStorage(next)),
    cacheWorkspaceId: hostedCache,
  } : await ingestOriginals(workspaceId, year, files.map(file => ({ file })));
  const w2Document = result.workspace.documents.find(doc => doc.kind === "w2");
  const bankDocument = result.workspace.documents.find(doc => doc.kind === "1099-int" || doc.kind === "unknown");
  assert.ok(w2Document && bankDocument);
  const workspace = confirmWorkspaceDocumentTaxYear(result.workspace, bankDocument.id, year);
  const cache = result.cacheWorkspaceId;
  const first = await inspectTwoEmployerOriginal(state, workspace, cache, {
    ...draft, copyBDelivery: "uploaded-original", copyBDocumentId: w2Document.id,
  }, 0);
  const selected = { ...draft, ...first, bankCopyDocumentId: bankDocument.id,
    ...(oneWage ? { secondW2: undefined, jointWages: { ...draft.jointWages,
      spouseWithoutWages: "spouse" as const, spouseWithoutWagesIncome: "savings-interest" as const } } : {}) };
  return {
    state, selected, workspace, cache, w2, bank, bankDocument,
    request: { workspace, cacheWorkspaceId: cache, template: await readFile("forms/blank/2026/f1040.pdf"),
      scheduleBTemplate: await readFile("forms/blank/2026/f1040sb.pdf"), observedThrough: "2026-12-03" },
  };
}

it.each(["self-host", "hosted"] as const)(
  "reopens an uploaded 2026 spouse bank original as a separate records copy on %s",
  async adapter => {
    const cohort = await uploaded(adapter, adapter === "self-host");
    const bankAttachment = await inspectJointBankOriginal(cohort.state, cohort.workspace, cohort.cache, cohort.selected);
    cohort.state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(cohort.state, { ...cohort.selected, bankAttachment }, cohort.workspace);
    const state = saveAndReopen(cohort.workspace.id, cohort.state);
    const details = renderToStaticMarkup(createElement(FederalOrdinaryPaperSourceDetails, {
      state, workspace: cohort.workspace, documentCacheWorkspaceId: cohort.cache, onStateChange: () => {},
    }));
    expect(details).toContain("Original bank Form 1099-INT PDF");
    expect(details).toContain('value="' + cohort.bankDocument.id + '" selected=""');
    const refundElection = adapter === "self-host" ? { taxYear: year, refundAmount: "1547", routingNumber: "021000021",
      accountNumber: "01344987", accountType: "checking" as const, confirmed: true as const } : undefined;
    const packet = await prepareSavedJointWagePacket({ ...cohort.request, state, refundElection });
    expect(packet).toMatchObject({ bankRecordCopy: new Uint8Array(await cohort.bank.arrayBuffer()) });
    expect(packet.employeeCopyBs).toEqual(adapter === "self-host" ? [cohort.w2] : [cohort.w2, undefined]);
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    const oneWage = adapter === "self-host";
    expect(printed1040Amount(front, "1a")).toBe(oneWage ? "35000" : "70000");
    expect(printed1040Amount(front, "2b")).toBe("1701");
    expect(printed1040Amount(back, "25d")).toBe(oneWage ? "2000" : "4000");
    assert.ok("scheduleB" in packet && packet.scheduleB);
    const [schedule] = await printedRows(packet.scheduleB, [1]);
    expect(schedule.filter(item => item.str === "Domestic Savings Bank")).toHaveLength(1);
    expect(schedule.filter(item => item.str === "1701")).toHaveLength(3);
    expect(printed1040Amount(back, "16")).toBe(adapter === "self-host" ? "453" : "4247");
    expect(printed1040Amount(back, adapter === "self-host" ? "35a" : "37")).toBe(adapter === "self-host" ? "1547" : "247");
  }, 15000,
);

it("holds wrong-year, wrong-owner, mismatched, duplicate and replacement bank originals", async () => {
  const cohort = await uploaded("self-host");
  const { state, workspace, cache, selected, bankDocument } = cohort;
  const bankAttachment = await inspectJointBankOriginal(state, workspace, cache, selected);
  assert.ok(bankAttachment);
  const draft = { ...selected, bankAttachment };
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft, workspace);
  const reopened = saveAndReopen(workspace.id, state);
  const prepare = (current = workspace) => prepareSavedJointWagePacket({ ...cohort.request, state: reopened, workspace: current });
  const select = () => inspectJointBankOriginal(state, workspace, cache, selected);
  const storeOriginal = async (file: File) => cacheWorkspaceDocumentFiles(cache, [{ documentId: bankDocument.id, file }]);
  const otherYear = { ...workspace, documents: workspace.documents.map(doc => doc.id === bankDocument.id ? { ...doc, taxYear: 2025 } : doc) };
  await expect(inspectJointBankOriginal(state, otherYear, cache, selected)).rejects.toThrow(/this year/);
  await expect(prepare(otherYear)).rejects.toThrow(/original/i);
  const repeated = { ...workspace, documents: [...workspace.documents, { ...bankDocument, id: "second-bank" }] };
  expect(() => confirmJointWagePaperDraft(state, draft, repeated)).toThrow(/each uploaded document/);
  await expect(prepare(repeated)).rejects.toThrow(/original/i);
  expect(() => confirmJointWagePaperDraft(state, { ...draft, bankCopyDocumentId: selected.copyBDocumentId,
    bankAttachment: { ...bankAttachment, documentId: selected.copyBDocumentId } }, workspace)).toThrow(/separate original/);
  expect(() => confirmJointWagePaperDraft(state, { ...draft, bankCopyDocumentId: undefined, bankAttachment: undefined }, workspace))
    .toThrow(/each uploaded document/);

  const reissued = await PDFDocument.load(await cohort.bank.arrayBuffer());
  reissued.setTitle("Fictional replacement with identical reported values");
  await storeOriginal(new File([Uint8Array.from(await reissued.save())], cohort.bank.name, { type: "application/pdf" }));
  expect((await select())?.sha256).not.toBe(bankAttachment.sha256);
  await expect(prepare()).rejects.toThrow(/has changed/);

  await storeOriginal(await bankOriginal({ ...spouse, year: "2025" }));
  await expect(select()).rejects.toThrow(/calendar year/);
  await expect(prepare()).rejects.toThrow(/has changed/);
  await storeOriginal(await bankOriginal({ ...spouse, ssn: "111-22-7888" }));
  await expect(select()).rejects.toThrow(/recipient name and full SSN/);
  await storeOriginal(await bankOriginal({ ...spouse, name: "Jordan A Example" }));
  await expect(select()).rejects.toThrow(/recipient name and full SSN/);
  await storeOriginal(await bankOriginal(spouse, "1700.49"));
  await expect(select()).rejects.toThrow(/box 1 amount differs/);
  await storeOriginal(await bankOriginal(spouse, "1700.50", "Savings 9867"));
  await expect(select()).rejects.toThrow(/account reference/);
  await storeOriginal(await bankOriginal(spouse, "1700.50", "Savings 9876", "0.01"));
  await expect(select()).rejects.toThrow(/Box 4 federal withholding differs/);
  const investments = state.sectionData["income-investments"];
  assert.ok(investments);
  investments.interestEntries[0].federalWithheld = "0.01";
  await expect(select()).rejects.toThrow(/other boxes/);
}, 15000);

it("excludes the confirmed upload option from the 2025 return and preserves a separate paper bank statement", async () => {
  const { state, draft } = jointBankInterestInterview(2025);
  const workspace = createWorkspaceRecord("joint-bank-separate");
  workspace.returnSummary.targetTaxYear = 2025;
  await expect(inspectJointBankOriginal(state, workspace, workspace.id, { ...draft, bankCopyDocumentId: "prior-year-bank" }))
    .rejects.toThrow(/this year and joint return/);
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft, workspace);
  const packet = await prepareSavedJointWagePacket({
    state: saveAndReopen(workspace.id, state), workspace, cacheWorkspaceId: workspace.id,
    template: await readFile("forms/blank/2025/f1040.pdf"), scheduleBTemplate: await readFile("forms/blank/2025/f1040sb.pdf"),
    observedThrough: "2026-12-03",
  });
  expect(packet).not.toHaveProperty("bankRecordCopy");
  expect(packet.employeeCopyBs).toEqual([undefined, undefined]);
});

it("keeps entering a 2026 original held outside the workspace available before the first save", () => {
  const { state, draft } = jointBankInterestInterview(2026, { owner: "primary" });
  const blankWorkspace = createWorkspaceRecord("joint-bank-unsaved");
  expect(blankWorkspace.returnSummary.targetTaxYear).toBeNull();
  expect(confirmJointWagePaperDraft(state, draft, blankWorkspace).confirmation).toMatch(/^[a-f0-9]{64}$/u);
});
