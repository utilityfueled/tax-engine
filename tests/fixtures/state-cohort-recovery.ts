/** One fictional saved return per state lane, in the shape the guided interview saves, with the uploaded original bytes,
 * for encrypted backup and restore checks (docs/upgrade-2026-state-handoff/recovery.md). Builders that other lanes keep
 * test-local are reproduced here from the cited tests; amounts are those tests' hand-derived values. */
import { bytesToHex } from '@noble/hashes/utils.js';
import { sha256 } from '@noble/hashes/sha2.js';
import type { ReturnWorkspaceRecord } from '@tax-engine/contracts';
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import type { GuidedFlowState } from '@/lib/guided-interview-flow';
import { confirmGuidedOhioPaymentFacts } from '@/lib/guided-ohio-payment-facts';
import { confirmGuidedOhioResidencyFacts } from '@/lib/guided-ohio-residency-facts';
import { confirmGuidedPALocalEITSources, emptyGuidedPALocalEITDraft, guidedPALocalEITRowsFromW2s } from '@/lib/guided-pa-local-eit-sources';
import { confirmGuidedPAOrdinaryReturnCompletionSources } from '@/lib/guided-pa-ordinary-return-completion';
import { confirmGuidedPAOrdinaryReturnFacts } from '@/lib/guided-pa-ordinary-return-facts';
import { confirmGuidedPAResidencySources } from '@/lib/guided-pa-residency-facts';
import { confirmTwoEmployerPaperDraft, inspectTwoEmployerOriginal } from '@/lib/guided-two-employer-paper';
import { W2_SOURCE_BOX12_FIELDS } from '@/lib/guided-w2-facts';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import { prepareUploadableFiles } from '@/lib/uploaded-document-detection';
import { sanitizeWorkspaceForHostedStorage } from '@/lib/hosted-privacy';
import { hostedDocumentCacheId } from '@/lib/hosted-workspace-browser-state';
import { cacheWorkspaceDocumentFiles } from '@/lib/workspace-document-file-cache';
import { createWorkspaceRecord, ingestFilesIntoWorkspace, ingestHostedDocumentFiles } from '@/lib/workspace-storage';
import { TaxYearInputSchema } from '@/models/inputs';
import { blankTemplate, drawOriginalW2, enterGuidedW2, paperPrint, type FictionalW2 } from '../apps/web/pa-private-paper-sources';
import { completeW2Entry, startCompleteInterview } from '../guided-interview/complete-facts';
import { ordinaryW2Interview, ordinaryW2PaperFacts } from '../guided-interview/ordinary-w2-paper';
import { guidedPAW2Complete } from './guided-pa-w2-complete';
import { guidedReciprocalWageFixture } from './guided-oh-reciprocal-wages-complete';
import { guidedSchoolDistrictFixture } from './guided-oh-school-district-complete';
import { newYorkNonresident, ohioMoverFixture } from './oh-mover-official-review';
import { paMoverNonresidentFixture } from './pa-ordinary-movers-nonresidents';
import { paResidentOhioRefundConfirmedState } from './pa-oh-reciprocal-browser';

export const needed = <T,>(value: T | null | undefined, what = 'source'): T => {
  if (value == null) throw new Error(`Fictional ${what} required`);
  return value;
};

/** Self-host keeps the return in browser storage; hosted keeps an allowlisted shell on the server and the facts and
 * originals in the signed-in account's browser scope (docs/self-hosting.md). */
export type Adapter = 'self-host' | 'hosted';
export const recoveryOwner = 'hosted-owner:fictional-recovery';

/** A saved return: its workspace record, the guided state, and the uploaded originals cached under `cacheWorkspaceId`. */
export interface SavedCohort { workspace: ReturnWorkspaceRecord; state: GuidedFlowState; originals: Uint8Array[]; cacheWorkspaceId: string }

/** Uploads fictional Copy B PDFs the way each adapter's upload step does. Hosted: the browser caches the bytes under the
 * account-scoped cache and the server keeps the sanitized shell, whose canonical document IDs the interview then uses. */
