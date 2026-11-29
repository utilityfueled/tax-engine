/** Original-loan and Schedule C source reconciliation shared by both federal schedules. */
import Decimal from "decimal.js";
import type { Schedule1AInput, TaxYearInput } from "@/models/inputs.js";
import { d } from "@/utils/decimal.js";
import { sumSourceMoney } from "@/utils/sum-source-money.js";

const normalized = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

export function reconcileScheduleCVehicleInterest(input: TaxYearInput, facts: Schedule1AInput) {
  const [loan] = facts.vehicleLoans.filter(row => row.scheduleCVehicleInterestAllocation !== undefined);
  const proof = loan?.scheduleCVehicleInterestAllocation;
  if (!loan || !proof) return undefined;
  const business = input.scheduleC;
  const interestSource = business?.sourceFacts?.interest;
  const statement = loan.form1098Vli;
  const businessInterest = d(interestSource?.vehicleLoanInterest);
  if (input.taxpayer.taxYear !== 2026 || facts.vehicleLoans.length !== 1 || business?.accountingMethod !== "cash"
    || !interestSource?.sourceReference || !businessInterest.gt(0) || !statement || loan.refinanced || loan.refinancingSources
    || statement.lenderAcquisitionDate !== null || statement.priorYearRefundProof
    || [statement.directThirdPartyInterest, statement.reimbursedBorrowerInterest, statement.priorYearInterestRefund, loan.nonqualifyingInterest].some(amount => !d(amount).isZero())
    || d(business.expenses?.carAndTruck).gt(0) || d(business.expenses?.depreciation).gt(0)
    || input.form4562 || input.scheduleF || input.rentalProperties.length || input.royaltyPropertySources || input.scheduleK1.length) {
    throw new Error("The mixed-use vehicle interest method requires one original Form 1098-VLI, ordinary cash Schedule C interest and no other vehicle deduction activity.");
  }
  const normalizeAccount = (value: string) => value.toLowerCase().replace(/\s+/gu, "");
  if (proof.borrower !== loan.owner || loan.owner !== business.accountHolder || !loan.lenderName || !loan.loanAccountReference
    || normalized(proof.scheduleCInterestReference) !== normalized(interestSource.sourceReference)
    || normalized(proof.lenderName) !== normalized(loan.lenderName)
    || normalizeAccount(proof.loanAccountReference) !== normalizeAccount(loan.loanAccountReference)
    || proof.vin !== loan.vin || proof.loanOriginationDate !== loan.loanOriginationDate
    || statement.payer !== loan.owner || statement.lenderName !== loan.lenderName || statement.loanAccountReference !== loan.loanAccountReference
    || statement.vin !== loan.vin || statement.originationDate !== loan.loanOriginationDate) {
    throw new Error("The mixed-use vehicle interest records must identify the same borrower, lender, masked account, VIN, origination date and Schedule C source.");
  }
  const borrowerInterest = d(loan.interestPaid);
  const businessMiles = d(proof.businessMiles);
  const personalMiles = d(proof.personalMiles);
  const totalMiles = d(proof.totalMiles);
  const Exact = Decimal.clone({ precision: Math.max(businessInterest.sd(), borrowerInterest.sd()) + Math.max(businessMiles.sd(), totalMiles.sd()) });
  if (!borrowerInterest.eq(statement.reportedInterest) || !businessInterest.eq(loan.businessInterestDeducted)
    || businessInterest.decimalPlaces() > 2 || !borrowerInterest.gt(businessInterest)
    || !businessMiles.gt(0) || !personalMiles.gt(0) || !sumSourceMoney(businessMiles, personalMiles).eq(totalMiles)
    || new Exact(businessInterest).times(totalMiles).gt(new Exact(borrowerInterest).times(businessMiles))) {
    throw new Error("The mixed-use vehicle interest must reconcile to Schedule C and the borrower interest allocated from the actual mileage records.");
  }
  return { loan, proof, businessInterest, businessMiles, personalMiles, totalMiles };
}
