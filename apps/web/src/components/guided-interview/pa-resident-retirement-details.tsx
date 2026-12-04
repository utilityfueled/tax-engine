"use client";
import { useState } from "react";
import type { TaxYearInput } from "@/models/inputs";
import type { PARetirementSources } from "@/models/pa-retirement-sources";
import type { PAResidencySources } from "@/models/pa-residency";
import { confirmPAResidentPension, paPensionQuestions, readBoundPAPensionWithholding, readPAResidentPensionWithholding,
  startPAResidentPension } from "@/lib/guided-pa-resident-pension";
import { calculatePAResidencySources } from "@/engine/state/pa-residency-sources";
import { calculatePARetirementSources } from "@/engine/state/pa-retirement-sources";
import { d } from "@/utils/decimal";
import { BooleanFact, TextFact } from "./fact-fields";

function hasConfirmedExcludedRetirement(input: TaxYearInput, data: PAResidencySources) {
  if (data.sourceFactsConfirmed !== true) return false;
  try {
    const result = calculatePAResidencySources(input, data);
    return result.totalOrdinaryPATaxableIncome.isZero() && result.retirementSources?.paWithholding.isZero() === true;
  } catch {
    return false;
  }
}

export function PAResidentRetirementDetails({ input, data, update }: {
  input: TaxYearInput | null; data: PAResidencySources; update: (patch: Partial<PAResidencySources>) => void;
}) {
  const [message, setMessage] = useState("");
  if (input?.taxpayer.taxYear !== 2025 || input.taxpayer.filingStatus !== "single" || data.residency.status !== "resident" ||
      input.formRRB1099?.length) return null;
  const [benefit] = input.formSSA1099 ?? [];
  const [original] = input.form1099R ?? [];
  const onePension = input.form1099R?.length === 1 && original?.distributionCode === "7" && original.iraSepSimple === false;
  const pensionAndSocialSecurity = input.w2s.length === 0 && onePension && input.formSSA1099?.length === 1;
  if (input.w2s.length !== 1 && !pensionAndSocialSecurity) return null;
  const socialSecurity = benefit && input.formSSA1099?.length === 1 &&
      (!input.form1099R?.length || pensionAndSocialSecurity) && <fieldset><legend>Social Security retirement benefit</legend>
      <p>{benefit.recipient} · SSA-1099 Box 5 ${benefit.netBenefits}. Pennsylvania excludes this retirement benefit from income.</p>
      <BooleanFact label="This is my only SSA-1099. It reports my own U.S. Social Security retirement benefits for 2025 only, with no earlier-year payment or other benefit."
        value={data.socialSecurityRetirement?.ownCurrentYearRetirementBenefitConfirmed}
        onChange={answer => update({ socialSecurityRetirement: { ownCurrentYearRetirementBenefitConfirmed: answer } })} />
    </fieldset>;
  if (!onePension || (input.formSSA1099?.length && !pensionAndSocialSecurity)) return socialSecurity || null;
  const paWithholding = readPAResidentPensionWithholding(input);
  if (paWithholding === undefined) return pensionAndSocialSecurity ? <>{socialSecurity}
    {original.state === "PA" && [original.stateWithheld, original.stateTaxWithheld].some(value => d(value).gt(0))
      ? <p>Confirm with the payer that the Pennsylvania withholding shown in Form 1099-R Box 14 was actually paid and has not been returned to you.
          Claim that amount on PA-40 line 13 when filing for a refund. Attach a copy of Form 1099-R to a paper return.
          If the payer reported an incorrect amount, ask for a corrected statement.</p>
      : <p>Reconcile the state or local amounts on Form 1099-R before deciding whether to file a Pennsylvania return.</p>}
  </> : null;
  const source = data.retirementSources ?? startPAResidentPension(input);
  if (source.statements.length !== 1) return null;
  const [row] = source.statements;
  const withholding = paWithholding ? readBoundPAPensionWithholding(input, row, paWithholding) : null;
  function change(patch: Partial<typeof row>) {
    setMessage("");
    update({ retirementSources: { ...source, sourceFactsConfirmed: null, statements: [{ ...row, ...patch, sourceFactsConfirmed: null }] } });
  }
  function confirmWithholding(patch: Partial<typeof row.withholding>) {
    if (withholding) change({ original: structuredClone(original), withholding: { ...withholding, ...patch } });
  }
  return <>{socialSecurity}<fieldset><legend>Former employer pension qualification</legend>
    <p>{original.payer} · Account {original.accountReference} · 1099-R gross distribution ${original.grossDistribution}</p>
    {pensionAndSocialSecurity && <p>Pennsylvania excludes your employer pension if you retired after meeting the eligible plan’s requirements.
      If the plan does not qualify, review the distribution for Pennsylvania tax before deciding whether to file.</p>}
    <PAPensionQualificationFields row={row} change={change} year={2025} hasPennsylvaniaWithholding={!!withholding} />
    {withholding && <>
      <p>1099-R Box 14 shows ${paWithholding} for Pennsylvania. PA-40 line 13 uses the actual withholding. Attach a copy of the 1099-R to a paper return.</p>
      <TextFact label="Payer record showing Pennsylvania withholding was paid" value={withholding.sourceReference}
        onChange={sourceReference => confirmWithholding({ sourceReference })} />
      <BooleanFact label="The payer confirmed the full Box 14 amount was actually withheld for Pennsylvania."
        value={withholding.actuallyWithheldConfirmed} onChange={actuallyWithheldConfirmed => confirmWithholding({ actuallyWithheldConfirmed })} />
      <BooleanFact label="None of this withholding was refunded, transferred or credited elsewhere."
        value={withholding.notRefundedTransferredOrCreditedElsewhereConfirmed}
        onChange={notRefundedTransferredOrCreditedElsewhereConfirmed => confirmWithholding({ notRefundedTransferredOrCreditedElsewhereConfirmed })} />
    </>}
    <button type="button" onClick={() => {
      try {
        const retirementSources = confirmPAResidentPension(input, source);
        calculatePARetirementSources(input, retirementSources, { status: "resident" });
        update({ retirementSources }); setMessage("Pension records confirmed. Confirm your Pennsylvania source records below.");
      } catch (error) { setMessage(error instanceof Error ? error.message : "Check the pension records."); }
    }}>Confirm my Pennsylvania pension records</button>
    <p role="status">{message || (source.sourceFactsConfirmed ? "Pension records confirmed." : "")}</p>
  </fieldset>
    {pensionAndSocialSecurity && hasConfirmedExcludedRetirement(input, data) &&
      <p role="status">Pennsylvania excludes your confirmed pension and Social Security benefits from taxable income.
        If you had no other Pennsylvania taxable income, no loss, and no Pennsylvania tax payment to recover, no 2025 Pennsylvania income tax return is required.</p>}
  </>;
}

