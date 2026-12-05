// @vitest-environment node
// Spec: spec/federal/ordinary-joint-wage-dividend-2026-preview.yaml.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JointWageDividend2026EstimateDetails } from "@/components/guided-interview/joint-wage-dividend-2026-estimate-details";
import { ProvisionalFederalEstimateBasis } from "@/components/refund-ticker";
import { updateGuidedScheduleBPartThree } from "@/lib/guided-schedule-b-part-three";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { calculateOrdinaryJointWageDividend2026Preview } from "@/engine/forms/ordinary-joint-wage-dividend-2026-preview";
import { calculateForm8959 } from "@/engine/forms/form-8959";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed";
import { d } from "@/utils/decimal";
import { TaxYearInputSchema } from "@/models/inputs";
import { confirmGuided2026JointWageDividend, hasConflicting2026JointWageDividendDocuments, matches2026JointDividendOriginal } from "@/lib/guided-2026-joint-wage-dividend-preview";
import { canCollectGuidedFederalOrdinaryPaperSources } from "@/lib/guided-federal-ordinary-paper-sources";
import { loadGuidedFlowState, saveGuidedFlowState, updateSectionData } from "@/lib/guided-interview-flow";
import { confirmWorkspaceDocumentTaxYear, createWorkspaceRecord, hydrateWorkspaceRecord, ingestFilesIntoWorkspace, getWorkspace, invalidateWorkspaceStorageCache, saveWorkspaceSnapshot } from "@/lib/workspace-storage";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { parseUploadedDocumentText } from "@/lib/uploaded-document-detection";
import { computeGuidedPreviewOutcome } from "@/lib/guided-preview-compute";
import { completeDividendSource, completeW2Entry, startCompleteInterview } from "./complete-facts";

const stored = new Map<string, string>();
const localStorage: Storage = {
  get length() { return stored.size; },
  getItem: key => stored.get(key) ?? null,
  setItem: (key, value) => { stored.set(key, value); },
  removeItem: key => { stored.delete(key); },
  key: index => [...stored.keys()][index] ?? null,
  clear: () => stored.clear(),
};

function household() {
  const state = startCompleteInterview({ filingStatus: "mfj", incomeTypes: ["w2-wages", "investments"], lifeEvents: [], stateCode: null }, 2026);
  state.sectionData["income-w2"] = { entries: [{ ...completeW2Entry, sourceTaxYear: "2026", wages: "129800", federalWithheld: "12000",
    socialSecurityWages: "129800", socialSecurityWithheld: "8047.60", medicareWages: "129800", medicareWithheld: "1882.10" }] };
  state.sectionData["income-investments"] = { interestEntries: [], brokerageEntries: [], dividendEntries: [{
    ...completeDividendSource, payer: "Example Domestic Corporation", sourceTaxYear: "2026", accountHolder: "spouse",
    accountReference: "Broker account 7", originalStatementReference: "Named dividend source", ordinaryDividends: "1600", qualifiedDividends: "600", federalWithheld: "120.50",
    directQualifiedDividendFacts2026: {
      sourceTaxYear: "2026", sourceAsOfDate: "2026-08-01", statementReference: "Named dividend source",
      accountHolder: "spouse", accountReference: "Broker account 7", issuerName: "Example Domestic Corporation",
      securityIdentifier: "SYNTHETIC-EXAMPLE", lotReference: "Purchased lot 8", paymentReference: "Dividend paid in June",
      positionReference: "August holding record", relatedPaymentReference: "June account activity",
      originalBox1bAmount: "600", acquiredOn: "2026-04-01", exDividendOn: "2026-06-01", paidOn: "2026-06-20",
      heldThrough: "2026-07-31", positionEnded: false, sourceFactsConfirmed: true, singleDomesticCommonStockLotConfirmed: true,
      entireBox1bAllocatedConfirmed: true, noDiminishedRiskConfirmed: true, relatedPaymentObligation: false, relatedPaymentAmount: "0",
    },
  }] };
  state.sectionData.deductions = { method: "standard" } as typeof state.sectionData.deductions;
  state.sectionData.review = { qof2026Disclosure: false, scheduleBPartThreeByYear: { 2026: {
    hasForeignAccounts: false, fbarRequired: false, hasForeignTrust: false, foreignAccountCountries: [],
  } } };
  return state;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12));
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

