// Spec: spec/state/oh-2026-eic-employee-draft.yaml. Literal results from the published draft tables and enacted Ohio rules.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import { calculateOhio2026OrdinarySource } from '@/engine/state/oh-2026-ordinary-source.js';
import type { EicCurrentChildSource } from '@/models/form-8862-sources.js';
import { fictionalEmptyEicHistory } from '../../fixtures/eic-disallowance.js';
import { ohio2026OrdinaryFixture, rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';

const methodId = 'oh-2026-eic-employee-draft-v1';

function fixture(status: Parameters<typeof ohio2026OrdinaryFixture>[0] = 'full_year_resident', wages = '48050', ohioWages = wages) {
  const base = ohio2026OrdinaryFixture(status, wages, ohioWages);
  const { input } = base;
  const dependent = { firstName: 'Fictional', lastName: 'Child', ssn: '900-70-0907', relationship: 'daughter',
    dateOfBirth: '2015-05-15', monthsLivedWithYou: 12, qualifiesForCTC: true, qualifiesForODC: false, qualifiesForEIC: true };
  input.taxpayer.dependents = [dependent];
  input.taxpayer.primary.employmentValidSsnIssuedByDueDate = true;
  input.eic = {
    primaryIsFullTimeStudent: false,
    claimantEligibility: { sourceTaxYear: 2026, sourceReference: 'Fictional claimant originals', sourceFactsConfirmed: true,
      primaryNonresidentAlienDuringYear: false, primaryQualifyingChildOfAnotherTaxpayer: false },
    disallowanceSources: fictionalEmptyEicHistory(input.taxpayer),
  };
  const child: EicCurrentChildSource = {
    sourceId: 'dependent:0', sourceReference: 'Fictional one-child household records', original: { ...dependent },
    livedWithTaxpayerInUnitedStatesMoreThanHalfYear: true, specialResidencePeriodClaimed: false,
    marriedAtYearEnd: false, jointReturnFiled: false, validSsnIssuedByDueDate: true,
    allOtherEligibleClaimantsIncluded: true, otherEligibleClaimants: [], deathDate: null,
    homeDays: { sourceReference: 'Fictional shared U.S. household days', actualUnitedStatesDays: 365,
      temporaryAbsences: [], militaryOutsideUnitedStatesDays: 0, allDaysIncludedAndDistinctConfirmed: true },
  };
  const review: { sourceReference: string; primaryUnmarriedAtYearEndConfirmed: boolean;
    section152DependentEligibilityConfirmed?: boolean; noSection152DependencyReleaseConfirmed?: boolean;
    allCandidateChildrenIncluded: boolean; child: EicCurrentChildSource } = {
    sourceReference: 'Fictional complete child and section 152 review', primaryUnmarriedAtYearEndConfirmed: true,
    section152DependentEligibilityConfirmed: true, noSection152DependencyReleaseConfirmed: true,
    allCandidateChildrenIncluded: true, child,
  };
  function run() {
    rebindOhio2026Ordinary(base);
    const { noQualifyingEitcChildrenConfirmed: _noChild, ...sources } = base.sources;
    return calculateOhio2026ReturnDraftFromSources({ taxInput: input, sources: { ...sources, methodId, qualifyingChildReview: review } });
  }
  return { base, input, review, run };
}

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 15, 12)));
afterEach(() => vi.useRealTimers());

