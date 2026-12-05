// @vitest-environment node
// Spec: spec/federal/ordinary-joint-student-aotc.yaml
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
import {calculateOrdinaryEducationReturn} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {OrdinaryW2FilingSummary} from "@/components/ordinary-w2-filing-summary";
import {couple,twoWageCouple} from "./joint-student-aotc-fixture";
import {parseGuidedFlowState,setInterviewTaxYear,updateSectionData} from "@/lib/guided-interview-flow";
import {guidedFlowForReviewPdfRequest,type GuidedFederalOrdinaryPaperDraft} from "@/lib/guided-federal-ordinary-paper-sources";
import {inspectJointTuitionOriginal} from "@/lib/guided-joint-aotc-original";
import * as originalCache from "@/lib/workspace-document-file-cache";
import {calculateGuidedJointReturn,confirmJointWagePaperDraft,prepareGuidedJointWageReturn} from "@/lib/guided-joint-wage-paper";
import {workspaceMatchesTwoW2Originals} from "@/lib/guided-two-employer-paper";
import {prepareSavedJointWagePacket} from "@/lib/saved-joint-wage-paper";
import {createWorkspaceRecord} from "@/lib/workspace-storage";
import {create2026TuitionCopyB} from "../../fixtures/tuition-copy-b-2026";
import {printed1040Amount,printedRows} from "../../pdf/printed-page-text";

const documentedBox5Remainder = { amount: "100.75", sourceReference: "Required-books receipt and award terms",
  qualifyingUseConfirmed: true, taxableAid: false };

it.each([2025,2026] as const)("matches the joint filers and the actual student spouse on the filing copies for %i",async year=>{
  const {state,draft}=couple(year);state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,draft);
  const saved=parseGuidedFlowState(JSON.stringify(state));assert.ok(saved);
  const workspace=createWorkspaceRecord("joint-student");workspace.returnSummary.targetTaxYear=year;
  const [template,schedule3Template,form8863Template]=await Promise.all(["f1040","f1040s3","f8863"].map(id=>readFile("forms/blank/"+year+"/"+id+".pdf")));
  const refundAmount=year===2025?"2354":"2457";
  for(const current of [state,saved]) {
    assert.ok(prepareGuidedJointWageReturn(current));
    const result=await prepareSavedJointWagePacket({state:current,workspace,cacheWorkspaceId:null,template,schedule3Template,form8863Template,
      schedule3ATemplate:year===2026?await readFile("forms/blank/2026/f1040s3a-draft.pdf"):undefined,observedThrough:"2026-12-03",
      refundElection:{taxYear:year,refundAmount,accountType:"checking",routingNumber:"021000021",accountNumber:"1234500",confirmed:true}});
    assert.ok("form8863" in result && result.form8863);
    const [front,back]=await printedRows(result.form1040,[1,2]);expect(printed1040Amount(front,"1a")).toBe("70000");
    expect(printed1040Amount(back,"20")).toBe("1500");expect(printed1040Amount(back,"35a")).toBe(refundAmount);
    const [part1,part3]=await printedRows(result.form8863,[1,2]);
    expect(part1.some(r=>r.str==="180000")).toBe(true);expect(part1.some(r=>r.str==="1000")).toBe(true);
    expect(part3.some(r=>r.str==="Casey J River")).toBe(true);
    expect(part3.some(r=>r.str==="Jordan A Example & Casey J River")).toBe(true);
    expect(part3.some(r=>r.str==="7888")).toBe(true);
  }
});

it("uses either spouse's verified 2026 SSN and holds a household with neither",()=>{
  const {state,draft}=couple(2026);
  const person=state.sectionData["personal-info"], education=state.sectionData.credits?.education;
  assert.ok(person?.spouse && education);
  Object.assign(person.spouse,{employmentValidSsnIssuedByDueDate:false,tinIssuedByDueDate:true});
  education.spouseSsnEligible=false;education.aocStudents[0].studentSsnEligible=false;
  expect(()=>confirmJointWagePaperDraft(state,draft)).not.toThrow();
  person.employmentValidSsnIssuedByDueDate=false;education.primarySsnEligible=false;
  expect(()=>confirmJointWagePaperDraft(state,draft)).toThrow();
});

