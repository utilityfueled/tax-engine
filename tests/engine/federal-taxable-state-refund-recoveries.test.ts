// Spec: spec/federal/taxable-state-refund-recoveries.yaml.
import{it,expect,vi}from'vitest';
vi.mock('@/models/constants.js',async original=>{const real=await original<typeof import('@/models/constants.js')>();const{FEDERAL_2026_CONSTANTS}=await import('@/models/federal-2026-indexed.js');return{...real,getConstants:(year:number)=>year===2026?FEDERAL_2026_CONSTANTS:real.getConstants(year)};});
import{calculateFederalTax}from'@/engine/federal.js';
import{calculateFederalTax as calculatePublicFederalTax,parseInput}from'@/index.js';
import{calculateStateLocalIncomeTaxDeduction}from'@/engine/forms/state-local-income-tax-deduction.js';
import{Form1099MiscSchema}from'@/models/inputs.js';
import{getRulePack}from'@/models/rule-pack-metadata.js';
import{refundInput,multiOriginRefundInput,refundPayment,refundSource,refundYearFacts}from'../fixtures/taxable-state-refund-recoveries.js';

function combinedRecoveryInput(options: {
  stateRefund?: string; statePaid?: string; mortgageRefund?: string; taxableMortgage?: string; history?: Record<string, unknown>;
} = {}) {
  const { stateRefund = '100', statePaid = '4000', mortgageRefund = '200', taxableMortgage = '100', history } = options;
  const stateForm = {
    ...refundSource(2026, 'state', stateRefund, [refundPayment('actual 2025 state payment', '2025-05-15', statePaid)]),
    recipientSsn: '123-45-6789',
  };
  const input = refundInput(2026, [stateForm], [
    refundYearFacts(2025, {
      priorYearItemizedTotal: '15900', priorYearOtherItemizedDeductions: '11900', priorYearTaxableIncome: '44100',
      priorYearHadOtherRecoveries: true, priorYearStateLocalTaxesPaid: statePaid, ...history,
    }),
  ]);
  const currentOriginal = {
    sourceId: 'mortgage-2026', taxYear: 2026, lender: 'Synthetic Original Lender', loanAccountReference: 'Loan 1001',
    mortgageInterestReceived: '0', outstandingMortgagePrincipal: '0', mortgageOriginationDate: '2020-01-15', refundOfOverpaidInterest: mortgageRefund, pointsPaid: '0',
  };
  const recovery = {
    sourceId: 'actual-interest-recovery', form1098SourceId: currentOriginal.sourceId, originTaxYear: 2025, refundReceived: mortgageRefund,
    taxableRecovery: taxableMortgage, alreadyIncludedInOtherIncome: '0', taxBenefitWorksheetReference: 'Confirmed shared 2025 benefit worksheet', taxBenefitWorksheetConfirmed: true,
  };
  const combinedMortgageRecovery = {
    allItemizedRecoveriesConfirmed: true,
    noDuplicateOtherIncomeConfirmed: true,
    originalLenderStatementsConfirmed: true,
    stateSourceId: 'state', mortgageRecoverySourceId: recovery.sourceId,
    filedScheduleA: {
      sourceReference: 'Original federal2025 return and ScheduleA', filedOn: '2026-04-01', taxYear: 2025, primarySsn: input.taxpayer.primary.ssn,
      originalConfirmed: true, soleFullyDeductedLoanConfirmed: true, line8a: '10000', line8b: '0', line8c: '0',
    },
    priorForm1098: { ...currentOriginal, sourceId: 'mortgage-2025', taxYear: 2025, mortgageInterestReceived: '10000', refundOfOverpaidInterest: '0' },
    priorForm1098RecipientSsn: input.taxpayer.primary.ssn,
    currentForm1098: structuredClone(currentOriginal),
    currentForm1098RecipientSsn: input.taxpayer.primary.ssn,
    lenderReceipt: { sourceReference: 'Original lender refund record', sourceFactsConfirmed: true, date: '2026-09-22', interestPaidTaxYear: 2025,
      primarySsn: input.taxpayer.primary.ssn, lender: currentOriginal.lender, loanAccountReference: currentOriginal.loanAccountReference, amount: mortgageRefund },
  };
  return {
    ...input, form1099G: [stateForm], form1098: [currentOriginal],
    mortgageInterestWorksheet: { sourceTaxYear: 2026, sourceReference: 'Actual mortgage worksheet', sourceFactsConfirmed: true, allHomeDebtIncluded: true,
      loans: [], priorYearInterestRecoveries: [recovery] },
    taxableStateRefundRecoveries: { ...input.taxableStateRefundRecoveries,
      sourceOriginals: [{ sourceId: stateForm.sourceId, original: structuredClone(stateForm) }], combinedMortgageRecovery },
  };
}

