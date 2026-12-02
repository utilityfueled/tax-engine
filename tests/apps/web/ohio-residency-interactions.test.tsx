// @vitest-environment jsdom
// Spec: spec/state/guided-ohio-residency.yaml
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect } from 'vitest';
import { OhioResidencyDetails } from '@/components/guided-interview/ohio-residency-details';
import { buildGovernmentPaymentSourceRecords } from '@/lib/guided-government-payment-inputs';
import { buildGuidedOhioResidencyFacts, snapshotGuidedOhioOriginals, type OhioResidencyDraft } from '@/lib/guided-ohio-residency-facts';
import { TaxYearInputSchema } from '@/models/inputs';
import { unemploymentSource } from '../../fixtures/guided-government-uc-original';
import { ohio2026OrdinaryFixture } from '../../fixtures/oh-2026-ordinary-return';
import { ohioResidencyFacts, ohioResidencyOwner } from '../../fixtures/oh-residency';
import { simpleW2Fixture } from '../../fixtures/simple-w2';

const federalSourcesAnswer = 'All actual federal income and adjustment sources included';
const noBusinessAnswer = 'Actual sources contain no business income requiring Ohio apportionment';

function fullYearResidencyPanel(year: 2025 | 2026) {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const input = structuredClone(simpleW2Fixture);
    input.taxpayer.taxYear = year;
    input.taxpayer.stateResidency = 'full-year';
    input.w2s[0].taxYear = year;
    const owner = ohioResidencyOwner('primary', 'full_year_resident');
    let saved: OhioResidencyDraft = {
        ...ohioResidencyFacts(), taxYear: String(year), sourceFactsConfirmed: null,
        allFederalSourcesIncludedConfirmed: null, noBusinessIncomeConfirmed: null,
        owners: [{ ...owner, periods: [{ from: `${year}-01-01`, to: `${year}-12-31`, domicileState: 'OH' }] }],
    };
    function Harness({ draft }: { draft: OhioResidencyDraft }) {
        const [data, setData] = useState<OhioResidencyDraft | undefined>(draft);
        return <OhioResidencyDetails data={data} originalInput={input} filingStatus="single" taxYear={year}
            onChange={value => { if (value) saved = value; setData(value); }} />;
    }
    const answer = (label: string) => [...container.querySelectorAll('label')]
        .find(row => row.querySelector('.guided-field-label')?.textContent === label)?.querySelector('select');
    return {
        get saved() { return saved; },
        open: (key: string) => act(async () => root.render(<Harness key={key} draft={JSON.parse(JSON.stringify(saved)) as OhioResidencyDraft} />)),
        close: async () => { await act(async () => root.unmount()); container.remove(); },
        answer,
        choose: async (label: string, value: string) => {
            const field = answer(label);
            if (!field) throw new Error(`Missing Ohio source answer ${label}`);
            await act(async () => { field.value = value; field.dispatchEvent(new Event('change', { bubbles: true })); });
        },
        confirm: async () => {
            const button = [...container.querySelectorAll('button')].find(candidate => candidate.textContent === 'Confirm actual Ohio residency sources');
            expect(button?.disabled).toBe(false);
            await act(async () => button?.click());
            expect(saved.sourceFactsConfirmed).toBe(true);
            return buildGuidedOhioResidencyFacts(saved, input);
        },
    };
}

