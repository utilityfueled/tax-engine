/**
 * Spec: spec/state/pa-ordinary-w2-private-paper.yaml (schedule-c-paper, schedule-c-held). Expected amounts were hand-derived
 * from the PA-40 C (03-26) and PA-40 IN 2025 instructions before product output.
 */
import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { canCollectGuidedFederalOrdinaryPaperSources, confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalSideBusinessReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { emptyNecEntry, emptyScheduleCExpenses, type GuidedFlowState, type SelfEmploymentSectionData } from "@/lib/guided-interview-flow";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { rehearsalBlankFile } from "@/lib/private-paper-rehearsal";
import { TaxYearInputSchema, type TaxYearInput } from "@/models/inputs.js";
import { QUALIFIED_FILING_SCENARIOS } from "@/pdf/filing-registry.js";
import { completeBusinessSection, completeNecSource, startCompleteInterview } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { fictionalBusinessSources } from "../../fixtures/pa-ordinary-business-sources";
import { paOrdinaryReturnFixture } from "../../fixtures/pa-ordinary-return";
import { printedRows } from "../../pdf/printed-page-text";
import { blankTemplate, drawOriginalW2, enterGuidedW2, needed, page1Line, page2Line, paperPrint, printedAt, saveAndReopen, atOneInstant, withUnfinishedLocalEITDraft, type FictionalW2 } from "./pa-private-paper-sources";

const reading = { street: "418 Fictional Penn St", city: "Reading", state: "PA", zip: "19601" };
const w2: FictionalW2 = { employer: "Synthetic Nittany Instruments", ein: "25-0000111", employerAddress: "1 Fictional Research Dr, Reading PA 19601",
  box1: "58936.00", box2: "5200.00", box4: "3654.03", box6: "854.57", state: "PA", stateId: "00000111", box16: "58936.00", box17: "1809.34",
  street: reading.street, cityLine: "Reading PA 19601" };

/** Main's admitted federal cohort: one 1099-NEC for a cash graphic design business run from home, supplies its only cost. */
function enterBusiness(state: GuidedFlowState, receipts: string, supplies: string) {
  state.sectionData["income-self-employment"] = {
    necEntries: [{ ...emptyNecEntry, sourceTaxYear: "2025", payerName: "Synthetic design client", payerTin: "98-7623100",
      accountHolder: "primary", nonemployeeCompensation: receipts, federalWithheld: "0", stateTaxReporting: "none" }],
    manualGrossReceipts: "0", expenses: { ...Object.fromEntries(Object.keys(emptyScheduleCExpenses).map(k => [k, "0"])), supplies },
    businessFacts: { accountHolder: "primary", activityDescription: "Graphic design", businessCode: "541430", accountingMethod: "cash", singleBusinessConfirmed: true,
      incomeReconciled: true, expensesReconciled: true, returnsAndAllowances: "0", costOfGoodsSold: "0", otherIncome: "0", contractLabor: "0", depreciation: "0",
      legalAndProfessional: "0", w2WagesPaid: "0", ubiaQualifiedProperty: "0", isSST: false, allInvestmentAtRisk: true, priorYearUnallowedLoss: "0", additionalWorksheetRequired: false },
    qbiMateriallyParticipated: true,
  } as SelfEmploymentSectionData;
}

/** The PA cash-books packet for the same business: one PA home location, the NEC receipt and one supplies receipt. */
function paBusinessPacket(input: TaxYearInput, receipts: string, supplies: string) {
  const packet = fictionalBusinessSources(input);
  packet.businessIdentity = { ...packet.businessIdentity, name: "Jordan Example", activity: "Graphic design" };
  packet.allocation.locations = [{ ...needed(packet.allocation.locations.find(row => row.state === "PA")), address: `${reading.street}, Reading PA 19601`,
    sourceReference: "Fictional home office business records" }];
  packet.incomeReceipts = [{ ...needed(packet.incomeReceipts[0]), receiptId: "client", locationId: "PA-center", amount: receipts,
    receivedOn: "2025-09-30", serviceFrom: "2025-09-01", serviceThrough: "2025-09-30", invoiceDate: "2025-09-30" }];
  const supplyRow = needed(packet.expenseReceipts.find(row => row.category === "supplies"));
  packet.expenseReceipts = [{ ...supplyRow, paidOn: "2025-02-12", benefitFrom: "2025-02-01", benefitThrough: "2025-02-28", amountPaid: supplies, businessAmount: supplies }];
  for (const [category, record] of Object.entries(packet.expenseCategories)) record.status = category === "supplies" ? "receipts" : "known_none";
  return packet;
}

async function preparedBusiness(c: { receipts: string; supplies: string; due: string }) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "PA";
  state.segmentation.incomeTypes.push("self-employment");
  const person = needed(state.sectionData["personal-info"]);
  Object.assign(person, { addressLine1: reading.street, addressLine2: "", city: reading.city, state: reading.state, zip: reading.zip });
  enterGuidedW2(state, 0, w2);
  enterBusiness(state, c.receipts, c.supplies);
  const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  const f = paOrdinaryReturnFixture("resident", 2025);
  const residency = f.input.paResidencySources;
  Object.assign(residency.residency, { schoolDistrictCode: "06700", schoolDistrictName: "Reading" });
  residency.wages = [{ ...needed(residency.wages[0]), payroll: [{ sourceReference: "Fictional payroll register", paidOn: "2025-12-31",
    serviceFrom: "2025-01-01", serviceThrough: "2025-12-31", grossCompensation: w2.box1, paServicesCompensation: w2.box16, outsidePAServicesCompensation: "0" }] }];
  residency.interest = [];
  Object.assign(residency, { businesses: [paBusinessPacket(base, c.receipts, c.supplies)] });
  f.facts.timing.asOfDate = "2026-04-10";
  f.facts.timing.remainingTaxPayment = { status: "expected_payment", date: "2026-04-15", amountAppliedToTax: c.due, sourceReference: "Fictional planned myPATH payment" };
  const paResidencySources = confirmGuidedPAResidencySources(base, residency);
  const current = { ...base, paResidencySources };
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(current, f.facts, person);
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(current, {
    ...f.sources, otherStateTaxes: { ...f.sources.otherStateTaxes, status: "none_paid", jurisdictions: [] } }, paOrdinaryReturnFacts);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paResidencySources, paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
  const { contents, file } = await drawOriginalW2(w2, "Fictional-business-2025-W-2.pdf");
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("private-pa-schedule-c"), await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear = 2025;
  const { id: documentId } = needed(workspace.documents[0]);
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  expect(canCollectGuidedFederalOrdinaryPaperSources(state)).toBe(true);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...ordinaryW2PaperFacts(2025), occupation: "Technician", copyBDelivery: "uploaded-original", copyBDocumentId: documentId,
    ordinaryReturnConfirmed: null, sideBusiness: { necReference: "Original design client 1099-NEC", recipientSsn: "111-22-3333",
      ledgerReference: "Business receipts and expense ledger", supplyDate: "2025-02-12", suppliesReference: "Paper and ink receipt", suppliesPaid: c.supplies,
      receiptsReconciled: true, otherItemsExcluded: true, businessAtHomeAddress: true, existingBusiness: true, no1099Payments: true, noTradeNameOrEin: true,
      qualifiedDomesticBusiness: true } }, { documentId, sha256: bytesToHex(sha256(contents)) });
  expect(prepareGuidedFederalSideBusinessReturn(state)).not.toBeNull();
  return { workspace, state: saveAndReopen(workspace.id, state), contents, cacheWorkspaceId: workspace.id,
    template: await blankTemplate("pa-40"), scheduleCTemplate: await blankTemplate("pa-schedule-c"), observedThrough: "2026-04-10",
    paper: { ...paperPrint, payment: "mypath" as const } };
}

