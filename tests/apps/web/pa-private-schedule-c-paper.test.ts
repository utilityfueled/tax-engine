/** Spec: spec/state/pa-ordinary-w2-private-paper.yaml (schedule-c-held). */
import { expect, it } from "vitest";
import { canCollectGuidedFederalOrdinaryPaperSources, confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalSideBusinessReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { emptyNecEntry, emptyScheduleCExpenses, type SelfEmploymentSectionData } from "@/lib/guided-interview-flow";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { completeBusinessSection, completeNecSource, startCompleteInterview } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { blankTemplate, drawOriginalW2, needed, paperPrint, saveAndReopen, type FictionalW2 } from "./pa-private-paper-sources";

const w2: FictionalW2 = { employer: "Synthetic Keystone Employer", ein: "12-3456789", employerAddress: "100 Payroll Ave, Harrisburg PA 17101",
  box1: "24000.00", box2: "1500.00", box4: "1488.00", box6: "348.00", state: "PA", stateId: "00000001", box16: "24000.00", box17: "736.80",
  street: "41 Fictional Market Street", cityLine: "Harrisburg PA 17101" };

const pennsylvaniaHold = "This Pennsylvania packet does not yet print PA-40 Line 4 or PA Schedule C for the confirmed federal Schedule C business. Prepare the Pennsylvania return another way.";

async function pennsylvaniaPacket(state: Parameters<typeof saveAndReopen>[1], name: string) {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const { file } = await drawOriginalW2(w2, `Fictional-${name}-2025-W-2.pdf`);
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(`private-pa-${name}`), await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear = 2025;
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: needed(workspace.documents[0]).id, file }]);
  return { workspace, run: async () => prepareSavedPennsylvaniaW2PaperPacket({ state: saveAndReopen(workspace.id, state), workspace, cacheWorkspaceId: workspace.id,
    template: await blankTemplate("pa-40"), paper: { ...paperPrint, payment: "none" }, observedThrough: "2026-04-10" }) };
}

// A Schedule C business with no W-2 is still outside the identified federal paper step.
it("holds the Schedule C only Pennsylvania paper return at the identified federal paper step", async () => {
  const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["self-employment"], lifeEvents: [], stateCode: "PA" }, 2025);
  state.sectionData["income-self-employment"] = { ...structuredClone(completeBusinessSection), necEntries: [{ ...completeNecSource,
    sourceTaxYear: "2025", payerName: "Synthetic Allegheny Studio", nonemployeeCompensation: "52000.00" }],
    expenses: { ...completeBusinessSection.expenses, meals: "640.00", supplies: "1250.40" } };
  expect(canCollectGuidedFederalOrdinaryPaperSources(state)).toBe(false);
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(2025)))
    .toThrow("This paper source check supports a single filer with one ordinary W-2.");
  const { workspace, run } = await pennsylvaniaPacket(state, "schedule-c-only");
  try {
    await expect(run()).rejects.toThrow(/Confirm the 2025 taxpayer, original W-2 and Pennsylvania return/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
  }
}, 30_000);

// Main's identified federal step admits a single filer's W-2 with one cash design business (1099-NEC $6,000, supplies
// $1,000, Schedule C, SE and Form 8995). The PA side of that return (PA-40 Line 4, PA Schedule C) is not printed yet, so
// the PA packet holds with that reason rather than asking for the W-2 again.
it("holds the Pennsylvania paper return for a confirmed federal W-2 and Schedule C business with the PA Schedule C reason", async () => {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "PA";
  state.segmentation.incomeTypes.push("self-employment");
  needed(state.sectionData["income-w2"]?.entries[0]).federalWithheld = "3000";
  state.sectionData["income-self-employment"] = {
    necEntries: [{ ...emptyNecEntry, sourceTaxYear: "2025", payerName: "Synthetic design client", payerTin: "98-7623100",
      accountHolder: "primary", nonemployeeCompensation: "6000", federalWithheld: "0", stateTaxReporting: "none" }],
    manualGrossReceipts: "0", expenses: { ...Object.fromEntries(Object.keys(emptyScheduleCExpenses).map(k => [k, "0"])), supplies: "1000" },
    businessFacts: { accountHolder: "primary", activityDescription: "Graphic design", businessCode: "541430", accountingMethod: "cash", singleBusinessConfirmed: true,
      incomeReconciled: true, expensesReconciled: true, returnsAndAllowances: "0", costOfGoodsSold: "0", otherIncome: "0", contractLabor: "0", depreciation: "0",
      legalAndProfessional: "0", w2WagesPaid: "0", ubiaQualifiedProperty: "0", isSST: false, allInvestmentAtRisk: true, priorYearUnallowedLoss: "0", additionalWorksheetRequired: false },
    qbiMateriallyParticipated: true,
  } as SelfEmploymentSectionData;
  expect(canCollectGuidedFederalOrdinaryPaperSources(state)).toBe(true);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...ordinaryW2PaperFacts(2025), ordinaryReturnConfirmed: null, sideBusiness: {
    necReference: "Original design client 1099-NEC", recipientSsn: "111-22-3333", ledgerReference: "Business receipts and expense ledger",
    supplyDate: "2025-02-12", suppliesReference: "Paper and ink receipt", suppliesPaid: "1000", receiptsReconciled: true, otherItemsExcluded: true,
    businessAtHomeAddress: true, existingBusiness: true, no1099Payments: true, noTradeNameOrEin: true, qualifiedDomesticBusiness: true } });
  expect(prepareGuidedFederalSideBusinessReturn(state)).not.toBeNull();
  const { workspace, run } = await pennsylvaniaPacket(state, "w2-schedule-c");
  try {
    await expect(run()).rejects.toThrow(pennsylvaniaHold);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
  }
}, 30_000);
