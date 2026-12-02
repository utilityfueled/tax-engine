import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { calculateOrdinaryDaycare } from "@/engine/forms/ordinary-daycare.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { benefitLineNumbers, dependentCareBenefitFields } from "./mappings/form-2441-benefit-fields.js";
import { flattenForm } from "./flatten-form.js";
import { SCHEDULE_3_2025_FIELDS } from "./mappings/saver-credit-fields.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const templateHashes = {
  2025: ["6c3c2d19163fa4c4de829abf9a89b43f08b4f4f3cb169740fc7da43e914269ce", "008cfd3fe3ebd0860452069b90fd0a3d53dda6dd8a5d870278370aa899a63f82"],
  2026: ["67eca7567ce5ff06e72d40a07db487f406da33139e664c0c0d9c67a4e31e9385", "86c6d0c15c80a287c61cbc01fa9c15690aaa4bec6f4d5a918eef2c3b1703f92c"],
};
async function open(bytes: Uint8Array | undefined, hash: string) {
  if (!bytes || bytesToHex(sha256(bytes)) !== hash) throw new Error("Load the verified annual Form 2441 and Schedule 3.");
  const pdf = await PDFDocument.load(bytes);
  removeTrustedTemplateLegacyFormData(pdf);
  return pdf;
}

export async function renderDaycareAttachments(year: 2025 | 2026, name: string, ssn: string, daycare: ReturnType<typeof calculateOrdinaryDaycare>,
  form2441Template?: Uint8Array, schedule3Template?: Uint8Array) {
  const [form, schedule] = await Promise.all([open(form2441Template, templateHashes[year][0]), open(schedule3Template, templateHashes[year][1])]);
  const [write, writeSchedule] = await Promise.all([officialPaperTextWriter(form), officialPaperTextWriter(schedule)]);
  const page = "topmostSubform[0].Page1[0].";
  const providerTable = page + "PartITable[0].";
  const provider = daycare.source.providers[0];
  const person = daycare.source.qualifyingPersons[0];
  const receipt = daycare.receipt;
  const payment = roundDollar(d(provider.amountPaid)).toFixed();
  write(page+"f1_1[0]", name);
  write(page+"f1_2[0]", ssn);
  const providerFields = year === 2025 ? {
    name:"BodyRow1[0].f1_3[0]", address:"BodyRow1[0].ColB[0].f1_4[0]", ein:"BodyRow1[0].f1_5[0]",
    no:"BodyRow1[0].ColD[0].c1_4[1]", paid:"BodyRow1[0].f1_6[0]",
  } : {
    name:"Row1a[0].Provider1[0].f1_3[0]", address:"Row1b[0].Provider1[0].f1_6[0]", ein:"Row1c[0].f1_9[0]",
    no:"Row1d[0].Provider1[0].c1_4[1]", paid:"Row1e[0].f1_12[0]",
  };
  write(providerTable+providerFields.name, provider.name);
  write(providerTable+providerFields.ein, provider.taxId.replace(/-/gu,""));
  write(providerTable+providerFields.paid, payment);
  form.getForm().getCheckBox(providerTable+providerFields.no).check();
  const benefits = daycare.calculation.benefits;
  const remainingLimit = benefits?.lines.find(line => line.line === "29")?.value;
  const completeCreditPart = !benefits || (remainingLimit !== undefined && remainingLimit.gt(0));
  if (completeCreditPart) {
    const childRow = page+"Table_Line2[0].Row1[0].";
    for (const [index,value] of [person.firstName,person.lastName,person.taxId.replace(/-/gu,""),roundDollar(d(person.qualifiedExpenses)).toFixed()].entries()) {
      write(childRow+"f1_"+(index+15)+"[0]",value);
    }
    for (const [index,line] of ["3","4","5","6","7","8","9a","9b","9c","10","11"].entries()) {
      const amount = daycare.calculation.lines.find(item => item.line === line)?.value;
      if (amount === undefined) throw new Error("Complete the care credit worksheet before printing.");
      write(page+"f1_"+(index+27)+"[0]",line === "8" ? amount.times(100).toFixed() : amount.toFixed());
    }
  }
  if (benefits) {
    if (benefits.taxYear !== year || !benefits.sourceFactsVerified || benefits.employeeSources.length !== 1 ||
        benefits.businessSources.length !== 0) throw new Error("Confirm the employee dependent-care plan before printing Form 2441.");
    const amounts = new Map(benefits.lines.map(line => [line.line, line.value]));
    form.getForm().getCheckBox(dependentCareBenefitFields.line22No).check();
    for (const line of benefitLineNumbers) {
      if (line >= 30 && !completeCreditPart) continue;
      const amount = amounts.get(String(line));
      if (amount === undefined) throw new Error(`Complete Form 2441 Part III line ${line} before printing.`);
      write(dependentCareBenefitFields[`line${line}`], amount.toFixed());
    }
  }
  const rect = form.getForm().getTextField(providerTable+providerFields.address).acroField.getWidgets()[0]!.getRectangle();
  const font = await form.embedFont(StandardFonts.Helvetica);
  await flattenForm(form.getForm(), {requireCurrentAppearances:true});
  const providerPage = form.getPage(year === 2026 ? 1 : 0);
  // The 2026 draft draws five separately labeled address rows inside one text widget.
  const address: [string,number][] = year === 2025
    ? [ [[receipt.street,receipt.unit].filter(Boolean).join(", "),14],[receipt.city+", "+receipt.state+" "+receipt.zip,3]]
    : [[receipt.street,62],[receipt.unit ?? "",38],[receipt.city,26],[receipt.state,14],[receipt.zip,2]];
  for(const [value,baseline] of address) {
    if (!value) continue;
    if (font.widthOfTextAtSize(value,8) > rect.width-6) throw new Error("The complete provider address does not fit the selected Form 2441.");
    providerPage.drawText(value,{font,size:8,x:rect.x+3,y:rect.y+baseline});
  }
  const form2441 = await form.save();
  if (!completeCreditPart) return {form2441};
  writeSchedule(SCHEDULE_3_2025_FIELDS.name,name);
  writeSchedule(SCHEDULE_3_2025_FIELDS.ssn,ssn);
  for (const field of [SCHEDULE_3_2025_FIELDS.line2,SCHEDULE_3_2025_FIELDS.line8]) writeSchedule(field,daycare.calculation.credit.toFixed());
  await flattenForm(schedule.getForm(), {requireCurrentAppearances:true});
  return { form2441, schedule3:await schedule.save() };
}
