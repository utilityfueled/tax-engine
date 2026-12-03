"use client";
import type { ReactNode } from "react";
import {isSeparateStatePreview} from '@/lib/guided-interview-bridge';
import {PASeparateReturnPreview} from '@/components/pa-separate-return-preview';
import {PAMinimumRefundNotice} from '@/components/pa-minimum-refund-notice';

import { isStartedNec, sumKnownBusinessAmounts } from "@/lib/guided-business-facts";
import { professionalWageringDraftSchema, readGuidedProfessionalWagering, readProfessionalWageringAmount } from "@/lib/guided-professional-wagering";
import { isStartedRental, knownRentalExpenses } from "@/lib/guided-rental-facts";
import { unemploymentEntries, isStartedUnemployment, governmentSourceTotal } from "@/lib/guided-unemployment-facts";
import { socialSecurityEntries, isStartedSocialSecurity, socialSecuritySourceTotal } from "@/lib/guided-social-security-facts";
import { isStartedInvestment } from "@/lib/guided-investment-facts";
import { isStartedOid, type OidEntryData } from "@/lib/guided-oid-facts";
import { hasEnteredAmount } from "@/lib/guided-required-facts";
import { stateEstimatedPaymentFactErrors, usesDedicatedStatePaymentReceipts } from "@/lib/guided-state-facts";
import { isStartedRetirement, needsGuidedSimplifiedMethod, normalizeGuidedRetirementCode } from "@/lib/guided-retirement-source-inputs";
import { formatGuidedCurrency, parseGuidedDisplayAmount, sumGuidedDisplayAmounts } from "@/lib/guided-currency";
import { guidedDependentCountError } from "@/lib/guided-taxpayer-facts";
import type { ScheduleBPartThreeDraft } from "@/lib/guided-schedule-b-part-three";

import { ProvisionalFederalEstimateBasis, provisionalFederalTickerLabel } from "@/components/refund-ticker";
import { RetroShell } from "@/components/retro-shell";
import { ScheduleBPartThreeDetails } from "./schedule-b-part-three-details";
import type { GuidedPreviewMetrics } from "@/lib/guided-interview-bridge";
import {
  type AdjustmentData,
  type CreditsData,
  type DeductionData,
  type GuidedFlowState,
  type InterviewSectionId,
  type VisitedSectionStatus,
  type OtherTaxesData,
  type PaymentData,
  type PersonalInfoData,
  type RentalPropertyEntryData,
  type RetirementEntryData,
  type SelfEmploymentSectionData,
  type SocialSecurityData,
  type StateReturnData,
  type UnemploymentData,
  type W2EntryData,
  type InterestEntryData,
  type DividendEntryData,
  type BrokerageEntryData,
  getGuidedSectionRoute,
  emptyDeductionData,
  filingStatusOptions,
  getStandardDeductionAmount,
  getSectionData,
  getVisitedSectionStatus,
  type GuidedRenderAnalysis,
  supportedStates,
  type SupportedStateCode,
} from "@/lib/guided-interview-flow";

const formatCurrency = formatGuidedCurrency;
function hasValue(value: string): boolean {
  const amount = parseGuidedDisplayAmount(value);
  return amount.isFinite() && !amount.isZero();
}

// ── Section summary cards ──────────────────────────────────────────────────

function PersonalInfoSummary({
  data,
  filingStatus,
  taxYear,
}: {
  data: PersonalInfoData | undefined;
  filingStatus: string | null;
  taxYear?: number | null;
}) {
  if (!data && !filingStatus) return null;

  const filingLabel = filingStatus
    ? filingStatusOptions.find((o) => o.value === filingStatus)?.label ?? filingStatus
    : "Not selected";
  const name = data
    ? [data.firstName, data.middleName, data.lastName].filter(Boolean).join(" ") || "Not entered"
    : "Not entered";
  const address = data
    ? [data.addressLine1, data.city, data.state, data.zip].filter(Boolean).join(", ") || "Not entered"
    : "Not entered";
  const depCount = data?.dependentCount && Number(data.dependentCount) > 0
    ? Number(data.dependentCount)
    : 0;
  const dependentSummary = taxYear === 2026 && guidedDependentCountError(data, taxYear)
    ? "Needs confirmation"
    : depCount === 0 ? "None" : `${depCount} dependent(s)`;
  const detailedDeps = data?.dependents?.filter((d) => d.firstName.trim() || d.lastName.trim()) ?? [];

  return (
    <div className="guided-review-card">
      <div className="guided-review-row">
        <span className="guided-review-label">Filing status</span>
        <span className="guided-review-value">{filingLabel}</span>
      </div>
      <div className="guided-review-row">
        <span className="guided-review-label">Name</span>
        <span className="guided-review-value">{name}</span>
      </div>
      <div className="guided-review-row">
        <span className="guided-review-label">Address</span>
        <span className="guided-review-value">{address}</span>
      </div>
      <div className="guided-review-row">
        <span className="guided-review-label">Dependents</span>
        <span className="guided-review-value">{dependentSummary}</span>
      </div>
      {detailedDeps.map((dep, i) => (
        <div key={i} className="guided-review-row">
          <span className="guided-review-label">
            {[dep.firstName, dep.lastName].filter(Boolean).join(" ")}
          </span>
          <span className="guided-review-value">
            {dep.relationship}{dep.qualifiesForCTC ? " · CTC" : ""}{dep.qualifiesForODC ? " · ODC" : ""}{dep.qualifiesForEIC ? " · EIC" : ""}
          </span>
        </div>
      ))}
    </div>
  );
}

function W2Summary({ entries }: { entries: W2EntryData[] | undefined }) {
  if (!entries || entries.length === 0) return <p className="guided-review-empty">No W-2s entered.</p>;

  const filledEntries = entries.filter((e) => hasValue(e.wages) || hasValue(e.federalWithheld));
  if (filledEntries.length === 0) return <p className="guided-review-empty">No W-2s with data entered.</p>;

  return (
    <div className="guided-review-card">
      {filledEntries.map((entry, i) => (
        <div key={i} className="guided-review-row">
          <span className="guided-review-label">
            {entry.employerName || `W-2 #${i + 1}`}
          </span>
          <span className="guided-review-value">
            {formatCurrency(entry.wages)} wages, {formatCurrency(entry.federalWithheld)} withheld
          </span>
        </div>
      ))}
    </div>
  );
}

