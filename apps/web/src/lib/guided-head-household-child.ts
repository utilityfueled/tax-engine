import { DaycareReceipt, DaycareEmployeeBenefits, OrdinaryDaycareFacts } from "@/engine/forms/ordinary-daycare";
import { parseGuidedCurrency } from "./guided-currency";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { RefundableChildSources, type RefundableChildAnswers } from "@/engine/forms/ordinary-refundable-child";
import type { z } from "zod";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import { digestDaycareHouseholdSources, digestHeadOfHouseholdChildSources, digestRefundableHeadHouseholdSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { collectHeadHouseholdOriginal, type GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import type { JointChildDraft } from "./guided-joint-wage-paper";

type Answers = z.input<typeof RefundableChildAnswers>;
export type RefundableChildDraft = { [K in keyof Answers]?: Answers[K] extends string ? string : boolean | null } & {
  onlyWagesAndRefundableFamilyCreditsConfirmed?: boolean | null;
};

export interface HeadHouseholdDraft {
  daycare?: { [K in keyof z.input<typeof DaycareReceipt>]?: NonNullable<z.input<typeof DaycareReceipt>[K]> extends string ? string : boolean | null };
  refundableChild?: RefundableChildDraft;
  sourceReference?: string; totalCost?: string; paidByTaxpayer?: string; unmarriedAtYearEnd?: boolean | null; child?: JointChildDraft;
}

export function readRefundableChildEvidence(state: GuidedFlowState, refundableChild: RefundableChildDraft) {
  const { onlyWagesAndRefundableFamilyCreditsConfirmed: _scope, ...answers } = refundableChild;
  const inputEic = buildTaxInputFromGuidedData(state)?.eic;
  const evidence = RefundableChildSources.safeParse({ claimantEligibility: inputEic?.claimantEligibility,
    disallowanceSources: inputEic?.disallowanceSources, answers });
  if (!evidence.success || evidence.data.disallowanceSources.preparationAsOfDate !== currentLocalCivilDate()) {
    throw new Error("Complete the current IRS history and claimant records in About You and confirm your child's income and residence records.");
  }
  return evidence.data;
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
  const { child: _child, refundableChild, daycare, ...homeRecord } = household;
  const evidence = refundableChild && readRefundableChildEvidence(state, refundableChild);
  const careInput = daycare && buildTaxInputFromGuidedData(state);
  if (daycare && (refundableChild || !careInput?.dependentCare)) throw new Error("Complete the paid care and provider records in Credits.");
  const care = careInput && OrdinaryDaycareFacts.parse(careInput.dependentCare);
  const benefits = careInput?.dependentCareBenefits && DaycareEmployeeBenefits.parse(careInput.dependentCareBenefits);
  const sources = { ...base, w2s: [w2], ...(care ? { dependentCare: care } : {}), ...(benefits ? { dependentCareBenefits: benefits } : {}), ...(evidence ? { refundableChild: evidence } : {}) };
  const { originalW2, noQualifyingEicChildConfirmed: _noChild, onlyOrdinaryWagesAndWithholdingConfirmed: _wagesOnly,
    noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _noCredits, ...common } = row.workpaper;
  const { originalW2: copyB, ...identity } = row.paper;

  if (!identity.usMainHomeMoreThanHalfYear) throw new Error("Confirm the shared U.S. main home.");
  const { coveredCredits, ...originals } = common;
  const daycareReceipt = daycare && DaycareReceipt.parse({...daycare,
    reimbursedAmount: daycare.reimbursedAmount?.trim() ? parseGuidedCurrency(daycare.reimbursedAmount).toFixed() : undefined,
  });
  const scope = daycareReceipt ? { coveredCredits, daycareReceipt, canonicalInputSha256: digestDaycareHouseholdSources(sources) }
    : refundableChild ? { onlyWagesAndRefundableFamilyCreditsConfirmed: refundableChild.onlyWagesAndRefundableFamilyCreditsConfirmed, canonicalInputSha256: digestRefundableHeadHouseholdSources(sources) }
    : { coveredCredits, ordinaryWagesAndChildCreditOnly: facts.ordinaryWagesAndChildCreditOnly, canonicalInputSha256: digestHeadOfHouseholdChildSources(sources) };
  const workpaper = { ...originals, ...scope, originalW2s: [originalW2], homeRecord, childRecord: {
      sourceTaxYear: state.taxYear, sourceReference: facts.sourceReference, firstName: child.firstName, lastName: child.lastName,
      ssn: child.ssn, dateOfBirth: child.dateOfBirth, relationship: facts.relationship, sharedUsHomeConfirmed: facts.sharedUsHomeConfirmed,
      dependencyTestsConfirmed: facts.dependencyTestsConfirmed, noForm8862Required: facts.noForm8862Required,
      fullTimeStudent: facts.fullTimeStudent, permanentlyDisabled: facts.permanentlyDisabled,
    } };
  return { sources, workpaper, paper: { ...identity, originalW2s: [copyB] } };
}
