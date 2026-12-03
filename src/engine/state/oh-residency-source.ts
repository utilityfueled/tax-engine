import { ohioMoverReciprocity } from './oh-mover-reciprocity.js';
import { buildOhioResidentCreditSource, type OhioResidentCreditSourceContext } from './oh-resident-credit-source.js';
import { buildOhioSchoolDistrictSource, ohioOriginalFederalSources, type OhioSchoolDistrictSourceProjection, type OhioSchoolSourceHandoff } from './oh-sd-100-sources.js';
import { ownsOhioPendingFederalResult, readOhioCurrentFederalCalculation, type OhioCurrentFederalCalculation } from './oh-source-adapter-invocation.js';
/** Spec: state/oh-input-adapter.yaml#actual-owner-residency-nrc-source. */
import Decimal from 'decimal.js';
import { calculateOhioReciprocalWageSourceWithPayment, type OhioReciprocalWageContext } from './oh-reciprocal-wage-source.js';
import { calculateOhioCanonicalBusinessSource, readOhioCanonicalBusinessSource, type OhioCanonicalBusinessContext } from './oh-business-source.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { calculateFederalTax, federalRetirementCalculationDate } from '@/engine/federal.js';
import type { TaxYearInput, Taxpayer } from '@/models/inputs.js';
import type { TaxReturnResult } from '@/models/outputs.js';
import { OhioResidencyFactsSchema, ohioNrcCategories, type OhioResidencyFacts, type OhioNrcCategory } from '@/models/ohio-residency.js';
import type { OhioResidentReturnInput } from './oh-return.js';
import { calculateOhioITNRC } from './oh-it-nrc.js';
import { calculateOhioScheduleOfAdjustments } from './oh-schedule-adjustments.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { d, roundDollar } from '@/utils/decimal.js';
function stable(value: unknown): unknown {
    if (Decimal.isDecimal(value)) return value.toString();
    if (Array.isArray(value)) return value.map(stable);
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value)
            .filter(([, child]) => child !== undefined)
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([key, child]) => [key, stable(child)]));
    }
    return value;
}
function digest(value: unknown): string {
    return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(stable(value)))));
}
/** Spec: state/oh-source-material-equality.yaml#normalization; durable digests remain unchanged. */
function sameSourceMaterial(left: unknown, right: unknown): boolean {
    return JSON.stringify(stable(left)) === JSON.stringify(stable(right));
}
function fail(message: string): never {
    throw new Error(`Ohio actual residency sources: ${message}`);
}

const ohioResidencyByDeclaration = {
    'full-year': 'full_year_resident',
    'part-year': 'part_year_resident',
    nonresident: 'nonresident',
} as const;

/** Compare an entered primary status without replaying the return. */
export function ohio2026PrimaryResidencyConflict(
    taxpayer: Pick<Taxpayer, 'taxYear' | 'stateResidency'>,
    primaryStatus: OhioResidencyFacts['owners'][number]['status'] | '' | undefined,
): string | null {
    const { taxYear, stateResidency } = taxpayer;
    if (taxYear !== 2026 || stateResidency === undefined || !primaryStatus || primaryStatus === ohioResidencyByDeclaration[stateResidency]) return null;
    return "Ohio actual residency sources: declared Ohio residency conflicts with the primary taxpayer's confirmed domicile records";
}

/** Reconcile the selected Ohio declaration after validating the actual owner timelines. */
export function assertOhio2026PrimaryResidencyDeclaration(taxpayer: Pick<Taxpayer, 'taxYear' | 'stateResidency'>, facts: OhioResidencyFacts): void {
    const primary = facts.owners.find(owner => owner.accountHolder === 'primary');
    const conflict = ohio2026PrimaryResidencyConflict(taxpayer, primary?.status);
    if (conflict) throw new Error(conflict);
}

export function assertCurrentOhioFederalResult(fresh: TaxReturnResult, result: TaxReturnResult): void {
    if (!sameSourceMaterial(redactReviewIdentifiers(fresh), redactReviewIdentifiers(result)))
        fail('saved federal result is stale');
}

