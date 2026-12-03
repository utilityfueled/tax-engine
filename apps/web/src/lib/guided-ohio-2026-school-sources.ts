/** Spec: state/oh-2026-school-native.yaml. Guided source and nonfiling draft reviews. */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { TaxYearInput } from '@/models/inputs';
import { OhioResidencyFactsSchema } from '@/models/ohio-residency';
import { Ohio2026SchoolSourcesSchema } from '@/models/ohio-2026-school-sources';
import { calculateOhio2026SchoolBankObservation, calculateOhio2026SchoolSource, readOhio2026SchoolSource } from '@/engine/state/oh-2026-school-source';
import { calculateOhio2026ReturnDraftFromSources, calculateOhio2026TraditionalSchoolDraft } from '@/engine/state/oh-engine';
import { currentLocalCivilDate, isActualDate } from '@/utils/civil-date';
import { buildGuidedOhioPaymentFacts, conflictsWithNoStateBalancePayment, type OhioPaymentDraft } from './guided-ohio-payment-facts';
import { emptyOhioResidencyDraft, type OhioResidencyDraft } from './guided-ohio-residency-facts';
type Answer = boolean | null;
interface Address {
    street: string;
    apt?: string;
    city: string;
    state: string;
    zip: string;
}
interface Person {
    firstName: string;
    lastName: string;
    ssn: string;
    dateOfBirth: string;
}
export interface Ohio2026SchoolEmploymentDraft {
    w2Index: number | null;
    sourceReference: string;
    sourceTaxYear: string;
    accountHolder: string;
    employerTin: string;
    employerName: string;
    entityType: string;
    ordinaryEmployeeCompensationConfirmed: Answer;
    allServiceAndPaymentPeriodsIncludedConfirmed: Answer;
    serviceRows: Array<{
        sourceId: string;
        sourceReference: string;
        from: string;
        to: string;
        paymentDate: string;
        serviceState: string;
        wages: string;
    }>;
}
export interface Ohio2026SchoolSavingsDraft {
    statementReference: string;
    bankName: string;
    accountReference: string;
    recipientName: string;
    from: string;
    through: string;
    interest: string;
    ordinaryDomesticConfirmed: Answer;
    noMoreIncomeOrChangesExpected: Answer;
}
export function emptyOhio2026SchoolSavings(): Ohio2026SchoolSavingsDraft {
    return { statementReference: '', bankName: '', accountReference: '', recipientName: '', from: '', through: '',
        interest: '', ordinaryDomesticConfirmed: null, noMoreIncomeOrChangesExpected: null };
}
export interface Ohio2026SchoolDraft {
    bankObservation?: Ohio2026SchoolSavingsDraft;
    settlement?: Ohio2026SchoolSettlementDraft;
    traditionalLevy?: { coverageReference: string; fullYearConfirmed: Answer; wholeDollarsConfirmed: Answer };
    taxYear: string;
    sourceReference: string;
    sourceFactsConfirmed: Answer;
    sourceFactsConfirmedOn?: string;
    originalFederalSources?: Record<string, unknown>;
    originalTaxInput?: Record<string, unknown>;
    confirmedSourceFacts?: Record<string, unknown>;
    owner: {
        accountHolder: string;
        originalTaxpayer: Person;
    };
    residence: {
        sourceReference: string;
        originalAddress: Address;
        from: string;
        through: string;
        districtCode: string;
        finder: {
            sourceReference: string;
            taxYear: string;
            lookupDate: string;
            originalAddress: Address;
            districtCode: string;
            districtName: string;
            taxBase: string;
            rate: string;
            officialResultMatchedConfirmed: Answer;
        };
    };
    residency: OhioResidencyDraft;
    noStateAdjustmentsConfirmed: Answer;
    income: {
        allIncomeOriginalsIncludedConfirmed: Answer;
        noOtherIncomeOrAdjustmentsConfirmed: Answer;
        noSelfEmploymentConfirmed: Answer;
        noSpecialCompensationConfirmed: Answer;
    };
    employmentOriginals: Ohio2026SchoolEmploymentDraft[];
    w2Sources: Array<{
        w2Index: number | null;
        sourceReference: string;
        box14SchoolDistrictReporting: string;
        localRows: Array<{
            printedRow: number | null;
            sourceReference: string;
            classification: string;
            districtCode: string;
        }>;
    }>;
}
export interface Ohio2026SchoolSettlementDraft {
    sourceReference: string;
    noQualifyingEitcChildrenConfirmed: Answer;
    noOtherOhioCreditSourcesConfirmed: Answer;
    noOtherStateTaxOnOhioResidentIncomeConfirmed: Answer;
    noOtherPaymentOrRefundableCreditSourcesConfirmed: Answer;
    paymentReference: string;
    withholdingOnlyConfirmed: Answer;
    accountReference: string;
    accountName: string;
    accountSsn: string;
    taxYear: string;
    districtCode: string;
    asOfDate: string;
    completeAccountConfirmed: Answer;
    estimatedPaymentsCredited: string;
    priorCreditApplied: string;
    balancePaymentCredited: string;
    noPriorReturnReference: string;
    noPriorCreditReference: string;
    noRemainingPaymentReference: string;
    filingKind: '' | 'expected' | 'filed';
    filingDate: string;
    refundReference: string;
    outgoingCarryforward: string;
    wholeDollarsConfirmed: Answer;
    confirmation?: string;
}
export function emptyOhio2026SchoolSettlement(): Ohio2026SchoolSettlementDraft {
    return {
        sourceReference: '', noQualifyingEitcChildrenConfirmed: null, noOtherOhioCreditSourcesConfirmed: null,
        noOtherStateTaxOnOhioResidentIncomeConfirmed: null, noOtherPaymentOrRefundableCreditSourcesConfirmed: null,
        paymentReference: '', withholdingOnlyConfirmed: null,
        accountReference: '', accountName: '', accountSsn: '', taxYear: '', districtCode: '', asOfDate: '',
        completeAccountConfirmed: null, estimatedPaymentsCredited: '', priorCreditApplied: '', balancePaymentCredited: '',
        noPriorReturnReference: '', noPriorCreditReference: '', noRemainingPaymentReference: '',
        filingKind: '', filingDate: '', refundReference: '', outgoingCarryforward: '', wholeDollarsConfirmed: null,
    };
}
const address = (): Address => ({ street: '', city: '', state: '', zip: '' });
export function emptyOhio2026SchoolDraft(): Ohio2026SchoolDraft { return { taxYear: '', sourceReference: '', sourceFactsConfirmed: null, owner: { accountHolder: '', originalTaxpayer: { firstName: '', lastName: '', ssn: '', dateOfBirth: '' } }, residence: { sourceReference: '', originalAddress: address(), from: '', through: '', districtCode: '', finder: { sourceReference: '', taxYear: '', lookupDate: '', originalAddress: address(), districtCode: '', districtName: '', taxBase: '', rate: '', officialResultMatchedConfirmed: null } }, residency: structuredClone(emptyOhioResidencyDraft), noStateAdjustmentsConfirmed: null, income: { allIncomeOriginalsIncludedConfirmed: null, noOtherIncomeOrAdjustmentsConfirmed: null, noSelfEmploymentConfirmed: null, noSpecialCompensationConfirmed: null }, employmentOriginals: [], w2Sources: [] }; }
export function emptyOhio2026SchoolEmployment(): Ohio2026SchoolEmploymentDraft { return { w2Index: null, sourceReference: '', sourceTaxYear: '', accountHolder: '', employerTin: '', employerName: '', entityType: '', ordinaryEmployeeCompensationConfirmed: null, allServiceAndPaymentPeriodsIncludedConfirmed: null, serviceRows: [] }; }
export function emptyOhio2026SchoolPayroll(): Ohio2026SchoolEmploymentDraft['serviceRows'][number] { return { sourceId: '', sourceReference: '', from: '', to: '', paymentDate: '', serviceState: '', wages: '' }; }
function fail(message: string): never { throw Error(`Ohio2026 school native sources: ${message}`); }
function stable(v: unknown): unknown {
    if (Array.isArray(v))
        return v.map(stable);
    if (v && typeof v === 'object')
        return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, stable(x)]));
    return v;
}
const same = (a: unknown, b: unknown) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
const year = (v: string) => /^\d{4}$/.test(v) ? Number(v) : v;
/** Exact primitive normalization only; malformed/unknown values are retained for rejection. */
export function normalizeOhio2026SchoolCash(v: string): string { return /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(v.trim()) ? v.trim().replaceAll(',', '') : v; }
function baseOnly(input: TaxYearInput): void {
    if (input.taxpayer.taxYear !== 2026)
        fail('actual selected2026 originals required');
    for (const key of ['ohioResidency', 'ohioPayments', 'ohioSchoolDistrict', 'ohioReturnHeaderSources'] as const)
        if (input[key] !== undefined)
            fail(`retained canonical ${key} requires explicit reconciliation; it has not been overwritten`);
}
/** An explicit capture can update private input, owner and home originals, never money/Finder/payroll. */
export function captureGuidedOhio2026SchoolOriginals(input: TaxYearInput, draft: Ohio2026SchoolDraft): Ohio2026SchoolDraft {
    baseOnly(input);
    const next = structuredClone(draft);
    const { scheduleBPartThree: _scheduleB, ...stateInput } = input;
    next.originalFederalSources = structuredClone(stateInput);
    next.owner.originalTaxpayer = structuredClone(input.taxpayer.primary);
    next.residence.originalAddress = structuredClone(input.taxpayer.address);
    next.sourceFactsConfirmed = null;
    if (next.settlement) delete next.settlement.confirmation;
    return next;
}
function canonical(input: TaxYearInput, draft: Ohio2026SchoolDraft): TaxYearInput {
    baseOnly(input);
    const { scheduleBPartThree: _scheduleB, ...stateInput } = input;
    if (!draft.originalFederalSources || !same(draft.originalFederalSources, stateInput))
        fail('captured canonical originals missing or stale; explicitly capture current records');
    if (draft.residency.originalFederalSources !== undefined && !same(draft.residency.originalFederalSources, draft.originalFederalSources))
        fail('retained residency snapshot conflicts with captured originals; reconcile it explicitly');
    if (draft.noStateAdjustmentsConfirmed !== true)
        fail('actual known empty state-adjustment inventory required');
    const residency = OhioResidencyFactsSchema.parse({ ...structuredClone(draft.residency), taxYear: year(draft.residency.taxYear), originalFederalSources: draft.originalFederalSources });
    return { ...stateInput, ohioResidency: residency };
}
function packet(d: Ohio2026SchoolDraft) {
    const { residency: _residency, noStateAdjustmentsConfirmed: _adjustments, originalFederalSources: _base, confirmedSourceFacts: _sourceProof, sourceFactsConfirmedOn: _confirmationDate, settlement: _settlement, traditionalLevy: _traditionalLevy, bankObservation: _observation, ...s } = structuredClone(d);
    return Ohio2026SchoolSourcesSchema.parse({ ...s, taxYear: year(d.taxYear), residence: { ...s.residence, finder: { ...s.residence.finder, taxYear: year(s.residence.finder.taxYear) } }, employmentOriginals: s.employmentOriginals.map(e => ({ ...e, sourceTaxYear: year(e.sourceTaxYear), serviceRows: e.serviceRows.map(row => ({ ...row, wages: normalizeOhio2026SchoolCash(row.wages) })) })) });
}
/** Replay existing proof without refreshing either captured snapshot or its confirmation. */
function currentSchoolSources(input: TaxYearInput, draft: Ohio2026SchoolDraft | undefined, observedOn: string) {
    if (!draft || draft.sourceFactsConfirmed !== true)
        fail('explicit source confirmation required after the last edit');
    if (!draft.confirmedSourceFacts || !same(draft.confirmedSourceFacts, schoolConfirmationValues(draft)))
        fail('source confirmation is stale; explicitly reconfirm current entered originals');
    const confirmedOn = draft.sourceFactsConfirmedOn;
    if (!isActualDate(observedOn) || (confirmedOn !== undefined && (!isActualDate(confirmedOn) || confirmedOn > observedOn)))
        fail('actual confirmation date must be valid and no later than the observation date');
    return { current: canonical(input, draft), sources: packet(draft), confirmedOn };
}
function currentSchoolProof(input: TaxYearInput, draft: Ohio2026SchoolDraft | undefined, observedOn: string) {
    const { current, sources, confirmedOn } = currentSchoolSources(input, draft, observedOn);
    if (draft?.bankObservation) fail('Reconcile the dated savings statement before using the annual wage-only method.');
    const context = calculateOhio2026SchoolSource(current, sources, confirmedOn ?? observedOn);
    return { current, sources, projection: readOhio2026SchoolSource(context, current, sources) };
}
export function buildGuidedOhio2026SchoolSource(input: TaxYearInput, draft: Ohio2026SchoolDraft | undefined, observedOn = currentLocalCivilDate()) {
    return currentSchoolProof(input, draft, observedOn).projection;
}
/** Final confirmation is separate from capture; complete actual originals must pass the existing API. */
export function confirmGuidedOhio2026SchoolSource(input: TaxYearInput, draft: Ohio2026SchoolDraft, observedOn = currentLocalCivilDate()): Ohio2026SchoolDraft {
    const next = schoolDraftForConfirmation(input, draft, observedOn);
    if (draft.sourceFactsConfirmed !== true && next.settlement) delete next.settlement.confirmation;
    buildGuidedOhio2026SchoolSource(input, next, observedOn);
    return next;
}
function schoolDraftForConfirmation(input: TaxYearInput, draft: Ohio2026SchoolDraft, observedOn: string) {
    const next = { ...structuredClone(draft), sourceFactsConfirmed: true, sourceFactsConfirmedOn: observedOn,
        originalTaxInput: structuredClone(canonical(input, draft)) };
    return { ...next, confirmedSourceFacts: structuredClone(schoolConfirmationValues(next)) };
}
function schoolConfirmationValues(draft: Ohio2026SchoolDraft): Record<string, unknown> {
    const actual = ohio2026SchoolActualValues(draft);
    if (draft.bankObservation) return { ...actual, savingsConfirmedOn: draft.sourceFactsConfirmedOn };
    return draft.traditionalLevy && draft.residence.finder.taxBase === 'traditional'
        ? { ...actual, traditionalLevyConfirmedOn: draft.sourceFactsConfirmedOn }
        : { ...actual };
}
export function ohio2026SchoolActualValues(draft: Ohio2026SchoolDraft | undefined) {
    if (!draft)
        return undefined;
    const { sourceFactsConfirmed: _confirmed, sourceFactsConfirmedOn: _confirmationDate, originalFederalSources: _base, originalTaxInput: _complete, confirmedSourceFacts: _sourceProof, settlement: _settlement, ...actual } = draft;
    return actual;
}

