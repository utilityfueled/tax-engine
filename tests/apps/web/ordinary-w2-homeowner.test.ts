/** Spec: spec/federal/ordinary-w2-homeowner.yaml */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import { readFile } from "node:fs/promises";
import { expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { create2026HomeownerCopyB } from "../../fixtures/homeowner-copy-b-2026";
import { inspectGuidedHomeownerOriginal } from "@/lib/guided-homeowner-paper";
import * as fileCache from "@/lib/workspace-document-file-cache";
import { homeowner, homeownerOriginalDocument } from "./ordinary-w2-homeowner-fixture";
import { confirmGuidedFederalOrdinaryPaperDraft, guidedFlowForReviewPdfRequest, prepareGuidedFederalHomeownerReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState, setInterviewTaxYear, updateSectionData } from "@/lib/guided-interview-flow";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { printed1040Amount, printedRows, type PrintedItem } from "../../pdf/printed-page-text";

function scheduleAmount(page: PrintedItem[], line: string, outer: boolean) {
  const x = outer ? 480 : 390;
  const labels = page.filter(item => item.str.trim() === line && item.transform[4] >= x && item.transform[4] < x + 20);
  expect(labels).toHaveLength(1);
  return page.filter(item => item.transform[4] > x + 20 && item.transform[4] < x + 95 &&
    Math.abs(item.transform[5] - labels[0].transform[5]) < 6).map(item => item.str.trim()).join("");
}
it("prints the beneficial itemized deduction from original loan and property tax records",async()=>{
  for(const year of [2025,2026] as const) {
    const {state,draft}=homeowner(year);
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const reopened=parseGuidedFlowState(JSON.stringify(state))!;
    const {prepareSavedHomeownerPacket} = await import("@/lib/saved-homeowner-paper");
    const workspace=createWorkspaceRecord("homeowner");workspace.returnSummary.targetTaxYear=year;
    const review = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, { state: reopened, workspace: workspace }));
    expect(review.match(/line 12e<\/dt>/g)).toHaveLength(1);
    expect(review).toContain("<dt>Itemized deductions · line 12e</dt><dd>$22175</dd>");
    expect(review).toContain("<dt>Taxable income · line 15</dt><dd>$12825</dd>");
    const packet=await prepareSavedHomeownerPacket({state:reopened,workspace,cacheWorkspaceId:null,
      template:await readFile('forms/blank/'+year+'/f1040.pdf'),scheduleATemplate:await readFile('forms/blank/'+year+'/'+(year===2025?'f1040sa.pdf':'f1040sa-draft.pdf')),
      observedThrough:"2026-12-02"});
    const [first, last] = await printedRows(packet.scheduleA, year === 2025 ? [1] : [2, 3]);
    for (const [line, expected, outer] of [
      ["5a", "1075", false], ["5b", "6100", false], ["5d", "7175", false], ["5e", "7175", false],
      ["7", "7175", true], ["8a", "15000", false], ["8e", "15000", false], ["10", "15000", true],
    ] as const) expect(scheduleAmount(first, line, outer)).toBe(expected);
    expect(scheduleAmount(last ?? first, year === 2025 ? "17" : "18", true)).toBe("22175");
    expect(first.some(item => item.str.includes("Jordan A Example"))).toBe(true);
    expect(first.some(item => item.str.includes("111223333"))).toBe(true);
    if (last) {
      const no = last.find(item => item.str === "No.")!;
      expect(last.some(item => item.str.trim() && item.transform[4] > 118 && item.transform[4] < 134 &&
        Math.abs(item.transform[5] - no.transform[5]) < 6)).toBe(true);
    }
    const [page]=await printedRows(packet.form1040,[2]);
    for(const [line,expected] of [["12e","22175"],["14","22175"],["15","12825"],["16",year===2025?"1301":"1291"],["37",year===2025?"301":"291"]])
      expect(printed1040Amount(page,line)).toBe(expected);
  }
});


it("keeps unsupported loans and conflicting original tax evidence out of the paper packet", () => {
  for (const mutate of [
    (f: ReturnType<typeof homeowner>) => { f.state.sectionData.deductions!.mortgageEntries![0].loanType = "refinance"; },
    (f: ReturnType<typeof homeowner>) => { f.draft.homeowner.borrowerTinLast4 = "8765"; },
    (f: ReturnType<typeof homeowner>) => { f.draft.homeowner.propertyAddress = "Different property"; },
    (f: ReturnType<typeof homeowner>) => { f.draft.homeowner.paidDate = "2027-01-01"; },
    (f: ReturnType<typeof homeowner>) => { f.draft.homeowner.paidAmount = "6200"; },
    (f: ReturnType<typeof homeowner>) => { f.state.sectionData.deductions!.mortgageEntries![0].mortgageAcquisitionDate = "2020-02-01"; },
    (f: ReturnType<typeof homeowner>) => { f.state.sectionData.deductions!.mortgageEntries![0].maximumBalanceDuringYear = "750000.01"; },
  ]) {
    const facts = homeowner(2025);
    mutate(facts);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(facts.state, facts.draft)).toThrow();
  }
});

it("requires itemizing to beat the annual standard and rechecks the saved payment evidence", () => {
  const {state, draft} = homeowner(2025);
  const deductions = state.sectionData.deductions!;
  const statement = deductions.mortgageEntries![0];
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  expect(prepareGuidedFederalHomeownerReturn(state)).toBeTruthy();
  statement.propertyTaxPaid = "6200";
  expect(prepareGuidedFederalHomeownerReturn(state)).toBeNull();
  statement.propertyTaxPaid = "6100";
  statement.mortgageInterest = statement.interestPaidByReturnAmount = deductions.mortgageInterest = "7000";
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow(/standard deduction/iu);
});

