/** Government payment sources. Spec: spec/federal/form-1099-g-sources.yaml. */
import Decimal from "decimal.js";
import type { Form1099G, TaxYearInput } from "@/models/inputs.js";
import type { CalculatedLine } from "@/models/outputs.js";
import { AuditTrail } from "@/utils/audit.js";
import { isActualDate } from "@/utils/civil-date.js";
import { resolveCashFarmCrp, type CashFarmSourceInput } from "@/engine/schedules/schedule-se-crp-sources.js";

type Owner = "primary" | "spouse";
export interface GovernmentPaymentSource {
  sourceId: string;
  accountHolder?: Owner;
  sourceFactsVerified: boolean;
  unemploymentReceived: Decimal;
  currentYearRepaid: Decimal;
  netUnemployment: Decimal;
  taxableFamilyLeave: Decimal;
  taxableRtaa: Decimal;
  taxableGrants: Decimal;
  federalWithheld: Decimal;
}
export interface GovernmentUnemploymentProgram {
  programId: string;
  accountHolder?: Owner;
  sourceIds: string[];
  netBenefits: Decimal;
  openingContributions: Decimal;
  contributionsRecovered: Decimal;
  endingContributions: Decimal;
  taxableUnemployment: Decimal;
}
export interface Form1099GResult {
  taxYear: number;
  sourceFactsVerified: boolean;
  taxableUnemployment: Decimal;
  currentYearRepaid: Decimal;
  taxableFamilyLeave: Decimal;
  taxableRtaa: Decimal;
  taxableGrants: Decimal;
  otherIncome: Decimal;
  federalWithheld: Decimal;
  sources: GovernmentPaymentSource[];
  programs: GovernmentUnemploymentProgram[];
  refundSources: Array<{ sourceId: string; accountHolder?: Owner; amount: Decimal; refundTaxYear: number; refundExpenseTaxYear: number }>;
  stateWithholding: Array<{ sourceId: string; accountHolder?: Owner; state: string; statePayerId?: string; amount: Decimal }>;
  lines: CalculatedLine[];
}

function amount(value: string | undefined, label: string): Decimal {
  if (value === undefined || !/^-?\d+(\.\d+)?$/.test(value)) throw new Error(`Form1099G requires actual ${label}; unknown is not zero.`);
  const number = new Decimal(value);
  if (!number.isFinite() || number.lt(0)) throw new Error(`Form1099G ${label} must be finite and nonnegative.`);
  return number;
}
function text(value: string | undefined, label: string): string {
  if (!value?.trim()) throw new Error(`Form1099G requires actual ${label}.`);
  return value.trim();
}

const refundYearEnd2026 = "2026-12-31";

export function allows2026AnnualRefundOriginal(today: string, asOfDate = today): boolean {
  return today > refundYearEnd2026 && isActualDate(asOfDate) && asOfDate >= refundYearEnd2026 && asOfDate <= today;
}

/** Specs: taxable-state-refund-recoveries.yaml#2026-observed-receipt and guided-tax-refund.yaml#2026_observed_single_year_receipt. */
export function assertObserved2026StateTaxRefundDates(
  forms: Form1099G[] | undefined,
  today: string,
  asOfDate = today,
  requireSingleYearDates = false,
): void {
  const dates = forms?.flatMap(form => {
    const scalarDate = form.refundReceivedDate;
    if (form.refundPaymentBasis) {
      const basisDate = form.refundPaymentBasis.receivedDate;
      if (scalarDate && basisDate && scalarDate !== basisDate) throw new Error("Conflicting state tax refund receipt dates.");
      return [basisDate];
    }
    if (requireSingleYearDates && Decimal.max(form.stateOrLocalTaxRefund ?? 0, form.stateLocalIncomeTaxRefund ?? 0).gt(0)) {
      if (!scalarDate && allows2026AnnualRefundOriginal(today, asOfDate) && form.taxYear === 2026
        && form.sourceFormRevision === "2026-12" && form.sourceFactsComplete === true
        && form.sourceFactsConfirmed === true && form.actualReceiptConfirmed === true) return [];
      return [scalarDate];
    }
    return [];
  });
  if (!dates?.length) return;
  if (!isActualDate(asOfDate) || asOfDate > today) {
    throw new Error("State tax refunds require a valid calculation as-of date on or before today.");
  }
  if (dates.some(receivedDate =>
    !receivedDate || !isActualDate(receivedDate) || !receivedDate.startsWith("2026-") || receivedDate > asOfDate)) {
    throw new Error("Enter the actual state tax refund receipt date in 2026 on or before the calculation as-of date.");
  }
}

