/** Spec: spec/state/oh-2026-retirement-draft.yaml#guided-post-year-retirement-estimate. */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import { calculateOhio2026RetirementDraft } from '@/engine/state/oh-2026-retirement-draft';
import { calculateSocialSecurityBenefitsWorksheet } from '@/engine/forms/social-security-benefits-worksheet';
import { reconcileRetirementBenefits } from '@/engine/forms/ordinary-retirement-benefits';
import { OHIO_2026_RETIREMENT_METHOD } from '@/models/ohio-2026-retirement-draft';
import { ohioNrcCategories, type OhioResidencyFacts } from '@/models/ohio-residency';
import { TaxYearInputSchema, type TaxYearInput } from '@/models/inputs';
import { currentLocalCivilDate, isActualDate } from '@/utils/civil-date';
import { d } from '@/utils/decimal';
import { buildTaxInputFromGuidedData } from './guided-interview-bridge';
import type { GuidedFlowState } from './guided-interview-flow';
import { meaningful } from './guided-federal-ordinary-paper-sources';
import { buildGuidedOhioResidencyFacts } from './guided-ohio-residency-facts';
import { readRetirementBenefit } from './guided-retirement-benefits';
import { isGuidedSyntheticDocument } from './workspace-status-copy';

export interface Ohio2026RetirementReviewDraft {
  observedOn: string;
  creditHistoryReference: string;
  originalsLocation: '' | 'separate-paper' | 'uploaded';
  originalsChecked: boolean | null;
  retirementFactsChecked: boolean | null;
  completeOhioRecords: boolean | null;
  pensionId?: string;
  ohioPayerId?: string;
  ssaId?: string;
  medicarePremiums?: string;
  pensionSha256?: string;
  ssaSha256?: string;
  confirmation?: string;
}

export const emptyOhio2026RetirementReview: Ohio2026RetirementReviewDraft = {
  observedOn: '', creditHistoryReference: '', originalsLocation: '', originalsChecked: null, retirementFactsChecked: null, completeOhioRecords: null,
};

export function hasGuidedOhio2026Retirement(state: GuidedFlowState) {
  const { stateCode, filingStatus, incomeTypes, lifeEvents } = state.segmentation;
  return state.taxYear === 2026 && stateCode === 'OH' && filingStatus === 'single' && incomeTypes.length === 2 &&
    incomeTypes.includes('retirement') && incomeTypes.includes('social-security') && lifeEvents.every(event => event === 'additional-deductions');
}

export function currentOhioRetirementDocuments(documents: readonly WorkspaceDocumentRecord[]) {
  return documents.filter(doc => !isGuidedSyntheticDocument(doc) && !doc.matchedFixtureId && doc.kind !== 'training-scenario' &&
    (doc.taxYear === 2026 || doc.taxYear == null));
}

const stateSources = new Set([
  'ohio2026Retirement', 'ohioResidency', 'stateEstimatedPayments', 'additionalStateWithholding', 'additionalStateWithholdingEntries',
]);
const federalSources = new Set(['taxpayer', 'standardDeductionFacts', 'w2s', 'form1099R', 'formSSA1099', 'scheduleBPartThree',
  'deductionElection', 'schedule1A', 'socialSecurityFacts', 'childTaxCredit']);
const zeroPensionFields = ['capitalGainIncluded',
  'excessContributionEarnings', 'eligibleGovernmental457bTransferredFromQualifiedPlanTaxableAmount', 'rothConversionAmount',
  'rothIraRolledOverAmount', 'qualifiedCharitableDistribution', 'stateTaxWithheld', 'localTaxWithheld',
  'retiredPublicSafetyOfficerInsurancePremiums'] as const satisfies readonly (keyof NonNullable<TaxYearInput['form1099R']>[number])[];

function sameText(first: string, second: string) {
  return first.trim().replace(/\s+/gu, ' ').toUpperCase() === second.trim().replace(/\s+/gu, ' ').toUpperCase();
}

function currentInput(state: GuidedFlowState): TaxYearInput {
  const parsed = TaxYearInputSchema.safeParse(buildTaxInputFromGuidedData(state));
  if (!parsed.success) throw new Error('Complete your identity and both confirmed retirement statements before reviewing Ohio.');
  const input = parsed.data;
  const { deductionElection, schedule1A, socialSecurityFacts, childTaxCredit } = input;
  if (Object.entries(input).some(([key, value]) => !federalSources.has(key) && meaningful(value)) ||
      (deductionElection !== undefined && deductionElection !== 'automatic' && deductionElection !== 'standard') ||
      (schedule1A && (schedule1A.employeeTips.length || schedule1A.businessTips.length || schedule1A.overtime.length ||
        schedule1A.vehicleLoans.length || meaningful(schedule1A.excludedPuertoRicoIncome) || meaningful(schedule1A.form4563Exclusion))) ||
      (socialSecurityFacts && (!socialSecurityFacts.sourceFactsConfirmed ||
        meaningful(socialSecurityFacts.puertoRicoIncomeExclusion) || meaningful(socialSecurityFacts.americanSamoaIncomeExclusion))) ||
      meaningful(childTaxCredit)) {
    throw new Error('Review additional state or federal records separately before using the ordinary Ohio retirement estimate.');
  }
  return input;
}