it("requires the named student's original, the wage owner and an agreed joint return",()=>{
  for(const field of ["name","lastFour","school","noIncome","agree","spousePin","mixedCredit","qualifiedChild","tuitionPaid"]){
    const {state,draft}=couple(2025);
    const student=state.sectionData.credits?.education.aocStudents[0];assert.ok(student);
    if(field==="name")student.name="Different Student";
    if(field==="lastFour")draft.tuition.studentLastFour="3333";
    if(field==="school")draft.tuition.statementSchoolEin="00-7777999";
    if(field==="noIncome")Object.assign(draft.jointWages,{noIncomeSpouse:"primary"});
    if(field==="agree")draft.jointWages.bothAgreeToFile=false;
    if(field==="spousePin")draft.jointWages.spouseIpPin=true;
    if(field==="mixedCredit")Object.assign(draft.jointWages,{onlyWagesConfirmed:true});
    if(field==="qualifiedChild")Object.assign(draft.tuition,{noEicQualifyingChild:true});
    if(field==="tuitionPaid")draft.tuition.ledgerPayments="4500.01";
    expect(()=>confirmJointWagePaperDraft(state,draft),field).toThrow();
  }
});

it("uses the actual joint benefit election when the refundable amount exceeds tax",()=>{
  const {state,draft}=couple(2026);
  const wage=state.sectionData["income-w2"]?.entries[0];assert.ok(wage);
  Object.assign(wage,{wages:"35000",federalWithheld:"2000",socialSecurityWages:"35000",socialSecurityWithheld:"2170",medicareWages:"35000",medicareWithheld:"507.50"});
  expect(()=>confirmJointWagePaperDraft(state,draft)).toThrow(/public benefit|election|citizenship/i);
  Object.assign(draft.tuition,{originalReturn:true,receiveBenefit:true,usCitizen:false,spouseUsCitizen:true});
  state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,draft);
  const packet=prepareGuidedJointWageReturn(state);assert.ok(packet);
  const result=calculateOrdinaryEducationReturn(packet.sources,packet.workpaper,"2026-12-03");
  expect(result.form1040.lines).toMatchObject({"22":"0","29":"1000","32b":"0","34":"3000"});
  expect(result.schedule3A?.lines.find(row=>row.line==="6")?.value.toFixed()).toBe("1000");
});

it("matches wages paid to the spouse and tuition paid for the primary filer",()=>{
  const {state,draft}=couple(2026);
  const wage=state.sectionData["income-w2"]?.entries[0], student=state.sectionData.credits?.education.aocStudents[0];
  assert.ok(wage && student);
  wage.accountHolder="spouse";
  Object.assign(draft,{employeeFirstName:"Casey",employeeMiddleInitial:"J",employeeLastName:"River",employeeSsn:"234-56-7888"});
  Object.assign(draft.jointWages,{noIncomeSpouse:"primary"});
  Object.assign(student,{studentRole:"primary",name:"Jordan A Example",studentTaxId:"111-22-3333"});
  draft.tuition.studentLastFour="3333";
  state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,draft);
  const packet=prepareGuidedJointWageReturn(state);assert.ok(packet);
  const result=calculateOrdinaryEducationReturn(packet.sources,packet.workpaper,"2026-12-03");
  expect(result.tuition.name).toBe("Jordan A Example");
  expect(result.form1040.lines).toMatchObject({"1a":"70000","29":"1000","34":"2457"});
});

it("reopens a 2026 estimate for two wage earners and one spouse student", () => {
  const {state, draft} = twoWageCouple(2026);
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft, undefined, "estimate");
  const saved = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(saved);
  const packet = prepareGuidedJointWageReturn(saved);
  assert.ok(packet);
  expect(packet.paper.originalW2s.map(wage => wage.employeeFirstName)).toEqual(["Jordan", "Casey"]);
  const result = calculateGuidedJointReturn(packet.sources, packet.workpaper, "2026-12-03", "estimate");
  expect(result.lines).toMatchObject({
    "1a":"70000", "15":"37800", "16":"4043", "20":"1500", "24a":"2543",
    "25a":"4000", "29":"1000", "33":"5000", "34":"2457",
  });
  const workspace = createWorkspaceRecord("joint-education-estimate");
  workspace.returnSummary.targetTaxYear = 2026;
  const estimate = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {state:saved, workspace}));
  expect(estimate).toMatch(/Income tax(?:<!-- -->)? · line 16/u);
  expect(estimate).toContain("Total tax · line 24a");
  expect(estimate).toContain("$2543");
  expect(estimate).toContain("Refundable American Opportunity Credit");
  expect(estimate).toContain("does not provide a filing copy");
  const education = saved.sectionData.credits?.education;
  assert.ok(education);
  education.aocStudents[0].qualifiedExpenses = "3900";
  expect(prepareGuidedJointWageReturn(saved)).toBeNull();
});

