// Specs: state/oh-2026-school-native.yaml and state/oh-2026-school-sources.yaml.
import { expect, it, vi } from 'vitest';
import { initialFlowState, saveGuidedFlowState, loadGuidedFlowState, getGuidedFlowStorageKey, updateSectionData, emptyPersonalInfo } from '@/lib/guided-interview-flow';
import { ensureWorkspace } from '@/lib/workspace-storage';
import { exportWorkspaceRecovery, importWorkspaceRecovery, type RecoveryDocumentStore } from '@/lib/workspace-recovery';
import { confirmGuidedOhioPaymentFacts } from '@/lib/guided-ohio-payment-facts';
import { captureGuidedOhio2026SchoolOriginals, confirmGuidedOhio2026SchoolSource, buildGuidedOhio2026SchoolSource, ohio2026SchoolActualValues, confirmGuidedOhio2026SchoolSettlement, buildGuidedOhio2026SchoolSettlement, confirmGuidedOhio2026TraditionalSchoolLevy, buildGuidedOhio2026TraditionalSchoolLevy } from '@/lib/guided-ohio-2026-school-sources';
import { ohio2026NativeOriginalFixture, enteredOhio2026SchoolDraft, enteredOhio2026SchoolSettlement, ohio2026SchoolStatePaymentDraft } from '../../fixtures/guided-oh-2026-school-native';
import { ohioTraditionalSchoolGuidedFixture } from '../../fixtures/oh-2026-school-native-browser';
function storage(): Storage { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), key: n => [...m.keys()][n] ?? null, get length() { return m.size; } }; }
function setup() { const f = ohio2026NativeOriginalFixture(), d = confirmGuidedOhio2026SchoolSource(f.baseInput, captureGuidedOhio2026SchoolOriginals(f.baseInput, enteredOhio2026SchoolDraft())); const state = { ...structuredClone(initialFlowState), taxYear: 2026, sectionData: { 'state-return': { stateEstimatedPayments: [], additionalStateWithholding: '', ohio2026SchoolSources: d } } }; return { f, d, state }; }
it('roundtrips entered school originals without converting unknown facts into zero', async () => { const { f, d, state } = setup(); d.sourceFactsConfirmed = null; const amounts = d.residency.owners[0].amounts; if (!amounts)
    throw Error('Actual category originals required'); amounts.wages.nonresidentOhioAmount = ''; d.employmentOriginals[0].serviceRows[0].wages = '1,0'; const before = structuredClone(d), local = storage(); ensureWorkspace(local, 'school-native'); saveGuidedFlowState(local, 'school-native', state); expect(loadGuidedFlowState(local, 'school-native')?.sectionData['state-return']?.ohio2026SchoolSources).toEqual(before); expect(() => buildGuidedOhio2026SchoolSource(f.baseInput, before)).toThrow(); const documents: RecoveryDocumentStore = { read: async () => null, write: async () => { }, remove: async () => { } }; const archive = await exportWorkspaceRecovery(local, 'school-native', 'fictional-school-recovery-password', { documents }); expect(await archive.text()).not.toContain(d.sourceReference); const restored = await importWorkspaceRecovery(local, archive, 'fictional-school-recovery-password', { documents }); expect(local.getItem(getGuidedFlowStorageKey(restored.workspaceId))).toBe(local.getItem(getGuidedFlowStorageKey('school-native'))); expect(loadGuidedFlowState(local, restored.workspaceId)?.sectionData['state-return']?.ohio2026SchoolSources).toEqual(before); expect(d).toEqual(before); });
it('revokes parent and source changes while preserving retained originals', () => { const { state, d } = setup(); const same = updateSectionData(state, 'state-return', structuredClone(state.sectionData['state-return'])); expect(same.sectionData['state-return']?.ohio2026SchoolSources?.sourceFactsConfirmed).toBe(true); const changed = structuredClone(state.sectionData['state-return']); changed.ohio2026SchoolSources.residence.finder.sourceReference += ' replacement'; const next = updateSectionData(state, 'state-return', changed); expect(next.sectionData['state-return']?.ohio2026SchoolSources?.sourceFactsConfirmed).toBeNull(); expect(next.sectionData['state-return']?.ohio2026SchoolSources?.originalTaxInput).toEqual(d.originalTaxInput); const dependent = updateSectionData(state, 'state-return', { ...state.sectionData['state-return'], additionalStateWithholding: '0' }); expect(dependent.sectionData['state-return']?.ohio2026SchoolSources?.sourceFactsConfirmed).toBeNull(); const parent = updateSectionData(state, 'personal-info', { ...emptyPersonalInfo, firstName: 'Replacement' }); expect(parent.sectionData['state-return']?.ohio2026SchoolSources?.sourceFactsConfirmed).toBeNull(); expect(parent.sectionData['state-return']?.ohio2026SchoolSources?.originalTaxInput).toEqual(d.originalTaxInput); });
it('legacy saved state acquires no new2026 school facts or confirmation', () => { const local = storage(); saveGuidedFlowState(local, 'legacy', initialFlowState); expect(loadGuidedFlowState(local, 'legacy')?.sectionData['state-return']?.ohio2026SchoolSources).toBeUndefined(); });

