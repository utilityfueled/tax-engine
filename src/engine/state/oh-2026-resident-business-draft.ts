/**
 * Spec: state/oh-2026-resident-business-draft.yaml. Provisional 2026 draft for a single full-year Ohio resident under 65
 * with W-2 wages (the ordinary employee method) and one primary cash Schedule C. Not a complete 2026 return.
 *
 * R.C. 5747.01(A)(28): deduct business income up to $250,000. The 2025 Schedule of Business Income (booklet printed pages
 * 26-27): line 2 Schedule C net profit, line 10 total, line 11 lesser of line 10 and IT 1040 line 1, line 12 $250,000,
 * line 13 lesser of lines 11 and 12 (the deduction), line 14 line 11 - line 13, line 15 lesser of line 14 and IT 1040
 * line 5, line 16 3% of line 15 (R.C. 5747.02(A)(4)). MAGI (R.C. 5747.01(II)) adds the deduction back.
 */
import Decimal from 'decimal.js';
import { OHIO_2026_RESIDENT_BUSINESS_METHOD } from '@/models/ohio-2026-resident-business-draft.js';
import { OHIO_2026_BASELINE } from '@/models/ohio-2026-baseline.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { AuditTrail } from '@/utils/audit.js';
import { roundDollar } from '@/utils/decimal.js';
import { calculateOhio2026Baseline } from './oh-2026-baseline.js';
import { calculateOhio2026ResidentBusinessEmployeeSource, readOhio2026OrdinarySource } from './oh-2026-ordinary-source.js';
import type { Ohio2026ReturnDraftResult } from './oh-2026-return-draft.js';

export interface Ohio2026ResidentBusinessDraftResult extends Omit<Ohio2026ReturnDraftResult, 'ruleVersion'> {
  ruleVersion: typeof OHIO_2026_RESIDENT_BUSINESS_METHOD;
  deductibleHalfSelfEmploymentTax: Decimal;
  businessIncomeDeduction: Decimal;
  modifiedAdjustedGrossIncome: Decimal;
  taxableBusinessIncome: Decimal;
  taxableNonbusinessIncome: Decimal;
  nonbusinessTax: Decimal;
  businessTax: Decimal;
}

function fail(message: string): never { throw new Error(`Ohio2026 resident business draft: ${message}`); }