it("holds a two-wage education estimate when original sources or scope conflict", () => {
  for (const problem of ["missing", "wage owner", "original identity", "school statement", "ledger", "prior no income"] as const) {
    const {state, draft} = twoWageCouple(2026);
    const secondWage = state.sectionData["income-w2"]?.entries[1];
    assert.ok(secondWage);
    if (problem === "missing") draft.secondW2.copyBConfirmed = false;
    if (problem === "wage owner") secondWage.accountHolder = "primary";
    if (problem === "original identity") draft.secondW2.employeeSsn = draft.employeeSsn;
    if (problem === "school statement") draft.tuition.schoolStatementReference = draft.secondW2.sourceReference;
    if (problem === "ledger") draft.tuition.paymentLedgerReference = draft.secondW2.sourceReference;
    if (problem === "prior no income") Object.assign(draft.jointWages, {noIncomeSpouse:"spouse"});
    expect(() => confirmJointWagePaperDraft(state, draft, undefined, "estimate"), problem).toThrow();
  }
  const current = twoWageCouple(2026);
  expect(() => confirmJointWagePaperDraft(current.state, current.draft)).toThrow();
  const historical = twoWageCouple(2025);
  expect(() => confirmJointWagePaperDraft(historical.state, historical.draft, undefined, "estimate")).toThrow();
});

it("requires exact documented tax-free Box 5 remainder before confirming or reopening", () => {
  const {state, draft} = twoWageCouple(2026);
  const documentId = "school-original-with-aid";
  const workspace = createWorkspaceRecord("joint-tuition-aid");
  workspace.returnSummary.targetTaxYear = 2026;
  workspace.documents = [{ id: documentId, name: "summer-and-fall-tuition.pdf", kind: "unknown", taxYear: 2026,
    uploadedAt: "2026-11-01T12:00:00.000Z", size: 1400, coverage: "needs-review",
    label: "Unclassified", notes: "Actual fictional original", matchedFixtureId: null, seededFactIds: [] }];
  const selected = { ...draft, tuitionCopyDocumentId: documentId, tuitionPrintedBox5: "600.75",
    tuitionAttachment: { documentId, sha256: "a".repeat(64) } };
  const confirm = (candidate: GuidedFederalOrdinaryPaperDraft) => confirmJointWagePaperDraft(state, candidate, workspace, "estimate");
  expect(() => confirm(selected)).toThrow(/Box 5/i);
  const legacy = parseGuidedFlowState(JSON.stringify({ ...state, federalOrdinaryPaperDraft: { ...selected,
    confirmation: "7425c1962c6b483d500d49ec93f8d3d0b91f1f8a96410a318141adc0e2f52b81" } }));
  assert.ok(legacy);
  expect(prepareGuidedJointWageReturn(legacy)).toBeNull();
  const remainder = documentedBox5Remainder;
  const complete = { ...selected, tuitionBox5Remainder: remainder };
  for (const tuitionBox5Remainder of [
    { ...remainder, amount: "100.74" }, { ...remainder, amount: "100.76" }, { ...remainder, sourceReference: " " },
    { ...remainder, taxableAid: null }, { ...remainder, taxableAid: true },
    { ...remainder, qualifyingUseConfirmed: null }, { ...remainder, qualifyingUseConfirmed: false },
  ]) expect(() => confirm({ ...complete, tuitionBox5Remainder })).toThrow(/Box 5/i);
  state.federalOrdinaryPaperDraft = confirm(complete);
  const saved = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(saved);
  const candidate = prepareGuidedJointWageReturn(saved);
  assert.ok(candidate);
  expect(calculateGuidedJointReturn(candidate.sources, candidate.workpaper, "2026-12-03", "estimate").lines)
    .toMatchObject({ "20": "1500", "29": "1000", "34": "2457" });
  expect(prepareGuidedJointWageReturn({ ...saved, federalOrdinaryPaperDraft: { ...saved.federalOrdinaryPaperDraft,
    tuitionBox5Remainder: { ...remainder, sourceReference: "Different award" } } })).toBeNull();
  expect(guidedFlowForReviewPdfRequest(saved)).not.toHaveProperty("federalOrdinaryPaperDraft");
  expect(() => confirm({ ...selected, tuitionPrintedBox5: "500.00" })).not.toThrow();
  const student = state.sectionData.credits?.education?.aocStudents[0];
  assert.ok(student);
  student.qualifiedExpenses = "4500";
  expect(() => confirm({ ...selected, tuitionPrintedBox5: "0", tuition: { ...draft.tuition, scholarships: "0.00" } })).not.toThrow();
});

