/** Fictional 2026 Ohio full-year resident W-2 + Schedule C packets. Expected tax lives in spec/state/oh-2026-resident-business-draft.yaml. */
import { ohio2026OrdinaryFixture, rebindOhio2026Ordinary } from './oh-2026-ordinary-return.js';

export interface ResidentBusinessShape {
  wages: string; withheld: string; gross: string; otherExpenses: string;
  /** Hand-derived federal Schedule C net profit and deductible half SE, stated as owner allocations. */
  netProfit: string; halfSe: string;
}
export const residentBusinessShapes = {
  'under the cap': { wages: '52418.36', withheld: '905.00', gross: '97860.00', otherExpenses: '29448.00', netProfit: '68412', halfSe: '4833' },
  'over the cap': { wages: '42010.00', withheld: '3000.00', gross: '412905.00', otherExpenses: '125265.00', netProfit: '287640', halfSe: '12686' },
  'at the MAGI ceiling': { wages: '120000.00', withheld: '15000.00', gross: '450000.00', otherExpenses: '50000.00', netProfit: '400000', halfSe: '9356' },
} as const satisfies Record<string, ResidentBusinessShape>;

export function ohio2026ResidentBusinessFixture(shape: ResidentBusinessShape = residentBusinessShapes['under the cap']) {
  const base = ohio2026OrdinaryFixture('full_year_resident', shape.wages);
  const { input } = base;
  input.taxpayer.primary = { firstName: 'Fictional', lastName: 'Proprietor', ssn: '900-70-0931', dateOfBirth: '1984-05-20' };
  input.taxpayer.stateResidency = 'full-year';
  const w2 = input.w2s[0];
  const proof = w2?.stateLocalSources;
  if (!w2 || !proof?.originalW2 || !proof.stateRows[0]) throw new Error('Fictional W-2 original required');
  w2.stateTaxWithheld = proof.originalW2.stateTaxWithheld = proof.stateRows[0].withheld = shape.withheld;
  proof.owner.originalTaxpayer = { firstName: 'Fictional', lastName: 'Proprietor', ssn: '900-70-0931' };
  input.scheduleC = {
    accountHolder: 'primary', businessName: 'FICTIONAL SCIOTO DESIGN STUDIO', businessCode: '541430', ein: '90-7000931', accountingMethod: 'cash',
    grossReceipts: shape.gross, returnsAndAllowances: '0', costOfGoodsSold: '0', otherIncome: '0',
    expenses: {
      advertising: '0', amortization: '0', badDebts: '0', bankCharges: '0', carAndTruck: '0', commissionsAndFees: '0',
      contractLabor: '0', depletion: '0', depreciation: '0', duesAndPublications: '0', employeeBenefitPrograms: '0',
      businessInterest: '0', freight: '0', idcsAmortization: '0', idcsCurrentExpensing: '0', section179Expense: '0',
      insurance: '0', laundryAndCleaning: '0', legalAndProfessional: '0', managementFees: '0', officeExpense: '0',
      pensionAndProfitSharing: '0', postage: '0', rentOnBusinessProperty: '0', repairsAndMaintenance: '0',
      startupCostsDirectExpense: '0', supplies: '0', taxes: '0', telephone: '0', travel: '0', meals: '0', utilities: '0', wages: '0',
      otherExpenses: shape.otherExpenses,
    },
  };
  const residency = input.ohioResidency;
  const owner = residency?.owners[0];
  if (!residency || !owner?.amounts) throw new Error('Fictional residency original required');
  residency.noBusinessIncomeConfirmed = false;
  Object.assign(owner.amounts.otherIncome, { federalAmount: shape.netProfit, residentAmount: shape.netProfit, nonresidentOhioAmount: '0' });
  Object.assign(owner.amounts.federalAdjustments, { federalAmount: shape.halfSe, residentAmount: shape.halfSe, nonresidentOhioAmount: '0' });
  const sources = {
    ...base.sources, methodId: 'oh-2026-full-year-resident-business-employee-draft-v1' as const,
    sourceReference: 'PRIVATE-RESIDENT-BUSINESS-METHOD-REVIEW',
    noQualifyingCapitalGainsOrPayrollDeductionConfirmed: true as const,
    businessOriginal: {
      sourceReference: 'PRIVATE-SCHEDULE-C-LEDGER-2026', sourceTaxYear: 2026 as const, accountHolder: 'primary' as const,
      businessName: 'FICTIONAL SCIOTO DESIGN STUDIO', soleProprietorshipOwnedByPrimaryConfirmed: true as const,
      cashMethodBooksConfirmed: true as const, allReceiptsAndExpensesIncludedConfirmed: true as const,
      noHomeOfficeVehicleDepreciationOrInventoryConfirmed: true as const,
    },
  };
  const packet = { input, sources };
  rebindOhio2026Ordinary(packet);
  return packet;
}
export type ResidentBusinessPacket = ReturnType<typeof ohio2026ResidentBusinessFixture>;
export const rebindOhio2026ResidentBusiness = (packet: ResidentBusinessPacket) => rebindOhio2026Ordinary(packet);
