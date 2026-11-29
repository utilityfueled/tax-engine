import { guidedOhioCompleteDigital } from '../fixtures/guided-ohio-digital-complete';
import { guidedPACompleteDigital } from '../fixtures/guided-pa-digital-complete';
import { assertPAGuidedPaymentBoundary } from "../fixtures/assert-pa-guided-payment-boundary";
// Spec: spec/federal/guided-digital-asset-sources.yaml.
import { expect, it } from 'vitest';
import { buildDigitalAssetInputs, digitalAssetFactErrors, updateDigitalAssetEntry, updateDigitalAssetTransaction, type DigitalAssetEntryData } from '@/lib/guided-digital-asset-facts';
import { buildTaxInputFromGuidedData, buildGuidedSyntheticDocuments, buildGuidedFactAnswers } from '@/lib/guided-interview-bridge';
import { computeGuidedPreview } from '@/lib/guided-preview-compute';
import { TaxYearInputSchema } from '@/models/inputs.js';
import { initialFlowState, setInterviewTaxYear, updateSectionData, type GuidedFlowState } from '@/lib/guided-interview-flow';
import { calculateFederalTax } from '@/engine/federal.js';
import { actualGuidedDigitalAsset } from '../fixtures/guided-digital-asset-sources';
import { actualGuidedScheduleD } from '../fixtures/guided-schedule-d-sources';
import { captureScheduleDRecords } from '@/lib/guided-schedule-d-sources';
import { calculatePAReturn } from '@/engine/state/pa-orchestrator.js';
import { completePersonalInfo, completeW2Entry, completeBrokerageSource } from './complete-facts';

function stateFor(entry = actualGuidedDigitalAsset()): GuidedFlowState {
  return { ...initialFlowState, phase: 'interview', taxYear: 2025,
    segmentation: { filingStatus: 'single', incomeTypes: ['w2-wages', 'investments'], lifeEvents: [], stateCode: null },
    sectionData: { 'personal-info': completePersonalInfo, 'income-w2': { entries: [{ ...completeW2Entry, wages: '50000' }] },
      'income-investments': { interestEntries: [], dividendEntries: [], brokerageEntries: [], digitalAssetEntries: [entry] } } };
}

function documentedCorrection(): DigitalAssetEntryData {
  const entry = { ...actualGuidedDigitalAsset(), taxYear: '2026' };
  Object.assign(entry.transactions![0], {
    basisReportedToIRS: true, noncoveredSecurity: false, customerProvidedAcquisitionInformation: false,
    dateSold: '2026-06-01', reportedDateAcquired: '2026-02-01', reportedDateAcquiredBlank: false,
    reportedCostBasis: '80.24', reportedCostBasisBlank: false, basisCorrectionConfirmed: true,
    reportedHoldingPeriod: 'short', holdingPeriod: 'long',
    notice202620Lot: {
      lotId: 'Purchase lot L', sourceReference: 'Dated lot ledger', accountReference: entry.accountReference,
      dateIdentified: '2026-05-31', quantity: '0.0010', sameAccountCustodyConfirmed: true,
      disposedUnitsConfirmed: true, noConflictingBrokerInstructionConfirmed: true,
      noTransitionalBasisDependencyConfirmed: true,
    },
  });
  return entry;
}