export function buildGuidedOhio2026SchoolBankObservation(input: TaxYearInput, draft: Ohio2026SchoolDraft, observedOn = currentLocalCivilDate()) {
    const { current, sources, confirmedOn } = currentSchoolSources(input, draft, observedOn);
    if (!confirmedOn || !draft.bankObservation || draft.settlement || draft.traditionalLevy)
        fail('Use the dated savings review separately from annual school records.');
    return calculateOhio2026SchoolBankObservation(current, sources, draft.bankObservation, confirmedOn);
}

export function confirmGuidedOhio2026SchoolBankObservation(input: TaxYearInput, draft: Ohio2026SchoolDraft, observedOn = currentLocalCivilDate()) {
    const next = schoolDraftForConfirmation(input, draft, observedOn);
    buildGuidedOhio2026SchoolBankObservation(input, next, observedOn);
    return next;
}

export function confirmGuidedOhio2026TraditionalSchoolLevy(input: TaxYearInput, draft: Ohio2026SchoolDraft, observedOn = currentLocalCivilDate()): Ohio2026SchoolDraft {
    const next = schoolDraftForConfirmation(input, draft, observedOn);
    if (next.settlement) delete next.settlement.confirmation;
    buildGuidedOhio2026TraditionalSchoolLevy(input, next, observedOn);
    return next;
}

