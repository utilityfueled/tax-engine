/** Spec: spec/federal/ordinary-head-household-daycare.yaml. */
import { ok } from "node:assert/strict";
import { PDFDocument, PDFTextField, rgb } from "pdf-lib";
import { expect, it } from "vitest";
import { inspectFederalW2PaperOriginal } from "@/lib/uploaded-document-detection";
import { checkDependentCareBenefits, checkWageOnlyAllocatedTips } from "@/lib/verified-federal-w2-original";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";

const inspect = (bytes: Uint8Array<ArrayBuffer>) =>
  inspectFederalW2PaperOriginal(new File([bytes], "employee.pdf", {type: "application/pdf"}));

it.each([2025, 2026] as const)("distinguishes a visible blank from unreadable or conflicting Box 10 ink for %i", async year => {
  const blank = await ordinaryW2CopyB(year);
  expect((await inspect(blank))?.dependentCareBenefits).toBe("0.00");
  const printed = await ordinaryW2CopyB(year, {dependentCareBenefits: "1200.35"});
  expect((await inspect(printed))?.dependentCareBenefits).toBe("1200.35");
  const marked = await PDFDocument.load(blank);
  marked.getPage(0).drawRectangle({x: 465, y: 614, width: 12, height: 5, color: rgb(0,0,0)});
  expect((await inspect(Uint8Array.from(await marked.save())))?.dependentCareBenefits).toBeNull();
  const conflicting = await PDFDocument.load(printed);
  conflicting.getPage(0).drawText("1.00", {x: 475, y: 615, size: 7});
  expect((await inspect(Uint8Array.from(await conflicting.save())))?.dependentCareBenefits).toBeNull();
});

it.each([2025, 2026] as const)("distinguishes zero from unreadable allocated tips on the annual W-2 in %i", async year => {
  const zero = await inspect(await ordinaryW2CopyB(year, { allocatedTips: "0.00" }));
  ok(zero);
  expect(zero.allocatedTips).toBe("0.00");
  expect(() => checkWageOnlyAllocatedTips(zero)).not.toThrow();

  const marked = await PDFDocument.load(await ordinaryW2CopyB(year));
  marked.getPage(0).drawRectangle({x: 465, y: 638, width: 12, height: 5, color: rgb(0,0,0)});
  const unreadable = await inspect(Uint8Array.from(await marked.save()));
  ok(unreadable);
  expect(unreadable.allocatedTips).toBeNull();
  expect(() => checkWageOnlyAllocatedTips(unreadable)).toThrow(/Check the allocated tips in Box 8/);
});

it("reads the 2026 employee's lower Copy B panel without borrowing the blank upper Box 10", async () => {
  const doc = await PDFDocument.load(await ordinaryW2CopyB(2026, {dependentCareBenefits: "1200.35", allocatedTips: "900.27"}));
  const form = doc.getForm();
  for (const field of form.getFields()) {
    if (!(field instanceof PDFTextField) || !field.getName().includes("CopyB_Top[0]") || !field.getText()) continue;
    const bottom = field.getName().replace("CopyB_Top[0]", "CopyB_Bottom[0]")
      .replace(/f2_(\d+)\[0\]$/u, (_, slot: string) => "f2_" + (Number(slot) + 44) + "[0]");
    form.getTextField(bottom).setText(field.getText());
    field.setText("");
  }
  expect(await inspect(Uint8Array.from(await doc.save()))).toMatchObject({
    socialSecurityWages: "35000.22", socialSecurityWithheld: "2170.01", medicareWages: "35000.22", medicareWithheld: "507.50",
    dependentCareBenefits: "1200.35", allocatedTips: "900.27", statutoryEmployee: false,
  });
  form.getCheckBox("topmostSubform[0].CopyB[0].CopyB_Bottom[0].Col_Right[0].Statutory_ReadOrder[0].c2_6[0]").check();
  expect((await inspect(Uint8Array.from(await doc.save())))?.statutoryEmployee).toBe(true);
});

it("matches original dependent care benefits to an explicit expected amount to the cent", () => {
  const original = {dependentCareBenefits: "1200.35"};
  expect(() => checkDependentCareBenefits(original, "1,200.35")).not.toThrow();
  expect(() => checkDependentCareBenefits({dependentCareBenefits: "0.00"}, "0")).not.toThrow();
  for (const expected of ["1200.34", "1200.36", "0", "", "-1200.35", "1200.345", "12,00.35"]) {
    expect(() => checkDependentCareBenefits(original, expected)).toThrow();
  }
  expect(() => checkDependentCareBenefits({dependentCareBenefits: null}, "0")).toThrow();
  expect(() => checkDependentCareBenefits({dependentCareBenefits: null}, "1,200.35")).toThrow();
});


it.each([2025, 2026] as const)("accepts visibly blank payroll boxes and holds unreadable or conflicting amounts for %i", async year => {
  const blank = await ordinaryW2CopyB(year, {socialSecurityWages: "", socialSecurityWithheld: "", medicareWages: "", medicareWithheld: ""});
  expect(await inspect(blank)).toMatchObject({socialSecurityWages: "0.00", socialSecurityWithheld: "0.00", medicareWages: "0.00", medicareWithheld: "0.00"});
  const doc = await PDFDocument.load(blank);
  doc.getPage(0).drawRectangle({x: 340, y: 664, width: 12, height: 6, color: rgb(0,0,0)});
  expect((await inspect(Uint8Array.from(await doc.save())))?.medicareWages).toBeNull();
  const conflicting = await PDFDocument.load(await ordinaryW2CopyB(year));
  conflicting.getPage(0).drawText("1.01", {x: 507, y: 688, size: 7});
  expect((await inspect(Uint8Array.from(await conflicting.save())))?.socialSecurityWithheld).toBeNull();
});
