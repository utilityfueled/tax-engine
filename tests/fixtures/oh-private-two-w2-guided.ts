/** Synthetic saved interview: a 2025 Ohio full-year resident with two employers on the identified paper path. */
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedOhioReturnHeaderSources } from "@/lib/guided-ohio-return-header-sources";
import { confirmTwoEmployerPaperDraft } from "@/lib/guided-two-employer-paper";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { W2_SOURCE_BOX12_FIELDS } from "@/lib/guided-w2-facts";
import { TaxYearInputSchema } from "@/models/inputs";
import { required } from "./guided-oh-resident-credit-complete";
import { enteredOhioHeaderDraft } from "./oh-return-header-sources";
import { ohioResidentPaperFixture, type OhioPaperW2Shape } from "./oh-w2-paper-extensions";
import { confirmCurrentOhioWorkspaceOriginals } from "./oh-workspace-actual-originals";
import { completeInterestSource } from "../guided-interview/complete-facts";
import { confirmGuidedOhioPaymentFacts } from "@/lib/guided-ohio-payment-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../guided-interview/ordinary-w2-paper";

export const ohioTwoEmployerShapes: [OhioPaperW2Shape, OhioPaperW2Shape] = [
  { wages: "20000", federalWithheld: "1200", ohioWithheld: "350", ein: "90-7000621", ohioId: "07100421" },
  { wages: "15000", federalWithheld: "800", ohioWithheld: "250", ein: "90-7000622", ohioId: "07100422" },
];

export function ohioPrivateTwoW2Guided(bank?: { interest: string; observedThrough?: string }) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "OH";
  const actual = ohioResidentPaperFixture(ohioTwoEmployerShapes);
  const residence = actual.taxpayer.address;
  Object.assign(required(state.sectionData["personal-info"]), { stateResidency: "full-year",
    addressLine1: residence.street, addressLine2: "", city: residence.city, state: "OH", zip: residence.zip });
  const wages = required(state.sectionData["income-w2"]);
  const template = required(wages.entries[0]);
  wages.entries = actual.w2s.map(original => {
    const entry = { ...structuredClone(template), stateTaxReporting: "single", state: "OH", stateWages: original.wages, stateWithheld: original.stateTaxWithheld,
      wages: original.wages, federalWithheld: original.federalWithheld, socialSecurityWages: original.socialSecurityWages,
      socialSecurityWithheld: original.socialSecurityWithheld, medicareWages: original.medicareWages, medicareWithheld: original.medicareWithheld,
      employerName: original.employer.name, employerEin: original.employer.ein, localWages: "0", localTaxWithheld: "0", localityName: "" };
    for (const key of [...W2_SOURCE_BOX12_FIELDS, "allocatedTips"] as const) entry[key] = required(original[key]);
    return entry;
  });
  for (const [index, original] of actual.w2s.entries()) {
    required(wages.entries[index]).stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), index, required(original.stateLocalSources));
  }
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "" };
  if (bank) {
    state.segmentation.incomeTypes.push("investments");
    state.sectionData["income-investments"] = { interestEntries: [{ ...completeInterestSource, interestIncome: bank.interest }], brokerageEntries: [], dividendEntries: [] };
    state.sectionData.review = { scheduleBPartThreeByYear: { 2025: { hasForeignAccounts: false, hasForeignTrust: false } } };
  }
  confirmCurrentOhioWorkspaceOriginals(state);
  const data = required(state.sectionData["state-return"]);
  const federal = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  if (bank?.observedThrough) {
    data.ohioPayments = confirmGuidedOhioPaymentFacts(federal, { ...required(data.ohioPayments),
      currentTiming: { kind: "expected", asOfDate: bank.observedThrough, expectedDate: bank.observedThrough } });
  }
  const { firstName, lastName, ssn, dateOfBirth } = federal.taxpayer.primary;
  const header = { ...enteredOhioHeaderDraft(), owner: { accountHolder: "primary" as const,
    originalTaxpayer: { firstName, lastName, ssn, dateOfBirth: required(dateOfBirth) } } };
  data.ohioReturnHeaderSources = confirmGuidedOhioReturnHeaderSources(federal, header, data.ohioResidency, data.ohioPayments);
  const base = ordinaryW2PaperFacts(2025);
  const secondW2 = { paperStatutoryEmployee: false, copyBDelivery: "separate-paper" as const, copyBDocumentId: "", sourceReference: "FICTIONAL OHIO EMPLOYER 2 W-2",
    employeeFirstName: base.employeeFirstName, employeeMiddleInitial: base.employeeMiddleInitial, employeeLastName: base.employeeLastName,
    employeeSsn: base.employeeSsn, copyBConfirmed: true };
  state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, { ...base, sourceReference: "FICTIONAL OHIO EMPLOYER 1 W-2", secondW2, twoEmployersConfirmed: true,
    ...(bank ? { bankInterestReturnConfirmed: true, noScheduleBTriggersConfirmed: true, bankStatementReference: "Domestic bank original" } : {}) });
  return state;
}