it('carries a documented extra cash selling cost and reopens edited notice evidence', () => {
  const entry = documentedCorrection();
  const [row] = entry.transactions!;
  Object.assign(row, {
    sellingExpenses: '3.17',
    sellingCostsNotInProceedsConfirmed: true,
    notice202620Lot: {
      ...row.notice202620Lot,
      cashSellingCostsReference: 'Cash fee receipt reference F1',
      cashSellingCostsPaidSeparatelyConfirmed: true,
      cashSellingCostsOutsideBothBasesConfirmed: true,
    },
  });
  const build = (d: DigitalAssetEntryData) => buildDigitalAssetInputs([d], 'single', 2026, completePersonalInfo)[0].transactions[0];
  expect(build(entry)).toMatchObject({
    sellingExpenses: '3.17', sellingCostsNotInProceedsConfirmed: true,
    notice202620Lot: {
      cashSellingCostsReference: 'Cash fee receipt reference F1',
      cashSellingCostsPaidSeparatelyConfirmed: true,
      cashSellingCostsOutsideBothBasesConfirmed: true,
    },
  });
  const draftedProof = row.notice202620Lot!;
  for (const patch of [
    { sellingExpenses: '3.18' },
    { sellingExpenses: '0' },
    { notice202620Lot: { ...draftedProof, cashSellingCostsReference: 'Cash fee receipt reference F2' } },
  ]) {
    const changed = updateDigitalAssetTransaction(row, patch);
    expect(changed.notice202620Lot).toMatchObject({
      cashSellingCostsPaidSeparatelyConfirmed: null, cashSellingCostsOutsideBothBasesConfirmed: null, sameAccountCustodyConfirmed: null,
    });
    expect(updateDigitalAssetEntry(entry, { transactions: [changed] }).sourceFactsConfirmed).toBeNull();
  }
  const state = { ...stateFor(entry), taxYear: 2026 };
  const investment = state.sectionData['income-investments']!;
  const changedViaReducer = updateSectionData(state, 'income-investments', {
    ...investment, digitalAssetEntries: [{ ...entry, accountHolder: 'spouse' }],
  });
  expect(changedViaReducer.sectionData['income-investments']?.digitalAssetEntries?.[0]?.transactions?.[0]?.notice202620Lot)
    .toMatchObject({
      cashSellingCostsReference: 'Cash fee receipt reference F1',
      cashSellingCostsPaidSeparatelyConfirmed: null,
      cashSellingCostsOutsideBothBasesConfirmed: null,
    });
});

it('binds a documented 2026 lot and preserves the broker-reported term', () => {
  const correction = documentedCorrection();
  const build = (entry: DigitalAssetEntryData, year = 2026) => buildDigitalAssetInputs([entry], 'single', year, completePersonalInfo)[0].transactions[0];
  expect(build(correction)).toMatchObject({
    reportedHoldingPeriod: 'short', holdingPeriod: 'long', reportedCostBasis: '80.24', costBasis: '90.24',
    notice202620Lot: { lotId: 'Purchase lot L', sourceReference: 'Dated lot ledger', dateIdentified: '2026-05-31', quantity: '0.0010' },
  });
  const ordinary = actualGuidedDigitalAsset();
  expect(build(ordinary, 2025).notice202620Lot).toBeUndefined();
  ordinary.taxYear = '2026';
  ordinary.transactions![0].dateAcquired = '2026-01-15';
  ordinary.transactions![0].dateSold = '2026-06-01';
  expect(build(ordinary).notice202620Lot).toBeUndefined();

  for (const patch of [
    { notice202620Lot: undefined }, { reportedHoldingPeriod: '' }, { basisCorrectionConfirmed: null },
    ...[{ quantity: '0.0010000000000000000001' }, { dateIdentified: '2026-06-01' }, { dateIdentified: '2025-01-14' },
      { accountReference: 'Another account' }, { sameAccountCustodyConfirmed: null }, { disposedUnitsConfirmed: false },
      { noConflictingBrokerInstructionConfirmed: false }, { noTransitionalBasisDependencyConfirmed: null }]
      .map(proof => ({ notice202620Lot: { ...correction.transactions![0].notice202620Lot, ...proof } })),
  ]) {
    const changed = structuredClone(correction);
    Object.assign(changed.transactions![0], patch);
    expect(() => build(changed)).toThrow();
    expect(changed.transactions![0]).toMatchObject(patch);
  }
});