export async function ingestOriginals(workspaceId: string, year: number, originals: Array<{ file: File }>, adapter: Adapter = 'self-host') {
  const files = originals.map(o => o.file), prepared = await prepareUploadableFiles(files);
  if (adapter === 'self-host') {
    const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(workspaceId), prepared);
    workspace.returnSummary.targetTaxYear = year;
    await cacheWorkspaceDocumentFiles(workspace.id, workspace.documents.map((document, i) => ({ documentId: document.id, file: needed(files[i]) })));
    return { workspace, cacheWorkspaceId: workspace.id };
  }
  const cacheWorkspaceId = hostedDocumentCacheId(recoveryOwner, workspaceId);
  const workspace = await ingestHostedDocumentFiles(createWorkspaceRecord(workspaceId, { storageMode: 'hosted-postgres' }), prepared, files, cacheWorkspaceId,
    async next => sanitizeWorkspaceForHostedStorage({ ...next, returnSummary: { ...next.returnSummary, targetTaxYear: year } }));
  return { workspace, cacheWorkspaceId };
}

const fictionalCopyB = (w: Partial<FictionalW2> & Pick<FictionalW2, 'box1' | 'state' | 'box16' | 'box17'>, name: string) => drawOriginalW2({
  employer: 'Synthetic Recovery Employer', ein: '12-3456789', employerAddress: '1 Fictional Payroll Way', street: '1 Fictional Home St',
  cityLine: 'Fictional City', box2: '0.00', box4: '0.00', box6: '0.00', stateId: 'FICTIONAL-ID', ...w }, name);

// (a) From tests/apps/web/pa-private-two-w2-paper.test.ts (preparedTwoW2, mover shape): a NY job ended July 11, the July 15 move
// into Harrisburg, a PA job from July 21. Hand-derived there: PA-40 1a 24000; 24,000 x 3.07% = 736.80 -> 737 on line 12; line 13 737.
const harrisburg = { street: '41 Fictional Market Street', city: 'Harrisburg', state: 'PA', zip: '17101' };
const moverW2s: [FictionalW2, FictionalW2] = [
  { employer: 'Synthetic Keystone Employer', ein: '12-3456789', employerAddress: '100 Payroll Ave, Harrisburg PA 17101', street: harrisburg.street,
    cityLine: 'Harrisburg PA 17101', box1: '24000.00', box2: '1500.00', box4: '1488.00', box6: '348.00', state: 'PA', stateId: '00000001', box16: '24000.00', box17: '736.80' },
  { employer: 'Synthetic Hudson Analytics', ein: '13-0000101', employerAddress: '250 Fictional W 34th St, New York NY 10119', street: harrisburg.street,
    cityLine: 'Harrisburg PA 17101', box1: '15000.00', box2: '900.00', box4: '930.00', box6: '217.50', state: 'NY', stateId: '13000010', box16: '15000.00', box17: '0.00' },
];
const moverPayroll = [
  { paidOn: '2025-12-31', serviceFrom: '2025-07-21', serviceThrough: '2025-12-31', pa: '24000.00', outside: '0' },
  { paidOn: '2025-07-11', serviceFrom: '2025-01-01', serviceThrough: '2025-07-11', pa: '0', outside: '15000.00' },
];

export async function paInboundMoverTwoW2(workspaceId: string, reversed = false, adapter: Adapter = 'self-host') {
  const [first, second] = reversed ? [moverW2s[1], moverW2s[0]] : moverW2s;
  const rows = reversed ? [moverPayroll[1], moverPayroll[0]] : moverPayroll;
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = 'PA';
  const person = needed(state.sectionData['personal-info']);
  Object.assign(person, { addressLine1: harrisburg.street, addressLine2: '', city: harrisburg.city, state: harrisburg.state, zip: harrisburg.zip });
  enterGuidedW2(state, 0, first);
  enterGuidedW2(state, 1, second);
  const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  const { input: fixture, facts, sources } = paMoverNonresidentFixture('inbound', 2025);
  facts.timing.asOfDate = '2026-04-10';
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
      accountName: `${t.firstName} ${t.lastName}`, accountSsn: t.ssn, completeThroughDate: '2026-04-10', taxPaid: '0', incomeTaxWithheld: '0' }] },
  }, paOrdinaryReturnFacts);
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '', paResidencySources, paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
  const originals = await Promise.all([first, second].map((w, i) => drawOriginalW2(w, `Fictional-mover-${i + 1}-2025-W-2.pdf`)));
  const { workspace, cacheWorkspaceId } = await ingestOriginals(workspaceId, 2025, originals, adapter);
  // The private paper drafts select the uploaded Copy B by its local PDF name, which the hosted shell does not keep
  // (see the hosted Copy B test in tests/apps/web/state-cohort-encrypted-recovery.test.ts); hosted keeps the interview only.
  if (adapter === 'hosted') return { workspace, state, originals: originals.map(o => o.contents), cacheWorkspaceId } satisfies SavedCohort;
  const ids = workspace.documents.map(document => document.id);
  const facts1040 = ordinaryW2PaperFacts(2025);
  const pick = (i: 0 | 1) => ({ copyBDelivery: 'uploaded-original' as const, copyBDocumentId: needed(ids[i]), sourceReference: `Fictional Copy B ${i + 1}`,
    employeeFirstName: facts1040.employeeFirstName, employeeMiddleInitial: facts1040.employeeMiddleInitial, employeeLastName: facts1040.employeeLastName,
    employeeSsn: facts1040.employeeSsn, copyBConfirmed: true });
  const firstCopy = await inspectTwoEmployerOriginal(state, workspace, cacheWorkspaceId, pick(0), 0);
  const secondCopy = await inspectTwoEmployerOriginal(state, workspace, cacheWorkspaceId, pick(1), 1);
  state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, { ...facts1040, ...firstCopy, occupation: 'Office clerk', secondW2: secondCopy, twoEmployersConfirmed: true });
  return { workspace, state, originals: originals.map(o => o.contents), cacheWorkspaceId } satisfies SavedCohort;
}