type PensionRow = PARetirementSources['statements'][number];

export function PAPensionQualificationFields({ row, change, year, hasPennsylvaniaWithholding = false }: {
  row: PensionRow; change: (patch: Partial<PensionRow>) => void; year: 2025 | 2026; hasPennsylvaniaWithholding?: boolean;
}) {
  const q = row.qualification;
  function qualification(patch: Partial<typeof q>) { change({ qualification: { ...q, ...patch } }); }
  return <>
    <TextFact label="1099-R statement reference" value={row.sourceReference} onChange={sourceReference => change({ sourceReference })} />
    <label>Employer plan type <select value={q.planType} onChange={e => qualification({ planType: e.target.value as typeof q.planType })}>
      <option value="">Choose from the plan</option><option value="employer_401a_defined_benefit">Qualified defined benefit plan</option>
      <option value="employer_401a_defined_contribution">Qualified defined contribution plan</option></select></label>
    <TextFact label="Written plan document reference" value={q.planSource.sourceReference} onChange={sourceReference => qualification({ planSource: { sourceReference } })} />
    <TextFact label="Plan administrator contribution history reference" value={q.administrator.sourceReference} onChange={sourceReference => qualification({ administrator: { sourceReference } })} />
    <TextFact label="Former sponsoring employer name" value={q.formerEmployer.name} onChange={name => qualification({ formerEmployer: { ...q.formerEmployer, name } })} />
    <TextFact label="Former sponsoring employer EIN" value={q.formerEmployer.ein} onChange={ein => qualification({ formerEmployer: { ...q.formerEmployer, ein } })} />
    <TextFact label="Retirement or separation record reference" value={q.formerEmployer.sourceReference} onChange={sourceReference => qualification({ formerEmployer: { ...q.formerEmployer, sourceReference } })} />
    <label>Plan retirement age <input type="number" min="1" max="120" step="1" value={q.normalRetirementAge ?? ""}
      onChange={e => qualification({ normalRetirementAge: e.target.value === "" ? null : Number(e.target.value) })} /></label>
    <TextFact label="Date you retired from the plan sponsor" type="date" value={q.actualRetirementDate} onChange={actualRetirementDate => qualification({ actualRetirementDate })} />
    <TextFact label={`Date of your first pension payment in ${year}`} type="date" value={q.distributionDate} onChange={distributionDate => qualification({ distributionDate })} />
    <TextFact label="Total Pennsylvania employee contributions" value={q.paEmployeeContributions} onChange={paEmployeeContributions => qualification({ paEmployeeContributions })} />
    <TextFact label="Previously recovered contributions" value={q.priorRecoveredContributions} onChange={priorRecoveredContributions => qualification({ priorRecoveredContributions })} />
    {paPensionQuestions.map(({ label, keys }) => <BooleanFact key={keys[0]}
      label={hasPennsylvaniaWithholding && keys[0] === "allOriginalBoxesKnownConfirmed" ? "I checked every box against my current, uncorrected 1099-R. It shows only the Pennsylvania state entry and no local entry." : label}
      value={keys.every(k => q[k] === q[keys[0]]) ? q[keys[0]] : null}
      onChange={answer => qualification(Object.fromEntries(keys.map(key => [key, answer])))} />)}
  </>;
}
