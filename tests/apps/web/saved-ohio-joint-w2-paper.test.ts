/** Spec: state/oh-ordinary-w2-private-paper.yaml (joint-one-earner). */
import { it, expect } from "vitest";
import Decimal from "decimal.js";
import { readFile } from "node:fs/promises";
import { jointWageInterview } from "../../fixtures/ordinary-joint-wages";
import { ohioOrdinaryResidentOneW2Fixture } from "../../fixtures/oh-ordinary-official-review";
import { enteredOhioHeaderDraft } from "../../fixtures/oh-return-header-sources";
import { required } from "../../fixtures/guided-oh-resident-credit-complete";
import { confirmGuidedOhioResidencyFacts } from "@/lib/guided-ohio-residency-facts";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedOhioPaymentFacts } from "@/lib/guided-ohio-payment-facts";
import { confirmGuidedOhioReturnHeaderSources } from "@/lib/guided-ohio-return-header-sources";
import { confirmJointWagePaperDraft } from "@/lib/guided-joint-wage-paper";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { TaxYearInputSchema } from "@/models/inputs";
import { saveAndReopen } from "./pa-private-paper-sources";
import { execFileSync } from "../../helpers/file-stdin-exec";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { W2_SOURCE_BOX12_FIELDS } from "@/lib/guided-w2-facts";
import { currentLocalCivilDate } from "@/utils/civil-date";

function family(earner: "primary" | "spouse", wages: string) {
  const { state, draft } = jointWageInterview(2025);
  const actual = ohioOrdinaryResidentOneW2Fixture("600");
  const personal = required(state.sectionData["personal-info"]), home = actual.taxpayer.address;
  state.segmentation.stateCode = "OH";
  Object.assign(personal, { stateResidency: "full-year", addressLine1: home.street, addressLine2: "", city: home.city, state: home.state, zip: home.zip });
  const entries = required(state.sectionData["income-w2"]).entries;
  entries.splice(earner === "primary" ? 1 : 0, 1);
  const entry = required(entries[0]), original = required(actual.w2s[0]);
  Object.assign(entry, {
    accountHolder: earner, sourceTaxYear: "2025", stateTaxReporting: "single", state: "OH", stateWages: wages, stateWithheld: "600",
    wages, federalWithheld: "2000", socialSecurityWages: wages, socialSecurityWithheld: new Decimal(wages).times(".062").toFixed(2), medicareWages: wages,
    medicareWithheld: new Decimal(wages).times(".0145").toFixed(2), employerName: original.employer.name, employerEin: original.employer.ein,
    localWages: "0", localTaxWithheld: "0", localityName: ""
  });
  for (const key of [...W2_SOURCE_BOX12_FIELDS, "allocatedTips"] as const) entry[key] = required(original[key]);
  const rows = required(original.stateLocalSources); rows.stateRows[0].wages = wages;
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), 0, { ...rows, owner: { accountHolder: earner } });
  const input = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  const residence = actual.ohioResidency, primary = required(residence.owners[0]), spouse = structuredClone(primary);
  spouse.accountHolder = "spouse";
  for (const owner of [primary, spouse]) {
    const income = owner.accountHolder === earner ? wages : "0";
    Object.assign(owner.amounts.wages, { federalAmount: income, residentAmount: income });
  }
  residence.owners = [primary, spouse];
  const today = currentLocalCivilDate();
  const data = {
    stateEstimatedPayments: [], additionalStateWithholding: "", ohioResidency: confirmGuidedOhioResidencyFacts(input, { ...residence, taxYear: "2025" }),
    ohioPayments: confirmGuidedOhioPaymentFacts(input, {
      ...actual.ohioPayments, taxYear: "2025", currentTiming: { kind: "expected", asOfDate: today, expectedDate: today },
      specialFacts: { farmingFishingIncome: "known_none", militaryDisasterRelief: "known_none" }
    })
  };
  const { firstName, lastName, ssn, dateOfBirth } = input.taxpayer.primary, header = enteredOhioHeaderDraft();
  state.sectionData["state-return"] = {
    ...data, ohioReturnHeaderSources: confirmGuidedOhioReturnHeaderSources(input, {
      ...header,
      owner: { accountHolder: "primary", originalTaxpayer: { firstName, lastName, ssn, dateOfBirth: required(dateOfBirth) } }
    }, data.ohioResidency, data.ohioPayments)
  };
  const first = earner === "primary" ? draft : { ...draft, ...draft.secondW2 };
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, {
    ...first, secondW2: undefined,
    jointWages: { ...draft.jointWages, noIncomeSpouse: earner === "primary" ? "spouse" : "primary" }
  });
  const paper = {
    firstName: first.employeeFirstName, middleInitial: first.employeeMiddleInitial, lastName: first.employeeLastName, ssn: first.employeeSsn,
    employerEin: entry.employerEin, ohioEmployerID: "071004129", wages, federalWithheld: "2000", stateWages: wages, stateWithheld: "600",
    street: "PO Box 761", apartment: "", city: "Columbus", state: "OH", zip: "43216", telephone: "6145550174", confirmed: true
  };
  return { state, paper, today };
}
it.each([
  ["primary", "35000"], ["primary", "34250"], ["spouse", "35000"], ["spouse", "34250"],
] as const)("reopens the 2025 Ohio joint one-earner return for %s wages of $%s", async (earner, wages) => {
  const { state, paper, today } = family(earner, wages), workspace = createWorkspaceRecord("oh-joint-" + earner); workspace.returnSummary.targetTaxYear = 2025;
  const args = { state: saveAndReopen(workspace.id, state), workspace, cacheWorkspaceId: null, template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), observedThrough: today, paper };
  const result = await prepareSavedOhioW2PaperPacket(args);
  expect([result.refund, result.pageCount]).toEqual(wages === "35000" ? ["144", 4] : ["204", 6]);
  execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", [
    "tests/pdf/verify-oh-private-w2-cells.py", "forms/blank/2025/oh-it1040-bundle.pdf", "--joint", wages, earner,
  ], { input: result.packet });
  await expect(prepareSavedOhioW2PaperPacket({ ...args, paper: { ...paper, ssn: earner === "primary" ? "234-56-7888" : "111-22-3333" } })).rejects.toThrow(/employee|identity/i);
});

