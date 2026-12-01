"use client";

import { useCallback, useEffect } from "react";
import { RetroShell } from "@/components/retro-shell";
import {
  type DependentEntryData,
  type DependentRelationship,
  type PersonalInfoData,
  type QualifyingSurvivingSpouseData,
  type SurvivingSpouseLiveBirthRecord,
  type UnlistedSurvivingSpouseChild,
  type UnlistedSurvivingSpouseChildIdentity,
  type UnlistedSurvivingSpouseCombinedExceptionChild,
  type UnlistedSurvivingSpouseGrossIncomeChild,
  type UnlistedSurvivingSpouseOtherwiseClaimableChild,
  type FilingStatus,
  dependentRelationshipOptions,
  emptyDependentEntry,
  emptyPersonalInfo,
  emptySpouseInfo,
  filingStatusOptions,
} from "@/lib/guided-interview-flow";
import { BooleanFact, TextFact } from "./fact-fields";
import { StandardDeductionSourceDetails } from "./standard-deduction-source-details";
import { EicClaimantSourceDetails } from "./eic-claimant-source-details";
import { EicSeparatedSpouseDetails } from "./eic-separated-spouse-details";
import { EicDisallowanceHistoryDetails } from "./eic-disallowance-history-details";
import { Form8862Details } from "./form-8862-details";
import { hasRecordedEicChild } from "@/lib/guided-eic-separated-spouse";
import { parseGuidedDependentCount } from "@/lib/guided-taxpayer-facts";
import { CurrencyField } from "./currency-field";

