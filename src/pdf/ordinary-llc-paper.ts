import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { calculateOrdinaryEducationReturn } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { SCHEDULE_3_2025_FIELDS as scheduleFields } from "./mappings/saver-credit-fields.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";
import { flattenForm } from "./flatten-form.js";

const pins = {
  2025: { schedule: "008cfd3fe3ebd0860452069b90fd0a3d53dda6dd8a5d870278370aa899a63f82", education: "a251a1cfbd613d5dd81646b276b1cc3562d7efb8bed969491eada7c8eb0d8e00" },
  2026: { schedule: "86c6d0c15c80a287c61cbc01fa9c15690aaa4bec6f4d5a918eef2c3b1703f92c", education: "290771de5dbbbede2de9e7cb2ba8a7d51a08aa10e89b4ed74cfdbdb631af167f" },
};
async function open(bytes: Uint8Array, expected: string) {
  if (bytesToHex(sha256(bytes)) !== expected) throw new Error("Use the official form for the selected tax year.");
  const doc = await PDFDocument.load(bytes);
  removeTrustedTemplateLegacyFormData(doc);
  return doc;
}

export async function renderLlcAttachments(result: ReturnType<typeof calculateOrdinaryEducationReturn>,
  scheduleTemplate: Uint8Array, educationTemplate: Uint8Array) {
  const { tuition, form8863: credit, form1040 } = result;
  const { name: studentName, studentId, taxYear: year } = tuition;
  const {returnName:name,returnSsn:ssn}=result;
  const schedule = await open(scheduleTemplate, pins[year].schedule);
  const writeSchedule = await officialPaperTextWriter(schedule);
  writeSchedule(scheduleFields.name, name);
  writeSchedule(scheduleFields.ssn, ssn);
  for (const field of [scheduleFields.line3, scheduleFields.line8]) writeSchedule(field, credit.totalNonrefundable.toFixed());
  await flattenForm(schedule.getForm(), {requireCurrentAppearances:true});

  const form = await open(educationTemplate, pins[year].education);
  const write = await officialPaperTextWriter(form);
  const page1 = "topmostSubform[0].Page1[0].";
  const page2 = "topmostSubform[0].Page2[0].";
  const school = page2 + "Line22a[0].";
  write(page1 + "f1_1[0]", name);
  write(page2 + "f2_1[0]", name);
  write(page2 + (year === 2025 ? "f2-5[0]" : "f2_5[0]"), studentName);
  for (const [index, part] of [ssn.slice(0,3),ssn.slice(3,5),ssn.slice(5)].entries()) {
    write(page1 + "SocialSecurity[0].f1_" + (2 + index) + "[0]", part);
    write(page2 + "SSN[0].f2_" + (2 + index) + "[0]", part);
    write(page2 + "StudentSSN[0].f2_" + (6 + index) + "[0]", [studentId.slice(0,3),studentId.slice(3,5),studentId.slice(5)][index]);
  }
  write(school + "f2_9[0]", tuition.schoolName);
  write(school + "f2_10[0]", tuition.schoolAddress);
  Array.from(tuition.schoolEin.replaceAll("-", "")).forEach((digit,i) => write(school + "f2_" + (11 + i) + "[0]",digit));
  const check = (field: string) => form.getForm().getCheckBox(field).check();
  check(school + "c2_1[0]");
  check(school + "c2_2[" + (tuition.prior1098TBox7 ? 0 : 1) + "]");
  check(page2 + "c2_5[" + (tuition.records.priorAotcFourYears ? 0 : 1) + "]");
  const degree=tuition.degree;
  if (!tuition.records.priorAotcFourYears) check(page2 + (degree ? "c2_6[0]" : "c2_6[1]"));
  if (degree) {
    check(page2 + "c2_7[1]");
    check(page2 + "c2_8[1]");
    if (!credit.refundableAocEligible) check(page1 + "c1_1[0]");
  }
  for (const row of credit.lines) {
    const line = Number(row.line);
    if (degree) {
      if (line >= 1 && line <= 5) write(page1 + "f1_" + (line + 4) + "[0]",row.value.toFixed());
      if (line === 6) {
        const [integer,fraction]=row.value.toFixed(Math.max(3,row.value.decimalPlaces())).split(".");
        write(page1+"f1_10[0]",integer);write(page1+"f1_11[0]",fraction);
      }
      if (line === 7 || line === 9 || (line === 8 && credit.refundableAocEligible)) write(page1+"f1_"+(line+5)+"[0]",row.value.toFixed());
      if (line >= 27 && line <= 30) write(page2+"f2_"+(line+4)+"[0]",row.value.toFixed());
      if ((line >= 11 && line <= 17) || line === 31) continue;
    }
    if (line === 31) write(page2 + "f2_35[0]", row.value.toFixed());
    if (line >= 10 && line <= 16) write(page1 + "f1_" + (line + 5) + "[0]", row.value.toFixed());
    if (line === 17) {
      const [integer, fraction] = row.value.toFixed(Math.max(3, row.value.decimalPlaces())).split(".");
      write(page1 + "f1_22[0]", integer);
      write(page1 + "f1_23[0]", fraction);
    }
    if (line === 18 || line === 19) write(page1 + "f1_" + (line + 6) + "[0]", row.value.toFixed());
  }
  await flattenForm(form.getForm(), {requireCurrentAppearances:true});

  const worksheet = await PDFDocument.create(), page = worksheet.addPage([612,792]);
  const font = await worksheet.embedFont(StandardFonts.Helvetica);
  const draw = (value:string,x:number,y:number,size=11) => page.drawText(value,{x,y,size,font});
  draw("Education credits - Credit Limit Worksheet",40,735,18);
  draw(name + " | " + year + " | Keep for your records",40,705);
  if (year === 2026) draw("Final 2026 Form 8863. Annual Form 8863 instructions pending.",40,681);
  const tax = form1040.lines["18"]!;
  const rows = [["Lifetime Learning Credit after income phaseout",credit.llcAfterPhaseOut.toFixed()],
    ["Nonrefundable American Opportunity Credit",credit.aocNonrefundable.toFixed()],["Total education credits before tax limit",credit.nonrefundableBeforeLimit.toFixed()],
    ["Tax before credits on Form 1040, line 18",tax],["Earlier Schedule 3 credits","0"],
    ["Tax available for education credits",tax],["Allowed credit on Form 8863, line 19",credit.totalNonrefundable.toFixed()]];
  rows.forEach(([label,value], i) => {
    draw((i+1) + ". " + label,40,640-i*27);
    draw(value,566-font.widthOfTextAtSize(value,11),640-i*27);
  });
  return {schedule3:await schedule.save(), form8863:await form.save(), creditLimitWorksheet:await worksheet.save()};
}
