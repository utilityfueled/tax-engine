/**
 * Spec: state/oh-2026-retirement-draft.yaml. Provisional 2026 draft for a single full-year Ohio resident 65 or older with
 * one employer pension (Form 1099-R) and Social Security (Form SSA-1099). Not a complete 2026 return.
 *
 * R.C. 5747.01(A)(5)(a): deduct "Benefits under Title II of the Social Security Act and tier 1 railroad retirement" to the
 * extent not otherwise deducted or excluded. R.C. 5747.055(B): the retirement income credit table, only when MAGI less
 * exemptions is "less than one hundred thousand dollars", and "Only one such credit shall be allowed for each return".
 * R.C. 5747.055(F): $50 senior citizen credit per return for a taxpayer 65 or older under the same income limit.
 * R.C. 5747.022: $20 exemption credit when MAGI less exemptions is under $30,000. Credit order per R.C. 5747.98.
 */
import Decimal from 'decimal.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { Form1099RSchema, FormSSA1099Schema, StandardDeductionFactsSchema, TaxpayerSchema, type TaxYearInput } from '@/models/inputs.js';
import { OhioResidencyFactsSchema, ohioNrcCategories } from '@/models/ohio-residency.js';
import { OHIO_2026_RETIREMENT_METHOD, Ohio2026RetirementSourcesSchema } from '@/models/ohio-2026-retirement-draft.js';
import { OHIO_2026_BASELINE } from '@/models/ohio-2026-baseline.js';
import { calculateSocialSecurityBenefitsWorksheet } from '@/engine/forms/social-security-benefits-worksheet.js';
import { AuditTrail } from '@/utils/audit.js';
import { roundDollar } from '@/utils/decimal.js';
import { calculateOhio2026Baseline } from './oh-2026-baseline.js';
import { assertOhio2026PrimaryResidencyDeclaration } from './oh-residency-source.js';
import type { Ohio2026ReturnDraftResult } from './oh-2026-return-draft.js';

export interface Ohio2026RetirementDraftResult extends Omit<Ohio2026ReturnDraftResult, 'ruleVersion' | 'seniorCitizenCredit'> {
  ruleVersion: typeof OHIO_2026_RETIREMENT_METHOD;
  taxablePension: Decimal;
  socialSecurityDeduction: Decimal;
  modifiedAdjustedGrossIncome: Decimal;
  retirementIncomeCredit: Decimal;
  seniorCitizenCredit: Decimal;
}

function fail(message: string): never { throw new Error(`Ohio2026 retirement draft: ${message}`); }
function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)]));
  return value;
}
const digest = (value: unknown) => bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(stable(value)))));
function cash(value: unknown): Decimal {
  if (typeof value !== 'string' || !/^\d{1,12}(?:\.\d{1,2})?$/u.test(value)) fail('complete exact nonnegative original amounts are required');
  return new Decimal(value);
}

/** R.C. 5747.055(B) table on the retirement income received during the year and included in Ohio AGI. */
export function ohio2026RetirementIncomeCredit(retirementIncome: Decimal | string): Decimal {
  const income = new Decimal(retirementIncome);
  const row = [[500, 0], [1500, 25], [3000, 50], [5000, 80], [8000, 130]].find(([limit]) => income.lte(limit ?? 0));
  return new Decimal(row ? row[1] ?? 0 : 200);
}

const inputKeys = new Set(['taxpayer', 'standardDeductionFacts', 'w2s', 'form1099R', 'formSSA1099', 'ohioResidency']);
const pensionKeys = new Set(['taxYear', 'payer', 'payerTin', 'accountReference', 'accountHolder', 'grossDistribution', 'taxableAmount',
  'taxableAmountNotDetermined', 'iraSepSimple', 'distributionCode', 'federalWithheld', 'state', 'stateWithheld', 'stateDistribution', 'employeeContributions']);