export function buildGuidedOhio2026TraditionalSchoolLevy(input: TaxYearInput, draft: Ohio2026SchoolDraft, observedOn = currentLocalCivilDate()) {
    const { current, sources, confirmedOn } = currentSchoolSources(input, draft, observedOn);
    if (draft.bankObservation) fail('Reconcile the dated savings statement before using the annual wage-only method.');
    const levy = draft.traditionalLevy;
    if (sources.residence.finder.taxBase !== 'traditional' || typeof levy?.coverageReference !== 'string' || !levy.coverageReference.trim()
        || levy.fullYearConfirmed !== true || levy.wholeDollarsConfirmed !== true)
        fail('Enter the traditional Finder basis and annual levy record, then confirm full-year coverage and the whole-dollar election.');
    if (!confirmedOn) fail('Actual dated traditional levy confirmation is required.');
    if (sources.residence.finder.lookupDate > confirmedOn)
        fail('The actual Finder lookup must be on or before the confirmation date.');
    if (sources.employmentOriginals.some(e => e.serviceRows.some(row => row.paymentDate > confirmedOn)))
        fail('Confirm the traditional levy on or after all actual payroll payments.');
    const result = calculateOhio2026TraditionalSchoolDraft(current, {
        methodId: 'oh-2026-traditional-school-employee-levy-draft-v1', schoolSources: sources,
        levyCoverageSourceReference: levy.coverageReference, levyInEffectAllYearConfirmed: levy.fullYearConfirmed,
        roundingElection: 'whole_dollars', roundingElectionConfirmed: levy.wholeDollarsConfirmed,
    });
    return { districtCode: result.districtCode, districtName: sources.residence.finder.districtName, rate: sources.residence.finder.rate,
        modifiedAdjustedGrossIncome: result.modifiedAdjustedGrossIncome.toFixed(), exemptions: result.exemptions.toFixed(),
        taxableIncome: result.taxableIncome.toFixed(), reportedTaxBeforeCredits: result.reportedTaxBeforeCredits.toFixed() };
}

