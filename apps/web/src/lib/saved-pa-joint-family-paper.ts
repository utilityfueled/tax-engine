import { TaxYearInputSchema } from "@/models/inputs";
import { calculatePAMarriedOrdinaryReturn } from "@/engine/state/pa-married-ordinary-return";
import { renderPAJointFamilyPaper } from "@/pdf/pa-joint-family-paper";
import { isActualDate } from "@/utils/civil-date";
import Decimal from "decimal.js";
import { prepareGuidedJointWageReturn } from "./guided-joint-wage-paper";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import { buildGuidedStateOriginals } from "./guided-state-engine-inputs";
import { prepareSavedJointWagePacket } from "./saved-joint-wage-paper";
import { inspectPennsylvaniaW2PaperOriginal } from "./uploaded-document-detection";

export async function prepareSavedPAJointFamilyPaper(args:Parameters<typeof prepareSavedJointWagePacket>[0]&{
  pa40:Uint8Array; sp:Uint8Array; phone:string; bothNoSuffixConfirmed:boolean; separatePayment:"none"|"mypath";
}) {
  const {state,workspace,observedThrough}=args;
  const family=prepareGuidedJointWageReturn(state);
  if(state.taxYear!==2025 || workspace.returnSummary.targetTaxYear!==2025 || state.segmentation.stateCode!=="PA" ||
      !family || !("refundableChild" in family.sources) || !("spouse" in family.paper) ||
      family.paper.originalW2s.length!==1 || !family.paper.spouse || !isActualDate(observedThrough)) {
    throw Error("Confirm the 2025 joint federal return with one wage earner and one qualifying child.");
  }
  const {paper}=family,spouse=paper.spouse;
  if(!spouse || !args.bothNoSuffixConfirmed || !/^\d{10}$/u.test(args.phone) || !/^\d{5}$/u.test(paper.zip) || paper.state!=="PA") {
    throw Error("Confirm the daytime telephone, both names without suffixes and the Pennsylvania mailing address.");
  }
  const input=buildGuidedStateOriginals(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state)),state);
  const sources=input.paMarriedOrdinarySources, timing=sources?.timing;
  if(!sources || sources.filingMode!=="J" || timing?.kind!=="expected" || timing.asOfDate!==observedThrough ||
      timing.filingDate<observedThrough || sources.residencySources || sources.care || sources.paymentSources ||
      sources.priorYearHistory || sources.owners.some(o=>Object.values(o.sp.categories).some(c=>c.status!=="known_none"))) {
    throw Error("Confirm both full-year Pennsylvania residency records, all Schedule SP income, and current expected filing dates.");
  }
  const calculated=calculatePAMarriedOrdinaryReturn(input,sources),r=calculated.returns[0];
  if(calculated.returns.length!==1 || !r || !r.workingCredit.credit.gt(0) || r.rev1630.penaltyRequired ||
      r.scheduleSP.dependents!==1 || r.refundDisposition.donations.length || r.refundDisposition.nextYearCredit.gt(0) ||
      !r.pa40.taxDue.isZero() || (r.pa40.totalAmountDue.gt(0) && !(r.pa40.totalAmountDue.eq(5)&&r.penaltyCode==="L")) ||
      args.separatePayment!==(r.pa40.totalAmountDue.gt(0)?"mypath":"none") ||
      (r.refundDisposition.refund.gt(0)&&r.refundDisposition.refund.lte(1))) {
    throw Error("Confirm the full state refund or separate myPATH payment for the late filing minimum.");
  }
  const federal=await prepareSavedJointWagePacket(args);
  const w2=federal.employeeCopyBs?.[0];
  if(!w2 || !("scheduleEic" in federal) || !federal.scheduleEic ||
      !calculated.federal.earnedIncomeCredit.eq(federal.lines["27a"]??"-1") ||
      !r.pa40.compensation.eq(federal.lines["1a"]??"-1")) throw Error("Match the state return to the current federal 1040 and original W-2.");
  const printed=await inspectPennsylvaniaW2PaperOriginal(new File([Uint8Array.from(w2)],"w2.pdf",{type:"application/pdf"}));
  const wage=input.w2s[0],source=paper.originalW2s[0],row=wage?.stateLocalSources?.stateRows[0];
  if (!printed || !row || !source || row.state!=="PA" || row.printedRow!==1 || row.employerStateIDStatus!=="reported" ||
      wage.stateLocalSources?.stateRows.length!==1 || wage.stateLocalSources.localRows.length || printed.otherStateRows?.length ||
      printed.localRows?.length || printed.suffix.trim() || row.employerStateID!==printed.employerStateId ||
      source.employeeSsn!==printed.employeeSsn || source.employerEin!==printed.employerEin ||
      !new Decimal(printed.stateWages).eq(row.wages) || !new Decimal(printed.stateWithholding).eq(row.withheld) ||
      !new Decimal(printed.wages).eq(wage.wages) || !new Decimal(printed.federalWithholding).eq(wage.federalWithheld) ||
      !new Decimal(printed.medicareWages??"-1").eq(row.wages)) throw Error("Match the original printed W-2 and the complete Pennsylvania wage and withholding row.");
  const child=input.taxpayer.dependents[0],record=state.federalOrdinaryPaperDraft?.jointWages?.child;
  if(!child?.dateOfBirth || !record || (record.relationship!=="Son" && record.relationship!=="Daughter")) throw Error("Confirm the child's identity, age and relationship.");
  return renderPAJointFamilyPaper({pa40:args.pa40,sp:args.sp,identity:{...paper,spouse},
    child:{name:(child.firstName+" "+child.lastName).toUpperCase(),age:2025-Number(child.dateOfBirth.slice(0,4)),
      relationship:record.relationship.toUpperCase(),ssn:child.ssn.replaceAll("-","")},
    phone:args.phone,result:r,federal:federal.form1040,w2});
}