/** The private PA-40 paper inputs for a saved PA return (both the two-W-2 and the 2B refund packets read these). */
export async function paPaperArgs(cohort: { workspace: ReturnWorkspaceRecord; state: GuidedFlowState; cacheWorkspaceId: string }, daytimeTelephone = paperPrint.daytimeTelephone) {
  return { workspace: cohort.workspace, state: cohort.state, cacheWorkspaceId: cohort.cacheWorkspaceId, template: await blankTemplate('pa-40'), observedThrough: '2026-04-10',
    paper: { ...paperPrint, daytimeTelephone, payment: 'none' as const } };
}

// (b) From tests/apps/web/oh-mover-nonresident-packet.test.ts (guidedMover, newYorkNonresident): NY domicile all year, OH row 14,040 / 350.
// Printed there: NY, 14040, .8000, 1497, 1198, 299, 350, 51.
export async function ohioNewYorkNonresident(workspaceId: string, adapter: Adapter = 'self-host') {
  const shape = newYorkNonresident, actual = ohioMoverFixture(shape), taxpayer = actual.taxpayer;
  const state = startCompleteInterview({ filingStatus: 'single', lifeEvents: [], stateCode: 'OH', incomeTypes: ['w2-wages'] });
  const personal = needed(state.sectionData['personal-info']);
  Object.assign(personal, { ...taxpayer.primary, stateResidency: 'nonresident',
    addressLine1: taxpayer.address.street, addressLine2: '', city: taxpayer.address.city, state: taxpayer.address.state, zip: taxpayer.address.zip });
  const entries = actual.w2s.map(w2 => {
    const rows = needed(w2.stateLocalSources).stateRows, first = needed(rows[0]);
    const entry = { ...structuredClone(completeW2Entry), employerName: w2.employer.name, employerEin: w2.employer.ein, accountHolder: 'primary' as const,
      sourceTaxYear: '2025', wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages,
      socialSecurityWithheld: w2.socialSecurityWithheld, medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld,
      stateTaxReporting: rows.length === 1 ? 'single' as const : 'multiple' as const, state: first.state, stateWages: first.wages, stateWithheld: first.withheld,
      localWages: '0', localTaxWithheld: '0', localityName: '', stateLocalSources: needed(w2.stateLocalSources) };
    for (const key of [...W2_SOURCE_BOX12_FIELDS, 'allocatedTips', 'socialSecurityTips', 'box10DependentCareBenefits'] as const) entry[key] = needed(w2[key]);
    return entry;
  });
  state.sectionData['income-w2'] = { entries };
  for (const [index, entry] of entries.entries()) entry.stateLocalSources = confirmGuidedW2StateLocalSources(needed(buildGuidedW2SourceContext(state)), index, entry.stateLocalSources);
  const original = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(original, { ...structuredClone(actual.ohioResidency), taxYear: '2025' }),
    ohioPayments: confirmGuidedOhioPaymentFacts(original, { ...structuredClone(actual.ohioPayments), taxYear: '2025',
      specialFacts: { farmingFishingIncome: 'known_none', militaryDisasterRelief: 'known_none' } }) };
  // A nonresident has no Ohio residence period, so no Ohio header packet (as in the source test).
  const copy = await fictionalCopyB({ box1: shape.wages, state: 'NY', box16: '70200.00', box17: '2600.00' }, 'Fictional-ny-nonresident-2025-W-2.pdf');
  return { ...await ingestOriginals(workspaceId, 2025, [copy], adapter), state, originals: [copy.contents] } satisfies SavedCohort;
}