function SelfEmploymentSummary({ data, state }: { data: SelfEmploymentSectionData | undefined; state: GuidedFlowState }) {
  const { necEntries, manualGrossReceipts, expenses, businessFacts } = data ?? {};
  if (businessFacts?.professionalWagering !== undefined) {
    const saved = professionalWageringDraftSchema.safeParse(businessFacts.professionalWagering);
    if (!saved.success) return <p className="guided-review-empty">Review the saved professional wagering ledger.</p>;
    let reconciled: ReturnType<typeof readGuidedProfessionalWagering> = undefined;
    try { reconciled = data && readGuidedProfessionalWagering(data, state); }
    catch { /* The review row directs the taxpayer back to incomplete sources. */ }
    const withholding = reconciled?.forms && sumKnownBusinessAmounts(reconciled.forms.map(form => form.federalWithheld));
    const fields = [
      ["Gross taxable wagering gains", saved.data.grossTaxableWageringGains],
      ["Wagering losses", saved.data.wageringLosses],
      ["Otherwise deductible wagering expenses", saved.data.otherwiseDeductibleWageringExpenses],
    ];
    return <div className="guided-review-card">{fields.map(([label, value]) => {
      const amount = readProfessionalWageringAmount(value);
      return <div key={label} className="guided-review-row">
        <span className="guided-review-label">{label}</span>
        <span className="guided-review-value">{amount === undefined ? "Review source amount" : formatCurrency(amount)}</span>
      </div>;
    })}{saved.data.w2gSources && <div className="guided-review-row">
      <span className="guided-review-label">Form W-2G federal withholding</span>
      <span className="guided-review-value">{withholding == null ? "Review original statements" : formatCurrency(withholding)}</span>
    </div>}</div>;
  }
  const entries = (necEntries ?? []).filter(isStartedNec);
  const hasMileageLog = businessFacts?.standardMileage !== undefined;
  if (!hasMileageLog && !entries.length && !hasEnteredAmount(manualGrossReceipts) && !Object.values(expenses ?? {}).some(hasEnteredAmount)) return <p className="guided-review-empty">No self-employment source amounts entered.</p>;
  const rows: Array<[string, Array<string | undefined>]> = [
    ["1099-NEC receipts", entries.map(entry => entry.nonemployeeCompensation)],
    ["Receipts not already reported on 1099-NEC", [manualGrossReceipts]],
    ["Returns and allowances", [businessFacts?.returnsAndAllowances]],
    ["Cost of goods sold", [businessFacts?.costOfGoodsSold]],
    ["Schedule C other income", [businessFacts?.otherIncome]],
  ];
  if (!hasMileageLog) rows.push(["Entered expenses before tax limits", [...Object.values(expenses ?? {}), businessFacts?.contractLabor, businessFacts?.depreciation, businessFacts?.legalAndProfessional]]);
  return <div className="guided-review-card">{rows.map(([label, values]) => {
    const total = sumKnownBusinessAmounts(values);
    return <div key={label} className="guided-review-row"><span className="guided-review-label">{label}</span><span className="guided-review-value">{total === null ? "Unknown — review source amounts" : formatCurrency(total)}</span></div>;
  })}{hasMileageLog && <div className="guided-review-row"><span className="guided-review-label">Business mileage</span><span className="guided-review-value">Mileage log entered</span></div>}</div>;
}

function InvestmentSummary({
  interestEntries,
  dividendEntries,
  brokerageEntries,
  oidEntries,
}: {
  interestEntries: InterestEntryData[] | undefined;
  dividendEntries: DividendEntryData[] | undefined;
  brokerageEntries: BrokerageEntryData[] | undefined;
  oidEntries?: OidEntryData[];
}) {
  const interest = (interestEntries ?? []).filter(isStartedInvestment);
  const dividends = (dividendEntries ?? []).filter(isStartedInvestment);
  const transactions = (brokerageEntries ?? []).flatMap(entry => entry.transactions.filter(isStartedInvestment));
  const oid = (oidEntries ?? []).filter(isStartedOid);
  if (!interest.length && !dividends.length && !transactions.length && !oid.length) return <p className="guided-review-empty">No investment income entered.</p>;
  const sourceTotal = (values: Array<string | undefined>) => {
    const total = sumGuidedDisplayAmounts(values);
    return values.every(hasEnteredAmount) && total.isFinite() ? formatCurrency(total) : "Unknown — review source amounts";
  };
  const rows: Array<[string, Array<string | undefined>]> = [];
  if (interest.length) rows.push(["Taxable interest (Boxes 1 and 3)", interest.flatMap(entry => [entry.interestIncome, entry.usSavingsBondInterest])], ["Tax-exempt interest", interest.map(entry => entry.taxExemptInterest)]);
  if (dividends.length) rows.push(["Ordinary dividends", dividends.map(entry => entry.ordinaryDividends)], ["Qualified dividends included above", dividends.map(entry => entry.qualifiedDividends)], ["Capital-gain distributions", dividends.map(entry => entry.capitalGainDistributions)], ["Exempt-interest dividends", dividends.map(entry => entry.exemptInterestDividends)]);
  if (transactions.length) rows.push(["Sale proceeds", transactions.map(transaction => transaction.proceeds)], ["Source cost basis", transactions.map(transaction => transaction.costBasis)], ["Wash-sale loss disallowed", transactions.map(transaction => transaction.washSaleDisallowed)]);
  if (oid.length) rows.push(["OID Box 1 source amounts", oid.map(entry => entry.originalIssueDiscount)], ["OID Box 8 Treasury source amounts", oid.map(entry => entry.treasuryOID)], ["OID Box 11 exempt source amounts", oid.map(entry => entry.taxExemptOID)], ["OID Box 2 interest before recipient adjustments", oid.map(entry => entry.otherPeriodicInterest)]);
  return <div className="guided-review-card">{rows.map(([label, values]) => <div className="guided-review-row" key={label}><span className="guided-review-label">{label}</span><span className="guided-review-value">{sourceTotal(values)}</span></div>)}</div>;
}