function isExplicitZero(value: unknown): boolean {
    return typeof value === 'string' && /^0+(?:\.0{1,2})?$/.test(normalizeOhio2026SchoolCash(value));
}

function prepareSchoolSettlement(input: TaxYearInput, draft: Ohio2026SchoolDraft | undefined, statePayments: OhioPaymentDraft | undefined) {
    const settlement = draft?.settlement;
    if (!settlement || !draft) fail('Enter the separate SD 100 settlement originals.');
    const today = currentLocalCivilDate();
    const { confirmation: _confirmation, ...actual } = settlement;
    if (!isActualDate(actual.asOfDate) || actual.asOfDate < '2027-01-01' || actual.asOfDate > today)
        fail('The SD 100 observation must be on or after January 1, 2027 and on or before the current local day.');
    const school = currentSchoolProof(input, draft, today);
    const confirmedOn = draft.sourceFactsConfirmedOn;
    if (!confirmedOn || school.sources.employmentOriginals.some(employer => employer.serviceRows.some(row => row.paymentDate > confirmedOn)))
        fail('Reconfirm the school source after all actual payroll payments.');
    if (actual.noQualifyingEitcChildrenConfirmed !== true || actual.noOtherOhioCreditSourcesConfirmed !== true
        || actual.noOtherStateTaxOnOhioResidentIncomeConfirmed !== true || actual.noOtherPaymentOrRefundableCreditSourcesConfirmed !== true
        || actual.withholdingOnlyConfirmed !== true
        || actual.completeAccountConfirmed !== true || actual.wholeDollarsConfirmed !== true)
        fail('Confirm the actual state eligibility, school payment history, separate account and whole-dollar election.');
    if (conflictsWithNoStateBalancePayment(statePayments?.remainingTaxPayment))
        fail('Reconcile the retained IT 1040 balance payment amount or receipt with the no-payment status.');
    const ohioPayments = buildGuidedOhioPaymentFacts(statePayments, input);
    if (ohioPayments.currentTiming.asOfDate > today)
        fail('The IT 1040 payment observation cannot be after the current local day.');
    if (!isExplicitZero(actual.balancePaymentCredited))
        fail('Enter the actual known zero SD 100 balance payment credit.');
    const taxInput = { ...school.current, ohioPayments };
    const schoolSources = { ...school.sources, originalTaxInput: taxInput };
    const sources = {
        methodId: 'oh-2026-earned-school-employee-draft-v1' as const,
        taxYear: 2026,
        sourceReference: actual.sourceReference,
        sourceFactsConfirmed: true,
        originalFederalSources: draft.originalFederalSources,
        allIncomeAndAdjustmentOriginalsIncludedConfirmed: schoolSources.income.allIncomeOriginalsIncludedConfirmed && draft.noStateAdjustmentsConfirmed,
        noOtherIncomeOrAdjustmentSourcesConfirmed: schoolSources.income.noOtherIncomeOrAdjustmentsConfirmed,
        noQualifyingEitcChildrenConfirmed: actual.noQualifyingEitcChildrenConfirmed,
        noOtherOhioCreditSourcesConfirmed: actual.noOtherOhioCreditSourcesConfirmed,
        noOtherStateTaxOnOhioResidentIncomeConfirmed: actual.noOtherStateTaxOnOhioResidentIncomeConfirmed,
        noOtherPaymentOrRefundableCreditSourcesConfirmed: actual.noOtherPaymentOrRefundableCreditSourcesConfirmed,
        employmentOriginals: schoolSources.employmentOriginals,
        schoolSources,
        schoolPaymentSources: {
            taxYear: year(actual.taxYear), sourceReference: actual.sourceReference, sourceFactsConfirmed: true,
            originalTaxInput: taxInput, originalSchoolSources: schoolSources, owner: schoolSources.owner,
            districtCode: actual.districtCode, roundingElection: 'whole_dollars', roundingElectionConfirmed: actual.wholeDollarsConfirmed,
            payments: {
                sourceReference: actual.paymentReference, allCurrentAndPriorPaymentsIncludedConfirmed: actual.withholdingOnlyConfirmed,
                withholdingTreatment: 'equal_quarters', paymentRows: [],
                account: {
                    sourceReference: actual.accountReference, accountName: actual.accountName, accountSsn: actual.accountSsn,
                    taxYear: year(actual.taxYear), returnType: 'sd100', asOfDate: actual.asOfDate, completeAccountConfirmed: actual.completeAccountConfirmed,
                    estimatedPaymentsCredited: normalizeOhio2026SchoolCash(actual.estimatedPaymentsCredited),
                    priorCreditApplied: normalizeOhio2026SchoolCash(actual.priorCreditApplied),
                    currentOriginalReturnPaymentCredited: normalizeOhio2026SchoolCash(actual.balancePaymentCredited),
                },
                priorReturn: { status: 'no_return', sourceReference: actual.noPriorReturnReference },
                priorCreditCarryforward: { status: 'none', sourceReference: actual.noPriorCreditReference },
                remainingTaxPayment: { status: 'no_remaining_tax', sourceReference: actual.noRemainingPaymentReference, sourceFactsConfirmed: actual.withholdingOnlyConfirmed },
                currentTiming: actual.filingKind === 'filed'
                    ? { kind: actual.filingKind, filedDate: actual.filingDate, asOfDate: actual.asOfDate }
                    : { kind: actual.filingKind, expectedDate: actual.filingDate, asOfDate: actual.asOfDate },
                filingExtension: { kind: 'none' }, paymentExtension: { kind: 'none' }, returnKind: 'original', specialMethod: 'regular',
                refundDisposition: { sourceReference: actual.refundReference, outgoingCarryforward: normalizeOhio2026SchoolCash(actual.outgoingCarryforward) },
            },
        },
    };
    const confirmation = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(stable({ sources, actual, statePayments, confirmedOn })))));
    return { taxInput, sources, actual, confirmation };
}

