/** Spec: spec/federal/form-1040-joint-ordinary-wages.yaml. */
import { calculateJointOrdinaryWageForm1040 } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { confirmJointWagePaperDraft, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { prepareSavedJointWagePacket } from "@/lib/saved-joint-wage-paper";
import { emptyCreditsData, parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { printed1040Amount, printedRows, type PrintedItem } from "../../pdf/printed-page-text";

import { refundableJointInterview } from "../../fixtures/ordinary-joint-refundable";
import { jointBankInterestInterview } from "../../fixtures/ordinary-joint-bank-interest";
import { jointWageInterview as jointCase } from "../../fixtures/ordinary-joint-wages";

it("reconciles the spouse's original initial with the printed joint return", async () => {
  const { state, draft } = jointCase(2025);
  draft.jointWages.spouseMiddleInitial = "E\u0301";
  draft.secondW2.employeeMiddleInitial = "É";
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const workspace = createWorkspaceRecord("joint-initial");
  workspace.returnSummary.targetTaxYear = 2025;
  const packet = await prepareSavedJointWagePacket({ state: reopened, workspace, cacheWorkspaceId: null,
    template: await readFile("forms/blank/2025/f1040.pdf"), observedThrough: "2026-12-03" });
  const [front] = await printedRows(packet.form1040, [1]);
  expect(printed(front, 36, 660, 251)).toBe("Casey É");
});

it("requires separate original W-2 ownership and each spouse’s filing choices", () => {
  const { state, draft } = jointCase(2026);
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft);
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  expect(prepareGuidedJointWageReturn(state)).toBeTruthy();
  const { paperStatutoryEmployee: _priorAnswer, ...legacySpouseOriginal } = draft.secondW2;
  expect(() => confirmJointWagePaperDraft(state, { ...draft, secondW2: legacySpouseOriginal })).toThrow(/statutory employee/);
  expect(() => confirmJointWagePaperDraft(state, { ...draft, secondW2: { ...draft.secondW2, paperStatutoryEmployee: true } }))
    .toThrow(/statutory employee/);
  for (const patch of [{ bothAgreeToFile: false }, { spouseIpPin: true }, { spouseCampaignFund: null },
    { spouseDigitalAssets: true }, { spouseOccupation: "" }, { spouseWorkAuthorized: null }]) {
    expect(() => confirmJointWagePaperDraft(state, { ...draft, jointWages: { ...draft.jointWages, ...patch } })).toThrow();
  }
  const wages = state.sectionData["income-w2"];
  assert.ok(wages);
  wages.entries[1].accountHolder = "primary";
  expect(prepareGuidedJointWageReturn(state)).toBeNull();
  expect(() => confirmJointWagePaperDraft(state, draft)).toThrow();
  wages.entries.splice(1);
  Object.assign(wages.entries[0], { wages: "70000", federalWithheld: "4000" });
  const one = { ...draft, secondW2: undefined };
  expect(() => confirmJointWagePaperDraft(state, one)).toThrow(/no income/);
  expect(confirmJointWagePaperDraft(state, { ...one, jointWages: { ...one.jointWages, noIncomeSpouse: "spouse" } }).confirmation).toBeTruthy();
});

function printed(items: PrintedItem[], x: number, y: number, right = 576, height = 14) {
  return items.filter(item => item.transform[4] >= x && item.transform[4] < right && item.transform[5] >= y && item.transform[5] < y+height)
    .map(item => item.str.trim()).join("");
}

it("prints both joint-return identities and their occupations after reopen", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = jointCase(year);
    state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("joint-wages");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedJointWagePacket({ state: reopened, workspace, cacheWorkspaceId: null,
      template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-02" });
    const [front, back] = await printedRows(packet.form1040, [1,2]);
    expect(printed(front,36,660,251)).toBe("Casey J");
    expect(printed(front,253,660,468)).toBe("River");
    expect(printed(front,469,660)).toBe("234567888");
    expect(printed(front,504,330)).toBe("70000");
    expect(printed(back,504,year === 2025 ? 624 : 612)).toBe(year === 2025 ? "4146" : "4043");
    expect(printed(back,504,year === 2025 ? 228 : 198)).toBe(year === 2025 ? "146" : "43");
    expect(printed(back,year === 2025 ? 325 : 310.6,year === 2025 ? 96 : 90,417)).toBe("Teacher");
  }
});

it("reopens a joint family's complete dependent and Schedule 8812 on the annual printed pages", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = jointCase(year);
    const personal = state.sectionData["personal-info"]!;
    personal.dependentCount = "1";
    personal.dependentCountConfirmedForYear = undefined;
    personal.employmentValidSsnIssuedByDueDate = true;
    personal.childTaxCredit = { bonaFidePuertoRicoResident: false, puertoRicoExcludedIncome: "0", form4563ExcludedIncome: "0" };
    personal.dependents = [{ firstName: "Avery", lastName: "River", ssn: "345-67-8910", dateOfBirth: "2017-04-07",
      monthsLivedWithYou: "12", relationship: "child", qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForEIC: true, qualifiesForODC: false }];
    const family = { ...draft, jointWages: { ...draft.jointWages, onlyWagesConfirmed: undefined, child: { sourceReference: "Family records",
      relationship: "Daughter" as const, sharedUsHomeConfirmed: true, dependencyTestsConfirmed: true, noForm8862Required: true,
      fullTimeStudent: true, permanentlyDisabled: false, ordinaryWagesAndChildCreditOnly: true } } };
    state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, family);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("joint-family");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedJointWagePacket({ state: reopened, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-02",
      template: await readFile(`forms/blank/${year}/f1040.pdf`), schedule8812Template: await readFile(`forms/blank/${year}/f1040s8.pdf`),
      refundElection: { taxYear: year, refundAmount: year === 2025 ? "2054" : "2157", routingNumber: "021000021", accountNumber: "0007654", accountType: "checking", confirmed: true } });
    assert.ok("schedule8812" in packet && packet.schedule8812 instanceof Uint8Array);
    const [front, back] = await printedRows(packet.form1040, [1,2]);
    const y = year === 2025 ? 471 : 463;
    for (const [index, value] of ["Avery", "River", "345678910", "Daughter"].entries()) expect(printed(front,145,y - 12*index,251,11.5)).toBe(value);
    expect(printed(back,504,year === 2025 ? 588 : 576)).toBe("2200");
    const [schedule] = await printedRows(packet.schedule8812,[1,2]);
    expect(schedule.some(item => item.str === "2200")).toBe(true);
    personal.dependents[0].firstName = "Morgan";
    expect(prepareGuidedJointWageReturn(state)).toBeNull();
  }
});

