/** Spec: spec/state/pa-oh-reciprocal-pairs.yaml#saved-reopen. Each completed cohort is saved in the persisted
 * return shape (facts and completion sources carried on the tax input, serialized to JSON), reopened through the
 * input schema, and recomputed. Nothing the cross-state methods need may be stripped or reshaped on the way.
 * The Ohio packets are bound to the stored original snapshot, so they are reopened from the saved JSON as stored. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhio2026ReturnDraftFromSources, calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { TaxYearInputSchema, type TaxYearInput } from '@/models/inputs.js';
import {
  federalOriginals, ohioResidentPennsylvaniaCommuter2025, ohioResidentPennsylvaniaCommuterPair2026, ohioToPennsylvaniaMover2026,
  paMoverFromOriginals, paResidentOhioCommuter2025, paResidentOhioCommuter2026,
} from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

type PAPacket = { input: TaxYearInput; facts: unknown; sources: unknown };
/** Save: the PA packets ride on the input; reopen: JSON, then the strict input schema. */
function saveAndReopenPA(packet: PAPacket) {
  const saved = JSON.stringify({ ...packet.input, paOrdinaryReturnFacts: packet.facts, paOrdinaryReturnCompletionSources: packet.sources });
  const reopened = TaxYearInputSchema.parse(JSON.parse(saved));
  const { paOrdinaryReturnFacts: facts, paOrdinaryReturnCompletionSources: sources, ...input } = reopened;
  expect(facts).toBeDefined();
  expect(sources).toBeDefined();
  return { input: input as TaxYearInput, facts, sources };
}
function reopenJson<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
const paView = (r: ReturnType<typeof calculatePAOrdinaryReturn>) => ({
  status: r.residencyStatus, comp: r.pa40.compensation.toFixed(), tax: r.pa40.taxLiability.toFixed(), withheld: r.pa40.stateWithholding.toFixed(),
  credit: r.pa40.residentCredit.toFixed(), due: r.pa40.totalAmountDue.toFixed(), refund: r.refundDisposition.refund.toFixed(),
  ohioRefund: r.reciprocalOhioRefund?.expectedOhioRefund.toFixed() ?? null, sourceCommitment: r.sourceCommitment,
});
const ohio2025 = (input: TaxYearInput) => {
  const r = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
  return { agi: r.it1040.line3_ohioAgi.toFixed(), tax: r.it1040.line8c_totalTax.toFixed(), withheld: r.it1040.line14_ohioWithholding.toFixed(), refund: r.it1040.line26_refund.toFixed() };
};
const ohio2026 = (taxInput: TaxYearInput, sources: unknown) => {
  const r = calculateOhio2026ReturnDraftFromSources({ taxInput, sources });
  return { agi: r.ohioAgi.toFixed(), tax: r.incomeTax.toFixed(), withheld: r.withholding.toFixed(), refund: r.refund.toFixed(), ruleVersion: r.ruleVersion };
};

