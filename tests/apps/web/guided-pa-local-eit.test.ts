/** Spec: state/pa-local-eit-final-return.yaml#guided-interview. Fictional Cheltenham (460301, 1.5%) resident, Abington work site.
 * Hand-derived: Box 16 30,000 x 1.5% = 450 (line 9); Box 19 475, Abington NR 1% <= 1.5% so nothing is disallowed (line 10 475); refund 25.
 */
import { describe, expect, it } from 'vitest';
import { calculatePALocalEITFinalReturns } from '@/engine/state/pa-local-eit-final-return';
import { buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { parseGuidedFlowState } from '@/lib/guided-interview-flow';
import { computeGuidedPreview } from '@/lib/guided-preview-compute';
import { buildGuidedStateOriginals } from '@/lib/guided-state-engine-inputs';
import {
  buildGuidedPALocalEITSources, confirmGuidedPALocalEITSources, emptyGuidedPALocalEITDraft, guidedPALocalEITRowsFromW2s, type GuidedPALocalEITDraft,
} from '@/lib/guided-pa-local-eit-sources';
import { ScheduleCInputSchema, TaxYearInputSchema } from '@/models/inputs';
import { guidedPAW2Complete } from '../../fixtures/guided-pa-w2-complete';

const local = { locality: 'ABINGTON TWP', wages: '30000', withheld: '475.00' };

function cheltenhamDraft(input: ReturnType<typeof guidedPAW2Complete>['input'], edit?: (draft: GuidedPALocalEITDraft) => void): GuidedPALocalEITDraft {
  const draft = emptyGuidedPALocalEITDraft(2025);
  Object.assign(draft, { sourceReference: 'Fictional complete local records', overpaymentDisposition: 'refund', timing: { kind: 'expected', date: '2026-04-15' } });
  draft.residence = { sourceReference: 'Fictional residence calendar', periods: [{ from: '2025-01-01', through: '2025-12-31', psdCode: '460301', municipalityName: 'CHELTENHAM TWP', addressSourceReference: 'Fictional lease' }] };
  draft.income = { sourceReference: 'Fictional income scope', ordinaryW2CompensationOnlyConfirmed: true, noUnreimbursedEmployeeExpensesConfirmed: true,
    noOtherEarnedIncomeConfirmed: true, noNetProfitsOrLossesConfirmed: true, noOutOfStateOrAct172CreditConfirmed: true };
  draft.w2LocalRows = guidedPALocalEITRowsFromW2s(input).map(row => ({ ...row, classification: 'act32_eit', workPsdCode: '460101', sourceReference: 'Fictional employer work-site letter' }));
  draft.payments = { sourceReference: 'Fictional collector account', allPaymentsIncludedConfirmed: true, estimatedPayments: [], priorYearCredits: [] };
  edit?.(draft);
  return draft;
}
function withLocal(edit?: (draft: GuidedPALocalEITDraft) => void) {
  const f = guidedPAW2Complete('PA', local);
  const data = f.state.sectionData['state-return'];
  if (!data) throw new Error('Fictional state section required');
  data.paLocalEITSources = confirmGuidedPALocalEITSources(f.input, cheltenhamDraft(f.input, edit));
  return f;
}
const reopenedInput = (state: ReturnType<typeof guidedPAW2Complete>['state']) => {
  const raw = buildTaxInputFromGuidedData(state);
  if (!raw) throw new Error('Fictional complete input required');
  return buildGuidedStateOriginals(TaxYearInputSchema.parse(raw), state);
};

describe('PA local EIT guided interview', () => {
  it('compares the full decimal cents of each original local W-2 amount', () => {
    for (const [field, sourceField, box] of [['box18', 'wages', 'Box 18'], ['box19', 'withheld', 'Box 19']] as const) {
      const { input } = guidedPAW2Complete('PA', { ...local, [sourceField]: '900719925474099.10' });
      const draft = cheltenhamDraft(input);
      draft.w2LocalRows[0][field] = '900,719,925,474,099.1';
      const confirmed = confirmGuidedPALocalEITSources(input, draft);
      const saved = structuredClone(confirmed);
      saved.w2LocalRows[0][field] = '900719925474099.11';
      expect(() => confirmGuidedPALocalEITSources(input, saved)).toThrow(new RegExp(box + ' differs'));
      expect(() => buildGuidedPALocalEITSources(input, saved)).toThrow(new RegExp(box + ' differs'));
    }
  });

  // Pre-merge finding D1: money comparisons are Decimal; 90071992547409.93 and .94 are the same IEEE double.
  it('PA local guided Box 19 90071992547409.93 differs from .94', () => {
    expect(Number('90071992547409.93')).toBe(Number('90071992547409.94'));
    const { input } = guidedPAW2Complete('PA', { ...local, withheld: '90071992547409.93' });
    const draft = cheltenhamDraft(input);
    draft.w2LocalRows[0].box19 = '90071992547409.94';
    expect(() => confirmGuidedPALocalEITSources(input, draft)).toThrow(/Box 19 differs/);
    draft.w2LocalRows[0].box19 = '90,071,992,547,409.93';
    expect(() => confirmGuidedPALocalEITSources(input, draft)).not.toThrow(/Box 19 differs/);
  });

  it('PA local guided section confirms, saves, reopens and previews the Act 32 return', () => {
    const f = withLocal();
    const saved = JSON.stringify(f.state);
    const reopened = parseGuidedFlowState(saved);
    if (!reopened) throw new Error('Saved guided state must reopen');
    expect(reopened.sectionData['state-return']?.paLocalEITSources).toEqual(f.state.sectionData['state-return']?.paLocalEITSources);
    const input = reopenedInput(reopened);
    expect(input.paLocalEITSources?.residence.periods[0]).toMatchObject({ psdCode: '460301', municipalityName: 'CHELTENHAM TWP', registerLookupConfirmed: true });
    expect(input.paLocalEITSources?.w2LocalRows).toEqual([{ w2Index: 0, printedRow: 1, sourceReference: 'Fictional employer work-site letter', classification: 'act32_eit', workPsdCode: '460101' }]);
    const r = calculatePALocalEITFinalReturns(input, input.paLocalEITSources).returns[0];
    expect([r?.line1, r?.line8, r?.line9, r?.line10, r?.line13, r?.line14, r?.line19].map(v => v?.toFixed(0))).toEqual(['30000', '30000', '450', '475', '475', '25', '0']);
    const preview = computeGuidedPreview(reopened)?.state;
    expect(preview && 'paLocalEIT' in preview ? preview.paLocalEIT : undefined).toEqual({ status: 'calculated', taxYear: 2025, provisional: false, returns: [{
      psdCode: '460301', municipality: 'CHELTENHAM TWP', collector: 'Berkheimer Tax Administrator', from: '2025-01-01', through: '2025-12-31',
      earnedIncome: '30000', tax: '450', withholding: '475', totalPayments: '475', refund: '25', creditNextYear: '0', taxDue: '0' }] });
    expect(preview && 'stateTax' in preview ? preview.stateTax : undefined).toBeDefined();
    expect(JSON.stringify(f.state)).toBe(saved);
  });

  const holds: Array<[string, (draft: GuidedPALocalEITDraft) => void, RegExp]> = [
    ['a PSD outside the qualified register names the Montgomery collector', d => { const p = d.residence.periods[0]; if (p) Object.assign(p, { psdCode: '460399', municipalityName: 'FICTIONAL TWP' }); },
      /PSD 460399 is not in the qualified 2025 register.*contact Berkheimer Tax Administrator \(MONTGOMERY TAX COLLECTION DISTRICT\)/],
    ['a PSD in a county outside the register names the DCED register', d => { const p = d.residence.periods[0]; if (p) Object.assign(p, { psdCode: '020101', municipalityName: 'FICTIONAL CITY' }); },
      /PSD 020101 is not in the qualified 2025 register.*DCED Official EIT Register/],
    ['a Philadelphia residence', d => { const p = d.residence.periods[0]; if (p) Object.assign(p, { psdCode: '510101', municipalityName: 'PHILADELPHIA CITY' }); }, /outside Act 32.*Philadelphia Department of Revenue/],
    ['a municipality name typed over the register row', d => { const p = d.residence.periods[0]; if (p) p.municipalityName = 'ELKINS PARK'; }, /other than the register row for PSD 460301 \(CHELTENHAM TWP\)/],
    ['an unknown Box 19', d => { const r = d.w2LocalRows[0]; if (r) r.box19 = ''; }, /Box 19 is unknown; enter 0 only when the W-2 prints 0/],
    ['a zero Box 19 when the W-2 prints 475', d => { const r = d.w2LocalRows[0]; if (r) r.box19 = '0'; }, /Box 19 differs from the W-2 entered in Wages/],
    ['an unclassified row', d => { const r = d.w2LocalRows[0]; if (r) r.classification = ''; }, /needs a classification/],
    ['a work site outside the register', d => { const r = d.w2LocalRows[0]; if (r) r.workPsdCode = '220499'; }, /work location PSD 220499 is not in the qualified 2025 register; contact Keystone Collections Group/],
    ['a missing residency date', d => { const p = d.residence.periods[0]; if (p) p.through = ''; }, /move-in and move-out dates/],
    ['an unconfirmed income scope', d => { d.income.noNetProfitsOrLossesConfirmed = null; }, /complete and confirm every local fact \(income\.noNetProfitsOrLossesConfirmed\)/],
  ];
  it.each(holds)('PA local guided section holds %s', (_label, edit, message) => {
    const f = guidedPAW2Complete('PA', local);
    expect(() => confirmGuidedPALocalEITSources(f.input, cheltenhamDraft(f.input, edit))).toThrow(message);
  });

  it('PA local guided section holds an edit or a changed W-2 after confirmation, without hiding the PA-40 preview', () => {
    const f = withLocal(), data = f.state.sectionData['state-return'];
    const draft = data?.paLocalEITSources;
    if (!data || !draft) throw new Error('Confirmed local draft required');
    expect(() => buildGuidedPALocalEITSources(f.input, { ...draft, sourceFactsConfirmed: null })).toThrow(/confirm the local records after the last edit/);
    const changed = { ...f.input, w2s: f.input.w2s.map(w => ({ ...w, stateLocalSources: w.stateLocalSources && { ...w.stateLocalSources, localRows: w.stateLocalSources.localRows.map(row => ({ ...row, withheld: '476.00' })) } })) };
    expect(() => buildGuidedPALocalEITSources(changed, { ...draft, w2LocalRows: draft.w2LocalRows.map(row => ({ ...row, box19: '476.00' })) }))
      .toThrow(/W-2s or taxpayer changed after the local records were confirmed/);
    data.paLocalEITSources = { ...draft, sourceFactsConfirmed: null };
    const preview = computeGuidedPreview(f.state)?.state;
    expect(preview && 'paLocalEIT' in preview ? preview.paLocalEIT : undefined).toEqual({ status: 'held', message: expect.stringMatching(/confirm the local records after the last edit/) });
    expect(preview && 'stateTax' in preview ? preview.stateTax : undefined).toBeDefined();
    expect(() => reopenedInput(f.state)).toThrow(/confirm the local records after the last edit/);
  });

  it('PA local guided section holds a confirmed W-2-only scope beside a current Schedule C', () => {
    const f = withLocal();
    const withBusiness = { ...f.input, scheduleC: ScheduleCInputSchema.parse({ accountHolder: 'primary', businessName: 'FICTIONAL CHELTENHAM DESIGN', accountingMethod: 'cash', grossReceipts: '10000', expenses: {} }) };
    const draft = f.state.sectionData['state-return']?.paLocalEITSources;
    const sources = buildGuidedPALocalEITSources(withBusiness, draft);
    expect(() => calculatePALocalEITFinalReturns({ ...withBusiness, paLocalEITSources: sources }, sources)).toThrow(/Schedule C originals that contradict the confirmed no net profit/);
  });

  it('PA local guided section copies Box 20 and leaves classification for the taxpayer', () => {
    const f = guidedPAW2Complete('PA', local);
    expect(guidedPALocalEITRowsFromW2s(f.input)).toEqual([{ w2Index: 0, printedRow: 1, sourceReference: '', box18: '30000', box19: '475.00', box20: 'ABINGTON TWP', classification: '', workPsdCode: '' }]);
    const none = guidedPAW2Complete('PA');
    expect(guidedPALocalEITRowsFromW2s(none.input)).toEqual([]);
  });
});