/** Source-bound Ohio checks use the original calculation, even when its paper view was supplied. */
export function exactFederalResultForOhioSources(input: TaxYearInput, result: TaxReturnResult): TaxReturnResult {
    if (result.retirementIncomeReporting !== "whole-dollars") return result;
    const asOfDate = federalRetirementCalculationDate(input, result);
    return calculateFederalTax(input, {asOfDate});
}

/** The adapter and its residency and district validation read these federal amounts and forms. */
export function sameOhioFederalAdapterMaterial(left: TaxReturnResult, right: TaxReturnResult): boolean {
    const fields = [
        'taxYear', 'filingStatus', 'agi', 'adjustmentsToIncome', 'totalWages', 'totalInterest', 'totalDividends',
        'capitalGainLoss', 'iraDistributionsTaxable', 'pensionDistributionsTaxable', 'otherIncome',
        'taxExemptInterest', 'socialSecurityBenefitsTaxable', 'earnedIncomeCredit',
        'schedule1', 'scheduleB', 'scheduleC', 'scheduleF', 'form2441', 'form8815',
    ] as const satisfies ReadonlyArray<keyof TaxReturnResult>;
    return fields.every(field => sameSourceMaterial(left[field], right[field]));
}
export interface OhioUnemploymentReceipt {
    sourceReference: string;
    paidOrAccruedOn: string;
    amount: string;
}

/** Spec: state/oh-it-nrc.yaml, canonical-unemployment-source. */
export function allocateOhioUnemploymentReceipts(
    receipts: readonly OhioUnemploymentReceipt[],
    periods: readonly { from: string; to: string; domicileState: string }[],
    taxYear: number,
    box1: Decimal,
): Decimal {
    let total = new Decimal(0);
    let resident = new Decimal(0);
    const references = new Set<string>();
    for (const receipt of receipts) {
        const reference = taxYear === 2026
            ? receipt.sourceReference.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
            : receipt.sourceReference.trim();
        const date = receipt.paidOrAccruedOn;
        const stamp = Date.parse(`${date}T00:00:00Z`);
        const period = periods.find(row => row.from <= date && row.to >= date);
        if (!reference || references.has(reference) || !/^\d+(?:\.\d+)?$/.test(receipt.amount)
            || !date.startsWith(`${taxYear}-`) || !Number.isFinite(stamp)
            || new Date(stamp).toISOString().slice(0, 10) !== date || !period) {
            throw new Error('Ohio unemployment requires distinct original receipt references and actual payment dates within the domicile periods.');
        }
        const amount = new Decimal(receipt.amount);
        if (!amount.gt(0) || !amount.isInteger()) {
            throw new Error('Ohio unemployment payments require positive whole-dollar amounts.');
        }
        references.add(reference);
        total = total.plus(amount);
        if (period.domicileState === 'OH') resident = resident.plus(amount);
    }
    if (!total.eq(box1)) throw new Error('Ohio unemployment payments must reconcile to Form 1099-G Box 1.');
    return resident;
}