async function confirm(state = household(), documents: WorkspaceDocumentRecord[] = [], date = "2026-12-03") {
  return updateSectionData(state, "review", { ...state.sectionData.review,
    ordinary2026JointWageDividend: await confirmGuided2026JointWageDividend(state, documents, date) });
}

it("reopens the confirmed guided estimate and applies the final tax-table and dividend boundary", async () => {
  const state = household();
  expect(buildTaxInputFromGuidedData(state)).toMatchObject({ deductionElection: "standard", form1099Div: [{ federalWithheld: "120.50" }] });
  expect(computeGuidedPreviewOutcome(state)).toMatchObject({ metrics: null, blockedBy: expect.stringMatching(/confirm/i) });
  saveGuidedFlowState(localStorage, "joint-dividend-estimate", await confirm(state));
  const reopened = loadGuidedFlowState(localStorage, "joint-dividend-estimate");
  if (!reopened) throw new Error("The guided estimate did not reopen.");
  expect(computeGuidedPreviewOutcome(reopened).metrics).toMatchObject({
    provisionalFederal: { observedThrough: "2026-12-03", jointWageDividend: true },
    totalIncome: "131400", taxableIncome: "99200", totalTax: "11384", totalPayments: "12121", refund: "737", amountOwed: "0",
  });
  expect(canCollectGuidedFederalOrdinaryPaperSources(reopened)).toBe(false);
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(reopened));
  expect(input.form1099Div[0].federalWithheld).toBe("120.50");
  const result = calculateOrdinaryJointWageDividend2026Preview(input, "2026-12-03", "2026-12-03");
  expect(result.standardDeduction.toFixed()).toBe("32200");
  const results = Object.fromEntries(result.worksheet.lines.map(line => [line.line, line.value.toFixed()]));
  expect(results).toMatchObject({ "5": "98600", "9": "300", "18": "45", "22": "11339", "24": "11411", "25": "11384" });
});

it("holds future dates and changed or unconfirmed sources", async () => {
  for (const date of ["2026-12-04", "2026-02-29", "2025-12-03", "2026-06-21"]) {
    await expect(confirm(household(), [], date)).rejects.toThrow(/date|observation/i);
  }
  const state = await confirm();
  const w2 = state.sectionData["income-w2"];
  assert.ok(w2);
  const modified = updateSectionData(state, "income-w2", { ...w2, entries: [{ ...w2.entries[0], wages: "129801" }] });
  expect(modified.sectionData.review?.ordinary2026JointWageDividend).toBeUndefined();
  expect(computeGuidedPreviewOutcome(modified).metrics).toBeNull();
  const restored = updateSectionData(modified, "income-w2", w2);
  expect(computeGuidedPreviewOutcome(restored).metrics).toBeNull();
  for (const changes of [{ accountHolder: "primary" as const }, { sourceTaxYear: "2025" }]) {
    const draft = household();
    const investments = draft.sectionData["income-investments"];
    assert.ok(investments);
    investments.dividendEntries[0] = { ...investments.dividendEntries[0], ...changes };
    await expect(confirm(draft)).rejects.toThrow(/records/i);
  }
  const otherIncome = household();
  otherIncome.segmentation.incomeTypes.push("social-security");
  await expect(confirm(otherIncome)).rejects.toThrow();
  expect(updateGuidedScheduleBPartThree(state, { hasForeignAccounts: true }).sectionData.review?.ordinary2026JointWageDividend).toBeUndefined();
});

function document(kind: WorkspaceDocumentRecord["kind"], taxYear: number | null, id = kind): WorkspaceDocumentRecord {
  return { id, kind, taxYear, name: id + ".pdf", size: 7, uploadedAt: "2026-12-02T12:00:00Z", label: id,
    coverage: "reviewed", notes: "", matchedFixtureId: null, seededFactIds: [],
    ...(kind === "w2" && { detectedFacts: [detectedWages()] }) };
}

