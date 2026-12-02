// Spec: spec/state/oh-2026-retirement-draft.yaml. Expected amounts were derived by hand (spec formulas) before the engine ran.
import { expect, it } from 'vitest';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import { ohio2026RetirementIncomeCredit } from '@/engine/state/oh-2026-retirement-draft.js';
import { ohio2026OrdinaryFixture } from '../../fixtures/oh-2026-ordinary-return.js';
import { ohio2026RetirementFixture, rebindOhio2026Retirement, retirementShapes, type RetirementPacket } from '../../fixtures/oh-2026-retirement-draft.js';

const run = (packet: RetirementPacket) => calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
function known<T>(value: T | undefined | null): T { if (value === undefined || value === null) throw new Error('Fictional original missing'); return value; }

const examples = [
  { label: 'low income', taxableBenefits: '9600', federalAgi: '40600', ohioAgi: '31000', exemptions: '2400', taxBefore: '402',
    retirement: '200', senior: '50', exemptionCredit: '20', tax: '132', withholding: '200', refund: '68' },
  { label: 'middle income', taxableBenefits: '25500', federalAgi: '77600', ohioAgi: '52100', exemptions: '2150', taxBefore: '989',
    retirement: '200', senior: '50', exemptionCredit: '0', tax: '739', withholding: '1000', refund: '261' },
  { label: 'over 100000', taxableBenefits: '34000', federalAgi: '144000', ohioAgi: '110000', exemptions: '1900', taxBefore: '2588',
    retirement: '0', senior: '0', exemptionCredit: '0', tax: '2588', withholding: '4000', refund: '1412' },
] as const;

it.each(examples)('drafts the full-year resident pension and Social Security example $label', expected => {
  const r = run(ohio2026RetirementFixture(retirementShapes[expected.label]));
  expect(r.ruleVersion).toBe('oh-2026-resident-retirement-draft-v1');
  if (r.ruleVersion !== 'oh-2026-resident-retirement-draft-v1') return;
  expect({
    taxableBenefits: r.socialSecurityDeduction.toFixed(), federalAgi: r.federalAgi.toFixed(), ohioAgi: r.ohioAgi.toFixed(), exemptions: r.exemptions.toFixed(),
    taxBefore: r.taxBeforeCredits.toFixed(), retirement: r.retirementIncomeCredit.toFixed(), senior: r.seniorCitizenCredit.toFixed(),
    exemptionCredit: r.personalExemptionCredit.toFixed(), tax: r.incomeTax.toFixed(), withholding: r.withholding.toFixed(), refund: r.refund.toFixed(),
  }).toEqual({ taxableBenefits: expected.taxableBenefits, federalAgi: expected.federalAgi, ohioAgi: expected.ohioAgi, exemptions: expected.exemptions,
    taxBefore: expected.taxBefore, retirement: expected.retirement, senior: expected.senior, exemptionCredit: expected.exemptionCredit,
    tax: expected.tax, withholding: expected.withholding, refund: expected.refund });
  expect(r.modifiedAdjustedGrossIncome.toFixed()).toBe(expected.ohioAgi);
  expect([r.amountDue.toFixed(), r.nonresidentCredit.toFixed()]).toEqual(['0', '0']);
  expect(r).toMatchObject({ calculationStatus: 'incomplete', reviewStatus: 'independent-review-pending', filingQualified: false });
});

it('applies the R.C. 5747.055(B) retirement income credit table', () => {
  const table = [['500', '0'], ['501', '25'], ['1500', '25'], ['1501', '50'], ['3000', '50'], ['3001', '80'], ['5000', '80'], ['5001', '130'], ['8000', '130'], ['8001', '200']];
  expect(table.map(([income]) => [income, ohio2026RetirementIncomeCredit(known(income)).toFixed()])).toEqual(table);
});

it('keeps the retirement draft non-filing and private', () => {
  const packet = ohio2026RetirementFixture();
  const before = JSON.stringify(packet);
  const result = run(packet);
  expect(JSON.stringify(packet)).toBe(before);
  const safe = JSON.stringify(result);
  for (const secret of [packet.input.taxpayer.primary.ssn, packet.input.taxpayer.primary.lastName, packet.sources.sourceReference, packet.sources.pensionOriginal.sourceReference]) {
    expect(safe).not.toContain(secret);
  }
  expect(result.limitations.join(' ')).toMatch(/not a complete 2026 return/);
});

const pension = (p: RetirementPacket) => known(p.input.form1099R?.[0]);
const owner = (p: RetirementPacket) => known(p.input.ohioResidency?.owners[0]);
const neighbors: Array<{ label: string; edit: (p: RetirementPacket) => void; message: RegExp }> = [
  { label: 'owner under 65', edit: p => { p.input.taxpayer.primary.dateOfBirth = '1962-01-01'; rebindOhio2026Retirement(p); }, message: /65 or older by the end of 2026/ },
  { label: 'IRA distribution', edit: p => { pension(p).iraSepSimple = true; rebindOhio2026Retirement(p); }, message: /one employer pension 1099-R/ },
  { label: 'early distribution code', edit: p => { pension(p).distributionCode = '1'; rebindOhio2026Retirement(p); }, message: /one employer pension 1099-R/ },
  { label: 'taxable amount not determined', edit: p => { pension(p).taxableAmountNotDetermined = true; rebindOhio2026Retirement(p); }, message: /one employer pension 1099-R/ },
  { label: 'part-year owner', edit: p => {
    Object.assign(owner(p), { status: 'part_year_resident', periods: [{ from: '2026-01-01', to: '2026-06-30', domicileState: 'FL' }, { from: '2026-07-01', to: '2026-12-31', domicileState: 'OH' }] });
    p.input.taxpayer.stateResidency = 'part-year'; rebindOhio2026Retirement(p);
  }, message: /full-year Ohio resident/ },
  { label: 'W-2 beside the pension', edit: p => {
    p.input.w2s = structuredClone(ohio2026OrdinaryFixture('full_year_resident', '1000').input.w2s);
    rebindOhio2026Retirement(p);
  }, message: /wages beside the pension/ },
  { label: 'dependents', edit: p => {
    p.input.taxpayer.dependents = [{ firstName: 'AVERY', lastName: 'RETIREE', ssn: '987-65-4361', relationship: 'grandchild', dateOfBirth: '2012-02-03', monthsLivedWithYou: 12,
      qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForODC: false, qualifiesForEIC: false }];
    rebindOhio2026Retirement(p);
  }, message: /single filer with no dependents/ },
  { label: 'balance due', edit: p => { pension(p).stateWithheld = '0'; rebindOhio2026Retirement(p); }, message: /balance due needs the IT\/SD 2210 estimated-payment method/ },
  { label: 'changed original after the snapshot', edit: p => { pension(p).grossDistribution = '31001.00'; }, message: /original source snapshot is missing or changed/ },
  { label: 'unmatched owner allocation', edit: p => { known(owner(p).amounts).otherIncome.residentAmount = '9000'; }, message: /Ohio income allocation differs from the pension and Social Security originals/ },
  { label: 'missing benefits original', edit: p => { p.input.formSSA1099 = []; rebindOhio2026Retirement(p); }, message: /one SSA-1099/ },
];
it.each(neighbors)('holds the retirement neighbor $label', ({ edit, message }) => {
  const packet = ohio2026RetirementFixture();
  edit(packet);
  const before = JSON.stringify(packet);
  expect(() => run(packet)).toThrow(message);
  expect(JSON.stringify(packet)).toBe(before);
});
