"use client";

import { currentLocalCivilDate } from "@/utils/civil-date";
import type { GuidedOrdinarySaverCreditDraft } from "@/lib/guided-single-w2-saver-credit";
import { BooleanFact, TextFact } from "./fact-fields";

const questions = [
  ["notFullTimeStudentConfirmed", "Do your records confirm you were a full-time student for fewer than five calendar months during the tax year?"],
  ["noOtherRetirementOrAbleContributionsConfirmed", "Was this W-2 deferral your only eligible retirement or ABLE contribution?"],
  ["noAgiRestorationsConfirmed", "Do your records confirm no foreign earned income, foreign housing, American Samoa or Puerto Rico exclusions or deductions to add back for this credit?"],
  ["noCountableRecentDistributionsConfirmed", "Did you check the entire period and find no countable retirement or ABLE distributions?"],
  ["ordinaryUnextendedDueDateConfirmed", "Is April 15 your ordinary, unextended return due date?"],
] as const;

export function OrdinarySaverCreditPaperFields({ year, value = {}, onChange }: {
  year: number; value?: GuidedOrdinarySaverCreditDraft; onChange: (facts?: GuidedOrdinarySaverCreditDraft) => void;
}) {
  const update = (change: Partial<GuidedOrdinarySaverCreditDraft>) => onChange({ ...value, ...change });
  return <fieldset className="guided-card">
    <legend>Retirement savings contributions credit</legend>
    <p>Check records from January 1, {year - 2} through April 14, {year + 1}, including retirement plans outside this employer.</p>
    {currentLocalCivilDate() < `${year+1}-04-15` && <p role="status">The distribution period is still open. You can confirm this credit starting April 15, {year + 1}.</p>}
    <TextFact label="Records used to verify contributions, distributions and eligibility" value={value.sourceReference ?? ""}
      onChange={sourceReference => update({ sourceReference })} />
    <TextFact type="date" label="First date covered by the distribution records" value={value.distributionRecordsFrom ?? ""}
      onChange={distributionRecordsFrom => update({ distributionRecordsFrom })} />
    <TextFact type="date" label="Last date covered by the distribution records" value={value.distributionRecordsThrough ?? ""}
      onChange={distributionRecordsThrough => update({ distributionRecordsThrough })} />
    {questions.map(([field, label]) => <BooleanFact key={field} label={label} value={value[field]} onChange={answer => update({ [field]: answer })} />)}
    {Object.keys(value).length > 0 && <button type="button" className="utility-button" onClick={() => onChange()}>Clear credit details</button>}
  </fieldset>;
}
