/** Finite original-sourced Pub525 recoveries; spec/federal/taxable-state-refund-recoveries.yaml. */
import Decimal from "decimal.js";
import {TaxableRefundWorksheetSchema, type FilingStatus, type TaxYearInput, type TaxableStateRefundYearInput, type TaxableStateRefundRecoveriesInput} from "@/models/inputs.js";
import {getConstants} from "@/models/constants.js";
import type {CalculatedLine} from "@/models/outputs.js";
import {AuditTrail} from "@/utils/audit.js";
import {currentLocalCivilDate, isActualDate} from "@/utils/civil-date.js";
import {roundDollar} from "@/utils/decimal.js";
import {assertObserved2026StateTaxRefundDates, calculateForm1099G, type Form1099GResult} from "./form-1099-g.js";
import {calculateTaxableRefundWorksheet, type TaxableRefundWorksheetResult} from "./taxable-refund-worksheet.js";

export interface TaxableStateRefundRecoveriesResult {
  taxableRefund: Decimal;
  taxableMortgageRecovery?: Decimal;
  currentYearRefund: Decimal;
  years: Array<{priorTaxYear:number; worksheet:TaxableRefundWorksheetResult}>;
  allocations: Form1099GResult["refundSources"];
  lines: CalculatedLine[];
}
const exclusions = ["priorYearHadAMT", "priorYearHadUnusedTaxCredits", "priorYearHadTaxCredits", "priorYearUsedSpecialTaxComputation", "priorYearUsedPreferentialTaxWorksheet", "priorYearWasDependent", "priorYearNonresidentAlien", "priorYearHadCarryoverBenefits", "priorYearHadEarlierRefunds", "priorYearBlind", "priorYearDeceased", "priorYearMandatoryItemization", "communityPropertyAllocationRequired"] as const;
type CombinedMortgageRecovery = NonNullable<TaxableStateRefundRecoveriesInput["combinedMortgageRecovery"]>;
function money(value: string | undefined, issue = "Refund historical and payment amounts require actual bounded nonnegative cents; unknown is not zero."): Decimal {
  if (value === undefined || !/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) throw new Error(issue);
  return new Decimal(value);
}
function source(value:string|undefined):asserts value is string {if(!value?.trim()) throw new Error("Refund requires actual documentary source references.");}

function completeRecoverySsn(value: string | undefined): string | undefined {
  if (!value || value !== value.trim() || !/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/.test(value)) return undefined;
  const digits = value.replaceAll("-", "");
  const area = digits.slice(0, 3);
  if (area === "000" || area === "666" || Number(area) >= 900
    || digits.slice(3, 5) === "00" || digits.slice(5) === "0000") return undefined;
  return digits;
}
/** Compare original lexemes and provenance, not merely equivalent monetary values. */
function original(value:unknown):string {
  if(Array.isArray(value)) return `array[${value.map(original).join(",")}]`;
  if(value !== null && typeof value === "object") return `object{${Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>`${JSON.stringify(key)}:${original(item)}`).join(",")}}`;
  return `${typeof value}:${JSON.stringify(value)}`;
}
export function supportsRefundRecoveryFilingStatus(
  receiptYear: number, priorYear: number, current: FilingStatus, historical: FilingStatus | undefined,
): historical is "single" | "married_filing_jointly" | "head_of_household" {
  if (current === historical && (current === "single" || current === "married_filing_jointly")) return true;
  return receiptYear === 2026 && priorYear === 2025
    && (current === "single" || current === "head_of_household")
    && (historical === "single" || historical === "head_of_household");
}