it('retains lot values and invalidates confirmations after source and household edits', () => {
  const entry = documentedCorrection(), row = entry.transactions![0], proof = row.notice202620Lot!;
  const expectedProof = { ...proof, sameAccountCustodyConfirmed: null, disposedUnitsConfirmed: null,
    noConflictingBrokerInstructionConfirmed: null, noTransitionalBasisDependencyConfirmed: null };
  for (const patch of [{ costBasis: '91.24' }, { reportedHoldingPeriod: 'long' as const }, { notice202620Lot: { ...proof, lotId: 'Changed lot' } }]) {
    const changed = updateDigitalAssetTransaction(row, patch);
    expect(changed).toMatchObject({ basisFactsConfirmed: null, basisCorrectionConfirmed: null,
      notice202620Lot: { ...expectedProof, lotId: patch.notice202620Lot?.lotId ?? proof.lotId } });
    expect(updateDigitalAssetEntry(entry, { transactions: [changed] }).sourceFactsConfirmed).toBeNull();
  }
  for (const patch of [{ accountHolder: 'spouse' as const }, { taxYear: '2025' }, { accountReference: 'Changed statement account' }]) {
    expect(updateDigitalAssetEntry(entry, patch)).toMatchObject({ ...patch, sourceFactsConfirmed: null,
      transactions: [{ basisFactsConfirmed: null, notice202620Lot: expectedProof }] });
  }
  const state = { ...stateFor(entry), taxYear: 2026 };
  const investment = state.sectionData['income-investments'];
  const changedViaReducer = updateSectionData(state, 'income-investments', { ...investment!, digitalAssetEntries: [{ ...entry, accountHolder: 'spouse' }] });
  const combinedUpdate = updateSectionData(state, 'income-investments', {
    ...investment!, interestEntries: [{ payer: 'New statement', interestIncome: '10', federalWithheld: '0' }],
    digitalAssetEntries: [{ ...entry, transactions: [{ ...row, proceeds: '101.49' }] }],
  });
  for (const next of [changedViaReducer, combinedUpdate, setInterviewTaxYear(state, 2025), updateSectionData(state, 'personal-info', { ...completePersonalInfo, lastName: 'Changed' })]) {
    expect(next.sectionData['income-investments']?.digitalAssetEntries?.[0]).toMatchObject({ sourceFactsConfirmed: null,
      transactions: [{ reportedHoldingPeriod: 'short', holdingPeriod: 'long', basisFactsConfirmed: null, notice202620Lot: expectedProof }] });
  }
  expect(combinedUpdate.sectionData['income-investments']?.digitalAssetEntries?.[0].transactions?.[0]?.proceeds).toBe('101.49');

  const reset = updateDigitalAssetTransaction(row, { costBasis: '91.24' });
  let reviewed = updateDigitalAssetEntry(entry, { transactions: [reset] });
  for (const key of ['sameAccountCustodyConfirmed', 'disposedUnitsConfirmed', 'noConflictingBrokerInstructionConfirmed', 'noTransitionalBasisDependencyConfirmed'] as const) {
    const current = reviewed.transactions![0];
    reviewed = updateDigitalAssetEntry(reviewed, { transactions: [updateDigitalAssetTransaction(current,
      { notice202620Lot: { ...current.notice202620Lot, [key]: true } })] });
  }
  const correctedBasis = updateDigitalAssetTransaction(reviewed.transactions![0], { basisCorrectionConfirmed: true });
  const confirmedBasis = updateDigitalAssetTransaction(correctedBasis, { basisFactsConfirmed: true });
  reviewed = updateDigitalAssetEntry(reviewed, { transactions: [confirmedBasis] });
  const reconfirmed = updateDigitalAssetEntry(reviewed, { sourceFactsConfirmed: true });
  expect(buildDigitalAssetInputs([reconfirmed], 'single', 2026, completePersonalInfo)[0].transactions[0]).toMatchObject({ costBasis: '91.24', notice202620Lot: proof });
});