it("holds a stale household, missing second residence, unconfirmed no-income spouse or changed tax year", async () => {
  const { state, paper, today } = family("spouse", "34250");
  const workspace = createWorkspaceRecord("oh-joint-stale"); workspace.returnSummary.targetTaxYear = 2025;
  const args = { state, workspace, cacheWorkspaceId: null, paper, template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), observedThrough: today };
  await expect(prepareSavedOhioW2PaperPacket({ ...args, observedThrough: "2030-04-16" })).rejects.toThrow(/account/);
  const stale = structuredClone(state);
  required(stale.sectionData["income-w2"]).entries[0].wages = "34251";
  await expect(prepareSavedOhioW2PaperPacket({ ...args, state: stale })).rejects.toThrow(/original W-2/);
  const missing = structuredClone(state);
  required(required(missing.federalOrdinaryPaperDraft).jointWages).noIncomeSpouse = undefined;
  await expect(prepareSavedOhioW2PaperPacket({ ...args, state: missing })).rejects.toThrow(/no income/);
  const missingResidence = structuredClone(state);
  required(required(missingResidence.sectionData["state-return"]).ohioResidency).owners.pop();
  await expect(prepareSavedOhioW2PaperPacket({ ...args, state: missingResidence })).rejects.toThrow();
  await expect(prepareSavedOhioW2PaperPacket({ ...args, state: { ...state, taxYear: 2026 } })).rejects.toThrow(/original W-2/);
});
