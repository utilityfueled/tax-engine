/** Spec: spec/state/pa-ordinary-w2-private-paper.yaml. */
import { readFile } from "node:fs/promises";
import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { expect, it } from "vitest";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { emptyAdjustmentData, loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedEmployerHsaReturn, readGuidedFederalOrdinaryPaperSources } from "@/lib/guided-federal-ordinary-paper-sources";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { confirmGuidedPALocalEITSources, emptyGuidedPALocalEITDraft, guidedPALocalEITRowsFromW2s } from "@/lib/guided-pa-local-eit-sources";
import { buildGuidedStateOriginals } from "@/lib/guided-state-engine-inputs";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { W2_SOURCE_BOX12_FIELDS } from "@/lib/guided-w2-facts";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { QUALIFIED_FILING_SCENARIOS } from "@/pdf/filing-registry.js";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { completeHsaSources } from "../../guided-interview/complete-facts";
import { paOrdinaryReturnFixture } from "../../fixtures/pa-ordinary-return";
import { add2025OvertimeStatement } from "../../fixtures/ordinary-qualified-overtime";
import { prepareSavedOvertimePaperPacket } from "@/lib/saved-overtime-paper-packet";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";
import { atOneInstant } from "./pa-private-paper-sources";

const stateId = "00000001";
const documentName = "Fictional-original-2025-W-2.pdf";
const needed = <T,>(value: T | null | undefined): T => {
  if (value == null) throw new Error("Expected complete fictional source");
  return value;
};

interface Variant {
  overtimePremium?: string;
  /** FICA-exempt employee (for example the student exception): Boxes 3 to 6 blank. */
  ficaExempt?: boolean;
  /** Box 18-20 local row as the employer printed it. */
  local?: { wages: string; withheld: string; name: string };
  /** W-2 Box 12 code W employer HSA contribution, confirmed through main's employer HSA federal paper step. */
  hsa?: string;
  lateRefund?: { withheld: string; refund: string; credit: string };
  /** The local row printed on the attached original when it differs from the confirmed one. */
  printedLocal?: { wages: string; withheld: string; name: string };
}

async function originalW2(withheld = "1074.50", includeEmployer = true, medicareWages = "35000.00", variant: Variant = {}) {
  // Print a completed employee Copy B on the archived IRS 2025 W-2 itself.
  const official = await PDFDocument.load(await readFile(new URL("../../../sample-documents/downloads/irs-w2-2025.pdf", import.meta.url)));
  const doc = await PDFDocument.create();
  const [copyB] = await doc.copyPages(official, [3]);
  const page = doc.addPage(copyB);
  page.node.delete(PDFName.of("Annots"));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [str, x, y] of [
    ["111-22-3333", 155, 735], ["12-3456789", 40, 711], ["Jordan A", 40, 592], ["Example", 176, 592],
    [includeEmployer ? "Synthetic Employer" : "", 40, 684], [includeEmployer ? "100 Payroll Ave, Harrisburg PA 17101" : "", 40, 670],
    ["100 Example Avenue Apt 12B", 40, 570], ["Harrisburg PA 17101", 40, 558],
    ["35000.00", 336, 711], ["2000.00", 458, 711], [variant.ficaExempt ? "" : "35000.00", 336, 688], [variant.ficaExempt ? "" : "2170.00", 458, 688],
    [variant.ficaExempt ? "" : medicareWages, 336, 664], [variant.ficaExempt ? "" : "507.50", 458, 664], ["PA", 40, 484], [stateId, 68, 484],
    ["35000.00", 198, 484], [withheld, 284, 484],
    ...((printed => [[printed?.wages ?? "", 364, 484], [printed?.withheld ?? "", 450, 484], [printed?.name ?? "", 527, 484]] as const)(variant.printedLocal ?? variant.local)),
    // Box 12a, where tests/fixtures/ordinary-w2-copy-b.ts prints it on the 2025 Copy B.
    ...(variant.hsa ? [["W", 465.8, 591], [variant.hsa, 493.6, 591]] as const : []),
  ] as const) if (str) page.drawText(str, { x, y, font, size: 7 });
  const contents = await doc.save();
  const file = new File([Uint8Array.from(contents)], documentName, { type: "application/pdf" });
  return { contents, file };
}

