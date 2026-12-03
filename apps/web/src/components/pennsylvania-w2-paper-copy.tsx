"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { hasGuidedSingleSeniorRetiree } from "@/lib/guided-single-senior-retiree";
import { hasPennsylvaniaRetireeRefundApplicant, pennsylvaniaRetireeRefundHold,
  prepareSavedPennsylvaniaRetireeRefundPaper } from "@/lib/saved-pennsylvania-retiree-refund-paper";
import { currentLocalCivilDate } from "@/utils/civil-date.js";
import { d } from "@/utils/decimal.js";

interface PaperCopyProps {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string | null;
  templateURL: string;
}

interface PreparedCopy {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  asOf: string;
  pa40: string;
  w2s: string[];
  amountDue: string;
  refund?: string;
  credit?: string;
  pensionPhotocopies: string[];
  pensionCopyB?: string;
  filedDelawareReturn?: string;
  retireeRefund?: boolean;
  necPhotocopies: Array<{ payer: string; amount: string }>;
  scheduleA: boolean;
  scheduleC: boolean;
  w2Reconciliation: boolean;
  /** A reciprocal-state resident's refund claim: documents the taxpayer adds (PA-40 IN 2025 page 11). */
  taxpayerAttachments: string[];
  /** The PA-40 file ends with the statement of reciprocal-state residence (PA-40 IN 2025 page 11). */
  residencyStatement: boolean;
}

function pdfURL(bytes: Uint8Array) {
  return URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: "application/pdf" }));
}

