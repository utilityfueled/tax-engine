import { useEffect, useRef, useState } from "react";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { hasPARetireePensionStateBoxes, type GuidedEmployerPension } from "@/lib/guided-employer-pension";
import { BooleanFact, TextFact } from "./fact-fields";

export function OrdinaryEmployerPensionFields({state, cacheId, value = {}, requireRetireeOriginal = false, localCopyVerified, onLocalCopySelected, onChange}: {
  requireRetireeOriginal?: boolean;
  localCopyVerified?: boolean;
  onLocalCopySelected?: (file: File) => void;
  state: GuidedFlowState; cacheId: string | null; value?: GuidedEmployerPension; onChange: (value: GuidedEmployerPension) => void;
}) {
  const ira = state.sectionData["income-retirement"]?.entries[0]?.isIraSepSimple === true;
  const [error,setError] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current += 1; },[state,cacheId]);
  const edit = (patch: GuidedEmployerPension) => {
    const next = {...value, ...patch};
    if (ira) {
      delete next.firstPaymentDate;
      delete next.lastPaymentDate;
      delete next.ownPeriodicEmployerPensionConfirmed;
      delete next.noAfterTaxInvestmentOrRolloverConfirmed;
    } else {
      delete next.distributionDate;
      delete next.ownTraditionalIraConfirmed;
      delete next.zeroBasisAndNoOtherTransactionsConfirmed;
    }
    setError("");
    onChange(next);
  };
  async function attach(file?:File) {
    if (!file || !cacheId) return;
    if (onLocalCopySelected) {
      onLocalCopySelected(file);
      return;
    }
    const attempt = ++request.current;
    try {
      const { inspectEmployerPensionCopyB } = await import("@/lib/ordinary-pension-copy-b");
      const { storePensionCopyB } = await import("@/lib/workspace-document-file-cache");
      const copyBSha256 = await inspectEmployerPensionCopyB(file,state,value);
      if (attempt !== request.current) return;
      await storePensionCopyB(cacheId, copyBSha256, file);
      if (attempt === request.current) edit({copyBSha256,copyBDelivery:"local-copy-b"});
    } catch (failure) {
      if (attempt === request.current) { edit({copyBSha256:undefined}); setError(failure instanceof Error ? failure.message : "Review the original pension Copy B."); }
    }
  }
  return <>
    <TextFact label="Recipient name on Form 1099-R" value={value.recipientName ?? ""} onChange={recipientName => edit({recipientName})} />
    <TextFact label={ira ? "Last four digits of the IRA recipient TIN" : "Last four digits of the pension recipient TIN"} value={value.recipientTinLast4 ?? ""} onChange={recipientTinLast4 => edit({recipientTinLast4})} />
    <TextFact label={ira ? "IRA statement or payment record reference" : "Pension statement or payment record reference"} value={value.sourceReference ?? ""} onChange={sourceReference => edit({sourceReference})} />
    {ira ? <>
      <TextFact label="Date of the IRA distribution" type="date" value={value.distributionDate ?? ""} onChange={distributionDate => edit({distributionDate})} />
      <BooleanFact label="I received one cash distribution from my own traditional IRA. It was neither inherited, Roth, SEP nor SIMPLE. I checked the recipient, date and account against my custodian statement." value={value.ownTraditionalIraConfirmed} onChange={ownTraditionalIraConfirmed => edit({ownTraditionalIraConfirmed})} />
      <BooleanFact label="My records show zero after-tax basis across all my traditional, SEP and SIMPLE IRAs, including this year's contributions. I had no rollover, conversion, RMD, QCD, HSA transfer, disaster distribution, contribution return or other IRA transaction. My account stayed open and Box 2b total distribution is clear." value={value.zeroBasisAndNoOtherTransactionsConfirmed} onChange={zeroBasisAndNoOtherTransactionsConfirmed => edit({zeroBasisAndNoOtherTransactionsConfirmed})} />
    </> : <>
    <TextFact label="First pension payment date during this tax year" type="date" value={value.firstPaymentDate ?? ""} onChange={firstPaymentDate => edit({firstPaymentDate})} />
    <TextFact label="Last pension payment date during this tax year" type="date" value={value.lastPaymentDate ?? ""} onChange={lastPaymentDate => edit({lastPaymentDate})} />
    <BooleanFact label="These were regular periodic payments from my own employer pension. I checked the payer, account, recipient, dates and Box 2a against the plan records." value={value.ownPeriodicEmployerPensionConfirmed} onChange={ownPeriodicEmployerPensionConfirmed => edit({ownPeriodicEmployerPensionConfirmed})} />
    <BooleanFact label="My payments are fully taxable. I had no after-tax investment, rollover, disability or survivor benefit, or public safety officer exclusion. Neither Box 2b checkbox is marked." value={value.noAfterTaxInvestmentOrRolloverConfirmed} onChange={noAfterTaxInvestmentOrRolloverConfirmed => edit({noAfterTaxInvestmentOrRolloverConfirmed})} />
    </>}
    <BooleanFact label={`I checked all boxes on the original. My only income was this ${ira ? "IRA distribution" : "pension"} and ${requireRetireeOriginal ? "Social Security" : "one W-2"}. I use the standard deduction and have no dependents, other retirement items, credits, taxes or payments beyond withholding.`} value={value.otherBoxesAndItemsConfirmed} onChange={otherBoxesAndItemsConfirmed => edit({otherBoxesAndItemsConfirmed})} />
    {!requireRetireeOriginal && <label>{ira ? "IRA" : "Pension"} Copy B attachment
      <select value={value.copyBDelivery ?? ""} onChange={event => edit({copyBDelivery:event.target.value as GuidedEmployerPension["copyBDelivery"],copyBSha256:undefined})}>
        <option value="">Select an answer</option>
        {cacheId && <option value="local-copy-b">Use my payer-issued one-page IRS-layout Copy B PDF</option>}
        <option value="separate-paper">I have the original paper Copy B and will attach it</option>
        <option value="not-required">I confirmed Box 4 withholding is zero</option>
      </select>
    </label>}
    {requireRetireeOriginal && hasPARetireePensionStateBoxes(state) && <TextFact label="Pennsylvania payer identification number in Box 15"
      value={value.paStatePayerId ?? ""} onChange={paStatePayerId => edit({paStatePayerId, copyBSha256: undefined})} />}
    {(value.copyBDelivery === "local-copy-b" || requireRetireeOriginal && cacheId) && <label>Original Form 1099-R Copy B PDF
      <input type="file" accept="application/pdf" onChange={event => void attach(event.target.files?.[0])} />
      {value.copyBSha256 && localCopyVerified !== false && <span>Original {ira ? "IRA" : "pension"} Copy B matched in this browser.</span>}
    </label>}
    {error && <p role="alert">{error}</p>}
  </>;
}