/** Spec: state/oh-it-nrc.yaml, canonical-unemployment-source. */
function ordinaryUnemployment(input: TaxYearInput, federal: TaxReturnResult, facts: OhioResidencyFacts): Decimal {
    const originals = input.form1099G ?? [];
    const payment = facts.unemploymentPaymentSource;
    const schedule = facts.unemploymentPaymentSchedule;
    if (payment && schedule) fail('use one form of unemployment payment evidence');
    const evidence = payment ?? schedule;
    if (!evidence && !originals.some(form => d(form.unemploymentCompensation).gt(0))) return new Decimal(0);
    const [form] = originals;
    const [owner] = facts.owners;
    if (facts.taxYear !== 2025 || input.taxpayer.filingStatus !== 'single' || facts.owners.length !== 1
        || owner?.accountHolder !== 'primary' || originals.length !== 1 || !form
        || facts.businessSources || input.ohioSchoolDistrict) {
        fail('one actual ordinary 2025 unemployment source is required');
    }
    const box1 = d(form.unemploymentCompensation);
    const otherAmounts = [
        form.currentYearRepaid, form.priorYearRepaid, form.unrecoveredAfterTaxContributions,
        form.stateOrLocalTaxRefund, form.stateLocalIncomeTaxRefund, form.rtaaPayments, form.taxableGrants,
        form.agriculturePayments, form.marketGain, form.familyLeaveBenefits, form.stateWithheld,
    ];
    if (form.accountHolder !== owner.accountHolder || form.taxYear !== facts.taxYear || !form.sourceId?.trim()
        || form.programType !== 'government-unemployment' || form.sourceFactsComplete !== true
        || form.sourceFactsConfirmed !== true || form.actualReceiptConfirmed !== true
        || form.tradeOrBusinessRefund !== false || form.stateTaxReporting !== 'none'
        || form.refundPaymentBasis || form.priorYearRepaymentSource || form.contributionProgramId !== undefined
        || !box1.gt(0) || !box1.isInteger() || otherAmounts.some(value => !d(value).isZero())) {
        fail('unemployment requires an ordinary same-owner whole-dollar Box 1 without other source amounts');
    }
    const federalLine7 = federal.allLines.filter(line => line.form === 'Sched 1' && line.line === '7');
    if (federalLine7.length !== 1 || !federalLine7[0]?.value.eq(box1)) {
        fail('unemployment does not reconcile to current federal Schedule 1 line 7');
    }
    if (!evidence && owner.status === 'part_year_resident') fail('actual complete dated unemployment payment evidence is required');
    if (evidence && evidence.originalSourceId !== form.sourceId.trim()) {
        fail('unemployment payment evidence must identify the original statement');
    }
    const resident = evidence
        ? allocateOhioUnemploymentReceipts(schedule?.payments ?? (payment ? [payment] : []), owner.periods, facts.taxYear, box1)
        : new Decimal(0);
    const allocation = owner.amounts?.unemployment;
    if (!allocation || !d(allocation.federalAmount).eq(box1) || !d(allocation.residentAmount).eq(resident)
        || !d(allocation.nonresidentOhioAmount).isZero()) {
        fail('unemployment allocation contradicts the actual original and domicile');
    }
    return box1;
}
const brand = Symbol('prepared Ohio original review');
export interface PreparedOhioResidencyReview {
    readonly [brand]: true;
}
const contexts = new WeakMap<PreparedOhioResidencyReview, {
    original: TaxYearInput;
    originalDigest: string;
    redactedDigest: string;
    resultDigest: string;
}>();
/** Prepare only from current complete originals; token is local and unforgeable. */
export function prepareOhioResidencyReview(input: TaxYearInput): PreparedOhioResidencyReview {
    return prepareOhioResidencyReviewWithFederalResult(input).token;
}
/** Derive the token and the renderable federal result from the same private originals. */
export function prepareOhioResidencyReviewWithFederalResult(input: TaxYearInput): {
    token: PreparedOhioResidencyReview;
    federalResult: TaxReturnResult;
} {
    const original = structuredClone(input);
    const fresh = calculateFederalTax(original);
    const token = Object.freeze({ [brand]: true as const });
    contexts.set(token, {
        original,
        originalDigest: digest(original),
        redactedDigest: digest(redactReviewIdentifiers(original)),
        resultDigest: digest(redactReviewIdentifiers(fresh)),
    });
    return { token, federalResult: fresh };
}
/** Recover the private original solely for fresh source validation, not display. */
export function resolveOhioResidencyReview(input: TaxYearInput, result: TaxReturnResult, token?: PreparedOhioResidencyReview): TaxYearInput {
    const context = contexts.get(token ?? prepareOhioResidencyReview(input));
    if (!context) fail('a valid original review context is required');
    const actual = digest(input);
    if (actual !== context.originalDigest && actual !== context.redactedDigest) {
        fail('current originals differ from prepared review');
    }
    const exact = exactFederalResultForOhioSources(context.original, result);
    if (digest(redactReviewIdentifiers(exact)) !== context.resultDigest) {
        fail('saved federal calculation differs from current original computation');
    }
    return structuredClone(context.original);
}
/** Validate canonical originals; isolated old resident math is not source evidence. */
export function buildOhioResidencySource(
    input: TaxYearInput, result: TaxReturnResult, ohio: OhioResidentReturnInput, raw: unknown,
    currentFederal?: OhioCurrentFederalCalculation,
    schoolSourceHandoff?: OhioSchoolSourceHandoff,
): {
    facts: OhioResidencyFacts;
    sourceDigest: string;
    businessSource?: OhioCanonicalBusinessContext;
    canonicalQualifyingBusinessIncome?: Decimal;
    reciprocalWageSource?: OhioReciprocalWageContext;
    reciprocalPaymentSource?: ReturnType<typeof calculateOhioReciprocalWageSourceWithPayment>['paymentSource'];
    residentCreditSource?: OhioResidentCreditSourceContext;
    /** Fresh local result only; no caller-provided or cross-invocation projection. */
    schoolDistrictSource?: OhioSchoolDistrictSourceProjection;
} {
    const parsed = OhioResidencyFactsSchema.safeParse(raw);
    if (!parsed.success)
        fail('complete actual owner facts are required');
    const facts = parsed.data;
    if (facts.taxYear !== input.taxpayer.taxYear || result.taxYear !== input.taxpayer.taxYear || result.filingStatus !== input.taxpayer.filingStatus)
        fail('current year or filing status contradicts originals');
    if (!facts.originalFederalSources || !sameSourceMaterial(facts.originalFederalSources, ohioOriginalFederalSources(input))) {
        fail('current private federal original source snapshot is missing or changed');
    }
    const fresh = readOhioCurrentFederalCalculation(input, currentFederal) ?? calculateFederalTax(input);
    if (ownsOhioPendingFederalResult(input, result, currentFederal)) {
        JSON.stringify(stable(redactReviewIdentifiers(fresh)));
        if (schoolSourceHandoff?.w2.input === input) {
            schoolSourceHandoff.reviewedFederal = fresh;
            if (raw === input.ohioResidency) schoolSourceHandoff.residency = { original: input.ohioResidency, facts };
        }
    } else {
        assertCurrentOhioFederalResult(fresh, result);
    }
    // Spec: state/oh-school-source-same-invocation.yaml. Keep this first validation in order.
    let schoolDistrictSource: OhioSchoolDistrictSourceProjection | undefined;
    if (input.ohioSchoolDistrict) {
        schoolDistrictSource = buildOhioSchoolDistrictSource(input, result, ohio, currentFederal, schoolSourceHandoff);
    } else if (facts.schoolDistrictStatus !== 'no_ohio_taxing_district_residency')
        fail('actual school district residency sources require their separate method');
    if (!input.ohioSchoolDistrict && ((input.w2s ?? []).some(w => d(w.localTaxWithheld).gt(0)) || (ohio.schoolDistricts?.length ?? 0)))
        fail('actual local/school withholding or residence requires separate district reconciliation');
    const full = facts.owners.every(o => o.status === 'full_year_resident');
    if ((facts.unemploymentPaymentSource || facts.unemploymentPaymentSchedule) && (full || facts.reciprocalWageSources || facts.residentCreditSources)) {
        fail('unemployment payment evidence requires the ordinary nonresident or part-year method');
    }
    if (facts.residentCreditSources) {
        if (ohio.otherStateTaxes !== undefined || ohio.residentCredit !== undefined)
            fail('actual resident-credit sources reject caller credit or other-state tax rows');
        const residentCreditSource = buildOhioResidentCreditSource(input, result, facts);
        return { facts, sourceDigest: digest({ input: ohioOriginalFederalSources(input), facts }), residentCreditSource, ...(schoolDistrictSource ? {schoolDistrictSource} : {}) };
    }
    if ((ohio.otherStateTaxes?.length ?? 0) || ohio.residentCredit !== undefined) {
        fail('resident-period same-income credit linkage requires actual separate sources');
    }
    if (facts.reciprocalWageSources) {
        if (facts.businessSources) fail('actual reciprocal wages and business require their separate composition');
        const adjustments = calculateOhioScheduleOfAdjustments(ohio);
        if (!adjustments.line14_totalAdditions.isZero() || !adjustments.line47_totalDeductions.isZero())
            fail('reciprocal wages cannot override or suppress other actual state adjustments');
        const { context: reciprocalWageSource, paymentSource: reciprocalPaymentSource } = calculateOhioReciprocalWageSourceWithPayment(input, result, facts);
        return {facts, sourceDigest:digest({input:ohioOriginalFederalSources(input),facts}), reciprocalWageSource, reciprocalPaymentSource, ...(schoolDistrictSource ? {schoolDistrictSource} : {})};
    }
    const businessSource = facts.businessSources ? calculateOhioCanonicalBusinessSource({taxInput:input,federalResult:result,residencyFacts:facts}) : undefined;
    const business = businessSource ? readOhioCanonicalBusinessSource(businessSource,facts,result.agi) : undefined;
    const effectiveOhio = business ? {...ohio,qualifyingBusinessIncome:business.worksheet.businessIncomeBeforeDeductionCap} : ohio;
    if (!full) {

        if ((!business && input.scheduleC) || input.scheduleF || (input.scheduleK1?.length ?? 0) || (input.form1099Nec?.length ?? 0) || (input.rentalProperties?.length ?? 0) || (input.scheduleK1Form1041?.length ?? 0))
            fail('actual business/rental originals require Section II/III or separate nonbusiness classification');
        if (!business && !d(ohio.qualifyingBusinessIncome).isZero())
            fail('business income cannot be inferred zero');

        // Spec state/oh-mover-reciprocity.yaml: reciprocal-period Ohio compensation of a part-year resident is deducted on
        // Schedule of Adjustments line 14. A 20% pass-through owner's pay is business income (R.C. 5733.40(A)(7)), which the
        // required no-business confirmation already excludes.
        if (ohioMoverReciprocity(facts) && facts.noBusinessIncomeConfirmed !== true)
            fail('reciprocal-period Ohio compensation needs the confirmed no-business inventory (a 20 percent pass-through owner is business income)');
        const categoryTotals = Object.fromEntries(ohioNrcCategories.map(k => [k, new Decimal(0)])) as Record<OhioNrcCategory, Decimal>;
        const ownerTotals = new Map(facts.owners.map(o => [o.accountHolder, Object.fromEntries(ohioNrcCategories.map(k => [k, new Decimal(0)])) as Record<OhioNrcCategory, Decimal>]));
        const add = (owner: 'primary' | 'spouse' | undefined, category: OhioNrcCategory, value: Decimal) => { if (!owner || !ownerTotals.has(owner))
            fail('every actual income original needs its current return owner'); const current = ownerTotals.get(owner); if (!current) fail('actual source owner is missing'); current[category] = current[category].plus(value); categoryTotals[category] = categoryTotals[category].plus(value); };
        for (const w of input.w2s ?? [])
            add(w.accountHolder, 'wages', d(w.wages));
        for (const b of input.form1099Int ?? [])
            add(b.accountHolder, 'interestDividends', d(b.interestIncome).plus(d(b.usSavingsBondInterest)));
        for (const b of input.form1099Div ?? [])
            add(b.accountHolder, 'interestDividends', d(b.ordinaryDividends));
        // Spec: state/oh-pension-nonresident-official-review.yaml. IT NRC line 11 (booklet printed page 36):
        // each 1099-R's federal taxable amount belongs to its owner's pensions category.
        for (const r of input.form1099R ?? [])
            add(r.accountHolder, 'pensions', d(r.taxableAmount ?? '0'));
        const unemployment = ordinaryUnemployment(input, fresh, facts);
        if (unemployment.gt(0)) add('primary', 'unemployment', unemployment);
        if(business) add('primary','federalAdjustments',business.deductibleHalf);
        const expected: Record<OhioNrcCategory, Decimal> = { wages: result.totalWages, capitalGains: result.capitalGainLoss, rentsRoyalties: new Decimal(0), gambling: new Decimal(0), interestDividends: result.totalInterest.plus(result.totalDividends), pensions: result.iraDistributionsTaxable.plus(result.pensionDistributionsTaxable), unemployment, otherIncome: result.otherIncome.minus(unemployment).minus(business?.worksheet.columnA ?? new Decimal(0)).plus(result.socialSecurityBenefitsTaxable), federalAdjustments: result.adjustmentsToIncome };
        // Spec: state/oh-cents-source-rounding.yaml#source-binding. The cents originals must equal the
        // federal cents category exactly (or round to a whole-dollar federal amount, as before); the IT NRC
        // then receives the federal category rounded once, as federal 1040 prints it.
        for (const category of ohioNrcCategories) {
            if (!categoryTotals[category].eq(expected[category]) && !roundDollar(categoryTotals[category]).eq(expected[category]))
                fail(`actual ${category} needs a separately qualified original classification`);
            for (const owner of facts.owners) {
                const current=ownerTotals.get(owner.accountHolder);
                if (!current || !owner.amounts || !d(owner.amounts[category].federalAmount).eq(current[category]))
                    fail(`actual owner ${category} source amounts do not reconcile`);
            }
        }
        if (facts.owners.some(o => (o.stateAdditions?.length ?? 0) || (o.stateDeductions?.length ?? 0)))
            fail('claimed adjustment source rows require complete actual current line reconciliation');
        const actualAdjustments = calculateOhioScheduleOfAdjustments(effectiveOhio);
        if (!actualAdjustments.line14_totalAdditions.isZero() || !actualAdjustments.line47_totalDeductions.minus(roundDollar(business?.worksheet.businessIncomeDeduction ?? new Decimal(0))).isZero())
            fail('actual Ohio additions/deductions require complete allocation and exclusion sources');
        // Initial canonical cohort has no state adjustments. The isolated worksheet
        // accepts actual listed rows; no exclusions or depreciation are guessed here.
        if (!d(ohio.nonOhioStateLocalInterest).isZero() || !d(ohio.federalInterestExemptFromOhio).isZero() || !d(ohio.taxableSocialSecurity).isZero())
            fail('actual Ohio adjustment/exclusion allocations need their separate source method');
        const probe = calculateOhioITNRC({ taxYear: ohio.taxYear, filingStatus: ohio.filingStatus, federalAgi: ohio.federalAgi, ohioAgi: business?.ohioAgi ?? ohio.federalAgi, taxRemainingBeforeResidencyCredits: '0', residencyFacts: facts, businessSource, expectedFederalCategories: Object.fromEntries(ohioNrcCategories.map(category => [category, roundDollar(expected[category])])) as Record<OhioNrcCategory, Decimal> });
        if (!probe.line7.isZero() || !probe.line8.isZero())
            fail('actual Ohio adjustment allocation needs complete current adjustment source reconciliation');
    } else {
        // Full-resident-only packets still need their timelines validated.
        calculateOhioITNRC({ taxYear: ohio.taxYear, filingStatus: ohio.filingStatus, federalAgi: ohio.federalAgi, ohioAgi: business?.ohioAgi ?? ohio.federalAgi, taxRemainingBeforeResidencyCredits: '0', residencyFacts: facts, businessSource });
    }
    return { facts, sourceDigest: digest({ input: ohioOriginalFederalSources(input), facts }), ...(schoolDistrictSource ? {schoolDistrictSource} : {}), ...(businessSource && business ? {businessSource,canonicalQualifyingBusinessIncome:business.worksheet.businessIncomeBeforeDeductionCap} : {}) };
}
