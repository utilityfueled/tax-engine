/** Spec: spec/state/pa-ordinary-w2-private-paper.yaml (schedule-c-held). */
import { expect, it } from "vitest";
import { canCollectGuidedFederalOrdinaryPaperSources, confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { completeBusinessSection, completeNecSource, completeW2Entry, startCompleteInterview } from "../../guided-interview/complete-facts";
import { ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { blankTemplate, drawOriginalW2, needed, paperPrint, saveAndReopen, type FictionalW2 } from "./pa-private-paper-sources";

const w2: FictionalW2 = { employer: "Synthetic Keystone Employer", ein: "12-3456789", employerAddress: "100 Payroll Ave, Harrisburg PA 17101",
  box1: "24000.00", box2: "1500.00", box4: "1488.00", box6: "348.00", state: "PA", stateId: "00000001", box16: "24000.00", box17: "736.80",
  street: "41 Fictional Market Street", cityLine: "Harrisburg PA 17101" };

// A full-year resident sole proprietor with one fictional 1099-NEC (Box 1 $52,000.00) and 100 percent meals, with and
// without a W-2. The PA engine admits this business through its actual cash-books method (pa-ordinary-business-sources),
// but the identified federal paper step that binds the original Copy B to the saved interview admits only W-2 wages
// (and one bank statement), so the private PA-40 with PA Schedule C is never prepared.
const shapes = { "wage and Schedule C": ["w2-wages", "self-employment"], "Schedule C only": ["self-employment"] } as const;

it.each(Object.keys(shapes))("holds the %s Pennsylvania paper return at the identified federal paper step", async name => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const incomeTypes = shapes[name as keyof typeof shapes];
  const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [...incomeTypes], lifeEvents: [], stateCode: "PA" }, 2025);
  if (incomeTypes.includes("w2-wages" as never)) {
    state.sectionData["income-w2"] = { entries: [{ ...completeW2Entry, sourceTaxYear: "2025", wages: w2.box1, federalWithheld: w2.box2,
      socialSecurityWages: w2.box1, socialSecurityWithheld: w2.box4, medicareWages: w2.box1, medicareWithheld: w2.box6 }] };
  }
  state.sectionData["income-self-employment"] = { ...structuredClone(completeBusinessSection), necEntries: [{ ...completeNecSource,
    sourceTaxYear: "2025", payerName: "Synthetic Allegheny Studio", nonemployeeCompensation: "52000.00" }],
    expenses: { ...completeBusinessSection.expenses, meals: "640.00", supplies: "1250.40" } };
  expect(canCollectGuidedFederalOrdinaryPaperSources(state)).toBe(false);
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(2025)))
    .toThrow("This paper source check supports a single filer with one ordinary W-2.");
  const { file } = await drawOriginalW2(w2, "Fictional-schedule-c-2025-W-2.pdf");
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("private-pa-schedule-c"), await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear = 2025;
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: needed(workspace.documents[0]).id, file }]);
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ state: saveAndReopen(workspace.id, state), workspace, cacheWorkspaceId: workspace.id,
      template: await blankTemplate("pa-40"), paper: { ...paperPrint, payment: "none" }, observedThrough: "2026-04-10" }))
      .rejects.toThrow(/Confirm the 2025 taxpayer, original W-2 and Pennsylvania return/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
  }
}, 30_000);
