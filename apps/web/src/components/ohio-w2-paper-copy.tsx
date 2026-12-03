"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { computeGuidedPreview } from "@/lib/guided-preview-compute";
import { isSeparateStatePreview } from "@/lib/guided-interview-bridge";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import type { OhioW2PaperCopy, OhioW2PaperDetails } from "@/pdf/ordinary-w2-paper-oh1040";

const fields = [
  ["firstName", "Employee first name"], ["middleInitial", "Middle initial, if any"], ["lastName", "Employee last name"],
  ["ssn", "Box a · Employee SSN"], ["employerEin", "Box b · Employer EIN"],
  ["wages", "Box 1 · Wages"], ["federalWithheld", "Box 2 · Federal income tax withheld"],
  ["ohioEmployerID", "Box 15 · Employer Ohio ID, including every digit"], ["stateWages", "Box 16 · Ohio wages"],
  ["stateWithheld", "Box 17 · Ohio income tax withheld"],
] as const;
const secondFields = [
  ["employerEin", "Box b · Employer EIN"], ["wages", "Box 1 · Wages"], ["federalWithheld", "Box 2 · Federal income tax withheld"],
  ["ohioEmployerID", "Box 15 · Employer Ohio ID, including every digit"], ["stateWages", "Box 16 · Ohio wages"],
  ["stateWithheld", "Box 17 · Ohio income tax withheld"],
] as const;
const emptyCopy: OhioW2PaperCopy = { employerEin: "", ohioEmployerID: "", wages: "", federalWithheld: "", stateWages: "", stateWithheld: "" };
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
  const draft = state.federalOrdinaryPaperDraft;
  const entries = state.sectionData["income-w2"]?.entries ?? [];
  const joint = state.segmentation.filingStatus === "mfj" && draft?.confirmation && (draft.jointWages?.onlyWagesConfirmed === true ||
    (entries.length === 2 && draft.jointWages?.child?.ordinaryWagesAndChildCreditOnly === true && !draft.jointWages.secondChild))
    && (entries.length === 1 ? Boolean(draft.jointWages?.noIncomeSpouse) : entries.length === 2 && Boolean(draft.secondW2));
  if (state.taxYear !== 2025 || workspace.returnSummary.targetTaxYear !== 2025 || state.segmentation.stateCode !== "OH"
    || (state.segmentation.filingStatus !== "single" && !joint)) return null;
  return <OhioPrivatePaperForm {...props} />;
}

