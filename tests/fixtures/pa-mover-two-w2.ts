/** The PA inbound mover with two W-2s (2025), entered in either order: a NY job ended July 11, the July 15 move into
 * Harrisburg, a PA job from July 21. From tests/apps/web/pa-private-two-w2-paper.test.ts (preparedTwoW2, mover shape);
 * hand-derived there: PA-40 1a 24000; 24,000 x 3.07% = 736.80 -> 737 on line 12; line 13 737. Shared by the encrypted
 * recovery fixture and the browser journey (apps/web/tests/pa-mover-two-w2-paper.spec.ts). Fictional data only. */
import type { GuidedFlowState } from '@/lib/guided-interview-flow';
import { buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { confirmGuidedPAOrdinaryReturnCompletionSources } from '@/lib/guided-pa-ordinary-return-completion';
import { confirmGuidedPAOrdinaryReturnFacts } from '@/lib/guided-pa-ordinary-return-facts';
import { confirmGuidedPAResidencySources } from '@/lib/guided-pa-residency-facts';
import { TaxYearInputSchema } from '@/models/inputs';
import { drawOriginalW2, enterGuidedW2, type FictionalW2 } from '../apps/web/pa-private-paper-sources';
import { ordinaryW2Interview } from '../guided-interview/ordinary-w2-paper';
import { paMoverNonresidentFixture } from './pa-ordinary-movers-nonresidents';

const needed = <T,>(value: T | null | undefined): T => { if (value == null) throw new Error('Fictional mover source required'); return value; };

export const harrisburg = { street: '41 Fictional Market Street', city: 'Harrisburg', state: 'PA', zip: '17101' };
export const moverW2s: [FictionalW2, FictionalW2] = [
  { employer: 'Synthetic Keystone Employer', ein: '12-3456789', employerAddress: '100 Payroll Ave, Harrisburg PA 17101', street: harrisburg.street,
    cityLine: 'Harrisburg PA 17101', box1: '24000.00', box2: '1500.00', box4: '1488.00', box6: '348.00', state: 'PA', stateId: '00000001', box16: '24000.00', box17: '736.80' },
  { employer: 'Synthetic Hudson Analytics', ein: '13-0000101', employerAddress: '250 Fictional W 34th St, New York NY 10119', street: harrisburg.street,
    cityLine: 'Harrisburg PA 17101', box1: '15000.00', box2: '900.00', box4: '930.00', box6: '217.50', state: 'NY', stateId: '13000010', box16: '15000.00', box17: '0.00' },
];
const moverPayroll = [
  { paidOn: '2025-12-31', serviceFrom: '2025-07-21', serviceThrough: '2025-12-31', pa: '24000.00', outside: '0' },
  { paidOn: '2025-07-11', serviceFrom: '2025-01-01', serviceThrough: '2025-07-11', pa: '0', outside: '15000.00' },
];
/** The PA-40 filing date the mover's confirmed timing is observed through. */
export const moverAsOfDate = '2026-04-10';

/** The guided interview with both W-2s entered in the given order and the PA residency, return and completion packets
 * confirmed; no federal paper draft. Also returns the two fictional Copy B PDFs in entry order. */
export async function paInboundMoverTwoW2Interview(reversed = false) {
  const [first, second] = reversed ? [moverW2s[1], moverW2s[0]] : moverW2s;
  const rows = reversed ? [moverPayroll[1], moverPayroll[0]] : moverPayroll;
  const state: GuidedFlowState = ordinaryW2Interview(2025);
  state.segmentation.stateCode = 'PA';
  const person = needed(state.sectionData['personal-info']);
  Object.assign(person, { addressLine1: harrisburg.street, addressLine2: '', city: harrisburg.city, state: harrisburg.state, zip: harrisburg.zip });
  enterGuidedW2(state, 0, first);
  enterGuidedW2(state, 1, second);
  const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  const { input: fixture, facts, sources } = paMoverNonresidentFixture('inbound', 2025);
  facts.timing.asOfDate = moverAsOfDate;
  const [row] = fixture.paResidencySources.wages;
  fixture.paResidencySources.wages = rows.map((p, originalIndex) => ({ ...needed(row), originalIndex,
    sourceReference: `Fictional W-2 ${originalIndex + 1} original`, payroll: [{ sourceReference: `Fictional payroll register ${originalIndex + 1}`,
      paidOn: p.paidOn, serviceFrom: p.serviceFrom, serviceThrough: p.serviceThrough, grossCompensation: originalIndex ? second.box1 : first.box1,
      paServicesCompensation: p.pa, outsidePAServicesCompensation: p.outside }] }));
  const paResidencySources = confirmGuidedPAResidencySources(base, fixture.paResidencySources);
  const current = { ...base, paResidencySources };
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(current, facts, person);
  const t = base.taxpayer.primary;
  const [jurisdiction] = sources.otherStateTaxes.jurisdictions;
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(current, {
    ...sources, otherStateTaxes: { ...sources.otherStateTaxes, status: 'none_paid', jurisdictions: [{ ...needed(jurisdiction), state: 'NY',
      accountName: `${t.firstName} ${t.lastName}`, accountSsn: t.ssn, completeThroughDate: moverAsOfDate, taxPaid: '0', incomeTaxWithheld: '0' }] },
  }, paOrdinaryReturnFacts);
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '', paResidencySources, paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
  const originals = await Promise.all([first, second].map((w, i) => drawOriginalW2(w, `Fictional-mover-${i + 1}-2025-W-2.pdf`)));
  return { state, w2s: [first, second] as const, originals };
}
