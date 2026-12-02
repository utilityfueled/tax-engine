/** Schedule 1-A — Additional Deductions. Spec: spec/federal/schedule-1-a.yaml */
import Decimal from "decimal.js";
import { assertObservedVehicleRefinancingDates, calculateVehicleRefinancing } from "@/engine/forms/vehicle-refinancing.js";
import { Schedule1ASchema, vehicleLoanAccountIdentity, type Schedule1AInput, type Taxpayer } from "@/models/inputs.js";
import type { CalculatedLine } from "@/models/outputs.js";
import { d, min, sum, zeroFloor, roundDollar } from "@/utils/decimal.js";
import { AuditTrail } from "@/utils/audit.js";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date.js";
import { sumSourceMoney } from "@/utils/sum-source-money.js";
import { assertObservedTaxpayerDeathDates } from "../forms/standard-deduction.js";

export interface Schedule1AParams {
  taxpayer: Taxpayer;
  agi: Decimal;
  foreignExcludedIncome: Decimal;
  facts: Schedule1AInput;
  /** Set only after the canonical return resolver validates actual source links. */
  canonicalSourcesVerified?: boolean;
  standardDeductionFacts?: { primaryDeathDate?: string | null; spouseDeathDate?: string | null };
  /** Owner of positive 2026 Schedule C vehicle interest without loan-level attribution. */
  scheduleCVehicleInterestOwner?: "primary" | "spouse";
  /** Set only by the canonical reconciliation of the original loan and line 16b. */
  scheduleCVehicleInterestAllocationVerified?: true;
  /** Trusted observation context for direct worksheet replay. */
  asOfDate?: string;
}
export interface Schedule1AResult {
  magi: Decimal;
  tipsDeduction: Decimal;
  overtimeDeduction: Decimal;
  vehicleInterestDeduction: Decimal;
  seniorDeduction: Decimal;
  seniorPhaseoutReduction: Decimal;
  totalDeduction: Decimal;
  lines: CalculatedLine[];
}

type VehicleLoan = Schedule1AInput["vehicleLoans"][number];
type VehicleLoanDates = Pick<VehicleLoan,
  "acquiredDate" | "loanOriginationDate" | "refinancingSources" | "sourceTaxYear">
  & { form1098Vli?: Pick<NonNullable<VehicleLoan["form1098Vli"]>, "originationDate" | "lenderAcquisitionDate" | "assignmentProof"> };

export function assertObservedVehicleLoanDates(loans: readonly VehicleLoanDates[], asOfDate: string, today = asOfDate): void {
  const documented = loans.filter(loan => loan.sourceTaxYear === 2026 || loan.form1098Vli || loan.refinancingSources);
  if (documented.length === 0) return;
  if (!isActualDate(asOfDate) || asOfDate > today) {
    throw new Error("Documented vehicle loans require a valid calculation as-of date on or before today.");
  }
  for (const loan of documented) {
    if (loan.refinancingSources && !loan.form1098Vli) {
      assertObservedVehicleRefinancingDates(loan, asOfDate);
      continue;
    }
    const statement = loan.form1098Vli;
    const source = statement ? "Form 1098-VLI" : "the documented original vehicle loan";
    if (!isActualDate(loan.acquiredDate) || loan.acquiredDate > asOfDate) {
      throw new Error(`Enter the actual vehicle acquisition date on or before the calculation as-of date for ${source}.`);
    }
    const originationDates = statement ? [loan.loanOriginationDate, statement.originationDate] : [loan.loanOriginationDate];
    if (originationDates.some(date => !isActualDate(date) || date > asOfDate)) {
      const box = statement ? " (Box 3a)" : "";
      throw new Error(`Enter the actual original loan origination date${box} on or before the calculation as-of date for ${source}.`);
    }
    if (statement?.assignmentProof && statement.lenderAcquisitionDate !== null) {
      const acquired = statement.lenderAcquisitionDate;
      const { assignment, paymentLedger } = statement.assignmentProof;
      if (!isActualDate(acquired) || acquired > asOfDate || !isActualDate(assignment.assignedOn) || assignment.assignedOn > asOfDate) {
        throw new Error("Enter the actual Form 1098-VLI Box 3b and assignment dates on or before the calculation as-of date.");
      }
      if (statement.originationDate > acquired) throw new Error("Form 1098-VLI Box 3a must be on or before Box 3b.");
      if (paymentLedger.payments.some(({ paidOn }) => !isActualDate(paidOn) || paidOn > asOfDate)) {
        throw new Error("Enter each assigned Form 1098-VLI payment date on or before the calculation as-of date.");
      }
    }
  }
}