function detectedWages(changes: Partial<import("@tax-engine/contracts").WorkspaceStructuredFactMachineValueW2Summary> = {}): NonNullable<WorkspaceDocumentRecord["detectedFacts"]>[number] {
  return { factId: "payroll", idSuffix: "payroll", label: "Wages", value: "129800.00", confidence: "high",
    machineValue: { entryKind: "w2-summary", sourceFactsVersion: 2, employerName: "", employerEin: "",
      wages: "129800.00", federalWithheld: "12000.00", ...changes } };
}

it("uses confirmed original identity when extracted W-2 identity is blank", async () => {
  const state = household();
  const w2 = document("w2", 2026);
  expect(computeGuidedPreviewOutcome(state).metrics).toBeNull();
  const confirmed = await confirm(state, [w2]);
  expect(hasConflicting2026JointWageDividendDocuments(confirmed, [w2])).toBe(false);
  expect(computeGuidedPreviewOutcome(confirmed).metrics?.refund).toBe("737");

  const wage = state.sectionData["income-w2"]?.entries[0];
  assert.ok(wage);
  for (const extractedIdentity of [{ employerName: wage.employerName }, { employerEin: wage.employerEin }]) {
    await expect(confirm(state, [{ ...w2, detectedFacts: [detectedWages(extractedIdentity)] }])).resolves.toBeDefined();
  }
  for (const conflict of [{ employerName: "Different employer" }, { employerEin: "98-7654321" },
    { wages: "129799.99" }, { federalWithheld: "12000.01" }]) {
    await expect(confirm(state, [{ ...w2, detectedFacts: [detectedWages(conflict)] }])).rejects.toThrow(/uploaded/);
  }
});

it("holds a retained W-2 without recognized Box 1 and Box 2", async () => {
  const state = household();
  const w2 = document("w2", 2026);
  for (const detectedFacts of [[], [detectedWages({ wages: "" })], [detectedWages({ federalWithheld: "" })]]) {
    await expect(confirm(state, [{ ...w2, detectedFacts }])).rejects.toThrow(/uploaded/);
  }
});

it("holds missing Medicare facts or potential Form 8959 tax and withholding", async () => {
  const state = household();
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const run = () => calculateOrdinaryJointWageDividend2026Preview(input, "2026-12-03", "2026-12-03");
  expect(run().refund.toFixed()).toBe("737");
  delete input.w2s[0].medicareWithheld;
  expect(() => run()).toThrow(/Box 5 and Box 6/i);

  const wage = state.sectionData["income-w2"]?.entries[0];
  assert.ok(wage);
  for (const [box5, box6, additionalTax, credit] of [
    ["201000", "2923.50", "0", "9"],
    ["251000", "4098.50", "9", "459"],
    ["200000.01", "2900.00", "0", "0"],
    ["129800", "1883.50", "0", "2"],
  ]) {
    Object.assign(wage, { medicareWages: box5, medicareWithheld: box6 });
    const original = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
    const form8959 = calculateForm8959(original, d(0), "married_filing_jointly", FEDERAL_2026_CONSTANTS);
    expect(form8959.additionalMedicareTax.toFixed()).toBe(additionalTax);
    expect(form8959.withholdingCredit.toFixed()).toBe(credit);
    await expect(confirm(state)).rejects.toThrow(/Additional Medicare/i);
  }
});

it("holds a conflicting detected W-2 Medicare withholding amount", async () => {
  const state = household();
  const wage = state.sectionData["income-w2"]?.entries[0];
  assert.ok(wage);
  const original: WorkspaceDocumentRecord = { ...document("w2", 2026), detectedFacts: [{
    factId: "payroll", idSuffix: "payroll", label: "W-2 payroll", value: wage.wages, confidence: "high",
    machineValue: { entryKind: "w2-summary", employerName: wage.employerName, employerEin: wage.employerEin,
      wages: wage.wages, federalWithheld: wage.federalWithheld, medicareWages: wage.medicareWages, medicareWithheld: "1883.50" },
  }] };
  await expect(confirm(state, [original])).rejects.toThrow(/uploaded/);
});