// Spec: spec/federal/taxable-state-refund-recoveries.yaml#2026-combined-2025-recoveries.
it('allocates a single sourced 2025 tax benefit into the two 2026 Schedule 1 lines', () => {
  vi.setSystemTime(new Date(2026, 9, 1, 12));
  try {
    const raw = combinedRecoveryInput();
    const input = parseInput(JSON.parse(JSON.stringify(raw)));
    const original = structuredClone(input);
    const result = calculatePublicFederalTax(input, { asOfDate: '2026-09-22' });
    expect(result.schedule1?.taxableRefunds.toFixed(2)).toBe('50.00');
    expect(result.schedule1?.lines.find(line => line.line === '8z')?.value.toFixed(2)).toBe('100.00');
    expect(result.schedule1?.totalAdditionalIncome.toFixed(2)).toBe('150.00');
    expect(result.agi.toFixed(2)).toBe('50150.00');
    expect(calculateStateLocalIncomeTaxDeduction(input).currentYearRefunds.isZero()).toBe(true);
    expect(input).toEqual(original);
  } finally {
    vi.useRealTimers();
  }
});

it('applies 2025 SALT and alternative sales-tax eligibility before allocating the combined recovery', () => {
  vi.setSystemTime(new Date(2026, 9, 1, 12));
  try {
    const limited = combinedRecoveryInput({stateRefund: '1500.25', statePaid: '7000', mortgageRefund: '2000.50', taxableMortgage: '800.20', history: {
      priorYearSaltDeduction: '7000', priorYearAlternativeGeneralSalesTaxDeduction: '5999.75', priorYearOtherItemizedDeductions: '9950.30',
      priorYearItemizedTotal: '16950.30', priorYearTaxableIncome: '43049.70',
    }});
    // Maintain enough authentic sole mortgage interest within the smaller other itemized total.
    limited.taxableStateRefundRecoveries.combinedMortgageRecovery.filedScheduleA.line8a = '9000';
    limited.taxableStateRefundRecoveries.combinedMortgageRecovery.priorForm1098.mortgageInterestReceived = '9000';
    const history = {
      priorYearSaltDeduction: '40000', priorYearOtherItemizedDeductions: '10000', priorYearItemizedTotal: '50000', priorYearTaxableIncome: '10000',
    };
    for (const [raw, state, mortgage, saltable] of [
      [limited, '400.10', '800.20', '1500.25'],
      [combinedRecoveryInput({stateRefund: '1800.25', statePaid: '41000', mortgageRefund: '600', taxableMortgage: '600', history}), '800.25', '600.00', '800.25'],
      [combinedRecoveryInput({stateRefund: '1000', statePaid: '41000', mortgageRefund: '600', taxableMortgage: '600', history}), '0.00', '600.00', '0.00'],
    ] as const) {
      const result = calculatePublicFederalTax(parseInput(raw));
      expect(result.schedule1?.taxableRefunds.toFixed(2)).toBe(state);
      expect(result.schedule1?.lines.find(line => line.line === '8z')?.value.toFixed(2)).toBe(mortgage);
      expect(result.taxableStateRefundRecoveries?.lines.find(line => line.line === '2a-7')?.value.toFixed(2)).toBe(saltable);
      expect(result.schedule1?.totalAdditionalIncome.eq(result.schedule1.taxableRefunds.plus(mortgage))).toBe(true);
    }
  } finally {
    vi.useRealTimers();
  }
});