export function verifyForm1098VliAssignment(loan: VehicleLoan): void {
  const statement = loan.form1098Vli;
  if (!statement) return;
  const proof = statement.assignmentProof;
  if (statement.lenderAcquisitionDate === null && !proof) return;
  if (statement.lenderAcquisitionDate === null || !proof) {
    throw new Error("Form 1098-VLI Box 3b for an assigned loan requires the original note, assignment and complete borrower payment records.");
  }
  if (loan.refinanced || loan.refinancingSources || !loan.firstLien) {
    throw new Error("The assigned Form 1098-VLI method requires the unchanged original first-lien loan.");
  }
  if (!d(statement.priorYearInterestRefund).isZero() || statement.priorYearRefundProof) {
    throw new Error("An assigned Form 1098-VLI with a Box 5 recovery requires separate reconciliation.");
  }
  if ([statement.directThirdPartyInterest, statement.reimbursedBorrowerInterest, loan.businessInterestDeducted].some(value => !d(value).isZero())
    || loan.scheduleCVehicleInterestAllocation) {
    throw new Error("Assigned Form 1098-VLI payments by others, reimbursements or business allocations require separate reconciliation.");
  }
  const { originalNote, assignment, paymentLedger } = proof;
  const originalAccount = vehicleLoanAccountIdentity(originalNote.lenderName, originalNote.accountReference);
  const currentAccount = vehicleLoanAccountIdentity(statement.lenderName, statement.loanAccountReference);
  const normal = (value: string) => value.trim().toLowerCase().replace(/\s+/gu, " ");
  if (originalNote.borrower !== loan.owner || originalNote.vin !== loan.vin || originalNote.originatedOn !== statement.originationDate
    || originalAccount !== vehicleLoanAccountIdentity(assignment.originalLenderName, assignment.originalAccountReference)) {
    throw new Error("Match the Form 1098-VLI original note to the borrower, vehicle and original account in the assignment.");
  }
  if (assignment.assignedOn !== statement.lenderAcquisitionDate || normal(originalNote.lenderName) === normal(statement.lenderName)
    || currentAccount !== vehicleLoanAccountIdentity(assignment.successorLenderName, assignment.successorAccountReference)) {
    throw new Error("Match the executed Form 1098-VLI assignment to Box 3b and the successor lender and account.");
  }
  if (paymentLedger.borrower !== loan.owner || currentAccount !== vehicleLoanAccountIdentity(paymentLedger.lenderName, paymentLedger.accountReference)) {
    throw new Error("Match the Form 1098-VLI payment ledger to the borrower and successor lender and account.");
  }
  const paymentReferences = new Set<string>();
  for (const payment of paymentLedger.payments) {
    if (!payment.paidOn.startsWith("2026-") || payment.paidOn < assignment.assignedOn) {
      throw new Error("Only 2026 interest payments on or after the Form 1098-VLI assignment can be counted.");
    }
    const reference = normal(payment.reference);
    if (paymentReferences.has(reference)) throw new Error("Review duplicate payment records for the assigned Form 1098-VLI.");
    paymentReferences.add(reference);
  }
  const paid = sumSourceMoney(...paymentLedger.payments.map(payment => d(payment.interestPaid)));
  if (!paid.eq(statement.reportedInterest) || !paid.eq(loan.interestPaid)) {
    throw new Error("Reconcile the assigned loan payment ledger to Form 1098-VLI Box 1 and borrower-paid interest in exact cents.");
  }
}