it('collects explicit full-year Ohio source answers and reopens them in 2026', async () => {
    const panel = fullYearResidencyPanel(2026);
    try {
        await panel.open('initial');
        expect(panel.answer(federalSourcesAnswer)?.value).toBe('');
        expect(panel.answer(noBusinessAnswer)?.value).toBe('');
        await panel.choose(federalSourcesAnswer, 'true');
        await panel.choose(noBusinessAnswer, 'false');
        const known = await panel.confirm();
        expect(known.allFederalSourcesIncludedConfirmed).toBe(true);
        expect(known.noBusinessIncomeConfirmed).toBe(false);
        expect(known.owners[0].amounts).toBeUndefined();

        await panel.open('confirmed');
        expect(panel.answer(federalSourcesAnswer)?.value).toBe('true');
        expect(panel.answer(noBusinessAnswer)?.value).toBe('false');
        await panel.choose(federalSourcesAnswer, '');
        expect(panel.saved.sourceFactsConfirmed).toBeNull();
        expect(panel.saved.allFederalSourcesIncludedConfirmed).toBeNull();
        expect(panel.saved.noBusinessIncomeConfirmed).toBe(false);

        await panel.open('cleared');
        expect(panel.answer(federalSourcesAnswer)?.value).toBe('');
        expect(panel.answer(noBusinessAnswer)?.value).toBe('false');
        expect((await panel.confirm()).allFederalSourcesIncludedConfirmed).toBeUndefined();
        await panel.choose(federalSourcesAnswer, 'true');
        await panel.choose(noBusinessAnswer, 'true');
        expect(await panel.confirm()).toMatchObject({ allFederalSourcesIncludedConfirmed: true, noBusinessIncomeConfirmed: true });
    } finally {
        await panel.close();
    }
});

it('preserves unanswered 2025 full-year facts and reopens explicit source confirmations', async () => {
    const panel = fullYearResidencyPanel(2025);
    try {
        await panel.open('legacy');
        expect(panel.answer(federalSourcesAnswer)?.value).toBe('');
        expect(panel.answer(noBusinessAnswer)?.value).toBe('');
        const facts = await panel.confirm();
        expect(facts.allFederalSourcesIncludedConfirmed).toBeUndefined();
        expect(facts.noBusinessIncomeConfirmed).toBeUndefined();
        expect(facts.owners[0].amounts).toBeUndefined();
        await panel.choose(federalSourcesAnswer, 'true');
        await panel.choose(noBusinessAnswer, 'false');
        expect(await panel.confirm()).toMatchObject({ allFederalSourcesIncludedConfirmed: true, noBusinessIncomeConfirmed: false });
        await panel.open('answered');
        expect(panel.answer(federalSourcesAnswer)?.value).toBe('true');
        expect(panel.answer(noBusinessAnswer)?.value).toBe('false');
        expect((await panel.confirm()).owners[0].amounts).toBeUndefined();
    } finally {
        await panel.close();
    }
});

