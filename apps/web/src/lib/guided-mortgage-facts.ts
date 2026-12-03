import Decimal from "decimal.js";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date";
import type { FilingStatus, MortgageEntryData } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";
import { amountError } from "./guided-required-facts";
import type { MortgageFirstLastData, MortgageMonthlyData, MortgageInterestRateData } from "./guided-mortgage-balances";
import type { MortgageDebtCategoryData } from "./guided-mortgage-debt-categories";
import type { MortgagePointsHistoryData } from "./guided-mortgage-points";

export const mortgagePointFacts = {
  pointsOnMainHome: "Were the points for a loan secured by your main home?",
  pointsEstablishedPractice: "Is paying points an established business practice in the area?",
  pointsWithinUsualAmount: "Were the points no more than the amount generally charged in the area?",
  pointsCashMethod: "Do you use the cash method of accounting?",
  pointsNotServiceFees: "Were the points separate from service fees normally stated separately?",
  pointsOwnFundsSufficient: "Did your funds not borrowed from the lender or broker, plus seller-paid points, cover the points?",
  pointsPurchaseMainHome: "Was this loan used to buy or build your main home?",
  pointsPercentageOfPrincipal: "Were the points figured as a percentage of mortgage principal?",
  pointsOnSettlementStatement: "Does the settlement statement clearly identify these points?",
  pointsFullDeductionElected: "Do you elect to deduct these qualifying points in full this year?",
} as const;

import { mortgagePrepaidSource, type GuidedMortgageInsurancePrepaidData } from './guided-mortgage-insurance-prepaid';

export type MortgageSourceData = {
  insuranceAllocationMethod?: '' | 'manual-annual' | 'current-original-prepaid';
  insurancePrepaid?: GuidedMortgageInsurancePrepaidData;
  sourceTaxYear?: string;
  accountReference?: string;
  /** Actual Form 1098 Box 11. Undefined is legacy unknown, null is a confirmed blank, and an empty string is an unanswered new entry. */
  mortgageAcquisitionDate?: string | null;
  accountHolder?: "" | "primary" | "spouse" | "joint";
  propertyAddress?: string;
  propertyUse?: "" | "main-home" | "second-home" | "other";
  loanType?: "" | "original" | "refinance" | "heloc" | "reverse" | "other";
  proceedsUse?: "" | "acquisition" | "mixed" | "other";
  securedDebt?: boolean | null;
  ownershipInterest?: boolean | null;
  obligationToRepay?: boolean | null;
  interestPaidByReturn?: boolean | null;
  currentYearInterestOnly?: boolean | null;
  rentalOrBusinessUse?: boolean | null;
  mortgageCreditCertificate?: boolean | null;
  specialCircumstances?: boolean | null;
  maximumBalanceDuringYear?: string;
  balanceMethod?: "" | "highest_balance" | "lender_average" | "first_last" | "monthly" | "interest_rate" | "category_worksheet";
  balanceCategories?: MortgageDebtCategoryData;
  balanceFirstLast?: MortgageFirstLastData;
  balanceMonthly?: MortgageMonthlyData;
  balanceInterestRate?: MortgageInterestRateData;
  lenderAverageBalance?: string;
  balanceSourceReference?: string;
  interestPaidByReturnAmount?: string;
  interestPaidByOthers?: string;
  interestDeductedElsewhere?: string;
  sameYearInterestRefund?: string;
  nonqualifiedInterest?: string;
  pointsPaidByReturnAmount?: string;
  pointsPaidByOthers?: string;
  pointsNotInterest?: string;
  pointsPaidDate?: string;
  pointsMethod?: "" | "none" | "current_year" | "ratable" | "completed_amortization";
  pointsHistory?: MortgagePointsHistoryData;
  pointsUse?: "" | "purchase" | "build";
  bindingContractApplies?: boolean | null;
  bindingContractSignedDate?: string;
  bindingContractRequiredClosingDate?: string;
  bindingContractPurchaseDate?: string;
  refundOfOverpaidInterest?: string;
  mortgageInsurancePremiums?: string;
  pointsPaid?: string;
  propertyTaxPaid?: string;
  propertyTaxDisbursementConfirmed?: boolean | null;
  hasMortgageInsuranceAllocation?: boolean | null;
  insuranceContractIssueDate?: string;
  insuranceAllocationTaxYear?: string;
  insuranceQualifiedProvider?: boolean | null;
  insuranceAcquisitionDebt?: boolean | null;
  insuranceQualifiedResidence?: boolean | null;
  insurancePremiumsAllocableToYear?: string;
  sourceFactsConfirmed?: boolean | null;
} & Partial<Record<keyof typeof mortgagePointFacts, boolean | null>>;