export function calculateOhio2026ResidentBusinessDraft(input: TaxYearInput, sources: unknown): Ohio2026ResidentBusinessDraftResult {
  const context = calculateOhio2026ResidentBusinessEmployeeSource(input, sources);
  const actual = readOhio2026OrdinarySource(context, input, sources);
  const business = actual.residentBusiness;
  if (!business || actual.filingStatus !== 'single' || actual.eligibleExemptions !== 1) fail('the admitted single resident business source is required');
  const federalAgi = new Decimal(actual.federalAgi);
  const halfSe = new Decimal(business.deductibleHalf);
  // Schedule of Business Income: Ohio lines are whole dollars, so the Schedule C profit rounds once on line 2.
  const line2 = roundDollar(new Decimal(business.netProfit)), line10 = line2;
  const line11 = Decimal.min(line10, federalAgi), line12 = new Decimal(250000), line13 = Decimal.min(line11, line12), line14 = line11.minus(line13);
  const ohioAgi = federalAgi.minus(line13);
  const baselineInput = { taxYear: 2026, filingStatus: 'single' as const, ohioAdjustedGrossIncome: ohioAgi, businessIncomeDeduction: line13,
    qualifyingCapitalGainsAndPayrollDeduction: '0', taxableBusinessIncome: line14, eligibleExemptions: 1, primaryQualifyingIncome: actual.primaryQualifyingIncome };
  const beforeCredits = calculateOhio2026Baseline({ ...baselineInput, precedingCredits: '0' });
  // R.C. 5747.022: $20 per exemption when MAGI less exemptions is under $30,000, limited to the tax.
  const personalExemptionCredit = beforeCredits.modifiedAdjustedGrossIncome.minus(beforeCredits.exemptions).lt('30000')
    ? Decimal.min(beforeCredits.totalTax, new Decimal(20).times(actual.eligibleExemptions)) : new Decimal(0);
  const baseline = calculateOhio2026Baseline({ ...baselineInput, precedingCredits: personalExemptionCredit });
  // Spec: state/oh-2026-resident-business-draft.yaml#withholding-whole-dollars. Compare the withholding the way line 14 prints it.
  const incomeTax = baseline.taxAfterJointCredit, withholding = roundDollar(new Decimal(actual.withholding));
  if (withholding.lt(incomeTax)) fail('a 2026 balance due needs the IT/SD 2210 estimated-payment method, which is not published');
  const refund = roundDollar(withholding.minus(incomeTax));
  const audit = new AuditTrail();
  const form = 'OH2026 Schedule of Business Income draft';
  for (const [line, label, value, formula] of [
    ['2', 'Schedule C net profit', line2, 'Federal Schedule C line 31 for the one primary cash business, rounded once; the deductible half of SE tax is not netted'],
    ['10', 'Total business income', line10, 'Line 2 (no other business income admitted)'],
    ['11', 'Business income limited to Ohio line 1', line11, 'min(line 10, IT 1040 line 1 = federal AGI)'],
    ['12', 'Business income deduction limit', line12, 'R.C. 5747.01(A)(28): $250,000 (single)'],
    ['13', 'Business income deduction', line13, 'min(line 11, line 12); deducted on the Schedule of Adjustments'],
    ['14', 'Business income after the deduction', line14, 'line 11 - line 13'],
    ['15', 'Taxable business income', baseline.taxableBusinessIncomeAfterExemptions, 'min(line 14, IT 1040 line 5): only unused exemptions reduce it; R.C. 5747.02(A)(4)(b)'],
    ['16', 'Business income tax', baseline.businessTax, '3% of line 15, rounded; R.C. 5747.02(A)(4)'],
  ] as const) audit.record(form, line, label, value, formula);
  for (const [line, label, value, formula] of [
    ['AGI', 'Actual W-2 wages and Schedule C profit less the deductible half of SE tax', federalAgi, 'round(W-2 box 1 + Schedule C net profit - deductible half SE); no other sources admitted'],
    ['half-SE', 'Deductible half of self-employment tax', halfSe, 'Schedule SE with the 2026 wage base after W-2 Social Security wages'],
    ['ohio-agi', 'Ohio AGI after the business income deduction', ohioAgi, 'Federal AGI - Schedule of Business Income line 13'],
    ['personal-credit', 'Personal exemption credit', personalExemptionCredit, '$20 per exemption only if MAGI less exemptions < 30,000, limited to tax; R.C. 5747.022'],
    ['income-tax', 'Income tax after credits', incomeTax, 'Nonbusiness tax + business tax - personal exemption credit; full-year resident, no IT NRC'],
    ['withholding', 'Actual Ohio compensation withholding', withholding, 'Sum of the admitted original OH state rows'],
    ['refund', 'Overpayment', refund, 'Whole-dollar withholding minus income tax'],
  ] as const) audit.record('OH2026 resident business draft', line, label, value, formula);
  return {
    taxYear: 2026, ruleVersion: OHIO_2026_RESIDENT_BUSINESS_METHOD, baselineRuleVersion: OHIO_2026_BASELINE.metadata.ruleVersion,
    calculationStatus: 'incomplete', reviewStatus: 'independent-review-pending', filingQualified: false, sourceCommitment: context.sourceCommitment,
    federalAgi, ohioAgi, exemptions: baseline.exemptions, taxBeforeCredits: baseline.totalTax, personalExemptionCredit,
    jointFilingCredit: baseline.jointFilingCredit, earnedIncomeCredit: new Decimal(0), nonresidentRatio: new Decimal(0), nonresidentCredit: new Decimal(0),
    incomeTax, withholding, underpaymentPenalty: new Decimal(0), latePaymentInterest: new Decimal(0), amountDue: new Decimal(0), refund,
    deductibleHalfSelfEmploymentTax: halfSe, businessIncomeDeduction: line13, modifiedAdjustedGrossIncome: baseline.modifiedAdjustedGrossIncome,
    taxableBusinessIncome: line14, taxableNonbusinessIncome: baseline.taxableNonbusinessIncome, nonbusinessTax: baseline.nonbusinessTax, businessTax: baseline.businessTax,
    limitations: [
      'Single full-year Ohio resident under 65 with W-2 wages and one primary cash Schedule C (profit, no depreciation, payroll, rent, inventory, home office or vehicle). No dependents or other Ohio adjustments or credits.',
      'Withholding covers the tax; a balance due needs the IT/SD 2210 estimated-payment method, which is not published for 2026.',
      'This is not a complete 2026 return: final 2026 form numbering, independent human review and filing qualification remain unavailable.',
    ],
    lines: [...baseline.lines, ...audit.getLines()],
  };
}
