"use client";

import { useEffect, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import type { OhioW2PaperDetails } from "@/pdf/ordinary-w2-paper-oh1040";

const fields = [
  ["firstName", "Employee first name"], ["middleInitial", "Middle initial, if any"], ["lastName", "Employee last name"],
  ["ssn", "Box a · Employee SSN"], ["employerEin", "Box b · Employer EIN"],
  ["wages", "Box 1 · Wages"], ["federalWithheld", "Box 2 · Federal income tax withheld"],
  ["ohioEmployerID", "Box 15 · Employer Ohio ID, including every digit"], ["stateWages", "Box 16 · Ohio wages"],
  ["stateWithheld", "Box 17 · Ohio income tax withheld"],
] as const;
const contact = [
  ["street", "Current mailing street or P.O. box"], ["apartment", "Apartment or suite, if any"],
  ["city", "Mailing city"], ["state", "Mailing state abbreviation"], ["zip", "Five-digit mailing ZIP"],
  ["telephone", "Daytime telephone"],
] as const;
const empty: OhioW2PaperDetails = {
  firstName: "", middleInitial: "", lastName: "", ssn: "", employerEin: "", ohioEmployerID: "", wages: "",
  federalWithheld: "", stateWages: "", stateWithheld: "", street: "", apartment: "", city: "", state: "", zip: "", telephone: "", confirmed: false,
};
type Props = { state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null };

export function OhioW2PaperCopy(props: Props) {
  const { state, workspace } = props;
  if (state.taxYear !== 2025 || workspace.returnSummary.targetTaxYear !== 2025 || state.segmentation.stateCode !== "OH"
    || state.segmentation.filingStatus !== "single") return null;
  return <OhioPrivatePaperForm {...props} />;
}

function OhioPrivatePaperForm({ state, workspace, cacheWorkspaceId }: Props) {
  const [paper, setPaper] = useState(empty);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [prepared, setPrepared] = useState<{ url: string; refund: string; state: GuidedFlowState; workspace: ReturnWorkspaceRecord } | null>(null);
  const request = useRef(0);
  useEffect(() => {
    setPaper(empty);
    setPrepared(null);
    setError("");
    setPending(false);
    return () => { request.current += 1; };
  }, [state, workspace, cacheWorkspaceId]);
  useEffect(() => () => { if (prepared) URL.revokeObjectURL(prepared.url); }, [prepared]);
  function edit(key: keyof typeof empty, value: string | boolean) {
    setPaper(current => ({ ...current, confirmed: false, [key]: value }));
    setPrepared(null);
    setError("");
  }
  async function prepare() {
    if (!paper.confirmed) return;
    const id = ++request.current;
    setPending(true);
    setPrepared(null);
    setError("");
    try {
      const { prepareSavedOhioW2PaperPacket } = await import("@/lib/saved-ohio-w2-paper-packet");
      const blank = await fetch("/api/workspace/paper-rehearsal-blank?year=2025&form=oh-it1040-bundle", { cache: "no-store" });
      if (!blank.ok) throw new Error("The official 2025 Ohio forms are unavailable.");
      const { packet, refund } = await prepareSavedOhioW2PaperPacket({ state, workspace, cacheWorkspaceId, paper, template: new Uint8Array(await blank.arrayBuffer()) });
      if (request.current === id) setPrepared({ state, workspace, refund, url: URL.createObjectURL(new Blob([Uint8Array.from(packet)], { type: "application/pdf" })) });
    } catch (failure) {
      if (request.current === id) setError(failure instanceof Error ? failure.message : "Unable to prepare the Ohio return.");
    } finally {
      if (request.current === id) setPending(false);
    }
  }
  const timing = state.sectionData["state-return"]?.ohioPayments?.currentTiming;
  const late = timing?.kind === "expected" && typeof timing.expectedDate === "string" && timing.expectedDate > "2026-04-15";
  const latest = prepared?.state === state && prepared.workspace === workspace ? prepared : null;
  const input = ([key, label]: (typeof fields)[number] | (typeof contact)[number]) =>
    <label key={key}>{label} <input autoComplete="off" value={paper[key]} onChange={event => edit(key, event.target.value)} /></label>;
  return <section aria-label="Private Ohio paper return">
    <h3>2025 Ohio IT 1040</h3>
    <p>For a full-year resident with one Ohio W-2 and a refund. Ohio mails paper-return refunds to the address on the return.</p>
    <fieldset disabled={pending}>
      <legend>Your employer-issued 2025 W-2 Copy 2 for Ohio</legend>
      {fields.map(input)}
    </fieldset>
    <fieldset disabled={pending}>
      <legend>Where Ohio should mail your refund check</legend>
      {contact.map(input)}
      <label><input type="checkbox" checked={paper.confirmed} onChange={event => edit("confirmed", event.target.checked)} />
        I checked the mailing address and telephone. I have the original Ohio Copy 2 shown above and will include it after the state schedules.</label>
      <button type="button" className="utility-button" disabled={!paper.confirmed || pending} onClick={() => void prepare()}>
        {pending ? "Preparing Ohio papers…" : "Prepare Ohio IT 1040 and Schedule of Withholding"}
      </button>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {latest && <>
      <p><a href={latest.url} download="2025-Ohio-IT1040-and-Withholding.pdf">Download Ohio IT 1040 and Schedule of Withholding</a></p>
      {late && <p>Ohio may assess a separate late-filing penalty after receiving your return.</p>}
      <p>Requested refund: ${latest.refund}. Print all four pages. Sign and date IT 1040 page two and place your employer-issued Copy 2 after the last page. Leave the pages unstapled.</p>
    </>}
  </section>;
}
