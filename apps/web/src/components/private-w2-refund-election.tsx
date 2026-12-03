"use client";

import { useState } from "react";
import { readOrdinaryW2RefundElection, remainingRefundAfterCredit, type OrdinaryW2CreditElection, type OrdinaryW2RefundElection, type RefundWithoutBank } from "@/pdf/ordinary-w2-refund-election.js";

interface Props {
  year: 2025 | 2026;
  refundAmount: string;
  pending: boolean;
  onPrepare: (election: OrdinaryW2RefundElection, credit?: OrdinaryW2CreditElection) => void;
  onCredit?: (election: OrdinaryW2CreditElection) => void;
  onWithoutBank?: (election: RefundWithoutBank) => void;
  onEdit: () => void;
}

const empty = { routingNumber: "", accountNumber: "", accountType: "", confirmed: false };

export function PrivateW2RefundElection({ year, refundAmount, pending, onPrepare, onCredit, onWithoutBank, onEdit }: Props) {
  const [draft, setDraft] = useState(empty);
  const [applyToEstimatedTax, setApplyToEstimatedTax] = useState(false);
  const [omitBank, setOmitBank] = useState(false);
  const [creditAmount, setCreditAmount] = useState("");
  const partial = Boolean(onCredit && creditAmount && !applyToEstimatedTax);
  const deposit = partial ? remainingRefundAfterCredit(refundAmount, creditAmount) : refundAmount;
  const [error, setError] = useState("");

  function edit(patch: Partial<typeof empty>) {
    setDraft({ ...draft, confirmed: false, ...patch });
    setError("");
    onEdit();
  }

  function prepare() {
    try {
      if (!deposit) {
        setError("Enter a whole-dollar estimated tax credit smaller than your overpayment.");
        return;
      }
      const election = readOrdinaryW2RefundElection({ ...draft, taxYear: year, refundAmount: deposit }, year, deposit);
      setDraft(empty);
      setError("");
      if (partial) {
        onPrepare(election, { taxYear: year, estimatedTaxYear: year + 1, amount: creditAmount, confirmed: true, refundRemainder: true });
      } else {
        onPrepare(election);
      }
    } catch {
      setError("Check your routing number, account number and account type, then confirm the deposit instructions.");
    }
  }

  return <fieldset disabled={pending}>
    <legend>{omitBank ? `Refund of $${refundAmount} without bank details` : onCredit && applyToEstimatedTax ? `Apply your $${refundAmount} overpayment to estimated tax` : partial ? `Allocate your $${refundAmount} overpayment` : `Direct deposit of your full $${refundAmount} refund`}</legend>
    {onWithoutBank && <label>
      <input type="checkbox" checked={omitBank} onChange={event => {
        setOmitBank(event.target.checked);
        setApplyToEstimatedTax(false);
        setCreditAmount("");
        edit(empty);
      }} />
      Request my full refund without providing bank details on this return
    </label>}
    {omitBank && onWithoutBank ? <>
      <p>The IRS may hold your refund and mail you notice CP53E. Follow the notice to provide bank information or request an exception. <a href="https://www.irs.gov/individuals/understanding-your-cp53e-notice">IRS notice instructions</a></p>
      <button type="button" onClick={() => onWithoutBank({ taxYear: year, refundAmount, confirmed: true })}>Prepare Form 1040 without bank details</button>
    </> : <>
    {onCredit && <label>
      <input type="checkbox" checked={applyToEstimatedTax} onChange={event => {
        setApplyToEstimatedTax(event.target.checked);
        setCreditAmount("");
        setDraft(empty);
        setError("");
        onEdit();
      }} />
      Apply my full overpayment to my {year + 1} estimated tax
    </label>}
    {onCredit && applyToEstimatedTax ? <>
      <p>Once you file, you cannot change this election. Form 1040 line 36 will show ${refundAmount} applied to your own {year + 1} estimated tax.</p>
      <button type="button" onClick={() => onCredit({ taxYear: year, estimatedTaxYear: year + 1, amount: refundAmount, confirmed: true })}>
        Prepare Form 1040 with the estimated tax credit
      </button>
    </> : <>
      {onCredit && <label className="guided-field">
        <span className="guided-field-label">Amount to apply to {year + 1} estimated tax (optional)</span>
        <input className="guided-input" autoComplete="off" inputMode="numeric" value={creditAmount}
          onChange={event => { setCreditAmount(event.target.value); edit({}); }} />
      </label>}
      {partial && <p>{deposit
        ? `Apply $${creditAmount} to ${year + 1} and deposit $${deposit}. Once you file, you cannot change the estimated tax election.`
        : "Enter a whole-dollar amount greater than zero and smaller than the overpayment."}</p>}
      <p>Use the direct-deposit details from your financial institution. These details are printed on the PDF and must be entered again after reopening.</p>
      <div className="guided-form-grid">
        <label className="guided-field">
          <span className="guided-field-label">Routing number</span>
          <input className="guided-input" autoComplete="off" inputMode="numeric" value={draft.routingNumber}
            onChange={event => edit({ routingNumber: event.target.value })} />
          <small>Enter the nine-digit routing number for direct deposits.</small>
        </label>
        <label className="guided-field">
          <span className="guided-field-label">Account number</span>
          <input className="guided-input" autoComplete="off" autoCapitalize="none" spellCheck={false} value={draft.accountNumber}
            onChange={event => edit({ accountNumber: event.target.value })} />
          <small>Use up to 17 letters, digits and hyphens. Keep leading zeroes and omit spaces.</small>
        </label>
        <label className="guided-field">
          <span className="guided-field-label">Account type</span>
          <select className="guided-input" value={draft.accountType} onChange={event => edit({ accountType: event.target.value })}>
            <option value="">Choose the account type</option><option value="checking">Checking</option><option value="savings">Savings</option>
          </select>
        </label>
      </div>
      <label>
        <input type="checkbox" checked={draft.confirmed} onChange={event => edit({ confirmed: event.target.checked })} />
        {" "}I checked both bank numbers and the account type. This U.S. account is in my name, accepts direct deposits,
        and has received fewer than three federal tax refund deposits this calendar year. {partial && deposit ? `Deposit the remaining $${deposit} here.` : "Deposit my full refund here."}
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={!draft.confirmed || !deposit || pending} onClick={prepare}>{pending ? "Preparing forms…" : "Prepare federal paper copies"}</button>
    </>}
    </>}
  </fieldset>;
}
