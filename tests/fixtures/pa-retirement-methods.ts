/**
 * Fictional 1099-R originals and explicit PA retirement source packets for the
 * cost-recovery, plan-age, nonresident and part-year methods. Every amount and
 * answer is stated here; nothing is a production default.
 */
import {Form1099RSchema} from '@/models/inputs.js';
import {PARetirementSourcesSchema, type PARetirementSources} from '@/models/pa-retirement-sources.js';
import {paOrdinaryReturnFixture} from './pa-ordinary-return.js';
import {rebindPAMover} from './pa-ordinary-movers-nonresidents.js';

type OrdinaryFixture = ReturnType<typeof paOrdinaryReturnFixture>;

export interface PARetirementRowSpec {
  account: string; payer: string; payerTin: string; code: '1' | '2' | '7'; gross: string; paWithheld?: string;
  distributionDate: string; separationDate: string;
  planType?: 'employer_401a_defined_contribution' | 'employer_401a_defined_benefit'; normalRetirementAge?: number | null;
  conditionsMet: boolean | null; eligiblePlan?: boolean | null; contributions?: string; previous?: string;
  former: {name: string; ein: string};
  nonresidentSourcing?: {noPAServices: boolean | null; noResidentContributions: boolean | null; sepp: boolean | null};
}

/** A former employer's 401(k) paying an early lump sum after separation. */
export const earlyRow = (overrides: Partial<PARetirementRowSpec> = {}): PARetirementRowSpec => ({
  account: 'Fictional-Former-Tooling-401k', payer: 'Fictional Former Tooling 401(k) Plan', payerTin: '31-0000001', code: '1', gross: '8000.00',
  distributionDate: '2025-05-20', separationDate: '2024-11-30', planType: 'employer_401a_defined_contribution', normalRetirementAge: 62,
  conditionsMet: false, eligiblePlan: true, contributions: '3250.40', previous: '0',
  former: {name: 'Fictional Former Tooling Company', ein: '31-0000002'}, ...overrides,
});

function original(year: number, row: PARetirementRowSpec) {
  return Form1099RSchema.parse({
    taxYear: year, payer: row.payer, payerTin: row.payerTin, accountReference: row.account, accountHolder: 'primary',
    grossDistribution: row.gross, taxableAmount: row.gross, federalWithheld: '0', employeeContributions: '0', distributionCode: row.code, iraSepSimple: false,
    ...(row.paWithheld ? {state: 'PA', stateWithheld: row.paWithheld, stateDistribution: row.gross} : {}),
  });
}

/** Replace the 1099-R originals and the retirement packet, then re-snapshot every bound original. */
export function withRetirementRows<F extends OrdinaryFixture>(f: F, rows: PARetirementRowSpec[]): F {
  const {input} = f, year = input.taxpayer.taxYear, t = input.taxpayer.primary;
  const identity = {firstName: t.firstName, lastName: t.lastName, ssn: t.ssn, dateOfBirth: t.dateOfBirth};
  const originals = rows.map(row => original(year, row));
  input.form1099R = originals;
  input.paResidencySources.retirementSources = PARetirementSourcesSchema.parse({
    sourceTaxYear: year, sourceReference: 'Fictional complete current retirement statements and plan records', sourceFactsConfirmed: true,
    allOriginalRetirementStatementsIncludedConfirmed: true, owner: {accountHolder: 'primary', originalTaxpayer: identity},
    statements: rows.map((row, index) => ({
      sourceTaxYear: year, sourceReference: `Fictional ${row.account} original and plan administrator letter`, sourceFactsConfirmed: true,
      owner: identity, originalIndex: index, original: structuredClone(originals[index]),
      qualification: {
        planType: row.planType ?? 'employer_401a_defined_contribution', planSource: {sourceReference: `Fictional written ${row.account} plan document`},
        formerEmployer: {...row.former, sourceReference: 'Fictional separation letter'}, administrator: {sourceReference: 'Fictional administrator contribution history'},
        normalRetirementAge: row.normalRetirementAge === undefined ? 62 : row.normalRetirementAge,
        actualRetirementDate: row.separationDate, distributionDate: row.distributionDate,
        eligiblePlanConfirmed: row.eligiblePlan === undefined ? true : row.eligiblePlan, writtenPlanConfirmed: true, separationOldAgeLongServiceBenefitsConfirmed: true,
        recurringOrLumpSumRetirementBenefitConfirmed: true, recurringLifetimePaymentsAvailableConfirmed: true,
        noPreretirementDistributionsExceptPermittedContributionsOrDisabilityConfirmed: true, retirementAgeAndServiceConditionsMetConfirmed: row.conditionsMet,
        allEmployeeContributionsKnownConfirmed: true, paEmployeeContributions: row.contributions ?? '0', priorRecoveredContributions: row.previous ?? '0',
        noRolloverOrConversionConfirmed: true, noAnnuityInsuranceOrInvestmentContractConfirmed: true, noDeathDisabilityOrSurvivorBenefitConfirmed: true,
        noESOPKSOPOrExcessContributionConfirmed: true, allOriginalBoxesKnownConfirmed: true, currentUncorrectedNonvoidOriginalConfirmed: true,
        formerEmployerDistinctFromCurrentEmploymentConfirmed: true, noReturnToServiceWithSponsoringEmployerConfirmed: true,
        noEarlyRetirementIncentiveConfirmed: true, noSelfEmploymentOrPartnerPlanConfirmed: true,
      },
      ...(row.nonresidentSourcing ? {nonresidentSourcing: {sourceReference: 'Fictional employment and residence history for the plan',
        noPAServicesForSponsoringEmployerConfirmed: row.nonresidentSourcing.noPAServices,
        noContributionsWhilePAResidentConfirmed: row.nonresidentSourcing.noResidentContributions,
        substantiallyEqualPeriodicPaymentsConfirmed: row.nonresidentSourcing.sepp}} : {}),
      withholding: {state: row.paWithheld ? 'PA' : '', amount: row.paWithheld ?? '0', actuallyWithheldConfirmed: true,
        notRefundedTransferredOrCreditedElsewhereConfirmed: true, sourceReference: `Fictional ${row.account} Box 14 remittance record`},
    })),
  });
  rebindPAMover(f);
  return f;
}

export function retirementPacket(f: OrdinaryFixture): PARetirementSources {
  const packet = f.input.paResidencySources.retirementSources;
  if (!packet) throw Error('Fictional retirement packet missing');
  return packet;
}

/** The explicit full refund election for a hand-derived overpayment. */
export function withRefund<F extends OrdinaryFixture>(f: F, refund: string): F {
  f.facts.disposition = {kind: 'allocation', sourceReference: 'Fictional explicit full refund election', refundRequested: refund, nextYearCreditRequested: '0', donations: []};
  return f;
}

/** Day numbers for a part-year resident's PA period, as the residency method supplies them. */
export const dayNumber = (date: string) => Date.parse(date + 'T00:00:00Z') / 86400000;
