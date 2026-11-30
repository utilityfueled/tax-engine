import { MortgageInterestWorksheetSchema } from "@/models/inputs";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date";
import { parseGuidedCurrency } from "./guided-currency";
import type { FilingStatus } from "./guided-interview-flow";

export interface UnreportedMortgageData {
  lender: string;
  accountReference: string;
  homeAddress: string;
  originationDate: string;
  recordsThroughDate: string;
  sourceReference: string;
  balanceSourceReference: string;
  maximumBalance: string;
  actualInterestPaid: string;
  noForm1098Confirmed: boolean | null;
  jointBorrowersConfirmed?: boolean | null;
  separateFundsConfirmed?: boolean | null;
  ordinaryDebtConfirmed: boolean | null;
  ordinaryPaymentsConfirmed: boolean | null;
  sourceFactsConfirmed: boolean | null;
}

export const emptyUnreportedMortgage: UnreportedMortgageData = {
  lender: "", accountReference: "", homeAddress: "", originationDate: "", recordsThroughDate: "", sourceReference: "",
  balanceSourceReference: "", maximumBalance: "", actualInterestPaid: "", noForm1098Confirmed: null,
  ordinaryDebtConfirmed: null, ordinaryPaymentsConfirmed: null, sourceFactsConfirmed: null,
};

function actualAmount(value: string, name: string) {
  const message = `Enter the actual ${name} from your records.`;
  if (!value?.trim()) throw new Error(message);
  let amount;
  try { amount = parseGuidedCurrency(value); } catch { throw new Error(message); }
  if (amount.lt(0)) throw new Error(message);
  return amount;
}

export function buildUnreportedMortgageWorksheet(data: UnreportedMortgageData, filingStatus: FilingStatus) {
  const isJoint = filingStatus === "mfj";
  if (isJoint && data.jointBorrowersConfirmed !== true) {
    throw new Error("Confirm both spouses are the only borrowers, jointly own the main home and paid all the reported interest.");
  }
  if (!isJoint && data.jointBorrowersConfirmed === true) {
    throw new Error("Reconcile the saved joint loan records with the sole borrower on this return.");
  }
  if (filingStatus === "mfs" && data.separateFundsConfirmed !== true) {
    throw new Error("Confirm separate ownership, payments from your separate funds, and no community-property allocation on this return.");
  }
  for (const [field, label] of [
    ["lender", "lender name"], ["accountReference", "loan reference"], ["homeAddress", "main home address"],
    ["sourceReference", "loan, lender and payment record reference"], ["balanceSourceReference", "balance record reference"],
  ] as const) {
    if (!data[field]?.trim()) throw new Error(`Enter the actual ${label} for mortgage interest without Form 1098.`);
  }
  const { originationDate, recordsThroughDate } = data;
  const today = currentLocalCivilDate();
  if (!isActualDate(recordsThroughDate) || !recordsThroughDate.startsWith("2026-") || recordsThroughDate > today) {
    throw new Error("Enter the actual 2026 mortgage record cutoff on or before today.");
  }
  if (today > "2026-12-31" && recordsThroughDate !== "2026-12-31") {
    throw new Error("Confirm the complete year's payment and balance records through December 31, 2026.");
  }
  if (!isActualDate(originationDate) || originationDate < "2018-04-01" || originationDate > recordsThroughDate) {
    throw new Error("Enter the actual loan origination date between April 1, 2018 and the record cutoff.");
  }
  if (data.noForm1098Confirmed !== true) throw new Error("Confirm from actual lender records that no Form 1098 was issued, received or expected for this loan.");
  if (data.ordinaryDebtConfirmed !== true) throw new Error("Confirm the actual ordinary debt and main-home ownership facts.");
  if (data.ordinaryPaymentsConfirmed !== true) throw new Error("Confirm the actual payment scope, including no other amounts, payers or recoveries.");
  const interestPaid = actualAmount(data.actualInterestPaid, "mortgage interest paid, including zero when confirmed");
  const maximumBalance = actualAmount(data.maximumBalance, "highest mortgage balance");
  if (!maximumBalance.gt(0)) throw new Error("Enter an actual positive highest balance for this debt.");
  if (data.sourceFactsConfirmed !== true) throw new Error("Check the actual unreported mortgage records and confirm again after any change.");

  // The affirmed ordinary debt and payment scopes establish these qualification facts and zero exclusions.
  return MortgageInterestWorksheetSchema.parse({
    sourceTaxYear: 2026, sourceReference: data.sourceReference.trim(), sourceFactsConfirmed: true, allHomeDebtIncluded: true,
    loans: [{
      sourceId: "unreported-home-mortgage", loanAccountReference: data.accountReference.trim(), lenderName: data.lender.trim(),
      accountHolder: isJoint ? "joint" : "primary", homeId: data.homeAddress.trim().toLowerCase().replace(/\s+/gu, " "), homeUse: "main",
      qualifiedResidence: true, securedDebt: true, ownershipInterest: true, obligationToRepay: true,
      originationDate, loanType: "original", acquisitionUse: true, currentYearInterestOnly: true,
      interestPaid: interestPaid.toFixed(), interestPaidByOthers: "0", interestDeductedElsewhere: "0", sameYearInterestRefund: "0",
      nonqualifiedInterest: "0", pointsPaid: "0", pointsPaidByOthers: "0", pointsNotInterest: "0", points: { method: "none" },
      balance: { method: "highest_balance", amount: maximumBalance.toFixed(), sourceReference: data.balanceSourceReference.trim() },
    }],
    priorYearInterestRecoveries: [],
  });
}