function historicalFacts(input:TaxYearInput, facts:TaxableStateRefundYearInput, combined: boolean): Decimal {
  const year=facts.priorTaxYear, status=facts.priorYearFilingStatus;
  if ((year!==2024 && year!==2025) || year>=input.taxpayer.taxYear) throw new Error("Refund collection requires an actual 2024 or 2025 historical return before receipt.");
  if (!supportsRefundRecoveryFilingStatus(input.taxpayer.taxYear, year, input.taxpayer.filingStatus, status)) throw new Error("Refund collection requires a supported actual historical filing status for this return.");
  source(facts.sourceReference);
  if(facts.sourceFactsConfirmed!==true || facts.priorYearPrimarySsn!==input.taxpayer.primary.ssn || facts.priorYearSpouseSsn!==input.taxpayer.spouse?.ssn) throw new Error("Refund historical return ownership must match actual current owners.");
  if (exclusions.some(key => facts[key] !== false) || facts.priorYearHadOtherRecoveries !== combined) {
    throw new Error("Refund special tax, carryover, owner, age or other-recovery treatment is unknown or outside this method.");
  }
  for(const person of [input.taxpayer.primary,...(input.taxpayer.spouse?[input.taxpayer.spouse]:[])]) {
    const dob=person.dateOfBirth;
    if(!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(Date.parse(dob+"T00:00:00Z")) || new Date(dob+"T00:00:00Z").toISOString().slice(0,10)!==dob || dob<=`${year-64}-01-01` || dob>`${year}-12-31`) throw new Error("Refund historical standard deduction requires actual under-65 birth dates.");
  }
  const joint=status==="married_filing_jointly";
  if(joint!==Boolean(input.taxpayer.spouse)) throw new Error("Refund history requires consistent actual return owners.");
  if(year===2025 && money(facts.priorYearSaltMagi).lt(money(facts.priorYearAdjustedGrossIncome))) throw new Error("Refund historical SALT MAGI contradicts actual AGI.");
  const expectedStandard=year===2025?getConstants(year).standardDeduction[status]:(joint?"29200":"14600");
  const standard=money(facts.priorYearStandardDeduction);
  if(!standard.eq(expectedStandard)) throw new Error("Refund historical standard deduction does not match independently sourced ordinary year/status amount.");
  if(typeof facts.priorYearItemized!=="boolean" || (facts.priorYearItemized && !["income","sales"].includes(facts.priorYearStateLocalTaxElection??""))) throw new Error("Refund requires actual historical deduction and income/sales election.");
  const income=money(facts.priorYearStateLocalTaxesPaid), property=money(facts.priorYearPropertyTaxesPaid), sales=money(facts.priorYearAlternativeGeneralSalesTaxDeduction);
  const itemized=money(facts.priorYearItemizedTotal), claimedSalt=money(facts.priorYearSaltDeduction), other=money(facts.priorYearOtherItemizedDeductions);
  const agi=money(facts.priorYearAdjustedGrossIncome), taxable=money(facts.priorYearTaxableIncome), extra=money(facts.priorYearAdditionalDeductions);
  if(!extra.isZero()) throw new Error("Refund additional below-AGI deductions require separately supported tax-benefit treatment.");
  const cap=year===2024?new Decimal(10000):roundDollar(Decimal.max(10000,new Decimal(40000).minus(Decimal.max(0,money(facts.priorYearSaltMagi).minus(500000)).times("0.30"))));
  if(facts.priorYearItemized) {
    if(!claimedSalt.eq(Decimal.min(cap,(facts.priorYearStateLocalTaxElection==="income"?income:sales).plus(property))) || !itemized.eq(claimedSalt.plus(other))) throw new Error("Refund actual historical ScheduleA deductions do not reconcile to original tax payments and cap.");
  } else if(!itemized.isZero() || !claimedSalt.isZero() || !other.isZero()) throw new Error("Refund standard-deduction return contradicts claimed itemized deductions.");
  const deduction=facts.priorYearItemized?itemized:standard;
  if(agi.lt(deduction) || !agi.minus(deduction).eq(taxable)) throw new Error("Refund actual historical taxable income is negative or does not reconcile; special Worksheet2 treatment is unsupported.");
  return cap;
}

/** The combined method requires the original recorded receipt and filed Schedule A by the selected cutoff. */
export function assertObservedCombinedMortgageRecovery(input: TaxYearInput, asOfDate?: string): void {
  const combined = input.taxableStateRefundRecoveries?.combinedMortgageRecovery;
  if (!combined) return;
  const today = currentLocalCivilDate();
  const cutoff = asOfDate ?? today;
  const receipt = combined.lenderReceipt.date;
  const filed = combined.filedScheduleA.filedOn;
  if (!isActualDate(cutoff) || cutoff > today || !isActualDate(receipt) || !receipt.startsWith("2026-")
    || !isActualDate(filed) || filed <= "2025-12-31" || receipt > cutoff || filed > cutoff) {
    throw new Error("Combined recovery requires the actual dated 2026 lender receipt and observed filed 2025 Schedule A by the calculation as-of date.");
  }
}