function OhioPrivatePaperForm({ state, workspace, cacheWorkspaceId }: Props) {
  const [paper, setPaper] = useState(empty);
  // Spec state/oh-w2-paper-extensions.yaml#saved-two-employers: a second employer confirmed on the federal path.
  // A mover's W-2 from an employer in the other state has no Ohio row and no Ohio Copy 2 (spec state/oh-mover-paper.yaml#two-employers).
  const wageEntries = state.sectionData["income-w2"]?.entries ?? [];
  const stateRows = wageEntries[0]?.stateLocalSources?.stateRows;
  const dualStateWage = wageEntries.length === 1 && stateRows?.length === 2 &&
    stateRows.some(row => row.state === "OH") && stateRows.some(row => row.state === "PA");
  const twoEmployers = wageEntries.length === 2 && wageEntries.every(entry => entry.state === "OH" || entry.stateLocalSources?.stateRows.some(row => row.state === "OH"));
  // Spec state/oh-mover-paper.yaml: a part-year resident or nonresident also needs the IT NRC page.
  const residency = state.sectionData["personal-info"]?.stateResidency;
  const needsSchool = Boolean(state.sectionData["state-return"]?.ohioSchoolDistrict);
  const schoolBalance = state.sectionData["state-return"]?.ohioSchoolDistrict?.payments.remainingTaxPayment.status === "expected_payment";
  const exactSchool = useMemo(() => {
    if (!needsSchool || schoolBalance) return false;
    const metrics = computeGuidedPreview(state)?.state;
    const school = isSeparateStatePreview(metrics) ? undefined : metrics?.schoolDistrict;
    return school?.tax !== undefined && school.tax !== "0" && school.tax === school.withholding &&
      school.overpayment === "0" && school.amountOwed === "0";
  }, [needsSchool, schoolBalance, state]);
  const mover = residency === "part-year" || residency === "nonresident";
  const [second, setSecond] = useState(emptyCopy);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [prepared, setPrepared] = useState<{ school?: { url: string; refund: string; amountDue: string; paymentMethod?: OhioW2PaperDetails["schoolPaymentMethod"] }; url: string; refund: string; amountDue: string; pageCount: number; state: GuidedFlowState; workspace: ReturnWorkspaceRecord } | null>(null);
  const request = useRef(0);
  useEffect(() => {
    setPaper(empty);
    setSecond(emptyCopy);
    setPrepared(null);
    setError("");
    setPending(false);
    return () => { request.current += 1; };
  }, [state, workspace, cacheWorkspaceId]);
  useEffect(() => () => { if (prepared) { URL.revokeObjectURL(prepared.url); if (prepared.school) URL.revokeObjectURL(prepared.school.url); } }, [prepared]);
  function edit(key: keyof typeof empty, value: string | boolean) {
    setPaper(current => ({ ...current, confirmed: false, [key]: value }));
    setPrepared(null);
    setError("");
  }
  function editSecond(key: keyof OhioW2PaperCopy, value: string) {
    setSecond(current => ({ ...current, [key]: value }));
    setPaper(current => ({ ...current, confirmed: false }));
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
      const nrc = mover ? await fetch("/api/workspace/paper-rehearsal-blank?year=2025&form=oh-it-nrc", { cache: "no-store" }) : null;
      if (nrc && !nrc.ok) throw new Error("The official 2025 Ohio IT NRC is unavailable.");
      const schoolForm = needsSchool ? await fetch("/api/workspace/paper-rehearsal-blank?year=2025&form=oh-sd100-bundle", { cache: "no-store" }) : null;
      if (schoolForm && !schoolForm.ok) throw new Error("The official 2025 Ohio school district form is unavailable.");
      const result = await prepareSavedOhioW2PaperPacket({ state, workspace, cacheWorkspaceId,
        paper: twoEmployers ? { ...paper, additionalCopies: [second] } : paper, template: new Uint8Array(await blank.arrayBuffer()),
        ...(schoolForm ? { schoolTemplate: new Uint8Array(await schoolForm.arrayBuffer()) } : {}),
        ...(nrc ? { nrcTemplate: new Uint8Array(await nrc.arrayBuffer()) } : {}) });
      if (request.current === id) {
        const pdfUrl = (bytes: Uint8Array) => URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: "application/pdf" }));
        const sd = "schoolReturn" in result ? result.schoolReturn : null;
        if (sd && exactSchool !== (sd.amountDue === "0" && sd.refund === "0")) {
          throw new Error("Review the current school settlement and both Ohio account records.");
        }
        setPrepared({ state, workspace, refund: result.refund, amountDue: result.amountDue, pageCount: result.pageCount, url: pdfUrl(result.packet),
          ...(sd ? { school: { url: pdfUrl(sd.packet), refund: sd.refund, amountDue: sd.amountDue, paymentMethod: sd.paymentMethod } } : {}) });
      }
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
    {state.segmentation.filingStatus === "mfj" ? <p>{twoEmployers ? "Enter each employee’s original Ohio Copy 2 in the same order as on the federal return. If you qualify for the joint filing credit, the packet includes a statement of each spouse’s wages." : "For a married couple claiming a refund who lived together in Ohio all year, with one W-2 and no income for the other spouse. Enter the employee’s Ohio Copy 2."} Both spouses must sign and date page two.</p> : <p>For a full-year resident with one or two W-2s reporting Ohio withholding and a refund, or a balance of $500 or less paid with the return. You can include Box 1 interest from one domestic bank statement confirmed in the federal interview. Ohio mails paper-return refunds to the address on the return.</p>}
    {dualStateWage && !mover && <p>For a W-2 that shows Ohio and Pennsylvania withholding, enter only the Ohio row below.</p>}
    {mover && <p>Part-year resident or nonresident: the return adds the IT NRC (nonresident credit) page with your Ohio residence dates. Enter Box 16 and Box 17 from the Ohio row of your W-2 only.</p>}
    <fieldset disabled={pending}>
      <legend>Your employer-issued 2025 W-2 Copy 2 for Ohio</legend>
      {fields.map(input)}
    </fieldset>
    {twoEmployers && <fieldset disabled={pending}>
      <legend>{state.segmentation.filingStatus === "mfj" ? "Second employee’s 2025 W-2 Copy 2 for Ohio" : "Your second employer’s 2025 W-2 Copy 2 for Ohio"}</legend>
      {state.segmentation.filingStatus === "mfj" && fields.slice(0, 4).map(([key, label]) => <label key={key}>{label}
        <input autoComplete="off" value={second[key] ?? ""} onChange={event => editSecond(key, event.target.value)} /></label>)}
      {secondFields.map(([key, label]) => <label key={key}>{label} <input autoComplete="off" value={second[key]} onChange={event => editSecond(key, event.target.value)} /></label>)}
    </fieldset>}
    {state.federalOrdinaryPaperDraft?.jointWages?.child?.ordinaryWagesAndChildCreditOnly && <fieldset disabled={pending}>
      <legend>Ohio Schedule of Dependents</legend>
      <p>Child’s middle initial on the Ohio schedule: {state.federalOrdinaryPaperDraft.jointWages.child.ohioMiddleInitial?.trim().toUpperCase() || "None"}.</p>
      <label><input type="checkbox" checked={paper.dependentRecordConfirmed ?? false}
        onChange={event => edit("dependentRecordConfirmed", event.target.checked)} /> I checked the child’s full name, middle initial or absence of one, SSN, date of birth and relationship
        against the child’s records and our federal return. We have no other Ohio deductions or credits.</label>
    </fieldset>}
    <fieldset disabled={pending}>
      <legend>Mailing address and telephone for your Ohio return</legend>
      {contact.map(input)}
      {needsSchool && <label><input type="checkbox" checked={paper.schoolWithholdingConfirmed ?? false} onChange={event => edit("schoolWithholdingConfirmed", event.target.checked)} />
        I checked each printed W-2 school district, Box 18 wages and Box 19 withholding against my school records. {!schoolBalance && !exactSchool && "I want the full school refund by mailed check."}</label>}
      {schoolBalance && <label>How will you pay the school district balance?
        <select value={paper.schoolPaymentMethod ?? ""} onChange={event => edit("schoolPaymentMethod", event.target.value)}>
          <option value="">Choose a payment method</option><option value="paper-check">Check or money order with my return</option>
          <option value="electronic">Pay Ohio electronically</option>
        </select>
      </label>}
      <label><input type="checkbox" checked={paper.confirmed} onChange={event => edit("confirmed", event.target.checked)} />
        I checked the mailing address and telephone. I have each original Ohio Copy 2 shown above and will include it after the state schedules.</label>
      <button type="button" className="utility-button" disabled={!paper.confirmed || pending} onClick={() => void prepare()}>
        {pending ? "Preparing Ohio papers…" : "Prepare Ohio IT 1040 and Schedule of Withholding"}
      </button>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {latest && <>
      <p><a href={latest.url} download="2025-Ohio-IT1040-and-Withholding.pdf">Download Ohio IT 1040 and Schedule of Withholding</a></p>
      {latest.school && <><p><a href={latest.school.url} download="2025-Ohio-SD100-and-School-Withholding.pdf">Download Ohio SD 100 and Schedule of School District Withholding</a></p>
        {latest.school.paymentMethod ? <>
          <p>School district balance due on SD 100 line 18 is ${latest.school.amountDue}. Sign and date page two.</p>
          {latest.school.paymentMethod === "paper-check"
            ? <p>Check the amount and your details on page five, print in black ink and cut out the school district payment coupon. Make your check or money order payable to School District Income Tax. On the memo line write 2025, SD 100, the last four digits of your SSN and your district number. Mail the signed school return, coupon and payment together to the payment-included address on page two by April 15, 2026.</p>
            : <p>Pay the full school district amount by the confirmed payment date at <a href="https://tax.ohio.gov/pay">Ohio’s payment service</a>. Mail the signed school return separately to the no-payment address printed on page two.</p>}
          <p>Place the employer statements showing school withholding after the school schedule.</p>
        </> : latest.school.refund === "0"
          ? <p>Your school withholding exactly covers your district tax. No school payment or refund is due. Sign and date page two and mail the school return separately to the no-payment address on that page. Place your employer statements showing school withholding after the school schedule.</p>
          : <p>School district refund: ${latest.school.refund}. Sign and date SD 100 page two and mail the school return separately to the no-payment address printed on that page. Place copies of the employer statements showing school withholding after the school schedule.</p>}</>}
      {late && <p>Ohio may assess a separate late-filing penalty after receiving your return.</p>}
      {late && latest.amountDue !== "0"
        ? <p>Balance due: ${latest.amountDue}, including interest through {String(timing?.expectedDate)}. Pay the full amount electronically on that date. Ohio may assess a separate late-payment penalty.</p>
        : latest.amountDue === "0"
        ? <p>{latest.refund === "0" ? "No payment is required and Ohio will not issue a refund." : `Requested refund: $${latest.refund}.`}</p>
        : <p>Balance due: ${latest.amountDue} (IT 1040 line 22), due by April 15, 2026. Pay by electronic check or card at tax.ohio.gov/pay, or by check or money order payable to &quot;Ohio Treasurer of State&quot; with an Ohio Universal Payment Coupon (OUPC); write the tax year, &quot;IT 1040&quot; and the last four digits of your SSN on the memo line. Do not mail cash.</p>}
      <p>Print all {latest.pageCount === 4 ? "four" : latest.pageCount === 7 ? "seven" : latest.pageCount} pages. Sign and date IT 1040 page two and place each employer-issued Copy 2 after the last page. Leave the pages unstapled.</p>
      {dualStateWage && !mover && <p>If claiming a refund of Pennsylvania withholding, attach a copy of the filed Ohio IT 1040 pages one and two to your PA-40. Keep the Ohio schedules with your Ohio return.</p>}
    </>}
  </section>;
}
