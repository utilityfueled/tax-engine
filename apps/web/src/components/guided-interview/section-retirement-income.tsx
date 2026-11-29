"use client";

import { RetroShell } from "@/components/retro-shell";
import {
  type FilingStatus,
  type RetirementEntryData,
  emptyRetirementEntry,
} from "@/lib/guided-interview-flow";
import { CurrencyField } from "./currency-field";
import { RetirementSourceFields } from "./retirement-source-fields";
import { IraBasisSourceFields } from "./ira-basis-source-fields";
import type { GuidedIraBasisData } from "@/lib/guided-ira-basis";
import { guidedDatedRetirementOwnerBirthDate, invalidateEditedGuidedPensionCoverage } from "@/lib/guided-retirement-facts";
import { invalidateEditedGuidedQcdSource, isGuidedBeneficiaryRothRollover, isGuidedQcdStatement, needsGuidedSimplifiedMethod } from "@/lib/guided-retirement-source-inputs";

const code1IraSourceFields: readonly (keyof RetirementEntryData)[] = [
  "sourceTaxYear", "payer", "payerTin", "accountReference", "accountHolder", "distributionCode",
  "grossDistribution", "taxableAmount", "taxableAmountNotDetermined", "taxableAmountConfirmed",
  "isIraSepSimple", "iraBasisConfirmedZero", "employeeContributions", "eligibleGovernmental457bPlan",
];

function RetirementCard({
  index,
  entry,
  onUpdate,
  onRemove,
  removable,
  basisMode,
  datedOwnerBirthDate,
  primaryOwnerFingerprint,
}: {
  index: number;
  entry: RetirementEntryData;
  onUpdate: <K extends keyof RetirementEntryData>(field: K, value: RetirementEntryData[K]) => void;
  onRemove: () => void;
  removable: boolean;
  basisMode?: boolean;
  datedOwnerBirthDate?: string;
  primaryOwnerFingerprint?: string;
}) {
  const qcdMode = isGuidedQcdStatement(entry);
  const simplifiedMethod = needsGuidedSimplifiedMethod(entry);
  return (
    <div className="guided-w2-card">
      <div className="guided-w2-card-header">
        <h3 className="guided-w2-card-title">
          1099-R #{index + 1}{entry.payer ? ` — ${entry.payer}` : ""}
        </h3>
        {removable && (
          <button
            type="button"
            className="utility-button utility-button-small utility-button-danger"
            onClick={onRemove}
            aria-label={`Remove 1099-R #${index + 1}${entry.payer ? ` — ${entry.payer}` : ""}`}
          >
            Remove
          </button>
        )}
      </div>

      <div className="guided-form-grid">
        <label className="guided-field" style={{ gridColumn: "1 / -1" }}>
          <span className="guided-field-label">Payer name (Box — top)</span>
          <input
            type="text"
            className="guided-input"
            value={entry.payer}
            onChange={(e) => onUpdate("payer", e.target.value)}
            placeholder="e.g. Fidelity Investments"
            aria-required="true"
          />
        </label>

        <CurrencyField
          label="Gross distribution (Box 1)"
          hint="Total amount distributed before taxes"
          value={entry.grossDistribution}
          onChange={(v) => onUpdate("grossDistribution", v)}
          required
        />
        <CurrencyField
          label={basisMode || qcdMode || simplifiedMethod ? "Printed taxable amount (Box 2a)" : "Taxable amount (Box 2a)"}
          hint={simplifiedMethod ? "Leave this blank when the original Box 2a is blank. The Simplified Method worksheet calculates the taxable amount." : basisMode || qcdMode ? "Copy only the amount printed on the original form. Leave it blank when Box 2b is checked and the source gives no taxable amount. The owner worksheet calculates taxability." : "Use the actual taxable amount established by the source and applicable basis worksheet. A blank Box 2a is unknown; do not copy the gross distribution or assume zero."}
          value={entry.taxableAmount}
          onChange={(v) => onUpdate("taxableAmount", v)}
          required={!basisMode && !qcdMode && !simplifiedMethod}
        />
        <CurrencyField
          label="Federal tax withheld (Box 4)"
          hint={isGuidedBeneficiaryRothRollover(entry) ? "Enter $0 only after confirming no federal income tax was withheld on the direct rollover. Box 4 may be blank on the original." : undefined}
          value={entry.federalWithheld}
          onChange={(v) => onUpdate("federalWithheld", v)}
          required
        />

        <label className="guided-field">
          <span className="guided-field-label">Distribution code ({entry.sourceTaxYear === "2026" ? "Box 7a" : "Box 7"})</span>
          <input
            className="guided-input"
            value={entry.requiresCodeConfirmation ? "" : entry.distributionCode}
            onChange={(e) => onUpdate("distributionCode", e.target.value)}
            aria-describedby={`retirement-${index}-dist-hint`}
          />
          <span className="guided-field-hint" id={`retirement-${index}-dist-hint`}>
            Enter every code printed in Box 7 (2026 Box 7a); do not infer a code from age.
            {entry.requiresCodeConfirmation ? ` Saved code ${entry.distributionCode} needs confirmation because older versions prefilled it.` : ""}
          </span>
        </label>

        <RetirementSourceFields entry={entry} onUpdate={onUpdate} basisMode={basisMode}
          datedOwnerBirthDate={datedOwnerBirthDate} primaryOwnerFingerprint={primaryOwnerFingerprint} />
      </div>
    </div>
  );
}