it("holds retained brokerage composites during confirmation and after reopening", async () => {
  const state = household();
  const manual = await confirmGuided2026JointWageDividend(state, [], "2026-12-03");
  const name = "Fictional 1099 composite.pdf";
  const header = "Tax Year 2026\n1099 composite\nBroker: Example Domestic Corporation\nForm 1099-DIV";
  const boxes = "\n1a Total Ordinary Dividends $ 1600.00\n1b Qualified Dividends $ 600.00";
  const remainingBoxes = "\n2a Total Capital Gain Distributions $ 0.00\n4 Federal Income Tax Withheld $ 120.50" +
    "\n5 Section 199A Dividends $ 0.00\n7 Foreign Tax Paid $ 0.00";
  for (const [coverage, text] of [
    ["partially-supported", header + boxes],
    ["supported", header + boxes + remainingBoxes],
  ] as const) {
    const detected = parseUploadedDocumentText(text, name);
    expect(detected).toMatchObject({ kind: "1099-div", coverage, taxYear: 2026 });
    assert.ok(detected);
    const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(`joint-composite-${coverage}`),
      [{ name, size: 500, detectedDocument: detected }], "self-host", 2026);
    const original = workspace.documents[0];
    expect(original).toMatchObject({ kind: "1099-div", coverage, taxYear: 2026, matchedFixtureId: null });

    saveWorkspaceSnapshot(localStorage, workspace);
    invalidateWorkspaceStorageCache(localStorage);
    const reopenedWorkspace = getWorkspace(localStorage, workspace.id);
    assert.ok(reopenedWorkspace);
    // The old restore path accepted the original metadata fingerprint without a byte proof.
    const documentsSha256 = createHash("sha256").update(JSON.stringify(reopenedWorkspace.documents)).digest("hex");
    const legacy = updateSectionData(state, "review", { ...state.sectionData.review,
      ordinary2026JointWageDividend: { ...manual, documentsSha256 },
    });
    expect(saveGuidedFlowState(localStorage, workspace.id, legacy)).toBe(true);
    const reopened = loadGuidedFlowState(localStorage, workspace.id);
    assert.ok(reopened);
    await expect.soft(confirmGuided2026JointWageDividend(state, workspace.documents, "2026-12-03", workspace.id))
      .rejects.toThrow(/uploaded/i);
    expect.soft(hasConflicting2026JointWageDividendDocuments(reopened, reopenedWorkspace.documents)).toBe(true);
  }
});

it("holds unexpected, unresolved or changed retained uploads and a conflicting detected amount", async () => {
  const originals = [document("w2", 2026)];
  const state = await confirm(household(), originals);
  expect(hasConflicting2026JointWageDividendDocuments(state, originals)).toBe(false);
  expect(hasConflicting2026JointWageDividendDocuments(state, [...originals, document("1099-r", 2025), document("1099-div", 2025)])).toBe(false);
  for (const extra of [document("1099-r", 2026), document("unknown", null), document("w2", 2026)]) {
    expect(hasConflicting2026JointWageDividendDocuments(state, [...originals, extra])).toBe(true);
    await expect(confirm(household(), [...originals, extra])).rejects.toThrow(/uploaded/);
  }
  expect(hasConflicting2026JointWageDividendDocuments(state, [])).toBe(true);
  const badDiv: WorkspaceDocumentRecord = { ...document("1099-div", 2026), coverage: "needs-review", detectedFacts: [{
    factId: "ordinary-dividends", idSuffix: "div", label: "Ordinary dividends", value: "1600", confidence: "high",
    machineValue: { entryKind: "1099-div-summary", payer: "Example Domestic Corporation", ordinaryDividends: "1600", federalWithheld: "120.49" },
  }] };
  await expect(confirm(household(), [document("w2", 2026), badDiv])).rejects.toThrow(/uploaded/);
});