/** Mounted by the private paper rehearsal only. Taxpayer data stays in this browser. */
export function PennsylvaniaW2PaperCopy({ state, workspace, cacheWorkspaceId, templateURL }: PaperCopyProps) {
  const [daytimeTelephone, setPhone] = useState("");
  const [suffix, setSuffix] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [paySeparately, setPaySeparately] = useState(false);
  const [prepared, setPrepared] = useState<PreparedCopy | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [delawareAttachment, setDelawareAttachment] = useState<"retained" | "invalid" | null>(null);
  const request = useRef(0);
  const retiree = hasPennsylvaniaRetireeRefundApplicant(state);
  const sourceState = retiree ? JSON.stringify([state.taxYear, state.segmentation, state.sectionData, state.federalOrdinaryPaperDraft]) : state;
  const sourceWorkspace = retiree ? workspace.id : workspace;
  const targetTaxYear = workspace.returnSummary.targetTaxYear;
  const activeSources = useRef<PaperCopyProps | null>(null);
  useEffect(() => {
    activeSources.current = { state, workspace, cacheWorkspaceId, templateURL };
    return () => { activeSources.current = null; };
  }, [state, workspace, cacheWorkspaceId, templateURL]);
  useEffect(() => {
    setPending(false);
    setPrepared(null);
    setConfirmed(false);
    setPaySeparately(false);
    setPhone("");
    setSuffix("");
    setError("");
    setDelawareAttachment(null);
    return () => { request.current += 1; };
  }, [sourceState, sourceWorkspace, cacheWorkspaceId, templateURL, targetTaxYear]);
  useEffect(() => () => {
    if (prepared) {
      URL.revokeObjectURL(prepared.pa40);
      if (prepared.pensionCopyB) URL.revokeObjectURL(prepared.pensionCopyB);
      if (prepared.filedDelawareReturn) URL.revokeObjectURL(prepared.filedDelawareReturn);
      for (const w2 of prepared.w2s) URL.revokeObjectURL(w2);
    }
  }, [prepared]);

  if (state.taxYear !== 2025 || workspace.returnSummary.targetTaxYear !== 2025
    || state.segmentation.filingStatus !== "single" || state.segmentation.stateCode !== "PA") return null;

  const stateReturn = state.sectionData["state-return"];
  const facts = stateReturn?.paOrdinaryReturnFacts;
  const timing = facts?.timing;
  const claims = stateReturn?.paOrdinaryReturnCompletionSources?.otherStateTaxes.residentCreditSources?.claims;
  const wageSources = state.sectionData["income-w2"]?.entries;
  const delaware = !retiree && claims?.length === 1 && claims[0]?.state === "DE" && wageSources?.length === 1
    && wageSources[0]?.state === "DE" && stateReturn?.paResidencySources?.residency.status === "resident";
  if (!retiree && hasGuidedSingleSeniorRetiree(state)) return null;
  const asOf = currentLocalCivilDate();
  const hold = retiree ? pennsylvaniaRetireeRefundHold(facts, asOf) : null;
  const current = retiree ? !hold : timing?.kind === "expected" && timing.asOfDate === asOf && timing.date >= asOf;
  const late = !retiree && timing !== undefined && timing.date > "2026-04-15";
  const remaining = timing?.remainingTaxPayment;
  const balance = !retiree && !late && (remaining?.status === "expected_payment" || remaining?.status === "actual_payment")
    && /^\d+(?:\.\d+)?$/u.test(remaining.amountAppliedToTax ?? "") && d(remaining.amountAppliedToTax ?? "0").gt(1) ? remaining.amountAppliedToTax : undefined;
  const latePayment = late && stateReturn?.paOrdinaryReturnFacts?.disposition?.kind !== "allocation";
  const separatePayment = latePayment || balance !== undefined;
  const usable = cacheWorkspaceId && current && confirmed && (!separatePayment || paySeparately) && (!delaware || delawareAttachment !== "invalid");
  const latest = prepared?.state === state && prepared.workspace === workspace && prepared.asOf === asOf ? prepared : null;
  function edit() {
    setPrepared(null);
    setConfirmed(false);
    setError("");
  }
  function guardCurrentDownload(event: MouseEvent<HTMLAnchorElement>) {
    if ((!latest?.retireeRefund && !latest?.filedDelawareReturn) || latest.asOf === currentLocalCivilDate()) return;
    event.preventDefault();
    setPrepared(null);
    setError(latest.retireeRefund ? "Confirm the Pennsylvania refund evidence through today and prepare the papers again."
      : "Confirm the Pennsylvania account evidence through today and prepare the papers again.");
  }
  async function retainDelawarePDF(file: File | undefined) {
    if (!file || !cacheWorkspaceId) return;
    const id = ++request.current;
    setPrepared(null);
    setError("");
    setPending(true);
    try {
      const { retainFiledDelawareReturn } = await import("@/lib/saved-pennsylvania-delaware-return");
      await retainFiledDelawareReturn(state, cacheWorkspaceId, file);
      if (request.current === id) setDelawareAttachment("retained");
    } catch (failure) {
      if (request.current !== id) return;
      setDelawareAttachment("invalid");
      setError(failure instanceof Error ? failure.message : "Unable to save the filed Delaware return.");
    } finally {
      if (request.current === id) setPending(false);
    }
  }
  async function prepare() {
    if (!usable || !cacheWorkspaceId) return;
    const id = ++request.current;
    setPending(true);
    setError("");
    setPrepared(null);
    try {
      const blank = await fetch(templateURL, { cache: "no-store" });
      if (!blank.ok) throw new Error("The official 2025 PA-40 is unavailable for this private rehearsal.");
      const template = new Uint8Array(await blank.arrayBuffer());
      const paper = { daytimeTelephone, suffix, paperIdentityConfirmed: confirmed };
      if (retiree) {
        let sources = activeSources.current;
        if (request.current !== id || !sources) return;
        let packet = await prepareSavedPennsylvaniaRetireeRefundPaper({ ...sources, cacheWorkspaceId, template, paper });
        if (request.current !== id) return;
        // Finishing Guided Mode may replace the workspace record. Read the original bytes
        // and replay the confirmed return against that latest record before publishing links.
        if (activeSources.current && sources !== activeSources.current) {
          sources = activeSources.current;
          packet = await prepareSavedPennsylvaniaRetireeRefundPaper({ ...sources, cacheWorkspaceId, template, paper });
        }
        if (request.current !== id) return;
        if (sources !== activeSources.current) throw new Error("The saved Pennsylvania return changed. Review the current records and prepare the papers again.");
        if (asOf !== currentLocalCivilDate()) throw new Error("Confirm the Pennsylvania refund evidence through today and prepare the papers again.");
        setPrepared({ state: sources.state, workspace: sources.workspace, asOf, pa40: pdfURL(packet.pa40), pensionCopyB: pdfURL(packet.pensionCopyB),
          w2s: [], amountDue: "0", refund: packet.refund, retireeRefund: true, pensionPhotocopies: [], necPhotocopies: [],
          scheduleA: false, scheduleC: false, w2Reconciliation: false, taxpayerAttachments: [], residencyStatement: false });
        return;
      }
      const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
      // The W-2 RW also accompanies a full-year resident’s Delaware-only W-2 with Delaware withholding.
      const worksheet = await fetch(templateURL.replace("form=pa-40", "form=pa-40-w2-rw"), { cache: "no-store" }).catch(() => null);
      // PA Schedule A is attached only when Schedule A Lines 2 to 15 carry an amount.
      const scheduleA = await fetch(templateURL.replace("form=pa-40", "form=pa-schedule-a"), { cache: "no-store" }).catch(() => null);
      // PA Schedule C is attached only for the business confirmed at the federal Schedule C step.
      const scheduleC = await fetch(templateURL.replace("form=pa-40", "form=pa-schedule-c"), { cache: "no-store" }).catch(() => null);
      const scheduleGL = delaware ? await fetch(templateURL.replace("form=pa-40", "form=pa-schedule-g-l"), { cache: "no-store" }) : null;
      if (delaware && !scheduleGL?.ok) throw new Error("The official 2025 PA Schedule G-L is unavailable.");
      const packet = await prepareSavedPennsylvaniaW2PaperPacket({
        state, workspace, cacheWorkspaceId, template,
        ...(worksheet?.ok ? { w2rwTemplate: new Uint8Array(await worksheet.arrayBuffer()) } : {}),
        ...(scheduleA?.ok ? { scheduleATemplate: new Uint8Array(await scheduleA.arrayBuffer()) } : {}),
        ...(scheduleC?.ok ? { scheduleCTemplate: new Uint8Array(await scheduleC.arrayBuffer()) } : {}),
        ...(scheduleGL?.ok ? { scheduleGLTemplate: new Uint8Array(await scheduleGL.arrayBuffer()) } : {}),
        paper: { ...paper, payment: separatePayment && paySeparately ? "mypath" : "none" },
      });
      if (request.current !== id) return;
      if (delaware && asOf !== currentLocalCivilDate()) throw new Error("Confirm the Pennsylvania account evidence through today and prepare the papers again.");
      setPrepared({ state, workspace, asOf, pa40: pdfURL(packet.pa40), w2s: packet.wageStatements.map(pdfURL), amountDue: packet.payment.amountDue,
        refund: packet.lines["30"], credit: packet.lines["31"],
        filedDelawareReturn: packet.filedDelawareReturn && pdfURL(packet.filedDelawareReturn),
        pensionCopyB: packet.pensionCopyB && pdfURL(packet.pensionCopyB), pensionPhotocopies: packet.pensionPhotocopies, necPhotocopies: packet.necPhotocopies,
        scheduleA: Boolean(packet.scheduleA), scheduleC: Boolean(packet.scheduleC), w2Reconciliation: Boolean(packet.w2rw),
        taxpayerAttachments: packet.reciprocalRefund?.attachments.filter(attachment => !attachment.provided).map(attachment => attachment.document) ?? [],
        residencyStatement: Boolean(packet.reciprocalRefund) });
    } catch (failure) {
      if (request.current === id) setError(failure instanceof Error ? failure.message : "Unable to prepare the Pennsylvania paper return.");
    } finally {
      if (request.current === id) setPending(false);
    }
  }

  return (
    <section aria-label="Private Pennsylvania paper return">
      <h3>2025 Pennsylvania PA-40</h3>
      {retiree
        ? <p>Prepare a Pennsylvania pension withholding refund claim and the original payer Form 1099-R for a single full-year resident.</p>
        : <p>Prepare the state return and original W-2s for a single filer with one or two employers who was a full-year resident, part-year resident or nonresident of Pennsylvania.</p>}
      {!current ? <p role="status">{hold ?? "In State Return, confirm your account information through today and your expected filing date."}</p> :
        <fieldset disabled={pending}>
          <legend>Confirm your Pennsylvania print details</legend>
          <label>Daytime telephone <input type="tel" value={daytimeTelephone} onChange={event => { edit(); setPhone(event.target.value); }} /></label>
          <label>Name suffix, if any <input value={suffix} onChange={event => { edit(); setSuffix(event.target.value); }} /></label>
          {latePayment && <label><input type="checkbox" checked={paySeparately} onChange={event => { edit(); setPaySeparately(event.target.checked); }} />
            I will pay the $5 late filing penalty separately through myPATH.</label>}
          {balance !== undefined && <label><input type="checkbox" checked={paySeparately} onChange={event => { edit(); setPaySeparately(event.target.checked); }} />
            I will pay the ${balance} balance due separately through myPATH by April 15, 2026.</label>}
          {delaware && <>
            <p>Choose the complete Delaware return you filed using the official 2025 PIT-NON fillable PDF. If you already added it in this browser, prepare your papers below.</p>
            <label>Copy of your filed 2025 Delaware PIT-NON <input type="file" accept="application/pdf,.pdf" onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void retainDelawarePDF(file);
            }} /></label>
            {delawareAttachment === "retained" && <p role="status">Filed Delaware return saved in this browser.</p>}
          </>}
          <label><input type="checkbox" checked={confirmed} onChange={event => { setPrepared(null); setConfirmed(event.target.checked); }} />
            I checked my telephone and suffix against my paper return details.</label>
          <button type="button" className="utility-button" disabled={!usable || pending} onClick={() => void prepare()}>
            {pending ? "Preparing Pennsylvania papers…" : retiree ? "Prepare PA-40 and 1099-R" : "Prepare PA-40 and W-2"}
          </button>
        </fieldset>}
      {error && <p role="alert">{error}</p>}
      {latest && <>
        {latest.retireeRefund
          ? <p>Print both files, sign and date page two of the PA-40, and attach the original Form 1099-R Copy B to the state return.</p>
          : <p>Print every file. Sign and date page two and include {latest.w2s.length > 1 ? "each W-2 and the compensation statement page" : "the W-2"} with the state return.</p>}
        <p><a href={latest.pa40} onClick={guardCurrentDownload} download="2025-PA-40.pdf">Download PA-40</a>{latest.w2s.map((w2, index) => <span key={w2}> · <a href={w2} onClick={guardCurrentDownload}
          download={latest.w2s.length > 1 ? `2025-PA-W-2-${index + 1}.pdf` : "2025-PA-W-2.pdf"}>Download original W-2{latest.w2s.length > 1 ? ` ${index + 1}` : ""}</a></span>)}</p>
        {latest.filedDelawareReturn && <p>The PA-40 PDF includes Schedule G-L. Attach the <a href={latest.filedDelawareReturn} onClick={guardCurrentDownload}
          download="2025-filed-Delaware-PIT-NON.pdf">filed Delaware return</a> with the original W-2.</p>}
        {latest.pensionCopyB && <p><a href={latest.pensionCopyB} onClick={guardCurrentDownload} download="2025-PA-1099-R.pdf">Download original 1099-R</a></p>}
        {latest.pensionPhotocopies.map(payer => <p key={payer}>Attach a copy of the Form 1099-R from {payer} with your PA-40, even though Pennsylvania excludes this pension.</p>)}
        {latest.w2Reconciliation && <p>The PA-40 file includes the W-2 Reconciliation Worksheet.</p>}
        {latest.scheduleA && <p>The PA-40 file includes PA Schedule A for interest income.</p>}
        {latest.scheduleC && <p>The PA-40 file includes PA Schedule C after the PA-40 pages.</p>}
        {latest.necPhotocopies.map(nec => <p key={nec.payer + nec.amount}>Include a photocopy of the 1099-NEC from {nec.payer} (${nec.amount}) with the state return.</p>)}
        {latest.residencyStatement && <p>The PA-40 file includes your statement of residence in the reciprocal state after the PA-40 pages.</p>}
        {latest.taxpayerAttachments.length > 0 && <><p>To claim the refund of Pennsylvania tax withheld, also include these documents of your own (PA-40 instructions, page 11):</p>
          <ul>{latest.taxpayerAttachments.map(document => <li key={document}>{document}</li>)}</ul></>}
        {latest.refund && <p>PA-40 refund requested on line 30: ${latest.refund}.</p>}
        {latest.credit && <p>Applied to 2026 estimated tax on line 31: ${latest.credit}.</p>}
        <p>PA-40 payment due: ${latest.amountDue}.{separatePayment && " Make your selected payment separately through myPATH."} Check your local earned income tax filing obligation separately.</p>
      </>}
    </section>
  );
}
