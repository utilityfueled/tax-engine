import { ohioEmployeeEntityHold } from './oh-employee-entity.js';
import {Ohio2026EarnedSchoolDraftSourcesSchema} from '@/models/ohio-2026-earned-school-draft.js';
import {calculateOhio2026SchoolDraftSource,readOhio2026SchoolSource,type Ohio2026SchoolSourceContext} from './oh-2026-school-source.js';
/** Spec: state/oh-2026-return-draft.yaml. Finite current employee originals only. */
import Decimal from 'decimal.js';
import {validateOhio2026OrdinaryPaymentSources} from './oh-2026-payment-source.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { BusinessExpensesSchema, EicConfigSchema, Form1099DivSchema, Form1099IntSchema, ScheduleCInputSchema, TaxpayerSchema, W2Schema, StandardDeductionFactsSchema, type TaxYearInput } from '@/models/inputs.js';
import { OHIO_2026_RESIDENT_BUSINESS_METHOD, Ohio2026ResidentBusinessSourcesSchema } from '@/models/ohio-2026-resident-business-draft.js';
import { calculateScheduleC } from '@/engine/schedules/schedule-c.js';
import { calculateScheduleSE } from '@/engine/schedules/schedule-se.js';
import { OHIO_2026_PA_PART_YEAR_RECIPROCAL_METHOD, Ohio2026PaPartYearReciprocalSourcesSchema } from '@/models/ohio-2026-part-year-reciprocal-wage-sources.js';
import {
  Ohio2026BankInterestEmployeeSourcesSchema, ohio2026BankInterestMethodByResidency, type Ohio2026BankInterestEmployeeSources,
  Ohio2026CashDividendEmployeeSourcesSchema, ohio2026CashDividendMethodByResidency, type Ohio2026CashDividendEmployeeSources,
  Ohio2026EicEmployeeSourcesSchema, type Ohio2026EicEmployeeSources,
  Ohio2026OrdinarySourcesSchema, Ohio2026OrdinaryStateSchema, Ohio2026PaReciprocalSourcesSchema,
  ohio2026BankInterestAndDividendsMethodByResidency, Ohio2026BankInterestAndDividendsSourcesSchema,
  type Ohio2026BankInterestAndDividendsSources,
  Ohio2026TreasuryCouponEmployeeSourcesSchema, Ohio2026UnemploymentEmployeeSourcesSchema, Ohio2026UnemploymentOriginalSchema,
  Ohio2026VaResidentCreditSourcesSchema, type Ohio2026TreasuryCouponEmployeeSources, type Ohio2026UnemploymentEmployeeSources,
} from '@/models/ohio-2026-return-draft.js';
import { OhioResidencyFactsSchema, ohioNrcCategories, type OhioResidencyFacts } from '@/models/ohio-residency.js';
import { OhioPaymentFactsSchema } from '@/models/ohio-payments.js';
import { FEDERAL_2026_CONSTANTS, FEDERAL_2026_INDEXED } from '@/models/federal-2026-indexed.js';
import { calculateEicQualifyingChildSources } from '@/engine/forms/eic-qualifying-child-sources.js';
import { calculateEic } from '@/engine/forms/schedule-eic.js';
import { calculateW2StateLocalSources } from '@/engine/forms/w2-state-local.js';
import { calculateOhioITNRC } from './oh-it-nrc.js';
import { currentLocalCivilDate } from '@/utils/civil-date.js';
import { allocateOhioUnemploymentReceipts, assertOhio2026PrimaryResidencyDeclaration } from './oh-residency-source.js';
import { calculateOhio2026PaWithholdingRefundSource, readOhio2026PaWithholdingRefundSource, type Ohio2026PaWithholdingRefundContext } from './oh-2026-pa-withholding-refund-source.js';
import { OHIO_2026_PA_WITHHOLDING_REFUND_METHOD, Ohio2026PaWithholdingRefundSourcesSchema } from '@/models/ohio-2026-pa-withholding-refund.js';
import { calculateOhio2026PartYearPaReciprocalWageSource, calculateOhio2026ReciprocalWageSource, readOhio2026ReciprocalWageSource, type Ohio2026ReciprocalWageContext } from './oh-2026-reciprocal-source.js';
import { calculateOhio2026ResidentCreditSource, readOhio2026ResidentCreditSource, type Ohio2026ResidentCreditSourceContext } from './oh-2026-resident-credit-source.js';
import { roundDollar } from '@/utils/decimal.js';
import { isIncompleteDividendAccountReference } from '@/utils/dividend-account-reference.js';

const federalDocumentCollections: ReadonlySet<string> = new Set([
  'form1099Int', 'form1099Div', 'form1099B', 'form1099DA', 'form1099Nec',
  'form1099Misc', 'form1099G', 'form1099OID', 'formW2G', 'form1099K', 'form1099C',
  'form1099Q', 'scheduleK1', 'scheduleK1Form1041', 'form1098', 'form1098E',
  'form1095A', 'donations', 'rentalProperties', 'savingsBondRedemptions',
  'form6252', 'form8814', 'homeSales', 'form8824',
] satisfies Array<keyof TaxYearInput>);

function stable(value: unknown): unknown {
  if (Decimal.isDecimal(value)) return value.toString();
  if (Array.isArray(value)) return value.map(stable);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)]));
  return value;
}
const digest = (value: unknown) => bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(stable(value)))));
const identity = (value: string) => value.replace(/\s+/g, '').toUpperCase();
const tin = (value: string) => value.replace(/\D/g, '');
function fail(message: string): never { throw new Error(`Ohio2026 ordinary actual sources: ${message}`); }
function day(value: string): number {
  const n = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== value) fail('valid actual source date required');
  return n;
}
function cash(value: unknown): Decimal {
  if (typeof value !== 'string' || !/^\d{1,15}(?:\.\d{1,2})?$/.test(value)) fail('complete finite nonnegative exact original cash required');
  return new Decimal(value);
}
const ordinaryFederalEicSchema = EicConfigSchema.pick({
  claimantEligibility: true, disallowanceSources: true, primaryIsFullTimeStudent: true,
}).required({ claimantEligibility: true, disallowanceSources: true }).strict();
const directEicChildRelationships = new Set(['child', 'son', 'daughter', 'adopted child']);

/** Spec: state/oh-2026-eic-employee-draft.yaml. Only admitted wage-only originals reach the federal calculation. */
function qualifyFederalEic(input: TaxYearInput, review: Ohio2026EicEmployeeSources['qualifyingChildReview'], wages: Decimal, observedThrough: string): Decimal {
  const dependent = input.taxpayer.dependents[0];
  if (!dependent || dependent.dateOfBirth <= '2008-01-01' || dependent.dateOfBirth >= '2026-01-01'
    || !directEicChildRelationships.has(dependent.relationship.trim().toLowerCase().replace(/[-_]/g, ' '))) {
    fail('one actual direct EIC child under 19 and alive throughout 2026 is required');
  }
  const federal = ordinaryFederalEicSchema.safeParse(input.eic);
  if (!federal.success) fail('actual ordinary federal EIC claimant and history sources are required');
  const history = federal.data.disallowanceSources;
  const [filer] = history.filers ?? [];
  if (filer?.denials?.length !== 0 || filer.laterAllowances?.length !== 0) fail('actual complete no-disallowance federal EIC history is required');
  if (observedThrough < '2027-01-01' || history.reviewedThroughDate !== observedThrough
    || (history.claimFilingDate !== undefined && history.claimFilingDate < '2027-01-01')) {
    fail('federal EIC history must be reviewed after 2026 through the actual observation');
  }
  const children = calculateEicQualifyingChildSources({ taxpayer: input.taxpayer,
    allCandidateChildrenIncluded: review.allCandidateChildrenIncluded, children: [review.child] });
  if (!children.qualifyingChildPresent || children.ssnCountedChildSourceIds.length !== 1) fail('one actual federal EIC qualifying child with a timely valid SSN is required');
  const { credit } = calculateEic({ filingStatus: input.taxpayer.filingStatus, qualifyingChildren: 1, qualifyingChildPresent: true,
    earnedIncome: wages, agi: wages, investmentIncome: new Decimal(0), mfsEicEligible: false,
    claimantInput: { taxpayer: input.taxpayer, standardDeductionFacts: input.standardDeductionFacts, eic: federal.data },
    disallowanceInput: { taxpayer: input.taxpayer, sources: history, qualifyingChildPresent: true },
  }, FEDERAL_2026_CONSTANTS);
  if (!credit.gt(0)) fail('an actual positive federal EIC is required for this method');
  return credit;
}