describe('actual Ohio 2026 ordinary EIC review draft', () => {
  it('applies the federal table amount before the Ohio residency credit in all three cohorts', () => {
    // IRS draft table $48,050–$48,099: $562. Ohio: $562 × 30% = $168.60 → $169.
    for (const [status, ohioWages, nrc, incomeTax, refund] of [
      ['full_year_resident', '48050', '0', '650', '350'],
      ['part_year_resident', '24025', '325', '325', '675'],
      ['nonresident', '24025', '325', '325', '675'],
    ] as const) {
      const result = fixture(status, '48050', ohioWages).run();
      expect([result.federalAgi, result.exemptions, result.taxBeforeCredits, result.earnedIncomeCredit,
        result.nonresidentCredit, result.incomeTax, result.refund].map(amount => amount.toFixed())).toEqual([
        '48050', '4300', '819', '169', nrc, incomeTax, refund,
      ]);
      expect(result).toMatchObject({ ruleVersion: methodId, calculationStatus: 'incomplete',
        reviewStatus: 'independent-review-pending', filingQualified: false });
    }
  });

  it('limits the credit to remaining tax after the personal exemption credit and preserves withholding', () => {
    const capped = fixture('full_year_resident', '32000').run();
    expect([capped.exemptions, capped.taxBeforeCredits, capped.personalExemptionCredit, capped.earnedIncomeCredit,
      capped.incomeTax, capped.refund].map(amount => amount.toFixed())).toEqual(['4800', '364', '40', '324', '0', '1000']);
    const zero = fixture('full_year_resident', '25000').run();
    expect([zero.taxBeforeCredits, zero.earnedIncomeCredit, zero.incomeTax, zero.refund].map(amount => amount.toFixed())).toEqual(['0', '0', '0', '1000']);
  });

  it('holds incomplete child dependency claimant or federal history evidence even with zero Ohio tax', () => {
    for (const mutate of [
      ({ review }: ReturnType<typeof fixture>) => { delete review.child.homeDays; },
      ({ review }: ReturnType<typeof fixture>) => { review.section152DependentEligibilityConfirmed = undefined; },
      ({ input }: ReturnType<typeof fixture>) => { delete input.eic?.claimantEligibility; },
      ({ input }: ReturnType<typeof fixture>) => { delete input.eic?.disallowanceSources; },
      ({ review }: ReturnType<typeof fixture>) => { if (review.child.original) review.child.original.lastName = 'Different child'; },
      ({ input }: ReturnType<typeof fixture>) => { input.taxpayer.primary.employmentValidSsnIssuedByDueDate = false; },
    ]) {
      const packet = fixture('full_year_resident', '25000');
      mutate(packet);
      expect(packet.run).toThrow(/Ohio2026 ordinary actual sources|EIC/);
    }
  });

  it('holds a married-child dependency status outside the unmarried Ohio child cohort', () => {
    for (const married of [false, true]) {
      const packet = fixture();
      const [dependent] = packet.input.taxpayer.dependents;
      if (!dependent) throw new Error('Fictional dependent required');
      dependent.qualifiesForCTC = false;
      packet.review.child.marriedAtYearEnd = married;
      packet.review.child.marriedChildDependency = 'released_to_other_parent';
      expect(packet.run).toThrow(married ? /complete confirmed current source packets required/
        : /married-child dependency answer conflicts with an unmarried child/);
    }
  });

  it('holds an unmarried EIC child with unknown dependency release status', () => {
    const packet = fixture();
    delete packet.review.noSection152DependencyReleaseConfirmed;
    expect(packet.run).toThrow(/complete confirmed current source packets required/);
  });

  it('holds an unmarried EIC child who has a dependency release for 2026', () => {
    const packet = fixture();
    const [dependent] = packet.input.taxpayer.dependents;
    if (!dependent) throw new Error('Fictional dependent required');
    dependent.qualifiesForCTC = false;
    packet.review.noSection152DependencyReleaseConfirmed = false;
    expect(packet.run).toThrow(/complete confirmed current source packets required/);
  });

  it('requires actually observed same-year-return history and positive federal entitlement', () => {
    for (const [historyDate, stateAsOf] of [
      ['2027-03-02', '2027-03-01'], ['2027-03-16', '2027-03-15'],
      ['2026-12-31', '2027-03-01'], ['2027-02-28', '2027-03-01'],
    ] as const) {
      const packet = fixture();
      const history = packet.input.eic?.disallowanceSources;
      if (!history || !packet.input.ohioPayments) throw new Error('Complete fictional history and payment originals required');
      history.reviewedThroughDate = history.preparationAsOfDate = historyDate;
      packet.input.ohioPayments.currentTiming.asOfDate = stateAsOf;
      expect(packet.run).toThrow(/federal EIC history.*observation/);
    }
    // The published $51,550–$51,592 partial interval allows a $3 federal credit.
    expect(fixture('full_year_resident', '51592').run().earnedIncomeCredit.toFixed()).toBe('1');
    expect(fixture('full_year_resident', '51593').run).toThrow(/positive federal EIC/);
  });

  it('keeps the other ordinary and public return entry points held for the child cohort', () => {
    const { input, base } = fixture();
    rebindOhio2026Ordinary(base);
    expect(() => calculateOhio2026OrdinarySource(input, base.sources)).toThrow(/dependents require the confirmed federal dependent review/);
    expect(() => calculateFederalTax(input)).toThrow(/incomplete; calculation is unavailable/);
    const noChild = ohio2026OrdinaryFixture();
    const result = calculateOhio2026ReturnDraftFromSources({ taxInput: noChild.input, sources: noChild.sources });
    expect(result.earnedIncomeCredit.toFixed()).toBe('0');
    expect(result.filingQualified).toBe(false);
  });
});
