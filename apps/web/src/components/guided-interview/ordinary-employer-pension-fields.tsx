import { useEffect, useRef, useState } from "react";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import type { GuidedEmployerPension } from "@/lib/guided-employer-pension";
import { BooleanFact, TextFact } from "./fact-fields";

export function OrdinaryEmployerPensionFields({state, cacheId, value = {}, onChange}: {
  state: GuidedFlowState; cacheId: string | null; value?: GuidedEmployerPension; onChange: (value: GuidedEmployerPension) => void;
}) {
  const [error,setError] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current += 1; },[state,cacheId]);
  const edit = (patch: GuidedEmployerPension) => { setError(""); onChange({...value, ...patch}); };
  async function attach(file?:File) {
    if (!file || !cacheId) return;
    const attempt = ++request.current;
    try {
      const { inspectEmployerPensionCopyB } = await import("@/lib/ordinary-pension-copy-b");
      const { cacheWorkspaceDocumentFiles } = await import("@/lib/workspace-document-file-cache");
      const copyBSha256 = await inspectEmployerPensionCopyB(file,state,value);
      if (attempt !== request.current) return;
      await cacheWorkspaceDocumentFiles(cacheId,[{file,documentId:"pension-copy-b:"+copyBSha256}]);
      if (attempt === request.current) edit({copyBSha256,copyBDelivery:"local-copy-b"});
    } catch (failure) {
      if (attempt === request.current) { edit({copyBSha256:undefined}); setError(failure instanceof Error ? failure.message : "Review the original pension Copy B."); }
    }
  }
  return <>
    <TextFact label="Recipient name on Form 1099-R" value={value.recipientName ?? ""} onChange={recipientName => edit({recipientName})} />
    <TextFact label="Last four digits of the pension recipient TIN" value={value.recipientTinLast4 ?? ""} onChange={recipientTinLast4 => edit({recipientTinLast4})} />
    <TextFact label="Pension statement or payment record reference" value={value.sourceReference ?? ""} onChange={sourceReference => edit({sourceReference})} />
    <TextFact label="First pension payment date during this tax year" type="date" value={value.firstPaymentDate ?? ""} onChange={firstPaymentDate => edit({firstPaymentDate})} />
    <TextFact label="Last pension payment date during this tax year" type="date" value={value.lastPaymentDate ?? ""} onChange={lastPaymentDate => edit({lastPaymentDate})} />
    <BooleanFact label="These were regular periodic payments from my own employer pension. I checked the payer, account, recipient, dates and Box 2a against the plan records." value={value.ownPeriodicEmployerPensionConfirmed} onChange={ownPeriodicEmployerPensionConfirmed => edit({ownPeriodicEmployerPensionConfirmed})} />
    <BooleanFact label="My payments are fully taxable. I had no after-tax investment, rollover, disability or survivor benefit, or public safety officer exclusion. Neither Box 2b checkbox is marked." value={value.noAfterTaxInvestmentOrRolloverConfirmed} onChange={noAfterTaxInvestmentOrRolloverConfirmed => edit({noAfterTaxInvestmentOrRolloverConfirmed})} />
    <BooleanFact label="I checked all boxes on the original. My only income was this pension and one W-2. I use the standard deduction and have no dependents, other retirement items, credits, taxes or payments beyond withholding." value={value.otherBoxesAndItemsConfirmed} onChange={otherBoxesAndItemsConfirmed => edit({otherBoxesAndItemsConfirmed})} />
    <label>Pension Copy B attachment
      <select value={value.copyBDelivery ?? ""} onChange={event => edit({copyBDelivery:event.target.value as GuidedEmployerPension["copyBDelivery"],copyBSha256:undefined})}>
        <option value="">Select an answer</option>
        {cacheId && <option value="local-copy-b">Use my payer-issued one-page IRS-layout Copy B PDF</option>}
        <option value="separate-paper">I have the original paper Copy B and will attach it</option>
        <option value="not-required">I confirmed Box 4 withholding is zero</option>
      </select>
    </label>
    {value.copyBDelivery === "local-copy-b" && <label>Original Form 1099-R Copy B PDF
      <input type="file" accept="application/pdf" onChange={event => void attach(event.target.files?.[0])} />
      {value.copyBSha256 && <span>Original pension Copy B matched in this browser.</span>}
    </label>}
    {error && <p role="alert">{error}</p>}
  </>;
}
