"use client";
import {isSeparateStatePreview} from '@/lib/guided-interview-bridge';
import {PASeparateReturnPreview} from '@/components/pa-separate-return-preview';
import {PAMinimumRefundNotice} from '@/components/pa-minimum-refund-notice';
import {PAMarriedOrdinaryDetails} from './pa-married-ordinary-details';
import {ZeroIncomeMiscDetails} from './zero-income-misc-details';

import type { TaxYearInput } from "@/models/inputs";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { OhioResidencyDetails } from "./ohio-residency-details";
import {OhioBusinessDetails} from "./ohio-business-details";
import {OhioReturnHeaderDetails} from "./ohio-return-header-details";
import {OhioResidentCreditDetails} from "./ohio-resident-credit-details";
import {emptyOhioResidencyDraft} from "@/lib/guided-ohio-residency-facts";
import { OhioPaymentDetails } from "./ohio-payment-details";
import {OhioReciprocalWagesDetails} from "./ohio-reciprocal-wages-details";
import {OhioSchoolDistrictDetails} from "./ohio-school-district-details";
import {Ohio2026SchoolSourceDetails} from "./ohio-2026-school-source-details";
import { PAResidencyDetails } from "./pa-residency-details";
import {PAOrdinaryDigitalDetails} from "./pa-ordinary-digital-details";
import {PAPersonalDebtForeignDetails} from "./pa-personal-debt-foreign-details";
import { PAReciprocityDetails } from "./pa-reciprocity-details";
import { PAOrdinaryReturnDetails } from "./pa-ordinary-return-details";
import { PAOrdinaryReturnCompletionDetails } from "./pa-ordinary-return-completion-details";
import { PA2026MarriedWageDraftReview, PA2026OrdinaryDraftReview } from "./pa-2026-ordinary-draft-review";
import { PALocalEITDetails } from "./pa-local-eit-details";
import { Ohio2026OrdinaryEmploymentDetails } from "./ohio-2026-ordinary-employment-details";
import { RetroShell } from "@/components/retro-shell";
import type { GuidedPreviewMetrics } from "@/lib/guided-interview-bridge";
import {
  type StateReturnData,
  type StateEstimatedPaymentEntry,
  emptyStateEstimatedPayment,
  emptyStateReturnData,
  emptyStateWithholdingEntry,
  type StateWithholdingEntry,
  supportedStates,
  type SupportedStateCode,
} from "@/lib/guided-interview-flow";
import { CurrencyField } from "./currency-field";
import { formatGuidedCurrency, parseGuidedDisplayAmount } from "@/lib/guided-currency";
import { stateWithholdingDocumentTypes, usesDedicatedStatePaymentReceipts } from "@/lib/guided-state-facts";
import { guidedAmountChanged } from "@/lib/guided-required-facts";
import { BooleanFact, TextFact } from "./fact-fields";
import { OhioInterestDetails } from "./ohio-interest-details";
import { OhioRetirementCreditDetails } from "./ohio-retirement-credit-details";

const formatCurrency = formatGuidedCurrency;

function PaymentState({ value, onChange }: { value: string | undefined; onChange: (value: string) => void }) {
  return <label className="guided-field"><span className="guided-field-label">State shown in the payment or withholding record</span><select className="guided-input" value={value ?? ""} onChange={(event) => onChange(event.target.value)}><option value="">Confirm actual state</option>{supportedStates.map((state) => <option key={state.code} value={state.code}>{state.name}</option>)}</select></label>;
}