it('collects actual domicile facts and invalidates confirmation after source edits', async () => {
    (globalThis as {
        IS_REACT_ACT_ENVIRONMENT?: boolean;
    }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let latest: OhioResidencyDraft | undefined;
    function Harness() { const [data, setData] = useState<OhioResidencyDraft>(); return <OhioResidencyDetails data={data} filingStatus="single" taxYear={2025} onChange={value => { latest = value; setData(value); }}/>; }
    const click = async (label: string) => { const b = [...container.querySelectorAll('button')].find(b => b.textContent === label); if (!b)
        throw new Error(`Missing button ${label}`); await act(async () => b.click()); };
    const change = async (label: string, value: string) => { const l = [...container.querySelectorAll('label')].find(l => l.querySelector('.guided-field-label')?.textContent === label); const field = l?.querySelector<HTMLInputElement | HTMLSelectElement>('input,select'); if (!field)
        throw new Error(`Missing control ${label}`); const setter = Object.getOwnPropertyDescriptor(field.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')?.set; if (!setter) throw new Error(`Missing native value setter for ${label}`); await act(async () => { setter.call(field, value); field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }); };
    try {
        await act(async () => root.render(<Harness />));
        await click('Add Ohio residency source facts');
        expect(latest?.taxYear).toBe('');
        expect(latest?.sourceFactsConfirmed).toBeNull();
        await click('Add primary owner domicile source');
        const owner = latest?.owners[0];
        if (!owner) throw new Error('Adding a primary owner requires an actual owner row');
        const period = owner.periods[0];
        if (!period) throw new Error('Adding a primary owner requires a domicile period row');
        expect(owner.status).toBe('');
        expect(period.from).toBe('');
        await change('Ohio residency source year', '2025');
        await change('Ohio residency source reference', 'Actual synthetic domicile records');
        const confirmation = [...container.querySelectorAll('button')].find(button => button.textContent === 'Confirm actual Ohio residency sources');
        expect(confirmation).toBeTruthy();
        expect(confirmation?.disabled).toBe(true);
        expect(latest?.sourceFactsConfirmed).toBeNull();
        await change('Ohio residency source reference', 'Edited actual domicile records');
        expect(latest?.sourceFactsConfirmed).toBeNull();
        await click('Remove Ohio residency source facts');
        expect(latest).toBeUndefined();
    }
    finally {
        await act(async () => root.unmount());
        container.remove();
    }
});

it('collects the four part-year payment facts and clears the view after a same-value replacement statement', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const form = { ...unemploymentSource, compensation: '1000' };
    const original = TaxYearInputSchema.parse({ ...simpleW2Fixture,
        w2s: simpleW2Fixture.w2s.map(wage => ({ ...wage, accountHolder: 'primary', taxYear: 2025 })),
        form1099G: buildGovernmentPaymentSourceRecords([form]) });
    const replacement = TaxYearInputSchema.parse({ ...original,
        form1099G: buildGovernmentPaymentSourceRecords([{ ...form, accountReference: 'Replacement of the same value' }]) });
    const owner = ohioResidencyOwner('primary', 'part_year_resident');
    Object.assign(owner.amounts.wages, { federalAmount: '85000', residentAmount: '30000', nonresidentOhioAmount: '10000' });
    const initial: OhioResidencyDraft = { ...ohioResidencyFacts(), taxYear: '2025', owners: [owner],
        originalFederalSources: snapshotGuidedOhioOriginals(original) };
    let latest: OhioResidencyDraft | undefined = initial;
    function Harness() {
        const [data, setData] = useState<OhioResidencyDraft | undefined>(initial);
        const [input, setInput] = useState(original);
        return <>
            <button type="button" onClick={() => setInput(replacement)}>Replace fixture statement</button>
            <OhioResidencyDetails data={data} originalInput={input} filingStatus="single" taxYear={2025}
                onChange={value => { latest = value; setData(value); }} />
        </>;
    }
    const control = (label: string) => [...container.querySelectorAll('label')]
        .find(row => row.querySelector('.guided-field-label')?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>('input,select');
    const click = async (label: string) => {
        const button = [...container.querySelectorAll('button')].find(candidate => candidate.textContent === label);
        if (!button) throw new Error(`Missing button ${label}`);
        await act(async () => button.click());
    };
    const change = async (label: string, value: string) => {
        const field = control(label);
        if (!field) throw new Error(`Missing control ${label}`);
        const select = field instanceof HTMLSelectElement;
        const setter = Object.getOwnPropertyDescriptor(select ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')?.set;
        if (!setter) throw new Error(`Missing native value setter for ${label}`);
        await act(async () => { setter.call(field, value); field.dispatchEvent(new Event(select ? 'change' : 'input', { bubbles: true })); });
    };
    const reference = 'Unemployment payment record reference';
    const date = 'Unemployment payment or accrual date';
    const amount = 'Actual unemployment payment amount';
    const complete = 'Does this one payment account for all of Form 1099-G Box 1?';
    try {
        await act(async () => root.render(<Harness />));
        expect(container.querySelector('[role="status"]')?.textContent).toContain('need explicit confirmation');
        expect(control('primary Unemployment: Full federal source amount')).toBeUndefined();
        await click('Confirm actual Ohio residency sources');
        expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/complete dated unemployment/i);
        await change(reference, 'Synthetic actual unemployment receipt');
        await change(date, '2025-07-01');
        await change(amount, '1000');
        await change(complete, 'true');
        expect(latest?.unemploymentPaymentSource).toMatchObject({ paidOrAccruedOn: '2025-07-01', amount: '1000', allPaymentsIncludedConfirmed: true });
        await change(date, '2025-07-02');
        expect(latest?.unemploymentPaymentSource?.allPaymentsIncludedConfirmed).toBeNull();
        await change(complete, 'true');
        await click('Confirm actual Ohio residency sources');
        expect(latest?.sourceFactsConfirmed).toBe(true);
        await click('Replace fixture statement');
        expect(container.querySelector('[role="status"]')?.textContent).toContain('need explicit confirmation');
        for (const name of [reference, date, amount, complete]) expect(control(name)?.value).toBe('');
        await change(reference, 'New actual receipt reference');
        expect(latest?.unemploymentPaymentSource).toMatchObject({ sourceReference: 'New actual receipt reference',
            paidOrAccruedOn: '', amount: '', allPaymentsIncludedConfirmed: null });
        await change('primary actual Ohio residency status', 'nonresident');
        for (const name of [reference, date, amount, complete]) expect(control(name)).toBeUndefined();
        expect(latest?.unemploymentPaymentSource).toBeUndefined();
        await change('primary actual Ohio residency status', 'part_year_resident');
        await change(reference, 'Fresh synthetic payment record');
        await click('Remove primary owner domicile source');
        expect(latest?.unemploymentPaymentSource).toBeUndefined();
        await click('Add primary owner domicile source');
        await change('primary actual Ohio residency status', 'part_year_resident');
        for (const name of [reference, date, amount, complete]) expect(control(name)?.value).toBe('');

        await click('Enter multiple unemployment payments');
        expect(control(reference)).toBeUndefined();
        await change('Unemployment payment 1 original reference', 'Synthetic first original');
        await change('Unemployment payment 1 date paid or accrued', '2025-06-30');
        await change('Unemployment payment 1 amount', '400');
        await change('Unemployment payment 2 original reference', 'Synthetic second original');
        await change('Unemployment payment 2 date paid or accrued', '2025-07-01');
        await change('Unemployment payment 2 amount', '600');
        const completeSchedule = 'Do these payments account for all of Form 1099-G Box 1?';
        await change(completeSchedule, 'true');
        expect(latest?.unemploymentPaymentSchedule?.allPaymentsIncludedConfirmed).toBe(true);
        expect(latest?.unemploymentPaymentSchedule?.payments.map(row => row.amount)).toEqual(['400', '600']);
        await change('Unemployment payment 2 date paid or accrued', '2025-07-02');
        expect(latest?.unemploymentPaymentSchedule?.allPaymentsIncludedConfirmed).toBeNull();
        await click('Add unemployment payment');
        expect(control('Unemployment payment 3 original reference')?.value).toBe('');
        await click('Remove unemployment payment 3');
        expect(control('Unemployment payment 3 original reference')).toBeUndefined();
        await change('primary actual Ohio residency status', 'nonresident');
        expect(latest?.unemploymentPaymentSchedule).toBeUndefined();
    }
    finally {
        await act(async () => root.unmount());
        container.remove();
    }
});

it.each([
    ['full_year_resident', 'full-year'], ['part_year_resident', 'part-year'], ['nonresident', 'nonresident'],
] as const)('captures and reopens one 2026 Ohio unemployment receipt for review as %s', async (status, declaration) => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const form = { ...unemploymentSource, compensation: '1000', sourceTaxYear: '2026', sourceFormRevision: '2026-12', familyLeaveBenefits: '0',
        stateTaxReporting: 'single' as const, state: 'OH', statePayerId: 'SYNTHETIC-OH', stateWithheld: '25.25' };
    const original = TaxYearInputSchema.parse({ ...simpleW2Fixture,
        taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026, stateResidency: declaration },
        w2s: simpleW2Fixture.w2s.map(wage => ({ ...wage, accountHolder: 'primary', taxYear: 2026 })),
        form1099G: buildGovernmentPaymentSourceRecords([form]) });
    const owner = ohioResidencyOwner('primary', status);
    owner.periods = owner.periods.map(period => ({ ...period, from: period.from.replace('2025', '2026'), to: period.to.replace('2025', '2026') }));
    Object.assign(owner.amounts.wages, { federalAmount: '85000', residentAmount: status === 'nonresident' ? '0' : '30000', nonresidentOhioAmount: '10000' });
    const initial: OhioResidencyDraft = { ...ohioResidencyFacts(), taxYear: '2026', sourceFactsConfirmed: null, owners: [owner],
        unemploymentPaymentSchedule: { originalStatementFingerprint: 'prior-year-form', allPaymentsIncludedConfirmed: true,
            payments: [{ sourceReference: 'First old payment', paidOrAccruedOn: '2025-06-30', amount: '500' },
                { sourceReference: 'Second old payment', paidOrAccruedOn: '2025-07-01', amount: '500' }] } };
    let saved = initial;
    function Harness({ draft, input = original }: { draft: OhioResidencyDraft; input?: typeof original }) {
        const [data, setData] = useState<OhioResidencyDraft | undefined>(draft);
        return <OhioResidencyDetails data={data} originalInput={input} filingStatus="single" taxYear={2026}
            onChange={value => { if (value) saved = value; setData(value); }} />;
    }
    const control = (label: string) => [...container.querySelectorAll('label')]
        .find(row => row.querySelector('.guided-field-label')?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>('input,select');
    const button = (label: string) => [...container.querySelectorAll('button')].find(candidate => candidate.textContent === label);
    const change = async (label: string, value: string) => {
        const field = control(label);
        if (!field) throw new Error(`Missing Ohio receipt control ${label}`);
        const select = field instanceof HTMLSelectElement;
        const setter = Object.getOwnPropertyDescriptor(select ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')?.set;
        await act(async () => { setter?.call(field, value); field.dispatchEvent(new Event(select ? 'change' : 'input', { bubbles: true })); });
    };
    const fields = [
        ['Unemployment payment record reference', 'Synthetic receipt'],
        ['Unemployment payment or accrual date', '2026-07-01'],
        ['Actual unemployment payment amount', '1000'],
        ['Does this one payment account for all of Form 1099-G Box 1?', 'true'],
    ];
    try {
        await act(async () => root.render(<Harness draft={initial} />));
        expect(control('Unemployment payment 1 original reference')).toBeUndefined();
        expect(control(fields[0][0])).toBeUndefined();
        const remove = [...container.querySelectorAll('button')].find(button => button.textContent === 'Remove saved unemployment payment schedule');
        expect(remove).toBeDefined();
        await act(async () => remove?.click());
        expect(saved.unemploymentPaymentSchedule).toBeUndefined();
        expect(Boolean(button('Enter multiple unemployment payments'))).toBe(status === 'part_year_resident');
        for (const [label, value] of fields) await change(label, value);
        const confirm = [...container.querySelectorAll('button')].find(button => button.textContent === 'Confirm actual Ohio residency sources');
        await act(async () => confirm?.click());
        expect(saved.sourceFactsConfirmed).toBe(true);
        expect(container.querySelector('[role="status"]')?.textContent).toContain('unemployment receipt are confirmed for review');
        await act(async () => root.render(<Harness key="reopened" draft={JSON.parse(JSON.stringify(saved)) as OhioResidencyDraft} />));
        expect(container.querySelector('[role="status"]')?.textContent).toContain('unemployment receipt are confirmed for review');
        for (const [label, value] of fields) expect(control(label)?.value.replaceAll(',', '')).toBe(value);
        if (status === 'part_year_resident') {
            await act(async () => button('Enter multiple unemployment payments')?.click());
            expect(saved.sourceFactsConfirmed).toBeNull();
            expect(saved.unemploymentPaymentSource).toBeUndefined();
            expect(control('Unemployment payment 1 original reference')?.value).toBe('Synthetic receipt');
            await change('Unemployment payment 1 date paid or accrued', '2026-06-30');
            await change('Unemployment payment 1 amount', '600');
            await change('Unemployment payment 2 original reference', 'Synthetic second receipt');
            await change('Unemployment payment 2 date paid or accrued', '2026-07-01');
            await change('Unemployment payment 2 amount', '400');
            await change('Do these payments account for all of Form 1099-G Box 1?', 'true');
            await act(async () => button('Confirm actual Ohio residency sources')?.click());
            expect(saved.sourceFactsConfirmed).toBe(true);
            await act(async () => root.render(<Harness key="reopened-schedule" draft={JSON.parse(JSON.stringify(saved)) as OhioResidencyDraft} />));
            expect(container.querySelector('[role="status"]')?.textContent).toContain('unemployment payments are confirmed for review');
            expect(control('Unemployment payment 1 amount')?.value).toBe('600');
            expect(control('Unemployment payment 2 amount')?.value).toBe('400');
        }
        const unsupported = TaxYearInputSchema.parse({ ...original, form1099G: buildGovernmentPaymentSourceRecords([{ ...form, state: 'PA' }]) });
        await act(async () => root.render(<Harness key="unsupported" draft={initial} input={unsupported} />));
        expect(container.textContent).toMatch(/requires a supported current 2026 Form 1099-G/i);
        expect(control('primary Unemployment: Full federal source amount')).toBeUndefined();
    } finally {
        await act(async () => root.unmount());
        container.remove();
    }
});

// Spec: state/oh-2026-return-draft.yaml#primary-residency-declaration.
it('shows a retained Ohio residency conflict until the current declaration is reconciled and reconfirmed', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const { ohioResidency, ohioPayments: _payments, ...federal } = ohio2026OrdinaryFixture().input;
    if (!ohioResidency) throw new Error('The fixture requires Ohio domicile records');
    const conflicting = { ...federal, taxpayer: { ...federal.taxpayer, stateResidency: 'nonresident' as const } };
    const corrected = { ...conflicting, taxpayer: { ...conflicting.taxpayer, stateResidency: 'full-year' as const } };
    const earlier = { ...federal, taxpayer: { ...federal.taxpayer, taxYear: 2025 } };
    const retained: OhioResidencyDraft = {
        ...structuredClone(ohioResidency), taxYear: '2026',
        originalFederalSources: snapshotGuidedOhioOriginals(conflicting),
    };
    let latest: OhioResidencyDraft | undefined;
    function Harness() {
        const [data, setData] = useState<OhioResidencyDraft | undefined>(retained);
        const [input, setInput] = useState<typeof federal | null>(null);
        return <>
            <button type="button" onClick={() => setInput(earlier)}>Load earlier return</button>
            <button type="button" onClick={() => setInput(conflicting)}>Reopen current return</button>
            <button type="button" onClick={() => setInput(corrected)}>Correct personal residency declaration</button>
            <OhioResidencyDetails data={data} originalInput={input} filingStatus="single" taxYear={2026}
                onChange={value => { latest = value; setData(value); }} />
        </>;
    }
    const click = async (label: string) => {
        const button = [...container.querySelectorAll('button')].find(candidate => candidate.textContent === label);
        if (!button) throw new Error(`Missing button ${label}`);
        await act(async () => button.click());
    };
    const status = () => container.querySelector('[role="status"]')?.textContent;
    const alert = () => container.querySelector('[role="alert"]')?.textContent;
    try {
        await act(async () => root.render(<Harness />));
        expect.soft(status()).toContain('need explicit confirmation');
        expect.soft(alert()).toMatch(/current 2026 return/);
        await click('Load earlier return');
        expect.soft(status()).toContain('need explicit confirmation');
        expect.soft(alert()).toMatch(/current 2026 return/);
        await click('Reopen current return');
        expect.soft(status()).toContain('need explicit confirmation');
        expect.soft(alert()).toMatch(/declared Ohio residency conflicts with the primary taxpayer's confirmed domicile records/);
        expect(latest).toBeUndefined();
        expect(retained.sourceFactsConfirmed).toBe(true);
        await click('Confirm actual Ohio residency sources');
        expect(latest).toBeUndefined();

        await click('Correct personal residency declaration');
        expect.soft(status()).toContain('need explicit confirmation');
        expect.soft(alert()).toMatch(/missing or stale; explicitly reconfirm/);
        expect(latest).toBeUndefined();
        await click('Confirm actual Ohio residency sources');
        expect(latest?.originalFederalSources).toEqual(snapshotGuidedOhioOriginals(corrected));
        expect(retained.originalFederalSources).toEqual(snapshotGuidedOhioOriginals(conflicting));
        expect(status()).toContain('explicitly confirmed');
        expect(alert()).toBeUndefined();
    }
    finally {
        await act(async () => root.unmount());
        container.remove();
    }
});