function qualifyUnemployment(input: TaxYearInput, facts: OhioResidencyFacts, original: Ohio2026UnemploymentEmployeeSources['unemploymentOriginal']) {
  const [owner] = facts.owners;
  if (input.taxpayer.filingStatus !== 'single' || owner?.accountHolder !== 'primary')
    fail('ordinary Box 1 unemployment requires a single primary owner');
  if (!Array.isArray(input.form1099G) || input.form1099G.length !== 1) fail('one confirmed current government unemployment original required');
  const form = Ohio2026UnemploymentOriginalSchema.safeParse(input.form1099G[0]);
  if (!form.success) fail('one confirmed current government unemployment original required');
  const primary = input.taxpayer.primary;
  if (original.sourceId !== form.data.sourceId || tin(original.recipient.ssn) !== tin(primary.ssn)
    || identity(original.recipient.firstName) !== identity(primary.firstName) || identity(original.recipient.lastName) !== identity(primary.lastName))
    fail('actual original unemployment recipient and reference differ');
  const box1 = cash(form.data.unemploymentCompensation);
  const otherAmounts = [form.data.stateLocalIncomeTaxRefund, form.data.stateOrLocalTaxRefund, form.data.rtaaPayments,
    form.data.taxableGrants, form.data.agriculturePayments, form.data.marketGain, form.data.familyLeaveBenefits,
    form.data.currentYearRepaid, form.data.priorYearRepaid, form.data.unrecoveredAfterTaxContributions];
  if (!box1.gt(0) || !box1.isInteger() || cash(form.data.federalWithheld).gt(box1)
    || otherAmounts.some(amount => amount !== undefined && !cash(amount).isZero())) fail('unsupported original amounts require their separate Box 1 unemployment method');
  const ohioWithholding = cash(form.data.stateWithheld ?? '0');
  if ('ohioWithholding' in original) {
    const confirmed = original.ohioWithholding;
    if (form.data.stateTaxReporting !== 'single' || form.data.state !== 'OH' || form.data.statePayerId !== confirmed.statePayerId
      || !ohioWithholding.gt(0) || !ohioWithholding.eq(cash(confirmed.amount)) || ohioWithholding.plus(cash(form.data.federalWithheld)).gt(box1)) {
      fail('actual Ohio unemployment withholding must match the Ohio row, payer state ID and amount on the current Form 1099-G');
    }
  } else if (form.data.stateTaxReporting !== 'none' || form.data.state !== undefined || form.data.statePayerId !== undefined || !ohioWithholding.isZero()) {
    fail('unsupported state withholding requires its separate Box 1 unemployment method');
  }
  const { unemploymentPaymentSource: payment, unemploymentPaymentSchedule: schedule } = facts;
  const evidence = payment ?? schedule;
  if (!evidence || (payment && schedule) || evidence.originalSourceId !== form.data.sourceId) fail('one complete Box 1 receipt proof matching the current original required');
  const receipts = 'payments' in evidence ? evidence.payments : [evidence];
  for (const receipt of receipts) cash(receipt.amount);
  return { box1, residentAmount: allocateOhioUnemploymentReceipts(receipts, owner.periods, facts.taxYear, box1), ohioWithholding };
}

