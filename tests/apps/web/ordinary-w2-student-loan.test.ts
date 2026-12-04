// Spec: spec/federal/ordinary-w2-student-loan-interest.yaml.
import { readFile } from "node:fs/promises";
import { expect, it, vi } from "vitest";
import { calculateOrdinaryW2WithStudentLoan } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { prepareGuidedFederalStudentLoanReturn, confirmGuidedFederalOrdinaryPaperDraft, inspectGuided2026StudentLoanOriginal, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { emptyAdjustmentData, parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { emptyStudentLoanFacts, emptyStudentLoanSource } from "@/lib/guided-student-loan-facts";
import { prepareSavedOrdinaryStudentLoanPaperPacket } from "@/lib/saved-ordinary-student-loan-paper-packet";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { ensureWorkspace, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { detectUploadedDocumentFromFile, type ParsedUploadedDocument } from "@/lib/uploaded-document-detection";
import { getCachedWorkspaceDocumentFile } from "@/lib/workspace-document-file-cache";
import { matchesStudentLoanOriginal2026 } from "@/lib/federal-student-loan-original";

vi.mock("@/lib/uploaded-document-detection", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/uploaded-document-detection")>(),
  detectUploadedDocumentFromFile: vi.fn(),
}));

vi.mock("@/lib/workspace-document-file-cache", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/workspace-document-file-cache")>(),
  getCachedWorkspaceDocumentFile: vi.fn(),
}));

function interview(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  state.segmentation.lifeEvents = ["student-loans"];
  state.sectionData.adjustments = { ...emptyAdjustmentData, studentLoanFacts: {
    ...emptyStudentLoanFacts, sourceTaxYear: String(year), sourceFactsConfirmed: true, primaryClaimedAsDependent: false,
    spouseClaimedAsDependent: false, puertoRicoIncomeExclusion: "0", americanSamoaIncomeExclusion: "0",
    loans: [{ ...emptyStudentLoanSource, sourceId: "loan-account", borrowerId: "borrower", accountHolder: "primary", lender: "Example loan servicer",
      sourceKind: "form1098e", form1098ESourceId: "1098-E original", form1098ETaxYear: String(year), form1098EBox1: "1200",
      box2ExcludesOriginationFeesOrCapitalizedInterest: false, loanOriginationDate: "2017-06-01", interestPaid: "1200", additionalInterestPaid: "0",
      paymentsInTaxYearConfirmed: true, legallyObligated: true, solelyQualifiedEducationExpenses: true, eligibleInstitutionAtOrigination: true,
      enrolledAtLeastHalfTime: true, pursuingCredential: true, studentRelationshipAtOrigination: "self", expensesWithinReasonablePeriod: true,
      relatedLender: false, employerPlanLoan: false, employerAssistanceExcluded: "200", otherTaxFreeAssistance: "0", interestDeductibleElsewhere: "0",
      qtpTaxFreeEarningsUsedForInterest: "0", reductionsDistinctConfirmed: true, educationExpenseIds: [] }] } };
  return state;
}

it("binds the uploaded loan statement only to matching exact boxes and retained bytes", async () => {
  const state = interview(2026);
  const draft = { ...ordinaryW2PaperFacts(2026), ordinaryReturnConfirmed: null, studentLoanReturnConfirmed: true };
  const statement = new File(["fictional original borrower statement"], "borrower-2026.pdf", { type: "application/pdf" });
  const detected: ParsedUploadedDocument = {
    kind: "1098-e", taxYear: 2026, coverage: "needs-review", label: "2026 Form 1098-E Copy B", notes: "",
    studentLoanOfficialAmounts: { box1: "1200.00", box2: false }, seededFactIds: [], detectedFacts: [],
  };
  const empty = ensureWorkspace({ getItem: () => null, setItem() {}, removeItem() {} } as unknown as Storage, "loan-original");
  const workspace = ingestFilesIntoWorkspace(empty, [{ name: statement.name, size: statement.size, detectedDocument: detected }], "self-host", 2026);
  const cached = vi.mocked(getCachedWorkspaceDocumentFile);
  const detect = vi.mocked(detectUploadedDocumentFromFile);
  cached.mockResolvedValue(statement);
  try {
    for (const amounts of [{ box1: "1200.01", box2: false }, { box1: "1200.00", box2: true }]) {
      detect.mockResolvedValueOnce({ ...detected, studentLoanOfficialAmounts: amounts });
      await expect(inspectGuided2026StudentLoanOriginal(state, workspace, workspace.id, draft)).rejects.toThrow("Match Boxes 1 and 2");
    }
    detect.mockResolvedValueOnce(detected);
    const proof = await inspectGuided2026StudentLoanOriginal(state, workspace, workspace.id, draft);
    expect(proof).toMatchObject({ documentId: workspace.documents[0].id, sha256: expect.stringMatching(/^[a-f0-9]{64}$/) });
    if (!proof) throw new Error("Expected the verified 1098-E.");
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, studentLoanAttachment: proof });
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    expect(reopened?.federalOrdinaryPaperDraft?.studentLoanAttachment).toEqual(proof);
    if (!reopened) throw new Error("Expected the saved student-loan draft.");
    expect(prepareGuidedFederalStudentLoanReturn(reopened)).toBeTruthy();
    await expect(matchesStudentLoanOriginal2026(workspace.id, proof)).resolves.toBe(true);
    cached.mockResolvedValueOnce(new File(["replacement with the same name"], statement.name));
    await expect(matchesStudentLoanOriginal2026(workspace.id, proof)).resolves.toBe(false);
    cached.mockResolvedValueOnce(null);
    await expect(matchesStudentLoanOriginal2026(workspace.id, proof)).resolves.toBe(false);
    const ambiguous = { ...workspace, documents: [...workspace.documents, { ...workspace.documents[0], id: "second-original" }] };
    await expect(inspectGuided2026StudentLoanOriginal(state, ambiguous, workspace.id, draft)).rejects.toThrow("Keep one original");
    await expect(inspectGuided2026StudentLoanOriginal(state, empty, empty.id, draft)).resolves.toBeUndefined();
  } finally {
    cached.mockReset();
    detect.mockReset();
  }
});

