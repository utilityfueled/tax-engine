/** Spec: spec/federal/form-1040-two-ordinary-w2-paper.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { calculateTwoOrdinaryW2Form1040, digestTwoOrdinaryW2Form1040Sources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { confirmTwoEmployerPaperDraft, inspectTwoEmployerOriginal, prepareGuidedTwoEmployerPaperReturn, workspaceMatchesTwoW2Originals } from "@/lib/guided-two-employer-paper";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { prepareSavedTwoEmployerPaperPacket } from "@/lib/saved-two-employer-paper-packet";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { prepareSavedPennsylvaniaW2PaperPacket } from "@/lib/saved-pennsylvania-w2-paper-packet";
import { ohioBankCopy2 } from "../../fixtures/oh-private-bank-interest-guided";
import { completeInterestSource } from "../../guided-interview/complete-facts";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";

function twoEmployers(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  const wages = state.sectionData["income-w2"];
  assert.ok(wages);
  const source = wages.entries[0];
  wages.entries = [
    { ...source, employerName: "Cedar Bakery", employerEin: "12-3456789", wages: "15000.25", federalWithheld: "899.25",
      socialSecurityWages: "15000.25", medicareWages: "15000.25", socialSecurityWithheld: "930.02", medicareWithheld: "217.50" },
    { ...source, employerName: "Oak Storage", employerEin: "23-4567890", wages: "20000.25", federalWithheld: "1100.25",
      socialSecurityWages: "20000.25", medicareWages: "20000.25", socialSecurityWithheld: "1240.02", medicareWithheld: "290.00" },
  ];
  const base = ordinaryW2PaperFacts(year);
  const secondW2 = {
    paperStatutoryEmployee: false, copyBDelivery: "separate-paper" as const, copyBDocumentId: "", sourceReference: "Oak W-2", employeeFirstName: base.employeeFirstName,
    employeeMiddleInitial: base.employeeMiddleInitial, employeeLastName: base.employeeLastName, employeeSsn: base.employeeSsn, copyBConfirmed: true,
  };
  return { state, draft: { ...base, sourceReference: "Cedar W-2", secondW2, twoEmployersConfirmed: true } };
}

it("matches only the confirmed bank upload and both employers in the workspace", () => {
  const { state, draft } = twoEmployers(2025);
  state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, draft);
  const facts = prepareGuidedTwoEmployerPaperReturn(state);
  assert.ok(facts);
  const workspace = createWorkspaceRecord("two-employers-and-bank");
  workspace.returnSummary.targetTaxYear = 2025;
  const record = (id: string, kind: "1099-int" | "w2"): typeof workspace.documents[number] => ({
    id, kind, taxYear: 2025, name: id + ".pdf", size: 100, uploadedAt: "2025-01-01", coverage: "supported",
    label: id, notes: "", matchedFixtureId: null, seededFactIds: [],
  });
  const bank = record("bank", "1099-int");
  workspace.documents = [record("first", "w2"), record("second", "w2"), bank];
  expect(() => confirmTwoEmployerPaperDraft(state, draft, workspace)).toThrow(/Match each uploaded document/);
  const paper = { ...facts.paper, originalW2s: facts.paper.originalW2s.map((original, index) => ({
    ...original, copyBDelivery: "uploaded-original" as const, copyBDocumentId: index === 0 ? "first" : "second", copyBDocumentSha256: "1".repeat(64),
  })) };
  const checked = { ...paper, originalBank: { documentId: bank.id, sha256: "2".repeat(64) } };
  expect(workspaceMatchesTwoW2Originals(workspace, paper)).toBe(false);
  expect(workspaceMatchesTwoW2Originals(workspace, checked)).toBe(true);
  bank.taxYear = 2026;
  expect(workspaceMatchesTwoW2Originals(workspace, checked)).toBe(false);
  bank.taxYear = 2025;
  workspace.documents.push(record("another-bank", "1099-int"));
  expect(workspaceMatchesTwoW2Originals(workspace, checked)).toBe(false);
});

it("reconciles the sole workplace plan against its employer after changing jobs", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = twoEmployers(year);
    const payroll = state.sectionData["income-w2"];
    assert.ok(payroll);
    const planIndex = year === 2025 ? 0 : 1;
    const contributing = payroll.entries[planIndex];
    const other = payroll.entries[1 - planIndex];
    Object.assign(contributing, { wages: "35000", federalWithheld: "2900", socialSecurityWages: "38000",
      socialSecurityWithheld: "2356", medicareWages: "38000", medicareWithheld: "551", box12CodeD: "3000" });
    Object.assign(other, { wages: "20000", federalWithheld: "1500", socialSecurityWages: "20000",
      socialSecurityWithheld: "1240", medicareWages: "20000", medicareWithheld: "290" });
    const plan = { plan: "traditional-non-simple-401k" as const, planSourceReference: "Annual workplace plan statement",
      totalElectiveDeferrals: "3000", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true };
    const withPlan = { ...draft, traditional401k: plan };
    state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, withPlan);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("two-jobs-one-plan");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedTwoEmployerPaperPacket({ state: reopened, workspace, cacheWorkspaceId: null,
      template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-03" });
    expect(packet.lines).toMatchObject({ "1a": "55000", "16": year === 2025 ? "4475" : "4423",
      "25a": "4400", "37": year === 2025 ? "75" : "23" });
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(printed1040Amount(front, "1a")).toBe("55000");
    expect(printed1040Amount(back, "37")).toBe(year === 2025 ? "75" : "23");
    for (const ref of [draft.sourceReference, draft.secondW2.sourceReference]) {
      expect(() => confirmTwoEmployerPaperDraft(state, { ...draft, traditional401k: { ...plan, planSourceReference: ref } })).toThrow();
    }
    other.box12CodeD = "100";
    expect(() => confirmTwoEmployerPaperDraft(state, withPlan)).toThrow();
    other.box12CodeD = "0";
    contributing.wages = "15000";
    expect(() => confirmTwoEmployerPaperDraft(state, withPlan)).toThrow(/Form 8880/);
  }
});

async function twoTraditionalPlanFixture() {
  const { state, draft } = twoEmployers(2026);
  const payroll = state.sectionData["income-w2"];
  assert.ok(payroll);
  Object.assign(payroll.entries[0], { wages: "20000.00", federalWithheld: "1500.00", socialSecurityWages: "22345.67",
    medicareWages: "22345.67", socialSecurityWithheld: "1385.43", medicareWithheld: "324.01", box12CodeD: "2345.67" });
  Object.assign(payroll.entries[1], { wages: "35000.00", federalWithheld: "2900.00", socialSecurityWages: "38000.25",
    medicareWages: "38000.25", socialSecurityWithheld: "2356.02", medicareWithheld: "551.00", box12CodeD: "3000.25" });
  const originals = await Promise.all(payroll.entries.map(w2 => {
    assert.ok(w2.box12CodeD);
    return ordinaryW2CopyB(2026, {
      employerEin: w2.employerEin, wages: w2.wages, federalWithheld: w2.federalWithheld,
      socialSecurityWages: w2.socialSecurityWages, socialSecurityWithheld: w2.socialSecurityWithheld,
      medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld, box13: "retirement", box12: [["D", w2.box12CodeD]],
    });
  }));
  const files = originals.map((bytes, index) => new File([bytes], `employer-${index + 1}-copy-b.pdf`, { type: "application/pdf" }));
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("two-jobs-two-plans"), await prepareUploadableFiles(files));
  workspace.returnSummary.targetTaxYear = 2026;
  const [firstId, secondId] = files.map(file => workspace.documents.find(document => document.name === file.name)?.id);
  assert.ok(firstId && secondId);
  const documentIds: [string, string] = [firstId, secondId];
  return { state, draft, originals, files, workspace, documentIds };
}

describe("2026 single taxpayer with two regular traditional 401(k) plans", () => {
  let fixture: Awaited<ReturnType<typeof twoTraditionalPlanFixture>>;
  let confirmedFacts: Parameters<typeof confirmTwoEmployerPaperDraft>[1];
  let template: Uint8Array;

  beforeAll(async () => {
    fixture = await twoTraditionalPlanFixture();
    const { state, draft, workspace, files, documentIds } = fixture;
    await cacheWorkspaceDocumentFiles(workspace.id, files.map((file, index) => ({ file, documentId: documentIds[index] })));
    const [first, second] = await Promise.all([
      inspectTwoEmployerOriginal(state, workspace, workspace.id,
        { ...draft, copyBDocumentId: documentIds[0], copyBDelivery: "uploaded-original" }, 0),
      inspectTwoEmployerOriginal(state, workspace, workspace.id,
        { ...draft.secondW2, copyBDocumentId: documentIds[1], copyBDelivery: "uploaded-original" }, 1),
    ]);
    confirmedFacts = { ...draft, ...first, secondW2: second, twoTraditional401kPlans: {
      first: { employerEin: "123456789", planSourceReference: "Cedar annual payroll record", totalElectiveDeferrals: "2,345.67" },
      second: { employerEin: "234567890", planSourceReference: "Oak annual payroll record", totalElectiveDeferrals: "3000.25" },
      onlyRegularTraditionalPlansConfirmed: true, annualPlanRecordsConfirmed: true, noExcessCatchUpOrCorrectionsConfirmed: true,
    } };
    state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, confirmedFacts, workspace);
    template = await readFile("forms/blank/2026/f1040.pdf");
  });

  afterAll(async () => {
    if (fixture) await deleteCachedWorkspaceDocumentFiles(fixture.workspace.id);
  });

  function reopenConfirmedReturn() {
    const reopened = parseGuidedFlowState(JSON.stringify(fixture.state));
    assert.ok(reopened);
    return reopened;
  }

  it("requires both current original W-2s and final plan records", () => {
    const { state, draft, workspace, documentIds } = fixture;
    const plans = confirmedFacts.twoTraditional401kPlans;
    assert.ok(plans);
    expect(prepareGuidedTwoEmployerPaperReturn(state)?.paper.originalW2s.map(original =>
      original.copyBDelivery === "uploaded-original" && original.copyBDocumentId)).toEqual(documentIds);
    expect(() => confirmTwoEmployerPaperDraft(state, { ...confirmedFacts, twoTraditional401kPlans: {
      ...plans, annualPlanRecordsConfirmed: false,
    } }, workspace)).toThrow(/final annual plan records/);
    const priorYear = twoEmployers(2025);
    expect(() => confirmTwoEmployerPaperDraft(priorYear.state, {
      ...priorYear.draft, twoTraditional401kPlans: plans,
    })).toThrow(/2026/);
    expect(() => confirmTwoEmployerPaperDraft(state, {
      ...confirmedFacts, secondW2: draft.secondW2,
    })).toThrow(/both uploaded/);
  });

  it("checks the same employee’s aggregate Code D and retirement credit boundary", () => {
    const { state } = fixture;
    const combined = prepareGuidedTwoEmployerPaperReturn(state);
    assert.ok(combined?.workpaper.twoTraditional401kPlans);
    type Combined = NonNullable<typeof combined>;
    type Plans = NonNullable<Combined["workpaper"]["twoTraditional401kPlans"]>;
    function calculate(edit: (current: Combined, plans: Plans) => void) {
      const current = structuredClone(combined);
      const plans = current?.workpaper.twoTraditional401kPlans;
      assert.ok(current && plans);
      edit(current, plans);
      current.workpaper.canonicalInputSha256 = digestTwoOrdinaryW2Form1040Sources(current.sources);
      return calculateTwoOrdinaryW2Form1040(current.sources, current.workpaper, "2026-12-03");
    }
    function amendDeferrals(current: Combined, plans: Plans, second: string) {
      for (const [index, amount] of ["12000.00", second].entries()) {
        current.sources.w2s[index].box12CodeD = current.workpaper.originalW2s[index].record.box12CodeD = amount;
      }
      plans.first.totalElectiveDeferrals = "12000.00";
      plans.second.totalElectiveDeferrals = second;
    }
    expect(calculate((current, plans) => amendDeferrals(current, plans, "12500.00")).lines["16"]).toBe("4423");
    expect(() => calculate((current, plans) => amendDeferrals(current, plans, "12500.01"))).toThrow(/combined.*24,500/i);
    expect(() => calculate(current => { current.sources.taxpayer.primary.dateOfBirth = "1976-12-31"; })).toThrow(/under 50/);
    expect(() => calculate(current => {
      current.sources.w2s[1].wages = current.workpaper.originalW2s[1].record.wages = "20250.00";
    })).toThrow(/Form 8880/);
    expect(() => calculate((_current, plans) => {
      plans.second.totalElectiveDeferrals = "3000.24";
    })).toThrow(/Code D/);
    expect(() => calculate((_current, plans) => {
      plans.second.employerEin = "123456789";
    })).toThrow(/Code D/);
    expect(() => calculate((_current, plans) => {
      plans.second.planSourceReference = "CEDAR ANNUAL PAYROLL RECORD";
    })).toThrow(/separate annual plan record/);
  });

  describe("reopened official paper return", () => {
    let packet: Awaited<ReturnType<typeof prepareSavedTwoEmployerPaperPacket>>;

    beforeAll(async () => {
      packet = await prepareSavedTwoEmployerPaperPacket({ state: reopenConfirmedReturn(), workspace: fixture.workspace,
        cacheWorkspaceId: fixture.workspace.id, template, observedThrough: "2026-12-03" });
    });

    it("prints the 2026 two-plan wages and withholding with both exact Copy Bs after reopen", async () => {
      expect(packet.lines).toMatchObject({ "1a": "55000", "11b": "55000", "15": "38900", "16": "4423", "25a": "4400", "37": "23" });
      const [front, back] = await printedRows(packet.form1040, [1, 2]);
      expect(printed1040Amount(front, "1a")).toBe("55000");
      for (const [line, value] of [["15", "38900"], ["16", "4423"], ["25d", "4400"], ["37", "23"]]) {
        expect(printed1040Amount(back, line)).toBe(value);
      }
      // Line 25a prints in the intermediate amount column; line 25d prints in the main column.
      expect(back.filter(({ transform: [, , , , x, y] }) => x >= 411.4 && x < 481.4 && y >= 468.5 && y < 480)
        .map(({ str }) => str.trim()).join("")).toBe("4400");
      for (const [index, original] of fixture.originals.entries()) {
        const copy = packet.employeeCopyBs[index];
        assert.ok(copy, "Expected the original employer Copy B in the packet");
        expect(Buffer.compare(copy, original)).toBe(0);
      }
    });
  });

  it("holds the reopened packet when one confirmed Copy B changes", async () => {
    const reopened = reopenConfirmedReturn();
    const { workspace, documentIds, files } = fixture;
    await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: documentIds[1], file: files[0] }]);
    try {
      await expect(prepareSavedTwoEmployerPaperPacket({ state: reopened, workspace, cacheWorkspaceId: workspace.id,
        template, observedThrough: "2026-12-03" })).rejects.toThrow(/has changed/);
    } finally {
      await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: documentIds[1], file: files[1] }]);
    }
  });
});

it("requires two individually identified originals for the single taxpayer", () => {
  const { state, draft } = twoEmployers(2025);
  const { paperStatutoryEmployee: _priorAnswer, ...legacySecond } = draft.secondW2;
  expect(() => confirmTwoEmployerPaperDraft(state, { ...draft, secondW2: legacySecond })).toThrow(/statutory employee/);
  for (const patch of [{ employeeSsn: "999000001" }, { employeeFirstName: "Other" }, { sourceReference: "" },
    { sourceReference: draft.sourceReference }, { copyBConfirmed: null }, { paperStatutoryEmployee: true }]) {
    expect(() => confirmTwoEmployerPaperDraft(state, { ...draft, secondW2: { ...draft.secondW2, ...patch } })).toThrow();
  }
  state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, draft);
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  expect(prepareGuidedTwoEmployerPaperReturn(state)?.paper.originalW2s).toHaveLength(2);
  const wages = state.sectionData["income-w2"];
  assert.ok(wages);
  wages.entries[1].federalWithheld = "1100.20";
  expect(prepareGuidedTwoEmployerPaperReturn(state)).toBeNull();
  wages.entries[1].employerEin = wages.entries[0].employerEin;
  expect(() => confirmTwoEmployerPaperDraft(state, draft)).toThrow();
});

it.each([2025, 2026] as const)("retains both employers on reopen and prints their combined wages and withholding for %i", async year => {
  const { state, draft } = twoEmployers(year);
  state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, draft);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const workspace = createWorkspaceRecord("two-employer-example");
  workspace.returnSummary.targetTaxYear = year;
  const packet = await prepareSavedTwoEmployerPaperPacket({ state: reopened, workspace, cacheWorkspaceId: null,
    observedThrough: "2026-12-01", template: await readFile(`forms/blank/${year}/f1040.pdf`) });
  expect(packet.employeeCopyBs).toEqual([undefined, undefined]);
  const [front, back] = await printedRows(packet.form1040, [1, 2]);
  const hasAmount = (rows: typeof front, text: string, x: number, y: number) => rows.some(item =>
    item.str.trim() === text && item.transform[4] >= x && item.transform[4] < x + 71 && item.transform[5] >= y && item.transform[5] < y + 12);
  expect(hasAmount(front, "35001", 504, 330)).toBe(true);
  expect(hasAmount(back, "2000", 410, year === 2025 ? 504 : 468)).toBe(true);
  expect(hasAmount(back, year === 2025 ? "2075" : "2023", 504, year === 2025 ? 624 : 612)).toBe(true);
  expect(hasAmount(back, year === 2025 ? "75" : "23", 504, year === 2025 ? 228 : 198)).toBe(true);
});

it("checks the original employee and employer even when two statements have the same wage and withholding amounts", async () => {
  const { PDFDocument, PDFName, StandardFonts } = await import("pdf-lib");
  const { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } = await import("@/lib/workspace-document-file-cache");
  const { ingestFilesIntoWorkspace } = await import("@/lib/workspace-storage");
  const { prepareUploadableFiles } = await import("@/lib/uploaded-document-detection");
  const { inspectTwoEmployerOriginal } = await import("@/lib/guided-two-employer-paper");
  const official = await PDFDocument.load(await readFile("sample-documents/downloads/irs-w2-2025.pdf"));
  const doc = await PDFDocument.create();
  const [original] = await doc.copyPages(official, [3]);
  const page = doc.addPage(original);
  page.node.delete(PDFName.of("Annots"));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [value, x, y] of [
    ["111-22-3333", 155, 735], ["12-3456789", 40, 711], ["Jordan A", 40, 592], ["Example", 176, 592],
    ["15000.25", 336, 711], ["899.25", 458, 711],
    ["15000.25", 336, 687], ["930.02", 458, 687], ["15000.25", 336, 663], ["217.50", 458, 663],
  ] as const) page.drawText(value, { x, y, font, size: 7 });
  const file = new File([Uint8Array.from(await doc.save())], "Cedar-original-W2-2025.pdf", { type: "application/pdf" });
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("two-employer-identity"), await prepareUploadableFiles([file]));
  const documentId = workspace.documents[0].id;
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  try {
    const { state, draft } = twoEmployers(2025);
    const wages = state.sectionData["income-w2"];
    assert.ok(wages);
    Object.assign(wages.entries[1], { wages: "15000.25", federalWithheld: "899.25" });
    const chosen = { ...draft, copyBDelivery: "uploaded-original" as const, copyBDocumentId: documentId };
    expect((await inspectTwoEmployerOriginal(state, workspace, workspace.id, chosen, 0)).attachment?.sha256).toMatch(/^[a-f0-9]{64}$/);
    await expect(inspectTwoEmployerOriginal(state, workspace, workspace.id, chosen, 1)).rejects.toThrow(/employer EIN/);
    await expect(inspectTwoEmployerOriginal(state, workspace, workspace.id, { ...chosen, employeeSsn: "111-22-3334" }, 0)).rejects.toThrow(/employee name and SSN/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
  }
});

it("prints the full refund from both employers after reopening", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = twoEmployers(year);
    state.sectionData["income-w2"]!.entries[1].federalWithheld = "1600.25";
    state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, draft);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("two-employer-refund-example");
    workspace.returnSummary.targetTaxYear = year;
    const input = { state: reopened, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-02",
      template: await readFile(`forms/blank/${year}/f1040.pdf`) };
    const refund = year === 2025 ? "425" : "477";
    const election = { taxYear: year, routingNumber: "021000021", accountNumber: "00012345",
      accountType: "checking" as const, confirmed: true as const, refundAmount: refund };
    await expect(prepareSavedTwoEmployerPaperPacket({ ...input, refundElection: { ...election, refundAmount: "424" } })).rejects.toThrow(/refund/i);
    const packet = await prepareSavedTwoEmployerPaperPacket({ ...input, refundElection: election });
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(printed1040Amount(front, "1a")).toBe("35001");
    expect(printed1040Amount(back, "16")).toBe(year === 2025 ? "2075" : "2023");
    expect(printed1040Amount(back, "25d")).toBe("2500");
    for (const line of ["34", "35a"]) expect(printed1040Amount(back, line)).toBe(refund);
    expect(printed1040Amount(back, "37")).toBe("");
  }
});


describe.each([2025, 2026] as const)("tax year %i", year => {
  it("prints both employers and the confirmed domestic bank interest", async () => {
    const { state, draft } = twoEmployers(year);
    const wages = state.sectionData["income-w2"]!.entries;
    Object.assign(wages[0], { wages: "35000", federalWithheld: "2900", socialSecurityWages: "35000", socialSecurityWithheld: "2170", medicareWages: "35000", medicareWithheld: "507.50" });
    Object.assign(wages[1], { wages: "20000", federalWithheld: "1500", socialSecurityWages: "20000", socialSecurityWithheld: "1240", medicareWages: "20000", medicareWithheld: "290" });
    state.segmentation.incomeTypes.push("investments");
    state.sectionData.review = { ...(year === 2026 ? { qof2026Disclosure: false } : {}), scheduleBPartThreeByYear: { [year]: { hasForeignAccounts: false, hasForeignTrust: false } } };
    const bank = { ...completeInterestSource, sourceTaxYear: String(year), interestIncome: "250" };
    state.sectionData["income-investments"] = { interestEntries: [bank], brokerageEntries: [], dividendEntries: [] };
    const evidence = { ...draft, bankStatementReference: "Annual bank original", bankInterestReturnConfirmed: true, noScheduleBTriggersConfirmed: true };
    const workspace = createWorkspaceRecord("wages-and-bank");
    workspace.returnSummary.targetTaxYear = year;
    for (const amount of ["250", "1500.00", "1500.01"]) {
      bank.interestIncome = amount;
      state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, evidence);
      const reopened = parseGuidedFlowState(JSON.stringify(state));
      assert.ok(reopened);
      for (const current of [state, reopened]) {
        const packet = await prepareSavedTwoEmployerPaperPacket({ state: current, workspace, cacheWorkspaceId: null,
          template: await readFile(`forms/blank/${year}/f1040.pdf`), scheduleBTemplate: amount === "1500.01" ? await readFile(`forms/blank/${year}/f1040sb.pdf`) : undefined, observedThrough: "2026-12-03" });
        const [front, back] = await printedRows(packet.form1040, [1, 2]);
        expect(printed1040Amount(front, "1a")).toBe("55000");
        expect(printed1040Amount(front, "2b")).toBe(amount === "250" ? "250" : "1500");
        expect(back.find(row => row.transform[4] >= (year === 2025 ? 410.4 : 411.4) && row.transform[4] < 481.4 && row.transform[5] >= (year === 2025 ? 504 : 468.5) && row.transform[5] < (year === 2025 ? 515.5 : 480) && row.str.trim())?.str).toBe("4400");
        expect(printed1040Amount(back, "16")).toBe(amount === "250" ? (year === 2025 ? "4505" : "4453") : (year === 2025 ? "4655" : "4603"));
        expect(printed1040Amount(back, "37")).toBe(amount === "250" ? (year === 2025 ? "105" : "53") : (year === 2025 ? "255" : "203"));
        expect(Boolean(packet.scheduleB)).toBe(amount === "1500.01");
        if (packet.scheduleB) {
          const [schedule] = await printedRows(packet.scheduleB, [1]);
          expect(schedule.some(row => row.str === bank.payer)).toBe(true);
          for (const baseline of [636, 468, 432]) {
            expect(schedule.some(row => row.str === "1500" && row.transform[4] >= 490 && row.transform[4] < 570 && row.transform[5] >= baseline && row.transform[5] < baseline + 12)).toBe(true);
          }
        }
      }
    }
    if (year === 2025) {
      const stateArgs = { workspace, cacheWorkspaceId: workspace.id, template: new Uint8Array() };
      const ohio = { ...state, segmentation: { ...state.segmentation, stateCode: "OH" as const } };
      await expect(prepareSavedOhioW2PaperPacket({ ...stateArgs, state: ohio, paper: ohioBankCopy2 })).rejects.toThrow(/Actual Ohio residency source facts are required/);
      const pa = { ...state, segmentation: { ...state.segmentation, stateCode: "PA" as const } };
      await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...stateArgs, state: pa,
        paper: { daytimeTelephone: "7175550100", suffix: "", paperIdentityConfirmed: true, payment: "none" } }))
        .rejects.toThrow(/Confirm the 2025 taxpayer, original W-2 and Pennsylvania return/);
    }
    const restored = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(restored);
    restored.sectionData["income-w2"]!.entries[1].federalWithheld = "1400";
    expect(prepareGuidedTwoEmployerPaperReturn(restored)).toBeNull();
    state.sectionData["income-investments"]!.interestEntries.push({ ...bank, payer: "Second bank" });
    expect(() => confirmTwoEmployerPaperDraft(state, evidence)).toThrow();
    state.sectionData["income-investments"]!.interestEntries.pop();
    for (const invalid of [{ bankInterestReturnConfirmed: false }, { bankStatementReference: draft.sourceReference }, { bankStatementReference: draft.secondW2.sourceReference }]) {
      expect(() => confirmTwoEmployerPaperDraft(state, { ...evidence, ...invalid })).toThrow();
    }
    bank.interestIncome = "2500";
    expect(prepareGuidedTwoEmployerPaperReturn(state)).toBeNull();
    delete state.sectionData.review.scheduleBPartThreeByYear;
    expect(() => confirmTwoEmployerPaperDraft(state, evidence)).toThrow();
    bank.interestIncome = "250";
    bank.federalWithheld = "30";
    expect(() => confirmTwoEmployerPaperDraft(state, evidence)).toThrow();
  });
});
