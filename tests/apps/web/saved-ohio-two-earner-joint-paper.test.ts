/** Spec: state/oh-ordinary-w2-private-paper.yaml#joint-two-earners. */
import { execFileSync } from "../../helpers/file-stdin-exec";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import Decimal from "decimal.js";
import { jointWageInterview } from "../../fixtures/ordinary-joint-wages";
import { required } from "../../fixtures/guided-oh-resident-credit-complete";
import { ohioPrivateTwoW2Guided, ohioTwoEmployerShapes } from "../../fixtures/oh-private-two-w2-guided";
import { enteredOhioHeaderDraft } from "../../fixtures/oh-return-header-sources";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedOhioResidencyFacts } from "@/lib/guided-ohio-residency-facts";
import { confirmGuidedOhioPaymentFacts } from "@/lib/guided-ohio-payment-facts";
import { confirmGuidedOhioReturnHeaderSources } from "@/lib/guided-ohio-return-header-sources";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { confirmJointWagePaperDraft } from "@/lib/guided-joint-wage-paper";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { TaxYearInputSchema } from "@/models/inputs";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { saveAndReopen } from "./pa-private-paper-sources";

function workingCouple(secondWages = "15000", due = false, firstWages = "20000", late?: { date: string; confirmed?: boolean; principal?: string; paymentDate?: string; asOfDate?: string }, withChild = false) {
  const single = ohioPrivateTwoW2Guided();
  const { state, draft } = jointWageInterview(2025);
  state.segmentation.stateCode = "OH";
  const singlePersonal = required(single.sectionData["personal-info"]);
  const personal = required(state.sectionData["personal-info"]);
  Object.assign(personal, { addressLine1: singlePersonal.addressLine1, addressLine2: "", state: "OH", city: singlePersonal.city,
    zip: singlePersonal.zip, stateResidency: "full-year" });
  const familyDraft = withChild ? { ...draft, jointWages: { ...draft.jointWages, onlyWagesConfirmed: false,
    child: { ohioMiddleInitial: "Q", sourceReference: "Birth and school records", relationship: "Daughter" as const, sharedUsHomeConfirmed: true,
      dependencyTestsConfirmed: true, noForm8862Required: true, fullTimeStudent: true, permanentlyDisabled: false, ordinaryWagesAndChildCreditOnly: true } } } : draft;
  if (withChild) {
    personal.dependentCount = "1";
    personal.dependentCountConfirmedForYear = undefined;
    personal.employmentValidSsnIssuedByDueDate = true;
    personal.childTaxCredit = { bonaFidePuertoRicoResident: false, puertoRicoExcludedIncome: "0", form4563ExcludedIncome: "0" };
    personal.dependents = [{ firstName: "Avery", lastName: "River", ssn: "345-67-8910", dateOfBirth: "2017-04-07",
      monthsLivedWithYou: "12", relationship: "child", qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForEIC: true, qualifiesForODC: false }];
  }
  const entered = required(single.sectionData["income-w2"]);
  state.sectionData["income-w2"] = entered;
  const [first, second] = [required(entered.entries[0]), required(entered.entries[1])];
  first.accountHolder = "primary";
  second.accountHolder = "spouse";
  for (const [owner, wages] of [[first, firstWages], [second, secondWages]] as const) {
    owner.wages = owner.stateWages = owner.socialSecurityWages = owner.medicareWages = wages;
    owner.socialSecurityWithheld = new Decimal(wages).times(".062").toFixed(2);
    owner.medicareWithheld = new Decimal(wages).times(".0145").toFixed(2);
  }
  if (new Decimal(secondWages).lt(second.federalWithheld)) second.federalWithheld = "50";
  if (withChild) {
    first.stateWithheld = "1000"; second.stateWithheld = "700";
    first.federalWithheld = "3000"; second.federalWithheld = "1500";
  }
  if (due) { first.stateWithheld = "188"; second.stateWithheld = "100"; }
  for (const [i, item] of [first, second].entries()) {
    const source = required(item.stateLocalSources);
    const row = required(source.stateRows[0]);
    item.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), i, {
      ...source, stateRows: [{ ...row, wages: item.wages, withheld: item.stateWithheld }], owner: { accountHolder: item.accountHolder },
    });
  }
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const prior = required(single.sectionData["state-return"]);
  const residence = required(prior.ohioResidency), primary = required(residence.owners[0]), spouse = structuredClone(primary);
  spouse.accountHolder = "spouse";
  for (const [owner, wages] of [[primary, first.wages], [spouse, second.wages]] as const) {
    Object.assign(required(required(owner.amounts).wages), { federalAmount: wages, residentAmount: wages });
  }
  const today = late?.date ?? (due ? "2026-04-15" : currentLocalCivilDate());
  const ohioResidency = confirmGuidedOhioResidencyFacts(input, { ...residence, owners: [primary, spouse] });
  const ohioPayments = confirmGuidedOhioPaymentFacts(input, { ...required(prior.ohioPayments),
    currentTiming: { kind: "expected", asOfDate: late?.asOfDate ?? today, expectedDate: today },
    ...(due ? { remainingTaxPayment: { status: "expected_payment", sourceReference: "Current Ohio account and planned electronic payment", sourceFactsConfirmed: true,
      amountAppliedToTax: late?.principal ?? "100", date: late?.paymentDate ?? today,
      ...(late?.confirmed ? { noAssessmentAndFullElectronicPaymentConfirmed: true } : {}) } } : {}),
    specialFacts: { farmingFishingIncome: "known_none", militaryDisasterRelief: "known_none" } });
  const { firstName, lastName, ssn, dateOfBirth } = input.taxpayer.primary;
  const ohioReturnHeaderSources = confirmGuidedOhioReturnHeaderSources(input, { ...enteredOhioHeaderDraft(),
    owner: { accountHolder: "primary", originalTaxpayer: { firstName, lastName, ssn, dateOfBirth: required(dateOfBirth) } } }, ohioResidency, ohioPayments);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", ohioResidency, ohioPayments, ohioReturnHeaderSources };
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, familyDraft);
  const copies = [first, second].map((entry, i) => {
    const person = i ? draft.secondW2 : draft;
    return { firstName: person.employeeFirstName, middleInitial: person.employeeMiddleInitial, lastName: person.employeeLastName, ssn: person.employeeSsn,
      wages: entry.wages, federalWithheld: entry.federalWithheld, employerEin: entry.employerEin, ohioEmployerID: required(ohioTwoEmployerShapes[i]).ohioId,
      stateWages: entry.stateWages, stateWithheld: entry.stateWithheld };
  });
  const paper = { ...required(copies[0]), additionalCopies: [required(copies[1])], street: "PO Box 761", apartment: "", city: "Columbus", state: "OH",
    zip: "43216", telephone: "6145550174", confirmed: true };
  return { state, paper, today };
}