function verifyForm1098Vli(loan: VehicleLoan, taxYear: number) {
  const statement = loan.form1098Vli;
  if (!statement) return;
  if (statement.taxYear !== taxYear || statement.payer !== loan.owner
    || statement.lenderName !== loan.lenderName || statement.loanAccountReference !== loan.loanAccountReference
    || statement.vin !== loan.vin || statement.originationDate !== loan.loanOriginationDate) {
    throw new Error("Form 1098-VLI does not match the actual borrower, loan and return year.");
  }
  if (loan.refinanced || loan.refinancingSources) {
    throw new Error("Form 1098-VLI for a refinanced loan requires separate statement reconciliation.");
  }
  verifyForm1098VliAssignment(loan);
  if (!statement.originalUseChecked || !statement.usAssemblyChecked || !loan.originalUse || !loan.finalAssemblyUnitedStates) {
    throw new Error("Form 1098-VLI requires confirmed original use and United States assembly for this statement path.");
  }
  const priorYearRefund = d(statement.priorYearInterestRefund);
  const refundProof = statement.priorYearRefundProof;
  if (!refundProof && priorYearRefund.gt(0)) {
    throw new Error("Form 1098-VLI box 5 requires separate prior-year interest recovery review.");
  }
  if (refundProof) {
    if (!loan.acquiredDate.startsWith("2025-") || !loan.loanOriginationDate.startsWith("2025-")) {
      throw new Error("Form 1098-VLI proof of a 2025 overpayment requires a vehicle acquired and loan originated in 2025.");
    }
    const recoveredAmount = refundProof.method === "cash_refund"
      ? d(refundProof.cashRefundReceived)
      : d(refundProof.currentYearInterestCreditApplied);
    if (priorYearRefund.isZero() || !priorYearRefund.eq(recoveredAmount)) {
      throw new Error("Form 1098-VLI recovery proof must match a positive box 5 amount.");
    }
    if (refundProof.method === "loan_credit") {
      if (!d(statement.directThirdPartyInterest).isZero() || !d(statement.reimbursedBorrowerInterest).isZero()) {
        throw new Error("Form 1098-VLI box 1 credit with third-party payments or reimbursements requires separate reconciliation.");
      }
      const interestWithCredit = sumSourceMoney(d(refundProof.borrowerInterestExcludingCredit), recoveredAmount);
      if (!interestWithCredit.eq(loan.interestPaid)) {
        throw new Error("Form 1098-VLI box 1 borrower interest must include the documented credit exactly once.");
      }
    }
  }
  if (d(loan.nonqualifyingInterest).gt(0)) {
    throw new Error("Form 1098-VLI box 1 already excludes nonqualifying debt. Reconcile any additional exclusion separately.");
  }
  const unreimbursedBorrowerInterest = sumSourceMoney(
    d(statement.reportedInterest),
    d(statement.directThirdPartyInterest).negated(),
    d(statement.reimbursedBorrowerInterest).negated(),
  );
  if (!unreimbursedBorrowerInterest.eq(loan.interestPaid)) {
    throw new Error("Form 1098-VLI box 1 does not reconcile to unreimbursed interest actually paid by the borrower.");
  }
}