it('holds uncertain combined receipt, inventory, originals or posting without replacing them with defaults', () => {
  vi.setSystemTime(new Date(2026, 9, 1, 12));
  try {
    const run = (input: ReturnType<typeof combinedRecoveryInput>, asOfDate = '2026-09-22') => calculatePublicFederalTax(parseInput(input), { asOfDate });
    expect(() => run(combinedRecoveryInput(), '2026-09-21')).toThrow(/actual dated 2026 lender receipt/);
    expect(() => run(combinedRecoveryInput(), '2026-09-19')).toThrow(/state tax refund receipt.*as-of date/i);
    expect(() => run(combinedRecoveryInput(), '2026-09-31')).toThrow(/valid.*as-of date/i);
    expect(() => run(combinedRecoveryInput(), '2026-10-02')).toThrow(/valid.*as-of date/i);
    const base = combinedRecoveryInput();
    const noCombined = structuredClone(base);
    Reflect.deleteProperty(noCombined.taxableStateRefundRecoveries, 'combinedMortgageRecovery');
    noCombined.taxableStateRefundRecoveries.years![0]!.priorYearHadOtherRecoveries = false;
    expect(() => run(noCombined)).toThrow(/require a combined historical recovery allocation/);
    for (const [change, message] of [
      [(raw) => { raw.taxableStateRefundRecoveries.combinedMortgageRecovery.filedScheduleA.filedOn = '2026-09-23'; }, /filed 2025 Schedule A/],
      [(raw) => { raw.taxableStateRefundRecoveries.combinedMortgageRecovery.filedScheduleA.primarySsn = '555-44-3333'; }, /filed 2025 Schedule A/],
      [(raw) => { raw.taxableStateRefundRecoveries.combinedMortgageRecovery.filedScheduleA.line8b = '1'; }, /filed 2025 Schedule A/],
      [(raw) => { raw.taxableStateRefundRecoveries.combinedMortgageRecovery.filedScheduleA.line8a = '9000'; }, /fully deducted/],
      [(raw) => { raw.taxableStateRefundRecoveries.combinedMortgageRecovery.priorForm1098.loanAccountReference = 'another loan'; }, /same original lender/],
      [(raw) => { raw.taxableStateRefundRecoveries.combinedMortgageRecovery.priorForm1098RecipientSsn = '555-44-3333'; }, /same original lender/],
      [(raw) => { raw.taxableStateRefundRecoveries.combinedMortgageRecovery.priorForm1098.taxYear = 2024; }, /prior original lender statements/],
      [(raw) => { raw.form1098[0]!.outstandingMortgagePrincipal = '0.00'; }, /matching current.*original lender statements/],
      [(raw) => { raw.taxableStateRefundRecoveries.combinedMortgageRecovery.lenderReceipt.amount = '199.99'; }, /Box 4.*must reconcile/],
      [(raw) => { raw.taxableStateRefundRecoveries.combinedMortgageRecovery.lenderReceipt.interestPaidTaxYear = 2024; }, /interestPaidTaxYear/],
      [(raw) => { raw.mortgageInterestWorksheet.priorYearInterestRecoveries[0]!.alreadyIncludedInOtherIncome = '0.01'; }, /duplicate other-income/],
      [(raw) => { raw.form1099Misc.push(Form1099MiscSchema.parse({payer: 'Synthetic lender separate statement', otherIncome: '100'})); }, /duplicate other-income/],
      [(raw) => { raw.mortgageInterestWorksheet.priorYearInterestRecoveries[0]!.taxableRecovery = '150'; }, /confirmed mortgage worksheet amount/i],
      [(raw) => { raw.mortgageInterestWorksheet.priorYearInterestRecoveries[0]!.originTaxYear = 2024; }, /actual 2025 mortgage recovery identity/],
      [(raw) => { raw.mortgageInterestWorksheet.priorYearInterestRecoveries.push({ ...raw.mortgageInterestWorksheet.priorYearInterestRecoveries[0]!, sourceId: 'other recovery' }); }, /complete, confirmed inventory/],
      [(raw) => { Reflect.deleteProperty(raw.taxableStateRefundRecoveries.combinedMortgageRecovery, 'allItemizedRecoveriesConfirmed'); }, /allItemizedRecoveriesConfirmed/],
      [(raw) => { Reflect.deleteProperty(raw.taxableStateRefundRecoveries.combinedMortgageRecovery, 'originalLenderStatementsConfirmed'); }, /originalLenderStatementsConfirmed/],
      [(raw) => { Reflect.deleteProperty(raw.taxableStateRefundRecoveries.combinedMortgageRecovery.priorForm1098, 'pointsPaid'); }, /prior original lender statements/],
    ] satisfies Array<[(raw: ReturnType<typeof combinedRecoveryInput>) => void, RegExp]>) {
      const raw = structuredClone(base);
      change(raw);
      expect(() => run(raw)).toThrow(message);
    }
    expect(() => run(combinedRecoveryInput({ stateRefund: '100.01' }))).toThrow(/exact cents for each Schedule 1 transfer/);
  } finally {
    vi.useRealTimers();
  }
});

