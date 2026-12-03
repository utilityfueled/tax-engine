/** Spec: state/oh-ordinary-w2-private-paper.yaml#joint-two-earners. */
import { execFileSync } from "node:child_process";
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

function workingCouple(secondWages = "15000", due = false, firstWages = "20000") {
  const single = ohioPrivateTwoW2Guided();
  const { state, draft } = jointWageInterview(2025);
  state.segmentation.stateCode = "OH";
  const singlePersonal = required(single.sectionData["personal-info"]);
  const personal = required(state.sectionData["personal-info"]);
  Object.assign(personal, { addressLine1: singlePersonal.addressLine1, addressLine2: "", state: "OH", city: singlePersonal.city,
    zip: singlePersonal.zip, stateResidency: "full-year" });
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
  const today = due ? "2026-04-15" : currentLocalCivilDate();
  const ohioResidency = confirmGuidedOhioResidencyFacts(input, { ...residence, owners: [primary, spouse] });
  const ohioPayments = confirmGuidedOhioPaymentFacts(input, { ...required(prior.ohioPayments),
    currentTiming: { kind: "expected", asOfDate: today, expectedDate: today },
    ...(due ? { remainingTaxPayment: { status: "expected_payment", sourceReference: "Scheduled April 15 payment", sourceFactsConfirmed: true,
      amountAppliedToTax: "100", date: today } } : {}),
    specialFacts: { farmingFishingIncome: "known_none", militaryDisasterRelief: "known_none" } });
  const { firstName, lastName, ssn, dateOfBirth } = input.taxpayer.primary;
  const ohioReturnHeaderSources = confirmGuidedOhioReturnHeaderSources(input, { ...enteredOhioHeaderDraft(),
    owner: { accountHolder: "primary", originalTaxpayer: { firstName, lastName, ssn, dateOfBirth: required(dateOfBirth) } } }, ohioResidency, ohioPayments);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", ohioResidency, ohioPayments, ohioReturnHeaderSources };
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft);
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

it("prints the two spouses qualifying wages and settles the joint return", async () => {
  for (const [wages, due, refund] of [["15000", false, "212"], ["14250", false, "263"], ["15000", true, "0"]] as const) {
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
  }
}, 30_000);

it("requires at least $500 of qualifying income from both spouses", async () => {
  for (const [wages, refund, pages] of [["499", "144", 4], ["500", "212", 7]] as const) {
    const family = workingCouple(wages, false, new Decimal(35000).minus(wages).toFixed());
    const workspace = createWorkspaceRecord("oh-joint-income-threshold");
    workspace.returnSummary.targetTaxYear = 2025;
    const args = { state: saveAndReopen(workspace.id, family.state), workspace, cacheWorkspaceId: null, paper: family.paper,
      template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), observedThrough: family.today };
    const packet = await prepareSavedOhioW2PaperPacket(args);
    expect([packet.refund, packet.pageCount]).toEqual([refund, pages]);
    await expect(prepareSavedOhioW2PaperPacket({ ...args, paper: { ...family.paper, additionalCopies: [] } })).rejects.toThrow();
  }
}, 30_000);
