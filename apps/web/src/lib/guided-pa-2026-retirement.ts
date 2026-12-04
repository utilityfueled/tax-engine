/** Spec: spec/state/pa-2026-retirement-estimate.yaml. This state-only estimate does not use a filing or year-pack gate. */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import { reconcileRetirementBenefits } from '@/engine/forms/ordinary-retirement-benefits';
import { calculatePA2026ExcludedPensionForEstimate } from '@/engine/state/pa-retirement-sources';
import { TaxYearInputSchema } from '@/models/inputs';
import type { PARetirementSources } from '@/models/pa-retirement-sources';
import { currentLocalCivilDate, isActualDate } from '@/utils/civil-date';
import { d } from '@/utils/decimal';
import { meaningful } from './guided-federal-ordinary-paper-sources';
import { buildTaxInputFromGuidedData } from './guided-interview-bridge';
import type { GuidedFlowState } from './guided-interview-flow';
import { bindPA2026PensionEstimateSource } from './guided-pa-resident-pension';
import { readRetirementBenefit } from './guided-retirement-benefits';
import { isGuidedSyntheticDocument } from './workspace-status-copy';

export interface PA2026RetirementEstimateDraft {
  observedOn: string;
  domicileReference: string;
  fullYearDomicile: boolean | null;
  completeRecords: boolean | null;
  originalSocialSecurity: boolean | null;
  medicarePremiums: string;
  plan?: PARetirementSources;
  pensionId?: string;
  ssaId?: string;
  pensionSha256?: string;
  ssaSha256?: string;
  confirmation?: string;
}

export const emptyPA2026RetirementEstimate: PA2026RetirementEstimateDraft = {
  observedOn: '', domicileReference: '', fullYearDomicile: null, completeRecords: null,
  originalSocialSecurity: null, medicarePremiums: '',
};

export function hasGuidedPA2026Retirement(state: GuidedFlowState) {
  const { stateCode, filingStatus, incomeTypes, lifeEvents } = state.segmentation;
  return state.taxYear === 2026 && stateCode === 'PA' && filingStatus === 'single' && incomeTypes.length === 2 &&
    incomeTypes.includes('retirement') && incomeTypes.includes('social-security') && lifeEvents.every(event => event === 'additional-deductions');
}

export function currentPA2026RetirementOriginals(documents: readonly WorkspaceDocumentRecord[]) {
  return documents.filter(doc => !isGuidedSyntheticDocument(doc) && !doc.matchedFixtureId && doc.kind !== 'training-scenario'
    && (doc.taxYear == null || doc.taxYear === 2026));
}

export function readPA2026RetirementInput(state: GuidedFlowState) {
  const parsed = TaxYearInputSchema.safeParse(buildTaxInputFromGuidedData(state));
  return parsed.success ? parsed.data : null;
}

const federalSources = new Set(['taxpayer', 'standardDeductionFacts', 'w2s', 'form1099R', 'formSSA1099',
  'deductionElection', 'schedule1A', 'socialSecurityFacts', 'childTaxCredit']);
const stateSources = new Set(['pa2026RetirementEstimate', 'additionalStateWithholding', 'stateEstimatedPayments', 'additionalStateWithholdingEntries']);