export function calculateOhio2026RetirementDraft(taxInput: TaxYearInput, raw: unknown): Ohio2026RetirementDraftResult {
  const { scheduleBPartThree: _disclosure, ...input } = taxInput;
  const parsed = Ohio2026RetirementSourcesSchema.safeParse(raw);
  if (!parsed.success) fail('the complete confirmed retirement source packet is required');
  const source = parsed.data;
  const person = TaxpayerSchema.strict().safeParse(input.taxpayer), standard = StandardDeductionFactsSchema.strict().safeParse(input.standardDeductionFacts);
  if (!person.success || !standard.success || person.data.taxYear !== 2026) fail('the actual 2026 taxpayer is required');
  const taxpayer = person.data;
  if (taxpayer.filingStatus !== 'single' || taxpayer.spouse || taxpayer.dependents.length) fail('the retirement draft is for a single filer with no dependents');
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(taxpayer.primary.dateOfBirth) || taxpayer.primary.dateOfBirth > '1961-12-31') {
    fail('the retirement draft is for an owner 65 or older by the end of 2026 (born on or before 1961-12-31)');
  }
  const sf = standard.data;
  if (sf.primaryCanBeClaimedAsDependent !== false || sf.primaryDeathDate !== null || sf.nonresidentAlien !== false || sf.dualStatusAlien !== false || sf.shortTaxYear !== false) {
    fail('actual completed owner exemption and calendar eligibility required');
  }
  const { ohioResidency: _residency, ...originals } = input;
  if (digest(source.originalTaxInput) !== digest(originals)) fail('the current original source snapshot is missing or changed');
  if (input.w2s.length) fail('wages beside the pension need the ordinary employee method with the retirement originals, which is not built');
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || inputKeys.has(key) || (Array.isArray(value) && value.length === 0)) continue;
    fail('retained other originals require their separate method even at zero');
  }
  // One employer pension: code 7 (normal distribution), not IRA/SEP/SIMPLE, taxable amount determined and fully taxable.
  const pensions = input.form1099R ?? [];
  const form = pensions[0];
  if (pensions.length !== 1 || !form || !Form1099RSchema.safeParse(form).success || form.taxYear !== 2026 || form.accountHolder !== 'primary'
    || form.distributionCode !== '7' || form.iraSepSimple !== false || form.taxableAmountNotDetermined !== false
    || Object.entries(form).some(([key, value]) => value !== undefined && value !== false && !pensionKeys.has(key))
    || !cash(form.employeeContributions ?? '0').isZero() || !cash(form.grossDistribution).gt(0) || !cash(form.taxableAmount).eq(cash(form.grossDistribution))
    || (form.state !== 'OH' && !cash(form.stateWithheld ?? '0').isZero())) {
    fail('the retirement draft takes one employer pension 1099-R (code 7, not IRA/SEP/SIMPLE, fully taxable, Ohio or no state withholding); other distributions need their separate methods');
  }
  cash(form.federalWithheld ?? '0');
  const benefits = input.formSSA1099 ?? [];
  const ssa = benefits[0];
  if (benefits.length !== 1 || !ssa || !FormSSA1099Schema.strict().safeParse(ssa).success || ssa.accountHolder !== 'primary' || ssa.sourceTaxYear !== 2026
    || !cash(ssa.netBenefits).gt(0)) fail('the retirement draft takes one SSA-1099 for the owner (positive 2026 net benefits)');
  cash(ssa.federalWithheld ?? '0');
  if (source.pensionOriginal.payer.trim().toUpperCase() !== form.payer.trim().toUpperCase()) fail('the pension original payer differs from the 1099-R');
  const residency = OhioResidencyFactsSchema.safeParse(input.ohioResidency);
  if (!residency.success) fail('complete confirmed Ohio residency facts are required');
  const facts = residency.data, owner = facts.owners[0], period = owner?.periods[0];
  if (facts.taxYear !== 2026 || facts.allFederalSourcesIncludedConfirmed !== true || facts.noBusinessIncomeConfirmed !== true
    || facts.schoolDistrictStatus !== 'no_ohio_taxing_district_residency' || facts.businessSources || facts.reciprocalWageSources || facts.residentCreditSources
    || !facts.originalFederalSources || digest(facts.originalFederalSources) !== digest(originals)) {
    fail('business, reciprocal, resident-credit or school-district sources need their separate methods');
  }
  if (facts.owners.length !== 1 || !owner || owner.accountHolder !== 'primary' || owner.status !== 'full_year_resident' || owner.periods.length !== 1
    || !period || period.domicileState !== 'OH' || period.from !== '2026-01-01' || period.to !== '2026-12-31') {
    fail('the retirement draft is for a full-year Ohio resident for all of 2026; part-year and nonresident owners need the IT NRC method');
  }
  assertOhio2026PrimaryResidencyDeclaration(taxpayer, facts);
  const pension = cash(form.taxableAmount);
  const worksheet = calculateSocialSecurityBenefitsWorksheet({ taxYear: 2026, filingStatus: 'single', benefitsReceived: cash(ssa.netBenefits),
    otherIncome: pension, taxExemptInterest: new Decimal(0) });
  const taxableBenefits = worksheet.taxableBenefits;
  if (!owner.amounts || owner.stateAdditions?.length !== 0 || owner.stateDeductions?.length !== 0) fail('complete actual zero state adjustment and category sources required');
  for (const category of ohioNrcCategories) {
    const row = owner.amounts[category], expected = category === 'pensions' ? pension : category === 'otherIncome' ? taxableBenefits : new Decimal(0);
    if (!cash(row.federalAmount).eq(expected) || !cash(row.residentAmount).eq(expected) || !cash(row.nonresidentOhioAmount).isZero()) {
      fail('the Ohio income allocation differs from the pension and Social Security originals');
    }
  }
  // Each federal line is whole dollars: 1040 line 5b (pension) and 6b (taxable benefits).
  const pensionLine = roundDollar(pension), benefitsLine = roundDollar(taxableBenefits);
  const federalAgi = pensionLine.plus(benefitsLine), ssDeduction = benefitsLine, ohioAgi = federalAgi.minus(ssDeduction);
  const baselineInput = { taxYear: 2026, filingStatus: 'single' as const, ohioAdjustedGrossIncome: ohioAgi, businessIncomeDeduction: '0',
    qualifyingCapitalGainsAndPayrollDeduction: '0', taxableBusinessIncome: '0', eligibleExemptions: 1, primaryQualifyingIncome: '0' };
  const before = calculateOhio2026Baseline({ ...baselineInput, precedingCredits: '0' });
  const magiLessExemptions = before.modifiedAdjustedGrossIncome.minus(before.exemptions);
  let remaining = before.totalTax;
  const take = (amount: Decimal) => { const credit = Decimal.min(remaining, amount); remaining = remaining.minus(credit); return credit; };
  const underLimit = magiLessExemptions.lt(100000);
  const retirementIncomeCredit = take(underLimit ? ohio2026RetirementIncomeCredit(pensionLine) : new Decimal(0));
  const seniorCitizenCredit = take(underLimit ? new Decimal(50) : new Decimal(0));
  const personalExemptionCredit = take(magiLessExemptions.lt(30000) ? new Decimal(20) : new Decimal(0));
  const baseline = calculateOhio2026Baseline({ ...baselineInput, precedingCredits: retirementIncomeCredit.plus(seniorCitizenCredit).plus(personalExemptionCredit) });
  const incomeTax = baseline.taxAfterJointCredit;
  const withholding = form.state === 'OH' ? roundDollar(cash(form.stateWithheld ?? '0')) : new Decimal(0);
  if (withholding.lt(incomeTax)) fail('a 2026 balance due needs the IT/SD 2210 estimated-payment method, which is not published');
  const refund = withholding.minus(incomeTax);
  const audit = new AuditTrail();
  for (const [line, label, value, formula] of [
    ['taxable-benefits', 'Federal taxable Social Security benefits', benefitsLine, 'Social Security Benefits Worksheet (2026, single) with the pension as other income, whole dollars'],
    ['AGI', 'Federal adjusted gross income', federalAgi, 'Pension (1099-R box 2a) + taxable benefits, each a whole-dollar federal line'],
    ['ss-deduction', 'Social Security benefits deducted', ssDeduction, 'R.C. 5747.01(A)(5)(a): Title II benefits included in federal AGI'],
    ['ohio-agi', 'Ohio adjusted gross income', ohioAgi, 'Federal AGI - Social Security deduction; MAGI is the same (no (A)(28) or (A)(34) deduction)'],
    ['retirement-credit', 'Retirement income credit', retirementIncomeCredit, 'R.C. 5747.055(B) table on the pension, one per return, only if MAGI less exemptions < 100,000; limited to tax'],
    ['senior-credit', 'Senior citizen credit', seniorCitizenCredit, 'R.C. 5747.055(F): $50 per return, 65 or older, MAGI less exemptions < 100,000; limited to tax left'],
    ['personal-credit', 'Exemption credit', personalExemptionCredit, 'R.C. 5747.022: $20 per exemption if MAGI less exemptions < 30,000; limited to tax left'],
    ['income-tax', 'Income tax after credits', incomeTax, 'Nonbusiness tax - credits in R.C. 5747.98 order'],
    ['withholding', 'Ohio withholding on the pension', withholding, '1099-R box 14 for Ohio, whole dollars'],
    ['refund', 'Overpayment', refund, 'Withholding - income tax'],
  ] as const) audit.record('OH2026 resident retirement draft', line, label, value, formula);
  return {
    taxYear: 2026, ruleVersion: OHIO_2026_RETIREMENT_METHOD, baselineRuleVersion: OHIO_2026_BASELINE.metadata.ruleVersion,
    calculationStatus: 'incomplete', reviewStatus: 'independent-review-pending', filingQualified: false, sourceCommitment: digest({ input, raw }),
    federalAgi, ohioAgi, exemptions: baseline.exemptions, taxBeforeCredits: baseline.totalTax, personalExemptionCredit,
    jointFilingCredit: baseline.jointFilingCredit, earnedIncomeCredit: new Decimal(0), nonresidentRatio: new Decimal(0), nonresidentCredit: new Decimal(0),
    incomeTax, withholding, underpaymentPenalty: new Decimal(0), latePaymentInterest: new Decimal(0), amountDue: new Decimal(0), refund,
    taxablePension: pensionLine, socialSecurityDeduction: ssDeduction, modifiedAdjustedGrossIncome: baseline.modifiedAdjustedGrossIncome,
    retirementIncomeCredit, seniorCitizenCredit,
    limitations: [
      'Single full-year Ohio resident 65 or older with one employer pension (code 7, fully taxable) and Social Security only. No wages, dependents, IRA, lump-sum, other adjustments or credits.',
      'Withholding covers the tax; a balance due needs the IT/SD 2210 estimated-payment method, which is not published for 2026.',
      'This is not a complete 2026 return: final 2026 form numbering, independent human review and filing qualification remain unavailable.',
    ],
    lines: [...baseline.lines, ...audit.getLines()],
  };
}