it.each([["15000", false, "212"], ["14250", false, "263"], ["15000", true, "0"]] as const)(
  "prints both spouses’ wages with second-spouse wages %s and balance-due election %s", async (wages, due, refund) => {
    const { state, paper, today } = workingCouple(wages, due);
    const workspace = createWorkspaceRecord("oh-working-couple");
    workspace.returnSummary.targetTaxYear = 2025;
    const args = { state: saveAndReopen(workspace.id, state), paper, workspace, cacheWorkspaceId: null,
      observedThrough: today, template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf") };
    const result = await prepareSavedOhioW2PaperPacket(args);
    expect([result.pageCount, result.refund, result.amountDue]).toEqual([7, refund, due ? "100" : "0"]);
    execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["tests/pdf/verify-oh-private-w2-cells.py",
      "forms/blank/2025/oh-it1040-bundle.pdf", "--working", ...(due ? ["--balance"] : []), "--joint",
      new Decimal(20000).plus(wages).toFixed(), "primary"], { input: result.packet });
    await expect(prepareSavedOhioW2PaperPacket({ ...args, paper: { ...paper, additionalCopies: [{ ...paper.additionalCopies[0], ssn: paper.ssn }] } })).rejects.toThrow(/employee/i);
  });

it.each([["499", "144", 4], ["500", "212", 7]] as const)(
  "calculates the joint credit when the second spouse earns %s", async (wages, refund, pages) => {
    const family = workingCouple(wages, false, new Decimal(35000).minus(wages).toFixed());
    const workspace = createWorkspaceRecord("oh-joint-income-threshold");
    workspace.returnSummary.targetTaxYear = 2025;
    const args = { state: saveAndReopen(workspace.id, family.state), workspace, cacheWorkspaceId: null, paper: family.paper,
      template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), observedThrough: family.today };
    const packet = await prepareSavedOhioW2PaperPacket(args);
    expect([packet.refund, packet.pageCount]).toEqual([refund, pages]);
    await expect(prepareSavedOhioW2PaperPacket({ ...args, paper: { ...family.paper, additionalCopies: [] } })).rejects.toThrow();
  });

