import { readFile } from "node:fs/promises";
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";

/** Synthetic employee values on the selected year's public IRS Copy B. */
export async function ordinaryW2CopyB(year: 2025 | 2026, overrides: Partial<{
  box13: "statutory" | "retirement"; employeeSsn: string; employerEin: string; firstNameAndInitial: string; lastName: string;
  socialSecurityWages: string; socialSecurityWithheld: string; medicareWages: string; medicareWithheld: string;
  wages: string; federalWithheld: string; allocatedTips: string; dependentCareBenefits: string; box12: readonly (readonly [string, string])[];
}> = {}) {
  const payroll = { employeeSsn: "111-22-3333", employerEin: "12-3456789", firstNameAndInitial: "Jordan A",
    lastName: "Example", wages: "35000.22", federalWithheld: "2000.19",
    socialSecurityWages: "35000.22", socialSecurityWithheld: "2170.01", medicareWages: "35000.22", medicareWithheld: "507.50", ...overrides };
  const box12 = overrides.box12 ?? [];
  if (box12.length > 4) throw new Error("W-2 Box 12 supports four code and amount pairs");
  const original = await PDFDocument.load(await readFile(new URL(`../../sample-documents/downloads/irs-w2-${year}.pdf`, import.meta.url)));
  if (year === 2025) {
    const pdf = await PDFDocument.create();
    const [copyB] = await pdf.copyPages(original, [3]);
    const page = pdf.addPage(copyB);
    page.node.delete(PDFName.of("Annots"));
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    for (const [text, x, y] of [
      [payroll.employeeSsn, 155, 735], [payroll.employerEin, 40, 711],
      [payroll.firstNameAndInitial, 40, 592], [payroll.lastName, 176, 592],
      [payroll.wages, 336, 711], [payroll.federalWithheld, 458, 711],
      [payroll.socialSecurityWages, 336, 687], [payroll.socialSecurityWithheld, 458, 687],
      [payroll.medicareWages, 336, 663], [payroll.medicareWithheld, 458, 663],
    ] as const) page.drawText(text, { x, y, font, size: 7 });
    if (overrides.box13) {
      const x = overrides.box13 === "statutory" ? 351 : 387;
      page.drawLine({ start: { x, y: 568 }, end: { x: x + 5, y: 573 }, thickness: 1 });
    }
    if (overrides.allocatedTips) page.drawText(overrides.allocatedTips, {x: 458, y: 640, font, size: 7});
    if (overrides.dependentCareBenefits) page.drawText(overrides.dependentCareBenefits, {x: 458, y: 615, font, size: 7});
    for (const [index, [code, amount]] of box12.entries()) {
      const y = 591 - index * 24;
      if (code) page.drawText(code, {x: 465.8, y, font, size: 7});
      if (amount) page.drawText(amount, {x: 493.6, y, font, size: 7});
    }
    return Uint8Array.from(await pdf.save());
  }

  // Keep the 2026 upper and lower Copy B panels and their original field geometry.
  for (let i = original.getPageCount() - 1; i >= 0; i--) {
    if (i !== 3) original.removePage(i);
  }
  const form = original.getForm();
  const prefix = "topmostSubform[0].CopyB[0].CopyB_Top[0].";
  for (const [field, value] of [
    ["BoxA_ReadOrder[0].f2_01[0]", payroll.employeeSsn], ["Col_Left[0].f2_02[0]", payroll.employerEin],
    ["Col_Left[0].FirstName_ReadOrder[0].f2_05[0]", payroll.firstNameAndInitial],
    ["Col_Left[0].LastName_ReadOrder[0].f2_06[0]", payroll.lastName],
    ["Col_Right[0].Box1_ReadOrder[0].f2_09[0]", payroll.wages], ["Col_Right[0].f2_10[0]", payroll.federalWithheld],
    ["Col_Right[0].Box3_ReadOrder[0].f2_11[0]", payroll.socialSecurityWages], ["Col_Right[0].f2_12[0]", payroll.socialSecurityWithheld],
    ["Col_Right[0].Box5_ReadOrder[0].f2_13[0]", payroll.medicareWages], ["Col_Right[0].f2_14[0]", payroll.medicareWithheld],
  ]) form.getTextField(prefix + field).setText(value);
  if (overrides.box13) {
    const box = overrides.box13 === "statutory" ? "Statutory_ReadOrder[0].c2_2[0]" : "Retirement_ReadOrder[0].c2_3[0]";
    form.getCheckBox(prefix + "Col_Right[0]." + box).check();
  }
  if (overrides.allocatedTips) form.getTextField(prefix + "Col_Right[0].f2_16[0]").setText(overrides.allocatedTips);
  if (overrides.dependentCareBenefits) form.getTextField(prefix + "Col_Right[0].Box10_ReadOrder[0].f2_18[0]").setText(overrides.dependentCareBenefits);
  for (const [index, [code, amount]] of box12.entries()) {
    const path = prefix + "Col_Right[0].Box12_ReadOrder[0].f2_";
    if (code) form.getTextField(path + (20 + index * 2) + "[0]").setText(code);
    if (amount) form.getTextField(path + (21 + index * 2) + "[0]").setText(amount);
  }
  return Uint8Array.from(await original.save());
}