function DeductionsSummary({ data, filingStatus, taxYear }: { data: DeductionData | undefined; filingStatus: string | null; taxYear?: number | null }) {
  const current = data ?? emptyDeductionData;
  const stdAmount = getStandardDeductionAmount(filingStatus as Parameters<typeof getStandardDeductionAmount>[0], taxYear);

  if (current.method !== "itemized") {
    return (
      <div className="guided-review-card">
        <div className="guided-review-row">
          <span className="guided-review-label">Method</span>
          <span className="guided-review-value">{current.method === "nonitemized" ? "No standard or itemized deduction; current charity reviewed separately" : "Standard deduction"}</span>
        </div>
        {current.method === "standard" && stdAmount > 0 && <div className="guided-review-row">
          <span className="guided-review-label">Base standard deduction</span>
          <span className="guided-review-value">{formatCurrency(stdAmount)}</span>
        </div>}
        {current.gamblingWinnings?.trim() && <div className="guided-review-row"><span className="guided-review-label">Gambling winnings (income)</span><span className="guided-review-value">{formatCurrency(current.gamblingWinnings)}</span></div>}
      </div>
    );
  }

  const items = [
    { label: taxYear === 2026 ? "Saved medical expense total" : "Medical expenses", value: current.medicalExpenses },
    { label: "State/local taxes", value: current.stateLocalTaxes },
    { label: "Real estate taxes", value: current.realEstateTaxes },
    { label: "Personal property taxes", value: current.personalPropertyTaxes ?? "" },
    { label: "Investment interest", value: current.investmentInterestExpense ?? "" },
    { label: "Wagering losses", value: current.gamblingLosses ?? "" },
    { label: "Otherwise deductible wagering expenses", value: current.gamblingExpenses ?? "" },
    { label: "Gambling winnings (income)", value: current.gamblingWinnings ?? "" },
    { label: "Reported mortgage interest before payment allocation and limits", value: current.mortgageInterest },
    ...(current.mortgageEntries ?? []).flatMap((entry, index) => [
      { label: `Mortgage ${index + 1} actual interest paid by this return`, value: entry.interestPaidByReturnAmount ?? "" },
      { label: `Mortgage ${index + 1} purchase points (before qualification)`, value: entry.pointsPaid ?? "" },
      { label: `Mortgage ${index + 1} actual real estate taxes`, value: entry.propertyTaxPaid ?? "" },
      { label: `Mortgage ${index + 1} annual insurance allocation (before limits)`, value: entry.hasMortgageInsuranceAllocation === true ? entry.insurancePremiumsAllocableToYear ?? "" : "" },
    ]),
    { label: "Non-W-2 withholding deducted elsewhere", value: current.nonW2IncomeTaxesDeductedElsewhere ?? "" },
    { label: current.donationEntries?.some(entry => entry.type === "cash" && entry.cashAmountBasis === "gross-payment")
      ? "Entered charitable amounts before subtracting benefits" : "Charitable contributions", value: current.charitableContributions },
  ].filter((item) => hasValue(item.value));

  return (
    <div className="guided-review-card">
      <div className="guided-review-row">
        <span className="guided-review-label">Method</span>
        <span className="guided-review-value">Itemized (Schedule A)</span>
      </div>
      {current.medicalMileage !== undefined && <div className="guided-review-row">
        <span className="guided-review-label">Medical mileage</span>
        <span className="guided-review-value">Mileage log entered</span>
      </div>}
      {current.medicalReceipt !== undefined && <div className="guided-review-row">
        <span className="guided-review-label">Medical expenses</span>
        <span className="guided-review-value">Receipt entered</span>
      </div>}
      {items.map((item) => (
        <div key={item.label} className="guided-review-row">
          <span className="guided-review-label">{item.label}</span>
          <span className="guided-review-value">{formatCurrency(item.value)}</span>
        </div>
      ))}
    </div>
  );
}

function AdjustmentsSummary({ data }: { data: AdjustmentData | undefined }) {
  if (!data) return <p className="guided-review-empty">No adjustments entered.</p>;

  const items = [
    { label: "Saved HSA deduction estimate (not calculated)", value: data.hsaDeduction },
    ...(data.hsaAccounts ?? []).map((account, index) => ({ label: `HSA ${index + 1} ${account.accountOwner || "unknown owner"}: personal contributions before limits`, value: account.contributionsMade })),
    { label: "Saved student-loan gross interest needing source reconciliation", value: data.studentLoanInterest },
    { label: "Saved health premium amount to reconcile", value: data.selfEmployedHealthInsurance },
    { label: "Saved educator net expenses needing source reconciliation", value: data.educatorExpenses },
    { label: "IRA deduction", value: data.iraDeduction },
    { label: "Alimony paid", value: data.alimonyPaid },
  ].filter((item) => hasValue(item.value));

  if (items.length === 0 && !data.hsaAccounts?.length && !data.educatorExpenseSources?.length && !data.studentLoanFacts && !data.healthInsuranceFacts && data.movingExpenses === undefined) return <p className="guided-review-empty">No adjustments entered.</p>;

  return (
    <div className="guided-review-card">
      {data.movingExpenses !== undefined && <p className="guided-hint">Moving expense records entered. Review the original expenses and reimbursements in Adjustments to Income.</p>}
      {!!data.hsaAccounts?.length && <p className="guided-hint">{data.hsaAccounts.length} HSA owner worksheet(s). Contributions are source amounts; eligibility and limits determine the deduction.</p>}
      {data.healthInsuranceFacts && <div>
        <p className="guided-hint">{data.healthInsuranceFacts.sourceFactsConfirmed === true ? "Health insurance sources checked" : "Health insurance sources need confirmation"}. Paid premiums below are before monthly eligibility, funding exclusions, age caps and business income limits.</p>
        {data.healthInsuranceFacts.plans.flatMap((plan, planIndex) => plan.payments.map((payment, paymentIndex) => <div key={`health-${planIndex}-${paymentIndex}`} className="guided-review-row"><span className="guided-review-label">Plan {planIndex + 1} {plan.accountHolder || "unknown owner"}: payment {paymentIndex + 1} owner/business paid premium</span><span className="guided-review-value">{hasEnteredAmount(payment.ownerOrBusinessPaid) ? formatCurrency(payment.ownerOrBusinessPaid) : "Unknown"}</span></div>))}
      </div>}
      {data.studentLoanFacts && <div>
        <p className="guided-hint">{data.studentLoanFacts.sourceFactsConfirmed === true ? "Student-loan sources checked" : "Student-loan sources need confirmation"}. Interest below is before qualification, benefit reductions and income limits.</p>
        {(data.studentLoanFacts.loans ?? []).map((loan, index) => <div key={`loan-${index}`} className="guided-review-row"><span className="guided-review-label">Loan {index + 1} {loan.accountHolder || "unknown owner"}: paid interest before qualification</span><span className="guided-review-value">{hasEnteredAmount(loan.interestPaid) ? formatCurrency(loan.interestPaid) : "Unknown"}</span></div>)}
      </div>}
      {(data.educatorExpenseSources ?? []).map((source, index) => <div key={`educator-${index}`}>
        <p className="guided-hint">{source.sourceFactsConfirmed === true ? "Educator sources checked" : "Educator sources need confirmation"}. Paid costs below are before eligibility, reimbursements and deduction limits.</p>
        {(source.expenses ?? []).map((expense, expenseIndex) => <div key={expenseIndex} className="guided-review-row"><span className="guided-review-label">Educator {index + 1} {source.accountHolder || "unknown owner"}: expense {expenseIndex + 1} before qualification</span><span className="guided-review-value">{hasEnteredAmount(expense.amount) ? formatCurrency(expense.amount) : "Unknown"}</span></div>)}
      </div>)}
      {items.map((item) => (
        <div key={item.label} className="guided-review-row">
          <span className="guided-review-label">{item.label}</span>
          <span className="guided-review-value">{formatCurrency(item.value)}</span>
        </div>
      ))}
    </div>
  );
}

