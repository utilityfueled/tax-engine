/** Spec: state/oh-2026-school-native.yaml, school-wage-and-bank-observation. */
import { describe, expect, it } from 'vitest';
import { calculateOhio2026SchoolBankObservation } from '@/engine/state/oh-2026-school-source.js';
import { ohio2026SchoolFixture, rebindOhio2026School } from '../../fixtures/ohio-2026-school.js';

function required<T>(value: T | undefined) {
    if (value === undefined) throw new Error('Expected a complete fictional source.');
    return value;
}

function example(traditional = true, wages = '35000', interest = '1500.01') {
    const p = ohio2026SchoolFixture(wages, '400');
    const { input, sources } = p;
    delete input.ohioPayments;
    const code = traditional ? '0909' : '2301';
    const name = traditional ? 'Talawanda CSD' : 'Amanda-Clearcreek LSD';
    const through = '2026-11-30';
    sources.residence.through = through;
    sources.residence.districtCode = code;
    Object.assign(sources.residence.finder, { districtCode: code, districtName: name, rate: traditional ? '0.0100' : '0.0200', taxBase: traditional ? 'traditional' : 'earned' });
    required(required(sources.w2Sources[0]).localRows[0]).districtCode = code;
    const w = required(input.w2s[0]);
    w.localityName = code;
    required(required(w.stateLocalSources).localRows[0]).localityName = code;
    const owner = required(required(input.ohioResidency).owners[0]);
    required(owner.periods[0]).to = through;
    Object.assign(required(owner.amounts).interestDividends, { federalAmount: interest, residentAmount: interest });
    Object.assign(required(required(sources.employmentOriginals[0]).serviceRows[0]), { to: through, paymentDate: through });
    rebindOhio2026School(p);
    const bank = { statementReference: 'Fixture YTD statement', bankName: 'Fixture Savings', accountReference: 'Deposit 001', recipientName: 'Private Employee',
        from: '2026-01-01', through, interest, ordinaryDomesticConfirmed: true, noMoreIncomeOrChangesExpected: true };
    return { input, sources, bank };
}

describe('2026 Ohio wage and savings preparation', () => {
    it('reconciles the Ohio wage and savings observation to the correct district base', () => {
        for (const traditional of [true, false]) {
            const { input, sources, bank } = example(traditional);
            const restored = JSON.parse(JSON.stringify({ input, sources, bank }));
            for (const record of [{ input, sources, bank }, restored]) {
                expect(calculateOhio2026SchoolBankObservation(record.input, record.sources, record.bank, '2026-12-03')).toMatchObject({
                    through: '2026-11-30', wages: '35000', interest: '1500.01', combinedIncome: '36500', exemptions: '2400', stateTaxBeforeCredits: '553',
                    schoolTaxableIncome: traditional ? '34100' : '35000', schoolTaxBeforeCredits: traditional ? '341' : '700', filingQualified: false,
                });
            }
        }
    });

    it('uses the separate federal income lines at the Ohio exemption boundary', () => {
        const p = example(true, '38500.49', '1500.49');
        expect(calculateOhio2026SchoolBankObservation(p.input, p.sources, p.bank, '2026-12-03')).toMatchObject({
            wages: '38500.49', interest: '1500.49', combinedIncome: '40000',
            exemptions: '2400', schoolTaxableIncome: '37600', schoolTaxBeforeCredits: '376',
        });
    });

    it('retains paid income without estimating annual taxes when more income is expected', () => {
        const p = example();
        const open = calculateOhio2026SchoolBankObservation(p.input, p.sources, { ...p.bank, noMoreIncomeOrChangesExpected: false }, '2026-12-03');
        expect(open).toMatchObject({ wages: '35000', interest: '1500.01', schoolWithholding: '400', combinedIncome: '36500',
            exemptions: null, schoolTaxableIncome: null, schoolTaxBeforeCredits: null, stateTaxBeforeCredits: null, filingQualified: false });
    });

    it('admits an actual year-end savings statement only after the coverage period has ended', () => {
        const p = example();
        const last = '2026-12-31';
        p.bank.through = p.sources.residence.through = last;
        required(required(required(p.input.ohioResidency).owners[0]).periods[0]).to = last;
        Object.assign(required(required(p.sources.employmentOriginals[0]).serviceRows[0]), { to: last, paymentDate: last });
        rebindOhio2026School(p);
        expect(() => calculateOhio2026SchoolBankObservation(p.input, p.sources, p.bank, '2026-12-03')).toThrow();
        expect(calculateOhio2026SchoolBankObservation(p.input, p.sources, p.bank, '2027-01-02')).toMatchObject({ through: last, schoolTaxBeforeCredits: '341', filingQualified: false });
    });

    it('holds incomplete, conflicting and future evidence without inventing an annual settlement', () => {
        const { input, sources, bank } = example();
        for (const changed of [{ through: '2026-12-04' }, { from: '2026-01-02' }, { recipientName: 'Other Person' }, { interest: '1500' },
            { interest: '' }, { ordinaryDomesticConfirmed: false }, { noMoreIncomeOrChangesExpected: null }, { accountReference: '' }]) {
            expect(() => calculateOhio2026SchoolBankObservation(input, sources, { ...bank, ...changed }, '2026-12-03')).toThrow();
        }
        required(required(sources.employmentOriginals[0]).serviceRows[0]).paymentDate = '2026-12-02';
        expect(() => calculateOhio2026SchoolBankObservation(input, sources, bank, '2026-12-03')).toThrow();
    });
});
