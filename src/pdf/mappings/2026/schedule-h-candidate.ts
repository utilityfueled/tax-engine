/** Disabled final 2026 Schedule H physical candidate. Spec: spec/federal/schedule-h-2026-template.yaml. */
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { calculateScheduleH } from "@/engine/forms/schedule-h.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { ScheduleHSchema, type TaxYearInput } from "@/models/inputs.js";
import { W2StateLocalSourcesSchema } from "@/models/w2-state-local.js";
import { markReviewPdf } from "../../export-policy.js";

const p1 = (field: string) => `topmostSubform[0].Page1[0].${field}`;
const p2 = (field: string) => `topmostSubform[0].Page2[0].${field}`;
const statePeriod = (row: number, field: number) => p2(`Table_Line17[0].BodyRow${row}[0].f2_${field}[0]`);
const schedule2Draft = Object.freeze({
  sha256: "0e3d4faa4b96f692bc31119d2c86189c3d8b9263e8f3aaaf7c3da371887ebc56",
  line17a: "form1[0].Page2[0].Line17_ReadOrder[0].f2_11[0]",
});

export const SCHEDULE_H_2026_CANDIDATE = Object.freeze({
  taxYear: 2026,
  mappingVersion: "2026.1-candidate",
  sourceUrl: "https://www.irs.gov/pub/irs-prior/f1040sh--2026.pdf",
  sourceRevision: "Created 5/8/26",
  retrievedAt: "2026-12-01T00:35:51Z",
  sha256: "c973eae618b95f5fa15364c51c81d72af497c9f84ea83c08e812c670fcdf2a1e",
  reviewStatus: "independent-review-pending",
  filingQualified: false,
  exportsEnabled: false,
  printedTransfer: "Schedule 2 (Form 1040), line 17a",
  fields: Object.freeze({
    employerName: p1("f1_1[0]"), employerSsn: p1("f1_2[0]"), employerEin: p1("CombField[0].f1_3[0]"),
    questionAYes: p1("c1_1[0]"), questionANo: p1("c1_1[1]"),
    questionBYes: p1("c1_2[0]"), questionBNo: p1("c1_2[1]"),
    questionCNo: p1("c1_3[0]"), questionCYes: p1("c1_3[1]"),
    line1: p1("f1_4[0]"), line2: p1("f1_5[0]"), line3: p1("f1_6[0]"), line4: p1("f1_7[0]"),
    line5: p1("f1_8[0]"), line6: p1("f1_9[0]"), line7: p1("f1_10[0]"), line8: p1("f1_11[0]"),
    line9Yes: p1("c1_4[0]"), line9No: p1("c1_4[1]"),
    line10Yes: p2("Line10[0].c2_1[0]"), line10No: p2("Line10[0].c2_1[1]"),
    line11Yes: p2("c2_2[0]"), line11No: p2("c2_2[1]"),
    line12Yes: p2("c2_3[0]"), line12No: p2("c2_3[1]"),
    employerState: p2("f2_1[0]"), line14: p2("f2_2[0]"), line15: p2("f2_3[0]"), line16: p2("f2_4[0]"),
    line17FirstState: statePeriod(1, 5), line17FirstTaxableWages: statePeriod(1, 6),
    line17FirstFrom: statePeriod(1, 7), line17FirstTo: statePeriod(1, 8),
    line17FirstRate: statePeriod(1, 9), line17FirstWagesAtMaxRate: statePeriod(1, 10),
    line17FirstWagesAtExperienceRate: statePeriod(1, 11), line17FirstDifference: statePeriod(1, 12),
    line17FirstContributions: statePeriod(1, 13),
    line17SecondState: statePeriod(2, 14), line17SecondTaxableWages: statePeriod(2, 15),
    line17SecondFrom: statePeriod(2, 16), line17SecondTo: statePeriod(2, 17),
    line17SecondRate: statePeriod(2, 18), line17SecondWagesAtMaxRate: statePeriod(2, 19),
    line17SecondWagesAtExperienceRate: statePeriod(2, 20), line17SecondDifference: statePeriod(2, 21),
    line17SecondContributions: statePeriod(2, 22),
    line18Difference: p2("f2_23[0]"), line18Contributions: p2("f2_24[0]"),
    line19: p2("f2_25[0]"), line20: p2("f2_26[0]"), line21: p2("f2_27[0]"), line22: p2("f2_28[0]"),
    line23WorksheetRequired: p2("c2_4[0]"), line23: p2("f2_29[0]"), line24: p2("f2_30[0]"),
    line25: p2("f2_31[0]"), line26: p2("f2_32[0]"), line27Yes: p2("c2_5[0]"), line27No: p2("c2_5[1]"),
    employerAddress: p2("f2_33[0]"), employerUnit: p2("f2_34[0]"), employerCity: p2("f2_35[0]"),
    employerAddressState: p2("f2_36[0]"), employerZip: p2("f2_37[0]"),
    preparerName: p2("f2_38[0]"), preparerSelfEmployed: p2("c2_6[0]"), preparerPtin: p2("f2_39[0]"),
    preparerFirm: p2("f2_40[0]"), preparerFirmAddress: p2("f2_41[0]"),
    preparerFirmEin: p2("f2_42[0]"), preparerPhone: p2("f2_43[0]"),
  }),
});

