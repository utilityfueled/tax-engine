import type { CoveredStockSaleDraft } from "@/lib/guided-covered-stock-sale";
import { BooleanFact, TextFact } from "./fact-fields";
import { CurrencyField } from "./currency-field";

export function CoveredStockSalePaperFields({ value = {}, isLoss, onChange }: {
  isLoss: boolean;
  value?: CoveredStockSaleDraft; onChange: (next: CoveredStockSaleDraft) => void;
}) {
  const edit = (patch: Partial<CoveredStockSaleDraft>) => onChange({ ...value, ...patch });
  return <fieldset className="guided-fieldset"><legend>Covered stock sale on Form 1099-B</legend>
    <p>Check the broker, account, description, dates, proceeds and basis you entered in Brokerage Sales against your original statement.</p>
    <TextFact label="Last four digits of the recipient TIN on Form 1099-B" value={value.recipientLastFour ?? ""} onChange={recipientLastFour => edit({ recipientLastFour })} />
    <CurrencyField label="Box 1f accrued market discount" value={value.marketDiscount ?? ""} onChange={marketDiscount => edit({ marketDiscount })} />
    <BooleanFact label="Is the Ordinary box checked in Box 2?" value={value.ordinaryBoxChecked} onChange={ordinaryBoxChecked => edit({ ordinaryBoxChecked })} />
    <BooleanFact label="Is the QOF box checked in Box 3?" value={value.qofBoxChecked} onChange={qofBoxChecked => edit({ qofBoxChecked })} />
    <BooleanFact label="Do the proceeds, reported basis, gain or loss require any adjustment on Form 8949?" value={value.adjustmentsRequired} onChange={adjustmentsRequired => edit({ adjustmentsRequired })} />
    <BooleanFact label="I checked the current brokerage statement. I owned these ordinary domestic corporate shares directly and elect to report this single outright sale on Schedule D line 8a. My W-2 and this sale are my only income. I use the standard deduction and have no Form 4952, installment sale, special gain, other investment item, dependents, adjustments, credits, additional taxes or other payments." value={value.onlyWagesAndCoveredSaleConfirmed} onChange={onlyWagesAndCoveredSaleConfirmed => edit({ onlyWagesAndCoveredSaleConfirmed })} />
    {isLoss && <BooleanFact label="I sold investment shares to an unrelated buyer. I checked all accounts, including IRAs, for purchases or contracts or options to acquire substantially identical securities within 30 days before or after the sale. The loss is deductible without a wash-sale or related-party adjustment." value={value.deductibleLossConfirmed} onChange={deductibleLossConfirmed => edit({ deductibleLossConfirmed })} />}
    <BooleanFact label="I checked my prior-year return and capital loss records. I have no capital loss carryover." value={value.noCapitalLossCarryoverConfirmed} onChange={noCapitalLossCarryoverConfirmed => edit({ noCapitalLossCarryoverConfirmed })} />
    <BooleanFact label="I have no qualified opportunity fund (QOF) interest, deferred gain or deferral election." value={value.noQofElectionConfirmed} onChange={noQofElectionConfirmed => edit({ noQofElectionConfirmed })} />
  </fieldset>;
}
