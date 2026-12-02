/** Spec: spec/federal/form-1040-joint-ordinary-wages.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { confirmJointWagePaperDraft, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { prepareSavedJointWagePacket } from "@/lib/saved-joint-wage-paper";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { printedRows, type PrintedItem } from "../../pdf/printed-page-text";

function jointCase(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  state.segmentation.filingStatus = "mfj";
  const personal = state.sectionData["personal-info"];
  const wages = state.sectionData["income-w2"];
  assert.ok(personal?.standardDeductionFacts && wages);
  personal.spouse = { firstName: "Casey", lastName: "River", ssn: "234-56-7888", dateOfBirth: "1983-01-01",
    usResidencyMonths: "12", employmentValidSsnIssuedByDueDate: true };
  personal.livedWithSpouseAtAnyTimeDuringYear = true;
  Object.assign(personal.standardDeductionFacts, { spouseBlind: false, spouseCanBeClaimedAsDependent: false, spouseDeceased: false });
  const first = wages.entries[0];
  Object.assign(first, { wages: "35000", federalWithheld: "2000", accountHolder: "primary" });
  wages.entries.push({ ...first, accountHolder: "spouse", employerName: "River Storage", employerEin: "23-4567800" });
  const base = ordinaryW2PaperFacts(year);
  const draft = { ...base, secondW2: { copyBDelivery: "separate-paper" as const, copyBDocumentId: "", sourceReference: "Casey W2",
      employeeFirstName: "Casey", employeeMiddleInitial: "J", employeeLastName: "River", employeeSsn: "234-56-7888", copyBConfirmed: true },
    jointWages: { spouseMiddleInitial: "J", spouseOccupation: "Teacher", bothAgreeToFile: true, onlyWagesConfirmed: true,
      spouseCampaignFund: false, spouseMainHome: true, spouseIpPin: false, spouseDigitalAssets: false, spouseWorkAuthorized: year === 2026 ? true : null } };
  return { state, draft };
}

it("requires separate original W-2 ownership and each spouse’s filing choices", () => {
  const { state, draft } = jointCase(2026);
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft);
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  expect(prepareGuidedJointWageReturn(state)).toBeTruthy();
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
  expect(confirmJointWagePaperDraft(state, one).confirmation).toBeTruthy();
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

it("reopens an unmarried parent's completed return and qualifying child schedule", async () => {
  const year = 2025;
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