function CreditsSummary({ data }: { data: CreditsData | undefined }) {
  if (!data) return <p className="guided-review-empty">No credits entered.</p>;

  const items: { label: string; value: string }[] = [];

  if (hasValue(data.dependentCare.expenses)) {
    items.push({
      label: data.dependentCare.qualifyingIndividuals
        ? "Dependent care expenses"
        : "Dependent care expenses (needs qualifying count)",
      value: data.dependentCare.expenses,
    });
  }

  const filledStudents = data.education.aocStudents.filter((s) => s.qualifiedExpenses.trim());
  if (filledStudents.length > 0) {
    const totalEdu = sumGuidedDisplayAmounts(filledStudents.map((student) => student.qualifiedExpenses));
    items.push({ label: `Education (${filledStudents.length} student${filledStudents.length > 1 ? "s" : ""})`, value: String(totalEdu) });
  }

  const llcStudents = (data.education.llcStudents ?? []).filter(student => student.qualifiedExpenses.trim());
  if (llcStudents.length) {
    items.push({ label: `Lifetime Learning expenses (${llcStudents.length} student${llcStudents.length === 1 ? "" : "s"})`, value: sumGuidedDisplayAmounts(llcStudents.map(student => student.qualifiedExpenses)).toString() });
  } else if (data.education.llcExpenses.trim()) {
    items.push({ label: "Saved Lifetime Learning total (needs student records)", value: data.education.llcExpenses });
  }

  const adoptionExpenses = (data.adoption?.children ?? []).flatMap(child => child.expensesByYear ?? []).filter(entry => entry.amount.trim());
  if (adoptionExpenses.length) items.push({ label: "Entered adoption expenses (all source years)", value: sumGuidedDisplayAmounts(adoptionExpenses.map(entry => entry.amount)).toString() });
  const attemptExpenses = data.adoption?.singleDomesticAttempt2026?.paid2025QualifiedExpenses;
  if (attemptExpenses?.trim()) items.push({ label: "Entered 2025 domestic adoption attempt expenses", value: attemptExpenses });
  const adoptionBenefits = (data.adoption?.children ?? []).filter(child => child.employerBenefits?.trim());
  if (adoptionBenefits.length) items.push({ label: "Employer adoption benefits", value: sumGuidedDisplayAmounts(adoptionBenefits.map(child => child.employerBenefits ?? "")).toString() });
  const vehicleReports = (data.vehicles?.entries ?? []).filter(vehicle => vehicle.sellerReportCreditAmount?.trim());
  if (vehicleReports.length) items.push({ label: "Vehicle seller-reported credits (before qualification and reconciliation)", value: sumGuidedDisplayAmounts(vehicleReports.map(vehicle => vehicle.sellerReportCreditAmount ?? "")).toString() });

  const energyRecords = [...(data.energy.qualifiedImprovements ?? []), ...(data.energy.cleanEnergyProperties ?? [])];
  if (energyRecords.length > 0) {
    items.push({ label: "Entered energy property costs (before qualification and limits)", value: sumGuidedDisplayAmounts(energyRecords.map((record) => record.qualifiedCost)).toString() });
  }
  if (data.energy.priorYearCarryforward?.trim()) {
    items.push({ label: "Prior-year residential clean-energy carryforward", value: data.energy.priorYearCarryforward });
  }

  if (items.length === 0) return <p className="guided-review-empty">{data.education.aocStudents.length || data.education.llcStudents?.length || data.adoption?.children.length || data.adoption?.singleDomesticAttempt2026 || data.vehicles?.entries.length ? "Credit source records need more details." : "No credits entered."}</p>;

  return (
    <div className="guided-review-card">
      {items.map((item) => (
        <div key={item.label} className="guided-review-row">
          <span className="guided-review-label">{item.label}</span>
          <span className="guided-review-value">{formatCurrency(item.value)}</span>
        </div>
      ))}
    </div>
  );
}

function PaymentsSummary({ data }: { data: PaymentData | undefined }) {
  if (!data) return <p className="guided-review-empty">No additional payments entered.</p>;

  const filledPayments = (data.estimatedPayments ?? []).filter((p) => p.amount.trim());
  const extensionPayments = (data.extensionPayments ?? []).filter((p) => p.amount.trim());
  const appliedCredits = (data.priorYearAppliedCredits ?? []).filter((p) => p.amount.trim());
  const hasClassifiedOtherPayments = extensionPayments.length > 0 || appliedCredits.length > 0;
  if (filledPayments.length === 0 && !hasClassifiedOtherPayments && !data.otherPayments.trim()) {
    return <p className="guided-review-empty">No additional payments entered.</p>;
  }

  const totalEstimated = sumGuidedDisplayAmounts(filledPayments.map((payment) => payment.amount));

  return (
    <div className="guided-review-card">
      {filledPayments.length > 0 && (
        <div className="guided-review-row">
          <span className="guided-review-label">
            Estimated payments ({filledPayments.length})
          </span>
          <span className="guided-review-value">{formatCurrency(totalEstimated)}</span>
        </div>
      )}
      {extensionPayments.length > 0 && (
        <div className="guided-review-row">
          <span className="guided-review-label">Extension payments ({extensionPayments.length})</span>
          <span className="guided-review-value">{formatCurrency(sumGuidedDisplayAmounts(extensionPayments.map((payment) => payment.amount)))}</span>
        </div>
      )}
      {appliedCredits.length > 0 && (
        <div className="guided-review-row">
          <span className="guided-review-label">Prior-year overpayment applied ({appliedCredits.length})</span>
          <span className="guided-review-value">{formatCurrency(sumGuidedDisplayAmounts(appliedCredits.map((payment) => payment.amount)))}</span>
        </div>
      )}
      {!hasClassifiedOtherPayments && data.otherPayments.trim() && (
        <div className="guided-review-row">
          <span className="guided-review-label">Saved payment total (needs classification)</span>
          <span className="guided-review-value">{formatCurrency(data.otherPayments)}</span>
        </div>
      )}
    </div>
  );
}

