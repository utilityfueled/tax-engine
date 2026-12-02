import type { GuidedHomeownerEvidence } from "@/lib/guided-homeowner-paper";
import { BooleanFact, TextFact } from "./fact-fields";
import { CurrencyField } from "./currency-field";

export function OrdinaryHomeownerFields({ year, value = {}, onChange }: { year: number | null; value?: GuidedHomeownerEvidence;
  onChange: (value: GuidedHomeownerEvidence) => void }) {
  const edit = (patch: GuidedHomeownerEvidence) => onChange({ ...value, ...patch });
  return <>
    <TextFact label="Borrower name on Form 1098" value={value.borrowerName ?? ""} onChange={borrowerName => edit({ borrowerName })} />
    <TextFact label="Last four digits of the borrower TIN" value={value.borrowerTinLast4 ?? ""} onChange={borrowerTinLast4 => edit({ borrowerTinLast4 })} />
    <TextFact label="Home address on the property tax record" value={value.propertyAddress ?? ""} onChange={propertyAddress => edit({ propertyAddress })} />
    <TextFact label="Property tax bill or escrow disbursement record" value={value.propertyTaxRecordReference ?? ""} onChange={propertyTaxRecordReference => edit({ propertyTaxRecordReference })} />
    <TextFact label="Taxing authority paid" value={value.taxingAuthority ?? ""} onChange={taxingAuthority => edit({ taxingAuthority })} />
    <TextFact label="Date property tax was paid to the taxing authority" type="date" value={value.paidDate ?? ""} onChange={paidDate => edit({ paidDate })} />
    <CurrencyField label="Property tax paid to the taxing authority" value={value.paidAmount ?? ""} onChange={paidAmount => edit({ paidAmount: paidAmount.replaceAll(",", "") })} />
    <BooleanFact label="I was the sole owner throughout the property tax period, and the tax was assessed solely to me."
      value={value.soleOwnerAndAssessmentConfirmed} onChange={soleOwnerAndAssessmentConfirmed => edit({ soleOwnerAndAssessmentConfirmed })} />
    <BooleanFact label="I paid the entire amount claimed with my own funds, directly or through my mortgage escrow account."
      value={value.paidFromOwnFundsConfirmed} onChange={paidFromOwnFundsConfirmed => edit({ paidFromOwnFundsConfirmed })} />
    <BooleanFact label={`I checked Box ${year === 2026 ? "14a" : "14"} on my W-2 and my payroll records. Boxes 17 and 19 include all deductible state and local payroll amounts. I have no additional mandatory unemployment, disability, workers’ compensation or family-leave contributions to deduct, or entries I could not identify.`}
      value={value.allPayrollWithholdingReconciled} onChange={allPayrollWithholdingReconciled => edit({ allPayrollWithholdingReconciled })} />
    <BooleanFact label="I checked the bill and payment for my U.S. main home. The amount is assessed real estate tax paid to the taxing authority during the year. It excludes escrow deposits, service charges, improvements and reimbursements."
      value={value.eligiblePropertyTaxConfirmed} onChange={eligiblePropertyTaxConfirmed => edit({ eligiblePropertyTaxConfirmed })} />
    <BooleanFact label="I have one W-2 and one original home acquisition loan. I selected state and local income taxes, and my only itemized deductions are withholding on the W-2, the confirmed property tax and this mortgage interest. I have no other income, dependents, credits, taxes or payments."
      value={value.onlyHomeownerItemsConfirmed} onChange={onlyHomeownerItemsConfirmed => edit({ onlyHomeownerItemsConfirmed })} />
  </>;
}