it('reopens only current and observed Ohio traditional levy originals', ({ onTestFinished }) => {
    onTestFinished(() => vi.useRealTimers());
    vi.setSystemTime(new Date(2027, 0, 5, 12));
    const { state, original, draft } = ohioTraditionalSchoolGuidedFixture();
    const annual = { coverageReference: 'Fictional actual annual school levy record', fullYearConfirmed: true, wholeDollarsConfirmed: true };
    const entered = captureGuidedOhio2026SchoolOriginals(original, { ...draft, traditionalLevy: annual });
    const confirm = (value = entered, date = '2027-01-05') => confirmGuidedOhio2026TraditionalSchoolLevy(original, value, date);
    const build = (value: typeof entered, date = '2027-01-05') => buildGuidedOhio2026TraditionalSchoolLevy(original, value, date);
    expect(() => confirm(entered, '2026-12-30')).toThrow(/payroll/i);
    const futureFinder = structuredClone(entered);
    futureFinder.residence.finder.lookupDate = '2027-01-06';
    expect(() => confirm(futureFinder)).toThrow(/Finder/i);
    for (const traditionalLevy of [{ ...annual, coverageReference: '' }, { ...annual, fullYearConfirmed: null }, { ...annual, wholeDollarsConfirmed: false }]) {
        expect(() => confirm({ ...entered, traditionalLevy })).toThrow();
    }
    const admitted = confirm();
    expect(() => buildGuidedOhio2026SchoolSource(original, admitted, '2027-01-05')).toThrow(/earned/i);
    const stateReturn = { additionalStateWithholding: '', stateEstimatedPayments: [], ohio2026SchoolSources: entered };
    const editing = updateSectionData(state, 'state-return', stateReturn);
    const current = updateSectionData(editing, 'state-return', { ...stateReturn, ohio2026SchoolSources: admitted });
    const withPayments = updateSectionData(current, 'state-return', { ...stateReturn, ohio2026SchoolSources: admitted,
        ohioPayments: ohio2026SchoolStatePaymentDraft(original, '2027-01-05') });
    expect(withPayments.sectionData['state-return']?.ohio2026SchoolSources?.sourceFactsConfirmed).toBe(true);
    const local = storage();
    expect(saveGuidedFlowState(local, 'traditional-school', withPayments)).toBe(true);
    const reopened = loadGuidedFlowState(local, 'traditional-school')?.sectionData['state-return'];
    expect(reopened?.ohioPayments?.sourceReference).toBeTruthy();
    expect(reopened?.ohioPayments?.currentTiming.asOfDate).toBe('2027-01-05');
    const saved = reopened?.ohio2026SchoolSources;
    if (!saved?.traditionalLevy) throw Error('Fictional traditional levy originals must be retained');
    expect(JSON.stringify(saved)).toBe(JSON.stringify(admitted));
    const preview = build(saved);
    expect(preview).toMatchObject({ districtCode: '0909', rate: '0.0100', modifiedAdjustedGrossIncome: '50000', exemptions: '2150',
        taxableIncome: '47850', reportedTaxBeforeCredits: '479' });
    expect(JSON.stringify(preview)).not.toContain(annual.coverageReference);
    expect(JSON.stringify(preview)).not.toContain(original.taxpayer.primary.ssn);
    expect(() => build(saved, '2027-01-04')).toThrow(/confirmation date/i);
    expect(() => build({ ...saved, sourceFactsConfirmedOn: undefined })).toThrow(/confirmation/i);
    expect(() => build({ ...saved, sourceFactsConfirmedOn: '2027-01-04' })).toThrow(/confirmation/i);
    expect(() => build({ ...saved, traditionalLevy: { ...annual, coverageReference: 'Replacement with same amounts' } })).toThrow(/confirmation/i);

    const earned = setup();
    const earnedPaymentEdit = updateSectionData(earned.state, 'state-return', { ...earned.state.sectionData['state-return'],
        ohioPayments: ohio2026SchoolStatePaymentDraft(earned.f.baseInput, '2027-01-05') });
    expect(earnedPaymentEdit.sectionData['state-return']?.ohio2026SchoolSources?.sourceFactsConfirmed).toBeNull();
});

