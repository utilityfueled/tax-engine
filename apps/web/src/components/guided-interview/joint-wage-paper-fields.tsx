import type { JointWageDraft } from "@/lib/guided-joint-wage-paper";
import { BooleanFact, TextFact } from "./fact-fields";

export function JointWagePaperFields({ value, year, onChange }: {
  value?: JointWageDraft; year: number | null; onChange: (next: JointWageDraft) => void;
}) {
  const facts = value ?? { spouseMiddleInitial: "", spouseOccupation: "" };
  const edit = (patch: Partial<JointWageDraft>) => onChange({ ...facts, ...patch });
  return <fieldset className="guided-fieldset"><legend>Joint return and spouse’s filing choices</legend>
    <TextFact label="Spouse middle initial, if any" value={facts.spouseMiddleInitial}
      onChange={spouseMiddleInitial => edit({ spouseMiddleInitial })} />
    <TextFact label="Spouse occupation" value={facts.spouseOccupation} onChange={spouseOccupation => edit({ spouseOccupation })} />
    <BooleanFact label={`Was your spouse’s main home in the United States for more than half of ${year}?`}
      value={facts.spouseMainHome} onChange={spouseMainHome => edit({ spouseMainHome })} />
    <BooleanFact label="Does your spouse want $3 to go to the Presidential Election Campaign Fund?"
      value={facts.spouseCampaignFund} onChange={spouseCampaignFund => edit({ spouseCampaignFund })} />
    <BooleanFact label="Does your spouse need to answer Yes to the Form 1040 digital asset question?"
      value={facts.spouseDigitalAssets} onChange={spouseDigitalAssets => edit({ spouseDigitalAssets })} />
    <BooleanFact label="Did the IRS assign your spouse an IP PIN for this return?"
      value={facts.spouseIpPin} onChange={spouseIpPin => edit({ spouseIpPin })} />
    {year === 2026 && <BooleanFact label="At filing, is your spouse a U.S. citizen, U.S. national, or an alien lawfully authorized to work in the United States?"
      value={facts.spouseWorkAuthorized} onChange={spouseWorkAuthorized => edit({ spouseWorkAuthorized })} />}
    <BooleanFact label="We were married at year-end, both agree to file jointly and neither spouse needs a nonresident or dual-status election."
      value={facts.bothAgreeToFile} onChange={bothAgreeToFile => edit({ bothAgreeToFile })} />
    <BooleanFact label="We reviewed both spouses’ records. The W-2s entered here are all our income. We have no dependents, adjustments, credits, additional taxes or other federal payments."
      value={facts.onlyWagesConfirmed} onChange={onlyWagesConfirmed => edit({ onlyWagesConfirmed })} />
    <p>Both spouses must sign and date the printed joint return.</p>
  </fieldset>;
}