// (c) tests/fixtures/guided-oh-school-district-complete.ts (guidedSchoolDistrictFixture): Ashland full-year resident, SD 100 by withholding.
export async function ohioSchoolDistrictSD100(workspaceId: string, adapter: Adapter = 'self-host') {
  const { state } = guidedSchoolDistrictFixture('withholding');
  const copy = await fictionalCopyB({ box1: '80000.00', state: 'OH', box16: '80000.00', box17: '0.00' }, 'Fictional-sd100-2025-W-2.pdf');
  return { ...await ingestOriginals(workspaceId, 2025, [copy], adapter), state, originals: [copy.contents] } satisfies SavedCohort;
}

// (d) From tests/apps/web/guided-pa-local-eit.test.ts (cheltenhamDraft): Cheltenham resident, Abington work site.
// Hand-derived there: Box 16 30,000 x 1.5% = 450; Box 19 475; refund 25.
export async function paLocalCheltenham(workspaceId: string, adapter: Adapter = 'self-host') {
  const f = guidedPAW2Complete('PA', { locality: 'ABINGTON TWP', wages: '30000', withheld: '475.00' });
  const draft = emptyGuidedPALocalEITDraft(2025);
  Object.assign(draft, { sourceReference: 'Fictional complete local records', overpaymentDisposition: 'refund', timing: { kind: 'expected', date: '2026-04-15' } });
  draft.residence = { sourceReference: 'Fictional residence calendar', periods: [{ from: '2025-01-01', through: '2025-12-31', psdCode: '460301', municipalityName: 'CHELTENHAM TWP', addressSourceReference: 'Fictional lease' }] };
  draft.income = { sourceReference: 'Fictional income scope', ordinaryW2CompensationOnlyConfirmed: true, noUnreimbursedEmployeeExpensesConfirmed: true,
    noOtherEarnedIncomeConfirmed: true, noNetProfitsOrLossesConfirmed: true, noOutOfStateOrAct172CreditConfirmed: true };
  draft.w2LocalRows = guidedPALocalEITRowsFromW2s(f.input).map(row => ({ ...row, classification: 'act32_eit', workPsdCode: '460101', sourceReference: 'Fictional employer work-site letter' }));
  draft.payments = { sourceReference: 'Fictional collector account', allPaymentsIncludedConfirmed: true, estimatedPayments: [], priorYearCredits: [] };
  needed(f.state.sectionData['state-return']).paLocalEITSources = confirmGuidedPALocalEITSources(f.input, draft);
  const copy = await fictionalCopyB({ box1: '30000.00', state: 'PA', box16: '30000.00', box17: '123.45' }, 'Fictional-cheltenham-2025-W-2.pdf');
  return { ...await ingestOriginals(workspaceId, 2025, [copy], adapter), state: f.state, originals: [copy.contents] } satisfies SavedCohort;
}

// (e) 1B: the PA-40 (spec pair-1b-2025: tax 1842, due 1919) and the Ohio IT 1040 nonresident refund (line 14 60000, refund 2001).
export async function pair1bPennsylvania(workspaceId: string, adapter: Adapter = 'self-host') {
  const copy = await fictionalCopyB({ box1: '60000.25', state: 'OH', box16: '60000.25', box17: '2000.60' }, 'Fictional-1b-pa-2025-W-2.pdf');
  return { ...await ingestOriginals(workspaceId, 2025, [copy], adapter), state: paResidentOhioRefundConfirmedState(), originals: [copy.contents] } satisfies SavedCohort;
}
export async function pair1bOhio(workspaceId: string, adapter: Adapter = 'self-host') {
  const { state } = guidedReciprocalWageFixture();
  const copy = await fictionalCopyB({ box1: '60000.25', state: 'OH', box16: '60000.25', box17: '2000.60' }, 'Fictional-1b-oh-2025-W-2.pdf');
  return { ...await ingestOriginals(workspaceId, 2025, [copy], adapter), state, originals: [copy.contents] } satisfies SavedCohort;
}

/** The SHA-256 the restore must reproduce for each original. */
export const sha = (bytes: Uint8Array) => bytesToHex(sha256(bytes));