it('reopens bound school settlement and holds edited saved originals without discarding source review', () => {
    vi.setSystemTime(new Date(2027, 2, 1, 12));
    try {
        const { f, d, state } = setup();
        const ohioPayments = ohio2026SchoolStatePaymentDraft(f.baseInput);
        const ohio2026SchoolSources = confirmGuidedOhio2026SchoolSettlement(f.baseInput, { ...d, settlement: enteredOhio2026SchoolSettlement() }, ohioPayments);
        const assembled = { ...state, sectionData: { 'state-return': { ...state.sectionData['state-return'], ohioPayments, ohio2026SchoolSources } } };
        const local = storage();
        expect(saveGuidedFlowState(local, 'school-settlement', assembled)).toBe(true);
        const reopened = loadGuidedFlowState(local, 'school-settlement')?.sectionData['state-return'];
        const savedSchool = reopened?.ohio2026SchoolSources;
        if (!savedSchool?.settlement) throw Error('Bound saved school settlement required');
        expect(savedSchool).toEqual(ohio2026SchoolSources);
        const result = buildGuidedOhio2026SchoolSettlement(f.baseInput, savedSchool, reopened?.ohioPayments);
        expect(result).toEqual({ state: { asOfDate: '2027-03-01', incomeTax: '932', withholding: '1000', refund: '68' },
            school: { asOfDate: '2027-03-01', incomeTax: '625', withholding: '625', refund: '0' } });
        expect(JSON.stringify(result)).not.toContain(f.baseInput.taxpayer.primary.ssn);

        const changedRawState = { ...ohioPayments, remainingTaxPayment: { ...ohioPayments.remainingTaxPayment, amountAppliedToTax: '1.23' } };
        const changedReceiptState = { ...ohioPayments, remainingTaxPayment: { ...ohioPayments.remainingTaxPayment, original: { confirmationNumber: 'FICTIONAL-IT1040-RECEIPT' } } };
        for (const contradictoryState of [changedRawState, changedReceiptState]) {
            // The ordinary payment editor can still confirm the active no-payment branch.
            const confirmedState = confirmGuidedOhioPaymentFacts(f.baseInput, contradictoryState);
            expect(() => confirmGuidedOhio2026SchoolSettlement(f.baseInput, savedSchool, confirmedState)).toThrow(/retained IT 1040 balance payment/);
            expect(() => buildGuidedOhio2026SchoolSettlement(f.baseInput, savedSchool, confirmedState)).toThrow(/retained IT 1040 balance payment/);
        }
        const knownZero = { ...ohioPayments, remainingTaxPayment: { ...ohioPayments.remainingTaxPayment, amountAppliedToTax: '0.00' } };
        expect(() => buildGuidedOhio2026SchoolSettlement(f.baseInput, savedSchool, knownZero)).toThrow(/originals changed/);
        const confirmedZero = confirmGuidedOhio2026SchoolSettlement(f.baseInput, savedSchool, knownZero);
        expect(buildGuidedOhio2026SchoolSettlement(f.baseInput, confirmedZero, knownZero)).toEqual(result);
        savedSchool.settlement.accountReference = 'Changed same-cash private account';
        expect(() => buildGuidedOhio2026SchoolSettlement(f.baseInput, savedSchool, reopened?.ohioPayments)).toThrow(/originals changed/);
        expect(buildGuidedOhio2026SchoolSource(f.baseInput, savedSchool).taxLiability).toBeNull();
    } finally {
        vi.useRealTimers();
    }
});

it('rejects an unobserved Finder lookup on confirmation and saved replay', () => {
    const { f, d, state } = setup();
    const entered = enteredOhio2026SchoolDraft();
    entered.residence.finder.lookupDate = '2027-03-02';
    const captured = captureGuidedOhio2026SchoolOriginals(f.baseInput, entered);
    const unobserved = /Finder lookup date.*observation date/i;
    expect.soft(() => confirmGuidedOhio2026SchoolSource(f.baseInput, captured, '2027-03-01')).toThrow(unobserved);

    // Older versions persisted a matching source snapshot even before the lookup date.
    d.residence.finder.lookupDate = entered.residence.finder.lookupDate;
    delete d.sourceFactsConfirmedOn;
    d.confirmedSourceFacts = ohio2026SchoolActualValues(d) as Record<string, unknown>;
    const local = storage();
    expect(saveGuidedFlowState(local, 'school-native', state)).toBe(true);
    const reopened = loadGuidedFlowState(local, 'school-native')?.sectionData['state-return']?.ohio2026SchoolSources;
    expect.soft(() => buildGuidedOhio2026SchoolSource(f.baseInput, reopened, '2027-03-01')).toThrow(unobserved);
    expect.soft(() => buildGuidedOhio2026SchoolSource(f.baseInput, { ...d, sourceFactsConfirmedOn: '2027-03-01' }, '2027-03-03')).toThrow(unobserved);
});