const maskedAccountReference = /(?:(?:^|[\s-])(?:[*•●∙⋅·]+|\.{3,}|…)|(?:^|\s)x{4,})(?:[\s-]*\d+)?$/iu;
const accountEndingLabel = /(?:^|\s)(?:(?:ending|ends)\s+in|last\s+(?:four|4)(?:\s+digits)?)[\s:#-]*(?:(?:…|\.{3,})\s*)?\d+$/iu;
const bareAccountSuffix = /^\d{1,4}$/u;

function isIncompleteInvestmentAccount(reference: string): boolean {
  return maskedAccountReference.test(reference) || accountEndingLabel.test(reference) || bareAccountSuffix.test(reference);
}

function qualifyTreasuryCoupon(input: TaxYearInput, facts: OhioResidencyFacts, original: Ohio2026TreasuryCouponEmployeeSources['treasuryCouponOriginal']): Decimal {
  const [owner] = facts.owners;
  if (input.taxpayer.filingStatus !== 'single' || owner?.accountHolder !== 'primary' || owner.status !== 'full_year_resident')
    fail('direct Treasury coupon requires a single primary full-year Ohio resident');
  if (facts.unemploymentPaymentSource || facts.unemploymentPaymentSchedule)
    fail('retained unemployment receipts require their separate method');
  if (!Array.isArray(input.form1099Int) || input.form1099Int.length !== 1) fail('one current original Form 1099-INT required');
  const rawForm = input.form1099Int[0];
  const parsed = Form1099IntSchema.strict().safeParse(rawForm);
  if (!rawForm || !parsed.success) fail('one current original Form 1099-INT required');
  const form = parsed.data;
  if (form.taxYear !== original.sourceTaxYear || form.accountHolder !== original.recipient.accountHolder
    || !form.payerTin || !/^\d{2}-?\d{7}$/.test(form.payerTin) || !form.accountReference)
    fail('current original Form 1099-INT with payer TIN, recipient and account required');
  const primary = input.taxpayer.primary;
  const { recipient, security, receipt } = original;
  if (tin(recipient.ssn) !== tin(primary.ssn) || identity(recipient.firstName) !== identity(primary.firstName)
    || identity(recipient.lastName) !== identity(primary.lastName) || tin(original.custodianTin) !== tin(form.payerTin)
    || identity(original.custodianName) !== identity(form.payer) || original.accountReference !== form.accountReference)
    fail('actual Form 1099-INT recipient, custodian or account differs');
  if (security.cusip !== receipt.cusip || security.accountReference !== original.accountReference || receipt.accountReference !== original.accountReference)
    fail('actual Treasury security and receipt do not match the custodian account or CUSIP');
  if (isIncompleteInvestmentAccount(original.accountReference))
    fail('a stable account reference is required to match the Form 1099-INT, security, and receipt');
  if (new Set([original.sourceReference, security.sourceReference, receipt.sourceReference].map(identity)).size !== 3)
    fail('distinct original Form 1099-INT, security and receipt references required');
  day(receipt.paidOn);
  if (receipt.paidOn < '2026-01-01' || receipt.paidOn > '2026-12-31') fail('actual Treasury coupon payment must be in current calendar 2026');
  if (receipt.paidOn > currentLocalCivilDate()) fail('actual Treasury coupon payment cannot be in the future');
  const otherAmounts = [rawForm.interestIncome, rawForm.earlyWithdrawalPenalty, rawForm.federalWithheld, rawForm.foreignTaxPaid,
    rawForm.taxExemptInterest, rawForm.privateActivityBondInterest, rawForm.stateWithheld];
  if (otherAmounts.includes(undefined)) fail('unknown original boxes must be documented for the Form 1099-INT Treasury coupon method');
  if (form.foreignCountry !== undefined || form.state !== undefined || form.privateActivityBondFacts !== undefined
    || otherAmounts.some(amount => !cash(amount).isZero())
    || Object.values(original.otherBoxAmounts).some(amount => !cash(amount).isZero())
    || (form.paDirectObligationInterest !== undefined && !cash(form.paDirectObligationInterest).isZero()))
    fail('other interest or withholding requires its separate Form 1099-INT method');
  const coupon = cash(receipt.amount);
  if (!coupon.gt(0) || !coupon.eq(cash(form.usSavingsBondInterest))) fail('actual Treasury cash coupon does not reconcile to Box 3');
  return coupon;
}

/** Spec: state/oh-2026-return-draft.yaml#bank-interest-method-residency. */
function qualifyBankInterest(input: TaxYearInput, facts: OhioResidencyFacts,
  source: Pick<Ohio2026BankInterestEmployeeSources, 'bankInterestOriginal'> & { methodId: string }, beside?: 'pa_reciprocal' | 'pa_withholding_refund') {
  const [owner] = facts.owners;
  const { bankInterestOriginal: original } = source;
  if (input.taxpayer.filingStatus !== 'single' || owner?.accountHolder !== 'primary')
    fail('bank interest requires a single primary ordinary employee');
  // Spec state/oh-pa-reciprocal-bank-interest.yaml: beside the PA methods the domicile is the method's own (full-year PA
  // nonresident, or full-year Ohio resident), checked by that method.
  if (beside ? owner.status !== (beside === 'pa_reciprocal' ? 'nonresident' : 'full_year_resident')
    : source.methodId !== ohio2026BankInterestAndDividendsMethodByResidency[owner.status]
    && source.methodId !== ohio2026BankInterestMethodByResidency[owner.status])
    fail('bank interest method and confirmed primary domicile differ');
  if (facts.unemploymentPaymentSource || facts.unemploymentPaymentSchedule)
    fail('retained unemployment receipts require their separate method');
  if (!Array.isArray(input.form1099Int) || input.form1099Int.length !== 1) fail('one current original Form 1099-INT required');
  const [rawForm] = input.form1099Int;
  const parsed = Form1099IntSchema.strict().safeParse(rawForm);
  if (!parsed.success || !rawForm) fail('one current original Form 1099-INT required');
  const form = parsed.data;
  if (form.taxYear !== original.sourceTaxYear || form.accountHolder !== original.recipient.accountHolder
    || !form.payerTin || !/^\d{2}-?\d{7}$/.test(form.payerTin) || !form.accountReference)
    fail('current original Form 1099-INT with payer TIN, recipient and account required');
  const primary = input.taxpayer.primary;
  const { recipient, accountReference } = original;
  if (tin(recipient.ssn) !== tin(primary.ssn) || identity(recipient.firstName) !== identity(primary.firstName)
    || identity(recipient.lastName) !== identity(primary.lastName) || tin(original.payerTin) !== tin(form.payerTin)
    || identity(original.payerName) !== identity(form.payer) || accountReference !== form.accountReference)
    fail('actual Form 1099-INT recipient, bank or account differs');
  // Bank statements use the same punctuated and fullwidth masks as dividend statements.
  if (isIncompleteInvestmentAccount(accountReference) || isIncompleteDividendAccountReference(accountReference))
    fail('a stable account reference is required to match the Form 1099-INT and bank credits');
  // A generic form default cannot document a blank box on the bound original.
  const otherAmounts = [rawForm.earlyWithdrawalPenalty, rawForm.usSavingsBondInterest, rawForm.federalWithheld,
    rawForm.foreignTaxPaid, rawForm.taxExemptInterest, rawForm.privateActivityBondInterest, rawForm.stateWithheld];
  if (otherAmounts.includes(undefined)) fail('unknown original boxes must be documented for the Form 1099-INT bank interest method');
  if (form.foreignCountry !== undefined || form.state !== undefined || form.privateActivityBondFacts !== undefined
    || otherAmounts.some(amount => !cash(amount).isZero())
    || Object.values(original.otherBoxAmounts).some(amount => !cash(amount).isZero())
    || (form.paDirectObligationInterest !== undefined && !cash(form.paDirectObligationInterest).isZero()))
    fail('other interest or withholding requires its separate Form 1099-INT method');

  const box1 = cash(form.interestIncome);
  if (!box1.gt(0)) fail('positive Box 1 ordinary bank interest required');
  return { box1, residentAmount: reconcileInvestmentCredits(original, owner, box1) };
}

/** Spec: state/oh-2026-return-draft.yaml#ordinary-cash-dividend. */
function qualifyCashDividends(input: TaxYearInput, facts: OhioResidencyFacts,
  source: Ohio2026CashDividendEmployeeSources | Ohio2026BankInterestAndDividendsSources) {
  const [owner] = facts.owners;
  const { cashDividendOriginal: original } = source;
  if (input.taxpayer.filingStatus !== 'single' || owner?.accountHolder !== 'primary')
    fail('cash dividends require a single primary ordinary employee');
  if (source.methodId !== ohio2026BankInterestAndDividendsMethodByResidency[owner.status]
    && source.methodId !== ohio2026CashDividendMethodByResidency[owner.status])
    fail('cash dividend method and confirmed primary domicile differ');
  if (facts.unemploymentPaymentSource || facts.unemploymentPaymentSchedule)
    fail('retained unemployment receipts require their separate method');
  const rawForm = input.form1099Div?.[0];
  const parsed = Form1099DivSchema.strict().safeParse(rawForm);
  if (!Array.isArray(input.form1099Div) || input.form1099Div.length !== 1 || !parsed.success || !rawForm)
    fail('one current original Form 1099-DIV required');
  const form = parsed.data;
  if (form.taxYear !== original.sourceTaxYear || form.accountHolder !== original.recipient.accountHolder
    || !form.payerTin || !/^\d{2}-?\d{7}$/.test(form.payerTin) || !form.accountReference)
    fail('current original Form 1099-DIV with payer TIN, recipient and account required');
  const primary = input.taxpayer.primary;
  const { recipient, accountReference } = original;
  if (tin(recipient.ssn) !== tin(primary.ssn) || identity(recipient.firstName) !== identity(primary.firstName)
    || identity(recipient.lastName) !== identity(primary.lastName) || tin(original.payerTin) !== tin(form.payerTin)
    || identity(original.payerName) !== identity(form.payer) || accountReference !== form.accountReference)
    fail('actual Form 1099-DIV recipient, payer or account differs');
  if (isIncompleteDividendAccountReference(accountReference)) fail('a stable account reference is required to match the Form 1099-DIV and cash dividend credits');
  // Require actual known-zero boxes from the bound original before schema defaults.
  const otherAmounts = [rawForm.qualifiedDividends, rawForm.totalCapitalGainDistributions, rawForm.section1250Gain,
    rawForm.section1202Gain, rawForm.collectiblesGain, rawForm.nondividendDistributions, rawForm.federalWithheld,
    rawForm.section199ADividends, rawForm.foreignTaxPaid, rawForm.exemptInterestDividends,
    rawForm.specifiedPrivateActivityBondInterest, rawForm.stateWithheld];
  if (form.foreignCountry !== undefined || form.state !== undefined || form.directReitDividendFacts !== undefined
    || form.privateActivityBondFacts !== undefined || otherAmounts.some(amount => amount === undefined || !cash(amount).isZero())
    || (form.paExemptInterestDividendAllocation !== undefined && !cash(form.paExemptInterestDividendAllocation).isZero()))
    fail('other dividend reporting or unknown original boxes require their separate Form 1099-DIV method');
  const box1a = cash(form.ordinaryDividends);
  if (!box1a.gt(0)) fail('positive Box 1a ordinary cash dividends required');
  return { box1a, residentAmount: reconcileInvestmentCredits(original, owner, box1a) };
}

function reconcileInvestmentCredits(
  original: Ohio2026BankInterestEmployeeSources['bankInterestOriginal'] | Ohio2026CashDividendEmployeeSources['cashDividendOriginal'],
  owner: OhioResidencyFacts['owners'][number], expectedBox: Decimal,
): Decimal {
  const dividend = 'completeActualCashDistributionsConfirmed' in original;
  const kind = dividend ? 'cash dividend' : 'bank';
  const observedThrough = currentLocalCivilDate();
  const references = new Set([identity(original.sourceReference)]);
  let annualAmount = new Decimal(0);
  let residentAmount = new Decimal(0);
  for (const credit of original.credits) {
    if (credit.accountReference !== original.accountReference) fail(`actual ${kind} credit account differs from ${dividend ? 'Form 1099-DIV' : 'Form 1099-INT'}`);
    const reference = identity(credit.sourceReference);
    if (references.has(reference)) fail(`distinct original ${kind} credit references required`);
    references.add(reference);
    day(credit.creditedOn);
    if (credit.creditedOn < '2026-01-01' || credit.creditedOn > '2026-12-31') fail(`actual ${kind} credit must be in current calendar 2026`);
    const period = owner.periods.find(row => row.from <= credit.creditedOn && credit.creditedOn <= row.to);
    if (!period) fail(`actual ${kind} credit date must be covered by confirmed domicile`);
    if (credit.creditedOn > observedThrough) fail(`actual ${kind} credit cannot be in the future`);
    if ('domicileStateAtCredit' in credit && credit.domicileStateAtCredit !== period.domicileState)
      fail('cash dividend domicile at payment differs from the confirmed timeline');
    const amount = cash(credit.amount);
    if (!amount.gt(0)) fail(`positive actual ${kind} credits required`);
    annualAmount = annualAmount.plus(amount);
    if (period.domicileState === 'OH') residentAmount = residentAmount.plus(amount);
  }
  if (!annualAmount.eq(expectedBox)) fail(`actual ${kind} credits do not reconcile to ${dividend ? 'Box 1a' : 'Box 1'}`);
  return residentAmount;
}

/** Spec: state/oh-2026-resident-business-draft.yaml. One primary cash Schedule C beside the W-2s of a single full-year
 * Ohio resident under 65. Returns the federal Schedule C net profit and the deductible half of self-employment tax. */
const residentBusinessHeldExpenses = ['depreciation', 'amortization', 'section179Expense', 'depletion', 'idcsAmortization', 'idcsCurrentExpensing',
  'wages', 'employeeBenefitPrograms', 'pensionAndProfitSharing', 'rentOnBusinessProperty', 'meals'] as const;
const residentBusinessKeys = new Set(['accountHolder', 'businessName', 'businessCode', 'ein', 'accountingMethod', 'grossReceipts', 'returnsAndAllowances',
  'costOfGoodsSold', 'otherIncome', 'expenses', 'isSST']);
function qualifyResidentBusiness(input: TaxYearInput, facts: OhioResidencyFacts, remaining: string): { netProfit: Decimal; deductibleHalf: Decimal } {
  const person = input.taxpayer;
  if (person.filingStatus !== 'single' || person.spouse || !Array.isArray(person.dependents) || person.dependents.length) fail('the resident business draft is for a single filer with no dependents');
  const owner = facts.owners[0], period = owner?.periods[0];
  if (facts.owners.length !== 1 || !owner || owner.accountHolder !== 'primary' || owner.status !== 'full_year_resident' || owner.periods.length !== 1
    || !period || period.domicileState !== 'OH' || period.from !== '2026-01-01' || period.to !== '2026-12-31') {
    fail('the resident business draft is for a full-year Ohio resident for all of 2026; part-year and nonresident owners use the apportioned business draft');
  }
  day(person.primary.dateOfBirth);
  if (person.primary.dateOfBirth < '1962-01-02') fail('the resident business draft is for an owner under 65 (the senior and retirement income credits are separate methods)');
  if (facts.noBusinessIncomeConfirmed !== false) fail('the resident business draft needs the confirmed business income (noBusinessIncomeConfirmed false)');
  if (remaining !== 'no_remaining_tax') fail('a 2026 balance due needs the IT/SD 2210 estimated-payment method, which is not published');
  const c = input.scheduleC;
  if (!c || !ScheduleCInputSchema.strict().safeParse(c).success || c.accountHolder !== 'primary' || c.accountingMethod !== 'cash') fail('the resident business draft takes one primary cash Schedule C');
  if (Object.entries(c).some(([key, value]) => value !== undefined && !residentBusinessKeys.has(key)) || c.isSST === true
    || !c.expenses || !BusinessExpensesSchema.strict().safeParse(c.expenses).success || !cash(c.expenses.carAndTruck ?? '0').isZero()) {
    fail('home office, vehicle or other Schedule C elections need their separate methods');
  }
  const expenses = c.expenses;
  for (const key of Object.keys(BusinessExpensesSchema.shape) as Array<keyof typeof expenses>) cash(expenses[key]);
  if (residentBusinessHeldExpenses.some(key => !cash(expenses[key]).isZero())) fail('depreciation, amortization, payroll, rent, benefit-plan and meal expenses need their separate methods');
  for (const key of ['grossReceipts', 'returnsAndAllowances', 'otherIncome'] as const) cash(c[key]);
  if (!cash(c.costOfGoodsSold).isZero()) fail('home office, vehicle or other Schedule C elections need their separate methods');
  const netProfit = calculateScheduleC(input, c).netProfit;
  if (!netProfit.gt(0)) fail('a Schedule C loss needs its separate method');
  return { netProfit, deductibleHalf: calculateScheduleSE(input, FEDERAL_2026_CONSTANTS, netProfit).deductibleHalf };
}

interface Projection {
  filingStatus: 'single' | 'married_filing_jointly';
  federalAgi: string; reciprocalWageExclusion?: string; residentCreditIncome?: string; residentCreditTaxPaid?: string; withholding: string; eligibleExemptions: number;
  treasuryCoupon?: { deduction: string; ohioAgi: string };
  bankInterestOhioAllocation?: string;
  cashDividendOhioAllocation?: string;
  federalEarnedIncomeCredit?: string;
  partYearReciprocalOhioAgi?: string;
  unemploymentWithholding?: string;
  primaryQualifyingIncome: string; spouseQualifyingIncome?: string;
  seniorCreditEligibleByAge?: true;
  /** Confirmed federal dependents, one Ohio exemption each. */
  federalDependents?: number;
  actualBalancePayment?: true;
  originalWithholding?: string;
  /** Spec state/oh-2026-resident-business-draft.yaml: federal Schedule C net profit and deductible half SE, unrounded. */
  residentBusiness?: { netProfit: string; deductibleHalf: string };
  residency: OhioResidencyFacts;
}
export interface Ohio2026OrdinaryContext {
  readonly methodId: 'oh-2026-ordinary-employee-draft-v1' | 'oh-2026-pa-reciprocal-employee-draft-v1' | 'oh-2026-va-resident-credit-employee-draft-v1'
    | 'oh-2026-earned-school-employee-draft-v1' | 'oh-2026-unemployment-employee-draft-v1' | 'oh-2026-treasury-coupon-employee-draft-v1'
    | Ohio2026BankInterestEmployeeSources['methodId'] | Ohio2026CashDividendEmployeeSources['methodId']
    | Ohio2026BankInterestAndDividendsSources['methodId'] | Ohio2026EicEmployeeSources['methodId'] | typeof OHIO_2026_PA_PART_YEAR_RECIPROCAL_METHOD
    | typeof OHIO_2026_PA_WITHHOLDING_REFUND_METHOD | typeof OHIO_2026_RESIDENT_BUSINESS_METHOD;
  readonly sourceCommitment: string;
}
const contexts = new WeakMap<Ohio2026OrdinaryContext, { currentDigest: string; projection: Projection }>();
export function readOhio2026OrdinarySource(context: Ohio2026OrdinaryContext, taxInput: TaxYearInput, sources: unknown): Projection {
  const { scheduleBPartThree: _disclosure, ...input } = taxInput;
  const stored = contexts.get(context);
  if (!stored || stored.currentDigest !== digest({ input, sources })) fail('current original context is missing stale or forged');
  return structuredClone(stored.projection);
}
/** Derive exact source amounts; no caller tax/credit/payment projections are accepted. */
export function calculateOhio2026OrdinarySource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw);
}
/** Spec: state/oh-2026-resident-business-draft.yaml. The W-2s through this method plus one primary cash Schedule C. */
export function calculateOhio2026ResidentBusinessEmployeeSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { residentBusiness: true });
}
export function calculateOhio2026EicEmployeeSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { employeeEic: true });
}
/** Private ordinary employee method with a separately bound actual Box 1 original. */
export function calculateOhio2026UnemploymentEmployeeSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { unemployment: true });
}
/** Private ordinary employee method with separately bound actual direct Treasury coupon evidence. */
export function calculateOhio2026TreasuryCouponEmployeeSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { treasuryCoupon: true });
}