it("reopens the source-confirmed student loan and prepares both official forms", async () => {
  for (const year of [2025, 2026] as const) {
    const entered = interview(year);
    const workspace = ensureWorkspace({getItem: () => null, setItem() {}, removeItem() {}} as unknown as Storage, "student-loan-" + year);
    workspace.returnSummary.targetTaxYear = year;
    workspace.documents = [];
    const draft = { ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null, studentLoanReturnConfirmed: true };
    entered.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(entered, draft);
    const state = parseGuidedFlowState(JSON.stringify(entered))!;
    expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
    const [template, schedule1Template] = await Promise.all(["f1040.pdf","f1040s1.pdf"].map(file => readFile(`forms/blank/${year}/${file}`)));
    const input = {state, workspace, template, schedule1Template, cacheWorkspaceId: null, refundElection: {taxYear:year, refundAmount:year === 2025 ? "45":"97", confirmed:true as const, accountType:"checking" as const, routingNumber:"021000021", accountNumber:"123456"}, observedThrough: "2026-12-02"};
    const packet = await prepareSavedOrdinaryStudentLoanPaperPacket(input);
    expect(packet.lines).toMatchObject({"1a":"35000","9":"35000","10":"1000","11a":"34000","15":year === 2025 ? "18250":"17900",
      "16":year === 2025 ? "1955":"1903","25a":"2000","35a":year === 2025 ? "45":"97"});
    expect(packet.schedule1.byteLength).toBeGreaterThan(1000);
    state.sectionData.adjustments!.studentLoanFacts!.loans![0]!.employerAssistanceExcluded = "0";
    await expect(prepareSavedOrdinaryStudentLoanPaperPacket(input)).rejects.toThrow();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(entered, {...draft, studentLoanReturnConfirmed:false})).toThrow();
  }
});

it("applies the annual cap and MAGI phaseout after reconciling benefits", () => {
  for (const year of [2025, 2026] as const) {
    const state = interview(year);
    const w2 = state.sectionData["income-w2"]!.entries[0];
    Object.assign(w2, { wages:"88000", socialSecurityWages:"88000", socialSecurityWithheld:"5456",
      medicareWages:"88000", medicareWithheld:"1276" });
    const loan = state.sectionData.adjustments!.studentLoanFacts!.loans![0]!;
    Object.assign(loan, { form1098EBox1:"4000", interestPaid:"4000" });
    const draft = {...ordinaryW2PaperFacts(year), studentLoanReturnConfirmed:true};
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    const saved = prepareGuidedFederalStudentLoanReturn(state)!;
    const {form1040, schedule1} = calculateOrdinaryW2WithStudentLoan(saved.sources, saved.workpaper, "2026-12-02");
    expect(schedule1.lines["21"]).toBe("2000"); // $2500 cap × (100000 − 88000) / 15000.
    expect(form1040.lines["11a"]).toBe("86000");
    loan.otherTaxFreeAssistance = "";
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
    loan.otherTaxFreeAssistance = "0";
    loan.form1098EBox1 = "4000.01";
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
    loan.form1098EBox1 = "4000";
    state.sectionData.adjustments!.studentLoanFacts!.puertoRicoIncomeExclusion = "2000";
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
  }
});
