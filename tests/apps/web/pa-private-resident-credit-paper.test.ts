/** Spec: spec/state/pa-ordinary-resident-credit-private-paper.yaml. */
import { readFile } from "node:fs/promises";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { expect, it } from "vitest";
import { verifyFiledDelawarePITNON } from "@/pdf/pa-resident-credit-paper.js";

const taxpayer = { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333" };
const expected = { taxpayer, compensation: "50000", preCreditTax: "2210", taxAfterCredits: "2210", withholding: "2210", filedOn: "2026-04-15", nonpaymentCredits: [] };

async function filedCopy(overrides: Record<string, string> = {}) {
  const original = await readFile(new URL("../../fixtures/official-forms/delaware-pit-non-2025.pdf", import.meta.url));
  const doc = await PDFDocument.load(original);
  const form = doc.getForm();
  for (const [field, value] of Object.entries({
    taxpayerID: taxpayer.ssn.replaceAll("-", ""), taxpayerFirstName: taxpayer.firstName, taxpayerMI: taxpayer.middleInitial,
    taxpayerLastName: taxpayer.lastName, taxpayerAddress: "10 Fictional Way", taxpayerCity: "PITTSBURGH",
    taxpayerState: "PA", taxpayerZipCode: "15219", sigDate: "04/15/2026", ln01ColA: "50000", ln01ColB: "50000",
    ln15ColA: "50000", ln15ColB: "50000", ln17ColA: "50000", ln17ColB: "50000",
    ln21ColA: "50000", ln21ColB: "50000", ln28ColA: "50000", ln28ColB: "50000", ln30aColB: "50000", ln30bColA: "50000", ln38ColA: "50000",
    ln39ColA: "3250", ln41ColA: "3250", ln42ColA: "46750",
    ln43a: "50000", ln43b: "50000", ln43ProrationWhole: "1.0000", ln43ScheduleAmt: "2210", ln43ColA: "2210",
    ln44aExemptions: "0", ln44aColA: "0", ln47ColA: "0", ln48ColA: "2210", ln49ColA: "2210", ln54ColA: "2210", ln61ColA: "0",
    ...overrides,
  })) form.getTextField(field).setText(value);
  form.getCheckBox("fullYearNonResident").check();
  form.getRadioGroup("filingStatus").select("Choice1");
  form.getRadioGroup("ln39RadioDeduction").select("standard");
  return doc.save();
}

it("matches the actual filled 2025 Delaware PIT-NON to the Pennsylvania claim", async () => {
  const filed = await filedCopy();
  expect(await verifyFiledDelawarePITNON(filed, expected)).toEqual(filed);
  const nativeFormatting = await PDFDocument.load(await filedCopy({ ln49ColA: "2,210.00", ln43ProrationWhole: "1.000000" }));
  nativeFormatting.getForm().getTextField("ln49ColA").setText("2210");
  nativeFormatting.getForm().getTextField("ln43ProrationWhole").setText("1.0000");
  const nativePdf = await nativeFormatting.save({ updateFieldAppearances: false });
  expect(await verifyFiledDelawarePITNON(nativePdf, expected)).toEqual(nativePdf);
});

it("holds missing and mismatched actual Delaware returns", { timeout: 20000 }, async () => {
  await expect(verifyFiledDelawarePITNON(undefined, expected)).rejects.toThrow(/actual filed 2025 Delaware/u);
  await expect(verifyFiledDelawarePITNON(await filedCopy({ ln49ColA: "1900" }), expected)).rejects.toThrow(/match/u);
  await expect(verifyFiledDelawarePITNON(await filedCopy({ taxpayerLastName: "Different" }), expected)).rejects.toThrow(/match/u);
  await expect(verifyFiledDelawarePITNON(await filedCopy({ ln48ColA: "1890" }), expected)).rejects.toThrow(/match/u);
  await expect(verifyFiledDelawarePITNON(await filedCopy({ ln02ColB: "100" }), expected)).rejects.toThrow(/match/u);
  for (const [field, value] of [["ln50ColA", "1"], ["ln51ColA", "1"], ["ln52ColA", "1"], ["ln53ColA", "1"],
    ["ln54ColA", ""], ["ln55ColA", "1"], ["ln56ColA", "1"], ["ln57ColA", "1"], ["ln58ColA", "1"],
    ["ln59ColA", "1"], ["ln60ColA", "1"], ["ln61ColA", ""], ["ln61ColA", "1"], ["ln43ProrationWhole", "0.5000"]]) {
    await expect(verifyFiledDelawarePITNON(await filedCopy({ [field]: value }), expected)).rejects.toThrow(/match/u);
  }
  await expect(verifyFiledDelawarePITNON(await filedCopy(), { ...expected, filedOn: "2026-04-13" })).rejects.toThrow(/2025 Delaware/u);
  const doc = await PDFDocument.load(await filedCopy());
  doc.removePage(2);
  await expect(verifyFiledDelawarePITNON(await doc.save(), expected)).rejects.toThrow(/actual filed 2025 Delaware/u);
});

it("holds originals whose relied-upon lines cannot print their confirmed values", async () => {
  const noPrint = await PDFDocument.load(await filedCopy());
  noPrint.getForm().getTextField("ln49ColA").acroField.getWidgets()[0].setFlags(0);
  await expect(verifyFiledDelawarePITNON(await noPrint.save({ updateFieldAppearances: false }), expected)).rejects.toThrow(/print/u);

  const relocated = await PDFDocument.load(await filedCopy());
  const widget = relocated.getForm().getTextField("ln49ColA").acroField.getWidgets()[0];
  widget.setRectangle({ ...widget.getRectangle(), y: widget.getRectangle().y - 12 });
  await expect(verifyFiledDelawarePITNON(await relocated.save({ updateFieldAppearances: false }), expected)).rejects.toThrow(/print/u);

  const clipped = await PDFDocument.load(await filedCopy());
  const clippedAppearance = clipped.getForm().getTextField("ln49ColA").acroField.getWidgets()[0].getAppearances()?.normal;
  expect(clippedAppearance).toBeInstanceOf(PDFRawStream);
  if (!(clippedAppearance instanceof PDFRawStream)) throw Error("Missing synthetic form appearance.");
  clippedAppearance.dict.set(PDFName.of("BBox"), clipped.context.obj([0, 0, 0, 0]));
  await expect(verifyFiledDelawarePITNON(await clipped.save({ updateFieldAppearances: false }), expected)).rejects.toThrow(/print/u);

  const cropped = await PDFDocument.load(await filedCopy());
  cropped.getPage(1).setCropBox(0, 0, 30, 30);
  await expect(verifyFiledDelawarePITNON(await cropped.save({ updateFieldAppearances: false }), expected)).rejects.toThrow(/2025 Delaware/u);

  const stale = await PDFDocument.load(await filedCopy({ ln49ColA: "1900" }));
  stale.getForm().getTextField("ln49ColA").setText("2210");
  await expect(verifyFiledDelawarePITNON(await stale.save({ updateFieldAppearances: false }), expected)).rejects.toThrow(/print/u);
});

it("prints the identified PA-40, compensation reconciliation and Schedule G-L from actual originals", { timeout: 15000 }, async () => {
  const { bytesToHex } = await import("@noble/hashes/utils.js");
  const { sha256 } = await import("@noble/hashes/sha2.js");
  const { preparePennsylvaniaW2PaperPacket } = await import("@/pdf/ordinary-w2-paper-pa40.js");
  const { PAOrdinaryReturnCompletionSourcesSchema } = await import("@/models/pa-ordinary-return-completion.js");
  const { actualCreditPDF, paCreditCompositionFixture, rebindPAResidentCreditFixture } = await import("../../fixtures/pa-ordinary-resident-credit-source-pdf.js");
  const { blankTemplate } = await import("./pa-private-paper-sources.js");
  const { printedRows } = await import("../../pdf/printed-page-text.js");

  const f = paCreditCompositionFixture();
  const owner = f.input.taxpayer.primary;
  f.input.taxpayer.address = { street: "10 Fictional Way", city: "Pittsburgh", state: "PA", zip: "15219" };
  f.input.form1099Int = [];
  f.input.paResidencySources.interest = [];
  const [w2] = f.input.w2s;
  Object.assign(w2, { state: "DE", stateTaxWithheld: "2210" });
  const { stateLocalSources, ...originalW2 } = w2;
  if (!stateLocalSources) throw new Error("Missing original W-2.");
  stateLocalSources.originalW2 = originalW2;
  Object.assign(stateLocalSources.stateRows[0], { state: "DE", withheld: "2210", employerStateID: "00000001" });
  f.facts.timing.asOfDate = "2026-04-15";
  f.facts.timing.date = "2026-04-15";
  f.packet.completeThroughDate = "2026-04-15";
  const [claim] = f.packet.claims;
  claim.account.completeThroughDate = "2026-04-15";
  claim.wages[0].originalW2 = structuredClone(w2);
  Object.assign(claim.filedReturn, { filedOn: "2026-04-15", taxBeforeNonpaymentCredits: "2210",
    taxAfterNonpaymentCredits: "2210", nonpaymentCredits: [] });
  claim.payments[0].amountAppliedToTax = "2210";
  claim.account.netTaxPaymentsReported = "2210";
  Object.assign(claim.payments[0], { date: "2025-12-31", kind: "withholding", w2Index: 0, originalW2: structuredClone(w2) });
  f.sources.otherStateTaxes.jurisdictions = [{ ...f.sources.otherStateTaxes.jurisdictions[1], completeThroughDate: "2026-04-15", taxPaid: "2210", incomeTaxWithheld: "2210" }];
  f.facts.disposition = { kind: "no_overpayment", sourceReference: "Fictional zero PA balance", refundRequested: "0",
    nextYearCreditRequested: "0", donations: [] };
  f.facts.paperName = { sourceTaxYear: 2025, sourceReference: "Fictional confirmed paper identity", sourceFactsConfirmed: true,
    firstName: owner.firstName, middleInitial: "", lastName: owner.lastName, ssn: owner.ssn };
  rebindPAResidentCreditFixture(f);
  f.sources.otherStateTaxes.residentCreditSources = f.packet;
  const { input } = actualCreditPDF(f);
  input.paOrdinaryReturnCompletionSources = PAOrdinaryReturnCompletionSourcesSchema.parse(f.sources);
  const original = { firstNameAndInitial: owner.firstName, lastName: owner.lastName, suffix: "",
    employeeSsn: owner.ssn.replaceAll("-", ""), employerEin: w2.employer.ein.replaceAll("-", ""), employerStateId: "00000001",
    wages: "50000", federalWithholding: w2.federalWithheld, medicareWages: "50000", stateWages: "50000", stateWithholding: "2210" };
  const wageStatement = new Uint8Array([25, 50, 17]);
  const filedDelawareReturn = await filedCopy({ taxpayerID: owner.ssn.replaceAll("-", ""), taxpayerFirstName: owner.firstName,
    taxpayerLastName: owner.lastName, taxpayerMI: "" });
  const packet = await preparePennsylvaniaW2PaperPacket({
    input, paper: { daytimeTelephone: "7175550138", suffix: "", paperIdentityConfirmed: true, payment: "none" },
    occupation: "Office clerk", observedThrough: "2026-04-15", original, wageStatement, wageStatementSha256: bytesToHex(sha256(wageStatement)),
    template: await blankTemplate("pa-40"), w2rwTemplate: await blankTemplate("pa-40-w2-rw"),
    residentCreditPaper: { filedDelawareReturn, scheduleGLTemplate: await blankTemplate("pa-schedule-g-l") },
  });
  expect(packet.lines).toMatchObject({ "1a": "50000", "12": "1535", "13": "0", "22": "1535", "24": "1535", "28": "0" });
  expect(packet.filedDelawareReturn).toEqual(filedDelawareReturn);
  expect(packet.wageStatement).toEqual(wageStatement);
  const [page2, worksheet, gl1] = await printedRows(packet.pa40, [2, 3, 4]);
  expect(page2.filter(row => row.str === "1535")).toHaveLength(3);
  expect(worksheet.filter(row => row.str === "50000").length).toBeGreaterThanOrEqual(6);
  expect(gl1.map(row => row.str)).toContain(owner.ssn.replaceAll("-", ""));
  expect(gl1.map(row => row.str)).toContain("Delaware");
  expect(gl1.map(row => row.str)).toContain(w2.employer.name.toUpperCase());
  expect((await PDFDocument.load(packet.pa40)).getPageCount()).toBe(4);
});

it.each(["self-host", "hosted"] as const)("replays the retained actual attachments after reopening the %s workspaces", { timeout: 30000 }, async adapter => {
  const { vi } = await import("vitest");
  const { bytesToHex } = await import("@noble/hashes/utils.js");
  const { sha256 } = await import("@noble/hashes/sha2.js");
  const { buildTaxInputFromGuidedData } = await import("@/lib/guided-interview-bridge");
  const { confirmGuidedFederalOrdinaryPaperDraft } = await import("@/lib/guided-federal-ordinary-paper-sources");
  const { confirmGuidedPAOrdinaryReturnFacts } = await import("@/lib/guided-pa-ordinary-return-facts");
  const { confirmGuidedPAOrdinaryReturnCompletionSources } = await import("@/lib/guided-pa-ordinary-return-completion");
  const { confirmGuidedPAResidentCreditSources } = await import("@/lib/guided-pa-resident-credit-sources");
  const { confirmGuidedPAResidencySources } = await import("@/lib/guided-pa-residency-facts");
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const { retainFiledDelawareReturn } = await import("@/lib/saved-pennsylvania-delaware-return");
  const { deleteCachedWorkspaceDocumentFiles } = await import("@/lib/workspace-document-file-cache");
  const { TaxYearInputSchema } = await import("@/models/inputs.js");
  const paidDate = "2025-12-31";
  const observedThrough = adapter === "hosted" ? "2026-12-03" : "2026-04-15";
  const { blankTemplate, drawOriginalW2, enterGuidedW2, needed, paperPrint, saveAndReopen } = await import("./pa-private-paper-sources.js");
  const { ordinaryW2Interview, ordinaryW2PaperFacts } = await import("../../guided-interview/ordinary-w2-paper.js");
  const { ingestOriginals } = await import("../../fixtures/state-cohort-recovery.js");
  const { paCreditCompositionFixture } = await import("../../fixtures/pa-ordinary-resident-credit-source-pdf.js");
  const { memoryIndexedDb } = await import("../../fixtures/memory-indexeddb.js");
  const database = memoryIndexedDb();
  vi.stubGlobal("indexedDB", database.indexedDB);
  vi.stubGlobal("IDBKeyRange", database.IDBKeyRange);

  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "PA";
  const person = needed(state.sectionData["personal-info"]);
  Object.assign(person, { addressLine1: "10 Fictional Way", addressLine2: "", city: "Pittsburgh", state: "PA", zip: "15219" });
  const boxes = { employer: "DE Payroll Works", ein: "12-3456789", employerAddress: "1 Payroll Way Wilmington DE 19801",
    box1: "50000.00", box2: "3800.00", box4: "3100.00", box6: "725.00", state: "DE", stateId: "00000001",
    box16: "50000.00", box17: "2210.00", street: "10 Fictional Way", cityLine: "Pittsburgh PA 15219" };
  enterGuidedW2(state, 0, boxes);
  const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  const fixture = paCreditCompositionFixture();
  const paResidencySources = confirmGuidedPAResidencySources(base, { ...fixture.input.paResidencySources, interest: [] });
  const input = { ...base, paResidencySources };
  const { facts, sources, packet: credit } = fixture;
  facts.disposition = { kind: "no_overpayment", sourceReference: "Fictional zero PA balance", refundRequested: "0",
    nextYearCreditRequested: "0", donations: [] };
  facts.timing.asOfDate = observedThrough;
  facts.timing.date = observedThrough;
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(input, facts, person);
  const owner = { accountName: input.taxpayer.primary.firstName + " " + input.taxpayer.primary.lastName, accountSsn: input.taxpayer.primary.ssn };
  const [claim] = credit.claims;
  for (const item of [credit, claim.wages[0].workOriginal, claim.filedReturn, claim.payments[0], claim.account]) Object.assign(item, owner);
  Object.assign(claim.filedReturn, { filedOn: "2026-04-15", taxBeforeNonpaymentCredits: "2210",
    taxAfterNonpaymentCredits: "2210", nonpaymentCredits: [] });
  claim.payments[0].amountAppliedToTax = "2210";
  claim.account.netTaxPaymentsReported = "2210";
  Object.assign(claim.payments[0], { date: paidDate, kind: "withholding", w2Index: 0 });
  credit.completeThroughDate = observedThrough;
  claim.account.completeThroughDate = observedThrough;
  const residentCreditSources = confirmGuidedPAResidentCreditSources(input, paOrdinaryReturnFacts, credit);
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(input, { ...sources, otherStateTaxes: {
    ...sources.otherStateTaxes, residentCreditSources,
    jurisdictions: [{ ...sources.otherStateTaxes.jurisdictions[1], ...owner, completeThroughDate: observedThrough, taxPaid: "2210", incomeTaxWithheld: "2210" }],
  } }, paOrdinaryReturnFacts);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paResidencySources,
    paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };

  const w2 = await drawOriginalW2(boxes, "Fictional 2025 Delaware W-2.pdf");
  const { workspace, cacheWorkspaceId } = await ingestOriginals("private-pa-gl-" + adapter, 2025, [w2], adapter);
  try {
    const copyBDocumentId = needed(workspace.documents[0]).id;
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
      ...ordinaryW2PaperFacts(2025), occupation: "Office clerk", copyBDelivery: "uploaded-original", copyBDocumentId,
    }, { documentId: copyBDocumentId, sha256: bytesToHex(sha256(w2.contents)) });
    const args = { state, workspace, cacheWorkspaceId, observedThrough, paper: { ...paperPrint, payment: adapter === "hosted" ? "mypath" as const : "none" as const },
      template: await blankTemplate("pa-40"), w2rwTemplate: await blankTemplate("pa-40-w2-rw"),
      scheduleGLTemplate: await blankTemplate("pa-schedule-g-l") };
    await expect(prepareSavedPennsylvaniaW2PaperPacket(args)).rejects.toThrow(/Add the actual filed 2025 Delaware/u);
    const filed = await filedCopy();
    const originalFile = new File([Uint8Array.from(filed)], "Fictional filed Delaware PIT-NON.pdf", { type: "application/pdf" });
    const { exportWorkspaceRecovery, importWorkspaceRecovery } = await import("@/lib/workspace-recovery");
    const { getGuidedFlowStorageKey, loadGuidedFlowState } = await import("@/lib/guided-interview-flow");
    const { hostedGuidedDraftId } = await import("@/lib/hosted-workspace-browser-state");
    const { getCachedWorkspaceDocumentFile } = await import("@/lib/workspace-document-file-cache");
    const { deleteLocalWorkspaceFiles, getWorkspace, WORKSPACE_STORAGE_KEY } = await import("@/lib/workspace-storage");
    const { recoveryOwner } = await import("../../fixtures/state-cohort-recovery.js");
    const storage = () => {
      const values = new Map<string, string>();
      return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); },
        removeItem: (key: string) => { values.delete(key); }, clear: () => values.clear(),
        key: (index: number) => [...values.keys()][index] ?? null, get length() { return values.size; } };
    };
    const sourceStorage = storage();
    const draftId = adapter === "hosted" ? hostedGuidedDraftId(recoveryOwner, workspace.id, "test-revision") : workspace.id;
    const raw = JSON.stringify(state);
    sourceStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ workspaces: { [workspace.id]: workspace } }));
    sourceStorage.setItem(getGuidedFlowStorageKey(draftId), raw);
    const hostedSnapshot = adapter === "hosted" ? { workspace, draftId, guidedMode: null, documentCacheWorkspaceId: cacheWorkspaceId } : undefined;
    const password = "fictional-detached-recovery-password";
    const backup = () => exportWorkspaceRecovery(sourceStorage, workspace.id, password, { hostedSnapshot });
    const key = JSON.stringify([claim.filedReturn.sourceTaxYear, claim.filedReturn.accountSsn, claim.filedReturn.returnId, claim.filedReturn.filedOn]);
    const attachmentId = "pa-filed-delaware:" + bytesToHex(sha256(new TextEncoder().encode(key)));
    const draft = await backup();
    expect(JSON.parse(await draft.text()).version).toBe(1);
    const draftStorage = storage();
    const draftRestored = await importWorkspaceRecovery(draftStorage, draft, password);
    expect(draftRestored.documentCount).toBe(1);
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...args, state: needed(loadGuidedFlowState(draftStorage, draftRestored.workspaceId)),
      workspace: needed(getWorkspace(draftStorage, draftRestored.workspaceId)), cacheWorkspaceId: draftRestored.workspaceId }))
      .rejects.toThrow(/Add the actual filed 2025 Delaware/u);
    await deleteLocalWorkspaceFiles(draftStorage, draftRestored.workspaceId);
    const holdRestoredDelaware = async (restoredStorage: Storage, workspaceId: string) => {
      const restoredState = needed(loadGuidedFlowState(restoredStorage, workspaceId));
      const { filedDelawareRecoveryAttachment } = await import("@/lib/saved-pennsylvania-delaware-return");
      expect((await filedDelawareRecoveryAttachment(restoredState))?.documentId).toBe(attachmentId);
      expect(await getCachedWorkspaceDocumentFile(workspaceId, attachmentId)).toBeNull();
      // Replay the paper path after clearing any stale, separate federal pension draft in this fixture.
      const paperState = restoredState.federalOrdinaryPaperDraft?.pension
        ? { ...restoredState, federalOrdinaryPaperDraft: { ...restoredState.federalOrdinaryPaperDraft, pension: undefined } }
        : restoredState;
      await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...args, state: paperState,
        workspace: needed(getWorkspace(restoredStorage, workspaceId)), cacheWorkspaceId: workspaceId }))
        .rejects.toThrow(/Add the actual filed 2025 Delaware/u);
    };
    const retainedPension = adapter === "self-host" ? await (async () => {
      const { payerCopy } = await import("../../fixtures/retirement-copy-b/payer-copy.js");
      const copy = await payerCopy(2025, false);
      const bytes = new Uint8Array(await copy.arrayBuffer());
      const copyBSha256 = bytesToHex(sha256(bytes));
      const { storePensionCopyB, pensionCopyBDocumentId } = await import("@/lib/workspace-document-file-cache");
      await storePensionCopyB(cacheWorkspaceId, copyBSha256, copy);
      const pensionGuidedRaw = JSON.stringify({
        ...state, federalOrdinaryPaperDraft: { ...state.federalOrdinaryPaperDraft,
          pension: { recipientName: "Jordan A Example", recipientTinLast4: "3333", sourceReference: "Example Retirement Plan annual statement",
            firstPaymentDate: "2025-01-31", lastPaymentDate: "2025-12-31", ownPeriodicEmployerPensionConfirmed: true,
            noAfterTaxInvestmentOrRolloverConfirmed: true, otherBoxesAndItemsConfirmed: true,
            copyBDelivery: "local-copy-b", copyBSha256 } },
      });
      return { raw: pensionGuidedRaw, file: copy, bytes, id: pensionCopyBDocumentId(copyBSha256) };
    })() : undefined;
    if (retainedPension) {
      sourceStorage.setItem(getGuidedFlowStorageKey(draftId), retainedPension.raw);
      const pensionOnly = await backup();
      expect(JSON.parse(await pensionOnly.text()).version).toBe(2);
      const pensionRestored = await importWorkspaceRecovery(draftStorage, pensionOnly, password);
      expect(pensionRestored.documentCount).toBe(2);
      await holdRestoredDelaware(draftStorage, pensionRestored.workspaceId);
      const recoveredPension = needed(await getCachedWorkspaceDocumentFile(pensionRestored.workspaceId, retainedPension.id));
      expect(new Uint8Array(await recoveredPension.arrayBuffer())).toEqual(retainedPension.bytes);
      await deleteLocalWorkspaceFiles(draftStorage, pensionRestored.workspaceId);
      sourceStorage.setItem(getGuidedFlowStorageKey(draftId), raw);
    }

    const entered = needed(state.sectionData["income-w2"]?.entries[0]);
    entered.stateWithheld = "2,210.00";
    await retainFiledDelawareReturn(state, cacheWorkspaceId, originalFile);
    entered.stateWithheld = "2210.00";
    const archive = await backup();
    expect(JSON.parse(await archive.text()).version).toBe(3);
    expect(await archive.text()).not.toContain(attachmentId);
    const target = storage();
    const restored = await importWorkspaceRecovery(target, archive, password);
    expect(restored.documentCount).toBe(2);
    const restoredWorkspace = needed(getWorkspace(target, restored.workspaceId));
    expect(restoredWorkspace.documents).toHaveLength(1);
    const restoredState = needed(loadGuidedFlowState(target, restored.workspaceId));
    const recovered = await prepareSavedPennsylvaniaW2PaperPacket({ ...args, state: restoredState,
      workspace: restoredWorkspace, cacheWorkspaceId: restored.workspaceId });
    expect(recovered.filedDelawareReturn).toEqual(filed);
    expect(recovered.wageStatement).toEqual(w2.contents);
    await deleteLocalWorkspaceFiles(target, restored.workspaceId);
    expect(await getCachedWorkspaceDocumentFile(restored.workspaceId, attachmentId)).toBeNull();
    expect(await getCachedWorkspaceDocumentFile(cacheWorkspaceId, attachmentId)).not.toBeNull();

    let rollbackId = "";
    const failed = storage();
    const realSet = failed.setItem;
    failed.setItem = (key, value) => {
      if (key === WORKSPACE_STORAGE_KEY) {
        rollbackId = Object.keys(JSON.parse(value).workspaces)[0];
        throw new Error("Fictional workspace storage failure");
      }
      realSet(key, value);
    };
    await expect(importWorkspaceRecovery(failed, archive, password)).rejects.toThrow(/fictional workspace storage failure/iu);
    expect(rollbackId).toBeTruthy();
    expect(failed.length).toBe(0);
    expect(await getCachedWorkspaceDocumentFile(rollbackId, attachmentId)).toBeNull();
    expect(await getCachedWorkspaceDocumentFile(rollbackId, copyBDocumentId)).toBeNull();

    if (adapter === "self-host") {
      const { createCipheriv, pbkdf2Sync, randomBytes } = await import("node:crypto");
      const fileRecord = async (documentId: string, file: File) => {
        const bytes = Buffer.from(await file.arrayBuffer());
        return { documentId, name: file.name, type: file.type, lastModified: file.lastModified, size: file.size,
          sha256: bytesToHex(sha256(bytes)), base64: bytes.toString("base64") };
      };
      const regular = await fileRecord(copyBDocumentId, needed(await getCachedWorkspaceDocumentFile(cacheWorkspaceId, copyBDocumentId)));
      const verified = await fileRecord(attachmentId, needed(await getCachedWorkspaceDocumentFile(cacheWorkspaceId, attachmentId)));
      const forgedBytes = Uint8Array.from(await filedCopy({ ln54ColA: "0" }));
      const forgedName = bytesToHex(sha256(forgedBytes)) + ".pdf";
      const forged = await fileRecord(attachmentId, new File([forgedBytes], forgedName, { type: "application/pdf" }));
      const independentlyEncrypt = (version: 1 | 2 | 3, files: Array<Awaited<ReturnType<typeof fileRecord>>>, guidedFlowRaw = raw) => {
        const format = "tax-engine-encrypted-recovery", salt = randomBytes(16), iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", pbkdf2Sync(password, salt, 600000, 32, "sha256"), iv);
        cipher.setAAD(Buffer.from(`${format}:${version}`));
        const payload = { schemaVersion: version, createdAt: "2026-04-15T17:00:00.000Z", workspace,
          guidedFlowRaw, guidedMode: null, files };
        const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final(), cipher.getAuthTag()]).toString("base64");
        return new Blob([JSON.stringify({ format, version, cipher: "AES-256-GCM", kdf: "PBKDF2-SHA256", iterations: 600000,
          salt: salt.toString("base64"), iv: iv.toString("base64"), ciphertext })]);
      };
      const legacy = await importWorkspaceRecovery(target, independentlyEncrypt(1, [regular]), password);
      expect(legacy.documentCount).toBe(1);
      await holdRestoredDelaware(target, legacy.workspaceId);
      await deleteLocalWorkspaceFiles(target, legacy.workspaceId);

      const rehearsalV2 = await importWorkspaceRecovery(target, independentlyEncrypt(2, [regular, verified]), password);
      expect(rehearsalV2.documentCount).toBe(2);
      expect(new Uint8Array(await needed(await getCachedWorkspaceDocumentFile(rehearsalV2.workspaceId, attachmentId))
        .arrayBuffer())).toEqual(filed);
      await deleteLocalWorkspaceFiles(target, rehearsalV2.workspaceId);
      for (const version of [2, 3] as const) {
        await expect(importWorkspaceRecovery(target, independentlyEncrypt(version, [regular]), password))
          .rejects.toThrow(/missing original source/u);
        await expect(importWorkspaceRecovery(target, independentlyEncrypt(version, [regular, forged]), password))
          .rejects.toThrow(/must match/u);
        await expect(importWorkspaceRecovery(target, independentlyEncrypt(version, [regular, verified, verified]), password))
          .rejects.toThrow(/duplicate/u);
      }

      const pension = needed(retainedPension);
      const pensionRecord = await fileRecord(pension.id, pension.file);
      const legacyV2 = await importWorkspaceRecovery(target, independentlyEncrypt(2, [regular, pensionRecord], pension.raw), password);
      expect(legacyV2.documentCount).toBe(2);
      await holdRestoredDelaware(target, legacyV2.workspaceId);
      expect(new Uint8Array(await needed(await getCachedWorkspaceDocumentFile(legacyV2.workspaceId, pension.id))
        .arrayBuffer())).toEqual(pension.bytes);
      await deleteLocalWorkspaceFiles(target, legacyV2.workspaceId);
      await expect(importWorkspaceRecovery(target, independentlyEncrypt(3, [regular, pensionRecord], pension.raw), password))
        .rejects.toThrow(/missing original source/u);

      sourceStorage.setItem(getGuidedFlowStorageKey(draftId), pension.raw);
      const mixed = await backup();
      sourceStorage.setItem(getGuidedFlowStorageKey(draftId), raw);
      const mixedEnvelope = JSON.parse(await mixed.text());
      expect(mixedEnvelope.version).toBe(3);
      await expect(importWorkspaceRecovery(target, new Blob([JSON.stringify({ ...mixedEnvelope, version: 2 })]), password))
        .rejects.toThrow(/incorrect|damaged/u);
      const mixedReturn = await importWorkspaceRecovery(target, mixed, password);
      expect(mixedReturn.documentCount).toBe(3);
      for (const [documentId, expected] of [[attachmentId, filed], [pension.id, pension.bytes]] as const) {
        expect(new Uint8Array(await needed(await getCachedWorkspaceDocumentFile(mixedReturn.workspaceId, documentId))
          .arrayBuffer())).toEqual(expected);
      }
      await deleteLocalWorkspaceFiles(target, mixedReturn.workspaceId);
    }

    const fresh = await prepareSavedPennsylvaniaW2PaperPacket(args);
    const reopened = await prepareSavedPennsylvaniaW2PaperPacket({ ...args, state: saveAndReopen(workspace.id, state) });
    for (const result of [fresh, reopened]) {
      expect(result.lines).toMatchObject({ "1a": "50000", "22": "1535", "24": "1535", "28": adapter === "hosted" ? "5" : "0" });
      expect(result.filedDelawareReturn).toEqual(filed);
      expect(result.wageStatement).toEqual(w2.contents);
      expect((await PDFDocument.load(result.pa40)).getPageCount()).toBe(4);
    }
    const replaced = new File([Uint8Array.from(await filedCopy({ ln54ColA: "" }))], "Wrong replacement.pdf", { type: "application/pdf" });
    await expect(retainFiledDelawareReturn(state, cacheWorkspaceId, replaced)).rejects.toThrow(/match/u);
    await expect(backup()).rejects.toThrow(/filed Delaware.*missing|attach your filed Delaware/iu);
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...args, state: saveAndReopen(workspace.id, state) }))
      .rejects.toThrow(/Add the actual filed 2025 Delaware/u);
    await retainFiledDelawareReturn(state, cacheWorkspaceId, originalFile);
    expect((await prepareSavedPennsylvaniaW2PaperPacket(args)).filedDelawareReturn).toEqual(filed);
    let beginRead!: () => void;
    let endRead!: () => void;
    const firstReading = new Promise<void>(resolve => { beginRead = resolve; });
    const continueReading = new Promise<void>(resolve => { endRead = resolve; });
    const slowFirst = new File([Uint8Array.from(filed)], "Slow old selection.pdf", { type: "application/pdf" });
    const readOriginal = slowFirst.arrayBuffer.bind(slowFirst);
    slowFirst.arrayBuffer = async () => { beginRead(); await continueReading; return readOriginal(); };
    const older = retainFiledDelawareReturn(state, cacheWorkspaceId, slowFirst)
      .then(() => "Committed", (failure: Error) => failure.message);
    await firstReading;
    const overLimit = new File([], "Newer rejected selection.pdf", { type: "application/pdf" });
    Object.defineProperty(overLimit, "size", { value: 11 * 1024 * 1024 });
    const newer = expect(retainFiledDelawareReturn(state, cacheWorkspaceId, overLimit)).rejects.toThrow(/10 MB/u);
    // In separate tabs, the latest selection can invalidate the attachment without waiting for the first read.
    try {
      await Promise.race([newer, new Promise<void>((_, reject) => setTimeout(() => reject(Error("New selection waited on another tab")), 750))]);
    } finally {
      endRead();
    }
    expect(await older).toMatch(/newer selection/u);
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...args, state: saveAndReopen(workspace.id, state) }))
      .rejects.toThrow(/Add the actual filed 2025 Delaware/u);
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...args, cacheWorkspaceId: "unrelated-workspace" }))
      .rejects.toThrow(/Add the actual filed 2025 Delaware/u);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(cacheWorkspaceId);
    vi.unstubAllGlobals();
  }
});