async function preparedWorkspace(workspaceId: string, printedWithholding = "1074.50", late = false, variant: Variant = {}) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "PA";
  const person = needed(state.sectionData["personal-info"]);
  Object.assign(person, { addressLine1: "100 Example Avenue", addressLine2: "APT 12B", city: "Harrisburg", state: "PA", zip: "17101" });
  const entry = needed(needed(state.sectionData["income-w2"]).entries[0]);
  Object.assign(entry, { wages: "35000", federalWithheld: "2000", socialSecurityWages: "35000", socialSecurityWithheld: "2170",
    medicareWages: "35000", allocatedTips: "0", state: "PA", stateTaxReporting: "single", stateWages: "35000", stateWithheld: variant.lateRefund?.withheld ?? "1074.50",
    localWages: "0", localTaxWithheld: "0" });
  if (variant.ficaExempt) Object.assign(entry, { socialSecurityWages: "0", socialSecurityWithheld: "0", medicareWages: "0", medicareWithheld: "0" });
  if (variant.local) Object.assign(entry, { localWages: variant.local.wages, localTaxWithheld: variant.local.withheld, localityName: variant.local.name });
  for (const key of W2_SOURCE_BOX12_FIELDS) entry[key] = "0";
  const overtimePayroll = variant.overtimePremium ? add2025OvertimeStatement(state, variant.overtimePremium) : undefined;
  if (variant.hsa) {
    entry.box12CodeW = variant.hsa;
    state.segmentation.lifeEvents = ["hsa-contributions"];
    state.sectionData.adjustments = { ...emptyAdjustmentData, hsaAccounts: [{ ...completeHsaSources, contributionTaxYear: "2025", priorYearSourceTaxYear: "2024",
      employerW2Contributions: variant.hsa, contributionsMade: "0", yearEndFairMarketValue: "5,000.01" }] };
  }
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(needed(buildGuidedW2SourceContext(state)), 0, {
    sourceTaxYear: 2025, sourceReference: "Fictional physically reviewed PA W-2", sourceFactsConfirmed: false,
    owner: { accountHolder: "primary" }, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
    stateReporting: "single", localReporting: variant.local ? "single" : "none", legacyScalarProjection: "first_entered_rows",
    localRows: variant.local ? [{ printedRow: 1, sourceReference: "Fictional actual local row", localityNameStatus: "reported",
      localityName: variant.local.name, wages: variant.local.wages, withheld: variant.local.withheld }] : [],
    stateRows: [{ printedRow: 1, sourceReference: "Fictional actual PA row", state: "PA", employerStateIDStatus: "reported",
      employerStateID: stateId, wages: "35000", withheld: variant.lateRefund?.withheld ?? "1074.50" }],
  });
  const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  const { input: fixtureInput, facts, sources } = paOrdinaryReturnFixture("resident");
  facts.timing.asOfDate = "2026-04-10";
  if (late) Object.assign(facts.timing, { date: "2026-12-02", asOfDate: "2026-12-01" });
  if (variant.lateRefund) facts.disposition = { kind: "allocation", sourceReference: "Fictional signed refund election",
    refundRequested: variant.lateRefund.refund, nextYearCreditRequested: variant.lateRefund.credit, donations: [] };
  const residence = fixtureInput.paResidencySources;
  residence.interest = [];
  Object.assign(residence.residency, { schoolDistrictCode: "22275", schoolDistrictName: "Harrisburg City" });
  Object.assign(needed(needed(residence.wages[0]).payroll[0]), { grossCompensation: "35000", paServicesCompensation: "35000", outsidePAServicesCompensation: "0" });
  const paResidencySources = confirmGuidedPAResidencySources(base, residence);
  const current = { ...base, paResidencySources };
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(current, facts, person);
  // The W-2 local row needs its reviewed jurisdiction and return decision (pa-ordinary-local-w2-boundary).
  const local = variant.local ? { ...sources.local, jurisdictions: [{ name: variant.local.name, sourceReference: "Fictional Harrisburg EIT obligation review", returnRequired: true }] } : sources.local;
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(current, {
    ...sources, local, otherStateTaxes: { ...sources.otherStateTaxes, jurisdictions: [] },
  }, paOrdinaryReturnFacts);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paResidencySources,
    paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
  const { contents, file } = await originalW2(printedWithholding, true, "35000.00", variant);
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(workspaceId), await prepareUploadableFiles([file]));
  const { id: documentId } = needed(workspace.documents[0]);
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...ordinaryW2PaperFacts(2025), occupation: "Office clerk", copyBDelivery: "uploaded-original", copyBDocumentId: documentId,
    ...(variant.hsa ? { ordinaryReturnConfirmed: null, hsaReturnConfirmed: true } : {}),
    ...(overtimePayroll ? { ordinaryReturnConfirmed: null, overtimePayroll } : {}),
  }, { documentId, sha256: bytesToHex(sha256(contents)) });
  const wires = new Map<string, string>();
  const storage = { getItem: (key: string) => wires.get(key) ?? null, setItem: (key: string, value: string) => wires.set(key, value),
    removeItem: (key: string) => wires.delete(key) } as Storage;
  expect(saveGuidedFlowState(storage, workspace.id, state)).toBe(true);
  return { workspace, state: needed(loadGuidedFlowState(storage, workspace.id)), contents, documentId,
    cacheWorkspaceId: workspace.id, template: await readFile(new URL("../../../forms/blank/2025/pa-40.pdf", import.meta.url)),
    observedThrough: late ? "2026-12-01" : "2026-04-10",
    paper: { daytimeTelephone: "7175550138", suffix: "", paperIdentityConfirmed: true, payment: "none" as const } };
}

