/** Synthetic saved interview for the 2025 Ohio physical Copy 2 regression. */
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedOhioPaymentFacts } from "@/lib/guided-ohio-payment-facts";
import { confirmGuidedOhioReturnHeaderSources } from "@/lib/guided-ohio-return-header-sources";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { W2_SOURCE_BOX12_FIELDS } from "@/lib/guided-w2-facts";
import { TaxYearInputSchema } from "@/models/inputs";
import { ohioOrdinaryResidentOneW2Fixture } from "./oh-ordinary-official-review";
import { required } from "./guided-oh-resident-credit-complete";
import { enteredOhioHeaderDraft } from "./oh-return-header-sources";
import { confirmCurrentOhioWorkspaceOriginals } from "./oh-workspace-actual-originals";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../guided-interview/ordinary-w2-paper";

import { add2025OvertimeStatement } from "./ordinary-qualified-overtime";

export function ohioPrivateW2Guided(planned?: { asOfDate: string; expectedDate: string }, withholding = "600", overtimePremium?: string) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "OH";
  const actual = ohioOrdinaryResidentOneW2Fixture(withholding);
  const residence = actual.taxpayer.address;
  Object.assign(required(state.sectionData["personal-info"]), { stateResidency: "full-year",
    addressLine1: residence.street, addressLine2: "", city: residence.city, state: "OH", zip: residence.zip });
  const entry = required(state.sectionData["income-w2"]?.entries[0]);
  const original = required(actual.w2s[0]);
  Object.assign(entry, { stateTaxReporting: "single", state: "OH", stateWages: "35000", stateWithheld: withholding,
    wages: "35000", federalWithheld: "2000", socialSecurityWages: "35000", socialSecurityWithheld: "2170",
    medicareWages: "35000", medicareWithheld: "507.50", employerName: original.employer.name, employerEin: original.employer.ein,
    localWages: "0", localTaxWithheld: "0", localityName: "" });
  for (const key of [...W2_SOURCE_BOX12_FIELDS, "allocatedTips"] as const) entry[key] = required(original[key]);
  const overtimePayroll = overtimePremium ? add2025OvertimeStatement(state, overtimePremium) : undefined;
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), 0, original.stateLocalSources);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "" };
  confirmCurrentOhioWorkspaceOriginals(state);
  const data = required(state.sectionData["state-return"]);
  const federal = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  if (planned) {
    const payments = required(data.ohioPayments);
    data.ohioPayments = confirmGuidedOhioPaymentFacts(federal, { ...payments, currentTiming: { kind: "expected", ...planned } });
  }
  const { firstName, lastName, ssn, dateOfBirth } = federal.taxpayer.primary;
  const header = { ...enteredOhioHeaderDraft(), owner: { accountHolder: "primary" as const,
    originalTaxpayer: { firstName, lastName, ssn, dateOfBirth: required(dateOfBirth) } } };
  data.ohioReturnHeaderSources = confirmGuidedOhioReturnHeaderSources(federal, header, data.ohioResidency, data.ohioPayments);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...ordinaryW2PaperFacts(2025),
    ...(overtimePayroll ? { ordinaryReturnConfirmed: null, overtimePayroll } : {}),
  });
  return state;
}
