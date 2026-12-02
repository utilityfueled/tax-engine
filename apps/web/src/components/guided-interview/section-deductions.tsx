"use client";

import { RetroShell } from "@/components/retro-shell";
import {
  type DeductionData,
  type DeductionMethod,
  type FilingStatus,
  computeDeductionComparison,
  emptyDeductionData,
  getStandardDeductionAmount,
} from "@/lib/guided-interview-flow";
import { CurrencyField } from "./currency-field";
import { DeductionSourceDetails } from "./deduction-source-details";
import { InvestmentInterestSourceDetails } from "./investment-interest-source-details";
import { CharitableCarryoverDetails } from "./charitable-carryover-details";
import { CryptoDonationDetails } from "./crypto-donation-details";
import { K1CharitableSourceDetails } from "./k1-charitable-source-details";
import type { K1LossSourcesData } from "@/lib/guided-qbi-loss-data";
import type { ChildElectionData } from "@/lib/guided-child-election-facts";
import { formatGuidedCurrency, parseGuidedDisplayAmount } from "@/lib/guided-currency";
import { supportsMedicalMileage } from "@/lib/guided-medical-mileage";
import { MedicalMileageDetails } from "./medical-mileage-details";
import { guidedMedicalReceiptErrors, supportsMedicalReceipt } from "@/lib/guided-medical-receipt";
import { MedicalReceiptDetails } from "./medical-receipt-details";
import { deductionAmountYearErrors, hasEnteredAmount } from "@/lib/guided-required-facts";

const formatUsd = formatGuidedCurrency;

