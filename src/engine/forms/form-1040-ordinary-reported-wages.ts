// Spec: spec/federal/form-1040-ordinary-reported-wages.yaml
import type Decimal from "decimal.js";
import { getConstants } from "@/models/constants.js";
import type { TaxYearInput } from "@/models/inputs.js";
import type { TaxReturnResult } from "@/models/outputs.js";
import { d, roundDollar, sumStrings, zeroFloor } from "@/utils/decimal.js";
import { calculateRegularIncomeTax } from "@/utils/tax-math.js";

export const specialW2Boxes = [
  "socialSecurityTips", "allocatedTips", "box10DependentCareBenefits", "box12CodeW", "box12CodeP", "box12CodeQ",
  "box12CodeD", "box12CodeE", "box12CodeF", "box12CodeG", "box12CodeH", "box12CodeS", "box12CodeAA",
  "box12CodeBB", "box12CodeEE", "box12CodeT", "box12CodeTP", "box12CodeTT",
] as const;

const ordinarySources = new Set<keyof TaxYearInput>([
  "taxpayer", "standardDeductionFacts", "deductionElection", "childTaxCredit", "w2s", "form1099Int",
  "scheduleBPartThree", "ohioResidency", "ohioPayments", "ohioReturnHeaderSources", "paOrdinaryReturnFacts", "paOrdinaryReturnCompletionSources",
]);

/** Source cents within one printed line are aggregated before rounding. */
export function reportedWageAndSavingsLines(wages: Decimal, interest: Decimal, payrollWithheld: Decimal, statementWithheld: Decimal) {
  const line1a = roundDollar(wages);
  const line2b = roundDollar(interest);
  const line25a = roundDollar(payrollWithheld);
  const line25b = roundDollar(statementWithheld);
  return { line1a, line2b, line25a, line25b, withholding: line25a.plus(line25b) };
}

/** Produce a Form 1040 reporting view only for this separately verified family.
 * The general calculation and its source-cent workpapers remain available to callers. */
export function reportedOrdinaryWageResult(input: TaxYearInput, result: TaxReturnResult): TaxReturnResult {
  const { taxpayer, w2s, form1099Int } = input;
  const standard = result.standardDeductionWorksheet;
  if (taxpayer.taxYear !== 2025 || result.taxYear !== 2025 || taxpayer.filingStatus !== "single" || result.filingStatus !== "single" ||
    taxpayer.spouse || taxpayer.dependents.length || !w2s.length || form1099Int.length > 1 ||
    !standard?.eligibleForStandardDeduction || standard.additionalBoxes || standard.dependentLimited || result.deductionUsed !== "standard" ||
    Object.entries(input).some(([key, value]) => !ordinarySources.has(key as keyof TaxYearInput) && value != null && !(Array.isArray(value) && value.length === 0))) return result;

  const bank = form1099Int[0];
  const foreign = input.scheduleBPartThree;
  if (foreign && (foreign.hasForeignAccounts || foreign.fbarRequired || foreign.foreignAccountCountries?.length || foreign.hasForeignTrust)) return result;
  const ctc = input.childTaxCredit;
  if (ctc && (ctc.bonaFidePuertoRicoResident || [ctc.puertoRicoExcludedIncome, ctc.form4563ExcludedIncome, ctc.possessionIncomeExclusion, ctc.nonTaxableCombatPayElection].some(value => !d(value).isZero()))) return result;
  if (w2s.some(w2 => w2.accountHolder === "spouse" || (w2.taxYear !== undefined && w2.taxYear !== 2025) ||
    w2.militaryService || w2.treasuryTippedOccupationCodes?.length || specialW2Boxes.some(key => !d(w2[key]).isZero()) ||
    d(w2.wages).lt(0) || d(w2.federalWithheld).lt(0) || d(w2.federalWithheld).gt(w2.wages))) return result;
  if (bank && (bank.accountHolder === "spouse" || (bank.taxYear !== undefined && bank.taxYear !== 2025) || bank.foreignCountry || bank.privateActivityBondFacts ||
    !bank.payer.trim() || d(bank.interestIncome).lte(0) || d(bank.federalWithheld).lt(0) ||
    [bank.earlyWithdrawalPenalty, bank.usSavingsBondInterest, bank.foreignTaxPaid, bank.taxExemptInterest, bank.privateActivityBondInterest, bank.paDirectObligationInterest, bank.stateWithheld].some(value => !d(value).isZero()))) return result;

  const constants = getConstants(2025);
  const wages = sumStrings(...w2s.map(w2 => w2.wages));
  const interest = d(bank?.interestIncome);
  const payroll = sumStrings(...w2s.map(w2 => w2.federalWithheld));
  const bankWithheld = d(bank?.federalWithheld);
  if ([wages, interest, payroll, bankWithheld].every(value => value.isInteger())) return result;
  // Final 2025 Pub. 596 childless Single limit and the ordinary AMT/Medicare bounds.
  if (wages.lt("19104") || wages.plus(interest).gt(constants.amt.exemption.single) ||
    sumStrings(...w2s.map(w2 => w2.medicareWages)).gt(constants.additionalMedicareTax.threshold.single) ||
    !result.deductionAmount.eq(constants.standardDeduction.single) || !result.agi.eq(wages.plus(interest)) ||
    !result.totalWages.eq(wages) || !result.totalInterest.eq(interest) || !result.totalIncome.eq(result.agi) ||
    !result.totalTax.eq(result.ordinaryTax) || !result.totalPayments.eq(payroll.plus(bankWithheld)) ||
    !result.estimatedTaxPenalty.isZero() || result.form2210?.requiresForm2210 || result.amountOwed.gte(1000)) return result;

  // Keep the source split for 25a/25b auditable, including older results passed
  // directly to a PDF mapper and views already prepared by the workspace.
  const exact25a = result.allLines.find(row => row.form === "1040" && row.line === "25a")?.value;
  const exact25b = result.allLines.find(row => row.form === "1040" && row.line === "25b")?.value;
  if (!exact25a?.eq(payroll) || !exact25b?.eq(bankWithheld)) return result;
  const { line1a, line2b, line25a, line25b, withholding } = reportedWageAndSavingsLines(wages, interest, payroll, bankWithheld);
  const agi = line1a.plus(line2b);
  const taxable = zeroFloor(agi.minus(result.deductionAmount));
  const tax = calculateRegularIncomeTax(taxable, "single", constants);
  const refund = zeroFloor(withholding.minus(tax));
  const due = zeroFloor(tax.minus(withholding));
  if (due.gte(1000)) return result;
  const lines: Record<string, Decimal> = {
    "1a": line1a, "1": line1a, "1z": line1a, "2b": line2b, "9": agi, "11": agi, "15": taxable,
    "16": tax, "18": tax, "22": tax, "24": tax, "25a": line25a, "25b": line25b, "25d": withholding,
    "33": withholding, "34": refund, "35a": refund, "37": due,
  };
  return {
    ...result, totalWages: line1a, totalInterest: line2b, totalIncome: agi, agi, taxableIncome: taxable,
    ordinaryTax: tax, totalTaxBeforeCredits: tax, totalTax: tax, totalWithholding: withholding, totalPayments: withholding,
    refund, amountOwed: due,
    allLines: result.allLines.map(row => row.form === "1040" && lines[row.line] !== undefined
      ? { ...row, value: lines[row.line], formula: row.formula + " (whole-dollar Form 1040 lines)",
        inputs: { sourceCentsResult: row.value, line1a, line2b, taxableIncome: taxable, line25a, line25b, tax, withholding } }
      : row),
  };
}
