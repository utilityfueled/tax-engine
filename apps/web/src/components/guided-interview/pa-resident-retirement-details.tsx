"use client";
import { useState } from "react";
import type { TaxYearInput } from "@/models/inputs";
import type { PAResidencySources } from "@/models/pa-residency";
import { confirmPAResidentPension, paPensionQuestions, startPAResidentPension } from "@/lib/guided-pa-resident-pension";
import { calculatePARetirementSources } from "@/engine/state/pa-retirement-sources";
import { BooleanFact, TextFact } from "./fact-fields";

export function PAResidentRetirementDetails({ input, data, update }: {
  input: TaxYearInput | null; data: PAResidencySources; update: (patch: Partial<PAResidencySources>) => void;
}) {
  const [message, setMessage] = useState("");
  if (input?.taxpayer.taxYear !== 2025 || input.taxpayer.filingStatus !== "single" || data.residency.status !== "resident" || input.w2s.length !== 1) return null;
  if (input.formSSA1099?.length === 1 && !input.form1099R?.length && !input.formRRB1099?.length) {
    const [benefit] = input.formSSA1099;
    return <fieldset><legend>Social Security retirement benefit</legend>
      <p>{benefit.recipient} · SSA-1099 Box 5 ${benefit.netBenefits}. Pennsylvania excludes this retirement benefit from income.</p>
      <BooleanFact label="This is my only SSA-1099. It reports my own U.S. Social Security retirement benefits for 2025 only, with no earlier-year payment or other benefit."
        value={data.socialSecurityRetirement?.ownCurrentYearRetirementBenefitConfirmed}
        onChange={answer => update({ socialSecurityRetirement: { ownCurrentYearRetirementBenefitConfirmed: answer } })} />
    </fieldset>;
  }
  const original = input.form1099R?.[0];
  if (!original || input.form1099R?.length !== 1 || input.formSSA1099?.length || input.formRRB1099?.length ||
      original.distributionCode !== "7" || original.iraSepSimple !== false || original.state) return null;
  const source = data.retirementSources ?? startPAResidentPension(input);
  if (source.statements.length !== 1) return null;
  const [row] = source.statements, q = row.qualification;
  function change(patch: Partial<typeof row>) {
    setMessage("");
    update({ retirementSources: { ...source, sourceFactsConfirmed: null, statements: [{ ...row, ...patch, sourceFactsConfirmed: null }] } });
  }
  function qualification(patch: Partial<typeof q>) { change({ qualification: { ...q, ...patch } }); }
  return <fieldset><legend>Former employer pension qualification</legend>
    <p>{original.payer} · Account {original.accountReference} · 1099-R gross distribution ${original.grossDistribution}</p>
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
    <TextFact label="Date of your first pension payment in 2025" type="date" value={q.distributionDate} onChange={distributionDate => qualification({ distributionDate })} />
    <TextFact label="Total Pennsylvania employee contributions" value={q.paEmployeeContributions} onChange={paEmployeeContributions => qualification({ paEmployeeContributions })} />
    <TextFact label="Previously recovered contributions" value={q.priorRecoveredContributions} onChange={priorRecoveredContributions => qualification({ priorRecoveredContributions })} />
    {paPensionQuestions.map(({ label, keys }) => <BooleanFact key={keys[0]} label={label} value={keys.every(k => q[k] === q[keys[0]]) ? q[keys[0]] : null}
      onChange={answer => qualification(Object.fromEntries(keys.map(key => [key, answer])))} />)}
    <button type="button" onClick={() => {
      try {
        const retirementSources = confirmPAResidentPension(input, source);
        calculatePARetirementSources(input, retirementSources, { status: "resident" });
        update({ retirementSources }); setMessage("Pension records confirmed. Confirm your Pennsylvania source records below.");
      } catch (error) { setMessage(error instanceof Error ? error.message : "Check the pension records."); }
    }}>Confirm my Pennsylvania pension records</button>
    <p role="status">{message || (source.sourceFactsConfirmed ? "Pension records confirmed." : "")}</p>
  </fieldset>;
}
