/** Spec: spec/state/oh-ordinary-w2-private-paper.yaml. Fictional 2025 Copy 2. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { ohioPrivateW2Guided } from "../../fixtures/oh-private-w2-guided";
import { expect, it } from "vitest";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { required } from "../../fixtures/guided-oh-resident-credit-complete";
import { printedRows } from "../../pdf/printed-page-text";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { confirmGuidedOhioPaymentFacts } from "@/lib/guided-ohio-payment-facts";
import { confirmGuidedOhioReturnHeaderSources } from "@/lib/guided-ohio-return-header-sources";
import { TaxYearInputSchema } from "@/models/inputs";
import { confirmCurrentOhioWorkspaceOriginals } from "../../fixtures/oh-workspace-actual-originals";
import { ohioId, paId, reciprocalW2 } from "../../fixtures/pa-oh-reciprocal-paper";

const copy2 = { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333", employerEin: "90-7000612",
  ohioEmployerID: "071004129", wages: "35000.00", federalWithheld: "2000.00", stateWages: "35000.00", stateWithheld: "600.00",
  street: "PO Box 761", apartment: "", city: "Columbus", state: "OH", zip: "43216", telephone: "6145550174", confirmed: true };

async function savedResidentInputs(state: ReturnType<typeof ohioPrivateW2Guided>, withholding = copy2.stateWithheld) {
  const reopened = required(parseGuidedFlowState(JSON.stringify(state)));
  const workspace = createWorkspaceRecord("ohio-reopened");
  workspace.returnSummary.targetTaxYear = 2025;
  return { state: reopened, workspace, observedThrough: "2026-04-01", cacheWorkspaceId: null,
    template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"),
    paper: { ...copy2, stateWithheld: withholding } };
}

it("prints the Ohio refund from a reopened interview with separate physical Copy 2", async () => {
  const args = await savedResidentInputs(ohioPrivateW2Guided());
  const result = await prepareSavedOhioW2PaperPacket(args);
  expect(result.refund).toBe("78");
  const pages = await printedRows(result.packet, [1, 2, 3, 4]);
  for (const page of pages) expect(page.map(item => item.str).join("").replaceAll(/\s/gu, "")).toContain("111223333");
  expect(pages[0].map(item => item.str).join("")).toContain("JORDAN");
  expect(JSON.stringify(args.state)).not.toContain("PO Box 761");
  expect(JSON.stringify(args.state)).not.toContain("6145550174");
  delete args.state.sectionData["state-return"]?.ohioReturnHeaderSources;
  await expect(prepareSavedOhioW2PaperPacket(args)).rejects.toThrow(/Ohio|source/iu);
});

it.each(["521", "522", "523"])("prepares the resident return without remittance for %s withholding", async (withholding) => {
  const args = await savedResidentInputs(ohioPrivateW2Guided(undefined, withholding), withholding);
  const settled = await prepareSavedOhioW2PaperPacket(args);
  expect([settled.amountDue, settled.refund, settled.pageCount]).toEqual(["0", "0", 4]);
});

it("prints the Ohio refund after reopening with the late filing date", async () => {
  const december = "2026-12-02";
  const timely = await savedResidentInputs(ohioPrivateW2Guided());
  await expect(prepareSavedOhioW2PaperPacket({ ...timely, observedThrough: december })).rejects.toThrow(/filing date/i);
  const late = await savedResidentInputs(ohioPrivateW2Guided({ asOfDate: december, expectedDate: december }));
  const latePacket = await prepareSavedOhioW2PaperPacket({ ...late, observedThrough: december });
  expect(latePacket.refund).toBe("78");
  expect((await printedRows(latePacket.packet, [2]))[0].some(item => item.str === "78")).toBe(true);
});

it("uses the full federal AGI for an Ohio worker with qualified overtime", async () => {
  const state = required(parseGuidedFlowState(JSON.stringify(ohioPrivateW2Guided(undefined, "600", "1000"))));
  const workspace = createWorkspaceRecord("oh-overtime");
  workspace.returnSummary.targetTaxYear = 2025;
  const args = { state, workspace, observedThrough: "2026-04-01", cacheWorkspaceId: null,
    template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"),
    paper: copy2 };
  const packet = await prepareSavedOhioW2PaperPacket(args);
  expect([packet.pageCount, packet.refund]).toEqual([4, "78"]);
  const [first, second] = await printedRows(packet.packet, [1, 2]);
  expect(first.some(item => item.str.replaceAll(",", "") === "35000")).toBe(true);
  expect(second.some(item => item.str === "522")).toBe(true);
  expect(second.some(item => item.str === "78")).toBe(true);
  state.federalOrdinaryPaperDraft!.overtimePayroll!.qualifiedPremium = "1200";
  await expect(prepareSavedOhioW2PaperPacket(args)).rejects.toThrow(/confirm/i);
});

it("checks the preceding payroll records when an overtime worker claims a late Ohio refund", async () => {
  const day = "2026-12-03";
  const state = ohioPrivateW2Guided({ asOfDate: day, expectedDate: day }, "600", "1000");
  const workspace = createWorkspaceRecord("oh-late-overtime");
  workspace.returnSummary.targetTaxYear = 2025;
  const args = { state, workspace, observedThrough: day, cacheWorkspaceId: null,
    template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), paper: copy2 };
  expect((await prepareSavedOhioW2PaperPacket(args)).refund).toBe("78");
  state.sectionData["additional-deductions"]!.schedule1A!.overtime![0]!.qualifiedPremium = "1000.01";
  await expect(prepareSavedOhioW2PaperPacket(args)).rejects.toThrow(/confirm/iu);
});

it.each([
  { overrides: {}, error: null },
  { overrides: { dependentCareBenefits: "1200.00" }, error: /Box 10/ },
  { overrides: { medicareWithheld: "552.50" }, error: /Box 6/ },
  { overrides: { employeeSsn: "222-33-4444" }, error: /employee|SSN/ },
])("rechecks the employee and benefit boxes of the saved original before printing Ohio", async ({ overrides, error }) => {
  const state = ohioPrivateW2Guided();
  const bytes = await ordinaryW2CopyB(2025, { employerEin: copy2.employerEin, wages: copy2.wages, federalWithheld: copy2.federalWithheld,
    socialSecurityWages: "35000.00", socialSecurityWithheld: "2170.00", medicareWages: "35000.00", medicareWithheld: "507.50", ...overrides });
  const file = new File([bytes], "employee-copy-b.pdf", { type: "application/pdf" });
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("ohio-saved-original"), await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear = 2025;
  const documentId = required(workspace.documents[0]).id;
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  try {
    const proof = { documentId, sha256: createHash("sha256").update(bytes).digest("hex") };
    const original = { ...required(state.federalOrdinaryPaperDraft), copyBDelivery: "uploaded-original" as const,
      copyBDocumentId: documentId, sourceReference: "workspace-copy-b:" + documentId };
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, original, proof);
    const reopened = required(parseGuidedFlowState(JSON.stringify(state)));
    const input = { state: reopened, workspace, cacheWorkspaceId: workspace.id, paper: copy2,
      observedThrough: "2026-04-01", template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf") };
    if (error) await expect(prepareSavedOhioW2PaperPacket(input)).rejects.toThrow(error);
    else {
      await expect(prepareSavedOhioW2PaperPacket(input)).resolves.toMatchObject({ pageCount: 4, refund: "78" });
      await deleteCachedWorkspaceDocumentFiles(workspace.id);
      await expect(prepareSavedOhioW2PaperPacket(input)).rejects.toThrow(/Restore the original/);
    }
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
  }
});

it.each([false, true])("checks both state rows on the Ohio resident's saved reciprocal W-2", async (paFirst) => {
  const observed = "2026-12-03";
  const state = ohioPrivateW2Guided();
  const data = required(state.sectionData["state-return"]);
  const header = required(data.ohioReturnHeaderSources);
  const entry = required(state.sectionData["income-w2"]?.entries[0]);
  const ohio = { ...required(entry.stateLocalSources?.stateRows[0]), employerStateID: ohioId };
  const pennsylvania = { ...ohio, state: "PA", employerStateID: paId, withheld: "1074.50" };
  const rows = paFirst ? [pennsylvania, ohio] : [ohio, pennsylvania];
  const first = required(rows[0]);
  Object.assign(entry, { employerEin: "12-3456789", stateTaxReporting: "multiple", state: first.state,
    stateWages: first.wages, stateWithheld: first.withheld });
  function confirmOriginals(paWithheld: string) {
    entry.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), 0,
      { ...required(entry.stateLocalSources), stateReporting: "multiple", stateRows: rows.map((row, index) => ({
        ...row, printedRow: index === 0 ? 1 : 2, sourceReference: row.state + " printed original",
        withheld: row.state === "PA" ? paWithheld : row.withheld,
      })) });
    confirmCurrentOhioWorkspaceOriginals(state);
    const federal = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
    data.ohioPayments = confirmGuidedOhioPaymentFacts(federal, { ...required(data.ohioPayments),
      currentTiming: { kind: "expected", asOfDate: observed, expectedDate: observed } });
    data.ohioReturnHeaderSources = confirmGuidedOhioReturnHeaderSources(federal, header, data.ohioResidency, data.ohioPayments);
  }
  const { file, contents } = await reciprocalW2("600.00", paFirst);
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("reopened-multistate-ohio"), await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear = 2025;
  const documentId = required(workspace.documents[0]).id;
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  try {
    function reopen(paWithheld: string) {
      if (paFirst) entry.stateWithheld = paWithheld;
      confirmOriginals(paWithheld);
      state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
        ...required(state.federalOrdinaryPaperDraft), copyBDelivery: "uploaded-original",
        copyBDocumentId: documentId, sourceReference: "workspace-copy-b:" + documentId,
      }, { documentId, sha256: createHash("sha256").update(contents).digest("hex") });
      return required(parseGuidedFlowState(JSON.stringify(state)));
    }
    const args = { workspace, cacheWorkspaceId: workspace.id, paper: { ...copy2, employerEin: "12-3456789", ohioEmployerID: ohioId },
      observedThrough: observed, template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf") };
    await expect(prepareSavedOhioW2PaperPacket({ ...args, state: reopen("1074.50") })).resolves.toMatchObject({ pageCount: 4, refund: "78" });
    await expect(prepareSavedOhioW2PaperPacket({ ...args, state: reopen("1074.51") })).rejects.toThrow(/both printed state rows/i);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
  }
});