it('requires fresh Pennsylvania basis confirmation after editing a term-only correction', () => {
  const source = documentedCorrection(), row = source.transactions![0];
  const paRow = { ...row, costBasis: row.reportedCostBasis, basisCorrectionConfirmed: undefined,
    paCostBasis: '80.24', paBasisSourceReference: 'Separate PA ledger', paBasisFactsConfirmed: true, paTransactionForProfitConfirmed: true };
  expect(updateDigitalAssetTransaction(paRow, { paCostBasis: '81.24' })).toMatchObject({ paCostBasis: '81.24', paBasisFactsConfirmed: null });
  const entry = { ...source, transactions: [paRow] };
  const state = { ...stateFor(entry), taxYear: 2026 };
  const next = updateSectionData(state, 'income-investments', { ...state.sectionData['income-investments']!,
    digitalAssetEntries: [{ ...entry, transactions: [{ ...paRow, paCostBasis: '81.24' }] }],
  });
  expect(next.sectionData['income-investments']?.digitalAssetEntries?.[0].transactions?.[0])
    .toMatchObject({ paCostBasis: '81.24', paBasisFactsConfirmed: null });
  for (const paCostBasis of ['82.24', paRow.paCostBasis]) {
    const removed = updateSectionData(state, 'income-investments', { ...state.sectionData['income-investments']!,
      digitalAssetEntries: [{ ...entry, transactions: [{
        ...paRow, notice202620Lot: undefined, paCostBasis,
        dateAcquired: paRow.reportedDateAcquired ?? '', holdingPeriod: 'short',
      }] }],
    });
    const removedEntry = removed.sectionData['income-investments']?.digitalAssetEntries?.[0];
    expect(removedEntry).toMatchObject({ sourceFactsConfirmed: null, transactions: [{
      notice202620Lot: undefined, paCostBasis, paBasisFactsConfirmed: null, basisFactsConfirmed: null,
    }] });
  }
  const confirmationEdit = updateDigitalAssetTransaction({ ...paRow, marketDiscountFacts: { sourceFactsConfirmed: true, originalValues: 'snapshot' } },
    { notice202620Lot: { ...row.notice202620Lot, disposedUnitsConfirmed: null } });
  expect(confirmationEdit).toMatchObject({ paBasisFactsConfirmed: true, marketDiscountFacts: { sourceFactsConfirmed: true, originalValues: 'snapshot' } });
});
it('binds original DA facts and exact taxpayer basis to the canonical return', () => {
  const entry = actualGuidedDigitalAsset();
  const forms = buildDigitalAssetInputs([entry], 'single', 2025, completePersonalInfo);
  expect(forms[0]).toMatchObject({ federalWithheld: '0.10', sourceFactsComplete: true, transactions: [{ reportedCostBasis: null, costBasis: '90.24', reportedDateAcquired: null, dateAcquired: '2025-01-15' }] });
  const state = stateFor(entry), input = buildTaxInputFromGuidedData(state); expect(input).not.toBeNull();
  if (!input) throw new Error('Missing actual DA input');
  expect(input.form1099B).toEqual([]); expect(input.form1099DA[0].federalWithheld).toBe('0.10');
  const result = calculateFederalTax(TaxYearInputSchema.parse(input));
  expect(result.capitalGainLoss.toFixed()).toBe('10.25'); expect(result.totalWithholding.toFixed()).toBe('0.1');
  expect(computeGuidedPreview(state)?.totalIncome).toBe('50010.25');
  expect(buildGuidedSyntheticDocuments(state).find(row => row.kind === '1099-da')?.coverage).toBe('supported');
  const mixed = stateFor(entry); const investments = mixed.sectionData['income-investments']; if (!investments) throw new Error('Missing synthetic investment sources');
  investments.brokerageEntries = [{ ...completeBrokerageSource, transactions: [{ ...completeBrokerageSource.transactions[0], proceeds: '30.00', digitalAsset: true }] }];
  expect(buildTaxInputFromGuidedData(mixed)?.form1099B[0].transactions[0].sourceDocumentType).toBe('1099-b');
  const answers = buildGuidedFactAnswers(mixed).filter(row => row.factId === 'broker-proceeds');
  expect(answers).toHaveLength(1); expect(answers[0].answerText).toContain('130');
  entry.transactions![0].costBasis = '0'; expect(buildDigitalAssetInputs([entry], 'single', 2025, completePersonalInfo)[0].transactions[0].costBasis).toBe('0');
});
it('preserves missing and conflicting DA sources instead of fabricating facts', () => {
  const original = actualGuidedDigitalAsset();
  for (const patch of [{ federalWithheld: '' }, { sourceFactsConfirmed: null }, { accountHolder: '' }, { taxYear: '' }, { taxYear: '2026' }, { allTransactionsIncluded: false }]) {
    const entry = { ...original, ...patch } as DigitalAssetEntryData;
    expect(Object.keys(digitalAssetFactErrors([entry], 'single', 2025, completePersonalInfo)).length).toBeGreaterThan(0);
    expect(buildTaxInputFromGuidedData(stateFor(entry))).toBeNull();
  }
  for (const patch of [{ basisReportedToIRS: null }, { reportedCostBasisBlank: null }, { costBasis: '' }, { nftOrCollectible: true }, { ordinaryIncome: true }, { reportedCostBasis: '90.24' }, { basisFactsConfirmed: false }]) {
    const entry = structuredClone(original); Object.assign(entry.transactions![0], patch);
    expect(() => buildDigitalAssetInputs([entry], 'single', 2025, completePersonalInfo)).toThrow();
    expect(entry.transactions![0]).toMatchObject(patch);
  }
  expect(() => buildDigitalAssetInputs([{ ...original, accountHolder: 'spouse' }], 'mfj', 2025, { ...completePersonalInfo, spouse: undefined })).toThrow();
  expect(() => buildDigitalAssetInputs([original], 'single', 2025, completePersonalInfo, [{ sourceId: original.sourceId }])).toThrow(/duplicate|collision/i);
});
it('reconfirms edited DA sources without a metadata confirmation cycle', () => {
  const entry = actualGuidedDigitalAsset(), state = stateFor(entry);
  const updated = updateDigitalAssetTransaction(entry.transactions![0], { costBasis: '90.25' });
  expect(updated.basisFactsConfirmed).toBeNull();
  const next = updateDigitalAssetEntry(entry, { transactions: [updated] }); expect(next.sourceFactsConfirmed).toBeNull();
  const basis = updateDigitalAssetTransaction(updated, { basisFactsConfirmed: true });
  const confirmed = updateDigitalAssetEntry(updateDigitalAssetEntry(next, { transactions: [basis] }), { sourceFactsConfirmed: true });
  expect(confirmed).toMatchObject({ sourceFactsConfirmed: true, transactions: [{ costBasis: '90.25', basisFactsConfirmed: true, reportedCostBasisBlank: true }] });
  const investment = { ...state.sectionData['income-investments']!, digitalAssetEntries: [confirmed] };
  expect(updateSectionData(state, 'income-investments', investment).sectionData['income-investments']?.digitalAssetEntries?.[0].sourceFactsConfirmed).toBe(true);
  const household = updateSectionData(state, 'personal-info', { ...completePersonalInfo, lastName: 'Changed' });
  expect(household.sectionData['income-investments']?.digitalAssetEntries?.[0].sourceFactsConfirmed).toBeNull();
});
it('requires separate actual Pennsylvania digital basis without changing federal facts', () => {
  const state = stateFor(); state.segmentation.stateCode = 'PA';
  const investments = state.sectionData['income-investments']; if (!investments?.digitalAssetEntries?.[0]?.transactions?.[0]) throw new Error('Missing synthetic sources');
  const row = investments.digitalAssetEntries[0].transactions[0];
  expect(buildTaxInputFromGuidedData(state)).toBeNull();
  Object.assign(row, { paCostBasis: '80.24', paBasisSourceReference: 'Actual Pennsylvania acquisition ledger', paBasisFactsConfirmed: true, paTransactionForProfitConfirmed: true });
  const built = buildTaxInputFromGuidedData(state); if (!built) throw new Error('Missing complete actual PA source');
  expect(built.form1099DA[0].transactions[0]).toMatchObject({ costBasis: '90.24', paCostBasis: '80.24' });
  const input = TaxYearInputSchema.parse(built);
  expect(calculateFederalTax(input).capitalGainLoss.toFixed()).toBe('10.25');
  expect(calculatePAReturn(input).mappedIncome.netGainOrLoss.toFixed()).toBe('20');
  for (const patch of [{ paCostBasis: '' }, { paBasisFactsConfirmed: null }, { paTransactionForProfitConfirmed: false }]) {
    const next = structuredClone(state); Object.assign(next.sectionData['income-investments']!.digitalAssetEntries![0].transactions![0], patch);
    expect(buildTaxInputFromGuidedData(next)).toBeNull();
  }
  const changed = updateDigitalAssetTransaction(row, { paCostBasis: '80.25' }); expect(changed.paBasisFactsConfirmed).toBeNull();
  const confirmed = updateDigitalAssetTransaction(changed, { basisFactsConfirmed: true, paBasisFactsConfirmed: true });
  expect(updateDigitalAssetEntry({ ...investments.digitalAssetEntries[0], sourceFactsConfirmed: true }, { transactions: [confirmed] }).sourceFactsConfirmed).toBeNull();
});
it('captures selling costs and an inherited date for the worksheet', () => {
  const state = stateFor(), investments = state.sectionData['income-investments']; if (!investments?.digitalAssetEntries?.[0]?.transactions?.[0]) throw new Error('Missing source');
  const row = investments.digitalAssetEntries[0].transactions![0]; Object.assign(row, { holdingPeriod: 'long', dateAcquired: '2025-05-01', sellingExpenses: '1,000', adjustments: '25' });
  expect(captureScheduleDRecords(investments).longTermAssets[0]).toMatchObject({ adjustments: '-975', dateAcquired: '2025-05-01' });
  row.assetOrigin = 'inheritance';
  expect(captureScheduleDRecords(investments).longTermAssets[0]).toMatchObject({ dateAcquired: 'INHERITED' });
});