// PA-40 C (03-26) page 1: each line in whole dollars; Line 1c = 1a - 1b, 3 = 1c - 2, 5 = 3 + 4, 38 = sum of 6-37, 39 = 5 - 38
// (instructions, Line 39, PDF page 8). Receipts 6,250.40 -> 6,250; supplies 1,040.45 -> 1,040 (Line 28); 39 = 6,250 - 1,040 =
// 5,210. Pennsylvania has no self-employment tax or QBI deduction (instructions, Schedule SE, PDF page 3; the Taxes line, PDF
// page 7, bars the federal one-half SE tax deduction), so PA-40 Line 4 is the whole 5,210.
// PA-40: 1a 58,936; 4 5,210; 9 = 64,146; 64,146 x 3.07% = 1,969.2822 -> 1,969; 13 1,809.34 -> 1,809; 26 = 160.
const expected = {
  page1: { "1a": "58936", "1c": "58936", "4": "5210", "9": "64146", "11": "64146" },
  page2: { "12": "1969", "13": "1809", "24": "1809", "25": "0", "26": "160", "28": "160" },
  scheduleC: { "1a": "6250", "1c": "6250", "3": "6250", "5": "6250", "28": "1040", "38": "1040", "39": "5210" },
};
// Schedule C page 1 field rectangles (left x, bottom y) for the read-back.
const scheduleCAt = { "1a": [322, 503], "1c": [452, 478], "3": [452, 453], "5": [452, 422], "28": [453, 396], "38": [453, 127], "39": [454, 105] } as const;

