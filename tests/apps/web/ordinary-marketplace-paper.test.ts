import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { prepareOrdinaryMarketplacePacket } from "@/pdf/ordinary-w2-paper-1040";
import { printed1040Amount, printedRows, type PrintedItem } from "../../pdf/printed-page-text";
import { describe, expect, it } from "vitest";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { emptyCreditsData, parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { emptyPremiumTaxCreditFacts } from "@/lib/guided-premium-tax-credit-facts";
import { confirmGuidedFederalOrdinaryPaperDraft, inspectGuided2026MarketplaceOriginal, prepareGuidedMarketplaceReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { matchesMarketplaceStatement2026 } from "@/lib/federal-marketplace-statement-original";
import { workspaceMatchesOrdinaryW2Original } from "@/lib/ordinary-w2-workspace-original";
import { calculateOrdinaryMarketplaceReturn } from "@/engine/forms/form-1040-ordinary-w2-candidate";

function fixture(year:2025|2026,advance:string){
  const state=ordinaryW2Interview(year);
  const wage=state.sectionData["income-w2"]!.entries[0];
  Object.assign(wage,{wages:"30120",socialSecurityWages:"30120",socialSecurityWithheld:"1867.44",medicareWages:"30120",medicareWithheld:"436.74",federalWithheld:"1800"});
  const months=Array.from({length:12},(_,i)=>({month:String(i+1),enrolleePremium:"500",slcsp:"500",advancePremiumTaxCredit:advance}));
  state.sectionData.credits={...emptyCreditsData,premiumTaxCredit:{...emptyPremiumTaxCreditFacts,sourceTaxYear:String(year),sourceReference:"Fictional annual Marketplace and enrollment records",sourceFactsConfirmed:true,allPoliciesIncluded:true,
    taxFamilySize:"1", fplRegion:"contiguous",requiredFilingDependentsModifiedAGI:"0",householdFactsConfirmed:true,canBeClaimedAsDependent:false,belowPovertyException:"none",coverageFactsConfirmed:true,allocationRequired:false,alternativeMarriageCalculationElected:false,selfEmployedHealthInsuranceCoordinationRequired:false,qsehraAffected:false,lawfulPresenceReconciliationRequired:false,
    policies:[{taxYear:String(year),marketplace:year === 2026 ? "OH" : "Fictional Marketplace",policyNumber:"POLICY-1358",statementStatus:"original",monthlyPremiums:months}],
    monthlyReconciliation:months.map(m=>({...m,coverageEligible:true,incomeBasedSepEnrollment:false}))}};
  const draft={...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,marketplacePaper:{recipientName:"Jordan A Example",recipientSsn:"111-22-3333",policyNumber:"POLICY-1358",enrolleeName:"Jordan A Example",enrolleeSsn:"111-22-3333",annualPremium:"6000",annualBenchmark:"6000",annualAdvance:new Decimal(advance).times(12).toFixed(),confirmed:true}};
  return {state,draft};
}
describe.each(["420","500"])("monthly advance %s",advance=>{
  it("reconciles the original full-year policy with the worker and current wage return",()=>{
    const {state,draft}=fixture(2025,advance);
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const reopened=parseGuidedFlowState(JSON.stringify(state));expect(reopened).toBeTruthy();
    for(const current of [state,reopened!]){
      const input=prepareGuidedMarketplaceReturn(current);expect(input).toBeTruthy();
      const {form1040,credit}=calculateOrdinaryMarketplaceReturn(input!.sources,input!.workpaper,"2026-12-03");
      expect(credit.calculationMethod).toBe("annual");expect(credit.ptcAllowed.toFixed()).toBe("5398");
      expect(credit.expectedContribution.toFixed()).toBe("602");
      if(advance==="420")expect(form1040.lines).toMatchObject({"31":"358","33":"2158"});
      else expect(form1040.lines).toMatchObject({"17":"602","33":"1800"});
    }
  });
});

const official = (form: string) => readFile(new URL(`../../../forms/blank/2025/${form}.pdf`, import.meta.url));
const observedThrough = "2026-12-03";

function printedAmountAt(items: PrintedItem[], y: number, x: number) {
  return items.filter(({str, transform}) => transform[4] >= x && transform[4] < x + 72 && Math.abs(transform[5] - y) < 4 && /^(?:[0-9,.]+)$/u.test(str.trim()))
    .map(({str}) => str.trim().replaceAll(",", "")).join("");
}

describe.each([
  { advance: "420", schedule: "f1040s3", tax: "1487", payment: "2158", refund: "671", balance: "", bridge: "358" },
  { advance: "500", schedule: "f1040s2", tax: "2089", payment: "1800", refund: "", balance: "289", bridge: "602" },
])("identified paper return with $advance monthly advance", ({advance, schedule, tax, payment, refund, balance, bridge}) => {
  it("prints the identified Form 1040, Form 8962 and applicable schedule", async () => {
    const { state, draft } = fixture(2025, advance);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    const candidate = prepareGuidedMarketplaceReturn(state)!;
    const packet = await prepareOrdinaryMarketplacePacket({
      ...candidate,
      observedThrough,
      template: await official("f1040"),
      form8962Template: await official("f8962"),
      scheduleTemplate: await official(schedule),
      workpaper: { ...candidate.workpaper, fullRefundRequested: Boolean(refund) },
      refundElection: refund ? { taxYear: 2025, refundAmount: refund, routingNumber: "021000021", accountNumber: "123000123", accountType: "checking", confirmed: true } : undefined,
    });
    const [page1, page2] = await printedRows(packet.form1040, [1, 2]);
    expect(printed1040Amount(page1, "1a")).toBe("30120");
    for (const [line, value] of Object.entries({ "16":"1487", "17":refund ? "" : bridge, "24":tax, "25d":"1800", "33":payment, "34":refund, "35a":refund, "37":balance })) {
      expect(printed1040Amount(page2, line).replaceAll(",", ""), line).toBe(value);
    }
    expect(printedAmountAt(page2, 506, 410)).toBe("1800");
    expect(printedAmountAt(page2, 338, 410)).toBe(refund ? bridge : "");
    expect(packet.schedule2 !== undefined).toBe(!refund);
    expect(packet.schedule3 !== undefined).toBe(Boolean(refund));
    for (const [bytes, amounts] of [[packet.form8962, ["30120", "15060", "0.0200", "5398", bridge]], [packet.schedule2 ?? packet.schedule3!, [bridge]]] as const) {
      const doc = await PDFDocument.load(bytes);
      expect(doc.getForm().getFields()).toHaveLength(0);
      const [page] = await printedRows(bytes, [1]);
      const text = page.map(({str}) => str.trim().replaceAll(",", ""));
      expect(text.join(" ")).toContain("Jordan A Example");
      expect(text.join(" ")).toMatch(/111-?22-?3333/u);
      for (const amount of amounts) expect(text).toContain(amount);
    }
  });
});

it("preserves the 2026 draft reconciliation but rejects a filing copy", async () => {
  const { state, draft } = fixture(2026, "500");
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  const reopened = parseGuidedFlowState(JSON.stringify(state))!;
  const candidate = prepareGuidedMarketplaceReturn(reopened)!;
  const { credit } = calculateOrdinaryMarketplaceReturn(candidate.sources, candidate.workpaper, observedThrough);
  expect(credit.repaymentCap).toBeNull();
  await expect(prepareOrdinaryMarketplacePacket({ ...candidate, observedThrough,
    template: await official("f1040"), form8962Template: await official("f8962"),
  })).rejects.toThrow("The final 2026 Form 8962 and its instructions are pending.");
});

it("matches a truncated Marketplace SSN to the same taxpayer and rejects a different suffix", () => {
  const { state, draft } = fixture(2025, "420");
  const masked = { ...draft.marketplacePaper, recipientSsn: "***-**-3333", enrolleeSsn: "XXX-XX-3333" };
  expect(confirmGuidedFederalOrdinaryPaperDraft(state, {...draft, marketplacePaper:masked}).confirmation).toBeTruthy();
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, {...draft, marketplacePaper:{...masked,enrolleeSsn:"***-**-3334"}}))
    .toThrow("Match the original Form 1095-A policy, year, recipient and sole full-year enrollee to this taxpayer.");
});

