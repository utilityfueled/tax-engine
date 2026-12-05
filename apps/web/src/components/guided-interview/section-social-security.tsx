"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { RetroShell } from "@/components/retro-shell";
import { confirmSocialSecurityOnlyOriginal, socialSecurityOnlyOriginalDocuments } from "@/lib/guided-2026-social-security-only-preview";
import { type FilingStatus, type SocialSecurityData, emptySocialSecurityData } from "@/lib/guided-interview-flow";
import { emptySocialSecurityEntry, emptySocialSecurityEarlierYear, isSmall2026SocialSecurityRepayment, isStartedSocialSecurity, socialSecurityEntries, withSocialSecurityEntries, type SocialSecurityEntryData, type SocialSecurityEarlierYearData } from "@/lib/guided-social-security-facts";
import { CurrencyField } from "./currency-field";
import { BenefitFact, SocialSecuritySourceFields, SocialSecurityEarlierYearFields } from "./social-security-source-fields";

type Original = NonNullable<SocialSecurityData["ssaOnly2026"]>["original"];

function SocialSecurityOnlyOriginal({ data, documents, cacheWorkspaceId, taxpayerSsn, onConfirm }: {
  data: SocialSecurityData; documents: readonly WorkspaceDocumentRecord[]; cacheWorkspaceId: string | null;
  taxpayerSsn?: string; onConfirm: (original: Original) => void;
}) {
  const saved = data.ssaOnly2026?.original;
  const originals = socialSecurityOnlyOriginalDocuments(documents);
  const [selection, setSelection] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const attemptNumber = useRef(0);
  useLayoutEffect(() => () => { attemptNumber.current += 1; }, [data, documents, cacheWorkspaceId, taxpayerSsn]);
  if (!saved && !originals.length) return null;
  const selected = selection ?? saved?.documentId ?? "";

  async function confirm() {
    const attempt = ++attemptNumber.current;
    setChecking(true);
    setError(null);
    try {
      const original = await confirmSocialSecurityOnlyOriginal(data, taxpayerSsn, documents, cacheWorkspaceId, selected);
      if (attempt === attemptNumber.current) onConfirm(original);
    } catch (failure) {
      if (attempt === attemptNumber.current) setError(failure instanceof Error ? failure.message : "Review the original SSA-1099 and try again.");
    } finally {
      setChecking(false);
    }
  }

  return <>
    <label className="guided-field">
      <span className="guided-field-label">Original 2026 SSA-1099 PDF</span>
      <select className="guided-input" value={selected} disabled={checking} onChange={event => {
        setSelection(event.target.value);
        setError(null);
        if (saved) onConfirm(undefined);
      }}>
        <option value="">My original is outside this workspace</option>
        {saved && !originals.some(document => document.id === saved.documentId) && <option value={saved.documentId}>Previously confirmed file is missing</option>}
        {originals.map(document => <option key={document.id} value={document.id}>{document.name}</option>)}
      </select>
    </label>
    <button type="button" className="utility-button" disabled={checking || !selected} onClick={() => { void confirm(); }}>
      {checking ? "Checking the original…" : "Confirm uploaded SSA-1099"}
    </button>
    {error && <p role="alert">{error}</p>}
  </>;
}