export function assertSeparateScalarRefundRecoveries(input: TaxYearInput): void {
  const year = input.taxpayer.taxYear;
  const worksheet = input.taxableRefundWorksheet;
  if (year !== 2026 || input.taxableStateRefundRecoveries || worksheet?.priorYearItemized !== true
    || worksheet.priorYearStateLocalTaxElection === "sales") return;
  const mortgageYears = input.mortgageInterestWorksheet?.priorYearInterestRecoveries
    .filter(row => new Decimal(row.refundReceived).gt(0)).map(row => row.originTaxYear);
  if (!mortgageYears?.length) return;
  if ((input.form1099G ?? []).some(form => {
    const stateYear = form.refundExpenseTaxYear;
    return form.refundPaymentBasis === undefined && stateYear !== year
      && Decimal.max(form.stateOrLocalTaxRefund ?? 0, form.stateLocalIncomeTaxRefund ?? 0).gt(0)
      && (stateYear === undefined || !Number.isInteger(stateYear) || stateYear < 1900 || stateYear > year
        || mortgageYears.some(origin => !Number.isInteger(origin) || origin < 1913 || origin >= year || origin === stateYear));
  })) {
    throw new Error("The state income tax and mortgage interest refunds require a combined historical recovery allocation unless actual expense years are known and distinct.");
  }
}