function unmarriedParent(year:2025|2026) {
  const state = ordinaryW2Interview(year);
  state.segmentation.filingStatus = "hoh";
  const personal = state.sectionData["personal-info"]!;
  personal.dependentCount = "1";
  personal.employmentValidSsnIssuedByDueDate = true;
  personal.childTaxCredit = { bonaFidePuertoRicoResident: false, puertoRicoExcludedIncome: "0", form4563ExcludedIncome: "0" };
  personal.dependents = [{ firstName: "Avery", lastName: "Example", ssn: "345-67-8910", dateOfBirth: "2017-04-07",
    monthsLivedWithYou: "12", relationship: "child", qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForEIC: true, qualifiesForODC: false }];
  Object.assign(state.sectionData["income-w2"]!.entries[0], { wages: "70000", federalWithheld: "4000" });
  const facts = { ...ordinaryW2PaperFacts(year), household: {
    sourceReference: "Annual household cost ledger", totalCost: "30000", paidByTaxpayer: "22000", unmarriedAtYearEnd: true,
    child: { sourceReference: "Family records", relationship: "Daughter" as const, sharedUsHomeConfirmed: true,
      dependencyTestsConfirmed: true, noForm8862Required: true, fullTimeStudent: true, permanentlyDisabled: false, ordinaryWagesAndChildCreditOnly: true } } };
  return { state, facts };
}
it("reopens an unmarried parent's completed return and qualifying child schedule", async () => {
  const year = 2025;
  const {state,facts} = unmarriedParent(year);
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, facts);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const workspace = createWorkspaceRecord("unmarried-parent");
  workspace.returnSummary.targetTaxYear = year;
  const packet = await prepareSavedJointWagePacket({ state: reopened, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-02",
    template: await readFile("forms/blank/2025/f1040.pdf"), schedule8812Template: await readFile("forms/blank/2025/f1040s8.pdf"),
    refundElection: { taxYear: year, refundAmount: "975", routingNumber: "021000021", accountNumber: "0007654", accountType: "checking", confirmed: true } });
  assert.ok("schedule8812" in packet && packet.schedule8812 instanceof Uint8Array);
  const [front,back] = await printedRows(packet.form1040, [1,2]);
  expect(printed(front,145,471,251,11.5)).toBe("Avery");
  expect(printed(front,36,660,251)).toBe("");
  expect(printed(back,504,552,576,11.5)).toBe("3025");
  const [schedule] = await printedRows(packet.schedule8812, [1,2]);
  expect(printed(schedule,504,456,576,11.5)).toBe("200000");
});

