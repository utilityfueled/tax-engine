"use client";
import { useEffect, useId, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import {currentLocalCivilDate} from "@/utils/civil-date";
import type {GuidedFlowState} from "@/lib/guided-interview-flow";
import type {prepareSavedPAJointFamilyPaper} from "@/lib/saved-pa-joint-family-paper";

interface Props {state:GuidedFlowState;workspace:ReturnWorkspaceRecord;cacheWorkspaceId:string|null;refundElection:OrdinaryW2RefundElection}
type Packet=Awaited<ReturnType<typeof prepareSavedPAJointFamilyPaper>>;

export function PAJointFamilyPaperCopy(props:Props) {
  const {state,workspace,cacheWorkspaceId,refundElection}=props;
  const id=useId(),[phone,setPhone]=useState(""),[noSuffix,setNoSuffix]=useState(false);
  const [payment,setPayment]=useState<""|"none"|"mypath">("");
  const [pending,setPending]=useState(false),[error,setError]=useState("");
  const [packet,setPacket]=useState<Packet|null>(null),[href,setHref]=useState(""),[w2Href,setW2Href]=useState("");
  useEffect(()=>{
    if(!packet){setHref("");setW2Href("");return;}
    const url=(bytes:Uint8Array)=>URL.createObjectURL(new Blob([Uint8Array.from(bytes)],{type:"application/pdf"}));
    const forms=url(packet.stateAndFederal),original=url(packet.originalW2);setHref(forms);setW2Href(original);
    return ()=>{URL.revokeObjectURL(forms);URL.revokeObjectURL(original);};
  },[packet]);
  if(!state.sectionData["state-return"]?.paMarriedOrdinarySources?.sourceFactsConfirmed) return <p>Confirm both spouses’ Pennsylvania sources in State Return to prepare the joint state packet.</p>;
  async function prepare() {
    if(!payment)return;
    setError("");setPacket(null);setPending(true);
    try{
      const blank=async (form:string)=>{
        const response=await fetch(`/api/workspace/paper-rehearsal-blank?year=2025&form=${form}`,{cache:"no-store"});
        if(!response.ok)throw Error("The official 2025 blank is unavailable.");
        return new Uint8Array(await response.arrayBuffer());
      };
      const [template,schedule8812Template,scheduleEicTemplate,pa40,sp]=await Promise.all(["f1040","f1040s8","f1040sei","pa-40","pa-schedule-sp"].map(blank));
      const {prepareSavedPAJointFamilyPaper}=await import("@/lib/saved-pa-joint-family-paper");
      setPacket(await prepareSavedPAJointFamilyPaper({state,workspace,cacheWorkspaceId,template,schedule8812Template,scheduleEicTemplate,pa40,sp,
        refundElection,observedThrough:currentLocalCivilDate(),phone:phone.replace(/[()\s-]/gu,""),bothNoSuffixConfirmed:noSuffix,separatePayment:payment}));
    }catch(cause){setError(cause instanceof Error?cause.message:"The joint Pennsylvania return could not be prepared.");}
    finally{setPending(false);}
  }
  return <section aria-labelledby={id}>
    <h3 id={id}>Pennsylvania joint paper return</h3>
    <fieldset disabled={pending} onChange={()=>{setPacket(null);setError("");}}>
      <label>Daytime telephone <input type="tel" value={phone} onChange={e=>setPhone(e.target.value)} /></label>
      <label><input type="checkbox" checked={noSuffix} onChange={e=>setNoSuffix(e.target.checked)}/> Neither spouse has a name suffix.</label>
      <label>State payment <select value={payment} onChange={e=>setPayment(e.target.value as typeof payment)}>
        <option value="">Choose payment treatment</option><option value="none">The PA-40 shows no payment due</option>
        <option value="mypath">I will pay the $5 late filing penalty separately through myPATH</option>
      </select></label>
      <button type="button" disabled={!phone||!noSuffix||!payment} onClick={()=>void prepare()}>Prepare Pennsylvania joint paper return</button>
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    {packet&&href&&w2Href&&<><p><a href={href} download="pa-joint-return-and-federal-copy-2025.pdf">Download PA-40, applicable Schedule SP and federal Form 1040 copy</a></p>
      <p><a href={w2Href} download="pa-w2-attachment-2025.pdf">Download original W-2 to enclose with the Pennsylvania return</a></p>
      <p>Both spouses sign and date the PA-40. Pennsylvania determines the Working Pennsylvanians Tax Credit from the enclosed federal return. The estimated credit is ${packet.estimatedWorkingCredit}. A local earned income tax return is separate.</p></>}
  </section>;
}