it("reopens one completed resident PA-40 with the identical original W-2", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-resident-exact");
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toEqual({ "1a": "35000", "1c": "35000", "9": "35000", "11": "35000",
      "12": "1075", "13": "1075", "24": "1075", "25": "0", "28": "0", "29": "0" });
    expect(packet.wageStatement).toEqual(prepared.contents);
    const saved = await PDFDocument.load(packet.pa40);
    expect(saved.getPageCount()).toBe(2);
    for (const page of saved.getPages()) expect(page.node.Annots()?.size() ?? 0).toBe(0);
    expect(saved.getForm().getFields()).toHaveLength(0);
    const [first, second] = await printedRows(packet.pa40, [1, 2]);
    const page = first.map(item => item.str).join(" ");
    expect(page).toMatch(/JORDAN/);
    expect([...first, ...second].map(item => item.str).join(" ")).not.toMatch(/please sign after printing|prior to completing/i);
    expect(page).toMatch(/EXAMPLE/);
    expect(page.replaceAll(/\s/gu, "")).toContain("111223333");
    expect(page.replaceAll(/\s/gu, "")).toContain("7175550138");
    expect(page).toContain("22275");
    const wageLineBottoms = [360, 318, 144, 101]; // 1a, 1c, 9, 11 on official page one
    for (const bottom of wageLineBottoms) {
      expect(first.filter(({ str, transform: [, , , , x, y] }) =>
        str === "35000" && x >= 420 && x <= 555 && y >= bottom && y < bottom + 20)).toHaveLength(1);
    }
    expect(second.map(item => item.str).join("").replaceAll(/\s/gu, "")).toContain("111223333");
    for (const [value, bottom] of [["1075", 686], ["1075", 664], ["1075", 425], ["0", 403], ["0", 340], ["0", 317]] as const) {
      expect(second.filter(({ str, transform: [, , , , x, y] }) =>
        str === value && x >= 420 && x <= 557 && y >= bottom && y < bottom + 20)).toHaveLength(1);
    }
    expect(first.some(({ str, transform }) => str.includes("12B") && transform[5] > 489 && transform[5] < 508)).toBe(true);
    expect(Object.keys(QUALIFIED_FILING_SCENARIOS)).toHaveLength(0);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("prints the late filing minimum only with current timing and confirmed separate payment", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const late = await preparedWorkspace("private-pa-resident-late", "1074.50", true);
  const oldPlan = await preparedWorkspace("private-pa-resident-old-plan");
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...oldPlan, observedThrough: late.observedThrough })).rejects.toThrow(/planned filing date|current filing date/i);
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...oldPlan, observedThrough: "2026-04-11" })).rejects.toThrow(/observation date/i);
    await expect(prepareSavedPennsylvaniaW2PaperPacket(late)).rejects.toThrow(/confirm.*payment/i);
    const packet = await prepareSavedPennsylvaniaW2PaperPacket({ ...late, paper: { ...late.paper, payment: "mypath" } });
    expect(packet.lines).toMatchObject({ "12": "1075", "13": "1075", "27": "5", "27-code": "L", "28": "5" });
    expect(packet.payment).toEqual({ kind: "mypath", amountDue: "5" });
    expect(packet.wageStatement).toEqual(late.contents);
    const [second] = await printedRows(packet.pa40, [2]);
    expect(second.filter(({ str }) => str === "5").length).toBeGreaterThanOrEqual(2);
    expect(second.some(({ str }) => str === "L")).toBe(true);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(late.workspace.id);
    await deleteCachedWorkspaceDocumentFiles(oldPlan.workspace.id);
  }
});