/** Exact-cent original-payment allocation; no residual is silently assigned to a year. */
function allocateRefund(form: Form1099G, refund: Decimal, taxYear: number): Array<{year:number; amount:Decimal}> {
  const basis = form.refundPaymentBasis;
  if (!basis || form.refundExpenseTaxYear !== undefined) throw new Error("Refund payment basis and scalar expense year are mutually exclusive.");
  if (basis.sourceFactsConfirmed !== true || basis.allPaymentsForStateReturnIncludedConfirmed !== true) throw new Error("Refund requires complete confirmed original payment basis.");
  text(basis.sourceReference, "refund payment-basis reference");
  const date = (value: string | undefined) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value+"T00:00:00Z")) || new Date(value+"T00:00:00Z").toISOString().slice(0,10)!==value) throw new Error("Refund requires an actual valid payment or receipt date.");
    return value;
  };
  const received = date(basis.receivedDate);
  if (Number(received.slice(0,4)) !== taxYear || !/^[A-Z]{2}$/.test(basis.state ?? "")) throw new Error("Refund receipt year and actual payment state must reconcile.");
  if (!basis.payments?.length || basis.payments.length > 100) throw new Error("Refund requires its bounded complete original payment inventory.");
  const Exact = Decimal.clone({precision:80});
  const cents = (value: string | undefined, label:string) => {
    const number = amount(value,label);
    if (value === undefined || !/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) throw new Error("Refund payment allocation requires bounded exact-cent amounts.");
    return new Exact(number.toString()).times(100);
  };
  const refundCents = cents(refund.toString(), "refund cents");
  const years = new Map<number, Decimal>();
  const refs = new Set<string>();
  for (const payment of basis.payments) {
    const ref = text(payment.sourceReference, "original payment reference");
    if(refs.has(ref)) throw new Error("Refund repeats an original payment identity.");
    refs.add(ref);
    const paid = date(payment.datePaid), year = Number(paid.slice(0,4));
    if (![2024,2025,2026].includes(year) || year > taxYear || paid > received) throw new Error("Refund payment year/date is outside the supported actual cohort.");
    const paidCents = cents(payment.amount,"original payment amount");
    years.set(year, (years.get(year) ?? new Exact(0)).plus(paidCents));
  }
  const total = [...years.values()].reduce((a,b)=>a.plus(b),new Exact(0));
  if (refundCents.gt(total)) throw new Error("Refund exceeds its actual complete original payment basis.");
  return [...years].sort(([a],[b])=>a-b).map(([year,value])=>{
    const numerator = refundCents.times(value);
    if (total.isZero()) return {year,amount:new Decimal(0)};
    if (!numerator.mod(total).isZero()) throw new Error("Refund pro-rata allocation produces fractional cents; a separately supported allocation method is required.");
    return {year,amount:new Decimal(numerator.div(total).div(100).toString())};
  });
}