// See federal/ordinary-w2-marketplace-paper.yaml for the standard deduction scope.
it("keeps the blind wage-only deduction out of the Marketplace filing packet", () => {
  const { state, draft } = fixture(2025, "420");
  state.sectionData["personal-info"]!.standardDeductionFacts!.primaryBlind = true;
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, blindnessEvidence: "total" }))
    .toThrow("Confirm one W-2 and one full-year Marketplace policy as the only additional federal item.");
});

async function marketplaceStatement2026(overrides: Record<number, string> = {}, mark?: "void" | "corrected", flattened = false) {
  const pdf = await PDFDocument.load(await readFile("forms/blank/2026/f1095a.pdf"));
  const form = pdf.getForm();
  const fields = form.getFields();
  const entries: Record<number, string> = {
    1: "OH", 2: "POLICY-1358", 3: "Example Insurance", 4: "Jordan A Example", 5: "XXX-XX-3333",
    10: "01/01/2026", 11: "12/31/2026", 16: "Jordan A Example", 17: "XXX-XX-3333",
    19: "01/01/2026", 20: "12/31/2026",
    77: "6000.00", 78: "6000.00", 79: "6000.00",
  };
  for (let row = 0; row < 12; row++) {
    for (let column = 0; column < 3; column++) entries[41 + row * 3 + column] = "500.00";
  }
  const statement = flattened ? await PDFDocument.create() : pdf;
  if (flattened) {
    const [page, instructions] = await statement.copyPages(pdf, [0, 1]);
    page.node.delete(PDFName.of("Annots"));
    statement.addPage(page);
    statement.addPage(instructions);
  }
  const font = flattened ? await statement.embedFont(StandardFonts.Helvetica) : undefined;
  for (const [index, value] of Object.entries({ ...entries, ...overrides })) {
    const field = fields.find(candidate => candidate.getName().endsWith(`.f1_${index}[0]`));
    if (!field) throw new Error(`Missing fixture field ${index}`);
    const textField = form.getTextField(field.getName());
    if (font && value) {
      const { x, y, height } = textField.acroField.getWidgets()[0].getRectangle();
      statement.getPage(0).drawText(value, { font, x: x + 3, y: y + height / 2 - 2, size: 8 });
    } else textField.setText(value);
  }
  if (mark) form.getCheckBox(`topmostSubform[0].Page1[0].Pg1Header[0].c1_1[${mark === "void" ? 0 : 1}]`).check();
  return new File([Uint8Array.from(await statement.save())], "taxpayer-marketplace-2026.pdf", { type: "application/pdf" });
}