it("holds missing conflicting and replaced private Pennsylvania paper sources", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-resident-hold");
  const differentPrinted = await preparedWorkspace("private-pa-resident-different-cents", "1074.51");
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...prepared, paper: { ...prepared.paper, daytimeTelephone: "" } })).rejects.toThrow(/telephone|phone/i);
    await expect(prepareSavedPennsylvaniaW2PaperPacket(differentPrinted)).rejects.toThrow(/withhold|W-2|printed/i);
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...prepared, template: prepared.contents })).rejects.toThrow(/revision|source|template/i);
    await cacheWorkspaceDocumentFiles(prepared.workspace.id, [{ documentId: prepared.documentId, file: (await originalW2("1074.49")).file }]);
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(/changed|replaced/i);
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(/restore|missing/i);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
    await deleteCachedWorkspaceDocumentFiles(differentPrinted.workspace.id);
  }
});

it("requires employer and employee address blocks on the W-2 attachment", async () => {
  const { inspectPennsylvaniaW2PaperOriginal } = await import("@/lib/uploaded-document-detection");
  expect(await inspectPennsylvaniaW2PaperOriginal((await originalW2("1074.50", false)).file)).toBeNull();
  expect(await inspectPennsylvaniaW2PaperOriginal((await originalW2("1074.50", true, "36000.00")).file)).toBeNull();
});

it("accepts normally formatted guided W-2 and payroll money and rejects malformed originals", () => {
  const { input } = paOrdinaryReturnFixture("resident");
  const w2 = input.w2s[0];
  const row = { printedRow: 1, sourceReference: "Employee Copy B state row", state: "PA",
    employerStateIDStatus: "reported", employerStateID: stateId, wages: "50,000.00", withheld: "1,539.00" };
  const draft = {
    sourceTaxYear: 2025, sourceReference: "Original W-2", owner: { accountHolder: "primary" },
    sourceFactsConfirmed: false, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
    stateReporting: "single", localReporting: "none", legacyScalarProjection: "first_entered_rows", stateRows: [row], localRows: [],
  };
  expect(w2.stateWages).toBe("50000");
  expect(confirmGuidedW2StateLocalSources(input, 0, draft).stateRows[0]).toMatchObject({ wages: "50000.00", withheld: "1539.00" });
  expect(() => confirmGuidedW2StateLocalSources(input, 0, { ...draft, stateRows: [{ ...row, wages: "50,00.00" }] })).toThrow();

  const residence = input.paResidencySources;
  const payroll = residence.wages[0].payroll[0];
  Object.assign(payroll, { grossCompensation: "50,000.00", outsidePAServicesCompensation: "50,000.00" });
  const retained = confirmGuidedPAResidencySources(input, residence);
  expect(retained.wages[0].payroll[0]).toMatchObject({ grossCompensation: "50000.00", outsidePAServicesCompensation: "50000.00" });
  for (const invalid of ["", "5,0000.00"]) {
    payroll.grossCompensation = invalid;
    expect(() => confirmGuidedPAResidencySources(input, residence)).toThrow();
  }
});

