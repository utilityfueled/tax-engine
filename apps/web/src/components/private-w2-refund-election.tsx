"use client";

import { useState } from "react";
import { readOrdinaryW2RefundElection, type OrdinaryW2CreditElection, type OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election.js";

interface Props {
  year: 2025 | 2026;
  refundAmount: string;
  pending: boolean;
  onPrepare: (election: OrdinaryW2RefundElection) => void;
  onCredit?: (election: OrdinaryW2CreditElection) => void;
  onEdit: () => void;
}

const empty = { routingNumber: "", accountNumber: "", accountType: "", confirmed: false };

export function PrivateW2RefundElection({ year, refundAmount, pending, onPrepare, onCredit, onEdit }: Props) {
  const [draft, setDraft] = useState(empty);
  const [applyToEstimatedTax, setApplyToEstimatedTax] = useState(false);
  const [error, setError] = useState("");

  function edit(patch: Partial<typeof empty>) {
    setDraft({ ...draft, confirmed: false, ...patch });
    setError("");
    onEdit();
  }

  function prepare() {
    try {
      const election = readOrdinaryW2RefundElection({ ...draft, taxYear: year, refundAmount }, year, refundAmount);
      setDraft(empty);
      setError("");
      onPrepare(election);
    } catch {
      setError("Check your routing number, account number and account type, then confirm the deposit instructions.");
    }
  }

  return <fieldset disabled={pending}>
    <legend>{onCredit && applyToEstimatedTax ? `Apply your $${refundAmount} overpayment to estimated tax` : `Direct deposit of your full $${refundAmount} refund`}</legend>
    {onCredit && <label>
      <input type="checkbox" checked={applyToEstimatedTax} onChange={event => {
        setApplyToEstimatedTax(event.target.checked);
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
        and has received fewer than three federal tax refund deposits this calendar year. Deposit my full refund here.
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={!draft.confirmed || pending} onClick={prepare}>{pending ? "Preparing forms…" : "Prepare federal paper copies"}</button>
    </>}
  </fieldset>;
}
