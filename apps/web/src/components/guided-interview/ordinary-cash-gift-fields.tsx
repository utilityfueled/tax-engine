import type { GuidedCashGiftEvidence } from "@/lib/guided-ordinary-cash-gift";
import { BooleanFact, TextFact } from "./fact-fields";

export function OrdinaryCashGiftFields({ value = {}, acknowledgmentRequired, onChange }: {
  value?: GuidedCashGiftEvidence; acknowledgmentRequired: boolean; onChange: (value: GuidedCashGiftEvidence) => void;
}) {
  const update = (patch: GuidedCashGiftEvidence) => onChange({ ...value, ...patch });
  return <>
    <TextFact label="Name of the person who paid the gift" value={value.donorName ?? ""} onChange={donorName => update({ donorName })} />
    <TextFact label="Reference for the payment record or charity receipt" value={value.sourceReference ?? ""} onChange={sourceReference => update({ sourceReference })} />
    <BooleanFact label="I checked the payment record or charity receipt for the recipient, date and cash amount. I received no goods, services or tax credits for the gift."
      value={value.paymentAndEligibilityConfirmed} onChange={paymentAndEligibilityConfirmed => update({ paymentAndEligibilityConfirmed })} />
    {acknowledgmentRequired && <BooleanFact label="I have the charity’s contemporaneous written acknowledgment showing the amount and that it provided no goods or services."
      value={value.contemporaneousAcknowledgmentConfirmed} onChange={contemporaneousAcknowledgmentConfirmed => update({ contemporaneousAcknowledgmentConfirmed })} />}
    <BooleanFact label="This is my only gift. I use the standard deduction, with no charitable carryovers, dependents or other income, deductions, credits, taxes or payments beyond this W-2 and gift."
      value={value.onlyGiftAndNoOtherItemsConfirmed} onChange={onlyGiftAndNoOtherItemsConfirmed => update({ onlyGiftAndNoOtherItemsConfirmed })} />
  </>;
}
