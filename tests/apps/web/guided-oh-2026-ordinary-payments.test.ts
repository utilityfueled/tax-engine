/** Spec: state/oh-2026-actual-balance-payment.yaml, guided-ordinary-payment-admission. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine';
import type { OhioPaymentFacts } from '@/models/ohio-payments';
import {
    buildGuidedOhioPaymentFacts,
    confirmGuidedOhioPaymentFacts,
    emptyOhioPaymentDraft,
    type OhioPaymentDraft,
} from '@/lib/guided-ohio-payment-facts';
import { ohio2026ActualBalanceFixture } from '../../fixtures/oh-2026-actual-balance-payment';
import { ohio2026OrdinaryFixture } from '../../fixtures/oh-2026-ordinary-return';

const residencyCases = [
    ['full_year_resident', '50000', '932', '68', '432', '500'],
    ['part_year_resident', '30000', '559', '441', '59', '500'],
    ['nonresident', '10000', '186', '814', '0', '186'],
] as const;

type Packet = ReturnType<typeof ohio2026OrdinaryFixture>;

function paymentFacts(packet: Packet): OhioPaymentFacts {
    if (!packet.input.ohioPayments) throw new Error('Complete Ohio payment test originals required');
    return packet.input.ohioPayments;
}

function enteredFacts(facts: OhioPaymentFacts): OhioPaymentDraft {
    return {
        ...structuredClone(emptyOhioPaymentDraft),
        ...structuredClone(facts),
        taxYear: '2026',
        sourceFactsConfirmed: null,
        specialFacts: { farmingFishingIncome: 'known_none', militaryDisasterRelief: 'known_none' },
    };
}

function reopenAndCalculate(packet: Packet) {
    const entered = enteredFacts(paymentFacts(packet));
    const confirmed = confirmGuidedOhioPaymentFacts(packet.input, entered);
    const reopened = buildGuidedOhioPaymentFacts(JSON.parse(JSON.stringify(confirmed)), packet.input);
    const result = calculateOhio2026ReturnDraftFromSources({
        taxInput: { ...packet.input, ohioPayments: reopened },
        sources: packet.sources,
    });
    expect(entered.sourceFactsConfirmed).toBeNull();
    expect(result).toMatchObject({ calculationStatus: 'incomplete', filingQualified: false });
    return { reopened, result };
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 3, 15, 12));
});
afterEach(() => vi.useRealTimers());

it.each(residencyCases)('confirms and reopens an actual Ohio payment for %s', (status, _ohioWages, tax, _refund, withholding, due) => {
    const packet = ohio2026ActualBalanceFixture(status, withholding, due);
    const facts = paymentFacts(packet);
    const receipt = facts.remainingTaxPayment;
    if (receipt.status !== 'actual_payment') throw new Error('Actual Ohio balance receipt test original required');
    receipt.date = receipt.original.date = '2027-04-12';
    facts.currentTiming = { kind: 'expected', expectedDate: '2027-04-15', asOfDate: '2027-04-12' };
    vi.setSystemTime(new Date(2027, 3, 12, 12));

    const { reopened, result } = reopenAndCalculate(packet);
    expect(reopened.currentTiming).toEqual(facts.currentTiming);
    expect(reopened.remainingTaxPayment).toEqual(receipt);
    expect(result.incomeTax.toFixed()).toBe(tax);
    expect(result.amountDue.toFixed()).toBe(due);
    expect(result.actualBalancePayment?.actualPaymentDate).toBe('2027-04-12');
    expect(result.actualBalancePayment?.actualBalancePaymentApplied.toFixed()).toBe(due);
    expect(result.actualBalancePayment?.outstandingTaxBalance.toFixed()).toBe('0');
});

it.each(residencyCases)('confirms and reopens withholding-only Ohio coverage for %s', (status, ohioWages, tax, refund) => {
    const packet = ohio2026OrdinaryFixture(status, '50000', ohioWages);
    paymentFacts(packet).currentTiming = { kind: 'filed', filedDate: '2027-04-15', asOfDate: '2027-04-15' };

    const { reopened, result } = reopenAndCalculate(packet);
    expect(reopened.currentTiming).toEqual(paymentFacts(packet).currentTiming);
    expect(reopened.remainingTaxPayment).toEqual(paymentFacts(packet).remainingTaxPayment);
    expect(result.incomeTax.toFixed()).toBe(tax);
    expect(result.withholding.toFixed()).toBe('1000');
    expect(result.refund.toFixed()).toBe(refund);
    expect(result.actualBalancePayment).toBeUndefined();
});

it('holds unobserved or mismatched Ohio receipts and unsupported payment methods', () => {
    const packet = ohio2026ActualBalanceFixture();
    const facts = paymentFacts(packet);
    const receipt = facts.remainingTaxPayment;
    if (receipt.status !== 'actual_payment') throw new Error('Actual Ohio balance receipt test original required');
    const entered = enteredFacts(facts);
    const invalidCases: Array<[string, OhioPaymentDraft, RegExp]> = [
        ['receipt later than the source observation', { ...entered, currentTiming: { kind: 'expected', expectedDate: '2027-04-15', asOfDate: '2027-04-14' } }, /observation|as-of|chronology/i],
        ['receipt later than the local observation', entered, /observation|future/i],
        ['original amount mismatch', { ...entered, remainingTaxPayment: { ...receipt, original: { ...receipt.original, amount: '499.99' } } }, /amount|match/i],
        ['original date mismatch', { ...entered, remainingTaxPayment: { ...receipt, original: { ...receipt.original, date: '2027-04-14' } } }, /date|chronology/i],
        ['original owner mismatch', { ...entered, remainingTaxPayment: { ...receipt, original: { ...receipt.original, accountSsn: '900-70-0999' } } }, /owner|account/i],
        ['expected payment as settlement', { ...entered, remainingTaxPayment: { status: 'expected_payment', sourceReference: receipt.sourceReference, sourceFactsConfirmed: true, date: receipt.date, amountAppliedToTax: receipt.amountAppliedToTax } }, /expected|actual|settle/i],
        ['prior credit', { ...entered, priorCreditCarryforward: { status: 'actual_credit', sourceReference: 'Fictional prior credit', electedAmount: '1', availableForThisReturn: '1', accountHolder: 'primary', accountSsn: receipt.original.accountSsn, appliedToThisReturnConfirmed: true } }, /prior|carry|credit/i],
        ['donation election', { ...entered, balanceFacts: { ...entered.balanceFacts, donations: '1' } }, /balance|donation|election/i],
        ...(['estimated', 'extension'] as const).map((kind): [string, OhioPaymentDraft, RegExp] => [kind, {
            ...entered,
            paymentRows: [{ sourceId: 'Fictional other payment', sourceReference: 'Fictional other payment original', accountHolder: 'primary', taxYear: 2026, returnType: 'it1040', kind, date: receipt.date, amount: '1', appliedToThisReturnConfirmed: true, original: { ...receipt.original, kind, amount: '1' } }],
        }, /estimated|extension|separate|payment method/i]),
    ];

    for (const [label, draft, diagnostic] of invalidCases) {
        const now = label === 'receipt later than the local observation' ? 14 : 15;
        vi.setSystemTime(new Date(2027, 3, now, 12));
        expect.soft(() => confirmGuidedOhioPaymentFacts(packet.input, draft), label).toThrow(diagnostic);
        const saved = JSON.parse(JSON.stringify({ ...draft, sourceFactsConfirmed: true }));
        expect.soft(() => buildGuidedOhioPaymentFacts(saved, packet.input), label).toThrow(diagnostic);
    }

    const aboveLimit = ohio2026ActualBalanceFixture('full_year_resident', '431', '501');
    const confirmed = confirmGuidedOhioPaymentFacts(aboveLimit.input, enteredFacts(paymentFacts(aboveLimit)));
    const reopened = buildGuidedOhioPaymentFacts(JSON.parse(JSON.stringify(confirmed)), aboveLimit.input);
    expect(reopened.remainingTaxPayment).toMatchObject({ status: 'actual_payment', amountAppliedToTax: '501' });
    expect(() => calculateOhio2026ReturnDraftFromSources({
        taxInput: { ...aboveLimit.input, ohioPayments: reopened },
        sources: aboveLimit.sources,
    })).toThrow(/500/);
});
