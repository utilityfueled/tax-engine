import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { buildSectionRoute, startInterview } from "@/lib/guided-interview-flow";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { TaxYearInputSchema } from "@/models/inputs";
import { completePersonalInfo, completeW2Entry } from "../guided-interview/complete-facts";
import { stateOriginalsReviewWorkspace } from "./guided-state-originals";
import { pa2026OrdinaryDraftFixture } from "./pa-2026-ordinary-draft";

export function pa2026SmallBalanceGuidedWorkspace(residency: "part_year" | "nonresident") {
  const fixture = pa2026OrdinaryDraftFixture(residency);
  const { primary } = fixture.input.taxpayer;
  const wage = fixture.input.w2s[0];
  if (residency === "part_year") {
    const { domicilePeriods, outsidePAPermanentAbodePeriods } = fixture.input.paResidencySources.residency;
    Object.assign(domicilePeriods[0], { state: "FL", daysInPA: 0 });
    outsidePAPermanentAbodePeriods[0].state = "FL";
    domicilePeriods[1].daysInPA = 160;
    const payroll = fixture.input.paResidencySources.wages[0].payroll;
    Object.assign(payroll[0], { grossCompensation: "66000", paServicesCompensation: "0", outsidePAServicesCompensation: "66000" });
    Object.assign(payroll[1], { grossCompensation: "9000", paServicesCompensation: "9000", outsidePAServicesCompensation: "0" });
    wage.stateWages = "9000";
  }
  const flow = startInterview({ filingStatus: "single", stateCode: "PA", incomeTypes: ["w2-wages"], lifeEvents: [] }, 2026);
  flow.sectionData["personal-info"] = {
    ...structuredClone(completePersonalInfo),
    firstName: primary.firstName, lastName: primary.lastName, ssn: primary.ssn, dateOfBirth: primary.dateOfBirth ?? "",
    dependentCount: "0", dependentCountConfirmedForYear: 2026, dependents: [],
    stateResidency: residency === "part_year" ? "part-year" : "nonresident",
    addressLine1: "10 Fictional Way", city: residency === "part_year" ? "Harrisburg" : "Albany",
    state: residency === "part_year" ? "PA" : "NY", zip: residency === "part_year" ? "17101" : "12201",
  };
  flow.sectionData["income-w2"] = { entries: [{
    ...structuredClone(completeW2Entry),
    sourceTaxYear: "2026", employerName: wage.employer.name, employerEin: wage.employer.ein,
    wages: wage.wages, federalWithheld: wage.federalWithheld,
    socialSecurityWages: wage.socialSecurityWages, socialSecurityWithheld: wage.socialSecurityWithheld,
    medicareWages: wage.medicareWages, medicareWithheld: wage.medicareWithheld,
    stateTaxReporting: "single", state: "PA", stateWages: wage.stateWages, stateWithheld: "0",
    localWages: "0", localTaxWithheld: "0", localityName: "",
  }] };
  const federalOriginals = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(flow));
  const input = { ...federalOriginals, paResidencySources: confirmGuidedPAResidencySources(federalOriginals, fixture.input.paResidencySources) };
  const observedOn = "2027-04-15";
  Object.assign(fixture.sources.otherStateTaxes.jurisdictions[0], {
    state: residency === "part_year" ? "FL" : "NY", completeThroughDate: observedOn,
  });
  const ordinaryFacts = {
    ...fixture.facts,
    timing: {
      ...fixture.facts.timing, kind: "filed", date: observedOn, asOfDate: observedOn,
      remainingTaxPayment: {
        status: "actual_payment", sourceReference: "Fictional original April balance remittance",
        date: observedOn, amountAppliedToTax: "276",
        original: {
          accountName: primary.firstName + " " + primary.lastName, accountSsn: primary.ssn, taxYear: 2026,
          returnType: "pa40", kind: "balance", date: observedOn, amount: "276",
          confirmationNumber: "FICTIONAL-PA-2026-REMITTANCE",
        },
      },
    },
  };
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(input, ordinaryFacts);
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(input, fixture.sources, paOrdinaryReturnFacts);
  flow.sectionData["state-return"] = {
    stateEstimatedPayments: [], additionalStateWithholding: "",
    paResidencySources: input.paResidencySources, paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources,
  };
  const route = buildSectionRoute(flow.segmentation);
  flow.currentSectionIndex = route.findIndex(section => section.id === "state-return");
  flow.completedSections = route.slice(0, flow.currentSectionIndex + 1).map(section => section.id);
  const workspace = stateOriginalsReviewWorkspace();
  workspace.id = "fictional-small-balance-pa-" + residency;
  workspace.seededReturn.taxYearHints = [2026];
  return { flow, workspace };
}
