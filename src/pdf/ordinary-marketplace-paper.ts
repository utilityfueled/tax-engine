import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { Form8962Result } from "../engine/forms/form-8962.js";
import { FORM_8962_FIELDS as F } from "./mappings/form-8962-fields.js";
import { SCHEDULE_3_2025_FIELDS as schedule3Fields } from "./mappings/saver-credit-fields.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";
import { flattenForm } from "./flatten-form.js";

const pins = {
  form8962:"dc7d2c6b566cac66badae721e2ce47ac47bb4e8b71aafb01721ff7368d803099",
  schedule2:"64d867b683334cfc533993e37ccb0d143449ec29428a78206be2e4de333941e8",
  schedule3:"008cfd3fe3ebd0860452069b90fd0a3d53dda6dd8a5d870278370aa899a63f82",
};
async function open(bytes: Uint8Array | undefined, pin: string) {
  if (!bytes || bytesToHex(sha256(bytes)) !== pin) throw new Error("Use the official 2025 Marketplace return attachment.");
  const document = await PDFDocument.load(bytes);
  removeTrustedTemplateLegacyFormData(document);
  return document;
}

export async function renderMarketplaceAttachments(credit: Form8962Result, region: "contiguous" | "alaska" | "hawaii",
  name:string, ssn:string, formBytes:Uint8Array, scheduleBytes?:Uint8Array) {
  if (credit.taxYear !== 2025 || !credit.sourceFactsVerified) throw new Error("Final annual Form 8962 and instructions are required.");
  const form = await open(formBytes,pins.form8962);
  const write = await officialPaperTextWriter(form);
  write(F.name,name);
  write(F.ssn,ssn);
  const audit = new Map(credit.lines.filter(row=>row.form === "Form 8962").map(row=>[row.line,row.value]));
  const annual = credit.calculationMethod === "annual";
  const amount = (line:string,field:string) => {
    const value = audit.get(line);
    if (value !== undefined) write(field,value.toFixed(line === "7" ? 4 : 0));
  };
  form.getForm().getCheckBox(F.regions[{alaska:0,hawaii:1,contiguous:2}[region]]).check();
  form.getForm().getCheckBox(F.line9No).check();
  form.getForm().getCheckBox(annual ? F.line10Yes : F.line10No).check();
  for (const line of ["1","2a","3","4","5","7","8a","8b","24","25"] as const) amount(line,F[`line${line}`]);
  for (const [i,field] of F.annual.entries()) if (annual) amount("11"+"abcdef"[i],field);
  if (!annual) for (const [m,fields] of F.monthly.entries()) for (const [i,field] of fields.entries()) amount(String(m+12)+"abcdef"[i],field);
  if (credit.excessAPTC.gt(0)) {
    for (const line of ["27","28","29"] as const) amount(line,F[`line${line}`]);
  } else write(F.line26,credit.netPTC.toFixed());
  form.getForm().updateFieldAppearances(await form.embedFont(StandardFonts.Helvetica));
  await flattenForm(form.getForm(),{requireCurrentAppearances:true});
  const form8962 = await form.save();
  if (!credit.netPTC.gt(0) && !credit.excessAPTCRepayment.gt(0)) return {form8962};
  const net = credit.netPTC.gt(0);
  const schedule = await open(scheduleBytes,net ? pins.schedule3 : pins.schedule2);
  const writeSchedule = await officialPaperTextWriter(schedule);
  const schedule2Page1 = "form1[0].Page1[0].";
  if (net) {
    writeSchedule(schedule3Fields.name,name);
    writeSchedule(schedule3Fields.ssn,ssn);
    for (const field of [schedule3Fields.line9,schedule3Fields.line15]) writeSchedule(field,credit.netPTC.toFixed());
  } else {
    writeSchedule(schedule2Page1 + "f1_01[0]",name);
    writeSchedule(schedule2Page1 + "f1_02[0]",ssn);
    for (const field of ["Line1a_ReadOrder[0].f1_03[0]","f1_11[0]","f1_13[0]"]) writeSchedule(schedule2Page1 + field,credit.excessAPTCRepayment.toFixed());
  }
  await flattenForm(schedule.getForm(),{requireCurrentAppearances:true});
  const bytes = await schedule.save();
  return {...(net ? {schedule3:bytes} : {schedule2:bytes}),form8962};
}
