/** Fictional guided states for the 2025 PA/OH reciprocal browser journeys (spec: state/pa-oh-reciprocal-pairs.yaml
 * browser-1b-2025, browser-2b-2025). Only current originals are seeded; each refund proof is entered in the browser. */
import type { W2 } from '@/models/inputs';
import { TaxYearInputSchema } from '@/models/inputs';
import { buildSectionRoute, type GuidedFlowState } from '@/lib/guided-interview-flow';
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import { W2_SOURCE_BOX12_FIELDS } from '@/lib/guided-w2-facts';
import { confirmGuidedPAResidencySources } from '@/lib/guided-pa-residency-facts';
import { confirmGuidedPAReciprocitySources } from '@/lib/guided-pa-reciprocity-facts';
import { confirmGuidedPAOrdinaryReturnFacts } from '@/lib/guided-pa-ordinary-return-facts';
import { confirmGuidedPAOrdinaryReturnCompletionSources, snapshotPAOrdinaryReturnCompletionOriginals } from '@/lib/guided-pa-ordinary-return-completion';
import { ordinaryW2Interview } from '../guided-interview/ordinary-w2-paper';
import { federalOriginals, ohioResidentPennsylvaniaCommuter2025, paOhioResidentFromOriginals, paResidentFromOriginals, paResidentOhioCommuter2025 } from './pa-oh-reciprocal-pairs';

const needed = <T,>(value: T | null | undefined, what: string): T => {
  if (value == null) throw new Error(`Fictional ${what} required`);
  return value;
};

/** A complete 2025 single guided interview whose one W-2 copies the engine fixture's amounts and printed state rows. */
function guidedW2State(w2: W2, address: { addressLine1: string; city: string; state: string; zip: string }) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = 'PA';
  const person = needed(state.sectionData['personal-info'], 'personal info');
  Object.assign(person, { ...address, addressLine2: '' });
  const rows = needed(w2.stateLocalSources, 'W-2 state rows').stateRows;
  const [first] = rows;
  const entry = needed(state.sectionData['income-w2']?.entries[0], 'W-2 entry');
  Object.assign(entry, { wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages,
    socialSecurityWithheld: w2.socialSecurityWithheld, medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld, allocatedTips: '0',
    state: first?.state ?? '', stateTaxReporting: 'single', stateWages: first?.wages ?? '0', stateWithheld: first?.withheld ?? '0', localWages: '0', localTaxWithheld: '0' });
  for (const key of W2_SOURCE_BOX12_FIELDS) entry[key] = '0';
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(needed(buildGuidedW2SourceContext(state), 'W-2 source context'), 0, {
    sourceTaxYear: 2025, sourceReference: 'Fictional physically reviewed W-2 state rows', sourceFactsConfirmed: false,
    owner: { accountHolder: 'primary' }, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
    stateReporting: rows.length > 1 ? 'multiple' : 'single', localReporting: 'none', legacyScalarProjection: 'first_entered_rows', localRows: [],
    stateRows: rows.map(row => ({ printedRow: row.printedRow, sourceReference: row.sourceReference, state: row.state,
      employerStateIDStatus: row.employerStateIDStatus, employerStateID: row.employerStateID, wages: row.wages, withheld: row.withheld })),
  } as never);
  // Box 15 prints two rows: the confirmed packet carries both; the first row is the scalar projection.
  if (rows.length > 1) entry.stateTaxReporting = 'multiple';
  const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state), 'guided tax input'));
  return { state, person, base };
}

function atStateReturn(state: GuidedFlowState) {
  const route = buildSectionRoute(state.segmentation), index = route.findIndex(section => section.id === 'state-return');
  if (index < 0) throw new Error('Actual State Return route required');
  state.phase = 'interview';
  state.currentSectionIndex = index;
  state.completedSections = route.slice(0, index).map(section => section.id);
  return state;
}

/** 1B: a full-year PA resident whose employer withheld Ohio tax (2000.60) in error; the Ohio refund records are entered in the browser. */
export function paResidentOhioRefundBrowserState() {
  const w2 = needed(paResidentOhioCommuter2025().pa.input.w2s[0], 'fixture W-2');
  const { state, person, base } = guidedW2State(w2, { addressLine1: '611 Fictional Source Lane', city: 'Pittsburgh', state: 'PA', zip: '15201' });
  const pa = paResidentFromOriginals(federalOriginals(base), { remainingTax: '1842', otherState: 'ohio_reciprocal_refund' });
  const residency = confirmGuidedPAResidencySources(base, pa.input.paResidencySources);
  const current = { ...base, paResidencySources: residency };
  const facts = confirmGuidedPAOrdinaryReturnFacts(current, pa.facts, person);
  const { reciprocalOhioRefundSources: _entered, ...otherStateTaxes } = pa.sources.otherStateTaxes;
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '', paResidencySources: residency, paOrdinaryReturnFacts: facts,
    paOrdinaryReturnCompletionSources: { ...structuredClone(pa.sources), sourceFactsConfirmed: null,
      originalFederalSources: snapshotPAOrdinaryReturnCompletionOriginals(current), otherStateTaxes } as never };
  return atStateReturn(state);
}

/** 1B with the Ohio refund records already confirmed (the state the browser journey ends in), for save, backup and restore checks. */
export function paResidentOhioRefundConfirmedState() {
  const w2 = needed(paResidentOhioCommuter2025().pa.input.w2s[0], 'fixture W-2');
  const { state, person, base } = guidedW2State(w2, { addressLine1: '611 Fictional Source Lane', city: 'Pittsburgh', state: 'PA', zip: '15201' });
  const pa = paResidentFromOriginals(federalOriginals(base), { remainingTax: '1842', otherState: 'ohio_reciprocal_refund' });
  const residency = confirmGuidedPAResidencySources(base, pa.input.paResidencySources);
  const current = { ...base, paResidencySources: residency };
  const facts = confirmGuidedPAOrdinaryReturnFacts(current, pa.facts, person);
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '', paResidencySources: residency, paOrdinaryReturnFacts: facts,
    paOrdinaryReturnCompletionSources: confirmGuidedPAOrdinaryReturnCompletionSources(current, pa.sources, facts) };
  return atStateReturn(state);
}

/** 2B: an Ohio resident whose PA employer withheld PA tax (1074.50); the PA reciprocity refund proof is entered in the browser. */
export function ohioResidentPARefundBrowserState() {
  const w2 = needed(ohioResidentPennsylvaniaCommuter2025().pa.input.w2s[0], 'fixture W-2');
  const { state, person, base } = guidedW2State(w2, { addressLine1: '100 Example Avenue', city: 'Youngstown', state: 'OH', zip: '44503' });
  const pa = paOhioResidentFromOriginals(base, '522');
  const { residencySources, reciprocitySources } = confirmGuidedPAReciprocitySources(base,
    { ...needed(pa.input.paResidencySources, 'residency'), sourceFactsConfirmed: null }, { ...needed(pa.input.paReciprocitySources, 'proof'), sourceFactsConfirmed: null });
  const current = { ...base, paResidencySources: residencySources, paReciprocitySources: reciprocitySources };
  const facts = confirmGuidedPAOrdinaryReturnFacts(current, pa.facts, person);
  const completion = confirmGuidedPAOrdinaryReturnCompletionSources(current, pa.sources, facts);
  // Seed the domicile and payroll records unconfirmed and no reciprocity proof: both packets are confirmed in the browser.
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '', paResidencySources: { ...residencySources, sourceFactsConfirmed: null },
    paOrdinaryReturnFacts: facts, paOrdinaryReturnCompletionSources: completion };
  return atStateReturn(state);
}
