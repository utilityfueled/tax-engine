// Spec: spec/federal/form-1099-da-sources.yaml.
import Decimal from 'decimal.js';
import type { Form1099B, Form1099DA, TaxYearInput } from '@/models/inputs.js';
import { AuditTrail } from '@/utils/audit.js';
import { d } from '@/utils/decimal.js';
import { sumSourceMoney } from '@/utils/sum-source-money.js';
import { calculateForm1099DAMarketDiscount } from './form-1099-da-market-discount.js';

type DigitalSourceInput = Pick<TaxYearInput, 'form1099DA'> & Partial<Pick<TaxYearInput, 'cryptoIncome' | 'form1099Int' | 'form1099OID'>> & {
  form1099B: Array<Pick<Form1099B, 'sourceId'>>;
  taxpayer: Pick<TaxYearInput['taxpayer'], 'taxYear' | 'filingStatus'> & {
    spouse?: Pick<NonNullable<TaxYearInput['taxpayer']['spouse']>, 'firstName' | 'lastName'>;
  };
};
type ResolvedBasis = ReadonlyMap<string, { costBasis: Decimal; dateAcquired: string }>;

function amount(value: string | undefined, label: string): Decimal {
  if (value === undefined || !value.trim()) throw new Error(`Actual Form1099DA ${label} is unknown.`);
  const result = d(value);
  if (!result.isFinite() || result.lt(0)) throw new Error(`Form1099DA ${label} must be finite and nonnegative.`);
  return result;
}

// Spec: form-1099-da-state-rows. State rows are withholding facts, not gain allocations.
function actualStateRows(form: Form1099DA): Array<{ state: string; stateIdentificationNumber?: string; stateWithheld: string }> {
  if (form.stateTaxReporting === 'multiple') {
    const rows = form.stateWithholding;
    if (!rows || rows.length !== 2 || new Set(rows.map(row => row.state)).size !== 2)
      throw new Error('Form1099DA multiple-state reporting requires two distinct original state rows.');
    const actual = rows.map(row => {
      if (row.state !== 'PA' && row.state !== 'OH') throw new Error('Form1099DA multiple-state pairs other than PA/OH require their separate supported state-source method.');
      if (row.stateIdentificationNumber === undefined) throw new Error('Form1099DA actual state identification number or confirmed blank is required.');
      amount(row.stateWithheld, 'original state-row withholding');
      return { state: row.state, stateIdentificationNumber: row.stateIdentificationNumber, stateWithheld: row.stateWithheld! };
    });
    const total = actual.reduce((sum, row) => sum.plus(row.stateWithheld), d(0));
    if (form.state?.trim() || form.stateIdentificationNumber !== undefined || (form.stateWithheld !== undefined && !amount(form.stateWithheld, 'state withholding total').eq(total)))
      throw new Error('Form1099DA scalar state or total conflicts with its original state rows.');
    return actual;
  }
  if (form.stateWithholding?.length) throw new Error('Form1099DA state rows conflict with single or no-state reporting.');
  const withheld = amount(form.stateWithheld, 'state withholding');
  if (form.stateTaxReporting !== 'none' && form.stateTaxReporting !== 'single') throw new Error('Form1099DA requires actual state reporting.');
  if (form.stateTaxReporting === 'none' && (!withheld.isZero() || form.state?.trim() || form.stateIdentificationNumber?.trim())) throw new Error('Form1099DA no-state reporting conflicts with actual state amounts, code or identification number.');
  if (form.stateTaxReporting === 'single' && !/^[A-Z]{2}$/.test(form.state ?? '')) throw new Error('Form1099DA state withholding requires the actual state code.');
  return form.stateTaxReporting === 'single' ? [{ state: form.state!, stateIdentificationNumber: form.stateIdentificationNumber, stateWithheld: form.stateWithheld! }] : [];
}

function actualDate(value: string, label: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
    throw new Error(`Form1099DA ${label} requires its actual valid date.`);
  }
  return value;
}