export function calculateOhio2026BankInterestEmployeeSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { bankInterest: true });
}
export function calculateOhio2026CashDividendEmployeeSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { cashDividend: true });
}
export function calculateOhio2026BankInterestAndDividendsSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { bankInterest: true, cashDividend: true });
}
/** Separate admitted method; caller scalars cannot bypass either documentary proof. */
export function calculateOhio2026PaReciprocalEmployeeSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { reciprocal: calculateOhio2026ReciprocalWageSource(input, raw) });
}
/** Full-year Ohio resident with PA withholding refunded by PA. Spec: state/oh-pa-reciprocal-withholding-refund.yaml. */
export function calculateOhio2026PaWithholdingRefundResidentSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { paWithholdingRefund: calculateOhio2026PaWithholdingRefundSource(input, raw) });
}
/** Separately qualify documented move-period reciprocity. */
export function calculateOhio2026PartYearPaReciprocalEmployeeSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { reciprocal: calculateOhio2026PartYearPaReciprocalWageSource(input, raw) });
}
/** Both full current original proofs must succeed; no publicly bindable projection. */
export function calculateOhio2026VaResidentCreditEmployeeSource(input: TaxYearInput, raw: unknown): Ohio2026OrdinaryContext {
  return qualifyEmployee(input, raw, { residentCredit: calculateOhio2026ResidentCreditSource(input, raw) });
}
/** Distinct actual school proof; never manufactures an ordinary no-school packet. */
export function calculateOhio2026EarnedSchoolEmployeeSource(input:TaxYearInput,raw:unknown):Ohio2026OrdinaryContext {
 const parsed=Ohio2026EarnedSchoolDraftSourcesSchema.safeParse(raw);
 if(!parsed.success)fail('complete distinct earned-school parent packet required');
 const {account,currentTiming}=parsed.data.schoolPaymentSources.payments;
 if(account.asOfDate!==currentTiming.asOfDate)fail('actual school account and review observation dates must agree');
 const school=calculateOhio2026SchoolDraftSource(input,parsed.data.schoolSources,currentTiming.asOfDate);
 return qualifyEmployee(input,raw,{school});
}
type EmployeeMethods = {
  reciprocal?: Ohio2026ReciprocalWageContext; residentCredit?: Ohio2026ResidentCreditSourceContext; paWithholdingRefund?: Ohio2026PaWithholdingRefundContext;
  school?: Ohio2026SchoolSourceContext; unemployment?: true; treasuryCoupon?: true; bankInterest?: true; cashDividend?: true; employeeEic?: true; residentBusiness?: true;
};
function qualifyEmployee(input: TaxYearInput, sources: unknown, methods: EmployeeMethods = {}): Ohio2026OrdinaryContext {
  const { methodId, projection } = projectEmployee(input, sources, methods);
  const { scheduleBPartThree: _disclosure, ...originals } = input;
  const currentDigest = digest({ input: originals, sources });
  const context = Object.freeze({ methodId, sourceCommitment: currentDigest });
  contexts.set(context, { currentDigest, projection });
  return context;
}