const originalAmount = z.string().regex(/^\d{1,15}(?:\.\d{1,2})?$/);
const employerSources = z.strictObject({
  employerEin: z.string().regex(/^\d{2}-?\d{7}$/).refine(value => !/^0+$/.test(value.replace("-", ""))),
  employer: z.literal("primary"),
  calendarYearConfirmed: z.literal(true),
  form1040AttachmentConfirmed: z.literal(true),
  householdEmploymentRecordsComplete: z.literal(true),
  employerInFiftyStatesOrDcConfirmed: z.literal(true),
  payrollReportedOnlyOnScheduleHConfirmed: z.literal(true),
  noStateDisabilityAdjustmentConfirmed: z.literal(true),
  withholdingByEmployeeInScheduleOrder: z.array(originalAmount),
  sectionA: z.unknown().optional(),
});
const sectionASources = z.strictObject({
  contributionsState: W2StateLocalSourcesSchema.shape.stateRows.element.shape.state.exclude(["", "CA"]),
  contributionsPaid: originalAmount,
  onlyOneNonCreditReductionStateConfirmed: z.literal(true),
  allContributionsTimelyConfirmed: z.literal(true),
  entireFutaBaseStateTaxableConfirmed: z.literal(true),
  stateZeroExperienceRateConfirmed: z.literal(true).optional(),
});