it("reopens both original children in the correct Form 1040 columns", async () => {
  const year = 2026;
  const { state,draft } = jointCase(year);
  const personal = state.sectionData["personal-info"]!;
  personal.dependentCount = "2";
  personal.dependentCountConfirmedForYear = undefined;
  personal.employmentValidSsnIssuedByDueDate = true;
  personal.childTaxCredit = { bonaFidePuertoRicoResident: false, puertoRicoExcludedIncome: "0", form4563ExcludedIncome: "0" };
  const common = { monthsLivedWithYou: "12", relationship: "child" as const, qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForEIC: true, qualifiesForODC: false };
  personal.dependents = [{ ...common, firstName: "Avery", lastName: "River", ssn: "345-67-8910", dateOfBirth: "2017-04-07" },
    { ...common, firstName: "Morgan", lastName: "Example", ssn: "456-78-9012", dateOfBirth: "2022-01-12" }];
  for (const row of state.sectionData["income-w2"]!.entries) Object.assign(row, { wages: "45000", federalWithheld: "2000" });
  const childProof = { sourceReference: "Household records for Avery", relationship: "Daughter" as const, sharedUsHomeConfirmed: true, dependencyTestsConfirmed: true,
    noForm8862Required: true, fullTimeStudent: true, permanentlyDisabled: false, ordinaryWagesAndChildCreditOnly: true };
  const family = { ...draft, jointWages: { ...draft.jointWages, onlyWagesConfirmed: undefined, child: childProof,
    secondChild: { ...childProof, sourceReference: "Records for Morgan", relationship: "Son" as const, fullTimeStudent: false } } };
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, family);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const workspace = createWorkspaceRecord("two-children");
  workspace.returnSummary.targetTaxYear = year;
  const packet = await prepareSavedJointWagePacket({ state: reopened, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-02",
    template: await readFile("forms/blank/2026/f1040.pdf"), schedule8812Template: await readFile("forms/blank/2026/f1040s8.pdf"),
    refundElection: { taxYear: year, refundAmount: "1957", routingNumber: "021000021", accountNumber: "0007654", accountType: "checking", confirmed: true } });
  assert.ok("schedule8812" in packet && packet.schedule8812 instanceof Uint8Array);
  const [front] = await printedRows(packet.form1040, [1,2]);
  expect(printed(front,145,463,251,11.5)).toBe("Avery");
  expect(printed(front,252,463,360,11.5)).toBe("Morgan");
  expect(printed(front,252,439,360,11.5)).toBe("456789012");
  const [schedule] = await printedRows(packet.schedule8812,[1,2]);
  expect(printed(schedule,410,576,482,11.5)).toBe("2");
  expect(printed(schedule,504,336,576,11.5)).toBe("4400");
  personal.dependents.reverse();
  expect(prepareGuidedJointWageReturn(state)).toBeNull();
});