function combinedMortgageAmount(input: TaxYearInput, facts: TaxableStateRefundYearInput, combined: CombinedMortgageRecovery): {
  amount: Decimal; confirmedTaxableAmount: Decimal;
} {
  const { filedScheduleA, priorForm1098, currentForm1098, lenderReceipt } = combined;
  const statements = input.form1098;
  const mortgage = input.mortgageInterestWorksheet;
  const recovery = mortgage?.priorYearInterestRecoveries[0];
  const taxpayer = completeRecoverySsn(input.taxpayer.primary.ssn);
  if (combined.allItemizedRecoveriesConfirmed !== true || combined.noDuplicateOtherIncomeConfirmed !== true
    || combined.originalLenderStatementsConfirmed !== true || !mortgage || mortgage.sourceTaxYear !== 2026
    || mortgage.sourceFactsConfirmed !== true || mortgage.allHomeDebtIncluded !== true || !mortgage.sourceReference.trim()
    || mortgage.priorYearInterestRecoveries.length !== 1 || !recovery || !recovery.sourceId.trim() || recovery.sourceId !== combined.mortgageRecoverySourceId
    || recovery.originTaxYear !== 2025 || !recovery.form1098SourceId || recovery.form1098SourceId !== currentForm1098.sourceId
    || recovery.taxBenefitWorksheetConfirmed !== true || !recovery.taxBenefitWorksheetReference.trim()) {
    throw new Error("Combined recovery requires a complete, confirmed inventory and the actual 2025 mortgage recovery identity.");
  }
  if (!money(recovery.alreadyIncludedInOtherIncome).isZero() || recovery.otherIncomeSource !== undefined
    || input.form1099Misc.some(form => !new Decimal(form.otherIncome ?? "0").isZero())) {
    throw new Error("Combined recovery requires known absence of duplicate other-income reporting and supports no Form 1099-MISC Box 3 amount.");
  }
  if (statements.length !== 1 || currentForm1098.sourceFactsComplete !== true || currentForm1098.taxYear !== 2026 || !currentForm1098.sourceId?.trim()
    || original(statements[0]) !== original(currentForm1098)
    || priorForm1098.sourceFactsComplete !== true || priorForm1098.taxYear !== 2025 || !priorForm1098.sourceId?.trim()
    || priorForm1098.sourceId === currentForm1098.sourceId || currentForm1098.mortgageAcquisitionDate != null
    || priorForm1098.mortgageAcquisitionDate != null) {
    throw new Error("Combined recovery requires matching current and distinct prior original lender statements, without any lender transfer.");
  }
  const originalIds = [combined.stateSourceId, priorForm1098.sourceId, currentForm1098.sourceId, recovery.sourceId];
  if (new Set(originalIds.map(id => id.trim())).size !== originalIds.length) {
    throw new Error("Combined recovery requires distinct source identities for the state statement, lender statements and mortgage recovery.");
  }
  for (const [box, amount] of [
    [1, currentForm1098.mortgageInterestReceived], [2, currentForm1098.outstandingMortgagePrincipal],
    [2, priorForm1098.outstandingMortgagePrincipal], [6, currentForm1098.pointsPaid],
  ] as const) {
    money(amount, `Original Form 1098 Box ${box} requires actual bounded nonnegative cents.`);
  }
  source(priorForm1098.lender);
  source(priorForm1098.loanAccountReference);
  source(lenderReceipt.sourceReference);
  const originated = priorForm1098.mortgageOriginationDate;
  if (priorForm1098.lender !== currentForm1098.lender || lenderReceipt.lender !== currentForm1098.lender
    || priorForm1098.loanAccountReference !== currentForm1098.loanAccountReference
    || lenderReceipt.loanAccountReference !== currentForm1098.loanAccountReference
    || !originated || !isActualDate(originated) || originated > "2025-12-31"
    || originated !== currentForm1098.mortgageOriginationDate
    || input.taxpayer.spouse || completeRecoverySsn(lenderReceipt.primarySsn) !== taxpayer
    || completeRecoverySsn(combined.priorForm1098RecipientSsn) !== taxpayer
    || completeRecoverySsn(combined.currentForm1098RecipientSsn) !== taxpayer || lenderReceipt.sourceFactsConfirmed !== true) {
    throw new Error("Combined recovery requires the same original lender, loan account, origination date and primary owner on the receipt.");
  }
  const deduction = money(filedScheduleA.line8a);
  if (filedScheduleA.originalConfirmed !== true || filedScheduleA.soleFullyDeductedLoanConfirmed !== true
    || filedScheduleA.taxYear !== 2025 || completeRecoverySsn(filedScheduleA.primarySsn) !== taxpayer || filedScheduleA.sourceReference !== facts.sourceReference
    || !deduction.gt(0) || deduction.gt(money(facts.priorYearOtherItemizedDeductions))
    || !deduction.eq(money(priorForm1098.mortgageInterestReceived)) || !money(priorForm1098.pointsPaid).isZero()
    || !money(priorForm1098.refundOfOverpaidInterest).isZero() || !money(filedScheduleA.line8b).isZero() || !money(filedScheduleA.line8c).isZero()) {
    throw new Error("Combined recovery requires the filed 2025 Schedule A and fully deducted sole original loan interest without points.");
  }
  const amount = money(lenderReceipt.amount);
  if (lenderReceipt.interestPaidTaxYear !== recovery.originTaxYear || !amount.gt(0) || amount.gt(deduction)
    || !amount.eq(money(currentForm1098.refundOfOverpaidInterest))
    || !amount.eq(money(recovery.refundReceived))) {
    throw new Error("Combined recovery lender receipt, original Box 4 and mortgage recovery must reconcile to the actual deducted interest.");
  }
  return { amount, confirmedTaxableAmount: money(recovery.taxableRecovery) };
}

// Bounded money inputs have at most 14 cent digits. The product requires 28 digits.
const RecoveryDecimal = Decimal.clone({ precision: 32 });