/** Return only the wage projection. In-year estimates cannot supply a verified tax-account context. */
export function readOhio2026MoverPlanningWages(input: TaxYearInput, sources: unknown, observedOn: string): Projection {
  day(observedOn);
  if (observedOn < '2026-01-01' || observedOn > '2026-12-31' || input.ohioPayments || input.taxpayer.filingStatus !== 'single'
    || input.taxpayer.dependents.length || !input.taxpayer.primary.dateOfBirth || input.taxpayer.primary.dateOfBirth <= '1962-01-01'
    || input.w2s.length !== 2) fail('use two 2026 employers for a single adult under 65 with no dependents or other payments');
  const periods = (input.ohioResidency?.owners[0]?.periods ?? []).slice().sort((left, right) => left.from.localeCompare(right.from));
  if (periods?.length !== 2 || periods[0]?.domicileState !== 'VA' || periods[1]?.domicileState !== 'OH'
    || periods[1].from > observedOn) fail('confirm the actual move from Virginia to Ohio before the observation date');
  const originals = Ohio2026OrdinarySourcesSchema.parse(sources);
  const states = new Set<string>(), employers = new Set<string>();
  for (const employer of originals.employmentOriginals) {
    const w2 = input.w2s[employer.w2Index], reporting = w2?.stateLocalSources?.stateRows;
    const state = reporting?.[0]?.state;
    const period = periods.find(row => row.domicileState === state);
    if (!state || !period || !w2 || reporting?.length !== 1 || !cash(reporting[0]?.wages).eq(cash(w2.wages)) || employer.serviceRows.some(row =>
      row.serviceState !== state || row.from < period.from || row.to > period.to || row.paymentDate < period.from || row.paymentDate > period.to))
      fail('each job must be worked and paid in its state of domicile with one matching W-2 state row');
    states.add(state);
    employers.add(tin(employer.employerTin));
  }
  if (states.size !== 2 || employers.size !== 2) fail('confirm one distinct employer in each state');
  return projectEmployee(input, sources, {}, observedOn).projection;
}

