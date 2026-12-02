import type { GuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { BooleanFact, TextFact } from "./fact-fields";

export function OrdinaryHsaDepositFields({ contributionsMade, draft, edit }: {
  contributionsMade?: string; draft: GuidedFederalOrdinaryPaperDraft; edit: (change: Partial<GuidedFederalOrdinaryPaperDraft>) => void;
}) {
  const personal = Boolean(contributionsMade && /[1-9]/.test(contributionsMade));
  const receipt = draft.personalHsaDeposit;
  const update = (change: NonNullable<typeof receipt>) => edit({
    personalHsaDeposit: {...receipt, afterTaxCashConfirmed:null, ...change}, hsaReturnConfirmed:null,
  });
  return <>
    {personal && <fieldset><legend>Your personal HSA deposit</legend>
      <TextFact label="Custodian deposit receipt reference" value={receipt?.reference ?? ""} onChange={reference=>update({reference})} />
      <TextFact label="Beneficiary SSN on the HSA record" value={receipt?.ssn ?? ""} onChange={ssn=>update({ssn})} />
      <TextFact label="Tax year designated on the deposit" value={receipt?.year ?? ""} onChange={year=>update({year})} />
      <TextFact label="Date the custodian received the deposit" type="date" value={receipt?.date ?? ""} onChange={date=>update({date})} />
      <TextFact label="After-tax personal deposit amount" value={receipt?.amount ?? ""} onChange={amount=>update({amount})} />
      <BooleanFact label="This receipt records my full personal after-tax cash contribution for the designated year. I excluded W-2 Code W, payroll salary reductions, employer contributions, rollovers and transfers." value={receipt?.afterTaxCashConfirmed ?? null}
        onChange={afterTaxCashConfirmed=>update({afterTaxCashConfirmed})} />
    </fieldset>}
    {!personal && receipt && <button type="button" onClick={()=>edit({personalHsaDeposit:undefined,hsaReturnConfirmed:null})}>Remove personal HSA deposit record</button>}
    <BooleanFact label={personal ? "I checked my W-2, personal deposit and HSA account records. I had no distributions or other federal items."
      : "I checked my W-2 Code W and HSA records. My employer funded the only HSA contributions, and I had no distributions or other federal items."}
      value={draft.hsaReturnConfirmed ?? null} onChange={hsaReturnConfirmed=>edit({hsaReturnConfirmed})} />
  </>;
}