export function calculateSchedule1A(input: Schedule1AParams): Schedule1AResult {
  const { taxpayer } = input;
  if (![2025, 2026].includes(taxpayer.taxYear)) throw new Error("Unsupported Schedule 1-A tax year");
  if (taxpayer.taxYear === 2026 && input.asOfDate !== undefined) {
    const { primaryDeathDate, spouseDeathDate } = input.standardDeductionFacts ?? {};
    assertObservedTaxpayerDeathDates([primaryDeathDate, spouseDeathDate], input.asOfDate);
  }
  const lines = taxpayer.taxYear === 2026
    ? { tips: "15", overtime: "27", vehicleInterest: "36", seniors: "43", total: "44" }
    : { tips: "13", overtime: "21", vehicleInterest: "30", seniors: "37", total: "38" };
  if (!input.agi.isFinite() || !input.foreignExcludedIncome.isFinite() || input.foreignExcludedIncome.lt(0)) throw new Error("Invalid Schedule 1-A MAGI inputs");
  const facts = Schedule1ASchema.parse(input.facts);
  if (taxpayer.taxYear === 2026 && input.asOfDate !== undefined) {
    const today = facts.vehicleLoans.some(loan => loan.form1098Vli?.assignmentProof) ? currentLocalCivilDate() : input.asOfDate;
    assertObservedVehicleLoanDates(facts.vehicleLoans, input.asOfDate, today);
  } else if (taxpayer.taxYear === 2026) {
    const assignedLoans = facts.vehicleLoans.filter(loan => loan.form1098Vli?.assignmentProof);
    if (assignedLoans.length) assertObservedVehicleLoanDates(assignedLoans, currentLocalCivilDate());
  }
  const actualSources = facts.sourceTaxYear !== undefined || facts.sourceReference !== undefined || facts.sourceFactsConfirmed !== undefined || facts.allSourcesIncluded !== undefined
    || facts.employeeTips.some(entry => entry.w2SourceIds !== undefined || entry.form4137EmployerSourceId !== undefined || entry.reportingMethod !== undefined || entry.reportingSourceReference !== undefined)
    || facts.businessTips.some(entry => entry.businessSourceId !== undefined || entry.reportedTipSources !== undefined)
    || facts.overtime.some(entry => entry.compensationSourceId !== undefined || entry.reportingSourceReference !== undefined)
    || facts.vehicleLoans.some(loan => loan.form1098Vli !== undefined);
  if (actualSources) {
    if (facts.sourceTaxYear !== taxpayer.taxYear || !facts.sourceReference || facts.sourceFactsConfirmed !== true || facts.allSourcesIncluded !== true) throw new Error("Confirm the complete actual Schedule1-A sources for the return year.");
    if ((facts.employeeTips.length || facts.businessTips.length || facts.overtime.length) && input.canonicalSourcesVerified !== true) throw new Error("Actual Schedule1-A compensation sources require canonical source verification before calculating.");
  }
  const audit = new AuditTrail();
  const magi = sum(input.agi, input.foreignExcludedIncome, d(facts.excludedPuertoRicoIncome), d(facts.form4563Exclusion));
  audit.record("Schedule 1-A", "3", "Modified adjusted gross income", magi, "AGI + excluded Puerto Rico income + Form 2555 lines 45/50 + Form 4563 line 15");
  const marriedSeparate = taxpayer.filingStatus === "married_filing_separately";
  const joint = taxpayer.filingStatus === "married_filing_jointly";
  const ssnEligible = (owner: "primary" | "spouse"): boolean => {
    if (owner === "primary") return facts.primarySsnEligible;
    if (!taxpayer.spouse) throw new Error("Schedule 1-A spouse facts require a spouse");
    if (!joint) throw new Error("Schedule 1-A spouse deduction requires a joint return");
    if (facts.spouseSsnEligible === undefined) throw new Error("Schedule 1-A spouse SSN eligibility is unknown");
    return facts.spouseSsnEligible;
  };
  // Validate owner facts even if the filing-status limitation later produces zero.
  for (const entry of [...facts.employeeTips, ...facts.businessTips, ...facts.overtime]) ssnEligible(entry.owner);
  for (const owner of facts.seniorOwners) ssnEligible(owner);
  const tipEligible = (entry: Schedule1AInput["employeeTips"][number] | Schedule1AInput["businessTips"][number]) =>
    ssnEligible(entry.owner) && entry.eligibleOccupation && entry.voluntaryCashTips && entry.lawfulActivity && entry.meetsSstbRuleOrTransition;
  const employeeTips = sum(...facts.employeeTips.map((entry) => tipEligible(entry)
    ? Decimal.max(d(entry.qualifiedW2Tips), d(entry.qualifiedForm4137Tips)) : d("0")));
  const businessTips = sum(...facts.businessTips.map((entry) => {
    if (!tipEligible(entry)) return d("0");
    if (entry.netProfit === undefined || entry.otherAllocableDeductions === undefined) throw new Error("Schedule1-A requires the actual canonical business profit and allocable deductions.");
    return min(d(entry.qualifiedReportedTips), zeroFloor(d(entry.netProfit).minus(entry.otherAllocableDeductions)));
  }));
  const wageDeductionReduction = zeroFloor(magi.minus(joint ? "300000" : "150000")).div("1000").floor().times("100");
  const tipsDeduction = marriedSeparate ? d("0") : roundDollar(zeroFloor(min(employeeTips.plus(businessTips), d("25000")).minus(wageDeductionReduction)));
  audit.record("Schedule 1-A", lines.tips, "Qualified tips deduction", tipsDeduction, "max(0, min(eligible reported tips, 25000) - 100 × floor(MAGI excess / 1000)); MFS excluded");
  const eligibleOvertime = sum(...facts.overtime.map((entry) => ssnEligible(entry.owner) && entry.requiredByFlsa ? d(entry.qualifiedPremium) : d("0")));
  const overtimeDeduction = marriedSeparate ? d("0") : roundDollar(zeroFloor(min(eligibleOvertime, d(joint ? "25000" : "12500")).minus(wageDeductionReduction)));
  audit.record("Schedule 1-A", lines.overtime, "Qualified overtime compensation deduction", overtimeDeduction, "max(0, min(FLSA premium, 12500 [25000 MFJ]) - 100 × floor(MAGI excess / 1000)); MFS excluded");
  const eligibleVehicleInterestByLoan = facts.vehicleLoans.map((loan, loanIndex) => {
    verifyForm1098Vli(loan, taxpayer.taxYear);
    if (loan.scheduleCVehicleInterestAllocation && input.scheduleCVehicleInterestAllocationVerified !== true) {
      throw new Error("The mixed-use vehicle interest requires the canonical Schedule C reconciliation.");
    }
    if (actualSources || loan.owner !== undefined || loan.sourceTaxYear !== undefined || loan.borrowerQualificationConfirmed !== undefined) {
      if (!loan.owner || loan.sourceTaxYear !== taxpayer.taxYear || !loan.lenderName || !loan.loanAccountReference || !loan.sourceReference || loan.borrowerQualificationConfirmed === undefined) throw new Error("Schedule1-A requires actual vehicle borrower and loan source facts for this year.");
      if (loan.owner === "spouse" && (!joint || !taxpayer.spouse)) throw new Error("Schedule1-A spouse vehicle borrower requires the actual joint household.");
      if (!loan.borrowerQualificationConfirmed) return d("0");
    }
    const refinancing = loan.refinanced ? calculateVehicleRefinancing(loan, taxpayer.taxYear, String(loanIndex + 1)) : undefined;
    if (!loan.refinanced && loan.refinancingSources !== undefined) throw new Error("Vehicle refinancing sources conflict with a non-refinanced loan");
    if (refinancing) audit.merge(refinancing.lines);
    const yearEnd = `${taxpayer.taxYear}-12-31`;
    if (loan.acquiredDate > yearEnd || loan.loanOriginationDate > yearEnd) throw new Error("Vehicle purchase/loan date is after the tax year");
    if (loan.acquiredDate < "2025-01-01" || loan.loanOriginationDate < "2025-01-01" || (!loan.refinanced && !loan.firstLien) || !loan.originalUse || !loan.finalAssemblyUnitedStates || !loan.personalUse || loan.grossVehicleWeightRating >= 14000 || (!loan.refinanced && loan.relatedParty) || loan.lease || loan.fleet || loan.salvageOrScrap) return d("0");
    return refinancing?.eligibleInterest ?? sumSourceMoney(d(loan.interestPaid), d(loan.businessInterestDeducted).negated(), d(loan.nonqualifyingInterest).negated());
  });
  const vehicleReduction = zeroFloor(magi.minus(joint ? "200000" : "100000")).div("1000").ceil().times("200");
  const vehicleInterest = sumSourceMoney(...eligibleVehicleInterestByLoan);
  if (input.scheduleCVehicleInterestAllocationVerified && vehicleInterest.gt(0)) {
    audit.record("Schedule 1-A", "28(ii)", "Vehicle interest deducted as business interest", d(facts.vehicleLoans[0]?.businessInterestDeducted), "Reconciled Schedule C line 16b");
    audit.record("Schedule 1-A", "28(iii)", "Qualified vehicle interest after business allocation", vehicleInterest, "Borrower interest less reconciled Schedule C interest");
  } else if (input.scheduleCVehicleInterestAllocationVerified) {
    throw new Error("The mixed-use vehicle interest must qualify under the original passenger vehicle loan rules.");
  }
  const vehicleInterestDeduction = roundDollar(zeroFloor(min(vehicleInterest, d("10000")).minus(vehicleReduction)));
  const businessOwner = input.scheduleCVehicleInterestOwner;
  if (businessOwner !== undefined && vehicleInterestDeduction.gt(0)
    && eligibleVehicleInterestByLoan.some((interest, index) => interest.gt(0) && facts.vehicleLoans[index]?.owner === businessOwner)) {
    throw new Error("Schedule C and Schedule 1-A vehicle interest for the same owner needs loan-level reconciliation.");
  }
  audit.record("Schedule 1-A", lines.vehicleInterest, "Qualified vehicle loan interest deduction", vehicleInterestDeduction, "max(0, min(eligible interest, 10000) - 200 × ceil(MAGI excess / 1000))");
  const seniorPhaseoutReduction = roundDollar(zeroFloor(magi.minus(joint ? "150000" : "75000")).times("0.06"));
  const seniorPerPerson = zeroFloor(d("6000").minus(seniorPhaseoutReduction));
  const seniorAgeEligible = (owner: "primary" | "spouse") => {
    const person = owner === "primary" ? taxpayer.primary : taxpayer.spouse!;
    const parsed = new Date(`${person.dateOfBirth}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== person.dateOfBirth || person.dateOfBirth > `${taxpayer.taxYear}-12-31`) throw new Error("Invalid senior birth date");
    const deathDate = owner === "primary" ? input.standardDeductionFacts?.primaryDeathDate : input.standardDeductionFacts?.spouseDeathDate;
    if (deathDate === undefined && (taxpayer.taxYear === 2026 || facts.sourceFactsConfirmed === true)) throw new Error("Schedule 1-A senior death status is unknown; provide the actual date or confirmed alive status.");
    if (deathDate !== undefined && deathDate !== null) {
      const death = new Date(`${deathDate}T00:00:00Z`);
      if (!Number.isFinite(death.getTime()) || death.toISOString().slice(0, 10) !== deathDate || deathDate.slice(0, 4) !== String(taxpayer.taxYear) || deathDate < person.dateOfBirth) throw new Error("Schedule 1-A senior death date must be an actual date in the return year, on or after birth.");
    }
    const end = deathDate ?? `${taxpayer.taxYear}-12-31`;
    const birthdayYear = parsed.getUTCFullYear() + 65;
    // An actual leap-day death boundary needs its separate age-attainment rule.
    // Away from February28/Mar1, either boundary gives the same known answer.
    if (person.dateOfBirth.slice(5) === "02-29") {
      if (end < `${birthdayYear}-02-28`) return false;
      if (end >= `${birthdayYear}-03-01`) return true;
      throw new Error("Schedule 1-A senior leap-day death boundary requires its actual age-attainment determination.");
    }
    // Construct the birthday, then subtract one calendar day for attained age.
    const birthday = new Date(`${birthdayYear}-${person.dateOfBirth.slice(5)}T00:00:00Z`);
    birthday.setUTCDate(birthday.getUTCDate() - 1);
    return end >= birthday.toISOString().slice(0, 10);
  };
  // Validate actual dates even when filing status or SSN later disallows the claim.
  const ageEligible = new Map(facts.seniorOwners.map(owner => [owner, seniorAgeEligible(owner)]));
  const seniorDeduction = marriedSeparate ? d("0") : roundDollar(sum(...facts.seniorOwners.map((owner) => {
    return ssnEligible(owner) && ageEligible.get(owner) ? seniorPerPerson : d("0");
  })));
  audit.record("Schedule 1-A", lines.seniors, "Enhanced deduction for seniors", seniorDeduction, "Each eligible person: max(0, 6000 - 6% × MAGI excess); MFS excluded");
  const totalDeduction = sum(tipsDeduction, overtimeDeduction, vehicleInterestDeduction, seniorDeduction);
  audit.record("Schedule 1-A", lines.total, "Total additional deductions", totalDeduction,
    `Lines ${lines.tips} + ${lines.overtime} + ${lines.vehicleInterest} + ${lines.seniors}`);
  return { magi, tipsDeduction, overtimeDeduction, vehicleInterestDeduction, seniorDeduction, seniorPhaseoutReduction, totalDeduction, lines: audit.getLines() };
}