it("accepts one matching official 2026 Marketplace original only after verifying the retained PDF", async () => {
  const { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } = await import("@/lib/workspace-document-file-cache");
  const { createWorkspaceRecord, ingestFilesIntoWorkspace } = await import("@/lib/workspace-storage");
  const { prepareUploadableFiles } = await import("@/lib/uploaded-document-detection");
  const { state, draft } = fixture(2026, "500");
  const file = await marketplaceStatement2026();
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("marketplace-2026-original"),
    await prepareUploadableFiles([file]), "self-host", 2026);
  expect(workspace.returnSummary.targetTaxYear).toBe(2026);
  const original = workspace.documents[0];
  expect(original).toMatchObject({ kind: "1095-a", coverage: "needs-review", taxYear: 2026, matchedFixtureId: null });
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: original.id, file }]);
  try {
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft, undefined, workspace)).toThrow(/Marketplace original/);
    const marketplaceAttachment = await inspectGuided2026MarketplaceOriginal(state, workspace, workspace.id, draft);
    if (!marketplaceAttachment) throw new Error("Expected a verified statement.");
    expect(marketplaceAttachment).toEqual({
      documentId: original.id,
      sha256: createHash("sha256").update(Buffer.from(await file.arrayBuffer())).digest("hex"),
      identifierVerified: true,
    });
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, marketplaceAttachment }, undefined, workspace);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    if (!reopened) throw new Error("Expected the saved return to reopen.");
    const candidate = prepareGuidedMarketplaceReturn(reopened);
    if (!candidate) throw new Error("Expected the resumed Marketplace estimate.");
    expect(workspaceMatchesOrdinaryW2Original(workspace, candidate.paper)).toBe(true);
    expect(workspaceMatchesOrdinaryW2Original({ ...workspace, documents: [] }, candidate.paper)).toBe(false);
    expect(workspaceMatchesOrdinaryW2Original({ ...workspace, documents: [{ ...original, id: "replacement" }] }, candidate.paper)).toBe(false);
    const duplicate = { ...workspace, documents: [original, { ...original, id: "duplicate" }] };
    expect(workspaceMatchesOrdinaryW2Original(duplicate, candidate.paper)).toBe(false);
    await expect(inspectGuided2026MarketplaceOriginal(state, duplicate, workspace.id, draft)).rejects.toThrow(/only the original/);
    await expect(matchesMarketplaceStatement2026(workspace.id, marketplaceAttachment)).resolves.toBe(true);
    const oldProof = { documentId: original.id, sha256: marketplaceAttachment.sha256 };
    await expect(matchesMarketplaceStatement2026(workspace.id, oldProof)).resolves.toBe(false);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, marketplaceAttachment: oldProof }, undefined, workspace)).toThrow(/Marketplace original/);
    const historicalDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, marketplaceAttachment: oldProof });
    const historicalReturn = parseGuidedFlowState(JSON.stringify({ ...state, federalOrdinaryPaperDraft: historicalDraft }));
    if (!historicalReturn) throw new Error("Expected the historical worksheet to reopen.");
    expect(historicalReturn.federalOrdinaryPaperDraft?.marketplaceAttachment).toEqual(oldProof);
    expect(prepareGuidedMarketplaceReturn(historicalReturn)).toBeNull();
    await expect(matchesMarketplaceStatement2026("unrelated-owner", marketplaceAttachment)).resolves.toBe(false);
    await expect(prepareOrdinaryMarketplacePacket({ ...candidate, observedThrough,
      template: await official("f1040"), form8962Template: await official("f8962"),
    })).rejects.toThrow("The final 2026 Form 8962 and its instructions are pending.");
    const flattened = await marketplaceStatement2026({}, undefined, true);
    await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: original.id, file: flattened }]);
    await expect(matchesMarketplaceStatement2026(workspace.id, marketplaceAttachment)).resolves.toBe(false);
    await expect(inspectGuided2026MarketplaceOriginal(state, workspace, workspace.id, draft)).resolves.toMatchObject({ documentId: original.id });
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id, [original.id]);
  }
});

