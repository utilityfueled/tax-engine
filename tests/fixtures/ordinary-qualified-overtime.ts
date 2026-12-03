import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { emptySchedule1AData } from "@/lib/guided-schedule-1-a-facts";

/** Fictional 2025 employer statement for a separately reported FLSA premium included in gross wages. */
export function add2025OvertimeStatement(state: GuidedFlowState, qualifiedPremium: string) {
  const person = state.sectionData["personal-info"];
  const entry = state.sectionData["income-w2"]?.entries[0];
  if (!person || !entry || state.taxYear !== 2025) throw new Error("A 2025 wage earner is required");
  state.segmentation.lifeEvents = ["additional-deductions"];
  person.employmentValidSsnIssuedByDueDate = true;
  state.sectionData["additional-deductions"] = { schedule1A: {
    ...emptySchedule1AData, sourceTaxYear: "2025", sourceFactsConfirmed: true, allSourcesIncluded: true,
    sourceReference: "Annual payroll record", excludedPuertoRicoIncome: "0", form4563Exclusion: "0",
    employeeTips: [], businessTips: [], vehicleLoans: [], seniorOwners: [],
    overtime: [{ owner: "primary", compensationSourceId: "formW2:0", qualifiedPremium,
      compensationExcludedFromWages: "0", requiredByFlsa: true, reportingSourceReference: "Employer premium statement" }],
  } };
  return { sourceTaxYear: "2025", statementDate: "2025-12-31", employerEin: entry.employerEin, employeeSsn: person.ssn,
    qualifiedPremium, employerItemizedPremiumConfirmed: true, noOtherItemsExceptOvertimeConfirmed: true };
}
