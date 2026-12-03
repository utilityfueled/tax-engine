import { degreeFacts, ordinaryLlcClaim, tuitionRecords, type TuitionDraft } from "@/models/ordinary-lifetime-learning";
import { buildActualEducationInput, requiresLlcYearReview } from "./guided-education-facts";
import type { GuidedFlowState } from "./guided-interview-flow";

export function hasGuidedLlc(state: GuidedFlowState) {
  const education = state.sectionData.credits?.education;
  return Boolean(education?.llcStudents?.length || (education?.llcExpenses && !/^0+(?:\.0+)?$/u.test(education.llcExpenses)));
}

export function hasGuidedAotc(state:GuidedFlowState) {
  return Boolean(state.sectionData.credits?.education?.aocStudents.length);
}
export function hasGuidedEducationPaper(state:GuidedFlowState) {
  return hasGuidedAotc(state) || hasGuidedLlc(state);
}
export function readGuidedEducationPaper(state: GuidedFlowState, draft: TuitionDraft | undefined) {
  const year = state.taxYear;
  const education = buildActualEducationInput(state.sectionData.credits, year, state.segmentation.filingStatus, state.sectionData["personal-info"]);
  const degreeStudent=education?.aocStudents[0];
  const student=degreeStudent ?? education?.llcStudents?.[0], school=student?.institutions?.[0];
  const degree = degreeStudent && degreeFacts.parse({
    priorYearsClaimed:degreeStudent.priorYearsClaimed, completedFirstFourYearsBeforeYear:degreeStudent.completedFirstFourYearsBeforeYear,
    enrolledAtLeastHalfTime:degreeStudent.enrolledAtLeastHalfTime, pursuingDegreeOrCredential:degreeStudent.pursuingDegreeOrCredential,
    felonyDrugConviction:degreeStudent.felonyDrugConviction, aocBanInEffect:education.aocBanInEffect,
    form8862Required:education.form8862Required,primaryTinEligible:year===2026 ? education.primarySsnEligible : education.primaryTinEligible,
    refundableAocFacts:education.refundableAocFacts, refundableAocEligible:education.refundableAocEligible,
  });
  if ((year !== 2025 && year !== 2026) || requiresLlcYearReview(state) || !education || !student || !school ||
      (degree ? education.aocStudents.length !== 1 || hasGuidedLlc(state) || draft?.kind !== "american-opportunity" : education.llcStudents?.length !== 1 || draft?.kind !== undefined) || student.institutions?.length !== 1 ||
      state.segmentation.filingStatus !== "single" || state.segmentation.lifeEvents.length ||
      state.segmentation.incomeTypes.length !== 1 || state.segmentation.incomeTypes[0] !== "w2-wages" ||
      education.claimedAsDependent !== false || education.canBeClaimedAsDependent !== false || education.nonresidentAlien !== false ||
      !/^0+(?:\.0+)?$/u.test(education.possessionIncomeExclusion) ||
      student.studentRole !== "primary" || student.institutionEligible !== true || student.expensesEligibilityConfirmed !== true ||
      student.form1098TRequirementMet !== true || (!degree && education.llcStudents?.[0]?.courseEligibilityConfirmed !== true) || school.receivedCurrentYear1098T !== true ||
      (year === 2026 ? education.primarySsnEligible !== true : student.studentTinEligible !== true)) {
    throw new Error("Review the independent student's tax ID, one eligible course and the school's current-year Form 1098-T in Credits.");
  }
  return ordinaryLlcClaim.parse({taxYear:year, name:student.name, studentId:student.studentTaxId?.replaceAll("-",""),
    qualifiedExpenses:student.qualifiedExpenses, schoolName:school.name, schoolAddress:school.address, schoolEin:school.ein,
    institutionEligible:student.institutionEligible, courseEligibilityConfirmed:degree ? degree.enrolledAtLeastHalfTime : education.llcStudents?.[0]?.courseEligibilityConfirmed,
    expensesEligibilityConfirmed:student.expensesEligibilityConfirmed, form1098TRequirementMet:student.form1098TRequirementMet,
    ...(degree ? {degree}:{}), current1098T:school.receivedCurrentYear1098T, claimedAsDependent:education.claimedAsDependent, nonresidentAlien:education.nonresidentAlien,
    timelyStudentTin:student.studentTinEligible ?? student.studentSsnEligible === true, timelyClaimantSsn:education.primarySsnEligible === true,
    prior1098TBox7:school.receivedPriorYear1098TWithBox7, records:tuitionRecords.parse(draft)});
}

export function readGuidedLlc(state: GuidedFlowState, draft: TuitionDraft | undefined) {
  if (hasGuidedAotc(state)) throw new Error("Select the American Opportunity Credit return for this student.");
  return readGuidedEducationPaper(state,draft);
}