function StateEstimatedPaymentCard({
  index,
  entry,
  onUpdate,
  onRemove,
}: {
  index: number;
  entry: StateEstimatedPaymentEntry;
  onUpdate: (entry: StateEstimatedPaymentEntry) => void;
  onRemove: () => void;
}) {
  const application = entry.application ?? { taxYear: "", confirmed: null };
  function edit(field: "state" | "date" | "amount", value: string) {
    const changed = field === "amount" ? guidedAmountChanged(entry.amount, value) : entry[field] !== value;
    onUpdate({
      ...entry,
      [field]: value,
      ...(entry.application && changed ? { application: { ...entry.application, confirmed: null } } : {}),
    });
  }

  return (
    <div className="guided-card">
      <div className="guided-card-header">
        <h3 className="guided-card-title">State Payment {index + 1}</h3>
        <button
          type="button"
          className="guided-card-remove"
          onClick={onRemove}
          aria-label={`Remove state estimated payment ${index + 1}`}
        >
          Remove
        </button>
      </div>
      <div className="guided-form-grid">
        <PaymentState value={entry.state} onChange={(value) => edit("state", value)} />
        <label className="guided-field">
          <span className="guided-field-label">Date paid</span>
          <input
            type="date"
            className="guided-input"
            value={entry.date}
            onChange={(e) => edit("date", e.target.value)}
            aria-describedby={`state-payment-${index}-date-hint`}
          />
          <span className="guided-field-hint" id={`state-payment-${index}-date-hint`}>
            Enter the date you sent this payment to the state.
          </span>
        </label>
        <CurrencyField
          label="Amount"
          value={entry.amount}
          onChange={(v) => edit("amount", v)}
          required
        />
        <label className="guided-field">
          <span className="guided-field-label">Tax year applied by the state</span>
          <input
            className="guided-input"
            inputMode="numeric"
            maxLength={4}
            value={application.taxYear}
            onChange={(event) => {
              const taxYear = event.target.value;
              if (taxYear !== application.taxYear) onUpdate({ ...entry, application: { taxYear, confirmed: null } });
            }}
            aria-describedby={`state-payment-${index}-year-hint`}
          />
          <span className="guided-field-hint" id={`state-payment-${index}-year-hint`}>
            Use the tax year on the state payment confirmation or account record.
          </span>
        </label>
        <BooleanFact
          label="I confirmed the applied tax year on the state record"
          value={application.confirmed}
          onChange={(confirmed) => onUpdate({ ...entry, application: { ...application, confirmed } })}
        />
      </div>
    </div>
  );
}

function StateSummaryRow({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: "positive" | "negative";
}) {
  const className = [
    "guided-ticker-breakdown-row",
    highlight === "positive" ? "guided-ticker-breakdown-refund" : "",
    highlight === "negative" ? "guided-ticker-breakdown-owed" : "",
    highlight ? "guided-ticker-breakdown-result" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={className}>
      <span className="guided-ticker-breakdown-label">{label}</span>
      <span className="guided-ticker-breakdown-value">{value}</span>
    </div>
  );
}