function purchaseHoldingPeriod(acquired: string, sold: string): 'short' | 'long' {
  const anniversary = `${Number(acquired.slice(0, 4)) + 1}${acquired.slice(4)}`;
  return sold > anniversary ? 'long' : 'short';
}

// Notice 2026-20 §§4.02–.05. This source method accepts a named lot recorded
// before the sale's calendar day; a same-day record needs separate time proof.
function notice202620LotEvidence(form: Form1099DA, row: Form1099DA['transactions'][number], facts: {
  acquired: string; sold: string; quantity: Decimal; basis: Decimal; proceeds: Decimal; reportedBasis?: Decimal;
}) {
  const proof = row.notice202620Lot;
  if (!proof) return undefined;
  const { acquired, sold, quantity, basis, proceeds, reportedBasis } = facts;
  if (form.taxYear !== 2026 || row.assetOrigin !== 'purchase' || row.transactionType !== 'sale'
    || row.noncoveredSecurity !== false || !row.basisReportedToIRS || row.basisSource !== 'taxpayer_records'
    || !row.reportedDateAcquired?.startsWith('2026-') || !reportedBasis?.gt(0)
    || row.reportedHoldingPeriod !== 'short' || row.holdingPeriod !== 'long' || !basis.gt(0) || !proceeds.gt(0)) {
    throw new Error('Notice 2026-20 lot correction requires a covered 2026 purchase and sale on the original short-term statement, long-term taxpayer records, and positive original amounts and taxpayer basis.');
  }
  const reportedAcquired = actualDate(row.reportedDateAcquired, 'original Box 1d acquisition');
  const identified = actualDate(proof.dateIdentified, 'Notice 2026-20 identification');
  if (reportedAcquired > sold || identified < '2025-01-01' || identified < acquired || identified >= sold) {
    throw new Error('Notice 2026-20 lot correction requires consistent original dates and identification in the relief period before the sale date.');
  }
  if (!proof.lotId.trim() || !proof.sourceReference.trim() || !proof.accountReference.trim()
    || proof.accountReference.trim() !== form.accountReference?.trim() || !amount(proof.quantity, 'identified units').eq(quantity)
    || proof.sameAccountCustodyConfirmed !== true || proof.disposedUnitsConfirmed !== true
    || proof.noConflictingBrokerInstructionConfirmed !== true || proof.noTransitionalBasisDependencyConfirmed !== true) {
    throw new Error('Notice 2026-20 lot correction requires confirmed records for the same broker-custody account and exact sold units, without conflicting instructions or transitional basis dependency.');
  }
  const tin = form.brokerTin?.replace(/[-\s]/g, '') ?? '';
  return {
    key: JSON.stringify([proof.accountReference.trim(), row.digitalAssetCode?.trim().toUpperCase(), proof.lotId.trim()]),
    accountReference: proof.accountReference,
    brokerTin: /^\d{9}$/.test(tin) && tin !== '000000000' ? tin : null,
    reportedBasis,
    auditInputs: { dateIdentified: identified, reportedDateAcquired: reportedAcquired,
      reportedCostBasis: reportedBasis.toFixed(), reportedHoldingPeriod: row.reportedHoldingPeriod,
      dateAcquired: acquired, holdingPeriod: row.holdingPeriod },
  };
}

function claimBrokerSource(
  claimed: Map<string, Set<string | null>>,
  key: string,
  brokerTin: string | null,
  duplicateError: string,
) {
  const brokers = claimed.get(key) ?? new Set<string | null>();
  if (brokers.has(brokerTin) || brokers.has(null) || (brokerTin === null && brokers.size > 0)) {
    throw new Error(duplicateError);
  }
  brokers.add(brokerTin);
  claimed.set(key, brokers);
}