// Spec: spec/federal/ordinary-head-household-daycare.yaml
it.each([2025,2026] as const)("reopens the parent's documented care payment and prints the provider and care credit for %i", async year => {
  const {state,facts} = unmarriedParent(year);
  const dependentCare = { expenses:"3600", qualifyingIndividuals:"1", primaryEarnedIncome:"70000", excludedDependentCareBenefits:"0",
    eligibilityConfirmed:true, priorYearExpenseCredit:"0", sourceFactsConfirmed:true, receivedBenefits:false, usesDeemedIncome:false,
    providers:[{name:"Example Daycare",address:"100 Example St, Harrisburg, PA 17101",identifierType:"tin" as const,taxId:"23-4567890",householdEmployee:false,amountPaid:"3600"}],
    qualifyingPersons:[{firstName:"Avery",lastName:"Example",identifierType:"tax_id" as const,taxId:"345-67-8910",over12Disabled:false,qualifyingPersonConfirmed:true,qualifiedExpenses:"3600"}] };
  state.sectionData.credits = {...structuredClone(emptyCreditsData),dependentCare};
  const daycare = {reference:"Settled daycare payment 19",careFrom:year+"-06-01",careThrough:year+"-08-31",paidOn:year+"-09-01",
    street:"100 Example St",city:"Harrisburg",state:"PA",zip:"17101",eligibleCenterAndWorkConfirmed:true,taxpayerPaidEligibleExpensesConfirmed:true,onlyDaycareAndChildCreditConfirmed:true};
  expect(()=>confirmJointWagePaperDraft(state,facts)).toThrow();
  const draft = {...facts,household:{...facts.household,child:{...facts.household.child,ordinaryWagesAndChildCreditOnly:undefined},daycare}};
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state,draft);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const workspace=createWorkspaceRecord("single-parent-with-care");
  workspace.returnSummary.targetTaxYear=year;
  const blank = (form:string) => readFile("forms/blank/"+year+"/"+form+".pdf");
  const input = {state:reopened,workspace,cacheWorkspaceId:null,observedThrough:"2026-12-02",template:await blank("f1040"),
    schedule8812Template:await blank("f1040s8"),form2441Template:await blank(year===2025?"f2441":"f2441-draft"),schedule3Template:await blank("f1040s3"),
    refundElection:{taxYear:year,refundAmount:year===2025?"1575":"2099",routingNumber:"021000021",accountNumber:"0007654",accountType:"checking" as const,confirmed:true as const}};
  const packet = await prepareSavedJointWagePacket(input);
  assert.ok("form2441" in packet && packet.form2441 && "schedule3" in packet && packet.schedule3);
  const [care] = await printedRows(packet.form2441,[year===2025?1:2]);
  for(const value of ["Example Daycare","234567890","Avery","345678910","100 Example St","3600",year===2025?"600":"1050"]) expect(care.map(item=>item.str)).toContain(value);
  await expect(prepareSavedJointWagePacket({...input,form2441Template:await blank("f1040")})).rejects.toThrow(/annual/);
  reopened.sectionData.credits!.dependentCare.providers![0].name = "Different provider";
  expect(prepareGuidedJointWageReturn(reopened)).toBeNull();
});