function combinedWorksheet(input: TaxYearInput, facts: TaxableStateRefundYearInput, cap: Decimal,
  totalRefund: Decimal, combined: CombinedMortgageRecovery): { worksheet: TaxableRefundWorksheetResult; taxableMortgageRecovery: Decimal } {
  const { amount: mortgage, confirmedTaxableAmount } = combinedMortgageAmount(input, facts, combined);
  const incomeTaxes = money(facts.priorYearStateLocalTaxesPaid);
  const propertyTaxes = money(facts.priorYearPropertyTaxesPaid);
  const deductedSalt = money(facts.priorYearSaltDeduction);
  const excessOverSaltCap = incomeTaxes.plus(propertyTaxes).minus(deductedSalt);
  const afterSaltCap = Decimal.max(0, Decimal.min(totalRefund, incomeTaxes.plus(propertyTaxes)).minus(excessOverSaltCap));
  const alternativeSalt = Decimal.min(cap, money(facts.priorYearAlternativeGeneralSalesTaxDeduction).plus(propertyTaxes));
  const alternativeSalesTaxCap = Decimal.max(0, deductedSalt.minus(alternativeSalt));
  const state = Decimal.min(afterSaltCap, alternativeSalesTaxCap);
  const allRecoveries = state.plus(mortgage);
  const excessItemized = Decimal.max(0, money(facts.priorYearItemizedTotal).minus(money(facts.priorYearStandardDeduction)));
  const taxablePool = Decimal.min(excessItemized, allRecoveries);
  const denominator = new RecoveryDecimal(allRecoveries).times(100);
  const numerator = new RecoveryDecimal(taxablePool).times(100).times(new RecoveryDecimal(state).times(100));
  if (!numerator.mod(denominator).isZero()) {
    throw new Error("Combined recovery allocation requires exact cents for each Schedule 1 transfer.");
  }
  const taxableRefund = new Decimal(numerator.dividedToIntegerBy(denominator).div(100));
  const taxableMortgageRecovery = taxablePool.minus(taxableRefund);
  if (!taxableMortgageRecovery.eq(confirmedTaxableAmount)) {
    throw new Error("Confirmed mortgage worksheet amount does not match the computed combined recovery transfer.");
  }
  const audit = new AuditTrail();
  audit.record("Combined Recovery WS", "2a-7", "State refund after the historical SALT cap", afterSaltCap,
    "Actual state refund less taxes paid over historical Schedule A line 5e, floored at zero");
  audit.record("Combined Recovery WS", "2-1a", "Eligible state income tax recovery", state,
    "Worksheet 2a amount capped by the deduction over the historical alternative sales-tax deduction", { "Alternative sales-tax cap": alternativeSalesTaxCap });
  audit.record("Combined Recovery WS", "2-2", "Eligible prior-year mortgage interest recovery", mortgage,
    "Actual lender receipt for the fully deducted sole Schedule A line 8a interest");
  audit.record("Combined Recovery WS", "2-11", "Combined taxable recovery", taxablePool,
    "Smaller of eligible recoveries or actual itemized deductions over the ordinary standard deduction", { "Total eligible recoveries": allRecoveries, "Excess itemized deductions": excessItemized });
  audit.record("Combined Recovery WS", "Schedule 1-1", "Taxable state income tax recovery", taxableRefund,
    "Combined taxable recovery multiplied by the state share of eligible recoveries");
  audit.record("Combined Recovery WS", "Schedule 1-8z", "Taxable mortgage interest recovery", taxableMortgageRecovery,
    "Combined taxable recovery remaining after the state share; agrees with the confirmed mortgage worksheet");
  return { taxableMortgageRecovery, worksheet: {
    totalRefund, excessItemized, excessOverSaltCap, alternativeSalesTaxCap, taxableRefund,
    taxBenefitAmount: Decimal.min(totalRefund, excessItemized), saltCapApplied: excessOverSaltCap.gt(0),
    alternativeSalesTaxCapApplied: alternativeSalesTaxCap.lt(afterSaltCap), lines: audit.getLines(),
  } };
}

