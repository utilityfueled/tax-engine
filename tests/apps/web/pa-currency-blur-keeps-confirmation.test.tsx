// @vitest-environment jsdom
/**
 * Spec: state/pa-ordinary-return.yaml (currency-regroup-keeps-confirmation). CurrencyField groups a confirmed amount
 * such as 60000.25 as 60,000.25 when focus leaves it. Tabbing through without typing is not an edit: each PA panel
 * must keep the saved original and its confirmation, and write nothing.
 */
import Decimal from 'decimal.js';
import React, { act, useState, type ReactNode } from "react";
import { expect, it } from "vitest";
import { PAResidencyDetails } from "@/components/guided-interview/pa-residency-details";
import { PAOrdinaryReturnCompletionDetails } from "@/components/guided-interview/pa-ordinary-return-completion-details";
import { PAResidentCreditDetails } from "@/components/guided-interview/pa-resident-credit-details";
import { PAReciprocityDetails } from "@/components/guided-interview/pa-reciprocity-details";
import { PAOrdinaryReturnDetails } from "@/components/guided-interview/pa-ordinary-return-details";
import { PACareSourcesDetails } from "@/components/guided-interview/pa-care-sources-details";
import { OidSourceCards } from "@/components/guided-interview/oid-source-details";
import { Traditional401kPaperFields } from "@/components/guided-interview/traditional-401k-paper-fields";
import { PARentalExpenseDetails } from "@/components/guided-interview/pa-rental-expense-details";
import { PAOrdinaryReturnFactsSchema } from "@/models/pa-ordinary-return-facts.js";
import { PAResidentCreditDraftSchema } from "@/lib/guided-pa-resident-credit-sources";
import { paOrdinaryResidencyFixture } from "../../fixtures/pa-residency-sources.js";
import { paOrdinaryReturnCompletionFixture } from "../../fixtures/pa-ordinary-return-completion";
import { paGuidedResidentCreditFixture } from "../../fixtures/pa-resident-credit-guided";
import { paReciprocityFixture } from "../../fixtures/pa-reciprocity.js";
import { paOrdinaryReturnFactsFixture } from "../../fixtures/pa-ordinary-return-facts.js";
import { paMarriedDependentCareFixture } from "../../fixtures/pa-married-dependent-care";
import { actualOid } from "../../fixtures/guided-oid";
import { PA2026EstimateReviewDetails } from "@/components/guided-interview/pa-2026-estimate-review-details";
import { PADigitalTaxRefundDetails } from "@/components/guided-interview/pa-digital-tax-refund-details";
import { PAReciprocalOhioRefundDetails } from "@/components/guided-interview/pa-reciprocal-ohio-refund-details";
import { PAUnionDuesDetails } from "@/components/guided-interview/pa-union-dues-details";
import { PARoyaltyFiledOriginalsDetails } from "@/components/guided-interview/pa-royalty-filed-originals-details";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { emptyGuidedPA2026EstimateReview } from "@/lib/guided-pa-2026-estimate-review";
import { emptyGuidedPADigitalTaxRefundSources } from "@/lib/guided-pa-digital-tax-refund-sources";
import { emptyGuidedPAReciprocalOhioRefundSources } from "@/lib/guided-pa-reciprocal-ohio-refund";
import { emptyGuidedPARoyaltyTaxRefundDraft } from "@/lib/guided-pa-royalty-tax-refund-collection";
import { createGuidedPAUnionDues, emptyGuidedPAUnionDuesReceipt } from "@/lib/guided-pa-union-dues";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { TaxYearInputSchema } from "@/models/inputs";
import { guidedPAOrdinaryPanelFixture, required } from "../../fixtures/guided-pa-ordinary-panels";
import { pa2026OrdinaryDraftFixture } from "../../fixtures/pa-2026-ordinary-draft.js";
import { mountGuidedPanel } from "./guided-panel-dom";
import { CurrencyField as SourceCurrencyField } from "@/components/guided-interview/source-currency-field";

/** A stateful parent that records every write the panel makes. */
function harness<T>(initial: T, render: (data: T, onChange: (next: T) => void) => ReactNode) {
  const log = { latest: initial, writes: 0 };
  function Harness() {
    const [data, setData] = useState(initial);
    return <>{render(data, next => { log.latest = next; log.writes++; setData(next); })}</>;
  }
  return { log, element: <Harness /> };
}

