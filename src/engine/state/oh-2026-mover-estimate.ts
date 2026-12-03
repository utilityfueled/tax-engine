/** Spec: state/oh-2026-mover-estimate.yaml#in-year-saved-wage-estimate. */
import Decimal from 'decimal.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { isActualDate } from '@/utils/civil-date.js';
import { calculateOhio2026Baseline } from './oh-2026-baseline.js';
import { readOhio2026MoverPlanningWages } from './oh-2026-ordinary-source.js';
import { calculateOhioITNRC } from './oh-it-nrc.js';

export function calculateOhio2026MoverEstimate(input: TaxYearInput, sources: unknown,
  assumptions: { observedOn: string; noMoreWagesOrChangesExpected: boolean | null }, today: string) {
  if (assumptions.noMoreWagesOrChangesExpected !== true || !isActualDate(today) || !assumptions.observedOn || assumptions.observedOn > today) {
    throw new Error('Confirm the observation date and the expected wages, domicile and payments for the rest of the year.');
  }
  const actual = readOhio2026MoverPlanningWages(input, sources, assumptions.observedOn);
  const wages = new Decimal(actual.federalAgi), withholding = new Decimal(actual.withholding);
  const baseline = calculateOhio2026Baseline({ taxYear: 2026, filingStatus: 'single', ohioAdjustedGrossIncome: wages,
    businessIncomeDeduction: '0', qualifyingCapitalGainsAndPayrollDeduction: '0', taxableBusinessIncome: '0',
    eligibleExemptions: 1, precedingCredits: '0', primaryQualifyingIncome: actual.primaryQualifyingIncome });
  const exemptionCredit = baseline.modifiedAdjustedGrossIncome.minus(baseline.exemptions).lt(30000) ? Decimal.min(baseline.totalTax, 20) : new Decimal(0);
  const taxBeforeNrc = baseline.totalTax.minus(exemptionCredit);
  const nrc = calculateOhioITNRC({ taxYear: 2026, filingStatus: 'single', federalAgi: wages, ohioAgi: wages,
    taxRemainingBeforeResidencyCredits: taxBeforeNrc, residencyFacts: actual.residency });
  const incomeTax = taxBeforeNrc.minus(nrc.line20);
  return { wages, taxBeforeCredits: baseline.totalTax, exemptionCredit, nonresidentCredit: nrc.line20, incomeTax,
    withholding, withholdingDifference: withholding.minus(incomeTax), observedOn: assumptions.observedOn, filingQualified: false as const };
}