// Adversarial review items 2 and 7. PA-40 IN 2025 page 10: line 1a comes from Box 16; the local Boxes 18-20 and the
// FICA Boxes 3-6 do not change it, and the W-2 RW is needed only when Box 5 exceeds Box 16. Same resident W-2 as above:
// 35,000 x 3.07% = 1,074.50 -> 1,075; withholding 1,074.50 -> 1,075; line 28 0. The local row must match the confirmed
// local row exactly (the PA local EIT return reads the same row).
it.each([
  ["a Harrisburg local EIT row in Boxes 18-20", { local: { wages: "35000.00", withheld: "700.00", name: "HARRISBURG" } }],
  ["blank Boxes 3 to 6 for a FICA-exempt employee", { ficaExempt: true }],
] as const)("prints the resident PA-40 from a W-2 with %s", async (_name, variant) => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace(`private-pa-variant-${Object.keys(variant)[0]}`, "1074.50", false, variant);
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toMatchObject({ "1a": "35000", "9": "35000", "12": "1075", "13": "1075", "24": "1075", "28": "0", "29": "0" });
    expect(packet.wageStatements).toEqual([prepared.contents]);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Spec: state/pa-ordinary-w2-private-paper.yaml#paper-ignores-local-eit-draft. The PA-40 never reads the local records
// (pa-local-eit-final-return.yaml#guided-interview), so the Harrisburg W-2's PA-40 packet (1a 35000, 12 1075, 13 1075, 28 0)
// is byte-identical with no local draft, an unfinished one (only a source reference) and a confirmed Harrisburg City
// (220401, 2%) return: Box 18 35,000.00 x 2% = 700.00 = Box 19.
it("prints the identical PA-40 packet with no, an unfinished or a confirmed local EIT draft", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-local-draft", "1074.50", false, { local: { wages: "35000.00", withheld: "700.00", name: "220401" } });
  try {
    const stateData = needed(prepared.state.sectionData["state-return"]);
    const withLocal = (paLocalEITSources: unknown) => ({ ...prepared, state: { ...prepared.state,
      sectionData: { ...prepared.state.sectionData, "state-return": { ...stateData, paLocalEITSources } } } } as typeof prepared);
    const unfinished = { ...emptyGuidedPALocalEITDraft(2025), sourceReference: "Fictional local records" };
    const input = buildGuidedStateOriginals(TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(prepared.state))), prepared.state);
    const draft = emptyGuidedPALocalEITDraft(2025);
    Object.assign(draft, { sourceReference: "Fictional complete local records", overpaymentDisposition: "refund", timing: { kind: "expected", date: "2026-04-15" } });
    draft.residence = { sourceReference: "Fictional residence calendar", periods: [{ from: "2025-01-01", through: "2025-12-31", psdCode: "220401",
      municipalityName: "HARRISBURG CITY", addressSourceReference: "Fictional lease" }] };
    draft.income = { sourceReference: "Fictional income scope", ordinaryW2CompensationOnlyConfirmed: true, noUnreimbursedEmployeeExpensesConfirmed: true,
      noOtherEarnedIncomeConfirmed: true, noNetProfitsOrLossesConfirmed: true, noOutOfStateOrAct172CreditConfirmed: true };
    draft.w2LocalRows = guidedPALocalEITRowsFromW2s(input).map(row => ({ ...row, classification: "act32_eit", workPsdCode: "220401", sourceReference: "Fictional work-site letter" }));
    draft.payments = { sourceReference: "Fictional collector account", allPaymentsIncludedConfirmed: true, estimatedPayments: [], priorYearCredits: [] };
    const confirmed = confirmGuidedPALocalEITSources(input, draft);
    const [none, ...withDrafts] = await atOneInstant(async () => [await prepareSavedPennsylvaniaW2PaperPacket(prepared),
      await prepareSavedPennsylvaniaW2PaperPacket(withLocal(unfinished)), await prepareSavedPennsylvaniaW2PaperPacket(withLocal(confirmed))]);
    expect(none?.lines).toMatchObject({ "1a": "35000", "12": "1075", "13": "1075", "28": "0" });
    for (const packet of withDrafts) expect(packet).toEqual(none);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("holds a W-2 whose printed local row differs from the confirmed local row", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-local-mismatch", "1074.50", false, {
    local: { wages: "35000.00", withheld: "700.00", name: "HARRISBURG" }, printedLocal: { wages: "35000.00", withheld: "701.00", name: "HARRISBURG" } });
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow("The printed W-2 state wages and withholding must match the confirmed Pennsylvania row exactly.");
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});