function calculateObservedCombinedRecovery(input: ReturnType<typeof combinedRecoveryInput>) {
  vi.setSystemTime(new Date(2026, 9, 1, 12));
  try {
    return calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(input))), { asOfDate: '2026-09-22' });
  } finally {
    vi.useRealTimers();
  }
}

it('holds consistently matched but malformed combined recovery taxpayer IDs', () => {
  for (const ssn of ['   ', 'bogus-99-9999', '123-456789', '123-45-6789\n', '000-00-0000']) {
    const raw = combinedRecoveryInput();
    const { combinedMortgageRecovery, originalTaxpayer, sourceOriginals, years } = raw.taxableStateRefundRecoveries;
    raw.taxpayer.primary.ssn = ssn;
    originalTaxpayer!.primary.ssn = ssn;
    years![0]!.priorYearPrimarySsn = ssn;
    raw.form1099G[0]!.recipientSsn = ssn;
    sourceOriginals[0]!.original.recipientSsn = ssn;
    combinedMortgageRecovery.filedScheduleA.primarySsn = ssn;
    combinedMortgageRecovery.priorForm1098RecipientSsn = ssn;
    combinedMortgageRecovery.currentForm1098RecipientSsn = ssn;
    combinedMortgageRecovery.lenderReceipt.primarySsn = ssn;
    expect(() => calculateObservedCombinedRecovery(raw)).toThrow(/complete primary SSN/i);
  }
});

it('requires the actual state statement recipient and prevents source identity reuse', () => {
  const otherRecipient = combinedRecoveryInput();
  otherRecipient.form1099G[0]!.recipientSsn = '555-44-3333';
  otherRecipient.taxableStateRefundRecoveries.sourceOriginals[0]!.original.recipientSsn = '555-44-3333';
  expect(() => calculateObservedCombinedRecovery(otherRecipient)).toThrow(/Form 1099-G.*recipient/i);

  const staleOriginal = combinedRecoveryInput();
  staleOriginal.taxableStateRefundRecoveries.sourceOriginals[0]!.original.recipientSsn = '555-44-3333';
  expect(() => calculateObservedCombinedRecovery(staleOriginal)).toThrow(/original source was edited/i);

  const missingRecipient = combinedRecoveryInput();
  Reflect.deleteProperty(missingRecipient.form1099G[0]!, 'recipientSsn');
  Reflect.deleteProperty(missingRecipient.taxableStateRefundRecoveries.sourceOriginals[0]!.original, 'recipientSsn');
  expect(() => calculateObservedCombinedRecovery(missingRecipient)).toThrow(/Form 1099-G.*recipient/i);

  const sameRecipient = combinedRecoveryInput();
  sameRecipient.form1099G[0]!.recipientSsn = '123456789';
  sameRecipient.taxableStateRefundRecoveries.sourceOriginals[0]!.original.recipientSsn = '123456789';
  expect(calculateObservedCombinedRecovery(sameRecipient).schedule1?.taxableRefunds.toFixed(2)).toBe('50.00');

  const reusedIdentity = combinedRecoveryInput();
  reusedIdentity.form1098[0]!.sourceId = 'state';
  reusedIdentity.taxableStateRefundRecoveries.combinedMortgageRecovery.currentForm1098.sourceId = 'state';
  reusedIdentity.mortgageInterestWorksheet.priorYearInterestRecoveries[0]!.form1098SourceId = 'state';
  expect(() => calculateObservedCombinedRecovery(reusedIdentity)).toThrow(/distinct source identities/i);
});