it("binds the named spouse with no income to the sole employee Copy B", async () => {
  for (const year of [2025, 2026] as const) {
    for (const earner of ["primary", "spouse"] as const) {
      const { state, draft } = jointCase(year);
      const other = earner === "primary" ? "spouse" : "primary";
      const wages = state.sectionData["income-w2"]!.entries;
      wages.splice(earner === "primary" ? 1 : 0, 1);
      const first = earner === "primary" ? draft : { ...draft, ...draft.secondW2 };
      const one = { ...first, secondW2: undefined, jointWages: { ...draft.jointWages, noIncomeSpouse: other } } as const;
      expect(() => confirmJointWagePaperDraft(state, { ...one, jointWages: { ...one.jointWages, noIncomeSpouse: earner } })).toThrow(/no income/);
      state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, one);
      const reopened = parseGuidedFlowState(JSON.stringify(state));
      assert.ok(reopened);
      const prepared = prepareGuidedJointWageReturn(reopened);
      assert.ok(prepared);
      expect(prepared.sources.w2s).toHaveLength(1);
      const changed = { ...prepared.workpaper, noIncomeSpouse: undefined };
      expect(() => calculateJointOrdinaryWageForm1040(prepared.sources, changed, "2026-12-02")).toThrow(/no income/);
      const refund = year === 2025 ? "1647" : "1719";
      const workspace = createWorkspaceRecord("one-joint-wage-" + earner); workspace.returnSummary.targetTaxYear = year;
      const packet = await prepareSavedJointWagePacket({ state: reopened, workspace, cacheWorkspaceId: null,
        observedThrough: "2026-12-02", template: await readFile(`forms/blank/${year}/f1040.pdf`),
        refundElection: { taxYear: year, refundAmount: refund, routingNumber: "021000021", accountNumber: "01344987", accountType: "checking", confirmed: true } });
      expect(packet.employeeCopyBs).toEqual([undefined]);
      const [front, back] = await printedRows(packet.form1040, [1, 2]);
      expect(front.map(item => item.str)).toEqual(expect.arrayContaining(["Jordan A", "Example", "Casey J", "River"]));
      expect(printed1040Amount(front, "1a")).toBe("35000");
      expect(printed1040Amount(back, "12e")).toBe(year === 2025 ? "31500" : "32200");
      expect(printed1040Amount(back, "16")).toBe(year === 2025 ? "353" : "281");
      expect(printed1040Amount(back, "35a")).toBe(refund);
      reopened.sectionData["income-w2"]!.entries[0].accountHolder = other;
      expect(prepareGuidedJointWageReturn(reopened)).toBeNull();
    }
  }
});

