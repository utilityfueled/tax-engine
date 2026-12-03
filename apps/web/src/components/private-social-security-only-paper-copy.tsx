"use client";

import { useEffect, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { OrdinaryW2RefundElection, RefundWithoutBank } from "@/pdf/ordinary-w2-refund-election";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedSocialSecurityOnlyPaper, readConfirmedSocialSecurityOnlyPaper,
  type SocialSecurityOnlyPaperReview } from "@/lib/saved-social-security-only-paper";
import { Download, loadAnnualBlank } from "./private-federal-paper-copy";
import { PrivateW2RefundElection } from "./private-w2-refund-election";

type Sources = { state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null };
type Packet = Awaited<ReturnType<typeof prepareSavedSocialSecurityOnlyPaper>>;

export function PrivateSocialSecurityOnlyPaperCopy({ state, workspace, cacheWorkspaceId }: Sources) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<SocialSecurityOnlyPaperReview>();
  const [prepared, setPrepared] = useState<{ packet: Packet; sources: Sources }>();
  const current = useRef<Sources | null>(null);
  useEffect(() => {
    current.current = { state, workspace, cacheWorkspaceId };
    return () => { current.current = null; };
  }, [state, workspace, cacheWorkspaceId]);

  const confirmed = readConfirmedSocialSecurityOnlyPaper(state, workspace);
  if (!confirmed) return null;
  const packet = prepared?.sources.state === state && prepared.sources.workspace === workspace && prepared.sources.cacheWorkspaceId === cacheWorkspaceId
    ? prepared.packet : undefined;
  const refund = confirmed.result.form1040.lines["35a"];
  const firstOriginalReview = review?.workspaceId === workspace.id && review.sourceConfirmation === confirmed.confirmation ? review : undefined;
  function clear() {
    setPrepared(undefined);
    setError("");
  }
  async function prepare(refundElection?: OrdinaryW2RefundElection, refundWithoutBank?: RefundWithoutBank) {
    if (!confirmed || !firstOriginalReview || pending) return;
    clear();
    setReview(undefined);
    setPending(true);
    const changed = "The saved return changed. Review the current records and prepare the federal copy again.";
    function latest() {
      const candidate = current.current;
      if (!candidate || candidate.workspace.id !== workspace.id || candidate.cacheWorkspaceId !== cacheWorkspaceId ||
          readConfirmedSocialSecurityOnlyPaper(candidate.state, candidate.workspace)?.confirmation !== confirmed?.confirmation) throw new Error(changed);
      return candidate;
    }
    try {
      const [template, schedule1ATemplate] = await Promise.all([
        loadAnnualBlank(2025, "f1040"), confirmed.result.schedule1A ? loadAnnualBlank(2025, "f1040s1a") : undefined,
      ]);
      let sources = latest();
      const forms = (source: Sources) => prepareSavedSocialSecurityOnlyPaper({
        ...source, template, schedule1ATemplate, refundElection, refundWithoutBank, firstOriginalReview,
      });
      let output = await forms(sources);
      // An Advanced workspace refresh can replace the record while the PDF is prepared.
      const refreshed = latest();
      if (sources !== refreshed) {
        output = await forms(refreshed);
        sources = refreshed;
      }
      if (current.current !== sources) throw new Error(changed);
      setPrepared({ sources, packet: output });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Check the original SSA-1099 and the official annual forms.");
    } finally {
      setPending(false);
    }
  }

  return <section className="section-heading" aria-label="2025 Social Security-only federal filing copy">
    <h3>2025 Social Security-only federal filing copy</h3>
    <label>
      <input type="checkbox" checked={Boolean(firstOriginalReview)} disabled={pending} onChange={event => {
        clear();
        setReview(event.target.checked ? { workspaceId: workspace.id, sourceConfirmation: confirmed.confirmation, firstOriginalConfirmed: true } : undefined);
      }} />
      {" "}I confirm I have not filed a 2025 federal return and am preparing my first original 2025 return.
    </label>
    <PrivateW2RefundElection year={2025} refundAmount={refund ?? ""} pending={pending || !firstOriginalReview}
      onEdit={clear} onPrepare={election => void prepare(election)} onWithoutBank={election => void prepare(undefined, election)} />
    {error && <p role="alert">{error}</p>}
    {packet && <>
      <p>Sign and date Form 1040.{packet.schedule1A && " Include Schedule 1-A."} Keep the original SSA-1099 and benefits worksheet for your records.</p>
      <ul>
        <li><Download bytes={packet.form1040} name="2025-federal-form-1040.pdf" label="Download Social Security-only Form 1040" /></li>
        {packet.schedule1A && <li><Download bytes={packet.schedule1A} name="2025-federal-schedule-1-a.pdf" label="Download Schedule 1-A" /></li>}
        <li><Download bytes={packet.ssaOriginal} name="2025-ssa-1099-original.pdf" label="Download original SSA-1099 for your records" /></li>
        <li><Download bytes={packet.benefitsWorksheet} name="2025-social-security-benefits-worksheet.pdf" label="Download Social Security Benefits Worksheet" /></li>
      </ul>
    </>}
  </section>;
}