export function SectionDeductions({
  data,
  filingStatus,
  taxYear,
  hasSpouse,
  childEntries,
  k1Activities,
  onDataChange,
}: {
  data: DeductionData | undefined;
  filingStatus: FilingStatus | null;
  taxYear?: number | null;
  hasSpouse?: boolean;
  childEntries?: ChildElectionData[];
  k1Activities?: K1LossSourcesData['activities'];
  onDataChange: (data: DeductionData) => void;
}) {
  const current = data ?? emptyDeductionData;
  const amountYearErrors = deductionAmountYearErrors(current, taxYear);
  const { medicalReceipt: medicalReceiptError } = guidedMedicalReceiptErrors(current, taxYear, filingStatus, hasSpouse);
  const standardAmount = getStandardDeductionAmount(filingStatus, taxYear);
  let comparison: ReturnType<typeof computeDeductionComparison> | null = null;
  if (current.medicalMileage === undefined && current.medicalReceipt === undefined && !medicalReceiptError && !amountYearErrors.directItemizedAmountsTaxYear) {
    try { comparison = computeDeductionComparison(filingStatus, current, taxYear); }
    catch { /* Incomplete edits stay visible and are validated before calculation. */ }
  }

  function setMethod(method: DeductionMethod) {
    onDataChange({ ...current, method });
  }

  function update(field: keyof DeductionData, value: string) {
    onDataChange({ ...current, [field]: value });
  }

  return (
    <RetroShell title="Deductions" eyebrow="DEDUCTIONS">
      <div className="guided-question">
        <p className="guided-prompt">Standard or itemized deduction?</p>
        <p className="guided-hint">
          Most filers take the standard deduction. Itemizing makes sense if your total
          deductible expenses (mortgage interest, state taxes, charity, etc.) exceed the
          standard amount. We&apos;ll help you compare.
        </p>

        {standardAmount > 0 && current.method !== "nonitemized" && (
          <div className="guided-deduction-standard-callout">
            Base standard deduction is <strong>{formatUsd(standardAmount)}</strong> before age, blindness, dependency and other eligibility adjustments.
          </div>
        )}

        <fieldset className="guided-fieldset" role="radiogroup" aria-label="Deduction method">
          <div className="guided-option-list">
            <label
              className={`guided-option-card ${current.method === "standard" ? "guided-option-card-selected" : ""}`}
            >
              <input
                type="radio"
                name="deduction-method"
                value="standard"
                checked={current.method === "standard"}
                onChange={() => setMethod("standard")}
                className="guided-option-radio"
              />
              <span className="guided-option-label">
                Standard deduction
              </span>
              <span className="guided-option-description">
                The IRS sets a flat amount based on your filing status. No receipts needed.
              </span>
            </label>
            <label
              className={`guided-option-card ${current.method === "itemized" ? "guided-option-card-selected" : ""}`}
            >
              <input
                type="radio"
                name="deduction-method"
                value="itemized"
                checked={current.method === "itemized"}
                onChange={() => setMethod("itemized")}
                className="guided-option-radio"
              />
              <span className="guided-option-label">Itemize deductions</span>
              <span className="guided-option-description">
                List specific expenses on Schedule A. Choose this if your total exceeds the standard deduction.
              </span>
            </label>
            {taxYear === 2026 && <label className={`guided-option-card ${current.method === "nonitemized" ? "guided-option-card-selected" : ""}`}>
              <input type="radio" name="deduction-method" value="nonitemized" checked={current.method === "nonitemized"}
                onChange={() => setMethod("nonitemized")} className="guided-option-radio" />
              <span className="guided-option-label">Do not itemize; standard deduction unavailable</span>
              <span className="guided-option-description">Use this only when your actual eligibility facts make the standard deduction unavailable. Qualifying current cash gifts may still be deductible.</span>
            </label>}
          </div>
        </fieldset>

        {current.method === "nonitemized" && <p className="guided-hint">This choice claims no standard or itemized deduction. Confirm why the standard deduction is unavailable in your personal information, then enter actual current charitable sources below.</p>}
        {current.method === "standard" && taxYear === 2025 && <details className="guided-expand">
          <summary className="guided-expand-trigger">Record charitable contributions</summary>
          <p className="guided-hint">A cash gift does not reduce your 2025 federal tax when you take the standard deduction.</p>
          <DeductionSourceDetails taxYear={taxYear} filingStatus={filingStatus} data={current} onChange={onDataChange} includeMortgages={false} />
        </details>}
        {current.method !== "itemized" && taxYear === 2026 && <DeductionSourceDetails taxYear={taxYear} filingStatus={filingStatus} data={current} onChange={onDataChange} includeMortgages={false} />}
        {current.method !== "itemized" && <details className="guided-expand"><summary className="guided-expand-trigger">Earlier-year mortgage refunds and recoveries</summary><div className="guided-expand-body">
          <p className="guided-hint">An earlier-year refund can create taxable income even when you do not itemize this year. Enter the original records and completed tax-benefit worksheet here.</p>
          <DeductionSourceDetails taxYear={taxYear} filingStatus={filingStatus} data={current} onChange={onDataChange} includeDonations={false} />
        </div></details>}

        <CurrencyField label="Gambling winnings not already reported on an entered W-2G" hint="Enter actual winnings regardless of deduction method. Enter 0 only when known to be zero." value={current.gamblingWinnings ?? ""} onChange={(value) => update("gamblingWinnings", value)} />
        <CurrencyField label="Non-W-2 withholding already deducted on other schedules" hint="Enter the actual part of state or local withholding from your entered non-W-2 forms that is already deducted on Schedule C, E or F. Enter 0 only after checking. The source withholding is counted separately; do not add it again to additional income taxes." value={current.nonW2IncomeTaxesDeductedElsewhere ?? ""} onChange={value => update("nonW2IncomeTaxesDeductedElsewhere", value)} />
        {typeof taxYear === "number" && amountYearErrors.manualWinningsTaxYear && (
          <button type="button" className="utility-button" onClick={() => onDataChange({ ...current, manualWinningsTaxYear: taxYear })}>
            Confirm gambling winnings for {taxYear}
          </button>
        )}
        {typeof taxYear === "number" && amountYearErrors.withholdingAllocationTaxYear && (
          <button type="button" className="utility-button" onClick={() => onDataChange({ ...current, withholdingAllocationTaxYear: taxYear })}>
            Confirm withholding allocated to other schedules for {taxYear}
          </button>
        )}
        <InvestmentInterestSourceDetails data={current.investmentInterestSources} childEntries={childEntries} onChange={investmentInterestSources => onDataChange({ ...current, investmentInterestSources })} />
        <CryptoDonationDetails data={current.cryptoDonations} onChange={cryptoDonations => onDataChange({ ...current, cryptoDonations })} />
        <CharitableCarryoverDetails data={current.charitableCarryoverSources} onChange={charitableCarryoverSources => onDataChange({ ...current, charitableCarryoverSources })} />
        <K1CharitableSourceDetails data={current.k1CharitableSources} activities={k1Activities} onChange={k1CharitableSources => onDataChange({ ...current, k1CharitableSources })} />

        {current.method === "itemized" && (
          <div className="guided-w2-card" style={{ marginTop: "16px" }}>
            <div className="guided-w2-card-header">
              <h3 className="guided-w2-card-title">Schedule A &mdash; Itemized Deductions</h3>
            </div>

            {(taxYear !== 2026 || current.medicalExpenses?.trim()) && <CurrencyField
              label={taxYear === 2026 ? "Saved medical and dental expense total" : "Medical and dental expenses"}
              hint={current.medicalMileage !== undefined ? "Move other eligible costs to the mileage log and clear this separate total before claiming mileage."
                : taxYear === 2026 ? "Check this total against the original payment and reimbursement." : "Only the amount exceeding 7.5% of your AGI is deductible."}
              value={current.medicalExpenses}
              onChange={(v) => update("medicalExpenses", v)}
            />}
            <MedicalReceiptDetails data={current.medicalReceipt} available={supportsMedicalReceipt(taxYear, filingStatus, hasSpouse) && !current.medicalMileage}
              onChange={medicalReceipt => onDataChange({ ...current, medicalReceipt })} />
            <MedicalMileageDetails data={current.medicalMileage} headOfHousehold={filingStatus === 'hoh'} available={supportsMedicalMileage(taxYear, filingStatus, hasSpouse) && !current.medicalReceipt}
              onChange={medicalMileage => onDataChange({ ...current, medicalMileage })} />

            <div className="guided-form-grid">
              <CurrencyField
                label="Additional state and local income taxes paid"
                hint="Only amounts paid during this tax year, excluding withholding and estimates already entered elsewhere."
                value={current.stateLocalTaxes}
                onChange={(v) => update("stateLocalTaxes", v)}
              />
              <CurrencyField
                label="Real estate taxes"
                hint="Qualified real estate taxes paid this year, excluding amounts already reported on an entered Form 1098."
                value={current.realEstateTaxes}
                onChange={(v) => update("realEstateTaxes", v)}
              />
              <CurrencyField label="Personal property taxes" hint="Only the annual tax based on property value, such as the value-based part of vehicle registration." value={current.personalPropertyTaxes ?? ""} onChange={(value) => update("personalPropertyTaxes", value)} />
            </div>

            <DeductionSourceDetails taxYear={taxYear} filingStatus={filingStatus} data={current} onChange={onDataChange} />

            <details className="guided-expand" open={amountYearErrors.directItemizedAmountsTaxYear
              && (hasEnteredAmount(current.gamblingLosses) || hasEnteredAmount(current.gamblingExpenses)) ? true : undefined}>
              <summary className="guided-expand-trigger">Less common itemized deductions</summary>
              <div className="guided-expand-body">
                <fieldset className="guided-fieldset">
                  <legend className="sr-only">Less common itemized deductions</legend>
                  <CurrencyField
                    label="Casualty and theft losses"
                    hint="A saved total is insufficient. Calculation requires the specific Form 4684 event, property and reimbursement facts; this guided branch is not yet supported."
                    value={current.casualtyLosses}
                    onChange={(v) => update("casualtyLosses", v)}
                  />
                  <CurrencyField label="Investment interest expense" hint="Interest on money borrowed for taxable investments. Complete the actual regular and AMT source worksheets above; a saved total must reconcile to the regular worksheet's current expense." value={current.investmentInterestExpense ?? ""} onChange={(value) => update("investmentInterestExpense", value)} />
                  <CurrencyField label="Wagering losses" hint="Enter actual losses supported by records. The engine applies the year's deduction limit against winnings." value={current.gamblingLosses ?? ""} onChange={(value) => update("gamblingLosses", value)} />
                  <CurrencyField label="Otherwise deductible wagering expenses" hint="Enter actual qualifying expenses incurred in wagering transactions. Exclude wagers already entered as losses, personal costs and amounts deducted elsewhere. Leave blank if unknown; enter 0 only when checked." value={current.gamblingExpenses ?? ""} onChange={(value) => update("gamblingExpenses", value)} />
                  {current.otherItemized.trim() && <CurrencyField label="Saved other-deduction total to reconcile" hint="Classify this total in the investment-interest, wagering-loss and wagering-expense fields. Other deductions require their specific supporting forms." value={current.otherItemized} onChange={(value) => update("otherItemized", value)} />}
                </fieldset>
              </div>
            </details>

            {typeof taxYear === "number" && amountYearErrors.directItemizedAmountsTaxYear && (
              <button type="button" className="utility-button" onClick={() => onDataChange({ ...current, directItemizedAmountsTaxYear: taxYear })}>
                Confirm direct itemized amounts for {taxYear}
              </button>
            )}
            {medicalReceiptError && <p className="guided-hint" role="status">{medicalReceiptError}</p>}
            {!comparison && !medicalReceiptError && !amountYearErrors.directItemizedAmountsTaxYear && <p className="guided-hint" role="status">{current.medicalMileage !== undefined ? "The tax calculation includes confirmed medical mileage in your itemized deduction."
              : current.medicalReceipt !== undefined ? "The tax calculation subtracts your reimbursement and applies the 7.5% AGI floor."
                : "Correct incomplete amounts to compare your expenses."}</p>}
            {comparison && parseGuidedDisplayAmount(comparison.itemizedTotal).gt(0) && (
              <div className="guided-deduction-comparison" style={{ marginTop: "16px" }} role="status" aria-live="polite">
                <div className="guided-ticker-grid">
                  <div className="guided-ticker-item">
                    <span className="guided-ticker-label">Expenses entered</span>
                    <strong className="guided-ticker-value">
                      {formatUsd(comparison.itemizedTotal)}
                    </strong>
                  </div>
                  {standardAmount > 0 && (
                    <div className="guided-ticker-item">
                      <span className="guided-ticker-label">Base standard deduction</span>
                      <strong className="guided-ticker-value">
                        {formatUsd(standardAmount)}
                      </strong>
                    </div>
                  )}
                </div>

                <p className="guided-hint">These are reported amounts before payment allocations, tax limits and income-based adjustments. The calculation determines the deductible amount after all required facts are confirmed.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </RetroShell>
  );
}