it("reopens two earners with one child and savings on the annual printed forms", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = jointBankInterestInterview(year);
    const personal = state.sectionData["personal-info"]!;
    personal.dependentCount = "1";
    personal.dependentCountConfirmedForYear = undefined;
    personal.employmentValidSsnIssuedByDueDate = true;
    personal.childTaxCredit = { bonaFidePuertoRicoResident: false, puertoRicoExcludedIncome: "0", form4563ExcludedIncome: "0" };
    personal.dependents = [{ firstName: "Avery", lastName: "River", ssn: "345-67-8910", dateOfBirth: "2017-04-07",
      monthsLivedWithYou: "12", relationship: "child", qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForEIC: true, qualifiesForODC: false }];
    const child = { sourceReference: "Child residence and birth records", relationship: "Daughter" as const,
      sharedUsHomeConfirmed: true, dependencyTestsConfirmed: true, noForm8862Required: true, fullTimeStudent: false, permanentlyDisabled: false };
    const family = { ...draft, jointWages: { ...draft.jointWages, jointWagesAndInterestOnlyConfirmed: false,
      jointWagesInterestAndChildCreditConfirmed: true, child } };
    state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, family);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("family-savings"); workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedJointWagePacket({state: reopened, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-03",
      template: await readFile(`forms/blank/${year}/f1040.pdf`), schedule8812Template: await readFile(`forms/blank/${year}/f1040s8.pdf`),
      scheduleBTemplate: await readFile(`forms/blank/${year}/f1040sb.pdf`),
      refundElection: { taxYear: year, refundAmount: year === 2025 ? "1850" : "1953", routingNumber:"021000021",accountNumber:"0007654",accountType:"checking",confirmed:true }});
    assert.ok("schedule8812" in packet && packet.schedule8812 && "scheduleB" in packet && packet.scheduleB instanceof Uint8Array);
    const [front, back] = await printedRows(packet.form1040,[1,2]);
    expect(printed(front,145,year===2025?471:463,251,11.5)).toBe("Avery");
    expect(printed(front,504,330)).toBe("70000");
    expect(printed(front,504,210)).toBe("1701");
    const row = (y2025:number, y2026:number) => printed(back,504,year===2025 ? y2025 : y2026);
    expect(row(744,744)).toBe("71701");
    expect(row(624,612)).toBe(year===2025 ? "4350" : "4247");
    expect(row(588,576)).toBe("2200");
    expect(row(528,492)).toBe(year===2025 ? "2150" : "2047");
    expect(row(468,432)).toBe("4000");
    expect(row(288,246)).toBe(year===2025 ? "1850" : "1953");
    const [schedule] = await printedRows(packet.schedule8812,[1]);
    expect(schedule.some(item => item.str === "71701")).toBe(true);
    const [bank] = await printedRows(packet.scheduleB,[1]); expect(bank.some(item => item.str === "Domestic Savings Bank")).toBe(true);
    for (const patch of [{ jointWagesInterestAndChildCreditConfirmed:false },{ jointWagesAndInterestOnlyConfirmed:true },
      { child:{...child,ordinaryWagesAndChildCreditOnly:true} },{child:{...child,sourceReference:draft.jointWages.bankStatementReference}},
      {bankRecipientLastFour:"9999"}]) {
      expect(()=>confirmJointWagePaperDraft(state,{...family,jointWages:{...family.jointWages,...patch}})).toThrow();
    }
    const bankEntry = state.sectionData["income-investments"]!.interestEntries[0];
    bankEntry.interestIncome = "1500";
    state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, family);
    const atThreshold = await prepareSavedJointWagePacket({ state, workspace, cacheWorkspaceId:null, observedThrough:"2026-12-03",
      template:await readFile(`forms/blank/${year}/f1040.pdf`), schedule8812Template:await readFile(`forms/blank/${year}/f1040s8.pdf`),
      refundElection: { taxYear:year,refundAmount:year===2025?"1874":"1977",routingNumber:"021000021",accountNumber:"0007654",accountType:"checking",confirmed:true } });
    expect("schedule8812" in atThreshold && atThreshold.schedule8812).toBeInstanceOf(Uint8Array);
    expect("scheduleB" in atThreshold && atThreshold.scheduleB).toBeUndefined();
    bankEntry.interestIncome = "1500.01";
    expect(prepareGuidedJointWageReturn(state)).toBeNull();
    state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, family);
    expect(prepareGuidedJointWageReturn(state)?.sources).toHaveProperty("scheduleBPartThree");
    personal.dependents[0].firstName="Morgan";
    expect(prepareGuidedJointWageReturn(state)).toBeNull();
  }
});

it("reopens the one-earner joint return with earned income and additional child credits",async()=>{
  for (const year of [2025,2026] as const) for (const earner of ["primary","spouse"] as const) {
    const {state,family,history,today,joint}=refundableJointInterview(year,earner);
    state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,family);
    const reopened=parseGuidedFlowState(JSON.stringify(state));assert.ok(reopened);
    const workspace=createWorkspaceRecord("joint-refundable-child");workspace.returnSummary.targetTaxYear=year;
    const blank=(stem:string)=>readFile(`forms/blank/${year}/${stem}.pdf`);
    const packet=await prepareSavedJointWagePacket({state:reopened,workspace,cacheWorkspaceId:null,observedThrough:today,template:await blank("f1040"),
      schedule8812Template:await blank("f1040s8"),scheduleEicTemplate:await blank("f1040sei"),schedule3ATemplate:year===2026?await blank("f1040s3a-draft"):undefined,
      refundElection:{taxYear:year,refundAmount:year===2025?"7300":"7509",routingNumber:"021000021",accountNumber:"0007654",accountType:"checking",confirmed:true}});
    assert.ok("schedule8812" in packet && packet.schedule8812 && "scheduleEic" in packet && packet.scheduleEic);
    const [,back]=await printedRows(packet.form1040,[1,2]); const row=(a:number,b:number)=>printed(back,504,year===2025?a:b);
    expect(row(624,612)).toBe(year===2025?"353":"281");expect(row(588,576)).toBe(year===2025?"353":"281");
    expect(row(528,492)).toBe("0");expect(row(288,246)).toBe(year===2025?"7300":"7509");
    expect((await printedRows(packet.scheduleEic,[1]))[0].some(i=>i.str==="Avery River")).toBe(true);
    expect((await printedRows(packet.schedule8812,[2]))[0].some(i=>i.str==="1700")).toBe(true);
    expect("schedule3A" in packet && Boolean(packet.schedule3A)).toBe(year===2026);
    for (const change of [{noIncomeSpouse:earner},{child:{...joint.child,noForm8862Required:false}},
      {refundableChild:{...joint.refundableChild,childTimelySsnConfirmed:false}},...(year===2026?[{refundableChild:{...joint.refundableChild,spouseUsCitizenConfirmed:undefined}}]:[])]) {
      expect(()=>confirmJointWagePaperDraft(state,{...family,jointWages:{...joint,...change}})).toThrow();
    }
    history.filers?.pop();expect(prepareGuidedJointWageReturn(state)).toBeNull();expect(()=>confirmJointWagePaperDraft(state,family)).toThrow();
  }
});

