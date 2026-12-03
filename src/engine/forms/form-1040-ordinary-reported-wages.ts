// Spec: spec/federal/form-1040-ordinary-reported-wages.yaml
import Decimal from "decimal.js";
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

function ordinaryReturnAmounts(wages: Decimal, interest: Decimal, payroll: Decimal, bankWithheld: Decimal, deduction: Decimal) {
  const agi = wages.plus(interest);
  const taxableIncome = zeroFloor(agi.minus(deduction));
  const tax = calculateRegularIncomeTax(taxableIncome, "single", getConstants(2025));
  const withholding = payroll.plus(bankWithheld);
  const refund = zeroFloor(withholding.minus(tax));
  const amountOwed = zeroFloor(tax.minus(withholding));
  const lines: Record<string, Decimal> = {
    "1a": wages, "1": wages, "2b": interest, "9": agi, "11": agi, "15": taxableIncome,
    "16": tax, "18": tax, "22": tax, "24": tax, "25a": payroll, "25b": bankWithheld,
    "25d": withholding, "33": withholding, "34": refund, "35a": refund, "37": amountOwed,
  };
  return { lines, summary: { totalWages: wages, totalInterest: interest, totalIncome: agi, agi, taxableIncome,
    ordinaryTax: tax, totalTaxBeforeCredits: tax, totalTax: tax, totalWithholding: withholding, totalPayments: withholding, refund, amountOwed } };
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
  // Final 2025 Pub. 596 childless Single limit and the ordinary AMT/Medicare bounds.
  if (wages.lt("19104") || wages.plus(interest).gt(constants.amt.exemption.single) ||
    sumStrings(...w2s.map(w2 => w2.medicareWages)).gt(constants.additionalMedicareTax.threshold.single) ||
    !result.deductionAmount.eq(constants.standardDeduction.single) || !result.estimatedTaxPenalty.isZero() || result.form2210?.requiresForm2210 ||
    !result.totalAdditionalTaxes.isZero() || !result.totalCredits.isZero() || !result.earnedIncomeCredit.isZero() ||
    result.allLines.some(row => row.form === "1040" && ["25c","26","28","29","30","31"].includes(row.line) && !row.value.isZero())) return result;

  const { line1a, line2b, line25a, line25b } = reportedWageAndSavingsLines(wages, interest, payroll, bankWithheld);
  const exact = ordinaryReturnAmounts(wages, interest, payroll, bankWithheld, result.deductionAmount);
  const hasCents = ![wages, interest, payroll, bankWithheld].every(value => value.isInteger());
  const reported = hasCents ? ordinaryReturnAmounts(line1a, line2b, line25a, line25b, result.deductionAmount) : exact;
  if (exact.summary.amountOwed.gte(1000) || reported.summary.amountOwed.gte(1000)) return result;

  // A nested mapper receives the reported view after the workspace has removed
  // identifiers. Recheck the exact amounts and the printed amounts using the
  // current income and withholding; the presence of sourceCentsResult proves neither.
  const audited = new Map<string, TaxReturnResult["allLines"][number]>();
  for (const row of result.allLines) {
    if (row.form !== "1040" || !(Object.hasOwn(exact.lines, row.line) || row.line === "1z")) continue;
    if (audited.has(row.line)) throw new Error(`Ambiguous audited Form 1040 line ${row.line}.`);
    audited.set(row.line, row);
  }
  const alreadyReported = [...audited.values()].some(row => row.inputs.sourceCentsResult !== undefined);
  const expected = alreadyReported ? reported : exact;
  const auditInputs = { line1a, line2b, taxableIncome: reported.summary.taxableIncome, line25a,
    line25b, tax: reported.summary.totalTax, withholding: reported.summary.totalWithholding };
  // The engine historically calls line 1z "1". Some results also retain 1z.
  if (audited.has("1z")) { exact.lines["1z"] = wages; reported.lines["1z"] = line1a; }
  for (const [line, amount] of Object.entries(expected.lines)) {
    const row = audited.get(line);
    if (!row) throw new Error(`Missing audited Form 1040 line ${line}.`);
    const original = row.inputs.sourceCentsResult;
    const invalidBasis = alreadyReported && (!Decimal.isDecimal(original) || !original.eq(exact.lines[line]) ||
      Object.entries(auditInputs).some(([key, expectedInput]) => {
        const supplied = row.inputs[key];
        return !Decimal.isDecimal(supplied) || !supplied.eq(expectedInput);
      }));
    if (!row.value.eq(amount) || invalidBasis) {
      throw new Error(`Stale audited Form 1040 line ${line} for the current ordinary wage and bank sources.`);
    }
  }
  for (const key of Object.keys(expected.summary) as Array<keyof typeof expected.summary>) {
    if (!result[key].eq(expected.summary[key])) throw new Error(`The federal ${key} differs from the current ordinary wage and bank sources.`);
  }
  if (alreadyReported || !hasCents) return result;

  return {
    ...result, ...reported.summary,
    allLines: result.allLines.map(row => audited.get(row.line) === row
      ? { ...row, value: reported.lines[row.line], formula: row.formula + " (whole-dollar Form 1040 lines)",
        inputs: { sourceCentsResult: row.value, ...auditInputs } }
      : row),
  };
}
