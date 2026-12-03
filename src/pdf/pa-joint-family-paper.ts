/** Spec: state/pa-ordinary-w2-private-paper.yaml (joint-resident-child-late-minimum). */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFArray, PDFButton, PDFCheckBox, PDFDict, PDFDocument, PDFName, PDFRef, PDFStream,
  StandardFonts, concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState } from "pdf-lib";
import type { PAMarriedOrdinaryReturnProjection } from "@/engine/state/pa-married-ordinary-return.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { flattenForm } from "./flatten-form.js";
import { PA_40_FIELDS as F, preparePA40OfficialWidget, selectPA40OfficialWidget } from "./mappings/2025/pa-40-fields.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

interface Person { firstName:string; middleInitial?:string; lastName:string; ssn:string; occupation:string }
interface FilingIdentity extends Person {
  spouse:Person; street:string; apt?:string; city:string; state:string; zip:string;
}
interface Child { name:string; age:number; relationship:string; ssn:string }

async function template(bytes:Uint8Array, expected:string) {
  if (bytesToHex(sha256(bytes))!==expected) throw Error("Load the official 2025 Pennsylvania blank for this return.");
  return PDFDocument.load(bytes);
}
const upper=(s:string)=>s.trim().replace(/\s+/gu," ").toUpperCase();
const full=(p:Person)=>[p.firstName,p.middleInitial??"",p.lastName].filter(Boolean).map(upper).join(" ");

async function scheduleSP(bytes:Uint8Array, p:FilingIdentity, child:Child, r:PAMarriedOrdinaryReturnProjection) {
  const doc=await template(bytes,"cf8c6d0b819f90fa56993f0647895e7e4000e36e42607c36a6a89d9170d82a5b");
  const font=await doc.embedFont(StandardFonts.Helvetica);
  // Several official widgets have duplicate names. The pinned blank fixes these
  // physical widget IDs and their printed rectangles, including the printed SSNs.
  function cell(id:number) {
    const widget=doc.context.lookup(PDFRef.of(id),PDFDict);
    const rect=widget.lookup(PDFName.of("Rect"),PDFArray).asRectangle();
    return {widget,rect,page:doc.getPage(id>=980?0:1)};
  }
  function write(id:number,value:string) {
    const {rect,page}=cell(id);
    const size=Math.min(9,(rect.width-3)/Math.max(1,font.widthOfTextAtSize(value,1)));
    if (size<6) throw Error("The complete identity or amount will not fit on Schedule SP.");
    page.drawText(value,{x:rect.x+1.5,y:rect.y+(rect.height-size)/2+1,font,size});
  }
  function select(id:number,value:string) {
    const {widget,rect,page}=cell(id);
    const ap=widget.lookup(PDFName.of("AP"),PDFDict).lookup(PDFName.of("N"),PDFDict);
    const stream=ap.lookup(PDFName.of(value));
    if(!(stream instanceof PDFStream)) throw Error("The official Schedule SP oval is missing.");
    const box=stream.dict.lookup(PDFName.of("BBox"),PDFArray).asRectangle();
    const key=page.node.newXObject("Selected",doc.context.register(stream));
    page.pushOperators(pushGraphicsState(),concatTransformationMatrix(rect.width/box.width,0,0,rect.height/box.height,
      rect.x-rect.width*box.x/box.width,rect.y-rect.height*box.y/box.height),drawObject(key),popGraphicsState());
  }
  write(986,full(p));write(987,p.ssn);write(988,full(p.spouse));write(989,p.spouse.ssn);
  select(992,"No");select(1001,"3");select(1002,"3");
  write(1012,child.name);write(1013,String(child.age));write(1014,child.relationship);write(1015,child.ssn);
  write(1048,"1");write(204,full(p));write(200,p.ssn);
  const sp=r.scheduleSP;
  // J uses Column A, including the chart percentage as a decimal on line 15.
  for (const [id,value] of [[187,r.pa40.compensation.toFixed(0)],[190,sp.eligibilityIncome.toFixed(0)],
    [220,sp.taxLiability.toFixed(0)],[217,"0"],[221,sp.taxLiabilityAfterOtherStateTaxes.toFixed(0)],
    [225,sp.forgivenessPercentage.div(100).toFixed(2)],[216,sp.taxForgivenessCredit.toFixed(0)]] as const) write(id,value);
  for(const page of doc.getPages()) {page.node.delete(PDFName.of("Annots"));page.node.delete(PDFName.of("AA"));}
  return doc;
}