it("binds an uploaded tuition original only for the stock estimate and keeps the manual amounts", () => {
  const {state, draft} = twoWageCouple(2026);
  const documentId = "actual-tuition-original";
  const proof = { documentId, sha256: "a".repeat(64) };
  const workspace = createWorkspaceRecord("joint-education-upload");
  workspace.returnSummary.targetTaxYear = 2026;
  const original = { id: documentId, name: "tuition.pdf", kind: "unknown" as const, taxYear: 2026,
    uploadedAt: "2026-11-01T12:00:00.000Z", size: 1400, coverage: "needs-review" as const,
    label: "Unclassified", notes: "Actual fictional original", matchedFixtureId: null, seededFactIds: [] };
  workspace.documents = [original];
  const selected = { ...draft, tuitionCopyDocumentId: documentId, tuitionPrintedBox5: "600.75", tuitionBox5Remainder: documentedBox5Remainder };
  expect(() => confirmJointWagePaperDraft(state, selected, workspace, "estimate")).toThrow(/1098-T/i);
  expect(() => confirmJointWagePaperDraft(state, { ...selected, tuitionAttachment: proof }, undefined, "estimate")).toThrow(/this workspace/i);
  expect(() => confirmJointWagePaperDraft(state, { ...selected, tuitionAttachment: proof, tuitionPrintedBox5: "499.99" },
    workspace, "estimate")).toThrow(/tax-free amount applied/i);
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, { ...selected, tuitionAttachment: proof }, workspace, "estimate");
  const confirmed = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(confirmed);
  const candidate = prepareGuidedJointWageReturn(confirmed);
  assert.ok(candidate);
  expect(candidate.paper).toMatchObject({ originalTuition: proof });
  expect(workspaceMatchesTwoW2Originals(workspace, candidate.paper, true)).toBe(true);
  expect(workspaceMatchesTwoW2Originals(workspace, candidate.paper)).toBe(false);
  expect(calculateGuidedJointReturn(candidate.sources, candidate.workpaper, "2026-12-03", "estimate").lines)
    .toMatchObject({ "16": "4043", "20": "1500", "29": "1000", "34": "2457" });
  expect(guidedFlowForReviewPdfRequest(confirmed)).not.toHaveProperty("federalOrdinaryPaperDraft");
  for (const document of [{ ...original, taxYear: 2025 }, { ...original, kind: "1098-e" as const }]) {
    expect(workspaceMatchesTwoW2Originals({ ...workspace, documents: [document] }, candidate.paper, true)).toBe(false);
  }
  expect(workspaceMatchesTwoW2Originals({ ...workspace, documents: [...workspace.documents, { ...original, id: "extra-file" }] }, candidate.paper, true)).toBe(false);
  const savedDraft = confirmed.federalOrdinaryPaperDraft;
  assert.ok(savedDraft);
  expect(() => confirmJointWagePaperDraft(state, savedDraft, workspace, "paper")).toThrow();
});