function projectEmployee(taxInput: TaxYearInput, raw: unknown, { reciprocal, residentCredit, school, unemployment, treasuryCoupon, bankInterest, cashDividend, employeeEic, paWithholdingRefund, residentBusiness }: EmployeeMethods, planningObservation?: string): { methodId: Ohio2026OrdinaryContext['methodId']; projection: Projection } {
  const { scheduleBPartThree: _disclosure, ...input } = taxInput;
  const partYearExclusion = reciprocal ? readOhio2026ReciprocalWageSource(reciprocal, input, raw) : undefined;
  const partYearReciprocal = partYearExclusion !== undefined;
  const paidResident = residentCredit ? readOhio2026ResidentCreditSource(residentCredit, input, raw) : undefined;
  if (reciprocal && residentCredit) fail('reciprocal and resident credit methods cannot overlap');
  if (paWithholdingRefund) readOhio2026PaWithholdingRefundSource(paWithholdingRefund, input, raw);
  if (paWithholdingRefund && (reciprocal || residentCredit || school || unemployment || treasuryCoupon || bankInterest || cashDividend || employeeEic)) fail('the PA withholding refund method cannot overlap other methods');
  const schema = residentBusiness ? Ohio2026ResidentBusinessSourcesSchema : school ? Ohio2026EarnedSchoolDraftSourcesSchema
    : paWithholdingRefund ? Ohio2026PaWithholdingRefundSourcesSchema
    : partYearReciprocal ? Ohio2026PaPartYearReciprocalSourcesSchema : reciprocal ? Ohio2026PaReciprocalSourcesSchema
    : residentCredit ? Ohio2026VaResidentCreditSourcesSchema : unemployment ? Ohio2026UnemploymentEmployeeSourcesSchema
    : treasuryCoupon ? Ohio2026TreasuryCouponEmployeeSourcesSchema
    : employeeEic ? Ohio2026EicEmployeeSourcesSchema
    : bankInterest && cashDividend ? Ohio2026BankInterestAndDividendsSourcesSchema
    : bankInterest ? Ohio2026BankInterestEmployeeSourcesSchema : cashDividend ? Ohio2026CashDividendEmployeeSourcesSchema : Ohio2026OrdinarySourcesSchema;
  const parsed = schema.safeParse(raw);
  const resident = OhioResidencyFactsSchema.safeParse(input.ohioResidency);
  const payment = OhioPaymentFactsSchema.safeParse(input.ohioPayments);
  if (!parsed.success || !resident.success || (!planningObservation && !payment.success)) fail('complete confirmed current source packets required');
  const source = parsed.data, facts = resident.data, payments = payment.data;
  const business = residentBusiness ? qualifyResidentBusiness(input, facts, payments?.remainingTaxPayment.status ?? '') : undefined;
  const childReview = 'qualifyingChildReview' in source ? source.qualifyingChildReview : undefined;
  if(school){const whole=Ohio2026EarnedSchoolDraftSourcesSchema.parse(raw);readOhio2026SchoolSource(school,input,whole.schoolSources);if(digest(whole.employmentOriginals)!==digest(whole.schoolSources.employmentOriginals))fail('school and state actual employment originals differ');}
  const taxpayer = TaxpayerSchema.strict().safeParse(input.taxpayer);
  const standard = StandardDeductionFactsSchema.strict().safeParse(input.standardDeductionFacts);
  if (!taxpayer.success || !standard.success || input.taxpayer.taxYear !== 2026 || facts.taxYear !== 2026 || (!planningObservation && payments?.taxYear !== 2026)) fail('actual current2026 taxpayer and source year required');
  const filingStatus = input.taxpayer.filingStatus;
  if (!['single', 'married_filing_jointly'].includes(filingStatus)) fail('other filing statuses need their separate actual method');
  const dependentReview = 'federalDependentReview' in source ? source.federalDependentReview : undefined;
  if (childReview) {
    if (filingStatus !== 'single' || input.taxpayer.dependents?.length !== 1) fail('this EIC method requires a single filer with one actual dependent');
  } else if (!Array.isArray(input.taxpayer.dependents)) fail('actual no-dependent and no EITC-child cohort required');
  else if (input.taxpayer.dependents.length) {
    // Spec state/oh-2026-household-draft.yaml: one exemption per dependent claimed on the federal return (RC5747.025).
    if (schema !== Ohio2026OrdinarySourcesSchema) fail('dependents require the ordinary employee method');
    if (!dependentReview) fail('dependents require the confirmed federal dependent review');
    if (input.taxpayer.dependents.length > 20) fail('a bounded actual dependent inventory is required');
    const identities = new Set([input.taxpayer.primary.ssn, input.taxpayer.spouse?.ssn].filter(ssn => ssn !== undefined).map(tin));
    for (const dependent of input.taxpayer.dependents) {
      if (!dependent.firstName.trim() || !dependent.lastName.trim() || !/^\d{9}$/.test(tin(dependent.ssn)) || identities.has(tin(dependent.ssn))) fail('distinct actual dependent identities required');
      identities.add(tin(dependent.ssn));
      day(dependent.dateOfBirth);
      if (dependent.dateOfBirth > '2026-12-31') fail('an actual dependent born by the end of 2026 is required');
      if (dependent.qualifiesForCTC !== true && dependent.qualifiesForODC !== true) fail('each dependent must be a claimed federal dependent with the child tax credit or the credit for other dependents');
    }
  } else if (dependentReview) fail('a federal dependent review requires actual dependents');
  else if (!('noQualifyingEitcChildrenConfirmed' in source) || source.noQualifyingEitcChildrenConfirmed !== true) fail('actual no-dependent and no EITC-child cohort required');
  const dependentCount = childReview ? 0 : input.taxpayer.dependents.length;
  const holders: Array<'primary' | 'spouse'> = filingStatus === 'married_filing_jointly' ? ['primary', 'spouse'] : ['primary'];
  if (filingStatus === 'single' && input.taxpayer.spouse || filingStatus === 'married_filing_jointly' && !input.taxpayer.spouse) fail('actual filing owner composition differs');
  if (input.taxpayer.spouse && tin(input.taxpayer.primary.ssn) === tin(input.taxpayer.spouse.ssn)) fail('distinct actual joint owners required');
  const sf = standard.data;
  if (sf.primaryCanBeClaimedAsDependent !== false || sf.primaryDeathDate !== null || sf.nonresidentAlien !== false || sf.dualStatusAlien !== false || sf.shortTaxYear !== false
    || filingStatus === 'married_filing_jointly' && (sf.spouseCanBeClaimedAsDependent !== false || sf.spouseDeathDate !== null)) fail('actual completed owner exemption and calendar eligibility required');
  const ownerBirthDates = new Map<'primary' | 'spouse', string>();
  for (const holder of holders) {
    const person = holder === 'primary' ? input.taxpayer.primary : input.taxpayer.spouse;
    if (!person || !/^\d{9}$/.test(tin(person.ssn))) fail('actual current owner identity required');
    day(person.dateOfBirth);
    if (person.dateOfBirth === '1962-01-01' || person.dateOfBirth > '2008-12-31') fail('actual ordinary adult age within the supported range required');
    ownerBirthDates.set(holder, person.dateOfBirth);
  }
  const seniorCreditEligibleByAge = [...ownerBirthDates.values()].some(birthDate => birthDate <= '1961-12-31');
  const seniorCreditHistory = 'seniorCreditHistory' in source ? source.seniorCreditHistory : undefined;
  if (seniorCreditEligibleByAge) {
    if (treasuryCoupon) fail('direct Treasury coupon requires an ordinary employee under 65');
    if (bankInterest) fail('bank interest requires an ordinary employee under 65');
    if (cashDividend) fail('cash dividends require an ordinary employee under 65');
    if (reciprocal || residentCredit || payments?.remainingTaxPayment.status !== 'no_remaining_tax') fail('Ohio senior credit requires the ordinary withholding-only method');
    if (!seniorCreditHistory || seniorCreditHistory.length !== holders.length
      || new Set(seniorCreditHistory.map(row => row.accountHolder)).size !== holders.length
      || seniorCreditHistory.some(row => ownerBirthDates.get(row.accountHolder) !== row.dateOfBirth)) fail('complete owner-bound Ohio senior credit history required');
  } else if (seniorCreditHistory) fail('Ohio senior credit history requires an eligible owner');
  const { ohioResidency: _residency, ohioPayments: _payments, ...originals } = input;
  for (const snapshot of [source.originalFederalSources, facts.originalFederalSources, ...(payments ? [payments.originalFederalSources] : [])]) {
    if (!snapshot || digest(snapshot) !== digest(originals)) fail('current complete original source snapshot is missing or changed');
  }
  const allowed = new Set(['taxpayer', 'w2s', 'standardDeductionFacts', 'ohioResidency', 'ohioPayments']);
  if (childReview) allowed.add('eic');
  if (unemployment) allowed.add('form1099G');
  // Spec state/oh-pa-reciprocal-bank-interest.yaml: an ordinary bank account beside the full-year PA methods.
  const besidePa = ((reciprocal && !partYearReciprocal) || paWithholdingRefund) && 'bankInterestOriginal' in source && source.bankInterestOriginal !== undefined
    ? (paWithholdingRefund ? 'pa_withholding_refund' as const : 'pa_reciprocal' as const) : undefined;
  if (partYearReciprocal && Array.isArray(input.form1099Int) && input.form1099Int.length)
    fail('bank interest (1099-INT) beside the part-year PA reciprocal method needs the move-date allocation of the bank credits next to the line 14 split, which is not built');
  if (treasuryCoupon || bankInterest || besidePa) allowed.add('form1099Int');
  if (cashDividend) allowed.add('form1099Div');
  if (business) allowed.add('scheduleC');
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || allowed.has(key)) continue;
    if(school)continue; // The current opaque school proof has independently checked every original key.
    if (federalDocumentCollections.has(key) && Array.isArray(value) && value.length === 0) continue;
    // Spec state/oh-employee-entity.yaml#bank-interest-reciprocal: name the missing combination.
    if (key === 'form1099Int' && (reciprocal || partYearReciprocal || paWithholdingRefund)) fail('bank interest (1099-INT) beside the PA reciprocal or PA withholding refund method needs its bank-interest original (the Form 1099-INT boxes and the dated bank credits)');
    fail('retained other originals require their separate actual method even at zero');
  }
  if (!Array.isArray(input.w2s) || !input.w2s.length || input.w2s.length > 20 || source.employmentOriginals.length !== input.w2s.length) fail('complete bounded current W2 and employment inventory required');
  if (facts.allFederalSourcesIncludedConfirmed !== true || facts.noBusinessIncomeConfirmed !== !business || facts.businessSources || !reciprocal && facts.reciprocalWageSources || facts.residentCreditSources
    || (school ? facts.schoolDistrictStatus !== 'actual_district_sources_required' : facts.schoolDistrictStatus !== 'no_ohio_taxing_district_residency')) fail('business reciprocal resident-credit or school sources require their separate method');
  if (facts.owners.length !== holders.length || new Set(facts.owners.map(o => o.accountHolder)).size !== holders.length || holders.some(h => !facts.owners.some(o => o.accountHolder === h))) fail('complete actual current residency owners required');
  if (facts.owners.some(owner => owner.periods.some(period => !Ohio2026OrdinaryStateSchema.safeParse(period.domicileState).success))) fail('actual domestic domicile state required');
  const unemploymentAmounts = 'unemploymentOriginal' in source ? qualifyUnemployment(input, facts, source.unemploymentOriginal) : undefined;
  const coupon = 'treasuryCouponOriginal' in source ? qualifyTreasuryCoupon(input, facts, source.treasuryCouponOriginal) : undefined;
  const bank = besidePa && 'bankInterestOriginal' in source && source.bankInterestOriginal
    ? qualifyBankInterest(input, facts, { methodId: source.methodId, bankInterestOriginal: source.bankInterestOriginal }, besidePa)
    : 'bankInterestOriginal' in source && !besidePa && source.bankInterestOriginal ? qualifyBankInterest(input, facts, { methodId: source.methodId, bankInterestOriginal: source.bankInterestOriginal }) : undefined;
  const dividend = 'cashDividendOriginal' in source ? qualifyCashDividends(input, facts, source) : undefined;
  const federalInterestDividends = coupon ?? (bank?.box1 ?? new Decimal(0)).plus(dividend?.box1a ?? 0);
  const residentInterestDividends = coupon ?? (bank?.residentAmount ?? new Decimal(0)).plus(dividend?.residentAmount ?? 0);
  const wageTotals = { primary: new Decimal(0), spouse: new Decimal(0) };
  const residentWages = { primary: new Decimal(0), spouse: new Decimal(0) };
  const nonresidentWages = { primary: new Decimal(0), spouse: new Decimal(0) };
  let withholding = unemploymentAmounts?.ohioWithholding ?? new Decimal(0);
  const indexes = new Set<number>(), documentIds = new Set<string>();
  const originalW2References = new Set<string>();
  // Spec state/oh-2026-household-draft.yaml: documented midyear jobs also carry the bank interest method and an actual balance payment.
  const allowEmploymentBoundaryGaps = (schema === Ohio2026OrdinarySourcesSchema || childReview !== undefined || schema === Ohio2026BankInterestEmployeeSourcesSchema)
    && (planningObservation !== undefined || ['no_remaining_tax', 'actual_payment'].includes(payments?.remainingTaxPayment.status ?? ''));
  const yearStart = day('2026-01-01'), nextYearStart = day('2027-01-01');
  for (const employment of source.employmentOriginals) {
    const index = employment.w2Index, w2 = input.w2s[index];
    if (indexes.has(index) || !w2 || !W2Schema.strict().safeParse(w2).success || w2.taxYear !== 2026 || w2.accountHolder !== employment.accountHolder || !holders.includes(employment.accountHolder)) fail('each current original W2 owner year and index required once');
    indexes.add(index);
    const owner = facts.owners.find(o => o.accountHolder === employment.accountHolder);
    const employerTin = tin(w2.employer.ein);
    if (!owner || !/^\d{9}$/.test(employerTin) || tin(employment.employerTin) !== employerTin || identity(employment.employerName) !== identity(w2.employer.name)) fail('actual current employer identity differs');
    // Spec state/oh-employee-entity.yaml: an ordinary employee of any employer form; a 20%-or-more pass-through owner holds.
    const entityHold = ohioEmployeeEntityHold(employment, reciprocal || partYearReciprocal ? 'reciprocal' : 'ordinary');
    if (entityHold) fail(entityHold);
    const reporting = w2.stateLocalSources;
    if (!reporting) fail('complete actual W-2 state and local source packet required');
    const actual = calculateW2StateLocalSources(input, index, reporting);
    const originalReference = reporting.sourceReference.normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();
    const originalKey = JSON.stringify([employment.accountHolder, employerTin, originalReference]);
    if (originalW2References.has(originalKey)) fail('reconcile a repeated W-2 original reference for the same taxpayer and employer');
    originalW2References.add(originalKey);
    // Spec state/oh-2026-mover-nonresident-draft.yaml: the owner's other actual nonreciprocal domicile state
    // may report its own withholding; it is never an Ohio payment and is bounded by non-Ohio-period payroll below.
    const domicileRow = (row: { state: string; withheld: Decimal }) => !school && !residentCredit && !reciprocal && !paWithholdingRefund && !row.withheld.isZero()
      && row.state !== 'OH' && !['IN', 'KY', 'MI', 'PA', 'WV'].includes(row.state) && owner.periods.some(period => period.domicileState === row.state);
    if ((!school && (actual.localRows.length || !cash(w2.localTaxWithheld).isZero() || !cash(w2.localWages).isZero()))
      || actual.stateRows.some(row => row.state !== 'OH' && !(residentCredit && row.state === 'VA')
        && !((reciprocal || paWithholdingRefund) && row.state === 'PA') && !row.withheld.isZero() && !domicileRow(row))) fail('local school or other-state tax source requires its separate method');
    const otherDomicileRowWages = actual.stateRows.filter(domicileRow).reduce((sum, row) => sum.plus(row.wages), new Decimal(0));
    let nonOhioPeriodWages = new Decimal(0);
    withholding = withholding.plus(actual.stateRows.filter(row => row.state === 'OH').reduce((sum, row) => sum.plus(row.withheld), new Decimal(0)));
    // Spec state/oh-w2-box12-retirement-codes.yaml: elective deferrals (D, E, G, S) are already outside box 1 and
    // designated Roth amounts (AA, BB) already inside it; Ohio line 1 is federal AGI, so they only need known amounts.
    // Code W stays held: Ohio needs no HSA fact, but federal AGI (Ohio line 1) adds back employer contributions above
    // the Form 8889 Part I limit, which turns on HDHP coverage months and type that this draft does not collect.
    for (const key of ['box12CodeD', 'box12CodeE', 'box12CodeG', 'box12CodeS', 'box12CodeAA', 'box12CodeBB'] as const) cash(w2[key]);
    if (!cash(w2.box12CodeW).isZero()) fail('box 12 code W employer HSA contributions need the separate Form 8889 method: federal AGI includes any code W amount above the Form 8889 Part I HDHP coverage limit');
    for (const key of ['socialSecurityTips', 'allocatedTips', 'box10DependentCareBenefits', 'box12CodeF', 'box12CodeH', 'box12CodeEE', 'box12CodeT'] as const) if (!cash(w2[key]).isZero()) fail('actual nonspecial W2 boxes including known zero required');
    for (const key of ['federalWithheld', 'socialSecurityWages', 'socialSecurityWithheld', 'medicareWages', 'medicareWithheld'] as const) cash(w2[key]);
    if (w2.box12CodeQ !== undefined && cash(w2.box12CodeQ).gt(0)) fail('reported combat pay requires its separate military compensation method');
    if (w2.militaryService || (w2.box12CodeP !== undefined && !cash(w2.box12CodeP).isZero()) || w2.box12CodeTP !== undefined || w2.box12CodeTT !== undefined || w2.treasuryTippedOccupationCodes !== undefined) fail('special compensation requires its separate source method');
    let wages = new Decimal(0);
    let next = allowEmploymentBoundaryGaps ? undefined : yearStart;
    for (const row of [...employment.serviceRows].sort((a, b) => a.from.localeCompare(b.from))) {
      const id = identity(row.sourceId), document = identity(row.sourceReference);
      if (documentIds.has(`id:${id}`) || documentIds.has(`ref:${document}`)) fail('duplicate actual payroll originals');
      documentIds.add(`id:${id}`); documentIds.add(`ref:${document}`);
      const from = day(row.from), to = day(row.to), paid = day(row.paymentDate);
      if (from < yearStart || (next !== undefined && from !== next) || to < from || to >= nextYearStart || paid >= nextYearStart || paid < to) {
        fail('complete unique current-year service and payment periods required');
      }
      // Spec state/oh-employee-entity.yaml#pay-crossing-move: IT NRC line 1 (2025 booklet p.36) takes compensation "paid to you
      // while you were an Ohio resident", so a non-reciprocal paycheck whose service straddles the move or precedes it is
      // classified by its payment date. The reciprocal methods keep service and payment inside one domicile period.
      // A move from or to a reciprocity state (IN, KY, MI, PA, WV) keeps the strict rule: there line 14 follows where the
      // pay was earned, and the booklet does not say how a straddling paycheck splits.
      const reciprocityMove = reciprocal || partYearReciprocal || paWithholdingRefund
        || owner.periods.some(p => ['IN', 'KY', 'MI', 'PA', 'WV'].includes(p.domicileState));
      const period = owner.periods.find(p => row.from >= p.from && row.to <= p.to && row.paymentDate >= p.from && row.paymentDate <= p.to)
        ?? (reciprocityMove ? undefined : owner.periods.find(p => row.paymentDate >= p.from && row.paymentDate <= p.to));
      if (!period) fail('compensation whose service or payment crosses a move from or to a reciprocity state (IN, KY, MI, PA, WV) needs its separate reciprocal timing method (Schedule of Adjustments line 14 follows where the pay was earned)');
      if (!reciprocal && row.serviceState === 'OH' && ['IN', 'KY', 'MI', 'PA', 'WV'].includes(period.domicileState)) {
        fail('actual reciprocal compensation requires its separate current method');
      }
      const value = cash(row.wages);
      wages = wages.plus(value);
      if (period.domicileState !== 'OH') nonOhioPeriodWages = nonOhioPeriodWages.plus(value);
      if (period.domicileState === 'OH') residentWages[employment.accountHolder] = residentWages[employment.accountHolder].plus(value);
      else if (row.serviceState === 'OH' && !partYearReciprocal) nonresidentWages[employment.accountHolder] = nonresidentWages[employment.accountHolder].plus(value);
      next = to + 86400000;
    }
    if ((!allowEmploymentBoundaryGaps && next !== nextYearStart) || !wages.eq(cash(w2.wages))) {
      fail('complete actual service wages differ from original W2');
    }
    // Spec state/oh-official-review-hold.yaml#other-state-box16: another state's box 16 can exceed box 1 (NJ adds 403(b)
    // and 457 deferrals); a W-2 paid only outside the Ohio period cannot overlap Ohio resident-period payroll.
    if (otherDomicileRowWages.gt(nonOhioPeriodWages) && wages.gt(nonOhioPeriodWages)) fail('wages reported to another state overlap Ohio resident-period payroll; the resident credit requires its separate method');
    wageTotals[employment.accountHolder] = wageTotals[employment.accountHolder].plus(wages);
  }
  for (const owner of facts.owners) {
    if (!owner.amounts || owner.stateAdditions === undefined || owner.stateDeductions === undefined || owner.stateAdditions.length || owner.stateDeductions.length) fail('complete actual zero state adjustment and category sources required');
    for (const category of ohioNrcCategories) {
      const row = owner.amounts[category];
      // Spec state/oh-2026-resident-business-draft.yaml: the full-year resident's Schedule C profit (other income) and
      // deductible half SE (federal adjustments) are all resident amounts.
      const businessAmount = category === 'otherIncome' ? business?.netProfit : category === 'federalAdjustments' ? business?.deductibleHalf : undefined;
      const actualFederal = category === 'wages' ? wageTotals[owner.accountHolder] : category === 'unemployment' ? unemploymentAmounts?.box1 ?? 0
        : category === 'interestDividends' ? federalInterestDividends : businessAmount ?? 0;
      const actualResident = category === 'wages' ? residentWages[owner.accountHolder] : category === 'unemployment' ? unemploymentAmounts?.residentAmount ?? 0
        : category === 'interestDividends' ? residentInterestDividends : businessAmount ?? 0;
      if (!cash(row.federalAmount).eq(actualFederal)
        || !cash(row.residentAmount).eq(actualResident)
        || !cash(row.nonresidentOhioAmount).eq(category === 'wages' ? nonresidentWages[owner.accountHolder] : 0)) {
        fail(business ? 'the Ohio income allocation differs from the W-2 and Schedule C originals' : 'current actual source categories and service allocation differ');
      }
    }
  }
  const federalWages = wageTotals.primary.plus(wageTotals.spouse);
  const federalAgi = roundDollar(federalWages.plus(unemploymentAmounts?.box1 ?? 0).plus(federalInterestDividends)
    .plus(business ? business.netProfit.minus(business.deductibleHalf) : 0));
  // Apply the exact statutory subtractions before rounding Ohio AGI.
  const ohioAgi = partYearReciprocal ? roundDollar(federalWages.minus(partYearExclusion))
    : coupon ? roundDollar(federalWages) : federalAgi;
  // With dependents, any of them could be an EITC child: require AGI past the three-or-more-child phaseout.
  const childColumn = dependentCount ? 3 : 0;
  const cutoff = filingStatus === 'married_filing_jointly' ? FEDERAL_2026_INDEXED.eitc.completedPhaseOutMFJ[childColumn] : FEDERAL_2026_INDEXED.eitc.completedPhaseOutSingleHoH[childColumn];
  if (!childReview && (!cutoff || federalAgi.lt(cutoff))) {
    fail(dependentCount ? 'dependents with federal AGI below the completed 2026 EITC phaseout for three or more children need the separate EIC method' : 'actual EITC requires its separate eligible-income method');
  }
  calculateOhioITNRC({ taxYear: 2026, filingStatus, federalAgi, ohioAgi, taxRemainingBeforeResidencyCredits: '0', residencyFacts: facts,
    expectedFederalCategories: Object.fromEntries(ohioNrcCategories.map(category => [category,
      category === 'wages' ? roundDollar(federalWages) : category === 'unemployment' ? unemploymentAmounts?.box1 ?? '0'
        : category === 'interestDividends' ? roundDollar(federalInterestDividends)
        : business && category === 'otherIncome' ? roundDollar(business.netProfit) : business && category === 'federalAdjustments' ? roundDollar(business.deductibleHalf) : '0'])) });
  if (schema === Ohio2026OrdinarySourcesSchema || paWithholdingRefund || reciprocal || residentCredit || unemployment || treasuryCoupon || bankInterest || cashDividend || childReview || business) {
    assertOhio2026PrimaryResidencyDeclaration(input.taxpayer, facts);
  }
  const actualBalancePayment = payments?.remainingTaxPayment.status === 'actual_payment';
  // Spec state/oh-pa-reciprocal-withholding-refund.yaml#ohio-balance-due-2026: an Ohio resident whose employer withheld
  // PA tax instead of Ohio tax owes the Ohio balance; the statutory timely balance of at most 500 is admitted here.
  if (actualBalancePayment && (reciprocal || residentCredit || unemployment || treasuryCoupon || (cashDividend && bankInterest) || childReview || business)) {
    fail('actual small balance payment needs the ordinary employee method');
  }
  const observedThrough = planningObservation ?? (payments ? validateOhio2026OrdinaryPaymentSources(input, payments) : fail('confirmed Ohio payment originals required'));
  if (source.employmentOriginals.some(employment => employment.serviceRows.some(row => row.paymentDate > observedThrough))) {
    fail('actual payroll payment date is later than the confirmed or current local observation');
  }
  const federalEic = childReview ? qualifyFederalEic(input, childReview, federalWages, observedThrough) : undefined;
  const methodId = 'methodId' in source ? source.methodId : 'oh-2026-ordinary-employee-draft-v1';
  return { methodId, projection: { ...(actualBalancePayment ? {actualBalancePayment: true as const, originalWithholding: withholding.toFixed()} : {}), filingStatus: filingStatus as Projection['filingStatus'], federalAgi: federalAgi.toFixed(), ...(reciprocal ? { reciprocalWageExclusion: partYearExclusion ?? roundDollar(nonresidentWages.primary).toFixed() } : {}), ...(paidResident ? { residentCreditIncome: paidResident.income, residentCreditTaxPaid: paidResident.taxPaid } : {}), withholding: roundDollar(withholding).toFixed(), eligibleExemptions: holders.length + dependentCount + (federalEic === undefined ? 0 : 1),
    ...(dependentCount ? { federalDependents: dependentCount } : {}),
    ...(federalEic === undefined ? {} : { federalEarnedIncomeCredit: federalEic.toFixed() }),
    ...(partYearReciprocal ? { partYearReciprocalOhioAgi: ohioAgi.toFixed() } : {}),
    ...(business ? { residentBusiness: { netProfit: business.netProfit.toFixed(), deductibleHalf: business.deductibleHalf.toFixed() } } : {}),
    ...(coupon ? { treasuryCoupon: { deduction: coupon.toFixed(), ohioAgi: ohioAgi.toFixed() } } : {}),
    ...(unemploymentAmounts?.ohioWithholding.gt(0) ? { unemploymentWithholding: unemploymentAmounts.ohioWithholding.toFixed() } : {}),
    ...(bank ? { bankInterestOhioAllocation: bank.residentAmount.toFixed() } : {}),
    ...(dividend ? { cashDividendOhioAllocation: dividend.residentAmount.toFixed() } : {}),
    ...(seniorCreditEligibleByAge ? { seniorCreditEligibleByAge: true as const } : {}), primaryQualifyingIncome: wageTotals.primary.toFixed(),
    ...(filingStatus === 'married_filing_jointly' ? { spouseQualifyingIncome: wageTotals.spouse.toFixed() } : {}), residency: structuredClone(facts) } };
}