it('captures original long-term DA identities beside other capital sources', () => {
  const state = stateFor(), investments = state.sectionData['income-investments']; if (!investments?.digitalAssetEntries?.[0]?.transactions?.[0]) throw new Error('Missing synthetic sources');
  const da = investments.digitalAssetEntries[0], row = da.transactions![0]; row.holdingPeriod = 'long'; row.dateAcquired = '2020-01-15';
  investments.brokerageEntries = [{ ...completeBrokerageSource, sourceTaxYear: '2025', sourceId: 'Original B collectible', transactions: [{
    ...completeBrokerageSource.transactions[0], description: 'Actual gold coin', dateAcquired: '2020-01-01', dateSold: '2025-01-01',
    proceeds: '200', costBasis: '100', holdingPeriod: 'long', digitalAsset: false, specialGainCharacter: 'collectible',
  }] }];
  const capture = captureScheduleDRecords(investments);
  expect(capture.longTermAssets).toHaveLength(2);
  expect(capture.longTermAssets[1]).toMatchObject({ sourceId: 'form1099DA:0:transaction:0', sourceReference: JSON.stringify([da.sourceId, row.sourceId]), proceeds: '100.49', costBasis: '90.24', character: 'ordinary' });
  investments.scheduleDSources = { ...actualGuidedScheduleD, ...capture, priorLossSources: undefined, priorShortTermCapitalLoss: '0', priorLongTermCapitalLoss: '0' };
  const built = buildTaxInputFromGuidedData(state); if (!built) throw new Error('Missing mixed capital sources');
  const result = calculateFederalTax(TaxYearInputSchema.parse(built));
  expect(result.scheduleD.netLongTerm.toFixed()).toBe('110.25');
  expect(result.scheduleD.lines.find(line => line.form === 'Sched D' && line.line === '18')?.value.toFixed()).toBe('100');
  for (const patch of [{ sourceId: 'Changed disposition' }, { costBasis: '91.24', proceeds: '101.49' }]) {
    const next = structuredClone(state); Object.assign(next.sectionData['income-investments']!.digitalAssetEntries![0].transactions![0], patch);
    expect(buildTaxInputFromGuidedData(next)).toBeNull();
  }
});
it('includes original digital withholding once in generic and dedicated state previews', () => {
  for (const stateCode of ['MI', 'PA', 'OH']) {
    let state = stateFor(); state.segmentation.stateCode = stateCode;
    state.sectionData['personal-info'] = { ...completePersonalInfo, state: stateCode };
    state.sectionData['income-w2'] = { entries: [{ ...completeW2Entry, wages: '50000', stateTaxReporting: 'single', state: stateCode, stateWages: '50000', stateWithheld: '0.40' }] };
    const sources = ['0.10', '0.20', '0.30'].map((stateWithheld, index) => {
      const entry = actualGuidedDigitalAsset();
      Object.assign(entry, { sourceId: `Actual digital statement ${index}`, accountReference: `Actual account ${index}`, stateTaxReporting: 'single', state: index === 2 ? 'VA' : stateCode, stateWithheld });
      for (const row of entry.transactions ?? []) Object.assign(row, { sourceId: `Actual disposition ${index}`, paCostBasis: '80.24', paBasisSourceReference: 'Actual Pennsylvania acquisition records', paBasisFactsConfirmed: true, paTransactionForProfitConfirmed: true });
      return entry;
    });
    state.sectionData['income-investments'] = { interestEntries: [], dividendEntries: [], brokerageEntries: [], digitalAssetEntries: sources };
    // A separate complete fictional PA case retains all original cents, including actual VA refund evidence.
    if (stateCode === 'PA') state = guidedPACompleteDigital().state;
    // Separate literal OH originals preserve raw.70, while canonical reporting is1.
    if (stateCode === 'OH') state = guidedOhioCompleteDigital().state;
    const original = structuredClone(state);
    const input = buildTaxInputFromGuidedData(state); expect(input).not.toBeNull();
    if (stateCode === 'PA') assertPAGuidedPaymentBoundary(state, '0.7', '1');
    expect(computeGuidedPreview(state)?.state?.stateWithholding, stateCode).toBe(stateCode === 'MI' ? '0.7' : '1');
    expect(computeGuidedPreview(state)?.totalIncome, stateCode).toBe('50030.75');
    expect(state).toEqual(original);
  }
});