// Main's employer HSA federal step (Form 8889): code W 900.35 is excluded from federal wages by IRC 106(d) and from PA
// compensation by 72 P.S. 7303(a.6) (PIT Bulletin 2006-05 p.1), so Box 1 = Box 16 = 35,000.00 stays the compensation:
// 35,000 x 3.07% = 1,074.50 -> 1,075; withheld 1,075; nothing due. Nothing else is attached (no Schedule O: no personal deposit).
it("prints the resident PA-40 from main's employer HSA return with code W left out of PA compensation", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-employer-hsa", "1074.50", false, { hsa: "900.35" });
  try {
    expect(readGuidedFederalOrdinaryPaperSources(prepared.state)).toBeNull();
    expect(prepareGuidedEmployerHsaReturn(prepared.state)?.sources.employerHsa.employerW2Contributions).toBe("900.35");
    expect(buildTaxInputFromGuidedData(prepared.state)?.form8889ByOwner?.primary?.employerContributions).toBe("900.35");
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toEqual({ "1a": "35000", "1c": "35000", "9": "35000", "11": "35000",
      "12": "1075", "13": "1075", "24": "1075", "25": "0", "28": "0", "29": "0" });
    expect(packet.wageStatement).toEqual(prepared.contents);
    expect((await PDFDocument.load(packet.pa40)).getPageCount()).toBe(2);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("includes the federal overtime premium in the reopened resident PA-40 compensation", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-overtime", "1074.50", false, { overtimePremium: "1000" });
  try {
    const federal = await prepareSavedOvertimePaperPacket({ ...prepared, template: await readFile("forms/blank/2025/f1040.pdf"),
      schedule1ATemplate: await readFile("forms/blank/2025/f1040s1a.pdf"),
      refundElection: { taxYear: 2025, refundAmount: "45", accountType: "checking",
        routingNumber: "021000021", accountNumber: "0001234500", confirmed: true } });
    const [federalPage] = await printedRows(federal.form1040, [2]);
    expect(printed1040Amount(federalPage, "16")).toBe("1955");
    expect(printed1040Amount(federalPage, "35a")).toBe("45");
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toMatchObject({ "1a": "35000", "1c": "35000", "9": "35000", "11": "35000",
      "12": "1075", "13": "1075", "28": "0" });
    expect(Buffer.compare(packet.wageStatement, prepared.contents)).toBe(0);
    const [front] = await printedRows(packet.pa40, [1]);
    for (const bottom of [360, 318, 144, 101]) {
      expect(front.filter(({ str, transform: [, , , , x, y] }) =>
        str === "35000" && x >= 420 && x <= 555 && y >= bottom && y < bottom + 20)).toHaveLength(1);
    }
    prepared.state.federalOrdinaryPaperDraft!.overtimePayroll!.qualifiedPremium = "1010";
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(/confirm|original/i);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("prints a late refund after applying the five-dollar filing penalty to withholding", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  for (const [refund, credit] of [["120", "0"], ["80", "40"]]) {
    const input = await preparedWorkspace("late-refund-" + refund, "1200.00", true, {
      lateRefund: { withheld: "1200.00", refund, credit },
    });
    try {
      const packet = await prepareSavedPennsylvaniaW2PaperPacket(input);
      expect(packet.lines).toMatchObject({ "12": "1075", "13": "1200", "24": "1200", "27": "5", "27-code": "L", "28": "0", "29": "120", "30": refund });
      if (credit === "0") expect(packet.lines["31"]).toBeUndefined();
      else expect(packet.lines["31"]).toBe(credit);
      expect(packet.payment).toEqual({ kind: "none", amountDue: "0" });
      expect(packet.wageStatement).toEqual(input.contents);
      await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...input, paper: { ...input.paper, payment: "mypath" } })).rejects.toThrow(/payment/i);
    } finally { await deleteCachedWorkspaceDocumentFiles(input.workspace.id); }
  }
});