it("reopens an uploaded original without changing its confirmed source binding", async () => {
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("joint-estimate-retained-original"), [{
    name: "actual-2026-w2.pdf", size: 238, detectedDocument: {
      kind: "w2", taxYear: 2026, coverage: "partially-supported", label: "Form W-2 upload", notes: "Boxes 1 and 2 recognized",
      seededFactIds: ["wages", "withholding"], detectedFacts: [{ ...detectedWages(), factId: "wages" }],
    },
  }], "self-host");
  const original = workspace.documents[0];
  expect(Object.hasOwn(original, "blobStorageKey")).toBe(false);
  const confirmed = await confirm(household(), workspace.documents);
  const atConfirmation = confirmed.sectionData.review?.ordinary2026JointWageDividend?.documentsSha256;
  expect(atConfirmation).toMatch(/^[a-f0-9]{64}$/);
  saveGuidedFlowState(localStorage, workspace.id, confirmed);
  saveWorkspaceSnapshot(localStorage, workspace);
  invalidateWorkspaceStorageCache(localStorage);
  const reopened = getWorkspace(localStorage, workspace.id);
  const draft = loadGuidedFlowState(localStorage, workspace.id);
  assert.ok(reopened && draft);
  expect(reopened.documents[0]).toEqual({ ...original, blobStorageKey: null });
  expect(draft.sectionData.review?.ordinary2026JointWageDividend?.documentsSha256).toBe(atConfirmation);
  expect(hasConflicting2026JointWageDividendDocuments(draft, reopened.documents)).toBe(false);
  expect(computeGuidedPreviewOutcome(draft).metrics?.refund).toBe("737");

  const persistedConfirmation = draft.sectionData.review?.ordinary2026JointWageDividend;
  assert.ok(persistedConfirmation);
  const legacy = updateSectionData(draft, "review", { ...draft.sectionData.review, ordinary2026JointWageDividend: {
    ...persistedConfirmation, documentsSha256: createHash("sha256").update(JSON.stringify(reopened.documents)).digest("hex"),
  } });
  expect(hasConflicting2026JointWageDividendDocuments(legacy, reopened.documents)).toBe(false);
  expect(hasConflicting2026JointWageDividendDocuments(legacy, [])).toBe(true);

  function reverseObjectKeys(_key: string, value: unknown) {
    return value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).reverse())
      : value;
  }
  const reordered = JSON.parse(JSON.stringify(reopened, reverseObjectKeys)) as typeof reopened;
  expect(hasConflicting2026JointWageDividendDocuments(draft, hydrateWorkspaceRecord(workspace.id, reordered).documents)).toBe(false);
  for (const changed of [
    { ...original, id: "replacement-copy" },
    { ...original, size: original.size + 1 },
    { ...original, name: "different-copy.pdf" },
    { ...original, uploadedAt: "2026-12-03T20:00:00Z" },
    { ...original, blobStorageKey: "synthetic-remote-source" },
    { ...original, taxYear: null },
    { ...original, taxYear: 2025 },
    { ...original, detectedFacts: [] },
    { ...original, detectedFacts: [detectedWages({ wages: "129799.99" })] },
  ]) {
    expect(hasConflicting2026JointWageDividendDocuments(draft, [changed])).toBe(true);
  }
  expect(hasConflicting2026JointWageDividendDocuments(draft, [])).toBe(true);
});

it("renders the private Review action and labels the calculation as dated actual amounts", async () => {
  const state = await confirm();
  const form = renderToStaticMarkup(createElement(JointWageDividend2026EstimateDetails, { state, documents: [], onChange: () => {} }));
  expect(form).toContain("Confirm records and calculate estimate");
  expect(form).toContain("employer name and EIN");
  expect(form).toContain('value="2026-12-03"');
  const estimate = computeGuidedPreviewOutcome(state).metrics?.provisionalFederal;
  if (!estimate) throw new Error("Expected the provisional joint estimate.");
  const details = renderToStaticMarkup(createElement(ProvisionalFederalEstimateBasis, estimate));
  expect(details).toContain("2026-12-03");
  expect(details).toContain("Later payments are excluded.");
  expect(form + details).not.toMatch(/download|prepare.*copy|ready to file/i);
});