function prepareOhioRetirement(state: GuidedFlowState, draft: Ohio2026RetirementReviewDraft, documents: readonly WorkspaceDocumentRecord[]) {
  if (!hasGuidedOhio2026Retirement(state)) throw new Error('Use the single full-year Ohio retirement interview for 2026.');
  const asOf = draft.observedOn;
  if (typeof asOf !== 'string' || !isActualDate(asOf) || asOf < '2027-01-01' || asOf > currentLocalCivilDate()) {
    throw new Error('Use an actual Ohio account review date from January 1, 2027 through today.');
  }
  if (typeof draft.medicarePremiums !== 'string' || !/^\d+(?:\.\d{1,2})?$/u.test(draft.medicarePremiums.trim().replaceAll(',', ''))) {
    throw new Error('Enter the actual Medicare premium amount shown on the original SSA-1099, including zero.');
  }
  if (draft.originalsChecked !== true || draft.retirementFactsChecked !== true || draft.completeOhioRecords !== true || typeof draft.creditHistoryReference !== 'string' ||
      !draft.creditHistoryReference.trim() || !['separate-paper', 'uploaded'].includes(draft.originalsLocation)) {
    throw new Error('Confirm both originals, complete Ohio account and credit records, and where you keep your originals.');
  }
  const data = state.sectionData['state-return'];
  if (!data || Object.entries(data).some(([key, value]) => !stateSources.has(key) && meaningful(value)) ||
      data.stateEstimatedPayments?.length || data.additionalStateWithholdingEntries?.length || meaningful(data.additionalStateWithholding)) {
    throw new Error('Reconcile other retained Ohio payment, income, school district, or credit records separately.');
  }
  const input = currentInput(state);
  const domicile = buildGuidedOhioResidencyFacts(data.ohioResidency, input);
  const owner = domicile.owners[0];
  const rawOwner = data.ohioResidency?.owners[0];
  if (!owner || !rawOwner || rawOwner.stateAdditions.length || rawOwner.stateDeductions.length ||
      data.ohioResidency?.residentCreditSources || data.ohioResidency?.unemploymentPaymentSource || data.ohioResidency?.unemploymentPaymentSchedule) {
    throw new Error('Confirm your full-year Ohio domicile and complete adjustment records.');
  }
  const pension = input.form1099R?.[0];
  const ssa = input.formSSA1099?.[0];
  const pensionSource = state.sectionData['income-retirement'];
  const row = pensionSource?.entries[0];
  if (input.w2s.length || input.form1099R?.length !== 1 || !pension || pensionSource?.entries.length !== 1 || !row ||
      pensionSource.basisSources || row.sourceFactsConfirmed !== true || row.taxableAmountConfirmed !== true ||
      row.stateTaxReporting !== 'single' || row.state !== 'OH' || !pension.stateWithheld || !pension.stateDistribution || !pension.taxableAmount || row.localTaxReporting !== 'none' ||
      row.additionalWorksheetRequired !== false || row.eligibleGovernmental457bPlan !== false ||
      row.qualifiedJointSurvivorAnnuity !== false || row.militaryPensionOrSurvivorBenefit !== false ||
      row.requiresIraConfirmation || row.requiresCodeConfirmation || row.otherRetirementWorksheetRequired ||
      [row.netUnrealizedAppreciation, row.otherSourceAmount, row.inPlanRothRolloverAmount].some(meaningful) ||
      !pension.accountReference || !pension.payerTin || !ssa || input.formSSA1099?.length !== 1 ||
      zeroPensionFields.some(key => meaningful(pension[key])) || pension.trumpAccount !== false ||
      d(pension.federalWithheld).plus(pension.stateWithheld).gt(pension.grossDistribution)) {
    throw new Error('Use one confirmed ordinary employer pension with its only state row for Ohio and one confirmed SSA-1099.');
  }
  const person = input.taxpayer.primary;
  const retirement = readRetirementBenefit(state, { recipientSsn: person.ssn,
    medicarePremiums: draft.medicarePremiums.trim().replaceAll(',', ''),
    retirementOnlyConfirmed: true, noOtherItemsConfirmed: true }, input.formSSA1099);
  reconcileRetirementBenefits(input.taxpayer, pension.taxableAmount, retirement.statement, retirement.evidence, pension.accountReference);
  if (!d(retirement.statement.benefitsRepaid).isZero() || !sameText(retirement.statement.recipient, `${person.firstName} ${person.lastName}`)) {
    throw new Error('Review one current Social Security statement for the primary taxpayer with no repayment.');
  }
  const currentDocs = currentOhioRetirementDocuments(documents);
  if (draft.originalsLocation === 'separate-paper' && currentDocs.length) {
    throw new Error('Review the current or unresolved uploaded sources before using separately held originals.');
  }
  if (draft.originalsLocation === 'uploaded' && (
      currentDocs.length !== 2 || !currentDocs.some(doc => doc.id === draft.pensionId && doc.kind === '1099-r' && doc.taxYear === 2026) ||
      !currentDocs.some(doc => doc.id === draft.ssaId && (doc.kind === 'ssa-1099' || doc.kind === 'unknown') && doc.taxYear === 2026) ||
      typeof draft.ohioPayerId !== 'string' || !/^[0-9A-Z-]{1,30}$/u.test(draft.ohioPayerId.trim().toUpperCase()))) {
    throw new Error('Select the sole current Form 1099-R and SSA-1099 and enter the Ohio payer ID from Box 15. Resolve other uploads first.');
  }
  const worksheet = calculateSocialSecurityBenefitsWorksheet({
    taxYear: 2026, filingStatus: 'single', benefitsReceived: d(ssa.netBenefits), otherIncome: d(pension.taxableAmount), taxExemptInterest: d(0),
  });
  const amounts = Object.fromEntries(ohioNrcCategories.map(category => {
    const amount = category === 'pensions' ? pension.taxableAmount : category === 'otherIncome' ? worksheet.taxableBenefits.toFixed() : '0';
    const entered = rawOwner.amounts?.[category];
    const expected = { federalAmount: amount, residentAmount: amount, nonresidentOhioAmount: '0' };
    for (const [key, value] of Object.entries(expected) as [keyof typeof expected, string][]) {
      const actual = entered?.[key]?.trim().replaceAll(',', '');
      if (actual && (!/^-?\d+(?:\.\d{1,2})?$/u.test(actual) || !d(actual).eq(value))) {
        throw new Error('Reconcile retained Ohio allocations with these confirmed retirement statements.');
      }
    }
    return [category, { ...expected, sourceReference: entered?.sourceReference?.trim() ||
      (category === 'otherIncome' ? retirement.statement.accountReference : pension.accountReference) }];
  })) as NonNullable<OhioResidencyFacts['owners'][number]['amounts']>;
  const ordinaryPension = { ...pension };
  for (const key of zeroPensionFields) Reflect.deleteProperty(ordinaryPension, key);
  // The engine accepts the schema's empty arrays alongside these originals.
  // Keep only this method's sources after checking the complete Guided input.
  const originalKeys = new Set(['taxpayer', 'standardDeductionFacts', 'w2s', 'form1099R', 'formSSA1099']);
  const originals: TaxYearInput = { ...input, w2s: [], form1099R: [ordinaryPension],
    formSSA1099: [{ ...ssa, sourceId: retirement.statement.accountReference,
      sourceTaxYear: Number(retirement.statement.sourceTaxYear), accountHolder: retirement.statement.beneficiaryRole }] };
  for (const [key, value] of Object.entries(originals)) {
    if (!originalKeys.has(key) && !(Array.isArray(value) && value.length === 0)) Reflect.deleteProperty(originals, key);
  }
  const result = calculateOhio2026RetirementDraft({ ...originals, ohioResidency: { ...domicile,
    originalFederalSources: originals, owners: [{ ...owner, amounts }] } }, {
    methodId: OHIO_2026_RETIREMENT_METHOD, taxYear: 2026, sourceReference: draft.creditHistoryReference, sourceFactsConfirmed: true,
    originalTaxInput: originals, allIncomeAndAdjustmentOriginalsIncludedConfirmed: true, noOtherIncomeOrAdjustmentSourcesConfirmed: true,
    noOtherOhioAdditionsOrDeductionsConfirmed: true, noOtherOhioCreditSourcesConfirmed: true,
    noOtherStateTaxOnOhioResidentIncomeConfirmed: true, noTaxingSchoolDistrictResidencyConfirmed: true,
    noOtherPaymentOrRefundableCreditSourcesConfirmed: true,
    pensionOriginal: { sourceReference: pension.accountReference, sourceTaxYear: 2026, payer: pension.payer,
      employerPensionNotIraConfirmed: true, receivedOnAccountOfRetirementConfirmed: true, periodicPaymentsNoLumpSumDistributionElectionConfirmed: true },
    socialSecurityOriginal: { sourceReference: retirement.statement.accountReference, sourceTaxYear: 2026,
      titleIIBenefitsConfirmed: true, noBenefitsForEarlierYearsConfirmed: true },
    seniorCreditHistory: { sourceReference: draft.creditHistoryReference, completeOhioCreditHistoryConfirmed: true,
      noPriorSeniorLumpSumElectionConfirmed: true, noRetirementLumpSumElectionConfirmed: true },
  });
  const confirmation = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([result.sourceCommitment, asOf,
    draft.originalsLocation, draft.pensionId ?? null, draft.ohioPayerId ?? null, draft.ssaId ?? null, draft.medicarePremiums ?? null,
    draft.pensionSha256 ?? null, draft.ssaSha256 ?? null,
  ]))));
  return { result, confirmation, pension, retirement, asOf };
}

