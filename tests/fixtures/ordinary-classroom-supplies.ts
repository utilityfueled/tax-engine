export function ordinaryClassroomSupplies(taxYear: 2025 | 2026) {
  return {
    taxYear, accountHolder: "primary", schoolYear: `${taxYear - 1}-${taxYear}`, sourceFactsConfirmed: true,
    schools: [{ name: "Example Grade School", role: "teacher", level: "k12", schoolEligible: true, hoursWorked: "1000" }],
    expenses: [{
      sourceId: "School supply receipt 1", datePaid: `${taxYear}-02-11`, description: "Classroom teaching supplies", category: "classroom",
      amount: "410.25", ordinaryAndNecessary: true, qualifyingUse: true, healthOrPhysicalEducation: false,
      deductedElsewhere: false, itemizedReimbursements: "0.00", itemizedTaxFreeFunding: "0.00",
    }],
    reimbursementsNotInWages: "0.00", excludedSavingsBondInterest: "0.00",
    nontaxableQualifiedTuitionProgramAmount: "0.00", nontaxableCoverdellEarnings: "0.00",
  };
}