function DependentCard({
  index,
  entry,
  askSurvivingSpouseEligibility,
  onChange,
  onRemove,
}: {
  index: number;
  entry: DependentEntryData;
  askSurvivingSpouseEligibility: boolean;
  onChange: (updated: DependentEntryData) => void;
  onRemove: () => void;
}) {
  const adoption = entry.survivingSpouseAdoption;
  const lifetime = entry.survivingSpouseLifetime;
  const liveBirthRecord = lifetime?.liveBirthRecord;
  const asksForLiveBirthRecord = entry.ssn === "" && entry.dateOfBirth?.startsWith("2026-") && lifetime?.deathDate?.startsWith("2026-");
  function updateLiveBirthRecord(facts: Partial<SurvivingSpouseLiveBirthRecord>) {
    onChange({ ...entry, survivingSpouseLifetime: { ...lifetime, liveBirthRecord: { ...liveBirthRecord, ...facts } } });
  }
  const kidnapping = entry.survivingSpouseKidnapping;
  const needsLifetimeResidence = entry.dateOfBirth?.startsWith("2026-") || Boolean(lifetime?.deathDate);
  return (
    <div className="guided-card">
      <div className="guided-card-header">
        <h3 className="guided-card-title">Dependent {index + 1}</h3>
        <button
          type="button"
          className="guided-card-remove"
          onClick={onRemove}
          aria-label={`Remove dependent ${index + 1}`}
        >
          Remove
        </button>
      </div>

      <div className="guided-form-grid">
        <label className="guided-field">
          <span className="guided-field-label">First name</span>
          <input
            type="text"
            className="guided-input"
            value={entry.firstName}
            onChange={(e) => onChange({ ...entry, firstName: e.target.value })}
            placeholder="First name"
            aria-required="true"
          />
        </label>
        <label className="guided-field">
          <span className="guided-field-label">Last name</span>
          <input
            type="text"
            className="guided-input"
            value={entry.lastName}
            onChange={(e) => onChange({ ...entry, lastName: e.target.value })}
            placeholder="Last name"
            aria-required="true"
          />
        </label>
      </div>

      <label className="guided-field">
        <span className="guided-field-label">SSN</span>
        <input
          type="text"
          className="guided-input guided-input-narrow"
          value={entry.ssn}
          onChange={(e) => onChange({ ...entry, ssn: e.target.value })}
          placeholder="000-00-0000"
          inputMode="numeric"
          maxLength={11}
          autoComplete="off"
          aria-required="true"
        />
      </label>

      <div className="guided-form-grid">
        <label className="guided-field">
          <span className="guided-field-label">Date of birth</span>
          <input
            type="date"
            className="guided-input"
            value={entry.dateOfBirth}
            onChange={(e) => onChange({ ...entry, dateOfBirth: e.target.value })}
            aria-describedby={`dep-${index}-dob-hint`}
          />
          <span className="guided-field-hint" id={`dep-${index}-dob-hint`}>
            Used to determine child tax credit eligibility (under 17)
          </span>
        </label>
        <label className="guided-field">
          <span className="guided-field-label">Relationship</span>
          <select
            className="guided-input"
            value={entry.relationship}
            onChange={(e) => onChange({ ...entry, relationship: e.target.value as DependentRelationship })}
          >
            <option value="">Choose relationship</option>
            {dependentRelationshipOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
      </div>

      <label className="guided-field">
        <span className="guided-field-label">Months lived with you</span>
        <input
          type="number"
          className="guided-input guided-input-narrow"
          value={entry.monthsLivedWithYou}
          onChange={(e) => onChange({ ...entry, monthsLivedWithYou: e.target.value })}
          min="0"
          max="12"
          aria-required="true"
        />
      </label>

      {askSurvivingSpouseEligibility && (entry.relationship === "child" || entry.relationship === "stepchild") && <>
        {!needsLifetimeResidence && <BooleanFact label="Can you claim this child as a dependent, and was your home their main home all year, including qualifying temporary absences?"
          value={entry.confirmedSurvivingSpouseChild} onChange={(value) => onChange({ ...entry, confirmedSurvivingSpouseChild: value })} />}
        {!lifetime?.deathDate && entry.relationship === "child" && <details className="guided-expand">
          <summary className="guided-expand-trigger">Adoption or lawful placement during 2026</summary>
          <div className="guided-expand-body">
            <TextFact type="date" label="Date you legally adopted this child or they were lawfully placed with you for adoption"
              value={adoption?.eventDate ?? ""} onChange={(eventDate) => onChange({ ...entry, survivingSpouseAdoption: { ...adoption, eventDate } })} />
            {adoption?.eventDate && <BooleanFact label="Can you claim this child as a dependent, and was your main home their main home the entire time since that adoption or placement?"
              value={adoption.confirmed} onChange={(confirmed) => onChange({ ...entry, survivingSpouseAdoption: { ...adoption, confirmed } })} />}
          </div>
        </details>}
        <details className="guided-expand" open={needsLifetimeResidence || undefined}>
          <summary className="guided-expand-trigger">Child born or deceased during 2026</summary>
          <div className="guided-expand-body">
            <TextFact type="date" label="Date this child died in 2026, if applicable" value={lifetime?.deathDate ?? ""}
              onChange={(deathDate) => onChange({ ...entry, survivingSpouseLifetime: { ...lifetime, deathDate } })} />
            {needsLifetimeResidence && <BooleanFact label="Can you claim this child as a dependent, and was your home their main home for the entire time they were alive in 2026?"
              value={lifetime?.confirmed} onChange={(confirmed) => onChange({ ...entry, survivingSpouseLifetime: { ...lifetime, confirmed } })} />}
            {asksForLiveBirthRecord && <>
              <label className="guided-field">
                <span className="guided-field-label">Live-birth record available for this child</span>
                <select className="guided-input" value={liveBirthRecord?.recordType ?? ""} onChange={event =>
                  updateLiveBirthRecord({ recordType: event.target.value as SurvivingSpouseLiveBirthRecord["recordType"] })}>
                  <option value="">Select a record</option>
                  <option value="birth_certificate">Birth certificate</option>
                  <option value="death_certificate">Death certificate</option>
                  <option value="hospital_record">Hospital record</option>
                </select>
              </label>
              {liveBirthRecord?.recordType && <>
                <BooleanFact label="Was this child never assigned a Social Security number?"
                  value={liveBirthRecord.noSsnAssignedConfirmed} onChange={noSsnAssignedConfirmed => updateLiveBirthRecord({ noSsnAssignedConfirmed })} />
                <BooleanFact label="Does this record show the child was born alive?"
                  value={liveBirthRecord.showsLiveBirth} onChange={showsLiveBirth => updateLiveBirthRecord({ showsLiveBirth })} />
                <BooleanFact label="Do you have a copy of this record you can attach to the return?"
                  value={liveBirthRecord.copyAvailableForReturnAttachment}
                  onChange={copyAvailableForReturnAttachment => updateLiveBirthRecord({ copyAvailableForReturnAttachment })} />
              </>}
            </>}
          </div>
        </details>
        {!lifetime?.deathDate && <details className="guided-expand">
          <summary className="guided-expand-trigger">Residence if this child was kidnapped</summary>
          <div className="guided-expand-body">
            <TextFact type="date" label="Date this child was kidnapped" value={kidnapping?.kidnappedOn ?? ""}
              onChange={(kidnappedOn) => onChange({ ...entry, survivingSpouseKidnapping: { ...kidnapping, kidnappedOn } })} />
            {kidnapping?.kidnappedOn && <>
              <TextFact type="date" label="Date this child returned in 2026, if applicable" value={kidnapping.returnedOn ?? ""}
                onChange={returnedOn => onChange({ ...entry, survivingSpouseKidnapping: { ...kidnapping, returnedOn } })} />
              <BooleanFact label="Do law enforcement authorities presume someone outside your family and the child's family kidnapped the child?"
                value={kidnapping.nonfamilyPresumptionConfirmed}
                onChange={nonfamilyPresumptionConfirmed => onChange({ ...entry, survivingSpouseKidnapping: { ...kidnapping, nonfamilyPresumptionConfirmed } })} />
              <BooleanFact label="In the year of the kidnapping, did the child share your main home for more than half the time before the kidnapping?"
                value={kidnapping.priorMajorityResidenceConfirmed}
                onChange={priorMajorityResidenceConfirmed => onChange({ ...entry, survivingSpouseKidnapping: { ...kidnapping, priorMajorityResidenceConfirmed } })} />
              {kidnapping.returnedOn ? <BooleanFact label="After the date the child returned, did the child share your main home for more than half the rest of 2026?"
                value={kidnapping.postReturnMajorityResidenceConfirmed}
                onChange={postReturnMajorityResidenceConfirmed => onChange({ ...entry, survivingSpouseKidnapping: { ...kidnapping, postReturnMajorityResidenceConfirmed } })} />
                : <BooleanFact label="Was this child still missing at the end of 2026, with no determination of death?"
                  value={kidnapping.missingAtYearEndConfirmed}
                  onChange={missingAtYearEndConfirmed => onChange({ ...entry, survivingSpouseKidnapping: { ...kidnapping, missingAtYearEndConfirmed } })} />}
              <BooleanFact label="Could you have claimed this child and filed as a surviving spouse if they had not been kidnapped?"
                value={kidnapping.otherwiseEligibleConfirmed}
                onChange={otherwiseEligibleConfirmed => onChange({ ...entry, survivingSpouseKidnapping: { ...kidnapping, otherwiseEligibleConfirmed } })} />
            </>}
          </div>
        </details>}
      </>}

      <fieldset className="guided-fieldset">
        <legend className="guided-fieldset-legend">Credit eligibility</legend>
        {([ ["qualifiesForCTC", "Child tax credit (CTC)"], ["qualifiesForODC", "Other dependent credit (ODC)"], ["qualifiesForEIC", "Earned income credit (EIC)"] ] as const).map(([field, label]) => (
          <label className="guided-field" key={field}>
            <span className="guided-field-label">{label}</span>
            <select className="guided-input" value={entry[field] == null ? "" : String(entry[field])}
              onChange={(event) => onChange({ ...entry, [field]: event.target.value === "" ? null : event.target.value === "true" })} aria-required="true">
              <option value="">Needs review</option>
              <option value="true">Yes — requirements reviewed</option>
              <option value="false">No</option>
            </select>
          </label>
        ))}
        {entry.qualifiesForCTC && <BooleanFact label="Does this child meet the timely employment-valid SSN requirement (or documented born-and-died exception)?" value={entry.ctcSsnEligible} onChange={(value) => onChange({ ...entry, ctcSsnEligible: value })} />}
        {entry.qualifiesForODC && <BooleanFact label="Does this dependent meet the timely taxpayer ID requirement for ODC?" value={entry.odcTinEligible} onChange={(value) => onChange({ ...entry, odcTinEligible: value })} />}
      </fieldset>

      <details className="guided-expand">
        <summary className="guided-expand-trigger">Help with credit eligibility</summary>
        <div className="guided-expand-body">
          <p>Review the applicable year's requirements before answering. Age and residency alone do not establish eligibility. The child credit also has taxpayer and child identification requirements.</p>
          <p><a href="https://www.irs.gov/instructions/i1040s8" target="_blank" rel="noreferrer">IRS Schedule 8812 instructions</a> and <a href="https://www.irs.gov/credits-deductions/individuals/earned-income-tax-credit" target="_blank" rel="noreferrer">IRS earned income credit requirements</a>.</p>

        </div>
      </details>
    </div>
  );
}

function UnlistedSurvivingSpouseIdentityFields({ child, labels, onChange }: {
  child?: UnlistedSurvivingSpouseChildIdentity;
  labels: { firstName: string; lastName: string; relationship: string };
  onChange: (facts: Partial<UnlistedSurvivingSpouseChildIdentity>) => void;
}) {
  return <>
    <TextFact label={labels.firstName} value={child?.firstName ?? ""} onChange={firstName => onChange({ firstName })} />
    <TextFact label={labels.lastName} value={child?.lastName ?? ""} onChange={lastName => onChange({ lastName })} />
    <label className="guided-field">
      <span className="guided-field-label">{labels.relationship}</span>
      <select className="guided-input" value={child?.relationship ?? ""}
        onChange={event => onChange({ relationship: event.target.value as UnlistedSurvivingSpouseChildIdentity["relationship"] })}>
        <option value="">Choose relationship</option>
        <option value="child">Child, including an adopted child</option>
        <option value="stepchild">Stepchild</option>
      </select>
    </label>
  </>;
}

export function SectionPersonalInfo({
  data,
  filingStatus,
  taxYear,
  onDataChange,
}: {
  data: PersonalInfoData | undefined;
  filingStatus: FilingStatus | null;
  taxYear?: number | null;
  onDataChange: (data: PersonalInfoData) => void;
}) {
  const requireActualCount = taxYear === 2026;
  const current = data ?? (requireActualCount ? { ...emptyPersonalInfo, dependentCount: "" } : emptyPersonalInfo);
  const dependents = current.dependents ?? [];
  const savedCount = parseGuidedDependentCount(current.dependentCount);
  const depCount = requireActualCount ? dependents.length : savedCount ?? dependents.length;
  const needsZeroConfirmation = requireActualCount && savedCount === 0
    && dependents.length === 0 && (current.dependentCountConfirmedForYear !== taxYear || current.dependents === undefined);
  const claimsDependentCredit = dependents.some((entry) => entry.qualifiesForCTC || entry.qualifiesForODC);
  const askSurvivingSpouseEligibility = filingStatus === "qss" && taxYear === 2026;
  const survivingSpouseFacts = current.qualifyingSurvivingSpouse?.taxYear === taxYear ? current.qualifyingSurvivingSpouse : undefined;
  const unlistedJointChild = survivingSpouseFacts?.unlistedJointReturnChild;
  const unlistedGrossIncomeChild = survivingSpouseFacts?.unlistedGrossIncomeChild;
  const combinedExceptionChild = survivingSpouseFacts?.unlistedCombinedExceptionChild;
  const unlistedTaxpayerDependentChild = survivingSpouseFacts?.unlistedTaxpayerDependentChild;
  const survivingSpouseIsClaimable = current.standardDeductionFacts?.primaryCanBeClaimedAsDependent === true;

  function update(field: keyof PersonalInfoData, value: string) {
    onDataChange({ ...current, [field]: value });
  }

  function updateSurvivingSpouse(facts: Partial<QualifyingSurvivingSpouseData>) {
    if (!askSurvivingSpouseEligibility) return;
    onDataChange({ ...current, qualifyingSurvivingSpouse: { ...survivingSpouseFacts, ...facts, taxYear } });
  }

  function updateUnlistedJointChild(facts: Partial<UnlistedSurvivingSpouseChild>) {
    updateSurvivingSpouse({ unlistedJointReturnChild: { ...unlistedJointChild, ...facts } });
  }

  function updateUnlistedGrossIncomeChild(facts: Partial<UnlistedSurvivingSpouseGrossIncomeChild>) {
    updateSurvivingSpouse({ unlistedGrossIncomeChild: { ...unlistedGrossIncomeChild, ...facts } });
  }

  function updateCombinedExceptionChild(facts: Partial<UnlistedSurvivingSpouseCombinedExceptionChild>) {
    updateSurvivingSpouse({ unlistedCombinedExceptionChild: { ...combinedExceptionChild, ...facts } });
  }

  function updateUnlistedTaxpayerDependentChild(facts: Partial<UnlistedSurvivingSpouseOtherwiseClaimableChild>) {
    updateSurvivingSpouse({ unlistedTaxpayerDependentChild: { ...unlistedTaxpayerDependentChild, ...facts } });
  }

  // Sync dependents array length when dependentCount changes
  const syncDependents = useCallback((nextCount: number, currentDeps: DependentEntryData[]) => {
    if (nextCount <= 0) return [];
    if (nextCount === currentDeps.length) return currentDeps;
    if (nextCount < currentDeps.length) return currentDeps.slice(0, nextCount);
    const toAdd = nextCount - currentDeps.length;
    return [...currentDeps, ...Array.from({ length: toAdd }, () => ({ ...emptyDependentEntry }))];
  }, []);

  useEffect(() => {
    if (requireActualCount || savedCount === undefined) return;
    const synced = syncDependents(savedCount, dependents);
    if (synced.length !== dependents.length) {
      onDataChange({ ...current, dependents: synced });
    }
  }, [savedCount, requireActualCount]);

  function handleDependentCountChange(value: string) {
    const nextCount = requireActualCount ? parseGuidedDependentCount(value) : Number(value) || 0;
    onDataChange({
      ...current,
      dependentCount: value,
      dependents: nextCount === undefined ? dependents : syncDependents(nextCount, dependents),
      ...(requireActualCount ? { dependentCountConfirmedForYear: nextCount === 0 ? taxYear : undefined } : {}),
    });
  }

  function handleDependentChange(index: number, updated: DependentEntryData) {
    const next = [...dependents];
    next[index] = updated;
    onDataChange({ ...current, dependents: next });
  }

  function handleRemoveDependent(index: number) {
    const next = dependents.filter((_, i) => i !== index);
    const countWasUnknown = savedCount === undefined;
    onDataChange({
      ...current,
      dependentCount: countWasUnknown ? current.dependentCount : String(next.length),
      dependents: next,
      ...(requireActualCount ? { dependentCountConfirmedForYear: !countWasUnknown && next.length === 0 ? taxYear : undefined } : {}),
    });
  }

  const filingLabel = filingStatus
    ? filingStatusOptions.find((o) => o.value === filingStatus)?.label ?? filingStatus
    : "Not selected";

  return (
    <RetroShell title="About You" eyebrow="PERSONAL INFO">
      <div className="guided-question">
        <p className="guided-prompt">Let&apos;s start with the basics.</p>
        <p className="guided-hint">
          Your name and address as they&apos;ll appear on the return. We pre-filled your filing
          status from the earlier step.
        </p>

        <div className="guided-field-row">
          <span className="guided-field-label">Filing status</span>
          <span className="guided-field-badge">{filingLabel}</span>
        </div>

        <div className="guided-form-grid guided-form-grid-3">
          <label className="guided-field">
            <span className="guided-field-label">First name</span>
            <input
              type="text"
              className="guided-input"
              value={current.firstName}
              onChange={(e) => update("firstName", e.target.value)}
              placeholder="Jane"
              autoComplete="given-name"
              aria-required="true"
            />
          </label>
          <label className="guided-field">
            <span className="guided-field-label">Middle name or initial</span>
            <input
              type="text"
              className="guided-input"
              value={current.middleName ?? ""}
              onChange={(e) => update("middleName", e.target.value)}
              placeholder="Taylor or T"
              autoComplete="additional-name"
            />
          </label>
          <label className="guided-field">
            <span className="guided-field-label">Last name</span>
            <input
              type="text"
              className="guided-input"
              value={current.lastName}
              onChange={(e) => update("lastName", e.target.value)}
              placeholder="Doe"
              autoComplete="family-name"
              aria-required="true"
            />
          </label>
        </div>

        <label className="guided-field">
          <span className="guided-field-label">Social Security number</span>
          <input
            type="text"
            className="guided-input guided-input-narrow"
            value={current.ssn}
            onChange={(e) => update("ssn", e.target.value)}
            placeholder="000-00-0000"
            inputMode="numeric"
            maxLength={11}
            autoComplete="off"
            aria-required="true"
            aria-describedby="ssn-hint"
          />
          <span className="guided-field-hint" id="ssn-hint">Your taxpayer ID is sensitive. Review downloads omit it; complete filing exports are not yet available.</span>
        </label>

        <fieldset className="guided-fieldset"><legend className="guided-fieldset-legend">Your credit identification requirements</legend>
          <BooleanFact label="Was your employment-valid SSN issued by the return due date, including extensions?" value={current.employmentValidSsnIssuedByDueDate} onChange={(value) => onDataChange({ ...current, employmentValidSsnIssuedByDueDate: value })} />
          {claimsDependentCredit && <BooleanFact label="Was your SSN or ITIN issued by the return due date, including extensions?" value={current.tinIssuedByDueDate} onChange={(value) => onDataChange({ ...current, tinIssuedByDueDate: value })} />}
          <p className="guided-hint">Review the actual identification requirements and issuance date. A timely employment-valid SSN establishes the timely taxpayer ID requirement.</p>
        </fieldset>

        <div className="guided-form-grid">
          <label className="guided-field"><span className="guided-field-label">Your date of birth</span>
            <input type="date" className="guided-input" value={current.dateOfBirth ?? ""} onChange={(event) => update("dateOfBirth", event.target.value)} aria-required="true" autoComplete="bday" />
          </label>
          <label className="guided-field"><span className="guided-field-label">Months of U.S. residency</span>
            <input type="number" min="0" max="12" className="guided-input" value={current.usResidencyMonths ?? ""} onChange={(event) => update("usResidencyMonths", event.target.value)} aria-required="true" />
          </label>
          <label className="guided-field"><span className="guided-field-label">State residency</span>
            <select className="guided-input" value={current.stateResidency ?? ""} onChange={(event) => onDataChange({ ...current, stateResidency: (event.target.value || null) as PersonalInfoData["stateResidency"] })} aria-required="true">
              <option value="">Choose residency</option><option value="full-year">Full-year resident</option><option value="part-year">Part-year resident</option><option value="nonresident">Nonresident</option>
            </select>
          </label>
        </div>
        {(filingStatus === "mfj" || filingStatus === "mfs") && (
          <fieldset className="guided-fieldset">
            <legend className="guided-fieldset-legend">Spouse details</legend>
            {([ ["firstName", "Spouse first name", "text"], ["lastName", "Spouse last name", "text"], ["ssn", "Spouse taxpayer ID", "text"], ["dateOfBirth", "Spouse date of birth", "date"], ["usResidencyMonths", "Spouse months of U.S. residency", "number"] ] as const).map(([field, label, type]) => (
              <label className="guided-field" key={field}><span className="guided-field-label">{label}</span>
                <input type={type} className="guided-input" value={current.spouse?.[field] ?? ""} min={type === "number" ? 0 : undefined} max={type === "number" ? 12 : undefined} aria-required="true"
                  onChange={(event) => onDataChange({ ...current, spouse: { ...(current.spouse ?? emptySpouseInfo), [field]: event.target.value } })} />
              </label>
            ))}
              <BooleanFact label="Was your spouse's employment-valid SSN issued by the return due date, including extensions?" value={current.spouse?.employmentValidSsnIssuedByDueDate} onChange={(value) => onDataChange({ ...current, spouse: { ...(current.spouse ?? emptySpouseInfo), employmentValidSsnIssuedByDueDate: value } })} />
              {claimsDependentCredit && <BooleanFact label="Was your spouse's SSN or ITIN issued by the return due date, including extensions?" value={current.spouse?.tinIssuedByDueDate} onChange={(value) => onDataChange({ ...current, spouse: { ...(current.spouse ?? emptySpouseInfo), tinIssuedByDueDate: value } })} />}
            <label className="guided-field"><span className="guided-field-label">Did you live with your spouse at any time during the year?</span>
              <select className="guided-input" value={current.livedWithSpouseAtAnyTimeDuringYear == null ? "" : String(current.livedWithSpouseAtAnyTimeDuringYear)} onChange={(event) => onDataChange({ ...current, livedWithSpouseAtAnyTimeDuringYear: event.target.value === "" ? undefined : event.target.value === "true" })} aria-required="true">
                <option value="">Choose an answer</option><option value="true">Yes</option><option value="false">No</option>
              </select>
            </label>
          </fieldset>
        )}

        <label className="guided-field">
          <span className="guided-field-label">Address line 1</span>
          <input
            type="text"
            className="guided-input"
            value={current.addressLine1}
            onChange={(e) => update("addressLine1", e.target.value)}
            placeholder="123 Main St"
            autoComplete="address-line1"
            aria-required="true"
          />
        </label>

        <label className="guided-field">
          <span className="guided-field-label">Address line 2 (optional)</span>
          <input
            type="text"
            className="guided-input"
            value={current.addressLine2}
            onChange={(e) => update("addressLine2", e.target.value)}
            placeholder="Apt 4B"
            autoComplete="address-line2"
          />
        </label>

        <div className="guided-form-grid guided-form-grid-3">
          <label className="guided-field">
            <span className="guided-field-label">City</span>
            <input
              type="text"
              className="guided-input"
              value={current.city}
              onChange={(e) => update("city", e.target.value)}
              placeholder="Springfield"
              autoComplete="address-level2"
              aria-required="true"
            />
          </label>
          <label className="guided-field">
            <span className="guided-field-label">State</span>
            <input
              type="text"
              className="guided-input"
              value={current.state}
              onChange={(e) => update("state", e.target.value)}
              placeholder="IL"
              maxLength={2}
              autoComplete="address-level1"
              aria-required="true"
            />
          </label>
          <label className="guided-field">
            <span className="guided-field-label">ZIP</span>
            <input
              type="text"
              className="guided-input"
              value={current.zip}
              onChange={(e) => update("zip", e.target.value)}
              placeholder="62704"
              inputMode="numeric"
              maxLength={10}
              autoComplete="postal-code"
              aria-required="true"
            />
          </label>
        </div>

        <label className="guided-field">
          <span className="guided-field-label">Number of dependents</span>
          <input
            type="number"
            className="guided-input guided-input-narrow"
            value={current.dependentCount ?? ""}
            onChange={(e) => handleDependentCountChange(e.target.value)}
            min="0"
            max="20"
            aria-required={requireActualCount || undefined}
            aria-describedby="dependent-count-hint"
          />
          <span className="guided-field-hint" id="dependent-count-hint">
            {requireActualCount && "Enter zero if you will claim no dependents. "}
            Enter details and review eligibility for each dependent. A count alone does not establish a credit.
          </span>
        </label>
        {needsZeroConfirmation && (
          <button type="button" className="utility-button" onClick={() => handleDependentCountChange(current.dependentCount)}>
            Confirm no dependents for 2026
          </button>
        )}

        {depCount > 0 && (
          <div className="guided-w2-stack">
            <h3 className="guided-section-subheading">
              Tell us about your {depCount === 1 ? "dependent" : `${depCount} dependents`}
            </h3>
            <p className="guided-hint">
              We need a few details for each dependent to calculate credits accurately.
              Eligibility must be confirmed separately for each credit.
            </p>
            {dependents.map((dep, i) => (
              <DependentCard
                key={i}
                index={i}
                entry={dep}
                askSurvivingSpouseEligibility={askSurvivingSpouseEligibility}
                onChange={(updated) => handleDependentChange(i, updated)}
                onRemove={() => handleRemoveDependent(i)}
              />
            ))}
          </div>
        )}
        {askSurvivingSpouseEligibility && <fieldset className="guided-fieldset">
          <legend className="guided-fieldset-legend">Qualifying surviving spouse eligibility</legend>
          <TextFact type="date" label="Date your spouse died" value={survivingSpouseFacts?.spouseDeathDate ?? ""}
            onChange={(spouseDeathDate) => updateSurvivingSpouse({ spouseDeathDate })} />
          <BooleanFact label="Were you eligible to file a joint return for the year your spouse died?"
            value={survivingSpouseFacts?.jointReturnEligibleInDeathYear} onChange={(jointReturnEligibleInDeathYear) => updateSurvivingSpouse({ jointReturnEligibleInDeathYear })} />
          <BooleanFact label="Did you remarry by the end of 2026?"
            value={survivingSpouseFacts?.remarriedByYearEnd} onChange={(remarriedByYearEnd) => updateSurvivingSpouse({ remarriedByYearEnd })} />
          <details className="guided-expand">
            <summary className="guided-expand-trigger">Unlisted child who filed jointly</summary>
            <div className="guided-expand-body">
              <UnlistedSurvivingSpouseIdentityFields child={unlistedJointChild} onChange={updateUnlistedJointChild} labels={{
                firstName: "Unlisted child's first name", lastName: "Unlisted child's last name", relationship: "Unlisted child's relationship to you",
              }} />
              <BooleanFact label="Was your home this child's main home all year, including qualifying temporary absences?"
                value={unlistedJointChild?.principalHomeAllYear} onChange={principalHomeAllYear => updateUnlistedJointChild({ principalHomeAllYear })} />
              <BooleanFact label="Did this child file a joint return with their spouse for 2026?"
                value={unlistedJointChild?.filedJointly} onChange={filedJointly => updateUnlistedJointChild({ filedJointly })} />
              {unlistedJointChild?.filedJointly === true && <BooleanFact label="Was that joint return filed only to recover withheld income tax or estimated payments?"
                value={unlistedJointChild.refundOnly} onChange={refundOnly => updateUnlistedJointChild({ refundOnly })} />}
              <BooleanFact label={survivingSpouseIsClaimable
                ? "Could you claim this child if they had filed separately and nobody could claim you as a dependent?"
                : "Could you claim this child as a dependent if they had filed separately?"}
                value={survivingSpouseIsClaimable ? unlistedJointChild?.confirmedForDependentTaxpayer : unlistedJointChild?.otherwiseClaimable}
                onChange={otherwiseClaimable => updateUnlistedJointChild({
                  otherwiseClaimable,
                  ...(survivingSpouseIsClaimable ? { confirmedForDependentTaxpayer: otherwiseClaimable } : {}),
                })} />
            </div>
          </details>
          <details className="guided-expand">
            <summary className="guided-expand-trigger">Unlisted child whose gross income was too high</summary>
            <div className="guided-expand-body">
              <UnlistedSurvivingSpouseIdentityFields child={unlistedGrossIncomeChild} onChange={updateUnlistedGrossIncomeChild} labels={{
                firstName: "First name of child with gross income", lastName: "Last name of child with gross income", relationship: "Relationship of child with gross income",
              }} />
              <CurrencyField label="Child's 2026 gross income for the qualifying relative test"
                hint="Use the gross income rules in IRS Publication 501. Apply its sheltered workshop exception if eligible. Enter the amount before rounding to whole dollars."
                value={unlistedGrossIncomeChild?.grossIncome ?? ""}
                onChange={grossIncome => updateUnlistedGrossIncomeChild({ grossIncome })} />
              <BooleanFact label="Was this child's main home your home throughout 2026, including qualifying temporary absences?"
                value={unlistedGrossIncomeChild?.principalHomeAllYear}
                onChange={principalHomeAllYear => updateUnlistedGrossIncomeChild({ principalHomeAllYear })} />
              <BooleanFact label={survivingSpouseIsClaimable
                ? "Apart from the child's gross income and your dependent status, could you claim this child as a qualifying relative?"
                : "Apart from gross income, did this child meet all the qualifying relative tests?"}
                describedBy="qss-gross-income-relative-tests"
                value={survivingSpouseIsClaimable ? unlistedGrossIncomeChild?.confirmedForDependentTaxpayer : unlistedGrossIncomeChild?.meetsOtherQualifyingRelativeTests}
                onChange={meetsOtherQualifyingRelativeTests => updateUnlistedGrossIncomeChild({
                  meetsOtherQualifyingRelativeTests,
                  ...(survivingSpouseIsClaimable ? { confirmedForDependentTaxpayer: meetsOtherQualifyingRelativeTests } : {}),
                })} />
              <p className="guided-hint" id="qss-gross-income-relative-tests">Check the support, joint return, and citizenship or residency rules in IRS Publication 501. Also check whether the child counts as your qualifying child or anyone else’s.</p>
            </div>
          </details>
          {survivingSpouseIsClaimable && <details className="guided-expand">
            <summary className="guided-expand-trigger">Unlisted child if someone can claim you</summary>
            <div className="guided-expand-body">
              <UnlistedSurvivingSpouseIdentityFields child={unlistedTaxpayerDependentChild} onChange={updateUnlistedTaxpayerDependentChild} labels={{
                firstName: "First name of child you could otherwise claim", lastName: "Last name of child you could otherwise claim", relationship: "Relationship of child you could otherwise claim",
              }} />
              <BooleanFact label="Was your home this child's main home throughout 2026, including qualifying temporary absences?"
                value={unlistedTaxpayerDependentChild?.principalHomeAllYear}
                onChange={principalHomeAllYear => updateUnlistedTaxpayerDependentChild({ principalHomeAllYear })} />
              <BooleanFact label="Could you claim this child if nobody could claim you as a dependent?"
                value={unlistedTaxpayerDependentChild?.otherwiseClaimable}
                onChange={otherwiseClaimable => updateUnlistedTaxpayerDependentChild({ otherwiseClaimable })} />
            </div>
          </details>}
          <details className="guided-expand">
            <summary className="guided-expand-trigger">Unlisted child who filed jointly and had at least $5,300 in gross income</summary>
            <div className="guided-expand-body">
              <UnlistedSurvivingSpouseIdentityFields child={combinedExceptionChild} onChange={updateCombinedExceptionChild} labels={{
                firstName: "First name of child with both exceptions", lastName: "Last name of child with both exceptions", relationship: "Relationship of child with both exceptions",
              }} />
              <CurrencyField label="2026 gross income of the child with both exceptions"
                hint="Use the gross income rules in IRS Publication 501. Apply its sheltered workshop exception if eligible."
                value={combinedExceptionChild?.grossIncome ?? ""} onChange={grossIncome => updateCombinedExceptionChild({ grossIncome })} />
              <BooleanFact label="Did the child with both exceptions file jointly with their spouse for 2026?"
                value={combinedExceptionChild?.filedJointly} onChange={filedJointly => updateCombinedExceptionChild({ filedJointly })} />
              {combinedExceptionChild?.filedJointly === true && <BooleanFact
                label="Was this child's joint return filed only to recover withholding or estimated payments?"
                value={combinedExceptionChild.refundOnly} onChange={refundOnly => updateCombinedExceptionChild({ refundOnly })} />}
              <BooleanFact label="Was your home the main home of the child with both exceptions throughout 2026?"
                describedBy="qss-combined-residence" value={combinedExceptionChild?.principalHomeAllYear}
                onChange={principalHomeAllYear => updateCombinedExceptionChild({ principalHomeAllYear })} />
              <p className="guided-hint" id="qss-combined-residence">Include qualifying temporary absences.</p>
              <BooleanFact
                label="Apart from the exceptions above, did this child meet all the dependent tests for a qualifying relative?"
                describedBy="qss-combined-relative" value={combinedExceptionChild?.meetsOtherQualifyingRelativeTests}
                onChange={meetsOtherQualifyingRelativeTests => updateCombinedExceptionChild({ meetsOtherQualifyingRelativeTests })} />
              <p className="guided-hint" id="qss-combined-relative">Check support and citizenship or residency. The child cannot be anyone's qualifying child.</p>
            </div>
          </details>
          <CurrencyField required label="Total eligible costs of keeping up your home in 2026" value={survivingSpouseFacts?.totalHomeCosts ?? ""}
            onChange={(totalHomeCosts) => updateSurvivingSpouse({ totalHomeCosts })} />
          <CurrencyField required label="Eligible home costs you paid in 2026" value={survivingSpouseFacts?.homeCostsPaidByTaxpayer ?? ""}
            onChange={(homeCostsPaidByTaxpayer) => updateSurvivingSpouse({ homeCostsPaidByTaxpayer })} />
          <p className="guided-hint"><a href="https://www.irs.gov/publications/p501" target="_blank" rel="noreferrer">IRS Publication 501</a> explains which costs to include and which temporary absences count. Include a qualifying temporary absence when entering months lived together.</p>
        </fieldset>}
        <StandardDeductionSourceDetails data={current.standardDeductionFacts} filingStatus={filingStatus} taxYear={taxYear} personal={current} onChange={standardDeductionFacts => onDataChange({ ...current, standardDeductionFacts })} />
        <EicClaimantSourceDetails data={current.eicClaimantEligibility} filingStatus={filingStatus} childless={!hasRecordedEicChild(current, filingStatus)} primaryDependent={current.standardDeductionFacts?.primaryCanBeClaimedAsDependent} spouseDependent={current.standardDeductionFacts?.spouseCanBeClaimedAsDependent} onChange={eicClaimantEligibility => onDataChange({ ...current, eicClaimantEligibility })} />
        <EicSeparatedSpouseDetails personal={current} filingStatus={filingStatus} onChange={eicSeparatedSpouseSources => onDataChange({ ...current, eicSeparatedSpouseSources })} />
        <EicDisallowanceHistoryDetails personal={current} filingStatus={filingStatus} onChange={eicDisallowanceHistory => onDataChange({ ...current, eicDisallowanceHistory })} />
        <Form8862Details personal={current} filingStatus={filingStatus} onChange={eicRecertificationSources => onDataChange({ ...current, eicRecertificationSources })} />
        {claimsDependentCredit && <fieldset className="guided-fieldset"><legend className="guided-fieldset-legend">Dependent credit worksheet</legend>
          {dependents.some((entry) => entry.qualifiesForCTC) && <BooleanFact label="Were you a bona fide resident of Puerto Rico during the tax year?" value={current.childTaxCredit?.bonaFidePuertoRicoResident} onChange={(value) => onDataChange({ ...current, childTaxCredit: { ...current.childTaxCredit, bonaFidePuertoRicoResident: value } })} />}
          <CurrencyField label="Puerto Rico income excluded from federal income" hint="Schedule 8812 line 2a. Enter the actual exclusion, including zero." value={current.childTaxCredit?.puertoRicoExcludedIncome ?? ""} onChange={(value) => onDataChange({ ...current, childTaxCredit: { ...current.childTaxCredit, puertoRicoExcludedIncome: value } })} />
          <CurrencyField label="American Samoa income excluded on Form 4563" hint="Schedule 8812 line 2c. Enter the actual exclusion, including zero." value={current.childTaxCredit?.form4563ExcludedIncome ?? ""} onChange={(value) => onDataChange({ ...current, childTaxCredit: { ...current.childTaxCredit, form4563ExcludedIncome: value } })} />
          {current.childTaxCredit?.possessionIncomeExclusion && <CurrencyField label="Saved combined possession exclusion to reconcile" hint="Correct or clear this saved total using your records; the separate amounts must reconcile." value={current.childTaxCredit.possessionIncomeExclusion} onChange={(value) => onDataChange({ ...current, childTaxCredit: { ...current.childTaxCredit, possessionIncomeExclusion: value } })} />}
          {current.childTaxCredit?.nonTaxableCombatPayElection !== undefined && <CurrencyField label="Saved nontaxable combat pay to reconcile" hint="Enter actual Code Q amounts in W-2 income. Correct or clear this previously saved amount." value={current.childTaxCredit.nonTaxableCombatPayElection} onChange={(value) => onDataChange({ ...current, childTaxCredit: { ...current.childTaxCredit, nonTaxableCombatPayElection: value } })} />}
        </fieldset>}
      </div>
    </RetroShell>
  );
}
