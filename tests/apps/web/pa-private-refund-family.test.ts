/** Spec: state/pa-ordinary-w2-private-paper.yaml (joint-resident-child-late-minimum). */
import {expect,it} from "vitest";
import {TaxYearInputSchema} from "@/models/inputs";
import {buildTaxInputFromGuidedData} from "@/lib/guided-interview-bridge";
import {confirmGuidedPAMarriedOrdinarySources} from "@/lib/guided-pa-married-ordinary-sources";
import {confirmJointWagePaperDraft} from "@/lib/guided-joint-wage-paper";
import {calculatePAMarriedOrdinaryReturn} from "@/engine/state/pa-married-ordinary-return";
import {paMarriedDependentCareFixture} from "../../fixtures/pa-married-dependent-care";
import {refundableJointInterview} from "../../fixtures/ordinary-joint-refundable";
import {createWorkspaceRecord,ingestFilesIntoWorkspace} from "@/lib/workspace-storage";
import {cacheWorkspaceDocumentFiles} from "@/lib/workspace-document-file-cache";
import {prepareUploadableFiles} from "@/lib/uploaded-document-detection";
import {prepareSavedPAJointFamilyPaper} from "@/lib/saved-pa-joint-family-paper";
import {sha256} from "@noble/hashes/sha2.js";
import {bytesToHex} from "@noble/hashes/utils.js";
import {printedRows} from "../../pdf/printed-page-text";
import {enterGuidedW2,drawOriginalW2,blankTemplate,saveAndReopen} from "./pa-private-paper-sources";
it.each([
  {wages:"23625",ss:"1464.75",medicare:"342.56",paWithheld:"725.29",stateRefund:"358",federalRefund:"8028",eic:"4328",wptc:"433",claimSP:true},
  {wages:"35000",ss:"2170.00",medicare:"507.50",paWithheld:"1074.50",stateRefund:"0",federalRefund:"7300",eic:"3600",wptc:"360",claimSP:false},
])("reopens the 2025 PA family earning $wages with its federal enclosure", async c => {
  const {state,family,personal,today}=refundableJointInterview(2025,"primary");
  state.segmentation.stateCode="PA";
  Object.assign(personal,{city:"Pittsburgh",state:"PA",zip:"15201"});
  const row=state.sectionData["income-w2"]?.entries[0];
  if (!row) throw Error("The fixture requires a wage statement.");
  const w={employer:row.employerName,ein:row.employerEin,employerAddress:"1 Test St Pittsburgh PA 15201",
    box1:c.wages+".00",box2:"2000.00",box4:c.ss,box6:c.medicare,state:"PA",stateId:"12345678",box16:c.wages+".00",box17:c.paWithheld,
    street:"11 Park St",cityLine:"Pittsburgh PA 15201"};
  enterGuidedW2(state,0,w);
  const {contents,file}=await drawOriginalW2(w,"Family W-2 2025.pdf");
  const workspace=ingestFilesIntoWorkspace(createWorkspaceRecord("pa-joint-family"),await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear=2025;
  const documentId=workspace.documents[0].id;
  await cacheWorkspaceDocumentFiles(workspace.id,[{documentId,file}]);
  state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,{...family,occupation:"Clerk",copyBDelivery:"uploaded-original",
    copyBDocumentId:documentId,attachment:{documentId,sha256:bytesToHex(sha256(contents))}});
  const input=TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const {sources}=paMarriedDependentCareFixture({wages:[c.wages],withholding:[c.paWithheld],care:false});
  sources.timing.filingDate=sources.timing.asOfDate=today;
  sources.dispositions[0].refundRequested=c.stateRefund;
  const confirmed=confirmGuidedPAMarriedOrdinarySources(input,sources);
  const result=calculatePAMarriedOrdinaryReturn(input,confirmed);
  state.sectionData["state-return"]={stateEstimatedPayments:[],additionalStateWithholding:"",paMarriedOrdinarySources:confirmed};
  const args={state:saveAndReopen(workspace.id,state),workspace,cacheWorkspaceId:workspace.id,template:await blankTemplate("f1040"),
    schedule8812Template:await blankTemplate("f1040s8"),scheduleEicTemplate:await blankTemplate("f1040sei"),
    observedThrough:today,pa40:await blankTemplate("pa-40"),sp:await blankTemplate("pa-schedule-sp"),bothNoSuffixConfirmed:true,
    phone:"4125550111",separatePayment:c.claimSP?"none" as const:"mypath" as const,refundElection:{taxYear:2025 as const,refundAmount:c.federalRefund,routingNumber:"021000021",
      accountNumber:"0007654",accountType:"checking" as const,confirmed:true as const}};
  await expect(prepareSavedPAJointFamilyPaper({...args,phone:"123"})).rejects.toThrow(/telephone/);
  await expect(prepareSavedPAJointFamilyPaper({...args,observedThrough:"2026-01-01"})).rejects.toThrow(/filing dates/);
  if (c.claimSP) await expect(prepareSavedPAJointFamilyPaper({...args,sp:args.pa40})).rejects.toThrow(/official 2025/);
  await expect(prepareSavedPAJointFamilyPaper({...args,separatePayment:c.claimSP?"mypath":"none"})).rejects.toThrow(/payment/);
  const prior=await prepareSavedPAJointFamilyPaper({...args,state});
  const packet=await prepareSavedPAJointFamilyPaper(args);
  const numbers=c.claimSP?[1,2,3,4,5,6]:[1,2,3,4];
  const priorPages=await printedRows(prior.stateAndFederal,numbers);
  const pages=await printedRows(packet.stateAndFederal,numbers);
  const printedPositions=(sheets:typeof pages)=>sheets.map(page=>page.map(({str,transform})=>({str,transform})));
  expect(printedPositions(pages)).toEqual(printedPositions(priorPages));
  expect(Buffer.from(packet.originalW2).equals(contents)).toBe(true);
  for(const [page,values] of (c.claimSP?[["23625"],["725","363","1088","5","358"],["111223333","234567888","345678910"],
    ["23625","725","0.50","363"],["23625"],["4328","8028"]]:[["35000"],["1075","5","L"],["35000"],["3600","7300"]]).entries()){
    for(const v of values)expect(pages[page].some(row=>row.str===v),`page ${page+1}: ${v}`).toBe(true);
  }
  expect(result.federal.earnedIncomeCredit.toFixed()).toBe(c.eic);
  expect(result.returns[0].workingCredit.credit.toFixed()).toBe(c.wptc);
});
