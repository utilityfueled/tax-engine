import {PDFDocument} from "pdf-lib";
import {sha256} from "@noble/hashes/sha2.js";
import {bytesToHex} from "@noble/hashes/utils.js";
import type {calculateOrdinaryW2WithSideBusiness} from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import {roundDollar} from "@/utils/decimal.js";
import {flattenForm} from "./flatten-form.js";
import {removeTrustedTemplateLegacyFormData} from "./trusted-review-template-cleanup.js";
import {officialPaperTextWriter} from "./official-paper-text.js";

const hashes = {
  "2025": {
    "scheduleC": "ddf401dbe060467d39f90ad2abf645df1de31512821a150dc68a3882bbf19716",
    "scheduleSE": "05bc2b3e1dfca65d8c6fc6d652af4fa3736e953c6575d6e9f82590484677d347",
    "schedule1": "8dafec719f6a4716c259a2bdaca546d9bb9e262d1eabef885fe116a7327458fa",
    "schedule2": "64d867b683334cfc533993e37ccb0d143449ec29428a78206be2e4de333941e8",
    "form8995": "55380ad230303e1586ce97f0f224265b8337ad18c9204f0fb7325e95a76b5cde"
  },
  "2026": {
    "scheduleC": "cc44e7d1150e54d991835814c1191f60a32617730ca9e50e6f532b51293a86b4",
    "scheduleSE": "a42f5a19c0e84a966a49b5f4ca021d3f49c4fda2e087da0b00bf2003525f8655",
    "schedule1": "975a0829bf951d2fd8e9120a7e24b795eed4d7651b0fd5969cca2c7188cb62c7",
    "schedule2": "f77ecdf5d4cd5096e544e4f93c3263bbb0bd444f4dc20b08c627b6d01190ae88",
    "form8995": "d698390e2990de21b8df9ccb485f9309b817707d4871581118337bf7c1b14fd8"
  }
};
type Form = keyof typeof hashes[2025];
export type SideBusinessTemplates = Record<Form,Uint8Array>;
type Money = {toFixed(p?:number):string};
type Values = [page:1|2, widget:string, value:string|true][];
export async function renderOrdinarySideBusinessAttachments(year:2025|2026, templates:SideBusinessTemplates, name:string,ssn:string,
  activity:string,code:string,result:ReturnType<typeof calculateOrdinaryW2WithSideBusiness>) {
  const {scheduleC:c,scheduleSE:se,form8995:q,form1040}=result;
  async function render(formName:Form,values:Values) {
    const blank=Uint8Array.from(templates[formName]);
    if (bytesToHex(sha256(blank))!==hashes[year][formName]) throw new Error("Restore the verified annual "+formName+" blank.");
    const doc=await PDFDocument.load(blank); removeTrustedTemplateLegacyFormData(doc);
    const form=doc.getForm(),write=await officialPaperTextWriter(doc);
    const fields=form.getFields().map(f=>f.getName());
    for(const [page,widget,value] of values) {
      const suffix=widget+"[0]";
      const hits=fields.filter(n=>n.includes(".Page"+page+"[0].") && (n.endsWith("."+suffix) || n.endsWith("."+widget)));
      if(hits.length!==1) throw new Error("Check the original "+formName+" field "+widget);
      if(value===true)form.getCheckBox(hits[0]).check(); else write(hits[0],value);
    }
    await flattenForm(form,{requireCurrentAppearances:true});
    return doc.save();
  }
  const annual=(a:string,b:string)=>year===2025?a:b;
  const header=(padded:boolean):Values=>[[1,padded?"f1_01":"f1_1",name],[1,padded?"f1_02":"f1_2",ssn]];
  const entries=(values:[string,Money][]):Values=>values.map(([f,v])=>[1,f,v.toFixed(0)]);
  const scheduleC=render("scheduleC",[...header(false),[1,"f1_3",activity],[1,"f1_4",code],[1,"c1_1[0]",true],
    [1,"c1_2[0]",true],[1,"c1_4[1]",true],...entries([
      [annual("f1_10","f1_13"),c.grossReceipts],[annual("f1_12","f1_15"),c.netReceipts],
      [annual("f1_14","f1_17"),c.grossProfit],[annual("f1_16","f1_19"),c.grossIncome],
      [annual("f1_33","f1_38"),c.totalExpenses],[annual("f1_41","f1_46"),c.totalExpenses],
      [annual("f1_42","f1_47"),c.tentativeProfit],[annual("f1_46","f1_51"),c.netProfit]])]);
  const mapSE:Record<string,string>={"2":"f1_5","3":"f1_6","4a":"f1_7","4c":"f1_9","6":"f1_12","8a":"f1_14","8d":"f1_17",
    "9":"f1_18","10":"f1_19","11":"f1_20","12":"f1_21","13":"f1_22"};
  const seLines=se.perTaxpayer[0]?.lines??se.lines;
  const scheduleSE=render("scheduleSE",[...header(false),...entries(Object.entries(mapSE).map(([line,id])=>{
    const entry=seLines.find(e=>e.line===line);if(!entry)throw new Error("Missing Schedule SE line "+line);return [id,entry.value];
  }))]);
  const schedule1=render("schedule1",[...header(true),[1,"f1_07",form1040.lines["8"]],[1,"f1_38",form1040.lines["8"]],
    [2,"f2_05",form1040.lines["10"]],[2,"f2_30",form1040.lines["10"]]]);
  const schedule2Values:Values=[...header(true),[1,"f1_15",se.totalSETax.toFixed()],[2,annual("f2_24","f2_20"),se.totalSETax.toFixed()]];
  if(year===2026)schedule2Values.push([2,"f2_07",se.totalSETax.toFixed()]);
  const schedule2=render("schedule2",schedule2Values);
  const qbiValues:Values=[...header(year===2025),[1,annual("f1_03","f1_3"),name],[1,annual("f1_04","f1_4"),ssn],[1,annual("f1_05","f1_5"),q.qbiAmounts[0].toFixed()]];
  // Historical engine audit labels predate the final Form 8995 line numbering.
  // The printed form uses the named business and REIT/PTP components directly.
  const standardValues=[q.totalQBI,"0",q.totalQBI,q.qbiComponent,q.reitPTPAmount,"0",q.netReitPtpAmount,q.reitPTPComponent,
    q.combinedComponent,q.taxableIncomeBeforeQBI,q.netCapitalGainAmount,q.taxableIncomeBeforeQBI.minus(q.netCapitalGainAmount),q.incomeLimitation];
  standardValues.forEach((v,i)=>qbiValues.push([1,"f1_"+(18+i),typeof v==="string"?v:roundDollar(v).toFixed()]));
  if (year === 2025) {
    qbiValues.push([1,"f1_31",q.qbiDeduction.toFixed()],[1,"f1_32",q.qbiLossCarryforward.toFixed()],
      [1,"f1_33",q.reitPtpLossCarryforward.toFixed()]);
  } else {
    for(let line=15;line<=19;line++) {
      const value=q.lines.find(row=>row.line===String(line));
      if(!value) throw new Error("Missing annual Form 8995 line "+line);
      qbiValues.push([1,"f1_"+(line+16),roundDollar(value.value).toFixed()]);
    }
  }
  const form8995=render("form8995",qbiValues);
  const [a,b,f,g,h]=await Promise.all([scheduleC,scheduleSE,schedule1,schedule2,form8995]);
  return {scheduleC:a,scheduleSE:b,schedule1:f,schedule2:g,form8995:h};
}
