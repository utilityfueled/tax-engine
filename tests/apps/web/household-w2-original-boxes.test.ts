/** Spec: spec/federal/form-1040-two-ordinary-w2-paper.yaml. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parseGuidedFlowState, emptyCreditsData } from "@/lib/guided-interview-flow";
import type { GuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { confirmJointWagePaperDraft } from "@/lib/guided-joint-wage-paper";
import { confirmTwoEmployerPaperDraft, inspectTwoEmployerOriginal } from "@/lib/guided-two-employer-paper";
import { prepareSavedJointWagePacket } from "@/lib/saved-joint-wage-paper";
import { prepareSavedTwoEmployerPaperPacket } from "@/lib/saved-two-employer-paper-packet";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { printedRows } from "../../pdf/printed-page-text";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";

import { employeeDaycareInterview } from "../../guided-interview/ordinary-employee-daycare";

type Household = "single" | "mfj" | "hoh";

function expectOriginalCopy(actual: Uint8Array | undefined, original: Uint8Array) {
  assert.ok(actual, "Expected the employee’s original Copy B");
  expect(Buffer.compare(actual, original)).toBe(0);
}

async function withCopyB(year: 2025 | 2026, status: Household, box12: readonly (readonly [string, string])[], daycareBenefits?: string, employeePlan = false,
  payrollOverride: {socialSecurityWithheld?: string; medicareWages?: string} = {}) {
  const state = ordinaryW2Interview(year);
  const facts: GuidedFederalOrdinaryPaperDraft = ordinaryW2PaperFacts(year);
  const person = state.sectionData["personal-info"];
  const wages = state.sectionData["income-w2"];
  assert.ok(person?.standardDeductionFacts && wages);
  state.segmentation.filingStatus = status;
  Object.assign(wages.entries[0], {wages: "35000", federalWithheld: "2000"});
  if (status === "hoh") {
    person.dependentCount = "1";
    person.employmentValidSsnIssuedByDueDate = true;
    person.childTaxCredit = {bonaFidePuertoRicoResident: false, puertoRicoExcludedIncome: "0", form4563ExcludedIncome: "0"};
    person.dependents = [{firstName: "Avery", lastName: "Example", ssn: "345-67-8910", dateOfBirth: "2017-04-07",
      monthsLivedWithYou: "12", relationship: "child", qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForEIC: true, qualifiesForODC: false}];
    Object.assign(wages.entries[0], {wages: "70000", federalWithheld: year === 2025 ? "3000" : "2000"});
    facts.household = {sourceReference: "Annual rent and household costs", totalCost: "30000", paidByTaxpayer: "22000", unmarriedAtYearEnd: true,
      child: {sourceReference: "Family records", relationship: "Daughter", sharedUsHomeConfirmed: true, dependencyTestsConfirmed: true,
        noForm8862Required: true, fullTimeStudent: true, permanentlyDisabled: false, ordinaryWagesAndChildCreditOnly: true}};
  } else {
    wages.entries.push({...wages.entries[0], accountHolder: status === "mfj" ? "spouse" : "primary",
      employerName: "River Storage", employerEin: "23-4567800"});
    facts.secondW2 = {copyBDelivery: "uploaded-original", copyBDocumentId: "", sourceReference: "Second W-2",
      employeeFirstName: status === "mfj" ? "Casey" : "Jordan", employeeMiddleInitial: status === "mfj" ? "J" : "A",
      employeeLastName: status === "mfj" ? "River" : "Example", employeeSsn: status === "mfj" ? "234-56-7888" : "111-22-3333", copyBConfirmed: true};
    if (status === "mfj") {
      person.spouse = {firstName: "Casey", lastName: "River", ssn: "234-56-7888", dateOfBirth: "1983-01-01",
        usResidencyMonths: "12", employmentValidSsnIssuedByDueDate: true};
      person.livedWithSpouseAtAnyTimeDuringYear = true;
      Object.assign(person.standardDeductionFacts, {spouseBlind: false, spouseCanBeClaimedAsDependent: false, spouseDeceased: false});
      facts.jointWages = {spouseMiddleInitial: "J", spouseOccupation: "Teacher", bothAgreeToFile: true, onlyWagesConfirmed: true,
        spouseCampaignFund: false, spouseMainHome: true, spouseIpPin: false, spouseDigitalAssets: false, spouseWorkAuthorized: year === 2026 ? true : null};
    } else {
      facts.twoEmployersConfirmed = true;
      Object.assign(wages.entries[0], {wages: "15000.25", federalWithheld: "899.25", socialSecurityWages: "15000.25",
        medicareWages: "15000.25", socialSecurityWithheld: "930.02", medicareWithheld: "217.50"});
      Object.assign(wages.entries[1], {wages: "20000.25", federalWithheld: "1100.25", socialSecurityWages: "20000.25",
        medicareWages: "20000.25", socialSecurityWithheld: "1240.02", medicareWithheld: "290.00"});
    }
  }

  if (daycareBenefits !== undefined && facts.household?.child) {
    wages.entries[0].federalWithheld = "1900";
    state.sectionData.credits = {...structuredClone(emptyCreditsData), dependentCare: {
      expenses: "3600", qualifyingIndividuals: "1", primaryEarnedIncome: "70000", excludedDependentCareBenefits: "0",
      eligibilityConfirmed: true, priorYearExpenseCredit: "0", sourceFactsConfirmed: true, receivedBenefits: false, usesDeemedIncome: false,
      providers: [{name: "Example Daycare", address: "100 Example St, Harrisburg, PA 17101", identifierType: "tin", taxId: "23-4567890", householdEmployee: false, amountPaid: "3600"}],
      qualifyingPersons: [{firstName: "Avery", lastName: "Example", identifierType: "tax_id", taxId: "345-67-8910", over12Disabled: false, qualifyingPersonConfirmed: true, qualifiedExpenses: "3600"}],
    }};
    facts.household.child.ordinaryWagesAndChildCreditOnly = undefined;
    facts.household.daycare = {reference: "Settled daycare payment", careFrom: year + "-06-01", careThrough: year + "-08-31", paidOn: year + "-09-01",
      street: "100 Example St", city: "Harrisburg", state: "PA", zip: "17101", eligibleCenterAndWorkConfirmed: true,
      taxpayerPaidEligibleExpensesConfirmed: true, onlyDaycareAndChildCreditConfirmed: true};
  }

  if (employeePlan) {
    const identified = employeeDaycareInterview(year);
    Object.assign(state, identified.state);
    Object.assign(facts, identified.facts);
  }

  const index = status === "hoh" ? 0 : 1;
  const paper = facts.secondW2 ?? facts;
  const wage = state.sectionData["income-w2"]!.entries[index];
  const bytes = await ordinaryW2CopyB(year, {employeeSsn: paper.employeeSsn, employerEin: wage.employerEin,
    firstNameAndInitial: paper.employeeFirstName + " " + paper.employeeMiddleInitial, lastName: paper.employeeLastName,
    socialSecurityWages: wage.socialSecurityWages, socialSecurityWithheld: wage.socialSecurityWithheld,
    medicareWages: wage.medicareWages, medicareWithheld: wage.medicareWithheld, ...payrollOverride,
    wages: wage.wages.includes(".") ? wage.wages : wage.wages + ".00",
    federalWithheld: wage.federalWithheld.includes(".") ? wage.federalWithheld : wage.federalWithheld + ".00", box12, dependentCareBenefits: daycareBenefits});
  const file = new File([bytes], "employee-copy-b.pdf", {type: "application/pdf"});
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("family-" + year + status), await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear = year;
  expect(workspace.documents[0]).toMatchObject({taxYear: year, kind: "w2", matchedFixtureId: null});
  const documentId = workspace.documents[0].id;
  Object.assign(paper, {copyBDelivery: "uploaded-original", copyBDocumentId: documentId, sourceReference: "workspace-copy-b:" + documentId});
  await cacheWorkspaceDocumentFiles(workspace.id, [{documentId, file}]);
  async function confirm() {
    return inspectTwoEmployerOriginal(state, workspace, workspace.id, paper, index);
  }
  async function packet(attachment: {documentId: string; sha256: string}) {
    paper.attachment = attachment;
    const bind = status === "single" ? confirmTwoEmployerPaperDraft : confirmJointWagePaperDraft;
    state.federalOrdinaryPaperDraft = bind(state, facts);
    const saved = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(saved);
    const input = {state: saved, workspace, cacheWorkspaceId: workspace.id, observedThrough: "2026-12-02",
      template: await readFile(`forms/blank/${year}/f1040.pdf`)};
    if (status === "single") return prepareSavedTwoEmployerPaperPacket(input);
    const careForms = daycareBenefits === undefined ? {} : {form2441Template: await readFile(`forms/blank/${year}/${year === 2025 ? "f2441" : "f2441-draft"}.pdf`),
      schedule3Template: await readFile(`forms/blank/${year}/f1040s3.pdf`)};
    const refundElection = employeePlan ? {taxYear: year, refundAmount: year === 2025 ? "1335" : "1679",
      routingNumber: "021000021", accountNumber: "0007654", accountType: "checking" as const, confirmed: true as const} : undefined;
    return prepareSavedJointWagePacket({...input, ...careForms, refundElection, schedule8812Template: await readFile(`forms/blank/${year}/f1040s8.pdf`)});
  }
  return {state, facts, workspace, index, bytes, confirm, packet, attachment: {documentId, sha256: createHash("sha256").update(bytes).digest("hex")}};
}

it("prints the second employer's original Roth W-2 after reconciling the sole annual plan", async () => {
  const source = await withCopyB(2026, "single", [["AA", "3000.00"]]);
  try {
    const jobs = source.state.sectionData["income-w2"]?.entries;
    assert.ok(jobs);
    Object.assign(jobs[0], { wages: "35000", federalWithheld: "3300", socialSecurityWages: "35000",
      socialSecurityWithheld: "2170", medicareWages: "35000", medicareWithheld: "507.50" });
    jobs[1].box12CodeAA = "3000";
    source.facts.traditional401k = { plan: "non-simple-401k-with-designated-roth", planSourceReference: "Second employer annual plan record",
      totalElectiveDeferrals: "3000", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true };
    const verified = await source.confirm();
    assert.ok(verified.attachment);
    const packet = await source.packet(verified.attachment);
    expect(packet.lines).toMatchObject({ "1a": "55000", "16": "4423", "25a": "4400", "37": "23" });
    expectOriginalCopy(packet.employeeCopyBs[1], source.bytes);
    jobs[1].box12CodeAA = "2999";
    await expect(source.confirm()).rejects.toThrow(/Box 12 Code AA/);
  } finally { await deleteCachedWorkspaceDocumentFiles(source.workspace.id); }
});

describe.each([2025, 2026] as const)("annual %i original", year => {
  describe.each(["single", "mfj", "hoh"] as const)("%s wage return", status => {
    it("requires HSA review for the employee's uploaded Code W before confirmation and on reopened paper", async () => {
      const source = await withCopyB(year, status, [["",""], ["W","900.35"]]);
      try {
        const decision = (job: Promise<unknown>) => job.then(() => "accepted", (error: Error) => error.message);
        expect.soft(await decision(source.confirm()), "initial original check").toMatch(/Box 12|HSA/);
        expect.soft(await decision(source.packet(source.attachment)), "unchanged legacy attachment").toMatch(/Box 12|HSA/);
      } finally { await deleteCachedWorkspaceDocumentFiles(source.workspace.id); }
    });
    it("keeps a confirmed ordinary Copy B in the correct employee's packet after reopening", async () => {
      const source = await withCopyB(year, status, [["DD", "8000.50"], ["W", "0.00"]]);
      try {
        const verified = await source.confirm();
        assert.ok(verified.attachment);
        const packet = await source.packet(verified.attachment);
        expectOriginalCopy(packet.employeeCopyBs[source.index], source.bytes);
        if (source.index === 1) expect(packet.employeeCopyBs[0]).toBeUndefined();
      } finally { await deleteCachedWorkspaceDocumentFiles(source.workspace.id); }
    });
  });
});

it.each([["D", "650.25"], ["AA", "100.33"], ["TT", "450.00"], ["W", ""]] as const)(
  "holds unsupported or ambiguous Box 12 code %s on the second employer original", async (code, amount) => {
    const source = await withCopyB(2026, "single", [[code, amount]]);
    try {
      await expect(source.confirm()).rejects.toThrow(/Box 12/);
      await expect(source.packet(source.attachment)).rejects.toThrow(/Box 12/);
    } finally { await deleteCachedWorkspaceDocumentFiles(source.workspace.id); }
  });

describe.each([2025, 2026] as const)("single parent's %i daycare records", year => {
  it("checks original dependent-care benefits before confirming or printing the no-benefits Form 2441", async () => {
    const source = await withCopyB(year, "hoh", [], "1200.00");
    try {
      const decision = (job: Promise<unknown>) => job.then(() => "accepted", (error: Error) => error.message);
      expect.soft(await decision(source.confirm())).toMatch(/Box 10|dependent care benefits/i);
      expect.soft(await decision(source.packet(source.attachment))).toMatch(/Box 10|dependent care benefits/i);
    } finally { await deleteCachedWorkspaceDocumentFiles(source.workspace.id); }
  });

  it.each(["", "0.00"])("prints the unchanged daycare credit for a blank or zero Copy B benefit (%s)", async value => {
    const source = await withCopyB(year, "hoh", [], value);
    try {
      const verified = await source.confirm();
      assert.ok(verified.attachment);
      const packet = await source.packet(verified.attachment);
      assert.ok("form2441" in packet && packet.form2441);
      const [page] = await printedRows(packet.form2441, [year === 2025 ? 1 : 2]);
      expect(page.map(item => item.str)).toContain(year === 2025 ? "600" : "1050");
    } finally { await deleteCachedWorkspaceDocumentFiles(source.workspace.id); }
  });
});

describe.each([2025, 2026] as const)("single parent's %i employee FSA original", year => {
  it.each(["1200.00", "1199.99"])("compares physical Box 10 of %s to both confirmed and saved benefit records", async amount => {
    const source = await withCopyB(year, "hoh", [], amount, true);
    try {
      if (amount === "1199.99") {
        await expect(source.confirm()).rejects.toThrow(/Box 10/);
        await expect(source.packet(source.attachment)).rejects.toThrow(/Box 10/);
      } else {
        const verified = await source.confirm();
        assert.ok(verified.attachment);
        const packet = await source.packet(verified.attachment);
        assert.ok("form2441" in packet && packet.form2441);
        expectOriginalCopy(packet.employeeCopyBs[0], source.bytes);
      }
    } finally { await deleteCachedWorkspaceDocumentFiles(source.workspace.id); }
  });
});


it.each([
  ["single", {socialSecurityWithheld: "11439.01"}, /Box 4/],
  ["mfj", {medicareWages: "205000.00"}, /Box 5/],
] as const)("rechecks the second %s employee’s payroll boxes on the saved original", async (status, override, error) => {
  const source = await withCopyB(2026, status, [], undefined, false, override);
  try {
    await expect(source.confirm()).rejects.toThrow(error);
    await expect(source.packet(source.attachment)).rejects.toThrow(error);
  } finally { await deleteCachedWorkspaceDocumentFiles(source.workspace.id); }
});

it.each([2025, 2026] as const)("rechecks the contributing spouse’s Roth 401(k) on the actual saved Copy B in %i", async year => {
  const source = await withCopyB(year, "mfj", [["AA", "3000.00"]]);
  try {
    const jobs = source.state.sectionData["income-w2"]?.entries;
    assert.ok(jobs && source.facts.jointWages);
    Object.assign(jobs[0], {wages: "55000", federalWithheld: "4200", socialSecurityWages: "55000",
      socialSecurityWithheld: "3410", medicareWages: "55000", medicareWithheld: "797.50"});
    jobs[1].box12CodeAA = "3000";
    const plan = {plan: "non-simple-401k-with-designated-roth" as const, planSourceReference: "Casey retirement plan",
      totalElectiveDeferrals: "3000", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true};
    source.facts.jointWages.retirementPlans = {spouse:plan};
    const confirmed = await source.confirm();
    assert.ok(confirmed.attachment);
    const prepared = await source.packet(confirmed.attachment);
    expectOriginalCopy(prepared.employeeCopyBs[1], source.bytes);
    expect(prepared.lines).toMatchObject({"1a":"90000", "25a":"6200", "16":year === 2025 ? "6546" : "6443"});
    jobs[1].box12CodeAA = "3000.01";
    plan.totalElectiveDeferrals = "3000.01";
    await expect(source.confirm()).rejects.toThrow(/Box 12 Code AA/);
    await expect(source.packet(source.attachment)).rejects.toThrow(/Box 12 Code AA/);
  } finally { await deleteCachedWorkspaceDocumentFiles(source.workspace.id); }
});