it.each([2025, 2026] as const)("reconciles the annual plans separately for both spouses, including the joint credit threshold", year => {
  const {state, draft} = jointCase(year);
  const wages = state.sectionData["income-w2"];
  assert.ok(wages);
  Object.assign(wages.entries[0], {wages: "50000", box12CodeAA: "15000", federalWithheld: "3400",
    socialSecurityWages: "50000", socialSecurityWithheld: "3100", medicareWages: "50000", medicareWithheld: "725"});
  Object.assign(wages.entries[1], {wages: "40000", box12CodeD: "15000", federalWithheld: "2800",
    socialSecurityWages: "55000", socialSecurityWithheld: "3410", medicareWages: "55000", medicareWithheld: "797.50"});
  const spouse = {plan: "traditional-non-simple-401k" as const, totalElectiveDeferrals: "15000",
    planSourceReference: "Casey annual plan", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true};
  const primary = {...spouse, plan: "non-simple-401k-with-designated-roth" as const, planSourceReference: "Jordan annual plan"};
  const joint = {...draft, jointWages: {...draft.jointWages, retirementPlans: {primary, spouse}}};
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, joint);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const current = prepareGuidedJointWageReturn(reopened);
  assert.ok(current);
  const result = calculateJointOrdinaryWageForm1040(current.sources, current.workpaper, "2026-12-03");
  expect(result.lines).toMatchObject({"1a":"90000", "25a":"6200", "16":year === 2025 ? "6546" : "6443"});
  state.federalOrdinaryPaperDraft.jointWages = {...joint.jointWages, retirementPlans: {primary, spouse: {...spouse, onlyPlanConfirmed: false}}};
  expect(prepareGuidedJointWageReturn(state)).toBeNull();
  for (const plans of [{primary}, {spouse}, {primary:spouse,spouse:primary},
    {primary,spouse:{...spouse,planSourceReference:primary.planSourceReference}}]) {
    expect(() => confirmJointWagePaperDraft(state,{...joint,jointWages:{...joint.jointWages,retirementPlans:plans}})).toThrow();
  }
  wages.entries[1].wages = year === 2025 ? "29000.49" : "30500.49";
  expect(() => confirmJointWagePaperDraft(state, joint)).toThrow(/8880/);
  wages.entries[1].wages = year === 2025 ? "29000.50" : "30500.50";
  expect(() => confirmJointWagePaperDraft(state, joint)).not.toThrow();
  wages.entries[1].box12CodeD = year === 2025 ? "23500.01" : "24500.01";
  expect(() => confirmJointWagePaperDraft(state,{...joint,jointWages:{...joint.jointWages,
    retirementPlans:{primary,spouse:{...spouse,totalElectiveDeferrals:wages.entries[1].box12CodeD}}}})).toThrow(/deferral/);
});