async function checkOhioRetirementOriginals(state: GuidedFlowState, draft: Ohio2026RetirementReviewDraft,
  prepared: ReturnType<typeof prepareOhioRetirement>, cacheId: string | null) {
  const { getCachedWorkspaceDocumentFile } = await import('./workspace-document-file-cache');
  const { inspectEmployerPensionCopyB } = await import('./ordinary-pension-copy-b');
  const { readSsaOriginal } = await import('./ordinary-ssa-original');
  const { pension, retirement: { statement, evidence } } = prepared;
  if (!cacheId || !draft.pensionId || !draft.ssaId || !draft.ohioPayerId) {
    throw new Error('Restore both original retirement PDF files in this browser.');
  }
  const file = await getCachedWorkspaceDocumentFile(cacheId, draft.pensionId);
  if (!file) throw new Error('Restore the original Form 1099-R PDF in this browser.');
  const [pensionSha256, ssa] = await Promise.all([
    inspectEmployerPensionCopyB(file, state, { recipientName: statement.recipient, recipientTinLast4: statement.beneficiaryTaxIdLast4 },
      { withheld: pension.stateWithheld ?? '', jurisdictionAndPayer: `OH ${draft.ohioPayerId.trim().toUpperCase()}`, distribution: pension.stateDistribution ?? '' }),
    readSsaOriginal(cacheId, draft.ssaId, { taxYear: 2026, recipient: statement.recipient, ssn: evidence.recipientSsn,
      benefitsPaid: statement.benefitsPaid, benefitsRepaid: statement.benefitsRepaid, netBenefits: statement.netBenefits,
      federalWithheld: statement.federalWithheld, medicarePremiums: evidence.medicarePremiums }, draft.ssaSha256),
  ]);
  if (pensionSha256 === ssa.attachment.sha256 || (draft.pensionSha256 && pensionSha256 !== draft.pensionSha256)) {
    throw new Error('The confirmed original pension PDF has changed. Recheck both original files.');
  }
  return { pensionSha256, ssaSha256: ssa.attachment.sha256 };
}