it('holds negative original principal on either combined recovery lender statement', () => {
  const negativePrior = combinedRecoveryInput();
  negativePrior.taxableStateRefundRecoveries.combinedMortgageRecovery.priorForm1098.outstandingMortgagePrincipal = '-1';
  expect(() => calculateObservedCombinedRecovery(negativePrior)).toThrow(/Form 1098 Box 2.*nonnegative/i);

  const negativeCurrent = combinedRecoveryInput();
  negativeCurrent.form1098[0]!.outstandingMortgagePrincipal = '-1';
  negativeCurrent.taxableStateRefundRecoveries.combinedMortgageRecovery.currentForm1098.outstandingMortgagePrincipal = '-1';
  expect(() => calculateObservedCombinedRecovery(negativeCurrent)).toThrow(/Form 1098 Box 2.*nonnegative/i);
});

it('holds the scalar overlap and preserves independently proven nonoverlap', () => {
  const run = (stateYear: number | undefined, mortgageYear: number, mortgageAmount = '200', priorYearItemized = true) => {
    const source = combinedRecoveryInput({ mortgageRefund: mortgageAmount, taxableMortgage: mortgageAmount === '0' ? '0' : '100' });
    const { refundPaymentBasis, ...form } = source.form1099G[0]!;
    source.mortgageInterestWorksheet.priorYearInterestRecoveries[0]!.originTaxYear = mortgageYear;
    const input = parseInput({
      ...source,
      form1099G: [{ ...form, refundExpenseTaxYear: stateYear, refundReceivedDate: refundPaymentBasis?.receivedDate }],
      taxableStateRefundRecoveries: undefined,
      taxableRefundWorksheet: {
        priorTaxYear: 2025, priorYearSaltMagi: '60000', priorYearFilingStatus: 'single', priorYearItemized,
        priorYearStateLocalTaxElection: 'income', priorYearItemizedTotal: '15900', priorYearStandardDeduction: '15750',
        priorYearStateLocalTaxesPaid: '4000', priorYearPropertyTaxesPaid: '0', priorYearAlternativeGeneralSalesTaxDeduction: '0',
      },
    });
    vi.setSystemTime(new Date(2026, 9, 1, 12));
    try {
      return calculatePublicFederalTax(input, { asOfDate: '2026-09-22' });
    } finally {
      vi.useRealTimers();
    }
  };
  // Box 3 is 2024. The explicit state expense year determines overlap.
  expect(() => run(2025, 2025)).toThrow(/combined historical recovery allocation/i);
  expect(() => run(undefined, 2024)).toThrow(/combined historical recovery allocation/i);
  const differentYears = run(2025, 2024);
  expect(differentYears.schedule1?.taxableRefunds.toFixed(2)).toBe('100.00');
  expect(differentYears.schedule1?.totalAdditionalIncome.toFixed(2)).toBe('200.00');
  expect(run(2025, 2025, '0').schedule1?.totalAdditionalIncome.toFixed(2)).toBe('100.00');
  const standard = run(2025, 2025, '200', false);
  expect(standard.schedule1?.taxableRefunds.toFixed(2)).toBe('0.00');
  expect(standard.schedule1?.totalAdditionalIncome.toFixed(2)).toBe('100.00');
});
it('transfers300 toSchedule1 and reduces actual current payments1000 to900 once',()=>{
 const input=refundInput(),original=structuredClone(input),result=calculateFederalTax(input);expect(result.schedule1?.taxableRefunds.toFixed()).toBe('300');expect(result.agi.toFixed()).toBe('50300');expect(calculateStateLocalIncomeTaxDeduction(input).currentYearRefunds.toFixed()).toBe('100');expect(calculateStateLocalIncomeTaxDeduction(input).total.toFixed()).toBe('900');expect(result.form1099G?.refundSources.reduce((sum,x)=>sum.plus(x.amount),result.agi.times(0)).toFixed()).toBe('400');expect(input).toEqual(original);
});
it('transfers different historical years once without opening the2026 public gate',()=>{
 const input=multiOriginRefundInput(),original=structuredClone(input),result=calculateFederalTax(input);expect(result.schedule1?.taxableRefunds.toFixed()).toBe('900');expect(result.agi.toFixed()).toBe('50900');expect(getRulePack(2026).calculationStatus).toBe('incomplete');expect(getRulePack(2026).filingQualified).toBe(false);expect(input).toEqual(original);
});