describe('Saved and reopened cross-state cohorts recompute identically', () => {
  it('PA resident working in Ohio with Ohio withheld in error, 2025 and 2026', () => {
    const y25 = paResidentOhioCommuter2025();
    const before25 = paView(calculatePAOrdinaryReturn(y25.pa.input, y25.pa.facts, y25.pa.sources));
    const reopened25 = saveAndReopenPA(y25.pa);
    expect(paView(calculatePAOrdinaryReturn(reopened25.input, reopened25.facts, reopened25.sources))).toEqual(before25);
    expect(before25).toMatchObject({ tax: '1842', due: '1919', ohioRefund: '2001' });
    expect(ohio2025(reopenJson(y25.ohio.input))).toEqual(ohio2025(y25.ohio.input));
    const y26 = paResidentOhioCommuter2026();
    const before26 = paView(calculatePA2026OrdinaryDraft(y26.pa.input, y26.pa.facts, y26.pa.sources).pa);
    const reopened26 = saveAndReopenPA(y26.pa);
    expect(paView(calculatePA2026OrdinaryDraft(reopened26.input, reopened26.facts, reopened26.sources).pa)).toEqual(before26);
    expect(ohio2026(reopenJson(y26.ohio.input), reopenJson(y26.ohio.sources))).toEqual(ohio2026(y26.ohio.input, y26.ohio.sources));
  });

  it('Ohio resident working in PA with PA withheld in error, 2025 and 2026', () => {
    const y25 = ohioResidentPennsylvaniaCommuter2025();
    const before25 = paView(calculatePAOrdinaryReturn(y25.pa.input, y25.pa.facts, y25.pa.sources));
    const reopened25 = saveAndReopenPA(y25.pa);
    expect(paView(calculatePAOrdinaryReturn(reopened25.input, reopened25.facts, reopened25.sources))).toEqual(before25);
    expect(before25).toMatchObject({ status: 'nonresident', comp: '0', refund: '1075' });
    expect(ohio2025(reopenJson(y25.ohio))).toEqual({ agi: '35000', tax: '522', withheld: '600', refund: '78' });
    const y26 = ohioResidentPennsylvaniaCommuterPair2026();
    const before26 = paView(calculatePA2026OrdinaryDraft(y26.pa.input, y26.pa.facts, y26.pa.sources).pa);
    const reopened26 = saveAndReopenPA(y26.pa);
    expect(paView(calculatePA2026OrdinaryDraft(reopened26.input, reopened26.facts, reopened26.sources).pa)).toEqual(before26);
    expect(ohio2026(reopenJson(y26.ohio.input), reopenJson(y26.ohio.sources))).toEqual(
      { agi: '75000', tax: '1619', withheld: '1700', refund: '81', ruleVersion: 'oh-2026-pa-withholding-refund-resident-draft-v1' });
  });

  it('mover from Ohio to PA, 2026', () => {
    const ohio = ohioToPennsylvaniaMover2026('50000', '25000');
    const pa = paMoverFromOriginals(federalOriginals(ohio.input), '68', '50000', '25000');
    const before = paView(calculatePA2026OrdinaryDraft(pa.input, pa.facts, pa.sources).pa);
    const reopened = saveAndReopenPA(pa);
    expect(paView(calculatePA2026OrdinaryDraft(reopened.input, reopened.facts, reopened.sources).pa)).toEqual(before);
    expect(before).toMatchObject({ status: 'part_year', comp: '25000', tax: '768', ohioRefund: '68' });
    expect(ohio2026(reopenJson(ohio.input), reopenJson(ohio.sources))).toMatchObject({ agi: '50000', tax: '932', refund: '68' });
  });
});

describe('Ohio packets and the strict input schema', () => {
  /** Rebind every Ohio 2025 snapshot to the given input, as the guided confirmation does from the current input. */
  function bindOhio2025(input: TaxYearInput) {
    const { ohioResidency, ohioPayments, ohioReturnHeaderSources, ...original } = input;
    if (!ohioResidency || !ohioPayments || !ohioReturnHeaderSources) throw new Error('Fictional Ohio packets required');
    ohioResidency.originalFederalSources = structuredClone(original);
    ohioPayments.originalFederalSources = structuredClone(original);
    Object.assign(ohioReturnHeaderSources, { originalFederalSources: structuredClone(original), originalOhioResidencySources: structuredClone(ohioResidency), originalOhioPaymentSources: structuredClone(ohioPayments) });
    return input;
  }
  it('reopens through the schema when the snapshot was taken from the schema-shaped input', () => {
    const { ohio } = ohioResidentPennsylvaniaCommuter2025();
    // A snapshot of the unparsed fixture differs from the schema-defaulted input it is later compared with.
    expect(() => ohio2025(TaxYearInputSchema.parse(reopenJson(ohio)))).toThrow(/federal original source snapshot is missing or changed/);
    // The saved product shape is always schema-parsed before confirmation, and parsing is idempotent on reopen.
    const confirmed = bindOhio2025(TaxYearInputSchema.parse(reopenJson(ohio)));
    const reopened = TaxYearInputSchema.parse(JSON.parse(JSON.stringify(confirmed)));
    expect(ohio2025(reopened)).toEqual({ agi: '35000', tax: '522', withheld: '600', refund: '78' });
  });
});