export function calculateForm1099G(forms: Form1099G[], taxYear = 2025, filingStatus?: TaxYearInput["taxpayer"]["filingStatus"],
  farmContext?: Omit<CashFarmSourceInput, "form1099G">,
): Form1099GResult {
  if (![2022, 2023, 2024, 2025, 2026].includes(taxYear)) throw new Error(`Form1099G source worksheet does not support tax year ${taxYear}.`);
  const farmTotals = farmContext?.taxpayer.taxYear === taxYear
    && farmContext.taxpayer.filingStatus === filingStatus
    && forms.some(form => form.agriculturePayments !== undefined && amount(form.agriculturePayments, "Box7 agriculture payments").gt(0))
    ? resolveCashFarmCrp({ ...farmContext, form1099G: forms }).box7Totals
    : undefined;
  const audit = new AuditTrail();
  const seenIds = new Set<string>(), seenStatements = new Set<string>();
  const sources: GovernmentPaymentSource[] = [];
  const programs = new Map<string, GovernmentUnemploymentProgram>();
  const refundSources: Form1099GResult["refundSources"] = [];
  const stateWithholding: Form1099GResult["stateWithholding"] = [];
  for (const [index, form] of forms.entries()) {
    const sourceFields = ["sourceId", "refundPaymentBasis", "refundExpenseTaxYear", "accountReference", "taxYear", "sourceFormRevision", "sourceFactsConfirmed", "actualReceiptConfirmed", "additionalWorksheetRequired", "programType", "rtaaPayments", "taxableGrants", "grantIncomeCategory", "agriculturePayments", "tradeOrBusinessRefund", "marketGain", "familyLeaveBenefits", "familyLeaveProgramType", "currentYearRepaid", "priorYearRepaid", "unemploymentReceivedBeforeRepayment", "box1IncludesCurrentYearRepayment", "repaymentSourceReference", "unrecoveredAfterTaxContributions", "contributionProgramId", "contributionHistoryReference", "contributionBalanceReconciled", "allProgramPaymentsIncluded", "stateTaxReporting", "statePayerId"] as const;
    const verified = taxYear === 2026 || sourceFields.some(field => form[field] !== undefined);
    if (verified && taxYear < 2025) throw new Error("Actual Form1099G source worksheets are unavailable for this historical year; do not relabel the source.");
    const sourceId = verified ? text(form.sourceId, "source identity") : `legacy-${index + 1}`;
    if (seenIds.has(sourceId)) throw new Error("Form1099G duplicate source identity.");
    seenIds.add(sourceId);
    const record = (line: string, description: string, value: Decimal, formula: string) => audit.record("Form1099-G", `${sourceId}:${line}`, description, value, formula);
    // Preserve the former direct-call preview only for historical records without
    // any actual source contract. The verified path must retain missing facts.
    const box1 = amount(verified ? form.unemploymentCompensation : form.unemploymentCompensation ?? "0", "Box1 unemployment");
    const withheld = amount(verified ? form.federalWithheld : form.federalWithheld ?? "0", "Box4 withholding");
    let received = box1, repayment = new Decimal(0), balance = new Decimal(0), family = new Decimal(0), rtaa = new Decimal(0), grants = new Decimal(0);
    let programId = sourceId, programKey = JSON.stringify(["source", sourceId]);
    if (verified) {
      if (form.sourceFactsComplete !== true || form.sourceFactsConfirmed !== true || form.actualReceiptConfirmed !== true) throw new Error("Form1099G requires complete confirmed actual source and receipt facts before defaults.");
      if (form.taxYear !== taxYear) throw new Error("Form1099G source year must match the return.");
      if (form.sourceFormRevision !== (taxYear === 2026 ? "2026-12" : "2024-03")) throw new Error("Form1099G source revision does not match the source year.");
      text(form.payer, "payer");
      const payerTin = text(form.payerTin, "payer TIN").replace(/-/g, "");
      if (!/^\d{9}$/.test(payerTin)) throw new Error("Form1099G requires the actual nine-digit payer TIN.");
      if (!form.accountHolder) throw new Error("Form1099G requires actual recipient owner.");
      if (form.accountHolder === "spouse" && filingStatus && filingStatus !== "married_filing_jointly") throw new Error("Form1099G spouse payments require a joint return.");
      const statementKey = JSON.stringify([payerTin, form.accountHolder, text(form.accountReference, "statement reference").toLowerCase(), taxYear]);
      if (seenStatements.has(statementKey)) throw new Error("Form1099G duplicate or corrected statement requires reconciliation.");
      seenStatements.add(statementKey);
      if (form.additionalWorksheetRequired !== false) throw new Error("Form1099G has a separate unresolved source worksheet.");
      if (form.programType !== "government-unemployment" && form.programType !== "other-government") throw new Error("Form1099G employer/private/union program requires separate source classification.");
      repayment = amount(form.currentYearRepaid, "current-year repayment");
      if (!amount(form.priorYearRepaid, "prior-year repayment").isZero() && !form.priorYearRepaymentSource) throw new Error("Form1099G prior-year repayment requires its actual earlier-return records.");
      if (repayment.gt(0)) {
        text(form.repaymentSourceReference, "repayment source reference");
        received = amount(form.unemploymentReceivedBeforeRepayment, "gross receipts before repayment");
        if (typeof form.box1IncludesCurrentYearRepayment !== "boolean") throw new Error("Form1099G requires actual Box1 repayment reporting reconciliation.");
        if (repayment.gt(received)) throw new Error("Form1099G repayment exceeds actual current-year receipts.");
        const expectedBox = form.box1IncludesCurrentYearRepayment ? received : received.minus(repayment);
        if (!expectedBox.eq(box1)) throw new Error("Form1099G Box1 and actual repayment records do not reconcile.");
      } else if (form.unemploymentReceivedBeforeRepayment !== undefined && !amount(form.unemploymentReceivedBeforeRepayment, "gross receipts").eq(box1)) {
        throw new Error("Form1099G gross receipts do not reconcile to Box1 without a repayment.");
      }
      balance = amount(form.unrecoveredAfterTaxContributions, "unrecovered nondeductible unemployment contributions");
      if (form.programType !== "government-unemployment" && (received.gt(0) || balance.gt(0))) throw new Error("Form1099G unemployment amounts require actual government-unemployment program classification.");
      if (balance.gt(0) || form.contributionProgramId !== undefined) {
        programId = text(form.contributionProgramId, "contribution program identity");
        text(form.contributionHistoryReference, "contribution history reference");
        if (form.contributionBalanceReconciled !== true || form.allProgramPaymentsIncluded !== true) throw new Error("Form1099G actual contribution balance and complete program payment history must be reconciled.");
        programKey = JSON.stringify(["program", payerTin, form.accountHolder, programId]);
      }
      rtaa = amount(form.rtaaPayments, "Box5 RTAA");
      grants = amount(form.taxableGrants, "Box6 taxable grants");
      if (grants.gt(0) && form.grantIncomeCategory !== "nonbusiness") throw new Error("Form1099G taxable grant requires actual nonbusiness classification or separate business/farm worksheet.");
      const agricultural = amount(form.agriculturePayments, "Box7 agriculture payments");
      if (amount(form.marketGain, "Box9 market gain").gt(0) || (agricultural.gt(0) && !farmTotals?.get(sourceId)?.eq(agricultural))) {
        throw new Error("Form1099G agriculture or CCC payments require the separate farm worksheet.");
      }
      if (typeof form.tradeOrBusinessRefund !== "boolean") throw new Error("Form1099G requires actual Box8 business-refund status.");
      const refund = amount(form.stateOrLocalTaxRefund, "Box2 refund"), alias = amount(form.stateLocalIncomeTaxRefund, "legacy Box2 refund alias");
      if (refund.gt(0) && alias.gt(0) && !refund.eq(alias)) throw new Error("Form1099G refund aliases do not reconcile.");
      const refundAmount = Decimal.max(refund, alias);
      if (form.refundPaymentBasis !== undefined) {
        if (!Number.isInteger(form.refundTaxYear) || form.refundTaxYear === undefined || form.refundTaxYear < 1900 || form.refundTaxYear > taxYear) throw new Error("Form1099G requires the actual Box3 state-return year.");
        if (form.tradeOrBusinessRefund !== false) throw new Error("Refund payment basis only supports nonbusiness income-tax recoveries.");
        for (const row of allocateRefund(form, refundAmount, taxYear)) {
          refundSources.push({sourceId, accountHolder:form.accountHolder, amount:row.amount, refundTaxYear:form.refundTaxYear, refundExpenseTaxYear:row.year});
          record(`2:${row.year}`, `Actual refund allocated to payment year ${row.year}`, row.amount, "Original Box2 × complete actual payments in year / complete original payments; exact cents only");
        }
      } else if (refundAmount.gt(0)) {
        if (!Number.isInteger(form.refundTaxYear) || form.refundTaxYear === undefined || form.refundTaxYear < 1900 || form.refundTaxYear > taxYear) throw new Error("Form1099G requires the actual refund origin year.");
        if (!Number.isInteger(form.refundExpenseTaxYear) || form.refundExpenseTaxYear === undefined || form.refundExpenseTaxYear < 1900 || form.refundExpenseTaxYear > taxYear) throw new Error("Form1099G requires the actual refunded expense year, separately from Box3.");
        if (form.tradeOrBusinessRefund) throw new Error("Form1099G business refund requires its separate business tax-benefit worksheet.");
        refundSources.push({ sourceId, accountHolder: form.accountHolder, amount: refundAmount, refundTaxYear: form.refundTaxYear, refundExpenseTaxYear: form.refundExpenseTaxYear });
        record("2", `Refund for state return ${form.refundTaxYear}, actual expense year ${form.refundExpenseTaxYear}`, refundAmount, "Source amount only; separate historical tax-benefit calculation required");
      }
      family = taxYear === 2026 ? amount(form.familyLeaveBenefits, "Box10 family leave") : amount(form.familyLeaveBenefits ?? "0", "family leave source");
      if (family.gt(0) && (taxYear !== 2026 || form.familyLeaveProgramType !== "state-pfml-family")) throw new Error("Form1099G family benefits require the actual 2026 source and state family-leave classification; medical/private benefits need separate treatment.");
      if (agricultural.gt(0)) {
        if (form.programType !== "other-government" || form.tradeOrBusinessRefund || form.refundPaymentBasis
          || form.priorYearRepaymentSource || [box1, repayment, balance, refundAmount, rtaa, grants, family].some(value => !value.isZero())) {
          throw new Error("Form1099G Box 7 mixed sources require a separate worksheet.");
        }
        record("7", "Actual Box 7 agricultural payments", agricultural, "Reconciled to individual receipts and included only on Schedule F");
      }
      const stateTax = amount(form.stateWithheld, "state withholding");
      if (form.stateTaxReporting === "none") {
        if (!stateTax.isZero() || form.state?.trim() || form.statePayerId?.trim()) throw new Error("Form1099G saved state information contradicts no state reporting.");
      } else if (form.stateTaxReporting === "single") {
        const state = text(form.state, "source state").toUpperCase();
        if (!/^[A-Z]{2}$/.test(state)) throw new Error("Form1099G requires actual source state information.");
        stateWithholding.push({ sourceId, accountHolder: form.accountHolder, state, ...(form.statePayerId?.trim() ? { statePayerId: form.statePayerId.trim() } : {}), amount: stateTax });
        record(taxYear === 2026 ? "12" : "11", "Actual state withholding", stateTax, "Actual source state withholding; never an income reduction");
      } else throw new Error("Form1099G multiple or unknown state reporting needs separate actual state records.");
    } else {
      record("legacy", "Unverified historical unemployment", received, "Historical Box1 aggregate; actual program, repayment and contribution sources unresolved");
    }
    const net = received.minus(repayment);
    const existing = programs.get(programKey);
    if (existing) {
      if (!existing.openingContributions.eq(balance)) throw new Error("Form1099G shared program contribution balances do not reconcile.");
      existing.netBenefits = existing.netBenefits.plus(net);
      existing.sourceIds.push(sourceId);
    } else programs.set(programKey, { programId, accountHolder: form.accountHolder, sourceIds: [sourceId], netBenefits: net, openingContributions: balance, contributionsRecovered: new Decimal(0), endingContributions: new Decimal(0), taxableUnemployment: new Decimal(0) });
    sources.push({ sourceId, accountHolder: form.accountHolder, sourceFactsVerified: verified, unemploymentReceived: received, currentYearRepaid: repayment, netUnemployment: net, taxableFamilyLeave: family, taxableRtaa: rtaa, taxableGrants: grants, federalWithheld: withheld });
    record("1", "Actual reported unemployment Box1", box1, "Source Box1 before withholding; repayment reporting is separately reconciled");
    record("repayment", "Current-year unemployment repaid", repayment, "Actual current-year benefits repaid once; preserve Repaid return annotation");
    record("4", "Federal income tax withheld", withheld, "Source Box4 kept separate from taxable income");
    if (verified) {
      record("5", "RTAA other income", rtaa, "Publication525 RTAA; Schedule1 other income");
      record("6", "Actual nonbusiness taxable grant income", grants, "Confirmed nonbusiness Box6; separate business/farm grants excluded from this route");
      if (taxYear === 2026) record("10", "State PFML family-leave other income", family, "Rev.Rul.2025-4 situations2/5: full gross family benefits; no unemployment basis or wage treatment");
    }
  }
  for (const program of programs.values()) {
    program.contributionsRecovered = Decimal.min(program.netBenefits, program.openingContributions);
    program.endingContributions = program.openingContributions.minus(program.contributionsRecovered);
    program.taxableUnemployment = program.netBenefits.minus(program.contributionsRecovered);
    const prefix = `${program.sourceIds.join("+")}:program`;
    audit.record("Form1099-G", `${prefix}:contributions-recovered`, "Actual nondeductible unemployment contributions recovered", program.contributionsRecovered, "Minimum of pooled net program benefits and reconciled available balance; recovered once");
    audit.record("Form1099-G", `${prefix}:ending-contributions`, "Remaining nondeductible unemployment contributions", program.endingContributions, "Actual available balance less contributions recovered");
    audit.record("Form1099-G", `${prefix}:taxable-unemployment`, "Taxable government unemployment", program.taxableUnemployment, "Pooled actual receipts less current-year repayments and contribution recovery");
  }
  const sumSources = (key: "currentYearRepaid" | "taxableFamilyLeave" | "taxableRtaa" | "taxableGrants" | "federalWithheld") => sources.reduce((total, source) => total.plus(source[key]), new Decimal(0));
  const taxableUnemployment = [...programs.values()].reduce((total, program) => total.plus(program.taxableUnemployment), new Decimal(0));
  const taxableFamilyLeave = sumSources("taxableFamilyLeave"), taxableRtaa = sumSources("taxableRtaa"), taxableGrants = sumSources("taxableGrants");
  const otherIncome = taxableFamilyLeave.plus(taxableRtaa).plus(taxableGrants);
  audit.record("Form1099-G", "taxable-unemployment", "Total taxable unemployment", taxableUnemployment, "Sum reconciled source programs once; downstream line rounding remains separate");
  audit.record("Form1099-G", "other-income", "Separate government other income", otherIncome, "State PFML family benefits plus RTAA plus confirmed nonbusiness taxable grants");
  return { taxYear, sourceFactsVerified: taxYear >= 2025 && sources.every(source => source.sourceFactsVerified), taxableUnemployment, currentYearRepaid: sumSources("currentYearRepaid"), taxableFamilyLeave, taxableRtaa, taxableGrants, otherIncome, federalWithheld: sumSources("federalWithheld"), sources, programs: [...programs.values()], refundSources, stateWithholding, lines: audit.getLines() };
}
