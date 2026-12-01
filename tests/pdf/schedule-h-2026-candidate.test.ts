/** Spec: spec/federal/schedule-h-2026-template.yaml. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PDFBool, PDFCheckBox, PDFDocument, PDFName, PDFStream, PDFTextField } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { PDF_MAPPING_PACKS, REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

const blank = new URL("../../forms/blank/2026/f1040sh.pdf", import.meta.url);
const schedule2Blank = new URL("../../forms/blank/2026/f1040s2.pdf", import.meta.url);
const schedule2Draft = new URL("../../forms/blank/2026/f1040s2-draft.pdf", import.meta.url);
const candidate = () => import("@/pdf/mappings/2026/schedule-h-candidate.js");
const employer = {
  employerEin: "12-3456789", employer: "primary",
  calendarYearConfirmed: true, form1040AttachmentConfirmed: true,
  householdEmploymentRecordsComplete: true,
  employerInFiftyStatesOrDcConfirmed: true, payrollReportedOnlyOnScheduleHConfirmed: true,
  noStateDisabilityAdjustmentConfirmed: true,
  withholdingByEmployeeInScheduleOrder: ["0"],
};
const sectionA = {
  contributionsState: "OH", contributionsPaid: "98.35",
  onlyOneNonCreditReductionStateConfirmed: true,
  allContributionsTimelyConfirmed: true, entireFutaBaseStateTaxableConfirmed: true,
};
const employee = {
  cashWages: "3360", federalIncomeTaxWithheld: "0", isSpouse: false,
  isChildUnder21: false, isParent: false, isUnder18NonPrincipal: false,
};
const schedule = (facts: Record<string, unknown> = {}, wages: Record<string, unknown> = {}) => TaxYearInputSchema.parse({
  ...simpleW2Fixture,
  taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 },
  scheduleH: { employees: [{ ...employee, ...wages }], futaApplies: false, ...facts },
});

describe("Final 2026 Schedule H physical review candidate", () => {
  it("pins the final 2026 blank and its printed widgets while filing stays held", async () => {
    const bytes = await readFile(blank);
    const { SCHEDULE_H_2026_CANDIDATE: binding } = await candidate();
    expect(createHash("sha256").update(bytes).digest("hex"))
      .toBe("c973eae618b95f5fa15364c51c81d72af497c9f84ea83c08e812c670fcdf2a1e");
    expect(bytes).toHaveLength(100323);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe("2026 Schedule H (Form 1040)");
    expect(pdf.getPages().map(page => page.getSize())).toEqual([{ width: 612, height: 792 }, { width: 612, height: 792 }]);
    const form = pdf.getForm();
    const physical = form.getFields().map(field => field.getName()).sort();
    expect(physical).toHaveLength(72);
    expect(Object.values(binding.fields).sort()).toEqual(physical);
    expect(binding).toMatchObject({ taxYear: 2026, sha256: createHash("sha256").update(bytes).digest("hex"),
      reviewStatus: "independent-review-pending", filingQualified: false, exportsEnabled: false });
    expect(PDF_MAPPING_PACKS[2026]).toMatchObject({ reviewAvailable: false, filingQualified: false });

    // Selected printed positions were transcribed from the official pages.
    const controls = [
      ["questionAYes", 65, 578, "1"], ["questionBYes", 65, 518, "1"],
      ["questionCNo", 65, 446, "1"], ["questionCYes", 65, 434, "2"],
      ["line9No", 65, 158, "1"], ["line9Yes", 65, 122, "2"],
      ["line27Yes", 65, 277, "1"], ["line27No", 65, 267, "2"],
    ] as const;
    for (const [key, x, y, onValue] of controls) {
      const field = form.getCheckBox(binding.fields[key]);
      const [widget] = field.acroField.getWidgets();
      const position = widget.getRectangle();
      expect([Math.round(position.x), Math.round(position.y), widget.getOnValue()?.decodeText()]).toEqual([x, y, onValue]);
    }
    const textWidgets = [
      ["employerState", 324, 618], ["line14", 410, 600], ["line15", 504, 588],
      ["line16", 504, 576], ["line20", 504, 408], ["line24", 504, 336],
      ["line25", 504, 312], ["line26", 504, 300],
    ] as const;
    for (const [key, x, y] of textWidgets) {
      const [widget] = form.getTextField(binding.fields[key]).acroField.getWidgets();
      const position = widget.getRectangle();
      expect([Math.floor(position.x), Math.floor(position.y)]).toEqual([x, y]);
    }
  });

  it("places the Part I, withholding-only and FUTA-only answers on the printed branches", async () => {
    const { SCHEDULE_H_2026_CANDIDATE: { fields: f }, projectScheduleHCandidateFields: project } = await candidate();
    const partI = project(schedule(), employer).fields;
    expect(partI).toMatchObject({ [f.questionAYes]: true, [f.line9No]: true, [f.employerEin]: "123456789" });
    for (const key of [f.questionBYes, f.questionBNo, f.questionCYes, f.questionCNo, f.line9Yes, f.line25]) {
      expect(partI[key]).toBeUndefined();
    }
    const withholdingOnly = project(schedule({}, { cashWages: "599.99", federalIncomeTaxWithheld: "24.55" }), {
      ...employer, withholdingByEmployeeInScheduleOrder: ["24.55"],
    });
    expect(withholdingOnly.fields).toMatchObject({ [f.questionANo]: true, [f.questionBYes]: true,
      [f.line7]: "24.55", [f.line8]: "24.55", [f.line9No]: true });
    expect(withholdingOnly.fields[f.line1]).toBeUndefined();
    expect(withholdingOnly.fields[f.questionCYes]).toBeUndefined();
    expect(withholdingOnly.schedule2Line17a).toBe("24.55");

    const futaOnly = project(schedule({ futaApplies: true, futaSectionA: true }, { cashWages: "2500" }), { ...employer, sectionA });
    expect(futaOnly.fields).toMatchObject({ [f.questionANo]: true, [f.questionBNo]: true, [f.questionCYes]: true,
      [f.line15]: "2500.00", [f.line16]: "15.00", [f.line25]: "0.00", [f.line26]: "15.00", [f.line27Yes]: true });
    expect(futaOnly.fields[f.line9Yes]).toBeUndefined();
    expect(futaOnly.fields[f.line8]).toBeUndefined();
    expect(futaOnly.schedule2Line17a).toBe("15.00");
  });

  it("preserves the published Mary Brown example and Schedule 2 line 17a transfer in cents", async () => {
    const { SCHEDULE_H_2026_CANDIDATE: { fields: f }, projectScheduleHCandidateFields: project } = await candidate();
    const result = project(schedule(), employer);
    expect(result.fields).toMatchObject({ [f.line1]: "3360.00", [f.line2]: "416.64",
      [f.line3]: "3360.00", [f.line4]: "97.44", [f.line5]: "0.00", [f.line6]: "0.00",
      [f.line7]: "0.00", [f.line8]: "514.08" });
    expect(result.schedule2Line17a).toBe("514.08");
  });

  it("renders exact cents on final Schedule 2 from both final Schedule H branches", async () => {
    const { SCHEDULE_H_2026_CANDIDATE: { fields }, renderPrivateScheduleH2026Schedule2Review: render } = await candidate();
    const templates = { scheduleH: await readFile(blank), schedule2: await readFile(schedule2Blank) };
    const transferField = "form1[0].Page2[0].Line17_ReadOrder[0].f2_11[0]";
    const cases = [
      { input: schedule(), originals: employer, amount: "514.08", from: fields.line8, answer: fields.line9No },
      { input: schedule({ futaApplies: true, futaSectionA: true }, { cashWages: "8442" }),
        originals: { ...employer, sectionA }, amount: "1333.63", from: fields.line26, answer: fields.line27Yes },
    ];

    for (const { input, originals, amount, from, answer } of cases) {
      const result = await render(input, originals, templates);
      const [household, parent] = await Promise.all([PDFDocument.load(result.scheduleH), PDFDocument.load(result.schedule2)]);
      const householdForm = household.getForm();
      const parentForm = parent.getForm();
      expect(result.schedule2Line17a).toBe(amount);
      expect(householdForm.getTextField(from).getText()).toBe(amount);
      expect(householdForm.getCheckBox(answer).isChecked()).toBe(true);
      for (const field of [fields.employerName, fields.employerSsn, fields.employerEin]) {
        expect(householdForm.getTextField(field).getText() ?? "").toBe("");
      }
      const populated = parentForm.getFields().flatMap(field => {
        if (field instanceof PDFTextField && field.getText()) return [[field.getName(), field.getText()]];
        if (field instanceof PDFCheckBox && field.isChecked()) return [[field.getName(), true]];
        return [];
      });
      expect(populated).toEqual([[transferField, amount]]);
      const [widget] = parentForm.getTextField(transferField).acroField.getWidgets();
      expect(widget.P()).toBe(parent.getPage(1).ref);
      expect(widget.getRectangle()).toMatchObject({ x: 411.4, y: 528.501 });
      expect([household.getPageCount(), parent.getPageCount()]).toEqual([2, 2]);
      for (const pdf of [household, parent]) {
        expect(pdf.getSubject()).toBe(REVIEW_PDF_NOTICE);
        for (const page of pdf.getPages()) {
          const contents = page.node.normalizedEntries().Contents;
          const streams = contents?.asArray().map(ref => pdf.context.lookup(ref)) ?? [];
          expect(streams.filter(stream => stream instanceof PDFStream
            && stream.dict.get(PDFName.of("TaxEngineReviewNotice")) === PDFBool.True)).toHaveLength(1);
        }
      }
    }
  });

  it("rejects either unreviewed blank before rendering the private pair", async () => {
    const { renderPrivateScheduleH2026Schedule2Review: render } = await candidate();
    const templates = { scheduleH: await readFile(blank), schedule2: await readFile(schedule2Blank) };
    for (const name of ["scheduleH", "schedule2"] as const) {
      const modified = Uint8Array.from(templates[name]);
      modified[modified.length - 1] ^= 1;
      await expect(render(schedule(), employer, { ...templates, [name]: modified })).rejects.toThrow(/unreviewed/i);
    }
    await expect(render(schedule(), employer, { ...templates, schedule2: await readFile(schedule2Draft) })).rejects.toThrow(/unreviewed/i);
  });

  it("maps actual Section A contributions, capped wages and the total attachment transfer", async () => {
    const { SCHEDULE_H_2026_CANDIDATE: { fields: f }, projectScheduleHCandidateFields: project } = await candidate();
    const result = project(schedule({ futaApplies: true, futaSectionA: true }, { cashWages: "8442" }), { ...employer, sectionA });
    expect(result.fields).toMatchObject({ [f.line8]: "1291.63", [f.line9Yes]: true, [f.line10Yes]: true,
      [f.line11Yes]: true, [f.line12Yes]: true, [f.employerState]: "OH", [f.line14]: "98.35", [f.line15]: "7000.00",
      [f.line16]: "42.00", [f.line25]: "1291.63", [f.line26]: "1333.63", [f.line27Yes]: true });
    expect(result.schedule2Line17a).toBe("1333.63");
    for (const key of [f.line9No, f.line19, f.line24, f.line27No, f.employerAddress, f.preparerName]) {
      expect(result.fields[key]).toBeUndefined();
    }
    const pdf = await PDFDocument.load(await readFile(blank));
    for (const [name, value] of Object.entries(result.fields)) {
      const field = pdf.getForm().getField(name);
      if (field instanceof PDFCheckBox && value === true) field.check();
      else if (field instanceof PDFTextField && typeof value === "string") field.setText(value);
      else throw new Error("Projection does not match the physical field type");
    }
    const persisted = (await PDFDocument.load(await pdf.save())).getForm();
    expect(persisted.getCheckBox(f.line9Yes).isChecked()).toBe(true);
    expect(persisted.getCheckBox(f.line9No).isChecked()).toBe(false);
    expect(persisted.getTextField(f.line14).getText()).toBe("98.35");
    expect(persisted.getTextField(f.line26).getText()).toBe("1333.63");
    const documentedZero = project(schedule({ futaApplies: true, futaSectionA: true }), {
      ...employer, sectionA: { ...sectionA, contributionsPaid: "0", stateZeroExperienceRateConfirmed: true },
    });
    expect(documentedZero.fields[f.line14]).toBe("0% rate");
  });

  it("holds missing originals, no tax, unsupported Section B and conflicting Section A facts", async () => {
    const { projectScheduleHCandidateFields: project } = await candidate();
    expect(() => project(schedule(), { ...employer, employerEin: "" })).toThrow(/actual employer source/i);
    expect(() => project(schedule(), { ...employer, employerInFiftyStatesOrDcConfirmed: false })).toThrow(/actual employer source/i);
    expect(() => project(schedule(), { ...employer, payrollReportedOnlyOnScheduleHConfirmed: false })).toThrow(/actual employer source/i);
    expect(() => project(schedule(), { ...employer, noStateDisabilityAdjustmentConfirmed: undefined })).toThrow(/actual employer source/i);
    expect(() => project(schedule({}, { federalIncomeTaxWithheld: undefined }), {
      ...employer, withholdingByEmployeeInScheduleOrder: [],
    })).toThrow(/withholding/i);
    expect(() => project(schedule({}, { federalIncomeTaxWithheld: "25" }), employer)).toThrow(/withholding/i);
    expect(() => project(schedule({ futaApplies: undefined }), employer)).toThrow(/quarterly/i);
    expect(() => project(schedule({}, { cashWages: "600" }), employer)).toThrow(/no schedule h/i);
    expect(() => project(schedule({ futaApplies: true, futaSectionA: false }), employer)).toThrow(/section b/i);
    expect(() => project(schedule({ futaApplies: true, futaSectionA: true }), employer)).toThrow(/section a/i);
    expect(() => project(schedule({ futaApplies: true, futaSectionA: true }), {
      ...employer, sectionA: { ...sectionA, contributionsState: "CA" },
    })).toThrow(/section a/i);
    expect(() => project(schedule({ futaApplies: true, futaSectionA: true, stateUnemploymentContributions: "1" }), {
      ...employer, sectionA,
    })).toThrow(/contributions/i);
    expect(() => project(schedule({ stateUnemploymentContributionsPaidLate: "-1" }), employer)).toThrow(/unemployment/i);
    expect(() => project(schedule({ futaCreditReduction: "-0.01" }), employer)).toThrow(/unemployment/i);
    expect(() => project(schedule({ futaApplies: true, futaSectionA: true }), {
      ...employer, sectionA: { ...sectionA, contributionsPaid: "0" },
    })).toThrow(/section a/i);
  });
});