it.each([
  { field: "different line 1 identifier", overrides: {1: "WA"}, message: /identifier on line 1/ },
  { field: "blank line 1 identifier", overrides: {1: ""}, message: /identifier on line 1/ },
  { field: "wrong recipient", overrides: {4: "Taylor Example", 5: "XXX-XX-4444"}, message: /policy number, recipient/ },
  { field: "wrong covered person", overrides: {17: "XXX-XX-4444"}, message: /policy number, recipient/ },
  { field: "wrong policy", overrides: {2: "POLICY-1359"}, message: /policy number, recipient/ },
  { field: "different coverage year", overrides: {19: "01/01/2025"}, message: /January 1/ },
  { field: "extra covered person", overrides: {21: "Taylor Example"}, message: /January 1/ },
  { field: "one-cent monthly difference", overrides: {50: "500.01"}, message: /exact cents/ },
  { field: "one-cent annual difference", overrides: {79: "6000.01"}, message: /annual totals/ },
  { field: "corrected flag", mark: "corrected" as const, message: /checkbox/ },
  { field: "void flag", mark: "void" as const, message: /checkbox/ },
])("holds an actual Marketplace statement with $field", async ({field, overrides, mark, message}) => {
  const { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } = await import("@/lib/workspace-document-file-cache");
  const { createWorkspaceRecord, ingestFilesIntoWorkspace } = await import("@/lib/workspace-storage");
  const { prepareUploadableFiles } = await import("@/lib/uploaded-document-detection");
  const { state, draft } = fixture(2026, "500");
  const file = await marketplaceStatement2026(overrides, mark);
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(`marketplace-original-${field}`),
    await prepareUploadableFiles([file]), "self-host", 2026);
  const [document] = workspace.documents;
  expect(document).toMatchObject({kind:"1095-a", taxYear:2026});
  await cacheWorkspaceDocumentFiles(workspace.id, [{documentId: document.id, file}]);
  try {
    await expect(inspectGuided2026MarketplaceOriginal(state, workspace, workspace.id, draft)).rejects.toThrow(message);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id, [document.id]);
  }
});
