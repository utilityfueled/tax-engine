"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { formatGuidedCurrency } from "@/lib/guided-currency";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { readOhioSeniorRetireeSettlement } from "@/lib/guided-ohio-senior-retiree-settlement";
import { readConfirmedSingleSeniorRetiree } from "@/lib/guided-single-senior-retiree";
import { renderOhioOrdinarySeniorRetireePaper } from "@/pdf/ordinary-senior-retiree-paper-oh1040";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { TextFact } from "./guided-interview/fact-fields";
import { Download } from "./private-federal-paper-copy";

type Sources = { state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null };

export function PrivateOhioSeniorRetireePaperCopy({ state, workspace, cacheWorkspaceId }: Sources) {
  const [telephone, setTelephone] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{
    request: Sources; date: string; amountDue: string; packet: Uint8Array; pensionAttachment?: Uint8Array; includesMedicalWorksheet: boolean;
  }>();
  const current = useRef<Sources | null>(null);
  const currentFederal = useMemo(() => readConfirmedSingleSeniorRetiree(state, workspace), [state, workspace]);

  useEffect(() => {
    current.current = { state, workspace, cacheWorkspaceId };
    return () => { current.current = null; };
  }, [state, workspace, cacheWorkspaceId]);

  async function prepare() {
    setPending(true);
    setReview(undefined);
    setError("");
    let request: Sources | null = null;
    try {
      const response = await fetch("/api/workspace/paper-rehearsal-blank?year=2025&form=oh-it1040-bundle", { cache: "no-store" });
      if (!response.ok) throw new Error("The private Ohio rehearsal form is unavailable.");
      const template = new Uint8Array(await response.arrayBuffer());
      request = current.current;
      if (!request) return;
      const saved = await readOhioSeniorRetireeSettlement(request.state, request.workspace, request.cacheWorkspaceId);
      const { income, result, filingDate, county } = saved;
      const includesMedicalWorksheet = !income.result.lines.medicalDeduction.isZero();
      let medicalWorksheet;
      if (includesMedicalWorksheet) {
        const worksheetResponse = await fetch(
          "/api/workspace/paper-rehearsal-blank?year=2025&form=oh-unreimbursed-medical-worksheet", { cache: "no-store" },
        );
        if (!worksheetResponse.ok) throw new Error("The final 2025 Ohio medical worksheet is unavailable.");
        medicalWorksheet = { template: new Uint8Array(await worksheetResponse.arrayBuffer()), amounts: income.result.medicalWorksheet };
      }
      const packet = await renderOhioOrdinarySeniorRetireePaper({
        template, income: income.result.lines, it1040: result, medicalWorksheet,
        identity: { ...income.federal.paper, telephone: telephone.trim().replace(/[ ()-]/gu, ""), county, districtCode: income.district.districtCode },
      });
      const latest = current.current;
      const changed = "The return or filing date changed during preparation. Review your current records and prepare the copy again.";
      if (!latest || latest.workspace.id !== request.workspace.id || latest.cacheWorkspaceId !== request.cacheWorkspaceId) {
        throw new Error(changed);
      }
      // The route can replace the workspace record after opening Advanced mode.
      // Verify both originals again against the replacement before exposing any download.
      if (latest !== request) {
        request = latest;
        const rechecked = await readOhioSeniorRetireeSettlement(latest.state, latest.workspace, latest.cacheWorkspaceId);
        if (rechecked.confirmation !== saved.confirmation) throw new Error(changed);
      }
      if (current.current !== latest || filingDate !== currentLocalCivilDate()) throw new Error(changed);
      const pensionAttachment = income.result.lines.retirementCredit.isZero() ? undefined : income.federal.pensionCopyB;
      setReview({ request: latest, date: filingDate, amountDue: result.line22_totalAmountDue.toFixed(0), packet, pensionAttachment, includesMedicalWorksheet });
    } catch (failure) {
      if (!request || current.current === request) {
        setError(failure instanceof Error ? failure.message : "Recheck the private Ohio forms and the current source records.");
      }
    } finally {
      setPending(false);
    }
  }

  if (!currentFederal || !state.sectionData["state-return"]?.ohioSeniorRetireeDistrict?.settlement?.confirmation) return null;
  const prepared = review?.request.state === state && review.request.workspace === workspace &&
    review.request.cacheWorkspaceId === cacheWorkspaceId && review.date === currentLocalCivilDate() ? review : undefined;
  return <section className="section-heading" aria-label="2025 Ohio retirement filing copy">
    <h3>2025 Ohio retirement filing copy</h3>
    <fieldset disabled={pending}>
      <TextFact label="Daytime telephone for Ohio IT 1040" value={telephone} onChange={value => { setError(""); setReview(undefined); setTelephone(value); }} />
    </fieldset>
    <button type="button" disabled={pending} onClick={() => void prepare()}>Prepare retirement Ohio IT 1040</button>
    {error && <p role="alert">{error}</p>}
    {prepared && <div onClickCapture={event => {
      if (prepared.date !== currentLocalCivilDate()) {
        event.preventDefault();
        setReview(undefined);
        setError("Reconfirm Ohio payments for today's filing date.");
      }
    }}>
      <p>Sign and date the Ohio IT 1040. Include the adjustment and credit schedules in the download when applicable.</p>
      {prepared.includesMedicalWorksheet && <p>Include the medical worksheet printed after the credit schedules to support your line 44 deduction.</p>}
      <p>Ohio amount due on {prepared.date} is {formatGuidedCurrency(prepared.amountDue)}. {prepared.amountDue !== "0" &&
        "Pay electronically on that date. Ohio may separately assess a late-filing or late-payment penalty."}</p>
      <p>Your earned-income school district has zero tax. Ohio recommends submitting a zero SD 100 to avoid a delinquency notice.</p>
      <ul>
        <li><Download bytes={prepared.packet} name="2025-ohio-it-1040.pdf" label="Download retirement Ohio IT 1040" /></li>
        {prepared.pensionAttachment && <li>
          <p>Include your verified Form 1099-R for the Ohio retirement income credit.</p>
          <Download bytes={prepared.pensionAttachment} name="2025-ohio-1099-r-attachment.pdf" label="Download original 1099-R for Ohio" />
        </li>}
      </ul>
    </div>}
  </section>;
}