function prepare(state: GuidedFlowState, draft: PA2026RetirementEstimateDraft, documents: readonly WorkspaceDocumentRecord[]) {
  const input = readPA2026RetirementInput(state);
  const person = input?.taxpayer.primary;
  const stateData = state.sectionData['state-return'];
  const [row] = state.sectionData['income-retirement']?.entries ?? [];
  if (!hasGuidedPA2026Retirement(state) || !input || !person || !row || input.taxpayer.stateResidency !== 'full-year' ||
      input.taxpayer.address.state !== 'PA' || !isActualDate(person.dateOfBirth) ||
      Object.entries(input).some(([key, value]) => !federalSources.has(key) && meaningful(value)) ||
      meaningful(input.childTaxCredit) ||
      (stateData && Object.entries(stateData).some(([key, value]) => !stateSources.has(key) && meaningful(value))) ||
      stateData?.stateEstimatedPayments?.length || stateData?.additionalStateWithholdingEntries?.length ||
      meaningful(stateData?.additionalStateWithholding)) {
    throw new Error('Complete the actual Pennsylvania resident identity and reconcile other retained income, payments or state records separately.');
  }
  if (!isActualDate(draft.observedOn) || draft.observedOn < '2027-01-01' || draft.observedOn > currentLocalCivilDate()) {
    throw new Error('Use an actual Pennsylvania review date from January 1, 2027 through today.');
  }
  if (!draft.domicileReference?.trim() || draft.fullYearDomicile !== true || draft.completeRecords !== true ||
      draft.originalSocialSecurity !== true || !draft.plan) {
    throw new Error('Confirm full-year domicile, complete annual state records and both actual retirement sources.');
  }
  if (state.sectionData['income-retirement']?.entries.length !== 1 ||
      state.sectionData['income-retirement']?.basisSources || row.sourceFactsConfirmed !== true ||
      row.taxableAmountConfirmed !== true || row.stateTaxReporting !== 'none' || row.localTaxReporting !== 'none' ||
      row.eligibleGovernmental457bPlan !== false || row.additionalWorksheetRequired !== false || row.trumpAccount !== false ||
      [row.netUnrealizedAppreciation, row.otherSourceAmount, row.inPlanRothRolloverAmount, row.stateWithheld, row.stateDistribution,
      row.localTaxWithheld].some(meaningful)) {
    throw new Error('Confirm one ordinary Form 1099-R with no state or local amounts. Other distributions need their own method.');
  }
  const pensionSources = bindPA2026PensionEstimateSource(input, draft.plan);
  const pension = calculatePA2026ExcludedPensionForEstimate(input, pensionSources);
  const original = input.form1099R?.[0];
  if (!original?.accountReference || !original.taxableAmount || !/^\d+(?:\.\d{1,2})?$/u.test(draft.medicarePremiums?.trim().replaceAll(',', '') ?? '') ||
      d(original.federalWithheld).gt(original.grossDistribution)) {
    throw new Error('Check the original pension and Medicare premium amounts.');
  }
  const { statement, evidence } = readRetirementBenefit(state, { recipientSsn: person.ssn, medicarePremiums: draft.medicarePremiums.trim().replaceAll(',', ''),
    retirementOnlyConfirmed: true, noOtherItemsConfirmed: true }, input.formSSA1099);
  reconcileRetirementBenefits(input.taxpayer, original.taxableAmount, statement, evidence, original.accountReference);
  if (!d(statement.benefitsRepaid).isZero()) throw new Error('Social Security repayments require a separate review.');
  const originals = currentPA2026RetirementOriginals(documents);
  if (originals.length !== 2 || !originals.some(doc => doc.id === draft.pensionId && doc.kind === '1099-r' && doc.taxYear === 2026) ||
      !originals.some(doc => doc.id === draft.ssaId && (doc.kind === 'ssa-1099' || doc.kind === 'unknown') && doc.taxYear === 2026)) {
    throw new Error('Select both current original PDFs and resolve any additional or unknown-year originals.');
  }
  const confirmation = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([
    pension.sourceCommitment, input.taxpayer.address, draft.observedOn, draft.domicileReference, statement, evidence,
    draft.pensionId, draft.ssaId, draft.pensionSha256, draft.ssaSha256,
  ]))));
  return { confirmation, statement, evidence, pensionExcluded: pension.excludedEligibleRetirement, socialSecurityExcluded: d(statement.netBenefits),
    taxableIncome: pension.paTaxableCompensation, tax: d(0), filingQualified: false as const };
}

async function readOriginals(state: GuidedFlowState, draft: PA2026RetirementEstimateDraft, estimate: ReturnType<typeof prepare>, cacheId: string | null) {
  if (!cacheId || !draft.pensionId || !draft.ssaId || draft.pensionId === draft.ssaId) throw new Error('Restore both original PDFs in this browser.');
  const [cache, pensionReader, ssaReader] = await Promise.all([
    import('./workspace-document-file-cache'), import('./ordinary-pension-copy-b'), import('./ordinary-ssa-original'),
  ]);
  const file = await cache.getCachedWorkspaceDocumentFile(cacheId, draft.pensionId);
  if (!file) throw new Error('Restore the original Form 1099-R in this browser.');
  const { statement, evidence } = estimate;
  const [pensionSha256, ssa] = await Promise.all([
    pensionReader.inspectEmployerPensionCopyB(file, state, { recipientName: statement.recipient, recipientTinLast4: statement.beneficiaryTaxIdLast4 }, undefined, true),
    ssaReader.readSsaOriginal(cacheId, draft.ssaId, { taxYear: 2026, recipient: statement.recipient, ssn: evidence.recipientSsn,
      benefitsPaid: statement.benefitsPaid, benefitsRepaid: statement.benefitsRepaid, netBenefits: statement.netBenefits,
      federalWithheld: statement.federalWithheld, medicarePremiums: evidence.medicarePremiums }, draft.ssaSha256),
  ]);
  if (pensionSha256 === ssa.attachment.sha256 || (draft.pensionSha256 && pensionSha256 !== draft.pensionSha256)) {
    throw new Error('The pension original changed. Recheck both PDFs.');
  }
  return { pensionSha256, ssaSha256: ssa.attachment.sha256 };
}

export async function confirmPA2026RetirementEstimate(state: GuidedFlowState, draft: PA2026RetirementEstimateDraft,
  documents: readonly WorkspaceDocumentRecord[], cacheId: string | null) {
  const next = { ...draft, pensionSha256: undefined, ssaSha256: undefined };
  const estimate = prepare(state, next, documents);
  const originals = await readOriginals(state, next, estimate, cacheId);
  const checked = { ...next, ...originals };
  return { ...checked, confirmation: prepare(state, checked, documents).confirmation };
}

export async function readConfirmedPA2026RetirementEstimate(state: GuidedFlowState, draft: PA2026RetirementEstimateDraft,
  documents: readonly WorkspaceDocumentRecord[], cacheId: string | null) {
  const estimate = prepare(state, draft, documents);
  if (!draft.confirmation || draft.confirmation !== estimate.confirmation || !draft.pensionSha256 || !draft.ssaSha256) {
    throw new Error('Pennsylvania retirement facts changed. Confirm the current annual records.');
  }
  await readOriginals(state, draft, estimate, cacheId);
  return estimate;
}