export function calculateTaxableStateRefundRecoveries(input:TaxYearInput):TaxableStateRefundRecoveriesResult {
  const packet=input.taxableStateRefundRecoveries, year=input.taxpayer.taxYear;
  if(!packet || input.taxableRefundWorksheet || ![2025,2026].includes(year)) throw new Error("Refund source collection and legacy worksheet are mutually exclusive supported methods.");
  source(packet.sourceReference);
  if(packet.methodVersion!=="state-income-tax-recoveries-v1" || packet.sourceTaxYear!==year || packet.sourceFactsConfirmed!==true || packet.allRefundSourcesIncludedConfirmed!==true || original(packet.originalTaxpayer)!==original(input.taxpayer)) throw new Error("Refund collection requires complete current original owner/year facts.");
  const forms=(input.form1099G??[]).filter(form=>form.refundPaymentBasis!==undefined || Decimal.max(new Decimal(form.stateOrLocalTaxRefund??0),new Decimal(form.stateLocalIncomeTaxRefund??0)).gt(0));
  if(!forms.length || forms.length>100 || !packet.sourceOriginals || packet.sourceOriginals.length!==forms.length) throw new Error("Refund collection requires exact complete original refund inventory.");
  const combined = packet.combinedMortgageRecovery;
  if (combined) {
    const state = forms[0];
    const payments = state?.refundPaymentBasis?.payments;
    if (year !== 2026 || forms.length !== 1 || state?.sourceId !== combined.stateSourceId || state.accountHolder !== "primary"
      || payments?.length !== 1 || !payments[0]?.datePaid?.startsWith("2025-")) {
      throw new Error("Combined recovery requires one actual 2026 state refund for a single 2025 income-tax payment.");
    }
    const taxpayer = completeRecoverySsn(input.taxpayer.primary.ssn);
    if (!taxpayer) throw new Error("Combined recovery requires a complete primary SSN.");
    if (completeRecoverySsn(state.recipientSsn) !== taxpayer) {
      throw new Error("Combined recovery requires the actual Form 1099-G recipient SSN to match the primary taxpayer.");
    }
    assertObserved2026StateTaxRefundDates(forms, currentLocalCivilDate());
    assertObservedCombinedMortgageRecovery(input);
  }
  const ids=new Set<string>(), paymentRefs=new Set<string>(), currentLinks=new Set<string>();
  for(const form of forms) {
    if(!form.sourceId || ids.has(form.sourceId)) throw new Error("Refund collection has a missing or duplicate original identity.");
    ids.add(form.sourceId);
    const originals=packet.sourceOriginals.filter(row=>row.sourceId===form.sourceId);
    const saved=originals[0];
    if(originals.length!==1 || !saved || original(saved.original)!==original(form)) throw new Error("Refund original source was edited or does not match the current statement.");
    if(form.accountHolder==="spouse" && !input.taxpayer.spouse) throw new Error("Refund spouse source requires actual joint owners.");
    if(!form.refundPaymentBasis) throw new Error("Refund collection requires actual complete payment basis for each source, not guessed origin years.");
    for(const payment of form.refundPaymentBasis.payments??[]) {
      source(payment.sourceReference);
      const paymentIdentity=payment.sourceReference.trim();
      if(paymentRefs.has(paymentIdentity)) throw new Error("Refund collection reuses an original payment across sources.");
      paymentRefs.add(paymentIdentity);
      if(payment.datePaid?.startsWith(`${year}-`)) {
        const link=payment.currentYearPayment;
        if(!link || !["estimatedTaxPayments","extensionPayments"].includes(link.collection) || !Number.isInteger(link.index) || link.index<0) throw new Error("Refund current-year payment requires its actual canonical payment identity.");
        const key=`${link.collection}:${link.index}`;
        if(currentLinks.has(key)) throw new Error("Refund current-year payment was allocated more than once.");
        currentLinks.add(key);
        const actual=input.adjustments?.[link.collection]?.[link.index];
        if(!actual || actual.type!=="state" || actual.state!==form.refundPaymentBasis.state || actual.date!==payment.datePaid || !money(actual.amount).eq(money(payment.amount))) throw new Error("Refund current-year original payment does not match actual return payment facts.");
        if (actual.application && form.refundTaxYear !== undefined && actual.application.taxYear !== form.refundTaxYear) {
          throw new Error("The linked payment's applied tax year must agree with the Form 1099-G Box 3 state-return year.");
        }
      } else if(payment.currentYearPayment!==undefined) throw new Error("Historical refund payment cannot claim a current-year payment identity.");
    }
  }
  const government=calculateForm1099G(forms,year,input.taxpayer.filingStatus);
  const groups=new Map<number,Form1099GResult["refundSources"]>();
  let currentYearRefund=new Decimal(0);
  for(const row of government.refundSources) {
    if(row.refundExpenseTaxYear===year) currentYearRefund=currentYearRefund.plus(row.amount);
    else groups.set(row.refundExpenseTaxYear,[...(groups.get(row.refundExpenseTaxYear)??[]),row]);
  }
  if(!packet.years || packet.years.length!==groups.size || new Set(packet.years.map(facts=>facts.priorTaxYear)).size!==packet.years.length) throw new Error("Refund collection requires exactly one actual worksheet per historical deduction year.");
  if (combined && !groups.has(2025)) throw new Error("Combined recovery requires a positive state refund allocated to the actual 2025 tax deduction year.");
  const audit=new AuditTrail(), results:TaxableStateRefundRecoveriesResult["years"]=[];
  let taxableRefund=new Decimal(0);
  let taxableMortgageRecovery: Decimal | undefined;
  for(const [priorYear,rows] of [...groups].sort(([a],[b])=>a-b)) {
    const facts=packet.years.find(facts=>facts.priorTaxYear===priorYear);
    if(!facts) throw new Error("Refund historical deduction-year facts are missing.");
    const cap = historicalFacts(input, facts, combined !== undefined);
    const stateIncomeItemizer = facts.priorYearItemized === true && facts.priorYearStateLocalTaxElection === "income";
    const positiveStateRecovery = rows.some(row => row.amount.gt(0));
    if (!combined && year === 2026 && stateIncomeItemizer && positiveStateRecovery
      && input.mortgageInterestWorksheet?.priorYearInterestRecoveries.some(recovery =>
        recovery.originTaxYear === priorYear && new Decimal(recovery.refundReceived).gt(0))) {
      throw new Error("The state income tax and mortgage interest refunds require a combined historical recovery allocation.");
    }
    const basisTotal=forms.reduce((total,form)=>total.plus((form.refundPaymentBasis?.payments??[]).filter(payment=>payment.datePaid?.startsWith(`${priorYear}-`)).reduce((subtotal,payment)=>subtotal.plus(money(payment.amount)),new Decimal(0))),new Decimal(0));
    if(basisTotal.gt(money(facts.priorYearStateLocalTaxesPaid))) throw new Error("Refund payment basis exceeds actual historical income-tax payments.");
    let worksheet: TaxableRefundWorksheetResult;
    if (combined) {
      const row = rows[0];
      if (!stateIncomeItemizer || !positiveStateRecovery || rows.length !== 1 || !row || !currentYearRefund.isZero()) {
        throw new Error("Combined recovery requires one positive historical income-tax itemized refund and no current-year recovery allocation.");
      }
      ({ worksheet, taxableMortgageRecovery } = combinedWorksheet(input, facts, cap, row.amount, combined));
    } else {
      worksheet=calculateTaxableRefundWorksheet(rows.map(row=>({stateLocalIncomeTaxRefund:row.amount.toString(),refundTaxYear:row.refundTaxYear,refundExpenseTaxYear:priorYear})),TaxableRefundWorksheetSchema.parse(facts),year);
    }
    taxableRefund=taxableRefund.plus(worksheet.taxableRefund);
    results.push({priorTaxYear:priorYear,worksheet});
    audit.merge(worksheet.lines.map(line=>({...line,form:`Refund ${priorYear}: ${line.form}`})));
  }
  audit.record("Taxable State Refund Recoveries","taxable","Taxable prior-year state income-tax refunds",taxableRefund,
    combined ? "State allocation of the validated combined recovery worksheet" : "Sum separately validated historical deduction-year worksheets; current-year amounts excluded");
  audit.record("Taxable State Refund Recoveries","current","Same-year income-tax recovery",currentYearRefund,"Reduce current-year ScheduleA income-tax payment deduction once; do not include in Schedule1");
  return {taxableRefund,currentYearRefund,years:results,allocations:government.refundSources,lines:audit.getLines(),
    ...(taxableMortgageRecovery === undefined ? {} : { taxableMortgageRecovery })};
}