/** Focus and leave every currency input without typing; the panel must write nothing. */
async function tabThroughAmounts<T>(initial: T, render: (data: T, onChange: (next: T) => void) => ReactNode) {
  const { log, element } = harness(structuredClone(initial), render);
  const panel = await mountGuidedPanel(element);
  try {
    const inputs = [...panel.container.querySelectorAll<HTMLInputElement>("input.guided-input-currency")];
    // At least one confirmed amount of 1,000 or more is saved ungrouped, so the field regroups it on blur.
    expect(inputs.some(input => /^-?\d{4,}(?:\.\d+)?$/u.test(input.value)), "an ungrouped amount of 1,000 or more").toBe(true);
    for (const input of inputs) {
      await act(async () => { input.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
      await act(async () => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    }
    expect(log.writes).toBe(0);
    expect(log.latest).toEqual(initial);
  } finally {
    await panel.dispose();
  }
}

it("PA residency panel keeps a confirmed payroll amount and its confirmation when tabbed through", async () => {
  const { input, sources } = paOrdinaryResidencyFixture("part_year");
  const confirmed = { ...structuredClone(sources), sourceFactsConfirmed: true as const };
  expect(new Decimal(confirmed.wages[0].payroll[0].grossCompensation).gte('1000')).toBe(true);
  await tabThroughAmounts(confirmed, (data, onChange) =>
    <PAResidencyDetails originalInput={input} data={data} onChange={next => { if (next) onChange(next); }} />);
});

it("PA completion panel keeps a confirmed other-state tax amount and its confirmation when tabbed through", async () => {
  const f = paOrdinaryReturnCompletionFixture();
  const confirmed = { ...structuredClone(f.sources), sourceFactsConfirmed: true as const };
  confirmed.otherStateTaxes.jurisdictions[0].taxPaid = "2510.00";
  await tabThroughAmounts(confirmed, (data, onChange) =>
    <PAOrdinaryReturnCompletionDetails originalInput={f.input} data={data} onChange={next => { if (next) onChange(next); }} />);
});

it("PA resident credit panel keeps confirmed amounts and its packet when tabbed through", async () => {
  const f = paGuidedResidentCreditFixture();
  const draft = { ...PAResidentCreditDraftSchema.parse(structuredClone(f.packet)), sourceFactsConfirmed: true as const };
  await tabThroughAmounts({ draft, packet: f.packet }, (data, onChange) =>
    <PAResidentCreditDetails originalInput={f.input} ordinaryFacts={f.facts} data={data.draft} confirmedSources={data.packet}
      onChange={(next, packet) => { if (next) onChange({ draft: next, packet: packet ?? data.packet }); }} />);
});

it("PA reciprocity panel keeps a confirmed PA withholding and both confirmations when tabbed through", async () => {
  const f = paReciprocityFixture();
  const initial = { residencySources: { ...structuredClone(f.residencySources), sourceFactsConfirmed: true as const },
    reciprocitySources: { ...structuredClone(f.reciprocalSources), sourceFactsConfirmed: true as const } };
  await tabThroughAmounts(initial, (data, onChange) =>
    <PAReciprocityDetails originalInput={f.input} residencySources={data.residencySources} data={data.reciprocitySources}
      onChange={next => onChange({ residencySources: next.residencySources, reciprocitySources: next.reciprocitySources ?? data.reciprocitySources })} />);
});

it("PA return facts panel keeps confirmed payment amounts and the confirmation when tabbed through", async () => {
  const { input, facts } = paOrdinaryReturnFactsFixture();
  const parsed = PAOrdinaryReturnFactsSchema.parse(facts);
  await tabThroughAmounts(parsed, (data, onChange) =>
    <PAOrdinaryReturnDetails originalInput={input} data={data} onChange={next => { if (next) onChange(next); }} />);
});

it("PA care panel keeps confirmed care amounts and the confirmation when tabbed through", async () => {
  const f = paMarriedDependentCareFixture();
  const care = f.sources.care?.careSources;
  if (!care) throw new Error("fictional care originals required");
  await tabThroughAmounts(care, (data, onChange) =>
    <PACareSourcesDetails originalInput={f.input} data={data} onChange={next => { if (next) onChange(next); }} />);
});

it("PA OID panel keeps confirmed 1099-OID amounts when tabbed through", async () => {
  const entries = [{ ...structuredClone(actualOid), originalIssueDiscount: "1250.40" }];
  await tabThroughAmounts(entries, (data, onChange) => <OidSourceCards entries={data} stateCode="PA" onChange={onChange} />);
});

it("401(k) plan record used by the PA paper keeps its confirmed total deferrals when tabbed through", async () => {
  const plan = { plan: "traditional-non-simple-401k" as const, planSourceReference: "Fictional annual 401(k) plan statement",
    totalElectiveDeferrals: "3000.00", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true };
  await tabThroughAmounts(plan, (data, onChange) =>
    <Traditional401kPaperFields value={data} onChange={next => { if (next) onChange(next); }} />);
});

it("PA rental expense panel keeps confirmed PA amounts when tabbed through", async () => {
  const value = { grossRents: "12000.00" } as Parameters<typeof PARentalExpenseDetails>[0]["value"];
  await tabThroughAmounts(value, (data, onChange) => <PARentalExpenseDetails value={data} onChange={onChange} />);
});

it("PA 2026 estimate review panel keeps a confirmed maximum expected wage when tabbed through", async () => {
  const { input } = pa2026OrdinaryDraftFixture("resident");
  const draft = emptyGuidedPA2026EstimateReview();
  draft.periods[0].maximumExpectedPATaxableWages = "75000.00";
  draft.allPeriodsAndChangesReviewed = true;
  await tabThroughAmounts(draft, (data, onChange) =>
    <PA2026EstimateReviewDetails originalInput={input} data={data} onChange={next => { if (next) onChange(next); }} />);
});

it("PA digital refund panel keeps confirmed filed-return amounts when tabbed through", async () => {
  const empty = emptyGuidedPADigitalTaxRefundSources();
  const draft = { ...empty, sourceFactsConfirmed: true as const, filedReturn: { ...empty.filedReturn, finalTax: "1250.00", totalPayments: "1400.00" } };
  await tabThroughAmounts(draft, (data, onChange) =>
    <PADigitalTaxRefundDetails originalInput={null} data={data} onChange={next => { if (next) onChange(next); }} />);
});

it("PA reciprocal Ohio refund panel keeps confirmed Ohio amounts when tabbed through", async () => {
  const empty = emptyGuidedPAReciprocalOhioRefundSources();
  const draft = { ...empty, sourceFactsConfirmed: true as const, ohioRefundClaim: { ...empty.ohioRefundClaim, reciprocityWagesDeducted: "24000.00", refundRequested: "1250.00" } };
  await tabThroughAmounts(draft, (data, onChange) =>
    <PAReciprocalOhioRefundDetails originalInput={null} data={data} onChange={next => { if (next) onChange(next); }} />);
});

it("PA union dues panel keeps a confirmed receipt amount when tabbed through", async () => {
  const f = guidedPAOrdinaryPanelFixture();
  required(f.state.sectionData["income-w2"]).entries[0].allocatedTips = "0";
  const input = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(f.state)));
  const residency = confirmGuidedPAResidencySources(input, required(f.data.paResidencySources));
  Object.assign(residency.wages[0].payroll[0], { serviceFrom: "2025-12-29", paServicesCompensation: "50000", outsidePAServicesCompensation: "0" });
  const packet = createGuidedPAUnionDues(input, residency);
  packet.employers[0].ue.expenses = [{ ...emptyGuidedPAUnionDuesReceipt(), amount: "1200.00" }];
  const data = { ...residency, employeeSources: { ...packet, sourceFactsConfirmed: true as const } };
  await tabThroughAmounts(data, (current, onChange) => <PAUnionDuesDetails input={input} data={current} onChange={onChange} />);
});

it("PA royalty filed originals panel keeps confirmed filed federal amounts when tabbed through", async () => {
  const empty = emptyGuidedPARoyaltyTaxRefundDraft();
  const draft = { ...empty, filedFederalHistory: { ...empty.filedFederalHistory, sourceFactsConfirmed: true as const,
    filedFederalAGI: "52000.00", filedFederalRoyaltyNet: "4000.00", filedMichiganSourceIncome: "4000.00" } };
  await tabThroughAmounts(draft, (data, onChange) =>
    <PARoyaltyFiledOriginalsDetails data={data} input={null} onChange={patch => onChange({ ...data, ...patch })} />);
});

// Independent reviewer D2: only a change between two valid groupings of the same amount is not an edit. A pasted invalid
// "1,0000" (aria-invalid) must be correctable by typing "10000", and typing through an invalid intermediate passes through.
it("PA source currency field saves a correction of an invalid grouping and drops only a regroup of a valid amount", async () => {
  const writes: string[] = [];
  function Field({ initial }: { initial: string }) {
    const [value, setValue] = useState(initial);
    return <SourceCurrencyField label="Amount" value={value} onChange={next => { writes.push(next); setValue(next); }} />;
  }
  for (const [initial, typed, expected] of [
    ["1,0000", "10000", ["10000"]],
    ["60000.25", "60,000.25", []],
    ["60,000.25", "60000.25", []],
    ["1,000", "1,000,", ["1,000,"]],
    ["1000", "1001", ["1001"]],
  ] as const) {
    writes.length = 0;
    const panel = await mountGuidedPanel(<Field initial={initial} />);
    try {
      await panel.change("Amount", typed);
      expect(writes, `${initial} -> ${typed}`).toEqual(expected);
    } finally {
      await panel.dispose();
    }
  }
});