it.each([["2026-04-16", "0"], ["2026-12-03", "4"], ["2026-12-31", "5"]] as const)(
  "prints the Ohio balance with interest through %s", async (date, dayInterest) => {
    const family = workingCouple("15000", true, "20000", { date, confirmed: true });
    const workspace = createWorkspaceRecord("oh-joint-late-balance");
    workspace.returnSummary.targetTaxYear = 2025;
    const result = await prepareSavedOhioW2PaperPacket({ state: saveAndReopen(workspace.id, family.state), workspace,
      cacheWorkspaceId: null, paper: family.paper, template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), observedThrough: date });
    expect(result.amountDue).toBe(new Decimal(100).plus(dayInterest).toFixed());
    execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["tests/pdf/verify-oh-private-w2-cells.py",
      "forms/blank/2025/oh-it1040-bundle.pdf", "--working", "--balance", "--interest", dayInterest, "--joint", "35000", "primary"], { input: result.packet });
  });

it("requires a current unassessed balance and payment of the entire tax on the filing date", async () => {
  expect(() => workingCouple("15000", true, "20000", { date: "2026-12-03" })).toThrow(/late|assessment/);
  expect(() => workingCouple("15000", true, "20000", { date: "2027-01-01", confirmed: true })).toThrow(/late|2026/);
  for (const mismatch of [{ asOfDate: "2026-12-02" }, { paymentDate: "2026-12-04" }]) {
    expect(() => workingCouple("15000", true, "20000", { date: "2026-12-03", confirmed: true, ...mismatch })).toThrow(/late|timing/);
  }
  const family = workingCouple("15000", true, "20000", { date: "2026-12-03", confirmed: true, principal: "99" });
  const workspace = createWorkspaceRecord("oh-joint-incomplete-balance");
  workspace.returnSummary.targetTaxYear = 2025;
  await expect(prepareSavedOhioW2PaperPacket({ state: saveAndReopen(workspace.id, family.state), workspace,
    cacheWorkspaceId: null, paper: family.paper, template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), observedThrough: family.today })).rejects.toThrow(/remaining Ohio tax|amount|payment/);
});

it("prints the Ohio joint two-earner return and full dependent schedule", async () => {
  const { state, paper, today } = workingCouple("30000", false, "45000", undefined, true);
  const workspace = createWorkspaceRecord("oh-parents");
  workspace.returnSummary.targetTaxYear = 2025;
  const args = { state: saveAndReopen(workspace.id, state), workspace, cacheWorkspaceId: null, paper: {
    ...paper, dependentRecordConfirmed: true,
  }, template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), observedThrough: today };
  const result = await prepareSavedOhioW2PaperPacket(args);
  expect([result.pageCount, result.refund, result.amountDue]).toEqual([9, "340", "0"]);
  execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["tests/pdf/verify-oh-private-w2-cells.py",
    "forms/blank/2025/oh-it1040-bundle.pdf", "--child", "--working", "--joint", "75000", "primary"], { input: result.packet });
  await expect(prepareSavedOhioW2PaperPacket({ ...args, paper: { ...args.paper, dependentRecordConfirmed: false } })).rejects.toThrow(/child|dependent/i);
  const stale = structuredClone(args.state);
  const draft = required(stale.federalOrdinaryPaperDraft);
  required(required(draft.jointWages).child).ohioMiddleInitial = "AB";
  await expect(prepareSavedOhioW2PaperPacket({ ...args, state: stale })).rejects.toThrow();
  stale.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(stale, draft);
  await expect(prepareSavedOhioW2PaperPacket({ ...args, state: stale })).rejects.toThrow(/child|dependent/i);
});
