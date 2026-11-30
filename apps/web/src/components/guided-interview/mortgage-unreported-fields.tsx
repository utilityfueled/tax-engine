"use client";

import { guidedSourceValuesChanged } from "@/lib/guided-source-confirmation";
import type { UnreportedMortgageData } from "@/lib/guided-mortgage-unreported";
import type { FilingStatus } from "@/lib/guided-interview-flow";
import { BooleanFact, TextFact } from "./fact-fields";
import { CurrencyField } from "./currency-field";

export function MortgageUnreportedFields({ data, onChange, onRemove, filingStatus }: {
  data: UnreportedMortgageData;
  onChange: (value: UnreportedMortgageData) => void;
  onRemove: () => void;
  filingStatus: FilingStatus | null;
}) {
  const joint = filingStatus === "mfj";
  function update(change: Partial<UnreportedMortgageData>) {
    const next = { ...data, ...change };
    onChange(guidedSourceValuesChanged(data, next) ? { ...next, sourceFactsConfirmed: null } : next);
  }
  return <fieldset className="guided-fieldset"><legend>Mortgage interest without Form 1098</legend>
    {filingStatus ? <>
      <p className="guided-hint">Use this for one original loan on your main home from a lender other than the seller. Keep any Form 1098 in the separate statement entry. Before year-end, use only interest you already paid and the highest balance shown through the same date.</p>
      <div className="guided-form-grid">
        <TextFact label="Actual mortgage lender" value={data.lender} onChange={lender => update({ lender })} />
        <TextFact label="Loan reference from your records" value={data.accountReference} onChange={accountReference => update({ accountReference })} />
        <TextFact label="Address of the main home securing the loan" value={data.homeAddress} onChange={homeAddress => update({ homeAddress })} />
        <TextFact label="Actual loan origination date" value={data.originationDate} onChange={originationDate => update({ originationDate })} type="date" />
        <TextFact label="Date through which your payment and balance records are complete" value={data.recordsThroughDate} onChange={recordsThroughDate => update({ recordsThroughDate })} type="date" />
        <TextFact label="Loan, lender and payment record reference" value={data.sourceReference} onChange={sourceReference => update({ sourceReference })} />
        <CurrencyField label="Actual mortgage interest paid" value={data.actualInterestPaid} onChange={actualInterestPaid => update({ actualInterestPaid })} required hint={joint
          ? "Enter the combined interest you and your spouse paid in 2026 through the record date. Enter zero only if your records show no interest paid."
          : "Enter the amount you paid in 2026 through the record date. Enter zero only if your records show no interest paid."} />
        <TextFact label="Highest balance record reference" value={data.balanceSourceReference} onChange={balanceSourceReference => update({ balanceSourceReference })} />
        <CurrencyField label="Actual highest mortgage balance through the record date" value={data.maximumBalance} onChange={maximumBalance => update({ maximumBalance })} required />
        <BooleanFact label="Do actual lender records confirm that no Form 1098 was issued, received or expected for this loan?" value={data.noForm1098Confirmed} onChange={noForm1098Confirmed => update({ noForm1098Confirmed })} />
        {(joint || data.jointBorrowersConfirmed === true) && <BooleanFact
          label="Do the records show that both spouses are the only borrowers, jointly own the home, and paid all the reported interest?"
          value={data.jointBorrowersConfirmed ?? null}
          onChange={jointBorrowersConfirmed => update({ jointBorrowersConfirmed, ordinaryDebtConfirmed: null, ordinaryPaymentsConfirmed: null })} />}
        {filingStatus === "mfs" && <BooleanFact
          label="Do the records confirm separate ownership, payments from your separate funds, and no community-property allocation?"
          value={data.separateFundsConfirmed ?? null}
          onChange={separateFundsConfirmed => update({ separateFundsConfirmed })} />}
        <BooleanFact label="Do your records confirm the loan and main-home requirements below?" describedBy="guided-unreported-mortgage-debt" value={data.ordinaryDebtConfirmed} onChange={ordinaryDebtConfirmed => update({ ordinaryDebtConfirmed })} />
        <p id="guided-unreported-mortgage-debt" className="guided-hint">{joint ? "You and your spouse own the home and are the only borrowers." : "You own the home and are the only borrower."} You used all the original loan proceeds to buy the home, the debt did not exceed the home&apos;s cost or fair market value, the home legally secures the loan, and you intend to repay it. There is no other home debt, seller financing, refinancing, loan transfer, rental or business use, mortgage credit certificate, or other special rule.</p>
        <BooleanFact label="Do your records confirm the payment requirements below?" describedBy="guided-unreported-mortgage-payments" value={data.ordinaryPaymentsConfirmed} onChange={ordinaryPaymentsConfirmed => update({ ordinaryPaymentsConfirmed })} />
        <p id="guided-unreported-mortgage-payments" className="guided-hint">The ledger shows all interest {joint ? "you and your spouse paid" : "you paid"} through the record date. No other person paid the interest or has a Form 1098 for it. There are no points, insurance premiums, prepayments, refunds, interest recoveries, amounts deducted elsewhere, or other amounts to allocate.</p>
        <BooleanFact label="Have you checked these unreported mortgage records?" value={data.sourceFactsConfirmed} onChange={sourceFactsConfirmed => update({ sourceFactsConfirmed })} />
      </div>
    </> : <p className="guided-hint">Select the actual filing status in the 2026 interview to use these saved records.</p>}
    <button type="button" className="utility-button" onClick={onRemove}>Remove mortgage without Form 1098</button>
  </fieldset>;
}