export async function confirmGuidedOhio2026Retirement(state: GuidedFlowState, draft: Ohio2026RetirementReviewDraft,
  documents: readonly WorkspaceDocumentRecord[], cacheId: string | null) {
  const next = { ...draft, pensionSha256: undefined, ssaSha256: undefined };
  const prepared = prepareOhioRetirement(state, next, documents);
  if (next.originalsLocation === 'uploaded') Object.assign(next, await checkOhioRetirementOriginals(state, next, prepared, cacheId));
  return { ...next, confirmation: prepareOhioRetirement(state, next, documents).confirmation };
}

export async function reviewGuidedOhio2026Retirement(state: GuidedFlowState, draft: Ohio2026RetirementReviewDraft,
  documents: readonly WorkspaceDocumentRecord[], cacheId: string | null) {
  const prepared = prepareOhioRetirement(state, draft, documents);
  if (!draft.confirmation || prepared.confirmation !== draft.confirmation) {
    throw new Error('Ohio retirement facts changed. Confirm the current records again.');
  }
  if (draft.originalsLocation === 'uploaded') {
    if (!draft.pensionSha256 || !draft.ssaSha256) throw new Error('Reconfirm both current original PDFs.');
    await checkOhioRetirementOriginals(state, draft, prepared, cacheId);
  }
  return { result: prepared.result, asOf: prepared.asOf };
}
