"use client";

import { useEffect, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { hasGuidedEducatorPaperFacts, prepareGuidedFederalEducatorPaperReturn, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { currentLocalCivilDate } from "@/utils/civil-date.js";

interface Props {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string | null;
}

async function loadAnnualBlank(year: number, form: "f1040" | "f1040s1") {
  const response = await fetch(`/api/workspace/paper-rehearsal-blank?year=${year}&form=${form}`, { cache: "no-store" });
  if (!response.ok) throw new Error("The private rehearsal blank is unavailable.");
  return new Uint8Array(await response.arrayBuffer());
}

function Download({ bytes, name, label }: { bytes: Uint8Array; name: string; label: string }) {
  const [href, setHref] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: "application/pdf" }));
    setHref(url);
    return () => URL.revokeObjectURL(url);
  }, [bytes]);
  return href ? <a href={href} download={name}>{label}</a> : null;
}

export function PrivateFederalPaperCopy({ state, workspace, cacheWorkspaceId }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copy, setCopy] = useState<(Props & { form1040: Uint8Array; schedule1?: Uint8Array; employeeCopyB?: Uint8Array }) | null>(null);
  const teacher = hasGuidedEducatorPaperFacts(state);
  const confirmed = teacher ? prepareGuidedFederalEducatorPaperReturn(state) : prepareGuidedFederalOrdinaryPaperReturn(state);
  if (!confirmed || confirmed.paper.taxYear !== workspace.returnSummary.targetTaxYear) return null;
  const year = confirmed.paper.taxYear;
  const separate = confirmed.paper.originalW2.copyBDelivery === "separate-paper";
  const current = copy?.state === state && copy.workspace === workspace && copy.cacheWorkspaceId === cacheWorkspaceId ? copy : null;

  async function prepare() {
    setPending(true);
    setCopy(null);
    setError("");
    try {
      const template = await loadAnnualBlank(year, "f1040");
      const input = { state, workspace, template, observedThrough: currentLocalCivilDate() };
      if (teacher) {
        const { prepareSavedOrdinaryEducatorPaperPacket } = await import("@/lib/saved-ordinary-educator-paper-packet");
        const schedule1Template = await loadAnnualBlank(year, "f1040s1");
        const packet = await prepareSavedOrdinaryEducatorPaperPacket({ ...input, schedule1Template, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else {
        const { prepareSavedOrdinaryW2PaperPacket, prepareSavedOrdinaryW2PaperSpecimen } = await import("@/lib/saved-ordinary-w2-paper-packet");
        const packet = separate ? await prepareSavedOrdinaryW2PaperSpecimen(input)
          : await prepareSavedOrdinaryW2PaperPacket({ ...input, cacheWorkspaceId: cacheWorkspaceId ?? "" });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      }
    } catch {
      setError("Could not prepare these forms. Check the confirmed facts, original W-2 and available annual templates.");
    } finally {
      setPending(false);
    }
  }

  return <section aria-label="Private federal paper rehearsal">
    <h3>Private paper rehearsal</h3>
    <p>{year === 2026 ? "The 2026 tax table is provisional. Use these copies only to check this test return."
      : "Use these copies to verify the printed 2025 test return. Independent filing review is pending."}</p>
    <button type="button" disabled={pending} onClick={prepare}>{pending ? "Preparing forms…" : "Prepare federal paper copies"}</button>
    {error && <p role="alert">{error}</p>}
    {current && <ul>
      <li><Download bytes={current.form1040} name={`form-1040-${year}.pdf`} label="Download Form 1040" /></li>
      {current.schedule1 && <li><Download bytes={current.schedule1} name={`schedule-1-${year}.pdf`} label="Download Schedule 1" /></li>}
      {current.employeeCopyB ? <li><Download bytes={current.employeeCopyB} name={`w2-copy-b-${year}.pdf`} label="Download original W-2 Copy B" /></li>
        : <li>Attach your separately confirmed paper W-2 Copy B.</li>}
    </ul>}
  </section>;
}