it('replays a valid later-calendar Finder lookup without inventing legacy confirmation dates', () => {
    const { f, state } = setup();
    const entered = enteredOhio2026SchoolDraft();
    entered.residence.finder.lookupDate = '2027-03-01';
    const observedOn = '2027-03-01';
    const captured = captureGuidedOhio2026SchoolOriginals(f.baseInput, entered);
    const confirmed = confirmGuidedOhio2026SchoolSource(f.baseInput, captured, observedOn);
    expect.soft(confirmed.sourceFactsConfirmedOn).toBe(observedOn);
    expect.soft(() => buildGuidedOhio2026SchoolSource(f.baseInput, { ...confirmed, sourceFactsConfirmedOn: '2027-02-30' }, observedOn)).toThrow(/confirmation date/i);
    expect.soft(() => buildGuidedOhio2026SchoolSource(f.baseInput, { ...confirmed, sourceFactsConfirmedOn: '2027-03-02' }, observedOn)).toThrow(/confirmation date/i);

    const local = storage();
    state.sectionData['state-return'].ohio2026SchoolSources = confirmed;
    expect(saveGuidedFlowState(local, 'school-native', state)).toBe(true);
    const saved = loadGuidedFlowState(local, 'school-native')?.sectionData['state-return']?.ohio2026SchoolSources;
    expect(saved?.sourceFactsConfirmedOn).toBe(observedOn);
    expect(buildGuidedOhio2026SchoolSource(f.baseInput, saved, '2027-03-02').schoolWithholding).toBe('625.25');

    const { sourceFactsConfirmedOn: _confirmationDate, ...legacy } = confirmed;
    state.sectionData['state-return'].ohio2026SchoolSources = legacy;
    expect(saveGuidedFlowState(local, 'school-native', state)).toBe(true);
    const reopened = loadGuidedFlowState(local, 'school-native')?.sectionData['state-return']?.ohio2026SchoolSources;
    expect(buildGuidedOhio2026SchoolSource(f.baseInput, reopened, observedOn)).toMatchObject({ schoolWithholding: '625.25', filingQualified: false });
    expect(reopened).not.toHaveProperty('sourceFactsConfirmedOn');
});

it.each(['part-year', 'nonresident'] as const)('rejects a %s declaration when confirming or replaying full-year Ohio earned-school originals', stateResidency => {
    const { f, d, state } = setup();
    f.baseInput.taxpayer.stateResidency = stateResidency;
    const captured = captureGuidedOhio2026SchoolOriginals(f.baseInput, d);
    const conflict = /declared status conflicts with actual full-year residency/;
    expect.soft(() => confirmGuidedOhio2026SchoolSource(f.baseInput, captured)).toThrow(conflict);

    // Earlier versions could confirm and store this contradiction with matching snapshots.
    state.sectionData['state-return'].ohio2026SchoolSources = {
        ...captured,
        sourceFactsConfirmed: true,
        originalTaxInput: {
            ...f.baseInput,
            ohioResidency: { ...f.residency, originalFederalSources: captured.originalFederalSources },
        },
    };
    const local = storage();
    expect(saveGuidedFlowState(local, 'school-native', state)).toBe(true);
    const reopened = loadGuidedFlowState(local, 'school-native')?.sectionData['state-return']?.ohio2026SchoolSources;
    expect(reopened?.sourceFactsConfirmed).toBe(true);
    expect(() => buildGuidedOhio2026SchoolSource(f.baseInput, reopened)).toThrow(conflict);
});

it.each(['full-year', undefined] as const)('preserves documentary confirmation for the %s declaration', stateResidency => {
    const { f, state } = setup();
    f.baseInput.taxpayer.stateResidency = stateResidency;
    const captured = captureGuidedOhio2026SchoolOriginals(f.baseInput, enteredOhio2026SchoolDraft());
    state.sectionData['state-return'].ohio2026SchoolSources = confirmGuidedOhio2026SchoolSource(f.baseInput, captured);
    const local = storage();
    expect(saveGuidedFlowState(local, 'school-native', state)).toBe(true);
    const reopened = loadGuidedFlowState(local, 'school-native')?.sectionData['state-return']?.ohio2026SchoolSources;
    expect(buildGuidedOhio2026SchoolSource(f.baseInput, reopened)).toMatchObject({
        districtCode: '0302',
        residentCompensation: '50000',
        schoolWithholding: '625.25',
        taxLiability: null,
        filingQualified: false,
        calculationStatus: 'source-only-incomplete',
    });
});