export function SectionRetirementIncome({
  entries,
  onEntriesChange,
  basisSources,
  onBasisSourcesChange,
  filingStatus,
  taxYear,
  primaryDateOfBirth,
  primaryOwnerFingerprint,
}: {
  entries: RetirementEntryData[];
  onEntriesChange: (entries: RetirementEntryData[]) => void;
  basisSources?: GuidedIraBasisData;
  onBasisSourcesChange?: (value: GuidedIraBasisData | undefined) => void;
  filingStatus?: FilingStatus | null;
  taxYear?: number | null;
  primaryDateOfBirth?: string;
  primaryOwnerFingerprint?: string;
}) {
  const datedOwnerBirthDate = guidedDatedRetirementOwnerBirthDate(entries, filingStatus, taxYear, primaryDateOfBirth, !!basisSources);
  function updateEntry<K extends keyof RetirementEntryData>(
    index: number,
    field: K,
    value: RetirementEntryData[K],
  ) {
    const next = entries.map((entry, i) => {
      if (i !== index) return entry;
      const code1SourceChanged = entry.code1IraAgeSource !== undefined && code1IraSourceFields.includes(field) && entry[field] !== value;
      const edited = {
        ...entry, sourceFactsConfirmed: null, [field]: value,
        ...(code1SourceChanged ? { code1IraAgeSource: undefined } : {}),
        ...(field === "distributionCode" ? { requiresCodeConfirmation: false } : {}),
        ...(field === "isIraSepSimple" ? { requiresIraConfirmation: false } : {}),
        ...((field === "sourceTaxYear" || field === "distributionCode" || field === "isIraSepSimple") && entry[field] !== value
          ? { qualifiedLumpSumReporting: null } : {}),
      };
      const updated = invalidateEditedGuidedQcdSource(entry, invalidateEditedGuidedPensionCoverage(entry, edited));
      const sourceWorksheetChanged = (field === "code1IraFirstHomeSource" || field === "code1IraEducationSource" || field === "code3DisabilitySource")
        && (entry[field] !== undefined) !== (value !== undefined);
      const methodChanged = needsGuidedSimplifiedMethod(entry) !== needsGuidedSimplifiedMethod(updated);
      const codeChanged = needsGuidedSimplifiedMethod(updated) && entry.distributionCode !== updated.distributionCode;
      return methodChanged || codeChanged || code1SourceChanged || sourceWorksheetChanged || field === "code1IraAgeSource"
        ? { ...updated, additionalWorksheetRequired: null } : updated;
    });
    onEntriesChange(next);
  }

  function addEntry() {
    onEntriesChange([...entries, { ...emptyRetirementEntry }]);
  }

  function removeEntry(index: number) {
    if (entries.length <= 1) return;
    onEntriesChange(entries.filter((_, i) => i !== index));
  }

  return (
    <RetroShell title="Retirement Income" eyebrow="INCOME">
      <div className="guided-question">
        <p className="guided-prompt">Let&apos;s enter your retirement distributions.</p>
        <p className="guided-hint">
          Enter each 1099-R you received. This covers IRA withdrawals, 401(k) distributions,
          pensions, and annuities. You may also need actual basis, rollover or other source records to establish taxability.
        </p>

        <div className="guided-w2-stack">
          {entries.map((entry, index) => (
            <RetirementCard
              key={index}
              index={index}
              entry={entry}
              basisMode={!!basisSources && entry.isIraSepSimple === true}
              datedOwnerBirthDate={datedOwnerBirthDate}
              primaryOwnerFingerprint={primaryOwnerFingerprint}
              onUpdate={(field, value) => updateEntry(index, field, value)}
              onRemove={() => removeEntry(index)}
              removable={entries.length > 1}
            />
          ))}
        </div>

        <button
          type="button"
          className="utility-button"
          onClick={addEntry}
          style={{ marginTop: "12px" }}
          aria-label="Add another 1099-R retirement distribution form"
        >
          + Add another 1099-R
        </button>

        {onBasisSourcesChange && <IraBasisSourceFields data={basisSources} entries={entries} onChange={onBasisSourcesChange} />}

        <details className="guided-expand" style={{ marginTop: "16px" }}>
          <summary className="guided-expand-trigger">Learn more about 1099-R</summary>
          <div className="guided-expand-body">
            <p>
              Form 1099-R reports distributions from retirement plans, IRAs, pensions, and annuities.
              Box 1 shows the total distribution amount. A reported Box 2a does not establish that
              nondeductible basis, a rollover or another exclusion is absent. Confirm the actual
              taxable amount using the applicable source records and worksheets.
            </p>
            <p>
              The distribution code in Box 7 (2026 Box 7a) identifies the reported distribution.
              Code 1 may carry an additional tax. Code G identifies a direct rollover, but a
              rollover to a Roth account may be taxable. This ordinary route requires a confirmed
              nontaxable rollover; conversions need their actual source and basis worksheets.
            </p>
          </div>
        </details>
      </div>
    </RetroShell>
  );
}
