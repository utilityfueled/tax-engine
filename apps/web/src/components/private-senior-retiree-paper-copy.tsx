"use client";

import { useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareSingleSeniorRetireePaperForms } from "@/pdf/ordinary-w2-paper-1040";
import type { OrdinaryW2RefundElection, RefundWithoutBank } from "@/pdf/ordinary-w2-refund-election";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { readConfirmedSingleSeniorRetiree, readConfirmedSingleSeniorRetireeOriginals } from "@/lib/guided-single-senior-retiree";
import { Download, loadAnnualBlank } from "./private-federal-paper-copy";
import { PrivateW2RefundElection } from "./private-w2-refund-election";

type Packet = Awaited<ReturnType<typeof prepareSingleSeniorRetireePaperForms>> & {
  pensionCopyB: Uint8Array;
  ssaOriginal: Uint8Array;
};

export function PrivateSeniorRetireePaperCopy({ state, workspace, cacheWorkspaceId }: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string | null;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [prepared, setPrepared] = useState<{ packet: Packet; state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null }>();
  const confirmed = readConfirmedSingleSeniorRetiree(state, workspace);
  if (!confirmed) return null;
  const packet = prepared?.state === state && prepared.workspace === workspace && prepared.cacheWorkspaceId === cacheWorkspaceId
    ? prepared.packet : undefined;
  const refund = confirmed.result.form1040.lines["35a"];
  function clear() {
    setPrepared(undefined);
    setError("");
  }
  async function prepare(refundElection?: OrdinaryW2RefundElection, refundWithoutBank?: RefundWithoutBank) {
    clear();
    setPending(true);
    try {
      const [originals, template, schedule1ATemplate] = await Promise.all([
        readConfirmedSingleSeniorRetireeOriginals(state, workspace, cacheWorkspaceId),
        loadAnnualBlank(2025, "f1040"), loadAnnualBlank(2025, "f1040s1a"),
      ]);
      const forms = await prepareSingleSeniorRetireePaperForms({ ...originals, template, schedule1ATemplate, refundElection, refundWithoutBank });
      setPrepared({ state, workspace, cacheWorkspaceId, packet: { ...forms, pensionCopyB: originals.pensionCopyB, ssaOriginal: originals.ssaOriginal } });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Check both original retirement statements and the annual forms.");
    } finally {
      setPending(false);
    }
  }

  return <section className="section-heading">
    <h3>2025 pension and Social Security federal filing copy</h3>
    {refund ? <PrivateW2RefundElection year={2025} refundAmount={refund} pending={pending}
      onEdit={clear} onPrepare={election => void prepare(election)} onWithoutBank={election => void prepare(undefined, election)} />
      : <button type="button" disabled={pending} onClick={() => void prepare()}>Prepare retirement Form 1040</button>}
    {error && <p role="alert">{error}</p>}
    {packet && <>
      <p>Sign and date Form 1040. Include Schedule 1-A and attach the original Form 1099-R Copy B. Keep your SSA-1099 and the benefits worksheet for your records.</p>
      <ul>
        <li><Download bytes={packet.form1040} name="2025-federal-form-1040.pdf" label="Download retirement Form 1040" /></li>
        <li><Download bytes={packet.schedule1A} name="2025-federal-schedule-1-a.pdf" label="Download retirement Schedule 1-A" /></li>
        <li><Download bytes={packet.pensionCopyB} name="2025-form-1099-r-copy-b.pdf" label="Download original pension Copy B to attach" /></li>
        <li><Download bytes={packet.ssaOriginal} name="2025-ssa-1099-original.pdf" label="Download original SSA-1099 for your records" /></li>
        <li><Download bytes={packet.benefitsWorksheet} name="2025-social-security-benefits-worksheet.pdf" label="Download Social Security Benefits Worksheet" /></li>
      </ul>
    </>}
  </section>;
}
