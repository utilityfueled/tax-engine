import { digestHeadOfHouseholdChildSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { collectHeadHouseholdOriginal, type GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import type { JointChildDraft } from "./guided-joint-wage-paper";

export interface HeadHouseholdDraft {
  sourceReference?: string; totalCost?: string; paidByTaxpayer?: string; unmarriedAtYearEnd?: boolean | null; child?: JointChildDraft;
}

export function headHouseholdPaperInputs(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft) {
  const personal = state.sectionData["personal-info"];
  const household = draft.household;
  const child = personal?.dependents?.[0];
  const facts = household?.child;
  if (state.segmentation.filingStatus !== "hoh" || personal?.dependentCount !== "1" || personal.dependents?.length !== 1 ||
      personal.spouse || draft.secondW2 || state.segmentation.lifeEvents.length || personal.tinIssuedByDueDate === false ||
      !child || !facts || personal.childTaxCredit?.bonaFidePuertoRicoResident !== false ||
      ![personal.childTaxCredit.puertoRicoExcludedIncome, personal.childTaxCredit.form4563ExcludedIncome].every(v => typeof v === "string" && /^0+(?:\.0+)?$/.test(v.trim()))) {
    throw new Error("Check the unmarried parent, one qualifying child and the dependent credit worksheet.");
  }
  const row = collectHeadHouseholdOriginal(state, draft);
  const { w2, ...base } = row.sources;
  const sources = { ...base, w2s: [w2] };
  const { originalW2, noQualifyingEicChildConfirmed: _noChild, onlyOrdinaryWagesAndWithholdingConfirmed: _wagesOnly,
    noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _noCredits, ...common } = row.workpaper;
  const { originalW2: copyB, ...identity } = row.paper;
  const { child: _child, ...homeRecord } = household;
  if (!identity.usMainHomeMoreThanHalfYear) throw new Error("Confirm the shared U.S. main home.");
  const workpaper = { ...common, originalW2s: [originalW2], canonicalInputSha256: digestHeadOfHouseholdChildSources(sources), homeRecord,
    ordinaryWagesAndChildCreditOnly: facts.ordinaryWagesAndChildCreditOnly, childRecord: {
      sourceTaxYear: state.taxYear, sourceReference: facts.sourceReference, firstName: child.firstName, lastName: child.lastName,
      ssn: child.ssn, dateOfBirth: child.dateOfBirth, relationship: facts.relationship, sharedUsHomeConfirmed: facts.sharedUsHomeConfirmed,
      dependencyTestsConfirmed: facts.dependencyTestsConfirmed, noForm8862Required: facts.noForm8862Required,
      fullTimeStudent: facts.fullTimeStudent, permanentlyDisabled: facts.permanentlyDisabled,
    } };
  return { sources, workpaper, paper: { ...identity, originalW2s: [copyB] } };
}
