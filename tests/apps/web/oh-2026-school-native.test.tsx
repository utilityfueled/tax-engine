// @vitest-environment jsdom
import React from 'react';
import { expect, it, vi } from 'vitest';
import { SectionStateReturn } from '@/components/guided-interview/section-state-return';
import { mountGuidedPanel } from './guided-panel-dom';
import { ohio2026NativeOriginalFixture } from '../../fixtures/guided-oh-2026-school-native';
it('offers a separate2026 source entry through the actual state section', async () => {
    const f = ohio2026NativeOriginalFixture();
    const panel = await mountGuidedPanel(<SectionStateReturn stateCode="OH" taxYear={2026} filingStatus="single" originalInput={f.baseInput} data={undefined} guidedPreview={null} onDataChange={() => { }}/>);
    try {
        expect(panel.container.textContent).toContain('2026 earned school source projection');
        expect([...panel.container.querySelectorAll('button')].some(b => b.textContent === 'Add actual2026 earned-school originals')).toBe(true);
    }
    finally {
        await panel.dispose();
    }
});
it('discloses unknown2026 school settlement before any confirmation', async () => {
    const f = ohio2026NativeOriginalFixture();
    const panel = await mountGuidedPanel(<SectionStateReturn stateCode="OH" taxYear={2026} filingStatus="single" originalInput={f.baseInput} data={undefined} guidedPreview={null} onDataChange={() => { }}/>);
    try {
        expect(panel.container.textContent).toContain('School liability, payments, refund, penalty and interest remain unknown');
    }
    finally {
        await panel.dispose();
    }
});
import { useState } from 'react';
import { act } from 'react';
import { Ohio2026SchoolSourceDetails } from '@/components/guided-interview/ohio-2026-school-source-details';
import { captureGuidedOhio2026SchoolOriginals, confirmGuidedOhio2026SchoolSource, buildGuidedOhio2026SchoolSource, type Ohio2026SchoolDraft } from '@/lib/guided-ohio-2026-school-sources';
import { enteredOhio2026SchoolDraft, ohio2026SchoolStatePaymentDraft } from '../../fixtures/guided-oh-2026-school-native';
import { ohioSchoolBrowserAnswers, ohioSchoolBrowserFixture, ohioTraditionalSchoolGuidedFixture } from '../../fixtures/oh-2026-school-native-browser';
import { emptyStateReturnData, evaluateGuidedRenderState, updateSectionData } from '@/lib/guided-interview-flow';
it('opens and confirms the Ohio traditional levy from the guided state section', async () => {
    vi.setSystemTime(new Date(2027, 0, 5, 12));
    const { state, original, draft } = ohioTraditionalSchoolGuidedFixture();
    let latest = state;
    function Panel() {
        const [flow, set] = useState(state);
        const { originalInput } = evaluateGuidedRenderState(flow);
        return <SectionStateReturn stateCode="OH" taxYear={2026} filingStatus="single" originalInput={originalInput}
            data={flow.sectionData['state-return']} guidedPreview={null} onDataChange={data => {
                latest = updateSectionData(flow, 'state-return', data);
                set(latest);
            }}/>;
    }
    const panel = await mountGuidedPanel(<Panel />);
    try {
        await panel.click('Add 2026 traditional school originals');
        expect(panel.control('2026 Finder tax base').value).toBe('');
        expect(panel.control('2026 annual school levy record reference').value).toBe('');
        for (const label of ['Capture current2026 school owner home and canonical originals', 'Add actual primary domicile record',
            'Add actual2026 employer source', 'Add actual2026 payroll 1', 'Add actual2026 local W2 coverage']) await panel.click(label);
        await panel.change('2026 local W2 1 current original', '0');
        await panel.click('Add actual2026 printed local row 1');
        const { residence } = draft;
        const answers = new Map(ohioSchoolBrowserAnswers());
        answers.set('2026 residence district code', residence.districtCode);
        answers.set('2026 local W2 1 row 1 district code', residence.districtCode);
        for (const [label, value] of [['code', residence.finder.districtCode], ['name', residence.finder.districtName],
            ['tax base', residence.finder.taxBase], ['decimal rate', residence.finder.rate]]) {
            answers.set(label === 'code' || label === 'name' ? `2026 Finder district ${label}` : `2026 Finder ${label}`, value);
        }
        for (const [label, value] of answers) await panel.change(label, value);
        const confirm = 'Confirm 2026 traditional levy sources';
        const preview = () => panel.container.querySelector('[aria-label="2026 traditional school levy amounts"]')?.textContent;
        await panel.click(confirm);
        expect(panel.container.querySelector('[role="alert"]')).not.toBeNull();
        expect(preview()).toBeUndefined();
        await panel.change('2026 annual school levy record reference', 'Private district annual original');
        await panel.change('Actual records confirm the district levy applied all year', 'true');
        await panel.change('Actual traditional school whole-dollar election confirmed', 'true');
        expect(preview()).toBeUndefined();
        await panel.click(confirm);
        expect(panel.container.querySelector('[role="alert"]')).toBeNull();
        expect(preview()).toContain('0909 Talawanda CSD');
        expect(preview()).toContain('Taxable school income $47850');
        expect(preview()).toContain('School district levy before credits $479');
        expect(preview()).not.toContain('Private district annual original');
        expect(panel.container.textContent).not.toContain('Add 2026 school settlement originals');
        await panel.change('2026 annual school levy record reference', 'Private replacement with same amount');
        expect(preview()).toBeUndefined();
        await panel.click(confirm);
        expect(preview()).toContain('School district levy before credits $479');

        const current = latest.sectionData['state-return'];
        if (!current?.ohio2026SchoolSources) throw Error('Fictional confirmed sources required');
        async function renderSaved(stateReturn: typeof current) {
            const saved = { ...latest, sectionData: { ...latest.sectionData, 'state-return': stateReturn } };
            const { originalInput } = evaluateGuidedRenderState(saved);
            await panel.render(<SectionStateReturn stateCode="OH" taxYear={2026} filingStatus="single" originalInput={originalInput}
                data={stateReturn} guidedPreview={null} onDataChange={() => {}}/>);
        }
        await renderSaved({ ...current, ohioPayments: ohio2026SchoolStatePaymentDraft(original) });
        expect(preview()).toContain('School district levy before credits $479');
        const ohioResidency = structuredClone(draft.residency);
        ohioResidency.owners[0].status = 'nonresident';
        await renderSaved({ ...current, ohioResidency });
        expect(preview()).toBeUndefined();
        expect(panel.container.textContent).toContain('Reconcile the other saved Ohio source method');
    } finally {
        await panel.dispose();
        vi.useRealTimers();
    }
});
it('replays the guided earned-school settlement only from current confirmed originals', async () => {
    vi.setSystemTime(new Date(2027, 2, 1, 12));
    const { state, original } = ohioSchoolBrowserFixture();
    const school = confirmGuidedOhio2026SchoolSource(original, captureGuidedOhio2026SchoolOriginals(original, enteredOhio2026SchoolDraft()));
    const ohioPayments = ohio2026SchoolStatePaymentDraft(original);
    ohioPayments.currentTiming.asOfDate = '2027-02-28';
    state.sectionData['state-return'] = { ...emptyStateReturnData, ohio2026SchoolSources: school, ohioPayments };
    function Panel() {
        const [flow, set] = useState(state);
        const { originalInput } = evaluateGuidedRenderState(flow);
        return <SectionStateReturn stateCode="OH" taxYear={2026} filingStatus="single" originalInput={originalInput}
            data={flow.sectionData['state-return']} guidedPreview={null} onDataChange={data => set(updateSectionData(flow, 'state-return', data))}/>;
    }
    const panel = await mountGuidedPanel(<Panel />);
    try {
        await panel.click('Add 2026 school settlement originals');
        expect(panel.control('2026 SD 100 estimated payments credited').value).toBe('');
        expect(panel.container.textContent).toContain('Current2026 source facts validated');
        for (const [label, value] of [
            ['2026 school settlement review reference', 'fictional draft scope'],
            ['Actual records show no qualifying EIC children', 'true'],
            ['Actual records show no other Ohio credit sources', 'true'],
            ['No tax was paid to another state on Ohio resident income', 'true'],
            ['Actual records show no other Ohio payments or refundable credits', 'true'],
            ['2026 SD 100 payment review reference', 'fictional withholding-only review'],
            ['Complete SD 100 payment history confirms withholding only, no prior school return or credit, no balance payment, and a regular original return without extensions', 'true'],
            ['2026 SD 100 account reference', 'fictional separate account'],
            ['2026 SD 100 account name', 'Private Employee'], ['2026 SD 100 account SSN', original.taxpayer.primary.ssn],
            ['SD 100 actual account tax year', '2026'], ['2026 SD 100 account district code', '0302'],
            ['2026 SD 100 account observation date', '2027-03-01'], ['Actual SD 100 account record is complete', 'true'],
            ['2026 SD 100 estimated payments credited', '0'], ['2026 SD 100 prior credit applied', '0'],
            ['2026 SD 100 balance payment credited', '0'], ['2026 SD 100 no prior return record reference', 'fictional prior account status'],
            ['2026 SD 100 no prior credit record reference', 'fictional prior credit record'], ['2026 SD 100 no balance payment record reference', 'fictional balance record'],
            ['2026 SD 100 filing status', 'expected'], ['2026 SD 100 planned or actual filing date', '2027-04-15'],
            ['2026 SD 100 refund election reference', 'fictional refund election'], ['2026 SD 100 refund applied to next year', '0'],
            ['Actual SD 100 whole-dollar reporting election confirmed', 'true'],
        ]) await panel.change(label, value);
        await panel.click('Confirm 2026 school settlement originals');
        expect(panel.container.querySelector('[role="alert"]')?.textContent).toBeUndefined();
        const draft = () => panel.container.querySelector('[aria-label="Ohio state and school draft amounts"]')?.textContent;
        expect(draft()).toContain('Ohio account observed 2027-02-28');
        expect(draft()).toContain('School account observed 2027-03-01');
        expect(draft()).toContain('Ohio income tax $932. Withholding $1000. Calculated refund $68');
        expect(draft()).toContain('School district tax $625. Withholding $625. Calculated refund $0');
        expect(draft()).not.toContain(original.taxpayer.primary.ssn);
        expect(panel.container.textContent).not.toContain('Liability unknown');
        await panel.change('2026 SD 100 account reference', 'fictional same-cash replacement account');
        expect(draft()).toBeUndefined();
        expect(panel.container.textContent).toContain('Current2026 source facts validated');
        await panel.click('Confirm 2026 school settlement originals');
        expect(draft()).toContain('School district tax $625');
    } finally {
        await panel.dispose();
        vi.useRealTimers();
    }
});
it('retains a no-op and revokes same-cash provenance without recapturing originals', async () => {
    const f = ohio2026NativeOriginalFixture();
    const original = confirmGuidedOhio2026SchoolSource(f.baseInput, captureGuidedOhio2026SchoolOriginals(f.baseInput, enteredOhio2026SchoolDraft()));
    let latest = original, writes = 0;
    function Panel() { const [draft, set] = useState(original); return <Ohio2026SchoolSourceDetails originalInput={f.baseInput} data={draft} onChange={d => { writes++; latest = d; set(d); }}/>; }
    const panel = await mountGuidedPanel(<Panel />);
    try {
        expect(panel.container.textContent).toContain('Current2026 source facts validated');
        const cash = panel.control('2026 payroll 1.1 wages');
        await act(async () => { cash.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
        expect(writes).toBe(0);
        expect(latest.sourceFactsConfirmed).toBe(true);
        await panel.change('2026 payroll 1.1 reference', original.employmentOriginals[0].serviceRows[0].sourceReference + ' replacement');
        expect(writes).toBe(1);
        expect(latest.sourceFactsConfirmed).toBeNull();
        expect(latest.originalTaxInput).toEqual(original.originalTaxInput);
        expect(latest.confirmedSourceFacts).toEqual(original.confirmedSourceFacts);
        expect(panel.container.textContent).not.toContain('Current2026 source facts validated');
        await panel.click('Confirm actual2026 earned-school sources after the last edit');
        expect(latest.sourceFactsConfirmed).toBe(true);
        expect(buildGuidedOhio2026SchoolSource(f.baseInput, latest).schoolWithholding).toBe('625.25');

        await panel.change('2026 Finder lookup date', '2099-01-01');
        const writesBeforeConfirmation = writes;
        await panel.click('Confirm actual2026 earned-school sources after the last edit');
        expect(writes).toBe(writesBeforeConfirmation);
        expect(latest.sourceFactsConfirmed).toBeNull();
        expect(panel.container.querySelector('[role="alert"]')?.textContent).toMatch(/Finder lookup date.*observation date/i);
        await panel.change('2026 Finder lookup date', original.residence.finder.lookupDate);
        await panel.click('Confirm actual2026 earned-school sources after the last edit');
        expect(latest.sourceFactsConfirmed).toBe(true);

        await panel.change('2026 capitalGains nonresidentOhioAmount', '');
        expect(latest.residency.owners[0].amounts?.capitalGains.nonresidentOhioAmount).toBe('');
        await panel.click('Confirm actual2026 earned-school sources after the last edit');
        expect(latest.sourceFactsConfirmed).toBeNull();
        expect(panel.container.querySelector('[role="alert"]')).not.toBeNull();
    }
    finally {
        await panel.dispose();
    }
});
it('collects actual source primitives visibly before explicit current capture', async () => {
    const f = ohio2026NativeOriginalFixture();
    let latest: Ohio2026SchoolDraft | undefined;
    function Panel() { const [d, set] = useState<Ohio2026SchoolDraft>(); return <Ohio2026SchoolSourceDetails originalInput={f.baseInput} data={d} onChange={n => { latest = n; set(n); }}/>; }
    const p = await mountGuidedPanel(<Panel />);
    try {
        await p.click('Add actual2026 earned-school originals');
        expect(latest?.originalFederalSources).toBeUndefined();
        await p.change('2026 school actual source year', '2026');
        await p.change('2026 school source reference', 'fictional-native-explicit-school');
        await p.change('2026 school actual owner', 'primary');
        await p.click('Add actual primary domicile record');
        expect(latest?.residency.owners[0].amounts?.wages.federalAmount).toBe('');
        for (const cat of ['wages', 'capitalGains', 'rentsRoyalties', 'gambling', 'interestDividends', 'pensions', 'unemployment', 'otherIncome', 'federalAdjustments']) {
            for (const field of ['federalAmount', 'residentAmount', 'nonresidentOhioAmount'])
                await p.change(`2026 ${cat} ${field}`, cat === 'wages' && field !== 'nonresidentOhioAmount' ? '50000' : '0');
            await p.change(`2026 ${cat} source reference`, 'fictional-native-category-' + cat);
        }
        await p.click('Add actual2026 employer source');
        await p.change('2026 employer 1 current W2', '0');
        await p.change('2026 employer 1 original name', f.baseInput.w2s[0].employer.name);
        await p.change('2026 employer 1 original EIN', f.baseInput.w2s[0].employer.ein);
        await p.click('Add actual2026 payroll 1');
        for (const [label, value] of [['original ID', 'fictional-payroll-id'], ['reference', 'fictional-payroll-reference'], ['begins', '2026-01-01'], ['ends', '2026-12-31'], ['paid on', '2026-12-31'], ['service state', 'OH'], ['wages', '50000']])
            await p.change(`2026 payroll 1.1 ${label}`, value);
        expect(latest?.employmentOriginals[0].serviceRows[0]).toMatchObject({ wages: '50000', sourceId: 'fictional-payroll-id', from: '2026-01-01' });
        await p.click('Capture current2026 school owner home and canonical originals');
        expect(latest?.originalFederalSources).toEqual(f.baseInput);
        expect(latest?.sourceFactsConfirmed).toBeNull();
        expect(latest?.taxYear).toBe('2026');
        expect(latest?.residence.finder.taxYear).toBe('');
        await p.click('Confirm actual2026 earned-school sources after the last edit');
        expect(latest?.sourceFactsConfirmed).toBeNull();
        expect(latest?.originalTaxInput).toBeUndefined();
        const expected = enteredOhio2026SchoolDraft();
        for (const [label, value] of [
            ['2026 school residence reference', expected.residence.sourceReference], ['2026 school residence begins', expected.residence.from], ['2026 school residence ends', expected.residence.through], ['2026 residence district code', expected.residence.districtCode],
            ['2026 Finder reference', expected.residence.finder.sourceReference], ['2026 Finder actual year', '2026'], ['2026 Finder lookup date', expected.residence.finder.lookupDate], ['2026 Finder district code', expected.residence.finder.districtCode], ['2026 Finder district name', expected.residence.finder.districtName], ['2026 Finder tax base', 'earned'], ['2026 Finder decimal rate', expected.residence.finder.rate], ['2026 actual Finder address and year matched', 'true'],
            ['2026 domicile actual year', '2026'], ['2026 domicile source reference', expected.residency.sourceReference], ['2026 domicile originals reviewed', 'true'], ['2026 all federal source originals included', 'true'], ['2026 actual records contain no business income', 'true'], ['2026 actual taxing-school residence', 'actual_district_sources_required'], ['2026 actual state adjustment inventory is empty', 'true'], ['2026 domicile owner 1 reference', expected.residency.owners[0].sourceReference], ['2026 domicile owner 1 status', 'full_year_resident'], ['2026 domicile owner 1 period 1 begins', '2026-01-01'], ['2026 domicile owner 1 period 1 ends', '2026-12-31'], ['2026 domicile owner 1 period 1 state', 'OH'],
            ['2026 all income originals included', 'true'], ['2026 no other income or adjustments', 'true'], ['2026 no self-employment', 'true'], ['2026 no special compensation', 'true'], ['2026 employer 1 source reference', expected.employmentOriginals[0].sourceReference], ['2026 employer 1 actual year', '2026'], ['2026 employer 1 owner', 'primary'], ['2026 employer 1 actual entity', 'c_corporation'], ['2026 employer 1 ordinary compensation', 'true'], ['2026 employer 1 all periods included', 'true']
        ])
            await p.change(label, value);
        for (const key of ['street', 'city', 'state', 'zip'] as const)
            await p.change(`2026 Finder original address ${key}`, expected.residence.finder.originalAddress[key]);
        await p.click('Add actual2026 local W2 coverage');
        await p.change('2026 local W2 1 current original', '0');
        await p.change('2026 local W2 1 reference', expected.w2Sources[0].sourceReference);
        await p.change('2026 local W2 1 actual Box14', 'none');
        await p.click('Add actual2026 printed local row 1');
        for (const [label, value] of [['printed position', '1'], ['reference', expected.w2Sources[0].localRows[0].sourceReference], ['classification', 'school_district'], ['district code', '0302']])
            await p.change(`2026 local W2 1 row 1 ${label}`, value);
        await p.click('Confirm actual2026 earned-school sources after the last edit');
        expect(p.container.querySelector('[role="alert"]')?.textContent).toBeUndefined();
        expect(latest?.sourceFactsConfirmed).toBe(true);
        if (!latest)
            throw Error('Entered records required');
        expect(buildGuidedOhio2026SchoolSource(f.baseInput, latest)).toMatchObject({ residentCompensation: '50000', schoolWithholding: '625.25', taxLiability: null, filingQualified: false });
    }
    finally {
        await p.dispose();
    }
});