function RetirementSummary({ entries }: { entries: RetirementEntryData[] | undefined }) {
  if (!entries || entries.length === 0) return <p className="guided-review-empty">No 1099-R entered.</p>;

  const filledEntries = entries.filter(isStartedRetirement);
  if (filledEntries.length === 0) return <p className="guided-review-empty">No 1099-R with data entered.</p>;

  return (
    <div className="guided-review-card">
      {filledEntries.map((entry, i) => {
        const confirmedBlank = entry.sourceFactsConfirmed === true && entry.simplifiedMethod?.statementCoversContractConfirmed === true
          && !entry.requiresCodeConfirmation && !entry.requiresIraConfirmation && needsGuidedSimplifiedMethod(entry);
        const code = entry.distributionCode?.trim() ?? "";
        const showCode = /^[1-9ABCDEFGHJKLMNPQRSTUWY]{1,2}$/.test(normalizeGuidedRetirementCode(code));
        const codeLabel = entry.sourceTaxYear === "2026" ? "Box 7a distribution code"
          : entry.sourceTaxYear === "2025" ? "Box 7 distribution code" : "Distribution code";
        const codeStatus = entry.requiresCodeConfirmation ? "needs reconfirmation" : code ? "needs review" : "not entered";
        const codeSummary = [codeLabel, showCode && code, (!showCode || entry.requiresCodeConfirmation) && codeStatus].filter(Boolean).join(" ");

        return (
          <div key={i} className="guided-review-row">
            <span className="guided-review-label">{entry.payer || `1099-R #${i + 1}`}</span>
            <span className="guided-review-value">
              {hasEnteredAmount(entry.taxableAmount)
                ? `${formatCurrency(entry.taxableAmount)} reported in Box 2a`
                : confirmedBlank ? "Box 2a blank on the original" : "Box 2a amount not entered"}
              {", "}
              {hasEnteredAmount(entry.federalWithheld)
                ? `${formatCurrency(entry.federalWithheld)} withheld`
                : "Box 4 amount not entered"}
              {`, ${codeSummary}`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function SocialSecuritySummary({ data }: { data: SocialSecurityData | undefined }) {
  const entries = socialSecurityEntries(data).filter(isStartedSocialSecurity);
  if (!entries.length) return <p className="guided-review-empty">No Social Security benefits entered.</p>;
  const net = socialSecuritySourceTotal(entries, "netBenefits");
  const withheld = socialSecuritySourceTotal(entries, "federalWithheld");
  return <div className="guided-review-card">
    {entries.map((entry, index) => <div className="guided-review-row" key={index}><span className="guided-review-label">{entry.recipient || `Benefit statement ${index + 1}`}{entry.beneficiaryRole === "other" ? " — belongs to another beneficiary" : ""}</span><span className="guided-review-value">{entry.sourceFactsConfirmed === true ? "Source checked" : "Source facts need review"}</span></div>)}
    <div className="guided-review-row"><span className="guided-review-label">Net benefits belonging to this return</span><span className="guided-review-value">{net === null ? "Unknown" : formatCurrency(net)}</span></div>
    <div className="guided-review-row"><span className="guided-review-label">Federal withholding belonging to this return</span><span className="guided-review-value">{withheld === null ? "Unknown" : formatCurrency(withheld)}</span></div>
  </div>;
}

function UnemploymentSummary({ data }: { data: UnemploymentData | undefined }) {
  const entries = unemploymentEntries(data).filter(isStartedUnemployment);
  if (!entries.length) return <p className="guided-review-empty">No government-payment records entered.</p>;
  const total = governmentSourceTotal(entries, "compensation");
  const withheld = governmentSourceTotal(entries, "federalWithheld");
  const farm = data?.cashFarm;
  const showAgriculture = Boolean(farm) || entries.some(entry => parseGuidedDisplayAmount(entry.agriculturePayments).gt(0));
  const agriculture = showAgriculture ? governmentSourceTotal(entries, "agriculturePayments") : null;
  return <div className="guided-review-card">
    {entries.map((entry, index) => <div className="guided-review-row" key={index}><span className="guided-review-label">{entry.payer || `Government statement ${index + 1}`}</span><span className="guided-review-value">{entry.sourceFactsConfirmed === true ? "Source checked" : "Source facts need review"}</span></div>)}
    <div className="guided-review-row"><span className="guided-review-label">Original unemployment compensation</span><span className="guided-review-value">{total === null ? "Unknown" : formatCurrency(total)}</span></div>
    <div className="guided-review-row"><span className="guided-review-label">Government federal withholding</span><span className="guided-review-value">{withheld === null ? "Unknown" : formatCurrency(withheld)}</span></div>
    {showAgriculture && <>
      <div className="guided-review-row"><span className="guided-review-label">Original USDA agriculture payments (Box 7)</span><span className="guided-review-value">{agriculture === null ? "Unknown" : formatCurrency(agriculture)}</span></div>
      <p>{farm?.sourceFactsConfirmed === true ? "Cash-farm originals checked" : "Cash-farm originals need confirmation"}</p>
    </>}
  </div>;
}

function RentalIncomeSummary({ entries }: { entries: RentalPropertyEntryData[] | undefined }) {
  if (!entries || entries.length === 0) return <p className="guided-review-empty">No rental properties entered.</p>;

  const filledEntries = entries.filter(isStartedRental);
  if (filledEntries.length === 0) return <p className="guided-review-empty">No rental properties with data entered.</p>;

  return (
    <div className="guided-review-card">
      {filledEntries.map((entry, i) => {
        const totalExpenses = knownRentalExpenses(entry);
        const rents = sumKnownBusinessAmounts([entry.rents]);

        return (
          <div key={i} className="guided-review-row">
            <span className="guided-review-label">
              {entry.description || `Property #${i + 1}`}
            </span>
            <span className="guided-review-value">
              {rents === null ? "Unknown rents" : `${formatCurrency(rents)} rents`}, {totalExpenses === null ? "unknown expenses" : `${formatCurrency(totalExpenses)} entered expenses`} before ownership allocation and tax limits
            </span>
          </div>
        );
      })}
    </div>
  );
}

function OtherTaxesSummary({ data }: { data: OtherTaxesData | undefined }) {
  if (!data) return <p className="guided-review-empty">No other taxes entered.</p>;

  const items: string[] = [];
  if (hasValue(data.householdEmploymentWages)) items.push(`Household wages: ${formatCurrency(data.householdEmploymentWages)}`);
  if (data.acknowledgedSETax) items.push("Self-employment tax applies");
  if (data.acknowledgedAdditionalMedicare) items.push("Additional Medicare tax applies");
  if (data.acknowledgedNIIT) items.push("Net investment income tax applies");

  if (items.length === 0) return <p className="guided-review-empty">No other taxes apply.</p>;

  return (
    <div className="guided-review-card">
      {items.map((item) => (
        <div key={item} className="guided-review-row">
          <span className="guided-review-label">{item}</span>
        </div>
      ))}
    </div>
  );
}

function StateReturnSummary({
  stateCode,
  taxYear,
  data,
  preview,
}: {
  stateCode: SupportedStateCode | null;
  taxYear?: number | null;
  data: StateReturnData | undefined;
  preview: GuidedPreviewMetrics | null;
}) {
  if (!stateCode) return <p className="guided-review-empty">No state return.</p>;

  const stateName = supportedStates.find((s) => s.code === stateCode)?.name ?? stateCode;
  const separateMetrics=isSeparateStatePreview(preview?.state)?preview?.state:null;
  const stateMetrics = isSeparateStatePreview(preview?.state)?null:(preview?.state??null);
  const stateRefund = parseGuidedDisplayAmount(stateMetrics?.stateRefund);
  const stateOwed = parseGuidedDisplayAmount(stateMetrics?.stateAmountOwed);

  const estimates = data?.stateEstimatedPayments ?? [];
  const usesDedicatedReceipts = usesDedicatedStatePaymentReceipts(stateCode);
  const needsPaymentConfirmation = !usesDedicatedReceipts
    && Object.keys(stateEstimatedPaymentFactErrors(estimates, stateCode)).length > 0;
  const excludesOtherTaxYears = !usesDedicatedReceipts && estimates.some((payment) => (
    payment.application?.confirmed === true && payment.application.taxYear !== String(taxYear)
  ));
  const filledPayments = needsPaymentConfirmation ? [] : estimates.filter((payment) => hasValue(payment.amount)
    && (usesDedicatedReceipts || payment.application?.taxYear === String(taxYear)));
  const totalEstimated = sumGuidedDisplayAmounts(filledPayments.map((payment) => payment.amount));

  return (
    <div className="guided-review-card">
      <div className="guided-review-row">
        <span className="guided-review-label">State</span>
        <span className="guided-review-value">{stateName} ({stateCode})</span>
      </div>
      {separateMetrics&&<PASeparateReturnPreview metrics={separateMetrics}/>}
      {stateMetrics && (
        <>
          <div className="guided-review-row">
            <span className="guided-review-label">{stateMetrics.schoolDistrict ? "Ohio IT1040 tax" : "State tax"}</span>
            <span className="guided-review-value">{formatCurrency(stateMetrics.stateTax)}</span>
          </div>
          {stateMetrics.paNonpayableRefund === undefined && <div className="guided-review-row">
            <span className="guided-review-label">
              {stateMetrics.schoolDistrict ? (stateRefund.gt(0) ? "Ohio IT1040 refund" : stateOwed.gt(0) ? "Ohio IT1040 balance due" : "Ohio IT1040 result") : (stateRefund.gt(0) ? "State refund" : stateOwed.gt(0) ? "State balance due" : "State result")}
            </span>
            <span className="guided-review-value">
              {stateRefund.gt(0)
                  ? formatCurrency(stateMetrics.stateRefund)
                  : stateOwed.gt(0)
                    ? formatCurrency(stateMetrics.stateAmountOwed)
                  : "—"}
            </span>
          </div>}
          <PAMinimumRefundNotice requestedRefund={stateMetrics.paNonpayableRefund} />
        </>
      )}
      {stateMetrics?.paLocalEIT?.status==='held'&&<section aria-label="Local earned income tax final review"><h4>Pennsylvania local earned income tax</h4><p role="alert">{stateMetrics.paLocalEIT.message}</p></section>}
      {stateMetrics?.paLocalEIT?.status==='calculated'&&<section aria-label="Local earned income tax final review"><h4>Pennsylvania local earned income tax{stateMetrics.paLocalEIT.provisional?' (provisional 2026)':''}</h4><p>One return per municipality; file each with its collector. Review only; this does not file.</p>
        {stateMetrics.paLocalEIT.returns.map(r=><div key={r.psdCode}><h5>{r.municipality} ({r.psdCode}), {r.from} through {r.through}{r.collector?` — ${r.collector}`:''}</h5>
          {([['Local taxable earned income',r.earnedIncome],['Local tax',r.tax],['Local withholding allowed',r.withholding],['Local total payments',r.totalPayments],['Local refund',r.refund],['Local credit to next year',r.creditNextYear],['Local amount due',r.taxDue]]as const).map(([label,value])=><div key={label} className="guided-review-row"><span className="guided-review-label">{label}</span><span className="guided-review-value">{formatCurrency(value)}</span></div>)}</div>)}
      </section>}
      {stateMetrics?.schoolDistrict&&<section aria-label="School district final review"><h4>SD100 — {stateMetrics.schoolDistrict.districtName} ({stateMetrics.schoolDistrict.districtCode})</h4><p>{stateMetrics.schoolDistrict.taxType==="traditional"?"2025 traditional-base district":stateMetrics.schoolDistrict.taxType==="none"?"2025 non-taxing residence district":"2025 earned-income district"} result; these payments are separate from IT1040. A calculated refund is not received cash.</p>
        {([[stateMetrics.schoolDistrict.taxType==='traditional'?'School traditional tax base':stateMetrics.schoolDistrict.taxType==='none'?'School taxable income (non-taxing district)':'School earned income',stateMetrics.schoolDistrict.earnedIncome],['School tax',stateMetrics.schoolDistrict.tax],['School withholding',stateMetrics.schoolDistrict.withholding],['School estimated payments',stateMetrics.schoolDistrict.estimatedPayments],['School prior credit',stateMetrics.schoolDistrict.priorCredit],['School total payments',stateMetrics.schoolDistrict.totalPayments],['School overpayment',stateMetrics.schoolDistrict.overpayment],['Actual school credit election',stateMetrics.schoolDistrict.outgoingCarryforward],['Calculated school refund',stateMetrics.schoolDistrict.refund],['School balance due',stateMetrics.schoolDistrict.amountOwed]]as const).map(([label,value])=><div key={label} className="guided-review-row"><span className="guided-review-label">{label}</span><span className="guided-review-value">{formatCurrency(value)}</span></div>)}
        {["0909","2301"].includes(stateMetrics.schoolDistrict.districtCode)
            ? <p>For a single full-year resident, the private paper rehearsal can prepare a separate SD 100 and school withholding schedule when the original wages, bank interest, residence and refund records match. Public filing is unavailable.</p>
            : <p>Experimental SD 100 and school withholding review PDFs cover only qualified, current original-bound Hillsdale (0302) full-year or 212-day Ohio / 153-day Virginia payroll methods. The part-year packet requires actual Ashland County / Hillsdale header originals. Other methods and incomplete sources remain unavailable for paper review; filing remains unavailable.</p>}
      </section>}
      {needsPaymentConfirmation && <p className="guided-review-empty">Confirm the applied tax year and payment details in State Return.</p>}
      {excludesOtherTaxYears && !needsPaymentConfirmation && <p className="guided-review-empty">Payments applied to another tax year are excluded from this state total.</p>}
      {totalEstimated.gt(0) && (
        <div className="guided-review-row">
          <span className="guided-review-label">
            State estimated payments ({filledPayments.length})
          </span>
          <span className="guided-review-value">{formatCurrency(totalEstimated)}</span>
        </div>
      )}
      {(data?.additionalStateWithholdingEntries?.length ?? 0) > 0 && (
        <div className="guided-review-row">
          <span className="guided-review-label">Additional state withholding</span>
          <span className="guided-review-value">{formatCurrency(sumGuidedDisplayAmounts((data?.additionalStateWithholdingEntries ?? []).map((entry) => entry.amount)))}</span>
        </div>
      )}
      {data?.additionalStateWithholding.trim() && !data.additionalStateWithholdingEntries?.length && <div className="guided-review-row"><span className="guided-review-label">Saved state withholding — source confirmation needed</span><span className="guided-review-value">{formatCurrency(data.additionalStateWithholding)}</span></div>}
    </div>
  );
}

function PlaceholderSummary({ sectionLabel }: { sectionLabel: string }) {
  return <p className="guided-review-empty">{sectionLabel} — no data entered yet.</p>;
}

// ── Section review block ──────────────────────────────────────────────────

function SectionReviewBlock({
  sectionId: _sectionId,
  label,
  eyebrow,
  sectionStatus,
  onEdit,
  children,
}: {
  sectionId: string;
  label: string;
  eyebrow: string;
  sectionStatus: VisitedSectionStatus;
  onEdit: () => void;
  children: React.ReactNode;
}) {
  const showDoneBadge = sectionStatus === "complete";
  const showSkippedBadge = sectionStatus === "skipped";
  const showNeedsReviewBadge = sectionStatus === "needs-review";

  return (
    <div className="guided-review-section">
      <div className="guided-review-section-header">
        <div>
          <span className="guided-review-section-eyebrow">{eyebrow}</span>
          <strong className="guided-review-section-label">{label}</strong>
        </div>
        <div className="guided-review-section-actions">
          {showDoneBadge ? <span className="guided-review-badge-done">Done</span> : null}
          {showSkippedBadge ? <span className="guided-review-badge-skipped">Skipped</span> : null}
          {showNeedsReviewBadge ? <span className="guided-review-badge-needs-review">Needs review</span> : null}
          <button
            type="button"
            className="utility-button utility-button-small"
            onClick={onEdit}
          >
            Edit
          </button>
        </div>
      </div>
      <div className="guided-review-section-body">
        {children}
      </div>
    </div>
  );
}

// ── Main review section ───────────────────────────────────────────────────

export function SectionReview({
  analysis,
  state,
  preview,
  onJumpToSection,
  onScheduleBPartThreeChange,
  children,
}: {
  analysis?: GuidedRenderAnalysis;
  state: GuidedFlowState;
  preview: GuidedPreviewMetrics | null;
  onJumpToSection: (sectionId: InterviewSectionId) => void;
  onScheduleBPartThreeChange?: (draft: ScheduleBPartThreeDraft) => void;
  children?: ReactNode;
}) {
  const sections = getGuidedSectionRoute(state);
  // Exclude the review section itself from the summary
  const reviewableSections = sections.filter((s) => s.id !== "review");

  function renderSectionSummary(sectionId: InterviewSectionId) {
    switch (sectionId) {
      case "personal-info":
        return (
          <PersonalInfoSummary
            data={getSectionData(state, "personal-info")}
            filingStatus={state.segmentation.filingStatus}
            taxYear={state.taxYear}
          />
        );
      case "income-w2":
        return <W2Summary entries={getSectionData(state, "income-w2")?.entries} />;
      case "income-self-employment": {
        const seData = getSectionData(state, "income-self-employment");
        return (
            <SelfEmploymentSummary data={seData} state={state} />
        );
      }
      case "income-investments": {
        const investData = getSectionData(state, "income-investments");
        return (
          <InvestmentSummary
            interestEntries={investData?.interestEntries}
            dividendEntries={investData?.dividendEntries}
            brokerageEntries={investData?.brokerageEntries}
            oidEntries={investData?.oidEntries}
          />
        );
      }
      case "income-retirement":
        return <RetirementSummary entries={getSectionData(state, "income-retirement")?.entries} />;
      case "income-social-security":
        return <SocialSecuritySummary data={getSectionData(state, "income-social-security")} />;
      case "income-unemployment":
        return <UnemploymentSummary data={getSectionData(state, "income-unemployment")} />;
      case "additional-deductions": {
        const additional = getSectionData(state, "additional-deductions");
        const sources = additional?.tipIncomeAccounts;
        const deductions = additional?.schedule1A;
        return <div><p className="guided-hint">Original sources before payroll exceptions, deduction eligibility and income limits.</p>{deductions && <div><p>{deductions.sourceFactsConfirmed === true ? "Additional deduction sources checked" : "Additional deduction sources need confirmation"}</p><p>{deductions.employeeTips.length} employee tip records; {deductions.businessTips.length} business tip records; {deductions.overtime.length} overtime records; {deductions.vehicleLoans.length} vehicle loans; {deductions.seniorOwners.length} senior owners.</p>{deductions.overtime.map((entry, index) => <div className="guided-review-row" key={`overtime-${index}`}><span className="guided-review-label">{entry.owner || "Unknown owner"}: claimed FLSA premium</span><span className="guided-review-value">{formatCurrency(entry.qualifiedPremium)}</span></div>)}{deductions.vehicleLoans.map((entry, index) => <div className="guided-review-row" key={`vehicle-${index}`}><span className="guided-review-label">{entry.lenderName || "Unknown lender"}: original interest paid</span><span className="guided-review-value">{formatCurrency(entry.interestPaid)}</span></div>)}</div>}{sources?.map((source, index) => <div key={index}><p>{source.accountHolder || "Unknown owner"}: {source.sourceFactsConfirmed === true ? "Tip sources checked" : "Tip sources need confirmation"}</p><div className="guided-review-row"><span className="guided-review-label">Noncash tips outside wages</span><span className="guided-review-value">{formatCurrency(source.noncashTipsNotIncludedInWages)}</span></div>{source.employers.map((employer, employerIndex) => <div className="guided-review-row" key={employerIndex}><span className="guided-review-label">{employer.employerName || "Unknown employer"}: cash and charge tips received</span><span className="guided-review-value">{formatCurrency(employer.cashAndChargeTipsReceived)}</span></div>)}</div>)}</div>;
      }
      case "deductions":
        return <DeductionsSummary taxYear={state.taxYear} data={getSectionData(state, "deductions")} filingStatus={state.segmentation.filingStatus} />;
      case "adjustments":
        return <AdjustmentsSummary data={getSectionData(state, "adjustments")} />;
      case "credits":
        return <CreditsSummary data={getSectionData(state, "credits")} />;
      case "payments":
        return <PaymentsSummary data={getSectionData(state, "payments")} />;
      case "income-royalties": {
        const royalty = getSectionData(state, "income-royalties");
        return <div><p>{royalty?.sourceFactsConfirmed === true ? "Royalty sources checked" : "Royalty sources need confirmation"}</p><p>{royalty?.statements?.length ?? 0} original statements; {royalty?.properties?.length ?? 0} properties.</p>{royalty?.statements?.map((source, index) => <div className="guided-review-row" key={index}><span className="guided-review-label">Original statement {index + 1}: gross royalties before expenses</span><span className="guided-review-value">{source.royalties?.trim() ? formatCurrency(source.royalties) : "Not supplied"}</span></div>)}</div>;
      }
      case "income-rental":
        return <RentalIncomeSummary entries={getSectionData(state, "income-rental")?.entries} />;
      case "other-taxes":
        return <OtherTaxesSummary data={getSectionData(state, "other-taxes")} />;
      case "state-return":
        return (
          <StateReturnSummary
            stateCode={state.segmentation.stateCode as SupportedStateCode | null}
            taxYear={state.taxYear}
            data={getSectionData(state, "state-return")}
            preview={preview}
          />
        );
      default:
        return <PlaceholderSummary sectionLabel={sections.find((s) => s.id === sectionId)?.label ?? sectionId} />;
    }
  }

  const refund = parseGuidedDisplayAmount(preview?.refund);
  const owed = parseGuidedDisplayAmount(preview?.amountOwed);
  const year = state.taxYear;

  return (
    <RetroShell title="Review & Summary" eyebrow="REVIEW">
      <div className="guided-question">
        <p className="guided-prompt">Here's everything at a glance.</p>
        <p className="guided-hint">
          Review each section below. Click "Edit" to go back and make changes.
          Skipped and partially filled sections stay marked so you can revisit them before you finish.
        </p>

        {preview?.provisionalFederal && <p className="guided-hint">
          Final Form 1040 instructions are pending. Filing is unavailable.
        </p>}
        {preview && (
          <div className="guided-review-result-banner">
            <div className={`guided-ticker-item guided-ticker-item-hero ${refund.gt(0) ? "guided-ticker-positive" : owed.gt(0) ? "guided-ticker-negative" : ""}`}>
              <span className="guided-ticker-label">
                {preview.provisionalFederal ? provisionalFederalTickerLabel(refund, owed)
                  : refund.gt(0) ? "Estimated Refund" : owed.gt(0) ? "Estimated Balance Due" : "Estimated Result"}
              </span>
              <strong className="guided-ticker-value guided-ticker-value-hero">
                {refund.gt(0)
                  ? formatCurrency(preview.refund)
                  : owed.gt(0)
                    ? formatCurrency(preview.amountOwed)
                    : "—"}
              </strong>
              {preview.provisionalFederal && <ProvisionalFederalEstimateBasis {...preview.provisionalFederal} />}
            </div>
            <div className="guided-review-result-details">
              <div className="guided-review-row">
                <span className="guided-review-label">Total income</span>
                <span className="guided-review-value">{formatCurrency(preview.totalIncome)}</span>
              </div>
              <div className="guided-review-row">
                <span className="guided-review-label">AGI</span>
                <span className="guided-review-value">{formatCurrency(preview.agi)}</span>
              </div>
              <div className="guided-review-row">
                <span className="guided-review-label">Taxable income</span>
                <span className="guided-review-value">{formatCurrency(preview.taxableIncome)}</span>
              </div>
              <div className="guided-review-row">
                <span className="guided-review-label">Total tax</span>
                <span className="guided-review-value">{formatCurrency(preview.totalTax)}</span>
              </div>
              <div className="guided-review-row">
                <span className="guided-review-label">Total payments</span>
                <span className="guided-review-value">{formatCurrency(preview.totalPayments)}</span>
              </div>
            </div>
          </div>
        )}

        {(year === 2025 || year === 2026) && onScheduleBPartThreeChange && (
          <ScheduleBPartThreeDetails
            year={year}
            jointReturn={state.segmentation.filingStatus === "mfj"}
            data={state.sectionData.review?.scheduleBPartThreeByYear?.[year]}
            onChange={onScheduleBPartThreeChange}
          />
        )}

        <div className="guided-review-sections">
          {reviewableSections.map((section) => (
            <SectionReviewBlock
              key={section.id}
              sectionId={section.id}
              label={section.label}
              eyebrow={section.eyebrow}
              sectionStatus={analysis?.sectionStatuses.get(section.id) ?? getVisitedSectionStatus(state, section.id)}
              onEdit={() => onJumpToSection(section.id)}
            >
              {renderSectionSummary(section.id)}
            </SectionReviewBlock>
          ))}
        </div>
        {children}
      </div>
    </RetroShell>
  );
}