export function SectionStateReturn({
  stateCode,
  currentWorkspaceId,
  commuterEstimate,
  retireeSchoolDistrict,
  retireeEstimate,
  paRetirementEstimate,
  data,
  guidedPreview,
  onDataChange,
  originalInput,
  ordinaryOriginalInput,
  primaryName,
  schoolDisplayObservation,
  reciprocalDisplayObservation,
  documentCacheWorkspaceId,
  reciprocalOriginalVerified,
  workspaceDocuments,
  taxYear,
  filingStatus,
}: {
  stateCode: SupportedStateCode;
  currentWorkspaceId?: string;
  commuterEstimate?: React.ReactNode;
  retireeSchoolDistrict?: React.ReactNode;
  retireeEstimate?: React.ReactNode;
  paRetirementEstimate?: React.ReactNode;
  originalInput?: TaxYearInput | null;
  ordinaryOriginalInput?: TaxYearInput | null;
  primaryName?: import('@/lib/guided-pa-ordinary-return-facts').GuidedPAPrimaryName;
  schoolDisplayObservation?: unknown;
  reciprocalDisplayObservation?: unknown;
  documentCacheWorkspaceId?: string | null;
  reciprocalOriginalVerified?: boolean;
  workspaceDocuments?: readonly WorkspaceDocumentRecord[];
  taxYear?: number | null;
  filingStatus?: string | null;
  data: StateReturnData | undefined;
  guidedPreview: GuidedPreviewMetrics | null;
  onDataChange: (data: StateReturnData) => void;
}) {
  const current = data ?? emptyStateReturnData;
  const stateName = supportedStates.find((s) => s.code === stateCode)?.name ?? stateCode;
  const separateMetrics=isSeparateStatePreview(guidedPreview?.state)?guidedPreview?.state:null;
  const stateMetrics = isSeparateStatePreview(guidedPreview?.state)?null:(guidedPreview?.state??null);

  const stateRefund = parseGuidedDisplayAmount(stateMetrics?.stateRefund);
  const stateOwed = parseGuidedDisplayAmount(stateMetrics?.stateAmountOwed);
  const withholdingEntries = current.additionalStateWithholdingEntries ?? [];
  const actualSourceState = usesDedicatedStatePaymentReceipts(stateCode);
  const ohioSchoolSourceConflict = stateCode === 'OH' && Boolean(current.ohioSchoolDistrict || current.ohioReturnHeaderSources || current.ohioReciprocalWages
    || (taxYear === 2026 && current.ohio2026OrdinaryEmployment)
    || current.ohioResidency?.businessSources || current.ohioResidency?.residentCreditSources
    || current.ohioResidency?.unemploymentPaymentSource || current.ohioResidency?.unemploymentPaymentSchedule
    || current.ohioResidency?.schoolDistrictStatus === 'no_ohio_taxing_district_residency'
    || current.ohioResidency?.owners?.some(owner => owner.status && owner.status !== 'full_year_resident'));

  function updateWithholding(index: number, field: keyof StateWithholdingEntry, value: string) {
    onDataChange({ ...current, additionalStateWithholdingEntries: withholdingEntries.map((entry, entryIndex) => entryIndex === index ? { ...entry, [field]: value } : entry) });
  }

  function handleAddPayment() {
    onDataChange({
      ...current,
      stateEstimatedPayments: [...current.stateEstimatedPayments, { ...emptyStateEstimatedPayment }],
    });
  }

  function handleRemovePayment(index: number) {
    const next = current.stateEstimatedPayments.filter((_, i) => i !== index);
    onDataChange({ ...current, stateEstimatedPayments: next });
  }

  function handleUpdatePayment(index: number, updated: StateEstimatedPaymentEntry) {
    const next = current.stateEstimatedPayments.map((entry, i) => i === index ? updated : entry);
    onDataChange({ ...current, stateEstimatedPayments: next });
  }

  return (
    <RetroShell title={`${stateName} State Return`} eyebrow="STATE">
      <div className="guided-question">
        <p className="guided-prompt">
          Let&apos;s wrap up your {stateName} state return.
        </p>
        <p className="guided-hint">
          The state preview is available when the required source facts are complete.
          Review the summary and enter your actual state estimated payments.
        </p>

        {separateMetrics?<PASeparateReturnPreview metrics={separateMetrics}/>:stateMetrics ? (
          <div className="guided-ticker-breakdown" style={{ marginTop: "16px", marginBottom: "16px" }} role="status" aria-live="polite">
            <StateSummaryRow
              label={`${stateMetrics.stateName} (${stateMetrics.stateCode})`}
              value=""
            />
            <StateSummaryRow
              label={stateMetrics.schoolDistrict?"Ohio IT1040 Tax":"State Tax"}
              value={formatCurrency(stateMetrics.stateTax)}
            />
            <StateSummaryRow
              label={stateMetrics.schoolDistrict?"Ohio IT1040 Payments":"State Payments"}
              value={formatCurrency(stateMetrics.stateWithholding)}
            />
            {stateMetrics.paNonpayableRefund === undefined && <StateSummaryRow
              label={stateMetrics.schoolDistrict ? (stateRefund.gt(0) ? "Ohio IT1040 Refund" : stateOwed.gt(0) ? "Ohio IT1040 Balance Due" : "Ohio IT1040 Result") : (stateRefund.gt(0) ? "State Refund" : stateOwed.gt(0) ? "State Balance Due" : "State Result")}
              value={
                stateRefund.gt(0)
                  ? formatCurrency(stateMetrics.stateRefund)
                  : stateOwed.gt(0)
                    ? formatCurrency(stateMetrics.stateAmountOwed)
                    : "—"
              }
              highlight={stateRefund.gt(0) ? "positive" : stateOwed.gt(0) ? "negative" : undefined}
            />}
            <PAMinimumRefundNotice requestedRefund={stateMetrics.paNonpayableRefund} />
          </div>
        ) : (
          <div className="guided-badge-row" style={{ marginTop: "16px", marginBottom: "16px" }}>
            <span className="guided-badge guided-badge-neutral">
              {stateCode === "PA" && taxYear === 2026 && filingStatus === "single" && !current.paMarriedOrdinarySources
                ? "Review the private Pennsylvania draft below after confirming the original records"
                : "Complete the income and state source facts to see your state estimate"}
            </span>
          </div>
        )}

        {stateMetrics?.schoolDistrict&&<section className="guided-ticker-breakdown" aria-label="School district return review"><h3>SD100 — {stateMetrics.schoolDistrict.districtName} ({stateMetrics.schoolDistrict.districtCode})</h3><p>{stateMetrics.schoolDistrict.taxType==="traditional"?"2025 traditional-base district":stateMetrics.schoolDistrict.taxType==="none"?"2025 non-taxing residence district":"2025 earned-income district"} calculation. Payments are separate from Ohio IT1040. A calculated refund is not received cash.</p>
          <StateSummaryRow label={stateMetrics.schoolDistrict.taxType==="traditional"?"School district traditional tax base":stateMetrics.schoolDistrict.taxType==="none"?"School district taxable income (non-taxing district)":"School district earned income"} value={formatCurrency(stateMetrics.schoolDistrict.earnedIncome)}/>
          <StateSummaryRow label="School district tax" value={formatCurrency(stateMetrics.schoolDistrict.tax)}/>
          <StateSummaryRow label="School district withholding" value={formatCurrency(stateMetrics.schoolDistrict.withholding)}/>
          <StateSummaryRow label="School district estimated payments" value={formatCurrency(stateMetrics.schoolDistrict.estimatedPayments)}/>
          <StateSummaryRow label="School district prior credit" value={formatCurrency(stateMetrics.schoolDistrict.priorCredit)}/>
          <StateSummaryRow label="School district total payments" value={formatCurrency(stateMetrics.schoolDistrict.totalPayments)}/>
          <StateSummaryRow label="School district overpayment" value={formatCurrency(stateMetrics.schoolDistrict.overpayment)}/>
          <StateSummaryRow label="Actual school credit election" value={formatCurrency(stateMetrics.schoolDistrict.outgoingCarryforward)}/>
          <StateSummaryRow label="Calculated school district refund" value={formatCurrency(stateMetrics.schoolDistrict.refund)}/>
          <StateSummaryRow label="School district balance due" value={formatCurrency(stateMetrics.schoolDistrict.amountOwed)}/>
          {["0909","2301"].includes(stateMetrics.schoolDistrict.districtCode)
            ? <p>For a single full-year resident, the private paper rehearsal can prepare a separate SD 100 and school withholding schedule when the original wages, bank interest, residence and refund records match. Public filing is unavailable.</p>
            : <p>Experimental SD 100 and school withholding review PDFs cover only qualified, current original-bound Hillsdale (0302) full-year or 212-day Ohio / 153-day Virginia payroll methods. The part-year packet requires actual Ashland County / Hillsdale header originals. Other methods and incomplete sources remain unavailable for paper review; filing remains unavailable.</p>}
        </section>}

        <ZeroIncomeMiscDetails data={current.zeroIncomeMiscSources} taxYear={taxYear} filingStatus={filingStatus}
          onChange={zeroIncomeMiscSources=>onDataChange({...current,zeroIncomeMiscSources})}/>
        {stateCode === "OH" && <>
          {(!retireeSchoolDistrict || current.ohioRetirementCredit) && <OhioRetirementCreditDetails originalInput={originalInput} taxYear={taxYear} data={current.ohioRetirementCredit}
            onChange={ohioRetirementCredit => onDataChange({ ...current, ohioRetirementCredit })} />}
          {(originalInput?.scheduleC||current.ohioResidency?.businessSources!==undefined)&&<OhioBusinessDetails originalInput={originalInput??null} data={current.ohioResidency?.businessSources} residency={current.ohioResidency}
            onChange={businessSources=>onDataChange({...current,ohioResidency:{...structuredClone(current.ohioResidency??emptyOhioResidencyDraft),businessSources,sourceFactsConfirmed:null}})}/>}
          <OhioResidencyDetails originalInput={originalInput ?? null} data={current.ohioResidency} taxYear={taxYear} filingStatus={filingStatus}
            reviewOrdinaryAllocations={current.ohio2026OrdinaryEmployment !== undefined}
            onChange={ohioResidency => onDataChange({...current, ohioResidency})} />
          {retireeSchoolDistrict}
          {retireeEstimate}
          {(!retireeSchoolDistrict || current.ohioPayments) && <OhioPaymentDetails originalInput={originalInput ?? null} taxYear={taxYear} data={current.ohioPayments}
            onChange={ohioPayments => onDataChange({...current, ohioPayments})} />}
          {taxYear === 2026 && (current.ohioResidency?.schoolDistrictStatus === 'no_ohio_taxing_district_residency' || current.ohio2026OrdinaryEmployment) &&
            <Ohio2026OrdinaryEmploymentDetails originalInput={originalInput ?? null} data={current}
              onChange={ohio2026OrdinaryEmployment => onDataChange({ ...current, ohio2026OrdinaryEmployment })} />}
          <OhioResidentCreditDetails originalInput={originalInput??null} data={current.ohioResidency?.residentCreditSources} residency={current.ohioResidency} payments={current.ohioPayments}
            onChange={residentCreditSources=>onDataChange({...current,ohioResidency:{...structuredClone(current.ohioResidency??emptyOhioResidencyDraft),residentCreditSources}})}/>
          {(!retireeSchoolDistrict || current.ohioReturnHeaderSources) && <OhioReturnHeaderDetails originalInput={originalInput??null} taxYear={taxYear} data={current.ohioReturnHeaderSources} ohioResidency={current.ohioResidency} ohioPayments={current.ohioPayments} ohioSchoolDistrict={current.ohioSchoolDistrict} onChange={ohioReturnHeaderSources=>onDataChange({...current,ohioReturnHeaderSources})}/>}
          <OhioReciprocalWagesDetails reciprocalDisplayObservation={reciprocalDisplayObservation} originalInput={originalInput??null} taxYear={taxYear} data={current.ohioReciprocalWages} ohioResidency={current.ohioResidency} ohioPayments={current.ohioPayments} state2026={taxYear === 2026 ? current : undefined} documents={workspaceDocuments} cacheWorkspaceId={documentCacheWorkspaceId ?? null}
            originalVerified={reciprocalOriginalVerified} onChange={ohioReciprocalWages=>onDataChange({...current,ohioReciprocalWages})}/>
          {(taxYear===2026||current.ohio2026SchoolSources!==undefined)&&<Ohio2026SchoolSourceDetails originalInput={originalInput??null}
            data={current.ohio2026SchoolSources} statePayments={current.ohioPayments}
            schoolSourceConflict={ohioSchoolSourceConflict}
            stateSourceConflict={ohioSchoolSourceConflict || Boolean(current.stateEstimatedPayments?.length || withholdingEntries.length
              || (current.additionalStateWithholding?.trim() && !/^0+(?:\.0+)?$/.test(current.additionalStateWithholding.trim())))}
            onChange={ohio2026SchoolSources=>onDataChange({...current,ohio2026SchoolSources})}/>}
          {((!retireeSchoolDistrict&&current.ohioResidency?.schoolDistrictStatus==='actual_district_sources_required')||current.ohioSchoolDistrict)&&<OhioSchoolDistrictDetails schoolDisplayObservation={schoolDisplayObservation} originalInput={originalInput??null} taxYear={taxYear} data={current.ohioSchoolDistrict} ohioResidency={current.ohioResidency} ohioPayments={current.ohioPayments} onChange={ohioSchoolDistrict=>onDataChange({...current,ohioSchoolDistrict})}/>}

        </>}
        {stateCode==='PA'&&(filingStatus==='married_filing_jointly'||filingStatus==='mfj'||current.paMarriedOrdinarySources!==undefined)?<>
          <PAMarriedOrdinaryDetails originalInput={ordinaryOriginalInput??originalInput??null} data={current.paMarriedOrdinarySources} onChange={paMarriedOrdinarySources=>onDataChange({...current,paMarriedOrdinarySources})}/>
          {taxYear === 2026 && <PA2026MarriedWageDraftReview originalInput={ordinaryOriginalInput ?? null} data={current} />}
          {(['paResidencySources','paReciprocitySources','paOrdinaryReturnFacts','paOrdinaryReturnCompletionSources']as const).filter(key=>current[key]!==undefined).map(key=><div key={key}><p>Retained {key} must be reviewed against the married household choice. It has not been discarded.</p><button type="button" onClick={()=>{const next={...current};delete next[key];onDataChange(next);}}>Remove reviewed conflicting {key}</button></div>)}
        </>:stateCode === "PA" && <>
          {commuterEstimate}
          {paRetirementEstimate}
          <PAResidencyDetails originalInput={originalInput ?? null} data={current.paResidencySources}
            onChange={paResidencySources => onDataChange({...current, paResidencySources,
              ...(current.paReciprocitySources ? {paReciprocitySources:{...current.paReciprocitySources,sourceFactsConfirmed:null}} : {})})} />
          {current.paResidencySources && <PAPersonalDebtForeignDetails originalInput={originalInput ?? null} residencySources={current.paResidencySources}
            onChange={paResidencySources => onDataChange({...current, paResidencySources,
              ...(current.paReciprocitySources ? {paReciprocitySources: {...current.paReciprocitySources, sourceFactsConfirmed: null}} : {})})} />}
          {current.paResidencySources && <PAOrdinaryDigitalDetails originalInput={originalInput ?? null} residencySources={current.paResidencySources}
            onChange={paResidencySources=>onDataChange({...current,paResidencySources,
              ...(current.paReciprocitySources?{paReciprocitySources:{...current.paReciprocitySources,sourceFactsConfirmed:null}}:{})})} />}
          {current.paResidencySources && <PAReciprocityDetails originalInput={originalInput ?? null}
            residencySources={current.paResidencySources} data={current.paReciprocitySources}
            onChange={bound => onDataChange({...current,paResidencySources:bound.residencySources,paReciprocitySources:bound.reciprocitySources})} />}
          <PAOrdinaryReturnDetails originalInput={ordinaryOriginalInput ?? null} primaryName={primaryName} data={current.paOrdinaryReturnFacts}
            onChange={paOrdinaryReturnFacts => onDataChange({ ...current, paOrdinaryReturnFacts })} />
          <PAOrdinaryReturnCompletionDetails currentWorkspaceId={currentWorkspaceId} originalInput={ordinaryOriginalInput ?? null} ordinaryFacts={current.paOrdinaryReturnFacts} data={current.paOrdinaryReturnCompletionSources}
            onChange={paOrdinaryReturnCompletionSources => onDataChange({ ...current, paOrdinaryReturnCompletionSources })} />
          {taxYear === 2026 && <PA2026OrdinaryDraftReview originalInput={ordinaryOriginalInput ?? null} data={current} />}
          <PALocalEITDetails originalInput={originalInput ?? null} taxYear={taxYear} data={current.paLocalEITSources} preview={stateMetrics?.paLocalEIT}
            onChange={paLocalEITSources => onDataChange({ ...current, paLocalEITSources })} />
        </>}

        {stateCode === "OH" && <OhioInterestDetails data={current.ohioInterestAllocation} onChange={ohioInterestAllocation => onDataChange({ ...current, ohioInterestAllocation })} />}

        {actualSourceState ? <section aria-label="Saved state payment records">
          <h3 className="guided-section-subheading">Saved entries to reconcile</h3>
          <p className="guided-hint">Enter current withholding and payments in the actual source records above. Saved entries remain here for review against those originals. Remove a saved entry only after checking its source.</p>
          {withholdingEntries.map((entry, index) => <div className="guided-card" key={index}>
            <h4>Saved additional withholding source {index + 1}</h4>
            <p>Payer: {entry.payer || "Unknown"}</p><p>Source form: {entry.documentType || "Unknown"}</p>
            <p>Actual state: {entry.state || "Unknown"}; source year: {entry.taxYear || "Unknown"}</p>
            <p>Saved amount: {entry.amount || "Unknown"}</p>
            <button type="button" className="utility-button" aria-label={`Remove saved additional withholding source ${index + 1}`}
              onClick={() => onDataChange({ ...current, additionalStateWithholdingEntries: withholdingEntries.filter((_, i) => i !== index) })}>Remove</button>
          </div>)}
          {current.additionalStateWithholding.trim() && <div className="guided-card">
            <h4>Saved additional withholding total</h4><p>Saved amount: {current.additionalStateWithholding}</p>
            <button type="button" className="utility-button" aria-label="Remove saved additional withholding total"
              onClick={() => onDataChange({ ...current, additionalStateWithholding: "" })}>Remove</button>
          </div>}
          {current.stateEstimatedPayments.map((entry, index) => <div className="guided-card" key={index}>
            <h4>Saved state estimated payment {index + 1}</h4>
            <p>Actual state: {entry.state || "Unknown"}; date paid: {entry.date || "Unknown"}</p><p>Saved amount: {entry.amount || "Unknown"}</p>
            <button type="button" className="utility-button" aria-label={`Remove saved state estimated payment ${index + 1}`}
              onClick={() => handleRemovePayment(index)}>Remove</button>
          </div>)}
        </section> : <>
        <h3 className="guided-section-subheading">Additional State Withholding</h3>
        <p className="guided-hint">
          If you had state tax withheld from sources other than your W-2
          (e.g., 1099 withholding, backup withholding), enter the total here.
          W-2 state withholding is already included automatically.
        </p>
        {withholdingEntries.map((entry, index) => <div className="guided-card" key={index}>
          <div className="guided-card-header"><h3 className="guided-card-title">Additional state withholding {index + 1}</h3><button type="button" className="utility-button" onClick={() => onDataChange({ ...current, additionalStateWithholdingEntries: withholdingEntries.filter((_, entryIndex) => entryIndex !== index) })}>Remove</button></div>
          <TextFact label="Payer from source form" value={entry.payer} onChange={(value) => updateWithholding(index, "payer", value)} />
          <label className="guided-field"><span className="guided-field-label">Source form</span><select className="guided-input" value={entry.documentType} onChange={(event) => updateWithholding(index, "documentType", event.target.value)}><option value="">Choose actual form</option>{stateWithholdingDocumentTypes.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
          <PaymentState value={entry.state} onChange={(value) => updateWithholding(index, "state", value)} />
          <TextFact label="Source form tax year" value={entry.taxYear} onChange={(value) => updateWithholding(index, "taxYear", value)} />
          <CurrencyField label="State withholding on this form" hint="Exclude any amount already entered in another source form or in additional income taxes." value={entry.amount} onChange={(value) => updateWithholding(index, "amount", value)} />
        </div>)}
        <button type="button" className="utility-button" onClick={() => onDataChange({ ...current, additionalStateWithholdingEntries: [...withholdingEntries, { ...emptyStateWithholdingEntry }] })}>+ Add withholding source</button>
        {current.additionalStateWithholding.trim() && <div className="guided-form-grid">
          <CurrencyField
            label="Saved additional withholding total to reconcile"
            hint="Identify the actual source forms above; this total alone cannot establish the payment source."
            value={current.additionalStateWithholding}
            onChange={(v) => onDataChange({ ...current, additionalStateWithholding: v })}
          />
        </div>}

        <h3 className="guided-section-subheading" style={{ marginTop: "24px" }}>
          State Estimated Tax Payments
        </h3>
        <p className="guided-hint">
          Enter the actual payment date and the tax year {stateName} applied it to.
        </p>

        {current.stateEstimatedPayments.map((entry, index) => (
          <StateEstimatedPaymentCard
            key={index}
            index={index}
            entry={entry}
            onUpdate={(updated) => handleUpdatePayment(index, updated)}
            onRemove={() => handleRemovePayment(index)}
          />
        ))}

        <button
          type="button"
          className="utility-button"
          onClick={handleAddPayment}
          style={{ marginTop: "12px" }}
          aria-label="Add another state estimated tax payment"
        >
          + Add State Estimated Payment
        </button>

        </>}

        <details className="guided-expand" style={{ marginTop: "16px" }}>
          <summary className="guided-expand-trigger">About your {stateName} return</summary>
          <div className="guided-expand-body">
            <p>
              State calculations need the actual residency, income, eligibility and payment
              records for the selected state and year. Complete the required source facts
              and reconcile the originals before relying on an estimate. This feature is
              beta and experimental, is not comprehensive yet, and everything should
              be reviewed and verified by the tax preparer before filing.
            </p>
          </div>
        </details>
      </div>
    </RetroShell>
  );
}