/** Only an explicit confirmation binds the current school and state originals to the settlement. */
export function confirmGuidedOhio2026SchoolSettlement(input: TaxYearInput, draft: Ohio2026SchoolDraft, statePayments: OhioPaymentDraft | undefined): Ohio2026SchoolDraft {
    const { taxInput, sources, actual, confirmation } = prepareSchoolSettlement(input, draft, statePayments);
    calculateOhio2026ReturnDraftFromSources({ taxInput, sources });
    return { ...draft, settlement: { ...actual, confirmation } };
}

export function buildGuidedOhio2026SchoolSettlement(input: TaxYearInput, draft: Ohio2026SchoolDraft, statePayments: OhioPaymentDraft | undefined) {
    if (!draft.settlement?.confirmation) fail('Explicitly confirm the current school and state settlement originals.');
    const { taxInput, sources, confirmation } = prepareSchoolSettlement(input, draft, statePayments);
    if (confirmation !== draft.settlement.confirmation) fail('School or state settlement originals changed. Reconfirm the current records.');
    const { state, school } = calculateOhio2026ReturnDraftFromSources({ taxInput, sources });
    return {
        state: { asOfDate: taxInput.ohioPayments.currentTiming.asOfDate, incomeTax: state.incomeTax.toFixed(), withholding: state.withholding.toFixed(), refund: state.refund.toFixed() },
        school: { asOfDate: sources.schoolPaymentSources.payments.account.asOfDate, incomeTax: school.incomeTax.toFixed(), withholding: school.withholding.toFixed(), refund: school.refund.toFixed() },
    };
}
