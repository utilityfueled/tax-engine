/** Spec: state/oh-sd-100-district-register.yaml#saved-interview-round-trip.
 * Save (JSON of the guided state), reopen (replay the saved originals), recalculate: the same SD 100 lines.
 */
import { expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return';
import { buildGuidedStateOriginals } from '@/lib/guided-state-engine-inputs';
import { computeGuidedPreview } from '@/lib/guided-preview-compute';
import { schoolDistrictSourcesFixture } from '../../fixtures/oh-school-district-sources';
import { crestlineEarned, hillsdaleToWooster, talawandaTraditional, woosterNonTaxingErroneous, woosterToTalawanda } from '../../fixtures/oh-sd-100-district-register';
import { guidedOhioCohort } from '../../fixtures/guided-oh-sd-100-district-register';

const cohorts = [
  { kind: 'existing Hillsdale', build: () => schoolDistrictSourcesFixture(), lines: ['0', '1000', '1000', '1100', '100', '100'], preview: ['0302', 'earned_income', '80000', '1000', '1100', '100', '0'] },
  { kind: 'traditional Talawanda', build: talawandaTraditional, lines: ['779', '0', '779', '800', '21', '21'], preview: ['0909', 'traditional', '77850', '779', '800', '21', '0'] },
  { kind: 'earned Crestline', build: crestlineEarned, lines: ['0', '200', '200', '250', '50', '50'], preview: ['1704', 'earned_income', '80000', '200', '250', '50', '0'] },
  { kind: 'non-taxing Wooster', build: woosterNonTaxingErroneous, lines: ['0', '0', '0', '1100', '1100', '1100'], preview: ['8510', 'none', '0', '0', '1100', '1100', '0'] },
  { kind: 'move Hillsdale to Wooster', build: hillsdaleToWooster, lines: ['0', '581', '581', '1000', '419', '419'], preview: ['0302', 'earned_income', '46464', '581', '1000', '419', '0'] },
  { kind: 'move Wooster to Talawanda', build: woosterToTalawanda, lines: ['587', '0', '587', '600', '13', '13'], preview: ['0909', 'traditional', '58652', '587', '600', '13', '0'] },
] as const;

it.each(cohorts)('OH SD register cohorts survive save and reopen of the guided interview: $kind', ({ build, lines, preview: shown }) => {
  const f = guidedOhioCohort(build());
  const saved: unknown = JSON.parse(JSON.stringify(f.state)), before = structuredClone(saved);
  const reopened = buildGuidedStateOriginals(f.original, saved as typeof f.state);
  expect(reopened.ohioSchoolDistrict).toEqual(f.facts);
  const s = calculateOhioResidentReturn(buildOhioResidentReturnInput(reopened, calculateFederalTax(f.original))).sd100;
  if (!s) throw new Error('Expected SD 100 after reopen');
  expect([s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line8_totalTaxAfterCredits, s.line11_sdWithholding, s.line19_overpayment, s.line21_refund].map(v => v.toFixed(0))).toEqual(lines);
  expect(saved).toEqual(before);
  // The reopened guided preview shows the page-3 column district (or the non-taxing residence).
  const school = computeGuidedPreview(saved as typeof f.state)?.state?.schoolDistrict;
  expect(school && [school.districtCode, school.taxType, school.earnedIncome, school.tax, school.withholding, school.refund, school.amountOwed]).toEqual(shown);
});
