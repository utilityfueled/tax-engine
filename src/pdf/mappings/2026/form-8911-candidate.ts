/** Spec: spec/federal/form-8911-2026-template.yaml. Private review only. */
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { calculateForm8911 } from "@/engine/forms/form-8911.js";
import { Form8911Sources2026Schema } from "@/models/inputs.js";
import { currentLocalCivilDate } from "@/utils/civil-date.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { markReviewPdf } from "../../export-policy.js";
import { SCHEDULE_3_2026_CANDIDATE } from "./schedule-3-candidate.js";

const page1 = "topmostSubform[0].Page1[0].";

export const FORM_8911_2026_CANDIDATE = Object.freeze({
  taxYear: 2026,
  retrievedAt: "2026-12-01",
  mappingVersion: "2026.2-private-candidate",
  reviewStatus: "independent-review-pending",
  filingQualified: false,
  templates: Object.freeze({
    form8911: "0960be0efb864a6bbaf62565908cbf4bfa4af00f3574eb592a76af39c5c1aeda",
    propertySchedule: "8feda345747dfdb1c6bff573af3ef26c726235d8df91224ed9e20f85a364eb1c",
    schedule3: SCHEDULE_3_2026_CANDIDATE.sha256,
  }),
});

const recordReference = z.string().trim().min(1);
const wholeDollars = z.string().regex(/^(0|[1-9]\d{0,14})$/);
const sources = z.strictObject({
  originalsConfirmed: z.literal(true),
  observedThrough: z.iso.date(),
  property: Form8911Sources2026Schema,
  installation: z.strictObject({
    serviceRecordReference: recordReference,
    constructionBegan: z.iso.date(),
    noApplicablePermitOrCertificationNumber: z.literal(true),
  }),
  tax: z.strictObject({
    taxYear: z.literal(2026),
    filingStatus: z.literal("single"),
    returnRecordReference: recordReference,
    amtRecordReference: recordReference,
    noSection30cBusinessCreditConfirmed: z.literal(true),
    incomeTax: wholeDollars,
    schedule2PartIAdditions: wholeDollars,
    foreignTaxCredit: wholeDollars,
    priorAllowableCredits: wholeDollars,
    tentativeMinimumTax: wholeDollars,
  }),
});

const parentAuditFields = {
  "4": "f1_07[0]", "5": "f1_08[0]",
  "6a": "f1_09[0]", "6b": "f1_10[0]", "6c": "f1_11[0]",
  "7": "f1_12[0]", "8": "f1_13[0]", "9": "f1_14[0]", "10": "f1_15[0]",
};
const propertyAuditFields = {
  "8": "f1_18[0]", "18": "f1_26[0]", "19": "f1_27[0]", "21": "f1_29[0]",
};

function printedDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${month}/${day}/${year}`;
}

type Templates = Record<keyof typeof FORM_8911_2026_CANDIDATE.templates, Uint8Array>;

export async function renderPrivateForm89112026PersonalReview(rawOriginals: unknown, blanks: Templates) {
  const revisions = FORM_8911_2026_CANDIDATE.templates;
  for (const name of Object.keys(revisions) as (keyof Templates)[]) {
    if (createHash("sha256").update(blanks[name]).digest("hex") !== revisions[name]) {
      throw new Error("Unreviewed Form 8911 or companion template revision.");
    }
  }

  const parsed = sources.safeParse(rawOriginals);
  if (!parsed.success) throw new Error("Form 8911 review requires confirmed original property, installation and tax records.");
  const { observedThrough, property, installation, tax } = parsed.data;
  if (property.owner !== "primary" || property.additionalPortSources
    || observedThrough > currentLocalCivilDate() || property.placedInServiceDate > observedThrough
    || installation.constructionBegan > property.placedInServiceDate
    || installation.serviceRecordReference !== property.placedInServiceReference) {
    throw new Error("Form 8911 review requires one confirmed primary-owned port with reconciled observed installation dates.");
  }

  const result = calculateForm8911(property, {
    taxYear: tax.taxYear, filingStatus: tax.filingStatus, spousePresent: false,
    incomeTax: d(tax.incomeTax), schedule2PartIAdditions: d(tax.schedule2PartIAdditions),
    foreignTaxCredit: d(tax.foreignTaxCredit), priorAllowableCredits: d(tax.priorAllowableCredits),
    tentativeMinimumTax: d(tax.tentativeMinimumTax),
  });
  if (!result.personalCredit.gt(0)) throw new Error("Form 8911 review requires a positive allowable claim.");

  const [parent, propertySchedule, schedule3] = await Promise.all([
    PDFDocument.load(blanks.form8911), PDFDocument.load(blanks.propertySchedule), PDFDocument.load(blanks.schedule3),
  ]);
  const parentForm = parent.getForm();
  const propertyForm = propertySchedule.getForm();
  const schedule3Form = schedule3.getForm();
  parentForm.getTextField(page1 + "f1_03[0]").setText("1");
  propertyForm.getTextField(page1 + "f1_04[0]").setText("Electric vehicle charging port");
  propertyForm.getTextField(page1 + "f1_14[0]").setText(printedDate(installation.constructionBegan));
  propertyForm.getTextField(page1 + "f1_15[0]").setText(printedDate(property.placedInServiceDate));
  propertyForm.getCheckBox(page1 + "c1_1[0]").check();
  propertyForm.getTextField(page1 + "GEOID-Comb_Ln6b[0].f1_16[0]").setText(property.censusTractGeoid);
  propertyForm.getTextField(page1 + "f1_19[0]").setText("0");
  propertyForm.getTextField(page1 + "f1_20[0]").setText("0");
  propertyForm.getCheckBox(page1 + "Line17_ReadOrder[0].c1_3[0]").check();

  for (const [formName, target, fields] of [
    ["Form 8911", parentForm, parentAuditFields],
    ["Form 8911 Schedule A", propertyForm, propertyAuditFields],
  ] as const) {
    for (const [line, field] of Object.entries(fields)) {
      const row = result.lines.find(entry => entry.form === formName && entry.line === line);
      if (!row) throw new Error(`Form 8911 review is missing its calculation for ${formName} line ${line}.`);
      target.getTextField(page1 + field).setText(roundDollar(row.value).toFixed(0));
    }
  }
  schedule3Form.getTextField(page1 + "f1_18[0]").setText(result.personalCredit.toFixed(0));
  await Promise.all([parent, propertySchedule, schedule3].map(document => markReviewPdf(document)));
  const [parentBytes, propertyBytes, schedule3Bytes] = await Promise.all([
    parent.save(), propertySchedule.save(), schedule3.save(),
  ]);
  return { form8911: parentBytes, propertySchedule: propertyBytes, schedule3: schedule3Bytes, schedule3Line6j: result.personalCredit };
}