it("requires fresh ownership, assessment, payment and payroll facts on a saved homeowner return", () => {
  const { state, draft } = homeowner(2025);
  const proof = { ...draft.homeowner };
  for (const key of ["soleOwnerAndAssessmentConfirmed", "paidFromOwnFundsConfirmed", "allPayrollWithholdingReconciled"] as const) {
    delete (proof as Record<string, unknown>)[key];
  }
  const legacy = { ...draft, homeowner: proof };
  // This exact synthetic interview had a valid source digest before these three questions existed.
  state.federalOrdinaryPaperDraft = { ...legacy, confirmation: "dffdc98618bfc01dbdce31ffefde5332cca7bd1f37cfb081c84e8850f1f529d7" };
  const reopened = parseGuidedFlowState(JSON.stringify(state))!;
  expect(prepareGuidedFederalHomeownerReturn(reopened)).toBeNull();
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(reopened, legacy)).toThrow(/sole ownership/i);
  for (const key of ["soleOwnerAndAssessmentConfirmed", "paidFromOwnFundsConfirmed", "allPayrollWithholdingReconciled"] as const) {
    for (const answer of [false, null, undefined]) {
      const incomplete = { ...draft, homeowner: { ...draft.homeowner, [key]: answer } };
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(reopened, incomplete)).toThrow(/sole ownership/i);
    }
  }
  reopened.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(reopened, draft);
  expect(prepareGuidedFederalHomeownerReturn(parseGuidedFlowState(JSON.stringify(reopened))!)).toBeTruthy();
});

it("requires the selected 2026 Form 1098 and keeps its proof outside paper and review output", () => {
  const { state, draft } = homeowner(2026);
  const workspace = createWorkspaceRecord("homeowner-original-proof");
  workspace.returnSummary.targetTaxYear = 2026;
  workspace.documents = [homeownerOriginalDocument];
  const homeownerCopyDocumentId = homeownerOriginalDocument.id;
  const homeownerAttachment = { documentId: homeownerCopyDocumentId, sha256: "a".repeat(64) };
  const selected = { ...draft, homeownerCopyDocumentId };
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, selected, undefined, workspace, "estimate")).toThrow(/Form 1098/);
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...selected, homeownerAttachment }, undefined, workspace)).toThrow(/Form 1098/);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...selected, homeownerAttachment }, undefined, workspace, "estimate");
  expect(prepareGuidedFederalHomeownerReturn(state)).toBeNull();
  expect(prepareGuidedFederalHomeownerReturn(state, "estimate")?.paper).toMatchObject({ originalHomeowner: homeownerAttachment });
  expect(guidedFlowForReviewPdfRequest(state)).not.toHaveProperty("federalOrdinaryPaperDraft");
  const deductions = state.sectionData.deductions;
  if (!deductions) throw new Error("Expected synthetic deductions");
  expect(updateSectionData(state, "deductions", { ...deductions, mortgageInterest: "15000.01" }).federalOrdinaryPaperDraft)
    .toMatchObject({ homeownerCopyDocumentId, homeownerAttachment: undefined, confirmation: undefined });
  const returnedTo2026 = setInterviewTaxYear(setInterviewTaxYear(state, 2025), 2026);
  expect(returnedTo2026.federalOrdinaryPaperDraft).toMatchObject({
    homeownerCopyDocumentId: undefined, homeownerAttachment: undefined, confirmation: undefined, homeowner: draft.homeowner,
  });
  expect(setInterviewTaxYear(state, 2026)).toBe(state);
  const wageAttachment = { documentId: "same-bytes-wage-pdf", sha256: homeownerAttachment.sha256 };
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...selected, homeownerAttachment,
    copyBDelivery: "uploaded-original", copyBDocumentId: wageAttachment.documentId,
  }, wageAttachment, workspace, "estimate")).toThrow(/separate original Form 1098/);
});

it("matches the typed lender, borrower, secured address and exact principal against the saved original", async () => {
  const { state, draft } = homeowner(2026);
  const workspace = createWorkspaceRecord("homeowner-local-reader");
  workspace.documents = [homeownerOriginalDocument];
  const documentId = homeownerOriginalDocument.id;
  const mortgage = state.sectionData.deductions?.mortgageEntries?.[0];
  if (!mortgage) throw new Error("Expected a synthetic mortgage source");
  const bytes = await create2026HomeownerCopyB({ lenderName: mortgage.lender, borrowerName: draft.homeowner.borrowerName,
    account: mortgage.accountReference, box3: mortgage.originationDate, box8: mortgage.propertyAddress,
    box10: "Escrow deposits: $9,999.99" });
  const cache = vi.spyOn(fileCache, "getCachedWorkspaceDocumentFile").mockResolvedValue(new File([bytes], homeownerOriginalDocument.name));
  try {
    const selected = { ...draft, homeownerCopyDocumentId: documentId };
    await expect(inspectGuidedHomeownerOriginal(state, workspace, "local-owner", selected)).resolves.toEqual({
      documentId, sha256: createHash("sha256").update(bytes).digest("hex"),
    });
    expect(cache).toHaveBeenCalledWith("local-owner", documentId);
    mortgage.outstandingPrincipal = "249999.99";
    await expect(inspectGuidedHomeownerOriginal(state, workspace, "local-owner", selected)).rejects.toThrow(/original 2026 Form 1098/);
    workspace.documents = [{ ...homeownerOriginalDocument, taxYear: 2025 }];
    await expect(inspectGuidedHomeownerOriginal(state, workspace, "local-owner", selected)).rejects.toThrow(/confirmed 2026 document year/);
  } finally { cache.mockRestore(); }
});