it("clears uploaded tuition proof after student, identity or tax-year changes", () => {
  const {state, draft} = twoWageCouple(2026);
  const documentId = "actual-tuition-original";
  state.federalOrdinaryPaperDraft = { ...draft, tuitionCopyDocumentId: documentId, tuitionPrintedBox5: "600.75",
    tuitionBox5Remainder: documentedBox5Remainder, tuitionAttachment: { documentId, sha256: "a".repeat(64) }, confirmation: "confirmed" };
  assert.ok(state.sectionData.credits && state.sectionData["personal-info"]?.spouse);
  const { credits, "personal-info": personal } = state.sectionData;
  const changedInstitution = updateSectionData(state, "credits", { ...credits, education: { ...credits.education,
    aocStudents: credits.education.aocStudents.map(student => ({ ...student,
      institutions: student.institutions?.map(school => ({ ...school, name: "Different College" })),
    })),
  } });
  const changedIdentity = updateSectionData(state, "personal-info", { ...personal, spouse: { ...personal.spouse, lastName: "Other" } });
  for (const changed of [changedInstitution, changedIdentity]) {
    expect(changed.federalOrdinaryPaperDraft?.tuitionAttachment).toBeUndefined();
    expect(changed.federalOrdinaryPaperDraft?.tuitionBox5Remainder).toBeUndefined();
    expect(changed.federalOrdinaryPaperDraft?.confirmation).toBeUndefined();
    expect(changed.federalOrdinaryPaperDraft?.tuitionCopyDocumentId).toBe(documentId);
  }
  expect(setInterviewTaxYear(state, 2026)).toBe(state);
  const restored = setInterviewTaxYear(setInterviewTaxYear(state, 2025), 2026);
  expect(restored.federalOrdinaryPaperDraft?.tuitionAttachment).toBeUndefined();
  expect(restored.federalOrdinaryPaperDraft?.tuitionCopyDocumentId).toBeUndefined();
  expect(restored.federalOrdinaryPaperDraft?.tuitionPrintedBox5).toBeUndefined();
  expect(restored.federalOrdinaryPaperDraft?.tuitionBox5Remainder).toBeUndefined();
  expect(restored.federalOrdinaryPaperDraft?.tuition).toEqual(draft.tuition);
});

it("checks the joint student's printed amounts independently of allocated assistance", async () => {
  const {state, draft} = twoWageCouple(2026);
  const documentId = "actual-tuition-original";
  const workspace = createWorkspaceRecord("joint-tuition-check");
  workspace.documents = [{ id: documentId, name: "tuition.pdf", kind: "unknown", taxYear: 2026,
    uploadedAt: "2026-11-01T12:00:00.000Z", size: 1400, coverage: "needs-review",
    label: "Unclassified", notes: "Actual fictional original", matchedFixtureId: null, seededFactIds: [] }];
  const selected = { ...draft, tuitionCopyDocumentId: documentId, tuitionPrintedBox5: "600.75",
    tuitionBox5Remainder: documentedBox5Remainder, tuition: { ...draft.tuition, termStart: "2027-01-15" } };
  const bytes = await create2026TuitionCopyB({ institutionName: "Example College", studentName: "Casey River",
    studentTin: "234-56-7888", box1: "4,500.00", box5: "600.75", box7: true });
  const proof = { documentId, sha256: createHash("sha256").update(bytes).digest("hex") };
  const read = vi.spyOn(originalCache, "getCachedWorkspaceDocumentFile").mockResolvedValue(new File([bytes], "tuition.pdf"));
  try {
    await expect(inspectJointTuitionOriginal(state, workspace, "private-cache", draft)).resolves.toBeUndefined();
    await expect(inspectJointTuitionOriginal(state, workspace, "private-cache", { ...selected, tuitionBox5Remainder: undefined }))
      .rejects.toThrow(/remaining Box 5/i);
    await expect(inspectJointTuitionOriginal(state, workspace, "private-cache", selected)).resolves.toEqual(proof);
    expect(read).toHaveBeenCalledExactlyOnceWith("private-cache", documentId);
    expect(selected.tuition.scholarships).toBe("500");
    workspace.documents[0].taxYear = null;
    await expect(inspectJointTuitionOriginal(state, workspace, "private-cache", selected)).rejects.toThrow(/confirmed 2026 document year/i);
    expect(read).toHaveBeenCalledTimes(1);
  } finally { read.mockRestore(); }
});