export function SectionSocialSecurity({ data, taxYear, filingStatus, hasPensionIncome = false, socialSecurityOnly = false,
  workspaceDocuments = [], documentCacheWorkspaceId = null, taxpayerSsn, onDataChange }: {
  data: SocialSecurityData | undefined; taxYear: number | null; filingStatus: FilingStatus | null;
  hasPensionIncome?: boolean; socialSecurityOnly?: boolean; workspaceDocuments?: readonly WorkspaceDocumentRecord[];
  documentCacheWorkspaceId?: string | null; taxpayerSsn?: string; onDataChange: (data: SocialSecurityData) => void;
}) {
  const current = data ?? emptySocialSecurityData;
  const today = currentLocalCivilDate();
  const coverage = current.ssaOnly2026 ?? {};
  const updateCoverage = (change: Partial<NonNullable<SocialSecurityData["ssaOnly2026"]>>) =>
    onDataChange({ ...current, ssaOnly2026: { ...coverage, ...change } });
  const savedEntries = socialSecurityEntries(current);
  const entries = savedEntries.length ? savedEntries : [{ ...emptySocialSecurityEntry }];
  const update = (change: Partial<SocialSecurityData>) => onDataChange({ ...current, sourceFactsConfirmed: null, ...change });
  const updateEntry = (index: number, change: Partial<SocialSecurityEntryData>) => onDataChange(withSocialSecurityEntries(current, entries.map((entry, position) => position === index ? { ...entry, sourceFactsConfirmed: null, ...change } : entry)));
  const updateYear = (index: number, change: Partial<SocialSecurityEarlierYearData>) => update({ earlierYears: current.earlierYears?.map((year, position) => position === index ? { ...year, sourceFactsConfirmed: null, ...change } : year) });
  return <RetroShell title="Social Security Benefits" eyebrow="INCOME"><div className="guided-question">
    <p className="guided-prompt">Enter each actual benefit statement.</p>
    <p className="guided-hint">Use the legal beneficiary and statement amounts. A representative payee is not necessarily the taxpayer who owns the benefits. RRB-1099 covers Social Security equivalent benefits; RRB-1099-R pensions need their separate retirement source treatment.</p>
    <div className="guided-w2-stack">{entries.map((entry, index) => <div className="guided-w2-card" key={index}>
      <div className="guided-w2-card-header"><h3 className="guided-w2-card-title">Benefit statement #{index + 1}</h3>{entries.length > 1 && <button type="button" className="utility-button utility-button-small" aria-label={`Remove benefit statement ${index + 1}`} onClick={() => onDataChange(withSocialSecurityEntries(current, entries.filter((_, position) => position !== index)))}>Remove</button>}</div>
      <div className="guided-form-grid"><SocialSecuritySourceFields entry={entry} onChange={change => updateEntry(index, change)} /></div>
    </div>)}</div>
    <button type="button" className="utility-button" onClick={() => onDataChange(withSocialSecurityEntries(current, [...entries, { ...emptySocialSecurityEntry }]))}>Add benefit statement</button>
    <div className="guided-form-grid">
      <BenefitFact label="Do ordinary U.S. citizen or resident benefit rules apply to these taxpayers?" value={current.residentTreatmentConfirmed} onChange={residentTreatmentConfirmed => update({ residentTreatmentConfirmed })} />
      <CurrencyField label="Actual Puerto Rico income excluded for the benefit worksheet" value={current.puertoRicoIncomeExclusion ?? ""} onChange={puertoRicoIncomeExclusion => update({ puertoRicoIncomeExclusion })} required />
      <CurrencyField label="Actual American Samoa income excluded for the benefit worksheet" value={current.americanSamoaIncomeExclusion ?? ""} onChange={americanSamoaIncomeExclusion => update({ americanSamoaIncomeExclusion })} required />
      {isSmall2026SocialSecurityRepayment(current, taxYear, filingStatus) && <BenefitFact
        label="Can you confirm you made no separate repayment of earlier-year income in 2026?"
        value={current.noOtherPriorYearRepaymentsConfirmed}
        onChange={noOtherPriorYearRepaymentsConfirmed => update({ noOtherPriorYearRepaymentsConfirmed })}
      />}
      {(entries.some(entry => entry.priorYearBenefits === true) || current.lumpSumMethod) && <label className="guided-field"><span className="guided-field-label">Treatment of benefits paid for earlier years</span><select className="guided-input" value={current.lumpSumMethod ?? ""} onChange={event => update({ lumpSumMethod: event.target.value as SocialSecurityData["lumpSumMethod"] })}><option value="">Choose an actual method</option><option value="current-year">Use all net benefits in the current-year method</option><option value="election">Supply actual earlier returns for the lump-sum election comparison</option></select><span className="guided-field-hint">The optional election may reduce taxable benefits. It requires the actual earlier-year returns and allocation; an estimated prior income is not sufficient.</span></label>}
      {current.lumpSumMethod === "election" && <CurrencyField label="Actual current-year total Publication 915 exclusion addbacks" hint="Use the complete current-year worksheet, including any foreign income/housing, adoption benefits and possession exclusions. Keep separate exclusion amounts above; do not add this aggregate twice." value={current.currentYearExclusionsAdjustments ?? ""} onChange={currentYearExclusionsAdjustments => update({ currentYearExclusionsAdjustments })} required />}
    </div>
    {(current.lumpSumMethod === "election" || !!current.earlierYears?.length) && <>
      {(current.earlierYears ?? []).map((year, index) => <fieldset className="guided-fieldset" key={index}><legend>Earlier-year benefit worksheet #{index + 1}</legend><div className="guided-form-grid"><SocialSecurityEarlierYearFields year={year} onChange={change => updateYear(index, change)} /></div><button type="button" className="utility-button utility-button-small" aria-label={`Remove earlier-year worksheet ${index + 1}`} onClick={() => update({ earlierYears: current.earlierYears?.filter((_, position) => position !== index) })}>Remove earlier-year worksheet</button></fieldset>)}
      <button type="button" className="utility-button" onClick={() => update({ earlierYears: [...current.earlierYears ?? [], { ...emptySocialSecurityEarlierYear }] })}>Add earlier-year worksheet</button>
    </>}
    <BenefitFact label="Have you checked current-year benefit treatment and exclusion facts after the last edit?" value={current.sourceFactsConfirmed} onChange={sourceFactsConfirmed => update({ sourceFactsConfirmed })} />
    {taxYear === 2026 && filingStatus === "single" && hasPensionIncome && <label className="guided-field">
      <span className="guided-field-label">Date covered by both actual retirement records</span>
      <input type="date" className="guided-input" min="2026-01-01" max={today < "2026-12-31" ? today : "2026-12-31"}
        value={current.ordinary2026ObservedThrough ?? ""}
        onChange={event => onDataChange({ ...current, ordinary2026ObservedThrough: event.target.value })} />
      <span className="guided-field-hint">Use a date through which you checked the pension and Social Security amounts received and the tax withheld. Leave out future payments.</span>
    </label>}
    {socialSecurityOnly && <fieldset className="guided-fieldset">
      <legend>2026 Social Security-only estimate</legend>
      {filingStatus === "mfj" && <p className="guided-hint">If you uploaded a 2026 SSA-1099, use its displayed file name as that statement’s reference.</p>}
      <label className="guided-field">
        <span className="guided-field-label">Period covered by your Social Security records</span>
        <select className="guided-input" value={coverage.scope ?? ""}
          onChange={event => updateCoverage({ scope: event.target.value === "complete-year" ? "complete-year"
            : event.target.value === "observed-to-date" ? "observed-to-date" : undefined })}>
          <option value="">Choose the period covered</option>
          <option value="observed-to-date">Through the date entered below</option>
          {(today >= "2026-12-31" || coverage.scope === "complete-year") && <option value="complete-year">Complete 2026 calendar year</option>}
        </select>
      </label>
      <label className="guided-field">
        <span className="guided-field-label">Date through which you checked your Social Security records</span>
        <input type="date" className="guided-input" min="2026-01-01" max={today < "2026-12-31" ? today : "2026-12-31"}
          value={coverage.observedThrough ?? ""} onChange={event => updateCoverage({ observedThrough: event.target.value })} />
      </label>
      {filingStatus === "mfj" && (["primary", "spouse"] as const).map(owner =>
        entries.some(entry => isStartedSocialSecurity(entry) && entry.beneficiaryRole === owner) ? null : <BenefitFact key={owner}
          label={owner === "primary" ? "Can you confirm the primary taxpayer received no Social Security benefits for the period?" : "Can you confirm your spouse received no Social Security benefits for the period?"}
          value={coverage.noBenefits?.[owner]} onChange={answer => updateCoverage({ noBenefits: { ...coverage.noBenefits, [owner]: answer } })} />)}
      <BenefitFact label="Can you confirm Social Security was your household’s only income for this period, with the standard deduction and no other federal tax, credits or payments besides reported withholding?"
        value={coverage.onlySocialSecurityConfirmed} onChange={onlySocialSecurityConfirmed => updateCoverage({ onlySocialSecurityConfirmed })} />
      {filingStatus === "single" && <SocialSecurityOnlyOriginal data={current} documents={workspaceDocuments}
        cacheWorkspaceId={documentCacheWorkspaceId} taxpayerSsn={taxpayerSsn} onConfirm={original => updateCoverage({ original })} />}
    </fieldset>}
    <p className="guided-hint">Enter zero withholding only if your statement shows zero. Nonresident or foreign statements, other excess repayments, and unresolved IRA and benefit interactions stay saved for separate review.</p>
  </div></RetroShell>;
}
