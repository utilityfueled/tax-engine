/** Fictional 2026 Ohio full-year resident retiree packets. Expected tax lives in spec/state/oh-2026-retirement-draft.yaml. */
import type { TaxYearInput } from '@/models/inputs.js';
import { ohioNrcCategories, type OhioResidencyFacts } from '@/models/ohio-residency.js';
import { OHIO_2026_RETIREMENT_METHOD, type Ohio2026RetirementSources } from '@/models/ohio-2026-retirement-draft.js';
import { ohio2026OrdinaryFixture } from './oh-2026-ordinary-return.js';

export interface RetirementShape {
  pension: string; ohioWithheld: string; benefits: string;
  /** Hand-derived federal taxable benefits, stated as the owner's other-income allocation. */
  taxableBenefits: string;
}
export const retirementShapes = {
  'low income': { pension: '31000.00', ohioWithheld: '200.00', benefits: '18000.00', taxableBenefits: '9600' },
  'middle income': { pension: '52100.00', ohioWithheld: '1000.00', benefits: '30000.00', taxableBenefits: '25500' },
  'over 100000': { pension: '110000.00', ohioWithheld: '4000.00', benefits: '40000.00', taxableBenefits: '34000' },
} as const satisfies Record<string, RetirementShape>;

export function ohio2026RetirementFixture(shape: RetirementShape = retirementShapes['low income']) {
  const { input: base } = ohio2026OrdinaryFixture('full_year_resident');
  const { ohioPayments: _payments, ...rest } = base;
  const input: TaxYearInput = { ...rest, w2s: [] };
  input.taxpayer.primary = { firstName: 'Fictional', lastName: 'Retiree', ssn: '900-70-0961', dateOfBirth: '1957-08-14' };
  input.taxpayer.stateResidency = 'full-year';
  input.form1099R = [{
    taxYear: 2026, payer: 'FICTIONAL MAUMEE MANUFACTURING PENSION PLAN', payerTin: '90-7000961', accountHolder: 'primary',
    grossDistribution: shape.pension, taxableAmount: shape.pension, taxableAmountNotDetermined: false, iraSepSimple: false,
    distributionCode: '7', federalWithheld: '0', state: 'OH', stateWithheld: shape.ohioWithheld, stateDistribution: shape.pension,
    employeeContributions: '0', eligibleGovernmental457bPlan: false, rothContributionOrConversionMadeBefore2021: false,
    qualifiedRothDistribution: false, qualifiedJointSurvivorAnnuity: false, returnedContributionByDueDate: false,
    excessContributionReturnedWithoutEarnings: false, separationFromServiceAfterAge55ExceptionApplies: false,
    qualifiedPublicSafetyEmployeeOrPrivateSectorFirefighterExceptionApplies: false, qualifiedDomesticRelationsOrderExceptionApplies: false,
    terminalIllnessExceptionApplies: false, disabilityPensionBeforeMinimumRetirementAge: false, militaryPensionOrSurvivorBenefit: false,
  }];
  input.formSSA1099 = [{ sourceId: 'PRIVATE-SSA-1099-2026', sourceTaxYear: 2026, accountHolder: 'primary', recipient: 'FICTIONAL RETIREE', netBenefits: shape.benefits, federalWithheld: '0' }];
  const residency = input.ohioResidency;
  const owner = residency?.owners[0];
  if (!residency || !owner) throw new Error('Fictional residency original required');
  owner.amounts = Object.fromEntries(ohioNrcCategories.map(category => {
    const amount = category === 'pensions' ? shape.pension : category === 'otherIncome' ? shape.taxableBenefits : '0';
    return [category, { federalAmount: amount, residentAmount: amount, nonresidentOhioAmount: '0', sourceReference: `PRIVATE-CATEGORY-${category}` }];
  })) as NonNullable<OhioResidencyFacts['owners'][number]['amounts']>;
  const sources: Ohio2026RetirementSources = {
    methodId: OHIO_2026_RETIREMENT_METHOD, taxYear: 2026, sourceReference: 'PRIVATE-RETIREMENT-METHOD-REVIEW', sourceFactsConfirmed: true,
    originalTaxInput: {}, allIncomeAndAdjustmentOriginalsIncludedConfirmed: true, noOtherIncomeOrAdjustmentSourcesConfirmed: true,
    noOtherOhioAdditionsOrDeductionsConfirmed: true, noOtherOhioCreditSourcesConfirmed: true, noOtherStateTaxOnOhioResidentIncomeConfirmed: true,
    noTaxingSchoolDistrictResidencyConfirmed: true, noOtherPaymentOrRefundableCreditSourcesConfirmed: true,
    pensionOriginal: { sourceReference: 'PRIVATE-PENSION-STATEMENT-2026', sourceTaxYear: 2026, payer: 'FICTIONAL MAUMEE MANUFACTURING PENSION PLAN',
      employerPensionNotIraConfirmed: true, receivedOnAccountOfRetirementConfirmed: true, periodicPaymentsNoLumpSumDistributionElectionConfirmed: true },
    socialSecurityOriginal: { sourceReference: 'PRIVATE-SSA-1099-2026', sourceTaxYear: 2026, titleIIBenefitsConfirmed: true, noBenefitsForEarlierYearsConfirmed: true },
    seniorCreditHistory: { sourceReference: 'PRIVATE-OHIO-CREDIT-HISTORY', completeOhioCreditHistoryConfirmed: true,
      noPriorSeniorLumpSumElectionConfirmed: true, noRetirementLumpSumElectionConfirmed: true },
  };
  const packet = { input, sources };
  rebindOhio2026Retirement(packet);
  return packet;
}
export type RetirementPacket = ReturnType<typeof ohio2026RetirementFixture>;
/** Re-snapshot the federal originals after a deliberate fixture edit (the engine compares them). */
export function rebindOhio2026Retirement(packet: { input: TaxYearInput; sources: Ohio2026RetirementSources }) {
  const { ohioResidency: _residency, ...original } = packet.input;
  packet.sources.originalTaxInput = structuredClone(original);
  if (packet.input.ohioResidency) packet.input.ohioResidency.originalFederalSources = structuredClone(original);
}
