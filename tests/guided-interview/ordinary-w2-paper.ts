import { completeW2Entry, startCompleteInterview } from "./complete-facts";
import { emptyGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";

export const ordinaryW2Interview = (year: 2025 | 2026) => {
  const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: null }, year);
  const person = state.sectionData["personal-info"];
  if (!person) throw new Error("Expected synthetic taxpayer");
  Object.assign(person, { middleName: "Anne", addressLine2: "12B", spouse: undefined, livedWithSpouseAtAnyTimeDuringYear: undefined });
  state.sectionData["income-w2"] = { entries: [{
    ...completeW2Entry, sourceTaxYear: String(year), wages: "35000.22", federalWithheld: "2000.19",
    socialSecurityWages: "35000.22", socialSecurityWithheld: "2170.01", medicareWages: "35000.22", medicareWithheld: "507.50",
    ...(year === 2026 ? { allocatedTips: "0" } : {}),
  }] };
  return state;
};

export function ordinaryW2PaperFacts(year: 2025 | 2026) {
  return {
    ...emptyGuidedFederalOrdinaryPaperDraft(), paperStatutoryEmployee: false, copyBDelivery: "separate-paper" as const,
    sourceReference: "Private synthetic Copy B", employeeFirstName: "Jordan", employeeMiddleInitial: "A",
    employeeLastName: "Example", employeeSsn: "111-22-3333", copyBConfirmed: true,
    occupation: "Private synthetic job", usMainHomeMoreThanHalfYear: true,
    workAuthorizedAtFiling: year === 2026 ? true : null,
    digitalAssetAnswer: false, presidentialElectionFund: true, thirdPartyDesignee: false,
    ipPinAssigned: false, selfPrepared: true, ordinaryReturnConfirmed: true, hasQualifyingEicChild: false,
  };
}