function isActualSource(form: Form1099DA, year: number): boolean {
  const statementFields = ['sourceId', 'taxYear', 'sourceReference', 'sourceFactsConfirmed', 'allTransactionsIncluded', 'federalWithheld', 'stateTaxReporting', 'accountReference', 'stateWithholding', 'stateIdentificationNumber'] as const;
  const transactionFields = ['sourceId', 'digitalAssetCode', 'reportedDateAcquired', 'reportedCostBasis', 'reportedHoldingPeriod', 'notice202620Lot', 'basisSource', 'basisSourceReference', 'basisFactsConfirmed', 'basisCorrectionConfirmed', 'sellingCostsNotInProceedsConfirmed', 'originIncomeIncludedConfirmed', 'inheritedBasisConfirmed', 'giftSource',
    'proceedsType', 'sellingExpenses', 'marketDiscount', 'qof', 'lossNotAllowed', 'ordinaryIncome', 'onlyCashProceeds', 'customerProvidedAcquisitionInformation',
    'noncoveredSecurity', 'optionalReportingMethod', 'assetOrigin', 'capitalAssetConfirmed', 'nftOrCollectible',
    'paCostBasis', 'paBasisSourceReference', 'paBasisFactsConfirmed', 'paTransactionForProfitConfirmed', 'securityIdentifier', 'marketDiscountSource'] as const;
  return year >= 2026 || statementFields.some(key => form[key] !== undefined)
    || form.transactions.some(row => transactionFields.some(key => row[key] !== undefined));
}