it("prints the resident's PA-40 Line 4 and PA Schedule C for the W-2 and business confirmed at the federal Schedule C step", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedBusiness({ receipts: "6250.40", supplies: "1040.45", due: "160" });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toEqual({ ...expected.page1, ...expected.page2 });
    expect(packet.scheduleC).toEqual(expected.scheduleC);
    expect(packet.payment).toEqual({ kind: "mypath", amountDue: "160" });
    expect(packet.wageStatements).toEqual([prepared.contents]);
    // PA-40 IN 2025, Assembling Your PA-40: photocopies of Form(s) 1099-NEC go with the return.
    expect(packet.necPhotocopies).toEqual([{ payer: "SYNTHETIC DESIGN CLIENT", amount: "6250.40" }]);
    const saved = await PDFDocument.load(packet.pa40);
    expect(saved.getPageCount()).toBe(3);
    expect(saved.getForm().getFields()).toHaveLength(0);
    const [first, second, scheduleC] = await printedRows(packet.pa40, [1, 2, 3]);
    for (const [line, value] of Object.entries(expected.page1)) {
      const bottom = line === "4" ? 254 : page1Line[line as keyof typeof page1Line];
      expect(printedAt(first, value, 420, 555, bottom, bottom + 20), `PA-40 line ${line}`).toBe(1);
    }
    for (const [line, value] of Object.entries(expected.page2)) {
      const bottom = page2Line[line as keyof typeof page2Line];
      expect(printedAt(second, value, 420, 557, bottom, bottom + 20), `PA-40 line ${line}`).toBe(1);
    }
    for (const [line, value] of Object.entries(expected.scheduleC)) {
      const [left, bottom] = scheduleCAt[line as keyof typeof scheduleCAt];
      expect(printedAt(scheduleC, value, left, left + 106, bottom - 2, bottom + 16), `Schedule C line ${line}`).toBe(1);
    }
    const text = scheduleC.map(item => item.str).join(" ");
    for (const value of ["EXAMPLE, JORDAN A", "111223333", "GRAPHIC DESIGN", "SERVICES", "541430", "418 FICTIONAL PENN ST", "READING, PA 19601", "25"]) {
      expect(text).toContain(value);
    }
    expect(text).not.toMatch(/REVIEW|NOT FOR FILING/u);
    expect(Object.keys(QUALIFIED_FILING_SCENARIOS)).toHaveLength(0);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Spec: state/pa-ordinary-w2-private-paper.yaml#paper-ignores-local-eit-draft. An unfinished local EIT draft leaves the packet unchanged.
it("prints the identical Schedule C packet with an unfinished local EIT draft", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedBusiness({ receipts: "6250.40", supplies: "1040.45", due: "160" });
  try {
    const [none, unfinished] = await atOneInstant(async () => [await prepareSavedPennsylvaniaW2PaperPacket(prepared),
      await prepareSavedPennsylvaniaW2PaperPacket(withUnfinishedLocalEITDraft(prepared))]);
    expect(none.scheduleC).toEqual(expected.scheduleC);
    expect(unfinished).toEqual(none);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("holds the business return when the official PA Schedule C blank is missing", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const { scheduleCTemplate: _omitted, ...prepared } = await preparedBusiness({ receipts: "6250.40", supplies: "1040.45", due: "160" });
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow("This return requires PA Schedule C. Provide the official PA Schedule C to prepare these papers.");
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("serves the pinned PA Schedule C blank to the private paper panel for 2025 only", () => {
  expect(rehearsalBlankFile("2025", "pa-schedule-c")).toEqual(["2025", "pa-schedule-c.pdf"]);
  expect(rehearsalBlankFile("2026", "pa-schedule-c")).toBeNull();
});

// A Schedule C business with no W-2 is still outside the identified federal paper step.
it("holds the Schedule C only Pennsylvania paper return at the identified federal paper step", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["self-employment"], lifeEvents: [], stateCode: "PA" }, 2025);
  state.sectionData["income-self-employment"] = { ...structuredClone(completeBusinessSection), necEntries: [{ ...completeNecSource,
    sourceTaxYear: "2025", payerName: "Synthetic Allegheny Studio", nonemployeeCompensation: "52000.00" }],
    expenses: { ...completeBusinessSection.expenses, meals: "640.00", supplies: "1250.40" } };
  expect(canCollectGuidedFederalOrdinaryPaperSources(state)).toBe(false);
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(2025)))
    .toThrow("This paper source check supports a single filer with one ordinary W-2.");
  const { file } = await drawOriginalW2(w2, "Fictional-schedule-c-only-2025-W-2.pdf");
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("private-pa-schedule-c-only"), await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear = 2025;
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: needed(workspace.documents[0]).id, file }]);
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ state: saveAndReopen(workspace.id, state), workspace, cacheWorkspaceId: workspace.id,
      template: await blankTemplate("pa-40"), paper: { ...paperPrint, payment: "none" }, observedThrough: "2026-04-10" }))
      .rejects.toThrow(/Confirm the 2025 taxpayer, original W-2 and Pennsylvania return/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
  }
});