it("binds the official continuous-use spouse Copy B to the 2026 estimate on reopen", async () => {
  const { originalDividendStatement } = await import("../fixtures/ordinary-dividend-original");
  const { prepareUploadableFiles } = await import("@/lib/uploaded-document-detection");
  const { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } = await import("@/lib/workspace-document-file-cache");
  const state = household();
  const entry = state.sectionData["income-investments"]?.dividendEntries[0];
  assert.ok(entry);
  entry.payerTin = "12-3456789";
  const statement = (overrides: Record<string, string> = {}) => originalDividendStatement({
    payer: "Example Domestic Corporation", name: "Taylor Example", ssn: "XXX-XX-4444",
    account: "Broker account 7", "1a": "1600.00", ...overrides,
  });
  const file = await statement();
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("joint-estimate-original-dividend"), [
    ...await prepareUploadableFiles([file]),
  ], "self-host", 2026);
  const original = workspace.documents[0];
  expect(original).toMatchObject({ kind: "1099-div", taxYear: null, coverage: "needs-review", detectedFacts: [] });
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: original.id, file }]);
  try {
    const evidence = await confirmGuided2026JointWageDividend(state, workspace.documents, "2026-12-03", workspace.id);
    const digest = createHash("sha256").update(Buffer.from(await file.arrayBuffer())).digest("hex");
    expect(evidence.dividendOriginal).toEqual({ documentId: original.id, sha256: digest });
    assert.ok(evidence.dividendOriginal);
    const wage = document("w2", 2026);
    const evidenceWithWage = await confirmGuided2026JointWageDividend(state, [original, wage], "2026-12-03", workspace.id);
    const bothRetained = updateSectionData(state, "review", { ...state.sectionData.review,
      ordinary2026JointWageDividend: evidenceWithWage,
    });
    for (const detectedFacts of [undefined, null, []]) {
      expect(hasConflicting2026JointWageDividendDocuments(bothRetained, [wage, { ...original, detectedFacts }])).toBe(false);
    }
    const marked2026 = confirmWorkspaceDocumentTaxYear(workspace, original.id, 2026);
    await expect(confirmGuided2026JointWageDividend(state, marked2026.documents, "2026-12-03", workspace.id))
      .resolves.toMatchObject({ dividendOriginal: evidence.dividendOriginal });
    await expect(confirmGuided2026JointWageDividend(state, [original, { ...original, id: "duplicate-dividend" }], "2026-12-03", workspace.id))
      .rejects.toThrow(/uploaded/);
    await expect(confirmGuided2026JointWageDividend(state, workspace.documents, "2026-12-03", "other-owner-cache"))
      .rejects.toThrow(/restore/i);
    saveGuidedFlowState(localStorage, workspace.id, updateSectionData(state, "review", {
      ...state.sectionData.review, ordinary2026JointWageDividend: evidence,
    }));
    saveWorkspaceSnapshot(localStorage, workspace);
    invalidateWorkspaceStorageCache(localStorage);
    const reopened = getWorkspace(localStorage, workspace.id);
    const draft = loadGuidedFlowState(localStorage, workspace.id);
    assert.ok(reopened && draft);
    expect(hasConflicting2026JointWageDividendDocuments(draft, reopened.documents)).toBe(false);
    expect(computeGuidedPreviewOutcome(draft).metrics?.refund).toBe("737");
    expect(canCollectGuidedFederalOrdinaryPaperSources(draft)).toBe(false);
    await expect(matches2026JointDividendOriginal(workspace.id, evidence.dividendOriginal)).resolves.toBe(true);
    expect(hasConflicting2026JointWageDividendDocuments(draft, [{ ...original, id: "replacement-dividend" }])).toBe(true);
    for (const [overrides, message] of [
      [{ year: "2025" }, /calendar year/],
      [{ name: "Jordan Example", ssn: "XXX-XX-3333" }, /recipient/],
      [{ "1a": "1599.99" }, /printed dividend boxes/],
      [{ "4": "120.49" }, /printed dividend boxes/],
    ] as const) {
      const changed = await statement(overrides);
      await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: original.id, file: changed }]);
      await expect(confirmGuided2026JointWageDividend(state, marked2026.documents, "2026-12-03", workspace.id)).rejects.toThrow(message);
      await expect(matches2026JointDividendOriginal(workspace.id, evidence.dividendOriginal)).resolves.toBe(false);
    }
    await deleteCachedWorkspaceDocumentFiles(workspace.id, [original.id]);
    await expect(matches2026JointDividendOriginal(workspace.id, evidence.dividendOriginal)).resolves.toBe(false);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id, [original.id]);
  }
});
