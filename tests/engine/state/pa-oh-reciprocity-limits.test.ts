/** Spec: spec/state/pa-oh-reciprocity-limits.yaml. Where the PA/Ohio agreement stops, each return either keeps
 * the out-of-agreement amount out of its own settlement or rejects with a routing message. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhio2026ReturnDraftFromSources, calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { calculatePAReciprocalCompensation } from '@/engine/state/pa-reciprocity.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';
import { explicitlyReplaceReciprocalW2 } from '../../fixtures/oh-reciprocal-wage-sources.js';
import {
  federalOriginals, ohioResidentPennsylvaniaCommuter2025, ohioResidentPennsylvaniaCommuterPair2026, paOhioResidentFromOriginals,
  ohioResidentWageEarner2025, paResidentFromOriginals, paResidentOhioCommuter2025, paResidentOhioCommuter2026,
} from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

type Packet = { input: TaxYearInput; facts: unknown; sources: { local: { jurisdictions: Array<{ name: string; sourceReference: string; returnRequired: boolean }> } } };
function addLocalRow(input: TaxYearInput, name: string, wages: string, withheld: string) {
  const w2 = input.w2s[0], reporting = w2?.stateLocalSources;
  if (!w2 || !reporting) throw new Error('Fictional W-2 rows required');
  reporting.localReporting = 'single';
  reporting.localRows = [{ printedRow: 1, sourceReference: 'FICTIONAL-LOCAL-ROW', localityNameStatus: 'reported', localityName: name, wages, withheld }];
  Object.assign(w2, { localWages: wages, localTaxWithheld: withheld, localityName: name });
  const { stateLocalSources: _rows, ...record } = w2;
  reporting.originalW2 = structuredClone(record);
}
function rebindOhio2025(input: TaxYearInput) {
  const { ohioResidency, ohioPayments, ohioReturnHeaderSources, ...original } = input;
  if (!ohioResidency || !ohioPayments || !ohioReturnHeaderSources) throw new Error('Fictional Ohio packets required');
  ohioResidency.originalFederalSources = structuredClone(original);
  ohioPayments.originalFederalSources = structuredClone(original);
  Object.assign(ohioReturnHeaderSources, { originalFederalSources: structuredClone(original), originalOhioResidencySources: structuredClone(ohioResidency), originalOhioPaymentSources: structuredClone(ohioPayments) });
}
const reviewLocal = (packet: Packet, name: string) => packet.sources.local.jurisdictions.push({ name, sourceReference: `Fictional ${name} local obligation`, returnRequired: true });
const ohio2025 = (input: TaxYearInput) => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });

describe('Limits of the PA/Ohio reciprocal agreement', () => {
  it('keeps Ohio municipal tax off the PA-40 of a PA resident and holds the Ohio return for municipal reconciliation', () => {
    const { ohio } = paResidentOhioCommuter2025();
    addLocalRow(ohio.input, 'COLUMBUS', '60000.25', '1500.01');
    explicitlyReplaceReciprocalW2(ohio);
    const pa = paResidentFromOriginals(federalOriginals(ohio.input), { remainingTax: '1842', otherState: 'ohio_reciprocal_refund' });
    expect(() => calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources)).toThrow(/reported locality needs an explicitly reviewed jurisdiction/);
    reviewLocal(pa as unknown as Packet, 'COLUMBUS');
    const result = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    // Municipal tax is not a state income tax: no PA withholding, no Schedule G-L credit, PA-40 unchanged.
    expect(result.pa40.taxLiability.toFixed()).toBe('1842');
    expect(result.pa40.stateWithholding.toFixed()).toBe('0');
    expect(result.pa40.residentCredit.toFixed()).toBe('0');
    expect(result.pa40.totalAmountDue.toFixed()).toBe('1919');
    expect(result.localBoundary.reportedW2LocalRows?.[0]?.withheld.toFixed()).toBe('1500.01');
    // R.C. 5747.05(A)(3), IT 1040 booklet p.47, R.C. 718.01(U)(1)(c) and 718.19(A), PA Schedule G-L instructions p.3.
    expect(() => ohio2025(ohio.input)).toThrow('Ohio actual local withholding: COLUMBUS local tax withheld from a Pennsylvania resident is not Ohio income tax, the Pennsylvania-Ohio reciprocal agreement does not cover it, and it stays off the IT 1040. If it is Ohio municipal income tax, request any refund from that municipality\'s tax administrator (the city, RITA or CCA); it is not a PA-40 resident credit.');
    const { ohio: ohio26 } = paResidentOhioCommuter2026();
    addLocalRow(ohio26.input, 'COLUMBUS', '75000', '1875');
    const w2 = ohio26.input.w2s[0];
    if (!w2 || !ohio26.input.ohioResidency?.reciprocalWageSources) throw new Error('Fictional 2026 packet required');
    ohio26.sources.reciprocalWageSources.originalW2 = structuredClone(w2);
    ohio26.input.ohioResidency.reciprocalWageSources.originalW2 = structuredClone(w2);
    rebindOhio2026Ordinary(ohio26);
    expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: ohio26.input, sources: ohio26.sources })).toThrow(/no local reporting required/);
  });

  it('keeps Philadelphia wage tax off both returns of an Ohio resident', () => {
    const { ohio } = ohioResidentPennsylvaniaCommuter2025();
    addLocalRow(ohio, 'PHILADELPHIA', '35000', '1309');
    rebindOhio2025(ohio);
    const { ohioReturnHeaderSources: _header, ...withoutHeader } = ohio;
    const pa = paOhioResidentFromOriginals(federalOriginals(withoutHeader as TaxYearInput), '522');
    reviewLocal(pa as unknown as Packet, 'PHILADELPHIA');
    const result = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    // The agreement covers state tax only. The PA-40 refund is the PA row alone; Philadelphia is a separate local matter.
    expect(result.pa40.compensation.toFixed()).toBe('0');
    expect(result.pa40.stateWithholding.toFixed()).toBe('1075');
    expect(result.refundDisposition.refund.toFixed()).toBe('1075');
    expect(result.localBoundary.reportedW2LocalRows?.[0]?.withheld.toFixed()).toBe('1309');
    // R.C. 5747.05(A)(3), IT 1040 booklet p.40 (IT RC excludes city taxes), Philadelphia Wage Tax page and 2025 Earnings Tax instructions.
    expect(() => ohio2025(ohio)).toThrow('Ohio actual local withholding: Philadelphia Wage Tax is a city tax, not Ohio withholding; the Pennsylvania-Ohio reciprocal agreement does not cover it and it is not an IT RC credit. Wage Tax withheld for days worked outside Philadelphia is refunded only by the City of Philadelphia through its Employee Wage Tax Refund Petition.');
    const pair = ohioResidentPennsylvaniaCommuterPair2026();
    addLocalRow(pair.ohio.input, 'PHILADELPHIA', '75000', '2805');
    rebindOhio2026Ordinary(pair.ohio as Parameters<typeof rebindOhio2026Ordinary>[0]);
    expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: pair.ohio.input, sources: pair.ohio.sources as unknown }))
      .toThrow(/local rows \(for example Philadelphia wage tax\) are neither Ohio withholding nor an IT RC credit/);
    const pa26 = paOhioResidentFromOriginals(federalOriginals(pair.ohio.input), '1619');
    reviewLocal(pa26 as unknown as Packet, 'PHILADELPHIA');
    const draft = calculatePA2026OrdinaryDraft(pa26.input, pa26.facts, pa26.sources).pa;
    expect(draft.pa40.stateWithholding.toFixed()).toBe('2303');
    expect(draft.refundDisposition.refund.toFixed()).toBe('2303');
  });

  it('keeps the generic local message outside the two PA and Ohio pairs', () => {
    const generic = /Ohio actual local\/school withholding requires separate district reconciliation/;
    const columbus = ohioResidentWageEarner2025('40000', '700');
    addLocalRow(columbus, 'COLUMBUS', '40000', '1000');
    rebindOhio2025(columbus);
    expect(() => ohio2025(columbus)).toThrow(generic);
    const pittsburgh = ohioResidentWageEarner2025('40000', '700');
    addLocalRow(pittsburgh, 'PITTSBURGH', '40000', '1000');
    rebindOhio2025(pittsburgh);
    expect(() => ohio2025(pittsburgh)).toThrow(generic);
  });

  it('taxes a 20 percent PA S corporation shareholder-employee on the PA-40 of an Ohio resident', () => {
    const { pa } = ohioResidentPennsylvaniaCommuter2025();
    const proof = (pa.input as TaxYearInput & { paReciprocitySources: { segments: Array<Record<string, unknown>> } }).paReciprocitySources;
    const [segment] = proof.segments;
    if (!segment) throw new Error('Fictional segment required');
    Object.assign(segment, { employerIsPASCorporation: true, shareholderEmployee: true, actualOwnershipPercent: '20' });
    pa.facts.disposition = { kind: 'no_overpayment', sourceReference: 'Fictional no overpayment', refundRequested: '0', nextYearCreditRequested: '0', donations: [] };
    const exclusion = calculatePAReciprocalCompensation(pa.input, pa.input.paResidencySources, proof);
    expect(exclusion.totalExcludedPACompensation.toFixed()).toBe('0');
    const result = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    // 35000 x 3.07% = 1074.50, reported 1075; the 1074.50 PA row is reported 1075; nothing due, no refund.
    expect(result.pa40.compensation.toFixed()).toBe('35000');
    expect(result.pa40.taxLiability.toFixed()).toBe('1075');
    expect(result.pa40.stateWithholding.toFixed()).toBe('1075');
    expect(result.pa40.totalAmountDue.toFixed()).toBe('0');
    expect(result.pa40.residentCredit.toFixed()).toBe('0');
    Object.assign(segment, { actualOwnershipPercent: '19.99' });
    expect(calculatePAReciprocalCompensation(pa.input, pa.input.paResidencySources, proof).totalExcludedPACompensation.toFixed()).toBe('35000');
  });

  it('rejects Ohio self-employment income in the reciprocal routes on both returns', () => {
    const { ohio } = paResidentOhioCommuter2025();
    (ohio.input as { form1099Nec: unknown[] }).form1099Nec = [{ payer: 'FICTIONAL OHIO CLIENT', nonemployeeCompensation: '5000', federalWithheld: '0', state: 'OH', stateIncome: '5000', stateWithheld: '0' }];
    explicitlyReplaceReciprocalW2(ohio);
    expect(() => ohio2025(ohio.input)).toThrow(/reciprocal wages cannot override or suppress other actual state adjustments/);
    const pa = paResidentFromOriginals(federalOriginals(ohio.input), { remainingTax: '1842', otherState: 'ohio_reciprocal_refund' });
    expect(() => calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources)).toThrow(/NEC\/business originals require a complete current Schedule C source method/);
  });
});