// PA-40 C instructions (03-26): PA allows 100 percent of actual meals, travel and entertainment (PDF page 4, "meals, travel,
// and entertainment expense deduction of 100 percent"; Travel and Entertainment, PDF page 7), where federal Schedule C allows
// 50 percent of meals. Receipts 6,250; supplies 1,040; meals 640.00 -> Line 31 640 (not 320); 38 = 1,680; 39 = 4,570. The
// federal identified step admits supplies only, so this PA difference is computed but not printed here.
it("computes 100 percent PA meals on Line 31 and holds that Schedule C at the paper step", async () => {
  const Decimal = (await import("decimal.js")).default;
  const { calculatePAScheduleC } = await import("@/engine/state/pa-schedule-c.js");
  const { fillPAScheduleCPaper } = await import("@/pdf/pa-schedule-c-paper.js");
  const schedule = calculatePAScheduleC({ taxYear: 2025, grossReceipts: new Decimal("6250.40"),
    expenses: { supplies: new Decimal("1040.45"), meals: new Decimal("640.00") } });
  expect([schedule.line31, schedule.line38, schedule.line39].map(v => v.toFixed())).toEqual(["640", "1680", "4570"]);
  await expect(fillPAScheduleCPaper({ template: await blankTemplate("pa-schedule-c"), name: "EXAMPLE, JORDAN A", ssn: "111223333", schedule,
    business: { activity: "GRAPHIC DESIGN", product: "SERVICES", street: "418 FICTIONAL PENN ST", cityStateZip: "READING, PA 19601", naics: "541430" } }))
    .rejects.toThrow("This PA Schedule C prints only gross receipts and supplies for a profitable cash service business.");
});
