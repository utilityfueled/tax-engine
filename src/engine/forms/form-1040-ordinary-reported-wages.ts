// Spec: spec/federal/form-1040-ordinary-reported-wages.yaml
import Decimal from "decimal.js";
import { getConstants } from "@/models/constants.js";
import type { TaxYearInput } from "@/models/inputs.js";
import type { TaxReturnResult } from "@/models/outputs.js";
import { d, roundDollar, sumStrings, zeroFloor } from "@/utils/decimal.js";
import { calculateCapitalGainsTax } from "@/utils/tax-math.js";

export const specialW2Boxes = [
  "socialSecurityTips", "allocatedTips", "box10DependentCareBenefits", "box12CodeW", "box12CodeP", "box12CodeQ",
  "box12CodeD", "box12CodeE", "box12CodeF", "box12CodeG", "box12CodeH", "box12CodeS", "box12CodeAA",
  "box12CodeBB", "box12CodeEE", "box12CodeT", "box12CodeTP", "box12CodeTT",
] as const;

const ordinarySources = new Set<keyof TaxYearInput>([
  "taxpayer", "standardDeductionFacts", "deductionElection", "childTaxCredit", "w2s", "form1099Int", "form1099Div",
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

interface DividendLines { ordinary: Decimal; qualified: Decimal; gain: Decimal }

function ordinaryReturnAmounts(
  wages: Decimal, interest: Decimal, payroll: Decimal, statementWithheld: Decimal,
  deduction: Decimal, dividend: DividendLines, includeDividend: boolean,
) {
  const agi = wages.plus(interest).plus(dividend.ordinary).plus(dividend.gain);
  const taxableIncome = zeroFloor(agi.minus(deduction));
  const capital = calculateCapitalGainsTax(taxableIncome, dividend.qualified, dividend.gain, "single", getConstants(2025));
  const tax = capital.tax;
  const withholding = payroll.plus(statementWithheld);
  const refund = zeroFloor(withholding.minus(tax));
  const amountOwed = zeroFloor(tax.minus(withholding));
  const lines: Record<string, Decimal> = {
    "1a": wages, "1": wages, "2b": interest,
    ...(includeDividend ? { "3a": dividend.qualified, "3b": dividend.ordinary, "7": dividend.gain } : {}),
    "9": agi, "11": agi, "15": taxableIncome, "16": tax, "18": tax, "22": tax, "24": tax, "25a": payroll,
    "25b": statementWithheld, "25d": withholding, "33": withholding, "34": refund, "35a": refund, "37": amountOwed,
  };
  return { lines, worksheet: capital.lines, summary: { totalWages: wages, totalInterest: interest,
    totalDividends: dividend.ordinary, qualifiedDividends: dividend.qualified, capitalGainLoss: dividend.gain,
    totalIncome: agi, agi, taxableIncome, ordinaryTax: capital.ordinaryTax, capitalGainsTax: capital.preferentialTax,
    totalTaxBeforeCredits: tax, totalTax: tax, totalWithholding: withholding, totalPayments: withholding, refund, amountOwed } };
}

/** Produce a Form 1040 reporting view only for this separately verified family.
 * The general calculation and its source-cent workpapers remain available to callers. */
export function reportedOrdinaryWageResult(input: TaxYearInput, result: TaxReturnResult): TaxReturnResult {
  const reporting = projectOrdinaryWageResult(input, result);
  if (reporting) return reporting;
  if (result.allLines.some(row => row.form === "1040" && row.line === "25b" && row.inputs.sourceCentsResult !== undefined && row.inputs.dividendWithheld !== undefined)) {
    throw new Error("The reported dividend worksheet is outside the current ordinary sources.");
  }
  return result;
}

function projectOrdinaryWageResult(input: TaxYearInput, result: TaxReturnResult): TaxReturnResult | undefined {
  const { taxpayer, w2s, form1099Int, form1099Div } = input;
  const standard = result.standardDeductionWorksheet;
  if (taxpayer.taxYear !== 2025 || result.taxYear !== 2025 || taxpayer.filingStatus !== "single" || result.filingStatus !== "single" ||
    taxpayer.spouse || taxpayer.dependents.length || !w2s.length || form1099Int.length > 1 || form1099Div.length > 1 ||
    !standard?.eligibleForStandardDeduction || standard.additionalBoxes || standard.dependentLimited || result.deductionUsed !== "standard" ||
    Object.entries(input).some(([key, value]) => !ordinarySources.has(key as keyof TaxYearInput) && value != null && !(Array.isArray(value) && value.length === 0))) return undefined;

  const bank = form1099Int[0];
  const foreign = input.scheduleBPartThree;
  if (foreign && (foreign.hasForeignAccounts || foreign.fbarRequired || foreign.foreignAccountCountries?.length || foreign.hasForeignTrust)) return undefined;
  const ctc = input.childTaxCredit;
  if (ctc && (ctc.bonaFidePuertoRicoResident || [ctc.puertoRicoExcludedIncome, ctc.form4563ExcludedIncome, ctc.possessionIncomeExclusion, ctc.nonTaxableCombatPayElection].some(value => !d(value).isZero()))) return undefined;
  if (w2s.some(w2 => w2.accountHolder === "spouse" || (w2.taxYear !== undefined && w2.taxYear !== 2025) ||
    w2.militaryService || w2.treasuryTippedOccupationCodes?.length || specialW2Boxes.some(key => !d(w2[key]).isZero()) ||
    d(w2.wages).lt(0) || d(w2.federalWithheld).lt(0) || d(w2.federalWithheld).gt(w2.wages))) return undefined;
  if (bank && (bank.accountHolder === "spouse" || (bank.taxYear !== undefined && bank.taxYear !== 2025) || bank.foreignCountry || bank.privateActivityBondFacts ||
    !bank.payer.trim() || d(bank.interestIncome).lte(0) || d(bank.federalWithheld).lt(0) ||
    [bank.earlyWithdrawalPenalty, bank.usSavingsBondInterest, bank.foreignTaxPaid, bank.taxExemptInterest, bank.privateActivityBondInterest, bank.paDirectObligationInterest, bank.stateWithheld].some(value => !d(value).isZero()))) return undefined;

  const statement = form1099Div[0];
  const dividend = {
    ordinary: d(statement?.ordinaryDividends),
    qualified: d(statement?.qualifiedDividends),
    gain: d(statement?.totalCapitalGainDistributions),
  };
  const dividendWithheld = d(statement?.federalWithheld);
  if (statement && (statement.accountHolder === "spouse" || (statement.taxYear !== undefined && statement.taxYear !== 2025) ||
    !statement.payer.trim() || statement.foreignCountry || statement.directQualifiedDividendFacts2026 || statement.directReitDividendFacts ||
    statement.privateActivityBondFacts || dividend.ordinary.lt(0) || dividend.gain.lt(0) || dividend.ordinary.plus(dividend.gain).isZero() ||
    dividend.qualified.lt(0) || dividend.qualified.gt(dividend.ordinary) || dividendWithheld.lt(0) || dividendWithheld.gt(dividend.ordinary.plus(dividend.gain)) ||
    [statement.section1250Gain, statement.section1202Gain, statement.collectiblesGain, statement.nondividendDistributions,
      statement.section199ADividends, statement.foreignTaxPaid, statement.exemptInterestDividends, statement.specifiedPrivateActivityBondInterest,
      statement.paExemptInterestDividendAllocation, statement.stateWithheld].some(value => !d(value).isZero()))) return undefined;

  const constants = getConstants(2025);
  const wages = sumStrings(...w2s.map(w2 => w2.wages));
  const interest = d(bank?.interestIncome);
  const payroll = sumStrings(...w2s.map(w2 => w2.federalWithheld));
  const bankWithheld = d(bank?.federalWithheld);
  // Final 2025 Pub. 596 childless Single limit and the ordinary AMT/Medicare bounds.
  if (wages.lt("19104") || wages.plus(interest).plus(dividend.ordinary).plus(dividend.gain).gt(constants.amt.exemption.single) ||
    sumStrings(...w2s.map(w2 => w2.medicareWages)).gt(constants.additionalMedicareTax.threshold.single) ||
    !result.deductionAmount.eq(constants.standardDeduction.single) || !result.estimatedTaxPenalty.isZero() || result.form2210?.requiresForm2210 ||
    !result.totalAdditionalTaxes.isZero() || !result.totalCredits.isZero() || !result.earnedIncomeCredit.isZero() ||
    result.allLines.some(row => row.form === "1040" && ["25c","26","28","29","30","31"].includes(row.line) && !row.value.isZero())) return undefined;

  const statementWithheld = bankWithheld.plus(dividendWithheld);
  const { line1a, line2b, line25a, line25b } = reportedWageAndSavingsLines(wages, interest, payroll, statementWithheld);
  const exact = ordinaryReturnAmounts(wages, interest, payroll, statementWithheld, result.deductionAmount, dividend, !!statement);
  const hasCents = ![wages, interest, payroll, statementWithheld, ...Object.values(dividend)].every(value => value.isInteger());
  const reportedDividend = { ordinary: roundDollar(dividend.ordinary), qualified: roundDollar(dividend.qualified), gain: roundDollar(dividend.gain) };
  const reported = hasCents ? ordinaryReturnAmounts(line1a, line2b, line25a, line25b, result.deductionAmount, reportedDividend, !!statement) : exact;
  if (exact.summary.amountOwed.gte(1000) || reported.summary.amountOwed.gte(1000)) return undefined;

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
  const withholdingRow = audited.get("25b");
  if (!alreadyReported && bank && statement && (!bankWithheld.isZero() || !dividendWithheld.isZero()) &&
    (!Decimal.isDecimal(withholdingRow?.inputs.bankWithheld) || !withholdingRow.inputs.bankWithheld.eq(bankWithheld) ||
     !Decimal.isDecimal(withholdingRow.inputs.dividendWithheld) || !withholdingRow.inputs.dividendWithheld.eq(dividendWithheld))) {
    throw new Error("The audited Form 1040 line 25b withholding differs from the current bank or dividend statement.");
  }
  const expected = alreadyReported ? reported : exact;
  const auditInputs = { line1a, line2b, taxableIncome: reported.summary.taxableIncome, line25a,
    line25b, tax: reported.summary.totalTax, withholding: reported.summary.totalWithholding,
    ...(statement ? { dividendWithheld, bankWithheld } : {}) };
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
      throw new Error(`Stale audited Form 1040 line ${line} for the current ordinary federal sources.`);
    }
  }
  for (const key of Object.keys(expected.summary) as Array<keyof typeof expected.summary>) {
    if (!result[key].eq(expected.summary[key])) throw new Error(`The federal ${key} differs from the current ordinary federal sources.`);
  }
  const worksheet = new Map<string, TaxReturnResult["allLines"][number]>();
  for (const row of result.allLines) {
    if (row.form !== "QDCG WS") continue;
    if (worksheet.has(row.line)) throw new Error(`Ambiguous audited QDCG worksheet line ${row.line}.`);
    worksheet.set(row.line, row);
  }
  const exactWorksheet = new Map(exact.worksheet.map(row => [row.line, row]));
  for (const item of expected.worksheet) {
    const current = worksheet.get(item.line);
    if (!current) throw new Error(`Missing audited QDCG worksheet line ${item.line}.`);
    const source = exactWorksheet.get(item.line);
    const original = current.inputs.sourceCentsResult;
    const validOriginal = source ? Decimal.isDecimal(original) && original.eq(source.value) : original === undefined;
    if (!current.value.eq(item.value) || (alreadyReported && !validOriginal)) {
      throw new Error(`Stale audited QDCG worksheet line ${item.line}.`);
    }
  }
  if (worksheet.size !== expected.worksheet.length) throw new Error("Unexpected audited QDCG worksheet line.");
  if (alreadyReported || !hasCents) return result;

  const printedWorksheet = reported.worksheet.map(row => {
    const source = exactWorksheet.get(row.line);
    return source ? { ...row, inputs: { ...row.inputs, sourceCentsResult: source.value } } : row;
  });
  return {
    ...result, ...reported.summary,
    allLines: result.allLines.flatMap(row => {
      if (row.form === "QDCG WS") return [];
      if (audited.get(row.line) !== row) return [row];
      const printed = { ...row, value: reported.lines[row.line], formula: row.formula + " (whole-dollar Form 1040 lines)",
        inputs: { sourceCentsResult: row.value, ...auditInputs } };
      return row.line === "16" ? [...printedWorksheet, printed] : [printed];
    }),
  };
}