export async function renderPAJointFamilyPaper(args:{pa40:Uint8Array;sp:Uint8Array;identity:FilingIdentity;child:Child;
  phone:string;result:PAMarriedOrdinaryReturnProjection;federal:Uint8Array;w2:Uint8Array}) {
  const {identity:p,result:r}=args, s=p.spouse, pa=r.pa40;
  const doc=await template(args.pa40,"fcd7648601f3ce5a7a258be49c54aa1c604e1c61c1fe9175351451ac6087d8b3");
  removeTrustedTemplateLegacyFormData(doc);
  const form=doc.getForm(),write=await officialPaperTextWriter(doc);
  for(const field of form.getFields()) {
    if(field instanceof PDFButton && field.acroField.getWidgets().every(widget=>(widget.getFlags()&4)===0))form.removeField(field);
    else if(field instanceof PDFCheckBox) preparePA40OfficialWidget(form,field.getName());
  }
  const fields:Record<string,string>={
    [F.primaryFirstName]:p.firstName,[F.primaryMiddleInitial]:p.middleInitial??"",[F.primaryLastName]:p.lastName,[F.primarySSN]:p.ssn,
    [F.spouseFirstName]:s.firstName,[F.spouseMiddleInitial]:s.middleInitial??"",[F.spouseLastName]:upper(s.lastName)===upper(p.lastName)?"":s.lastName,
    [F.spouseSSN]:s.ssn,[F.yourOccupation]:p.occupation,[F.spouseOccupation]:s.occupation,[F.addressLine1]:p.apt||p.street,
    [F.addressLine2]:p.apt?p.street:"",[F.city]:p.city,[F.state]:p.state,[F.zip]:p.zip,[F.phone]:args.phone,
    [F.schoolCode]:r.schoolDistrictCode,[F.schoolDistrictName]:r.schoolDistrictName,[F.page2Names]:full(p)+" & "+full(s),
    [F.line1a]:pa.compensation.toFixed(0),[F.line1c]:pa.netCompensation.toFixed(0),[F.line9]:pa.totalPATaxableIncome.toFixed(0),
    [F.line11]:pa.adjustedPATaxableIncome.toFixed(0),[F.line12]:pa.taxLiability.toFixed(0),[F.line13]:pa.stateWithholding.toFixed(0),
    [F.line24]:pa.totalPaymentsAndCredits.toFixed(0),[F.line25]:pa.useTax.toFixed(0),[F.line28]:pa.totalAmountDue.toFixed(0),
  };
  selectPA40OfficialWidget(form,F.residencyStatus,"1");selectPA40OfficialWidget(form,F.filingStatus,"2");
  if(r.scheduleSP.taxForgivenessCredit.gt(0)) {
    selectPA40OfficialWidget(form,F.taxForgiveness,"2");
    Object.assign(fields,{[F.dependents]:"1",[F.line20]:r.scheduleSP.eligibilityIncome.toFixed(0),[F.line21]:r.scheduleSP.taxForgivenessCredit.toFixed(0)});
  }
  if(r.penaltyCode==="L") Object.assign(fields,{[F.line27Code]:"L",[F.line27]:pa.penaltiesAndInterest.toFixed(0)});
  if(pa.totalAmountDue.isZero()) fields[F.line29]=pa.netOverpayment.toFixed(0);
  if(r.refundDisposition.refund.gt(0)) fields[F.line30]=r.refundDisposition.refund.toFixed(0);
  for(const [name,value] of Object.entries(fields)) if(value) write(name,upper(value));
  await flattenForm(form,{requireCurrentAppearances:true});
  const out=await PDFDocument.create();
  const add=async (source:PDFDocument,pages:number[])=>{
    for(const n of pages){source.getPage(n).node.delete(PDFName.of("Annots"));source.getPage(n).node.delete(PDFName.of("AA"));}
    for(const page of await out.copyPages(source,pages)) out.addPage(page);
  };
  await add(doc,[0,1]);
  if(r.scheduleSP.taxForgivenessCredit.gt(0)) await add(await scheduleSP(args.sp,p,args.child,r),[0,1]);
  const federal=await PDFDocument.load(args.federal);
  if(federal.getPageCount()!==2) throw Error("Both pages of the confirmed federal Form 1040 are required.");
  await add(federal,[0,1]);
  // Copy B may contain printable AcroForm data. Preserve the original attachment bytes separately.
  return {stateAndFederal:await out.save(),originalW2:args.w2,estimatedWorkingCredit:r.workingCredit.credit.toFixed(0)};
}