export function isEnteredMortgageStatement(entry: MortgageEntryData): boolean {
  // A confirmed blank Box 11 is a source fact. An omitted or unanswered Box 11 is not.
  return entry.mortgageAcquisitionDate === null || Object.values(entry).some(value => value != null && value !== "");
}

export function normalizeMortgageReference(value: string | undefined): string | undefined {
  return value?.trim().toLowerCase().replace(/\s+/gu, " ");
}

/** Ordinary original debt or actual completed category sources; never infer an average from Box 2. */
export function mortgageFactErrors(entries: MortgageEntryData[], taxYear?: number | null, filingStatus?: FilingStatus | null, sourceWorksheet = false): Record<string, string> {
  const errors: Record<string, string> = {};
  const asOfDate = taxYear === 2026 ? currentLocalCivilDate() : undefined;
  const loans = new Set<string>();
  const homes = { "main-home": new Set<string>(), "second-home": new Set<string>() };
  let maximumDebt = new Decimal(0);
  let balancesKnown = true;
  for (const [index, entry] of entries.entries()) {
    const error = (key: string, message: string) => { errors[`mortgage-${index}-${key}`] = message; };
    if (entry.mortgageAcquisitionDate === "") {
      error("acquisition-date", "Enter the actual Box 11 acquisition date or confirm that Box 11 is blank on the original statement.");
    } else if (entry.mortgageAcquisitionDate != null) {
      const acquisition = entry.mortgageAcquisitionDate;
      if (!isActualDate(acquisition) || !acquisition.startsWith(`${entry.sourceTaxYear}-`) || acquisition < entry.originationDate) {
        error("acquisition-date", "Enter the actual Box 11 acquisition date in the statement year, on or after the Box 3 origination date.");
      } else {
        error("acquisition-date", "Reconcile the lender transfer using the original statements, the full-year balance for the underlying mortgage, and the interest actually paid to each lender before calculating.");
      }
    }
    for (const [field, label] of [["lender", "mortgage lender"], ["accountReference", "loan account reference"], ["propertyAddress", "property securing this mortgage"]] as const) {
      if (!entry[field]?.trim()) error(field, `Enter the actual ${label}.`);
    }
    const account = entry.accountReference?.trim().toLowerCase();
    const loanKey = taxYear === 2026 ? JSON.stringify([normalizeMortgageReference(entry.lender), account])
      : `${entry.lender?.trim().toLowerCase()}|${account}`;
    if (account && loans.has(loanKey)) error("duplicate", "Reconcile duplicate mortgage statements for the same loan before calculating.");
    loans.add(loanKey);
    const year = /^20\d{2}$/.test(entry.sourceTaxYear ?? "") ? Number(entry.sourceTaxYear) : undefined;
    if (!year || ![2025, 2026].includes(year) || (taxYear != null && year !== taxYear)) error("year", "Confirm the actual mortgage statement year matches this return.");
    if (!["primary", "spouse", "joint"].includes(entry.accountHolder ?? "")) error("owner", "Confirm the actual borrowers whose payment is claimed on this return.");
    if (filingStatus && filingStatus !== "mfj" && entry.accountHolder !== "primary") error("owner", "A spouse or joint borrower allocation needs its actual separate payment worksheet; this ordinary path supports this taxpayer's payments only.");
    if (!["main-home", "second-home"].includes(entry.propertyUse ?? "")) error("property-use", "Confirm an actual qualified main or second home; other property uses need their supporting worksheet.");
    else homes[entry.propertyUse as keyof typeof homes].add(entry.propertyAddress?.trim().toLowerCase().replace(/\s+/g, " ") ?? "");
    const categories = sourceWorksheet && entry.balanceMethod === "category_worksheet";
    if (entry.loanType !== "original" && !(categories && ["refinance", "heloc"].includes(entry.loanType ?? ""))) error("loan-type", "Refinanced or home-equity loans require the actual completed debt-category worksheet. Reverse and other loan methods remain unsupported here.");
    if (categories ? !["acquisition", "mixed", "other"].includes(entry.proceedsUse ?? "") : entry.proceedsUse !== "acquisition") error("proceeds", "Confirm the actual use traced through the original debt. Mixed or other uses require the completed category and interest-allocation worksheet.");
    for (const [field, label] of [
      ["securedDebt", "legally secured debt on this home"], ["ownershipInterest", "an ownership interest in this home"],
      ["obligationToRepay", "a genuine obligation and intention to repay the debt"],
      ["interestPaidByReturn", "the claimed payment share was paid by taxpayers on this return"],
      ["currentYearInterestOnly", "the source interest is deductible payment for this year, with no prepaid interest for a later year"],
    ] as const) if (entry[field] !== true) error(field, `This ordinary route requires actual confirmation of ${label}.`);
    for (const [field, label] of [["rentalOrBusinessUse", "rental or business use"], ["mortgageCreditCertificate", "a mortgage credit certificate"], ["specialCircumstances", "cooperative, construction, ground-rent or other special mortgage rules"]] as const) {
      if (entry[field] !== false) error(field, `Confirm whether ${label} applies. An applicable or unknown special rule requires its source worksheet before this ordinary path can calculate.`);
    }
    for (const [field, label] of [
      ["mortgageInterest", "mortgage interest, Box 1"], ["outstandingPrincipal", "mortgage principal, Box 2"],
      ["maximumBalanceDuringYear", "maximum loan balance at any time during the tax year"],
      ["refundOfOverpaidInterest", "prior-year interest refund, Box 4"], ["mortgageInsurancePremiums", "mortgage insurance premiums, Box 5"],
      ["pointsPaid", "purchase points, Box 6"], ["propertyTaxPaid", "qualified real estate taxes actually paid from this mortgage account"],
    ] as const) {
      if (sourceWorksheet && field === "maximumBalanceDuringYear" && entry.balanceMethod !== "highest_balance" && !entry.maximumBalanceDuringYear?.trim()) continue;
      const message = amountError(entry[field], label);
      if (message) error(field, message);
    }
    if (!isActualDate(entry.originationDate) || (year && entry.originationDate > `${year}-12-31`)) {
      error("date", "Enter the actual mortgage origination date, no later than the statement year.");
    } else if (year === 2026 && asOfDate && entry.originationDate > asOfDate) {
      error("date", "Enter the actual Box 3 mortgage origination date on or before today.");
    }
    if (entry.originationDate <= "1987-10-13" && !categories) error("grandfathered", "Grandfathered debt needs its completed category and continuous-security history before this path can calculate.");
    const validAmount = (field: "maximumBalanceDuringYear" | "outstandingPrincipal" | "refundOfOverpaidInterest" | "pointsPaid" | "propertyTaxPaid" | "mortgageInsurancePremiums") => !amountError(entry[field], field);
    if (validAmount("maximumBalanceDuringYear")) {
      maximumDebt = maximumDebt.plus(parseGuidedCurrency(entry.maximumBalanceDuringYear));
      if (validAmount("outstandingPrincipal") && parseGuidedCurrency(entry.maximumBalanceDuringYear).lt(parseGuidedCurrency(entry.outstandingPrincipal))) error("maximum", "The maximum balance cannot be less than the actual Box 2 balance.");
    } else balancesKnown = false;
    if (!sourceWorksheet && validAmount("refundOfOverpaidInterest") && parseGuidedCurrency(entry.refundOfOverpaidInterest).gt(0)) error("refund", "A prior-year interest refund needs its actual tax-benefit recovery worksheet.");
    if (validAmount("propertyTaxPaid") && parseGuidedCurrency(entry.propertyTaxPaid).gt(0) && entry.propertyTaxDisbursementConfirmed !== true) error("property-tax", "Confirm actual qualified real estate tax disbursements, excluding escrow deposits, fees, assessments and amounts entered elsewhere.");
    const ownPoints = sourceWorksheet && !amountError(entry.pointsPaidByReturnAmount, "points") && !amountError(entry.pointsNotInterest, "point fees")
      ? parseGuidedCurrency(entry.pointsPaidByReturnAmount).minus(parseGuidedCurrency(entry.pointsNotInterest)) : parseGuidedCurrency(validAmount("pointsPaid") ? entry.pointsPaid : "0");
    if (validAmount("pointsPaid") && ownPoints.gt(0) && (!sourceWorksheet || !["ratable", "completed_amortization"].includes(entry.pointsMethod ?? ""))) {
      if (entry.loanType !== "original") error("points-history", "Refinancing points require their actual amortization or separately qualified improvement history before this route can calculate.");
      if (entry.propertyUse !== "main-home") error("points-home", "Purchase points on a second home need their actual amortization worksheet; they cannot use the main-home full-deduction route.");
      if (!year || !entry.originationDate.startsWith(`${year}-`)) error("points-year", "Prior-loan points need their actual amortization history; only qualifying current-year purchase points are supported here.");
      const paidDate = entry.pointsPaidDate;
      if (year === 2026 && asOfDate && entry.pointsMethod === "current_year" && paidDate && isActualDate(paidDate)
        && paidDate.startsWith("2026-") && paidDate > asOfDate) {
        error("points-date", "Enter the actual purchase-points payment date on or before today.");
      }
      for (const field of Object.keys(mortgagePointFacts) as (keyof typeof mortgagePointFacts)[]) if (entry[field] !== true) error(field, "Confirm every full-deduction purchase-points condition. Other points require an amortization or allocation worksheet.");
    }
    if (entry.insuranceAllocationMethod === 'current-original-prepaid' && (year !== 2026 || entry.hasMortgageInsuranceAllocation !== true)) error('insurance-method', 'Reconcile the saved original prepaid method with actual 2026 insurance evaluation.');
    if (year === 2026) {
      if (typeof entry.hasMortgageInsuranceAllocation !== "boolean") error("insurance-review", "Confirm whether current or prepaid mortgage insurance premiums need evaluation for this year.");
      if (entry.hasMortgageInsuranceAllocation === false && validAmount("mortgageInsurancePremiums") && parseGuidedCurrency(entry.mortgageInsurancePremiums).gt(0)) error("insurance-review", "Positive Box 5 premiums require the actual contract and annual allocation facts.");
      if (entry.hasMortgageInsuranceAllocation === false && !amountError(entry.insurancePremiumsAllocableToYear, "insurance allocation") && parseGuidedCurrency(entry.insurancePremiumsAllocableToYear).gt(0)) error("insurance-review", "Reconcile the saved positive annual insurance allocation before saying no premiums need evaluation.");
      if (entry.hasMortgageInsuranceAllocation === true) {
        if (entry.insuranceAllocationTaxYear !== entry.sourceTaxYear) error("insurance-year", "Enter the actual insurance allocation year matching this return.");
        const issueDate = entry.insuranceContractIssueDate;
        if (!issueDate || !isActualDate(issueDate) || issueDate > `${year}-12-31`) {
          error("insurance-contract", "Enter the actual mortgage-insurance contract issue date.");
        } else if (asOfDate && issueDate > asOfDate) {
          error("insurance-contract", "Enter the actual mortgage insurance contract issue date on or before today.");
        }
        for (const field of ["insuranceQualifiedProvider", "insuranceAcquisitionDebt", "insuranceQualifiedResidence"] as const) if (typeof entry[field] !== "boolean") error(field, "Confirm the actual insurance provider, acquisition-debt and qualified-residence facts.");
        if (entry.insuranceAllocationMethod === 'current-original-prepaid') {
          try { mortgagePrepaidSource(entry); } catch (cause) { error('insurance-originals', cause instanceof Error ? cause.message : 'Complete the actual original premium facts.'); }
          if (entry.insurancePremiumsAllocableToYear?.trim()) { const message = amountError(entry.insurancePremiumsAllocableToYear, 'saved annual mortgage insurance allocation'); if (message) error('insurance-allocation', message); }
        } else {
          if (entry.insuranceAllocationMethod !== undefined && entry.insuranceAllocationMethod !== 'manual-annual') error('insurance-method', 'Choose the actual insurance allocation method.');
          const message = amountError(entry.insurancePremiumsAllocableToYear, "insurance premiums allocable to this tax year after any prepaid-premium allocation");
          if (message) error("insurance-allocation", message);
        }
      }
    }
    if (entry.sourceFactsConfirmed !== true) error("confirmation", "Confirm the complete mortgage statement and qualification facts after the last edit.");
  }
  if (homes["main-home"].size > 1 || homes["second-home"].size > 1) errors.mortgageHomes = "More than one main or second home needs the actual qualified-home timing and election worksheet.";
  // This conservative bound supports the fully deductible path without inventing
  // an average balance or assuming the old debt category survives refinancing.
  const bound = filingStatus === "mfs" ? "375000" : "750000";
  if (!sourceWorksheet && balancesKnown && maximumDebt.gt(bound)) errors.mortgageDebtLimit = "The combined actual maximum balances exceed this ordinary route's debt bound. The Pub. 936 debt-limit worksheet is required; Box 2 cannot substitute for it.";
  return errors;
}