// Spec: spec/federal/taxable-state-refund-recoveries.yaml#2026-observed-receipt.
it('holds dated 2026 state tax refunds until actually observed', () => {
  vi.setSystemTime(new Date(2026, 8, 20, 12));
  try {
    const original = multiOriginRefundInput();
    const input = parseInput(JSON.parse(JSON.stringify(original)));
    expect(() => calculatePublicFederalTax(input, { asOfDate: '2026-09-19' })).toThrow(/refund receipt.*as-of date/i);
    expect(() => calculatePublicFederalTax(input, { asOfDate: '2026-09-21' })).toThrow(/refund.*valid.*as-of date/i);
    expect(() => calculatePublicFederalTax(input, { asOfDate: '2026-09-31' })).toThrow(/refund.*valid.*as-of date/i);
    const observed = calculatePublicFederalTax(input, { asOfDate: '2026-09-20' });
    expect(observed.schedule1?.taxableRefunds.toFixed()).toBe('900');
    expect(observed.agi.toFixed()).toBe('50900');
    expect(input.form1099G).toEqual(original.form1099G);
    expect(calculatePublicFederalTax(input).schedule1?.taxableRefunds.toFixed()).toBe('900');
    vi.setSystemTime(new Date(2026, 8, 19, 12));
    expect(() => calculatePublicFederalTax(input)).toThrow(/refund receipt.*as-of date/i);
  } finally {
    vi.useRealTimers();
  }
});

// Spec: spec/federal/taxable-state-refund-recoveries.yaml#2025-single-owner-filing-status.
it('uses the actual 2025 filing status for same-owner Single and Head of Household recoveries', () => {
  const build = (current: 'single' | 'head_of_household', prior: 'single' | 'head_of_household', cents: '49' | '50') => {
    const form = {...refundSource(2026, 'refund-2025', '300', [refundPayment('actual-2025-payment', '2025-05-15', '4000')]), refundTaxYear: 2025};
    const input = refundInput(2026, [form], [refundYearFacts(2025, {
      priorYearFilingStatus: prior,
      priorYearStandardDeduction: prior === 'head_of_household' ? '23625' : '15750',
      priorYearItemizedTotal: `23650.${cents}`,
      priorYearOtherItemizedDeductions: `19650.${cents}`,
      priorYearTaxableIncome: cents === '49' ? '36349.51' : '36349.50',
    })]);
    input.taxpayer.filingStatus = current;
    const packet = input.taxableStateRefundRecoveries;
    const history = packet?.years?.[0];
    if (!packet || !history) throw new Error('Missing fictional recovery packet and historical return');
    packet.originalTaxpayer = structuredClone(input.taxpayer);
    return { input, history };
  };
  const replay = (input: ReturnType<typeof refundInput>) => calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(input))));
  for (const [current, prior, cents, expected] of [
    ['single', 'head_of_household', '49', '25.49'],
    ['head_of_household', 'single', '50', '300.00'],
    ['head_of_household', 'head_of_household', '50', '25.50'],
  ] as const) {
    const { input } = build(current, prior, cents);
    expect(replay(input).schedule1?.taxableRefunds.toFixed(2)).toBe(expected);
  }
  for (const status of [undefined, 'married_filing_jointly', 'married_filing_separately', 'qualifying_surviving_spouse'] as const) {
    const { input, history } = build('single', 'head_of_household', '49');
    history.priorYearFilingStatus = status;
    expect(() => replay(input)).toThrow(/filing status|historical return/i);
  }
  const { input, history } = build('single', 'head_of_household', '49');
  history.priorYearStandardDeduction = '15750';
  expect(() => replay(input)).toThrow(/standard deduction/i);
  history.priorYearStandardDeduction = '23625';
  history.priorYearPrimarySsn = '555-44-3333';
  expect(() => replay(input)).toThrow(/ownership|owner/i);
});

it('keeps an entirely same-year recovery out of income and preserves actual public constants denial',async()=>{
 const input=refundInput(2025,[refundSource(2025,'current','400',[refundPayment('actual January payment','2025-01-15','1000',{collection:'estimatedTaxPayments',index:0})])],[]);
 const result=calculateFederalTax(input);expect(result.schedule1?.taxableRefunds.toFixed()).toBe('0');expect(result.agi.toFixed()).toBe('50000');expect(calculateStateLocalIncomeTaxDeduction(input).total.toFixed()).toBe('600');expect(result.taxableStateRefundRecoveries?.years).toEqual([]);
 const originalConstants=await vi.importActual<typeof import('@/models/constants.js')>('@/models/constants.js');expect(()=>originalConstants.getConstants(2026)).toThrow();
});