it('keeps the original incomplete PA digital withholding flow blocked without inventing sources', () => {
  const stateCode = 'PA', state = stateFor(); state.segmentation.stateCode = stateCode;
  state.sectionData['personal-info'] = { ...completePersonalInfo, state: stateCode };
  state.sectionData['income-w2'] = { entries: [{ ...completeW2Entry, wages: '50000', stateTaxReporting: 'single', state: stateCode, stateWages: '50000', stateWithheld: '0.40' }] };
  const sources = ['0.10', '0.20', '0.30'].map((stateWithheld, index) => {
    const entry = actualGuidedDigitalAsset();
    Object.assign(entry, { sourceId: `Actual digital statement ${index}`, accountReference: `Actual account ${index}`, stateTaxReporting: 'single', state: index === 2 ? 'VA' : stateCode, stateWithheld });
    for (const row of entry.transactions ?? []) Object.assign(row, { sourceId: `Actual disposition ${index}`, paCostBasis: '80.24', paBasisSourceReference: 'Actual Pennsylvania acquisition records', paBasisFactsConfirmed: true, paTransactionForProfitConfirmed: true });
    return entry;
  });
  state.sectionData['income-investments'] = { interestEntries: [], dividendEntries: [], brokerageEntries: [], digitalAssetEntries: sources };
  const original = structuredClone(state), input = buildTaxInputFromGuidedData(state);
  expect(input).not.toBeNull(); assertPAGuidedPaymentBoundary(state, '0.7', '1');
  const preview = computeGuidedPreview(state); expect(preview).not.toBeNull();
  expect(preview?.totalIncome).toBe('50030.75'); expect(preview?.state).toBeNull();
  expect(state.sectionData['state-return']).toBeUndefined(); expect(state).toEqual(original);
});