/** Bind original ordinary recipient statements before any capital conversion or withholding credit. */
export function calculateForm1099DASources(input: DigitalSourceInput, options: { resolvedLegacyBasis?: ResolvedBasis } = {}) {
  const audit = new AuditTrail();
  const capitalForms: Form1099B[] = [];
  const marketDiscountSources: Array<{ statementIndex: number; transactionIndex: number; owner: 'primary' | 'spouse'; interest: Decimal }> = [];
  const marketDiscountDispositions = new Set<string>();
  const usedCustodyLots = new Map<string, Set<string | null>>();
  const usedCustodyCashCosts = new Map<string, Set<string | null>>();
  const identifiers = new Set<string>(), receiptUnits = new Map<object, Decimal>();
  const existing = new Set(input.form1099B.flatMap(form => form.sourceId?.trim() ? [form.sourceId.trim()] : []));
  let federalWithheld = d(0);
  let sourceFactsComplete = true;
  const stateWithholding: Array<{ statementIndex: number; state: string; stateIdentificationNumber?: string; stateWithheld: string }> = [];
  for (const [formIndex, form] of (input.form1099DA ?? []).entries()) {
    const actual = isActualSource(form, input.taxpayer.taxYear);
    const id = form.sourceId?.trim();
    let stateRows: ReturnType<typeof actualStateRows> | undefined;
    if (actual) {
      if (!id || !form.brokerName.trim() || !form.sourceReference?.trim() || form.sourceFactsComplete !== true
        || form.sourceFactsConfirmed !== true || form.allTransactionsIncluded !== true) {
        throw new Error('Actual Form1099DA requires complete original statement facts, identity and confirmation.');
      }
      if (form.taxYear !== input.taxpayer.taxYear) throw new Error('Form1099DA source year must match the actual return year.');
      if (form.accountHolder !== 'primary' && form.accountHolder !== 'spouse') throw new Error('Form1099DA requires the actual taxpayer owner.');
      if (form.accountHolder === 'spouse' && (input.taxpayer.filingStatus !== 'married_filing_jointly' || !input.taxpayer.spouse)) {
        throw new Error('Form1099DA spouse source requires the actual joint spouse.');
      }
      if (identifiers.has(id) || existing.has(id) || existing.has(`1099-da:${id}`)) throw new Error('Duplicate Form1099DA statement or collision with an already converted original source.');
      identifiers.add(id);
      if (form.transactions.length === 0) throw new Error('Actual ordinary Form1099DA requires its original individual dispositions.');
      stateRows = actualStateRows(form);
      stateWithholding.push(...stateRows.map(row => ({ statementIndex: formIndex, ...row })));
      for (const row of stateRows) audit.record('Form1099DA', `state:${formIndex}:${row.state}`, 'Original digital-asset state withholding', d(row.stateWithheld),
        'Original Box16 row once; state information does not allocate capital gain', { state: row.state });
      federalWithheld = federalWithheld.plus(amount(form.federalWithheld, 'Box4'));
    } else sourceFactsComplete = false;

    const transactionIds = new Set<string>();
    const transactions = form.transactions.map((row, transactionIndex) => {
      const description = `${row.digitalAssetName}${row.ticker ? ` (${row.ticker})` : ''}`;
      let costBasis = row.costBasis;
      let rowAdjustment = row.adjustments, adjustmentCodes: string | undefined;
      let dateAcquired = row.dateAcquired;
      if (actual) {
        const transactionId = row.sourceId?.trim();
        if (row.sourceFactsComplete !== true || !transactionId || !row.digitalAssetName.trim() || !row.digitalAssetCode?.trim()
          || !row.basisSourceReference?.trim() || row.basisFactsConfirmed !== true) throw new Error('Actual Form1099DA disposition requires complete source boxes and confirmed taxpayer basis records.');
        if (transactionIds.has(transactionId)) throw new Error('Duplicate original Form1099DA disposition; report it once.');
        transactionIds.add(transactionId);
        const quantity = amount(row.quantity, 'units');
        if (quantity.lte(0)) throw new Error('Form1099DA ordinary disposition requires positive actual units.');
        const basis = amount(row.costBasis, 'completed basis');
        const proceeds = amount(row.proceeds, 'proceeds');
        const acquired = actualDate(row.dateAcquired, 'completed acquisition'), sold = actualDate(row.dateSold, 'sale');
        if (!sold.startsWith(`${input.taxpayer.taxYear}-`) || acquired > sold) throw new Error('Form1099DA actual dates do not match the return year or holding period.');
        // IRC1223(9): property from a decedent is long-term whatever the dates show.
        const inherited = row.assetOrigin === 'inheritance';
        if (row.holdingPeriod !== (inherited ? 'long' : purchaseHoldingPeriod(acquired, sold))) throw new Error('Form1099DA holding period conflicts with the actual purchase and sale dates.');
        if (row.assetOrigin === 'gift') {
          const gift = row.giftSource;
          if (gift?.sourceFactsConfirmed !== true || typeof gift.fromSpouse !== 'boolean') throw new Error('Form1099DA gift requires confirmed donor basis, value and date records.');
          const giftDate = actualDate(gift.giftDate ?? '', 'gift');
          if (giftDate > sold) throw new Error('Form1099DA gift requires confirmed donor basis, value and date records.');
          // The test is on the amount realized, so costs entered on the row count. A spouse's transfer has no value test.
          const donor = amount(gift.donorBasis, 'donor basis'), value = amount(gift.fairMarketValueAtGift, 'value at gift');
          const sale = amount(row.proceeds, 'proceeds').minus(amount(row.sellingExpenses, 'selling expenses'));
          const lossBasis = !gift.fromSpouse && value.lt(donor) && sale.lte(donor), expected = !lossBasis ? donor : sale.lt(value) ? value : sale;
          if (!basis.eq(expected)) throw new Error('Form1099DA gift basis must follow the donor basis and value rule.');
          // Tacking needs the donor's basis and documented holding. Otherwise holding starts at the gift.
          if (lossBasis || gift.donorHoldingDocumented !== true ? acquired !== giftDate : acquired > giftDate) throw new Error('Form1099DA gift acquisition date conflicts with its basis.');
        }
        const incomeOrigin = row.assetOrigin === 'mining' || row.assetOrigin === 'staking' || row.assetOrigin === 'airdrop';
        const year = input.taxpayer.taxYear;
        if (incomeOrigin && acquired.startsWith(`${year}-`)) {
          // Each lot ties to its own receipt by asset, date, units and per-unit value.
          const receipts = { mining: input.cryptoIncome?.miningIncome, staking: input.cryptoIncome?.stakingIncome, airdrop: input.cryptoIncome?.airdropIncome }[row.assetOrigin as 'mining' | 'staking' | 'airdrop'] ?? [];
          const names = [row.ticker, row.digitalAssetCode, row.digitalAssetName].map(name => name?.trim().toUpperCase());
          const units = (entry: object) => (receiptUnits.get(entry) ?? new Decimal(0)).plus(quantity);
          const receipt = receipts.find(entry => entry.dateReceived === acquired && names.includes(entry.asset.trim().toUpperCase())
            && units(entry).lte(entry.quantity) && quantity.times(entry.fairMarketValuePerUnit).minus(basis).abs().lte('0.01'));
          if (!receipt) throw new Error('Form1099DA lot received in the return year needs that income on this return.');
          receiptUnits.set(receipt, units(receipt));
        }
        const reportedBasis = row.reportedCostBasis === null ? undefined : amount(row.reportedCostBasis, 'reported Box1g basis');
        const noticeLot = notice202620LotEvidence(form, row, { acquired, sold, quantity, basis, proceeds, reportedBasis });
        if (!noticeLot && row.reportedDateAcquired !== null && row.reportedDateAcquired !== acquired) throw new Error('Original Form1099DA acquisition date conflicts with the completed ordinary basis source.');
        if (!noticeLot && row.reportedHoldingPeriod !== undefined && row.reportedHoldingPeriod !== row.holdingPeriod) throw new Error('Original Form1099DA holding period correction requires its separate supported source method.');
        const basisCorrected = reportedBasis !== undefined && !reportedBasis.eq(basis);
        if (basisCorrected && (row.basisSource !== 'taxpayer_records' || row.basisCorrectionConfirmed !== true)) {
          throw new Error('Original Form1099DA basis correction requires confirmed taxpayer basis records.');
        }
        if (row.basisSource !== 'taxpayer_records' && row.basisSource !== 'broker_statement') throw new Error('Form1099DA basis source is unknown.');
        if (row.basisSource === 'broker_statement' && (row.reportedCostBasis === null || row.reportedDateAcquired === null)) throw new Error('Blank broker basis or acquisition date requires actual taxpayer records.');
        if (row.basisReportedToIRS && row.reportedCostBasis === null) throw new Error('Form1099DA reported-basis checkbox conflicts with blank original basis.');
        if (input.taxpayer.taxYear >= 2026 && row.noncoveredSecurity === false && (!row.basisReportedToIRS || row.reportedCostBasis === null)) throw new Error('Covered Form1099DA source requires its actual reported basis.');
        // Spec: form-1099-da-sources.yaml income-origin. Income-origin basis is the amount
        // already included in income, so the taxpayer must confirm it was reported.
        const transferOrigin = row.assetOrigin === 'gift' || (inherited && row.inheritedBasisConfirmed === true);
        const marketDiscount = calculateForm1099DAMarketDiscount(form, row, input, input.taxpayer.taxYear);
        if (marketDiscount) {
          if (marketDiscountDispositions.has(marketDiscount.originalDispositionKey)) throw new Error('Duplicate original Form1099DA market discount disposition; report it once.');
          marketDiscountDispositions.add(marketDiscount.originalDispositionKey);
          marketDiscountSources.push({ statementIndex: formIndex, transactionIndex, owner: form.accountHolder as 'primary' | 'spouse', interest: marketDiscount.interest });
          audit.record('Form1099DA', `market-discount:${formIndex}:${transactionIndex}`, 'Accrued Market Discount interest', marketDiscount.interest,
            'Form8949 worksheet line5=min(max(original proceeds-actual basis,0),actual Box1h); same exact amount is negative column(g) codeD and ScheduleB interest');
        }
        if (row.capitalAssetConfirmed !== true || !(row.assetOrigin === 'purchase' || transferOrigin || (incomeOrigin && row.originIncomeIncludedConfirmed === true)) || row.nftOrCollectible !== false
          || row.qof !== false || row.lossNotAllowed !== false || (row.ordinaryIncome !== false && !marketDiscount) || row.optionalReportingMethod !== 'none'
          || !['sale', 'exchange', 'payment'].includes(row.transactionType)) throw new Error('Form1099DA special disposition or original acquisition requires a separate supported source method.');
        const sellingExpenses = amount(row.sellingExpenses, 'selling expenses');
        if (sellingExpenses.gt(0) && row.sellingCostsNotInProceedsConfirmed !== true) throw new Error('Form1099DA costs need confirmation that Box 1f does not already reflect them.');
        if (!['gross', 'net'].includes(row.proceedsType ?? '')
          || (!amount(row.marketDiscount, 'market discount').isZero() && !marketDiscount) || !amount(row.adjustments, 'other adjustments').isZero()) throw new Error('Form1099DA market discount or other adjustments require a separate source method.');
        if (!row.washSale && !amount(row.washSaleDisallowed, 'Box1i wash-sale loss').isZero()) throw new Error('Form1099DA wash-sale amount conflicts with its actual applicability.');
        const wash = amount(row.washSaleDisallowed, 'Box1i wash-sale loss');
        if (wash.gt(Decimal.max(0, basis.minus(proceeds)))) throw new Error('Form1099DA disallowed wash loss exceeds its actual original loss.');
        // Spec: form-1099-da-sources.yaml basis-correction. Form8949 keeps reported
        // basis in column e only when the box reports it to the IRS; column g corrects it.
        const reportedColumn = basisCorrected && row.basisReportedToIRS ? reportedBasis : undefined;
        if (reportedColumn) costBasis = reportedColumn.toFixed();
        const adjustment = (reportedColumn?.minus(basis) ?? new Decimal(0)).minus(sellingExpenses).minus(marketDiscount?.interest ?? 0);
        if (noticeLot) {
          if (row.washSale || marketDiscount) throw new Error('Notice 2026-20 lot correction with other adjustments requires a separate source method.');
          const { brokerTin, key, reportedBasis, accountReference } = noticeLot;
          const hasExtraCost = sellingExpenses.gt(0);
          const proof = row.notice202620Lot;
          if (!hasExtraCost && proof?.cashSellingCostsPaidSeparatelyConfirmed === true) {
            throw new Error('Notice 2026-20 separate cash selling costs confirmation needs a positive amount.');
          }
          if (hasExtraCost) {
            if (row.onlyCashProceeds !== true) throw new Error('Notice 2026-20 separate cash selling costs require actual cash proceeds.');
            const feeReference = proof?.cashSellingCostsReference?.trim();
            if (!feeReference || proof?.cashSellingCostsPaidSeparatelyConfirmed !== true
              || proof.cashSellingCostsOutsideBothBasesConfirmed !== true) {
              throw new Error('For Notice 2026-20 separate cash selling costs, confirm the fee payment in U.S. dollars and that it is absent from both basis amounts.');
            }
            const costKey = JSON.stringify([accountReference, feeReference]
              .map(reference => reference.trim().replace(/\s+/gu, ' ').toLowerCase()));
            claimBrokerSource(usedCustodyCashCosts, costKey, brokerTin,
              'Notice 2026-20 can use the same cash fee reference in a broker account only once.');
          }
          claimBrokerSource(usedCustodyLots, key, brokerTin,
            'Notice 2026-20 lot correction can use a named lot for the same broker account and asset only once.');
          // Mirror Form8949's row reconstruction and the individual source additions to its totals.
          if (!proceeds.plus(0).eq(proceeds) || !reportedBasis.plus(0).eq(reportedBasis)
            || !adjustment.eq(sumSourceMoney(reportedBasis, basis.negated(), sellingExpenses.negated()))
            || !proceeds.minus(reportedBasis).plus(adjustment).eq(sumSourceMoney(proceeds, basis.negated(), sellingExpenses.negated()))) {
            throw new Error('Notice 2026-20 lot correction cannot preserve exact source amounts on Form 8949.');
          }
          audit.record('Form1099DA', `lot-correction:${formIndex}:${transactionIndex}`, 'Actual basis from the identified broker-custody lot', basis,
            'Notice 2026-20 uses the timely lot on the taxpayer books; Form8949 uses its term and preserves reported basis', {
              ...noticeLot.auditInputs,
              ...(hasExtraCost ? { separatelyPaidCashSellingCosts: sellingExpenses.toFixed() } : {}),
            });
        }
        rowAdjustment = adjustment.toFixed();
        adjustmentCodes = `${basisCorrected ? 'B' : ''}${sellingExpenses.gt(0) ? 'E' : ''}${marketDiscount?.interest.gt(0) ? 'D' : ''}${noticeLot ? 'T' : ''}` || undefined;
        if (row.gainOrLoss !== undefined) {
          const originalGain = noticeLot ? sumSourceMoney(proceeds, noticeLot.reportedBasis.negated()) : proceeds.minus(reportedBasis ?? basis).plus(wash);
          if (!d(row.gainOrLoss).eq(originalGain)) throw new Error('Form1099DA statement gain conflicts with its actual proceeds, basis and wash adjustment.');
        }
      } else {
        const matched = options.resolvedLegacyBasis?.get(`${description} via ${form.brokerName}|${row.dateSold}`);
        if (matched) { costBasis = matched.costBasis.toFixed(); dateAcquired = matched.dateAcquired; }
      }
      if (actual && row.assetOrigin === 'inheritance') dateAcquired = 'INHERITED';
      audit.record('Form1099DA', `capital:${formIndex}:${transactionIndex}`, 'Digital disposition capital source amount', d(row.proceeds).minus(d(costBasis)).plus(d(rowAdjustment)).plus(row.washSale ? d(row.washSaleDisallowed) : d(0)),
        'Original proceeds minus completed taxpayer basis plus actual supported adjustments; source cents retained', { sourceVerified: String(actual), sourceTaxYear: String(form.taxYear ?? 'unknown'), owner: form.accountHolder ?? 'unknown' });
      return { description, dateAcquired, dateSold: row.dateSold, proceeds: row.proceeds, costBasis,
        adjustments: rowAdjustment, ...(adjustmentCodes ? { adjustmentCodes } : {}), basisReportedToIRS: row.basisReportedToIRS, holdingPeriod: row.holdingPeriod,
        washSale: row.washSale, washSaleDisallowed: row.washSaleDisallowed, digitalAsset: true, sourceDocumentType: '1099-da' as const };
    });
    capitalForms.push({ broker: form.brokerName, sourceId: id ? `1099-da:${id}` : undefined, taxYear: form.taxYear,
      payerTin: form.brokerTin, accountReference: form.accountReference, accountHolder: form.accountHolder,
      federalWithheld: form.federalWithheld,
      stateWithheld: form.stateTaxReporting === 'multiple' && stateRows ? stateRows.reduce((sum, row) => sum.plus(row.stateWithheld), d(0)).toFixed() : (form.stateWithheld ?? '0'),
      state: form.stateTaxReporting === 'multiple' ? undefined : form.state, transactions });
    if (actual) audit.record('Form1099DA', `Box4:${formIndex}`, 'Original digital-asset federal withholding', amount(form.federalWithheld, 'Box4'),
      'Original statement Box4, once per statement', { sourceVerified: 'true', sourceTaxYear: String(form.taxYear), owner: form.accountHolder ?? 'unknown' });
  }
  if (input.form1099DA?.length) audit.record('Form1099DA', 'Box4-total', 'Digital-asset withholding to Form1040 line25b', federalWithheld,
    'Sum actual original statement Box4 once; original cents retained', { allSourcesVerified: String(sourceFactsComplete) });
  return { capitalForms, federalWithheld, stateWithholding, sourceFactsComplete, marketDiscountSources,
    marketDiscountInterest: marketDiscountSources.reduce((sum, source) => sum.plus(source.interest), d(0)), lines: audit.getLines() };
}