export function projectScheduleHCandidateFields(input: TaxYearInput, originals: unknown): {
  fields: Record<string, string | boolean>;
  schedule2Line17a: string;
} {
  const printed = SCHEDULE_H_2026_CANDIDATE.fields;
  const source = employerSources.safeParse(originals);
  const name = [input.taxpayer.primary.firstName, input.taxpayer.primary.lastName].map(part => part.trim());
  const ssn = input.taxpayer.primary.ssn;
  if (input.taxpayer.taxYear !== 2026 || !source.success || name.some(part => !part)
    || !/^\d{3}-?\d{2}-?\d{4}$/.test(ssn) || /^0+$/.test(ssn.replaceAll("-", ""))) {
    throw new Error("Schedule H requires the actual employer source for the 2026 Form 1040 attachment.");
  }
  const actual = ScheduleHSchema.parse(input.scheduleH);
  const originalWithholding = source.data.withholdingByEmployeeInScheduleOrder;
  if (originalWithholding.length !== actual.employees.length
    || actual.employees.some((employee, index) => !new Decimal(employee.federalIncomeTaxWithheld).eq(originalWithholding[index]))) {
    throw new Error("Schedule H requires actual employee withholding amounts, including confirmed zero.");
  }
  if (actual.employees.some(employee => new Decimal(employee.cashWages).decimalPlaces() > 2)) {
    throw new Error("Schedule H requires actual cash wages in dollars and cents.");
  }
  if (typeof actual.futaApplies !== "boolean") {
    throw new Error("Schedule H requires the actual quarterly FUTA answer.");
  }
  if (actual.futaApplies && actual.futaSectionA !== true) {
    throw new Error("Schedule H Section B requires a separately qualified projection.");
  }
  const sectionA = sectionASources.safeParse(source.data.sectionA);
  if (actual.futaApplies && (!sectionA.success
    || new Decimal(sectionA.data.contributionsPaid).isZero() !== (sectionA.data.stateZeroExperienceRateConfirmed === true))) {
    throw new Error("Schedule H Section A requires reconciled actual state contributions and eligibility.");
  }
  if ((!actual.futaApplies && (source.data.sectionA !== undefined || actual.futaSectionA === true))
    || actual.futaStatePeriods?.length
    || !new Decimal(actual.stateUnemploymentContributionsPaidLate ?? "0").isZero()
    || !new Decimal(actual.futaCreditReduction ?? "0").isZero()) {
    throw new Error("Schedule H Section A and no-FUTA projections require consistent unemployment sources.");
  }
  const contributions = new Decimal(actual.stateUnemploymentContributions);
  if (!contributions.isZero() && (!sectionA.success || !contributions.eq(sectionA.data.contributionsPaid))) {
    throw new Error("Schedule H recorded state contributions disagree with the actual Section A source.");
  }

  const result = calculateScheduleH({ ...actual, taxYear: 2026, constants: FEDERAL_2026_CONSTANTS.householdEmployment });
  const hasFica = result.qualifyingEmployeeCount > 0;
  const hasWithholding = result.line7.gt(0);
  if (!hasFica && !hasWithholding && !actual.futaApplies) {
    throw new Error("No Schedule H is required under the confirmed answers.");
  }
  const fields: Record<string, string | boolean> = {
    [printed.employerName]: name.join(" "),
    [printed.employerSsn]: ssn.replaceAll("-", ""),
    [printed.employerEin]: source.data.employerEin.replace("-", ""),
    [hasFica ? printed.questionAYes : printed.questionANo]: true,
  };
  if (hasFica) {
    for (const field of ["line1", "line2", "line3", "line4", "line5", "line6"] as const) {
      fields[printed[field]] = result[field].toFixed(2);
    }
  } else {
    fields[hasWithholding ? printed.questionBYes : printed.questionBNo] = true;
    if (!hasWithholding) fields[printed.questionCYes] = true;
  }
  if (hasFica || hasWithholding) {
    fields[printed.line7] = result.line7.toFixed(2);
    fields[printed.line8] = result.line8.toFixed(2);
    fields[actual.futaApplies ? printed.line9Yes : printed.line9No] = true;
  }
  if (actual.futaApplies && sectionA.success) {
    const futaWages = result.lines.find(line => line.line === "15" && line.form === "Schedule H");
    if (!futaWages) throw new Error("Schedule H Section A requires a calculated Line 15.");
    Object.assign(fields, {
      [printed.line10Yes]: true, [printed.line11Yes]: true, [printed.line12Yes]: true,
      [printed.employerState]: sectionA.data.contributionsState,
      [printed.line14]: sectionA.data.stateZeroExperienceRateConfirmed ? "0% rate" : new Decimal(sectionA.data.contributionsPaid).toFixed(2),
      [printed.line15]: futaWages.value.toFixed(2), [printed.line16]: result.futaTax.toFixed(2),
      [printed.line25]: result.line8.toFixed(2), [printed.line26]: result.totalTax.toFixed(2),
      [printed.line27Yes]: true,
    });
  }
  return { fields, schedule2Line17a: result.totalTax.toFixed(2) };
}

/** Render the isolated household employment tax transfer for a private review. */
export async function renderPrivateScheduleH2026Schedule2Review(
  input: TaxYearInput,
  originals: unknown,
  blanks: { scheduleH: Uint8Array; schedule2: Uint8Array },
) {
  const scheduleHBlank = Uint8Array.from(blanks.scheduleH);
  const schedule2Blank = Uint8Array.from(blanks.schedule2);
  if (createHash("sha256").update(scheduleHBlank).digest("hex") !== SCHEDULE_H_2026_CANDIDATE.sha256
    || createHash("sha256").update(schedule2Blank).digest("hex") !== schedule2Draft.sha256) {
    throw new Error("Unreviewed Schedule H or Schedule 2 template revision.");
  }

  const { fields, schedule2Line17a } = projectScheduleHCandidateFields(input, originals);
  const { employerName, employerSsn, employerEin } = SCHEDULE_H_2026_CANDIDATE.fields;
  const [household, parent] = await Promise.all([PDFDocument.load(scheduleHBlank), PDFDocument.load(schedule2Blank)]);
  const form = household.getForm();
  for (const [field, value] of Object.entries(fields)) {
    if (field === employerName || field === employerSsn || field === employerEin) continue;
    if (typeof value === "string") form.getTextField(field).setText(value);
    else if (value) form.getCheckBox(field).check();
  }
  parent.getForm().getTextField(schedule2Draft.line17a).setText(schedule2Line17a);
  await Promise.all([markReviewPdf(household), markReviewPdf(parent)]);
  const [scheduleH, schedule2] = await Promise.all([household.save(), parent.save()]);
  return { scheduleH, schedule2, schedule2Line17a };
}
